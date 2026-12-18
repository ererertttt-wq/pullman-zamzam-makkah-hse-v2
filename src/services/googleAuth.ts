import {
  GoogleAuthProvider,
  type User,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import type { GoogleAccountSession, Language } from '../types';
import { firebaseApp } from './firebaseApp';

export const GOOGLE_IDENTITY_SCOPES = [
  'https://www.googleapis.com/auth/userinfo.email',
  'https://www.googleapis.com/auth/userinfo.profile',
] as const;

export const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';

export const WORKSPACE_SCOPES = [
  GMAIL_SEND_SCOPE,
  ...GOOGLE_IDENTITY_SCOPES,
] as const;

export const auth = getAuth(firebaseApp);

// Google OAuth access tokens are stored strictly in memory — never in localStorage or sessionStorage.
let memoryAccessToken: string | null = null;
let memoryTokenExpiresAt = 0;
let memoryGoogleSession: GoogleAccountSession | null = null;
let isSigningIn = false;

export function getMemoryAccessToken(): string | null {
  if (!memoryAccessToken) return null;
  if (Date.now() > memoryTokenExpiresAt) {
    memoryAccessToken = null;
    memoryTokenExpiresAt = 0;
    return null;
  }
  return memoryAccessToken;
}

export function getMemoryGoogleSession(): GoogleAccountSession | null {
  return memoryGoogleSession;
}

export async function getFirebaseAuthIdToken(): Promise<string> {
  try {
    if (!auth.currentUser) return '';
    return (await auth.currentUser.getIdToken()) || '';
  } catch {
    return '';
  }
}

export function initGoogleAuthListener(
  onSessionChange?: (
    session: GoogleAccountSession | null,
    hasToken: boolean,
    firebaseUser: User | null
  ) => void
): () => void {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (!user && !isSigningIn) {
      memoryAccessToken = null;
      memoryTokenExpiresAt = 0;
      memoryGoogleSession = null;
      onSessionChange?.(null, false, null);
      return;
    }

    if (user) {
      if (!memoryGoogleSession && user.email) {
        memoryGoogleSession = {
          email: user.email.trim().toLowerCase(),
          displayName: user.displayName?.trim() || user.email.trim(),
          photoURL: user.photoURL || undefined,
          connectedAt: new Date().toISOString(),
        };
      }
      if (!memoryAccessToken && !isSigningIn) {
        memoryAccessToken = null;
        memoryTokenExpiresAt = 0;
        onSessionChange?.(memoryGoogleSession, false, user);
      } else {
        onSessionChange?.(memoryGoogleSession, Boolean(getMemoryAccessToken()), user);
      }
    }
  });
}

export async function clearMemoryGoogleSession(): Promise<void> {
  memoryAccessToken = null;
  memoryTokenExpiresAt = 0;
  memoryGoogleSession = null;
  try {
    await signOut(auth);
  } catch {
    // Ignore Firebase sign-out errors if no active session
  }
}

async function fetchGoogleUserInfo(
  accessToken: string
): Promise<{ email?: string; name?: string; picture?: string } | null> {
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    return (await res.json()) as {
      email?: string;
      name?: string;
      picture?: string;
    };
  } catch {
    return null;
  }
}

