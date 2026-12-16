import {
  CheckCircle2,
  LogOut,
  Mail,
  Save,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { getUserRoleLabel } from '../i18n';
import type { GoogleAccountSession, Language, UserAccount } from '../types';
import { canManageRecords } from '../utils/permissions';

interface EmailAccountModalProps {
  open: boolean;
  lang: Language;
  activeUser: UserAccount;
  googleSession: GoogleAccountSession | null;
  hasActiveToken: boolean;
  connecting: boolean;
  errorMsg: string | null;
  onClose: () => void;
  onSavePersonalEmail: (email: string) => string | null;
  onConnectAndLink: () => void;
  onDisconnectSession: () => void;
  onOpenCompose: () => void;
}

export function EmailAccountModal({
  open,
  lang,
  activeUser,
  googleSession,
  hasActiveToken,
  connecting,
  errorMsg,
  onClose,
  onSavePersonalEmail,
  onConnectAndLink,
  onDisconnectSession,
  onOpenCompose,
}: EmailAccountModalProps) {
  const [emailInput, setEmailInput] = useState(activeUser.email || '');
  const [localError, setLocalError] = useState<string | null>(null);
  const [savedSuccess, setSavedSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setEmailInput(activeUser.email || '');
      setLocalError(null);
      setSavedSuccess(null);
    }
  }, [open, activeUser.id]);

  useEffect(() => {
    if (open) {
      setEmailInput(activeUser.email || '');
    }
  }, [open, activeUser.email]);

  if (!open) return null;

  const handleSaveManualEmail = (ev: FormEvent) => {
    ev.preventDefault();
    setLocalError(null);
    setSavedSuccess(null);

    const err = onSavePersonalEmail(emailInput);
    if (err) {
      setLocalError(err);
      return;
    }

    setSavedSuccess(
      emailInput.trim()
        ? lang === 'ar'
          ? 'تم حفظ البريد الإلكتروني الشخصي في حسابك بنجاح.'
          : 'Personal email saved to your account.'
        : lang === 'ar'
          ? 'تمت إزالة البريد الإلكتروني من الحساب.'
          : 'Personal email removed from your account.'
    );
  };

  const handleClearEmail = () => {
    setLocalError(null);
    setSavedSuccess(null);
    const err = onSavePersonalEmail('');
    if (err) {
      setLocalError(err);
      return;
    }
    setEmailInput('');
    setSavedSuccess(
      lang === 'ar'
        ? 'تمت إزالة البريد الإلكتروني من الحساب.'
        : 'Personal email removed from your account.'
    );
  };

  const combinedError = localError || errorMsg;

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl navy-surface flex items-center justify-center shrink-0">
              <Mail className="w-4 h-4 text-[#4ADE80]" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-slate-900 truncate">
                {lang === 'ar'
                  ? 'البريد الإلكتروني الشخصي وربط Gmail'
                  : 'Personal Email & Gmail Link'}
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {activeUser.name} · {getUserRoleLabel(lang, activeUser)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          {combinedError && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
              {combinedError}
            </div>
          )}

          {savedSuccess && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold">
              {savedSuccess}
            </div>
          )}

          <form
            onSubmit={handleSaveManualEmail}
            noValidate
            autoComplete="off"
            className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700">
                {lang === 'ar'
                  ? 'البريد الإلكتروني الشخصي للحساب:'
                  : 'Account Personal Email:'}
              </span>
              {activeUser.email ? (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'محفوظ' : 'Saved'}</span>
                </span>
              ) : (
                <span className="text-xs font-bold text-[#4B5563]">
                  {lang === 'ar' ? 'غير مضاف بعد' : 'Not added yet'}
                </span>
              )}
            </div>

            <div>
              <label
                htmlFor="personal-email-input"
                className="sr-only"
              >
                {lang === 'ar' ? 'البريد الإلكتروني الشخصي' : 'Personal Email'}
              </label>
              <input
                id="personal-email-input"
                type="email"
                dir="ltr"
                autoComplete="off"
                value={emailInput}
                onChange={(e) => {
                  setEmailInput(e.target.value);
                  if (localError) setLocalError(null);
                  if (savedSuccess) setSavedSuccess(null);
                }}
                placeholder="name@gmail.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-mono-tabular font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl navy-surface text-white text-xs font-extrabold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5 text-[#4ADE80]" />
                <span>
                  {lang === 'ar' ? 'حفظ البريد الشخصي' : 'Save Personal Email'}
                </span>
              </button>

              {activeUser.email && (
                <button
                  type="button"
                  onClick={handleClearEmail}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'إزالة البريد' : 'Remove'}</span>
                </button>
              )}
            </div>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              {lang === 'ar'
                ? 'يمكن للمدير والمشرف والموظف إضافة أي بريد شخصي (Gmail أو Outlook أو غيره) لاستلام التقارير والإشعارات وتسجيل الدخول.'
                : 'Manager, Supervisor, and Officers can save any personal email (Gmail, Outlook, etc.) for report routing, alerts, and login.'}
            </p>
          </form>

          <div className="p-4 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#3B443B]">
                <ShieldCheck className="w-4 h-4 text-[#3B443B]" />
                <span>
                  {lang === 'ar' ? 'جلسة الإرسال عبر Gmail' : 'Gmail Sending Session'}
                </span>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 text-[11px] font-bold ${
                  hasActiveToken ? 'text-emerald-700' : 'text-slate-600'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    hasActiveToken ? 'bg-emerald-500' : 'bg-slate-400'
                  }`}
                />
                <span>
                  {hasActiveToken
                    ? lang === 'ar'
                      ? 'متصل الآن'
                      : 'Connected'
                    : lang === 'ar'
                      ? 'غير متصل في الجلسة الحالية'
                      : 'Not connected in session'}
                </span>
              </span>
            </div>

            {googleSession && (
              <p className="text-xs text-slate-700">
                {lang === 'ar'
                  ? `الحساب المتصل حالياً: ${googleSession.displayName} (${googleSession.email})`
                  : `Active Google session: ${googleSession.displayName} (${googleSession.email})`}
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              disabled={connecting}
              onClick={onConnectAndLink}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-900 font-extrabold text-xs sm:text-sm shadow-xs cursor-pointer disabled:opacity-60"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              <span>
                {connecting
                  ? lang === 'ar'
                    ? 'جاري الربط مع Google...'
                    : 'Connecting Google...'
                  : activeUser.email
                    ? lang === 'ar'
                      ? 'ربط / تحديث عبر Google'
                      : 'Link / Update via Google'
                    : lang === 'ar'
                      ? 'ربط تلقائي عبر Google'
                      : 'Auto-Link via Google'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenCompose}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl navy-surface text-white font-bold text-xs sm:text-sm cursor-pointer"
            >
              <Send className="w-4 h-4 text-[#4ADE80]" />
              <span>
                {canManageRecords(activeUser)
                  ? lang === 'ar'
                    ? 'إرسال بريد / تعميم جماعي'
                    : 'Send Email / Broadcast'
                  : lang === 'ar'
                    ? 'إرسال بريد'
                    : 'Send Email'}
              </span>
            </button>

            {(hasActiveToken || googleSession) && (
              <button
                type="button"
                onClick={onDisconnectSession}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'فصل الجلسة' : 'Disconnect'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
