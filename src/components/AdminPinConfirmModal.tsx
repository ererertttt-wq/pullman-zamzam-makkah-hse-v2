import { type FormEvent, useEffect, useState } from 'react';
import {
  Ban,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LockOpen,
  ShieldAlert,
  X,
} from 'lucide-react';
import { getFirebaseAuthIdToken } from '../services/googleAuth';
import type { Language } from '../types';

export type AdminPinActionKind = 'unlock_record' | 'void_record';

export interface AdminPinConfirmRequest {
  action: AdminPinActionKind;
  recordId: string;
  recordTitle: string;
  recordTypeLabel: string;
  defaultAdminId?: string;
  requireReason?: boolean;
  onVerified: (result: {
    actorId: string;
    loginId: string;
    reason?: string;
  }) => Promise<void> | void;
}

interface AdminPinConfirmModalProps {
  request: AdminPinConfirmRequest | null;
  lang: Language;
  onClose: () => void;
}

export function AdminPinConfirmModal({
  request,
  lang,
  onClose,
}: AdminPinConfirmModalProps) {
  const isAr = lang === 'ar';
  const [adminId, setAdminId] = useState(request?.defaultAdminId || '3569');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (request) {
      setAdminId(
        request.defaultAdminId === '0000' || request.defaultAdminId === '3569'
          ? request.defaultAdminId
          : '3569'
      );
      setPin('');
      setShowPin(false);
      setReason('');
      setErrorMsg(null);
      setBusy(false);
    }
  }, [request]);

  if (!request) return null;

  const isVoidAction = request.action === 'void_record';

  const handleSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (busy) return;
    setErrorMsg(null);

    const cleanId = adminId.trim();
    const cleanPin = pin.trim();
    const cleanReason = reason.trim();

    if (!cleanId || !cleanPin) {
      setErrorMsg(
        isAr
          ? 'يرجى إدخال الرقم الوظيفي (3569 أو 0000) والرقم السري (PIN) لإتمام التحقق.'
          : 'Please enter Manager/Support ID (3569 or 0000) and PIN.'
      );
      return;
    }

    if (request.requireReason && cleanReason.length < 4) {
      setErrorMsg(
        isAr
          ? 'يرجى كتابة سبب إلغاء السجل المعتمد (4 أحرف على الأقل).'
          : 'Please provide a clear cancellation reason (at least 4 characters).'
      );
      return;
    }

    setBusy(true);
    try {
      const idToken = await getFirebaseAuthIdToken();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }

      const res = await fetch('/api/auth/verify-admin-action', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          adminId: cleanId,
          pin: cleanPin,
          action: request.action,
          recordId: request.recordId,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        verified?: boolean;
        actorId?: string;
        loginId?: string;
        error?: string;
      };

      if (!res.ok || !data.verified) {
        setErrorMsg(
          data.error ||
            (isAr
              ? 'فشل التحقق الأمني من الخادم: الرقم الوظيفي أو الرقم السري غير صحيح.'
              : 'Server verification failed: invalid Manager/Support ID or PIN.')
        );
        return;
      }

      await request.onVerified({
        actorId: data.actorId || (cleanId === '0000' ? 'core-sup-0000' : 'core-mgr-3569'),
        loginId: data.loginId || cleanId,
        reason: cleanReason || undefined,
      });
      onClose();
    } catch {
      setErrorMsg(
        isAr
          ? 'تعذر الاتصال بخادم التحقق الأمني. يرجى المحاولة مجدداً.'
          : 'Unable to reach security verification server.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[95] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => {
        if (!busy) onClose();
      }}
    >
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl border border-[#DCE3DC] shadow-2xl w-full max-w-md overflow-hidden"
      >
        <div
          className={`px-5 py-4 flex items-center justify-between gap-3 text-white ${
            isVoidAction ? 'bg-[#7F1D1D]' : 'bg-[#3B443B]'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              {isVoidAction ? (
                <Ban className="w-5 h-5 text-rose-200" />
              ) : (
                <LockOpen className="w-5 h-5 text-[#4ADE80]" />
              )}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                {isVoidAction
                  ? isAr
                    ? 'إلغاء سجل معتمد (تحويل إلى سجل ملغى)'
                    : 'Void Approved Record'
                  : isAr
                    ? 'التحقق الأمني لفك قفل سجل معتمد'
                    : 'Verify PIN to Unlock Approved Record'}
              </h3>
              <p className="text-[11px] text-white/80">
                {isAr
                  ? 'يتطلب تحققاً فعلياً من الرقم السري للمدير (3569) أو الدعم (0000)'
                  : 'Requires server-side Manager (3569) or Support (0000) PIN verification'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/15 text-white cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="rounded-xl bg-[#F4F6F4] border border-[#DCE3DC] p-3 space-y-1">
            <p className="text-[11px] font-bold text-[#5A655A]">
              {request.recordTypeLabel}
            </p>
            <p className="text-xs sm:text-sm font-extrabold text-[#1E251E] break-words">
              {request.recordTitle}
            </p>
            <p className="text-[11px] font-mono text-[#5A655A]">
              {request.recordId}
            </p>
          </div>

          {isVoidAction && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 font-semibold leading-relaxed">
              {isAr
                ? 'لن يتم حذف السجل المعتمد نهائياً؛ سيتم تحويل حالته إلى «سجل ملغى» وإظهاره في الأرشيف فقط دون أي تأثير على أداء الموظف أو نقاط الانضباط.'
                : 'Approved records are never hard-deleted. This record will be marked "Voided" in Archive only with zero impact on employee performance.'}
            </div>
          )}

          {request.requireReason && (
            <div className="space-y-1.5">
              <label className="block text-xs font-extrabold text-[#3B443B]">
                {isAr ? 'سبب الإلغاء الرسمي *' : 'Official Cancellation Reason *'}
              </label>
              <textarea
                rows={2}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder={
                  isAr
                    ? 'اكتب سبب تحويل السجل المعتمد إلى سجل ملغى...'
                    : 'Enter reason for voiding this approved record...'
                }
                className="w-full px-3 py-2 rounded-xl border border-[#CBD5CC] text-xs sm:text-sm font-semibold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-extrabold text-[#3B443B]">
                {isAr ? 'رقم المدير / الدعم *' : 'Admin ID *'}
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={adminId}
                onChange={(e) => {
                  setAdminId(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="3569 / 0000"
                className="w-full px-3 py-2.5 rounded-xl border border-[#CBD5CC] text-sm font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-extrabold text-[#3B443B]">
                {isAr ? 'الرقم السري (PIN) *' : 'Security PIN *'}
              </label>
              <div className="relative">
                <input
                  type={showPin ? 'text' : 'password'}
                  value={pin}
                  onChange={(e) => {
                    setPin(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="••••••••"
                  autoFocus
                  className="w-full px-3 py-2.5 pe-10 rounded-xl border border-[#CBD5CC] text-sm font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                />
                <button
                  type="button"
                  onClick={() => setShowPin((prev) => !prev)}
                  className="absolute inset-y-0 end-2 flex items-center px-1.5 text-slate-400 hover:text-[#3B443B] cursor-pointer"
                >
                  {showPin ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2.5 text-xs font-bold text-rose-800 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#EEF2EE]">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#CBD5CC] bg-white hover:bg-[#F4F6F4] text-xs font-bold text-[#3B443B] cursor-pointer disabled:opacity-50"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={busy}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-extrabold cursor-pointer disabled:opacity-60 ${
                isVoidAction
                  ? 'bg-rose-700 hover:bg-rose-800'
                  : 'bg-[#3B443B] hover:bg-[#2E362E]'
              }`}
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <KeyRound className="w-4 h-4 text-[#4ADE80]" />
              )}
              <span>
                {busy
                  ? isAr
                    ? 'جاري التحقق من الخادم...'
                    : 'Verifying...'
                  : isVoidAction
                    ? isAr
                      ? 'تأكيد التحويل إلى سجل ملغى'
                      : 'Confirm Void Record'
                    : isAr
                      ? 'تأكيد وفك القفل'
                      : 'Verify & Unlock'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
