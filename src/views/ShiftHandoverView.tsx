import {
  Activity,
  ArrowLeftRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  Eye,
  FileCheck2,
  HardHat,
  Lock,
  MessageCircle,
  Plus,
  Printer,
  Radio,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  UserCheck,
  Users,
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
import { MonthScopeToggle } from '../components/MonthScopeToggle';
import {
  OfficialPullmanReportCard,
  buildShiftHandoverOfficialCard,
} from '../components/OfficialPullmanReportCard';
import { SuperAdminRecordActions } from '../components/SuperAdminRecordActions';
import { UnifiedPngShareModal } from '../components/UnifiedPngShareModal';
import { getLocalizedUserName, getShiftLabel } from '../i18n';
import type {
  ActiveWorkRecord,
  EquipmentCustodyStatus,
  FloorRoomMapDoc,
  HseReport,
  HseTask,
  Language,
  MedicalCase,
  ShiftAttendanceRecord,
  ShiftHandoverRecord,
  ShiftType,
  UserAccount,
} from '../types';
import {
  ACTIVE_WORK_STATUS_META,
  formatActiveWorkLocation,
  toActiveWorkHandoverSnapshot,
} from '../utils/activeWorksConfig';
import { loadAllRoomMapChecksFromFirestore } from '../services/firestoreSync';
import {
  getCurrentRiyadhMonthKey,
  matchesShiftHandoverMonthScope,
  type MonthScopeMode,
} from '../utils/monthScope';
import {
  buildShiftTeamKey,
  canAccessHandoverRecord,
  canConfirmHandoverReceipt,
  canShareHandoverWhatsApp,
  getNextShiftType,
  getOperationalStaffUsers,
  getReceivingShiftDate,
  isHandoverOutgoingTeamMember,
  isHandoverReceiver,
  isHandoverSender,
  isSystemAdmin,
} from '../utils/permissions';
import {
  getDeduplicatedShiftEntries,
  isOnDutyAttendanceEntry,
} from '../utils/attendanceHelpers';
import { generateShiftHandoverCardBlob } from '../utils/pullmanCardEngine';
import {
  computeShiftHandoverStatsFromAppState,
  mergeGeneralNotesWithAutoFollowUps,
  mergeHandledEventsWithAutoSummary,
} from '../utils/shiftHandoverAutoStats';
import {
  buildShiftHandoverWhatsAppText,
  getEquipmentCustodyLabel,
} from '../utils/whatsappTemplates';
import {
  detectActiveShift,
  formatMakkahTimestamp,
  getMakkahCurrentHHMM,
  getOperationalShiftDate,
} from '../utils/makkahTime';
import { triggerBlobDownload } from '../utils/reportExport';

interface ShiftHandoverViewProps {
  lang: Language;
  currentUser: UserAccount;
  users: UserAccount[];
  handovers: ShiftHandoverRecord[];
  shiftAttendances: ShiftAttendanceRecord[];
  medicalCases: MedicalCase[];
  reports: HseReport[];
  tasks?: HseTask[];
  openActiveWorks?: ActiveWorkRecord[];
  onOpenActiveWorks?: () => void;
  onCreateHandover: (record: ShiftHandoverRecord) => void;
  onConfirmHandover: (handoverId: string, receiverSignature?: string) => void;
  onPrintHandover?: (record: ShiftHandoverRecord) => void;
  onToast?: (
    message: string,
    variant: 'success' | 'info' | 'warning' | 'danger'
  ) => void;
  canManageRecords?: boolean;
  onAdminEditHandover?: (record: ShiftHandoverRecord) => void;
  onAdminDeleteHandover?: (record: ShiftHandoverRecord) => void;
}

const CUSTODY_OPTIONS: Array<{
  value: EquipmentCustodyStatus;
  labelAr: string;
  labelEn: string;
  activeClass: string;
}> = [
  {
    value: 'operational',
    labelAr: 'سليم (تم التسليم)',
    labelEn: 'Operational',
    activeClass: 'bg-[#EEFBF2] text-[#1B241D] border-[#4ADE80]',
  },
  {
    value: 'issue',
    labelAr: 'يوجد ملاحظة / عطل',
    labelEn: 'Issue / Defect',
    activeClass: 'bg-[#EEF2EE] text-[#3B443B] border-[#3B443B]',
  },
  {
    value: 'missing',
    labelAr: 'غير متوفر / مفقود',
    labelEn: 'Missing / N/A',
    activeClass: 'bg-rose-50 text-rose-800 border-rose-400',
  },
];

function getCustodyBadgeClass(status: EquipmentCustodyStatus): string {
  if (status === 'operational') {
    return 'bg-[#EEFBF2] text-[#1B241D] border-[#4ADE80]/80';
  }
  if (status === 'issue') {
    return 'bg-[#EEF2EE] text-[#3B443B] border-[#D8DFD8]';
  }
  return 'bg-rose-50 text-rose-800 border-rose-300';
}

function getCurrentShiftGuess(): ShiftType {
  return detectActiveShift();
}

function getCurrentTimeHHMM(): string {
  return getMakkahCurrentHHMM();
}

function getLocalTodayYYYYMMDD(): string {
  return getOperationalShiftDate();
}

function toWesternDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

function formatArabicOnlyName(
  rawName: string | undefined,
  usersList: UserAccount[],
  userId?: string,
  loginId?: string
): string {
  const matched = usersList.find(
    (u) =>
      (userId && u.id === userId) ||
      (loginId &&
        u.loginId.trim().toLowerCase() === loginId.trim().toLowerCase())
  );
  const candidate = matched ? getLocalizedUserName(matched, 'ar') : rawName;
  const clean = String(candidate ?? '').trim();
  if (!clean) return 'موظف السلامة';
  const pipeParts = clean
    .split(/[|/]/)
    .map((p) => p.trim())
    .filter(Boolean);
  const arabicPart = pipeParts.find((p) => /[\u0600-\u06FF]/.test(p));
  if (arabicPart) {
    return (
      arabicPart.replace(/\s*\([A-Za-z0-9\s._-]+\)\s*/g, '').trim() ||
      arabicPart
    );
  }
  const stripped = clean
    .replace(/[A-Za-z]+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return stripped || clean;
}

function formatHandoverDateDisplay(dateStr: string): string {
  const clean = toWesternDigits(String(dateStr ?? '').trim());
  const match = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    return `${match[3]}-${match[2]}-${match[1]}`;
  }
  return clean;
}

function getCombinedCustodyMeta(rec: ShiftHandoverRecord): {
  label: string;
  badgeClass: string;
} {
  if (
    rec.departmentMobileStatus === 'missing' ||
    rec.radioDeviceStatus === 'missing'
  ) {
    return {
      label: 'العهدة: ناقصة',
      badgeClass: 'bg-rose-50 text-rose-800 border-rose-300',
    };
  }
  if (
    rec.departmentMobileStatus === 'issue' ||
    rec.radioDeviceStatus === 'issue'
  ) {
    return {
      label: 'العهدة: يوجد ملاحظة',
      badgeClass: 'bg-[#EEF2EE] text-[#3B443B] border-[#C8D2C9]',
    };
  }
  return {
    label: 'العهدة: سليمة',
    badgeClass: 'bg-[#EEFBF2] text-[#1B241D] border-[#4ADE80]/80',
  };
}

export function ShiftHandoverView({
  lang,
  currentUser,
  users,
  handovers,
  shiftAttendances,
  medicalCases,
  reports,
  tasks = [],
  openActiveWorks = [],
  onOpenActiveWorks,
  onCreateHandover,
  onConfirmHandover,
  onPrintHandover,
  onToast,
  canManageRecords = false,
  onAdminEditHandover,
  onAdminDeleteHandover,
}: ShiftHandoverViewProps) {
  const isAr = lang === 'ar';

  // Operational staff eligible as Designated Receiver (NEVER includes Support 0000 or self)
  const receiverCandidates = useMemo(() => {
    return getOperationalStaffUsers(users).filter(
      (u) =>
        u.id !== currentUser.id &&
        u.loginId.trim().toLowerCase() !==
          currentUser.loginId.trim().toLowerCase()
    );
  }, [users, currentUser]);

  const [monthScope, setMonthScope] = useState<MonthScopeMode>('current_month');
  const currentRiyadhMonth = getCurrentRiyadhMonthKey();

  // Shift/Team-linked visibility for staff (sender, receiver, and outgoing/receiving shift roster); System Admins manage all records
  const allAccessibleHandovers = useMemo(() => {
    return handovers
      .filter(
        (h) =>
          canManageRecords ||
          isSystemAdmin(currentUser) ||
          canAccessHandoverRecord(h, currentUser, shiftAttendances)
      )
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [handovers, currentUser, canManageRecords, shiftAttendances]);

  const currentMonthHandoversCount = useMemo(
    () =>
      allAccessibleHandovers.filter((h) =>
        matchesShiftHandoverMonthScope(h, 'current_month', currentRiyadhMonth)
      ).length,
    [allAccessibleHandovers, currentRiyadhMonth]
  );

  const myVisibleHandovers = useMemo(
    () =>
      allAccessibleHandovers.filter((h) =>
        matchesShiftHandoverMonthScope(h, monthScope, currentRiyadhMonth)
      ),
    [allAccessibleHandovers, monthScope, currentRiyadhMonth]
  );

  const pendingIncoming = useMemo(
    () =>
      myVisibleHandovers.filter((h) =>
        canConfirmHandoverReceipt(h, currentUser, shiftAttendances)
      ),
    [myVisibleHandovers, currentUser, shiftAttendances]
  );

  const sentByMe = useMemo(
    () =>
      myVisibleHandovers.filter((h) =>
        isHandoverOutgoingTeamMember(h, currentUser, shiftAttendances)
      ),
    [myVisibleHandovers, currentUser, shiftAttendances]
  );

  const confirmedList = useMemo(
    () => myVisibleHandovers.filter((h) => h.status === 'confirmed'),
    [myVisibleHandovers]
  );

  const [activeTab, setActiveTab] = useState<
    'all' | 'incoming' | 'sent' | 'confirmed'
  >('all');
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Create Handover Form State
  const [shift, setShift] = useState<ShiftType>(getCurrentShiftGuess);
  const [date, setDate] = useState(getLocalTodayYYYYMMDD);
  const [time, setTime] = useState(getCurrentTimeHHMM);
  const [receiverUserId, setReceiverUserId] = useState<string>('');
  const [departmentMobileStatus, setDepartmentMobileStatus] =
    useState<EquipmentCustodyStatus>('operational');
  const [departmentMobileNote, setDepartmentMobileNote] = useState('');
  const [radioDeviceStatus, setRadioDeviceStatus] =
    useState<EquipmentCustodyStatus>('operational');
  const [radioDeviceNote, setRadioDeviceNote] = useState('');
  const [otherEquipmentNotes, setOtherEquipmentNotes] = useState('');
  const [medicalCasesCount, setMedicalCasesCount] = useState<number>(0);
  const [medicalCasesSummary, setMedicalCasesSummary] = useState('');
  const [handledEvents, setHandledEvents] = useState('');
  const [generalNotes, setGeneralNotes] = useState('');
  const [roomMapChecks, setRoomMapChecks] = useState<
    Record<string, FloorRoomMapDoc>
  >({});

  const refreshRoomMapChecks = useCallback(async (forceRefresh = true) => {
    try {
      const res = await loadAllRoomMapChecksFromFirestore({ forceRefresh });
      if (res?.docs) {
        setRoomMapChecks(res.docs);
      }
    } catch {
      // Fallback silently to cached/empty map checks
    }
  }, []);

  // Load fresh evacuation map checks when Shift Handover view or create form opens
  useEffect(() => {
    let active = true;
    loadAllRoomMapChecksFromFirestore({ forceRefresh: true })
      .then((res) => {
        if (active && res?.docs) {
          setRoomMapChecks(res.docs);
        }
      })
      .catch(() => {
        // Fallback silently to cached/empty map checks
      });
    return () => {
      active = false;
    };
  }, [showCreateForm]);

  // Auto-computed Shift Handover Statistics strictly by (operationalDate, shiftType) shift window:
  // Attendance + Medical Cases + Field Rounds/Reports + Tasks + Evacuation Map Checks + Hotel-Wide Ongoing Work
  const autoStats = useMemo(
    () =>
      computeShiftHandoverStatsFromAppState({
        date,
        shiftType: shift,
        shiftAttendances,
        medicalCases,
        reports,
        tasks,
        roomMapChecks,
        users,
      }),
    [
      date,
      shift,
      shiftAttendances,
      medicalCases,
      reports,
      tasks,
      roomMapChecks,
      users,
    ]
  );

  const lastAutoSummaryRef = useRef<string>('');
  const lastAutoFollowUpNotesRef = useRef<string>('');
  const autoStatsSignature = `${date}|${shift}|${autoStats.presentStaffCount}|${autoStats.autoPresentStaffCount}|${autoStats.manualPresentStaffCount}|${autoStats.medicalCasesCount}|${autoStats.medicalCasesSummaryText}|${autoStats.completedInspectionsCount}|${autoStats.approvedInspectionsCount}|${autoStats.pendingInspectionsCount}|${autoStats.completedReportsCount}|${autoStats.approvedReportsCount}|${autoStats.pendingReportsCount}|${autoStats.completedTasksCount}|${autoStats.approvedTasksCount}|${autoStats.pendingTasksCount}|${autoStats.completedMapChecksCount}|${autoStats.approvedMapChecksCount}|${autoStats.pendingMapChecksCount}|${autoStats.completedMapRoomsCount}|${autoStats.approvedTotalCount}|${autoStats.pendingApprovalTotalCount}|${autoStats.netShiftTasksCount}|${autoStats.shiftComplianceRate}|${autoStats.ongoingWorkCount}|${autoStats.followUpNotesText}`;

  const applyAutoStatsToForm = useCallback(
    (forceReplaceHandledEvents = false) => {
      setMedicalCasesCount(autoStats.medicalCasesCount);
      setMedicalCasesSummary(autoStats.medicalCasesSummaryText);
      setHandledEvents((prev) =>
        forceReplaceHandledEvents
          ? autoStats.handledEventsSummaryText
          : mergeHandledEventsWithAutoSummary(
              prev,
              autoStats.handledEventsSummaryText,
              lastAutoSummaryRef.current
            )
      );
      lastAutoSummaryRef.current = autoStats.handledEventsSummaryText;

      setGeneralNotes((prev) =>
        mergeGeneralNotesWithAutoFollowUps(
          prev,
          autoStats.followUpNotesText,
          lastAutoFollowUpNotesRef.current,
          forceReplaceHandledEvents
        )
      );
      lastAutoFollowUpNotesRef.current = autoStats.followUpNotesText;
    },
    [autoStats]
  );

  // Automatically compute & populate fields on open and whenever Date, Shift, or source stats/reports change
  useEffect(() => {
    applyAutoStatsToForm(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStatsSignature, showCreateForm]);

  // Share PNG Modal state (ONLY opens for confirmed handovers)
  const [sharingHandover, setSharingHandover] =
    useState<ShiftHandoverRecord | null>(null);

  // Expandable Details & WhatsApp Card Modal state
  const [selectedHandoverId, setSelectedHandoverId] = useState<string | null>(
    null
  );
  const selectedHandover = useMemo(
    () =>
      selectedHandoverId
        ? (myVisibleHandovers.find((h) => h.id === selectedHandoverId) ?? null)
        : null,
    [myVisibleHandovers, selectedHandoverId]
  );

  // Live Official WhatsApp Card preview inside the Details Modal (confirmed records only)
  const [detailsCardUrl, setDetailsCardUrl] = useState<string | null>(null);
  const [detailsCardBlob, setDetailsCardBlob] = useState<Blob | null>(null);
  const [loadingDetailsCard, setLoadingDetailsCard] = useState(false);
  const [copiedWhatsAppInDetails, setCopiedWhatsAppInDetails] = useState(false);

  const selectedIsConfirmed = selectedHandover
    ? canShareHandoverWhatsApp(selectedHandover)
    : false;

  useEffect(() => {
    if (!selectedHandover || !selectedIsConfirmed) {
      setDetailsCardUrl(null);
      setDetailsCardBlob(null);
      setLoadingDetailsCard(false);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setLoadingDetailsCard(true);
    setCopiedWhatsAppInDetails(false);

    generateShiftHandoverCardBlob(selectedHandover, lang)
      .then((blob) => {
        if (cancelled) return;
        setDetailsCardBlob(blob);
        objectUrl = URL.createObjectURL(blob);
        setDetailsCardUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) {
          setDetailsCardBlob(null);
          setDetailsCardUrl(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDetailsCard(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [selectedHandover, selectedIsConfirmed, lang]);

  useEffect(() => {
    if (!selectedHandoverId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedHandoverId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedHandoverId]);

  const generateShareBlob = useCallback(() => {
    if (!sharingHandover) {
      return Promise.reject(new Error('No confirmed handover selected'));
    }
    return generateShiftHandoverCardBlob(sharingHandover, lang);
  }, [sharingHandover, lang]);

  const displayedHandovers = useMemo(() => {
    if (activeTab === 'incoming') return pendingIncoming;
    if (activeTab === 'sent') return sentByMe;
    if (activeTab === 'confirmed') return confirmedList;
    return myVisibleHandovers;
  }, [activeTab, pendingIncoming, sentByMe, confirmedList, myVisibleHandovers]);

  const resetForm = () => {
    const nextShift = getCurrentShiftGuess();
    const nextDate = getLocalTodayYYYYMMDD();
    const nextStats = computeShiftHandoverStatsFromAppState({
      date: nextDate,
      shiftType: nextShift,
      shiftAttendances,
      medicalCases,
      reports,
      tasks,
      roomMapChecks,
      users,
    });
    setShift(nextShift);
    setDate(nextDate);
    setTime(getCurrentTimeHHMM());
    setReceiverUserId('');
    setDepartmentMobileStatus('operational');
    setDepartmentMobileNote('');
    setRadioDeviceStatus('operational');
    setRadioDeviceNote('');
    setOtherEquipmentNotes('');
    setMedicalCasesCount(nextStats.medicalCasesCount);
    setMedicalCasesSummary(nextStats.medicalCasesSummaryText);
    setHandledEvents(nextStats.handledEventsSummaryText);
    lastAutoSummaryRef.current = nextStats.handledEventsSummaryText;
    setGeneralNotes(nextStats.followUpNotesText);
    lastAutoFollowUpNotesRef.current = nextStats.followUpNotesText;
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const targetReceiver = receiverCandidates.find(
      (u) => u.id === receiverUserId || u.loginId === receiverUserId
    );
    if (!targetReceiver) {
      onToast?.(
        isAr
          ? 'يرجى اختيار الموظف المُستلِم للعهدة والوردية أولاً.'
          : 'Please select the Designated Receiver first.',
        'warning'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const shiftCode = shift === 'morning' ? 'M' : shift === 'evening' ? 'E' : 'N';
    const compactDate = date.replace(/-/g, '');
    const seq = String(Math.floor(10 + Math.random() * 89));
    const shiftKey = buildShiftTeamKey(date, shift);
    const outgoingEntries = getDeduplicatedShiftEntries(
      shiftAttendances,
      date,
      shift
    ).filter((ent) => isOnDutyAttendanceEntry(ent));
    const shiftRosterIds = Array.from(
      new Set(
        [
          currentUser.id,
          currentUser.loginId,
          ...outgoingEntries.flatMap((ent) => [ent.userId, ent.loginId]),
        ]
          .map((v) => String(v || '').trim())
          .filter(Boolean)
      )
    );
    const receivingShift = getNextShiftType(shift);
    const receivingShiftDate = getReceivingShiftDate(date, shift);
    const receivingEntries = getDeduplicatedShiftEntries(
      shiftAttendances,
      receivingShiftDate,
      receivingShift
    ).filter((ent) => isOnDutyAttendanceEntry(ent));
    const receivingShiftRosterIds = Array.from(
      new Set(
        [
          targetReceiver.id,
          targetReceiver.loginId,
          ...receivingEntries.flatMap((ent) => [ent.userId, ent.loginId]),
        ]
          .map((v) => String(v || '').trim())
          .filter(Boolean)
      )
    );
    const record: ShiftHandoverRecord = {
      id: `HND-${compactDate}-${shiftCode}${seq}`,
      date,
      time: time || getCurrentTimeHHMM(),
      shift,
      shiftKey,
      shiftRosterIds,
      receivingShift,
      receivingShiftDate,
      receivingShiftRosterIds,
      senderId: currentUser.loginId,
      senderUserId: currentUser.id,
      senderName: currentUser.name,
      receiverId: targetReceiver.loginId,
      receiverUserId: targetReceiver.id,
      receiverName: targetReceiver.name,
      departmentMobileStatus,
      departmentMobileNote: departmentMobileNote.trim(),
      radioDeviceStatus,
      radioDeviceNote: radioDeviceNote.trim(),
      otherEquipmentNotes: otherEquipmentNotes.trim(),
      medicalCasesCount: Math.max(0, Number(medicalCasesCount) || 0),
      medicalCasesSummary: medicalCasesSummary.trim(),
      handledEvents: handledEvents.trim(),
      generalNotes: generalNotes.trim(),
      presentStaffCount: autoStats.presentStaffCount,
      autoPresentStaffCount: autoStats.autoPresentStaffCount,
      manualPresentStaffCount: autoStats.manualPresentStaffCount,
      completedInspectionsCount: autoStats.completedInspectionsCount,
      completedTasksCount: autoStats.completedTasksCount,
      completedMapChecksCount: autoStats.completedMapChecksCount,
      netShiftTasksCount: autoStats.netShiftTasksCount,
      approvedShiftTasksCount: autoStats.approvedTotalCount,
      pendingApprovalShiftTasksCount: autoStats.pendingApprovalTotalCount,
      pendingApprovalSummary: autoStats.pendingApprovalSummaryText || undefined,
      shiftComplianceRate: autoStats.shiftComplianceRate,
      hotelOngoingWorkSummary: autoStats.ongoingWorkSummaryText || undefined,
      openActiveWorks:
        openActiveWorks.length > 0
          ? openActiveWorks.map(toActiveWorkHandoverSnapshot)
          : undefined,
      senderSignedAt: nowIso,
      status: 'pending_receiver',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    onCreateHandover(record);
    resetForm();
    setShowCreateForm(false);
    setActiveTab('sent');
  };

  return (
    <div className="space-y-6">
      {/* Shift Alert Banner for Open Active Works */}
      {openActiveWorks.length > 0 && (
        <div
          role="status"
          className="rounded-2xl bg-[#EEFBF2] border border-[#86EFAC] px-4 py-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 shadow-xs"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#15803D] text-white flex items-center justify-center shrink-0">
              <HardHat className="w-5 h-5" />
            </div>
            <p className="text-xs sm:text-sm font-extrabold text-[#1B241D] leading-snug">
              تنبيه للوردية القادمة: يوجد ({openActiveWorks.length}) عمل قائم تحت المتابعة
            </p>
          </div>
          {onOpenActiveWorks && (
            <button
              type="button"
              onClick={onOpenActiveWorks}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#47524A] hover:bg-[#364038] text-white text-xs font-extrabold transition cursor-pointer shrink-0"
            >
              <span>فتح الأعمال الجارية</span>
            </button>
          )}
        </div>
      )}

      {/* Header Banner — Pullman Olive-Charcoal (#3B443B) + Electric Mint (#4ADE80) */}
      <div className="navy-surface rounded-2xl p-6 text-white shadow-sm border-b-4 border-[#4ADE80]">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-extrabold text-[#4ADE80]">
              <ArrowLeftRight className="w-4 h-4" />
              <span>
                {isAr
                  ? 'مسار ثنائي مباشر (المُسلِّم ⇄ المُستلِم المحدد فقط)'
                  : 'Strictly Two-Party Workflow (Sender ⇄ Designated Receiver Only)'}
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white">
              {isAr ? 'تسليم العهدة والوردية' : 'Shift & Equipment Handover'}
            </h2>
            <p className="text-xs sm:text-sm text-[#DCE5DD] max-w-2xl leading-relaxed">
              {isAr
                ? 'تظهر تقارير التسليم حصرياً بين الموظف المُسلِّم والموظف المُستلِم المحدد دون الحاجة لاعتماد مدير السلامة. تفتح مشاركة بطاقة واتساب الرسمية فور تأكيد المُستلِم للاستلام.'
                : 'Handover reports are strictly visible and actionable ONLY between the Outgoing Sender and Designated Incoming Receiver (no Safety Manager step). Official Pullman PNG WhatsApp sharing unlocks immediately upon receiver confirmation.'}
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowCreateForm((v) => {
                if (!v) {
                  setTime(getCurrentTimeHHMM());
                }
                return !v;
              });
            }}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1B241D] font-extrabold text-xs sm:text-sm shadow-sm transition cursor-pointer shrink-0"
          >
            {showCreateForm ? (
              <>
                <X className="w-4 h-4" />
                <span>{isAr ? 'إغلاق النموذج' : 'Close Form'}</span>
              </>
            ) : (
              <>
                <Plus className="w-4 h-4" />
                <span>
                  {isAr
                    ? 'إنشاء تقرير تسليم عهدة جديد'
                    : 'New Shift Handover Report'}
                </span>
              </>
            )}
          </button>
        </div>

        {/* Summary KPI Strip */}
        <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setActiveTab('incoming')}
            className={`text-start p-3.5 rounded-xl border transition cursor-pointer ${
              activeTab === 'incoming'
                ? 'bg-[#4ADE80]/20 border-[#4ADE80]'
                : 'bg-white/6 border-white/12 hover:bg-white/10'
            }`}
          >
            <p className="text-[11px] font-bold text-[#DCE5DD]">
              {isAr ? 'بانتظار تأكيد استلامي' : 'Awaiting My Receipt'}
            </p>
            <p className="text-2xl font-extrabold text-[#4ADE80] font-mono-tabular mt-1">
              {pendingIncoming.length}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('sent')}
            className={`text-start p-3.5 rounded-xl border transition cursor-pointer ${
              activeTab === 'sent'
                ? 'bg-[#4ADE80]/20 border-[#4ADE80]'
                : 'bg-white/6 border-white/12 hover:bg-white/10'
            }`}
          >
            <p className="text-[11px] font-bold text-[#DCE5DD]">
              {isAr ? 'تسليماتي الصادرة' : 'Sent By Me'}
            </p>
            <p className="text-2xl font-extrabold text-white font-mono-tabular mt-1">
              {sentByMe.length}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('confirmed')}
            className={`text-start p-3.5 rounded-xl border transition cursor-pointer ${
              activeTab === 'confirmed'
                ? 'bg-[#4ADE80]/20 border-[#4ADE80]'
                : 'bg-white/6 border-white/12 hover:bg-white/10'
            }`}
          >
            <p className="text-[11px] font-bold text-[#DCE5DD]">
              {isAr ? 'المؤكدة والجاهزة للمشاركة' : 'Confirmed & Shareable'}
            </p>
            <p className="text-2xl font-extrabold text-white font-mono-tabular mt-1">
              {confirmedList.length}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('all')}
            className={`text-start p-3.5 rounded-xl border transition cursor-pointer ${
              activeTab === 'all'
                ? 'bg-[#4ADE80]/20 border-[#4ADE80]'
                : 'bg-white/6 border-white/12 hover:bg-white/10'
            }`}
          >
            <p className="text-[11px] font-bold text-[#DCE5DD]">
              {isAr ? 'كافة تسليماتي الثنائية' : 'All My Handovers'}
            </p>
            <p className="text-2xl font-extrabold text-white font-mono-tabular mt-1">
              {myVisibleHandovers.length}
            </p>
          </button>
        </div>
      </div>

      {/* Create New Two-Party Handover Form */}
      {showCreateForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-2xl border border-[#D5DDD6] shadow-sm overflow-hidden"
        >
          <div className="px-6 py-4 bg-[#E6ECE7] border-b border-[#D5DDD6] flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <FileCheck2 className="w-5 h-5 text-[#2D6A42]" />
              <h3 className="text-base font-extrabold text-[#242B25]">
                {isAr
                  ? 'نموذج تسليم العهدة والوردية (ثنائي الأطراف)'
                  : 'New Two-Party Shift & Equipment Handover'}
              </h3>
            </div>
            <span className="text-[11px] font-bold text-[#2D6A42] bg-[#EEFBF2] border border-[#4ADE80] px-2.5 py-1 rounded-lg">
              {isAr ? 'المُسلِّم: ' : 'Sender: '}
              {getLocalizedUserName(currentUser, lang)} ({currentUser.loginId})
            </span>
          </div>

          <div className="p-6 space-y-6">
            {/* Section 1: Shift & Parties — Two Balanced 2-Column Rows */}
            <div className="space-y-4">
              {/* Row 1: Shift + Designated Receiver */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                    {isAr ? 'الوردية (الشفت)' : 'Shift'}
                  </label>
                  <div className="relative">
                    <select
                      value={shift}
                      onChange={(e) => setShift(e.target.value as ShiftType)}
                      className="w-full bg-white border border-gray-200 rounded-xl h-12 ps-4 pe-10 text-sm font-bold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#4ADE80] hover:border-[#3B443B]/35 transition appearance-none cursor-pointer"
                    >
                      <option value="morning">
                        الوردية الصباحية (07:00 - 15:00)
                      </option>
                      <option value="evening">
                        الوردية المسائية (15:00 - 23:00)
                      </option>
                      <option value="night">
                        الوردية الليلية (23:00 - 07:00)
                      </option>
                    </select>
                    <ChevronDown className="w-4 h-4 text-[#3B443B]/70 pointer-events-none absolute top-1/2 -translate-y-1/2 end-3.5" />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                    {isAr ? 'الموظف المستلم المحدد *' : 'Designated Receiver *'}
                  </label>
                  <div className="relative">
                    <select
                      required
                      value={receiverUserId}
                      onChange={(e) => setReceiverUserId(e.target.value)}
                      className="w-full bg-white border border-gray-200 rounded-xl h-12 ps-4 pe-10 text-sm font-bold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#4ADE80] hover:border-[#3B443B]/35 transition appearance-none cursor-pointer"
                    >
                      <option value="">
                        {isAr ? '— اختر الموظف المستلم —' : '— Select Receiver —'}
                      </option>
                      {receiverCandidates.map((u) => (
                        <option key={u.id} value={u.id}>
                          {getLocalizedUserName(u, lang)} ({u.loginId})
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-[#3B443B]/70 pointer-events-none absolute top-1/2 -translate-y-1/2 end-3.5" />
                  </div>
                </div>
              </div>

              {/* Row 2: Handover Date + Handover Time (24h Makkah Asia/Riyadh, Western Digits) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                    {isAr ? 'تاريخ التسليم' : 'Handover Date'}
                  </label>
                  <div className="relative w-full bg-white border border-gray-200 rounded-xl h-12 px-4 flex items-center justify-between focus-within:ring-2 focus-within:ring-[#4ADE80] focus-within:border-[#4ADE80] hover:border-[#3B443B]/35 transition cursor-pointer">
                    <span
                      dir="ltr"
                      className="text-sm font-extrabold text-[#3B443B] font-mono-tabular tracking-wide select-none"
                    >
                      {toWesternDigits(date || getLocalTodayYYYYMMDD())}
                    </span>
                    <Calendar className="w-5 h-5 text-[#4ADE80] shrink-0 pointer-events-none" />
                    <input
                      type="date"
                      required
                      aria-label={isAr ? 'تاريخ التسليم' : 'Handover Date'}
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      onClick={(e) => {
                        try {
                          e.currentTarget.showPicker?.();
                        } catch {
                          // Fallback to native input activation
                        }
                      }}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                    {isAr ? 'وقت التسليم' : 'Handover Time'}
                  </label>
                  <div className="relative w-full bg-white border border-gray-200 rounded-xl h-12 px-4 flex items-center justify-between focus-within:ring-2 focus-within:ring-[#4ADE80] focus-within:border-[#4ADE80] hover:border-[#3B443B]/35 transition cursor-pointer">
                    <span
                      dir="ltr"
                      className="text-sm font-extrabold text-[#3B443B] font-mono-tabular tracking-wide select-none"
                    >
                      {toWesternDigits(time || getCurrentTimeHHMM())}
                    </span>
                    <Clock className="w-5 h-5 text-[#4ADE80] shrink-0 pointer-events-none" />
                    <input
                      type="time"
                      required
                      aria-label={isAr ? 'وقت التسليم' : 'Handover Time'}
                      value={time}
                      onChange={(e) => setTime(e.target.value)}
                      onClick={(e) => {
                        try {
                          e.currentTarget.showPicker?.();
                        } catch {
                          // Fallback to native input activation
                        }
                      }}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Section 2: Equipment Custody Status */}
            <div className="p-4 rounded-xl bg-[#F4F6F4] border border-[#D5DDD6] space-y-4">
              <h4 className="text-xs font-extrabold text-[#242B25] uppercase tracking-wide">
                {isAr
                  ? 'حالة العهدة والأجهزة (جوال القسم واللاسلكي)'
                  : 'Equipment Custody Status (Department Mobile & Radio)'}
              </h4>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Department Mobile */}
                <div className="p-4 rounded-xl bg-white border border-[#D5DDD6] space-y-3">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-[#242B25]">
                    <Smartphone className="w-4 h-4 text-[#2D6A42]" />
                    <span>{isAr ? 'جوال القسم' : 'Department Mobile'}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {CUSTODY_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setDepartmentMobileStatus(opt.value)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition cursor-pointer ${
                          departmentMobileStatus === opt.value
                            ? opt.activeClass
                            : 'bg-white text-[#525E54] border-[#D5DDD6] hover:bg-[#F4F6F4]'
                        }`}
                      >
                        {isAr ? opt.labelAr : opt.labelEn}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={departmentMobileNote}
                    onChange={(e) => setDepartmentMobileNote(e.target.value)}
                    placeholder={
                      isAr
                        ? 'ملاحظة اختيارية حول جوال القسم (الشاحن / الشريحة...)'
                        : 'Optional mobile note (charger, battery...)'
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[#D5DDD6] text-xs text-[#242B25] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                  />
                </div>

                {/* Radio Device */}
                <div className="p-4 rounded-xl bg-white border border-[#D5DDD6] space-y-3">
                  <div className="flex items-center gap-2 text-sm font-extrabold text-[#242B25]">
                    <Radio className="w-4 h-4 text-[#2D6A42]" />
                    <span>{isAr ? 'جهاز اللاسلكي' : 'Radio Device'}</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {CUSTODY_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setRadioDeviceStatus(opt.value)}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition cursor-pointer ${
                          radioDeviceStatus === opt.value
                            ? opt.activeClass
                            : 'bg-white text-[#525E54] border-[#D5DDD6] hover:bg-[#F4F6F4]'
                        }`}
                      >
                        {isAr ? opt.labelAr : opt.labelEn}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={radioDeviceNote}
                    onChange={(e) => setRadioDeviceNote(e.target.value)}
                    placeholder={
                      isAr
                        ? 'ملاحظة اختيارية حول جهاز اللاسلكي (البطارية / السماعة...)'
                        : 'Optional radio note (battery, earpiece...)'
                    }
                    className="w-full px-3 py-2 rounded-lg border border-[#D5DDD6] text-xs text-[#242B25] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#525E54] mb-1">
                  {isAr
                    ? 'عهدة إضافية (مفاتيح / كشافات / أخرى — اختياري)'
                    : 'Additional Equipment Notes (keys, flashlights — optional)'}
                </label>
                <input
                  type="text"
                  value={otherEquipmentNotes}
                  onChange={(e) => setOtherEquipmentNotes(e.target.value)}
                  placeholder={
                    isAr
                      ? 'مثال: مفاتيح غرف الطوارئ + كشاف التفتيش'
                      : 'e.g., Emergency room keys + inspection torch'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D5DDD6] bg-white text-xs sm:text-sm text-[#242B25] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                />
              </div>
            </div>

            {/* Section 3: Automatic Shift Stats Strip + Editable Cases & Handled Events */}
            <div className="rounded-xl border border-[#4ADE80]/70 bg-[#EEFBF2]/80 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#1B241D]">
                  <Sparkles className="w-4 h-4 text-[#2D6A42]" />
                  <span>
                    {isAr
                      ? `إحصائيات الشفت المحسوبة تلقائياً (${getShiftLabel(lang, shift)} · ${date})`
                      : `Auto-Calculated Shift Stats (${getShiftLabel(lang, shift)} · ${date})`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void refreshRoomMapChecks(true);
                    applyAutoStatsToForm(true);
                    onToast?.(
                      isAr
                        ? autoStats.followUpNotesCount > 0
                          ? `تم تحديث إحصائيات الشفت وإدراج (${autoStats.followUpNotesCount}) متابعة صيانة / ملاحظة مفتوحة تلقائياً.`
                          : 'تم تحديث وتعبئة إحصائيات الشفت تلقائياً.'
                        : 'Auto-calculated shift stats and follow-up notes re-applied.',
                      'info'
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-[#F4F6F4] border border-[#D5DDD6] text-[11px] font-extrabold text-[#242B25] transition cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-[#2D6A42]" />
                  <span>
                    {isAr ? 'تحديث التعبئة التلقائية' : 'Refresh Auto-Fill'}
                  </span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-2.5 rounded-lg bg-white border border-[#D5DDD6]">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#525E54]">
                    <Users className="w-3.5 h-3.5 text-[#2D6A42]" />
                    <span>{isAr ? 'الحاضرون بالوردية' : 'Present Staff'}</span>
                  </div>
                  <p className="text-lg font-extrabold text-[#242B25] font-mono-tabular mt-0.5">
                    {autoStats.presentStaffCount}
                  </p>
                  <p className="text-[10px] font-bold text-[#4B5563] font-mono-tabular mt-0.5">
                    {isAr
                      ? `آلي ${autoStats.autoPresentStaffCount} · يدوي ${autoStats.manualPresentStaffCount}`
                      : `Auto ${autoStats.autoPresentStaffCount} · Manual ${autoStats.manualPresentStaffCount}`}
                  </p>
                </div>

                <div className="p-2.5 rounded-lg bg-white border border-[#D5DDD6]">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#525E54]">
                    <Activity className="w-3.5 h-3.5 text-rose-600" />
                    <span>{isAr ? 'الحالات الإسعافية' : 'Medical Cases'}</span>
                  </div>
                  <p className="text-lg font-extrabold text-[#242B25] font-mono-tabular mt-0.5">
                    {autoStats.medicalCasesCount}
                  </p>
                </div>

                <div className="p-2.5 rounded-lg bg-white border border-[#D5DDD6]">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#525E54]">
                    <ClipboardCheck className="w-3.5 h-3.5 text-[#2D6A42]" />
                    <span>
                      {isAr ? 'صافي مهام الشفت' : 'Net Shift Tasks'}
                    </span>
                  </div>
                  <p className="text-lg font-extrabold text-[#242B25] font-mono-tabular mt-0.5">
                    {autoStats.netShiftTasksCount}
                  </p>
                  <p className="text-[10px] font-bold text-[#4B5563] font-mono-tabular mt-0.5">
                    {isAr
                      ? `جولات ${autoStats.completedInspectionsCount} · بلاغات ${autoStats.completedReportsCount} · مهام ${autoStats.completedTasksCount} · خرائط ${autoStats.completedMapChecksCount}`
                      : `Rnds ${autoStats.completedInspectionsCount} · Rpts ${autoStats.completedReportsCount} · Tsk ${autoStats.completedTasksCount} · Maps ${autoStats.completedMapChecksCount}`}
                  </p>
                  <p className="text-[10px] font-extrabold text-[#2D6A42] font-mono-tabular mt-0.5">
                    {isAr
                      ? `معتمد ${autoStats.approvedTotalCount} · بانتظار الاعتماد ${autoStats.pendingApprovalTotalCount}`
                      : `Approved ${autoStats.approvedTotalCount} · Pending ${autoStats.pendingApprovalTotalCount}`}
                  </p>
                </div>

                <div className="p-2.5 rounded-lg bg-white border border-[#4ADE80]/80">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#2D6A42]">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#2D6A42]" />
                    <span>{isAr ? 'إنجاز وامتثال الشفت' : 'Shift Compliance'}</span>
                  </div>
                  <p className="text-lg font-extrabold text-[#1B241D] font-mono-tabular mt-0.5">
                    {autoStats.shiftComplianceRate}%
                  </p>
                </div>
              </div>

              {!autoStats.isFutureShift && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                  <div className="px-3 py-2 rounded-lg bg-white border border-[#D5DDD6] flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-extrabold text-[#2D6A42]">
                      {isAr
                        ? `المعتمدة (${autoStats.approvedTotalCount}):`
                        : `Approved (${autoStats.approvedTotalCount}):`}
                    </span>
                    <span className="font-bold text-[#1B241D]">
                      {autoStats.approvedSummaryText ||
                        (isAr ? 'لا يوجد' : 'None')}
                    </span>
                  </div>
                  <div className="px-3 py-2 rounded-lg bg-white border border-[#D5DDD6] flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-extrabold text-[#3B443B]">
                      {isAr
                        ? `بانتظار اعتماد المشرف (${autoStats.pendingApprovalTotalCount}):`
                        : `Pending Supervisor Approval (${autoStats.pendingApprovalTotalCount}):`}
                    </span>
                    <span className="font-bold text-[#1B241D]">
                      {autoStats.pendingApprovalSummaryText ||
                        (isAr ? 'لا يوجد' : 'None')}
                    </span>
                  </div>
                </div>
              )}

              {!autoStats.isFutureShift && autoStats.ongoingWorkCount > 0 && (
                <div className="p-3 rounded-lg bg-white border border-[#3B443B]/25 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs font-extrabold text-[#1B241D]">
                    <span>
                      {isAr
                        ? `ملخص الأعمال الجارية وأعمال الصيانة المفتوحة بالفندق (${autoStats.ongoingWorkCount})`
                        : `Hotel-Wide Ongoing Work & Open Maintenance (${autoStats.ongoingWorkCount})`}
                    </span>
                    <span className="text-[10px] font-bold text-[#2D6A42]">
                      {isAr ? 'مُدرج تلقائياً للتسليم' : 'Auto-included in handover'}
                    </span>
                  </div>
                  <ul className="space-y-1 text-[11px] font-semibold text-[#3B443B] leading-relaxed">
                    {autoStats.ongoingWorkLines.slice(0, 5).map((line, idx) => (
                      <li key={idx}>{line}</li>
                    ))}
                    {autoStats.ongoingWorkLines.length > 5 && (
                      <li className="text-[#2D6A42] font-bold">
                        {isAr
                          ? `+ ${autoStats.ongoingWorkLines.length - 5} بنود إضافية مدرجة في الملاحظات أدناه`
                          : `+ ${autoStats.ongoingWorkLines.length - 5} more items included in notes below`}
                      </li>
                    )}
                  </ul>
                </div>
              )}

              {openActiveWorks.length > 0 && (
                <div className="p-3.5 rounded-xl bg-white border border-[#86EFAC] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-extrabold text-[#1B241D]">
                      <HardHat className="w-4 h-4 text-[#15803D] shrink-0" />
                      <span>
                        الأعمال القائمة المسلَّمة للوردية القادمة ({openActiveWorks.length})
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-extrabold text-[#15803D] bg-[#EEFBF2] border border-[#BBF7D0] px-2 py-0.5 rounded-md">
                        مُدرج تلقائياً في تقرير التسليم والبطاقة
                      </span>
                      {onOpenActiveWorks && (
                        <button
                          type="button"
                          onClick={onOpenActiveWorks}
                          className="text-[11px] font-extrabold text-[#47524A] hover:text-[#15803D] underline cursor-pointer"
                        >
                          تحديث القائمة
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {openActiveWorks.map((work) => {
                      const stMeta = ACTIVE_WORK_STATUS_META[work.status];
                      const lastEntry =
                        work.timeline && work.timeline.length > 0
                          ? work.timeline[work.timeline.length - 1]
                          : undefined;
                      return (
                        <div
                          key={work.id}
                          className="p-2.5 rounded-lg bg-[#F4F6F4] border border-[#E2E8E3] flex flex-wrap items-center justify-between gap-2 text-[11px]"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-extrabold ${stMeta.badgeClass}`}
                            >
                              {stMeta.labelAr}
                            </span>
                            <span className="font-extrabold text-[#242B25]">
                              {formatActiveWorkLocation(work.floor, work.zone)}
                            </span>
                            <span className="text-[#47524A] font-bold">
                              — {work.workType} ({work.workDetail})
                            </span>
                          </div>
                          <div className="text-[10px] font-bold text-[#525E54] flex items-center gap-1.5">
                            <span>
                              آخر تحديث:{' '}
                              {lastEntry?.byName ||
                                work.lastUpdatedByName ||
                                work.createdByName}
                            </span>
                            <span dir="ltr" className="font-mono-tabular">
                              (
                              {formatMakkahTimestamp(
                                lastEntry?.at || work.updatedAt || work.createdAt,
                                true
                              )}
                              )
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <p className="text-[11px] font-semibold text-[#2D6A42]">
                {autoStats.isFutureShift
                  ? 'لم تبدأ هذه الوردية بعد بتوقيت مكة المكرمة — جميع الإحصائيات مضبوطة تلقائياً على (0) حتى بدء الوردية.'
                  : 'تمت تعبئة الحقول أدناه تلقائياً وفق النطاق الزمني للوردية (التحضير، الحالات الإسعافية، الجولات، البلاغات، المهام، وفحوصات خرائط الهروب، بالإضافة لملخص الأعمال الجارية والصيانة المفتوحة بكامل الفندق) — يمكنك تعديل أي حقل بحرية قبل الإرسال.'}
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-extrabold text-[#242B25] mb-1.5">
                  {isAr
                    ? 'عدد الحالات التي تم إسعافها'
                    : 'Medical Cases Count'}
                </label>
                <input
                  type="number"
                  min={0}
                  max={99}
                  value={medicalCasesCount}
                  onChange={(e) =>
                    setMedicalCasesCount(Math.max(0, Number(e.target.value) || 0))
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D5DDD6] bg-white text-sm font-extrabold text-[#242B25] font-mono-tabular focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                />
              </div>

              <div className="lg:col-span-2">
                <label className="block text-xs font-extrabold text-[#242B25] mb-1.5">
                  {isAr ? 'ملخص الحالات الإسعافية' : 'Medical Cases Summary'}
                </label>
                <input
                  type="text"
                  value={medicalCasesSummary}
                  onChange={(e) => setMedicalCasesSummary(e.target.value)}
                  placeholder={
                    isAr
                      ? 'مثال: تم نقل نزيلة إلى مستشفى البيت الطبي / أو لا توجد حالات'
                      : 'e.g., Guest transferred to hospital, or No cases during shift'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D5DDD6] bg-white text-sm text-[#242B25] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-extrabold text-[#242B25] mb-1.5">
                  {isAr
                    ? 'الأحداث والجولات التي تم مباشرتها'
                    : 'Handled Events & Rounds'}
                </label>
                <textarea
                  rows={4}
                  value={handledEvents}
                  onChange={(e) => setHandledEvents(e.target.value)}
                  placeholder={
                    isAr
                      ? 'مثال: جولة تفقدية على المستودع M2 وأدوار الخدمات ولا توجد ملاحظات...'
                      : 'e.g., Inspection of M2 warehouse and service floors completed...'
                  }
                  className="w-full p-3.5 rounded-xl border border-[#D5DDD6] bg-white text-sm text-[#242B25] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                />
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="block text-xs font-extrabold text-[#242B25]">
                    {isAr
                      ? 'ملاحظات عامة للوردية القادمة'
                      : 'General Handover Notes'}
                  </label>
                  {autoStats.followUpNotesCount > 0 && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEFBF2] border border-[#4ADE80]/80 text-[10px] font-extrabold text-[#1B241D]">
                      <Sparkles className="w-3 h-3 text-[#2D6A42]" />
                      <span>
                        {isAr
                          ? `تعبئة تلقائية: ${autoStats.followUpNotesCount} متابعة / ملاحظة مفتوحة`
                          : `Auto-filled: ${autoStats.followUpNotesCount} open items`}
                      </span>
                    </span>
                  )}
                </div>
                <textarea
                  rows={4}
                  value={generalNotes}
                  onChange={(e) => setGeneralNotes(e.target.value)}
                  placeholder={
                    isAr
                      ? 'تُعبأ تلقائياً بمتابعات الصيانة والملاحظات المفتوحة للوردية — ويمكنك إضافة أو تعديل أي ملاحظات يدوياً...'
                      : 'Auto-populated with open maintenance follow-ups & observations — add or edit notes freely...'
                  }
                  className="w-full p-3.5 rounded-xl border border-[#D5DDD6] bg-white text-sm text-[#242B25] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                />
              </div>
            </div>

            {/* Automated System Attribution (No manual signature required) */}
            {(() => {
              const selectedReceiver = receiverCandidates.find(
                (u) => u.id === receiverUserId || u.loginId === receiverUserId
              );
              const mobileCustodyLabel = getEquipmentCustodyLabel(
                departmentMobileStatus,
                lang
              );
              const radioCustodyLabel = getEquipmentCustodyLabel(
                radioDeviceStatus,
                lang
              );
              return (
                <div className="p-4 rounded-xl bg-[#EEFBF2]/75 border border-[#4ADE80]/70 space-y-2.5">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-[#1B241D]">
                    <ShieldCheck className="w-4 h-4 text-[#2D6A42]" />
                    <span>
                      {isAr
                        ? 'توثيق التسليم التلقائي من النظام (بدون توقيع يدوي)'
                        : 'Automated System Handover Attribution (No Manual Signature)'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-lg bg-white border border-[#D5DDD6]">
                      <span className="block text-[10px] font-bold text-[#647066]">
                        {isAr ? 'الموظف المُسلِّم' : 'Outgoing Staff'}
                      </span>
                      <span className="font-extrabold text-[#1B241D]">
                        {getLocalizedUserName(currentUser, lang)} (#{currentUser.loginId})
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-white border border-[#D5DDD6]">
                      <span className="block text-[10px] font-bold text-[#647066]">
                        {isAr ? 'الموظف المُستلِم' : 'Incoming Staff'}
                      </span>
                      <span className="font-extrabold text-[#1B241D]">
                        {selectedReceiver
                          ? `${getLocalizedUserName(selectedReceiver, lang)} (#${selectedReceiver.loginId})`
                          : isAr
                            ? 'يُحدد من القائمة أعلاه'
                            : 'Select receiver above'}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-white border border-[#D5DDD6]">
                      <span className="block text-[10px] font-bold text-[#647066]">
                        {isAr ? 'حالة العهدة المحددة' : 'Selected Custody Status'}
                      </span>
                      <span className="font-extrabold text-[#1B241D]">
                        {isAr
                          ? `الجوال: ${mobileCustodyLabel} · اللاسلكي: ${radioCustodyLabel}`
                          : `Mobile: ${mobileCustodyLabel} · Radio: ${radioCustodyLabel}`}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-white border border-[#D5DDD6]">
                      <span className="block text-[10px] font-bold text-[#647066]">
                        {isAr ? 'الوقت والتاريخ' : 'Date & Time'}
                      </span>
                      <span
                        dir="ltr"
                        className="font-mono-tabular font-extrabold text-[#1B241D]"
                      >
                        {toWesternDigits(`${date} — ${time || getCurrentTimeHHMM()}`)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-[#E2E8E3]">
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setShowCreateForm(false);
                }}
                className="px-4 py-2.5 rounded-xl border border-[#D5DDD6] bg-white hover:bg-[#F4F6F4] text-xs sm:text-sm font-bold text-[#525E54] cursor-pointer"
              >
                {isAr ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1B241D] text-xs sm:text-sm font-extrabold shadow-sm cursor-pointer"
              >
                <ArrowLeftRight className="w-4 h-4" />
                <span>
                  {isAr
                    ? 'إرسال تسليم العهدة للمُستلِم المحدد'
                    : 'Send Handover to Designated Receiver'}
                </span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Handovers List (Strictly Two-Party Filtered + Monthly Scope Toggle) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <h3 className="text-sm sm:text-base font-extrabold text-[#47524A]">
          {isAr
            ? `سجل تسليم العهدة والورديات (${displayedHandovers.length})`
            : `Shift Handover Records (${displayedHandovers.length})`}
        </h3>
        <MonthScopeToggle
          value={monthScope}
          onChange={setMonthScope}
          currentMonthCount={currentMonthHandoversCount}
          allCount={allAccessibleHandovers.length}
        />
      </div>

      {displayedHandovers.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#D5DDD6] p-10 text-center space-y-2.5">
          <div className="w-12 h-12 rounded-2xl bg-[#EEFBF2] border border-[#4ADE80]/60 text-[#2D6A42] flex items-center justify-center mx-auto">
            <ArrowLeftRight className="w-6 h-6" />
          </div>
          <h3 className="text-base font-extrabold text-[#242B25]">
            {isAr
              ? 'لا توجد تقارير تسليم عهدة في هذا القسم حالياً'
              : 'No Shift Handover Reports in This View'}
          </h3>
          <p className="text-xs text-[#525E54] max-w-md mx-auto">
            {isAr
              ? 'ستظهر هنا فوراً أي عهدة موجهة إليك للاستلام أو التقارير التي أرسلتها لزملائك (مع خصوصية كاملة بين المُسلِّم والمُستلِم فقط).'
              : 'Any handover directed to you or sent by you will appear here instantaneously (strictly visible to Sender & Designated Receiver only).'}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {displayedHandovers.map((rec) => {
            const isConfirmed = canShareHandoverWhatsApp(rec);
            const canConfirm = canConfirmHandoverReceipt(
              rec,
              currentUser,
              shiftAttendances
            );
            const senderAr = formatArabicOnlyName(
              rec.senderName,
              users,
              rec.senderUserId,
              rec.senderId
            );
            const receiverAr = formatArabicOnlyName(
              rec.receiverName,
              users,
              rec.receiverUserId,
              rec.receiverId
            );
            const custodyMeta = getCombinedCustodyMeta(rec);
            const displayDateTime = `${formatHandoverDateDisplay(rec.date)} ${toWesternDigits(rec.time || '')}`.trim();

            return (
              <div
                key={rec.id}
                onClick={() => setSelectedHandoverId(rec.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedHandoverId(rec.id);
                  }
                }}
                className={`group rounded-xl border px-3.5 py-2.5 transition cursor-pointer flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 ${
                  canConfirm
                    ? 'bg-[#EEFBF2]/45 border-[#4ADE80] hover:bg-[#EEFBF2]/80'
                    : 'bg-white border-[#D5DDD6] hover:border-[#3B443B]/45 hover:bg-[#FAFBFA]'
                }`}
              >
                {/* Essential 2-Line Compact Metadata */}
                <div className="min-w-0 flex-1 space-y-1">
                  {/* Line 1: Handover ID • Shift • Date/Time */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span
                      dir="ltr"
                      className="font-mono-tabular font-extrabold text-[#3B443B] tracking-tight"
                    >
                      {rec.id}
                    </span>
                    <span className="text-[#94A396]" aria-hidden="true">
                      •
                    </span>
                    <span className="font-extrabold text-[#1B241D]">
                      {getShiftLabel('ar', rec.shift)}
                    </span>
                    <span className="text-[#94A396]" aria-hidden="true">
                      •
                    </span>
                    <span
                      dir="ltr"
                      className="font-mono-tabular font-semibold text-[#525E54]"
                    >
                      {displayDateTime}
                    </span>
                  </div>

                  {/* Line 2: Arabic-only Sender ← Receiver + Custody & Confirmation Badges */}
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                    <div className="inline-flex flex-wrap items-center gap-1.5 text-[#3B443B] min-w-0">
                      <span className="text-[11px] font-bold text-[#647066]">
                        المُسلّم:
                      </span>
                      <span className="font-extrabold text-[#1B241D] truncate max-w-[160px] sm:max-w-[200px]">
                        {senderAr}
                      </span>
                      <span
                        className="font-extrabold text-[#2D6A42] px-0.5"
                        aria-hidden="true"
                      >
                        ←
                      </span>
                      <span className="text-[11px] font-bold text-[#647066]">
                        المُستلم:
                      </span>
                      <span className="font-extrabold text-[#1B241D] truncate max-w-[160px] sm:max-w-[200px]">
                        {receiverAr}
                      </span>
                    </div>

                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-extrabold whitespace-nowrap ${custodyMeta.badgeClass}`}
                    >
                      {custodyMeta.label}
                    </span>

                    {isConfirmed ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEFBF2] border border-[#4ADE80] text-[#1B241D] text-[11px] font-extrabold whitespace-nowrap">
                        <CheckCircle2 className="w-3 h-3 text-[#2D6A42]" />
                        <span>مؤكد ومعتمد</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEF2EE] border border-[#D5DDD6] text-[#3B443B] text-[11px] font-extrabold whitespace-nowrap">
                        <Clock className="w-3 h-3 text-[#525E54]" />
                        <span>بانتظار التأكيد</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* Compact Side Actions */}
                <div
                  className="flex items-center justify-end gap-1.5 shrink-0"
                  onClick={(e) => e.stopPropagation()}
                >
                  {canConfirm && (
                    <button
                      type="button"
                      onClick={() => setSelectedHandoverId(rec.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#4ADE80] hover:bg-[#34D374] text-[#1B241D] text-[11px] font-extrabold transition cursor-pointer whitespace-nowrap"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>تأكيد الاستلام</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setSelectedHandoverId(rec.id)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#3B443B] hover:bg-[#2C342C] text-white text-[11px] font-extrabold transition cursor-pointer whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5 text-[#4ADE80]" />
                    <span>التفاصيل</span>
                  </button>

                  {isConfirmed ? (
                    <button
                      type="button"
                      onClick={() => setSharingHandover(rec)}
                      title="مشاركة بطاقة واتساب الرسمية"
                      aria-label="مشاركة بطاقة واتساب الرسمية"
                      className="w-8 h-8 rounded-lg bg-[#EEFBF2] hover:bg-[#4ADE80]/30 border border-[#4ADE80] text-[#1B241D] inline-flex items-center justify-center transition cursor-pointer shrink-0"
                    >
                      <MessageCircle className="w-4 h-4 text-[#2D6A42]" />
                    </button>
                  ) : (
                    <span
                      title="مشاركة واتساب مقفلة لحين تأكيد المُستلم"
                      className="w-8 h-8 rounded-lg bg-[#F4F6F4] border border-[#D5DDD6] text-[#94A396] inline-flex items-center justify-center shrink-0"
                    >
                      <Lock className="w-3.5 h-3.5" />
                    </span>
                  )}

                  <SuperAdminRecordActions
                    lang={lang}
                    canManage={canManageRecords}
                    onEdit={() => onAdminEditHandover?.(rec)}
                    onDelete={() => onAdminDeleteHandover?.(rec)}
                    compact
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Expandable Details & Official WhatsApp Card Modal */}
      {selectedHandover && (() => {
        const isConfirmed = canShareHandoverWhatsApp(selectedHandover);
        const canConfirm = canConfirmHandoverReceipt(
          selectedHandover,
          currentUser,
          shiftAttendances
        );
        const amReceiver = isHandoverReceiver(selectedHandover, currentUser);
        const amSender = isHandoverSender(selectedHandover, currentUser);
        const senderAr = formatArabicOnlyName(
          selectedHandover.senderName,
          users,
          selectedHandover.senderUserId,
          selectedHandover.senderId
        );
        const receiverAr = formatArabicOnlyName(
          selectedHandover.receiverName,
          users,
          selectedHandover.receiverUserId,
          selectedHandover.receiverId
        );
        const displayDateTime = `${formatHandoverDateDisplay(selectedHandover.date)} ${toWesternDigits(selectedHandover.time || '')}`.trim();
        const whatsappTextPreview = buildShiftHandoverWhatsAppText(
          selectedHandover,
          'ar'
        );

        const handleCopyWhatsAppText = async () => {
          try {
            await navigator.clipboard.writeText(whatsappTextPreview);
            setCopiedWhatsAppInDetails(true);
            onToast?.('تم نسخ نص بطاقة تسليم العهدة للواتساب.', 'success');
            setTimeout(() => setCopiedWhatsAppInDetails(false), 2200);
          } catch {
            onToast?.('تعذر النسخ التلقائي، يرجى المحاولة من نافذة المشاركة.', 'warning');
          }
        };

        return (
          <div
            className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
            onClick={() => setSelectedHandoverId(null)}
          >
            <div
              className="bg-[#F4F6F4] rounded-2xl border border-[#D5DDD6] shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Modal Top Utility Bar */}
              <div className="px-5 py-3.5 bg-[#3B443B] text-white border-b-2 border-[#4ADE80] flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      dir="ltr"
                      className="font-mono-tabular font-extrabold text-[#4ADE80]"
                    >
                      {selectedHandover.id}
                    </span>
                    <span className="text-white/40" aria-hidden="true">
                      •
                    </span>
                    <span className="font-bold text-white">
                      {getShiftLabel('ar', selectedHandover.shift)}
                    </span>
                    <span className="text-white/40" aria-hidden="true">
                      •
                    </span>
                    <span
                      dir="ltr"
                      className="font-mono-tabular font-semibold text-[#DCE5DD]"
                    >
                      {displayDateTime}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm sm:text-base font-extrabold text-white">
                      بطاقة تسليم العهدة والوردية الرسمية
                    </h3>
                    {isConfirmed ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#16A34A] text-white text-[11px] font-extrabold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>مؤكد ومعتمد</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/15 text-white border border-white/25 text-[11px] font-extrabold">
                        <Clock className="w-3.5 h-3.5 text-[#4ADE80]" />
                        <span>بانتظار التأكيد</span>
                      </span>
                    )}
                    <span className="text-[11px] font-semibold text-[#DCE5DD]">
                      {amReceiver
                        ? 'أنت المُستلم المحدد'
                        : amSender
                          ? 'أنت المُسلّم'
                          : 'عرض إداري'}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedHandoverId(null)}
                  aria-label="إغلاق النافذة"
                  className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scrollable Modal Body */}
              <div className="overflow-y-auto p-4 sm:p-5 space-y-4">
                {/* Unified Official Pullman Report Card */}
                <OfficialPullmanReportCard
                  data={buildShiftHandoverOfficialCard(selectedHandover)}
                />

                {/* Designated Receiver Confirmation Box (Interactive inside modal) */}
                {canConfirm && (
                  <div className="p-4 rounded-xl bg-[#EEFBF2] border-2 border-[#4ADE80] space-y-3.5">
                    <div className="flex items-start gap-2.5">
                      <UserCheck className="w-5 h-5 text-[#2D6A42] shrink-0 mt-0.5" />
                      <div>
                        <h4 className="text-sm font-extrabold text-[#1B241D]">
                          تأكيد استلام العهدة واعتماد التقرير
                        </h4>
                        <p className="text-xs text-[#2D6A42] mt-0.5">
                          بمجرد الضغط على زر التأكيد أدناه، يتم اعتماد التسليم
                          بين الطرفين وفتح بطاقة واتساب الرسمية فوراً.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                      <div className="p-2.5 rounded-lg bg-white border border-[#D5DDD6]">
                        <span className="block text-[10px] font-bold text-[#647066]">
                          الموظف المُسلِّم
                        </span>
                        <span className="font-extrabold text-[#1B241D]">
                          {senderAr}
                          {selectedHandover.senderId
                            ? ` (#${selectedHandover.senderId})`
                            : ''}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white border border-[#D5DDD6]">
                        <span className="block text-[10px] font-bold text-[#647066]">
                          الموظف المُستلِم
                        </span>
                        <span className="font-extrabold text-[#1B241D]">
                          {receiverAr}
                          {selectedHandover.receiverId
                            ? ` (#${selectedHandover.receiverId})`
                            : ''}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-lg bg-white border border-[#D5DDD6]">
                        <span className="block text-[10px] font-bold text-[#647066]">
                          حالة العهدة المسجلة
                        </span>
                        <span className="font-extrabold text-[#1B241D]">
                          الجوال:{' '}
                          {getEquipmentCustodyLabel(
                            selectedHandover.departmentMobileStatus,
                            'ar'
                          )}{' '}
                          · اللاسلكي:{' '}
                          {getEquipmentCustodyLabel(
                            selectedHandover.radioDeviceStatus,
                            'ar'
                          )}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onConfirmHandover(selectedHandover.id)}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1B241D] text-xs sm:text-sm font-extrabold shadow-sm transition cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>تأكيد استلام العهدة واعتماد التقرير</span>
                    </button>
                  </div>
                )}

                {/* Official WhatsApp Handover Card Preview Section */}
                <div className="rounded-xl border border-[#D4E0D8] bg-white overflow-hidden">
                  <div className="px-4 py-2.5 bg-[#F4F6F4] border-b border-[#D5DDD6] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <MessageCircle className="w-4 h-4 text-[#3B443B]" />
                      <h4 className="text-xs font-extrabold text-[#3B443B]">
                        بطاقة واتساب الرسمية لتسليم العهدة
                      </h4>
                    </div>
                    {isConfirmed && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleCopyWhatsAppText}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-[#F4F6F4] border border-[#D5DDD6] text-[11px] font-extrabold text-[#3B443B] transition cursor-pointer"
                        >
                          {copiedWhatsAppInDetails ? (
                            <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-[#3B443B]" />
                          )}
                          <span>
                            {copiedWhatsAppInDetails ? 'تم النسخ' : 'نسخ النص'}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>

                  {isConfirmed ? (
                    <div className="p-4 bg-white grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                      <div className="rounded-xl border border-[#D4E0D8] bg-[#F8FAF8] p-2 flex items-center justify-center min-h-[180px]">
                        {loadingDetailsCard ? (
                          <p className="text-xs font-bold text-[#525E54]">
                            جاري تجهيز البطاقة الرسمية...
                          </p>
                        ) : detailsCardUrl ? (
                          <img
                            src={detailsCardUrl}
                            alt={`بطاقة تسليم العهدة ${selectedHandover.id}`}
                            className="w-full h-auto rounded-lg object-contain max-h-[300px]"
                          />
                        ) : (
                          <p className="text-xs font-bold text-[#525E54]">
                            البطاقة جاهزة للمشاركة أو الحفظ كصورة للواتساب.
                          </p>
                        )}
                      </div>

                      <div className="space-y-2.5">
                        <p className="text-[11px] font-extrabold text-[#525E54]">
                          نص رسالة واتساب المنسق
                        </p>
                        <pre className="p-3 rounded-xl bg-[#FAFBFA] border border-[#E2E8E3] text-[11px] leading-relaxed text-[#1B241D] whitespace-pre-wrap font-sans max-h-[220px] overflow-y-auto">
                          {whatsappTextPreview}
                        </pre>
                        <button
                          type="button"
                          onClick={() => setSharingHandover(selectedHandover)}
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1B241D] text-xs font-extrabold shadow-sm transition cursor-pointer"
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span>مشاركة بطاقة واتساب الرسمية</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 bg-[#FAFBFA] flex items-center gap-2.5 text-xs font-bold text-[#525E54]">
                      <Lock className="w-4 h-4 text-[#7B877D] shrink-0" />
                      <span>
                        مشاركة واتساب الرسمية تُفتح فور تأكيد المُستلم لاستلام العهدة، ويمكنك طباعة أو حفظ نسخة للمعاينة في أي وقت.
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Modal Footer */}
              <div className="px-5 py-3.5 bg-white border-t border-[#D4E0D8] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[11px] font-semibold text-[#525E54]">
                  {isConfirmed && selectedHandover.receiverConfirmedAt ? (
                    <span dir="ltr" className="font-mono-tabular">
                      تأكيد الاستلام:{' '}
                      {toWesternDigits(
                        formatMakkahTimestamp(
                          selectedHandover.receiverConfirmedAt
                        )
                      )}
                    </span>
                  ) : (
                    <span>بانتظار تأكيد استلام العهدة من المُستلم</span>
                  )}
                  <SuperAdminRecordActions
                    lang={lang}
                    canManage={canManageRecords}
                    onEdit={() => {
                      setSelectedHandoverId(null);
                      onAdminEditHandover?.(selectedHandover);
                    }}
                    onDelete={() => {
                      setSelectedHandoverId(null);
                      onAdminDeleteHandover?.(selectedHandover);
                    }}
                    compact
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const blob =
                          detailsCardBlob ||
                          (await generateShiftHandoverCardBlob(
                            selectedHandover,
                            'ar'
                          ));
                        triggerBlobDownload(
                          blob,
                          `pullman-handover-${selectedHandover.id}.png`
                        );
                        onToast?.(
                          'تم حفظ بطاقة تسليم العهدة كصورة للواتساب (PNG).',
                          'success'
                        );
                      } catch {
                        onToast?.(
                          'تعذر تصدير الصورة حالياً، يرجى المحاولة مرة أخرى.',
                          'warning'
                        );
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#5CE68C] text-[#1F261F] text-xs font-extrabold transition cursor-pointer shadow-xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>حفظ كصورة للواتساب (PNG)</span>
                  </button>

                  {onPrintHandover && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = selectedHandover;
                        setSelectedHandoverId(null);
                        onPrintHandover(target);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold transition cursor-pointer shadow-xs"
                    >
                      <Printer className="w-3.5 h-3.5 text-[#4ADE80]" />
                      <span>طباعة / PDF</span>
                    </button>
                  )}

                  {isConfirmed && (
                    <button
                      type="button"
                      onClick={() => setSharingHandover(selectedHandover)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EEFBF2] hover:bg-[#DCFCE7] border border-[#4ADE80] text-[#1F261F] text-xs font-extrabold transition cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-[#16A34A]" />
                      <span>مشاركة واتساب</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setSelectedHandoverId(null)}
                    className="px-4 py-2 rounded-xl bg-white hover:bg-[#F4F6F4] border border-[#D5DDD6] text-xs font-extrabold text-[#3B443B] transition cursor-pointer"
                  >
                    إغلاق
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Official Pullman Split-View PNG Share Modal (Unlocked ONLY for confirmed records) */}
      <UnifiedPngShareModal
        open={Boolean(sharingHandover && canShareHandoverWhatsApp(sharingHandover))}
        lang={lang}
        refId={sharingHandover?.id || ''}
        titleAr="مشاركة تقرير تسليم العهدة والوردية"
        titleEn="Share Shift & Equipment Handover"
        subtitleAr="بطاقة بولمان الرسمية لتسليم العهدة (توثيق تلقائي بين المُسلّم والمُستلم)"
        subtitleEn="Official Pullman Automated Two-Party Handover Card"
        filenamePrefix="pullman-handover"
        initialText={
          sharingHandover
            ? buildShiftHandoverWhatsAppText(sharingHandover, lang)
            : ''
        }
        generateCardBlob={generateShareBlob}
        onClose={() => setSharingHandover(null)}
        onToast={onToast}
      />
    </div>
  );
}
