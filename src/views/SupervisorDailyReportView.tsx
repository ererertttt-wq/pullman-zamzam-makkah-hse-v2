import {
  AlertTriangle,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  FileCheck,
  Layers,
  Lock,
  MessageCircle,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Send,
  Settings2,
  ShieldCheck,
  Stamp,
  Unlock,
  X,
} from 'lucide-react';
import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { getDailyAxisIcon } from '../components/DailyInspectionAxesModal';
import { DailyOperationalDigestCards } from '../components/DailyOperationalDigestCards';
import { MonthScopeToggle } from '../components/MonthScopeToggle';
import {
  buildOfficialStamp,
  OfficialApprovalStampsRow,
  OfficialDigitalStampCard,
  OfficialDigitalStampControl,
  synthesizeLegacyStamp,
} from '../components/OfficialDigitalStamp';
import { SuperAdminRecordActions } from '../components/SuperAdminRecordActions';
import { UnifiedPngShareModal } from '../components/UnifiedPngShareModal';
import { DEFAULT_DAILY_INSPECTION_AXES } from '../constants';
import { getShiftLabel } from '../i18n';
import { isDailyReportDateDeleted } from '../services/firestoreSync';
import {
  isManagerTier,
  type DailyInspectionAxis,
  type DailyShiftContribution,
  type Language,
  type OfficialApprovalStamp,
  type ShiftAttendanceRecord,
  type ShiftType,
  type SupervisorDailyReport,
  type SupervisorSectionItem,
  type UserAccount,
} from '../types';
import {
  computeAttendanceSummary,
  getDeduplicatedShiftEntries,
} from '../utils/attendanceHelpers';
import {
  getCurrentRiyadhMonthKey,
  matchesDailyReportMonthScope,
  type MonthScopeMode,
} from '../utils/monthScope';
import {
  canManageDailyAxes,
  canUnlockApprovedRecord,
  isRecordLockedAfterApproval,
  isSystemAdmin,
} from '../utils/permissions';
import { isDailyReportPendingSupervisorQueue } from '../utils/supervisorReview';
import { generateDailyReportCardBlob } from '../utils/pullmanCardEngine';
import {
  detectActiveShift,
  getMakkahDateParts,
  getMakkahYesterdayIsoDate,
  getOperationalShiftDate,
  hasPassedMakkahMorningCutoff,
} from '../utils/makkahTime';
import { buildDailyReportWhatsAppText } from '../utils/whatsappTemplates';

interface SupervisorDailyReportViewProps {
  lang: Language;
  currentUser: UserAccount;
  reports: SupervisorDailyReport[];
  shiftAttendances?: ShiftAttendanceRecord[];
  inspectionAxes?: DailyInspectionAxis[];
  onManageAxes?: () => void;
  isDailyAutoCompileReady?: boolean;
  onEnsureDailyReportForDate?: (
    targetDate: string,
    options?: { silent?: boolean; forceEvenIfPreview?: boolean }
  ) => Promise<SupervisorDailyReport | null>;
  onSubmitReport: (report: SupervisorDailyReport, isResubmission?: boolean) => void;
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
  onPrintDailyReport?: (rep: SupervisorDailyReport) => void;
  onPreviewPhoto?: (src: string) => void;
  onToast?: (msg: string, variant: 'success' | 'info' | 'warning') => void;
  canManageRecords?: boolean;
  onAdminEditDailyReport?: (report: SupervisorDailyReport) => void;
  onAdminDeleteDailyReport?: (report: SupervisorDailyReport) => void;
}

type DailyQueueFilter =
  | 'all'
  | 'collecting'
  | 'pending_supervisor'
  | 'pending_manager'
  | 'returned'
  | 'approved';

const SHIFT_ORDER: ShiftType[] = ['morning', 'evening', 'night'];

const SHIFT_SHORT_META: Record<
  ShiftType,
  { ar: string; en: string; hours: string; badgeAr: string; badgeEn: string }
> = {
  morning: {
    ar: 'شفت صباحي',
    en: 'Morning Shift',
    hours: '07:00 - 15:00',
    badgeAr: 'صباحي',
    badgeEn: 'Morning',
  },
  evening: {
    ar: 'شفت مسائي',
    en: 'Evening Shift',
    hours: '15:00 - 23:00',
    badgeAr: 'مسائي',
    badgeEn: 'Evening',
  },
  night: {
    ar: 'شفت ليلي',
    en: 'Night Shift',
    hours: '23:00 - 07:00',
    badgeAr: 'ليلي',
    badgeEn: 'Night',
  },
};

function detectActiveShiftForDailyReport(): ShiftType {
  return detectActiveShift();
}

function buildEmptySectionsForAxes(
  axes: DailyInspectionAxis[],
  existing?: Record<string, SupervisorSectionItem>
): Record<string, SupervisorSectionItem> {
  const next: Record<string, SupervisorSectionItem> = {};
  for (const axis of axes) {
    next[axis.key] = existing?.[axis.key]
      ? { ...existing[axis.key] }
      : { status: 'compliant', notes: '' };
  }
  return next;
}

export function aggregateConsolidatedDailyShifts(
  axes: DailyInspectionAxis[],
  contributions: Partial<Record<ShiftType, DailyShiftContribution>>,
  fallbackSections?: Record<string, SupervisorSectionItem>
): {
  sections: Record<string, SupervisorSectionItem>;
  generalNotes: string;
  completedShifts: ShiftType[];
  preparersSummary: string;
} {
  const completedShifts = SHIFT_ORDER.filter((sh) => Boolean(contributions[sh]));
  const aggregatedSections: Record<string, SupervisorSectionItem> = {};

  for (const axis of axes) {
    let anyNonCompliant = false;
    const noteParts: string[] = [];

    for (const sh of completedShifts) {
      const c = contributions[sh];
      const item = c?.sections?.[axis.key];
      if (!item) continue;
      if (item.status === 'non_compliant') anyNonCompliant = true;
      const trimmed = (item.notes || '').trim();
      if (trimmed) {
        noteParts.push(`[${SHIFT_SHORT_META[sh].badgeAr}] ${trimmed}`);
      }
    }

    if (completedShifts.length === 0 && fallbackSections?.[axis.key]) {
      aggregatedSections[axis.key] = { ...fallbackSections[axis.key] };
    } else {
      aggregatedSections[axis.key] = {
        status: anyNonCompliant ? 'non_compliant' : 'compliant',
        notes: noteParts.join(' | '),
      };
    }
  }

  const generalNoteBlocks: string[] = [];
  const preparerNames: string[] = [];

  for (const sh of completedShifts) {
    const c = contributions[sh];
    if (!c) continue;
    const pName = (c.submittedByName || '').trim();
    if (pName && !preparerNames.includes(pName)) {
      preparerNames.push(pName);
    }
    const gNote = (c.notes || '').trim();
    if (gNote) {
      generalNoteBlocks.push(
        `[${SHIFT_SHORT_META[sh].ar} (${SHIFT_SHORT_META[sh].hours}) — ${pName || '—'}]: ${gNote}`
      );
    }
  }

  return {
    sections: aggregatedSections,
    generalNotes: generalNoteBlocks.join('\n'),
    completedShifts,
    preparersSummary: preparerNames.join('، '),
  };
}

export function isSupervisorReviewedDailyReport(
  rep: SupervisorDailyReport
): boolean {
  return Boolean(
    rep.supervisorApproved ||
      rep.supervisorTimestamp ||
      rep.supervisorReviewedAt ||
      rep.supervisorStamp ||
      rep.status === 'approved_by_supervisor'
  );
}

export function isDailyReportPendingSupervisorReview(
  rep: SupervisorDailyReport
): boolean {
  return isDailyReportPendingSupervisorQueue(rep);
}

export function getDailyReportEffectiveStage(
  rep: SupervisorDailyReport
): 'collecting' | 'pending_supervisor' | 'pending_manager' | 'returned' | 'approved' {
  if (rep.status === 'approved') return 'approved';
  if (rep.status === 'returned') return 'returned';
  if (rep.status === 'pending_manager' || rep.status === 'approved_by_supervisor') {
    return 'pending_manager';
  }
  // Once 07:00 AM Makkah handover cutoff passes, deliver directly to Safety Manager's queue
  // so daily reports never get stuck waiting on Supervisor approval.
  if (hasPassedMakkahMorningCutoff(rep.date)) {
    return 'pending_manager';
  }
  if (rep.status === 'open' && rep.isConsolidatedFullDay) {
    return 'collecting';
  }
  return 'pending_supervisor';
}

