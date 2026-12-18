import { getApp, getApps, initializeApp, type FirebaseOptions } from 'firebase/app';
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { getStorage, type FirebaseStorage } from 'firebase/storage';
import defaultAppletConfig from '../../firebase-applet-config.json';

/**
 * Active Cloud Firestore database ID for project `tokyo-vector-w41j7`.
 */
export const PROJECT_FIRESTORE_DATABASE_ID =
  'ai-studio-remixremixpullma-e7a989e9-66e8-4111-943c-769d31e461ef';

const FALLBACK_FIREBASE_CONFIG: FirebaseOptions = {
  apiKey: defaultAppletConfig.apiKey || 'AIzaSyBI-rQSpfvxKN__UOpi93KxXgCEq4pl2ko',
  authDomain: defaultAppletConfig.authDomain || 'tokyo-vector-w41j7.firebaseapp.com',
  projectId: defaultAppletConfig.projectId || 'tokyo-vector-w41j7',
  storageBucket:
    defaultAppletConfig.storageBucket || 'tokyo-vector-w41j7.firebasestorage.app',
  messagingSenderId: defaultAppletConfig.messagingSenderId || '639174837480',
  appId:
    defaultAppletConfig.appId || '1:639174837480:web:8e73e98325c190e105355d',
  measurementId: defaultAppletConfig.measurementId || undefined,
};

function readEnv(key: string): string {
  try {
    const val = (import.meta.env as Record<string, string | undefined>)[key];
    return typeof val === 'string' ? val.trim() : '';
  } catch {
    return '';
  }
}

const envProjectId = readEnv('VITE_FIREBASE_PROJECT_ID');
const envApiKey = readEnv('VITE_FIREBASE_API_KEY');
const isExternalCustomProject = Boolean(
  envProjectId &&
    envApiKey &&
    envProjectId !== FALLBACK_FIREBASE_CONFIG.projectId
);

export const isUsingCustomFirebaseConfig = Boolean(envProjectId && envApiKey);

const resolvedConfig: FirebaseOptions = isExternalCustomProject
  ? {
      apiKey: envApiKey,
      authDomain:
        readEnv('VITE_FIREBASE_AUTH_DOMAIN') ||
        `${envProjectId}.firebaseapp.com`,
      projectId: envProjectId,
      storageBucket:
        readEnv('VITE_FIREBASE_STORAGE_BUCKET') ||
        `${envProjectId}.firebasestorage.app`,
      messagingSenderId:
        readEnv('VITE_FIREBASE_MESSAGING_SENDER_ID') || undefined,
      appId: readEnv('VITE_FIREBASE_APP_ID') || undefined,
      measurementId: readEnv('VITE_FIREBASE_MEASUREMENT_ID') || undefined,
    }
  : {
      apiKey: envApiKey || FALLBACK_FIREBASE_CONFIG.apiKey,
      authDomain:
        readEnv('VITE_FIREBASE_AUTH_DOMAIN') ||
        FALLBACK_FIREBASE_CONFIG.authDomain,
      projectId: FALLBACK_FIREBASE_CONFIG.projectId,
      storageBucket:
        readEnv('VITE_FIREBASE_STORAGE_BUCKET') ||
        FALLBACK_FIREBASE_CONFIG.storageBucket,
      messagingSenderId:
        readEnv('VITE_FIREBASE_MESSAGING_SENDER_ID') ||
        FALLBACK_FIREBASE_CONFIG.messagingSenderId,
      appId: readEnv('VITE_FIREBASE_APP_ID') || FALLBACK_FIREBASE_CONFIG.appId,
      measurementId:
        readEnv('VITE_FIREBASE_MEASUREMENT_ID') ||
        FALLBACK_FIREBASE_CONFIG.measurementId,
    };

export const activeFirebaseProjectId = resolvedConfig.projectId || 'tokyo-vector-w41j7';
export const activeFirestoreDatabaseId = isExternalCustomProject
  ? readEnv('VITE_FIREBASE_DATABASE_ID') || '(default)'
  : PROJECT_FIRESTORE_DATABASE_ID;

export const firestoreUpgradeUrl = activeFirebaseProjectId
  ? `https://console.firebase.google.com/project/${encodeURIComponent(activeFirebaseProjectId)}/firestore/databases/${encodeURIComponent(activeFirestoreDatabaseId)}/data?openUpgradeDialog=true`
  : 'https://firebase.google.com/pricing#cloud-firestore';

export const firebaseApp =
  getApps().length > 0 ? getApp() : initializeApp(resolvedConfig);

const resolvedDatabaseId = isExternalCustomProject
  ? activeFirestoreDatabaseId !== '(default)' &&
    activeFirestoreDatabaseId !== activeFirebaseProjectId
    ? activeFirestoreDatabaseId
    : undefined
  : PROJECT_FIRESTORE_DATABASE_ID;

const isEmbeddedIframe = (() => {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
})();

// Force HTTPS long-polling so proxies, mobile carriers, and preview iframes never hang
// on WebChannel streaming handshakes ("Could not reach Cloud Firestore backend. Backend didn't respond within 10 seconds").
// Inside embedded iframes, use memoryLocalCache to avoid IndexedDB multi-tab lease deadlocks.
export const firestoreDb: Firestore = (() => {
  try {
    const settings = {
      localCache: isEmbeddedIframe
        ? memoryLocalCache()
        : persistentLocalCache({
            tabManager: persistentMultipleTabManager(),
          }),
      experimentalForceLongPolling: true,
      ignoreUndefinedProperties: true,
    };
    return resolvedDatabaseId
      ? initializeFirestore(firebaseApp, settings, resolvedDatabaseId)
      : initializeFirestore(firebaseApp, settings);
  } catch {
    // Fallback if already initialized or IndexedDB unavailable (e.g. private browsing)
    try {
      const settings = {
        localCache: memoryLocalCache(),
        experimentalForceLongPolling: true,
        ignoreUndefinedProperties: true,
      };
      return resolvedDatabaseId
        ? initializeFirestore(firebaseApp, settings, resolvedDatabaseId)
        : initializeFirestore(firebaseApp, settings);
    } catch {
      return resolvedDatabaseId
        ? getFirestore(firebaseApp, resolvedDatabaseId)
        : getFirestore(firebaseApp);
    }
  }
})();

export const firebaseStorage: FirebaseStorage | null = (() => {
  try {
    if (!resolvedConfig.storageBucket) return null;
    return getStorage(firebaseApp);
  } catch {
    return null;
  }
})();
