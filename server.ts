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

const CORE_ACCOUNT_ALIASES: Record<
  string,
  { docId: string; loginId: string; defaultHash: string; envHashKey?: string }
> = {
  '3569': {
    docId: 'core-mgr-3569',
    loginId: '3569',
    defaultHash:
      'sha256$a7f3c91e4b82d605f193c284$aba24bd4832826945b2e93580317bdf8af6fe110385b3fac943430fd29af7f8e',
    envHashKey: 'HSE_MANAGER_PIN_HASH',
  },
  'core-mgr-3569': {
    docId: 'core-mgr-3569',
    loginId: '3569',
    defaultHash:
      'sha256$a7f3c91e4b82d605f193c284$aba24bd4832826945b2e93580317bdf8af6fe110385b3fac943430fd29af7f8e',
    envHashKey: 'HSE_MANAGER_PIN_HASH',
  },
  'mohammad.alosaimi': {
    docId: 'core-mgr-3569',
    loginId: '3569',
    defaultHash:
      'sha256$a7f3c91e4b82d605f193c284$aba24bd4832826945b2e93580317bdf8af6fe110385b3fac943430fd29af7f8e',
    envHashKey: 'HSE_MANAGER_PIN_HASH',
  },
  'mohammed.ayed555@gmail.com': {
    docId: 'core-mgr-3569',
    loginId: '3569',
    defaultHash:
      'sha256$a7f3c91e4b82d605f193c284$aba24bd4832826945b2e93580317bdf8af6fe110385b3fac943430fd29af7f8e',
    envHashKey: 'HSE_MANAGER_PIN_HASH',
  },
  '0000': {
    docId: 'core-sup-0000',
    loginId: '0000',
    defaultHash:
      'sha256$e4b19d70c2f8a356810de47b$d577c9a4997efec1671f8b4b9ddae3a7921ec770d563a3d2f6deb21a1688ad65',
    envHashKey: 'HSE_SUPPORT_PIN_HASH',
  },
  'core-sup-0000': {
    docId: 'core-sup-0000',
    loginId: '0000',
    defaultHash:
      'sha256$e4b19d70c2f8a356810de47b$d577c9a4997efec1671f8b4b9ddae3a7921ec770d563a3d2f6deb21a1688ad65',
    envHashKey: 'HSE_SUPPORT_PIN_HASH',
  },
  support: {
    docId: 'core-sup-0000',
    loginId: '0000',
    defaultHash:
      'sha256$e4b19d70c2f8a356810de47b$d577c9a4997efec1671f8b4b9ddae3a7921ec770d563a3d2f6deb21a1688ad65',
    envHashKey: 'HSE_SUPPORT_PIN_HASH',
  },
  '9999': {
    docId: 'core-qa-9999',
    loginId: '9999',
    defaultHash:
      'sha256$c9a4e71b80f2d3569910ab4c$55e631f7dc2a4238eaf281edf5cd95cdcd3da2800f5e2273f3abff39e82c5cd8',
  },
  'core-qa-9999': {
    docId: 'core-qa-9999',
    loginId: '9999',
    defaultHash:
      'sha256$c9a4e71b80f2d3569910ab4c$55e631f7dc2a4238eaf281edf5cd95cdcd3da2800f5e2273f3abff39e82c5cd8',
  },
  'qa.tester': {
    docId: 'core-qa-9999',
    loginId: '9999',
    defaultHash:
      'sha256$c9a4e71b80f2d3569910ab4c$55e631f7dc2a4238eaf281edf5cd95cdcd3da2800f5e2273f3abff39e82c5cd8',
  },
};

interface FirebaseAppletConfig {
  projectId?: string;
  apiKey?: string;
  firestoreDatabaseId?: string;
}

function loadFirebaseConfigServer(): { config: FirebaseAppletConfig; sourcePath: string } {
  const candidates = [
    path.resolve(__dirname, 'firebase-applet-config.json'),
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];
  for (const cfgPath of candidates) {
    try {
      if (fs.existsSync(cfgPath)) {
        const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as FirebaseAppletConfig;
        return { config: parsed, sourcePath: cfgPath };
      }
    } catch (err) {
      console.error(`[AUTH][Config] Failed to parse ${cfgPath}:`, err instanceof Error ? err.message : String(err));
    }
  }
  console.error('[AUTH][Config] firebase-applet-config.json not found in server directory or CWD.');
  return { config: {}, sourcePath: 'fallback' };
}

const { config: serverFirebaseConfig, sourcePath: firebaseConfigSourcePath } =
  loadFirebaseConfigServer();

