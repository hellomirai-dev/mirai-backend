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
const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const adminPassword = process.env.ADMIN_PASSWORD || '';

if (sessionSecret.length < 32) {
  throw new Error('SESSION_SECRET must be set to at least 32 characters.');
}

if (!adminEmail || !adminPassword) {
  throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be configured.');
}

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

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(256),
});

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
  activityLogs.unshift({ action, email: admin.email, at: new Date().toISOString() });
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

app.get('/health', (_req, res) => res.json({ ok: true }));

app.post('/api/v1/auth/login', authLimit, (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  const email = parsed.success ? parsed.data.email.toLowerCase() : '';
  const password = parsed.success ? parsed.data.password : '';
  if (!safeEqual(email, adminEmail) || !safeEqual(password, adminPassword)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const admin = { email: adminEmail, role: 'super_admin' };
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
  admins: [{ email: adminEmail, role: 'super_admin', status: 'active' }],
}));

app.get('/api/v1/activity-logs', requireAuth, (_req, res) => res.json({ logs: activityLogs }));
app.use((_req, res) => res.status(404).json({ error: 'Not found.' }));

app.listen(port, () => console.log(`Mirai admin API listening on ${port}`));
