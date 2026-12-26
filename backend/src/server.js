import crypto from 'node:crypto';
import path from 'node:path';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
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
const backendDirectory = dirname(fileURLToPath(import.meta.url));
const dataDirectory = path.resolve(process.env.DATA_DIR || path.join(backendDirectory, '..', 'data'));
const mediaDirectory = path.join(dataDirectory, 'media');
const contentPath = path.join(dataDirectory, 'content.json');
const mediaIndexPath = path.join(dataDirectory, 'media.json');
const publicApiOrigin = (process.env.PUBLIC_API_ORIGIN || `http://localhost:${port}`).replace(/\/+$/, '');
const publicOrigins = (process.env.PUBLIC_ORIGINS || '')
  .split(',').map((origin) => origin.trim()).filter(Boolean);

if (sessionSecret.length < 32) {
  throw new Error('SESSION_SECRET must be set to at least 32 characters.');
}

if (!adminEmail || !adminPassword) {
  throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be configured.');
}

const activityLogs = [];

const defaultContent = JSON.parse(await readFile(new URL('./default-content.json', import.meta.url), 'utf8'));
await mkdir(mediaDirectory, { recursive: true });

async function readJsonFile(filePath, fallback) {
  try {
    return JSON.parse(await readFile(filePath, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return fallback;
    throw error;
  }
}

async function writeJsonFile(filePath, value) {
  const temporaryPath = `${filePath}.${crypto.randomUUID()}.tmp`;
  await writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, { encoding: 'utf8', flag: 'wx' });
  await rename(temporaryPath, filePath);
}

let content = await readJsonFile(contentPath, null);
if (!content) {
  content = { ...defaultContent, updatedAt: new Date().toISOString() };
  await writeJsonFile(contentPath, content);
}
let mediaItems = await readJsonFile(mediaIndexPath, []);

const contentSchema = z.object({
  siteConfig: z.record(z.unknown()),
  serviceCategories: z.array(z.record(z.unknown())).max(100),
  clients: z.array(z.record(z.unknown())).max(1000),
  projects: z.array(z.record(z.unknown())).max(1000),
  workGalleryItems: z.record(z.array(z.record(z.unknown()))).optional().default({}),
  collaborationSectors: z.array(z.string()).optional().default([]),
  placeholderRosterSlots: z.number().int().min(0).max(100).optional().default(12),
}).passthrough();

const allowedMediaTypes = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
  ['video/mp4', 'mp4'],
  ['video/webm', 'webm'],
]);

app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({
  origin(origin, callback) {
    const allowed = !origin || origin === adminOrigin || publicOrigins.includes(origin);
    callback(null, allowed ? origin || true : false);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'X-File-Name'],
}));
app.use(express.json({ limit: '5mb', strict: true }));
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

app.get('/api/v1/public/content', (_req, res) => {
  res.set('Cache-Control', 'no-store');
  return res.json(content);
});

app.get('/api/v1/admin/content', requireAuth, (_req, res) => res.json({ content }));

app.put('/api/v1/admin/content', requireAuth, async (req, res) => {
  const parsed = contentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Content is invalid.', details: parsed.error.flatten() });
  }

  const nextContent = { ...parsed.data, updatedAt: new Date().toISOString() };
  try {
    await writeJsonFile(contentPath, nextContent);
    content = nextContent;
    return res.json({ content });
  } catch (error) {
    console.error('Could not save website content:', error.message);
    return res.status(500).json({ error: 'Unable to save website content.' });
  }
});

app.get('/api/v1/media', requireAuth, (_req, res) => res.json({ media: mediaItems }));

app.post('/api/v1/media', requireAuth, express.raw({ type: () => true, limit: '30mb' }), async (req, res) => {
  const mimeType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  const extension = allowedMediaTypes.get(mimeType);
  if (!extension) return res.status(415).json({ error: 'Upload a JPG, PNG, WebP, GIF, MP4, or WebM file.' });
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
    return res.status(400).json({ error: 'The uploaded file is empty.' });
  }

  let originalName = String(req.headers['x-file-name'] || `upload.${extension}`);
  try { originalName = decodeURIComponent(originalName); } catch { /* keep the literal file name */ }
  originalName = path.basename(originalName.replaceAll('\\', '/')).replace(/[\u0000-\u001f]/g, '').slice(0, 160);
  const id = crypto.randomUUID();
  const filename = `${id}.${extension}`;
  const diskPath = path.join(mediaDirectory, filename);
  const mediaItem = {
    id,
    filename,
    originalName: originalName || filename,
    mimeType,
    size: req.body.length,
    url: `${publicApiOrigin}/media/${filename}`,
    createdAt: new Date().toISOString(),
  };

  try {
    await writeFile(diskPath, req.body, { flag: 'wx' });
    const nextMedia = [mediaItem, ...mediaItems];
    await writeJsonFile(mediaIndexPath, nextMedia);
    mediaItems = nextMedia;
    return res.status(201).json({ media: mediaItem });
  } catch (error) {
    await rm(diskPath, { force: true }).catch(() => {});
    console.error('Could not store uploaded media:', error.message);
    return res.status(500).json({ error: 'Unable to store this file.' });
  }
});

app.delete('/api/v1/media/:id', requireAuth, async (req, res) => {
  const item = mediaItems.find((mediaItem) => mediaItem.id === req.params.id);
  if (!item) return res.status(404).json({ error: 'Media item not found.' });

  try {
    await rm(path.join(mediaDirectory, item.filename), { force: true });
    const nextMedia = mediaItems.filter((mediaItem) => mediaItem.id !== item.id);
    await writeJsonFile(mediaIndexPath, nextMedia);
    mediaItems = nextMedia;
    return res.status(204).end();
  } catch (error) {
    console.error('Could not remove uploaded media:', error.message);
    return res.status(500).json({ error: 'Unable to remove this file.' });
  }
});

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
  dataSource: 'persistent',
  stats: {
    projects: content.projects.length,
    clients: content.clients.length,
    enquiries: 0,
    media: mediaItems.length,
  },
  admin: req.admin,
}));

app.get('/api/v1/admins', requireAuth, (_req, res) => res.json({
  dataSource: 'environment',
  admins: [{ email: adminEmail, role: 'super_admin', status: 'active' }],
}));

app.get('/api/v1/activity-logs', requireAuth, (_req, res) => res.json({ logs: activityLogs }));
app.use('/media', express.static(mediaDirectory, { dotfiles: 'deny', index: false, maxAge: '1h' }));
app.use((_req, res) => res.status(404).json({ error: 'Not found.' }));

app.listen(port, () => console.log(`Mirai admin API listening on ${port}`));
