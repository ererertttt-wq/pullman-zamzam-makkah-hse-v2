import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Download,
  Eye,
  FileCheck2,
  FileWarning,
  HeartPulse,
  MapPin,
  PhoneCall,
  PhoneMissed,
  Plus,
  Printer,
  Search,
  ShieldAlert,
  TrendingUp,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { getUserRoleLabel, localizeAreaLabel } from '../i18n';
import { isTaskAssignedToUser } from '../storage';
import {
  isSupervisorTier,
  type AdminViolationMinute,
  type HseReport,
  type HseTask,
  type Language,
  type MedicalCase,
  type PerformanceAlert,
  type RouteId,
  type ShiftAttendanceRecord,
  type SupervisorDailyReport,
  type UserAccount,
} from '../types';
import { getMakkahTodayDateStr } from '../utils/makkahTime';
import {
  isHiddenSystemAccount,
  isQaTestAccount,
  isSupportAccount,
  isSystemAdmin,
  matchesEmployeeIdentifier,
} from '../utils/permissions';
import {
  isTaskOpenForUser,
} from '../utils/taskConfirmations';
import {
  SeverityIndicator,
  StatusIndicator,
} from '../components/StatusIndicator';
import { getRecordRiyadhDateStr } from '../utils/monthlyArchiveExport';
import {
  countReportsAwaitingManagerApproval,
  getSupervisorPendingReviewSummary,
  isDirectSupervisorApprovedRoutineReport,
  isReportAwaitingManagerFinalSeal,
  isReportPendingSupervisorReview,
} from '../utils/supervisorReview';
import type { FinalReportApprovalFilter } from './FinalReportsView';
import type { TaskStatusFilter } from './TasksView';

type PeriodKey = 'today' | 'week' | 'month';
type StaffFilterRole = 'all' | 'employees' | 'supervisors';
type IncidentLogTab =
  | 'all'
  | 'critical_open'
  | 'pending_approval'
  | 'supervisor_approved'
  | 'approved'
  | 'admin_minutes';

export interface ManagerSupervisionDashboardProps {
  lang: Language;
  user: UserAccount;
  users: UserAccount[];
  floors: string[];
  reports: HseReport[];
  tasks: HseTask[];
  medicalCases?: MedicalCase[];
  dailyReports?: SupervisorDailyReport[];
  shiftAttendances?: ShiftAttendanceRecord[];
  adminMinutes?: AdminViolationMinute[];
  performanceAlerts?: PerformanceAlert[];
  onNavigate: (route: RouteId) => void;
  onOpenFilteredTasks?: (filter: TaskStatusFilter) => void;
  onOpenFinalReports?: (filter: FinalReportApprovalFilter) => void;
  onOpenAdminMinutes?: () => void;
  onOpenCriticalReports?: () => void;
  onAssignFloorTask?: (floor: string, zoneLabel?: string) => void;
  onInspectReport: (reportId: string) => void;
  onPrintReport: (reportId: string) => void;
}

function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec((monthKey || '').trim());
  if (!match) return monthKey;
  const year = Number.parseInt(match[1], 10);
  const monthIdx = Number.parseInt(match[2], 10) - 1;
  const dt = new Date(Date.UTC(year, monthIdx + deltaMonths, 1));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function getPeriodDateRange(
  period: PeriodKey,
  todayStr: string,
  selectedMonth: string
): { startStr: string; endStr: string } {
  if (period === 'today') return { startStr: todayStr, endStr: todayStr };
  if (period === 'month') {
    const fallbackMonth = todayStr.slice(0, 7);
    const cleanMonth = /^\d{4}-\d{2}$/.test(selectedMonth)
      ? selectedMonth
      : fallbackMonth;
    const [yStr, mStr] = cleanMonth.split('-');
    const year = Number.parseInt(yStr, 10);
    const monthNum = Number.parseInt(mStr, 10);
    const lastDay = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
    return {
      startStr: `${yStr}-${mStr}-01`,
      endStr: `${yStr}-${mStr}-${String(lastDay).padStart(2, '0')}`,
    };
  }
  const parts = todayStr.split('-').map((n) => Number.parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return { startStr: todayStr, endStr: todayStr };
  }
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  dt.setUTCDate(dt.getUTCDate() - 6);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return { startStr: `${y}-${m}-${d}`, endStr: todayStr };
}

function getRecordDateStr(isoOrDate?: string): string {
  if (!isoOrDate) return '';
  const trimmed = isoOrDate.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return getMakkahTodayDateStr(parsed);
  }
  return trimmed.slice(0, 10);
}

function formatDurationMinutes(avgMinutes: number | null, lang: Language): string {
  if (avgMinutes === null || !Number.isFinite(avgMinutes)) {
    return '—';
  }
  const rounded = Math.max(1, Math.round(avgMinutes));
  if (rounded < 60) {
    return lang === 'ar' ? `${rounded} د` : `${rounded}m`;
  }
  const hrs = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (lang === 'ar') {
    return mins > 0 ? `${hrs} س ${mins} د` : `${hrs} س`;
  }
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
}

interface StaffRowMetric {
  member: UserAccount;
  isSupervisor: boolean;
  assignedTasks: number;
  completedTasks: number;
  remainingTasks: number;
  inspectionsCount: number;
  completionPct: number | null;
  avgResponseMinutes: number | null;
  violationsCount: number;
  callCenterMissedCount: number;
  totalDeductions: number;
  disciplineIndex: number;
  returnedItemsCount: number;
  openTasksList: HseTask[];
  memberMinutes: AdminViolationMinute[];
  memberAlerts: PerformanceAlert[];
  developmentNotes: string[];
}

interface HotelZoneMetric {
  key: string;
  labelAr: string;
  labelEn: string;
  coveragePct: number;
  roundsCount: number;
  openHazards: number;
  sampleFloor: string;
  subtitle: string;
}

