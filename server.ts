import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

const HASHED_PIN_RE = /^sha256\$([a-f0-9]+)\$([a-f0-9]{64})$/;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_DURATION_MS = 5 * 60 * 1000; // 5 minutes
const ADMIN_BYPASS_IDENTIFIERS = new Set([
  '3569',
  '0000',
  'core-mgr-3569',
  'core-sup-0000',
  'mohammad.alosaimi',
  'support',
]);
const ADMIN_UNLOCK_CODES = new Set(['3569', '0000']);

interface DeviceLockoutRecord {
  failedAttempts: number;
  lockoutUntil: number;
  updatedAt: number;
}

const deviceLockoutStore = new Map<string, DeviceLockoutRecord>();

function normalizeCredentialServer(value: unknown): string {
  if (value === null || value === undefined) return '';
  const cleaned = String(value)
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/[٠١٢٣٤٥٦٧٨٩]/g, (ch) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(ch)))
    .replace(/[۰۱۲۳۴۵۶۷۸۹]/g, (ch) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(ch)))
    .trim();
  if (/^[\d\s]+$/.test(cleaned)) {
    return cleaned.replace(/\s+/g, '');
  }
  return cleaned;
}

function getLockoutKey(req: Request, rawDeviceId?: unknown): string {
  const cleanDeviceId = normalizeCredentialServer(rawDeviceId)
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 80);
  if (cleanDeviceId.length >= 8) {
    return `dev:${cleanDeviceId}`;
  }
  const ip = String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
  return `ip:${ip}`;
}

function pruneExpiredLockouts(now: number): void {
  if (deviceLockoutStore.size < 1000) return;
  for (const [key, rec] of deviceLockoutStore.entries()) {
    if (rec.lockoutUntil <= now && now - rec.updatedAt > LOCKOUT_DURATION_MS * 2) {
      deviceLockoutStore.delete(key);
    }
  }
}

function isAdminBypassIdentifier(rawIdentifier: unknown): boolean {
  const clean = normalizeCredentialServer(rawIdentifier).toLowerCase();
  return Boolean(clean && ADMIN_BYPASS_IDENTIFIERS.has(clean));
}

