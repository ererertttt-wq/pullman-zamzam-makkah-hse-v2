import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Link2,
  Mail,
  Send,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { getUserRoleLabel } from '../i18n';
import {
  buildGmailWebComposeUrl,
  buildMailtoUrl,
  parseRecipientEmails,
} from '../services/gmailService';
import type {
  EmailDraft,
  GoogleAccountSession,
  Language,
  UserAccount,
} from '../types';
import {
  canManageRecords,
  getOperationalStaffUsers,
} from '../utils/permissions';

interface EmailSendConfirmModalProps {
  open: boolean;
  lang: Language;
  activeUser?: UserAccount | null;
  initialDraft: EmailDraft | null;
  users: UserAccount[];
  googleSession: GoogleAccountSession | null;
  hasActiveToken: boolean;
  connecting: boolean;
  sending: boolean;
  errorMsg: string | null;
  onClose: () => void;
  onConnectGmail: () => void;
  onConfirmSend: (draft: EmailDraft) => void;
}

interface BroadcastTemplateItem {
  id: 'trial_launch' | 'official_ready' | 'attendance_reminder';
  chipLabelAr: string;
  chipLabelEn: string;
  subject: string;
  buildBody: (origin: string) => string;
}

const BROADCAST_TEMPLATES: BroadcastTemplateItem[] = [
  {
    id: 'trial_launch',
    chipLabelAr: 'ترحيب وتشغيل تجريبي حتى 30/12/2026',
    chipLabelEn: 'Welcome & Trial Launch (Until 30/12/2026)',
    subject:
      'إطلاق النظام الإلكتروني لإدارة السلامة والصحة المهنية (HSE) — فندق بولمان زمزم مكة',
    buildBody: (origin) =>
      `السلام عليكم ورحمة الله وبركاته،\n\nمرحباً بكم، معكم الدعم الفني لتطبيق قسم السلامة والصحة المهنية (HSE) في فندق بولمان زمزم مكة.\n\nنفيدكم بأن الموقع والتطبيق متاح الآن للعمل والتشغيل التجريبي حتى تاريخ 30/12/2026، لتسجيل تحضير الشفت، الجولات التفتيشية، الحالات الإسعافية، وتسليم العهدة.\n\nرابط الدخول المباشر:\n${origin}\n\nلأي ملاحظات فنية يرجى التواصل معنا.\n\nمع التحية،\nالدعم الفني | إدارة السلامة والصحة المهنية — فندق بولمان زمزم مكة`,
  },
  {
    id: 'official_ready',
    chipLabelAr: 'إعلان الجاهزية الكاملة للعمل',
    chipLabelEn: 'Official Full Readiness Announcement',
    subject:
      'اعتماد التشغيل الرسمي لتطبيق إدارة السلامة (HSE) — فندق بولمان زمزم مكة',
    buildBody: (origin) =>
      `السلام عليكم ورحمة الله وبركاته،\n\nمرحباً بكم، معكم الدعم الفني لتطبيق قسم السلامة والصحة المهنية (HSE).\n\nنحيطكم علماً بأن الموقع جاهز ومتاح الآن للعمل الرسمي الكامل لجميع الورديات.\n\nرابط الدخول المباشر:\n${origin}\n\nمع التحية،\nالدعم الفني | إدارة السلامة والصحة المهنية — فندق بولمان زمزم مكة`,
  },
  {
    id: 'attendance_reminder',
    chipLabelAr: 'تذكير بتسجيل التحضير والجولات',
    chipLabelEn: 'Attendance & Rounds Reminder',
    subject: 'تذكير: تسجيل تحضير الشفت والجولات الميدانية — قسم السلامة',
    buildBody: (origin) =>
      `السلام عليكم ورحمة الله وبركاته،\n\nتذكير ودي من الدعم الفني وإدارة السلامة بضرورة تسجيل تحضير الشفت والجولات الميدانية وتسليم العهدة عبر النظام الإلكتروني أولاً بأول:\n${origin}\n\nمع التحية،\nالدعم الفني | إدارة السلامة والصحة المهنية`,
  },
];