export function ManagerSupervisionDashboard({
  lang,
  user,
  users,
  floors,
  reports,
  tasks,
  medicalCases = [],
  dailyReports = [],
  adminMinutes = [],
  performanceAlerts = [],
  onNavigate,
  onOpenFinalReports,
  onOpenAdminMinutes,
  onOpenCriticalReports,
  onAssignFloorTask,
  onInspectReport,
  onPrintReport,
}: ManagerSupervisionDashboardProps) {
  const isAr = lang === 'ar';
  const todayStr = getMakkahTodayDateStr();
  const currentMonthKey = todayStr.slice(0, 7);
  const [period, setPeriod] = useState<PeriodKey>('month');
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey);
  const [staffSearch, setStaffSearch] = useState('');
  const [staffRoleFilter, setStaffRoleFilter] =
    useState<StaffFilterRole>('all');
  const [logTab, setLogTab] = useState<IncidentLogTab>('all');
  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);

  const { startStr: rangeStartStr, endStr: rangeEndStr } = useMemo(
    () => getPeriodDateRange(period, todayStr, selectedMonth),
    [period, todayStr, selectedMonth]
  );

  const activeReports = useMemo(
    () => reports.filter((r) => r.status !== 'cancelled' && !r.cancelledAt),
    [reports]
  );

  const activeTasks = useMemo(
    () => tasks.filter((tk) => tk.status !== 'cancelled'),
    [tasks]
  );

  const activeAdminMinutes = useMemo(
    () =>
      adminMinutes.filter(
        (m) =>
          m.status !== 'cancelled' &&
          m.approvalStage !== 'cancelled' &&
          !m.cancelledAt
      ),
    [adminMinutes]
  );

  const inPeriod = (isoOrDate?: string) => {
    const d = getRecordDateStr(isoOrDate);
    return Boolean(d) && d >= rangeStartStr && d <= rangeEndStr;
  };

  const periodReports = useMemo(
    () => activeReports.filter((r) => inPeriod(r.createdAt)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeReports, rangeStartStr, rangeEndStr]
  );

  const periodTasks = useMemo(
    () =>
      activeTasks.filter(
        (tk) =>
          inPeriod(tk.createdAt) ||
          inPeriod(tk.dueDate) ||
          inPeriod(tk.updatedAt)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeTasks, rangeStartStr, rangeEndStr]
  );

  const scopedReports = useMemo(
    () => (period === 'month' ? periodReports : activeReports),
    [period, periodReports, activeReports]
  );

  const scopedTasks = useMemo(
    () => (period === 'month' ? periodTasks : activeTasks),
    [period, periodTasks, activeTasks]
  );

  const scopedAdminMinutes = useMemo(
    () =>
      period === 'month'
        ? activeAdminMinutes.filter((m) =>
            inPeriod(m.violationDate || m.createdAt)
          )
        : activeAdminMinutes,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [period, activeAdminMinutes, rangeStartStr, rangeEndStr]
  );

  const scopedDailyReports = useMemo(
    () =>
      period === 'month'
        ? dailyReports.filter((dr) => inPeriod(dr.date || dr.submittedAt))
        : dailyReports,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [period, dailyReports, rangeStartStr, rangeEndStr]
  );

  const scopedPerformanceAlerts = useMemo(
    () =>
      period === 'month'
        ? performanceAlerts.filter((a) =>
            a.evaluationMonth
              ? a.evaluationMonth === selectedMonth
              : inPeriod(a.incidentDate || a.issuedAt)
          )
        : performanceAlerts,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [period, performanceAlerts, selectedMonth, rangeStartStr, rangeEndStr]
  );

  // ---------------------------------------------------------------------------
  // 1. LIVE HOTEL COVERAGE MAP & ZONE INDICATORS
  // ---------------------------------------------------------------------------
  const floorStatusList = useMemo(() => {
    const uniqueFloors = Array.from(new Set(floors.filter(Boolean)));
    return uniqueFloors.map((fl) => {
      const flUpper = fl.toUpperCase();
      const flReports = periodReports.filter(
        (r) => String(r.floor || '').trim().toUpperCase() === flUpper
      );
      const flInspections = flReports.filter(
        (r) => r.category === 'inspection'
      );
      const flApprovedTasks = periodTasks.filter((tk) => {
        if (tk.status !== 'approved' && tk.status !== 'approved_by_supervisor') {
          return false;
        }
        const taskFloors =
          Array.isArray(tk.floors) && tk.floors.length > 0
            ? tk.floors
            : String(tk.floor || '')
                .split(/[،,]+/)
                .map((s) => s.trim())
                .filter(Boolean);
        return taskFloors.some((tf) => tf.trim().toUpperCase() === flUpper);
      });
      const openHighRisk = scopedReports.filter(
        (r) =>
          String(r.floor || '').trim().toUpperCase() === flUpper &&
          (r.severity === 'high' || r.severity === 'critical') &&
          r.status !== 'approved' &&
          !r.managerApprovedAt
      ).length;
      const covered = flReports.length > 0 || flApprovedTasks.length > 0;
      const totalRounds =
        (flInspections.length || flReports.length) + flApprovedTasks.length;
      return {
        floor: fl,
        roundsCount: totalRounds,
        openHighRisk,
        covered,
      };
    });
  }, [scopedReports, floors, periodReports, periodTasks]);

  const hotelCoveragePct = useMemo(() => {
    if (floorStatusList.length === 0) return 0;
    const coveredCount = floorStatusList.filter((f) => f.covered).length;
    return Math.round((coveredCount / floorStatusList.length) * 100);
  }, [floorStatusList]);

  const zoneMetrics = useMemo<HotelZoneMetric[]>(() => {
    const guestFloors = floorStatusList.filter((f) => /^\d{1,2}$/.test(f.floor));
    const podiumFloors = floorStatusList.filter((f) =>
      /^(P\d+|M\d+)$/i.test(f.floor)
    );

    const matchArea = (r: HseReport, keywords: string[]) => {
      const hay = `${r.area || ''} ${r.title || ''} ${r.locationZone || ''}`.toLowerCase();
      return keywords.some((k) => hay.includes(k));
    };

    const makeAreaZone = (
      key: string,
      labelAr: string,
      labelEn: string,
      keywords: string[],
      targetRounds: number,
      sampleFloor: string
    ): HotelZoneMetric => {
      const matched = periodReports.filter((r) => matchArea(r, keywords));
      const openHazards = scopedReports.filter(
        (r) =>
          matchArea(r, keywords) &&
          (r.severity === 'high' || r.severity === 'critical') &&
          r.status !== 'approved' &&
          !r.managerApprovedAt
      ).length;
      const coveragePct = Math.min(
        100,
        Math.round((matched.length / Math.max(1, targetRounds)) * 100)
      );
      return {
        key,
        labelAr,
        labelEn,
        coveragePct,
        roundsCount: matched.length,
        openHazards,
        sampleFloor,
        subtitle: isAr
          ? `${matched.length} جولة/بلاغ في الفترة`
          : `${matched.length} rounds/reports`,
      };
    };

    const guestCovered = guestFloors.filter((f) => f.covered).length;
    const guestRounds = guestFloors.reduce((s, f) => s + f.roundsCount, 0);
    const guestHazards = guestFloors.reduce((s, f) => s + f.openHighRisk, 0);

    const podiumCovered = podiumFloors.filter((f) => f.covered).length;
    const podiumRounds = podiumFloors.reduce((s, f) => s + f.roundsCount, 0);
    const podiumHazards = podiumFloors.reduce((s, f) => s + f.openHighRisk, 0);

    const targetFactor = period === 'today' ? 1 : period === 'week' ? 3 : 8;

    return [
      {
        key: 'guest_floors',
        labelAr: 'طوابق النزلاء (01–33)',
        labelEn: 'Guest Floors (01–33)',
        coveragePct:
          guestFloors.length > 0
            ? Math.round((guestCovered / guestFloors.length) * 100)
            : 0,
        roundsCount: guestRounds,
        openHazards: guestHazards,
        sampleFloor:
          guestFloors.find((f) => !f.covered)?.floor ||
          guestFloors[0]?.floor ||
          '01',
        subtitle: isAr
          ? `${guestCovered} من ${guestFloors.length} طابق مغطّى`
          : `${guestCovered}/${guestFloors.length} floors covered`,
      },
      {
        key: 'podium_mezzanine',
        labelAr: 'أدوار الخدمات (P11–P13 و M1–M2)',
        labelEn: 'Podium & Mezzanine (P11–P13, M1–M2)',
        coveragePct:
          podiumFloors.length > 0
            ? Math.round((podiumCovered / podiumFloors.length) * 100)
            : 0,
        roundsCount: podiumRounds,
        openHazards: podiumHazards,
        sampleFloor:
          podiumFloors.find((f) => !f.covered)?.floor ||
          podiumFloors[0]?.floor ||
          'P11',
        subtitle: isAr
          ? `${podiumCovered} من ${podiumFloors.length} دور مغطّى`
          : `${podiumCovered}/${podiumFloors.length} levels covered`,
      },
      makeAreaZone(
        'kitchens',
        'المطابخ والمطاعم',
        'Kitchens & F&B',
        ['مطبخ', 'مطابخ', 'مطعم', 'kitchen', 'restaurant', 'f&b', 'pantry'],
        targetFactor,
        'P12'
      ),
      makeAreaZone(
        'mep_storage',
        'غرف الكهرباء والخدمات والمستودعات',
        'MEP, Service & Storage',
        ['كهرباء', 'مستودع', 'مخزن', 'ميكانيك', 'رايزر', 'mep', 'electrical', 'storage', 'riser', 'service'],
        targetFactor,
        'P11'
      ),
      makeAreaZone(
        'lobby_parking',
        'البهو والمداخل',
        'Lobby & Entrances',
        ['بهو', 'مدخل', 'استقبال', 'موقف', 'مواقف', 'lobby', 'entrance', 'parking', 'reception'],
        targetFactor,
        'M1'
      ),
      makeAreaZone(
        'emergency',
        'مخارج ونقاط الطوارئ والمصاعد',
        'Emergency Exits & Elevators',
        ['طوارئ', 'حريق', 'مخرج', 'مصعد', 'مصاعد', 'إسعاف', 'emergency', 'fire', 'exit', 'elevator'],
        targetFactor,
        '01'
      ),
    ];
  }, [scopedReports, floorStatusList, isAr, period, periodReports]);

  // ---------------------------------------------------------------------------
  // 2. ALL STAFF & SUPERVISORS PERFORMANCE TABLE
  // ---------------------------------------------------------------------------
  const staffMetrics = useMemo<StaffRowMetric[]>(() => {
    const operationalStaff = users.filter(
      (u) => !isSupportAccount(u) && !isSystemAdmin(u)
    );

    return operationalStaff
      .map((member) => {
        const isSup = isSupervisorTier(member.role);
        const memberTasks = periodTasks.filter((tk) =>
          isTaskAssignedToUser(tk, member)
        );
        const completedTasks = memberTasks.filter(
          (tk) =>
            tk.status === 'approved_by_supervisor' || tk.status === 'approved'
        ).length;
        const openTasksList = scopedTasks.filter((tk) =>
          isTaskOpenForUser(tk, member, users)
        );
        const remainingTasks = Math.max(0, memberTasks.length - completedTasks);

        const memberReports = periodReports.filter((r) =>
          matchesEmployeeIdentifier([r.createdById], member)
        );
        const memberInspections = memberReports.filter(
          (r) => r.category === 'inspection' && !r.workflowTrack
        );
        const approvedInspections = memberInspections.filter(
          (r) =>
            r.status === 'approved_by_supervisor' ||
            r.status === 'approved' ||
            r.status === 'pending_manager' ||
            Boolean(r.managerApprovedAt)
        ).length;

        const denom = memberTasks.length + memberInspections.length;
        const numer = completedTasks + approvedInspections;
        const completionPct =
          memberTasks.length > 0 && denom > 0
            ? Math.round((numer / denom) * 100)
            : null;

        // Average response time (minutes) computed from real timestamps on member's tasks/reports
        const responseDurationsMin: number[] = [];
        memberTasks.forEach((tk) => {
          const startMs = Date.parse(tk.createdAt || '');
          const endStr =
            tk.assigneeConfirmations?.[member.id]?.confirmedAt ||
            tk.startedAt ||
            tk.updatedAt;
          const endMs = Date.parse(endStr || '');
          if (Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs) {
            const diffMin = (endMs - startMs) / 60_000;
            if (diffMin <= 60 * 72) {
              responseDurationsMin.push(diffMin);
            }
          }
        });
        if (isSup) {
          periodReports.forEach((r) => {
            const stampTime =
              r.supervisorStamp?.isoTimestamp || r.supervisorStamp?.stampedAt;
            if (
              matchesEmployeeIdentifier(
                [r.supervisorStamp?.approverId],
                member
              ) &&
              stampTime
            ) {
              const sMs = Date.parse(r.createdAt || '');
              const eMs = Date.parse(stampTime);
              if (Number.isFinite(sMs) && Number.isFinite(eMs) && eMs > sMs) {
                const diffMin = (eMs - sMs) / 60_000;
                if (diffMin <= 60 * 72) responseDurationsMin.push(diffMin);
              }
            }
          });
        }
        const avgResponseMinutes =
          responseDurationsMin.length > 0
            ? responseDurationsMin.reduce((a, b) => a + b, 0) /
              responseDurationsMin.length
            : null;

        const memberMinutes = scopedAdminMinutes.filter((m) =>
          matchesEmployeeIdentifier([m.employeeId, m.employeeLoginId], member)
        );
        const totalDeductions = memberMinutes.reduce(
          (sum, m) =>
            sum + (Number.isFinite(m.deductionPoints) ? m.deductionPoints : 0),
          0
        );
        const callCenterMissedCount = memberMinutes.filter(
          (m) =>
            m.callCenterStatus === 'no_answer' ||
            m.violationType === 'call_center_no_response'
        ).length;
        const disciplineIndex = Math.max(0, 100 - totalDeductions);

        const memberAlerts = scopedPerformanceAlerts.filter((a) =>
          matchesEmployeeIdentifier([a.targetUserId, a.targetLoginId], member)
        );

        const returnedTasksCount = scopedTasks.filter(
          (tk) => isTaskAssignedToUser(tk, member) && tk.status === 'returned'
        ).length;
        const returnedReportsCount = scopedReports.filter(
          (r) =>
            matchesEmployeeIdentifier([r.createdById], member) &&
            (r.status === 'open' || r.status === 'returned')
        ).length;
        const returnedItemsCount = returnedTasksCount + returnedReportsCount;

        // Auto-extracted development points for manager inspection modal
        const developmentNotes: string[] = [];
        if (returnedItemsCount > 0) {
          developmentNotes.push(
            isAr
              ? `لديه (${returnedItemsCount}) مهمة/تقرير معاد من المشرف للتصحيح واستكمال التوثيق.`
              : `Has ${returnedItemsCount} returned task(s)/report(s) requiring correction.`
          );
        }
        if (callCenterMissedCount > 0) {
          developmentNotes.push(
            isAr
              ? `سُجّل عدم رد على كول سنتر السلامة (13) عدد (${callCenterMissedCount}) مرة — يلزم التوجيه للرد الفوري.`
              : `Recorded ${callCenterMissedCount} no-answer incident(s) on Safety Call Center (13).`
          );
        }
        if (memberMinutes.length > 0 && callCenterMissedCount === 0) {
          developmentNotes.push(
            isAr
              ? `محاضر إدارية مسجّلة: (${memberMinutes.length}) بإجمالي خصم (-${totalDeductions}) نقطة.`
              : `${memberMinutes.length} administrative minute(s) totaling -${totalDeductions} pts.`
          );
        }
        if (completionPct !== null && completionPct < 85) {
          developmentNotes.push(
            isAr
              ? `نسبة الإنجاز الفردي (${completionPct}%) أقل من المستهدف (85%) خلال الفترة المحددة.`
              : `Individual completion (${completionPct}%) is below the 85% target.`
          );
        }
        if (openTasksList.length >= 3) {
          developmentNotes.push(
            isAr
              ? `تراكم (${openTasksList.length}) مهمة مفتوحة حالياً — يُنصح بمتابعة سرعة الإغلاق.`
              : `${openTasksList.length} open tasks currently pending completion.`
          );
        }

        return {
          member,
          isSupervisor: isSup,
          assignedTasks: memberTasks.length,
          completedTasks,
          remainingTasks,
          inspectionsCount: memberInspections.length,
          completionPct,
          avgResponseMinutes,
          violationsCount: memberMinutes.length,
          callCenterMissedCount,
          totalDeductions,
          disciplineIndex,
          returnedItemsCount,
          openTasksList,
          memberMinutes,
          memberAlerts,
          developmentNotes,
        };
      })
      .sort((a, b) => {
        if (a.isSupervisor !== b.isSupervisor) return a.isSupervisor ? -1 : 1;
        return (b.completionPct ?? -1) - (a.completionPct ?? -1);
      });
  }, [
    scopedAdminMinutes,
    scopedReports,
    scopedTasks,
    isAr,
    scopedPerformanceAlerts,
    periodReports,
    periodTasks,
    users,
  ]);

  const filteredStaffMetrics = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    return staffMetrics.filter((row) => {
      if (staffRoleFilter === 'employees' && row.isSupervisor) return false;
      if (staffRoleFilter === 'supervisors' && !row.isSupervisor) return false;
      if (!q) return true;
      return (
        row.member.name.toLowerCase().includes(q) ||
        (row.member.loginId || '').toLowerCase().includes(q)
      );
    });
  }, [staffMetrics, staffRoleFilter, staffSearch]);

  const selectedStaff = useMemo(
    () => staffMetrics.find((s) => s.member.id === selectedStaffId) || null,
    [selectedStaffId, staffMetrics]
  );

  // Top-level executive summary indicators
  const teamAvgCompletionPct = useMemo(() => {
    const activeRows = staffMetrics.filter(
      (s) => s.assignedTasks > 0 && s.completionPct !== null
    );
    if (activeRows.length === 0) return 0;
    return Math.round(
      activeRows.reduce((sum, s) => sum + (s.completionPct ?? 0), 0) /
        activeRows.length
    );
  }, [staffMetrics]);

  const openCriticalReportsCount = useMemo(
    () =>
      scopedReports.filter(
        (r) =>
          (r.severity === 'high' || r.severity === 'critical') &&
          r.status !== 'approved' &&
          !r.managerApprovedAt
      ).length,
    [scopedReports]
  );

  const supervisorPendingSummary = useMemo(
    () =>
      getSupervisorPendingReviewSummary({
        reports: scopedReports,
        tasks: scopedTasks,
        dailyReports: scopedDailyReports,
        users,
      }),
    [scopedReports, scopedTasks, scopedDailyReports, users]
  );

  const pendingSupervisorReportsCount =
    supervisorPendingSummary.pendingReportsCount;

  const pendingManagerApprovalsCount = useMemo(
    () => countReportsAwaitingManagerApproval(scopedReports),
    [scopedReports]
  );

  const pendingAdminMinutesCount = useMemo(
    () =>
      scopedAdminMinutes.filter((m) => m.approvalStage === 'pending_manager')
        .length,
    [scopedAdminMinutes]
  );

  // Sync Medical & First-Aid Cases with the active Asia/Riyadh period window (Today / Week / Selected Month)
  // and exclude hidden system/test accounts so "الشهر" matches Monthly Archive ("الأرشفة الشهرية") exactly.
  const activeMedicalCases = useMemo(() => {
    return (medicalCases || []).filter((mc) => {
      if (
        isSupportAccount({ id: mc.createdById || '', loginId: mc.createdById || '' }) ||
        isQaTestAccount({ id: mc.createdById || '', loginId: mc.createdById || '' })
      ) {
        return false;
      }
      const cleanName = String(mc.createdByName || '').trim().toLowerCase();
      if (
        cleanName.includes('تجربة مشرف سلامة') ||
        cleanName.includes('الدعم الفني') ||
        cleanName === 'technical support' ||
        cleanName === 'qa.tester'
      ) {
        return false;
      }
      if (mc.createdById) {
        const matched = users.find(
          (u) => u.id === mc.createdById || u.loginId === mc.createdById
        );
        if (matched && isHiddenSystemAccount(matched)) {
          return false;
        }
      }
      const caseDate = getRecordRiyadhDateStr(mc.date, mc.createdAt);
      return (
        Boolean(caseDate) &&
        caseDate >= rangeStartStr &&
        caseDate <= rangeEndStr
      );
    });
  }, [medicalCases, users, rangeStartStr, rangeEndStr]);

  const unsignedMedicalCasesCount = useMemo(
    () => activeMedicalCases.filter((mc) => !mc.dutyManagerSignature).length,
    [activeMedicalCases]
  );

  // ---------------------------------------------------------------------------
  // 3. INCIDENTS, REPORTS & ADMIN MINUTES LOG
  // ---------------------------------------------------------------------------
  const filteredLogReports = useMemo(() => {
    if (logTab === 'admin_minutes') return [];
    return scopedReports
      .filter((r) => {
        if (logTab === 'critical_open') {
          return (
            (r.severity === 'high' || r.severity === 'critical') &&
            r.status !== 'approved' &&
            !r.managerApprovedAt
          );
        }
        if (logTab === 'pending_approval') {
          return (
            isReportPendingSupervisorReview(r) ||
            isReportAwaitingManagerFinalSeal(r)
          );
        }
        if (logTab === 'supervisor_approved') {
          return (
            !r.managerApprovedAt &&
            (isDirectSupervisorApprovedRoutineReport(r) ||
              r.status === 'approved')
          );
        }
        if (logTab === 'approved') {
          return Boolean(r.managerApprovedAt);
        }
        return true;
      })
      .slice(0, 12);
  }, [scopedReports, logTab]);

  // Quick CSV Export for Monthly Supervision & Performance Report
  const handleExportPerformanceCsv = () => {
    const headers = isAr
      ? [
          'الاسم',
          'الرقم الوظيفي',
          'الدور',
          'المهام المسندة',
          'المهام المنجزة',
          'المتبقية',
          'جولات التفتيش',
          'نسبة الإنجاز (%)',
          'متوسط وقت الاستجابة',
          'المحاضر الإدارية',
          'عدم الرد كول سنتر 13',
          'مؤشر الانضباط (/100)',
        ]
      : [
          'Name',
          'Badge ID',
          'Role',
          'Assigned Tasks',
          'Completed Tasks',
          'Remaining',
          'Inspections',
          'Completion (%)',
          'Avg Response Time',
          'Admin Minutes',
          'Call Center 13 No-Answer',
          'Discipline Index (/100)',
        ];

    const escapeCsv = (val: unknown) => {
      const s = String(val ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };

    const rows = staffMetrics.map((row) => [
      row.member.name,
      row.member.loginId,
      getUserRoleLabel(lang, row.member),
      row.assignedTasks,
      row.completedTasks,
      row.remainingTasks,
      row.inspectionsCount,
      row.completionPct === null
        ? isAr
          ? 'لا توجد مهام'
          : '—'
        : `${row.completionPct}%`,
      formatDurationMinutes(row.avgResponseMinutes, lang),
      row.violationsCount,
      row.callCenterMissedCount,
      row.disciplineIndex,
    ]);

    const csvContent =
      '\uFEFF' +
      [headers, ...rows].map((r) => r.map(escapeCsv).join(',')).join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download =
      period === 'month'
        ? `pullman-hse-supervision-month-${selectedMonth}.csv`
        : `pullman-hse-supervision-${period}-${todayStr}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const periodLabels: Record<PeriodKey, { ar: string; en: string }> = {
    today: { ar: 'اليوم', en: 'Today' },
    week: { ar: 'الأسبوع', en: 'This Week' },
    month: { ar: 'الشهر', en: 'This Month' },
  };

  return (
    <div className="space-y-6">
      {/* Executive Command Header */}
      <div className="bg-[#3B443B] text-white rounded-2xl p-5 sm:p-6 border border-[#2E362E]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-[#4ADE80] text-xs font-extrabold tracking-wide">
              {isAr
                ? 'لوحة الإشراف الكامل على الفندق — فندق بولمان زمزم مكة'
                : 'Full Hotel Supervision Command Center — Pullman Zamzam Makkah'}
            </p>
            <h1 className="text-xl sm:text-2xl font-black mt-1 tracking-tight">
              {isAr
                ? `الإشراف التنفيذي — ${user.name}`
                : `Executive Supervision — ${user.name}`}
            </h1>
            <p className="text-white/75 text-xs sm:text-sm mt-1">
              {isAr
                ? 'رؤية شاملة وحية لتغطية طوابق ومناطق الفندق، أداء جميع الموظفين والمشرفين، وسلسلة الاعتماد.'
                : 'Real-time hotel-wide coverage across all floors & zones, staff performance tracking, and approval pipeline.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                onOpenFinalReports
                  ? onOpenFinalReports('awaiting_manager')
                  : onNavigate('final_reports')
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-xs font-black transition cursor-pointer"
            >
              <FileCheck2 className="w-4 h-4" />
              <span>
                {isAr
                  ? `الاعتماد النهائي (${pendingManagerApprovalsCount})`
                  : `Final Approvals (${pendingManagerApprovalsCount})`}
              </span>
            </button>
            <button
              type="button"
              onClick={handleExportPerformanceCsv}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-bold transition cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>{isAr ? 'تصدير تقرير الأداء (CSV)' : 'Export CSV'}</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('employee_performance')}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-bold transition cursor-pointer"
            >
              <TrendingUp className="w-4 h-4" />
              <span>{isAr ? 'التقييم الشهري المفصّل' : 'Monthly Evaluation'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Period Filter + Top 4 Executive KPI Cards */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs font-bold text-[#5E6A5E]">
          {period === 'month' ? (
            isAr ? (
              <>
                نطاق المؤشرات المباشرة: شهر{' '}
                <span
                  dir="ltr"
                  className="inline-block [unicode-bidi:isolate] font-mono-tabular font-extrabold text-[#47524A]"
                >
                  {selectedMonth}
                </span>{' '}
                (بتوقيت مكة المكرمة)
              </>
            ) : (
              <>
                Live metrics window:{' '}
                <span
                  dir="ltr"
                  className="inline-block [unicode-bidi:isolate] font-mono-tabular font-extrabold text-[#47524A]"
                >
                  {selectedMonth}
                </span>{' '}
                (Makkah Time)
              </>
            )
          ) : isAr ? (
            `نطاق المؤشرات المباشرة: ${periodLabels[period].ar} (بتوقيت مكة المكرمة)`
          ) : (
            `Live metrics window: ${periodLabels[period].en} (Makkah Time)`
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <div
            role="tablist"
            className="inline-flex items-center bg-[#EEF2EE] p-1 rounded-xl border border-[#D8DFD8]"
          >
            {(['today', 'week', 'month'] as PeriodKey[]).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={period === key}
                onClick={() => setPeriod(key)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                  period === key
                    ? 'bg-[#3B443B] text-white'
                    : 'text-[#4B554B] hover:text-[#1E251E]'
                }`}
              >
                {isAr ? periodLabels[key].ar : periodLabels[key].en}
              </button>
            ))}
          </div>

          {period === 'month' && (
            <div className="inline-flex items-center gap-1 bg-[#FFFFFF] p-1 rounded-xl border border-[#D8DFD8]">
              <button
                type="button"
                onClick={() => setSelectedMonth((m) => shiftMonthKey(m, -1))}
                className="p-1.5 rounded-lg text-[#47524A] hover:bg-[#F4F6F4] transition cursor-pointer"
                title={isAr ? 'الشهر السابق' : 'Previous Month'}
                aria-label={isAr ? 'الشهر السابق' : 'Previous Month'}
              >
                {isAr ? (
                  <ChevronRight className="w-3.5 h-3.5" />
                ) : (
                  <ChevronLeft className="w-3.5 h-3.5" />
                )}
              </button>
              <input
                type="month"
                dir="ltr"
                value={selectedMonth}
                onChange={(e) => {
                  if (e.target.value) setSelectedMonth(e.target.value);
                }}
                aria-label={isAr ? 'اختيار الشهر' : 'Select Month'}
                className="px-1.5 py-1 rounded-lg bg-transparent text-xs font-extrabold font-mono-tabular text-[#47524A] focus:outline-none focus:ring-2 focus:ring-[#15803D]/30 cursor-pointer [unicode-bidi:isolate]"
              />
              <button
                type="button"
                onClick={() => setSelectedMonth((m) => shiftMonthKey(m, 1))}
                className="p-1.5 rounded-lg text-[#47524A] hover:bg-[#F4F6F4] transition cursor-pointer"
                title={isAr ? 'الشهر التالي' : 'Next Month'}
                aria-label={isAr ? 'الشهر التالي' : 'Next Month'}
              >
                {isAr ? (
                  <ChevronLeft className="w-3.5 h-3.5" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigate('oversight')}
          className="bg-white rounded-2xl border border-[#DCE3DC] hover:border-[#3B443B]/40 p-4 sm:p-5 text-right w-full transition cursor-pointer select-none touch-manipulation [-webkit-touch-callout:none] [-webkit-user-select:none]"
        >
          <div className="flex items-center justify-between pointer-events-none">
            <p className="text-xs font-bold text-[#5E6A5E]">
              {isAr ? 'تغطية طوابق الفندق' : 'Hotel Floor Coverage'}
            </p>
            <Building2 className="w-4 h-4 text-[#16A34A]" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-[#1E251E] font-mono-tabular mt-2 pointer-events-none">
            {hotelCoveragePct}%
          </p>
          <p className="text-[11px] text-[#6B766B] mt-1 pointer-events-none">
            {isAr
              ? `${periodReports.length} جولة وبلاغ في الفترة`
              : `${periodReports.length} active rounds/reports`}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('employee_performance')}
          className="bg-white rounded-2xl border border-[#DCE3DC] hover:border-[#3B443B]/40 p-4 sm:p-5 text-right w-full transition cursor-pointer select-none touch-manipulation [-webkit-touch-callout:none] [-webkit-user-select:none]"
        >
          <div className="flex items-center justify-between pointer-events-none">
            <p className="text-xs font-bold text-[#5E6A5E]">
              {isAr ? 'متوسط إنجاز الفريق' : 'Team Avg Completion'}
            </p>
            <UserCheck className="w-4 h-4 text-[#16A34A]" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-[#1E251E] font-mono-tabular mt-2 pointer-events-none">
            {teamAvgCompletionPct}%
          </p>
          <p className="text-[11px] text-[#6B766B] mt-1 pointer-events-none">
            {isAr
              ? `${staffMetrics.length} موظف ومشرف نشط`
              : `${staffMetrics.length} active staff & supervisors`}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            if (pendingManagerApprovalsCount > 0) {
              if (onOpenFinalReports) {
                onOpenFinalReports('awaiting_manager');
              } else {
                onNavigate('final_reports');
              }
            } else if (onOpenCriticalReports) {
              onOpenCriticalReports();
            } else {
              onNavigate('reports_archive');
            }
          }}
          className="bg-white rounded-2xl border border-[#DCE3DC] hover:border-[#3B443B]/40 p-4 sm:p-5 text-right w-full transition cursor-pointer select-none touch-manipulation [-webkit-touch-callout:none] [-webkit-user-select:none]"
        >
          <div className="flex items-center justify-between pointer-events-none">
            <p className="text-xs font-bold text-[#5E6A5E]">
              {isAr ? 'بلاغات حرجة مفتوحة' : 'Open Critical Reports'}
            </p>
            <ShieldAlert className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-[#1E251E] font-mono-tabular mt-2 pointer-events-none">
            {openCriticalReportsCount}
          </p>
          <p className="text-[11px] text-[#6B766B] mt-1 pointer-events-none">
            {isAr
              ? `${pendingSupervisorReportsCount} بانتظار المشرف · ${pendingManagerApprovalsCount} بانتظار اعتماد المدير`
              : `${pendingSupervisorReportsCount} pending supervisor · ${pendingManagerApprovalsCount} awaiting manager`}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            if (onOpenAdminMinutes) {
              onOpenAdminMinutes();
            } else {
              onNavigate('admin_minutes');
            }
          }}
          className="bg-white rounded-2xl border border-[#DCE3DC] hover:border-[#3B443B]/40 p-4 sm:p-5 text-right w-full transition cursor-pointer select-none touch-manipulation [-webkit-touch-callout:none] [-webkit-user-select:none]"
        >
          <div className="flex items-center justify-between pointer-events-none">
            <p className="text-xs font-bold text-[#5E6A5E]">
              {isAr ? 'المحاضر الإدارية' : 'Administrative Minutes'}
            </p>
            <FileWarning className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-[#1E251E] font-mono-tabular mt-2 pointer-events-none">
            {scopedAdminMinutes.length}
          </p>
          <p
            className={`text-[11px] mt-1 pointer-events-none ${
              pendingAdminMinutesCount > 0
                ? 'text-amber-700 font-bold'
                : 'text-[#6B766B]'
            }`}
          >
            {pendingAdminMinutesCount > 0
              ? isAr
                ? `${pendingAdminMinutesCount} بانتظار اعتماد المدير`
                : `${pendingAdminMinutesCount} awaiting manager approval`
              : isAr
                ? 'فتح سجل المحاضر الإدارية'
                : 'Open Administrative Minutes'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('medical_cases')}
          className="bg-white rounded-2xl border border-[#DCE3DC] hover:border-[#3B443B]/40 p-4 sm:p-5 text-right w-full transition cursor-pointer select-none touch-manipulation [-webkit-touch-callout:none] [-webkit-user-select:none]"
        >
          <div className="flex items-center justify-between pointer-events-none">
            <p className="text-xs font-bold text-[#5E6A5E]">
              {isAr ? 'الحالات الإسعافية' : 'Medical & First-Aid Cases'}
            </p>
            <HeartPulse className="w-4 h-4 text-rose-600" />
          </div>
          <p className="text-2xl sm:text-3xl font-black text-[#1E251E] font-mono-tabular mt-2 pointer-events-none">
            {activeMedicalCases.length}
          </p>
          <p
            className={`text-[11px] mt-1 pointer-events-none ${
              unsignedMedicalCasesCount > 0
                ? 'text-rose-700 font-bold'
                : 'text-[#6B766B]'
            }`}
          >
            {unsignedMedicalCasesCount > 0
              ? isAr
                ? `${unsignedMedicalCasesCount} بانتظار توقيع المدير المناوب`
                : `${unsignedMedicalCasesCount} awaiting Duty Manager sign-off`
              : isAr
                ? 'فتح سجل الحالات الإسعافية'
                : 'Open Medical Cases Log'}
          </p>
        </button>
      </div>

      {/* ===================================================================== */}
      {/* UNIT 1: LIVE HOTEL COVERAGE MAP & ZONE INDICATORS                     */}
      {/* ===================================================================== */}
      <section className="bg-white rounded-2xl border border-[#DCE3DC] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E6ECE6] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-black text-[#1E251E] flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#16A34A]" />
              <span>
                {isAr
                  ? 'خريطة ومؤشرات تغطية الفندق الحيّة'
                  : 'Live Hotel Coverage Map & Zone Indicators'}
              </span>
            </h2>
            <p className="text-xs text-[#6B766B] mt-0.5">
              {isAr
                ? 'تغطية المرافق والطوابق (01–33، P11–P13، M1–M2) مع إمكانية توجيه جولة فورية لأي طابق غير مغطّى'
                : 'Live zone coverage & floor map — click any uncovered floor to assign an immediate round'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('floors')}
            className="text-xs font-extrabold text-[#3B443B] hover:text-[#16A34A] transition self-start sm:self-auto cursor-pointer"
          >
            {isAr ? 'فتح دليل الطوابق التفصيلي' : 'Open Full Floors Directory'}
          </button>
        </div>

        {/* 6 Major Hotel Zone Cards */}
        <div className="p-5 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {zoneMetrics.map((z) => {
            const barColor =
              z.coveragePct >= 75
                ? 'bg-[#16A34A]'
                : z.coveragePct >= 35
                  ? 'bg-amber-500'
                  : 'bg-rose-500';
            return (
              <div
                key={z.key}
                className="rounded-xl border border-[#E2E8E2] bg-[#FAFBF9] p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-black text-[#1E251E]">
                      {isAr ? z.labelAr : z.labelEn}
                    </p>
                    <p className="text-[11px] text-[#6B766B] mt-0.5">
                      {z.subtitle}
                    </p>
                  </div>
                  <span className="text-lg font-black font-mono-tabular text-[#1E251E]">
                    {z.coveragePct}%
                  </span>
                </div>

                <div>
                  <div className="h-2 w-full rounded-full bg-[#E5ECE5] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${barColor}`}
                      style={{ width: `${z.coveragePct}%` }}
                    />
                  </div>
                  <div className="mt-2.5 flex items-center justify-between text-[11px]">
                    <span
                      className={`font-bold ${
                        z.openHazards > 0 ? 'text-rose-600' : 'text-[#5E6A5E]'
                      }`}
                    >
                      {z.openHazards > 0
                        ? isAr
                          ? `${z.openHazards} ملاحظة حرجة مفتوحة`
                          : `${z.openHazards} open hazard(s)`
                        : isAr
                          ? 'لا توجد مخاطر حرجة مفتوحة'
                          : 'No open critical hazards'}
                    </span>
                    {onAssignFloorTask && (
                      <button
                        type="button"
                        onClick={() =>
                          onAssignFloorTask(
                            z.sampleFloor,
                            isAr ? z.labelAr : z.labelEn
                          )
                        }
                        className="inline-flex items-center gap-1 font-extrabold text-[#15803D] hover:text-[#166534] cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{isAr ? 'توجيه جولة' : 'Assign'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Interactive Floor-by-Floor Coverage Grid */}
        <div className="px-5 pb-5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <p className="text-xs font-extrabold text-[#3B443B]">
              {isAr ? 'خريطة الطوابق الحيّة' : 'Live Floor Grid'}
            </p>
            <div className="flex flex-wrap items-center gap-3 text-[11px] font-bold text-[#5E6A5E]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#16A34A]" />
                {isAr ? 'مغطّى' : 'Covered'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-500" />
                {isAr ? 'ملاحظة حرجة' : 'High Risk'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#DCE3DC]" />
                {isAr ? 'غير مغطّى (اضغط للتوجيه)' : 'Uncovered (click to assign)'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 lg:grid-cols-12 gap-2">
            {floorStatusList.map((fl) => {
              const tileStyle =
                fl.openHighRisk > 0
                  ? 'bg-rose-50 border-rose-300 text-rose-900 hover:bg-rose-100'
                  : fl.covered
                    ? 'bg-[#EEFBF2] border-[#86EFAC] text-[#14532D] hover:bg-[#DCFCE7]'
                    : 'bg-[#F5F7F5] border-[#DCE3DC] text-[#5E6A5E] hover:border-[#3B443B] hover:text-[#1E251E]';
              return (
                <button
                  key={fl.floor}
                  type="button"
                  onClick={() => onAssignFloorTask?.(fl.floor)}
                  title={
                    isAr
                      ? `الطابق ${fl.floor} — ${fl.roundsCount} جولة/بلاغ${fl.openHighRisk > 0 ? ` · ${fl.openHighRisk} ملاحظة حرجة` : ''} (اضغط لتوجيه مهمة)`
                      : `Floor ${fl.floor} — ${fl.roundsCount} rounds (click to assign task)`
                  }
                  className={`rounded-xl border px-2 py-2 text-center transition cursor-pointer ${tileStyle}`}
                >
                  <p className="text-xs font-black font-mono-tabular">
                    {fl.floor}
                  </p>
                  <p className="text-[10px] font-bold font-mono-tabular opacity-80">
                    {fl.openHighRisk > 0
                      ? `!${fl.openHighRisk}`
                      : fl.roundsCount > 0
                        ? `${fl.roundsCount}✓`
                        : '—'}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* UNIT 2: ALL STAFF & SUPERVISORS PERFORMANCE TABLE                     */}
      {/* ===================================================================== */}
      <section className="bg-white rounded-2xl border border-[#DCE3DC] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E6ECE6] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-black text-[#1E251E] flex items-center gap-2">
              <Users className="w-4 h-4 text-[#16A34A]" />
              <span>
                {isAr
                  ? 'جدول متابعة أداء جميع الموظفين والمشرفين'
                  : 'All Employees & Supervisors Performance Table'}
              </span>
            </h2>
            <p className="text-xs text-[#6B766B] mt-0.5">
              {isAr
                ? 'اضغط على أي موظف أو مشرف لعرض ملفه التفصيلي ونقاط التطوير المستخلصة تلقائياً'
                : 'Click any row to inspect detailed metrics, open tasks, and development points'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#6B766B] absolute start-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={staffSearch}
                onChange={(e) => setStaffSearch(e.target.value)}
                placeholder={
                  isAr ? 'بحث بالاسم أو الرقم الوظيفي...' : 'Search name or ID...'
                }
                className="ps-8 pe-3 py-1.5 rounded-xl border border-[#D8DFD8] text-xs bg-[#F8FAF8] focus:bg-white focus:outline-none focus:border-[#3B443B] w-52"
              />
            </div>

            <div className="inline-flex bg-[#EEF2EE] p-0.5 rounded-xl border border-[#D8DFD8]">
              {(
                [
                  { id: 'all', ar: 'الكل', en: 'All' },
                  { id: 'employees', ar: 'الموظفون', en: 'Officers' },
                  { id: 'supervisors', ar: 'المشرفون', en: 'Supervisors' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStaffRoleFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                    staffRoleFilter === tab.id
                      ? 'bg-[#3B443B] text-white'
                      : 'text-[#4B554B]'
                  }`}
                >
                  {isAr ? tab.ar : tab.en}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead className="bg-[#F6F8F6] text-[#4B554B] border-b border-[#E6ECE6]">
              <tr>
                <th className="text-start font-extrabold px-4 py-3">
                  {isAr ? 'الموظف / المشرف' : 'Staff Member'}
                </th>
                <th className="text-center font-extrabold px-3 py-3">
                  {isAr ? 'المسندة' : 'Assigned'}
                </th>
                <th className="text-center font-extrabold px-3 py-3">
                  {isAr ? 'المنجزة' : 'Done'}
                </th>
                <th className="text-center font-extrabold px-3 py-3">
                  {isAr ? 'المتبقية' : 'Remaining'}
                </th>
                <th className="text-start font-extrabold px-4 py-3">
                  {isAr ? 'نسبة الإنجاز الفردي' : 'Completion %'}
                </th>
                <th className="text-center font-extrabold px-3 py-3">
                  {isAr ? 'متوسط الاستجابة' : 'Avg Response'}
                </th>
                <th className="text-center font-extrabold px-3 py-3">
                  {isAr ? 'المحاضر والانضباط' : 'Minutes / Discipline'}
                </th>
                <th className="text-end font-extrabold px-4 py-3">
                  {isAr ? 'التفاصيل' : 'Profile'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1ED]">
              {filteredStaffMetrics.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-8 text-center text-xs text-[#6B766B]"
                  >
                    {isAr
                      ? 'لا توجد نتائج مطابقة للبحث.'
                      : 'No matching staff records found.'}
                  </td>
                </tr>
              ) : (
                filteredStaffMetrics.map((row) => {
                  const pctTone =
                    row.completionPct !== null && row.completionPct >= 85
                      ? 'bg-[#16A34A]'
                      : row.completionPct !== null && row.completionPct >= 60
                        ? 'bg-amber-500'
                        : 'bg-rose-600';
                  return (
                    <tr
                      key={row.member.id}
                      onClick={() => setSelectedStaffId(row.member.id)}
                      className="hover:bg-[#F7FAF7] cursor-pointer transition"
                    >
                      <td className="px-4 py-3">
                        <p className="font-black text-[#1E251E]">
                          {row.member.name}
                        </p>
                        <p className="text-[11px] text-[#5E6A5E]">
                          {getUserRoleLabel(lang, row.member)} ·{' '}
                          <span dir="ltr" className="font-mono-tabular">
                            #{row.member.loginId}
                          </span>
                        </p>
                      </td>
                      <td className="px-3 py-3 text-center font-mono-tabular font-bold text-[#1E251E]">
                        {row.assignedTasks}
                      </td>
                      <td className="px-3 py-3 text-center font-mono-tabular font-bold text-[#16A34A]">
                        {row.completedTasks}
                      </td>
                      <td className="px-3 py-3 text-center font-mono-tabular font-bold text-rose-600">
                        {row.remainingTasks}
                      </td>
                      <td className="px-4 py-3 min-w-[140px]">
                        {row.completionPct === null ? (
                          <span className="text-xs font-bold text-[#6B766B]">
                            {isAr ? '— لا توجد مهام' : '— No tasks'}
                          </span>
                        ) : (
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 rounded-full bg-[#E6ECE6] overflow-hidden">
                              <div
                                className={`h-full rounded-full ${pctTone}`}
                                style={{ width: `${row.completionPct}%` }}
                              />
                            </div>
                            <span className="font-mono-tabular font-black text-xs text-[#1E251E] w-9 text-end">
                              {row.completionPct}%
                            </span>
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center font-mono-tabular font-bold text-[#4B554B]">
                        {formatDurationMinutes(row.avgResponseMinutes, lang)}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span
                          className={`font-mono-tabular font-black text-xs ${
                            row.violationsCount > 0
                              ? 'text-rose-600'
                              : 'text-[#16A34A]'
                          }`}
                        >
                          {row.violationsCount} {isAr ? 'محضر' : 'min'}
                        </span>
                        <span className="text-[#CBD5CB] mx-1">·</span>
                        <span className="font-mono-tabular font-bold text-xs text-[#4B554B]">
                          {row.disciplineIndex}/100
                        </span>
                      </td>
                      <td className="px-4 py-3 text-end">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedStaffId(row.member.id);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#EEF2EE] hover:bg-[#3B443B] hover:text-white text-[#1E251E] text-xs font-extrabold transition cursor-pointer"
                        >
                          {isAr ? 'ملف الأداء' : 'Inspect'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* ===================================================================== */}
      {/* UNIT 3: OPEN & APPROVED INCIDENTS, REPORTS & ADMIN MINUTES LOG        */}
      {/* ===================================================================== */}
      <section className="bg-white rounded-2xl border border-[#DCE3DC] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E6ECE6] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-black text-[#1E251E] flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-[#16A34A]" />
              <span>
                {isAr
                  ? 'سجل الحوادث والبلاغات والمحاضر المفتوحة والمعتمدة'
                  : 'Open & Approved Incidents, Reports & Admin Minutes Log'}
              </span>
            </h2>
            <p className="text-xs text-[#6B766B] mt-0.5">
              {isAr
                ? 'متابعة فورية للبلاغات الحرجة، حالة كول سنتر السلامة (13)، ومسار الاعتماد (مشرف ← مدير)'
                : 'Live tracking of critical reports, Safety Call Center (13) status, and Supervisor -> Manager approval pipeline'}
            </p>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', ar: 'الكل', en: 'All' },
                {
                  id: 'critical_open',
                  ar: `حرجة ومفتوحة (${openCriticalReportsCount})`,
                  en: `Critical (${openCriticalReportsCount})`,
                },
                {
                  id: 'pending_approval',
                  ar: `بانتظار الاعتماد (${pendingSupervisorReportsCount + pendingManagerApprovalsCount})`,
                  en: `Pending Approval (${pendingSupervisorReportsCount + pendingManagerApprovalsCount})`,
                },
                {
                  id: 'supervisor_approved',
                  ar: 'معتمد من المشرف',
                  en: 'Supervisor Approved',
                },
                { id: 'approved', ar: 'معتمد نهائياً', en: 'Final Approved' },
                {
                  id: 'admin_minutes',
                  ar: `محاضر إدارية (${scopedAdminMinutes.length})`,
                  en: `Admin Minutes (${scopedAdminMinutes.length})`,
                },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setLogTab(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                  logTab === tab.id
                    ? 'bg-[#3B443B] text-white'
                    : 'bg-[#F2F5F2] text-[#4B554B] hover:bg-[#E5ECE5]'
                }`}
              >
                {isAr ? tab.ar : tab.en}
              </button>
            ))}
          </div>
        </div>

        {logTab === 'admin_minutes' ? (
          scopedAdminMinutes.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#6B766B]">
              {isAr
                ? 'لا توجد محاضر إدارية مسجّلة حالياً.'
                : 'No administrative violation minutes recorded.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm">
                <thead className="bg-[#F6F8F6] text-[#4B554B] border-b border-[#E6ECE6]">
                  <tr>
                    <th className="text-start font-extrabold px-4 py-3">
                      {isAr ? 'المحضر والموظف' : 'Minute & Employee'}
                    </th>
                    <th className="text-start font-extrabold px-4 py-3">
                      {isAr ? 'نوع المخالفة' : 'Violation Type'}
                    </th>
                    <th className="text-start font-extrabold px-4 py-3">
                      {isAr ? 'كول سنتر السلامة (13)' : 'Call Center (13)'}
                    </th>
                    <th className="text-start font-extrabold px-4 py-3">
                      {isAr ? 'مسار الاعتماد الثلاثي' : 'Triple Approval Stage'}
                    </th>
                    <th className="text-end font-extrabold px-4 py-3">
                      {isAr ? 'الخصم' : 'Deduction'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1ED]">
                  {scopedAdminMinutes.slice(0, 12).map((m) => {
                    const stageLabel =
                      m.approvalStage === 'pending_employee'
                        ? isAr
                          ? '1/3 بانتظار إقرار الموظف'
                          : '1/3 Pending Employee'
                        : m.approvalStage === 'pending_supervisor'
                          ? isAr
                            ? '2/3 بانتظار اعتماد المشرف'
                            : '2/3 Pending Supervisor'
                          : m.approvalStage === 'pending_manager'
                            ? isAr
                              ? '3/3 بانتظار اعتماد المدير'
                              : '3/3 Pending Manager'
                            : isAr
                              ? 'معتمد نهائياً ومقفل'
                              : 'Approved & Locked';
                    return (
                      <tr key={m.id} className="hover:bg-[#F9FBF9]">
                        <td className="px-4 py-3">
                          <p className="font-black text-[#1E251E]">
                            {m.employeeName}
                          </p>
                          <p className="text-[11px] font-mono-tabular text-[#6B766B]">
                            {m.id} · #{m.employeeLoginId} · {m.violationDate}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs font-bold text-[#3B443B]">
                          {m.violationTypeLabelAr}
                        </td>
                        <td className="px-4 py-3">
                          {m.callCenterStatus === 'no_answer' ? (
                            <span className="inline-flex items-center gap-1 text-xs font-black text-rose-700">
                              <PhoneMissed className="w-3.5 h-3.5" />
                              {isAr ? 'لم يتم الرد (13)' : 'No Answer (13)'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-[#16A34A]">
                              <PhoneCall className="w-3.5 h-3.5" />
                              {isAr ? 'تم الرد (13)' : 'Answered (13)'}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs font-bold text-[#4B554B]">
                          {stageLabel}
                        </td>
                        <td className="px-4 py-3 text-end font-mono-tabular font-black text-rose-700">
                          -{m.deductionPoints}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="px-5 py-3 border-t border-[#E6ECE6] bg-[#FAFBF9] flex justify-end">
                <button
                  type="button"
                  onClick={() => onNavigate('admin_minutes')}
                  className="text-xs font-extrabold text-[#3B443B] hover:text-[#16A34A] cursor-pointer"
                >
                  {isAr
                    ? 'فتح وحدة المحاضر الإدارية الكاملة'
                    : 'Open Full Admin Minutes Module'}
                </button>
              </div>
            </div>
          )
        ) : filteredLogReports.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#6B766B]">
            {isAr
              ? 'لا توجد سجلات مطابقة لهذا التصنيف حالياً.'
              : 'No records match this filter.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead className="bg-[#F6F8F6] text-[#4B554B] border-b border-[#E6ECE6]">
                <tr>
                  <th className="text-start font-extrabold px-4 py-3">
                    {isAr ? 'البلاغ / الجولة' : 'Report / Round'}
                  </th>
                  <th className="text-start font-extrabold px-4 py-3">
                    {isAr ? 'المُعدّ والموقع' : 'Author & Location'}
                  </th>
                  <th className="text-start font-extrabold px-4 py-3">
                    {isAr ? 'الخطورة' : 'Severity'}
                  </th>
                  <th className="text-start font-extrabold px-4 py-3">
                    {isAr ? 'مرحلة الاعتماد' : 'Approval Stage'}
                  </th>
                  <th className="text-end font-extrabold px-4 py-3">
                    {isAr ? 'إجراء' : 'Action'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EDF1ED]">
                {filteredLogReports.map((r) => (
                  <tr key={r.id} className="hover:bg-[#F9FBF9]">
                    <td className="px-4 py-3">
                      <p className="font-bold text-[#1E251E] line-clamp-1">
                        {r.title}
                      </p>
                      <p className="text-[11px] font-mono-tabular text-[#6B766B]">
                        {r.id} · {getRecordDateStr(r.createdAt)}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#4B554B]">
                      <p className="font-bold text-[#1E251E]">
                        {r.createdByName}
                      </p>
                      <p className="text-[11px] text-[#6B766B]">
                        {isAr ? 'طابق' : 'Fl.'} {r.floor}
                        {r.area ? ` · ${localizeAreaLabel(lang, r.area)}` : ''}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <SeverityIndicator lang={lang} level={r.severity} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusIndicator
                        lang={lang}
                        status={r.status}
                        isSupervisorDirect={
                          !r.managerApprovedAt &&
                          (isDirectSupervisorApprovedRoutineReport(r) ||
                            r.status === 'approved')
                        }
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onInspectReport(r.id)}
                          className="p-1.5 rounded-lg border border-[#D8DFD8] hover:bg-[#EEF2EE] text-[#3B443B] cursor-pointer"
                          title={isAr ? 'معاينة' : 'Preview'}
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onPrintReport(r.id)}
                          className="p-1.5 rounded-lg border border-[#D8DFD8] hover:bg-[#EEF2EE] text-[#3B443B] cursor-pointer"
                          title={isAr ? 'طباعة' : 'Print'}
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ===================================================================== */}
      {/* MODAL: DETAILED EMPLOYEE PERFORMANCE & DEVELOPMENT POINTS             */}
      {/* ===================================================================== */}
      {selectedStaff && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setSelectedStaffId(null)}
        >
          <div
            className="bg-white rounded-2xl border border-[#DCE3DC] w-full max-w-2xl max-h-[88vh] overflow-y-auto shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="sticky top-0 bg-[#3B443B] text-white px-5 py-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[#4ADE80] text-xs font-extrabold">
                  {getUserRoleLabel(lang, selectedStaff.member)} · #
                  {selectedStaff.member.loginId}
                </p>
                <h3 className="text-lg font-black mt-0.5">
                  {selectedStaff.member.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStaffId(null)}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                aria-label={isAr ? 'إغلاق' : 'Close'}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {/* 4 Compact Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-xl bg-[#F6F8F6] border border-[#E2E8E2] p-3">
                  <p className="text-[11px] font-bold text-[#5E6A5E]">
                    {isAr ? 'الإنجاز الفردي' : 'Completion'}
                  </p>
                  <p className="text-xl font-black font-mono-tabular text-[#1E251E] mt-1">
                    {selectedStaff.completionPct === null
                      ? '—'
                      : `${selectedStaff.completionPct}%`}
                  </p>
                </div>
                <div className="rounded-xl bg-[#F6F8F6] border border-[#E2E8E2] p-3">
                  <p className="text-[11px] font-bold text-[#5E6A5E]">
                    {isAr ? 'مؤشر الانضباط' : 'Discipline'}
                  </p>
                  <p className="text-xl font-black font-mono-tabular text-[#1E251E] mt-1">
                    {selectedStaff.disciplineIndex}/100
                  </p>
                </div>
                <div className="rounded-xl bg-[#F6F8F6] border border-[#E2E8E2] p-3">
                  <p className="text-[11px] font-bold text-[#5E6A5E]">
                    {isAr ? 'متوسط الاستجابة' : 'Avg Response'}
                  </p>
                  <p className="text-xl font-black font-mono-tabular text-[#1E251E] mt-1">
                    {formatDurationMinutes(
                      selectedStaff.avgResponseMinutes,
                      lang
                    )}
                  </p>
                </div>
                <div className="rounded-xl bg-[#F6F8F6] border border-[#E2E8E2] p-3">
                  <p className="text-[11px] font-bold text-[#5E6A5E]">
                    {isAr ? 'المهام المتبقية' : 'Open Tasks'}
                  </p>
                  <p className="text-xl font-black font-mono-tabular text-rose-600 mt-1">
                    {selectedStaff.openTasksList.length}
                  </p>
                </div>
              </div>

              {/* Development Points for Selected Employee */}
              <div className="space-y-2.5">
                <h4 className="text-sm font-black text-[#1E251E] flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600" />
                  <span>
                    {isAr
                      ? 'نقاط التطوير والملاحظات المستخلصة للموظف'
                      : 'Identified Development Points'}
                  </span>
                </h4>
                {selectedStaff.developmentNotes.length === 0 ? (
                  <div className="rounded-xl bg-[#EEFBF2] border border-[#86EFAC] p-3.5 text-xs font-bold text-[#14532D] flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      {isAr
                        ? 'أداء متميز ولا توجد نقاط ضعف أو محاضر مخالفات مسجلة حالياً.'
                        : 'Strong performance with zero recorded violations or target gaps.'}
                    </span>
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {selectedStaff.developmentNotes.map((note, idx) => (
                      <li
                        key={idx}
                        className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs font-bold text-amber-950"
                      >
                        {note}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Administrative Minutes History */}
              {selectedStaff.memberMinutes.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-sm font-black text-[#1E251E] flex items-center gap-2">
                    <FileWarning className="w-4 h-4 text-rose-600" />
                    <span>
                      {isAr
                        ? `المحاضر الإدارية (${selectedStaff.memberMinutes.length})`
                        : `Administrative Minutes (${selectedStaff.memberMinutes.length})`}
                    </span>
                  </h4>
                  <div className="divide-y divide-[#EDF1ED] border border-[#E2E8E2] rounded-xl overflow-hidden">
                    {selectedStaff.memberMinutes.slice(0, 5).map((m) => (
                      <div
                        key={m.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <p className="font-black text-[#1E251E]">
                            {m.violationTypeLabelAr}
                          </p>
                          <p className="text-[11px] text-[#6B766B]">
                            {m.violationDate} ·{' '}
                            {m.callCenterStatus === 'no_answer'
                              ? isAr
                                ? 'عدم رد كول سنتر 13'
                                : 'No answer Ext. 13'
                              : isAr
                                ? 'تم الرد كول سنتر 13'
                                : 'Answered Ext. 13'}
                          </p>
                        </div>
                        <span className="font-mono-tabular font-black text-rose-600">
                          -{m.deductionPoints}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Footer Actions */}
              <div className="pt-3 border-t border-[#E6ECE6] flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStaffId(null);
                    onNavigate('employee_performance');
                  }}
                  className="px-4 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold cursor-pointer"
                >
                  {isAr ? 'فتح التقييم الشهري الكامل' : 'Open Full Evaluation'}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedStaffId(null)}
                  className="px-4 py-2 rounded-xl bg-[#EEF2EE] hover:bg-[#DFE6DF] text-[#1E251E] text-xs font-extrabold cursor-pointer"
                >
                  {isAr ? 'إغلاق' : 'Close'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