const envDatabaseId = (process.env.VITE_FIREBASE_DATABASE_ID || '').trim();
const cfgDatabaseId = (serverFirebaseConfig.firestoreDatabaseId || '').trim();
const FIRESTORE_PROJECT_ID =
  (serverFirebaseConfig.projectId || '').trim() ||
  (process.env.VITE_FIREBASE_PROJECT_ID || '').trim() ||
  'tokyo-vector-w41j7';
// Always prefer the explicit non-default firestoreDatabaseId from firebase-applet-config.json
const FIRESTORE_DATABASE_ID =
  (cfgDatabaseId && cfgDatabaseId !== '(default)' ? cfgDatabaseId : '') ||
  (envDatabaseId && envDatabaseId !== '(default)' ? envDatabaseId : '') ||
  'ai-studio-remixremixpullma-e7a989e9-66e8-4111-943c-769d31e461ef';
const FIRESTORE_API_KEY =
  (serverFirebaseConfig.apiKey || '').trim() ||
  (process.env.VITE_FIREBASE_API_KEY || '').trim() ||
  '';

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

function normalizeIdentifierKey(value: unknown): string {
  return normalizeCredentialServer(value).replace(/\s+/g, '').toLowerCase();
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
  const clean = normalizeIdentifierKey(rawIdentifier);
  return Boolean(clean && ADMIN_BYPASS_IDENTIFIERS.has(clean));
}

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return '';
}

interface FirestoreFieldValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  arrayValue?: { values?: FirestoreFieldValue[] };
}

interface FirestoreRestDoc {
  name?: string;
  fields?: Record<string, FirestoreFieldValue>;
}

function extractTextField(
  doc: FirestoreRestDoc | null | undefined,
  field: string
): string {
  const entry = doc?.fields?.[field];
  if (!entry) return '';
  if (typeof entry.stringValue === 'string') return entry.stringValue.trim();
  if (typeof entry.integerValue === 'string') return entry.integerValue.trim();
  if (typeof entry.doubleValue === 'number' && Number.isFinite(entry.doubleValue)) {
    return String(entry.doubleValue);
  }
  return '';
}

function extractDocId(doc: FirestoreRestDoc | null | undefined): string {
  const name = doc?.name || '';
  if (!name) return '';
  const parts = name.split('/');
  return parts[parts.length - 1] || '';
}

function extractSafeUserSummary(doc: FirestoreRestDoc): {
  id: string;
  loginId: string;
  name: string;
  nameAr?: string;
  nameEn?: string;
  username?: string;
  email?: string;
  role: string;
  department?: string;
} {
  const docId = extractTextField(doc, 'id') || extractDocId(doc);
  const loginId =
    extractTextField(doc, 'loginId') ||
    extractTextField(doc, 'badgeId') ||
    extractTextField(doc, 'employeeId') ||
    docId;
  const nameAr = extractTextField(doc, 'nameAr');
  const nameEn = extractTextField(doc, 'nameEn');
  const name = extractTextField(doc, 'name') || nameAr || nameEn || loginId;
  return {
    id: docId,
    loginId,
    name,
    ...(nameAr ? { nameAr } : {}),
    ...(nameEn ? { nameEn } : {}),
    ...(extractTextField(doc, 'username') ? { username: extractTextField(doc, 'username') } : {}),
    ...(extractTextField(doc, 'email') ? { email: extractTextField(doc, 'email') } : {}),
    role: extractTextField(doc, 'role') || 'officer',
    ...(extractTextField(doc, 'department')
      ? { department: extractTextField(doc, 'department') }
      : {}),
  };
}

function docMatchesIdentifier(doc: FirestoreRestDoc, targetKey: string): boolean {
  if (!targetKey) return false;
  const pathDocId = extractDocId(doc);
  const candidateValues = [
    pathDocId,
    extractTextField(doc, 'id'),
    extractTextField(doc, 'loginId'),
    extractTextField(doc, 'badgeId'),
    extractTextField(doc, 'employeeId'),
    extractTextField(doc, 'username'),
    extractTextField(doc, 'email'),
  ];
  return candidateValues.some((val) => {
    if (!val) return false;
    return normalizeIdentifierKey(val) === targetKey;
  });
}

interface StoredAuthRecord {
  storedHash: string;
  docId: string;
  loginId: string;
  role: string;
  userSummary?: ReturnType<typeof extractSafeUserSummary>;
}

interface StoredPinLookupResult {
  record: StoredAuthRecord | null;
  firestoreError: string | null;
  quotaExceeded?: boolean;
}

interface CachedAuthEntry {
  record: StoredAuthRecord;
  cachedAt: number;
}

const AUTH_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes fresh cache
const DIRECTORY_SCAN_COOLDOWN_MS = 10 * 60 * 1000; // Refresh bounded directory scan at most once per 10 min
const QUOTA_COOLDOWN_MS = 60 * 1000; // Pause Firestore auth reads for 60s after HTTP 429
const MAX_SERVER_USERS_SCAN = 200;

