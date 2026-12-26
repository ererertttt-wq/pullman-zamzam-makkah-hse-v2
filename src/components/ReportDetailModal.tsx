import {
  Download,
  Edit3,
  FileDown,
  Lock,
  Mail,
  MessageCircle,
  Printer,
  Unlock,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { HseReport, Language } from '../types';
import { downloadIncidentInvestigationPng } from '../utils/incidentInvestigationExport';
import { isRecordLockedAfterApproval } from '../utils/permissions';
import {
  isDirectSupervisorApprovedRoutineReport,
  isIncidentInvestigationReturned,
} from '../utils/supervisorReview';
import { downloadReportCardPng } from '../utils/reportExport';
import {
  ManagerSealedBadge,
  ReportUpdateHistorySection,
} from './ManagerBatchApprovalControls';
import { OfficialIncidentInvestigationCard } from './OfficialIncidentInvestigationCard';
import {
  buildFieldReportOfficialCard,
  OfficialPullmanReportCard,
} from './OfficialPullmanReportCard';

interface ReportDetailModalProps {
  lang: Language;
  report: HseReport | null;
  canUnlock?: boolean;
  onUnlockReport?: (reportId: string) => void;
  canEditReturnedInvestigation?: boolean;
  onEditReturnedInvestigation?: (report: HseReport) => void;
  onClose: () => void;
  onPrint: (reportId: string) => void;
  onSaveReportFile: (report: HseReport) => void;
  onShareWhatsApp: (report: HseReport) => void;
  onEmailReport: (report: HseReport) => void;
  onPreviewPhoto: (src: string) => void;
}

export function ReportDetailModal({
  lang,
  report,
  canUnlock = false,
  onUnlockReport,
  canEditReturnedInvestigation = false,
  onEditReturnedInvestigation,
  onClose,
  onPrint,
  onSaveReportFile,
  onShareWhatsApp,
  onEmailReport,
  onPreviewPhoto,
}: ReportDetailModalProps) {
  const [exportingPng, setExportingPng] = useState(false);

  if (!report) return null;
  const isReturnedInvestigation =
    Boolean(report.investigationData) && isIncidentInvestigationReturned(report);
  const isLocked = !isReturnedInvestigation && isRecordLockedAfterApproval(report);
  const isRoutineDirectApproved = isDirectSupervisorApprovedRoutineReport(report);

  const handleSavePng = async () => {
    setExportingPng(true);
    try {
      if (report.investigationData) {
        await downloadIncidentInvestigationPng(report);
      } else {
        await downloadReportCardPng(report, lang);
      }
    } finally {
      setExportingPng(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="no-print fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
    >
      <div className="bg-white rounded-2xl border border-[#D5DDD6] shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Top Modal Controls Strip */}
        <div className="flex items-center justify-between px-5 py-3 border-b-2 border-[#4ADE80] bg-[#3B443B] text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-xs font-extrabold text-white truncate">
              معاينة البطاقة الرسمية ({report.id})
            </span>
            {!isRoutineDirectApproved &&
              (report.status === 'approved' || Boolean(report.managerApprovedAt)) && (
                <ManagerSealedBadge lang={lang} compact />
              )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 bg-[#F4F6F4]">
          {isLocked && (
            <div
              className={`rounded-xl p-3 border flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs ${
                canUnlock
                  ? 'bg-[#3B443B] text-white border-[#2E362E]'
                  : isRoutineDirectApproved
                    ? 'bg-[#EEFBF2] text-[#166534] border-[#BBF7D0]'
                    : 'bg-[#FEE2E2] text-[#991B1B] border-[#FCA5A5]'
              }`}
            >
              <div className="flex items-center gap-2 font-extrabold">
                <Lock
                  className={`w-4 h-4 shrink-0 ${
                    canUnlock
                      ? 'text-[#4ADE80]'
                      : isRoutineDirectApproved
                        ? 'text-[#166534]'
                        : 'text-[#991B1B]'
                  }`}
                />
                <span>
                  {isRoutineDirectApproved
                    ? `تم الاعتماد المباشر للبلاغ الروتيني بتدوين الموظف (${report.createdByName}${
                        report.createdByLoginId ? ` #${report.createdByLoginId}` : ''
                      }) والمشرف (${report.reviewedByName}${
                        report.reviewedByLoginId ? ` #${report.reviewedByLoginId}` : ''
                      }) دون تصعيد`
                    : 'تم الاعتماد والختم النهائي من مدير السلامة — السجل مقفل للقراءة فقط'}
                </span>
              </div>
              {canUnlock && onUnlockReport && (
                <button
                  type="button"
                  onClick={() => onUnlockReport(report.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#4ADE80] hover:bg-[#5CE68C] text-[#1F261F] font-black transition cursor-pointer shrink-0"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>فتح القفل للتعديل</span>
                </button>
              )}
            </div>
          )}

          {/* Unified Official Pullman Zamzam Makkah Report Card */}
          {report.investigationData ? (
            <OfficialIncidentInvestigationCard
              report={report}
              onPreviewPhoto={onPreviewPhoto}
            />
          ) : (
            <OfficialPullmanReportCard
              data={buildFieldReportOfficialCard(report)}
              onPreviewPhoto={onPreviewPhoto}
            />
          )}

          <ReportUpdateHistorySection
            entries={report.updateHistory}
            lang={lang}
          />
        </div>

        {/* Unified Export & Print Footer */}
        <div className="px-5 py-3.5 border-t border-[#D5DDD6] bg-white flex flex-wrap items-center justify-end gap-2">
          {isReturnedInvestigation &&
            canEditReturnedInvestigation &&
            onEditReturnedInvestigation && (
              <button
                type="button"
                onClick={() => onEditReturnedInvestigation(report)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-black cursor-pointer me-auto"
              >
                <Edit3 className="w-4 h-4" />
                <span>تعديل وإعادة إرسال</span>
              </button>
            )}
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl border border-[#D5DDD6] bg-white hover:bg-[#F4F6F4] text-xs font-bold text-[#525E54] cursor-pointer"
          >
            إغلاق
          </button>
          <button
            type="button"
            onClick={() => onSaveReportFile(report)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D5DDD6] bg-white hover:bg-[#F4F6F4] text-[#3B443B] text-xs font-bold cursor-pointer"
          >
            <FileDown className="w-4 h-4" />
            <span>حفظ ملف HTML</span>
          </button>
          <button
            type="button"
            disabled={exportingPng}
            onClick={() => void handleSavePng()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#5CE68C] text-[#1F261F] text-xs font-extrabold cursor-pointer disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            <span>
              {exportingPng ? 'جاري التصدير...' : 'حفظ كصورة للواتساب (PNG)'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onShareWhatsApp(report)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#4ADE80] bg-[#EEFBF2] hover:bg-[#DCFCE7] text-[#1F261F] text-xs font-extrabold cursor-pointer"
          >
            <MessageCircle className="w-4 h-4 text-[#16A34A]" />
            <span>مشاركة واتساب</span>
          </button>
          <button
            type="button"
            onClick={() => onEmailReport(report)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D5DDD6] bg-[#F4F6F4] hover:bg-[#E7ECE7] text-[#3B443B] text-xs font-extrabold cursor-pointer"
          >
            <Mail className="w-4 h-4" />
            <span>إرسال بالبريد</span>
          </button>
          <button
            type="button"
            onClick={() => onPrint(report.id)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold cursor-pointer"
          >
            <Printer className="w-4 h-4 text-[#4ADE80]" />
            <span>طباعة / PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
}
