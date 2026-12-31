import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Eye,
  FileCheck2,
  Layers,
  MessageCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Trash2,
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
import {
  buildOfficialStamp,
  OfficialDigitalStampCard,
} from '../components/OfficialDigitalStamp';
import { PullmanLogo } from '../components/PullmanLogo';
import { UnifiedPngShareModal } from '../components/UnifiedPngShareModal';
import { getLocalizedUserName, getRoleLabel, getShiftLabel } from '../i18n';
import { generateRiskAssessmentCardBlob } from '../utils/pullmanCardEngine';
import { buildRiskAssessmentWhatsAppText } from '../utils/whatsappTemplates';
import {
  loadRiskAssessmentsFromFirestore,
  saveRiskAssessmentToFirestore,
} from '../services/firestoreSync';
import type {
  HseTask,
  Language,
  RiskAssessmentRecord,
  RiskAssessmentType,
  RiskControlType,
  RiskExposedGroup,
  RiskHazardRow,
  RiskLevel,
  RiskScoreValue,
  SeverityLevel,
  ShiftType,
  UserAccount,
} from '../types';
import {
  ELECTRICAL_ROOM_AREA,
  HOTEL_LOCATION_ZONES,
  UNIVERSAL_TECHNICAL_AREAS,
  isTechnicalRoomArea,
} from '../utils/hotelLocationConfig';
import {
  detectActiveShift,
  formatMakkahTimestamp,
  getMakkahTodayDateStr,
} from '../utils/makkahTime';
import {
  buildOrderedFieldFloors,
  formatOfficialFieldFloorOption,
  getOfficialFieldFloorLabel,
} from '../utils/officialFloorDirectory';
import {
  getOperationalStaffUsers,
  hasSupervisorRole,
  isExclusiveSafetyManager,
  isSystemAdmin,
} from '../utils/permissions';
import {
  computeAssessmentRiskSummary,
  CONSEQUENCE_LEVELS,
  extractRiskTaskActivity,
  generateNextRiskAssessmentId,
  getRiskAssessmentTypeLabel,
  getRiskControlLabel,
  getRiskExposedGroupLabel,
  getRiskStatusLabel,
  HIERARCHY_OF_CONTROLS,
  HOTEL_HAZARD_CATEGORIES,
  LIKELIHOOD_LEVELS,
  lookupRiskLevel,
  needsLowerControlJustification,
  RISK_ASSESSMENT_TYPES,
  RISK_EXPOSED_GROUPS,
  RISK_LEVEL_META,
} from '../utils/riskAssessmentConfig';
import type { TaskUpsertPayload } from './TasksView';

interface RiskAssessmentViewProps {
  lang: Language;
  currentUser: UserAccount;
  users: UserAccount[];
  floors: string[];
  departmentOptions?: string[];
  prefilledTask?: HseTask | null;
  onClearPrefilledTask?: () => void;
  initialOpenAssessmentId?: string | null;
  onClearInitialOpenAssessmentId?: () => void;
  onAssessmentSaved?: (record: RiskAssessmentRecord) => void | Promise<void>;
  onDispatchTask?: (payload: TaskUpsertPayload) => void | Promise<void>;
  onToast?: (
    msg: string,
    variant: 'success' | 'info' | 'warning' | 'danger'
  ) => void;
}

const DEFAULT_DEPARTMENTS: string[] = [
  'إدارة السلامة والصحة المهنية',
  'الهندسة والصيانة (Engineering)',
  'التدبير الفندقي والنظافة (Housekeeping)',
  'الأغذية والمشروبات (F&B)',
  'المطبخ الرئيسي والستيورد',
  'الاستقبال والخدمات الأمامية (Front Office)',
  'الأمن الفندقي (Security)',
  'تقنية المعلومات (IT)',
  'المغسلة (Laundry)',
  'المقاولون والأعمال الخارجية',
  'الإدارة العامة',
];

const RISK_FILTER_OPTIONS: Array<{ value: 'all' | RiskLevel; labelAr: string }> = [
  { value: 'all', labelAr: 'الكل' },
  { value: 'low', labelAr: 'منخفض' },
  { value: 'medium', labelAr: 'متوسط' },
  { value: 'high', labelAr: 'بالغ الخطورة' },
  { value: 'extreme', labelAr: 'شديد الخطورة' },
];

const CUSTOM_AREA_OPTION = '__custom__';

const RISK_FLOOR_AREAS_MAP: Readonly<Record<string, readonly string[]>> = {
  P11: [
    'اللوبي',
    'مطعم حديقة الشاي',
    'قسم الاستقبال',
    'قسم السلامة',
    'المكتب التنفيذي',
  ],
  P12: ['مطعم العنبر'],
  P13: ['مطعم الزهراء', 'مطبخ الحلواني'],
  M1: [
    'مطعم الياسمين',
    'المطبخ الرئيسي',
    'الروم سيرفس',
    'قسم الآي تي',
    'مكتب الأغذية والمشروبات',
    'قسم الستيورد',
  ],
  M2: [
    'أقسام الإدارات',
    'المستودع الرئيسي',
    'كافتيريا الموظفين',
    'غرفة التدخين',
    'استراحة السيدات',
    'مغسلة ملابس الموظفين',
    'لوكر الموظفين',
    'مصلى',
  ],
  '01': ['قسم النظافة'],
  '02': ['قسم الصيانة'],
  '26': ['غرف المصاعد'],
  '27': ['المساج'],
  '28': ['النادي الرياضي'],
  '29': ['مستودع'],
  '30': ['مغسلة الفندق'],
  '31': ['غرف اجتماعات'],
  '32': ['مستودع'],
  '33': ['مستودع'],
};

const FLOORS_WITH_INLINE_ROOM_INPUT = new Set<string>(['01', '02']);

function getAreasForRiskFloor(floorCode: string): readonly string[] {
  const key = String(floorCode || '').trim().toUpperCase();
  const specific = RISK_FLOOR_AREAS_MAP[key] || [];
  const merged = [...specific];
  for (const tech of UNIVERSAL_TECHNICAL_AREAS) {
    if (!merged.includes(tech)) {
      merged.push(tech);
    }
  }
  return merged;
}

function formatShortRiskFloorLabel(floorCode: string): string {
  const raw = String(floorCode || '').trim();
  return raw || '';
}

function parseSavedFloorArea(
  floorCode: string,
  savedAreaDetail?: string
): {
  selectedArea: string;
  customText: string;
  techZone: '' | 'Zone 1' | 'Zone 2';
} {
  const cleanSaved = String(savedAreaDetail || '').trim();
  const options = getAreasForRiskFloor(floorCode);
  if (!cleanSaved) {
    return {
      selectedArea: '',
      customText: '',
      techZone: '',
    };
  }

  // Parse saved technical room strings like: "غرفة كهربائية — Zone 1" or legacy "غرفة كهربائية (DB) — Zone 1"
  for (const tech of UNIVERSAL_TECHNICAL_AREAS) {
    if (
      cleanSaved === tech ||
      cleanSaved.startsWith(`${tech} `) ||
      cleanSaved.startsWith(`${tech}—`) ||
      cleanSaved.startsWith(`${tech} (`)
    ) {
      const zoneMatch = cleanSaved.match(/(Zone\s*[12])/i);
      const parsedZoneRaw = zoneMatch ? zoneMatch[1].replace(/\s+/g, ' ') : '';
      const parsedZone: '' | 'Zone 1' | 'Zone 2' =
        parsedZoneRaw.toLowerCase() === 'zone 1'
          ? 'Zone 1'
          : parsedZoneRaw.toLowerCase() === 'zone 2'
            ? 'Zone 2'
            : '';
      const remainder = cleanSaved
        .slice(tech.length)
        .replace(/Zone\s*[12]/gi, '')
        .replace(/^[\s—-]+|[\s—-]+$/g, '')
        .replace(/[\s—-]{2,}/g, ' — ')
        .trim();
      return {
        selectedArea: tech,
        customText: remainder,
        techZone: parsedZone,
      };
    }
  }

  if (options.includes(cleanSaved)) {
    return {
      selectedArea: cleanSaved,
      customText: '',
      techZone: '',
    };
  }
  for (const opt of options) {
    const prefix = `${opt} — `;
    if (cleanSaved.startsWith(prefix)) {
      return {
        selectedArea: opt,
        customText: cleanSaved.slice(prefix.length).trim(),
        techZone: '',
      };
    }
  }
  return {
    selectedArea: CUSTOM_AREA_OPTION,
    customText: cleanSaved,
    techZone: '',
  };
}