export async function connectGoogleAccount(
  lang: Language,
  requestSendScope = false
): Promise<{
  accessToken: string;
  session: GoogleAccountSession;
  hasSendPermission: boolean;
}> {
  const provider = new GoogleAuthProvider();

  // Always request standard identity scopes (email, profile)
  for (const scope of GOOGLE_IDENTITY_SCOPES) {
    provider.addScope(scope);
  }

  // Only request restricted gmail.send if explicitly desired for direct in-app sending
  if (requestSendScope) {
    provider.addScope(GMAIL_SEND_SCOPE);
  }

  provider.setCustomParameters({
    prompt: 'select_account consent',
  });

  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken || '';

    let email =
      result.user.email?.trim().toLowerCase() ||
      result.user.providerData.find((p) => Boolean(p?.email))?.email?.trim().toLowerCase() ||
      '';
    let displayName = result.user.displayName?.trim() || '';
    let photoURL = result.user.photoURL || undefined;

    if (accessToken && (!email || !displayName)) {
      const profile = await fetchGoogleUserInfo(accessToken);
      if (profile) {
        if (!email && profile.email) {
          email = profile.email.trim().toLowerCase();
        }
        if (!displayName && profile.name) {
          displayName = profile.name.trim();
        }
        if (!photoURL && profile.picture) {
          photoURL = profile.picture;
        }
      }
    }

    if (!accessToken || !email) {
      throw new Error(
        lang === 'ar'
          ? 'تعذر الحصول على تصريح الوصول أو البريد الإلكتروني من Google.'
          : 'Could not retrieve Google access token or email address.'
      );
    }

    memoryAccessToken = accessToken;
    // Standard Google OAuth browser access tokens are valid for ~60 minutes
    memoryTokenExpiresAt = Date.now() + 50 * 60 * 1000;
    memoryGoogleSession = {
      email,
      displayName: displayName || email,
      photoURL,
      connectedAt: new Date().toISOString(),
    };

    return {
      accessToken,
      session: memoryGoogleSession,
      hasSendPermission: requestSendScope,
    };
  } catch (err: unknown) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';

    if (
      code === 'auth/access-denied' ||
      (err instanceof Error &&
        (err.message.includes('access_denied') ||
          err.message.includes('403')))
    ) {
      throw new Error(
        lang === 'ar'
          ? 'تم تقييد الصلاحية الموسعة من Google (خطأ 403: access_denied). تم حفظ بريدك الشخصي بنجاح ويمكنك إرسال التقارير بضغطة زر عبر تطبيق Gmail أو إدخال البريد يدوياً.'
          : 'Google extended permission was restricted (403: access_denied). Your email is saved and you can use direct Gmail web compose or enter your email manually.'
      );
    }
    if (
      code === 'auth/popup-closed-by-user' ||
      code === 'auth/cancelled-popup-request'
    ) {
      throw new Error(
        lang === 'ar'
          ? 'تم إغلاق نافذة تسجيل الدخول بـ Google قبل إتمام الربط.'
          : 'Google sign-in popup was closed before completing.'
      );
    }
    if (code === 'auth/popup-blocked') {
      throw new Error(
        lang === 'ar'
          ? 'قام المتصفح بحظر النافذة المنبثقة. يرجى السماح بالنوافذ المنبثقة لهذا الموقع والمحاولة مرة أخرى.'
          : 'Popup was blocked by the browser. Please allow popups for this site and try again.'
      );
    }
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        lang === 'ar'
          ? 'نطاق التشغيل الحالي غير مصرح له بنافذة Google المنبثقة. يمكنك حفظ بريدك الشخصي يدوياً في الحقل أعلاه.'
          : 'This domain is not authorized for Google Sign-In popup. You can still save your personal email manually above.'
      );
    }
    if (code === 'auth/operation-not-allowed') {
      throw new Error(
        lang === 'ar'
          ? 'مزود تسجيل الدخول عبر Google غير مفعّل في إعدادات المشروع. يرجى إعادة المحاولة أو حفظ بريدك يدوياً.'
          : 'Google sign-in provider is not enabled. Please try again or save your email manually.'
      );
    }
    if (code === 'auth/web-storage-unsupported') {
      throw new Error(
        lang === 'ar'
          ? 'المتصفح يمنع تخزين الجلسات المؤقتة للنافذة المنبثقة. يرجى تفعيل ملفات تعريف الارتباط أو المحاولة من متصفح آخر.'
          : 'Browser web storage is disabled or blocked. Please enable cookies/storage and try again.'
      );
    }
    if (code === 'auth/network-request-failed') {
      throw new Error(
        lang === 'ar'
          ? 'تعذر الاتصال بخدمة Google بسبب الشبكة. يرجى التحقق من الإنترنت أو حفظ البريد يدوياً.'
          : 'Network error while contacting Google. Please check your connection or save your email manually.'
      );
    }

    if (err instanceof Error && err.message) {
      throw err;
    }

    throw new Error(
      lang === 'ar'
        ? 'تعذر الاتصال بحساب Google. يمكنك حفظ بريدك الشخصي يدوياً أو المحاولة مجدداً.'
        : 'Failed to connect Google account. You can save your personal email manually or try again.'
    );
  } finally {
    isSigningIn = false;
  }
}
