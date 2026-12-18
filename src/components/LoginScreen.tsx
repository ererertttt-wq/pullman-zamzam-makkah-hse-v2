import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Cloud,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Unlock,
  X,
} from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useState } from 'react';
import { t } from '../i18n';
import type { CloudSyncStatus, Language } from '../types';
import { PWAInstallButton } from './PWAInstallButton';
import { PullmanBrandMark } from './PullmanBrand';
import { PullmanSplashScreen } from './PullmanSplashScreen';

export interface LoginAttemptResult {
  error: string | null;
  locked?: boolean;
  lockoutUntil?: number;
  failedAttempts?: number;
  maxAttempts?: number;
  adminBypass?: boolean;
}

export interface AdminUnlockResult {
  unlocked: boolean;
  error?: string;
}

interface LoginScreenProps {
  lang: Language;
  googleConnecting?: boolean;
  cloudSyncStatus?: CloudSyncStatus;
  isSyncingCloud?: boolean;
  onTriggerCloudSync?: () => void;
  onSubmitCredentials: (
    identifier: string,
    secret: string
  ) => Promise<LoginAttemptResult>;
  onAdminUnlock: (
    adminCode: string,
    adminPin: string
  ) => Promise<AdminUnlockResult>;
  onGoogleLogin: () => Promise<string | null>;
  onForgotPasswordRequest: (identifier: string) => void;
  onResetCache: () => void;
}

// Plays the luxury splash screen once on initial app launch when not logged in
let hasShownInitialSplash = false;

const LOCKOUT_STORAGE_KEY = 'pullman_hse_login_lockout_v1';
const LOCKOUT_DURATION_MS = 5 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;
const ADMIN_BYPASS_TOKENS = new Set([
  '3569',
  '0000',
  'core-mgr-3569',
  'core-sup-0000',
  'mohammad.alosaimi',
  'support',
]);

function normalizeBadgeInput(value: string): string {
  const cleaned = value
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/[٠١٢٣٤٥٦٧٨٩]/g, (ch) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(ch)))
    .replace(/[۰۱۲۳۴۵۶۷۸۹]/g, (ch) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(ch)))
    .trim();
  if (/^[\d\s]+$/.test(cleaned)) {
    return cleaned.replace(/\s+/g, '');
  }
  return cleaned.toLowerCase();
}

function normalizeSecretInput(value: string): string {
  const cleaned = value
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .replace(/[٠١٢٣٤٥٦٧٨٩]/g, (ch) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(ch)))
    .replace(/[۰۱۲۳۴۵۶۷۸۹]/g, (ch) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(ch)))
    .trim();
  if (/^[\d\s]+$/.test(cleaned)) {
    return cleaned.replace(/\s+/g, '');
  }
  return cleaned;
}

function loadStoredLockout(): { failedAttempts: number; lockoutUntil: number } {
  try {
    const raw = window.localStorage.getItem(LOCKOUT_STORAGE_KEY);
    if (!raw) return { failedAttempts: 0, lockoutUntil: 0 };
    const parsed = JSON.parse(raw) as {
      failedAttempts?: number;
      lockoutUntil?: number;
    };
    const lockoutUntil = Number(parsed.lockoutUntil) || 0;
    const failedAttempts = Number(parsed.failedAttempts) || 0;
    if (lockoutUntil > 0 && lockoutUntil <= Date.now()) {
      window.localStorage.removeItem(LOCKOUT_STORAGE_KEY);
      return { failedAttempts: 0, lockoutUntil: 0 };
    }
    return { failedAttempts, lockoutUntil };
  } catch {
    return { failedAttempts: 0, lockoutUntil: 0 };
  }
}