const authRecordCache = new Map<string, CachedAuthEntry>();
let lastDirectoryScanAt = 0;
let firestoreQuotaBlockedUntil = 0;
let lastQuotaErrorSummary = '';

function isQuotaExceededResponse(status: number, errorText?: string): boolean {
  if (status === 429) return true;
  if (!errorText) return false;
  return /RESOURCE_EXHAUSTED|Quota exceeded|quota/i.test(errorText);
}

function recordQuotaExhausted(detail: string) {
  const now = Date.now();
  const wasBlocked = firestoreQuotaBlockedUntil > now;
  firestoreQuotaBlockedUntil = now + QUOTA_COOLDOWN_MS;
  lastQuotaErrorSummary = detail;
  if (!wasBlocked) {
    console.warn(
      `[AUTH][Firestore] Daily quota exceeded (HTTP 429) for project=${FIRESTORE_PROJECT_ID} db=${FIRESTORE_DATABASE_ID}. Pausing remote auth lookups for ${Math.round(QUOTA_COOLDOWN_MS / 1000)}s and using cached/core fallback where available.`
    );
  }
}

function getCoreAliasRecord(normalizedKey: string): StoredAuthRecord | null {
  const coreAlias = CORE_ACCOUNT_ALIASES[normalizedKey];
  if (!coreAlias) return null;
  const envHash = coreAlias.envHashKey ? process.env[coreAlias.envHashKey]?.trim() : '';
  const resolvedHash =
    envHash && HASHED_PIN_RE.test(envHash) ? envHash : coreAlias.defaultHash;
  return {
    storedHash: resolvedHash,
    docId: coreAlias.docId,
    loginId: coreAlias.loginId,
    role: coreAlias.docId === 'core-qa-9999' ? 'supervisor' : 'manager',
  };
}

function cacheAuthRecordForDoc(
  doc: FirestoreRestDoc,
  record: StoredAuthRecord,
  extraKeys: string[] = []
) {
  const now = Date.now();
  const keys = new Set<string>();
  const rawKeys = [
    extractDocId(doc),
    extractTextField(doc, 'id'),
    extractTextField(doc, 'loginId'),
    extractTextField(doc, 'badgeId'),
    extractTextField(doc, 'employeeId'),
    extractTextField(doc, 'username'),
    extractTextField(doc, 'email'),
    record.docId,
    record.loginId,
    ...extraKeys,
  ];
  for (const val of rawKeys) {
    const key = normalizeIdentifierKey(val);
    if (key) keys.add(key);
  }
  const entry: CachedAuthEntry = { record, cachedAt: now };
  for (const key of keys) {
    authRecordCache.set(key, entry);
  }
}

function getCachedAuthRecord(
  normalizedKey: string,
  allowStale: boolean
): StoredAuthRecord | null {
  const entry = authRecordCache.get(normalizedKey);
  if (!entry) return null;
  if (!allowStale && Date.now() - entry.cachedAt > AUTH_CACHE_TTL_MS) {
    return null;
  }
  return entry.record;
}

async function fetchFirestoreJson(
  urlPath: string,
  options: {
    method: 'GET' | 'POST';
    body?: unknown;
    bearerToken?: string;
    timeoutMs?: number;
  }
): Promise<{ ok: boolean; status: number; data: unknown; errorText?: string }> {
  const baseDbUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FIRESTORE_PROJECT_ID
  )}/databases/${encodeURIComponent(FIRESTORE_DATABASE_ID)}/documents`;

  const attemptFetch = async (useBearer: boolean) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (useBearer && options.bearerToken) {
      headers.Authorization = `Bearer ${options.bearerToken}`;
    }
    const apiKeyParam =
      !useBearer && FIRESTORE_API_KEY
        ? `${urlPath.includes('?') ? '&' : '?'}key=${encodeURIComponent(FIRESTORE_API_KEY)}`
        : '';
    const fullUrl = `${baseDbUrl}${urlPath}${apiKeyParam}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 6000);
    try {
      const res = await fetch(fullUrl, {
        method: options.method,
        headers,
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        return {
          ok: false,
          status: res.status,
          data: null,
          errorText: errBody.slice(0, 300),
        };
      }
      const json = await res.json().catch(() => null);
      return { ok: true, status: res.status, data: json };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        data: null,
        errorText: err instanceof Error ? err.message : String(err),
      };
    } finally {
      clearTimeout(timer);
    }
  };

  // If a Bearer token was supplied and Firestore rejects it (e.g. stale/expired session token),
  // automatically retry once with the project API key so regular badge+PIN logins never fail.
  if (options.bearerToken) {
    const withBearer = await attemptFetch(true);
    if (withBearer.ok || (withBearer.status !== 401 && withBearer.status !== 403)) {
      return withBearer;
    }
  }
  return attemptFetch(false);
}

