import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Flame,
  Lock,
  MessageCircle,
  Send,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type {
  ExecutingPartyKey,
  FireSystemComponentKey,
  Language,
  ReportReceiverKey,
  UnifiedActionStatus,
  UnifiedWorkflowTrack,
} from '../types';
import {
  ACTION_STATUS_OPTIONS,
  buildAutomatedBilingualDispatchMessage,
  EXECUTING_PARTY_OPTIONS,
  FIRE_SYSTEM_COMPONENTS,
  getActionStatusLabel,
  getExecutingPartyLabel,
  getFireComponentLabel,
  getWorkflowTrackLabel,
  REPORT_RECEIVER_OPTIONS,
  WORKFLOW_TRACK_OPTIONS,
} from '../utils/unifiedWorkflow';
import {
  formatConciseWhatsAppCaption,
  formatDeduplicatedLocation,
} from '../utils/whatsappTemplates';

export interface UnifiedWorkflowState {
  workflowTrack: UnifiedWorkflowTrack;
  fireComponent: FireSystemComponentKey | '';
  fireComponentOther: string;
  reportReceiver: ReportReceiverKey;
  executingParty: ExecutingPartyKey | '';
  actionStatus: UnifiedActionStatus | '';
}

export function createInitialUnifiedWorkflowState(): UnifiedWorkflowState {
  return {
    workflowTrack: 'report_issue',
    fireComponent: 'smoke_detector',
    fireComponentOther: '',
    reportReceiver: 'safety',
    executingParty: '',
    actionStatus: '',
  };
}

interface UnifiedWorkflowSectionProps {
  lang: Language;
  sourceSection: 'reports' | 'inspections';
  value: UnifiedWorkflowState;
  onChange: (next: UnifiedWorkflowState) => void;
  floor: string;
  locationZone?: string;
  area?: string;
  issuerName?: string;
  issuerRoleAr?: string;
  onAutoDispatchReady?: (payload: {
    executingParty: ExecutingPartyKey;
    actionStatus: UnifiedActionStatus;
    message: string;
  }) => void;
}

