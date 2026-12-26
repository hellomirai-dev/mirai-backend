import crypto from 'node:crypto';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';

const app = express();
const production = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT || 8787);
const adminOrigin = process.env.ADMIN_ORIGIN || 'http://localhost:4174';
const sessionSecret = process.env.SESSION_SECRET || '';
const adminPhones = new Set(
  (process.env.ADMIN_PHONES || '').split(',').map((phone) => phone.trim()).filter(Boolean),
);

if (sessionSecret.length < 32) {
  throw new Error('SESSION_SECRET must be set to at least 32 characters.');
}

if (adminPhones.size === 0) {
  throw new Error('ADMIN_PHONES must include at least one E.164 phone number.');
}

const msg91AuthKey = process.env.MSG91_AUTH_KEY || '';
const msg91OtpTemplateId = process.env.MSG91_OTP_TEMPLATE_ID || '';
const pendingOtps = new Map();
const activityLogs = [];

app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({
  origin: adminOrigin,
  credentials: true,
  methods: ['GET', 'POST'],
  allowedHeaders: ['Content-Type'],
}));
app.use(express.json({ limit: '200kb', strict: true }));
app.use(cookieParser());
app.use(compression());
app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 100 }));

const authLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
});

const phoneSchema = z.object({ phone: z.string().min(10).max(20) });
const otpSchema = phoneSchema.extend({ otp: z.string().regex(/^\d{6}$/) });

function normalizePhone(value) {
  const source = String(value || '').trim();
  const digits = source.replace(/\D/g, '');
  if (source.startsWith('+')) return `+${digits}`;
  if (digits.length === 10) return `+91${digits}`;
  return `+${digits}`;
}

function safeEqual(left, right) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function createSession(admin) {
  const payload = Buffer.from(JSON.stringify({
    admin,
    exp: Date.now() + 8 * 60 * 60 * 1000,
  })).toString('base64url');
  const signature = crypto.createHmac('sha256', sessionSecret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function recordActivity(action, admin) {
  activityLogs.unshift({ action, phone: admin.phone, at: new Date().toISOString() });
}

function requireAuth(req, res, next) {
  const [payload, signature] = (req.cookies.mirai_session || '').split('.');
  if (!payload || !signature) return res.status(401).json({ error: 'Unauthorized' });

  const expected = crypto.createHmac('sha256', sessionSecret).update(payload).digest('base64url');
  if (!safeEqual(signature, expected)) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const session = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (!session.admin || session.exp < Date.now()) {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    req.admin = session.admin;
    return next();
  } catch {
    return res.status(401).json({ error: 'Unauthorized' });
  }
}

async function sendMsg91Otp(to) {
  if (!msg91AuthKey || !msg91OtpTemplateId) {
    throw new Error('MSG91 OTP configuration is incomplete.');
  }

  const params = new URLSearchParams({
    template_id: msg91OtpTemplateId,
    mobile: to.replace(/^\+/, ''),
    otp_length: '6',
    otp_expiry: '5',
    realTimeResponse: '1',
  });
  const response = await fetch(`https://control.msg91.com/api/v5/otp?${params}`, {
    method: 'POST',
    headers: {
      authkey: msg91AuthKey,
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.type !== 'success') {
    throw new Error(`MSG91 OTP request failed with status ${response.status}.`);
  }
}

async function verifyMsg91Otp(phone, otp) {
  if (!msg91AuthKey || !msg91OtpTemplateId) {
    throw new Error('MSG91 OTP configuration is incomplete.');
  }

  const params = new URLSearchParams({
    otp,
    mobile: phone.replace(/^\+/, ''),
  });
  const response = await fetch(`https://control.msg91.com/api/v5/otp/verify?${params}`, {
    headers: { authkey: msg91AuthKey },
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`MSG91 OTP verification failed with status ${response.status}.`);
  }
  return result.type === 'success';
}

app.get('/health', (_req, res) => res.json({ ok: true }));

app.post('/api/v1/auth/request-otp', authLimit, async (req, res) => {
  const parsed = phoneSchema.safeParse(req.body);
  const phone = normalizePhone(parsed.success ? parsed.data.phone : '');
  if (!parsed.success || !adminPhones.has(phone)) {
    return res.status(401).json({ error: 'This number is not authorized.' });
  }

  try {
    await sendMsg91Otp(phone);
    pendingOtps.set(phone, {
      expires: Date.now() + 5 * 60 * 1000,
      attempts: 0,
    });
    return res.json({ ok: true, cooldownSeconds: 30 });
  } catch (error) {
    console.error('Could not send the Mirai admin OTP:', error.message);
    pendingOtps.delete(phone);
    return res.status(503).json({ error: 'Unable to send OTP.' });
  }
});

app.post('/api/v1/auth/verify-otp', authLimit, async (req, res) => {
  const parsed = otpSchema.safeParse(req.body);
  const phone = normalizePhone(parsed.success ? parsed.data.phone : '');
  const pending = pendingOtps.get(phone);
  if (
    !parsed.success
    || !adminPhones.has(phone)
    || !pending
    || pending.expires < Date.now()
    || pending.attempts >= 5
  ) {
    return res.status(401).json({ error: 'Invalid or expired OTP.' });
  }

  pending.attempts += 1;
  let isValid;
  try {
    isValid = await verifyMsg91Otp(phone, parsed.data.otp);
  } catch (error) {
    console.error('Could not verify the Mirai admin OTP:', error.message);
    return res.status(503).json({ error: 'Unable to verify OTP.' });
  }
  if (!isValid) {
    return res.status(401).json({ error: 'Invalid or expired OTP.' });
  }

  pendingOtps.delete(phone);
  const admin = { phone, role: 'super_admin' };
  recordActivity('login', admin);
  res.cookie('mirai_session', createSession(admin), {
    httpOnly: true,
    sameSite: 'lax',
    secure: production,
    maxAge: 8 * 60 * 60 * 1000,
    path: '/',
  });
  return res.json({ admin });
});

app.post('/api/v1/auth/logout', requireAuth, (req, res) => {
  recordActivity('logout', req.admin);
  res.clearCookie('mirai_session', {
    httpOnly: true,
    sameSite: 'lax',
    secure: production,
    path: '/',
  });
  return res.status(204).end();
});

app.get('/api/v1/auth/me', requireAuth, (req, res) => res.json({ admin: req.admin }));

app.get('/api/v1/dashboard', requireAuth, (req, res) => res.json({
  dataSource: 'static',
  stats: { projects: 0, clients: 9, enquiries: 0, media: 0 },
  admin: req.admin,
}));

app.get('/api/v1/admins', requireAuth, (_req, res) => res.json({
  dataSource: 'environment',
  admins: [...adminPhones].map((phone) => ({ phone, role: 'super_admin', status: 'active' })),
}));

app.get('/api/v1/activity-logs', requireAuth, (_req, res) => res.json({ logs: activityLogs }));
app.use((_req, res) => res.status(404).json({ error: 'Not found.' }));

app.listen(port, () => console.log(`Mirai admin API listening on ${port}`));
