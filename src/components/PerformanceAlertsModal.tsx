import {
  AlertTriangle,
  Check,
  Copy,
  Mail,
  MessageCircle,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { getLocalizedUserName, getRoleLabel } from '../i18n';
import type {
  EmailDraft,
  Language,
  PerformanceAlert,
  PerformanceAlertCategory,
  PerformanceAlertSeverity,
  PerformanceAlertSource,
  UserAccount,
} from '../types';
import {
  type AutoNonComplianceCandidate,
  getDefaultEvaluationMonth,
  getEvaluableStaffUsers,
  getPerformanceAlertCategoryLabel,
  getPerformanceAlertSeverityLabel,
  PERFORMANCE_ALERT_CATEGORIES,
} from '../utils/employeePerformanceMetrics';
import { canManagePerformanceAlerts } from '../utils/permissions';
import { buildPerformanceAlertWhatsAppText } from '../utils/whatsappTemplates';

interface PerformanceAlertsModalProps {
  open: boolean;
  lang: Language;
  currentUser: UserAccount;
  users: UserAccount[];
  initialTargetUserId?: string;
  initialEvaluationMonth?: string;
  autoCandidate?: AutoNonComplianceCandidate | null;
  onClose: () => void;
  onSubmitAlert: (alert: PerformanceAlert) => Promise<void> | void;
  onOpenEmailDraft?: (draft: EmailDraft) => void;
  onToast?: (msg: string, variant: 'success' | 'info' | 'warning') => void;
}

function getTodayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

export function PerformanceAlertsModal({
  open,
  lang,
  currentUser,
  users,
  initialTargetUserId,
  initialEvaluationMonth,
  autoCandidate,
  onClose,
  onSubmitAlert,
  onOpenEmailDraft,
  onToast,
}: PerformanceAlertsModalProps) {
  const isAr = lang === 'ar';
  const isAllowed = canManagePerformanceAlerts(currentUser);
  const evaluableUsers = useMemo(() => getEvaluableStaffUsers(users), [users]);

  const [targetUserId, setTargetUserId] = useState<string>('');
  const [category, setCategory] =
    useState<PerformanceAlertCategory>('task_followup');
  const [customCategoryLabel, setCustomCategoryLabel] = useState<string>('');
  const [severity, setSeverity] =
    useState<PerformanceAlertSeverity>('first_notice');
  const [incidentDate, setIncidentDate] = useState<string>(getTodayIso);
  const [evaluationMonth, setEvaluationMonth] = useState<string>(
    initialEvaluationMonth || getDefaultEvaluationMonth()
  );
  const [description, setDescription] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [copiedWa, setCopiedWa] = useState(false);

  const source: PerformanceAlertSource = autoCandidate
    ? 'system_auto'
    : 'manager_manual';

  useEffect(() => {
    if (!open) return;
    if (autoCandidate) {
      setTargetUserId(autoCandidate.targetUser.id);
      setCategory(autoCandidate.category);
      setCustomCategoryLabel('');
      setSeverity(autoCandidate.severity);
      setIncidentDate(getTodayIso());
      setEvaluationMonth(autoCandidate.evaluationMonth);
      setDescription(
        isAr ? autoCandidate.descriptionAr : autoCandidate.descriptionEn
      );
    } else {
      setTargetUserId(initialTargetUserId || evaluableUsers[0]?.id || '');
      setCategory('task_followup');
      setCustomCategoryLabel('');
      setSeverity('first_notice');
      setIncidentDate(getTodayIso());
      setEvaluationMonth(initialEvaluationMonth || getDefaultEvaluationMonth());
      setDescription('');
    }
    setCopiedWa(false);
  }, [open, autoCandidate, initialTargetUserId, initialEvaluationMonth, evaluableUsers, isAr]);

  const selectedTarget = useMemo(
    () => evaluableUsers.find((u) => u.id === targetUserId) || null,
    [evaluableUsers, targetUserId]
  );

  const formattedWhatsAppCaption = useMemo(() => {
    if (!selectedTarget) return '';
    const catAr = getPerformanceAlertCategoryLabel(
      category,
      'ar',
      customCategoryLabel
    );
    const sevAr = getPerformanceAlertSeverityLabel(severity, 'ar');
    return buildPerformanceAlertWhatsAppText({
      targetUserName: getLocalizedUserName(selectedTarget, 'ar'),
      incidentDate,
      categoryLabelAr: catAr,
      severityLabelAr: sevAr,
    });
  }, [selectedTarget, category, customCategoryLabel, severity, incidentDate]);

  const formattedDispatchText = useMemo(() => {
    if (!selectedTarget) return '';
    const catAr = getPerformanceAlertCategoryLabel(
      category,
      'ar',
      customCategoryLabel
    );
    const catEn = getPerformanceAlertCategoryLabel(
      category,
      'en',
      customCategoryLabel
    );
    const sevAr = getPerformanceAlertSeverityLabel(severity, 'ar');
    const sevEn = getPerformanceAlertSeverityLabel(severity, 'en');
    const staffName = getLocalizedUserName(selectedTarget, lang);
    return [
      'Pullman Zamzam Makkah — Safety Department | إدارة السلامة',
      `إشعار رسمي: ${sevAr} (${sevEn})`,
      `الموظف: ${staffName} (#${selectedTarget.loginId})`,
      `التصنيف: ${catAr} | ${catEn}`,
      `التاريخ: ${incidentDate}`,
      `التفاصيل: ${description.trim() || '—'}`,
      'يرجى الدخول إلى التطبيق وتأكيد الاطلاع على التنبيه.',
    ].join('\n');
  }, [
    selectedTarget,
    category,
    customCategoryLabel,
    severity,
    incidentDate,
    description,
    lang,
  ]);

  if (!open || !isAllowed) return null;

  const buildAlertPayload = (
    extraChannel?: 'whatsapp' | 'email'
  ): PerformanceAlert | null => {
    if (!selectedTarget || !description.trim()) return null;
    const nowIso = new Date().toISOString();
    const catAr = getPerformanceAlertCategoryLabel(
      category,
      'ar',
      customCategoryLabel
    );
    const catEn = getPerformanceAlertCategoryLabel(
      category,
      'en',
      customCategoryLabel
    );
    const sevAr = getPerformanceAlertSeverityLabel(severity, 'ar');
    const sevEn = getPerformanceAlertSeverityLabel(severity, 'en');
    const dispatchedVia: Array<'in_app' | 'whatsapp' | 'email'> = extraChannel
      ? ['in_app', extraChannel]
      : ['in_app'];

    return {
      id: `ALT-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      targetUserId: selectedTarget.id,
      targetLoginId: selectedTarget.loginId,
      targetUserName: getLocalizedUserName(selectedTarget, 'ar'),
      targetUserRole: selectedTarget.role,
      category,
      customCategoryLabel:
        category === 'custom' && customCategoryLabel.trim()
          ? customCategoryLabel.trim()
          : undefined,
      severity,
      source,
      incidentDate,
      evaluationMonth: evaluationMonth || incidentDate.slice(0, 7),
      titleAr:
        source === 'system_auto'
          ? `تنبيه عدم امتثال للأداء الشهري — ${sevAr}`
          : `${sevAr}: ${catAr}`,
      titleEn:
        source === 'system_auto'
          ? `Automated Monthly Non-Compliance Alert — ${sevEn}`
          : `${sevEn}: ${catEn}`,
      description: description.trim(),
      issuedById: currentUser.id,
      issuedByName: getLocalizedUserName(currentUser, lang),
      issuedAt: nowIso,
      updatedAt: nowIso,
      complianceScoreAtIssue: autoCandidate?.metricsSnapshot.complianceScore,
      metricsSnapshot: autoCandidate?.metricsSnapshot,
      dispatchedVia,
    };
  };

  const handleSubmit = async (
    e: FormEvent,
    extraChannel?: 'whatsapp' | 'email'
  ) => {
    e.preventDefault();
    if (!selectedTarget) {
      onToast?.(
        isAr ? 'يرجى اختيار الموظف أو المشرف المستهدف' : 'Please select an employee',
        'warning'
      );
      return;
    }
    if (category === 'custom' && !customCategoryLabel.trim()) {
      onToast?.(
        isAr ? 'يرجى كتابة عنوان التصنيف المخصص' : 'Please enter a custom category label',
        'warning'
      );
      return;
    }
    if (!description.trim()) {
      onToast?.(
        isAr ? 'يرجى كتابة تفاصيل المخالفة أو التنبيه' : 'Please enter notice details',
        'warning'
      );
      return;
    }

    const payload = buildAlertPayload(extraChannel);
    if (!payload) return;

    setSubmitting(true);
    try {
      await onSubmitAlert(payload);
      if (extraChannel === 'email' && onOpenEmailDraft) {
        onOpenEmailDraft({
          to: selectedTarget.email || '',
          subject: `${payload.titleAr} | ${payload.titleEn}`,
          bodyText: formattedDispatchText,
          contextLabel: isAr ? 'تنبيه أداء ومخالفة امتثال' : 'Performance Alert',
        });
      }
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyWhatsAppText = async () => {
    try {
      await navigator.clipboard.writeText(formattedWhatsAppCaption);
      setCopiedWa(true);
      onToast?.(
        isAr ? 'تم نسخ نص الإشعار لمشاركته عبر واتساب' : 'Notice text copied for WhatsApp',
        'success'
      );
      setTimeout(() => setCopiedWa(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const waHref = `https://wa.me/?text=${encodeURIComponent(formattedWhatsAppCaption)}`;

  return (
    <div
      className="fixed inset-0 z-[95] bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <form
        onSubmit={(e) => handleSubmit(e)}
        className="w-full max-w-xl max-h-[92vh] flex flex-col bg-white rounded-2xl border border-[#D8DFD8] shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="bg-[#3B443B] text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#4ADE80]/20 border border-[#4ADE80]/40 text-[#4ADE80] flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-black truncate">
                {source === 'system_auto'
                  ? isAr
                    ? 'مراجعة وإرسال تنبيه عدم الامتثال الشهري'
                    : 'Review & Send Automated Compliance Alert'
                  : isAr
                    ? 'إصدار تنبيه أداء / مخالفة امتثال رسمية'
                    : 'Issue Official Performance / Violation Notice'}
              </h3>
              <p className="text-[11px] text-[#C8D3C9] truncate">
                {isAr
                  ? 'صلاحية حصرية لمدير السلامة · يُرسل إشعاراً إلزامياً داخل التطبيق مع توثيق الاطلاع'
                  : 'Safety Manager Exclusive · Mandatory in-app notification & acknowledgement tracking'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/80 hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {autoCandidate && (
            <div className="p-3.5 rounded-xl bg-[#FEE2E2] border border-[#FCA5A5] text-[#991B1B] text-xs space-y-1">
              <div className="font-extrabold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {isAr
                    ? `تنبيه آلي مرصود لشهر ${autoCandidate.evaluationMonth} (درجة الامتثال: ${autoCandidate.metricsSnapshot.complianceScore}%)`
                    : `Auto-Detected Non-Compliance for ${autoCandidate.evaluationMonth} (Score: ${autoCandidate.metricsSnapshot.complianceScore}%)`}
                </span>
              </div>
              <ul className="list-disc list-inside space-y-0.5 text-[11px] font-semibold">
                {(isAr ? autoCandidate.reasonsAr : autoCandidate.reasonsEn).map(
                  (reason, idx) => (
                    <li key={idx}>{reason}</li>
                  )
                )}
              </ul>
            </div>
          )}

          {/* Target Officer / Supervisor */}
          <div>
            <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
              {isAr ? 'الموظف أو مشرف الوردية المستهدف *' : 'Target Officer / Shift Supervisor *'}
            </label>
            <select
              value={targetUserId}
              onChange={(e) => setTargetUserId(e.target.value)}
              disabled={Boolean(autoCandidate)}
              required
              className="w-full rounded-xl border border-[#D8DFD8] px-3 py-2.5 text-sm font-semibold text-[#3B443B] bg-white disabled:bg-[#F4F6F4]"
            >
              {evaluableUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {getLocalizedUserName(u, lang)} (#{u.loginId}) —{' '}
                  {getRoleLabel(lang, u.role)}
                </option>
              ))}
            </select>
          </div>

          {/* Severity Toggle */}
          <div>
            <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
              {isAr ? 'مستوى الإجراء / الشدة *' : 'Severity Level *'}
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setSeverity('first_notice')}
                className={`p-3 rounded-xl border text-start transition cursor-pointer ${
                  severity === 'first_notice'
                    ? 'bg-[#3B443B] text-white border-[#3B443B]'
                    : 'bg-white text-[#3B443B] border-[#D8DFD8] hover:border-[#3B443B]'
                }`}
              >
                <div className="text-xs font-black">
                  {isAr ? 'تنبيه أول' : 'First Notice'}
                </div>
                <div
                  className={`text-[10px] mt-0.5 ${
                    severity === 'first_notice'
                      ? 'text-[#4ADE80]'
                      : 'text-[#4B5563]'
                  }`}
                >
                  {isAr ? 'توجيه رسمي لتحسين الأداء (-5%)' : 'Official performance notice (-5%)'}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setSeverity('formal_warning')}
                className={`p-3 rounded-xl border text-start transition cursor-pointer ${
                  severity === 'formal_warning'
                    ? 'bg-[#FEE2E2] text-[#991B1B] border-[#DC2626]'
                    : 'bg-white text-[#991B1B] border-[#D8DFD8] hover:border-[#FCA5A5]'
                }`}
              >
                <div className="text-xs font-black">
                  {isAr ? 'إنذار رسمي' : 'Formal Warning'}
                </div>
                <div className="text-[10px] mt-0.5 text-[#991B1B]/80 font-semibold">
                  {isAr
                    ? 'مخالفة موثقة في ملف الموارد البشرية (-12%)'
                    : 'Documented HR warning (-12%)'}
                </div>
              </button>
            </div>
          </div>

          {/* Category + Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                {isAr ? 'تصنيف التنبيه / المخالفة *' : 'Violation / Notice Category *'}
              </label>
              <select
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as PerformanceAlertCategory)
                }
                className="w-full rounded-xl border border-[#D8DFD8] px-3 py-2.5 text-xs font-semibold text-[#3B443B] bg-white"
              >
                {PERFORMANCE_ALERT_CATEGORIES.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.ar} | {cat.en}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                {isAr ? 'تاريخ الواقعة / الرصد *' : 'Incident Date *'}
              </label>
              <input
                type="date"
                value={incidentDate}
                onChange={(e) => {
                  setIncidentDate(e.target.value);
                  if (!autoCandidate && e.target.value.length >= 7) {
                    setEvaluationMonth(e.target.value.slice(0, 7));
                  }
                }}
                required
                className="w-full rounded-xl border border-[#D8DFD8] px-3 py-2 text-xs font-mono-tabular font-bold text-[#3B443B]"
              />
            </div>
          </div>

          {category === 'custom' && (
            <div>
              <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                {isAr ? 'تحديد نوع المخالفة المخصص *' : 'Custom Category Label *'}
              </label>
              <input
                type="text"
                value={customCategoryLabel}
                onChange={(e) => setCustomCategoryLabel(e.target.value)}
                required
                placeholder={
                  isAr
                    ? 'مثال: عدم الالتزام بالزي الرسمي أو نقاط التفتيش'
                    : 'e.g. Uniform or checkpoint non-compliance'
                }
                className="w-full rounded-xl border border-[#D8DFD8] px-3 py-2 text-xs text-[#3B443B]"
              />
            </div>
          )}

          {/* Description */}
          <div>
            <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
              {isAr ? 'تفاصيل المخالفة والتوجيه التصحيحي *' : 'Incident Details & Corrective Directive *'}
            </label>
            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
              placeholder={
                isAr
                  ? 'اكتب تفاصيل الواقعة أو التقصير والإجراء المطلوب من الموظف/المشرف...'
                  : 'Describe the incident or non-compliance details and required corrective action...'
              }
              className="w-full rounded-xl border border-[#D8DFD8] px-3 py-2.5 text-xs sm:text-sm text-[#3B443B] focus:outline-none focus:border-[#3B443B]"
            />
          </div>

          {/* Optional Quick External Dispatch (WhatsApp / Email) alongside Mandatory In-App Alert */}
          <div className="p-3 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8] space-y-2">
            <div className="text-[11px] font-extrabold text-[#3B443B]">
              {isAr
                ? 'قنوات الإرسال السريعة الاختيارية (بجانب الإشعار الإلزامي داخل التطبيق):'
                : 'Optional Quick Dispatch Channels (alongside mandatory in-app alert):'}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#D8DFD8] hover:border-[#4ADE80] text-[#3B443B] text-xs font-bold"
              >
                <MessageCircle className="w-3.5 h-3.5 text-[#166534]" />
                <span>{isAr ? 'واتساب' : 'WhatsApp'}</span>
              </a>
              <button
                type="button"
                onClick={handleCopyWhatsAppText}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#D8DFD8] hover:border-[#3B443B] text-[#3B443B] text-xs font-bold cursor-pointer"
              >
                {copiedWa ? (
                  <Check className="w-3.5 h-3.5 text-[#166534]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{isAr ? 'نسخ النص' : 'Copy Text'}</span>
              </button>
              {onOpenEmailDraft && (
                <button
                  type="button"
                  disabled={submitting || !description.trim()}
                  onClick={(e) => handleSubmit(e, 'email')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#D8DFD8] hover:border-[#3B443B] text-[#3B443B] text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>
                    {isAr ? 'إرسال وحفظ + بريد إلكتروني' : 'Issue & Open Email'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[#D8DFD8] bg-[#F8FAF8] flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-bold text-[#3B443B] cursor-pointer"
          >
            {isAr ? 'إلغاء' : 'Cancel'}
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1B241D] text-xs sm:text-sm font-black shadow-sm transition cursor-pointer disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span>
              {submitting
                ? isAr
                  ? 'جارٍ التوثيق والإرسال...'
                  : 'Sending...'
                : isAr
                  ? 'اعتماد وإرسال التنبيه للموظف'
                  : 'Issue & Send Official Notice'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