function verifyPinServerSide(rawPin: string, storedHash: string): boolean {
  const cleanPin = normalizeCredentialServer(rawPin);
  const stored = String(storedHash || '').trim();
  if (!cleanPin || !stored || cleanPin.length > 128 || stored.length > 256) {
    return false;
  }

  const match = HASHED_PIN_RE.exec(stored);
  if (match) {
    const [, salt, expectedHex] = match;
    const candidateHex = crypto
      .createHash('sha256')
      .update(`${salt}:${cleanPin}`, 'utf8')
      .digest('hex');
    const bufA = Buffer.from(candidateHex, 'hex');
    const bufB = Buffer.from(expectedHex, 'hex');
    if (bufA.length !== bufB.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  }

  // Legacy unhashed fallback strictly inside backend timing-safe check
  const bufA = Buffer.from(cleanPin, 'utf8');
  const bufB = Buffer.from(normalizeCredentialServer(stored), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Secure server-side Employee ID + PIN verification endpoint with 5-attempt / 5-minute device lockout
  // and immediate bypass for Safety Manager (3569) & Technical Support (0000)
  app.post('/api/auth/verify-pin', (req: Request, res: Response) => {
    const now = Date.now();
    pruneExpiredLockouts(now);

    const rawIdentifier =
      typeof req.body?.identifier === 'string' ? req.body.identifier : '';
    const rawPin = typeof req.body?.pin === 'string' ? req.body.pin : '';
    const storedHash =
      typeof req.body?.storedHash === 'string'
        ? req.body.storedHash
        : typeof req.body?.storedPin === 'string'
          ? req.body.storedPin
          : '';
    const deviceKey = getLockoutKey(req, req.body?.deviceId);
    const adminBypass = isAdminBypassIdentifier(rawIdentifier);

    if (!rawPin || !rawIdentifier) {
      res.status(400).json({
        verified: false,
        valid: false,
        locked: false,
        failedAttempts: 0,
        maxAttempts: MAX_FAILED_ATTEMPTS,
      });
      return;
    }

    const existing = deviceLockoutStore.get(deviceKey);

    // If locked and NOT an admin bypass identifier, enforce lockout immediately
    if (!adminBypass && existing && existing.lockoutUntil > now) {
      res.status(429).json({
        verified: false,
        valid: false,
        locked: true,
        lockRemainingMs: existing.lockoutUntil - now,
        lockoutUntil: existing.lockoutUntil,
        failedAttempts: existing.failedAttempts,
        maxAttempts: MAX_FAILED_ATTEMPTS,
      });
      return;
    }

    // Clear stale expired lockout record before evaluating a new attempt
    if (existing && existing.lockoutUntil > 0 && existing.lockoutUntil <= now) {
      deviceLockoutStore.delete(deviceKey);
    }

    const verified = Boolean(storedHash && verifyPinServerSide(rawPin, storedHash));

    if (verified) {
      // Successful login clears any device lockout immediately (including admin bypass unlock)
      deviceLockoutStore.delete(deviceKey);
      res.json({
        verified: true,
        valid: true,
        locked: false,
        failedAttempts: 0,
        maxAttempts: MAX_FAILED_ATTEMPTS,
        adminBypass,
      });
      return;
    }

    // Failed attempt: admin accounts (3569 / 0000) are never locked out
    if (adminBypass) {
      res.json({
        verified: false,
        valid: false,
        locked: false,
        failedAttempts: 0,
        maxAttempts: MAX_FAILED_ATTEMPTS,
        adminBypass: true,
      });
      return;
    }

    const current = deviceLockoutStore.get(deviceKey);
    const nextFailed = (current?.failedAttempts || 0) + 1;
    const isNowLocked = nextFailed >= MAX_FAILED_ATTEMPTS;
    const lockoutUntil = isNowLocked ? now + LOCKOUT_DURATION_MS : 0;

    deviceLockoutStore.set(deviceKey, {
      failedAttempts: nextFailed,
      lockoutUntil,
      updatedAt: now,
    });

    res.status(isNowLocked ? 429 : 200).json({
      verified: false,
      valid: false,
      locked: isNowLocked,
      lockRemainingMs: isNowLocked ? LOCKOUT_DURATION_MS : 0,
      lockoutUntil,
      failedAttempts: nextFailed,
      maxAttempts: MAX_FAILED_ATTEMPTS,
    });
  });

  // Admin Unlock endpoint: immediately clears device lockout when 3569 or 0000 is entered
  app.post('/api/auth/admin-unlock', (req: Request, res: Response) => {
    const cleanAdminId = normalizeCredentialServer(req.body?.adminId).toLowerCase();
    if (!ADMIN_UNLOCK_CODES.has(cleanAdminId)) {
      res.status(403).json({ unlocked: false });
      return;
    }

    const deviceKey = getLockoutKey(req, req.body?.deviceId);
    const ipKey = `ip:${String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64)}`;
    deviceLockoutStore.delete(deviceKey);
    deviceLockoutStore.delete(ipKey);

    res.json({ unlocked: true });
  });

  // Ensure PWA manifest and Service Worker always serve with exact headers
  const pwaHeaders = (res: Response, filePath: string) => {
    if (filePath.endsWith('manifest.json')) {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    } else if (filePath.endsWith('sw.js')) {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Service-Worker-Allowed', '/');
    }
  };

  if (process.env.NODE_ENV !== 'production') {
    const publicDir = path.resolve(__dirname, 'public');
    if (fs.existsSync(publicDir)) {
      app.use(express.static(publicDir, { setHeaders: pwaHeaders }));
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir, { setHeaders: pwaHeaders }));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Pullman Zamzam HSE server running on port ${PORT}`);
  });
}

void startServer();