function saveStoredLockout(failedAttempts: number, lockoutUntil: number): void {
  try {
    if (failedAttempts <= 0 && lockoutUntil <= 0) {
      window.localStorage.removeItem(LOCKOUT_STORAGE_KEY);
    } else {
      window.localStorage.setItem(
        LOCKOUT_STORAGE_KEY,
        JSON.stringify({ failedAttempts, lockoutUntil })
      );
    }
  } catch {
    // ignore storage failures
  }
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function LoginScreen({
  lang,
  googleConnecting = false,
  cloudSyncStatus = 'synced',
  isSyncingCloud = false,
  onTriggerCloudSync,
  onSubmitCredentials,
  onAdminUnlock,
  onGoogleLogin,
  onForgotPasswordRequest,
  onResetCache,
}: LoginScreenProps) {
  const [showSplash, setShowSplash] = useState<boolean>(() => !hasShownInitialSplash);
  const [identifier, setIdentifier] = useState('');
  const [secret, setSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [lockState, setLockState] = useState<{
    failedAttempts: number;
    lockoutUntil: number;
  }>(() => loadStoredLockout());
  const [nowTs, setNowTs] = useState<number>(() => Date.now());

  const [unlockPromptOpen, setUnlockPromptOpen] = useState(false);
  const [unlockCode, setUnlockCode] = useState('');
  const [unlockPin, setUnlockPin] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryIdentifier, setRecoveryIdentifier] = useState('');
  const [recoverySent, setRecoverySent] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);

  const handleSplashComplete = useCallback(() => {
    hasShownInitialSplash = true;
    setShowSplash(false);
  }, []);

  const isAr = lang === 'ar';
  const remainingLockMs = Math.max(0, lockState.lockoutUntil - nowTs);
  const isDeviceLocked = remainingLockMs > 0;
  const isAdminBypassTyped = ADMIN_BYPASS_TOKENS.has(
    normalizeBadgeInput(identifier)
  );
  const isFormBlocked = isDeviceLocked && !isAdminBypassTyped;

  useEffect(() => {
    if (lockState.lockoutUntil <= Date.now()) {
      if (lockState.lockoutUntil > 0) {
        saveStoredLockout(0, 0);
        setLockState({ failedAttempts: 0, lockoutUntil: 0 });
        setUnlockPromptOpen(false);
      }
      return;
    }

    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowTs(current);
      if (current >= lockState.lockoutUntil) {
        saveStoredLockout(0, 0);
        setLockState({ failedAttempts: 0, lockoutUntil: 0 });
        setUnlockPromptOpen(false);
        setUnlockError(null);
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [lockState.lockoutUntil]);

  const clearLockoutLocally = () => {
    saveStoredLockout(0, 0);
    setLockState({ failedAttempts: 0, lockoutUntil: 0 });
    setUnlockPromptOpen(false);
    setUnlockCode('');
    setUnlockError(null);
  };

  const handleSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (submitting || isFormBlocked) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      const cleanIdentifier = normalizeBadgeInput(identifier);
      const cleanSecret = normalizeSecretInput(secret);
      const result = await onSubmitCredentials(cleanIdentifier, cleanSecret);
      if (!result.error) {
        clearLockoutLocally();
        setSecret('');
        return;
      }

      setErrorMsg(result.error);

      if (!result.adminBypass && !isAdminBypassTyped) {
        const nextAttempts =
          typeof result.failedAttempts === 'number'
            ? result.failedAttempts
            : lockState.failedAttempts + 1;

        if (
          result.locked ||
          nextAttempts >= (result.maxAttempts || MAX_FAILED_ATTEMPTS)
        ) {
          const until =
            result.lockoutUntil && result.lockoutUntil > Date.now()
              ? result.lockoutUntil
              : Date.now() + LOCKOUT_DURATION_MS;
          saveStoredLockout(nextAttempts, until);
          setLockState({ failedAttempts: nextAttempts, lockoutUntil: until });
          setNowTs(Date.now());
        } else if (typeof result.failedAttempts === 'number') {
          saveStoredLockout(nextAttempts, 0);
          setLockState({ failedAttempts: nextAttempts, lockoutUntil: 0 });
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmAdminUnlock = async (ev: FormEvent) => {
    ev.preventDefault();
    if (unlocking) return;
    setUnlockError(null);

    const cleanCode = normalizeBadgeInput(unlockCode);
    const cleanPin = normalizeSecretInput(unlockPin);
    if (!cleanCode || !cleanPin) {
      setUnlockError(
        isAr
          ? 'يرجى إدخال الرقم الوظيفي والرقم السري (PIN) لمدير السلامة (3569) أو الدعم الفني (0000).'
          : 'Please enter both the ID and PIN for Safety Manager (3569) or Support (0000).'
      );
      return;
    }

    setUnlocking(true);
    try {
      const res = await onAdminUnlock(cleanCode, cleanPin);
      if (res.unlocked) {
        clearLockoutLocally();
        setUnlockPin('');
        setErrorMsg(null);
        setInfoMsg(
          isAr
            ? 'تم فك الحظر عن الجهاز بنجاح بعد التحقق الأمني من الخادم. يمكنك تسجيل الدخول الآن.'
            : 'Device lockout cleared after server-side PIN verification. You can sign in now.'
        );
      } else {
        setUnlockError(
          res.error ||
            (isAr
              ? 'فشل التحقق: الرقم الوظيفي أو الرقم السري غير صحيح لمدير السلامة (3569) أو الدعم الفني (0000).'
              : 'Verification failed: invalid Safety Manager (3569) or Support (0000) credentials.')
        );
      }
    } finally {
      setUnlocking(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    const err = await onGoogleLogin();
    if (err) {
      setErrorMsg(err);
    }
  };

  const handleRecoverySubmit = (ev: FormEvent) => {
    ev.preventDefault();
    setRecoveryError(null);
    const cleanId = recoveryIdentifier.trim();
    if (!cleanId) {
      setRecoveryError(
        isAr
          ? 'يرجى إدخال الرقم الوظيفي أو اسم المستخدم أو البريد الإلكتروني.'
          : 'Please enter your Employee ID, Username, or Email.'
      );
      return;
    }
    onForgotPasswordRequest(cleanId);
    setRecoverySent(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#3B443B]">
      {/* Luxury Animated Splash Screen (4.0s, 100% client-side) */}
      {showSplash && <PullmanSplashScreen onFinish={handleSplashComplete} />}

      {/* TOP BRAND HEADER (~36% viewport height) */}
      <section className="relative bg-[#3B443B] min-h-[36vh] flex flex-col justify-between px-4 sm:px-6 pt-[calc(0.9rem+env(safe-area-inset-top))] pb-14 overflow-hidden shrink-0">
        {/* الخلفية الهندسية: الدائرة والمعين الأخضر */}
        <div
          aria-hidden="true"
          className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden animate-frame-last"
        >
          {/* الدائرة الخارجية */}
          <div className="w-[340px] h-[340px] sm:w-[460px] sm:h-[460px] rounded-full border border-[#65d46e]/20 animate-pulse" />

          {/* المعين الداخلي (مربع مائل 45 درجة) */}
          <div className="absolute w-[240px] h-[240px] sm:w-[325px] sm:h-[325px] border border-[#65d46e]/25 rotate-45 transition-transform duration-1000" />
        </div>

        {/* Top subtle mint hairline */}
        <div className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#4ADE80]/80 to-transparent" />

        {/* Top Utility Bar (PWA Install) */}
        <div className="relative z-10 w-full max-w-5xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <PWAInstallButton lang={lang} variant="login" />
          </div>
        </div>

        {/* Centered Official Pullman Zamzam Makkah Brand Lockup */}
        <div className="relative z-10 flex flex-col items-center text-center my-auto pt-3 pb-2">
          {/* Official Pullman Wordmark + Vibrant Mint Circular Diagonal-Striped Emblem */}
          <div
            dir="ltr"
            className="flex items-center justify-center gap-3.5 sm:gap-4"
          >
            <span className="font-normal lowercase text-white text-[38px] sm:text-[46px] leading-none tracking-[0.065em] select-none font-['Plus_Jakarta_Sans','Cairo',sans-serif]">
              pullman
            </span>
            <div className="relative flex items-center justify-center">
              <div
                className="absolute w-20 h-20 rounded-full pointer-events-none"
                style={{
                  background:
                    'radial-gradient(circle, rgba(74, 222, 128, 0.22) 0%, rgba(74, 222, 128, 0) 70%)',
                }}
              />
              <PullmanBrandMark size={56} color="#4ADE80" className="relative" />
            </div>
          </div>

          {/* Official Bilingual Subtitle */}
          <div
            dir="ltr"
            className="mt-3 flex flex-row items-center justify-center gap-2 text-xs sm:text-[13px] font-extrabold text-white"
          >
            <span className="uppercase tracking-[0.18em]">ZAMZAM MAKKAH</span>
            <span aria-hidden="true" className="text-[#4ADE80] font-normal">
              |
            </span>
            <span dir="rtl" className="tracking-normal">
              زمزم مكة
            </span>
          </div>

          {/* Official HSE Department Line */}
          <p className="mt-2.5 text-xs sm:text-[13px] font-extrabold text-[#4ADE80] tracking-wide">
            إدارة السلامة والصحة المهنية (HSE)
          </p>
        </div>
      </section>

      {/* BOTTOM OVERLAPPING LOGIN CARD (~64% viewport height) */}
      <main className="relative z-10 flex-1 min-h-[64vh] flex flex-col bg-white rounded-t-3xl -mt-7 border-t-2 border-t-[#4ADE80] shadow-[0_-12px_36px_rgba(0,0,0,0.22)] px-5 py-7 sm:px-8 sm:py-9">
        <div className="animate-pullman-card-rise flex-1 w-full max-w-[440px] mx-auto flex flex-col justify-between">
          <div>
            {/* Card Title */}
            <div className="text-center mb-6">
              <div className="w-10 h-1 rounded-full bg-[#4ADE80]/70 mx-auto mb-4" />
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#3B443B]">
                {t(lang, 'loginTitle')}
              </h1>
              <p className="text-[#4B5563] text-xs sm:text-sm mt-1">
                {t(lang, 'loginSubtitle')}
              </p>
            </div>

            {infoMsg && (
              <div className="mb-4 p-3.5 rounded-xl bg-[#EEFBF2] border border-[#B7E8C7] text-[#1F4D2F] text-xs sm:text-sm font-semibold flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-[#16A34A] shrink-0 mt-0.5" />
                <span>{infoMsg}</span>
              </div>
            )}

            {isDeviceLocked && (
              <div className="mb-4 p-4 rounded-xl bg-[#F4F6F4] border border-[#3B443B]/35 text-[#3B443B] space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#3B443B] text-[#4ADE80] flex items-center justify-center shrink-0 mt-0.5">
                      <Lock className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-extrabold text-[#3B443B]">
                        {isAr
                          ? 'تم قفل تسجيل الدخول مؤقتاً (5 دقائق)'
                          : 'Device Temporarily Locked (5 Minutes)'}
                      </p>
                      <p className="text-[11px] sm:text-xs text-[#4B5563] mt-0.5 leading-relaxed">
                        {isAr
                          ? 'تجاوزت 5 محاولات دخول غير صحيحة. يرجى الانتظار أو استخدام حساب المدير (3569) أو الدعم الفني (0000).'
                          : 'Exceeded 5 failed PIN attempts. Wait for timer expiry or bypass immediately with 3569 / 0000.'}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono-tabular text-sm font-extrabold px-2.5 py-1 rounded-lg bg-[#3B443B] text-[#4ADE80] shrink-0">
                    {formatCountdown(remainingLockMs)}
                  </span>
                </div>

                {isAdminBypassTyped ? (
                  <div className="flex items-center gap-2 p-2.5 rounded-lg bg-[#EEFBF2] border border-[#B7E8C7] text-[#1F4D2F] text-xs font-bold">
                    <ShieldCheck className="w-4 h-4 text-[#16A34A] shrink-0" />
                    <span>
                      {isAr
                        ? 'تم تفعيل استثناء الإدارة (3569 / 0000) — يمكنك تسجيل الدخول مباشرة وفك الحظر.'
                        : 'Admin bypass active (3569 / 0000) — sign in directly to unlock.'}
                    </span>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {!unlockPromptOpen ? (
                      <button
                        type="button"
                        onClick={() => {
                          setUnlockPromptOpen(true);
                          setUnlockError(null);
                          setUnlockCode('');
                        }}
                        className="w-full py-2.5 px-3 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer"
                      >
                        <Unlock className="w-3.5 h-3.5 text-[#4ADE80]" />
                        <span>
                          {isAr
                            ? 'فك الحظر (Admin Unlock)'
                            : 'Admin Unlock (فك الحظر)'}
                        </span>
                      </button>
                    ) : (
                      <form
                        onSubmit={handleConfirmAdminUnlock}
                        noValidate
                        className="p-3 rounded-xl bg-white border border-[#D8DFD8] space-y-2.5"
                      >
                        <label
                          htmlFor="admin-unlock-code"
                          className="block text-[11px] font-extrabold text-[#3B443B]"
                        >
                          {isAr
                            ? 'أدخل رقم مدير السلامة (3569) أو الدعم الفني (0000) والرقم السري (PIN) للتحقق الفعلي:'
                            : 'Enter Safety Manager (3569) or Support (0000) ID and PIN to verify unlock:'}
                        </label>
                        <input
                          id="admin-unlock-code"
                          type="text"
                          inputMode="numeric"
                          value={unlockCode}
                          onChange={(e) => {
                            setUnlockCode(e.target.value);
                            if (unlockError) setUnlockError(null);
                          }}
                          placeholder="3569 / 0000"
                          className="w-full px-3 py-2.5 rounded-lg border border-[#D8DFD8] text-sm font-bold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]/60 focus:border-[#3B443B]"
                        />
                        <input
                          id="admin-unlock-pin"
                          type="password"
                          value={unlockPin}
                          onChange={(e) => {
                            setUnlockPin(e.target.value);
                            if (unlockError) setUnlockError(null);
                          }}
                          placeholder={
                            isAr ? 'الرقم السري (PIN) للمدير / الدعم' : 'Manager / Support PIN'
                          }
                          className="w-full px-3 py-2.5 rounded-lg border border-[#D8DFD8] text-sm font-bold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]/60 focus:border-[#3B443B]"
                        />
                        {unlockError && (
                          <p className="text-[11px] font-bold text-rose-700">
                            {unlockError}
                          </p>
                        )}
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setUnlockPromptOpen(false);
                              setUnlockError(null);
                            }}
                            className="px-3 py-1.5 rounded-lg border border-[#D8DFD8] bg-white text-[11px] font-bold text-[#3B443B] cursor-pointer"
                          >
                            {isAr ? 'إلغاء' : 'Cancel'}
                          </button>
                          <button
                            type="submit"
                            disabled={unlocking}
                            className="px-3.5 py-1.5 rounded-lg bg-[#3B443B] hover:bg-[#2E362E] text-white text-[11px] font-extrabold flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            <Unlock className="w-3.5 h-3.5 text-[#4ADE80]" />
                            <span>
                              {unlocking
                                ? isAr
                                  ? 'جاري التحقق...'
                                  : 'Unlocking...'
                                : isAr
                                  ? 'تأكيد فك الحظر'
                                  : 'Confirm Unlock'}
                            </span>
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}
              </div>
            )}

            {errorMsg && (
              <div className="mb-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm font-semibold flex items-start gap-2.5">
                <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p>{errorMsg}</p>
                  {!isDeviceLocked &&
                    lockState.failedAttempts > 0 &&
                    !isAdminBypassTyped && (
                      <p className="text-[11px] text-rose-700 font-bold">
                        {isAr
                          ? `محاولات غير ناجحة: ${lockState.failedAttempts} من ${MAX_FAILED_ATTEMPTS}`
                          : `Failed attempts: ${lockState.failedAttempts} of ${MAX_FAILED_ATTEMPTS}`}
                      </p>
                    )}
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label
                  htmlFor="login-facility"
                  className="block text-xs font-bold text-[#3B443B] mb-1.5"
                >
                  {t(lang, 'facilityLabel')}
                </label>
                <select
                  id="login-facility"
                  defaultValue="Pullman Zamzam Makkah"
                  className="w-full min-h-[48px] px-4 py-3 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] text-[#3B443B] text-xs sm:text-sm font-bold focus:outline-none focus:ring-2 focus:ring-[#4ADE80]/55 focus:border-[#3B443B] transition"
                >
                  <option value="Pullman Zamzam Makkah">
                    فندق بولمان زمزم مكة | Pullman Zamzam Makkah
                  </option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="login-identifier"
                  className="block text-xs font-bold text-[#3B443B] mb-1.5"
                >
                  {t(lang, 'identifierLabel')}
                </label>
                <input
                  type="text"
                  id="login-identifier"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  autoComplete="username"
                  spellCheck={false}
                  className="w-full min-h-[48px] px-4 py-3 rounded-xl border border-[#D8DFD8] bg-white text-[#3B443B] text-sm font-semibold placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#4ADE80]/55 focus:border-[#3B443B] transition"
                  placeholder={t(lang, 'identifierPlaceholder')}
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <label
                    htmlFor="login-secret"
                    className="block text-xs font-bold text-[#3B443B]"
                  >
                    {t(lang, 'secretLabel')}
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setRecoveryIdentifier(identifier);
                      setRecoverySent(false);
                      setRecoveryError(null);
                      setRecoveryOpen(true);
                    }}
                    className="text-[11.5px] font-bold text-[#3B443B] hover:text-[#16A34A] hover:underline cursor-pointer transition"
                  >
                    {isAr ? 'نسيت كلمة المرور؟' : 'Forgot Password?'}
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showSecret ? 'text' : 'password'}
                    id="login-secret"
                    value={secret}
                    onChange={(e) => setSecret(e.target.value)}
                    disabled={isFormBlocked}
                    autoComplete="current-password"
                    className="w-full min-h-[48px] px-4 py-3 pe-12 rounded-xl border border-[#D8DFD8] bg-white text-[#3B443B] text-sm font-semibold placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#4ADE80]/55 focus:border-[#3B443B] disabled:bg-slate-100 disabled:text-slate-400 transition"
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret((prev) => !prev)}
                    aria-label="Show or hide password"
                    className="absolute inset-y-0 end-2 flex items-center px-2.5 text-slate-400 hover:text-[#3B443B] cursor-pointer"
                  >
                    {showSecret ? (
                      <EyeOff className="w-5 h-5" />
                    ) : (
                      <Eye className="w-5 h-5" />
                    )}
                  </button>
                </div>
              </div>

              {/* Official Pullman Deep Slate Olive-Green (#3B443B) Primary Sign-In Button with Vibrant Mint Accent */}
              <button
                type="submit"
                disabled={submitting || isFormBlocked}
                className="w-full min-h-[52px] py-3.5 px-5 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] active:bg-[#252C25] active:scale-[0.99] border border-[#4ADE80]/40 hover:border-[#4ADE80] disabled:opacity-55 text-white font-extrabold text-sm shadow-[0_8px_22px_rgba(59,68,59,0.24)] transition-all flex items-center justify-center gap-2.5 cursor-pointer mt-2"
              >
                {submitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 text-[#4ADE80] animate-spin" />
                    <span>
                      {isAr
                        ? 'جاري التحقق من الحساب السحابي...'
                        : 'Verifying cloud account...'}
                    </span>
                  </>
                ) : isFormBlocked ? (
                  <>
                    <Lock className="w-4 h-4 text-[#4ADE80]" />
                    <span>
                      {isAr
                        ? `مقفول مؤقتاً (${formatCountdown(remainingLockMs)})`
                        : `Locked (${formatCountdown(remainingLockMs)})`}
                    </span>
                  </>
                ) : (
                  <>
                    <span>{t(lang, 'signInButton')}</span>
                    <ArrowRight className="w-4 h-4 text-[#4ADE80] rtl:rotate-180" />
                  </>
                )}
              </button>
            </form>

            <div className="my-4 flex items-center gap-3">
              <div className="flex-1 h-px bg-[#D8DFD8]" />
              <span className="text-[11px] font-bold text-[#4B5563]">
                {isAr ? 'أو' : 'OR'}
              </span>
              <div className="flex-1 h-px bg-[#D8DFD8]" />
            </div>

            <button
              type="button"
              disabled={googleConnecting}
              onClick={handleGoogleSignIn}
              className="w-full min-h-[48px] py-3 px-4 rounded-xl border border-[#D8DFD8] bg-white hover:bg-[#F4F6F4] hover:border-[#3B443B]/45 text-[#3B443B] font-extrabold text-xs sm:text-sm transition flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
              </svg>
              <span>
                {googleConnecting
                  ? isAr
                    ? 'جاري التحقق عبر Google...'
                    : 'Signing in with Google...'
                  : isAr
                    ? 'الدخول الموحد بحساب Google المعتمد'
                    : 'Unified Sign-in with Google'}
              </span>
            </button>

            <p className="text-[11px] text-center text-[#4B5563] mt-2">
              {isAr
                ? 'متاح لجميع موظفي ومشرفي ومديري السلامة المسجلة بريداتهم في النظام.'
                : 'Direct one-tap access for all staff accounts with registered Google email.'}
            </p>

            <div className="mt-5 pt-4 border-t border-[#D8DFD8] flex flex-wrap items-center justify-center gap-4 text-center">
              {onTriggerCloudSync && (
                <button
                  type="button"
                  onClick={onTriggerCloudSync}
                  disabled={isSyncingCloud}
                  className="inline-flex items-center gap-1.5 text-xs text-[#3B443B] hover:text-[#16A34A] font-bold transition cursor-pointer"
                >
                  {isSyncingCloud || cloudSyncStatus === 'syncing' ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#4ADE80]" />
                  ) : (
                    <Cloud className="w-3.5 h-3.5 text-[#3B443B]" />
                  )}
                  <span>
                    {isSyncingCloud || cloudSyncStatus === 'syncing'
                      ? isAr
                        ? 'جاري تحديث الحسابات...'
                        : 'Syncing accounts...'
                      : isAr
                        ? 'مزامنة الحسابات السحابية'
                        : 'Sync Cloud Accounts'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  onResetCache();
                }}
                className="inline-flex items-center gap-1.5 text-xs text-[#4B5563] hover:text-[#3B443B] font-semibold transition cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{t(lang, 'resetLoginCache')}</span>
              </button>
            </div>
          </div>

          {/* Official Footer Text */}
          <footer className="mt-6 pt-4 border-t border-[#D8DFD8] text-center">
            <p
              dir="ltr"
              className="text-[11px] font-bold tracking-wide text-[#4B5563] inline-flex flex-wrap items-center justify-center gap-1.5"
            >
              <span>Pullman Zamzam Makkah — Safety Department</span>
              <span aria-hidden="true" className="text-[#4ADE80]">
                |
              </span>
              <span dir="rtl">إدارة السلامة</span>
            </p>
          </footer>
        </div>
      </main>

      {recoveryOpen && (
        <div className="fixed inset-0 z-50 bg-[#3B443B]/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#D8DFD8] shadow-2xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b-2 border-[#4ADE80] bg-[#3B443B] text-white">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#4ADE80]/20 border border-[#4ADE80]/45 flex items-center justify-center">
                  <KeyRound className="w-4 h-4 text-[#4ADE80]" />
                </div>
                <h3 className="text-base font-extrabold text-white">
                  {isAr
                    ? 'استعادة كلمة المرور المفقودة'
                    : 'Recover Lost Password'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRecoveryOpen(false)}
                aria-label="Close modal"
                className="p-2 rounded-xl text-[#D6DFD7] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {recoverySent ? (
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-2">
                  <div className="flex items-center gap-2 font-extrabold text-sm">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>
                      {isAr
                        ? 'تم تسجيل طلب الاستعادة'
                        : 'Recovery Request Logged'}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed">
                    {isAr
                      ? 'تم إرسال تنبيه لمدير السلامة لإصدار رمز دخول مؤقت جديد لحسابك. كما يمكنك الدخول فوراً عبر زر Google إذا كان بريدك الشخصي مرتبطاً بالنظام.'
                      : 'An alert has been sent to the Safety Manager to issue a temporary PIN for your account. You can also sign in directly via Google if your personal email is linked.'}
                  </p>
                </div>
              ) : (
                <form
                  onSubmit={handleRecoverySubmit}
                  noValidate
                  className="space-y-4"
                >
                  <p className="text-xs text-[#4B5563] leading-relaxed">
                    {isAr
                      ? 'إذا فقدت كلمة المرور، يمكنك الدخول مباشرة بحساب Google المرتبط، أو إرسال إشعار فوري لمدير السلامة لتوليد رمز مؤقت جديد لك.'
                      : 'If you lost your password, you can sign in via your linked Google account or send an instant reset request to the Safety Manager to generate a temporary PIN.'}
                  </p>

                  {recoveryError && (
                    <p className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
                      {recoveryError}
                    </p>
                  )}

                  <div>
                    <label
                      htmlFor="recovery-identifier"
                      className="block text-xs font-bold text-[#3B443B] mb-1.5"
                    >
                      {isAr
                        ? 'الرقم الوظيفي / اسم المستخدم / البريد الإلكتروني'
                        : 'Employee ID / Username / Email'}
                    </label>
                    <input
                      id="recovery-identifier"
                      type="text"
                      value={recoveryIdentifier}
                      onChange={(e) => {
                        setRecoveryIdentifier(e.target.value);
                        if (recoveryError) setRecoveryError(null);
                      }}
                      placeholder="e.g. 3003 or name@gmail.com"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#4ADE80]/55 focus:border-[#3B443B]"
                    />
                  </div>

                  <div className="flex justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      onClick={() => setRecoveryOpen(false)}
                      className="px-4 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-bold text-[#3B443B] cursor-pointer"
                    >
                      {isAr ? 'إغلاق' : 'Close'}
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-xs font-extrabold cursor-pointer"
                    >
                      {isAr
                        ? 'إرسال طلب استعادة للمدير'
                        : 'Request Manager Reset'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