function addMonthsIsoDate(isoDate: string, months: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  const base = match
    ? new Date(
        Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12)
      )
    : new Date();
  base.setUTCMonth(base.getUTCMonth() + months);
  const y = String(base.getUTCFullYear());
  const m = String(base.getUTCMonth() + 1).padStart(2, '0');
  const d = String(base.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatIsoDateYmd(raw?: string | null): string {
  const clean = String(raw || '').trim();
  if (!clean) return '—';
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(clean);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }
  const slashMatch = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(clean);
  if (slashMatch) {
    const a = Number(slashMatch[1]);
    const b = Number(slashMatch[2]);
    const y = slashMatch[3];
    // Handle DD/MM/YYYY or legacy MM/DD/YYYY unambiguously into YYYY-MM-DD
    const [m, d] = a > 12 ? [b, a] : [a, b];
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
  return clean;
}

function createEmptyHazardRow(seed?: Partial<RiskHazardRow>): RiskHazardRow {
  const initL: RiskScoreValue = seed?.initialLikelihood ?? 3;
  const initC: RiskScoreValue = seed?.initialConsequence ?? 3;
  const resL: RiskScoreValue = seed?.residualLikelihood ?? 2;
  const resC: RiskScoreValue = seed?.residualConsequence ?? 2;
  return {
    id:
      seed?.id ||
      `HZ-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    categoryKey: seed?.categoryKey,
    hazardDescription: seed?.hazardDescription ?? '',
    initialLikelihood: initL,
    initialConsequence: initC,
    initialLevel: lookupRiskLevel(initL, initC),
    controlTypes:
      seed?.controlTypes && seed.controlTypes.length > 0
        ? [...seed.controlTypes]
        : ['engineering_isolation'],
    lowerControlJustification: seed?.lowerControlJustification ?? '',
    controlMeasures: seed?.controlMeasures ?? '',
    responsiblePerson: seed?.responsiblePerson ?? '',
    targetDate: seed?.targetDate ?? getMakkahTodayDateStr(),
    residualLikelihood: resL,
    residualConsequence: resC,
    residualLevel: lookupRiskLevel(resL, resC),
  };
}

function getLikelihoodLabel(score: RiskScoreValue): string {
  return (
    LIKELIHOOD_LEVELS.find((l) => l.value === score)?.labelAr || String(score)
  );
}

function getConsequenceLabel(score: RiskScoreValue): string {
  return (
    CONSEQUENCE_LEVELS.find((c) => c.value === score)?.labelAr || String(score)
  );
}

export function RiskAssessmentView({
  lang,
  currentUser,
  users,
  floors,
  departmentOptions,
  prefilledTask,
  onClearPrefilledTask,
  initialOpenAssessmentId,
  onClearInitialOpenAssessmentId,
  onAssessmentSaved,
  onDispatchTask,
  onToast,
}: RiskAssessmentViewProps) {
  const [records, setRecords] = useState<RiskAssessmentRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [permissionDenied, setPermissionDenied] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const fetchingRef = useRef<boolean>(false);

  // Main list state
  const [mode, setMode] = useState<'list' | 'form'>('list');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [riskFilter, setRiskFilter] = useState<'all' | RiskLevel>('all');
  const [selectedRecord, setSelectedRecord] =
    useState<RiskAssessmentRecord | null>(null);
  const [shareRecord, setShareRecord] =
    useState<RiskAssessmentRecord | null>(null);
  const [approvalNote, setApprovalNote] = useState<string>('');
  const [approving, setApproving] = useState<boolean>(false);

  // Form stepper state (1 | 2 | 3)
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [linkedTaskId, setLinkedTaskId] = useState<string>('');
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [saving, setSaving] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Step 1 fields
  const [draftId, setDraftId] = useState<string>('');
  const [assessmentType, setAssessmentType] =
    useState<RiskAssessmentType>('routine_activity');
  const [executionDate, setExecutionDate] = useState<string>(() =>
    getMakkahTodayDateStr()
  );
  const [nextReviewDate, setNextReviewDate] = useState<string>(() =>
    addMonthsIsoDate(getMakkahTodayDateStr(), 6)
  );
  const [department, setDepartment] = useState<string>(DEFAULT_DEPARTMENTS[0]);
  const [floor, setFloor] = useState<string>('P11');
  const [selectedFloorArea, setSelectedFloorArea] = useState<string>('');
  const [techRoomZone, setTechRoomZone] = useState<'' | 'Zone 1' | 'Zone 2'>('');
  const [areaDetail, setAreaDetail] = useState<string>('');
  const [activityDescription, setActivityDescription] = useState<string>('');
  const [participants, setParticipants] = useState<string>('');
  const [exposedGroups, setExposedGroups] = useState<RiskExposedGroup[]>([
    'staff',
    'guests',
  ]);
  const [selectedHazards, setSelectedHazards] = useState<
    Record<string, string[]>
  >({});
  const [hazardDetails, setHazardDetails] = useState<Record<string, string>>(
    {}
  );
  const [chemicalNameSds, setChemicalNameSds] = useState<string>('');
  const [expandedCategories, setExpandedCategories] = useState<
    Record<string, boolean>
  >(() =>
    Object.fromEntries(HOTEL_HAZARD_CATEGORIES.map((c) => [c.key, false]))
  );

  // Step 2 fields
  const [hazardRows, setHazardRows] = useState<RiskHazardRow[]>([]);
  const [activeRowIndex, setActiveRowIndex] = useState<number>(0);
  const [matrixTargetMode, setMatrixTargetMode] = useState<
    'initial' | 'residual'
  >('initial');

  // Step 3 fields
  const [reviewControlsEffective, setReviewControlsEffective] = useState<
    'yes' | 'no'
  >('yes');
  const [reviewChangesIntroduced, setReviewChangesIntroduced] = useState<
    'yes' | 'no'
  >('no');
  const [reviewAdditionalNeeded, setReviewAdditionalNeeded] = useState<
    'yes' | 'no'
  >('no');
  const [reviewDetails, setReviewDetails] = useState<string>('');

  // Dispatch task modal state (Supervisors & Safety Manager ONLY)
  const [dispatchModalOpen, setDispatchModalOpen] = useState<boolean>(false);
  const [dispatchAssigneeIds, setDispatchAssigneeIds] = useState<string[]>([]);
  const [dispatchFloor, setDispatchFloor] = useState<string>('P11');
  const [dispatchShift, setDispatchShift] = useState<ShiftType>(() =>
    detectActiveShift()
  );
  const [dispatchPriority, setDispatchPriority] =
    useState<SeverityLevel>('medium');
  const [dispatchDueDate, setDispatchDueDate] = useState<string>(() =>
    getMakkahTodayDateStr()
  );
  const [dispatchActivity, setDispatchActivity] = useState<string>('');
  const [dispatchSubmitting, setDispatchSubmitting] = useState<boolean>(false);
  const [dispatchError, setDispatchError] = useState<string | null>(null);

  // Roles & capabilities
  const isManager =
    isExclusiveSafetyManager(currentUser) || isSystemAdmin(currentUser);
  const isSupervisor = hasSupervisorRole(currentUser);
  const canDispatchAsTask =
    Boolean(onDispatchTask) && (isManager || isSupervisor);

  const orderedFloors = useMemo(
    () => buildOrderedFieldFloors(floors, { includeGeneral: true }),
    [floors]
  );

  const mergedDepartments = useMemo(() => {
    const merged = new Set<string>(DEFAULT_DEPARTMENTS);
    for (const d of departmentOptions || []) {
      const clean = String(d || '').trim();
      if (clean) merged.add(clean);
    }
    return Array.from(merged);
  }, [departmentOptions]);

  const dispatchableStaff = useMemo(() => {
    return getOperationalStaffUsers(users);
  }, [users]);

  const assessorDisplayName = useMemo(() => {
    return (
      getLocalizedUserName(currentUser, 'ar')
        .replace(/\s*\|\s*[A-Za-z][^|]*$/g, '')
        .trim() || currentUser.name
    );
  }, [currentUser]);

  // Lazy-load ONLY when RiskAssessmentView mounts (60s TTL cache)
  const fetchRecords = useCallback(async (forceRefresh = false) => {
    if (fetchingRef.current) return;
    fetchingRef.current = true;
    if (forceRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    try {
      const result = await loadRiskAssessmentsFromFirestore({ forceRefresh });
      setRecords(result.records);
      setPermissionDenied(result.permissionDenied);
      setLoadError(
        result.permissionDenied ? null : result.error || null
      );
    } catch {
      setLoadError('network-error');
    } finally {
      fetchingRef.current = false;
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void fetchRecords(false);
  }, [fetchRecords]);

  // Auto-open Risk Assessment wizard pre-filled from a linked HSE Risk Assessment task
  useEffect(() => {
    if (!prefilledTask || loading) return;
    const today = getMakkahTodayDateStr();
    const rawPrimaryFloor = (
      prefilledTask.floors?.[0] ||
      String(prefilledTask.floor || '').split(/[,،]/)[0] ||
      ''
    ).trim();
    const matchedFloor =
      orderedFloors.find(
        (fl) => fl.toUpperCase() === rawPrimaryFloor.toUpperCase()
      ) ||
      orderedFloors[0] ||
      'P11';
    const extractedActivity = extractRiskTaskActivity(prefilledTask);
    const cleanAreaCandidate = String(prefilledTask.area || '').trim();
    const cleanZoneCandidate = String(prefilledTask.locationZone || '').trim();
    const areaToParse =
      cleanAreaCandidate &&
      cleanAreaCandidate !== extractedActivity &&
      !/^الدور\s+/i.test(cleanAreaCandidate)
        ? cleanAreaCandidate
        : cleanZoneCandidate && !/^الدور\s+/i.test(cleanZoneCandidate)
          ? cleanZoneCandidate
          : '';
    const parsedArea = parseSavedFloorArea(matchedFloor, areaToParse);

    setEditingRecordId(null);
    setLinkedTaskId(prefilledTask.id);
    setDraftId(generateNextRiskAssessmentId(records));
    setAssessmentType('routine_activity');
    setExecutionDate(today);
    setNextReviewDate(addMonthsIsoDate(today, 6));
    setDepartment(mergedDepartments[0] || DEFAULT_DEPARTMENTS[0]);
    setFloor(matchedFloor);
    setSelectedFloorArea(parsedArea.selectedArea);
    setTechRoomZone(parsedArea.techZone);
    setAreaDetail(parsedArea.customText);
    setActivityDescription(extractedActivity);
    setParticipants('');
    setExposedGroups(['staff', 'guests']);
    setSelectedHazards({});
    setHazardDetails({});
    setChemicalNameSds('');
    setExpandedCategories(
      Object.fromEntries(HOTEL_HAZARD_CATEGORIES.map((c) => [c.key, false]))
    );
    setHazardRows([]);
    setActiveRowIndex(0);
    setMatrixTargetMode('initial');
    setReviewControlsEffective('yes');
    setReviewChangesIntroduced('no');
    setReviewAdditionalNeeded('no');
    setReviewDetails('');
    setFormError(null);
    setSelectedRecord(null);
    setStep(1);
    setMode('form');
    onClearPrefilledTask?.();
  }, [
    prefilledTask,
    loading,
    records,
    orderedFloors,
    mergedDepartments,
    onClearPrefilledTask,
  ]);

  // Auto-open a specific linked assessment when navigated from a task pill
  useEffect(() => {
    if (!initialOpenAssessmentId || loading) return;
    const matched = records.find((r) => r.id === initialOpenAssessmentId);
    if (matched) {
      setMode('list');
      setSelectedRecord(matched);
      setApprovalNote('');
    }
    onClearInitialOpenAssessmentId?.();
  }, [initialOpenAssessmentId, loading, records, onClearInitialOpenAssessmentId]);

  // Escape key closes modals cleanly
  useEffect(() => {
    if (!selectedRecord && !dispatchModalOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        if (dispatchModalOpen && !dispatchSubmitting) {
          setDispatchModalOpen(false);
        } else if (selectedRecord && !approving) {
          setSelectedRecord(null);
          setApprovalNote('');
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedRecord, dispatchModalOpen, dispatchSubmitting, approving]);

  const startNewAssessment = () => {
    const today = getMakkahTodayDateStr();
    setEditingRecordId(null);
    setLinkedTaskId('');
    setDraftId(generateNextRiskAssessmentId(records));
    setAssessmentType('routine_activity');
    setExecutionDate(today);
    setNextReviewDate(addMonthsIsoDate(today, 6));
    setDepartment(mergedDepartments[0] || DEFAULT_DEPARTMENTS[0]);
    const initialFloor = orderedFloors[0] || 'P11';
    setFloor(initialFloor);
    setSelectedFloorArea('');
    setTechRoomZone('');
    setAreaDetail('');
    setActivityDescription('');
    setParticipants('');
    setExposedGroups(['staff', 'guests']);
    setSelectedHazards({});
    setHazardDetails({});
    setChemicalNameSds('');
    setExpandedCategories(
      Object.fromEntries(HOTEL_HAZARD_CATEGORIES.map((c) => [c.key, false]))
    );
    setHazardRows([]);
    setActiveRowIndex(0);
    setMatrixTargetMode('initial');
    setReviewControlsEffective('yes');
    setReviewChangesIntroduced('no');
    setReviewAdditionalNeeded('no');
    setReviewDetails('');
    setFormError(null);
    setStep(1);
    setMode('form');
  };

  const startEditAssessment = (rec: RiskAssessmentRecord) => {
    setEditingRecordId(rec.id);
    setLinkedTaskId(rec.linkedTaskId || '');
    setDraftId(rec.id);
    setAssessmentType(rec.assessmentType);
    setExecutionDate(rec.executionDate || getMakkahTodayDateStr());
    setNextReviewDate(
      rec.nextReviewDate || addMonthsIsoDate(getMakkahTodayDateStr(), 6)
    );
    setDepartment(rec.department || DEFAULT_DEPARTMENTS[0]);
    const recFloor = rec.floor || orderedFloors[0] || 'P11';
    const parsedArea = parseSavedFloorArea(recFloor, rec.areaDetail);
    setFloor(recFloor);
    setSelectedFloorArea(parsedArea.selectedArea);
    setTechRoomZone(parsedArea.techZone);
    setAreaDetail(parsedArea.customText);
    setActivityDescription(rec.activityDescription || '');
    setParticipants(rec.participants || '');
    setExposedGroups(
      rec.exposedGroups && rec.exposedGroups.length > 0
        ? [...rec.exposedGroups]
        : ['staff']
    );
    const nextSelectedHazards = rec.selectedHazards
      ? { ...rec.selectedHazards }
      : {};
    setSelectedHazards(nextSelectedHazards);
    setHazardDetails(rec.hazardDetails ? { ...rec.hazardDetails } : {});
    setChemicalNameSds(rec.chemicalNameSds || '');
    setExpandedCategories(
      Object.fromEntries(
        HOTEL_HAZARD_CATEGORIES.map((c) => [
          c.key,
          Array.isArray(nextSelectedHazards[c.key]) &&
            nextSelectedHazards[c.key].length > 0,
        ])
      )
    );
    setHazardRows(
      rec.hazardRows && rec.hazardRows.length > 0
        ? rec.hazardRows.map((r) => ({ ...r, controlTypes: [...r.controlTypes] }))
        : [createEmptyHazardRow()]
    );
    setActiveRowIndex(0);
    setMatrixTargetMode('initial');
    setReviewControlsEffective(rec.reviewControlsEffective || 'yes');
    setReviewChangesIntroduced(rec.reviewChangesIntroduced || 'no');
    setReviewAdditionalNeeded(rec.reviewAdditionalNeeded || 'no');
    setReviewDetails(rec.reviewDetails || '');
    setFormError(null);
    setStep(1);
    setSelectedRecord(null);
    setMode('form');
  };

  const toggleExposedGroup = (group: RiskExposedGroup) => {
    setExposedGroups((prev) =>
      prev.includes(group) ? prev.filter((g) => g !== group) : [...prev, group]
    );
  };

  const toggleHazardItem = (categoryKey: string, itemLabel: string) => {
    setSelectedHazards((prev) => {
      const current = prev[categoryKey] || [];
      const next = current.includes(itemLabel)
        ? current.filter((x) => x !== itemLabel)
        : [...current, itemLabel];
      return { ...prev, [categoryKey]: next };
    });
  };

  const totalSelectedHazardCount = useMemo(() => {
    return Object.values(selectedHazards).reduce(
      (sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0),
      0
    );
  }, [selectedHazards]);

  // Seed Step 2 hazard rows from Step 1 selections without overwriting edited rows
  const goFromStep1ToStep2 = () => {
    setFormError(null);
    if (!activityDescription.trim()) {
      setFormError('يرجى إدخال وصف النشاط أو العملية قبل الانتقال للمرحلة التالية.');
      return;
    }
    if (!department.trim()) {
      setFormError('يرجى تحديد القسم المعني.');
      return;
    }
    if (!floor.trim()) {
      setFormError('يرجى تحديد الموقع / الدور.');
      return;
    }
    if (exposedGroups.length === 0) {
      setFormError('يرجى اختيار فئة واحدة على الأقل من الفئات المعرضة للخطر.');
      return;
    }

    const existingDescriptions = new Set(
      hazardRows.map((r) => r.hazardDescription.trim())
    );
    const newlySeeded: RiskHazardRow[] = [];

    for (const cat of HOTEL_HAZARD_CATEGORIES) {
      const picked = selectedHazards[cat.key] || [];
      const detail = (hazardDetails[cat.key] || '').trim();
      for (const itemLabel of picked) {
        const desc = detail
          ? `${cat.titleAr}: ${itemLabel} (${detail})`
          : `${cat.titleAr}: ${itemLabel}`;
        if (!existingDescriptions.has(desc)) {
          newlySeeded.push(
            createEmptyHazardRow({
              categoryKey: cat.key,
              hazardDescription: desc,
              targetDate: executionDate || getMakkahTodayDateStr(),
            })
          );
          existingDescriptions.add(desc);
        }
      }
    }

    setHazardRows((prev) => {
      const cleanedPrev = prev.filter((r) => r.hazardDescription.trim() !== '');
      const combined = [...cleanedPrev, ...newlySeeded];
      if (combined.length === 0) {
        return [
          createEmptyHazardRow({
            targetDate: executionDate || getMakkahTodayDateStr(),
          }),
        ];
      }
      return combined;
    });
    setActiveRowIndex(0);
    setStep(2);
  };

  const updateHazardRow = (
    idx: number,
    updater: (row: RiskHazardRow) => RiskHazardRow
  ) => {
    setHazardRows((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const next = updater(row);
        return {
          ...next,
          initialLevel: lookupRiskLevel(
            next.initialLikelihood,
            next.initialConsequence
          ),
          residualLevel: lookupRiskLevel(
            next.residualLikelihood,
            next.residualConsequence
          ),
        };
      })
    );
  };

  const toggleRowControlType = (idx: number, ctrl: RiskControlType) => {
    updateHazardRow(idx, (row) => {
      const exists = row.controlTypes.includes(ctrl);
      const next = exists
        ? row.controlTypes.filter((c) => c !== ctrl)
        : [...row.controlTypes, ctrl];
      return { ...row, controlTypes: next };
    });
  };

  const applyMatrixCellClick = (
    likelihood: RiskScoreValue,
    consequence: RiskScoreValue
  ) => {
    if (hazardRows.length === 0) return;
    const safeIdx = Math.min(activeRowIndex, hazardRows.length - 1);
    updateHazardRow(safeIdx, (row) =>
      matrixTargetMode === 'initial'
        ? {
            ...row,
            initialLikelihood: likelihood,
            initialConsequence: consequence,
          }
        : {
            ...row,
            residualLikelihood: likelihood,
            residualConsequence: consequence,
          }
    );
  };

  const goFromStep2ToStep3 = () => {
    setFormError(null);
    if (hazardRows.length === 0) {
      setFormError('يرجى إضافة خطر واحد على الأقل وتقييمه في مصفوفة 5×5.');
      return;
    }
    for (let i = 0; i < hazardRows.length; i++) {
      const row = hazardRows[i];
      if (!row.hazardDescription.trim()) {
        setFormError(`يرجى إدخال وصف الخطر في الصف رقم ${i + 1}.`);
        return;
      }
      if (!row.controlTypes || row.controlTypes.length === 0) {
        setFormError(`يرجى اختيار نوع سيطرة واحد على الأقل للخطر رقم ${i + 1}.`);
        return;
      }
      if (
        needsLowerControlJustification(row.controlTypes) &&
        !(row.lowerControlJustification || '').trim()
      ) {
        setFormError(
          `يرجى توضيح سبب عدم استخدام سيطرة أعلى للخطر رقم ${i + 1} عند الاكتفاء بالإدارة أو معدات الحماية الشخصية (PPE).`
        );
        return;
      }
      if (!row.controlMeasures.trim()) {
        setFormError(`يرجى إدخال تدابير السيطرة والتحكم للخطر رقم ${i + 1}.`);
        return;
      }
      if (!row.responsiblePerson.trim()) {
        setFormError(`يرجى تحديد المسؤول عن التنفيذ للخطر رقم ${i + 1}.`);
        return;
      }
    }
    setStep(3);
  };

  const liveRiskSummary = useMemo(
    () => computeAssessmentRiskSummary(hazardRows),
    [hazardRows]
  );

  const handleSaveAssessment = async () => {
    if (saving) return;
    setFormError(null);
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const summary = computeAssessmentRiskSummary(hazardRows);
      const existingRec = editingRecordId
        ? records.find((r) => r.id === editingRecordId)
        : undefined;

      // Determine status & approvals based on role + risk level routing rules:
      // - Low / Medium: finalized directly by Supervisor (`approved_by_supervisor`) or Manager
      // - High / Extreme: requires Safety Manager approval & official digital stamp (`approved_by_manager`)
      let status: RiskAssessmentRecord['status'] = 'pending_supervisor';
      let supervisorApprovedById = existingRec?.supervisorApprovedById;
      let supervisorApprovedByName = existingRec?.supervisorApprovedByName;
      let supervisorApprovedAt = existingRec?.supervisorApprovedAt;
      let managerApprovedById = existingRec?.managerApprovedById;
      let managerApprovedByName = existingRec?.managerApprovedByName;
      let managerApprovedAt = existingRec?.managerApprovedAt;
      let managerStamp = existingRec?.managerStamp;

      if (isManager) {
        status = 'approved_by_manager';
        managerApprovedById = currentUser.id;
        managerApprovedByName = assessorDisplayName;
        managerApprovedAt = nowIso;
        managerStamp = buildOfficialStamp(currentUser, 'executive', nowIso);
      } else if (isSupervisor) {
        supervisorApprovedById = currentUser.id;
        supervisorApprovedByName = assessorDisplayName;
        supervisorApprovedAt = nowIso;
        if (summary.requiresManagerApproval) {
          status = 'pending_manager';
        } else {
          status = 'approved_by_supervisor';
        }
      } else {
        status = 'pending_supervisor';
      }

      const finalId =
        editingRecordId || draftId || generateNextRiskAssessmentId(records);

      const record: RiskAssessmentRecord = {
        id: finalId,
        assessmentType,
        executionDate: executionDate || getMakkahTodayDateStr(),
        nextReviewDate:
          nextReviewDate || addMonthsIsoDate(getMakkahTodayDateStr(), 6),
        department: department.trim(),
        floor: floor.trim(),
        areaDetail: (() => {
          const cleanCustom = areaDetail.trim();
          if (selectedFloorArea === CUSTOM_AREA_OPTION) {
            return cleanCustom || undefined;
          }
          if (isTechnicalRoomArea(selectedFloorArea)) {
            const parts = [selectedFloorArea];
            if (techRoomZone) parts.push(techRoomZone);
            if (cleanCustom) parts.push(cleanCustom);
            return parts.join(' — ');
          }
          if (selectedFloorArea) {
            return cleanCustom
              ? `${selectedFloorArea} — ${cleanCustom}`
              : selectedFloorArea;
          }
          return cleanCustom || undefined;
        })(),
        activityDescription: activityDescription.trim(),
        assessorId: existingRec?.assessorId || currentUser.id,
        assessorName: existingRec?.assessorName || assessorDisplayName,
        assessorRole:
          existingRec?.assessorRole || getRoleLabel('ar', currentUser.role),
        participants: participants.trim() || undefined,
        exposedGroups,
        selectedHazards,
        hazardDetails,
        chemicalNameSds: chemicalNameSds.trim() || undefined,
        hazardRows,
        highestInitialLevel: summary.highestInitialLevel,
        highestResidualLevel: summary.highestResidualLevel,
        overallRiskLevel: summary.overallRiskLevel,
        reviewControlsEffective,
        reviewChangesIntroduced,
        reviewAdditionalNeeded,
        reviewDetails: reviewDetails.trim() || undefined,
        status,
        requiresManagerApproval: summary.requiresManagerApproval,
        supervisorApprovedById,
        supervisorApprovedByName,
        supervisorApprovedAt,
        supervisorNote: existingRec?.supervisorNote,
        managerApprovedById,
        managerApprovedByName,
        managerApprovedAt,
        managerNote: existingRec?.managerNote,
        managerStamp,
        linkedTaskId: linkedTaskId || existingRec?.linkedTaskId || undefined,
        createdById: existingRec?.createdById || currentUser.id,
        createdByName: existingRec?.createdByName || assessorDisplayName,
        createdAt: existingRec?.createdAt || nowIso,
        updatedAt: nowIso,
      };

      const res = await saveRiskAssessmentToFirestore(record);
      if (!res.ok) {
        if (res.permissionDenied) {
          setPermissionDenied(true);
        }
        const reasonDetail = res.permissionDenied
          ? 'صلاحيات قاعدة البيانات مرفوضة (permission-denied)'
          : res.error || '';
        const errMessage = reasonDetail
          ? `تعذر الحفظ في السحابة، يرجى التحقق من الاتصال والمحاولة مرة أخرى (${reasonDetail}).`
          : 'تعذر الحفظ في السحابة، يرجى التحقق من الاتصال والمحاولة مرة أخرى.';
        setFormError(errMessage);
        onToast?.(errMessage, 'warning');
        return;
      }

      setRecords((prev) => {
        const filtered = prev.filter((item) => item.id !== record.id);
        return [record, ...filtered];
      });
      setPermissionDenied(false);
      if (record.linkedTaskId && onAssessmentSaved) {
        await onAssessmentSaved(record);
      }
      onToast?.(
        record.linkedTaskId
          ? `تم حفظ تقييم المخاطر (${record.id}) وربطه بالمهمة (${record.linkedTaskId}) ورفعه للمراجعة بنجاح.`
          : `تم حفظ تقييم المخاطر (${record.id}) بنجاح.`,
        'success'
      );

      setLinkedTaskId('');
      setMode('list');
      setSelectedRecord(record);
    } finally {
      setSaving(false);
    }
  };

  const handleApproveRecord = async (
    rec: RiskAssessmentRecord,
    action: 'supervisor_finalize' | 'supervisor_escalate' | 'manager_stamp'
  ) => {
    if (approving) return;
    setApproving(true);
    try {
      const nowIso = new Date().toISOString();
      const noteClean = approvalNote.trim() || undefined;
      const updated: RiskAssessmentRecord = {
        ...rec,
        updatedAt: nowIso,
      };

      if (action === 'supervisor_finalize') {
        updated.status = 'approved_by_supervisor';
        updated.supervisorApprovedById = currentUser.id;
        updated.supervisorApprovedByName = assessorDisplayName;
        updated.supervisorApprovedAt = nowIso;
        updated.supervisorNote = noteClean;
      } else if (action === 'supervisor_escalate') {
        updated.status = 'pending_manager';
        updated.supervisorApprovedById = currentUser.id;
        updated.supervisorApprovedByName = assessorDisplayName;
        updated.supervisorApprovedAt = nowIso;
        updated.supervisorNote = noteClean;
      } else {
        updated.status = 'approved_by_manager';
        updated.managerApprovedById = currentUser.id;
        updated.managerApprovedByName = assessorDisplayName;
        updated.managerApprovedAt = nowIso;
        updated.managerNote = noteClean;
        updated.managerStamp = buildOfficialStamp(
          currentUser,
          'executive',
          nowIso
        );
      }

      const res = await saveRiskAssessmentToFirestore(updated);
      if (!res.ok) {
        if (res.permissionDenied) {
          setPermissionDenied(true);
        }
        const reasonDetail = res.permissionDenied
          ? 'صلاحيات قاعدة البيانات مرفوضة (permission-denied)'
          : res.error || '';
        const errMessage = reasonDetail
          ? `تعذر حفظ الاعتماد في السحابة، يرجى التحقق من الاتصال والمحاولة مرة أخرى (${reasonDetail}).`
          : 'تعذر حفظ الاعتماد في السحابة، يرجى التحقق من الاتصال والمحاولة مرة أخرى.';
        onToast?.(errMessage, 'warning');
        return;
      }

      setRecords((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item))
      );
      setSelectedRecord(updated);
      setApprovalNote('');
      setPermissionDenied(false);
      onToast?.(
        action === 'manager_stamp'
          ? `تم اعتماد وختم تقييم المخاطر (${updated.id}) من مدير السلامة.`
          : action === 'supervisor_escalate'
            ? `تمت مراجعة المشرف ورفع التقييم (${updated.id}) لمدير السلامة للاعتماد والختم.`
            : `تم اعتماد تقييم المخاطر (${updated.id}) من المشرف.`,
        'success'
      );
    } finally {
      setApproving(false);
    }
  };

  const handleOpenDispatchModal = () => {
    setDispatchAssigneeIds([]);
    setDispatchFloor(orderedFloors[0] || 'P11');
    setDispatchShift(detectActiveShift());
    setDispatchPriority('medium');
    setDispatchDueDate(getMakkahTodayDateStr());
    setDispatchActivity('');
    setDispatchError(null);
    setDispatchModalOpen(true);
  };

  const handleSubmitDispatchTask = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!onDispatchTask || dispatchSubmitting) return;
    setDispatchError(null);
    if (dispatchAssigneeIds.length === 0) {
      setDispatchError('يرجى اختيار موظف واحد على الأقل لإسناد مهمة التقييم.');
      return;
    }
    if (!dispatchFloor) {
      setDispatchError('يرجى تحديد الدور / الموقع.');
      return;
    }

    const cleanActivity = dispatchActivity.trim();
    const floorLabel = getOfficialFieldFloorLabel(dispatchFloor);
    const titleText = cleanActivity
      ? `إجراء تقييم مخاطر HSE — ${cleanActivity}`
      : `إجراء تقييم مخاطر HSE — الدور ${dispatchFloor}`;
    const instructionsText = [
      'يرجى فتح شاشة «تقييم المخاطر (HSE)» وتنفيذ تقييم مخاطر وفق مصفوفة 5×5 وتدابير السيطرة ثم حفظه للرفع والاعتماد.',
      `الموقع / الدور: ${formatOfficialFieldFloorOption(dispatchFloor)}`,
      cleanActivity ? `النشاط / العملية المطلوب تقييمها: ${cleanActivity}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    setDispatchSubmitting(true);
    try {
      await onDispatchTask({
        title: titleText,
        floors: [dispatchFloor],
        locationZone: floorLabel || `الدور ${dispatchFloor}`,
        area: cleanActivity || floorLabel || `الدور ${dispatchFloor}`,
        priority: dispatchPriority,
        shift: dispatchShift,
        assignedToIds: dispatchAssigneeIds,
        dueDate: dispatchDueDate || getMakkahTodayDateStr(),
        instructions: instructionsText,
        deliveryChannel: 'not_sent',
        taskKind: 'risk_assessment',
      });
      setDispatchModalOpen(false);
      onToast?.(
        `تم إرسال مهمة تقييم المخاطر (HSE) إلى ${dispatchAssigneeIds.length} موظف بنجاح.`,
        'success'
      );
    } finally {
      setDispatchSubmitting(false);
    }
  };

  const riskCounts = useMemo(() => {
    const counts: Record<'all' | RiskLevel, number> = {
      all: records.length,
      low: 0,
      medium: 0,
      high: 0,
      extreme: 0,
    };
    for (const rec of records) {
      counts[rec.overallRiskLevel] = (counts[rec.overallRiskLevel] || 0) + 1;
    }
    return counts;
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((rec) => {
      if (riskFilter !== 'all' && rec.overallRiskLevel !== riskFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        rec.id,
        rec.activityDescription,
        rec.department,
        rec.floor,
        rec.areaDetail || '',
        rec.assessorName,
        getRiskAssessmentTypeLabel(rec.assessmentType),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [records, searchQuery, riskFilter]);

  const canEditRecord = (rec: RiskAssessmentRecord): boolean => {
    if (rec.status === 'approved_by_manager') return false;
    if (isManager || isSupervisor) return true;
    return (
      rec.createdById === currentUser.id && rec.status === 'pending_supervisor'
    );
  };

  return (
    <div dir="rtl" className="w-full max-w-full min-w-0 overflow-x-hidden space-y-4 sm:space-y-5 pb-6">
      {/* Dark Olive Header Card matching Pullman Zamzam Makkah Identity */}
      <div className="rounded-2xl bg-[#47524A] text-white p-4 sm:p-5 border border-[#3B443B] shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 min-w-0">
            <div className="shrink-0">
              <PullmanLogo variant="dark" size="sm" showDepartment />
            </div>
            <div className="min-w-0 border-t sm:border-t-0 sm:border-s border-white/15 pt-2.5 sm:pt-0 sm:ps-4">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-extrabold text-white tracking-tight">
                  تقييم المخاطر (HSE)
                </h1>
              </div>
              <p className="text-xs sm:text-sm text-[#DCE5DD] mt-1 leading-relaxed">
                تحديد الأخطار الفندقية وتقييمها عبر مصفوفة 5×5 وتطبيق هرم السيطرة والتحكم مع الاعتماد الرقمي.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {mode === 'list' ? (
              <>
                <button
                  type="button"
                  onClick={startNewAssessment}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 shadow-sm border border-[#4ADE80]/40 transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>تقييم مخاطر جديد</span>
                </button>
                {canDispatchAsTask && (
                  <button
                    type="button"
                    onClick={handleOpenDispatchModal}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white/12 hover:bg-white/20 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 border border-white/20 transition cursor-pointer"
                  >
                    <Send className="w-4 h-4 text-[#4ADE80]" />
                    <span>إرسال كمهمة لموظف</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void fetchRecords(true)}
                  disabled={refreshing}
                  aria-label="تحديث القائمة"
                  className="min-h-[42px] min-w-[42px] px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 inline-flex items-center justify-center transition cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`}
                  />
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMode('list');
                  setFormError(null);
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-white/12 hover:bg-white/20 text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 border border-white/20 transition cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>العودة إلى سجل التقييمات</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Subtle notice if Firestore rule for risk_assessments is not enabled yet */}
      {permissionDenied && (
        <div className="rounded-xl bg-amber-50 border border-amber-300 text-amber-950 p-3.5 text-xs sm:text-sm flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <span className="font-extrabold">تنبيه صلاحيات قاعدة البيانات:</span>{' '}
            المجموعة <span className="font-mono font-bold">risk_assessments</span>{' '}
            غير مدرجة بعد ضمن قواعد <span className="font-mono font-bold">firestore.rules</span>؛
            يتم حفظ السجلات محلياً بشكل آمن لحين اعتماد إضافة القاعدة للمزامنة السحابية.
          </p>
        </div>
      )}

      {/* Concise network / cloud read error notice */}
      {!permissionDenied && loadError && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 text-rose-900 p-3.5 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span className="font-extrabold">
              تعذّر تحديث سجل تقييم المخاطر من السحابة — تأكد من الاتصال.
            </span>
          </div>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void fetchRecords(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-rose-100 text-rose-800 border border-rose-300 text-xs font-extrabold transition cursor-pointer shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>إعادة المحاولة</span>
          </button>
        </div>
      )}

      {/* ==================== LIST VIEW ==================== */}
      {mode === 'list' && (
        <div className="space-y-4">
          {/* Compact KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl bg-white border border-[#DCE3DC] p-3.5 shadow-2xs">
              <p className="text-[11px] font-bold text-[#5A655A]">إجمالي التقييمات</p>
              <p className="text-2xl font-black text-[#1E251E] font-mono-tabular mt-1">
                {riskCounts.all}
              </p>
            </div>
            <div className="rounded-xl bg-white border border-[#DCE3DC] p-3.5 shadow-2xs">
              <p className="text-[11px] font-bold text-orange-800">
                بالغ / شديد الخطورة
              </p>
              <p className="text-2xl font-black text-red-700 font-mono-tabular mt-1">
                {riskCounts.high + riskCounts.extreme}
              </p>
            </div>
            <div className="rounded-xl bg-white border border-[#DCE3DC] p-3.5 shadow-2xs">
              <p className="text-[11px] font-bold text-amber-800">
                بانتظار الاعتماد
              </p>
              <p className="text-2xl font-black text-amber-700 font-mono-tabular mt-1">
                {
                  records.filter(
                    (r) =>
                      r.status === 'pending_supervisor' ||
                      r.status === 'pending_manager'
                  ).length
                }
              </p>
            </div>
            <div className="rounded-xl bg-white border border-[#DCE3DC] p-3.5 shadow-2xs">
              <p className="text-[11px] font-bold text-[#15803D]">
                معتمدة ومكتملة
              </p>
              <p className="text-2xl font-black text-[#15803D] font-mono-tabular mt-1">
                {
                  records.filter(
                    (r) =>
                      r.status === 'approved_by_supervisor' ||
                      r.status === 'approved_by_manager'
                  ).length
                }
              </p>
            </div>
          </div>

          {/* Search & Risk-Level Filter Pills */}
          <div className="rounded-2xl bg-white border border-[#DCE3DC] p-3.5 sm:p-4 shadow-2xs space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#5A655A] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث برقم التقييم (RA-...) أو النشاط أو القسم أو الدور أو المنفذ..."
                className="w-full ps-10 pe-4 py-2.5 rounded-xl border border-[#D8DFD8] bg-[#F8FAF8] text-sm text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:bg-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {RISK_FILTER_OPTIONS.map((opt) => {
                const active = riskFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setRiskFilter(opt.value)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border transition cursor-pointer inline-flex items-center gap-1.5 ${
                      active
                        ? 'bg-[#47524A] text-white border-[#47524A] shadow-2xs'
                        : 'bg-[#F4F6F4] text-[#3B443B] border-[#DCE3DC] hover:bg-[#EEFBF2]'
                    }`}
                  >
                    <span>{opt.labelAr}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono-tabular ${
                        active
                          ? 'bg-white/20 text-[#4ADE80]'
                          : 'bg-white text-[#5A655A]'
                      }`}
                    >
                      {riskCounts[opt.value]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Saved Assessments List */}
          {loading ? (
            <div className="rounded-2xl bg-white border border-[#DCE3DC] p-10 text-center text-sm font-bold text-[#5A655A]">
              جارٍ تحميل سجل تقييمات المخاطر...
            </div>
          ) : filteredRecords.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#DCE3DC] p-8 sm:p-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#EEFBF2] border border-[#BBF7D0] text-[#15803D] flex items-center justify-center mx-auto">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <h3 className="text-base font-extrabold text-[#1E251E]">
                {records.length === 0
                  ? 'لا توجد تقييمات مخاطر محفوظة بعد'
                  : 'لا توجد نتائج مطابقة للبحث أو التصفية'}
              </h3>
              <p className="text-xs sm:text-sm text-[#5A655A] max-w-md mx-auto">
                يمكنك إنشاء تقييم مخاطر جديد وفق مصفوفة 5×5 وحفظه مباشرة دون طباعة أو أوراق.
              </p>
              <div>
                <button
                  type="button"
                  onClick={startNewAssessment}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs sm:text-sm font-extrabold inline-flex items-center gap-2 transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>تقييم مخاطر جديد</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {filteredRecords.map((rec) => {
                const overallMeta = RISK_LEVEL_META[rec.overallRiskLevel];
                const residualMeta = RISK_LEVEL_META[rec.highestResidualLevel];
                const statusInfo = getRiskStatusLabel(rec.status);

                return (
                  <div
                    key={rec.id}
                    className="rounded-2xl bg-white border border-[#DCE3DC] hover:border-[#47524A]/40 p-4 shadow-2xs transition"
                  >
                    <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                      <div className="min-w-0 space-y-2 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-md bg-[#47524A] text-white text-xs font-extrabold font-mono-tabular">
                            {rec.id}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-md bg-[#F4F6F4] border border-[#DCE3DC] text-[#3B443B] text-xs font-bold">
                            {getRiskAssessmentTypeLabel(rec.assessmentType)}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-md border text-xs font-extrabold ${overallMeta.badgeClass}`}
                          >
                            الأعلى: {overallMeta.labelAr}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-md border text-xs font-extrabold ${statusInfo.badgeClass}`}
                          >
                            {statusInfo.labelAr}
                          </span>
                          {rec.linkedTaskId && (
                            <span className="px-2 py-0.5 rounded-md bg-[#EEFBF2] border border-[#86EFAC] text-[#15803D] text-[11px] font-extrabold font-mono-tabular">
                              مهمة: {rec.linkedTaskId}
                            </span>
                          )}
                        </div>

                        <h3 className="text-sm sm:text-base font-extrabold text-[#1E251E] leading-snug">
                          {rec.activityDescription}
                        </h3>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#5A655A]">
                          <span className="inline-flex items-center gap-1 font-bold">
                            <Building2 className="w-3.5 h-3.5 text-[#15803D]" />
                            {rec.department} · الدور {rec.floor}
                            {rec.areaDetail ? ` (${rec.areaDetail})` : ''}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3.5 h-3.5 text-[#5A655A]" />
                            المنفذ: {rec.assessorName}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-[#5A655A]" />
                            <span>التنفيذ:</span>
                            <span dir="ltr" className="inline-block font-mono-tabular">
                              {formatIsoDateYmd(rec.executionDate)}
                            </span>
                            <span>· المراجعة:</span>
                            <span dir="ltr" className="inline-block font-mono-tabular">
                              {formatIsoDateYmd(rec.nextReviewDate)}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-1 font-bold">
                            الأخطار: {rec.hazardRows.length} · المتبقية:{' '}
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[11px] ${residualMeta.badgeClass}`}
                            >
                              {residualMeta.labelAr}
                            </span>
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0 pt-1 md:pt-0">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedRecord(rec);
                            setApprovalNote('');
                          }}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#47524A] hover:bg-[#3B443B] text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>عرض التفاصيل</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShareRecord(rec)}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>واتساب / بطاقة</span>
                        </button>
                        {canEditRecord(rec) && (
                          <button
                            type="button"
                            onClick={() => startEditAssessment(rec)}
                            className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#F4F6F4] hover:bg-[#EEFBF2] text-[#3B443B] border border-[#DCE3DC] text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>تعديل</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== 3-STEP STEPPER FORM ==================== */}
      {mode === 'form' && (
        <div className="w-full max-w-full min-w-0 overflow-x-hidden space-y-4">
          {/* Stepper Indicator */}
          <div className="w-full max-w-full min-w-0 overflow-x-hidden rounded-2xl bg-white border border-[#DCE3DC] p-3.5 sm:p-4 shadow-2xs">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pb-2.5 border-b border-[#E6ECE7] min-w-0">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="px-2.5 py-1 rounded-lg bg-[#47524A] text-[#4ADE80] text-xs font-black font-mono-tabular shrink-0">
                  {draftId}
                </span>
                {linkedTaskId && (
                  <span className="px-2.5 py-1 rounded-lg bg-[#EEFBF2] border border-[#86EFAC] text-[#15803D] text-xs font-extrabold font-mono-tabular shrink-0">
                    مرتبط بالمهمة: {linkedTaskId}
                  </span>
                )}
                <span className="text-xs sm:text-sm font-extrabold text-[#1E251E] break-words min-w-0">
                  {editingRecordId ? 'تعديل تقييم مخاطر' : 'إنشاء تقييم مخاطر جديد'}
                </span>
              </div>
              <span className="text-xs font-bold text-[#5A655A] shrink-0">
                المرحلة {step} من 3
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full max-w-full min-w-0">
              {[
                { num: 1 as const, label: '1. البيانات وتحديد الأخطار' },
                { num: 2 as const, label: '2. مصفوفة 5×5 وخطة السيطرة' },
                { num: 3 as const, label: '3. المراجعة والحفظ' },
              ].map((s) => {
                const isCurrent = step === s.num;
                const isDone = step > s.num;
                return (
                  <button
                    key={s.num}
                    type="button"
                    onClick={() => {
                      if (s.num < step) {
                        setFormError(null);
                        setStep(s.num);
                      } else if (s.num === 2 && step === 1) {
                        goFromStep1ToStep2();
                      } else if (s.num === 3 && step === 2) {
                        goFromStep2ToStep3();
                      }
                    }}
                    className={`w-full max-w-full min-w-0 px-2.5 py-2.5 rounded-xl border text-xs font-extrabold text-center leading-snug break-words transition cursor-pointer ${
                      isCurrent
                        ? 'bg-[#47524A] text-white border-[#47524A] shadow-2xs'
                        : isDone
                          ? 'bg-[#EEFBF2] text-[#15803D] border-[#86EFAC]'
                          : 'bg-[#F4F6F4] text-[#5A655A] border-[#DCE3DC]'
                    }`}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>

          {formError && (
            <div className="w-full max-w-full min-w-0 rounded-xl bg-red-50 border border-red-300 text-red-900 p-3.5 text-xs sm:text-sm font-bold flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span className="min-w-0 break-words">{formError}</span>
            </div>
          )}

          {/* ---------- STEP 1: Metadata & Hazard Identification ---------- */}
          {step === 1 && (
            <div className="w-full max-w-full min-w-0 overflow-x-hidden space-y-4">
              <div className="w-full max-w-full min-w-0 overflow-x-hidden rounded-2xl bg-white border border-[#DCE3DC] p-4 sm:p-5 shadow-2xs space-y-4">
                <h2 className="text-sm sm:text-base font-extrabold text-[#1E251E] flex items-center gap-2 min-w-0">
                  <ClipboardCheck className="w-4 h-4 text-[#15803D] shrink-0" />
                  <span className="min-w-0 break-words">بيانات التقييم والموقع</span>
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 w-full max-w-full min-w-0">
                  <div className="w-full max-w-full min-w-0">
                    <label className="block text-xs font-bold text-[#3B443B] mb-1">
                      نوع التقييم *
                    </label>
                    <select
                      value={assessmentType}
                      onChange={(e) =>
                        setAssessmentType(e.target.value as RiskAssessmentType)
                      }
                      className="w-full max-w-full min-w-0 px-3 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-sm font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                    >
                      {RISK_ASSESSMENT_TYPES.map((tOpt) => (
                        <option key={tOpt.value} value={tOpt.value}>
                          {tOpt.labelAr}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="w-full max-w-full min-w-0">
                    <label className="block text-xs font-bold text-[#3B443B] mb-1">
                      تاريخ التنفيذ *
                    </label>
                    <input
                      type="date"
                      value={executionDate}
                      onChange={(e) => setExecutionDate(e.target.value)}
                      className="w-full max-w-full min-w-0 px-3 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-sm font-mono-tabular"
                    />
                  </div>

                  <div className="w-full max-w-full min-w-0">
                    <label className="block text-xs font-bold text-[#3B443B] mb-1">
                      تاريخ المراجعة القادمة *
                    </label>
                    <input
                      type="date"
                      value={nextReviewDate}
                      onChange={(e) => setNextReviewDate(e.target.value)}
                      className="w-full max-w-full min-w-0 px-3 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-sm font-mono-tabular"
                    />
                  </div>

                  <div className="w-full max-w-full min-w-0">
                    <label className="block text-xs font-bold text-[#3B443B] mb-1">
                      القسم المعني *
                    </label>
                    <select
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                      className="w-full max-w-full min-w-0 px-3 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-sm font-bold text-[#1E251E]"
                    >
                      {mergedDepartments.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {(() => {
                  const floorAreas = getAreasForRiskFloor(floor);
                  const isTechSelected = isTechnicalRoomArea(selectedFloorArea);
                  const showInlineRoomField =
                    FLOORS_WITH_INLINE_ROOM_INPUT.has(
                      String(floor || '').trim().toUpperCase()
                    ) &&
                    selectedFloorArea !== CUSTOM_AREA_OPTION &&
                    !isTechSelected;
                  const showManualAreaInput =
                    selectedFloorArea === CUSTOM_AREA_OPTION;

                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start w-full max-w-full min-w-0">
                      <div className="w-full max-w-full min-w-0">
                        <label className="block text-xs font-bold text-[#3B443B] mb-1">
                          الموقع / الدور *
                        </label>
                        <select
                          value={floor}
                          onChange={(e) => {
                            const nextFloor = e.target.value;
                            setFloor(nextFloor);
                            setSelectedFloorArea('');
                            setTechRoomZone('');
                            setAreaDetail('');
                          }}
                          className="w-full max-w-full min-w-0 px-3 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-sm font-bold text-[#1E251E]"
                        >
                          {orderedFloors.map((fl) => (
                            <option key={fl} value={fl}>
                              {formatShortRiskFloorLabel(fl)}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="w-full max-w-full min-w-0">
                        <label className="block text-xs font-bold text-[#3B443B] mb-1">
                          المنطقة / الغرفة المحددة (اختياري)
                        </label>
                        <select
                          value={selectedFloorArea}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setSelectedFloorArea(nextVal);
                            if (isTechnicalRoomArea(nextVal)) {
                              setTechRoomZone((prev) => prev || 'Zone 1');
                              setAreaDetail('');
                            } else {
                              setTechRoomZone('');
                              if (
                                nextVal !== CUSTOM_AREA_OPTION &&
                                !FLOORS_WITH_INLINE_ROOM_INPUT.has(
                                  String(floor || '').trim().toUpperCase()
                                )
                              ) {
                                setAreaDetail('');
                              }
                            }
                          }}
                          className="w-full max-w-full min-w-0 px-3 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-sm font-bold text-[#1E251E]"
                        >
                          <option value="">اختر المنطقة...</option>
                          {floorAreas.map((areaName) => (
                            <option key={areaName} value={areaName}>
                              {areaName}
                            </option>
                          ))}
                          <option value={CUSTOM_AREA_OPTION}>
                            أخرى (تحديد يدوي)
                          </option>
                        </select>

                        {isTechSelected && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-full min-w-0 mt-2">
                            <div className="w-full max-w-full min-w-0">
                              <select
                                aria-label="Zone"
                                value={techRoomZone}
                                onChange={(e) =>
                                  setTechRoomZone(
                                    e.target.value as '' | 'Zone 1' | 'Zone 2'
                                  )
                                }
                                className="w-full max-w-full min-w-0 px-3 py-2 rounded-xl border border-[#C6D8C8] bg-[#F8FAF8] text-xs font-bold text-[#1E251E]"
                              >
                                <option value="">اختر Zone...</option>
                                {HOTEL_LOCATION_ZONES.map((z) => (
                                  <option key={z.value} value={z.value}>
                                    {z.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="w-full max-w-full min-w-0">
                              <input
                                type="text"
                                value={areaDetail}
                                onChange={(e) => setAreaDetail(e.target.value)}
                                placeholder="ملاحظة / تفاصيل الغرفة (اختياري)"
                                className="w-full max-w-full min-w-0 px-3 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-semibold text-[#1E251E]"
                              />
                            </div>
                            {selectedFloorArea === ELECTRICAL_ROOM_AREA && (
                              <p className="sm:col-span-2 text-[11px] font-bold text-[#166534]">
                                نظام الإخماد المعتمد للغرف الكهربائية: FM-200
                              </p>
                            )}
                          </div>
                        )}

                        {(showManualAreaInput || showInlineRoomField) && (
                          <input
                            type="text"
                            value={areaDetail}
                            onChange={(e) => setAreaDetail(e.target.value)}
                            placeholder={
                              showInlineRoomField
                                ? 'رقم الغرفة أو الموقع الفرعي (اختياري) — مثال: غرفة 101'
                                : 'مثال: غرفة 1405 / ممر الخدمة / غرفة الغلايات'
                            }
                            className="w-full max-w-full min-w-0 mt-2 px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-sm"
                          />
                        )}
                      </div>
                    </div>
                  );
                })()}

                <div className="w-full max-w-full min-w-0">
                  <label className="block text-xs font-bold text-[#3B443B] mb-1">
                    وصف النشاط أو العملية *
                  </label>
                  <textarea
                    rows={2}
                    value={activityDescription}
                    onChange={(e) => setActivityDescription(e.target.value)}
                    placeholder="مثال: أعمال صيانة وحدات التكييف المركزية وتنظيف الفلاتر أو تشغيل مطبخ الحلواني في أوقات الذروة..."
                    className="w-full max-w-full min-w-0 px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 w-full max-w-full min-w-0">
                  <div className="w-full max-w-full min-w-0">
                    <label className="block text-xs font-bold text-[#3B443B] mb-1">
                      منفذ التقييم
                    </label>
                    <div className="w-full max-w-full min-w-0 px-3.5 py-2.5 rounded-xl border border-[#E6ECE7] bg-[#F4F6F4] text-sm font-extrabold text-[#1E251E] break-words">
                      {assessorDisplayName} ({getRoleLabel('ar', currentUser.role)})
                    </div>
                  </div>
                  <div className="w-full max-w-full min-w-0">
                    <label className="block text-xs font-bold text-[#3B443B] mb-1">
                      المشاركون في التقييم (اختياري)
                    </label>
                    <input
                      type="text"
                      value={participants}
                      onChange={(e) => setParticipants(e.target.value)}
                      placeholder="أسماء المشاركين من الأقسام أو المقاولين..."
                      className="w-full max-w-full min-w-0 px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-sm"
                    />
                  </div>
                </div>

                {/* Exposed Groups */}
                <div dir="rtl" className="w-full text-start">
                  <label className="block text-xs font-bold text-[#3B443B] mb-2">
                    الفئات المعرضة للخطر *
                  </label>
                  <div dir="rtl" className="flex flex-wrap justify-start gap-2 w-full">
                    {RISK_EXPOSED_GROUPS.map((grp) => {
                      const active = exposedGroups.includes(grp.value);
                      return (
                        <button
                          key={grp.value}
                          type="button"
                          onClick={() => toggleExposedGroup(grp.value)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer inline-flex items-center gap-1.5 ${
                            active
                              ? 'bg-[#47524A] text-white border-[#47524A]'
                              : 'bg-[#F4F6F4] text-[#3B443B] border-[#DCE3DC] hover:bg-[#EEFBF2]'
                          }`}
                        >
                          {active && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#4ADE80]" />
                          )}
                          <span>{grp.labelAr}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 7 Hotel Hazard Categories Checklist */}
              <div className="w-full max-w-full min-w-0 overflow-x-hidden rounded-2xl bg-white border border-[#DCE3DC] p-4 sm:p-5 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <h2 className="text-sm sm:text-base font-extrabold text-[#1E251E] flex items-center gap-2 min-w-0">
                    <ShieldAlert className="w-4 h-4 text-[#15803D] shrink-0" />
                    <span className="min-w-0 break-words">تحديد الأخطار الفندقية (7 فئات معتمدة)</span>
                  </h2>
                  <span className="px-2.5 py-1 rounded-lg bg-[#EEFBF2] border border-[#BBF7D0] text-[#15803D] text-xs font-extrabold shrink-0">
                    المحدد: {totalSelectedHazardCount} خطر
                  </span>
                </div>

                <div className="space-y-2.5">
                  {HOTEL_HAZARD_CATEGORIES.map((cat) => {
                    const picked = selectedHazards[cat.key] || [];
                    const isOpen = Boolean(expandedCategories[cat.key]);
                    return (
                      <div
                        key={cat.key}
                        className="rounded-xl border border-[#DCE3DC] bg-[#F8FAF8] overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedCategories((prev) => ({
                              ...prev,
                              [cat.key]: !isOpen,
                            }))
                          }
                          aria-expanded={isOpen}
                          className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-start bg-white hover:bg-[#F4F6F4] transition cursor-pointer"
                        >
                          <span className="text-xs sm:text-sm font-extrabold text-[#1E251E]">
                            {cat.titleAr}
                          </span>
                          <span className="inline-flex items-center gap-2 shrink-0">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[11px] font-extrabold ${
                                picked.length > 0
                                  ? 'bg-[#15803D] text-white'
                                  : 'bg-[#F4F6F4] border border-[#DCE3DC] text-[#5A655A]'
                              }`}
                            >
                              {picked.length} محدد
                            </span>
                            {isOpen ? (
                              <ChevronUp className="w-4 h-4 text-[#5A655A]" />
                            ) : (
                              <ChevronDown className="w-4 h-4 text-[#5A655A]" />
                            )}
                          </span>
                        </button>

                        {isOpen && (
                          <div
                            dir="rtl"
                            className="p-3.5 border-t border-[#E6ECE7] space-y-2.5 text-start"
                          >
                            <div
                              dir="rtl"
                              className="flex flex-wrap justify-start gap-2 w-full"
                            >
                              {cat.items.map((item) => {
                                const checked = picked.includes(item.labelAr);
                                return (
                                  <button
                                    key={item.key}
                                    type="button"
                                    onClick={() =>
                                      toggleHazardItem(cat.key, item.labelAr)
                                    }
                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer inline-flex items-center gap-1.5 ${
                                      checked
                                        ? 'bg-[#15803D] text-white border-[#15803D]'
                                        : 'bg-white text-[#3B443B] border-[#CBD5CC] hover:border-[#47524A]'
                                    }`}
                                  >
                                    {checked && (
                                      <CheckCircle2 className="w-3.5 h-3.5 text-[#4ADE80]" />
                                    )}
                                    <span>{item.labelAr}</span>
                                  </button>
                                );
                              })}
                            </div>

                            {picked.length > 0 && (
                              <div
                                dir="rtl"
                                className={`grid grid-cols-1 ${
                                  cat.hasChemicalSdsField ? 'sm:grid-cols-2' : ''
                                } gap-2.5 w-full max-w-full min-w-0`}
                              >
                                <input
                                  type="text"
                                  value={hazardDetails[cat.key] || ''}
                                  onChange={(e) =>
                                    setHazardDetails((prev) => ({
                                      ...prev,
                                      [cat.key]: e.target.value,
                                    }))
                                  }
                                  placeholder={`تفاصيل إضافية لـ ${cat.titleAr} (اختياري)...`}
                                  className="w-full max-w-full min-w-0 px-3 py-2 rounded-lg border border-[#D8DFD8] bg-white text-xs text-start"
                                />
                                {cat.hasChemicalSdsField && (
                                  <input
                                    type="text"
                                    value={chemicalNameSds}
                                    onChange={(e) =>
                                      setChemicalNameSds(e.target.value)
                                    }
                                    placeholder="اسم المادة الكيميائية / توفر نشرة السلامة (SDS)..."
                                    className="w-full max-w-full min-w-0 px-3 py-2 rounded-lg border border-[#D8DFD8] bg-white text-xs text-start"
                                  />
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={goFromStep1ToStep2}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-sm font-extrabold inline-flex items-center gap-2 shadow-sm transition cursor-pointer"
                >
                  <span>التالي: مصفوفة 5×5 وخطة السيطرة</span>
                  <ArrowLeft className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* ---------- STEP 2: 5x5 Matrix & Controls ---------- */}
          {step === 2 && (
            <div className="w-full max-w-full min-w-0 overflow-x-hidden space-y-4">
              {/* Interactive 5x5 Matrix Card */}
              <div className="w-full max-w-full min-w-0 overflow-x-hidden rounded-2xl bg-white border border-[#DCE3DC] p-4 sm:p-5 shadow-2xs space-y-3.5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 min-w-0">
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-extrabold text-[#1E251E] flex items-center gap-2 min-w-0">
                      <Layers className="w-4 h-4 text-[#15803D] shrink-0" />
                      <span className="min-w-0 break-words">مصفوفة تقييم المخاطر التفاعلية (5×5)</span>
                    </h2>
                    <p className="text-xs text-[#5A655A] mt-0.5">
                      اختر الخطر المستهدف أدناه ثم اضغط على الخلية المناسبة في المصفوفة لتحديث التقييم تلقائياً.
                    </p>
                  </div>

                  {hazardRows.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <select
                        value={Math.min(activeRowIndex, hazardRows.length - 1)}
                        onChange={(e) =>
                          setActiveRowIndex(Number(e.target.value))
                        }
                        className="w-full sm:w-auto max-w-full sm:max-w-[200px] min-w-0 px-2.5 py-1.5 rounded-lg border border-[#D8DFD8] bg-[#F8FAF8] text-xs font-extrabold text-[#1E251E]"
                      >
                        {hazardRows.map((row, i) => (
                          <option key={row.id} value={i}>
                            خطر #{i + 1}:{' '}
                            {(row.hazardDescription || 'بدون وصف').slice(0, 28)}
                          </option>
                        ))}
                      </select>

                      <div className="inline-flex rounded-lg border border-[#DCE3DC] bg-[#F4F6F4] p-0.5">
                        <button
                          type="button"
                          onClick={() => setMatrixTargetMode('initial')}
                          className={`px-2.5 py-1 rounded-md text-xs font-extrabold cursor-pointer transition ${
                            matrixTargetMode === 'initial'
                              ? 'bg-[#47524A] text-white'
                              : 'text-[#3B443B]'
                          }`}
                        >
                          المخاطرة الأولية
                        </button>
                        <button
                          type="button"
                          onClick={() => setMatrixTargetMode('residual')}
                          className={`px-2.5 py-1 rounded-md text-xs font-extrabold cursor-pointer transition ${
                            matrixTargetMode === 'residual'
                              ? 'bg-[#15803D] text-white'
                              : 'text-[#3B443B]'
                          }`}
                        >
                          المخاطرة المتبقية
                        </button>
                      </div>

                      <span className="text-[11px] font-bold text-[#3B443B] bg-[#F8FAF8] border border-[#DCE3DC] px-2.5 py-1 rounded-lg">
                        اضغط على الخلية لتحديد:{' '}
                        <span
                          className={`font-extrabold ${
                            matrixTargetMode === 'initial'
                              ? 'text-[#47524A]'
                              : 'text-[#15803D]'
                          }`}
                        >
                          {matrixTargetMode === 'initial'
                            ? 'المخاطرة الأولية'
                            : 'المخاطرة المتبقية'}
                        </span>
                      </span>
                    </div>
                  )}
                </div>

                {/* Matrix Table */}
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] border-separate border-spacing-1 text-center">
                    <thead>
                      <tr>
                        <th className="p-2 rounded-lg bg-[#47524A] text-white text-[11px] font-extrabold">
                          الاحتمالية ↓ / العاقبة →
                        </th>
                        {CONSEQUENCE_LEVELS.map((c) => (
                          <th
                            key={c.value}
                            className="p-2 rounded-lg bg-[#F4F6F4] border border-[#DCE3DC] text-[11px] font-extrabold text-[#1E251E]"
                          >
                            <div>{c.value}</div>
                            <div className="text-[10px] font-bold text-[#5A655A]">
                              {c.labelAr}
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {[...LIKELIHOOD_LEVELS].reverse().map((l) => {
                        const activeRow =
                          hazardRows[
                            Math.min(activeRowIndex, Math.max(0, hazardRows.length - 1))
                          ];
                        return (
                          <tr key={l.value}>
                            <th className="p-2 rounded-lg bg-[#F4F6F4] border border-[#DCE3DC] text-[11px] font-extrabold text-[#1E251E] text-start">
                              <span className="font-mono-tabular me-1">
                                {l.value}.
                              </span>
                              {l.labelAr}
                            </th>
                            {CONSEQUENCE_LEVELS.map((c) => {
                              const level = lookupRiskLevel(l.value, c.value);
                              const meta = RISK_LEVEL_META[level];
                              const isSelectedCell =
                                Boolean(activeRow) &&
                                (matrixTargetMode === 'initial'
                                  ? activeRow.initialLikelihood === l.value &&
                                    activeRow.initialConsequence === c.value
                                  : activeRow.residualLikelihood === l.value &&
                                    activeRow.residualConsequence === c.value);

                              return (
                                <td key={c.value} className="p-0">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      applyMatrixCellClick(l.value, c.value)
                                    }
                                    className={`w-full py-2.5 px-1.5 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${meta.cellClass} ${
                                      isSelectedCell
                                        ? 'ring-3 ring-[#1E251E] ring-offset-1 scale-[1.02]'
                                        : ''
                                    }`}
                                  >
                                    <div>{meta.labelAr}</div>
                                    <div className="text-[10px] opacity-90 font-mono-tabular">
                                      {l.value}×{c.value}
                                    </div>
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Risk Level Action Guidance */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
                  {(['low', 'medium', 'high', 'extreme'] as RiskLevel[]).map(
                    (lvl) => {
                      const meta = RISK_LEVEL_META[lvl];
                      return (
                        <div
                          key={lvl}
                          className={`p-2.5 rounded-xl border text-[11px] leading-snug ${meta.badgeClass}`}
                        >
                          <div className="font-black mb-0.5">{meta.labelAr}</div>
                          <div className="font-semibold opacity-95">
                            {meta.actionAr}
                          </div>
                        </div>
                      );
                    }
                  )}
                </div>
              </div>

              {/* Dynamic Hazard Rows */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm sm:text-base font-extrabold text-[#1E251E]">
                    جدول تحليل الأخطار وخطة السيطرة ({hazardRows.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      setHazardRows((prev) => [
                        ...prev,
                        createEmptyHazardRow({
                          targetDate: executionDate || getMakkahTodayDateStr(),
                        }),
                      ]);
                      setActiveRowIndex(hazardRows.length);
                    }}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#47524A] hover:bg-[#3B443B] text-white text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#4ADE80]" />
                    <span>إضافة خطر جديد</span>
                  </button>
                </div>

                {hazardRows.map((row, idx) => {
                  const initMeta = RISK_LEVEL_META[row.initialLevel];
                  const resMeta = RISK_LEVEL_META[row.residualLevel];
                  const requiresJustification = needsLowerControlJustification(
                    row.controlTypes
                  );
                  const isFocused = idx === activeRowIndex;

                  return (
                    <div
                      key={row.id}
                      onClick={() => setActiveRowIndex(idx)}
                      className={`rounded-2xl bg-white border-2 p-4 shadow-2xs space-y-3.5 transition ${
                        isFocused
                          ? 'border-[#15803D]'
                          : 'border-[#DCE3DC] hover:border-[#47524A]/40'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E6ECE7]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-md bg-[#47524A] text-white text-xs font-extrabold">
                            خطر #{idx + 1}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[11px] font-extrabold ${initMeta.badgeClass}`}
                          >
                            أولية: {initMeta.labelAr} ({row.initialLikelihood}×
                            {row.initialConsequence})
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[11px] font-extrabold ${resMeta.badgeClass}`}
                          >
                            متبقية: {resMeta.labelAr} ({row.residualLikelihood}×
                            {row.residualConsequence})
                          </span>
                        </div>
                        {hazardRows.length > 1 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setHazardRows((prev) =>
                                prev.filter((_, i) => i !== idx)
                              );
                              setActiveRowIndex(0);
                            }}
                            className="p-1.5 rounded-lg text-red-700 hover:bg-red-50 transition cursor-pointer"
                            aria-label="حذف الخطر"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-[#3B443B] mb-1">
                          وصف الخطر *
                        </label>
                        <input
                          type="text"
                          value={row.hazardDescription}
                          onChange={(e) =>
                            updateHazardRow(idx, (r) => ({
                              ...r,
                              hazardDescription: e.target.value,
                            }))
                          }
                          placeholder="مثال: انزلاق بسبب تسرب مياه في ممر الخدمة أو تعرض لصدمة كهربائية..."
                          className="w-full px-3.5 py-2 rounded-xl border border-[#D8DFD8] bg-white text-sm font-semibold"
                        />
                      </div>

                      {/* Initial & Residual Risk Selectors */}
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 w-full max-w-full min-w-0">
                        <div className="w-full max-w-full min-w-0 rounded-xl bg-[#F8FAF8] border border-[#E6ECE7] p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <span className="text-xs font-extrabold text-[#1E251E] min-w-0 break-words">
                              المخاطرة الأولية (قبل السيطرة)
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[11px] font-extrabold shrink-0 ${initMeta.badgeClass}`}
                            >
                              {initMeta.labelAr}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-2 w-full max-w-full min-w-0">
                            <div className="w-full max-w-full min-w-0">
                              <label className="block text-[11px] font-bold text-[#5A655A] mb-1">
                                الاحتمالية (1–5)
                              </label>
                              <select
                                value={row.initialLikelihood}
                                onChange={(e) =>
                                  updateHazardRow(idx, (r) => ({
                                    ...r,
                                    initialLikelihood: Number(
                                      e.target.value
                                    ) as RiskScoreValue,
                                  }))
                                }
                                className="w-full max-w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-[#D8DFD8] bg-white text-xs font-bold"
                              >
                                {LIKELIHOOD_LEVELS.map((l) => (
                                  <option key={l.value} value={l.value}>
                                    {l.value} — {l.labelAr}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="w-full max-w-full min-w-0">
                              <label className="block text-[11px] font-bold text-[#5A655A] mb-1">
                                العاقبة (1–5)
                              </label>
                              <select
                                value={row.initialConsequence}
                                onChange={(e) =>
                                  updateHazardRow(idx, (r) => ({
                                    ...r,
                                    initialConsequence: Number(
                                      e.target.value
                                    ) as RiskScoreValue,
                                  }))
                                }
                                className="w-full max-w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-[#D8DFD8] bg-white text-xs font-bold"
                              >
                                {CONSEQUENCE_LEVELS.map((c) => (
                                  <option key={c.value} value={c.value}>
                                    {c.value} — {c.labelAr}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </div>

                        <div className="w-full max-w-full min-w-0 rounded-xl bg-[#F8FAF8] border border-[#E6ECE7] p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2 min-w-0">
                            <span className="text-xs font-extrabold text-[#1E251E] min-w-0 break-words">
                              المخاطرة المتبقية (بعد السيطرة)
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[11px] font-extrabold shrink-0 ${resMeta.badgeClass}`}
                            >
                              {resMeta.labelAr}
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-2 w-full max-w-full min-w-0">
                            <div className="w-full max-w-full min-w-0">
                              <label className="block text-[11px] font-bold text-[#5A655A] mb-1">
                                الاحتمالية (1–5)
                              </label>
                              <select
                                value={row.residualLikelihood}
                                onChange={(e) =>
                                  updateHazardRow(idx, (r) => ({
                                    ...r,
                                    residualLikelihood: Number(
                                      e.target.value
                                    ) as RiskScoreValue,
                                  }))
                                }
                                className="w-full max-w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-[#D8DFD8] bg-white text-xs font-bold"
                              >
                                {LIKELIHOOD_LEVELS.map((l) => (
                                  <option key={l.value} value={l.value}>
                                    {l.value} — {l.labelAr}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="w-full max-w-full min-w-0">
                              <label className="block text-[11px] font-bold text-[#5A655A] mb-1">
                                العاقبة (1–5)
                              </label>
                              <select
                                value={row.residualConsequence}
                                onChange={(e) =>
                                  updateHazardRow(idx, (r) => ({
                                    ...r,
                                    residualConsequence: Number(
                                      e.target.value
                                    ) as RiskScoreValue,
                                  }))
                                }
                                className="w-full max-w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-[#D8DFD8] bg-white text-xs font-bold"
                              >
                                {CONSEQUENCE_LEVELS.map((c) => (
                                  <option key={c.value} value={c.value}>
                                    {c.value} — {c.labelAr}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Control Types Chips */}
                      <div className="w-full max-w-full min-w-0">
                        <label className="block text-xs font-bold text-[#3B443B] mb-1.5">
                          نوع السيطرة (وفق هرم السيطرة) *
                        </label>
                        <div className="flex flex-wrap gap-1.5">
                          {HIERARCHY_OF_CONTROLS.map((ctrl) => {
                            const selected = row.controlTypes.includes(ctrl.key);
                            return (
                              <button
                                key={ctrl.key}
                                type="button"
                                onClick={() =>
                                  toggleRowControlType(idx, ctrl.key)
                                }
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition cursor-pointer ${
                                  selected
                                    ? 'bg-[#47524A] text-white border-[#47524A]'
                                    : 'bg-[#F4F6F4] text-[#3B443B] border-[#DCE3DC] hover:bg-[#EEFBF2]'
                                }`}
                              >
                                {ctrl.order}. {ctrl.labelAr}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {requiresJustification && (
                        <div className="w-full max-w-full min-w-0 rounded-xl bg-amber-50 border border-amber-300 p-3">
                          <label className="block text-xs font-extrabold text-amber-950 mb-1">
                            سبب عدم استخدام سيطرة أعلى (إلزامي عند الاكتفاء بالإدارة أو معدات الحماية الشخصية) *
                          </label>
                          <input
                            type="text"
                            value={row.lowerControlJustification || ''}
                            onChange={(e) =>
                              updateHazardRow(idx, (r) => ({
                                ...r,
                                lowerControlJustification: e.target.value,
                              }))
                            }
                            placeholder="وضّح السبب التشغيلي أو الهندسي لعدم إمكانية الإزالة أو الاستبدال أو العزل الهندسي..."
                            className="w-full max-w-full min-w-0 px-3 py-2 rounded-lg border border-amber-300 bg-white text-xs"
                          />
                        </div>
                      )}

                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 w-full max-w-full min-w-0">
                        <div className="w-full max-w-full min-w-0 md:col-span-1">
                          <label className="block text-xs font-bold text-[#3B443B] mb-1">
                            المسؤول عن التنفيذ *
                          </label>
                          <input
                            type="text"
                            value={row.responsiblePerson}
                            onChange={(e) =>
                              updateHazardRow(idx, (r) => ({
                                ...r,
                                responsiblePerson: e.target.value,
                              }))
                            }
                            placeholder="الاسم أو القسم المسؤول..."
                            className="w-full max-w-full min-w-0 px-3 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs sm:text-sm"
                          />
                        </div>
                        <div className="w-full max-w-full min-w-0">
                          <label className="block text-xs font-bold text-[#3B443B] mb-1">
                            الموعد المستهدف *
                          </label>
                          <input
                            type="date"
                            value={row.targetDate}
                            onChange={(e) =>
                              updateHazardRow(idx, (r) => ({
                                ...r,
                                targetDate: e.target.value,
                              }))
                            }
                            className="w-full max-w-full min-w-0 px-3 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs sm:text-sm font-mono-tabular"
                          />
                        </div>
                        <div className="w-full max-w-full min-w-0 md:col-span-3">
                          <label className="block text-xs font-bold text-[#3B443B] mb-1">
                            تدابير السيطرة والتحكم التفصيلية *
                          </label>
                          <textarea
                            rows={2}
                            value={row.controlMeasures}
                            onChange={(e) =>
                              updateHazardRow(idx, (r) => ({
                                ...r,
                                controlMeasures: e.target.value,
                              }))
                            }
                            placeholder="اذكر خطوات وإجراءات السيطرة المطبقة للحد من الخطر..."
                            className="w-full max-w-full min-w-0 px-3.5 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs sm:text-sm"
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFormError(null);
                    setStep(1);
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-white hover:bg-[#F4F6F4] text-[#3B443B] border border-[#DCE3DC] text-sm font-extrabold inline-flex items-center gap-2 transition cursor-pointer"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>السابق: البيانات والأخطار</span>
                </button>
                <button
                  type="button"
                  onClick={goFromStep2ToStep3}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-sm font-extrabold inline-flex items-center gap-2 shadow-sm transition cursor-pointer"
                >
                  <span>التالي: المراجعة والحفظ</span>
                  <ArrowLeft className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* ---------- STEP 3: Review & Save ---------- */}
          {step === 3 && (
            <div className="w-full max-w-full min-w-0 overflow-x-hidden space-y-4">
              {/* Approval Routing Preview Banner */}
              <div
                className={`w-full max-w-full min-w-0 rounded-2xl border p-4 space-y-1.5 ${
                  liveRiskSummary.requiresManagerApproval
                    ? 'bg-orange-50 border-orange-300 text-orange-950'
                    : 'bg-[#EEFBF2] border-[#86EFAC] text-[#14532D]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-sm font-extrabold flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>
                      مسار الاعتماد:{' '}
                      {liveRiskSummary.requiresManagerApproval
                        ? 'تصعيد إلزامي لاعتماد وختم مدير السلامة'
                        : 'اعتماد مباشر ونهائي من المشرف'}
                    </span>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-md border text-xs font-extrabold ${
                      RISK_LEVEL_META[liveRiskSummary.overallRiskLevel]
                        .badgeClass
                    }`}
                  >
                    أعلى مستوى مخاطرة:{' '}
                    {RISK_LEVEL_META[liveRiskSummary.overallRiskLevel].labelAr}
                  </span>
                </div>
                <p className="text-xs leading-relaxed">
                  {liveRiskSummary.requiresManagerApproval
                    ? 'نظراً لوجود مخاطرة أولية أو متبقية بدرجة (بالغ الخطورة) أو (شديد الخطورة)، يتطلب هذا التقييم مراجعة واعتماد وختم مدير السلامة الرقمي.'
                    : 'جميع المخاطر الأولية والمتبقية ضمن مستوى (منخفض) أو (متوسط)، ويُعتمد التقييم مباشرة من المشرف دون تصعيد.'}
                </p>
              </div>

              {/* 3 Yes/No Review Questions */}
              <div className="rounded-2xl bg-white border border-[#DCE3DC] p-4 sm:p-5 shadow-2xs space-y-4">
                <h2 className="text-sm sm:text-base font-extrabold text-[#1E251E] flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4 text-[#15803D]" />
                  <span>أسئلة المراجعة والتحقق</span>
                </h2>

                <div className="space-y-3">
                  {[
                    {
                      label: 'هل تدابير السيطرة فعالة؟',
                      value: reviewControlsEffective,
                      setter: setReviewControlsEffective,
                    },
                    {
                      label: 'هل تم إدخال تعديلات؟',
                      value: reviewChangesIntroduced,
                      setter: setReviewChangesIntroduced,
                    },
                    {
                      label: 'هل توجد حاجة لتدابير إضافية مستقبلاً؟',
                      value: reviewAdditionalNeeded,
                      setter: setReviewAdditionalNeeded,
                    },
                  ].map((q) => (
                    <div
                      key={q.label}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-[#F8FAF8] border border-[#E6ECE7]"
                    >
                      <span className="text-xs sm:text-sm font-extrabold text-[#1E251E]">
                        {q.label}
                      </span>
                      <div className="inline-flex gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => q.setter('yes')}
                          className={`min-w-[68px] py-1.5 px-3 rounded-lg text-xs font-extrabold border transition cursor-pointer ${
                            q.value === 'yes'
                              ? 'bg-[#15803D] text-white border-[#15803D]'
                              : 'bg-white text-[#3B443B] border-[#CBD5CC]'
                          }`}
                        >
                          نعم
                        </button>
                        <button
                          type="button"
                          onClick={() => q.setter('no')}
                          className={`min-w-[68px] py-1.5 px-3 rounded-lg text-xs font-extrabold border transition cursor-pointer ${
                            q.value === 'no'
                              ? 'bg-[#47524A] text-white border-[#47524A]'
                              : 'bg-white text-[#3B443B] border-[#CBD5CC]'
                          }`}
                        >
                          لا
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="w-full max-w-full min-w-0">
                  <label className="block text-xs font-bold text-[#3B443B] mb-1">
                    التفاصيل والملاحظات الختامية (اختياري)
                  </label>
                  <textarea
                    rows={3}
                    value={reviewDetails}
                    onChange={(e) => setReviewDetails(e.target.value)}
                    placeholder="أضف أي تفاصيل متعلقة بفعالية التدابير أو التعديلات المطلوبة مستقبلاً..."
                    className="w-full max-w-full min-w-0 px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-sm"
                  />
                </div>
              </div>

              {/* Text-Based Attribution Summary (No Drawn Signature Pads) */}
              <div className="w-full max-w-full min-w-0 overflow-x-hidden rounded-2xl bg-white border border-[#DCE3DC] p-4 sm:p-5 shadow-2xs space-y-2.5">
                <h3 className="text-xs sm:text-sm font-extrabold text-[#1E251E]">
                  التوثيق الرقمي النصي
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs w-full max-w-full min-w-0">
                  <div className="p-3 rounded-xl bg-[#F4F6F4] border border-[#DCE3DC]">
                    <div className="text-[#5A655A] font-bold">مُعدّ التقييم</div>
                    <div className="font-extrabold text-[#1E251E] mt-0.5">
                      {assessorDisplayName}
                    </div>
                    <div className="text-[11px] text-[#5A655A]">
                      {getRoleLabel('ar', currentUser.role)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F4F6F4] border border-[#DCE3DC] space-y-1">
                    <div className="text-[#5A655A] font-bold">تاريخ التنفيذ والمراجعة</div>
                    <div className="flex items-center gap-1.5 font-extrabold text-[#1E251E]">
                      <span>تاريخ التنفيذ:</span>
                      <bdi dir="ltr" className="inline-block font-mono-tabular">
                        {formatIsoDateYmd(executionDate)}
                      </bdi>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#5A655A]">
                      <span>المراجعة القادمة:</span>
                      <bdi dir="ltr" className="inline-block font-mono-tabular">
                        {formatIsoDateYmd(nextReviewDate)}
                      </bdi>
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-[#F4F6F4] border border-[#DCE3DC]">
                    <div className="text-[#5A655A] font-bold">حالة الاعتماد عند الحفظ</div>
                    <div className="font-extrabold text-[#15803D] mt-0.5">
                      {isManager
                        ? 'اعتماد وختم مدير السلامة فوراً'
                        : isSupervisor
                          ? liveRiskSummary.requiresManagerApproval
                            ? 'توثيق المشرف + رفع لمدير السلامة'
                            : 'اعتماد نهائي من المشرف'
                          : 'إرسال لاعتماد المشرف'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFormError(null);
                    setStep(2);
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-white hover:bg-[#F4F6F4] text-[#3B443B] border border-[#DCE3DC] text-sm font-extrabold inline-flex items-center gap-2 transition cursor-pointer"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>السابق: المصفوفة وخطة السيطرة</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveAssessment()}
                  className="min-h-[44px] px-6 py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-sm font-extrabold inline-flex items-center gap-2 shadow-sm transition cursor-pointer disabled:opacity-60"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{saving ? 'جارٍ الحفظ...' : 'حفظ التقييم'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== VIEW-ONLY DETAIL MODAL (iOS PWA-SAFE) ==================== */}
      {selectedRecord && (
        <div
          dir="rtl"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!approving) {
              setSelectedRecord(null);
              setApprovalNote('');
            }
          }}
          className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] rounded-2xl bg-white border border-[#DCE3DC] shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Pinned Header */}
            <div className="shrink-0 bg-[#47524A] text-white px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-[#4ADE80]/20 text-[#4ADE80] text-xs font-black font-mono-tabular">
                    {selectedRecord.id}
                  </span>
                  {selectedRecord.linkedTaskId && (
                    <span className="px-2 py-0.5 rounded bg-white/15 text-white text-[11px] font-extrabold font-mono-tabular">
                      مهمة: {selectedRecord.linkedTaskId}
                    </span>
                  )}
                  <span className="text-sm sm:text-base font-extrabold truncate">
                    تفاصيل تقييم المخاطر (HSE)
                  </span>
                </div>
                <p className="text-[11px] text-[#DCE5DD] mt-0.5 truncate">
                  {getRiskAssessmentTypeLabel(selectedRecord.assessmentType)} ·{' '}
                  {selectedRecord.department} · الدور {selectedRecord.floor}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!approving) {
                    setSelectedRecord(null);
                    setApprovalNote('');
                  }
                }}
                aria-label="إغلاق"
                className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch] p-4 sm:p-5 space-y-4">
              {/* Top Badges & Summary */}
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-2.5 py-1 rounded-lg border text-xs font-extrabold ${
                    RISK_LEVEL_META[selectedRecord.overallRiskLevel].badgeClass
                  }`}
                >
                  أعلى مخاطرة:{' '}
                  {RISK_LEVEL_META[selectedRecord.overallRiskLevel].labelAr}
                </span>
                <span
                  className={`px-2.5 py-1 rounded-lg border text-xs font-extrabold ${
                    RISK_LEVEL_META[selectedRecord.highestResidualLevel]
                      .badgeClass
                  }`}
                >
                  أعلى مخاطرة متبقية:{' '}
                  {RISK_LEVEL_META[selectedRecord.highestResidualLevel].labelAr}
                </span>
                <span
                  className={`px-2.5 py-1 rounded-lg border text-xs font-extrabold ${
                    getRiskStatusLabel(selectedRecord.status).badgeClass
                  }`}
                >
                  {getRiskStatusLabel(selectedRecord.status).labelAr}
                </span>
              </div>

              {/* Metadata Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[#F4F6F4] border border-[#DCE3DC]">
                  <div className="text-[#5A655A] font-bold">النشاط / العملية</div>
                  <div className="font-extrabold text-[#1E251E] mt-0.5">
                    {selectedRecord.activityDescription}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#F4F6F4] border border-[#DCE3DC]">
                  <div className="text-[#5A655A] font-bold">القسم والموقع</div>
                  <div className="font-extrabold text-[#1E251E] mt-0.5">
                    {selectedRecord.department}
                  </div>
                  <div className="text-[#5A655A] mt-0.5">
                    {formatOfficialFieldFloorOption(selectedRecord.floor)}
                    {selectedRecord.areaDetail
                      ? ` — ${selectedRecord.areaDetail}`
                      : ''}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-[#F4F6F4] border border-[#DCE3DC]">
                  <div className="text-[#5A655A] font-bold">التواريخ والمنفذ</div>
                  <div className="font-extrabold text-[#1E251E] mt-0.5">
                    {selectedRecord.assessorName}
                  </div>
                  <div className="text-[#5A655A] mt-0.5">
                    <span>التنفيذ: </span>
                    <span dir="ltr" className="inline-block font-mono-tabular">
                      {formatIsoDateYmd(selectedRecord.executionDate)}
                    </span>
                    <span> · المراجعة: </span>
                    <span dir="ltr" className="inline-block font-mono-tabular">
                      {formatIsoDateYmd(selectedRecord.nextReviewDate)}
                    </span>
                  </div>
                  {selectedRecord.participants && (
                    <div className="text-[#5A655A] mt-0.5">
                      المشاركون: {selectedRecord.participants}
                    </div>
                  )}
                </div>
              </div>

              {/* Exposed Groups & Chemical SDS */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-extrabold text-[#3B443B]">
                  الفئات المعرضة:
                </span>
                {selectedRecord.exposedGroups.map((g) => (
                  <span
                    key={g}
                    className="px-2.5 py-1 rounded-lg bg-[#EEFBF2] border border-[#BBF7D0] text-[#15803D] font-bold"
                  >
                    {getRiskExposedGroupLabel(g)}
                  </span>
                ))}
                {selectedRecord.chemicalNameSds && (
                  <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 font-bold">
                    المادة الكيميائية / SDS: {selectedRecord.chemicalNameSds}
                  </span>
                )}
              </div>

              {/* Hazard Analysis Rows */}
              <div className="space-y-2.5">
                <h3 className="text-xs sm:text-sm font-extrabold text-[#1E251E]">
                  الأخطار وخطة السيطرة ({selectedRecord.hazardRows.length})
                </h3>
                {selectedRecord.hazardRows.map((row, idx) => {
                  const initMeta = RISK_LEVEL_META[row.initialLevel];
                  const resMeta = RISK_LEVEL_META[row.residualLevel];
                  return (
                    <div
                      key={row.id || idx}
                      className="rounded-xl border border-[#DCE3DC] bg-[#F8FAF8] p-3.5 space-y-2 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-extrabold text-[#1E251E]">
                          #{idx + 1} — {row.hazardDescription}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`px-2 py-0.5 rounded border font-extrabold ${initMeta.badgeClass}`}
                          >
                            أولية: {initMeta.labelAr} (
                            {getLikelihoodLabel(row.initialLikelihood)} ×{' '}
                            {getConsequenceLabel(row.initialConsequence)})
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded border font-extrabold ${resMeta.badgeClass}`}
                          >
                            متبقية: {resMeta.labelAr} (
                            {getLikelihoodLabel(row.residualLikelihood)} ×{' '}
                            {getConsequenceLabel(row.residualConsequence)})
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {row.controlTypes.map((ctrl) => (
                          <span
                            key={ctrl}
                            className="px-2 py-0.5 rounded bg-white border border-[#DCE3DC] text-[#3B443B] font-bold"
                          >
                            {getRiskControlLabel(ctrl)}
                          </span>
                        ))}
                      </div>

                      {row.lowerControlJustification && (
                        <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-950">
                          <span className="font-extrabold">
                            سبب عدم استخدام سيطرة أعلى:
                          </span>{' '}
                          {row.lowerControlJustification}
                        </div>
                      )}

                      <div className="text-[#1E251E]">
                        <span className="font-extrabold">تدابير السيطرة:</span>{' '}
                        {row.controlMeasures}
                      </div>

                      <div className="flex flex-wrap gap-4 text-[#5A655A] font-bold">
                        <span>المسؤول: {row.responsiblePerson}</span>
                        <span>
                          <span>الموعد المستهدف: </span>
                          <span dir="ltr" className="inline-block font-mono-tabular">
                            {formatIsoDateYmd(row.targetDate)}
                          </span>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* 3 Review Answers */}
              <div className="rounded-xl border border-[#DCE3DC] bg-white p-3.5 space-y-2 text-xs">
                <h3 className="font-extrabold text-[#1E251E]">نتائج المراجعة</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="p-2.5 rounded-lg bg-[#F4F6F4]">
                    <span className="text-[#5A655A]">فعالية التدابير:</span>{' '}
                    <span className="font-extrabold text-[#1E251E]">
                      {selectedRecord.reviewControlsEffective === 'yes'
                        ? 'نعم'
                        : 'لا'}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#F4F6F4]">
                    <span className="text-[#5A655A]">إدخال تعديلات:</span>{' '}
                    <span className="font-extrabold text-[#1E251E]">
                      {selectedRecord.reviewChangesIntroduced === 'yes'
                        ? 'نعم'
                        : 'لا'}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#F4F6F4]">
                    <span className="text-[#5A655A]">تدابير إضافية مستقبلاً:</span>{' '}
                    <span className="font-extrabold text-[#1E251E]">
                      {selectedRecord.reviewAdditionalNeeded === 'yes'
                        ? 'نعم'
                        : 'لا'}
                    </span>
                  </div>
                </div>
                {selectedRecord.reviewDetails && (
                  <p className="text-[#3B443B] pt-1">
                    <span className="font-extrabold">التفاصيل:</span>{' '}
                    {selectedRecord.reviewDetails}
                  </p>
                )}
              </div>

              {/* Text-Based Approval Trail & Official Digital Stamp */}
              <div className="space-y-3">
                {selectedRecord.supervisorApprovedByName && (
                  <div className="rounded-xl bg-[#EEFBF2] border border-[#86EFAC] p-3 text-xs text-[#14532D]">
                    <div className="font-extrabold">
                      توثيق المشرف: {selectedRecord.supervisorApprovedByName}
                    </div>
                    {selectedRecord.supervisorApprovedAt && (
                      <div className="text-[11px] mt-0.5">
                        <span dir="ltr" className="inline-block font-mono-tabular">
                          {formatMakkahTimestamp(
                            selectedRecord.supervisorApprovedAt,
                            true
                          )}
                        </span>
                      </div>
                    )}
                    {selectedRecord.supervisorNote && (
                      <div className="mt-1">
                        ملاحظة المشرف: {selectedRecord.supervisorNote}
                      </div>
                    )}
                  </div>
                )}

                {selectedRecord.managerStamp && (
                  <OfficialDigitalStampCard
                    stamp={selectedRecord.managerStamp}
                    lang={lang}
                    compact
                  />
                )}
              </div>

              {/* Role-Based Approval Controls */}
              {((isSupervisor && selectedRecord.status === 'pending_supervisor') ||
                (isManager &&
                  selectedRecord.status !== 'approved_by_manager')) && (
                <div className="rounded-xl border border-[#47524A]/30 bg-[#F4F6F4] p-3.5 space-y-2.5">
                  <div className="text-xs font-extrabold text-[#1E251E]">
                    إجراء الاعتماد
                  </div>
                  <input
                    type="text"
                    value={approvalNote}
                    onChange={(e) => setApprovalNote(e.target.value)}
                    placeholder="ملاحظة الاعتماد (اختياري)..."
                    className="w-full px-3 py-2 rounded-lg border border-[#D8DFD8] bg-white text-xs"
                  />
                  <div className="flex flex-wrap gap-2">
                    {isSupervisor &&
                      !isManager &&
                      selectedRecord.status === 'pending_supervisor' &&
                      (!selectedRecord.requiresManagerApproval ? (
                        <button
                          type="button"
                          disabled={approving}
                          onClick={() =>
                            void handleApproveRecord(
                              selectedRecord,
                              'supervisor_finalize'
                            )
                          }
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>اعتماد نهائي من المشرف</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={approving}
                          onClick={() =>
                            void handleApproveRecord(
                              selectedRecord,
                              'supervisor_escalate'
                            )
                          }
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <ShieldAlert className="w-4 h-4" />
                          <span>توثيق مراجعة المشرف ورفع لمدير السلامة</span>
                        </button>
                      ))}

                    {isManager && (
                        <button
                          type="button"
                          disabled={approving}
                          onClick={() =>
                            void handleApproveRecord(
                              selectedRecord,
                              'manager_stamp'
                            )
                          }
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <ShieldCheck className="w-4 h-4" />
                          <span>اعتماد وختم مدير السلامة النهائي</span>
                        </button>
                      )}
                  </div>
                </div>
              )}
            </div>

            {/* Pinned iOS PWA-Safe Footer (Close ONLY — NO Print / NO PDF) */}
            <div className="shrink-0 px-4 py-3 border-t border-[#E6ECE7] bg-[#F8FAF8] flex items-center justify-between gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {canEditRecord(selectedRecord) ? (
                <button
                  type="button"
                  onClick={() => startEditAssessment(selectedRecord)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-white hover:bg-[#EEFBF2] text-[#3B443B] border border-[#DCE3DC] text-xs sm:text-sm font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-4 h-4" />
                  <span>تعديل التقييم</span>
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => {
                  setSelectedRecord(null);
                  setApprovalNote('');
                }}
                className="min-h-[42px] px-6 py-2 rounded-xl bg-[#47524A] hover:bg-[#3B443B] text-white text-xs sm:text-sm font-extrabold cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== DISPATCH AS TASK MODAL (SUPERVISORS & MANAGER ONLY) ==================== */}
      {dispatchModalOpen && canDispatchAsTask && (
        <div
          dir="rtl"
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!dispatchSubmitting) setDispatchModalOpen(false);
          }}
          className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <form
            onSubmit={(e) => void handleSubmitDispatchTask(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[86vh] supports-[height:100dvh]:max-h-[86dvh] rounded-2xl bg-white border border-[#DCE3DC] shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="shrink-0 bg-[#47524A] text-white px-4 py-3.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold flex items-center gap-2">
                  <Send className="w-4 h-4 text-[#4ADE80]" />
                  <span>إرسال مهمة تقييم مخاطر (HSE) لموظف</span>
                </h3>
                <p className="text-[11px] text-[#DCE5DD] mt-0.5">
                  تُضاف المهمة مباشرة في «المهام الميدانية» مع إشعار فوري للموظف المكلّف.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!dispatchSubmitting) setDispatchModalOpen(false);
                }}
                aria-label="إغلاق"
                className="w-10 h-10 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain [-webkit-overflow-scrolling:touch] p-4 space-y-3.5">
              {dispatchError && (
                <div className="rounded-xl bg-red-50 border border-red-300 text-red-900 p-2.5 text-xs font-bold">
                  {dispatchError}
                </div>
              )}

              <div className="w-full max-w-full min-w-0">
                <label className="block text-xs font-bold text-[#3B443B] mb-1">
                  الموقع / الدور *
                </label>
                <select
                  value={dispatchFloor}
                  onChange={(e) => setDispatchFloor(e.target.value)}
                  className="w-full max-w-full min-w-0 px-3 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-sm font-bold"
                >
                  {orderedFloors.map((fl) => (
                    <option key={fl} value={fl}>
                      {formatShortRiskFloorLabel(fl)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="w-full max-w-full min-w-0">
                <label className="block text-xs font-bold text-[#3B443B] mb-1">
                  وصف النشاط أو العملية المطلوب تقييمها (اختياري)
                </label>
                <input
                  type="text"
                  value={dispatchActivity}
                  onChange={(e) => setDispatchActivity(e.target.value)}
                  placeholder="مثال: أعمال صيانة مقاول في مطعم العنبر أو تنظيف غرف المصاعد..."
                  className="w-full max-w-full min-w-0 px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 w-full max-w-full min-w-0">
                <div>
                  <label className="block text-xs font-bold text-[#3B443B] mb-1">
                    الوردية
                  </label>
                  <select
                    value={dispatchShift}
                    onChange={(e) =>
                      setDispatchShift(e.target.value as ShiftType)
                    }
                    className="w-full px-2.5 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-bold"
                  >
                    <option value="morning">
                      {getShiftLabel('ar', 'morning')}
                    </option>
                    <option value="evening">
                      {getShiftLabel('ar', 'evening')}
                    </option>
                    <option value="night">
                      {getShiftLabel('ar', 'night')}
                    </option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#3B443B] mb-1">
                    الأولوية
                  </label>
                  <select
                    value={dispatchPriority}
                    onChange={(e) =>
                      setDispatchPriority(e.target.value as SeverityLevel)
                    }
                    className="w-full px-2.5 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-bold"
                  >
                    <option value="low">منخفض</option>
                    <option value="medium">متوسط</option>
                    <option value="high">عاجل</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#3B443B] mb-1">
                    تاريخ التنفيذ
                  </label>
                  <input
                    type="date"
                    value={dispatchDueDate}
                    onChange={(e) => setDispatchDueDate(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-mono-tabular"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-[#3B443B]">
                    اختر الموظف المكلّف ({dispatchAssigneeIds.length}) *
                  </label>
                </div>
                <div className="max-h-48 overflow-y-auto rounded-xl border border-[#DCE3DC] bg-[#F8FAF8] p-2 space-y-1">
                  {dispatchableStaff.map((emp) => {
                    const checked = dispatchAssigneeIds.includes(emp.id);
                    const empName =
                      getLocalizedUserName(emp, 'ar')
                        .replace(/\s*\|\s*[A-Za-z][^|]*$/g, '')
                        .trim() || emp.name;
                    return (
                      <button
                        key={emp.id}
                        type="button"
                        onClick={() =>
                          setDispatchAssigneeIds((prev) =>
                            prev.includes(emp.id)
                              ? prev.filter((id) => id !== emp.id)
                              : [...prev, emp.id]
                          )
                        }
                        className={`w-full px-3 py-2 rounded-lg text-xs font-bold flex items-center justify-between gap-2 border transition cursor-pointer ${
                          checked
                            ? 'bg-[#47524A] text-white border-[#47524A]'
                            : 'bg-white text-[#1E251E] border-[#E6ECE7] hover:bg-[#EEFBF2]'
                        }`}
                      >
                        <span className="truncate">
                          {empName} ({emp.loginId})
                        </span>
                        <span
                          className={`text-[11px] shrink-0 ${
                            checked ? 'text-[#4ADE80]' : 'text-[#5A655A]'
                          }`}
                        >
                          {getRoleLabel('ar', emp.role)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="shrink-0 px-4 py-3 border-t border-[#E6ECE7] bg-[#F8FAF8] flex items-center justify-end gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <button
                type="button"
                disabled={dispatchSubmitting}
                onClick={() => setDispatchModalOpen(false)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-white hover:bg-[#F4F6F4] text-[#3B443B] border border-[#DCE3DC] text-xs font-extrabold cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={dispatchSubmitting}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {dispatchSubmitting ? 'جارٍ الإرسال...' : 'إرسال المهمة'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {shareRecord && (
        <UnifiedPngShareModal
          open={Boolean(shareRecord)}
          lang={lang}
          refId={shareRecord.id}
          titleAr="مشاركة بطاقة تقييم المخاطر (HSE)"
          titleEn="Share HSE Risk Assessment Card"
          filenamePrefix="pullman-hse-risk"
          initialText={buildRiskAssessmentWhatsAppText(shareRecord)}
          generateCardBlob={() => generateRiskAssessmentCardBlob(shareRecord)}
          onClose={() => setShareRecord(null)}
          onToast={(msg, variant) => onToast?.(msg, variant)}
        />
      )}
    </div>
  );
}