export function SupervisorDailyReportView({
  lang,
  currentUser,
  reports,
  shiftAttendances = [],
  inspectionAxes,
  onManageAxes,
  isDailyAutoCompileReady = true,
  onEnsureDailyReportForDate,
  onSubmitReport,
  onSupervisorConfirmDailyReport,
  onSupervisorReturnDailyReport,
  onApproveDailyReport,
  onUnlockDailyReport,
  onPrintDailyReport,
  onToast,
  canManageRecords,
  onAdminEditDailyReport,
  onAdminDeleteDailyReport,
}: SupervisorDailyReportViewProps) {
  const isSafetyManagerAccount =
    currentUser.loginId.trim() === '3569' ||
    currentUser.id === 'core-mgr-3569' ||
    isManagerTier(currentUser.role) ||
    Boolean(currentUser.roles?.some((r) => isManagerTier(r)));
  const isManager = isSafetyManagerAccount || isSystemAdmin(currentUser);
  // Strictly operational Supervisors only — NEVER Safety Manager (3569)
  const isSupervisorActor =
    !isSafetyManagerAccount &&
    !isSystemAdmin(currentUser) &&
    (currentUser.role === 'supervisor' ||
      currentUser.role === 'lead_supervisor' ||
      Boolean(
        currentUser.roles?.some(
          (r) => r === 'supervisor' || r === 'lead_supervisor'
        )
      ));
  const canEditInspectionAxes = canManageDailyAxes(currentUser);
  const canUnlockReports = canUnlockApprovedRecord(currentUser);

  const activeAxes = useMemo(
    () =>
      inspectionAxes && inspectionAxes.length > 0
        ? [...inspectionAxes].sort((a, b) => a.order - b.order)
        : DEFAULT_DAILY_INSPECTION_AXES,
    [inspectionAxes]
  );

  const [selectedShift, setSelectedShift] = useState<ShiftType>(
    detectActiveShiftForDailyReport
  );
  const [selectedDate, setSelectedDate] = useState(() =>
    getOperationalShiftDate()
  );
  const [compilingYesterday, setCompilingYesterday] = useState(false);
  const autoCheckedDatesRef = useRef<Set<string>>(new Set());

  const [reconnectNonce, setReconnectNonce] = useState(0);

  // Allow automatic catch-up to retry once cleanly when network reconnects
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => {
      autoCheckedDatesRef.current.clear();
      setReconnectNonce((n) => n + 1);
    };
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  // Automatic catch-up check whenever a user enters the Daily Reports screen:
  // Checks missing completed operational days (from latest saved report + 1 day up to yesterday's completed cycle, max 7 days)
  // using deterministic operationalDate keys without waiting for local clock >= 07:00 for days whose 07:00 AM cutoff already passed.
  useEffect(() => {
    if (!onEnsureDailyReportForDate || !isDailyAutoCompileReady) return;
    let cancelled = false;
    const now = new Date();
    const latestCompletedIso = getMakkahYesterdayIsoDate(now);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(latestCompletedIso)) return;

    const addCalendarDays = (iso: string, delta: number): string => {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
      if (!m) return iso;
      const dt = new Date(
        Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + delta, 12, 0, 0)
      );
      return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
    };

    const existingDates = new Set(
      reports
        .filter((r) => r.status !== 'cancelled' && !r.cancelledAt)
        .map((r) =>
          (r.date || (r as { operationalDate?: string }).operationalDate || '')
            .trim()
            .slice(0, 10)
        )
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    );

    const priorExistingDates = Array.from(existingDates)
      .filter((d) => d < latestCompletedIso)
      .sort();
    const latestPriorDate =
      priorExistingDates.length > 0
        ? priorExistingDates[priorExistingDates.length - 1]
        : null;

    const minWindowDate = addCalendarDays(latestCompletedIso, -6);
    const desiredStart = latestPriorDate
      ? addCalendarDays(latestPriorDate, 1)
      : latestCompletedIso;
    const startIso = desiredStart < minWindowDate ? minWindowDate : desiredStart;

    const missingDates: string[] = [];
    for (
      let cursor = startIso;
      cursor <= latestCompletedIso && missingDates.length < 7;
      cursor = addCalendarDays(cursor, 1)
    ) {
      if (isDailyReportDateDeleted(cursor)) {
        autoCheckedDatesRef.current.add(cursor);
        continue;
      }
      if (existingDates.has(cursor)) {
        autoCheckedDatesRef.current.add(cursor);
        continue;
      }
      if (
        hasPassedMakkahMorningCutoff(cursor, now) &&
        !autoCheckedDatesRef.current.has(cursor)
      ) {
        missingDates.push(cursor);
      }
    }

    if (missingDates.length === 0) return;

    const runCatchUp = async () => {
      for (const targetIso of missingDates) {
        if (cancelled) break;
        autoCheckedDatesRef.current.add(targetIso);
        try {
          await onEnsureDailyReportForDate(targetIso, {
            silent: true,
          });
        } catch {
          // Keep targetIso marked in autoCheckedDatesRef to prevent retry loops until reconnect or manual refresh
        }
      }
    };
    void runCatchUp();

    return () => {
      cancelled = true;
    };
  }, [onEnsureDailyReportForDate, isDailyAutoCompileReady, reports, reconnectNonce]);
  const [editingReportId, setEditingReportId] = useState<string | null>(null);

  const [sections, setSections] = useState<Record<string, SupervisorSectionItem>>(
    () => buildEmptySectionsForAxes(activeAxes)
  );

  // Sync newly added/updated Firestore axes into draft form without losing entered notes
  useEffect(() => {
    setSections((prev) => buildEmptySectionsForAxes(activeAxes, prev));
  }, [activeAxes]);

  const [generalNotes, setGeneralNotes] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [queueFilter, setQueueFilter] = useState<DailyQueueFilter>('all');

  const [viewingReport, setViewingReport] = useState<SupervisorDailyReport | null>(
    null
  );
  const [sharingReport, setSharingReport] = useState<SupervisorDailyReport | null>(
    null
  );

  // Stage 2 (Supervisor review) draft state
  const [supervisorNoteInput, setSupervisorNoteInput] = useState('');
  const [supervisorStampDraft, setSupervisorStampDraft] =
    useState<OfficialApprovalStamp | null>(null);

  // Stage 3 (Safety Manager approval) draft state
  const [managerNotesInput, setManagerNotesInput] = useState('');
  const [managerStampDraft, setManagerStampDraft] =
    useState<OfficialApprovalStamp | null>(null);

  // Detect any open/returned consolidated daily report for the currently selected date
  const existingDayReport = useMemo(() => {
    if (editingReportId) {
      const explicit = reports.find((r) => r.id === editingReportId);
      if (explicit) return explicit;
    }
    return reports.find((r) => {
      if (r.date !== selectedDate) return false;
      const st = getDailyReportEffectiveStage(r);
      return st === 'collecting' || st === 'returned';
    });
  }, [reports, selectedDate, editingReportId]);

  const loadShiftDraftFromReport = useCallback(
    (rep: SupervisorDailyReport | undefined, shift: ShiftType) => {
      const existingContrib = rep?.shiftContributions?.[shift];
      if (existingContrib) {
        setSections(buildEmptySectionsForAxes(activeAxes, existingContrib.sections));
        setGeneralNotes(existingContrib.notes || '');
      } else if (rep && !rep.shiftContributions && rep.shift === shift) {
        setSections(buildEmptySectionsForAxes(activeAxes, rep.sections));
        setGeneralNotes(rep.generalNotes || '');
      } else {
        setSections(buildEmptySectionsForAxes(activeAxes));
        setGeneralNotes('');
      }
    },
    [activeAxes]
  );

  // Keep viewingReport live-synced when reports array updates from Firestore
  useEffect(() => {
    if (!viewingReport) return;
    const latest = reports.find((r) => r.id === viewingReport.id);
    if (!latest) {
      setViewingReport(null);
    } else if (latest !== viewingReport) {
      setViewingReport(latest);
    }
  }, [reports, viewingReport]);

  const [monthScope, setMonthScope] = useState<MonthScopeMode>('current_month');
  const currentRiyadhMonth = getCurrentRiyadhMonthKey();

  const currentMonthReportsCount = useMemo(
    () =>
      reports.filter((r) =>
        matchesDailyReportMonthScope(r, 'current_month', currentRiyadhMonth)
      ).length,
    [reports, currentRiyadhMonth]
  );

  const monthScopedReports = useMemo(
    () =>
      reports.filter((r) =>
        matchesDailyReportMonthScope(r, monthScope, currentRiyadhMonth)
      ),
    [reports, monthScope, currentRiyadhMonth]
  );

  const stageCounts = useMemo(() => {
    let collecting = 0;
    let pendingSupervisor = 0;
    let pendingManager = 0;
    let returned = 0;
    let approved = 0;
    for (const r of monthScopedReports) {
      const stage = getDailyReportEffectiveStage(r);
      if (isDailyReportPendingSupervisorReview(r)) {
        pendingSupervisor += 1;
      }
      if (stage === 'collecting') collecting += 1;
      else if (stage === 'pending_manager') pendingManager += 1;
      else if (stage === 'returned') returned += 1;
      else if (stage === 'approved') approved += 1;
    }
    return {
      all: monthScopedReports.length,
      collecting,
      pending_supervisor: pendingSupervisor,
      pending_manager: pendingManager,
      returned,
      approved,
    };
  }, [monthScopedReports]);

  const filteredReports = useMemo(() => {
    const list =
      queueFilter === 'all'
        ? monthScopedReports
        : queueFilter === 'pending_supervisor'
          ? monthScopedReports.filter(isDailyReportPendingSupervisorReview)
          : monthScopedReports.filter(
              (r) => getDailyReportEffectiveStage(r) === queueFilter
            );
    return [...list].sort((a, b) => {
      const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
      if (dateCmp !== 0) return dateCmp;
      const tsCmp = String(b.submittedAt || b.updatedAt || '').localeCompare(
        String(a.submittedAt || a.updatedAt || '')
      );
      if (tsCmp !== 0) return tsCmp;
      return String(b.id || '').localeCompare(String(a.id || ''));
    });
  }, [monthScopedReports, queueFilter]);

  const updateSectionStatus = (
    key: string,
    status: 'compliant' | 'non_compliant'
  ) => {
    setSections((prev) => ({
      ...prev,
      [key]: { notes: prev[key]?.notes || '', status },
    }));
  };

  const updateSectionNotes = (key: string, notes: string) => {
    setSections((prev) => ({
      ...prev,
      [key]: { status: prev[key]?.status || 'compliant', notes },
    }));
  };

  const handleShareWhatsApp = (rep: SupervisorDailyReport) => {
    setSharingReport(rep);
  };

  const generateDailyCard = useCallback(() => {
    if (!sharingReport) return Promise.reject(new Error('No daily report selected'));
    return generateDailyReportCardBlob(sharingReport, lang);
  }, [sharingReport, lang]);

  const openReportForShiftContinuation = (
    rep: SupervisorDailyReport,
    targetShift?: ShiftType
  ) => {
    const logged = new Set<ShiftType>(rep.completedShifts || []);
    const nextShift: ShiftType =
      targetShift ||
      SHIFT_ORDER.find((sh) => !logged.has(sh)) ||
      rep.shift ||
      'night';
    setEditingReportId(rep.id);
    setSelectedDate(rep.date);
    setSelectedShift(nextShift);
    loadShiftDraftFromReport(rep, nextShift);
    setShowCreateForm(true);
    setViewingReport(null);
  };

  const submitConsolidatedReport = (forceRouteToSupervisor: boolean) => {
    setNotice(null);
    const nowIso = new Date().toISOString();
    const baseReport = existingDayReport;
    const wasReturned = baseReport?.status === 'returned';

    // Preserve any prior shift contributions (or wrap legacy single-shift report into shiftContributions)
    const nextContributions: Partial<Record<ShiftType, DailyShiftContribution>> = {
      ...(baseReport?.shiftContributions || {}),
    };

    if (
      baseReport &&
      Object.keys(nextContributions).length === 0 &&
      baseReport.shift
    ) {
      nextContributions[baseReport.shift] = {
        shift: baseReport.shift,
        submittedById: baseReport.supervisorId,
        submittedByName: baseReport.supervisorName,
        submittedAt: baseReport.submittedAt,
        sections: buildEmptySectionsForAxes(activeAxes, baseReport.sections),
        notes: baseReport.generalNotes || '',
        photos: baseReport.photos || [],
        completed: true,
        preparerStamp: baseReport.preparerStamp,
      };
    }

    const preparerStamp = buildOfficialStamp(currentUser, 'preparer', nowIso);

    nextContributions[selectedShift] = {
      shift: selectedShift,
      submittedById: currentUser.id,
      submittedByName: currentUser.name,
      submittedByRole: currentUser.role,
      submittedAt: nowIso,
      sections: buildEmptySectionsForAxes(activeAxes, sections),
      notes: generalNotes.trim(),
      photos: baseReport?.shiftContributions?.[selectedShift]?.photos || [],
      completed: true,
      preparerStamp,
    };

    const aggregated = aggregateConsolidatedDailyShifts(
      activeAxes,
      nextContributions,
      sections
    );

    const hasNightCompleted = aggregated.completedShifts.includes('night');
    const allThreeCompleted = aggregated.completedShifts.length >= 3;
    const shouldRouteNow =
      forceRouteToSupervisor || wasReturned || hasNightCompleted || allThreeCompleted;

    const reportId = baseReport?.id || '';
    const pastCutoff = hasPassedMakkahMorningCutoff(selectedDate);
    const nextStatus = shouldRouteNow
      ? pastCutoff
        ? 'pending_manager'
        : 'pending_supervisor'
      : 'open';

    const consolidatedReport: SupervisorDailyReport = {
      ...(baseReport || {}),
      id: reportId,
      reportNumber: baseReport?.reportNumber || reportId,
      date: selectedDate,
      shift: selectedShift,
      supervisorId: baseReport?.supervisorId || currentUser.id,
      supervisorName: aggregated.preparersSummary || currentUser.name,
      submittedAt: baseReport?.submittedAt || nowIso,
      updatedAt: nowIso,
      status: nextStatus,
      isConsolidatedFullDay: true,
      completedShifts: aggregated.completedShifts,
      shiftContributions: nextContributions,
      autoRoutedAt: shouldRouteNow ? nowIso : undefined,
      sections: aggregated.sections,
      axesSnapshot: activeAxes.map((a, idx) => ({ ...a, order: idx })),
      generalNotes: aggregated.generalNotes,
      photos: baseReport?.photos || [],
      signature: currentUser.name,
      preparerStamp,
      returnedAt: undefined,
      returnedByName: undefined,
      returnNotes: undefined,
    };

    onSubmitReport(consolidatedReport, wasReturned);

    setNotice(
      shouldRouteNow
        ? pastCutoff
          ? `تم إغلاق التقرير اليومي الموحد (${aggregated.completedShifts.length}/3 ورديات) وتوجيهه مباشرة إلى قائمة اعتماد مدير السلامة.`
          : `تم إغلاق التقرير اليومي الموحد (${aggregated.completedShifts.length}/3 ورديات) وإشعار المشرف ومدير السلامة — ويصل تلقائياً لقائمة اعتماد المدير عند الساعة 07:00 صباحاً بتوقيت مكة.`
        : `تم حفظ بيانات ${SHIFT_SHORT_META[selectedShift].ar} (${SHIFT_SHORT_META[selectedShift].hours}) في التقرير اليومي الموحد (${aggregated.completedShifts.length}/3) — يُرفع تلقائياً لمدير السلامة عند الساعة 07:00 صباحاً بتوقيت مكة.`
    );
    setTimeout(() => setNotice(null), 6000);

    setGeneralNotes('');
    setEditingReportId(null);
    setSections(buildEmptySectionsForAxes(activeAxes));
    setShowCreateForm(false);
  };

  const handleSubmit = (ev: FormEvent) => {
    ev.preventDefault();
    submitConsolidatedReport(false);
  };

  const handleFinalizeOpenDayReportNow = (rep: SupervisorDailyReport) => {
    const nowIso = new Date().toISOString();
    const updated: SupervisorDailyReport = {
      ...rep,
      status: 'pending_supervisor',
      autoRoutedAt: nowIso,
      updatedAt: nowIso,
      preparerStamp:
        rep.preparerStamp || buildOfficialStamp(currentUser, 'preparer', nowIso),
    };
    onSubmitReport(updated, false);
  };

  const handleSupervisorConfirm = () => {
    if (!viewingReport || !onSupervisorConfirmDailyReport) return;
    const stamp =
      supervisorStampDraft || buildOfficialStamp(currentUser, 'supervisor');
    onSupervisorConfirmDailyReport(
      viewingReport.id,
      supervisorNoteInput.trim(),
      undefined,
      stamp
    );
    setSupervisorNoteInput('');
    setSupervisorStampDraft(null);
  };

  const handleSupervisorReturn = () => {
    if (!viewingReport || !onSupervisorReturnDailyReport) return;
    const note = supervisorNoteInput.trim();
    if (!note) {
      onToast?.(
        lang === 'ar'
          ? 'يرجى كتابة سبب الإعادة أو التعديلات المطلوبة قبل إرجاع التقرير.'
          : 'Please enter return notes before returning the report for edits.',
        'warning'
      );
      return;
    }
    onSupervisorReturnDailyReport(viewingReport.id, note);
    setSupervisorNoteInput('');
    setSupervisorStampDraft(null);
  };

  const handleManagerApprove = () => {
    if (!viewingReport || !onApproveDailyReport) return;
    const stamp =
      managerStampDraft || buildOfficialStamp(currentUser, 'executive');
    onApproveDailyReport(
      viewingReport.id,
      managerNotesInput.trim(),
      undefined,
      stamp
    );
    setManagerNotesInput('');
    setManagerStampDraft(null);
  };

  const openPreviewModal = (rep: SupervisorDailyReport) => {
    setViewingReport(rep);
    setSupervisorNoteInput(rep.supervisorReviewNotes || '');
    setSupervisorStampDraft(rep.supervisorStamp || null);
    setManagerNotesInput(rep.managerNotes || '');
    setManagerStampDraft(rep.managerStamp || null);
  };

  const getAxesForReport = (rep: SupervisorDailyReport): DailyInspectionAxis[] => {
    if (rep.axesSnapshot && rep.axesSnapshot.length > 0) {
      return [...rep.axesSnapshot].sort((a, b) => a.order - b.order);
    }
    const activeMap = new Map(activeAxes.map((a) => [a.key, a]));
    const defaultMap = new Map(DEFAULT_DAILY_INSPECTION_AXES.map((a) => [a.key, a]));
    const keys = Object.keys(rep.sections || {});
    if (keys.length === 0) return activeAxes;
    const resolved: DailyInspectionAxis[] = [];
    for (const ax of activeAxes) {
      if (keys.includes(ax.key)) resolved.push(ax);
    }
    keys.forEach((k, idx) => {
      if (resolved.some((r) => r.key === k)) return;
      const fromDef = activeMap.get(k) || defaultMap.get(k);
      if (fromDef) resolved.push(fromDef);
      else {
        resolved.push({
          key: k,
          titleAr: k,
          titleEn: k,
          descAr: '',
          descEn: '',
          order: 100 + idx,
        });
      }
    });
    return resolved;
  };

  const resolveDailyStamps = (rep: SupervisorDailyReport) => {
    const stage = getDailyReportEffectiveStage(rep);
    const preparerStamp =
      rep.preparerStamp ||
      synthesizeLegacyStamp({
        variant: 'preparer',
        name: rep.signature || rep.supervisorName,
        timestamp: rep.submittedAt,
      });
    const supervisorStamp =
      rep.supervisorStamp ||
      (rep.supervisorReviewedByName && stage !== 'returned'
        ? synthesizeLegacyStamp({
            variant: 'supervisor',
            name: rep.supervisorReviewedByName,
            timestamp: rep.supervisorReviewedAt,
          })
        : null);
    const executiveStamp =
      rep.managerStamp ||
      (rep.managerApprovedAt || stage === 'approved'
        ? synthesizeLegacyStamp({
            variant: 'executive',
            name: rep.managerApprovedBy || 'مدير السلامة والصحة المهنية',
            timestamp: rep.managerApprovedAt,
          })
        : null);
    return { preparerStamp, supervisorStamp, executiveStamp };
  };

  const renderSupervisorReviewBadge = (rep: SupervisorDailyReport) => {
    const reviewed = isSupervisorReviewedDailyReport(rep);
    if (reviewed) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md font-extrabold border bg-[#EEFBF2] text-[#1F4D2F] border-[#4ADE80]/60">
          <CheckCircle2 className="w-3 h-3 text-[#16A34A] shrink-0" />
          <span>مراجع من المشرف</span>
        </span>
      );
    }
    const stage = getDailyReportEffectiveStage(rep);
    if (stage === 'approved' || Boolean(rep.managerApprovedAt)) {
      return null;
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md font-extrabold border bg-[#F4F6F4] text-[#3B443B] border-[#D8DFD8]">
        <Clock className="w-3 h-3 text-[#3B443B] shrink-0" />
        <span>بانتظار مراجعة المشرف</span>
      </span>
    );
  };

  const renderStageBadge = (rep: SupervisorDailyReport) => {
    const stage = getDailyReportEffectiveStage(rep);
    if (stage === 'collecting') {
      const doneCount = rep.completedShifts?.length || 1;
      return (
        <span className="px-2.5 py-0.5 rounded-md font-extrabold border bg-[#F4F6F4] text-[#3B443B] border-[#D8DFD8]">
          قيد تجميع الورديات ({doneCount}/3) — يُرفع تلقائياً الساعة 07:00
        </span>
      );
    }
    if (stage === 'approved') {
      return (
        <span className="px-2.5 py-0.5 rounded-md font-extrabold border bg-[#EEFBF2] text-[#1F4D2F] border-[#4ADE80]/60">
          معتمد نهائياً ({rep.managerApprovedBy || 'مدير السلامة'})
        </span>
      );
    }
    if (stage === 'pending_manager') {
      return (
        <span className="px-2.5 py-0.5 rounded-md font-extrabold border bg-[#3B443B] text-white border-[#3B443B]">
          بانتظار اعتماد مدير السلامة
        </span>
      );
    }
    if (stage === 'returned') {
      return (
        <span className="px-2.5 py-0.5 rounded-md font-extrabold border bg-rose-50 text-rose-800 border-rose-200">
          معاد للتعديل
        </span>
      );
    }
    return (
      <span className="px-2.5 py-0.5 rounded-md font-extrabold border bg-[#EEF2EE] text-[#3B443B] border-[#D8DFD8]">
        بانتظار مراجعة المشرف
      </span>
    );
  };

  const getShiftAttendanceStats = useCallback(
    (targetDate: string, targetShift: ShiftType) => {
      const entries = getDeduplicatedShiftEntries(
        shiftAttendances,
        targetDate,
        targetShift
      );
      if (entries.length === 0) {
        return { present: 0, autoPresent: 0, manualPresent: 0, absent: 0 };
      }
      const summary = computeAttendanceSummary(entries);
      return {
        present: summary.present + (summary.substitute || 0),
        autoPresent: summary.autoPresent || 0,
        manualPresent: summary.manualPresent || 0,
        absent: summary.absent,
      };
    },
    [shiftAttendances]
  );

  const selectedShiftAttendanceStats = useMemo(
    () => getShiftAttendanceStats(selectedDate, selectedShift),
    [getShiftAttendanceStats, selectedDate, selectedShift]
  );

  const renderConsolidatedShiftsStrip = (rep: SupervisorDailyReport) => {
    const loggedShifts = new Set<ShiftType>(
      rep.completedShifts && rep.completedShifts.length > 0
        ? rep.completedShifts
        : [rep.shift]
    );
    return (
      <div className="grid grid-cols-3 gap-1.5 text-[10px]">
        {SHIFT_ORDER.map((sh) => {
          const isDone = loggedShifts.has(sh);
          const contrib = rep.shiftContributions?.[sh];
          const attStats = getShiftAttendanceStats(rep.date, sh);
          return (
            <div
              key={sh}
              className={`px-2 py-1.5 rounded-lg border flex flex-col gap-0.5 ${
                isDone
                  ? 'bg-emerald-50/80 border-emerald-200 text-emerald-950'
                  : 'bg-slate-50 border-slate-200 text-slate-400'
              }`}
            >
              <div className="flex items-center justify-between gap-1 font-extrabold">
                <span>
                  {lang === 'ar'
                    ? SHIFT_SHORT_META[sh].badgeAr
                    : SHIFT_SHORT_META[sh].badgeEn}
                </span>
                {isDone ? (
                  <CheckCircle2 className="w-3 h-3 text-emerald-600 shrink-0" />
                ) : (
                  <Clock className="w-3 h-3 text-slate-300 shrink-0" />
                )}
              </div>
              <span
                dir="ltr"
                className="inline-block font-mono-tabular text-[9px] opacity-80 text-start"
              >
                {SHIFT_SHORT_META[sh].hours}
              </span>
              {attStats.present > 0 && (
                <span className="font-mono-tabular text-[9px] font-extrabold text-[#166534]">
                  {lang === 'ar'
                    ? `حضور: ${attStats.present} (آلي ${attStats.autoPresent} / يدوي ${attStats.manualPresent})`
                    : `Staff: ${attStats.present} (A:${attStats.autoPresent} / M:${attStats.manualPresent})`}
                </span>
              )}
              {contrib?.submittedByName && (
                <span className="truncate text-[9px] font-bold text-slate-700">
                  {contrib.submittedByName === 'تجميع آلي (08:00 ص)'
                    ? 'تجميع آلي (07:00 ص)'
                    : contrib.submittedByName}
                </span>
              )}
            </div>
          );
        })}
      </div>
    );
  };

  const previewPreparerStamp = useMemo(
    () => buildOfficialStamp(currentUser, 'preparer'),
    [currentUser]
  );

  return (
    <div className="space-y-6 max-w-full overflow-x-hidden">
      {/* Unified Dark Executive Hero Banner */}
      <div className="bg-[#3B443B] rounded-2xl p-5 sm:p-6 text-white border border-[#2E362E] space-y-5">
        <div className="flex flex-col gap-5">
          <div className="w-full space-y-2">
            <p className="text-xs font-extrabold tracking-wide text-[#4ADE80]">
              عمليات السلامة اليومية · تغطية 24 ساعة (توقيت مكة المكرمة)
            </p>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white flex items-center gap-2.5 leading-snug">
              <ShieldCheck className="w-6 h-6 text-[#4ADE80] shrink-0" />
              <span>التقرير اليومي الموحد لعمليات السلامة (24 ساعة — 3 ورديات)</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#DCE5DD] leading-relaxed">
              {`تقرير يومي شامل موحد يجمع الورديات الثلاث (${activeAxes.length} محور فحص) — يُدمج تلقائياً ويصل مباشرة إلى قائمة اعتماد مدير السلامة عند الساعة 07:00 صباحاً بتوقيت مكة دون تعثر.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={compilingYesterday}
              onClick={async () => {
                const yesterdayIso = getMakkahYesterdayIsoDate();
                const yesterdayReport = reports.find(
                  (r) =>
                    (r.date || (r as { operationalDate?: string }).operationalDate || '')
                      .trim()
                      .slice(0, 10) === yesterdayIso &&
                    r.status !== 'cancelled' &&
                    !r.cancelledAt
                );
                if (yesterdayReport) {
                  openPreviewModal(yesterdayReport);
                  return;
                }
                if (onEnsureDailyReportForDate) {
                  setCompilingYesterday(true);
                  try {
                    const compiled = await onEnsureDailyReportForDate(yesterdayIso, {
                      silent: false,
                      forceEvenIfPreview: true,
                    });
                    if (compiled) {
                      openPreviewModal(compiled);
                    }
                  } finally {
                    setCompilingYesterday(false);
                  }
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#4ADE80]/60 bg-white/10 hover:bg-white/18 disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold transition cursor-pointer whitespace-nowrap"
            >
              <Calendar className="w-4 h-4 text-[#4ADE80] shrink-0" />
              <span>
                {compilingYesterday
                  ? 'جاري تجميع تقرير يوم أمس...'
                  : 'تقرير يوم أمس'}
              </span>
              {!compilingYesterday && (
                <span className="font-mono-tabular text-xs text-[#4ADE80]" dir="ltr">
                  ({getMakkahYesterdayIsoDate()})
                </span>
              )}
            </button>

            {canEditInspectionAxes && onManageAxes && (
              <button
                type="button"
                onClick={onManageAxes}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-white/25 bg-white/10 hover:bg-white/18 text-white text-xs sm:text-sm font-extrabold transition cursor-pointer whitespace-nowrap"
              >
                <Settings2 className="w-4 h-4 text-[#4ADE80] shrink-0" />
                <span>إدارة محاور الفحص</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (showCreateForm) {
                  setShowCreateForm(false);
                  setEditingReportId(null);
                } else {
                  const today = getOperationalShiftDate();
                  const activeSh = detectActiveShiftForDailyReport();
                  setEditingReportId(null);
                  setSelectedDate(today);
                  setSelectedShift(activeSh);
                  const openToday = reports.find(
                    (r) =>
                      r.date === today &&
                      (getDailyReportEffectiveStage(r) === 'collecting' ||
                        getDailyReportEffectiveStage(r) === 'returned')
                  );
                  loadShiftDraftFromReport(openToday, activeSh);
                  setShowCreateForm(true);
                }
              }}
              className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition cursor-pointer whitespace-nowrap ${
                showCreateForm
                  ? 'border border-white/25 bg-white/15 hover:bg-white/20 text-white'
                  : 'bg-[#4ADE80] hover:bg-[#34D374] text-[#3B443B]'
              }`}
            >
              {showCreateForm ? (
                <>
                  <X className="w-4 h-4 shrink-0" />
                  <span>إغلاق النموذج</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4 text-[#3B443B] shrink-0" />
                  <span>تسجيل وردية / إنشاء تقرير يومي</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Consolidated 3-Stage Flow Visual Stepper */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-4 border-t border-white/15 text-[11px]">
          <div className="flex items-center gap-2.5 p-3 rounded-xl bg-white/10 border border-white/15">
            <span className="w-6 h-6 rounded-lg bg-[#4ADE80] text-[#3B443B] font-extrabold flex items-center justify-center shrink-0">
              1
            </span>
            <div className="min-w-0">
              <div className="font-extrabold text-white leading-snug">
                {lang === 'ar'
                  ? `دمج الورديات الثلاث (${stageCounts.collecting})`
                  : `1. 3-Shift Consolidation (${stageCounts.collecting})`}
              </div>
              <div className="text-[#DCE5DD] leading-snug mt-0.5">
                {lang === 'ar'
                  ? 'صباحي + مسائي + ليلي ← رفع آلي 07:00 ص'
                  : 'Morning + Evening + Night ← Auto 07:00 AM'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2.5 p-3 rounded-xl bg-white/10 border border-white/15">
            <span className="w-6 h-6 rounded-lg bg-[#4ADE80] text-[#3B443B] font-extrabold flex items-center justify-center shrink-0">
              2
            </span>
            <div className="min-w-0">
              <div className="font-extrabold text-white leading-snug">
                {lang === 'ar'
                  ? `مراجعة وختم المشرف (${stageCounts.pending_supervisor})`
                  : `2. Supervisor Stamp (${stageCounts.pending_supervisor})`}
              </div>
              <div className="text-[#DCE5DD] leading-snug mt-0.5">
                {lang === 'ar'
                  ? 'تأكيد ورفع للمدير أو إعادة للتعديل'
                  : 'Confirm & escalate or return'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2.5 p-3 rounded-xl bg-white/10 border border-white/15">
            <span className="w-6 h-6 rounded-lg bg-[#4ADE80] text-[#3B443B] font-extrabold flex items-center justify-center shrink-0">
              3
            </span>
            <div className="min-w-0">
              <div className="font-extrabold text-white leading-snug">
                {lang === 'ar'
                  ? `الختم النهائي للمدير (${stageCounts.pending_manager})`
                  : `3. Executive Stamp (${stageCounts.pending_manager})`}
              </div>
              <div className="text-[#DCE5DD] leading-snug mt-0.5">
                الاعتماد الرسمي وحفظ التقرير المعتمد
              </div>
            </div>
          </div>
        </div>

        {notice && (
          <div className="p-3 rounded-xl bg-[#4ADE80]/15 border border-[#4ADE80]/40 text-white text-xs font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#4ADE80] shrink-0" />
            <span>{notice}</span>
          </div>
        )}
      </div>

      {/* Main Consolidated 3-Shift Daily Report Form */}
      {showCreateForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200 space-y-6"
        >
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#2D6A42]" />
                <span>
                  {existingDayReport?.status === 'returned'
                    ? lang === 'ar'
                      ? `تعديل وإعادة رفع التقرير اليومي الموحد (${existingDayReport.id})`
                      : `Edit & Resubmit Daily HSE Report (${existingDayReport.id})`
                    : existingDayReport
                      ? lang === 'ar'
                        ? `استكمال التقرير اليومي الموحد ليوم ${selectedDate} (${existingDayReport.completedShifts?.length || 1}/3 ورديات)`
                        : `Append Shift to Consolidated Report for ${selectedDate}`
                      : lang === 'ar'
                        ? `نموذج إعداد التقرير اليومي للسلامة (${activeAxes.length} محور)`
                        : `Consolidated Daily HSE Report Form (${activeAxes.length} Axes)`}
                </span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {selectedShift === 'night'
                  ? 'الشفت الليلي (23:00 - 07:00) هو الوردية الأخيرة في اليوم — يُغلق التقرير اليومي الموحد ويصل تلقائياً إلى قائمة اعتماد مدير السلامة عند الساعة 07:00 صباحاً.'
                  : 'تُدمج بيانات الصباحي (07:00 - 15:00) والمسائي (15:00 - 23:00) والليلي (23:00 - 07:00) في تقرير واحد موحد عن اليوم كامل، ويصل تلقائياً لمدير السلامة عند الساعة 07:00 صباحاً.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowCreateForm(false);
                setEditingReportId(null);
              }}
              aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 3-Shift Interactive Consolidation Progress Bar */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-extrabold text-slate-800">
                {lang === 'ar'
                  ? `حالة دمج ورديات يوم ${selectedDate}:`
                  : `3-Shift Consolidation Status for ${selectedDate}:`}
              </span>
              <span className="text-[11px] font-bold text-slate-500">
                {lang === 'ar'
                  ? 'اختر الوردية لتسجيل أو تحديث بياناتها'
                  : 'Select a shift to log or update its data'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {SHIFT_ORDER.map((sh) => {
                const isSelected = selectedShift === sh;
                const contrib = existingDayReport?.shiftContributions?.[sh];
                const isLogged = Boolean(contrib);
                return (
                  <button
                    key={sh}
                    type="button"
                    onClick={() => {
                      setSelectedShift(sh);
                      loadShiftDraftFromReport(existingDayReport, sh);
                    }}
                    className={`p-3 rounded-xl border text-start transition cursor-pointer ${
                      isSelected
                        ? 'border-[#2D6A42] bg-emerald-50/90 ring-2 ring-[#2D6A42]/20'
                        : isLogged
                          ? 'border-emerald-200 bg-white hover:bg-emerald-50/40'
                          : 'border-slate-200 bg-white hover:bg-slate-100/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-extrabold text-slate-900 inline-flex items-center gap-1 flex-wrap">
                        <span>
                          {lang === 'ar'
                            ? SHIFT_SHORT_META[sh].ar
                            : SHIFT_SHORT_META[sh].en}
                        </span>
                        <span dir="ltr" className="inline-block font-mono-tabular">
                          ({SHIFT_SHORT_META[sh].hours})
                        </span>
                      </span>
                      {isLogged ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      )}
                    </div>
                    <p className="text-[10px] mt-1 font-bold text-slate-500 truncate">
                      {isLogged
                        ? lang === 'ar'
                          ? `مسجّل بواسطة: ${contrib?.submittedByName}`
                          : `Logged by: ${contrib?.submittedByName}`
                        : lang === 'ar'
                          ? 'لم تُسجّل بعد'
                          : 'Not yet logged'}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Live Shift Attendance Headcount & Breakdown (Auto Present + Manual Present) */}
            <div className="mt-2 pt-2.5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="font-extrabold text-[#3B443B]">
                {lang === 'ar'
                  ? `قوة الحضور الفعلي لـ ${SHIFT_SHORT_META[selectedShift].ar}: `
                  : `Active Headcount (${SHIFT_SHORT_META[selectedShift].en}): `}
                <span className="font-mono-tabular text-[#166534]">
                  {selectedShiftAttendanceStats.present}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold font-mono-tabular">
                <span className="px-2 py-0.5 rounded-md bg-[#4ADE80] text-[#3B443B]">
                  {lang === 'ar'
                    ? `حاضر آلي: ${selectedShiftAttendanceStats.autoPresent}`
                    : `Auto: ${selectedShiftAttendanceStats.autoPresent}`}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-[#DCFCE7] text-[#166534] border border-[#86EFAC]">
                  {lang === 'ar'
                    ? `حاضر يدوي: ${selectedShiftAttendanceStats.manualPresent}`
                    : `Manual: ${selectedShiftAttendanceStats.manualPresent}`}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-[#FEE2E2] text-[#991B1B] border border-[#FCA5A5]">
                  {lang === 'ar'
                    ? `غائب: ${selectedShiftAttendanceStats.absent}`
                    : `Absent: ${selectedShiftAttendanceStats.absent}`}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-[#3B443B]" />
                <span>{lang === 'ar' ? 'الوردية / الشفت *' : 'Work Shift *'}</span>
              </label>
              <select
                value={selectedShift}
                onChange={(e) => {
                  const nextShift = e.target.value as ShiftType;
                  setSelectedShift(nextShift);
                  loadShiftDraftFromReport(existingDayReport, nextShift);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-sm font-bold focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
              >
                <option value="morning">شفت صباحي (07:00 - 15:00)</option>
                <option value="evening">شفت مسائي (15:00 - 23:00)</option>
                <option value="night">شفت ليلي (23:00 - 07:00)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#3B443B]" />
                <span>{lang === 'ar' ? 'تاريخ التقرير اليومي *' : 'Report Date *'}</span>
              </label>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  setEditingReportId(null);
                  setSelectedDate(nextDate);
                  const found = reports.find(
                    (r) =>
                      r.date === nextDate &&
                      (getDailyReportEffectiveStage(r) === 'collecting' ||
                        getDailyReportEffectiveStage(r) === 'returned')
                  );
                  loadShiftDraftFromReport(found, selectedShift);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono-tabular"
              />
            </div>
          </div>

          {/* Dynamic Mandatory Inspection Axes */}
          <div className="space-y-3 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-900">
                {lang === 'ar'
                  ? `محاور الفحص الميداني (${activeAxes.length} محور) — ${SHIFT_SHORT_META[selectedShift].ar}:`
                  : `Operational Inspection Axes (${activeAxes.length}) — ${SHIFT_SHORT_META[selectedShift].en}:`}
              </span>
              {canEditInspectionAxes && onManageAxes && (
                <button
                  type="button"
                  onClick={onManageAxes}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-[11px] font-extrabold cursor-pointer"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'ar' ? 'إدارة محاور الفحص' : 'Manage Axes'}
                  </span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {activeAxes.map((sec, idx) => {
                const Icon = getDailyAxisIcon(sec.iconKey);
                const current = sections[sec.key] || {
                  status: 'compliant' as const,
                  notes: '',
                };
                const isNonCompliant = current.status === 'non_compliant';

                return (
                  <div
                    key={sec.key}
                    className={`p-4 rounded-xl border transition space-y-3 ${
                      isNonCompliant
                        ? 'border-rose-300 bg-rose-50/60'
                        : 'border-slate-200 bg-slate-50/70 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-lg bg-[#EEF2EE] text-[#3B443B] border border-[#D8DFD8] flex items-center justify-center shrink-0 mt-0.5">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <h4 className="text-xs sm:text-sm font-extrabold text-slate-900">
                            {idx + 1}. {lang === 'ar' ? sec.titleAr : sec.titleEn}
                          </h4>
                          {(lang === 'ar' ? sec.descAr : sec.descEn) && (
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              {lang === 'ar' ? sec.descAr : sec.descEn}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* Status Toggle */}
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => updateSectionStatus(sec.key, 'compliant')}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                            !isNonCompliant
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-slate-600 border-slate-300 hover:text-emerald-700'
                          }`}
                        >
                          <Check className="w-3 h-3" />
                          <span>{lang === 'ar' ? 'سليم' : 'Normal'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            updateSectionStatus(sec.key, 'non_compliant')
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                            isNonCompliant
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-white text-slate-600 border-slate-300 hover:text-rose-700'
                          }`}
                        >
                          <AlertTriangle className="w-3 h-3" />
                          <span>{lang === 'ar' ? 'ملاحظة' : 'Issue'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Note Input */}
                    <div>
                      <input
                        type="text"
                        value={current.notes}
                        onChange={(e) => updateSectionNotes(sec.key, e.target.value)}
                        placeholder={
                          isNonCompliant
                            ? lang === 'ar'
                              ? 'اكتب تفاصيل الملاحظة المرصودة والإجراء التصحيحي...'
                              : 'Specify the issue and immediate corrective action...'
                            : lang === 'ar'
                              ? 'ملاحظات إضافية على هذا المحور (اختياري)...'
                              : 'Additional notes for this pillar (optional)...'
                        }
                        className={`w-full px-3 py-1.5 rounded-lg border text-xs text-slate-900 bg-white ${
                          isNonCompliant ? 'border-rose-300' : 'border-slate-300'
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* General Observations & Recommendations */}
          <div className="space-y-1.5 pt-2 border-t border-slate-200">
            <label className="block text-xs font-bold text-slate-700 mb-1">
              {lang === 'ar'
                ? `ملاحظات وتوصيات ${SHIFT_SHORT_META[selectedShift].ar}:`
                : `${SHIFT_SHORT_META[selectedShift].en} Observations & Recommendations:`}
            </label>
            <textarea
              rows={3}
              value={generalNotes}
              onChange={(e) => setGeneralNotes(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] text-sm focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
              placeholder={
                lang === 'ar'
                  ? 'اكتب ملخص الجولة للوردية، أي مخاطر مشتركة، أو احتياجات للدعم الإداري والفني...'
                  : 'Enter shift safety highlights, cross-department coordination, or urgent directives...'
              }
            />
          </div>

          {/* Official Digital Preparer Stamp Preview + Submit Actions */}
          <div className="space-y-4 pt-3 border-t border-slate-200">
            <div className="max-w-sm">
              <p className="text-[11px] font-extrabold text-slate-600 mb-1.5 flex items-center gap-1.5">
                <Stamp className="w-3.5 h-3.5 text-[#3B443B]" />
                <span>
                  {lang === 'ar'
                    ? 'الختم الإلكتروني التلقائي لمُعدّ التقرير:'
                    : 'Automatic Official Preparer Stamp:'}
                </span>
              </p>
              <OfficialDigitalStampCard
                stamp={previewPreparerStamp}
                lang={lang}
                compact
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowCreateForm(false);
                  setEditingReportId(null);
                }}
                className="px-4 py-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-bold cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>

              {selectedShift !== 'night' && existingDayReport?.status !== 'returned' && (
                <button
                  type="button"
                  onClick={() => submitConsolidatedReport(true)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-[#D8DFD8] bg-[#EEF2EE] hover:bg-[#E2E8E2] text-[#3B443B] text-xs sm:text-sm font-extrabold cursor-pointer"
                >
                  <Send className="w-4 h-4 text-[#3B443B]" />
                  <span>
                    {lang === 'ar'
                      ? 'إنهاء ورفع التقرير الموحد للمشرف الآن'
                      : 'Finalize & Route to Supervisor Now'}
                  </span>
                </button>
              )}

              <button
                type="submit"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl navy-surface text-white text-sm font-extrabold hover:opacity-95 shadow cursor-pointer"
              >
                <Send className="w-4 h-4 text-[#4ADE80]" />
                <span>
                  {existingDayReport?.status === 'returned'
                    ? lang === 'ar'
                      ? 'إعادة إرسال التقرير الموحد للمشرف'
                      : 'Resubmit Consolidated Report'
                    : selectedShift === 'night'
                      ? lang === 'ar'
                        ? 'حفظ الشفت الليلي وإرسال التقرير الموحد للمشرف'
                        : 'Submit Night Shift & Auto-Route to Supervisor'
                      : lang === 'ar'
                        ? `حفظ ${SHIFT_SHORT_META[selectedShift].ar} ضمن التقرير اليومي الموحد`
                        : `Save ${SHIFT_SHORT_META[selectedShift].en} into Daily Report`}
                </span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Previously Submitted Daily Reports & Stage Filter Tabs */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <FileCheck className="w-5 h-5 text-[#3B443B] shrink-0" />
              <span>
                {lang === 'ar'
                  ? `سجل التقارير اليومية الموحدة (${filteredReports.length})`
                  : `Consolidated Daily HSE Reports (${filteredReports.length})`}
              </span>
            </h3>
            <MonthScopeToggle
              value={monthScope}
              onChange={setMonthScope}
              currentMonthCount={currentMonthReportsCount}
              allCount={reports.length}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(
              [
                {
                  id: 'all',
                  ar: `الكل (${stageCounts.all})`,
                  en: `All (${stageCounts.all})`,
                },
                {
                  id: 'collecting',
                  ar: `قيد تجميع الورديات (${stageCounts.collecting})`,
                  en: `Collecting Shifts (${stageCounts.collecting})`,
                },
                {
                  id: 'pending_supervisor',
                  ar: `بانتظار المشرف (${stageCounts.pending_supervisor})`,
                  en: `Pending Supervisor (${stageCounts.pending_supervisor})`,
                },
                {
                  id: 'pending_manager',
                  ar: `بانتظار اعتماد المدير (${stageCounts.pending_manager})`,
                  en: `Pending Manager (${stageCounts.pending_manager})`,
                },
                {
                  id: 'returned',
                  ar: `معاد للتعديل (${stageCounts.returned})`,
                  en: `Returned (${stageCounts.returned})`,
                },
                {
                  id: 'approved',
                  ar: `معتمد (${stageCounts.approved})`,
                  en: `Approved (${stageCounts.approved})`,
                },
              ] as Array<{ id: DailyQueueFilter; ar: string; en: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setQueueFilter(tab.id)}
                className={`px-3 py-1.5 rounded-xl font-bold border transition cursor-pointer ${
                  queueFilter === tab.id
                    ? 'bg-[#3B443B] text-white border-[#3B443B]'
                    : 'bg-white text-[#3B443B] border-[#D8DFD8] hover:bg-[#F4F6F4]'
                }`}
              >
                {lang === 'ar' ? tab.ar : tab.en}
              </button>
            ))}
          </div>
        </div>

        {filteredReports.length === 0 ? (
          <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-sm text-slate-500">
            {lang === 'ar'
              ? 'لا توجد تقارير يومية ضمن هذه القائمة حالياً.'
              : 'No daily reports in this queue right now.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredReports.map((rep) => {
              const repAxes = getAxesForReport(rep);
              const nonCompCount = repAxes.filter(
                (ax) => rep.sections[ax.key]?.status === 'non_compliant'
              ).length;
              const stage = getDailyReportEffectiveStage(rep);
              const isLocked = isRecordLockedAfterApproval(rep);
              const canResubmitReturned =
                !isLocked &&
                stage === 'returned' &&
                (rep.supervisorId === currentUser.id ||
                  canManageRecords ||
                  isSupervisorActor);
              const stamps = resolveDailyStamps(rep);

              return (
                <div
                  key={rep.id}
                  className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 space-y-3 max-w-full overflow-hidden"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <div className="flex items-center gap-2 font-mono-tabular font-bold min-w-0">
                      <span className="text-slate-900 font-extrabold truncate">
                        {rep.id}
                      </span>
                      <span>·</span>
                      <span>{rep.date}</span>
                    </div>
                    <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold bg-[#EEF2EE] text-[#3B443B] border border-[#D8DFD8]">
                      {rep.isConsolidatedFullDay
                        ? lang === 'ar'
                          ? `تقرير يومي موحد (${rep.completedShifts?.length || 1}/3 ورديات)`
                          : `Full-Day Consolidated (${rep.completedShifts?.length || 1}/3)`
                        : getShiftLabel(lang, rep.shift)}
                    </span>
                  </div>

                  {/* 3-Shift Consolidation Strip */}
                  {(rep.isConsolidatedFullDay || rep.shiftContributions) &&
                    renderConsolidatedShiftsStrip(rep)}

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`px-2 py-0.5 rounded-md font-extrabold ${
                        nonCompCount > 0
                          ? 'bg-rose-50 text-rose-800'
                          : 'bg-emerald-50 text-emerald-800'
                      }`}
                    >
                      {nonCompCount > 0
                        ? lang === 'ar'
                          ? `يوجد ${nonCompCount} ملاحظات غير مطابقة`
                          : `${nonCompCount} Non-compliant items`
                        : lang === 'ar'
                          ? `جميع المحاور (${repAxes.length}) سليمة`
                          : `All ${repAxes.length} Pillars Compliant`}
                    </span>

                    {renderStageBadge(rep)}
                    {renderSupervisorReviewBadge(rep)}

                    {isLocked && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FEE2E2] text-[#991B1B] border border-[#FCA5A5] text-[11px] font-extrabold">
                        <Lock className="w-3 h-3" />
                        <span>
                          {lang === 'ar' ? 'مقفل للقراءة فقط' : 'Locked Read-Only'}
                        </span>
                      </span>
                    )}
                  </div>

                  {stage === 'returned' && rep.returnNotes && (
                    <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-900">
                      <span className="font-extrabold">
                        {lang === 'ar'
                          ? `ملاحظات الإعادة (${rep.returnedByName || 'المشرف'}): `
                          : `Return Notes (${rep.returnedByName || 'Supervisor'}): `}
                      </span>
                      <span>{rep.returnNotes}</span>
                    </div>
                  )}

                  {rep.generalNotes && (
                    <div className="rounded-xl bg-[#F8FAF8] px-3 py-2 border border-[#DCE3DC] flex items-center justify-between gap-2 text-xs">
                      <span className="font-extrabold text-[#3B443B] truncate">
                        {rep.generalNotes.includes('ملخص التجميع الآلي')
                          ? 'ملخص التجميع الآلي لدورة العمليات اليومية (4 جداول منظمة)'
                          : rep.generalNotes.split('\n')[0]}
                      </span>
                      <button
                        type="button"
                        onClick={() => openPreviewModal(rep)}
                        className="text-[11px] font-extrabold text-[#166534] hover:underline shrink-0 cursor-pointer"
                      >
                        عرض الجداول
                      </button>
                    </div>
                  )}

                  {/* Official Digital Stamps Row */}
                  <OfficialApprovalStampsRow
                    preparerStamp={stamps.preparerStamp}
                    supervisorStamp={stamps.supervisorStamp}
                    executiveStamp={stamps.executiveStamp}
                    lang={lang}
                    compact
                  />

                  <div className="space-y-2.5 pt-2 border-t border-slate-100 text-[11px]">
                    <div className="grid grid-cols-2 gap-2 w-full sm:flex sm:flex-wrap sm:w-auto">
                      {stage === 'collecting' && (
                        <>
                          <button
                            type="button"
                            onClick={() => openReportForShiftContinuation(rep)}
                            className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>
                              {lang === 'ar'
                                ? 'إضافة الوردية التالية'
                                : 'Log Next Shift'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleFinalizeOpenDayReportNow(rep)}
                            className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#3B443B] hover:bg-[#2F372F] text-white text-xs font-extrabold cursor-pointer"
                          >
                            <Send className="w-3.5 h-3.5 text-[#4ADE80]" />
                            <span>
                              {lang === 'ar'
                                ? 'إرسال للمشرف الآن'
                                : 'Send to Supervisor'}
                            </span>
                          </button>
                        </>
                      )}

                      {isDailyReportPendingSupervisorReview(rep) &&
                        isSupervisorActor &&
                        onSupervisorConfirmDailyReport && (
                          <button
                            type="button"
                            onClick={() => openPreviewModal(rep)}
                            className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#4ADE80] hover:bg-[#34D374] text-[#3B443B] text-xs font-extrabold cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#3B443B]" />
                            <span>
                              {lang === 'ar'
                                ? 'مراجعة وختم المشرف'
                                : 'Supervisor Stamp'}
                            </span>
                          </button>
                        )}

                      {(stage === 'pending_manager' ||
                        stage === 'pending_supervisor') &&
                        isManager &&
                        onApproveDailyReport && (
                          <button
                            type="button"
                            onClick={() => openPreviewModal(rep)}
                            className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#3B443B] hover:bg-[#2F372F] text-white text-xs font-extrabold cursor-pointer"
                          >
                            <ShieldCheck className="w-3.5 h-3.5 text-[#4ADE80]" />
                            <span>
                              {lang === 'ar'
                                ? 'الاعتماد النهائي والختم'
                                : 'Executive Sign-Off'}
                            </span>
                          </button>
                        )}

                      {canResubmitReturned && (
                        <button
                          type="button"
                          onClick={() => openReportForShiftContinuation(rep, rep.shift)}
                          className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>
                            {lang === 'ar'
                              ? 'تعديل وإعادة الرفع'
                              : 'Edit & Resubmit'}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => void handleShareWhatsApp(rep)}
                        className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>{lang === 'ar' ? 'واتساب' : 'WhatsApp'}</span>
                      </button>

                      {onPrintDailyReport && (
                        <button
                          type="button"
                          onClick={() => onPrintDailyReport(rep)}
                          className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg navy-surface text-white text-[11px] font-extrabold cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5 text-[#4ADE80]" />
                          <span>طباعة التقرير</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openPreviewModal(rep)}
                        className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-800 text-[11px] font-bold cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{lang === 'ar' ? 'معاينة' : 'View'}</span>
                      </button>

                      <SuperAdminRecordActions
                        canManage={canManageRecords}
                        lang={lang}
                        compact
                        onEdit={
                          onAdminEditDailyReport
                            ? () => onAdminEditDailyReport(rep)
                            : undefined
                        }
                        onDelete={
                          onAdminDeleteDailyReport
                            ? () => onAdminDeleteDailyReport(rep)
                            : undefined
                        }
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* View Daily Report Details & Two-Stage Official Digital Stamp Modal */}
      {viewingReport && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-200 bg-slate-50">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  {lang === 'ar'
                    ? `تفاصيل التقرير اليومي (${viewingReport.id})`
                    : `Daily HSE Report (${viewingReport.id})`}
                </h3>
                <p className="text-xs text-slate-500 font-mono-tabular mt-0.5">
                  {viewingReport.date} ·{' '}
                  {viewingReport.isConsolidatedFullDay
                    ? lang === 'ar'
                      ? `تقرير يومي موحد (${viewingReport.completedShifts?.length || 1}/3 ورديات)`
                      : `Full-Day Consolidated (${viewingReport.completedShifts?.length || 1}/3)`
                    : getShiftLabel(lang, viewingReport.shift)}{' '}
                  · {viewingReport.supervisorName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingReport(null)}
                className="text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-4 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                {renderStageBadge(viewingReport)}
                {renderSupervisorReviewBadge(viewingReport)}
              </div>

              {(viewingReport.isConsolidatedFullDay ||
                viewingReport.shiftContributions) && (
                <div className="space-y-1.5">
                  <p className="font-extrabold text-slate-800">
                    {lang === 'ar'
                      ? 'تغطية الورديات اليومية الثلاث (24 ساعة):'
                      : '24-Hour Shift Coverage (3 Shifts):'}
                  </p>
                  {renderConsolidatedShiftsStrip(viewingReport)}
                </div>
              )}

              {/* Dynamic Inspection Axes Detail */}
              <div className="space-y-2">
                <p className="font-extrabold text-slate-900 text-sm">
                  {lang === 'ar'
                    ? `نتائج محاور الفحص (${getAxesForReport(viewingReport).length}):`
                    : `Inspection Axes Results (${getAxesForReport(viewingReport).length}):`}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {getAxesForReport(viewingReport).map((sec, idx) => {
                    const item = viewingReport.sections[sec.key];
                    const isNonComp = item?.status === 'non_compliant';

                    return (
                      <div
                        key={sec.key}
                        className={`p-2.5 rounded-xl border ${
                          isNonComp
                            ? 'border-rose-200 bg-rose-50/70 text-rose-950'
                            : 'border-slate-200 bg-slate-50 text-slate-800'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-extrabold">
                            {idx + 1}. {lang === 'ar' ? sec.titleAr : sec.titleEn}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                              isNonComp
                                ? 'bg-rose-600 text-white'
                                : 'bg-emerald-600 text-white'
                            }`}
                          >
                            {isNonComp
                              ? lang === 'ar'
                                ? 'ملاحظة'
                                : 'Issue'
                              : lang === 'ar'
                                ? 'سليم'
                                : 'OK'}
                          </span>
                        </div>
                        {item?.notes && (
                          <p className="mt-1 text-[11px] text-slate-600">
                            {item.notes}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {viewingReport.generalNotes && (
                <div className="space-y-2">
                  <DailyOperationalDigestCards
                    generalNotes={viewingReport.generalNotes}
                  />
                </div>
              )}

              {/* Applied Official Digital Stamps */}
              <div className="space-y-2 pt-2 border-t border-slate-200">
                <p className="font-extrabold text-slate-900 text-xs flex items-center gap-1.5">
                  <Stamp className="w-4 h-4 text-[#3B443B]" />
                  <span>
                    {lang === 'ar'
                      ? 'الأختام الإلكترونية الرسمية للاعتماد:'
                      : 'Official Electronic Approval Stamps:'}
                  </span>
                </p>
                {(() => {
                  const st = resolveDailyStamps(viewingReport);
                  return (
                    <OfficialApprovalStampsRow
                      preparerStamp={st.preparerStamp}
                      supervisorStamp={st.supervisorStamp}
                      executiveStamp={st.executiveStamp}
                      lang={lang}
                    />
                  );
                })()}
              </div>

              {/* Stage 2: Supervisor Review — Interactive ONLY for Safety Supervisors; strictly read-only summary for Safety Manager (3569) */}
              {(() => {
                const viewingStage = getDailyReportEffectiveStage(viewingReport);
                const isLockedViewing = isRecordLockedAfterApproval(viewingReport);
                const supervisorReviewed =
                  isSupervisorReviewedDailyReport(viewingReport);
                const reviewerName =
                  viewingReport.supervisorReviewedByName ||
                  viewingReport.supervisorStamp?.approverName ||
                  (viewingReport.supervisorApproved &&
                  viewingReport.supervisorId !== 'system-auto-daily'
                    ? viewingReport.supervisorName
                    : '') ||
                  'مشرف السلامة';
                const canSupervisorAct =
                  !isLockedViewing &&
                  isDailyReportPendingSupervisorReview(viewingReport) &&
                  isSupervisorActor &&
                  Boolean(onSupervisorConfirmDailyReport);

                if (canSupervisorAct) {
                  return (
                    <div className="p-4 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8] space-y-3">
                      <p className="font-extrabold text-[#3B443B]">
                        المرحلة 2 — مراجعة وختم المشرف (الرفع لمدير السلامة)
                      </p>
                      <input
                        type="text"
                        value={supervisorNoteInput}
                        onChange={(e) => setSupervisorNoteInput(e.target.value)}
                        placeholder="ملاحظة المشرف (إلزامية في حال الإعادة للتعديل)..."
                        className="w-full px-3 py-2 rounded-lg border border-[#D8DFD8] bg-white text-xs text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                      />
                      <OfficialDigitalStampControl
                        user={currentUser}
                        variant="supervisor"
                        value={supervisorStampDraft}
                        onChange={setSupervisorStampDraft}
                        lang={lang}
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleSupervisorConfirm}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#3B443B] text-xs font-extrabold cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4 text-[#3B443B]" />
                          <span>تأكيد وختم ورفع لمدير السلامة</span>
                        </button>
                        {onSupervisorReturnDailyReport && (
                          <button
                            type="button"
                            onClick={handleSupervisorReturn}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-300 bg-white hover:bg-rose-50 text-rose-700 text-xs font-extrabold cursor-pointer"
                          >
                            <RotateCcw className="w-4 h-4" />
                            <span>إعادة للتعديل</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                }

                return (
                  <div className="p-3.5 rounded-xl bg-white border border-[#D8DFD8] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="space-y-0.5">
                      <p className="font-extrabold text-[#3B443B] text-xs">
                        المرحلة 2 — مراجعة المشرف
                      </p>
                      {supervisorReviewed && viewingReport.supervisorReviewNotes && (
                        <p className="text-[11px] text-[#525E54]">
                          {viewingReport.supervisorReviewNotes}
                        </p>
                      )}
                    </div>
                    {supervisorReviewed ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#EEFBF2] border border-[#4ADE80] text-[#3B443B] text-[11px] font-extrabold shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                        <span>{`تمت المراجعة من المشرف: ${reviewerName}`}</span>
                      </span>
                    ) : viewingStage === 'approved' ||
                      isLockedViewing ||
                      Boolean(viewingReport.managerApprovedAt) ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#EEFBF2] border border-[#4ADE80]/60 text-[#1F4D2F] text-[11px] font-extrabold shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                        <span>معتمد نهائياً من مدير السلامة</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#F4F6F4] border border-[#D8DFD8] text-[#3B443B] text-[11px] font-extrabold shrink-0">
                        <Clock className="w-3.5 h-3.5 text-[#3B443B] shrink-0" />
                        <span>
                          {isManager
                            ? 'بانتظار مراجعة المشرف — متاح للاعتماد المباشر'
                            : 'بانتظار مراجعة المشرف'}
                        </span>
                      </span>
                    )}
                  </div>
                );
              })()}

              {/* Post-Approval Read-Only Lock Banner inside Daily Report Preview */}
              {isRecordLockedAfterApproval(viewingReport) && (
                <div
                  className={`p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs ${
                    canUnlockReports
                      ? 'bg-[#3B443B] text-white border-[#2F372F]'
                      : 'bg-[#FEE2E2] text-[#991B1B] border-[#FCA5A5]'
                  }`}
                >
                  <div className="flex items-center gap-2 font-extrabold">
                    <Lock
                      className={`w-4 h-4 shrink-0 ${
                        canUnlockReports ? 'text-[#4ADE80]' : 'text-[#991B1B]'
                      }`}
                    />
                    <span>
                      تم الاعتماد النهائي من مدير السلامة — التقرير مقفل للقراءة فقط
                    </span>
                  </div>
                  {canUnlockReports && onUnlockDailyReport && (
                    <button
                      type="button"
                      onClick={() => onUnlockDailyReport(viewingReport.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#4ADE80] hover:bg-[#3FCF74] text-[#3B443B] font-black transition cursor-pointer shrink-0"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      <span>فتح قفل التقرير للتعديل</span>
                    </button>
                  )}
                </div>
              )}

              {/* Stage 3: Safety Manager Final Approval & Executive Electronic Seal Box */}
              {!isRecordLockedAfterApproval(viewingReport) &&
                (getDailyReportEffectiveStage(viewingReport) === 'pending_manager' ||
                  getDailyReportEffectiveStage(viewingReport) ===
                    'pending_supervisor') &&
                (isManager && onApproveDailyReport ? (
                  <div className="p-4 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8] space-y-3">
                    <p className="font-extrabold text-[#3B443B]">
                      المرحلة 3 — الاعتماد النهائي والختم الإلكتروني لمدير السلامة
                    </p>
                    <input
                      type="text"
                      value={managerNotesInput}
                      onChange={(e) => setManagerNotesInput(e.target.value)}
                      placeholder="ملاحظات أو توجيهات مدير السلامة (اختياري)..."
                      className="w-full px-3 py-2 rounded-lg border border-[#D8DFD8] bg-white text-xs text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                    />
                    <OfficialDigitalStampControl
                      user={currentUser}
                      variant="executive"
                      value={managerStampDraft}
                      onChange={setManagerStampDraft}
                      lang={lang}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleManagerApprove}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#3B443B] text-xs font-black cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4 text-[#3B443B]" />
                        <span>اعتماد التقرير اليومي بالختم الرسمي</span>
                      </button>
                      {onSupervisorReturnDailyReport && (
                        <button
                          type="button"
                          onClick={() => {
                            const note = managerNotesInput.trim();
                            if (!note) {
                              onToast?.(
                                'يرجى كتابة سبب الإعادة في حقل الملاحظات أولاً.',
                                'warning'
                              );
                              return;
                            }
                            onSupervisorReturnDailyReport(viewingReport.id, note);
                            setManagerNotesInput('');
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-300 bg-white hover:bg-rose-50 text-rose-700 text-xs font-extrabold cursor-pointer"
                        >
                          <RotateCcw className="w-4 h-4" />
                          <span>إعادة للتعديل</span>
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2 font-extrabold text-[#3B443B] text-xs">
                      <Lock className="w-4 h-4 text-[#3B443B] shrink-0" />
                      <span>
                        المرحلة 3 — الاعتماد النهائي والختم الإلكتروني لمدير السلامة
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white border border-[#D8DFD8] text-[#3B443B] text-[11px] font-bold shrink-0">
                      مقفل — بانتظار اعتماد مدير السلامة
                    </span>
                  </div>
                ))}
            </div>

            <div className="px-5 sm:px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleShareWhatsApp(viewingReport)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#3B443B] text-xs font-extrabold cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>مشاركة عبر واتساب</span>
                </button>
                {onPrintDailyReport && (
                  <button
                    type="button"
                    onClick={() => onPrintDailyReport(viewingReport)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-white text-xs font-extrabold cursor-pointer"
                  >
                    <Printer className="w-4 h-4 text-[#4ADE80]" />
                    <span>حفظ وتصدير التقرير</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setViewingReport(null)}
                className="px-4 py-2 rounded-xl bg-white hover:bg-[#F4F6F4] border border-[#D8DFD8] text-[#3B443B] text-xs font-extrabold cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Pullman Official PNG Card + WhatsApp Share Modal */}
      {sharingReport && (
        <UnifiedPngShareModal
          open={Boolean(sharingReport)}
          lang={lang}
          refId={sharingReport.id}
          titleAr="مشاركة التقرير اليومي للسلامة"
          titleEn="Share Daily HSE Report"
          filenamePrefix="pullman-daily-report"
          initialText={buildDailyReportWhatsAppText(sharingReport, lang)}
          generateCardBlob={generateDailyCard}
          onClose={() => setSharingReport(null)}
          onToast={onToast}
        />
      )}
    </div>
  );
}
