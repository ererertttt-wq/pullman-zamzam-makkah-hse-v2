import {
  Check,
  CheckCircle2,
  Copy,
  Lock,
  Mail,
  MessageCircle,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { HseReport, Language } from '../types';
import { formatMakkahTimestamp } from '../utils/makkahTime';
import {
  getActionStatusLabel,
  resolveReportCardMetadata,
} from '../utils/unifiedWorkflow';
import { buildUnifiedReportWhatsAppText } from '../utils/whatsappTemplates';

interface AutomatedDispatchModalProps {
  lang: Language;
  report: HseReport | null;
  onClose: () => void;
  onEmailReport?: (report: HseReport) => void;
}

export function AutomatedDispatchModal({
  lang,
  report,
  onClose,
  onEmailReport,
}: AutomatedDispatchModalProps) {
  const [copied, setCopied] = useState(false);

  if (!report || !report.automatedDispatchMessage) return null;

  const resolved = resolveReportCardMetadata(report);
  const executorLabel =
    lang === 'ar' ? resolved.responsibleDeptAr : resolved.responsibleDeptEn;
  const statusLabel = getActionStatusLabel(report.actionStatus, lang);
  const trackLabel =
    lang === 'ar'
      ? resolved.reportTrackDisplayAr
      : resolved.reportTrackDisplayEn;
  const receiverLabel =
    lang === 'ar' ? resolved.receivedViaAr : resolved.receivedViaEn;
  const componentLabel =
    (lang === 'ar'
      ? resolved.fireComponentDisplayAr || resolved.subCategoryAr
      : resolved.fireComponentDisplayEn || resolved.subCategoryAr) || '—';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(report.automatedDispatchMessage || '');
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-emerald-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-emerald-200 bg-emerald-50">
          <div className="flex items-center gap-2.5 min-w-0">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-emerald-950 truncate">
                {lang === 'ar'
                  ? `تم توجيه الرسالة الآلية الموحدة إلى ${executorLabel}`
                  : `Automated Dispatch Issued to ${executorLabel}`}
              </h3>
              <p className="text-xs text-emerald-800 font-mono-tabular">
                {report.id} ·{' '}
                {formatMakkahTimestamp(
                  report.automatedDispatchSentAt || report.createdAt
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
            className="p-2 rounded-xl text-emerald-700 hover:bg-emerald-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="block text-[10px] font-bold text-slate-500">
                {lang === 'ar' ? 'مسار البلاغ' : 'Track'}
              </span>
              <strong className="text-slate-900">{trackLabel}</strong>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="block text-[10px] font-bold text-slate-500">
                {lang === 'ar' ? 'التصنيف / البند' : 'Category / Item'}
              </span>
              <strong className="text-slate-900">{componentLabel}</strong>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <span className="block text-[10px] font-bold text-slate-500">
                {lang === 'ar' ? 'جهة التلقي / الرصد' : 'Received Via'}
              </span>
              <strong className="text-slate-900">{receiverLabel}</strong>
            </div>
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
              <span className="block text-[10px] font-bold text-emerald-700">
                {lang === 'ar' ? 'الجهة المسؤولة / الحالة' : 'Responsible / Action'}
              </span>
              <strong className="text-emerald-950">
                {executorLabel} · {statusLabel}
              </strong>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-800">
                {lang === 'ar'
                  ? 'الرسالة الرسمية الموحدة:'
                  : 'Official Standardized Dispatch:'}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold">
                <Lock className="w-3 h-3" />
                <span>{lang === 'ar' ? 'توليد إلكتروني آلي — للقراءة فقط' : 'Read-Only Fixed'}</span>
              </span>
            </div>
            <textarea
              readOnly
              rows={12}
              value={report.automatedDispatchMessage}
              className="w-full p-4 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-800 leading-relaxed resize-none select-all focus:outline-none cursor-default"
            />
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-extrabold cursor-pointer"
          >
            {copied ? (
              <Check className="w-4 h-4 text-emerald-600" />
            ) : (
              <Copy className="w-4 h-4 text-slate-600" />
            )}
            <span>
              {copied
                ? lang === 'ar'
                  ? 'تم النسخ'
                  : 'Copied'
                : lang === 'ar'
                  ? 'نسخ الرسالة الموحدة'
                  : 'Copy Message'}
            </span>
          </button>

          {onEmailReport && (
            <button
              type="button"
              onClick={() => onEmailReport(report)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-white text-xs font-extrabold cursor-pointer"
            >
              <Mail className="w-4 h-4 text-[#4ADE80]" />
              <span>{lang === 'ar' ? 'إرسال بالبريد' : 'Send Email'}</span>
            </button>
          )}

          <a
            href={`https://wa.me/?text=${encodeURIComponent(
              buildUnifiedReportWhatsAppText(report, 'ar')
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-xs"
          >
            <MessageCircle className="w-4 h-4" />
            <span>
              {lang === 'ar'
                ? `إرسال فوري عبر واتساب (${executorLabel})`
                : `Send via WhatsApp (${executorLabel})`}
            </span>
          </a>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl navy-surface text-white text-xs font-bold cursor-pointer"
          >
            {lang === 'ar' ? 'تم' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
}