export function UnifiedWorkflowSection({
  lang,
  sourceSection,
  value,
  onChange,
  floor,
  locationZone,
  area,
  issuerName,
  issuerRoleAr,
  onAutoDispatchReady,
}: UnifiedWorkflowSectionProps) {
  const [copiedMsg, setCopiedMsg] = useState(false);
  const [dispatchedNotice, setDispatchedNotice] = useState<string | null>(null);
  const lastDispatchSignatureRef = useRef<string>('');

  const needsComponent = value.workflowTrack === 'report_issue';
  const hasValidComponent =
    !needsComponent ||
    Boolean(
      value.fireComponent &&
        (value.fireComponent !== 'other_component' ||
          value.fireComponentOther.trim().length > 0)
    );

  const isAutomatedDispatchReady = Boolean(
    value.executingParty && value.actionStatus && hasValidComponent
  );

  const automatedMessage = isAutomatedDispatchReady
    ? buildAutomatedBilingualDispatchMessage({
        sourceSection,
        workflowTrack: value.workflowTrack,
        fireComponent: value.fireComponent || undefined,
        fireComponentOther: value.fireComponentOther,
        reportReceiver: value.reportReceiver,
        executingParty: value.executingParty as ExecutingPartyKey,
        actionStatus: value.actionStatus as UnifiedActionStatus,
        floor,
        locationZone,
        area,
        issuerName,
        issuerRoleAr,
      })
    : '';

  const conciseWhatsAppCaption = isAutomatedDispatchReady
    ? formatConciseWhatsAppCaption({
        shortDocType:
          sourceSection === 'inspections'
            ? 'جولة تفتيش'
            : getWorkflowTrackLabel(value.workflowTrack, 'ar'),
        shortLocationOrShiftOrDate: formatDeduplicatedLocation([
          floor ? `الطابق ${floor}` : '',
          locationZone,
          area,
        ]),
        shortPersonLabel: 'بواسطة',
        arabicNameOnly: issuerName || 'فريق السلامة',
        shortStatus: getActionStatusLabel(
          value.actionStatus as UnifiedActionStatus,
          'ar'
        ),
      })
    : '';

  // Trigger instant automated dispatch notification as soon as Executing Party + Action Status are both selected
  useEffect(() => {
    if (!isAutomatedDispatchReady || !value.executingParty || !value.actionStatus) {
      lastDispatchSignatureRef.current = '';
      setDispatchedNotice(null);
      return;
    }

    const signature = [
      value.workflowTrack,
      value.fireComponent,
      value.fireComponentOther.trim(),
      value.reportReceiver,
      value.executingParty,
      value.actionStatus,
    ].join('|');

    if (signature !== lastDispatchSignatureRef.current) {
      lastDispatchSignatureRef.current = signature;
      const partyLabel = getExecutingPartyLabel(value.executingParty, 'ar');
      const statusLabel = getActionStatusLabel(value.actionStatus, 'ar');
      setDispatchedNotice(
        `تم توليد وتوجيه الرسالة الآلية الموحدة فوراً إلى (${partyLabel}) بحالة (${statusLabel}) دون تعديل يدوي.`
      );
      onAutoDispatchReady?.({
        executingParty: value.executingParty,
        actionStatus: value.actionStatus,
        message: automatedMessage,
      });
    }
  }, [
    isAutomatedDispatchReady,
    value.workflowTrack,
    value.fireComponent,
    value.fireComponentOther,
    value.reportReceiver,
    value.executingParty,
    value.actionStatus,
    automatedMessage,
    lang,
    onAutoDispatchReady,
  ]);

  const handleCopyMessage = async () => {
    if (!automatedMessage) return;
    try {
      await navigator.clipboard.writeText(automatedMessage);
      setCopiedMsg(true);
      setTimeout(() => setCopiedMsg(false), 2200);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div className="rounded-2xl border border-[#D8DFD8] bg-[#F4F6F4] p-4 sm:p-5 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D8DFD8] pb-3">
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-xl navy-surface text-[#4ADE80] flex items-center justify-center shrink-0">
            <Flame className="w-4 h-4" />
          </span>
          <div>
            <h3 className="text-sm font-extrabold text-slate-900">
              {lang === 'ar'
                ? 'المسار الموحد للبلاغات وصيانة نظام الحريق'
                : 'Unified Fault & Fire System Maintenance Report'}
            </h3>
            <p className="text-[11px] text-slate-600">
              {lang === 'ar'
                ? 'اختر المسار وتحديد القطعة ومتلقي البلاغ والجهة المنفذة وحالة الإجراء.'
                : 'Select the workflow track, fire component, report receiver, executing party, and action status.'}
            </p>
          </div>
        </div>
      </div>

      {/* Step 1: Entry Track (Report Issue vs Fire System Maintenance) */}
      <div className="space-y-2.5">
        <label className="block text-xs font-extrabold text-slate-800">
          {lang === 'ar'
            ? '1. اختر مسار النموذج *'
            : '1. Select Workflow Track *'}
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {WORKFLOW_TRACK_OPTIONS.map((opt) => {
            const active = value.workflowTrack === opt.key;
            const isReport = opt.key === 'report_issue';
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() =>
                  onChange({
                    ...value,
                    workflowTrack: opt.key,
                    fireComponent:
                      opt.key === 'report_issue' && !value.fireComponent
                        ? 'smoke_detector'
                        : value.fireComponent,
                  })
                }
                className={`p-3.5 rounded-xl border-2 text-start transition cursor-pointer flex items-start gap-3 ${
                  active
                    ? isReport
                      ? 'border-rose-600 bg-rose-50/90 shadow-xs'
                      : 'border-slate-900 navy-surface text-white shadow-xs'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <span
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    active
                      ? isReport
                        ? 'bg-rose-600 text-white'
                        : 'bg-[#4ADE80] text-[#1A241A]'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {isReport ? (
                    <ShieldAlert className="w-4 h-4" />
                  ) : (
                    <Wrench className="w-4 h-4" />
                  )}
                </span>
                <div className="min-w-0">
                  <p
                    className={`text-sm font-extrabold ${
                      active && !isReport ? 'text-[#4ADE80]' : 'text-slate-900'
                    }`}
                  >
                    {lang === 'ar' ? opt.ar : opt.en}
                  </p>
                  <p
                    className={`text-[11px] mt-0.5 leading-snug ${
                      active && !isReport ? 'text-slate-200' : 'text-slate-600'
                    }`}
                  >
                    {lang === 'ar' ? opt.descAr : opt.descEn}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Component Selector (Required for "إبلاغ", optional for "صيانة نظام الحريق") */}
        <div className="pt-1 space-y-2">
          <label className="block text-xs font-extrabold text-slate-800">
            {needsComponent
              ? lang === 'ar'
                ? 'تحديد القطعة المتعطلة في نظام الحريق (إلزامي لمسار الإبلاغ) *'
                : 'Select Fire System Component (Required for Report) *'
              : lang === 'ar'
                ? 'تحديد القطعة ضمن صيانة نظام الحريق (اختياري — الافتراضي: نظام الحريق العام)'
                : 'Select Component for Fire System Maintenance (Optional)'}
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={value.fireComponent}
              onChange={(e) =>
                onChange({
                  ...value,
                  fireComponent: e.target.value as FireSystemComponentKey | '',
                })
              }
              className={`w-full px-3.5 py-2.5 rounded-xl border bg-white text-sm font-bold ${
                needsComponent && !value.fireComponent
                  ? 'border-rose-400 ring-1 ring-rose-300'
                  : 'border-slate-300'
              }`}
            >
              {!needsComponent && (
                <option value="">
                  {lang === 'ar'
                    ? 'نظام الحريق العام (صيانة دورية شاملة)'
                    : 'General Fire System (Periodic Maintenance)'}
                </option>
              )}
              {needsComponent && (
                <option value="">
                  {lang === 'ar'
                    ? '— اختر القطعة (كاشف دخان، مرشات، إلخ) —'
                    : '— Select Component (Smoke Detector, Sprinklers, etc.) —'}
                </option>
              )}
              {FIRE_SYSTEM_COMPONENTS.map((comp) => (
                <option key={comp.key} value={comp.key}>
                  {sourceSection === 'inspections' || lang === 'ar'
                    ? comp.ar
                    : comp.en}
                </option>
              ))}
            </select>

            {value.fireComponent === 'other_component' && (
              <input
                type="text"
                value={value.fireComponentOther}
                onChange={(e) =>
                  onChange({ ...value, fireComponentOther: e.target.value })
                }
                placeholder={
                  lang === 'ar'
                    ? 'اكتب اسم القطعة بدقة...'
                    : 'Specify fire safety component...'
                }
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
              />
            )}
          </div>
          {needsComponent && !hasValidComponent && (
            <p className="text-[11px] font-bold text-rose-700 flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>
                {lang === 'ar'
                  ? 'يتطلب مسار «إبلاغ» تحديد القطعة (مثل كاشف الدخان أو المرشات).'
                  : 'The Report track requires selecting the affected fire safety component.'}
              </span>
            </p>
          )}
        </div>
      </div>

      {/* Step 2: Parties (Report Receiver + Executing Party) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
        {/* Report Receiver (Detecting Party) */}
        <div className="bg-white rounded-xl p-3.5 border border-slate-200 space-y-2.5">
          <div>
            <span className="block text-xs font-extrabold text-slate-900">
              {lang === 'ar'
                ? '2. متلقي البلاغ (الجهة التي رصدت المشكلة) *'
                : '2. Report Receiver (Detecting Party) *'}
            </span>
            <p className="text-[11px] text-slate-500">
              {lang === 'ar'
                ? 'الجهة التي رصدت الخلل أو أبلغت عنه ميدانياً'
                : 'The department or unit that detected/reported the issue'}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {REPORT_RECEIVER_OPTIONS.map((opt) => {
              const selected = value.reportReceiver === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => onChange({ ...value, reportReceiver: opt.key })}
                  className={`px-3 py-2.5 rounded-xl border text-xs font-extrabold transition cursor-pointer flex items-center justify-between gap-1.5 ${
                    selected
                      ? 'navy-surface text-[#4ADE80] border-[#2E362E] shadow-xs'
                      : 'bg-slate-50 hover:bg-slate-100 text-slate-800 border-slate-200'
                  }`}
                >
                  <span className="truncate">{lang === 'ar' ? opt.ar : opt.en}</span>
                  {selected && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Executing Party */}
        <div className="bg-white rounded-xl p-3.5 border border-slate-200 space-y-2.5">
          <div>
            <span className="block text-xs font-extrabold text-slate-900">
              {lang === 'ar'
                ? '3. الجهة المنفذة (المسؤولة عن الإصلاح والإجراء) *'
                : '3. Executing Party (Responsible for Action) *'}
            </span>
            <p className="text-[11px] text-slate-500">
              {lang === 'ar'
                ? 'الجهة التي ستُوجَّه إليها الرسالة الآلية الموحدة مباشرة'
                : 'The party receiving the automated standardized dispatch'}
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {EXECUTING_PARTY_OPTIONS.map((opt) => {
              const selected = value.executingParty === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => onChange({ ...value, executingParty: opt.key })}
                  className={`p-3 rounded-xl border text-start transition cursor-pointer ${
                    selected
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-950 shadow-xs'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="inline-flex items-center gap-1.5 text-xs font-extrabold">
                      <Building2
                        className={`w-3.5 h-3.5 ${
                          selected ? 'text-emerald-700' : 'text-slate-500'
                        }`}
                      />
                      {lang === 'ar' ? opt.ar : opt.en}
                    </span>
                    {selected && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500 mt-1 leading-snug">
                    {lang === 'ar' ? opt.descAr : opt.descEn}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Step 3: Action Status (Repair vs Follow-up) -> Triggers Instant Fixed Bilingual Dispatch */}
      <div className="bg-white rounded-xl p-4 border border-slate-200 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <span className="block text-xs font-extrabold text-slate-900">
              {lang === 'ar'
                ? '4. حالة البلاغ / الإجراء المتخذ (تفعيل الإرسال الآلي الفوري) *'
                : '4. Report Status / Action (Triggers Automated Dispatch) *'}
            </span>
            <p className="text-[11px] text-slate-500">
              {lang === 'ar'
                ? 'بمجرد اختيار الجهة المنفذة وحالة البلاغ (إصلاح أو متابعة) يصدر النظام الرسالة الرسمية الثابتة فوراً.'
                : 'As soon as Executing Party and Action Status are selected, the fixed bilingual message is dispatched automatically.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {ACTION_STATUS_OPTIONS.map((opt) => {
            const selected = value.actionStatus === opt.key;
            const isRepair = opt.key === 'repair';
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => onChange({ ...value, actionStatus: opt.key })}
                className={`p-3 rounded-xl border-2 text-start transition cursor-pointer flex items-center justify-between gap-2 ${
                  selected
                    ? isRepair
                      ? 'border-[#3B443B] bg-[#EEF2EE] text-[#1E251E] shadow-xs'
                      : 'border-sky-600 bg-sky-50 text-sky-950 shadow-xs'
                    : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800'
                }`}
              >
                <div>
                  <p className="text-sm font-extrabold">
                    {sourceSection === 'inspections' || lang === 'ar'
                      ? opt.ar
                      : opt.en}
                  </p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    {sourceSection === 'inspections' || lang === 'ar'
                      ? opt.descAr
                      : opt.descEn}
                  </p>
                </div>
                {selected && (
                  <CheckCircle2
                    className={`w-5 h-5 shrink-0 ${
                      isRepair ? 'text-[#3B443B]' : 'text-sky-600'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Instant Locked Bilingual Automated Message Preview */}
        {isAutomatedDispatchReady ? (
          <div className="mt-3 rounded-xl border-2 border-emerald-300 bg-emerald-50/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-emerald-900">
                <Send className="w-4 h-4 text-emerald-700 shrink-0" />
                <span className="text-xs font-extrabold">
                  {lang === 'ar'
                    ? `الرسالة النصية الموحدة الموجهة تلقائياً إلى: ${getExecutingPartyLabel(
                        value.executingParty as ExecutingPartyKey,
                        'ar'
                      )}`
                    : `Automated Standardized Notice Addressed To: ${getExecutingPartyLabel(
                        value.executingParty as ExecutingPartyKey,
                        'en'
                      )}`}
                </span>
              </div>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-200/80 text-emerald-950 text-[10px] font-extrabold">
                <Lock className="w-3 h-3" />
                <span>نص رسمي موحد — توليد إلكتروني آلي</span>
              </span>
            </div>

            {dispatchedNotice && (
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/90 border border-emerald-200 text-[11px] font-bold text-emerald-900">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{dispatchedNotice}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-slate-700">
              <span className="px-2 py-0.5 rounded-md bg-white border border-emerald-200">
                القطعة:{' '}
                {getFireComponentLabel(
                  value.fireComponent || undefined,
                  value.fireComponentOther,
                  'ar'
                )}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-white border border-emerald-200">
                الحالة:{' '}
                {getActionStatusLabel(value.actionStatus as UnifiedActionStatus, 'ar')}
              </span>
            </div>

            <textarea
              readOnly
              rows={11}
              value={automatedMessage}
              aria-label="الرسالة الآلية الموحدة (للقراءة فقط)"
              className="w-full p-3.5 rounded-xl border border-emerald-200 bg-white text-xs text-slate-800 font-medium leading-relaxed resize-none select-all focus:outline-none cursor-default"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <p className="text-[11px] text-emerald-900 font-semibold">
                سيُوثَّق الإرسال الآلي تلقائياً عند حفظ النموذج، ويمكنك الإرسال الفوري للجهة المنفذة الآن:
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyMessage}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-300 bg-white hover:bg-emerald-50 text-emerald-900 text-xs font-extrabold cursor-pointer"
                >
                  {copiedMsg ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedMsg ? 'تم نسخ الرسالة' : 'نسخ الرسالة الموحدة'}</span>
                </button>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(conciseWhatsAppCaption || automatedMessage)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-xs"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>
                    {`إرسال فوري إلى ${getExecutingPartyLabel(
                      value.executingParty as ExecutingPartyKey,
                      'ar'
                    )}`}
                  </span>
                </a>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-2 p-3 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-xs text-slate-600 font-semibold flex items-center gap-2">
            <Send className="w-4 h-4 text-slate-400 shrink-0" />
            <span>
              اختر «الجهة المنفذة» و«حالة البلاغ (إصلاح أو متابعة)» ليصدر النظام فوراً الرسالة النصية الموحدة دون تعديل يدوي.
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