/**
 * Fetches the user's salted PIN hash directly from Cloud Firestore on the server side.
 * - Uses in-memory caching + bounded queries to stay well within Firestore Spark free-tier quotas
 * - Immediately short-circuits on HTTP 429 (Quota Exceeded) without firing cascading fallback queries
 * - Uses stale cache / server-side core account fallback when Firestore quota is temporarily exhausted
 * - NEVER trusts or accepts `storedHash` from the client browser
 */
async function fetchStoredPinHashFromDatabase(
  rawIdentifier: string,
  bearerToken?: string,
  options?: { bypassCache?: boolean }
): Promise<StoredPinLookupResult> {
  const cleanId = normalizeCredentialServer(rawIdentifier);
  const normalizedKey = normalizeIdentifierKey(rawIdentifier);
  if (!cleanId || !normalizedKey) {
    return { record: null, firestoreError: null };
  }

  const now = Date.now();
  const coreAlias = CORE_ACCOUNT_ALIASES[normalizedKey];

  // 0. Fresh in-memory cache hit -> 0 Firestore reads
  if (!options?.bypassCache) {
    const freshCached = getCachedAuthRecord(normalizedKey, false);
    if (freshCached) {
      return { record: freshCached, firestoreError: null };
    }
  }

  // 0b. Quota circuit-breaker active -> avoid hammering Firestore while 429 cooldown is active
  if (firestoreQuotaBlockedUntil > now) {
    const staleCached = getCachedAuthRecord(normalizedKey, true);
    if (staleCached) {
      return { record: staleCached, firestoreError: null };
    }
    const coreFallback = getCoreAliasRecord(normalizedKey);
    if (coreFallback) {
      return { record: coreFallback, firestoreError: null };
    }
    return {
      record: null,
      firestoreError: lastQuotaErrorSummary || 'Firestore daily read quota exceeded (HTTP 429).',
      quotaExceeded: true,
    };
  }

  let hadSuccessfulFirestoreResponse = false;
  let lastFirestoreError: string | null = null;

  const toRecord = (doc: FirestoreRestDoc, fallbackDocId?: string): StoredAuthRecord | null => {
    const pinHash = extractTextField(doc, 'pin');
    if (!pinHash) return null;
    const summary = extractSafeUserSummary(doc);
    return {
      storedHash: pinHash,
      docId: summary.id || fallbackDocId || cleanId,
      loginId: summary.loginId || cleanId,
      role: summary.role || 'officer',
      userSummary: summary,
    };
  };

  const handleQuotaAbort = (detail: string): StoredPinLookupResult => {
    recordQuotaExhausted(detail);
    const staleCached = getCachedAuthRecord(normalizedKey, true);
    if (staleCached) {
      return { record: staleCached, firestoreError: null };
    }
    const coreFallback = getCoreAliasRecord(normalizedKey);
    if (coreFallback) {
      return { record: coreFallback, firestoreError: null };
    }
    return {
      record: null,
      firestoreError: detail,
      quotaExceeded: true,
    };
  };

  // 1. Direct document lookup ONLY when we know the exact docId (core alias or non-short docId pattern)
  const directDocId =
    coreAlias?.docId ||
    (/^(?:core-|user-|emp-|staff-)[a-zA-Z0-9_.-]{2,120}$/.test(cleanId) ? cleanId : '');

  if (directDocId) {
    const res = await fetchFirestoreJson(`/users/${encodeURIComponent(directDocId)}`, {
      method: 'GET',
      bearerToken,
      timeoutMs: 5000,
    });
    if (res.ok && res.data && typeof res.data === 'object') {
      hadSuccessfulFirestoreResponse = true;
      const docObj = res.data as FirestoreRestDoc;
      const rec = toRecord(docObj, directDocId);
      if (rec) {
        cacheAuthRecordForDoc(docObj, rec, [normalizedKey]);
        return { record: rec, firestoreError: null };
      }
    } else if (res.status === 404) {
      hadSuccessfulFirestoreResponse = true;
    } else if (isQuotaExceededResponse(res.status, res.errorText)) {
      return handleQuotaAbort(
        `GET /users/${directDocId} failed (HTTP ${res.status}): ${res.errorText || 'RESOURCE_EXHAUSTED'}`
      );
    } else {
      lastFirestoreError = `GET /users/${directDocId} failed (HTTP ${res.status}): ${res.errorText || 'unknown error'}`;
    }
  }

  // 2. Single primary targeted structured query (email if contains '@', otherwise loginId)
  const primaryQuery = cleanId.includes('@')
    ? { field: 'email', value: cleanId.toLowerCase() }
    : { field: 'loginId', value: cleanId };

  const primaryRes = await fetchFirestoreJson(':runQuery', {
    method: 'POST',
    bearerToken,
    timeoutMs: 5000,
    body: {
      structuredQuery: {
        from: [{ collectionId: 'users' }],
        where: {
          fieldFilter: {
            field: { fieldPath: primaryQuery.field },
            op: 'EQUAL',
            value: { stringValue: primaryQuery.value },
          },
        },
        limit: 5,
      },
    },
  });

  if (primaryRes.ok && Array.isArray(primaryRes.data)) {
    hadSuccessfulFirestoreResponse = true;
    const rows = primaryRes.data as Array<{ document?: FirestoreRestDoc }>;
    for (const row of rows) {
      if (!row.document) continue;
      const rec = toRecord(row.document);
      if (rec) {
        cacheAuthRecordForDoc(row.document, rec, [normalizedKey]);
        return { record: rec, firestoreError: null };
      }
    }
  } else if (isQuotaExceededResponse(primaryRes.status, primaryRes.errorText)) {
    return handleQuotaAbort(
      `runQuery(${primaryQuery.field}) failed (HTTP ${primaryRes.status}): ${primaryRes.errorText || 'RESOURCE_EXHAUSTED'}`
    );
  } else {
    lastFirestoreError = `runQuery(${primaryQuery.field}) failed (HTTP ${primaryRes.status}): ${primaryRes.errorText || 'unknown error'}`;
  }

  // 3. Cached bounded directory scan (executed at most once per 10 minutes across ALL logins;
  //    handles username/badgeId/employeeId/integer loginId/case variants without repeated 5-query fan-outs)
  const directoryIsFresh = now - lastDirectoryScanAt < DIRECTORY_SCAN_COOLDOWN_MS;
  if (!directoryIsFresh && !options?.bypassCache) {
    const scanRes = await fetchFirestoreJson(':runQuery', {
      method: 'POST',
      bearerToken,
      timeoutMs: 7000,
      body: {
        structuredQuery: {
          from: [{ collectionId: 'users' }],
          limit: MAX_SERVER_USERS_SCAN,
        },
      },
    });

    if (scanRes.ok && Array.isArray(scanRes.data)) {
      hadSuccessfulFirestoreResponse = true;
      lastDirectoryScanAt = Date.now();
      const rows = scanRes.data as Array<{ document?: FirestoreRestDoc }>;
      let matchedRec: StoredAuthRecord | null = null;
      for (const row of rows) {
        const doc = row.document;
        if (!doc) continue;
        const rec = toRecord(doc);
        if (!rec) continue;
        cacheAuthRecordForDoc(doc, rec);
        if (!matchedRec && docMatchesIdentifier(doc, normalizedKey)) {
          matchedRec = rec;
        }
      }
      if (matchedRec) {
        return { record: matchedRec, firestoreError: null };
      }
    } else if (isQuotaExceededResponse(scanRes.status, scanRes.errorText)) {
      return handleQuotaAbort(
        `runQuery(users scan) failed (HTTP ${scanRes.status}): ${scanRes.errorText || 'RESOURCE_EXHAUSTED'}`
      );
    } else {
      lastFirestoreError = `runQuery(users scan) failed (HTTP ${scanRes.status}): ${scanRes.errorText || 'unknown error'}`;
    }
  }

  // 4. Server-side core account fallback (environment override or seeded salted SHA-256 hash)
  const coreFallback = getCoreAliasRecord(normalizedKey);
  if (coreFallback) {
    return {
      record: coreFallback,
      firestoreError: null,
    };
  }

  if (!hadSuccessfulFirestoreResponse && lastFirestoreError) {
    console.error('[AUTH][Firestore] Failed to read users collection from Firestore:', {
      projectId: FIRESTORE_PROJECT_ID,
      databaseId: FIRESTORE_DATABASE_ID,
      configSource: firebaseConfigSourcePath,
      identifier: cleanId,
      error: lastFirestoreError,
    });
    return { record: null, firestoreError: lastFirestoreError };
  }

  return { record: null, firestoreError: null };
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

  // Legacy constant-length timing-safe check (hashes both inputs to fixed 32-byte digests)
  const digestA = crypto.createHash('sha256').update(cleanPin, 'utf8').digest();
  const digestB = crypto
    .createHash('sha256')
    .update(normalizeCredentialServer(stored), 'utf8')
    .digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

async function verifyAdminCredentialsServer(
  rawAdminId: string,
  rawPin: string,
  bearerToken?: string
): Promise<{
  verified: boolean;
  actorId: string;
  loginId: string;
  firestoreError?: string | null;
  quotaExceeded?: boolean;
}> {
  const cleanAdminId = normalizeIdentifierKey(rawAdminId);
  const cleanPin = normalizeCredentialServer(rawPin);
  if (!cleanAdminId || !cleanPin || !ADMIN_BYPASS_IDENTIFIERS.has(cleanAdminId)) {
    return { verified: false, actorId: '', loginId: '' };
  }

  const { record: dbRecord, firestoreError, quotaExceeded } =
    await fetchStoredPinHashFromDatabase(cleanAdminId, bearerToken);
  if (!dbRecord?.storedHash) {
    return { verified: false, actorId: '', loginId: '', firestoreError, quotaExceeded };
  }

  const verified = verifyPinServerSide(cleanPin, dbRecord.storedHash);
  return {
    verified,
    actorId: verified ? dbRecord.docId : '',
    loginId: verified ? dbRecord.loginId : '',
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Secure server-side Employee ID + PIN verification endpoint:
  // - NEVER reads storedHash/storedPin from client request body
  // - Fetches stored hash directly from Firestore on the server using firebase-applet-config.json
  // - Uses bounded caching & 429 quota protection to stay within Spark free-tier limits
  // - Compares with crypto.timingSafeEqual
  app.post('/api/auth/verify-pin', async (req: Request, res: Response) => {
    const now = Date.now();
    pruneExpiredLockouts(now);

    const rawIdentifier =
      typeof req.body?.identifier === 'string' ? req.body.identifier.slice(0, 128) : '';
    const rawPin = typeof req.body?.pin === 'string' ? req.body.pin.slice(0, 128) : '';
    const deviceKey = getLockoutKey(req, req.body?.deviceId);
    const adminBypass = isAdminBypassIdentifier(rawIdentifier);
    const bearerToken = extractBearerToken(req);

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

    if (existing && existing.lockoutUntil > 0 && existing.lockoutUntil <= now) {
      deviceLockoutStore.delete(deviceKey);
    }

    // Fetch stored PIN hash directly from Firestore on the server (ignoring any client-supplied hash)
    const normalizedLookupKey = normalizeIdentifierKey(rawIdentifier);
    const hadFreshCacheBefore = Boolean(getCachedAuthRecord(normalizedLookupKey, false));
    let { record: dbRecord, firestoreError, quotaExceeded } =
      await fetchStoredPinHashFromDatabase(rawIdentifier, bearerToken);

    // If a cached PIN didn't match and Firestore quota isn't exhausted, re-fetch once in case the user rotated their PIN
    if (
      dbRecord?.storedHash &&
      hadFreshCacheBefore &&
      firestoreQuotaBlockedUntil <= Date.now() &&
      !verifyPinServerSide(rawPin, dbRecord.storedHash)
    ) {
      const refreshed = await fetchStoredPinHashFromDatabase(rawIdentifier, bearerToken, {
        bypassCache: true,
      });
      if (refreshed.record) {
        dbRecord = refreshed.record;
        firestoreError = null;
        quotaExceeded = false;
      }
    }

    // If Firestore is unreachable or quota-exhausted, NEVER misreport as "invalid credentials" or lock the device
    if ((firestoreError || quotaExceeded) && !dbRecord) {
      if (quotaExceeded) {
        res.status(503).json({
          verified: false,
          valid: false,
          locked: false,
          serviceUnavailable: true,
          quotaExceeded: true,
          error:
            'تم بلوغ الحد اليومي المجاني لقراءات قاعدة البيانات السحابية (Firestore Quota). تتجدد الحصة تلقائياً منتصف الليل بتوقيت المحيط الهادئ أو يمكن ترقية خطة Firebase للمتابعة فوراً.',
          failedAttempts: existing?.failedAttempts || 0,
          maxAttempts: MAX_FAILED_ATTEMPTS,
        });
        return;
      }
      console.error(
        `[AUTH][verify-pin] Returning 503 because Firestore connection failed for project=${FIRESTORE_PROJECT_ID} db=${FIRESTORE_DATABASE_ID}: ${firestoreError}`
      );
      res.status(503).json({
        verified: false,
        valid: false,
        locked: false,
        serviceUnavailable: true,
        error:
          'تعذر الاتصال بقاعدة البيانات السحابية للتحقق من حساب الموظف حالياً. يرجى المحاولة مجدداً بعد لحظات.',
        failedAttempts: existing?.failedAttempts || 0,
        maxAttempts: MAX_FAILED_ATTEMPTS,
      });
      return;
    }

    const verified = Boolean(
      dbRecord?.storedHash && verifyPinServerSide(rawPin, dbRecord.storedHash)
    );

    if (verified && dbRecord) {
      deviceLockoutStore.delete(deviceKey);
      res.json({
        verified: true,
        valid: true,
        locked: false,
        failedAttempts: 0,
        maxAttempts: MAX_FAILED_ATTEMPTS,
        adminBypass,
        docId: dbRecord.docId,
        loginId: dbRecord.loginId,
        ...(dbRecord.userSummary ? { userSummary: dbRecord.userSummary } : {}),
      });
      return;
    }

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

  // Admin Device Unlock endpoint: strictly requires actual Manager (3569) or Support (0000) PIN verification
  app.post('/api/auth/admin-unlock', async (req: Request, res: Response) => {
    const rawAdminId = typeof req.body?.adminId === 'string' ? req.body.adminId : '';
    const rawPin = typeof req.body?.pin === 'string' ? req.body.pin : '';
    const bearerToken = extractBearerToken(req);

    const authCheck = await verifyAdminCredentialsServer(rawAdminId, rawPin, bearerToken);
    if (!authCheck.verified) {
      res.status(authCheck.quotaExceeded ? 503 : 403).json({
        unlocked: false,
        ...(authCheck.quotaExceeded ? { quotaExceeded: true, serviceUnavailable: true } : {}),
        error: authCheck.quotaExceeded
          ? 'تم بلوغ الحد اليومي المجاني لقراءات قاعدة البيانات السحابية (Firestore Quota).'
          : 'يرجى إدخال الرقم الوظيفي والرقم السري الصحيحين لمدير السلامة (3569) أو الدعم الفني (0000).',
      });
      return;
    }

    const deviceKey = getLockoutKey(req, req.body?.deviceId);
    const ipKey = `ip:${String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64)}`;
    deviceLockoutStore.delete(deviceKey);
    deviceLockoutStore.delete(ipKey);

    res.json({ unlocked: true, actorId: authCheck.actorId });
  });

  // Privileged Action Verification endpoint: mandatory real server-side PIN check
  // before unlocking an approved record or voiding an approved record into ("سجل ملغى")
  app.post('/api/auth/verify-admin-action', async (req: Request, res: Response) => {
    const rawAdminId = typeof req.body?.adminId === 'string' ? req.body.adminId : '';
    const rawPin = typeof req.body?.pin === 'string' ? req.body.pin : '';
    const action = typeof req.body?.action === 'string' ? req.body.action : '';
    const allowedActions = new Set(['unlock_record', 'void_record', 'delete_record']);

    if (!allowedActions.has(action)) {
      res.status(400).json({ verified: false, error: 'نوع الإجراء غير صالح.' });
      return;
    }

    const bearerToken = extractBearerToken(req);
    const authCheck = await verifyAdminCredentialsServer(rawAdminId, rawPin, bearerToken);
    if (!authCheck.verified) {
      res.status(authCheck.quotaExceeded ? 503 : 403).json({
        verified: false,
        ...(authCheck.quotaExceeded ? { quotaExceeded: true, serviceUnavailable: true } : {}),
        error: authCheck.quotaExceeded
          ? 'تم بلوغ الحد اليومي المجاني لقراءات قاعدة البيانات السحابية (Firestore Quota).'
          : 'فشل التحقق الأمني: الرقم الوظيفي أو الرقم السري (PIN) لمدير السلامة / الدعم الفني غير صحيح.',
      });
      return;
    }

    res.json({
      verified: true,
      actorId: authCheck.actorId,
      loginId: authCheck.loginId,
      action,
      verifiedAt: new Date().toISOString(),
    });
  });

  // Ensure PWA manifest, Service Worker, and index.html always serve with exact cache headers
  const pwaHeaders = (res: Response, filePath: string) => {
    if (filePath.endsWith('manifest.json')) {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
    } else if (filePath.endsWith('sw.js')) {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.setHeader('Service-Worker-Allowed', '/');
    } else if (filePath.endsWith('index.html')) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
  };

  if (process.env.NODE_ENV !== 'production') {
    const publicDir = path.resolve(__dirname, 'public');
    if (fs.existsSync(publicDir)) {
      app.use(express.static(publicDir, { setHeaders: pwaHeaders }));
    }
    // Prevent browsers (especially Safari/WebKit) from mixing cached /src modules
    // or immutable-cached Vite dep chunks across restarts (which causes duplicate React instances),
    // and enforce singleton React / ReactDOM exports in dev mode.
    app.use((req: Request, res: Response, next) => {
      const urlPath = req.path || '';
      const isReactDepChunk =
        urlPath.startsWith('/node_modules/.vite/deps/react') &&
        urlPath.endsWith('.js');
      const isNoCacheDevAsset =
        urlPath === '/' ||
        urlPath.endsWith('.html') ||
        urlPath.startsWith('/src/') ||
        urlPath.startsWith('/@') ||
        isReactDepChunk;

      if (isNoCacheDevAsset) {
        delete req.headers['if-none-match'];
        delete req.headers['if-modified-since'];

        const originalSetHeader = res.setHeader.bind(res);
        res.setHeader = ((
          name: string,
          value: number | string | readonly string[]
        ) => {
          const lower = name.toLowerCase();
          if (lower === 'etag' || lower === 'last-modified') {
            return res;
          }
          if (lower === 'cache-control') {
            return originalSetHeader(
              'Cache-Control',
              'no-store, no-cache, must-revalidate, max-age=0'
            );
          }
          return originalSetHeader(name, value);
        }) as typeof res.setHeader;

        const originalWriteHead = res.writeHead.bind(res);
        res.writeHead = ((
          statusCode: number,
          reasonOrHeaders?: unknown,
          maybeHeaders?: unknown
        ) => {
          const sanitizeHeaders = (hdrs: unknown) => {
            if (!hdrs || typeof hdrs !== 'object' || Array.isArray(hdrs)) {
              return hdrs;
            }
            const clean: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(
              hdrs as Record<string, unknown>
            )) {
              const lower = k.toLowerCase();
              if (lower === 'etag' || lower === 'last-modified') continue;
              if (lower === 'cache-control') {
                clean['Cache-Control'] =
                  'no-store, no-cache, must-revalidate, max-age=0';
                continue;
              }
              clean[k] = v;
            }
            return clean;
          };

          res.removeHeader('ETag');
          res.removeHeader('Last-Modified');
          originalSetHeader(
            'Cache-Control',
            'no-store, no-cache, must-revalidate, max-age=0'
          );
          if (typeof reasonOrHeaders === 'string') {
            return (originalWriteHead as (...args: unknown[]) => Response)(
              statusCode,
              reasonOrHeaders,
              sanitizeHeaders(maybeHeaders)
            );
          }
          if (reasonOrHeaders !== undefined) {
            return (originalWriteHead as (...args: unknown[]) => Response)(
              statusCode,
              sanitizeHeaders(reasonOrHeaders)
            );
          }
          return originalWriteHead(statusCode);
        }) as typeof res.writeHead;

        originalSetHeader(
          'Cache-Control',
          'no-store, no-cache, must-revalidate, max-age=0'
        );
        originalSetHeader('Pragma', 'no-cache');
        originalSetHeader('Expires', '0');
      }

      if (isReactDepChunk && req.method === 'GET') {
        const chunks: Buffer[] = [];
        const originalWrite = res.write.bind(res);
        const originalEnd = res.end.bind(res);

        res.write = ((
          chunk: unknown,
          encoding?: BufferEncoding | (() => void),
          cb?: () => void
        ) => {
          if (chunk !== undefined && chunk !== null) {
            chunks.push(
              Buffer.isBuffer(chunk)
                ? chunk
                : Buffer.from(
                    String(chunk),
                    typeof encoding === 'string' ? encoding : 'utf8'
                  )
            );
          }
          const done = typeof encoding === 'function' ? encoding : cb;
          if (done) done();
          return true;
        }) as typeof res.write;

        res.end = ((
          chunk?: unknown,
          encoding?: BufferEncoding | (() => void),
          cb?: () => void
        ) => {
          if (
            chunk !== undefined &&
            chunk !== null &&
            typeof chunk !== 'function'
          ) {
            chunks.push(
              Buffer.isBuffer(chunk)
                ? chunk
                : Buffer.from(
                    String(chunk),
                    typeof encoding === 'string' ? encoding : 'utf8'
                  )
            );
          }
          const bodyStr = Buffer.concat(chunks).toString('utf8');
          const patched = bodyStr
            .replace(
              'module.exports = require_react_development();',
              'module.exports = (globalThis.__VITE_SINGLETON_REACT__ || (globalThis.__VITE_SINGLETON_REACT__ = require_react_development()));'
            )
            .replace(
              'module.exports = require_react_dom_development();',
              'module.exports = (globalThis.__VITE_SINGLETON_REACT_DOM__ || (globalThis.__VITE_SINGLETON_REACT_DOM__ = require_react_dom_development()));'
            );
          const outBuf = Buffer.from(patched, 'utf8');
          res.removeHeader('Content-Length');
          res.setHeader('Content-Length', outBuf.length);
          res.write = originalWrite;
          res.end = originalEnd;
          const done =
            typeof chunk === 'function'
              ? chunk
              : typeof encoding === 'function'
                ? encoding
                : cb;
          return originalEnd(outBuf, done as (() => void) | undefined);
        }) as typeof res.end;
      }

      next();
    });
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
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Pullman Zamzam HSE server running on port ${PORT}`);
  });
}

void startServer();
