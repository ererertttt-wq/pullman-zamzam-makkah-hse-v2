import {
  AlertTriangle,
  ClipboardCheck,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { useMemo } from 'react';
import type {
  DailyInspectionAxis,
  HseReport,
  Language,
  OfficialApprovalStamp,
  ShiftAttendanceRecord,
  SupervisorDailyReport,
  UserAccount,
} from '../types';
import {
  computeAttendanceSummary,
  getDeduplicatedShiftEntries,
} from '../utils/attendanceHelpers';
import { getOperationalShiftDate } from '../utils/makkahTime';
import { SupervisorDailyReportView } from './SupervisorDailyReportView';

export interface DailyReportsViewProps {
  lang: Language;
  currentUser: UserAccount;
  reports: SupervisorDailyReport[];
  fieldReports?: HseReport[];
  shiftAttendances?: ShiftAttendanceRecord[];
  inspectionAxes?: DailyInspectionAxis[];
  onManageAxes?: () => void;
  isDailyAutoCompileReady?: boolean;
  onEnsureDailyReportForDate?: (
    targetDate: string,
    options?: { silent?: boolean; forceEvenIfPreview?: boolean }
  ) => Promise<SupervisorDailyReport | null>;
  onSubmitReport: (
    report: SupervisorDailyReport,
    isResubmission?: boolean
  ) => void;
  onSupervisorConfirmDailyReport?: (
    reportId: string,
    supervisorNotes: string,
    supervisorSignature?: string,
    supervisorStamp?: OfficialApprovalStamp
  ) => void;
  onSupervisorReturnDailyReport?: (
    reportId: string,
    returnNotes: string
  ) => void;
  onApproveDailyReport?: (
    reportId: string,
    managerNotes: string,
    managerSignature?: string,
    managerStamp?: OfficialApprovalStamp
  ) => void;
  onUnlockDailyReport?: (reportId: string) => void;
  onPrintDailyReport?: (report: SupervisorDailyReport) => void;
  onPreviewPhoto?: (src: string) => void;
  onToast?: (msg: string, variant: 'success' | 'info' | 'warning') => void;
  canManageRecords?: boolean;
  onAdminEditDailyReport?: (report: SupervisorDailyReport) => void;
  onAdminDeleteDailyReport?: (report: SupervisorDailyReport) => void;
}

export function DailyReportsView({
  fieldReports = [],
  shiftAttendances = [],
  ...dailyReportProps
}: DailyReportsViewProps) {
  const operationalDate = getOperationalShiftDate();

  const todaySummary = useMemo(() => {
    let presentCount = 0;
    let totalStaff = 0;
    for (const sh of ['morning', 'evening', 'night'] as const) {
      const entries = getDeduplicatedShiftEntries(
        shiftAttendances,
        operationalDate,
        sh
      );
      const sum = computeAttendanceSummary(entries);
      presentCount += sum.present + (sum.substitute || 0);
      totalStaff += sum.total;
    }

    const getReportOperationalDate = (iso?: string): string => {
      if (!iso) return '';
      const d = new Date(iso);
      return Number.isNaN(d.getTime()) ? iso.slice(0, 10) : getOperationalShiftDate(d);
    };

    const inspectionsToday = fieldReports.filter(
      (r) =>
        getReportOperationalDate(r.createdAt) === operationalDate &&
        r.category === 'inspection'
    ).length;

    const incidentsToday = fieldReports.filter(
      (r) =>
        getReportOperationalDate(r.createdAt) === operationalDate &&
        r.category !== 'inspection'
    ).length;

    const openMaintenanceItems = fieldReports.filter(
      (r) =>
        r.category !== 'inspection' &&
        r.actionStatus !== 'resolved' &&
        !r.managerApprovedAt
    ).length;

    return {
      presentCount,
      totalStaff,
      inspectionsToday,
      incidentsToday,
      openMaintenanceItems,
    };
  }, [shiftAttendances, fieldReports, operationalDate]);

  return (
    <div dir="rtl" className="space-y-5">
      {/* Live Operational Daily Summary Strip (Attendance, Inspections, Field Incidents, Open Maintenance) */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-[#DCE3DC] p-3.5 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#3B443B] text-[#4ADE80] flex items-center justify-center shrink-0">
            <UserCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[#5A655A] truncate">
              الحضور اليوم ({operationalDate})
            </p>
            <p className="text-base sm:text-lg font-black font-mono-tabular text-[#3B443B]">
              {todaySummary.presentCount}
              <span className="text-xs font-bold text-[#5A655A]">
                {' '}
                / {todaySummary.totalStaff}
              </span>
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#DCE3DC] p-3.5 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#EEFBF2] text-[#166534] border border-[#BBF7D0] flex items-center justify-center shrink-0">
            <ClipboardCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[#5A655A] truncate">
              جولات التفتيش اليوم
            </p>
            <p className="text-base sm:text-lg font-black font-mono-tabular text-[#3B443B]">
              {todaySummary.inspectionsToday}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#DCE3DC] p-3.5 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#F4F6F4] text-[#3B443B] border border-[#DCE3DC] flex items-center justify-center shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[#5A655A] truncate">
              البلاغات الميدانية اليوم
            </p>
            <p className="text-base sm:text-lg font-black font-mono-tabular text-[#3B443B]">
              {todaySummary.incidentsToday}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#DCE3DC] p-3.5 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 flex items-center justify-center shrink-0">
            <Wrench className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[#5A655A] truncate">
              بلاغات الصيانة المفتوحة
            </p>
            <p className="text-base sm:text-lg font-black font-mono-tabular text-rose-700">
              {todaySummary.openMaintenanceItems}
            </p>
          </div>
        </div>
      </section>

      {/* Consolidated Daily Management Summary & Final Manager Sign-off */}
      <SupervisorDailyReportView
        {...dailyReportProps}
        shiftAttendances={shiftAttendances}
      />
    </div>
  );
}