export function EmailSendConfirmModal({
  open,
  lang,
  activeUser,
  initialDraft,
  users,
  googleSession,
  hasActiveToken,
  connecting,
  sending,
  errorMsg,
  onClose,
  onConnectGmail,
  onConfirmSend,
}: EmailSendConfirmModalProps) {
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [broadcastNotice, setBroadcastNotice] = useState<string | null>(null);
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);

  // Strictly accessible to Technical Support (0000) and Safety Manager (3569)
  const canBroadcast = useMemo(
    () => canManageRecords(activeUser),
    [activeUser]
  );

  // Operational staff emails always exclude Technical Support (0000)
  const operationalLinkedUsers = useMemo(
    () =>
      getOperationalStaffUsers(users).filter((u) => Boolean(u.email?.trim())),
    [users]
  );

  const allStaffEmails = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const member of operationalLinkedUsers) {
      const email = member.email?.trim() || '';
      if (!email) continue;
      const key = email.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        list.push(email);
      }
    }
    return list;
  }, [operationalLinkedUsers]);

  const parsedRecipients = useMemo(() => parseRecipientEmails(to), [to]);

  useEffect(() => {
    if (open && initialDraft) {
      setTo(initialDraft.to || '');
      setSubject(initialDraft.subject || '');
      setBodyText(initialDraft.bodyText || '');
      setLocalError(null);
      setBroadcastNotice(null);
      setActiveTemplateId(null);
    }
  }, [open, initialDraft]);

  if (!open || !initialDraft) return null;

  const isAr = lang === 'ar';

  const handleSelectAllStaff = (): boolean => {
    setLocalError(null);
    if (allStaffEmails.length === 0) {
      setBroadcastNotice(
        isAr
          ? 'لا توجد عناوين بريد إلكتروني مسجلة للموظفين حالياً. يمكنك إضافة بريد كل موظف من شاشة إدارة الموظفين أو إدخال العناوين يدوياً أدناه.'
          : 'No registered employee emails found yet. Add staff emails in User Management or type recipients manually below.'
      );
      return false;
    }
    setTo(allStaffEmails.join(', '));
    setBroadcastNotice(
      isAr
        ? `تم تحديد جميع الموظفين المسجلين (${allStaffEmails.length} بريد إلكتروني — باستثناء حساب الدعم الفني 0000).`
        : `Selected all registered employees (${allStaffEmails.length} email address(es), excluding 0000).`
    );
    return true;
  };

  const handleApplyTemplate = (tpl: BroadcastTemplateItem) => {
    setLocalError(null);
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : '';
    setSubject(tpl.subject);
    setBodyText(tpl.buildBody(origin));
    setActiveTemplateId(tpl.id);
    handleSelectAllStaff();
  };

  const handleToggleRecipientChip = (email: string) => {
    setLocalError(null);
    setBroadcastNotice(null);
    const cleanEmail = email.trim();
    if (!cleanEmail) return;
    const current = parseRecipientEmails(to).valid;
    const exists = current.some(
      (item) => item.toLowerCase() === cleanEmail.toLowerCase()
    );
    if (exists) {
      setTo(
        current
          .filter((item) => item.toLowerCase() !== cleanEmail.toLowerCase())
          .join(', ')
      );
    } else {
      setTo([...current, cleanEmail].join(', '));
    }
  };

  const handleSubmit = (ev: FormEvent) => {
    ev.preventDefault();
    setLocalError(null);

    if (!hasActiveToken) {
      setLocalError(
        isAr
          ? 'يرجى ربط حساب Gmail في الجلسة الحالية أولاً لتأكيد صلاحية الإرسال.'
          : 'Please connect your Gmail account for this session first.'
      );
      return;
    }

    const { valid, invalid } = parseRecipientEmails(to);
    if (valid.length === 0 || invalid.length > 0) {
      setLocalError(
        invalid.length > 0
          ? isAr
            ? `يوجد بريد إلكتروني غير صحيح في القائمة: ${invalid.join('، ')}`
            : `Invalid email address(es): ${invalid.join(', ')}`
          : isAr
            ? 'يرجى إدخال بريد إلكتروني صحيح للمستلم أو اختياره من القائمة.'
            : 'Please enter a valid recipient email or pick staff members below.'
      );
      return;
    }

    if (!subject.trim() || !bodyText.trim()) {
      setLocalError(
        isAr
          ? 'عنوان الرسالة ومحتواها مطلوبان قبل الإرسال.'
          : 'Subject and message body are required.'
      );
      return;
    }

    onConfirmSend({
      to: valid.join(', '),
      subject: subject.trim(),
      bodyText: bodyText.trim(),
      contextLabel: initialDraft.contextLabel,
    });
  };

  const activeError = localError || errorMsg;

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-[#D5DDD6] shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#D5DDD6] navy-surface text-white shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/10 border border-[#4ADE80]/40 flex items-center justify-center shrink-0">
              <Mail className="w-4 h-4 text-[#4ADE80]" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-white truncate">
                {isAr
                  ? 'تأكيد إرسال بريد / تعميم عبر Gmail'
                  : 'Confirm Gmail Broadcast & Send'}
              </h3>
              {initialDraft.contextLabel && (
                <p className="text-[11px] text-[#4ADE80] font-bold truncate">
                  {initialDraft.contextLabel}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          {activeError && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold">
              {activeError}
            </div>
          )}

          {/* Quick Group Broadcast & One-Click Templates (Strictly for 0000 & 3569) */}
          {canBroadcast && (
            <div className="p-4 rounded-xl border border-[#B7E8C7] bg-[#EEFBF2]/80 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#1B241D]">
                  <Sparkles className="w-4 h-4 text-[#2D6A42] shrink-0" />
                  <span>
                    {isAr
                      ? 'قوالب التعميم السريع والإرسال الجماعي للموظفين'
                      : 'Quick Group Broadcast & Staff Email Templates'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleSelectAllStaff}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#3B443B] hover:bg-[#2E362E] text-white text-[11px] font-extrabold shadow-xs transition cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5 text-[#4ADE80]" />
                  <span>
                    {isAr
                      ? `تحديد جميع الموظفين (إرسال جماعي)${allStaffEmails.length > 0 ? ` · ${allStaffEmails.length}` : ''}`
                      : `Select All Staff (Group Broadcast)${allStaffEmails.length > 0 ? ` · ${allStaffEmails.length}` : ''}`}
                  </span>
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {BROADCAST_TEMPLATES.map((tpl) => {
                  const isSelected = activeTemplateId === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => handleApplyTemplate(tpl)}
                      className={`px-3 py-2 rounded-xl text-[11px] font-extrabold border transition cursor-pointer text-start ${
                        isSelected
                          ? 'bg-[#2D3A33] text-[#4ADE80] border-[#2D3A33] shadow-xs'
                          : 'bg-white hover:bg-[#E6ECE7] text-[#242B25] border-[#B7E8C7]'
                      }`}
                    >
                      {isAr ? tpl.chipLabelAr : tpl.chipLabelEn}
                    </button>
                  );
                })}
              </div>

              {broadcastNotice && (
                <p className="text-[11px] font-bold text-[#1F4D2F] bg-white/80 border border-[#B7E8C7] rounded-lg px-3 py-1.5">
                  {broadcastNotice}
                </p>
              )}
            </div>
          )}

          {/* Sender Gmail session status */}
          <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="text-xs space-y-0.5">
              <p className="font-bold text-slate-700">
                {isAr ? 'حساب المرسل (Gmail):' : 'Sender Gmail Account:'}
              </p>
              {hasActiveToken && googleSession ? (
                <p className="inline-flex items-center gap-1.5 text-emerald-700 font-extrabold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{googleSession.email}</span>
                </p>
              ) : (
                <p className="text-[#4B5563] font-semibold">
                  {isAr
                    ? 'غير متصل بعد — اضغط للاتصال بـ Gmail'
                    : 'Not connected yet — click to connect Gmail'}
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={connecting}
              onClick={onConnectGmail}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-xs font-extrabold cursor-pointer shrink-0 disabled:opacity-60"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>
                {connecting
                  ? isAr
                    ? 'جاري الاتصال...'
                    : 'Connecting...'
                  : hasActiveToken
                    ? isAr
                      ? 'تغيير الحساب'
                      : 'Switch Account'
                    : isAr
                      ? 'الاتصال بـ Gmail'
                      : 'Connect Gmail'}
              </span>
            </button>
          </div>

          {/* Recipient quick-picks (always excludes 0000) */}
          {operationalLinkedUsers.length > 0 && (
            <div>
              <p className="text-[11px] font-bold text-slate-500 mb-1.5">
                {isAr
                  ? 'اختيار سريع من الموظفين المرتبطين (انقر للإضافة أو الإزالة):'
                  : 'Quick-pick linked staff emails (click to add/remove):'}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {operationalLinkedUsers.map((member) => {
                  const memberEmail = member.email?.trim() || '';
                  const selected = parsedRecipients.valid.some(
                    (e) => e.toLowerCase() === memberEmail.toLowerCase()
                  );
                  return (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => handleToggleRecipientChip(memberEmail)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
                        selected
                          ? 'navy-surface text-white border-[#2D3A33]'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {member.name.split('|')[0].trim()} (
                      {getUserRoleLabel(lang, member)})
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="gmail-to"
                className="block text-xs font-bold text-slate-700"
              >
                {isAr
                  ? 'إلى (البريد الإلكتروني للمستلمين — افصل بفاصلة للإرسال الجماعي)'
                  : 'To (Recipient Emails — comma-separated for group broadcast)'}
              </label>
              {parsedRecipients.valid.length > 0 && (
                <span className="text-[11px] font-extrabold text-[#2D6A42] font-mono-tabular">
                  {isAr
                    ? `${parsedRecipients.valid.length} مستلم`
                    : `${parsedRecipients.valid.length} recipient(s)`}
                </span>
              )}
            </div>
            <input
              id="gmail-to"
              type="text"
              dir="ltr"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                if (localError) setLocalError(null);
              }}
              placeholder="staff1@example.com, staff2@example.com"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
            />
          </div>

          <div>
            <label
              htmlFor="gmail-subject"
              className="block text-xs font-bold text-slate-700 mb-1.5"
            >
              {isAr ? 'عنوان الرسالة' : 'Subject'}
            </label>
            <input
              id="gmail-subject"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
            />
          </div>

          <div>
            <label
              htmlFor="gmail-body"
              className="block text-xs font-bold text-slate-700 mb-1.5"
            >
              {isAr ? 'محتوى الرسالة' : 'Message Body'}
            </label>
            <textarea
              id="gmail-body"
              rows={8}
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#4ADE80] leading-relaxed"
            />
          </div>

          <div className="p-3.5 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8] flex items-start gap-2.5 text-xs text-[#3B443B]">
            <AlertTriangle className="w-4 h-4 text-[#3B443B] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              {isAr
                ? 'تأكيد الإرسال: يمكنك تعديل المستلمين أو العنوان أو النص قبل الإرسال. عند الضغط على زر الإرسال سيتم إرسال الرسالة فعلياً عبر حساب Gmail المتصل.'
                : 'Explicit Confirmation: You may freely edit recipients, subject, or body before sending. Clicking Send will dispatch this message via your connected Gmail account.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-200">
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={buildGmailWebComposeUrl(to, subject, bodyText)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#D8DFD8] bg-[#EEF2EE] hover:bg-[#E2EAE3] text-[#3B443B] text-xs font-bold transition"
              >
                <ExternalLink className="w-3.5 h-3.5 text-[#3B443B]" />
                <span>
                  {isAr ? 'فتح في Web Gmail' : 'Open in Web Gmail'}
                </span>
              </a>
              <a
                href={buildMailtoUrl(to, subject, bodyText)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-bold transition"
              >
                <Mail className="w-3.5 h-3.5 text-slate-600" />
                <span>
                  {isAr ? 'تطبيق البريد (Mailto)' : 'Default Mail App'}
                </span>
              </a>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={sending || !hasActiveToken}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl navy-surface text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5 text-[#4ADE80]" />
                <span>
                  {sending
                    ? isAr
                      ? 'جاري الإرسال...'
                      : 'Sending...'
                    : parsedRecipients.valid.length > 1
                      ? isAr
                        ? `إرسال جماعي (${parsedRecipients.valid.length})`
                        : `Send Broadcast (${parsedRecipients.valid.length})`
                      : isAr
                        ? 'إرسال مباشر عبر API'
                        : 'Send via API'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
