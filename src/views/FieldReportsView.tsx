import {
  AlertTriangle,
  ArrowLeft,
  BedDouble,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  DoorOpen,
  Download,
  Droplets,
  Eye,
  FilePlus2,
  Flame,
  Loader2,
  Lock,
  MapPin,
  Pencil,
  Plus,
  Printer,
  Send,
  ShieldAlert,
  Trash2,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  type ChangeEvent,
  type FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ADMIN_DEPARTMENT_OPTIONS,
  FLOOR_ZONES,
} from '../constants';
import {
  getLocalizedUserName,
  getRoleLabel,
  getSeverityLabel,
  localizeZoneLabel,
} from '../i18n';
import { normalizeInput } from '../storage';
import {
  OfficialPullmanReportCard,
  buildFieldReportOfficialCard,
} from '../components/OfficialPullmanReportCard';
import {
  type HotelAreaOption,
  type HseReport,
  type Language,
  type ReportBuilderConfig,
  type ReportCategory,
  type ReportLocationType,
  type SeverityLevel,
  type UnifiedActionStatus,
  type UnifiedWorkflowPayload,
  type UserAccount,
} from '../types';
import { compressAttachedPhotos } from '../utils/imageCompression';
import {
  formatMakkahDateTimeWithShift,
  getMakkahCurrentYear,
} from '../utils/makkahTime';
import {
  getOperationalStaffUsers,
  isQaTestAccount,
  isSafetyManagerAccount,
  isSupportAccount,
  isSystemAdmin,
  isTechSupport,
} from '../utils/permissions';
import {
  CURRENT_REPORT_BUILDER_CONFIG_VERSION,
  DEFAULT_FIRST_AID_COMPREHENSIVE_LOCATIONS,
  DEFAULT_SAFETY_FOLLOWUP_CATEGORIES,
  RESOLVED_FIX_ACTION_LABEL,
  SHARED_PODIUM_ALARM_SCOPE_OPTIONS,
  SHARED_PODIUM_ALARM_TYPE_OPTIONS,
  SHARED_PODIUM_FIRE_ALARM_ACTION_CHIPS,
  SHARED_PODIUM_FIRE_ALARM_FAULT_LABEL,
  SHARED_PODIUM_QUICK_FLOORS,
  SHARED_PODIUM_SYSTEM_ACTIVATED_OPTIONS,
  type SharedPodiumAlarmScope,
  type SharedPodiumAlarmType,
  type SharedPodiumSystemActivated,
  getDefaultReportBuilderConfig,
  getFireComponentFaultStorageKey,
  isFireAlarmPanelComponent,
  isFirstAidCategory,
  isRemovedCivilDefenseLabel,
  isSafetyFollowupReportType,
  resolveFireFaultsForComponent,
} from '../utils/reportBuilderConfig';
import {
  OFFICIAL_NUMERIC_FIELD_FLOORS,
  OFFICIAL_SPECIAL_FIELD_FLOORS,
  buildOrderedFieldFloors,
  formatOfficialFieldFloorOption,
  getOfficialFieldFloorLabel,
} from '../utils/officialFloorDirectory';
import { downloadReportCardPng } from '../utils/reportExport';
import { buildAutomatedBilingualDispatchMessage } from '../utils/unifiedWorkflow';

export interface FirstAidTaskDispatchAssignment {
  location: string;
  floor?: string;
  assigneeId: string;
  assigneeIds?: string[];
}

export interface FirstAidTaskDispatchPayload {
  reportId?: string;
  itemDetail: string;
  severity: SeverityLevel;
  extraNote?: string;
  assignments: FirstAidTaskDispatchAssignment[];
}

export interface FieldReportsViewProps {
  lang: Language;
  user: UserAccount;
  users?: UserAccount[];
  floors: string[];
  reports?: HseReport[];
  hotelAreas?: HotelAreaOption[];
  reportBuilderConfig?: ReportBuilderConfig;
  onSaveReportBuilderConfig?: (
    nextConfig: ReportBuilderConfig
  ) => void | boolean | Promise<boolean | void>;
  onSubmitReport: (
    payload: {
      category: ReportCategory;
      floor: string;
      locationZone: string;
      area: string;
      severity: SeverityLevel;
      title: string;
      notes: string;
      photos: string[];
    } & Partial<UnifiedWorkflowPayload>
  ) => void | HseReport | Promise<HseReport | void>;
  onDispatchFirstAidTasks?: (
    payload: FirstAidTaskDispatchPayload
  ) => void | Promise<void | { createdCount: number }>;
  onPrintReport?: (reportId: string) => void;
  onNavigateToArchive?: () => void;
}

const CUSTOM_OPTION_VALUE = '__custom__';

const WAREHOUSE_MEP_OPTIONS: string[] = [
  'المستودعات والمخازن',
  'غرفة الكهرباء',
  'غرفة الميكانيكا والخدمات',
  'غرفة التحكم والأنظمة',
  'غرفة المولدات الاحتياطية',
];

const LOCATION_TYPE_OPTIONS: Array<{
  key: ReportLocationType;
  labelAr: string;
  icon: typeof DoorOpen;
}> = [
  { key: 'floor_corridor', labelAr: 'دور / ممر', icon: DoorOpen },
  { key: 'guest_room', labelAr: 'غرفة نزيل', icon: BedDouble },
  { key: 'admin_department', labelAr: 'قسم إداري / مغسلة', icon: Building2 },
  { key: 'warehouse_mep', labelAr: 'مستودع / غرفة كهرباء', icon: Zap },
];

const FIELD_REPORT_SEVERITY_OPTIONS: Array<{
  key: SeverityLevel;
  labelAr: string;
}> = [
  { key: 'low', labelAr: 'منخفضة' },
  { key: 'medium', labelAr: 'متوسطة' },
  { key: 'high', labelAr: 'عالية' },
  { key: 'critical', labelAr: 'حرجة / طارئة' },
];

function getReportTypeIcon(typeKey: string): typeof ShieldAlert {
  if (typeKey === 'fire_fault') return Flame;
  if (typeKey === 'water_housekeeping') return Droplets;
  if (typeKey === 'field_incident') return AlertTriangle;
  if (typeKey === 'maintenance_followup') return Wrench;
  return ShieldAlert;
}

type SupportEditableSection =
  | 'report_type'
  | 'obs_category'
  | 'obs_detail'
  | 'first_aid_location'
  | 'fire_component'
  | 'fire_fault'
  | 'immediate_action'
  | 'responsible_dept';

interface SupportEditTarget {
  section: SupportEditableSection;
  idOrIndex: string | number;
}

const DEFAULT_SPECIAL_FLOORS = [...OFFICIAL_SPECIAL_FIELD_FLOORS];
const DEFAULT_NUMERIC_FLOORS = [...OFFICIAL_NUMERIC_FIELD_FLOORS];

function cleanArabicReporterName(rawName?: string): string {
  const raw = (rawName || '').trim();
  if (!raw) return 'موظف السلامة';
  const beforePipe = raw.split('|')[0]?.trim() || raw;
  const cleaned = beforePipe
    .replace(/\s*\([A-Za-z0-9\s/&_-]+\)/g, '')
    .trim();
  return cleaned || 'موظف السلامة';
}

function isAssignableFirstAidStaff(u: UserAccount): boolean {
  if (
    isTechSupport(u) ||
    isSupportAccount(u) ||
    isQaTestAccount(u) ||
    isSafetyManagerAccount(u) ||
    isSystemAdmin(u)
  ) {
    return false;
  }
  const normalizedId = normalizeInput(u.id).toLowerCase();
  const normalizedLogin = normalizeInput(u.loginId).toLowerCase();
  if (
    normalizedId === '3569' ||
    normalizedId === 'core-mgr-3569' ||
    normalizedLogin === '3569' ||
    normalizedId === '0000' ||
    normalizedId === 'core-sup-0000' ||
    normalizedLogin === '0000'
  ) {
    return false;
  }
  const combinedName = `${u.name || ''} ${u.nameAr || ''} ${u.nameEn || ''}`.toLowerCase();
  if (
    combinedName.includes('محمد العصيمي') ||
    combinedName.includes('mohammad al-osaimi') ||
    combinedName.includes('mohammed al-osaimi')
  ) {
    return false;
  }
  const roles = [u.role, ...(Array.isArray(u.roles) ? u.roles : [])]
    .map((r) => String(r || '').trim().toLowerCase())
    .filter(Boolean);
  if (
    roles.some(
      (r) =>
        r === 'manager' ||
        r === 'safety_manager' ||
        r === 'deputy_manager' ||
        r === 'مدير السلامة' ||
        r === 'نائب مدير السلامة'
    )
  ) {
    return false;
  }
  return roles.some(
    (r) =>
      r === 'supervisor' ||
      r === 'lead_supervisor' ||
      r === 'officer' ||
      r === 'safety_monitor'
  );
}

export function FieldReportsView({
  lang,
  user,
  users = [],
  floors,
  reports = [],
  reportBuilderConfig,
  onSaveReportBuilderConfig,
  onSubmitReport,
  onDispatchFirstAidTasks,
  onPrintReport,
  onNavigateToArchive,
}: FieldReportsViewProps) {
  // Dynamic form customization UI removed — rely strictly on static code-defined tracks in reportBuilderConfig.ts
  const isTechSupportAccount = isTechSupport(user);
  const isSupportUser = false;
  void reportBuilderConfig;
  void onSaveReportBuilderConfig;

  const assignableFirstAidStaff = useMemo(() => {
    const operational = getOperationalStaffUsers(users);
    const eligible = operational.filter(isAssignableFirstAidStaff);
    const baseList = eligible.length > 0 ? eligible : operational;
    if (isQaTestAccount(user)) {
      const qaSelf: UserAccount = {
        ...user,
        role: 'supervisor',
        roles: ['supervisor', 'officer'],
      };
      return [qaSelf, ...baseList.filter((u) => u.id !== qaSelf.id)];
    }
    return baseList;
  }, [user, users]);

  const activeConfig = useMemo<ReportBuilderConfig>(
    () => getDefaultReportBuilderConfig(),
    []
  );

  const reportTypes = activeConfig.reportTypes;
  const observationCategories = useMemo(
    () =>
      activeConfig.observationCategories &&
      activeConfig.observationCategories.length > 0
        ? activeConfig.observationCategories
        : getDefaultReportBuilderConfig().observationCategories,
    [activeConfig.observationCategories]
  );
  const safetyFollowupCategories = useMemo(
    () =>
      activeConfig.safetyFollowupCategories &&
      activeConfig.safetyFollowupCategories.length > 0
        ? activeConfig.safetyFollowupCategories
        : DEFAULT_SAFETY_FOLLOWUP_CATEGORIES,
    [activeConfig.safetyFollowupCategories]
  );
  const firstAidLocations = useMemo(
    () =>
      activeConfig.firstAidComprehensiveLocations &&
      activeConfig.firstAidComprehensiveLocations.length > 0
        ? activeConfig.firstAidComprehensiveLocations
        : DEFAULT_FIRST_AID_COMPREHENSIVE_LOCATIONS,
    [activeConfig.firstAidComprehensiveLocations]
  );
  const fireComponentChips = activeConfig.fireComponentChips;
  const fireFaultChips = activeConfig.fireFaultChips;
  const immediateActionChips = useMemo(
    () =>
      activeConfig.immediateActionChips.filter(
        (a) => !a.labelAr.includes('تم التنسيق مع غرفة التحكم بالإنذار')
      ),
    [activeConfig.immediateActionChips]
  );
  const responsibleDeptChips = useMemo(
    () =>
      activeConfig.responsibleDeptChips.filter(
        (d) => !isRemovedCivilDefenseLabel(d.labelAr)
      ),
    [activeConfig.responsibleDeptChips]
  );

  // Step 1: Report Type Pill
  const [reportType, setReportType] = useState<string>(
    reportTypes[0]?.key || 'safety_violation'
  );

  // Step 2: 2-Tier Smart Selector (Tier 2A Category + Tier 2B Specific Detail) + Fire System Selector
  const [selectedObsCategoryId, setSelectedObsCategoryId] = useState<string>(
    observationCategories[0]?.id || 'obstruction'
  );
  const [selectedObsDetail, setSelectedObsDetail] = useState<string>(
    observationCategories[0]?.details[0] || ''
  );
  const [entrapmentReleasedStatus, setEntrapmentReleasedStatus] = useState<
    'نعم' | 'لا' | ''
  >('نعم');
  const [selectedFireComponentLabel, setSelectedFireComponentLabel] =
    useState<string>(fireComponentChips[0]?.labelAr || '');
  const [selectedFireFault, setSelectedFireFault] = useState<string>(
    () =>
      resolveFireFaultsForComponent(activeConfig, fireComponentChips[0])[0] ||
      fireFaultChips[0] ||
      ''
  );

  // Step 3: Location (Multi-Floor Chips + Comprehensive First Aid Locations) + Step 4 Action + Step 5 Responsible Department
  const [locationType, setLocationType] =
    useState<ReportLocationType>('floor_corridor');
  const [selectedFirstAidLocations, setSelectedFirstAidLocations] = useState<
    string[]
  >(() => [firstAidLocations[0] || 'المكاتب الإدارية']);
  const [firstAidLocationAssignees, setFirstAidLocationAssignees] = useState<
    Record<string, string[]>
  >({});
  const [selectedFloors, setSelectedFloors] = useState<string[]>(() =>
    floors.includes('01') ? ['01'] : [floors[0] || '01']
  );
  const [locationZone, setLocationZone] = useState<string>(
    FLOOR_ZONES[0].value
  );
  const [roomNumber, setRoomNumber] = useState<string>('');
  const [selectedDepartment, setSelectedDepartment] = useState<string>(
    ADMIN_DEPARTMENT_OPTIONS[0]
  );
  const [customDepartment, setCustomDepartment] = useState<string>('');
  const [selectedFacility, setSelectedFacility] = useState<string>(
    WAREHOUSE_MEP_OPTIONS[0]
  );
  const [customFacility, setCustomFacility] = useState<string>('');

  const [selectedAction, setSelectedAction] = useState<string>(
    immediateActionChips[0]?.labelAr || ''
  );
  const [selectedRespDept, setSelectedRespDept] = useState<string>(
    responsibleDeptChips[0]?.labelAr || ''
  );
  const [selectedSeverity, setSelectedSeverity] =
    useState<SeverityLevel>('medium');

  // Support-only inline Add / Edit / Delete UI state (completely inactive for non-Support users)
  const [addingSection, setAddingSection] =
    useState<SupportEditableSection | null>(null);
  const [addDraftText, setAddDraftText] = useState('');
  const [addDraftActionStatus, setAddDraftActionStatus] =
    useState<UnifiedActionStatus>('open');
  const [editingTarget, setEditingTarget] = useState<SupportEditTarget | null>(
    null
  );
  const [editDraftText, setEditDraftText] = useState('');
  const [editDraftActionStatus, setEditDraftActionStatus] =
    useState<UnifiedActionStatus>('open');
  const [deletingTarget, setDeletingTarget] =
    useState<SupportEditTarget | null>(null);
  const [supportConfigBusy, setSupportConfigBusy] = useState(false);

  // Submission confirmation banner & Official Card Preview
  const [lastSubmittedTitle, setLastSubmittedTitle] = useState<string | null>(
    null
  );
  const [lastSubmittedSnapshot, setLastSubmittedSnapshot] =
    useState<HseReport | null>(null);
  const [cardPreviewReport, setCardPreviewReport] =
    useState<HseReport | null>(null);
  const [cardPreviewIsUnsaved, setCardPreviewIsUnsaved] = useState(false);
  const [savingPreviewPng, setSavingPreviewPng] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const activeTypeMeta =
    reportTypes.find((t) => t.key === reportType) || reportTypes[0];

  const isSafetyFollowupMode = useMemo(
    () =>
      isSafetyFollowupReportType(
        activeTypeMeta?.key || reportType,
        activeTypeMeta?.labelAr
      ),
    [activeTypeMeta?.key, activeTypeMeta?.labelAr, reportType]
  );

  const isFieldIncidentMode = useMemo(
    () =>
      (activeTypeMeta?.key || reportType) === 'field_incident' ||
      (activeTypeMeta?.labelAr || '').includes('واقعة ميدانية'),
    [activeTypeMeta?.key, activeTypeMeta?.labelAr, reportType]
  );

  const displayedObsCategories = useMemo(() => {
    if (isSafetyFollowupMode) return safetyFollowupCategories;

    const currentKey = activeTypeMeta?.key || reportType;
    const currentLabel = activeTypeMeta?.labelAr || '';
    const isWaterHousekeeping =
      currentKey === 'water_housekeeping' ||
      currentLabel.includes('تسرب') ||
      currentLabel.includes('تسريب') ||
      currentLabel.includes('نظافة');

    if (currentKey === 'safety_violation') {
      const cat = observationCategories.find(
        (c) => c.id === 'safety_violation' || c.labelAr.includes('مخالفة سلامة')
      );
      return cat ? [cat] : observationCategories.slice(0, 1);
    }

    if (isWaterHousekeeping) {
      const cat = observationCategories.find(
        (c) =>
          c.id === 'environmental_spill' ||
          c.labelAr.includes('تسرب') ||
          c.labelAr.includes('نظافة')
      );
      return cat ? [cat] : observationCategories.slice(0, 1);
    }

    if (currentKey === 'maintenance_followup') {
      const cat = observationCategories.find(
        (c) =>
          c.id === 'technical_maintenance' || c.labelAr.includes('صيانة')
      );
      return cat ? [cat] : observationCategories.slice(0, 1);
    }

    if (isFieldIncidentMode) {
      const cat = observationCategories.find(
        (c) => c.id === 'field_incident' || c.labelAr.includes('واقعة ميدانية')
      );
      if (cat) return [cat];
      return [
        {
          id: 'field_incident',
          labelAr: 'واقعة ميدانية',
          details: [
            'احتجاز',
            'إعاقة ممر / مخرج',
            'انزلاق / سقوط',
            'إتلاف ممتلكات / حادث عرضي',
          ],
        },
      ];
    }

    return observationCategories;
  }, [
    isSafetyFollowupMode,
    isFieldIncidentMode,
    activeTypeMeta?.key,
    activeTypeMeta?.labelAr,
    reportType,
    safetyFollowupCategories,
    observationCategories,
  ]);

  const showTier2A = displayedObsCategories.length > 1;

  const activeObsCategory = useMemo(
    () =>
      displayedObsCategories.find((c) => c.id === selectedObsCategoryId) ||
      displayedObsCategories[0],
    [displayedObsCategories, selectedObsCategoryId]
  );
  const activeObsDetails = useMemo(
    () => activeObsCategory?.details || [],
    [activeObsCategory]
  );

  const isEntrapmentCategorySelected = useMemo(
    () =>
      isFieldIncidentMode &&
      (selectedObsDetail.includes('احتجاز') ||
        activeObsCategory?.id === 'entrapment' ||
        activeObsCategory?.labelAr?.trim() === 'احتجاز'),
    [
      isFieldIncidentMode,
      selectedObsDetail,
      activeObsCategory?.id,
      activeObsCategory?.labelAr,
    ]
  );

  const isFirstAidComprehensiveLocationMode = useMemo(
    () =>
      isSafetyFollowupMode &&
      isFirstAidCategory(activeObsCategory?.id, activeObsCategory?.labelAr),
    [isSafetyFollowupMode, activeObsCategory?.id, activeObsCategory?.labelAr]
  );

  const activeFireCompMeta = useMemo(
    () =>
      fireComponentChips.find(
        (c) => c.labelAr === selectedFireComponentLabel
      ) || fireComponentChips[0],
    [fireComponentChips, selectedFireComponentLabel]
  );

  const activeFireComponentFaultKey = useMemo(
    () => getFireComponentFaultStorageKey(activeFireCompMeta),
    [activeFireCompMeta]
  );

  const activeFireFaultChips = useMemo(
    () => resolveFireFaultsForComponent(activeConfig, activeFireCompMeta),
    [activeConfig, activeFireCompMeta]
  );

  // Shared podium / external fire alarm tap-only fields (100% Arabic)
  const [sharedAlarmScope, setSharedAlarmScope] =
    useState<SharedPodiumAlarmScope>(SHARED_PODIUM_ALARM_SCOPE_OPTIONS[1]);
  const [sharedAlarmType, setSharedAlarmType] =
    useState<SharedPodiumAlarmType>(SHARED_PODIUM_ALARM_TYPE_OPTIONS[0]);
  const [sharedSystemActivated, setSharedSystemActivated] =
    useState<SharedPodiumSystemActivated>('لا');
  const [sharedLocationCode, setSharedLocationCode] = useState('');
  const [sharedZoneNumber, setSharedZoneNumber] = useState('');
  const [sharedAlarmTime, setSharedAlarmTime] = useState('');
  const [sharedResetTime, setSharedResetTime] = useState('');
  const [sharedAlarmReason, setSharedAlarmReason] = useState('');
  const [showAllFloorsForOutsideSmoke, setShowAllFloorsForOutsideSmoke] =
    useState(false);

  const isSharedPodiumFireAlarmMode = useMemo(
    () =>
      reportType === 'fire_fault' &&
      isFireAlarmPanelComponent(activeFireCompMeta) &&
      selectedFireFault === SHARED_PODIUM_FIRE_ALARM_FAULT_LABEL,
    [reportType, activeFireCompMeta, selectedFireFault]
  );

  const isSharedExternalTowerOnly =
    isSharedPodiumFireAlarmMode &&
    sharedAlarmScope === 'خارج نطاق الفندق (يخص البرج)';
  const isSharedOutsideSmokeEntered =
    isSharedPodiumFireAlarmMode &&
    sharedAlarmScope ===
      'خارج الفندق — والريحة/الدخان دخلت للداخل وكشفها الإنذار';

  const displayedImmediateActionChips = useMemo(
    () =>
      isSharedPodiumFireAlarmMode
        ? SHARED_PODIUM_FIRE_ALARM_ACTION_CHIPS
        : immediateActionChips,
    [isSharedPodiumFireAlarmMode, immediateActionChips]
  );

  const displayedResponsibleDeptChips = useMemo(() => {
    if (!isSharedPodiumFireAlarmMode) return responsibleDeptChips;
    const list = [...responsibleDeptChips];
    if (!list.some((d) => d.labelAr === 'قسم الحريق')) {
      list.push({
        labelAr: 'قسم الحريق',
        executingParty: 'fire_department',
        receiver: 'fire_department',
      });
    }
    if (!list.some((d) => d.labelAr === 'شركة البرج')) {
      list.push({
        labelAr: 'شركة البرج',
        executingParty: 'al_burj_company',
        receiver: 'al_burj',
      });
    }
    return list;
  }, [isSharedPodiumFireAlarmMode, responsibleDeptChips]);

  // Auto-select responsible party & smart floor default based on alarm scope
  useEffect(() => {
    if (!isSharedPodiumFireAlarmMode) {
      setShowAllFloorsForOutsideSmoke(false);
      return;
    }
    if (sharedAlarmScope === 'داخل نطاق الفندق (بولمان زمزم)') {
      setSelectedRespDept('قسم الحريق');
      setShowAllFloorsForOutsideSmoke(false);
    } else {
      setSelectedRespDept('شركة البرج');
      setShowAllFloorsForOutsideSmoke(false);
      if (
        sharedAlarmScope ===
        'خارج الفندق — والريحة/الدخان دخلت للداخل وكشفها الإنذار'
      ) {
        setSelectedFloors((prev) =>
          prev.length === 1 &&
          (SHARED_PODIUM_QUICK_FLOORS as readonly string[]).includes(prev[0])
            ? prev
            : ['P13']
        );
      }
    }
  }, [isSharedPodiumFireAlarmMode, sharedAlarmScope]);

  // Keep selections synchronized whenever Support or another device updates live Firestore options
  useEffect(() => {
    if (!reportTypes.some((t) => t.key === reportType)) {
      const fallbackKey = reportTypes[0]?.key || 'safety_violation';
      setReportType(fallbackKey);
    }
  }, [reportTypes, reportType]);

  useEffect(() => {
    if (
      displayedObsCategories.length > 0 &&
      !displayedObsCategories.some((c) => c.id === selectedObsCategoryId)
    ) {
      const preferred = isSafetyFollowupMode
        ? displayedObsCategories.find((c) =>
            isFirstAidCategory(c.id, c.labelAr)
          ) || displayedObsCategories[0]
        : displayedObsCategories[0];
      setSelectedObsCategoryId(preferred.id);
    }
  }, [displayedObsCategories, selectedObsCategoryId, isSafetyFollowupMode]);

  useEffect(() => {
    if (firstAidLocations.length === 0) return;
    setSelectedFirstAidLocations((prev) => {
      const valid = prev.filter(
        (loc) =>
          firstAidLocations.includes(loc) ||
          DEFAULT_SPECIAL_FLOORS.includes(loc) ||
          DEFAULT_NUMERIC_FLOORS.includes(loc) ||
          floors.includes(loc)
      );
      return valid.length === prev.length ? prev : valid;
    });
  }, [firstAidLocations, floors]);

  useEffect(() => {
    if (
      activeObsDetails.length > 0 &&
      !activeObsDetails.includes(selectedObsDetail)
    ) {
      setSelectedObsDetail(activeObsDetails[0]);
    }
  }, [activeObsDetails, selectedObsDetail]);

  useEffect(() => {
    if (
      fireComponentChips.length > 0 &&
      !fireComponentChips.some((c) => c.labelAr === selectedFireComponentLabel)
    ) {
      setSelectedFireComponentLabel(fireComponentChips[0].labelAr);
    }
  }, [fireComponentChips, selectedFireComponentLabel]);

  useEffect(() => {
    if (
      activeFireFaultChips.length > 0 &&
      !activeFireFaultChips.includes(selectedFireFault)
    ) {
      setSelectedFireFault(activeFireFaultChips[0]);
    }
  }, [activeFireFaultChips, selectedFireFault]);

  useEffect(() => {
    if (
      displayedImmediateActionChips.length > 0 &&
      !displayedImmediateActionChips.some((a) => a.labelAr === selectedAction)
    ) {
      setSelectedAction(displayedImmediateActionChips[0].labelAr);
    }
  }, [displayedImmediateActionChips, selectedAction]);

  useEffect(() => {
    if (
      displayedResponsibleDeptChips.length > 0 &&
      !displayedResponsibleDeptChips.some((d) => d.labelAr === selectedRespDept)
    ) {
      setSelectedRespDept(displayedResponsibleDeptChips[0].labelAr);
    }
  }, [displayedResponsibleDeptChips, selectedRespDept]);

  // Optional Photo & Optional Collapsed Extra Note
  const [attachedPhotos, setAttachedPhotos] = useState<string[]>([]);
  const [isCompressingPhoto, setIsCompressingPhoto] = useState(false);
  const [showOptionalExtraNote, setShowOptionalExtraNote] = useState(false);
  const [optionalExtraNote, setOptionalExtraNote] = useState('');
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const [formError, setFormError] = useState<string | null>(null);

  const issuerNameAr = cleanArabicReporterName(
    getLocalizedUserName(user, 'ar') || user.name
  );
  const issuerRoleAr = isTechSupportAccount
    ? 'الدعم الفني'
    : getRoleLabel('ar', user.role);

  const persistSupportConfig = async (nextConfig: ReportBuilderConfig) => {
    if (!isSupportUser || !onSaveReportBuilderConfig) return;
    setSupportConfigBusy(true);
    try {
      await onSaveReportBuilderConfig({
        ...nextConfig,
        configVersion: CURRENT_REPORT_BUILDER_CONFIG_VERSION,
        observationCategories:
          nextConfig.observationCategories || observationCategories,
        safetyFollowupCategories:
          nextConfig.safetyFollowupCategories || safetyFollowupCategories,
        firstAidComprehensiveLocations:
          nextConfig.firstAidComprehensiveLocations || firstAidLocations,
        responsibleDeptChips: nextConfig.responsibleDeptChips.filter(
          (d) => !isRemovedCivilDefenseLabel(d.labelAr)
        ),
        updatedAt: new Date().toISOString(),
        updatedBy: user.name || 'الدعم الفني',
      });
    } finally {
      setSupportConfigBusy(false);
    }
  };

  const resetSupportInlineEditors = () => {
    setAddingSection(null);
    setAddDraftText('');
    setAddDraftActionStatus('open');
    setEditingTarget(null);
    setEditDraftText('');
    setEditDraftActionStatus('open');
    setDeletingTarget(null);
  };

  const startSupportAdd = (section: SupportEditableSection) => {
    if (!isSupportUser) return;
    setEditingTarget(null);
    setDeletingTarget(null);
    setAddingSection(section);
    setAddDraftText('');
    setAddDraftActionStatus('open');
    setFormError(null);
  };

  const handleSupportSaveAdd = async () => {
    if (!isSupportUser || !addingSection) return;
    const clean = normalizeInput(addDraftText);
    if (!clean) {
      setFormError('يرجى إدخال النص العربي قبل الحفظ.');
      return;
    }
    setFormError(null);

    if (addingSection === 'report_type') {
      if (reportTypes.some((t) => t.labelAr === clean)) {
        setFormError('نوع البلاغ هذا موجود بالفعل.');
        return;
      }
      const newKey = `custom_type_${Date.now().toString(36)}`;
      await persistSupportConfig({
        ...activeConfig,
        reportTypes: [
          ...reportTypes,
          {
            key: newKey,
            labelAr: clean,
            workflowTrack: 'report_issue',
            category: 'incident',
          },
        ],
      });
      setReportType(newKey);
      resetSupportInlineEditors();
      return;
    }

    if (addingSection === 'obs_category') {
      if (displayedObsCategories.some((c) => c.labelAr === clean)) {
        setFormError('تصنيف الملاحظة هذا موجود بالفعل.');
        return;
      }
      const newId = `${isSafetyFollowupMode ? 'sf_cat' : 'obs_cat'}_${Date.now().toString(36)}`;
      const nextCategories = [
        ...displayedObsCategories,
        { id: newId, labelAr: clean, details: [clean] },
      ];
      await persistSupportConfig({
        ...activeConfig,
        ...(isSafetyFollowupMode
          ? { safetyFollowupCategories: nextCategories }
          : { observationCategories: nextCategories }),
      });
      setSelectedObsCategoryId(newId);
      setSelectedObsDetail(clean);
      resetSupportInlineEditors();
      return;
    }

    if (addingSection === 'obs_detail') {
      if (!activeObsCategory) return;
      if (activeObsCategory.details.includes(clean)) {
        setFormError('هذا التفصيل موجود بالفعل ضمن هذا التصنيف.');
        return;
      }
      const nextCategories = displayedObsCategories.map((cat) =>
        cat.id === activeObsCategory.id
          ? { ...cat, details: [...cat.details, clean] }
          : cat
      );
      await persistSupportConfig({
        ...activeConfig,
        ...(isSafetyFollowupMode
          ? { safetyFollowupCategories: nextCategories }
          : { observationCategories: nextCategories }),
      });
      setSelectedObsDetail(clean);
      resetSupportInlineEditors();
      return;
    }

    if (addingSection === 'first_aid_location') {
      if (firstAidLocations.includes(clean)) {
        setFormError('هذا الموقع الشامل موجود بالفعل.');
        return;
      }
      await persistSupportConfig({
        ...activeConfig,
        firstAidComprehensiveLocations: [...firstAidLocations, clean],
      });
      setSelectedFirstAidLocations((prev) =>
        prev.includes(clean) ? prev : [...prev, clean]
      );
      resetSupportInlineEditors();
      return;
    }

    if (addingSection === 'fire_component') {
      if (fireComponentChips.some((c) => c.labelAr === clean)) {
        setFormError('هذه القطعة موجودة بالفعل.');
        return;
      }
      const nextFaultMap: Record<string, string[]> = {
        ...(activeConfig.fireFaultsByComponent || {}),
        [clean]:
          fireFaultChips.length > 0
            ? [...fireFaultChips]
            : ['عطل فني / إنذار خاطئ', 'تلف أو كسر', 'يحتاج صيانة'],
      };
      await persistSupportConfig({
        ...activeConfig,
        fireComponentChips: [
          ...fireComponentChips,
          { labelAr: clean, key: 'other_component' },
        ],
        fireFaultsByComponent: nextFaultMap,
      });
      setSelectedFireComponentLabel(clean);
      setSelectedFireFault(nextFaultMap[clean][0] || '');
      resetSupportInlineEditors();
      return;
    }

    if (addingSection === 'fire_fault') {
      if (activeFireFaultChips.includes(clean)) {
        setFormError('طبيعة العطل هذه موجودة بالفعل لهذه القطعة.');
        return;
      }
      const nextComponentFaults = [...activeFireFaultChips, clean];
      await persistSupportConfig({
        ...activeConfig,
        fireFaultsByComponent: {
          ...(activeConfig.fireFaultsByComponent || {}),
          [activeFireComponentFaultKey]: nextComponentFaults,
        },
      });
      setSelectedFireFault(clean);
      resetSupportInlineEditors();
      return;
    }

    if (addingSection === 'immediate_action') {
      if (clean.includes('تم التنسيق مع غرفة التحكم بالإنذار')) {
        setFormError('هذا الإجراء غير معتمد ضمن خيارات البلاغات الميدانية.');
        return;
      }
      if (immediateActionChips.some((a) => a.labelAr === clean)) {
        setFormError('هذا الإجراء موجود بالفعل.');
        return;
      }
      await persistSupportConfig({
        ...activeConfig,
        immediateActionChips: [
          ...immediateActionChips,
          {
            labelAr: clean,
            actionStatus:
              clean === RESOLVED_FIX_ACTION_LABEL
                ? 'resolved'
                : addDraftActionStatus,
          },
        ],
      });
      setSelectedAction(clean);
      resetSupportInlineEditors();
      return;
    }

    if (addingSection === 'responsible_dept') {
      if (isRemovedCivilDefenseLabel(clean)) {
        setFormError('تم إزالة خيار الدفاع المدني نهائياً من قائمة الجهات الداخلية والمتعاقدة.');
        return;
      }
      if (responsibleDeptChips.some((d) => d.labelAr === clean)) {
        setFormError('هذه الجهة موجودة بالفعل.');
        return;
      }
      await persistSupportConfig({
        ...activeConfig,
        responsibleDeptChips: [
          ...responsibleDeptChips,
          {
            labelAr: clean,
            executingParty: 'hotel_maintenance',
            receiver: 'maintenance',
          },
        ],
      });
      setSelectedRespDept(clean);
      resetSupportInlineEditors();
    }
  };

  const startSupportEdit = (
    section: SupportEditableSection,
    idOrIndex: string | number,
    currentText: string,
    currentActionStatus: UnifiedActionStatus = 'open'
  ) => {
    if (!isSupportUser) return;
    setAddingSection(null);
    setDeletingTarget(null);
    setEditingTarget({ section, idOrIndex });
    setEditDraftText(currentText);
    setEditDraftActionStatus(currentActionStatus);
    setFormError(null);
  };

  const handleSupportSaveEdit = async () => {
    if (!isSupportUser || !editingTarget) return;
    const clean = normalizeInput(editDraftText);
    if (!clean) {
      setFormError('يرجى إدخال نص صالح قبل الحفظ.');
      return;
    }
    setFormError(null);
    const { section, idOrIndex } = editingTarget;

    if (section === 'report_type') {
      const targetKey = String(idOrIndex);
      await persistSupportConfig({
        ...activeConfig,
        reportTypes: reportTypes.map((rt) =>
          rt.key === targetKey ? { ...rt, labelAr: clean } : rt
        ),
      });
      resetSupportInlineEditors();
      return;
    }

    if (section === 'obs_category') {
      const targetId = String(idOrIndex);
      if (
        displayedObsCategories.some(
          (c) => c.id !== targetId && c.labelAr === clean
        )
      ) {
        setFormError('تصنيف الملاحظة هذا موجود بالفعل.');
        return;
      }
      const nextCategories = displayedObsCategories.map((cat) =>
        cat.id === targetId ? { ...cat, labelAr: clean } : cat
      );
      await persistSupportConfig({
        ...activeConfig,
        ...(isSafetyFollowupMode
          ? { safetyFollowupCategories: nextCategories }
          : { observationCategories: nextCategories }),
      });
      resetSupportInlineEditors();
      return;
    }

    if (section === 'obs_detail') {
      if (!activeObsCategory) return;
      const idx = Number(idOrIndex);
      const oldVal = activeObsCategory.details[idx];
      if (
        activeObsCategory.details.some((d, i) => i !== idx && d === clean)
      ) {
        setFormError('هذا التفصيل موجود بالفعل ضمن هذا التصنيف.');
        return;
      }
      const nextDetails = activeObsCategory.details.map((val, i) =>
        i === idx ? clean : val
      );
      const nextCategories = displayedObsCategories.map((cat) =>
        cat.id === activeObsCategory.id
          ? { ...cat, details: nextDetails }
          : cat
      );
      await persistSupportConfig({
        ...activeConfig,
        ...(isSafetyFollowupMode
          ? { safetyFollowupCategories: nextCategories }
          : { observationCategories: nextCategories }),
      });
      if (selectedObsDetail === oldVal) {
        setSelectedObsDetail(clean);
      }
      resetSupportInlineEditors();
      return;
    }

    if (section === 'first_aid_location') {
      const idx = Number(idOrIndex);
      const oldVal = firstAidLocations[idx];
      if (firstAidLocations.some((loc, i) => i !== idx && loc === clean)) {
        setFormError('هذا الموقع الشامل موجود بالفعل.');
        return;
      }
      const nextLocations = firstAidLocations.map((val, i) =>
        i === idx ? clean : val
      );
      await persistSupportConfig({
        ...activeConfig,
        firstAidComprehensiveLocations: nextLocations,
      });
      setSelectedFirstAidLocations((prev) =>
        prev.map((loc) => (loc === oldVal ? clean : loc))
      );
      setFirstAidLocationAssignees((prev) => {
        if (!oldVal || !(oldVal in prev)) return prev;
        const next = { ...prev, [clean]: prev[oldVal] };
        delete next[oldVal];
        return next;
      });
      resetSupportInlineEditors();
      return;
    }

    if (section === 'fire_component') {
      const idx = Number(idOrIndex);
      const targetComp = fireComponentChips[idx];
      const oldVal = targetComp?.labelAr;
      if (fireComponentChips.some((c, i) => i !== idx && c.labelAr === clean)) {
        setFormError('هذه القطعة موجودة بالفعل.');
        return;
      }
      const nextFaultMap: Record<string, string[]> = {
        ...(activeConfig.fireFaultsByComponent || {}),
      };
      if (
        targetComp &&
        targetComp.key === 'other_component' &&
        oldVal &&
        oldVal !== clean &&
        Array.isArray(nextFaultMap[oldVal])
      ) {
        nextFaultMap[clean] = nextFaultMap[oldVal];
        delete nextFaultMap[oldVal];
      }
      await persistSupportConfig({
        ...activeConfig,
        fireComponentChips: fireComponentChips.map((item, i) =>
          i === idx ? { ...item, labelAr: clean } : item
        ),
        fireFaultsByComponent: nextFaultMap,
      });
      if (selectedFireComponentLabel === oldVal) {
        setSelectedFireComponentLabel(clean);
      }
      resetSupportInlineEditors();
      return;
    }

    if (section === 'fire_fault') {
      const idx = Number(idOrIndex);
      const oldVal = activeFireFaultChips[idx];
      if (activeFireFaultChips.some((f, i) => i !== idx && f === clean)) {
        setFormError('طبيعة العطل هذه موجودة بالفعل لهذه القطعة.');
        return;
      }
      const nextComponentFaults = activeFireFaultChips.map((val, i) =>
        i === idx ? clean : val
      );
      await persistSupportConfig({
        ...activeConfig,
        fireFaultsByComponent: {
          ...(activeConfig.fireFaultsByComponent || {}),
          [activeFireComponentFaultKey]: nextComponentFaults,
        },
      });
      if (selectedFireFault === oldVal) {
        setSelectedFireFault(clean);
      }
      resetSupportInlineEditors();
      return;
    }

    if (section === 'immediate_action') {
      if (clean.includes('تم التنسيق مع غرفة التحكم بالإنذار')) {
        setFormError('هذا الإجراء غير معتمد ضمن خيارات البلاغات الميدانية.');
        return;
      }
      const idx = Number(idOrIndex);
      const oldVal = immediateActionChips[idx]?.labelAr;
      await persistSupportConfig({
        ...activeConfig,
        immediateActionChips: immediateActionChips.map((item, i) =>
          i === idx
            ? {
                ...item,
                labelAr: clean,
                actionStatus:
                  clean === RESOLVED_FIX_ACTION_LABEL
                    ? 'resolved'
                    : editDraftActionStatus,
              }
            : item
        ),
      });
      if (selectedAction === oldVal) {
        setSelectedAction(clean);
      }
      resetSupportInlineEditors();
      return;
    }

    if (section === 'responsible_dept') {
      if (isRemovedCivilDefenseLabel(clean)) {
        setFormError('تم إزالة خيار الدفاع المدني نهائياً من قائمة الجهات الداخلية والمتعاقدة.');
        return;
      }
      const idx = Number(idOrIndex);
      const oldVal = responsibleDeptChips[idx]?.labelAr;
      await persistSupportConfig({
        ...activeConfig,
        responsibleDeptChips: responsibleDeptChips.map((item, i) =>
          i === idx ? { ...item, labelAr: clean } : item
        ),
      });
      if (selectedRespDept === oldVal) {
        setSelectedRespDept(clean);
      }
      resetSupportInlineEditors();
    }
  };

  const handleSupportConfirmDelete = async (
    section: SupportEditableSection,
    idOrIndex: string | number
  ) => {
    if (!isSupportUser) return;
    setFormError(null);

    if (section === 'report_type') {
      if (reportTypes.length <= 1) {
        setFormError('يجب الإبقاء على نوع بلاغ واحد على الأقل.');
        setDeletingTarget(null);
        return;
      }
      const targetKey = String(idOrIndex);
      const nextTypes = reportTypes.filter((rt) => rt.key !== targetKey);
      await persistSupportConfig({
        ...activeConfig,
        reportTypes: nextTypes,
      });
      if (reportType === targetKey && nextTypes[0]) {
        setReportType(nextTypes[0].key);
      }
      resetSupportInlineEditors();
      return;
    }

    if (section === 'obs_category') {
      if (displayedObsCategories.length <= 1) {
        setFormError('يجب الإبقاء على تصنيف ملاحظة واحد على الأقل.');
        setDeletingTarget(null);
        return;
      }
      const targetId = String(idOrIndex);
      const nextCategories = displayedObsCategories.filter(
        (cat) => cat.id !== targetId
      );
      await persistSupportConfig({
        ...activeConfig,
        ...(isSafetyFollowupMode
          ? { safetyFollowupCategories: nextCategories }
          : { observationCategories: nextCategories }),
      });
      if (selectedObsCategoryId === targetId && nextCategories[0]) {
        setSelectedObsCategoryId(nextCategories[0].id);
        setSelectedObsDetail(nextCategories[0].details[0] || '');
      }
      resetSupportInlineEditors();
      return;
    }

    if (section === 'obs_detail') {
      if (!activeObsCategory) return;
      if (activeObsCategory.details.length <= 1) {
        setFormError('يجب الإبقاء على تفصيل واحد على الأقل ضمن هذا التصنيف.');
        setDeletingTarget(null);
        return;
      }
      const idx = Number(idOrIndex);
      const nextDetails = activeObsCategory.details.filter((_, i) => i !== idx);
      const nextCategories = displayedObsCategories.map((cat) =>
        cat.id === activeObsCategory.id
          ? { ...cat, details: nextDetails }
          : cat
      );
      await persistSupportConfig({
        ...activeConfig,
        ...(isSafetyFollowupMode
          ? { safetyFollowupCategories: nextCategories }
          : { observationCategories: nextCategories }),
      });
      if (selectedObsDetail === activeObsCategory.details[idx]) {
        setSelectedObsDetail(nextDetails[0] || '');
      }
      resetSupportInlineEditors();
      return;
    }

    if (section === 'first_aid_location') {
      if (firstAidLocations.length <= 1) {
        setFormError('يجب الإبقاء على موقع شامل واحد على الأقل.');
        setDeletingTarget(null);
        return;
      }
      const idx = Number(idOrIndex);
      const nextLocations = firstAidLocations.filter((_, i) => i !== idx);
      await persistSupportConfig({
        ...activeConfig,
        firstAidComprehensiveLocations: nextLocations,
      });
      const removedLoc = firstAidLocations[idx];
      setSelectedFirstAidLocations((prev) =>
        prev.filter((loc) => loc !== removedLoc)
      );
      resetSupportInlineEditors();
      return;
    }

    if (section === 'fire_component') {
      if (fireComponentChips.length <= 1) {
        setFormError('يجب الإبقاء على قطعة نظام حريق واحدة على الأقل.');
        setDeletingTarget(null);
        return;
      }
      const idx = Number(idOrIndex);
      const targetComp = fireComponentChips[idx];
      const nextFaultMap: Record<string, string[]> = {
        ...(activeConfig.fireFaultsByComponent || {}),
      };
      if (targetComp && targetComp.key === 'other_component') {
        delete nextFaultMap[targetComp.labelAr];
      }
      await persistSupportConfig({
        ...activeConfig,
        fireComponentChips: fireComponentChips.filter((_, i) => i !== idx),
        fireFaultsByComponent: nextFaultMap,
      });
      resetSupportInlineEditors();
      return;
    }

    if (section === 'fire_fault') {
      if (activeFireFaultChips.length <= 1) {
        setFormError('يجب الإبقاء على طبيعة عطل واحدة على الأقل لهذه القطعة.');
        setDeletingTarget(null);
        return;
      }
      const idx = Number(idOrIndex);
      const nextComponentFaults = activeFireFaultChips.filter(
        (_, i) => i !== idx
      );
      await persistSupportConfig({
        ...activeConfig,
        fireFaultsByComponent: {
          ...(activeConfig.fireFaultsByComponent || {}),
          [activeFireComponentFaultKey]: nextComponentFaults,
        },
      });
      if (selectedFireFault === activeFireFaultChips[idx]) {
        setSelectedFireFault(nextComponentFaults[0] || '');
      }
      resetSupportInlineEditors();
      return;
    }

    if (section === 'immediate_action') {
      if (immediateActionChips.length <= 1) {
        setFormError('يجب الإبقاء على إجراء فوري واحد على الأقل.');
        setDeletingTarget(null);
        return;
      }
      const idx = Number(idOrIndex);
      await persistSupportConfig({
        ...activeConfig,
        immediateActionChips: immediateActionChips.filter((_, i) => i !== idx),
      });
      resetSupportInlineEditors();
      return;
    }

    if (section === 'responsible_dept') {
      if (responsibleDeptChips.length <= 1) {
        setFormError('يجب الإبقاء على جهة مسؤولة واحدة على الأقل.');
        setDeletingTarget(null);
        return;
      }
      const idx = Number(idOrIndex);
      await persistSupportConfig({
        ...activeConfig,
        responsibleDeptChips: responsibleDeptChips.filter((_, i) => i !== idx),
      });
      resetSupportInlineEditors();
    }
  };

  // Canonical multi-floor pools covering P11–P13, M1–M2, and 01–33 (plus any custom floors)
  const {
    specialFloorChips,
    numericFloorChips,
    orderedDirectoryFloors,
    canonicalFloorOrder,
  } = useMemo(() => {
    const extraSpecial = floors.filter(
      (f) =>
        f &&
        f !== 'عام' &&
        !/^\d{2}$/.test(f) &&
        !DEFAULT_SPECIAL_FLOORS.includes(f)
    );
    const special = [...DEFAULT_SPECIAL_FLOORS, ...extraSpecial];
    const extraNumeric = floors.filter(
      (f) => /^\d{2}$/.test(f) && !DEFAULT_NUMERIC_FLOORS.includes(f)
    );
    const numeric = [...DEFAULT_NUMERIC_FLOORS, ...extraNumeric];
    return {
      specialFloorChips: special,
      numericFloorChips: numeric,
      orderedDirectoryFloors: buildOrderedFieldFloors(floors, {
        includeGeneral: locationType === 'admin_department',
      }),
      canonicalFloorOrder: ['عام', ...special, ...numeric],
    };
  }, [floors, locationType]);

  const sortFloorsCanonically = (list: string[]): string[] => {
    const unique = Array.from(new Set(list.filter(Boolean)));
    return unique.sort((a, b) => {
      const ia = canonicalFloorOrder.indexOf(a);
      const ib = canonicalFloorOrder.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b, 'en');
    });
  };

  const handleToggleFloor = (floorCode: string) => {
    setFormError(null);
    setSelectedFloors((prev) => {
      if (floorCode === 'عام') {
        return ['عام'];
      }
      const withoutGeneral = prev.filter((f) => f !== 'عام');
      if (withoutGeneral.includes(floorCode)) {
        if (withoutGeneral.length <= 1) {
          return withoutGeneral;
        }
        return sortFloorsCanonically(
          withoutGeneral.filter((f) => f !== floorCode)
        );
      }
      return sortFloorsCanonically([...withoutGeneral, floorCode]);
    });
  };

  const handleRemoveFloorTag = (floorCode: string) => {
    setSelectedFloors((prev) => {
      if (prev.length <= 1) return prev;
      return sortFloorsCanonically(prev.filter((f) => f !== floorCode));
    });
  };

  const handleChangeLocationType = (nextLoc: ReportLocationType) => {
    setLocationType(nextLoc);
    setFormError(null);
    if (nextLoc !== 'admin_department') {
      setSelectedFloors((prev) => {
        const cleaned = prev.filter((f) => f !== 'عام');
        return cleaned.length > 0 ? cleaned : ['01'];
      });
    }
  };

  const resolvedDepartment =
    selectedDepartment === CUSTOM_OPTION_VALUE
      ? customDepartment.trim()
      : selectedDepartment;

  const resolvedFacility =
    selectedFacility === CUSTOM_OPTION_VALUE
      ? customFacility.trim()
      : selectedFacility;

  const zoneLabelAr = localizeZoneLabel('ar', locationZone);

  const normalizedSelectedFloors = useMemo(
    () =>
      selectedFloors.length > 0 ? sortFloorsCanonically(selectedFloors) : ['01'],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedFloors, canonicalFloorOrder]
  );

  const selectedFloorsLabel = useMemo(
    () => normalizedSelectedFloors.join('، '),
    [normalizedSelectedFloors]
  );

  const floorPhraseAr = useMemo(() => {
    if (
      normalizedSelectedFloors.length === 1 &&
      normalizedSelectedFloors[0] === 'عام'
    ) {
      return 'عام';
    }
    return normalizedSelectedFloors.length > 1
      ? `الأدوار ${selectedFloorsLabel}`
      : `الدور ${selectedFloorsLabel}`;
  }, [normalizedSelectedFloors, selectedFloorsLabel]);

  const canonicalFirstAidFloors = useMemo(
    () => [...specialFloorChips, ...numericFloorChips],
    [specialFloorChips, numericFloorChips]
  );

  const canonicalFirstAidFloorSet = useMemo(
    () => new Set(canonicalFirstAidFloors),
    [canonicalFirstAidFloors]
  );

  const formatFirstAidLocationDisplay = (locName: string): string =>
    canonicalFirstAidFloorSet.has(locName) ? `الدور ${locName}` : locName;

  const handleToggleFirstAidLocation = (locName: string) => {
    setFormError(null);
    setSelectedFirstAidLocations((prev) => {
      if (prev.includes(locName)) {
        return prev.filter((item) => item !== locName);
      }
      const next = [...prev, locName];
      const orderedCatalog = [...firstAidLocations, ...canonicalFirstAidFloors];
      return orderedCatalog
        .filter((item) => next.includes(item))
        .concat(next.filter((item) => !orderedCatalog.includes(item)));
    });
  };

  const handleToggleFirstAidLocationAssignee = (
    locName: string,
    staffId: string
  ) => {
    setFormError(null);
    setFirstAidLocationAssignees((prev) => {
      const current = prev[locName] || [];
      const exists = current.includes(staffId);
      const nextIds = exists
        ? current.filter((id) => id !== staffId)
        : [...current, staffId];
      return {
        ...prev,
        [locName]: nextIds,
      };
    });
  };

  const handleApplyFirstAidAssigneesToAll = (sourceIds: string[]) => {
    if (sourceIds.length === 0) return;
    setFormError(null);
    setFirstAidLocationAssignees((prev) => {
      const next = { ...prev };
      for (const loc of selectedFirstAidLocations) {
        next[loc] = [...sourceIds];
      }
      return next;
    });
  };

  const selectedFirstAidFloors = useMemo(
    () =>
      selectedFirstAidLocations.filter((loc) =>
        canonicalFirstAidFloorSet.has(loc)
      ),
    [selectedFirstAidLocations, canonicalFirstAidFloorSet]
  );

  const selectedFirstAidLocationsLabel = useMemo(
    () =>
      selectedFirstAidLocations
        .map((loc) =>
          canonicalFirstAidFloorSet.has(loc) ? `الدور ${loc}` : loc
        )
        .join('، '),
    [selectedFirstAidLocations, canonicalFirstAidFloorSet]
  );

  const formattedLocation = useMemo(() => {
    if (isFirstAidComprehensiveLocationMode) {
      return selectedFirstAidLocationsLabel || 'لم يتم تحديد موقع بعد';
    }
    if (isSharedExternalTowerOnly) {
      const locParts = [
        'خارج نطاق الفندق (يخص البرج)',
        sharedLocationCode.trim()
          ? `رمز الموقع ${sharedLocationCode.trim()}`
          : '',
        sharedZoneNumber.trim()
          ? `رقم المنطقة ${sharedZoneNumber.trim()}`
          : '',
      ].filter(Boolean);
      return locParts.join(' — ');
    }
    if (isSharedOutsideSmokeEntered && !showAllFloorsForOutsideSmoke) {
      const locParts = [
        floorPhraseAr,
        'خارج الفندق — دخول دخان أو رائحة للداخل',
        sharedLocationCode.trim()
          ? `رمز الموقع ${sharedLocationCode.trim()}`
          : '',
        sharedZoneNumber.trim()
          ? `رقم المنطقة ${sharedZoneNumber.trim()}`
          : '',
      ].filter(Boolean);
      return locParts.join(' — ');
    }
    const rm = roomNumber.trim();
    const optionalRoomSuffix = rm ? ` — غرفة رقم ${rm}` : '';
    if (locationType === 'floor_corridor') {
      return `ممرات ${floorPhraseAr} — ${zoneLabelAr}${optionalRoomSuffix}`;
    }
    if (locationType === 'guest_room') {
      return rm
        ? `${floorPhraseAr} — غرفة رقم ${rm}`
        : `${floorPhraseAr} — غرف النزلاء`;
    }
    if (locationType === 'admin_department') {
      const dept = resolvedDepartment || 'القسم الإداري';
      return `${dept} — ${floorPhraseAr}${optionalRoomSuffix}`;
    }
    const fac = resolvedFacility || 'المرفق الفني';
    return `${fac} — ${floorPhraseAr}${optionalRoomSuffix}`;
  }, [
    isFirstAidComprehensiveLocationMode,
    isSharedExternalTowerOnly,
    isSharedOutsideSmokeEntered,
    showAllFloorsForOutsideSmoke,
    sharedLocationCode,
    sharedZoneNumber,
    selectedFirstAidLocationsLabel,
    locationType,
    floorPhraseAr,
    zoneLabelAr,
    roomNumber,
    resolvedDepartment,
    resolvedFacility,
  ]);

  const resolvedFloorValue = isFirstAidComprehensiveLocationMode
    ? selectedFirstAidFloors.length > 0
      ? selectedFirstAidFloors.join('، ')
      : 'عام'
    : isSharedExternalTowerOnly
      ? 'خارج نطاق الفندق (يخص البرج)'
      : selectedFloorsLabel;

  const resolvedZoneValue =
    isFirstAidComprehensiveLocationMode ||
    isSharedExternalTowerOnly ||
    (isSharedOutsideSmokeEntered && !showAllFloorsForOutsideSmoke)
      ? ''
      : locationType === 'floor_corridor'
        ? locationZone
        : '';

  const resolvedAreaValue = useMemo(() => {
    if (isFirstAidComprehensiveLocationMode) {
      return (
        selectedFirstAidLocationsLabel ||
        firstAidLocations[0] ||
        'المكاتب الإدارية'
      );
    }
    if (isSharedExternalTowerOnly) {
      return sharedZoneNumber.trim()
        ? `رقم المنطقة ${sharedZoneNumber.trim()}`
        : 'خارج نطاق الفندق';
    }
    if (isSharedOutsideSmokeEntered && !showAllFloorsForOutsideSmoke) {
      return sharedZoneNumber.trim()
        ? `الأدوار المشتركة — رقم المنطقة ${sharedZoneNumber.trim()}`
        : 'الأدوار المشتركة';
    }
    const rm = roomNumber.trim();
    if (locationType === 'floor_corridor') {
      return rm ? `الممرات — غرفة رقم ${rm}` : 'الممرات';
    }
    if (locationType === 'guest_room') {
      return rm ? `غرفة رقم ${rm}` : 'غرف النزلاء';
    }
    if (locationType === 'admin_department') {
      const dept = resolvedDepartment || 'الأقسام الإدارية';
      return rm ? `${dept} — غرفة رقم ${rm}` : dept;
    }
    const fac = resolvedFacility || 'المستودعات والمرافق الفنية';
    return rm ? `${fac} — غرفة رقم ${rm}` : fac;
  }, [
    isFirstAidComprehensiveLocationMode,
    isSharedExternalTowerOnly,
    isSharedOutsideSmokeEntered,
    showAllFloorsForOutsideSmoke,
    sharedZoneNumber,
    selectedFirstAidLocationsLabel,
    firstAidLocations,
    locationType,
    roomNumber,
    resolvedDepartment,
    resolvedFacility,
  ]);

  const activeActionMeta =
    displayedImmediateActionChips.find((a) => a.labelAr === selectedAction) ||
    displayedImmediateActionChips[0];
  const activeDeptMeta =
    displayedResponsibleDeptChips.find((d) => d.labelAr === selectedRespDept) ||
    displayedResponsibleDeptChips[0];

  const isResolvedFixAction =
    selectedAction === RESOLVED_FIX_ACTION_LABEL ||
    activeActionMeta?.actionStatus === 'resolved';

  const handleSelectFireComponent = (compLabel: string) => {
    setSelectedFireComponentLabel(compLabel);
    const matchedComp = fireComponentChips.find((c) => c.labelAr === compLabel);
    const nextFaults = resolveFireFaultsForComponent(activeConfig, matchedComp);
    if (nextFaults.length > 0 && !nextFaults.includes(selectedFireFault)) {
      setSelectedFireFault(nextFaults[0]);
    }
    if (
      addingSection === 'fire_fault' ||
      editingTarget?.section === 'fire_fault' ||
      deletingTarget?.section === 'fire_fault'
    ) {
      resetSupportInlineEditors();
    }
    setFormError(null);
  };

  const handleSelectReportType = (nextType: string) => {
    setReportType(nextType);
    setFormError(null);
    const matchedTypeOption = reportTypes.find((t) => t.key === nextType);
    const isNextSafetyFollowup = isSafetyFollowupReportType(
      nextType,
      matchedTypeOption?.labelAr
    );

    if (isNextSafetyFollowup) {
      const firstAidCat =
        safetyFollowupCategories.find((c) =>
          isFirstAidCategory(c.id, c.labelAr)
        ) || safetyFollowupCategories[0];
      if (firstAidCat) {
        setSelectedObsCategoryId(firstAidCat.id);
        setSelectedObsDetail(firstAidCat.details[0] || '');
      }
      if (
        firstAidLocations.length > 0 &&
        selectedFirstAidLocations.length === 0
      ) {
        setSelectedFirstAidLocations([firstAidLocations[0]]);
      }
      return;
    }

    const isWaterHousekeeping =
      nextType === 'water_housekeeping' ||
      Boolean(
        matchedTypeOption?.labelAr &&
          (matchedTypeOption.labelAr.includes('تسريب') ||
            matchedTypeOption.labelAr.includes('تسرب') ||
            matchedTypeOption.labelAr.includes('نظافة'))
      );

    if (nextType !== 'fire_fault') {
      const suggestedCatId = isWaterHousekeeping
        ? 'environmental_spill'
        : nextType === 'maintenance_followup'
          ? 'technical_maintenance'
          : nextType === 'safety_violation'
            ? 'safety_violation'
            : nextType === 'field_incident'
              ? 'field_incident'
              : null;
      if (suggestedCatId) {
        const matchedCat =
          observationCategories.find((c) => c.id === suggestedCatId) ||
          (isWaterHousekeeping
            ? observationCategories.find(
                (c) =>
                  c.labelAr.includes('تسرب') || c.labelAr.includes('نظافة')
              )
            : undefined);
        if (matchedCat) {
          setSelectedObsCategoryId(matchedCat.id);
          setSelectedObsDetail(matchedCat.details[0] || '');
        }
      }
    }
    if (
      nextType === 'fire_fault' &&
      responsibleDeptChips.some((d) => d.labelAr === 'شركة البرج')
    ) {
      setSelectedRespDept('شركة البرج');
    } else if (
      isWaterHousekeeping &&
      responsibleDeptChips.some((d) => d.labelAr === 'الإشراف الداخلي')
    ) {
      setSelectedRespDept('الإشراف الداخلي');
    } else if (
      nextType === 'maintenance_followup' &&
      responsibleDeptChips.some((d) => d.labelAr === 'الصيانة الهندسية')
    ) {
      setSelectedRespDept('الصيانة الهندسية');
    }
    if (matchedTypeOption?.category !== 'incident') {
      setAttachedPhotos([]);
    }
  };

  const handleSelectObsCategory = (categoryId: string) => {
    setSelectedObsCategoryId(categoryId);
    const found = displayedObsCategories.find((c) => c.id === categoryId);
    if (found && found.details.length > 0) {
      setSelectedObsDetail(found.details[0]);
    }
    setFormError(null);
  };

  const handlePhotoUpload = async (ev: ChangeEvent<HTMLInputElement>) => {
    const files = ev.target.files;
    if (!files || files.length === 0) return;
    setIsCompressingPhoto(true);
    setFormError(null);
    try {
      const compressed = await compressAttachedPhotos(files, 1);
      if (compressed.length > 0) {
        setAttachedPhotos(compressed);
      } else {
        setFormError(
          'تعذر معالجة الصورة المختارة. يرجى اختيار صورة صالحة (JPG / PNG).'
        );
      }
    } finally {
      setIsCompressingPhoto(false);
      if (photoInputRef.current) {
        photoInputRef.current.value = '';
      }
    }
  };

  const activeObservationCategoryLabel = activeObsCategory?.labelAr || '';

  const activeObservationText =
    reportType === 'fire_fault'
      ? isSharedPodiumFireAlarmMode
        ? `لوحة إنذار الحريق — ${selectedFireFault}`
        : `${selectedFireComponentLabel} — ${selectedFireFault}`
      : `${activeObservationCategoryLabel} — ${selectedObsDetail}`;

  const buildStructuredNotesForIso = (timestampIso: string): string => {
    const makkahDateTimeShift = formatMakkahDateTimeWithShift(
      timestampIso,
      'ar'
    );
    const cleanExtra = normalizeInput(optionalExtraNote);

    const lines = [
      `نوع البلاغ: ${activeTypeMeta.labelAr}`,
      `التاريخ والوقت: ${makkahDateTimeShift}`,
      isFirstAidComprehensiveLocationMode ||
      isSharedExternalTowerOnly ||
      (isSharedOutsideSmokeEntered && !showAllFloorsForOutsideSmoke)
        ? `الموقع: ${formattedLocation}`
        : `الموقع: ${formattedLocation} · المنطقة: ${resolvedAreaValue}`,
      ...(!isFirstAidComprehensiveLocationMode &&
      !isSharedExternalTowerOnly &&
      normalizedSelectedFloors.length > 1
        ? [
            `الأدوار المشمولة (${normalizedSelectedFloors.length}): ${selectedFloorsLabel}`,
          ]
        : []),
      ...(reportType === 'fire_fault'
        ? isSharedPodiumFireAlarmMode
          ? [
              'النظام: لوحة إنذار الحريق',
              `طبيعة البلاغ: ${SHARED_PODIUM_FIRE_ALARM_FAULT_LABEL}`,
              `نطاق موقع الإنذار: ${sharedAlarmScope}`,
              `مصدر الإنذار: ${
                sharedAlarmScope === 'داخل نطاق الفندق (بولمان زمزم)'
                  ? 'داخل الفندق'
                  : 'خارج الفندق'
              }`,
              `نوع الإنذار: ${sharedAlarmType}`,
              `تفعيل نظام الحريق: ${sharedSystemActivated}`,
              ...(sharedLocationCode.trim()
                ? [`رمز الموقع: ${sharedLocationCode.trim()}`]
                : []),
              ...(sharedZoneNumber.trim()
                ? [`رقم المنطقة: ${sharedZoneNumber.trim()}`]
                : []),
              ...(sharedAlarmTime.trim()
                ? [`وقت الإنذار: ${sharedAlarmTime.trim()}`]
                : []),
              ...(sharedResetTime.trim()
                ? [`وقت الإعادة: ${sharedResetTime.trim()}`]
                : []),
              ...(sharedAlarmReason.trim()
                ? [`سبب الإنذار: ${sharedAlarmReason.trim()}`]
                : []),
            ]
          : [
              `القطعة / النظام: ${selectedFireComponentLabel}`,
              `طبيعة العطل: ${selectedFireFault}`,
            ]
        : [
            `تصنيف الملاحظة: ${activeObservationCategoryLabel}`,
            `تفصيل الملاحظة / العنصر المتأثر: ${selectedObsDetail}`,
            `ملخص الملاحظة: ${activeObservationCategoryLabel} — ${selectedObsDetail}`,
            ...(isEntrapmentCategorySelected && entrapmentReleasedStatus
              ? [
                  `هل تم فك الاحتجاز؟: ${entrapmentReleasedStatus} (${
                    entrapmentReleasedStatus === 'نعم'
                      ? 'تم فك الاحتجاز'
                      : 'ما زال الاحتجاز قائماً'
                  })`,
                ]
              : []),
          ]),
      ...(isFirstAidComprehensiveLocationMode
        ? [
            `المواقع والموظفون المكلّفون (${selectedFirstAidLocations.length}):`,
            ...selectedFirstAidLocations.map((locName) => {
              const locDisplay = formatFirstAidLocationDisplay(locName);
              const assigneeIds = firstAidLocationAssignees[locName] || [];
              const assignees = assigneeIds
                .map((aid) =>
                  assignableFirstAidStaff.find(
                    (s) => s.id === aid || s.loginId === aid
                  )
                )
                .filter((s): s is UserAccount => Boolean(s));
              const assigneeLabel =
                assignees.length > 0
                  ? assignees
                      .map(
                        (a) =>
                          `${cleanArabicReporterName(getLocalizedUserName(a, 'ar') || a.name)} (#${a.loginId})`
                      )
                      .join('، ')
                  : 'لم يتم اختيار الموظف المكلّف بعد';
              const assigneeHeading =
                assignees.length > 1
                  ? `الموظفون المكلّفون (${assignees.length})`
                  : 'الموظف المكلّف';
              return `• ${locDisplay} — ${assigneeHeading}: ${assigneeLabel}`;
            }),
            `درجة الخطورة: ${getSeverityLabel('ar', selectedSeverity)}`,
            'جهة التلقي / الرصد: رصد ميداني — إدارة السلامة',
          ]
        : [
            `الإجراء الفوري المتخذ: ${selectedAction}`,
            `درجة الخطورة: ${getSeverityLabel('ar', selectedSeverity)}`,
            ...(isSharedPodiumFireAlarmMode
              ? [
                  `حالة البلاغ: ${
                    isResolvedFixAction ? 'مغلق' : 'قيد المتابعة'
                  }`,
                ]
              : isResolvedFixAction
                ? ['حالة البلاغ: مغلق (تم إصلاح الملاحظة)']
                : []),
            'جهة التلقي / الرصد: رصد ميداني — إدارة السلامة',
            `الجهة المسؤولة: ${selectedRespDept}`,
          ]),
      `مُعد البلاغ: ${issuerNameAr} (${issuerRoleAr})`,
      ...(cleanExtra ? [`ملاحظة إضافية / رقم غرفة: ${cleanExtra}`] : []),
    ];

    return lines.join('\n');
  };

  const computeNextSequentialPreviewId = (
    category: ReportCategory
  ): string => {
    const prefix =
      category === 'report'
        ? 'RPT'
        : category === 'inspection'
          ? 'INSP'
          : 'INC';
    const year = getMakkahCurrentYear();
    const regex = new RegExp(`^${prefix}-${year}-(\\d+)$`);
    let maxSeq = 0;
    for (const r of reports) {
      const m = regex.exec((r.id || '').trim());
      if (m) {
        const num = Number.parseInt(m[1], 10);
        if (Number.isFinite(num) && num > maxSeq) maxSeq = num;
      }
    }
    return `${prefix}-${year}-${String(maxSeq + 1).padStart(4, '0')}`;
  };

  const autoReportPreview = useMemo(() => {
    const isInsideHotelScope =
      sharedAlarmScope === 'داخل نطاق الفندق (بولمان زمزم)';
    const isOutsideSmokeEntered =
      sharedAlarmScope ===
      'خارج الفندق — والريحة/الدخان دخلت للداخل وكشفها الإنذار';
    const sharedScopeSummaryAr = isInsideHotelScope
      ? 'داخل الفندق'
      : isOutsideSmokeEntered
        ? 'خارج الفندق — دخول دخان أو رائحة للداخل'
        : 'خارج الفندق';
    const cleanSharedLocCode = sharedLocationCode.trim();
    const cleanSharedZoneNum = sharedZoneNumber.trim();
    const sharedTitleLocationPart = isSharedExternalTowerOnly
      ? [
          'خارج نطاق الفندق (يخص البرج)',
          cleanSharedLocCode ? `رمز الموقع ${cleanSharedLocCode}` : '',
          cleanSharedZoneNum ? `رقم المنطقة ${cleanSharedZoneNum}` : '',
        ]
          .filter(Boolean)
          .join(' — ')
      : [
          floorPhraseAr,
          cleanSharedLocCode ? `رمز الموقع ${cleanSharedLocCode}` : '',
        ]
          .filter(Boolean)
          .join(' — ');
    const rawTitle =
      reportType === 'fire_fault'
        ? isSharedPodiumFireAlarmMode
          ? `${sharedAlarmType} (${sharedScopeSummaryAr}) — ${sharedTitleLocationPart}`
          : `عطل نظام حريق: ${selectedFireComponentLabel} (${selectedFireFault}) — ${formattedLocation}`
        : `${activeTypeMeta.labelAr}: ${activeObservationCategoryLabel} — ${selectedObsDetail} (${formattedLocation})`;
    const title =
      rawTitle.length > 280 ? `${rawTitle.slice(0, 277)}...` : rawTitle;

    return {
      title,
      notes: buildStructuredNotesForIso(new Date().toISOString()),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    reportType,
    isSharedPodiumFireAlarmMode,
    isSharedExternalTowerOnly,
    isSharedOutsideSmokeEntered,
    showAllFloorsForOutsideSmoke,
    sharedAlarmScope,
    sharedAlarmType,
    sharedSystemActivated,
    sharedLocationCode,
    sharedZoneNumber,
    sharedAlarmTime,
    sharedResetTime,
    sharedAlarmReason,
    floorPhraseAr,
    selectedFireComponentLabel,
    selectedFireFault,
    activeObservationCategoryLabel,
    selectedObsDetail,
    isEntrapmentCategorySelected,
    entrapmentReleasedStatus,
    activeTypeMeta.labelAr,
    isFirstAidComprehensiveLocationMode,
    selectedFirstAidLocations,
    firstAidLocationAssignees,
    assignableFirstAidStaff,
    formattedLocation,
    resolvedAreaValue,
    normalizedSelectedFloors.length,
    selectedFloorsLabel,
    selectedAction,
    selectedSeverity,
    isResolvedFixAction,
    selectedRespDept,
    issuerNameAr,
    issuerRoleAr,
    optionalExtraNote,
  ]);

  const handleSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (submittingRef.current) return;
    setFormError(null);

    if (isFirstAidComprehensiveLocationMode) {
      if (selectedFirstAidLocations.length === 0) {
        setFormError('يرجى اختيار موقع واحد على الأقل لصناديق الإسعافات الأولية.');
        return;
      }
      const unassignedSites = selectedFirstAidLocations
        .filter((locName) => {
          const assigneeIds = firstAidLocationAssignees[locName] || [];
          const validCount = assigneeIds.filter((aid) =>
            assignableFirstAidStaff.some(
              (s) => s.id === aid || s.loginId === aid
            )
          ).length;
          return validCount === 0;
        })
        .map((locName) => formatFirstAidLocationDisplay(locName));
      if (unassignedSites.length > 0) {
        setFormError(
          `يرجى اختيار موظف مكلّف واحد على الأقل لكل موقع محدد: ${unassignedSites.join('، ')}.`
        );
        return;
      }
    } else if (!isSharedExternalTowerOnly) {
      if (normalizedSelectedFloors.length === 0) {
        setFormError('يرجى اختيار دور واحد على الأقل لتحديد الموقع.');
        return;
      }
      const needsFullLocationValidation =
        !isSharedOutsideSmokeEntered || showAllFloorsForOutsideSmoke;
      if (
        needsFullLocationValidation &&
        locationType === 'admin_department' &&
        !resolvedDepartment
      ) {
        setFormError('يرجى تحديد أو إدخال اسم القسم / الإدارة.');
        return;
      }
      if (
        needsFullLocationValidation &&
        locationType === 'warehouse_mep' &&
        !resolvedFacility
      ) {
        setFormError('يرجى تحديد أو إدخال اسم المستودع أو الغرفة الفنية.');
        return;
      }
    }

    const isFireFault = reportType === 'fire_fault';
    const computedAction: UnifiedActionStatus = isFirstAidComprehensiveLocationMode
      ? 'open'
      : selectedAction === RESOLVED_FIX_ACTION_LABEL
        ? 'resolved'
        : activeActionMeta.actionStatus;
    const computedExecutingParty = isFirstAidComprehensiveLocationMode
      ? ('fire_department' as const)
      : activeDeptMeta.executingParty;
    const computedExecutorLabelAr = isFirstAidComprehensiveLocationMode
      ? 'الأمن والسلامة'
      : selectedRespDept;
    const computedSeverity: SeverityLevel = selectedSeverity;

    const nowIso = new Date().toISOString();
    const synchronizedNotes = buildStructuredNotesForIso(nowIso);
    const dynamicSubCategory = isFireFault
      ? isSharedPodiumFireAlarmMode
        ? 'لوحة إنذار الحريق'
        : selectedFireComponentLabel
      : activeObservationCategoryLabel;
    const dynamicTrackDisplay = isSharedPodiumFireAlarmMode
      ? `${sharedAlarmType} — لوحة إنذار الحريق`
      : dynamicSubCategory
        ? `${activeTypeMeta.labelAr} — ${dynamicSubCategory}`
        : activeTypeMeta.labelAr;

    const dispatchMessage = buildAutomatedBilingualDispatchMessage({
      sourceSection: 'reports',
      workflowTrack: activeTypeMeta.workflowTrack,
      fireComponent: isFireFault ? activeFireCompMeta.key : undefined,
      fireComponentOther:
        isFireFault && activeFireCompMeta.key === 'other_component'
          ? activeFireCompMeta.labelAr
          : undefined,
      reportReceiver: 'safety',
      executingParty: computedExecutingParty,
      actionStatus: computedAction,
      floor: resolvedFloorValue,
      locationZone: resolvedZoneValue,
      area: resolvedAreaValue,
      formattedLocation,
      issuerName: issuerNameAr,
      issuerRoleAr,
      timestampIso: nowIso,
      customTrackLabelAr: dynamicTrackDisplay,
      customExecutorLabelAr: computedExecutorLabelAr,
      customSubCategoryAr: dynamicSubCategory,
    });

    const submittedPayload = {
      category: activeTypeMeta.category,
      floor: resolvedFloorValue,
      locationZone: resolvedZoneValue,
      area: resolvedAreaValue,
      severity: computedSeverity,
      title: autoReportPreview.title,
      notes: synchronizedNotes,
      photos: activeTypeMeta.category === 'incident' ? attachedPhotos : [],
      workflowTrack: activeTypeMeta.workflowTrack,
      locationType: isFirstAidComprehensiveLocationMode
        ? ('admin_department' as ReportLocationType)
        : locationType,
      fireComponent: isFireFault ? activeFireCompMeta.key : undefined,
      fireComponentOther:
        isFireFault && activeFireCompMeta.key === 'other_component'
          ? activeFireCompMeta.labelAr
          : undefined,
      reportReceiver: 'safety' as const,
      executingParty: computedExecutingParty,
      actionStatus: computedAction,
      deliveryChannel: 'not_sent' as const,
      automatedDispatchMessage: dispatchMessage,
      automatedDispatchSentAt: nowIso,
    };

    const firstAidTaskAssignments: FirstAidTaskDispatchAssignment[] =
      isFirstAidComprehensiveLocationMode
        ? selectedFirstAidLocations.map((locName) => {
            const assigneeIds = (
              firstAidLocationAssignees[locName] || []
            ).filter(Boolean);
            const isHotelFloor = canonicalFirstAidFloorSet.has(locName);
            return {
              location: formatFirstAidLocationDisplay(locName),
              ...(isHotelFloor ? { floor: locName } : {}),
              assigneeId: assigneeIds[0] || '',
              assigneeIds,
            };
          })
        : [];
    const cleanExtraNoteSnapshot = normalizeInput(optionalExtraNote);

    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const persistedReport = await onSubmitReport(submittedPayload);

      if (
        isFirstAidComprehensiveLocationMode &&
        onDispatchFirstAidTasks &&
        firstAidTaskAssignments.length > 0
      ) {
        await onDispatchFirstAidTasks({
          reportId: persistedReport?.id,
          itemDetail: selectedObsDetail,
          severity: computedSeverity,
          extraNote: cleanExtraNoteSnapshot || undefined,
          assignments: firstAidTaskAssignments,
        });
      }

      setLastSubmittedTitle(autoReportPreview.title);
      setLastSubmittedSnapshot(
        persistedReport || {
          id: computeNextSequentialPreviewId(submittedPayload.category),
          category: submittedPayload.category,
          floor: submittedPayload.floor,
          locationZone: submittedPayload.locationZone,
          area: submittedPayload.area,
          severity: submittedPayload.severity,
          title: submittedPayload.title,
          notes: submittedPayload.notes,
          photos: submittedPayload.photos,
          status: 'pending_supervisor',
          createdAt: nowIso,
          createdById: user.id,
          createdByName: issuerNameAr,
          supervisorNotes: '',
          reviewedByName: '',
          reviewedAt: '',
          managerNotified: false,
          managerNotifiedAt: '',
          workflowTrack: submittedPayload.workflowTrack,
          locationType: submittedPayload.locationType,
          fireComponent: submittedPayload.fireComponent,
          fireComponentOther: submittedPayload.fireComponentOther,
          reportReceiver: submittedPayload.reportReceiver,
          executingParty: submittedPayload.executingParty,
          actionStatus: submittedPayload.actionStatus,
          deliveryChannel: 'not_sent',
          automatedDispatchMessage: dispatchMessage,
          automatedDispatchSentAt: nowIso,
        }
      );
      setOptionalExtraNote('');
      setShowOptionalExtraNote(false);
      setAttachedPhotos([]);
      setRoomNumber('');
      setCustomDepartment('');
      setCustomFacility('');
      setSharedLocationCode('');
      setSharedZoneNumber('');
      setSharedAlarmTime('');
      setSharedResetTime('');
      setSharedAlarmReason('');
      setSelectedSeverity('medium');
      if (isFirstAidComprehensiveLocationMode) {
        setFirstAidLocationAssignees({});
      }
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  // Resolve real persisted report if present in Firestore-synced list
  const latestResolvedSubmittedReport = useMemo<HseReport | null>(() => {
    if (!lastSubmittedSnapshot) return null;
    const matchById = reports.find((r) => r.id === lastSubmittedSnapshot.id);
    if (matchById) return matchById;
    const match = reports.find(
      (r) =>
        r.title === lastSubmittedSnapshot.title &&
        r.createdById === user.id
    );
    return match || lastSubmittedSnapshot;
  }, [lastSubmittedSnapshot, reports, user.id]);

  const buildDraftPreviewReport = (): HseReport => {
    const isFireFault = reportType === 'fire_fault';
    const computedAction: UnifiedActionStatus = isFirstAidComprehensiveLocationMode
      ? 'open'
      : selectedAction === RESOLVED_FIX_ACTION_LABEL
        ? 'resolved'
        : activeActionMeta.actionStatus;
    const computedSeverity: SeverityLevel = selectedSeverity;
    const nowIso = new Date().toISOString();
    return {
      id: computeNextSequentialPreviewId(activeTypeMeta.category),
      category: activeTypeMeta.category,
      floor: resolvedFloorValue,
      locationZone: resolvedZoneValue,
      area: resolvedAreaValue,
      severity: computedSeverity,
      title: autoReportPreview.title,
      notes: buildStructuredNotesForIso(nowIso),
      photos: activeTypeMeta.category === 'incident' ? attachedPhotos : [],
      status: 'pending_supervisor',
      createdAt: nowIso,
      createdById: user.id,
      createdByName: issuerNameAr,
      supervisorNotes: '',
      reviewedByName: '',
      reviewedAt: '',
      managerNotified: false,
      managerNotifiedAt: '',
      workflowTrack: activeTypeMeta.workflowTrack,
      locationType: isFirstAidComprehensiveLocationMode
        ? ('admin_department' as ReportLocationType)
        : locationType,
      fireComponent: isFireFault ? activeFireCompMeta.key : undefined,
      fireComponentOther:
        isFireFault && activeFireCompMeta.key === 'other_component'
          ? activeFireCompMeta.labelAr
          : undefined,
      reportReceiver: 'safety',
      executingParty: isFirstAidComprehensiveLocationMode
        ? 'fire_department'
        : activeDeptMeta.executingParty,
      actionStatus: computedAction,
    };
  };

  const handleSaveCardPng = async (targetReport: HseReport) => {
    setSavingPreviewPng(true);
    try {
      await downloadReportCardPng(targetReport, lang);
    } finally {
      setSavingPreviewPng(false);
    }
  };

  return (
    <div dir="rtl" className="space-y-5 max-w-full overflow-x-hidden">
      {/* Executive Pullman Zamzam Makkah Header */}
      <header className="bg-[#3B443B] rounded-2xl px-4 py-4 sm:px-6 sm:py-5 text-white border border-[#2E362E]">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3.5">
          <div className="min-w-0 space-y-1">
            <h2 className="text-lg sm:text-xl font-extrabold text-white flex items-center gap-2 leading-snug">
              <FilePlus2 className="w-5 h-5 text-[#4ADE80] shrink-0" />
              <span className="truncate">البلاغات الميدانية</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#DCE5DD] leading-relaxed">
              رفع سريع للبلاغات الميدانية وملاحظات السلامة وأعطال نظام الحريق وطلبات الصيانة بالاختيار المباشر مع التجميع التلقائي للنص العربي الرسمي.
            </p>
          </div>

          {onNavigateToArchive && (
            <button
              type="button"
              onClick={onNavigateToArchive}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-xs sm:text-sm font-extrabold transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>التقارير وسجل المتابعة</span>
              <ArrowLeft className="w-4 h-4 shrink-0" />
            </button>
          )}
        </div>
      </header>

      {/* Confirmation Banner after Submitting a Field Report */}
      {lastSubmittedTitle && (
        <div className="rounded-2xl p-4 bg-[#EEFBF2] border border-[#86EFAC] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <CheckCircle2 className="w-5 h-5 text-[#166534] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-extrabold text-[#166534]">
                {lastSubmittedSnapshot?.actionStatus === 'resolved'
                  ? lastSubmittedSnapshot.notes?.includes('نطاق موقع الإنذار:')
                    ? 'تم تسجيل البلاغ وإغلاقه تلقائياً بنجاح (الحالة: مغلق)'
                    : 'تم تسجيل البلاغ وإغلاقه تلقائياً بنجاح (الحالة: مغلق — تم إصلاح الملاحظة)'
                  : 'تم تسجيل وإرسال البلاغ الميداني بنجاح وحفظه في سجل المتابعة'}
              </p>
              <p className="text-xs font-semibold text-[#3B443B] truncate mt-0.5">
                {lastSubmittedTitle}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {latestResolvedSubmittedReport && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setCardPreviewIsUnsaved(false);
                    setCardPreviewReport(latestResolvedSubmittedReport);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-[#F4F6F4] border border-[#D5DDD6] text-[#3B443B] text-xs font-extrabold transition cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>عرض البطاقة الرسمية</span>
                </button>
                <button
                  type="button"
                  disabled={savingPreviewPng}
                  onClick={() =>
                    void handleSaveCardPng(latestResolvedSubmittedReport)
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#5CE68C] text-[#1F261F] text-xs font-extrabold transition cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>حفظ كصورة للواتساب (PNG)</span>
                </button>
                {onPrintReport &&
                  !latestResolvedSubmittedReport.id.endsWith('-NEW') && (
                    <button
                      type="button"
                      onClick={() =>
                        onPrintReport(latestResolvedSubmittedReport.id)
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold transition cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-[#4ADE80]" />
                      <span>طباعة / PDF</span>
                    </button>
                  )}
              </>
            )}
            {onNavigateToArchive && (
              <button
                type="button"
                onClick={onNavigateToArchive}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-[#4ADE80] text-xs font-extrabold transition cursor-pointer"
              >
                <span>عرض في سجل المتابعة</span>
                <ArrowLeft className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Fast Choice-Based Field Incident & Maintenance Submission Form */}
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl p-4 sm:p-6 border border-[#DCE3DC] space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF2EE] pb-3.5">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-[#3B443B] text-[#4ADE80] inline-flex items-center justify-center shrink-0">
              <Flame className="w-4 h-4" />
            </span>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#3B443B]">
                نموذج البلاغ الميداني السريع (بالاختيار المباشر)
              </h3>
              <p className="text-[11px] font-semibold text-[#5A655A]">
                اختر نوع البلاغ والموقع والملاحظة والإجراء الفوري والجهة المسؤولة بلمسة واحدة دون كتابة يدوية.
              </p>
            </div>
          </div>
        </div>

        {formError && (
          <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
            <span>{formError}</span>
          </div>
        )}

        {/* ==============================================================
            STEP 1: Report Type (Support-editable + Firestore-synced)
           ============================================================== */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-[#3B443B] text-[#4ADE80] font-mono-tabular text-xs font-extrabold inline-flex items-center justify-center shrink-0">
                1
              </span>
              <label className="text-xs sm:text-sm font-extrabold text-[#3B443B]">
                نوع البلاغ / التقرير *
              </label>
            </div>
            {isSupportUser && (
              <button
                type="button"
                disabled={supportConfigBusy}
                onClick={() => startSupportAdd('report_type')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#3B443B] hover:bg-[#2E362E] text-[#4ADE80] text-[11px] font-extrabold cursor-pointer disabled:opacity-60"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>إضافة خيار</span>
              </button>
            )}
          </div>

          {isSupportUser && addingSection === 'report_type' && (
            <div className="p-2.5 rounded-xl bg-[#EEFBF2] border border-[#4ADE80]/80 flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={addDraftText}
                onChange={(e) => setAddDraftText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSupportSaveAdd();
                  } else if (e.key === 'Escape') {
                    resetSupportInlineEditors();
                  }
                }}
                placeholder="أدخل اسم نوع البلاغ الجديد..."
                className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border border-[#CBD5CC] bg-white text-xs font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
              />
              <button
                type="button"
                disabled={supportConfigBusy}
                onClick={() => void handleSupportSaveAdd()}
                className="px-3 py-1.5 rounded-lg bg-[#3B443B] text-[#4ADE80] text-xs font-extrabold cursor-pointer disabled:opacity-60"
              >
                حفظ
              </button>
              <button
                type="button"
                onClick={resetSupportInlineEditors}
                className="px-2.5 py-1.5 rounded-lg border border-[#CBD5CC] bg-white text-[#5A655A] text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {reportTypes.map((opt) => {
              const selected = reportType === opt.key;
              const IconComp = getReportTypeIcon(opt.key);
              const isEditingThis =
                isSupportUser &&
                editingTarget?.section === 'report_type' &&
                editingTarget.idOrIndex === opt.key;
              const isDeletingThis =
                isSupportUser &&
                deletingTarget?.section === 'report_type' &&
                deletingTarget.idOrIndex === opt.key;

              if (isEditingThis) {
                return (
                  <div
                    key={opt.key}
                    className="col-span-2 p-2 rounded-xl border-2 border-[#4ADE80] bg-[#EEFBF2] flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={editDraftText}
                      onChange={(e) => setEditDraftText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSupportSaveEdit();
                        } else if (e.key === 'Escape') {
                          resetSupportInlineEditors();
                        }
                      }}
                      className="flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-[#CBD5CC] bg-white text-xs font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                    />
                    <button
                      type="button"
                      disabled={supportConfigBusy}
                      onClick={() => void handleSupportSaveEdit()}
                      className="px-2.5 py-1 rounded-lg bg-[#3B443B] text-[#4ADE80] text-[11px] font-extrabold cursor-pointer"
                    >
                      حفظ
                    </button>
                    <button
                      type="button"
                      onClick={resetSupportInlineEditors}
                      className="px-2 py-1 rounded-lg bg-white border border-[#CBD5CC] text-[#5A655A] text-[11px] font-bold cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                );
              }

              return (
                <div
                  key={opt.key}
                  className={`rounded-xl border-2 transition flex flex-col ${
                    selected
                      ? 'bg-[#3B443B] text-white border-[#4ADE80] shadow-xs'
                      : 'bg-white text-[#3B443B] border-[#DCE3DC] hover:bg-[#F4F6F4] hover:border-[#3B443B]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleSelectReportType(opt.key)}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-xs font-extrabold cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <IconComp
                        className={`w-4 h-4 shrink-0 ${
                          selected ? 'text-[#4ADE80]' : 'text-[#3B443B]'
                        }`}
                      />
                      <span className="truncate">{opt.labelAr}</span>
                    </span>
                    {selected && (
                      <CheckCircle2 className="w-4 h-4 text-[#4ADE80] shrink-0" />
                    )}
                  </button>
                  {isSupportUser && (
                    <div
                      className={`px-2.5 py-1 border-t flex items-center justify-end gap-1.5 text-[10px] font-bold ${
                        selected
                          ? 'border-white/15 bg-black/15 text-[#DCE5DD]'
                          : 'border-[#EEF2EE] bg-[#F8FAF8] text-[#5A655A]'
                      }`}
                    >
                      {isDeletingThis ? (
                        <>
                          <span className="text-rose-500 font-extrabold">
                            حذف؟
                          </span>
                          <button
                            type="button"
                            disabled={supportConfigBusy}
                            onClick={() =>
                              void handleSupportConfirmDelete(
                                'report_type',
                                opt.key
                              )
                            }
                            className="px-1.5 py-0.5 rounded bg-rose-600 text-white cursor-pointer"
                          >
                            نعم
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletingTarget(null)}
                            className="px-1.5 py-0.5 rounded bg-white text-[#3B443B] border border-[#CBD5CC] cursor-pointer"
                          >
                            لا
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              startSupportEdit(
                                'report_type',
                                opt.key,
                                opt.labelAr
                              )
                            }
                            className="inline-flex items-center gap-0.5 hover:text-[#4ADE80] cursor-pointer"
                            title="تعديل"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>تعديل</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeletingTarget({
                                section: 'report_type',
                                idOrIndex: opt.key,
                              })
                            }
                            className="inline-flex items-center gap-0.5 text-rose-500 hover:text-rose-600 cursor-pointer"
                            title="حذف"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>حذف</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* ==============================================================
            STEP 2: 2-Tier Observation Selector / Fire Component (Support-editable)
           ============================================================== */}
        <div className="space-y-3 pt-4 border-t border-[#EEF2EE]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-[#3B443B] text-[#4ADE80] font-mono-tabular text-xs font-extrabold inline-flex items-center justify-center shrink-0">
                2
              </span>
              <label className="text-xs sm:text-sm font-extrabold text-[#3B443B]">
                {reportType === 'fire_fault'
                  ? 'تحديد قطعة نظام الحريق وطبيعة العطل *'
                  : 'الملاحظة / الواقعة الميدانية *'}
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-bold text-[#166534] bg-[#EEFBF2] border border-[#BBF7D0] px-2.5 py-1 rounded-lg">
                {activeObservationText}
              </span>
            </div>
          </div>

          {reportType === 'fire_fault' ? (
            <div className="space-y-3">
              {/* Fire System Component Chips */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="block text-xs font-extrabold text-[#5A655A]">
                    القطعة / المعدة في نظام الحريق:
                  </span>
                  {isSupportUser && (
                    <button
                      type="button"
                      disabled={supportConfigBusy}
                      onClick={() => startSupportAdd('fire_component')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#3B443B] hover:bg-[#2E362E] text-[#4ADE80] text-[11px] font-extrabold cursor-pointer disabled:opacity-60"
                    >
                      <Plus className="w-3 h-3" />
                      <span>إضافة خيار</span>
                    </button>
                  )}
                </div>

                {isSupportUser && addingSection === 'fire_component' && (
                  <div className="p-2.5 rounded-xl bg-[#EEFBF2] border border-[#4ADE80]/80 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={addDraftText}
                      onChange={(e) => setAddDraftText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSupportSaveAdd();
                        } else if (e.key === 'Escape') {
                          resetSupportInlineEditors();
                        }
                      }}
                      placeholder="أدخل اسم قطعة نظام الحريق..."
                      className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border border-[#CBD5CC] bg-white text-xs font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                    />
                    <button
                      type="button"
                      disabled={supportConfigBusy}
                      onClick={() => void handleSupportSaveAdd()}
                      className="px-3 py-1.5 rounded-lg bg-[#3B443B] text-[#4ADE80] text-xs font-extrabold cursor-pointer"
                    >
                      حفظ
                    </button>
                    <button
                      type="button"
                      onClick={resetSupportInlineEditors}
                      className="px-2.5 py-1.5 rounded-lg border border-[#CBD5CC] bg-white text-[#5A655A] text-xs font-bold cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {fireComponentChips.map((comp, idx) => {
                    const picked = selectedFireComponentLabel === comp.labelAr;
                    const isEditingThis =
                      isSupportUser &&
                      editingTarget?.section === 'fire_component' &&
                      editingTarget.idOrIndex === idx;
                    const isDeletingThis =
                      isSupportUser &&
                      deletingTarget?.section === 'fire_component' &&
                      deletingTarget.idOrIndex === idx;

                    if (isEditingThis) {
                      return (
                        <div
                          key={`edit-comp-${idx}`}
                          className="p-1.5 rounded-xl border-2 border-[#4ADE80] bg-[#EEFBF2] flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            value={editDraftText}
                            onChange={(e) => setEditDraftText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleSupportSaveEdit();
                              } else if (e.key === 'Escape') {
                                resetSupportInlineEditors();
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg border border-[#CBD5CC] bg-white text-xs font-bold text-[#1E251E] flex-1 min-w-0 focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                          />
                          <button
                            type="button"
                            disabled={supportConfigBusy}
                            onClick={() => void handleSupportSaveEdit()}
                            className="px-2 py-1 rounded-lg bg-[#3B443B] text-[#4ADE80] text-[11px] font-extrabold cursor-pointer"
                          >
                            حفظ
                          </button>
                          <button
                            type="button"
                            onClick={resetSupportInlineEditors}
                            className="px-2 py-1 rounded-lg bg-white border border-[#CBD5CC] text-[#5A655A] text-[11px] font-bold cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={`${comp.labelAr}-${idx}`}
                        className={`flex items-center justify-between rounded-xl border transition overflow-hidden ${
                          picked
                            ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B] shadow-xs'
                            : 'bg-[#F8FAF8] text-[#3B443B] border-[#DCE3DC] hover:border-[#3B443B]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectFireComponent(comp.labelAr)}
                          className="flex-1 text-start px-3.5 py-2.5 text-xs sm:text-sm font-extrabold flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="leading-snug">{comp.labelAr}</span>
                          {picked && (
                            <Check className="w-4 h-4 text-[#4ADE80] shrink-0" />
                          )}
                        </button>
                        {isSupportUser && (
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-1 border-s text-[10px] font-bold ${
                              picked
                                ? 'border-white/15 bg-black/15'
                                : 'border-[#DCE3DC] bg-white/80'
                            }`}
                          >
                            {isDeletingThis ? (
                              <>
                                <button
                                  type="button"
                                  disabled={supportConfigBusy}
                                  onClick={() =>
                                    void handleSupportConfirmDelete(
                                      'fire_component',
                                      idx
                                    )
                                  }
                                  className="px-1.5 py-0.5 rounded bg-rose-600 text-white cursor-pointer"
                                >
                                  حذف
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingTarget(null)}
                                  className="px-1 py-0.5 rounded bg-white text-[#3B443B] border border-[#CBD5CC] cursor-pointer"
                                >
                                  لا
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    startSupportEdit(
                                      'fire_component',
                                      idx,
                                      comp.labelAr
                                    )
                                  }
                                  className="p-1 rounded hover:bg-black/10 cursor-pointer"
                                  title="تعديل"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeletingTarget({
                                      section: 'fire_component',
                                      idOrIndex: idx,
                                    })
                                  }
                                  className="p-1 rounded text-rose-500 hover:bg-rose-50 cursor-pointer"
                                  title="حذف"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </>
                            )}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Fire Fault Nature Chips (Dynamic Per Selected Equipment) */}
              <div className="space-y-2 rounded-xl bg-[#F8FAF8] border border-[#DCE3DC] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="block text-xs font-extrabold text-[#3B443B]">
                      طبيعة العطل / الخلل:
                    </span>
                    {selectedFireComponentLabel && (
                      <span className="px-2 py-0.5 rounded-md bg-[#3B443B] text-[#4ADE80] text-[11px] font-extrabold">
                        {selectedFireComponentLabel}
                      </span>
                    )}
                  </div>
                  {isSupportUser && (
                    <button
                      type="button"
                      disabled={supportConfigBusy}
                      onClick={() => startSupportAdd('fire_fault')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#3B443B] hover:bg-[#2E362E] text-[#4ADE80] text-[11px] font-extrabold cursor-pointer disabled:opacity-60"
                    >
                      <Plus className="w-3 h-3" />
                      <span>إضافة خيار</span>
                    </button>
                  )}
                </div>

                {isSupportUser && addingSection === 'fire_fault' && (
                  <div className="p-2.5 rounded-xl bg-[#EEFBF2] border border-[#4ADE80]/80 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={addDraftText}
                      onChange={(e) => setAddDraftText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSupportSaveAdd();
                        } else if (e.key === 'Escape') {
                          resetSupportInlineEditors();
                        }
                      }}
                      placeholder={`أدخل طبيعة العطل لـ (${selectedFireComponentLabel})...`}
                      className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border border-[#CBD5CC] bg-white text-xs font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                    />
                    <button
                      type="button"
                      disabled={supportConfigBusy}
                      onClick={() => void handleSupportSaveAdd()}
                      className="px-3 py-1.5 rounded-lg bg-[#3B443B] text-[#4ADE80] text-xs font-extrabold cursor-pointer"
                    >
                      حفظ
                    </button>
                    <button
                      type="button"
                      onClick={resetSupportInlineEditors}
                      className="px-2.5 py-1.5 rounded-lg border border-[#CBD5CC] bg-white text-[#5A655A] text-xs font-bold cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {activeFireFaultChips.map((fault, idx) => {
                    const picked = selectedFireFault === fault;
                    const isEditingThis =
                      isSupportUser &&
                      editingTarget?.section === 'fire_fault' &&
                      editingTarget.idOrIndex === idx;
                    const isDeletingThis =
                      isSupportUser &&
                      deletingTarget?.section === 'fire_fault' &&
                      deletingTarget.idOrIndex === idx;

                    if (isEditingThis) {
                      return (
                        <div
                          key={`edit-fault-${idx}`}
                          className="p-1.5 rounded-xl border-2 border-[#4ADE80] bg-[#EEFBF2] flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            value={editDraftText}
                            onChange={(e) => setEditDraftText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleSupportSaveEdit();
                              } else if (e.key === 'Escape') {
                                resetSupportInlineEditors();
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg border border-[#CBD5CC] bg-white text-xs font-bold text-[#1E251E] flex-1 min-w-0 focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                          />
                          <button
                            type="button"
                            disabled={supportConfigBusy}
                            onClick={() => void handleSupportSaveEdit()}
                            className="px-2 py-1 rounded-lg bg-[#3B443B] text-[#4ADE80] text-[11px] font-extrabold cursor-pointer"
                          >
                            حفظ
                          </button>
                          <button
                            type="button"
                            onClick={resetSupportInlineEditors}
                            className="px-2 py-1 rounded-lg bg-white border border-[#CBD5CC] text-[#5A655A] text-[11px] font-bold cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      );
                    }

                    const isSharedPodiumFaultOption =
                      fault === SHARED_PODIUM_FIRE_ALARM_FAULT_LABEL;
                    return (
                      <div
                        key={`${fault}-${idx}`}
                        className={`flex items-center justify-between rounded-xl border transition overflow-hidden ${
                          isSharedPodiumFaultOption ? 'sm:col-span-2' : ''
                        } ${
                          picked
                            ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B] shadow-xs'
                            : 'bg-[#F8FAF8] text-[#3B443B] border-[#DCE3DC] hover:border-[#3B443B]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedFireFault(fault)}
                          className="flex-1 text-start px-3.5 py-2.5 text-xs sm:text-sm font-bold flex items-center justify-between gap-2 cursor-pointer select-none touch-manipulation"
                        >
                          <span className="leading-snug">{fault}</span>
                          {picked && (
                            <Check className="w-4 h-4 text-[#4ADE80] shrink-0" />
                          )}
                        </button>
                        {isSupportUser && (
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-1 border-s text-[10px] font-bold ${
                              picked
                                ? 'border-white/15 bg-black/15'
                                : 'border-[#DCE3DC] bg-white/80'
                            }`}
                          >
                            {isDeletingThis ? (
                              <>
                                <button
                                  type="button"
                                  disabled={supportConfigBusy}
                                  onClick={() =>
                                    void handleSupportConfirmDelete(
                                      'fire_fault',
                                      idx
                                    )
                                  }
                                  className="px-1.5 py-0.5 rounded bg-rose-600 text-white cursor-pointer"
                                >
                                  حذف
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingTarget(null)}
                                  className="px-1 py-0.5 rounded bg-white text-[#3B443B] border border-[#CBD5CC] cursor-pointer"
                                >
                                  لا
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    startSupportEdit('fire_fault', idx, fault)
                                  }
                                  className="p-1 rounded hover:bg-black/10 cursor-pointer"
                                  title="تعديل"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeletingTarget({
                                      section: 'fire_fault',
                                      idOrIndex: idx,
                                    })
                                  }
                                  className="p-1 rounded text-rose-500 hover:bg-rose-50 cursor-pointer"
                                  title="حذف"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </>
                            )}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {isSharedPodiumFireAlarmMode && (
                  <div className="mt-3 pt-3 border-t border-[#DCE3DC] space-y-3.5 rounded-xl bg-white p-3.5 border border-[#DCE3DC]">
                    {/* 1. نطاق موقع الإنذار */}
                    <div className="space-y-2">
                      <span className="block text-xs font-extrabold text-[#3B443B]">
                        نطاق موقع الإنذار *
                      </span>
                      <div className="grid grid-cols-1 gap-2">
                        {SHARED_PODIUM_ALARM_SCOPE_OPTIONS.map((scopeOpt) => {
                          const pickedScope = sharedAlarmScope === scopeOpt;
                          return (
                            <button
                              key={scopeOpt}
                              type="button"
                              onClick={() => {
                                setSharedAlarmScope(scopeOpt);
                                setFormError(null);
                              }}
                              className={`w-full text-right px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-bold flex items-center justify-between gap-2 cursor-pointer select-none touch-manipulation transition ${
                                pickedScope
                                  ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B] shadow-xs'
                                  : 'bg-[#F8FAF8] text-[#3B443B] border-[#DCE3DC] hover:border-[#3B443B]'
                              }`}
                            >
                              <span className="leading-snug">{scopeOpt}</span>
                              {pickedScope && (
                                <Check className="w-4 h-4 text-[#4ADE80] shrink-0" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* 2. نوع الإنذار & تفعيل نظام الحريق (صف متوازن من عمودين) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                      <div className="space-y-2">
                        <span className="block text-xs font-extrabold text-[#3B443B]">
                          نوع الإنذار *
                        </span>
                        <div className="grid grid-cols-3 gap-2">
                          {SHARED_PODIUM_ALARM_TYPE_OPTIONS.map((typeOpt) => {
                            const pickedType = sharedAlarmType === typeOpt;
                            return (
                              <button
                                key={typeOpt}
                                type="button"
                                onClick={() => {
                                  setSharedAlarmType(typeOpt);
                                  setFormError(null);
                                }}
                                className={`h-10 px-2.5 rounded-xl border text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1 cursor-pointer select-none touch-manipulation transition ${
                                  pickedType
                                    ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B] shadow-xs'
                                    : 'bg-[#F8FAF8] text-[#3B443B] border-[#DCE3DC] hover:border-[#3B443B]'
                                }`}
                              >
                                <span className="truncate">{typeOpt}</span>
                                {pickedType && (
                                  <Check className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <span className="block text-xs font-extrabold text-[#3B443B]">
                          تفعيل نظام الحريق *
                        </span>
                        <div className="grid grid-cols-2 gap-2">
                          {SHARED_PODIUM_SYSTEM_ACTIVATED_OPTIONS.map(
                            (actOpt) => {
                              const pickedAct =
                                sharedSystemActivated === actOpt;
                              return (
                                <button
                                  key={actOpt}
                                  type="button"
                                  onClick={() => {
                                    setSharedSystemActivated(actOpt);
                                    setFormError(null);
                                  }}
                                  className={`h-10 px-3 rounded-xl border text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer select-none touch-manipulation transition ${
                                    pickedAct
                                      ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B] shadow-xs'
                                      : 'bg-[#F8FAF8] text-[#3B443B] border-[#DCE3DC] hover:border-[#3B443B]'
                                  }`}
                                >
                                  <span>{actOpt}</span>
                                  {pickedAct && (
                                    <Check className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />
                                  )}
                                </button>
                              );
                            }
                          )}
                        </div>
                      </div>
                    </div>

                    {/* 3. حقول اختيارية مختصرة بالعربية */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2 border-t border-[#EEF2EE]">
                      <div>
                        <label className="block text-[11px] font-extrabold text-[#3B443B] mb-1">
                          رمز الموقع (اختياري)
                        </label>
                        <input
                          type="text"
                          value={sharedLocationCode}
                          onChange={(e) =>
                            setSharedLocationCode(e.target.value)
                          }
                          placeholder="اختياري"
                          className="w-full h-10 px-3 rounded-xl border border-[#CBD5CC] bg-[#F8FAF8] text-xs sm:text-sm font-bold text-[#1E251E] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-extrabold text-[#3B443B] mb-1">
                          رقم المنطقة (اختياري)
                        </label>
                        <input
                          type="text"
                          value={sharedZoneNumber}
                          onChange={(e) => setSharedZoneNumber(e.target.value)}
                          placeholder="اختياري"
                          className="w-full h-10 px-3 rounded-xl border border-[#CBD5CC] bg-[#F8FAF8] text-xs sm:text-sm font-bold text-[#1E251E] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-extrabold text-[#3B443B] mb-1">
                          وقت الإنذار (اختياري)
                        </label>
                        <input
                          type="text"
                          value={sharedAlarmTime}
                          onChange={(e) => setSharedAlarmTime(e.target.value)}
                          placeholder="مثال: 14:30"
                          className="w-full h-10 px-3 rounded-xl border border-[#CBD5CC] bg-[#F8FAF8] text-xs sm:text-sm font-bold font-mono-tabular text-[#1E251E] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-extrabold text-[#3B443B] mb-1">
                          وقت الإعادة (اختياري)
                        </label>
                        <input
                          type="text"
                          value={sharedResetTime}
                          onChange={(e) => setSharedResetTime(e.target.value)}
                          placeholder="مثال: 14:45"
                          className="w-full h-10 px-3 rounded-xl border border-[#CBD5CC] bg-[#F8FAF8] text-xs sm:text-sm font-bold font-mono-tabular text-[#1E251E] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-extrabold text-[#3B443B] mb-1">
                          سبب الإنذار (اختياري)
                        </label>
                        <input
                          type="text"
                          value={sharedAlarmReason}
                          onChange={(e) => setSharedAlarmReason(e.target.value)}
                          placeholder="مثال: دخان أو رائحة من خارج نطاق الفندق"
                          className="w-full h-10 px-3 rounded-xl border border-[#CBD5CC] bg-[#F8FAF8] text-xs sm:text-sm font-bold text-[#1E251E] focus:outline-none focus:bg-white focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Tier 2A — Observation Category (hidden when Step 1 maps directly to 2B) */}
              {showTier2A && (
              <div className="space-y-2 rounded-xl bg-[#F8FAF8] border border-[#DCE3DC] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-[#3B443B] text-[#4ADE80] font-mono-tabular text-[10px] font-extrabold">
                      2A
                    </span>
                    <span className="text-xs font-extrabold text-[#3B443B]">
                      تصنيف الملاحظة *
                    </span>
                  </div>
                  {isSupportUser && (
                    <button
                      type="button"
                      disabled={supportConfigBusy}
                      onClick={() => startSupportAdd('obs_category')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#3B443B] hover:bg-[#2E362E] text-[#4ADE80] text-[11px] font-extrabold cursor-pointer disabled:opacity-60"
                    >
                      <Plus className="w-3 h-3" />
                      <span>إضافة خيار</span>
                    </button>
                  )}
                </div>

                {isSupportUser && addingSection === 'obs_category' && (
                  <div className="p-2.5 rounded-xl bg-[#EEFBF2] border border-[#4ADE80]/80 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={addDraftText}
                      onChange={(e) => setAddDraftText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSupportSaveAdd();
                        } else if (e.key === 'Escape') {
                          resetSupportInlineEditors();
                        }
                      }}
                      placeholder="أدخل اسم تصنيف الملاحظة الجديد..."
                      className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-[#CBD5CC] bg-white text-xs font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                    />
                    <button
                      type="button"
                      disabled={supportConfigBusy}
                      onClick={() => void handleSupportSaveAdd()}
                      className="px-3 py-1.5 rounded-lg bg-[#3B443B] text-[#4ADE80] text-xs font-extrabold cursor-pointer"
                    >
                      حفظ
                    </button>
                    <button
                      type="button"
                      onClick={resetSupportInlineEditors}
                      className="px-2.5 py-1.5 rounded-lg border border-[#CBD5CC] bg-white text-[#5A655A] text-xs font-bold cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {displayedObsCategories.map((cat) => {
                    const picked = activeObsCategory?.id === cat.id;
                    const isEditingThis =
                      isSupportUser &&
                      editingTarget?.section === 'obs_category' &&
                      editingTarget.idOrIndex === cat.id;
                    const isDeletingThis =
                      isSupportUser &&
                      deletingTarget?.section === 'obs_category' &&
                      deletingTarget.idOrIndex === cat.id;

                    if (isEditingThis) {
                      return (
                        <div
                          key={`edit-cat-${cat.id}`}
                          className="p-1.5 rounded-xl border-2 border-[#4ADE80] bg-[#EEFBF2] flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            value={editDraftText}
                            onChange={(e) => setEditDraftText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleSupportSaveEdit();
                              } else if (e.key === 'Escape') {
                                resetSupportInlineEditors();
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg border border-[#CBD5CC] bg-white text-xs font-bold text-[#1E251E] flex-1 min-w-0 focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                          />
                          <button
                            type="button"
                            disabled={supportConfigBusy}
                            onClick={() => void handleSupportSaveEdit()}
                            className="px-2 py-1 rounded-lg bg-[#3B443B] text-[#4ADE80] text-[11px] font-extrabold cursor-pointer"
                          >
                            حفظ
                          </button>
                          <button
                            type="button"
                            onClick={resetSupportInlineEditors}
                            className="px-2 py-1 rounded-lg bg-white border border-[#CBD5CC] text-[#5A655A] text-[11px] font-bold cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={cat.id}
                        className={`flex items-center justify-between rounded-xl border-2 transition overflow-hidden ${
                          picked
                            ? 'bg-[#3B443B] text-white border-[#4ADE80] shadow-xs'
                            : 'bg-white text-[#3B443B] border-[#DCE3DC] hover:border-[#3B443B]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleSelectObsCategory(cat.id)}
                          className="flex-1 text-start inline-flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs sm:text-sm font-extrabold cursor-pointer"
                        >
                          <span className="leading-snug">{cat.labelAr}</span>
                          {picked && (
                            <Check className="w-4 h-4 text-[#4ADE80] shrink-0" />
                          )}
                        </button>
                        {isSupportUser && (
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-1 border-s text-[10px] font-bold ${
                              picked
                                ? 'border-white/15 bg-black/15'
                                : 'border-[#DCE3DC] bg-[#F8FAF8]'
                            }`}
                          >
                            {isDeletingThis ? (
                              <>
                                <button
                                  type="button"
                                  disabled={supportConfigBusy}
                                  onClick={() =>
                                    void handleSupportConfirmDelete(
                                      'obs_category',
                                      cat.id
                                    )
                                  }
                                  className="px-1.5 py-0.5 rounded bg-rose-600 text-white cursor-pointer"
                                >
                                  حذف
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingTarget(null)}
                                  className="px-1.5 py-0.5 rounded bg-white text-[#3B443B] border border-[#CBD5CC] cursor-pointer"
                                >
                                  لا
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    startSupportEdit(
                                      'obs_category',
                                      cat.id,
                                      cat.labelAr
                                    )
                                  }
                                  className="p-1 rounded hover:bg-black/10 cursor-pointer"
                                  title="تعديل"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeletingTarget({
                                      section: 'obs_category',
                                      idOrIndex: cat.id,
                                    })
                                  }
                                  className="p-1 rounded text-rose-500 hover:bg-rose-50 cursor-pointer"
                                  title="حذف"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </>
                            )}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
              )}

              {/* Tier 2B — Specific Detail / Affected Element (تفصيل الملاحظة / العنصر المتأثر) */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-[#EEFBF2] border border-[#86EFAC] text-[#166534] font-mono-tabular text-[10px] font-extrabold">
                      2B
                    </span>
                    <span className="text-xs font-extrabold text-[#3B443B]">
                      تفصيل الملاحظة / العنصر المتأثر ({activeObservationCategoryLabel}) *
                    </span>
                  </div>
                  {isSupportUser && (
                    <button
                      type="button"
                      disabled={supportConfigBusy}
                      onClick={() => startSupportAdd('obs_detail')}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#3B443B] hover:bg-[#2E362E] text-[#4ADE80] text-[11px] font-extrabold cursor-pointer disabled:opacity-60"
                    >
                      <Plus className="w-3 h-3" />
                      <span>إضافة خيار</span>
                    </button>
                  )}
                </div>

                {isSupportUser && addingSection === 'obs_detail' && (
                  <div className="p-2.5 rounded-xl bg-[#EEFBF2] border border-[#4ADE80]/80 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={addDraftText}
                      onChange={(e) => setAddDraftText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleSupportSaveAdd();
                        } else if (e.key === 'Escape') {
                          resetSupportInlineEditors();
                        }
                      }}
                      placeholder={`أدخل تفصيلاً جديداً ضمن "${activeObservationCategoryLabel}"...`}
                      className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-[#CBD5CC] bg-white text-xs font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                    />
                    <button
                      type="button"
                      disabled={supportConfigBusy}
                      onClick={() => void handleSupportSaveAdd()}
                      className="px-3 py-1.5 rounded-lg bg-[#3B443B] text-[#4ADE80] text-xs font-extrabold cursor-pointer"
                    >
                      حفظ
                    </button>
                    <button
                      type="button"
                      onClick={resetSupportInlineEditors}
                      className="px-2.5 py-1.5 rounded-lg border border-[#CBD5CC] bg-white text-[#5A655A] text-xs font-bold cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {activeObsDetails.map((detail, idx) => {
                    const picked = selectedObsDetail === detail;
                    const isEditingThis =
                      isSupportUser &&
                      editingTarget?.section === 'obs_detail' &&
                      editingTarget.idOrIndex === idx;
                    const isDeletingThis =
                      isSupportUser &&
                      deletingTarget?.section === 'obs_detail' &&
                      deletingTarget.idOrIndex === idx;

                    if (isEditingThis) {
                      return (
                        <div
                          key={`edit-detail-${idx}`}
                          className="p-2 rounded-xl border-2 border-[#4ADE80] bg-[#EEFBF2] flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            value={editDraftText}
                            onChange={(e) => setEditDraftText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleSupportSaveEdit();
                              } else if (e.key === 'Escape') {
                                resetSupportInlineEditors();
                              }
                            }}
                            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-[#CBD5CC] bg-white text-xs font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                          />
                          <button
                            type="button"
                            disabled={supportConfigBusy}
                            onClick={() => void handleSupportSaveEdit()}
                            className="px-2.5 py-1.5 rounded-lg bg-[#3B443B] text-[#4ADE80] text-[11px] font-extrabold cursor-pointer"
                          >
                            حفظ
                          </button>
                          <button
                            type="button"
                            onClick={resetSupportInlineEditors}
                            className="px-2 py-1.5 rounded-lg bg-white border border-[#CBD5CC] text-[#5A655A] text-[11px] font-bold cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={`${activeObsCategory?.id}-${detail}-${idx}`}
                        className={`rounded-xl border transition flex items-center justify-between gap-2 overflow-hidden ${
                          picked
                            ? 'bg-[#3B443B] text-white border-[#4ADE80] shadow-xs'
                            : 'bg-[#F8FAF8] text-[#1E251E] border-[#DCE3DC] hover:bg-white hover:border-[#3B443B]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedObsDetail(detail)}
                          className="flex-1 text-start px-3.5 py-2.5 text-xs sm:text-sm font-bold flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="leading-snug">{detail}</span>
                          {picked && (
                            <Check className="w-4 h-4 text-[#4ADE80] shrink-0" />
                          )}
                        </button>
                        {isSupportUser && (
                          <div
                            className={`flex items-center gap-1 px-2 py-1.5 border-s shrink-0 text-[11px] font-bold ${
                              picked
                                ? 'border-white/15 bg-black/15'
                                : 'border-[#DCE3DC] bg-white/80'
                            }`}
                          >
                            {isDeletingThis ? (
                              <>
                                <button
                                  type="button"
                                  disabled={supportConfigBusy}
                                  onClick={() =>
                                    void handleSupportConfirmDelete(
                                      'obs_detail',
                                      idx
                                    )
                                  }
                                  className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-extrabold cursor-pointer"
                                >
                                  حذف
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingTarget(null)}
                                  className="px-1.5 py-0.5 rounded bg-white text-[#3B443B] border border-[#CBD5CC] text-[10px] cursor-pointer"
                                >
                                  إلغاء
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    startSupportEdit('obs_detail', idx, detail)
                                  }
                                  className="p-1 rounded hover:bg-black/10 cursor-pointer"
                                  title="تعديل"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeletingTarget({
                                      section: 'obs_detail',
                                      idOrIndex: idx,
                                    })
                                  }
                                  className="p-1 rounded text-rose-500 hover:bg-rose-50 cursor-pointer"
                                  title="حذف"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {isEntrapmentCategorySelected && (
                  <div className="pt-3 mt-1 border-t border-[#EEF2EE] space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#47524A]">
                        هل تم فك الاحتجاز؟
                      </span>
                      <span className="text-[11px] font-bold text-[#6E7A6E]">
                        سؤال اختياري سريع
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(
                        [
                          {
                            value: 'نعم',
                            label: 'نعم (تم فك الاحتجاز)',
                          },
                          {
                            value: 'لا',
                            label: 'لا (ما زال الاحتجاز قائماً)',
                          },
                        ] as const
                      ).map((opt) => {
                        const picked = entrapmentReleasedStatus === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() =>
                              setEntrapmentReleasedStatus((prev) =>
                                prev === opt.value ? '' : opt.value
                              )
                            }
                            className={`rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm font-bold flex items-center justify-between gap-2 text-start transition cursor-pointer ${
                              picked
                                ? 'bg-[#47524A] text-white border-[#4ADE80] shadow-xs'
                                : 'bg-[#F8FAF8] text-[#1E251E] border-[#DCE3DC] hover:bg-white hover:border-[#47524A]'
                            }`}
                          >
                            <span className="leading-snug">{opt.label}</span>
                            {picked && (
                              <Check className="w-4 h-4 text-[#4ADE80] shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* ==============================================================
            STEP 3: Multi-Floor & Zone Location Selector (or Comprehensive Locations for First Aid Kits)
           ============================================================== */}
        <div className="space-y-3 pt-4 border-t border-[#EEF2EE]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-[#3B443B] text-[#4ADE80] font-mono-tabular text-xs font-extrabold inline-flex items-center justify-center shrink-0">
                3
              </span>
              <label className="text-xs sm:text-sm font-extrabold text-[#3B443B]">
                {isFirstAidComprehensiveLocationMode
                  ? 'الموقع (المواقع الشاملة والأدوار) *'
                  : 'الموقع (الدور / المنطقة) *'}
              </label>
            </div>
            {isFirstAidComprehensiveLocationMode ? (
              isSupportUser ? (
                <button
                  type="button"
                  disabled={supportConfigBusy}
                  onClick={() => startSupportAdd('first_aid_location')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#3B443B] hover:bg-[#2E362E] text-[#4ADE80] text-[11px] font-extrabold cursor-pointer disabled:opacity-60"
                >
                  <Plus className="w-3 h-3" />
                  <span>إضافة خيار</span>
                </button>
              ) : (
                <span className="text-[11px] font-bold text-[#5A655A]">
                  يمكنك اختيار موقع أو دور واحد أو أكثر
                </span>
              )
            ) : isSharedExternalTowerOnly ? (
              <span className="text-[11px] font-bold text-[#5A655A]">
                الإنذار خارج نطاق الفندق — لا يلزم اختيار دور من الفندق
              </span>
            ) : isSharedOutsideSmokeEntered ? (
              <button
                type="button"
                onClick={() =>
                  setShowAllFloorsForOutsideSmoke((prev) => !prev)
                }
                className="text-[11px] font-extrabold text-[#15803D] hover:text-[#166534] underline cursor-pointer select-none touch-manipulation"
              >
                {showAllFloorsForOutsideSmoke
                  ? 'الاكتفاء بالأدوار المشتركة فقط'
                  : 'عرض باقي الأدوار'}
              </button>
            ) : (
              <span className="text-[11px] font-bold text-[#5A655A]">
                يمكنك اختيار دور واحد أو عدة أدوار معاً
              </span>
            )}
          </div>

          {isFirstAidComprehensiveLocationMode ? (
            <div className="space-y-3">
              {isSupportUser && addingSection === 'first_aid_location' && (
                <div className="p-2.5 rounded-xl bg-[#EEFBF2] border border-[#4ADE80]/80 flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={addDraftText}
                    onChange={(e) => setAddDraftText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleSupportSaveAdd();
                      } else if (e.key === 'Escape') {
                        resetSupportInlineEditors();
                      }
                    }}
                    placeholder="أدخل اسم الموقع الشامل الجديد..."
                    className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-[#CBD5CC] bg-white text-xs font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                  />
                  <button
                    type="button"
                    disabled={supportConfigBusy}
                    onClick={() => void handleSupportSaveAdd()}
                    className="px-3 py-1.5 rounded-lg bg-[#3B443B] text-[#4ADE80] text-xs font-extrabold cursor-pointer"
                  >
                    حفظ
                  </button>
                  <button
                    type="button"
                    onClick={resetSupportInlineEditors}
                    className="px-2.5 py-1.5 rounded-lg border border-[#CBD5CC] bg-white text-[#5A655A] text-xs font-bold cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="text-[11px] font-bold text-[#5A655A]">
                  المواقع السريعة (المطاعم والمكاتب)
                </div>
                <div className="flex flex-wrap gap-2">
                  {firstAidLocations.map((locName, idx) => {
                    const picked = selectedFirstAidLocations.includes(locName);
                    const isEditingThis =
                      isSupportUser &&
                      editingTarget?.section === 'first_aid_location' &&
                      editingTarget.idOrIndex === idx;
                    const isDeletingThis =
                      isSupportUser &&
                      deletingTarget?.section === 'first_aid_location' &&
                      deletingTarget.idOrIndex === idx;

                    if (isEditingThis) {
                      return (
                        <div
                          key={`edit-fa-loc-${idx}`}
                          className="p-1.5 rounded-xl border-2 border-[#4ADE80] bg-[#EEFBF2] flex items-center gap-1.5"
                        >
                          <input
                            type="text"
                            value={editDraftText}
                            onChange={(e) => setEditDraftText(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleSupportSaveEdit();
                              } else if (e.key === 'Escape') {
                                resetSupportInlineEditors();
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg border border-[#CBD5CC] bg-white text-xs font-bold text-[#1E251E] w-44 focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                          />
                          <button
                            type="button"
                            disabled={supportConfigBusy}
                            onClick={() => void handleSupportSaveEdit()}
                            className="px-2 py-1 rounded-lg bg-[#3B443B] text-[#4ADE80] text-[11px] font-extrabold cursor-pointer"
                          >
                            حفظ
                          </button>
                          <button
                            type="button"
                            onClick={resetSupportInlineEditors}
                            className="px-2 py-1 rounded-lg bg-white border border-[#CBD5CC] text-[#5A655A] text-[11px] font-bold cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={`${locName}-${idx}`}
                        className={`inline-flex items-center rounded-xl border-2 transition overflow-hidden ${
                          picked
                            ? 'bg-[#3B443B] text-white border-[#4ADE80] shadow-xs'
                            : 'bg-white text-[#3B443B] border-[#DCE3DC] hover:bg-[#F4F6F4] hover:border-[#3B443B]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleFirstAidLocation(locName)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-extrabold cursor-pointer"
                        >
                          <MapPin
                            className={`w-3.5 h-3.5 shrink-0 ${
                              picked ? 'text-[#4ADE80]' : 'text-[#3B443B]'
                            }`}
                          />
                          <span>{locName}</span>
                          {picked && (
                            <Check className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />
                          )}
                        </button>
                        {isSupportUser && (
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-1 border-s text-[10px] font-bold ${
                              picked
                                ? 'border-white/15 bg-black/15'
                                : 'border-[#DCE3DC] bg-[#F8FAF8]'
                            }`}
                          >
                            {isDeletingThis ? (
                              <>
                                <button
                                  type="button"
                                  disabled={supportConfigBusy}
                                  onClick={() =>
                                    void handleSupportConfirmDelete(
                                      'first_aid_location',
                                      idx
                                    )
                                  }
                                  className="px-1.5 py-0.5 rounded bg-rose-600 text-white cursor-pointer"
                                >
                                  حذف
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingTarget(null)}
                                  className="px-1.5 py-0.5 rounded bg-white text-[#3B443B] border border-[#CBD5CC] cursor-pointer"
                                >
                                  لا
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    startSupportEdit(
                                      'first_aid_location',
                                      idx,
                                      locName
                                    )
                                  }
                                  className="p-1 rounded hover:bg-black/10 cursor-pointer"
                                  title="تعديل"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeletingTarget({
                                      section: 'first_aid_location',
                                      idOrIndex: idx,
                                    })
                                  }
                                  className="p-1 rounded text-rose-500 hover:bg-rose-50 cursor-pointer"
                                  title="حذف"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </>
                            )}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Canonical Hotel Floors Picker (P11–P13, M1–M2, 01–33) */}
              <div className="rounded-xl border border-[#DCE3DC] bg-[#F8FAF8] p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#3B443B]">
                    أدوار الفندق ({specialFloorChips.join(' · ')} · 01 – 33)
                  </span>
                  {selectedFirstAidFloors.length > 0 && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-lg bg-[#3B443B] text-[#4ADE80] font-mono-tabular text-[11px] font-extrabold">
                      الأدوار المختارة ({selectedFirstAidFloors.length})
                    </span>
                  )}
                </div>

                {/* Podium & Mezzanine Row (P11, P12, P13, M1, M2) */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {specialFloorChips.map((fl) => {
                    const active = selectedFirstAidLocations.includes(fl);
                    return (
                      <button
                        key={`fa-special-fl-${fl}`}
                        type="button"
                        title={formatOfficialFieldFloorOption(fl)}
                        onClick={() => handleToggleFirstAidLocation(fl)}
                        className={`min-w-[46px] px-2.5 py-1.5 rounded-lg border font-mono-tabular text-xs font-extrabold transition cursor-pointer ${
                          active
                            ? 'bg-[#3B443B] text-[#4ADE80] border-[#4ADE80] shadow-xs'
                            : 'bg-white text-[#3B443B] border-[#CBD5CC] hover:border-[#3B443B]'
                        }`}
                      >
                        {fl}
                      </button>
                    );
                  })}
                </div>

                {/* Tower Floors Grid (01 – 33) */}
                <div className="grid grid-cols-6 sm:grid-cols-9 md:grid-cols-11 gap-1.5">
                  {numericFloorChips.map((fl) => {
                    const active = selectedFirstAidLocations.includes(fl);
                    return (
                      <button
                        key={`fa-num-fl-${fl}`}
                        type="button"
                        title={formatOfficialFieldFloorOption(fl)}
                        onClick={() => handleToggleFirstAidLocation(fl)}
                        className={`py-1.5 rounded-lg border font-mono-tabular text-xs font-extrabold transition text-center cursor-pointer ${
                          active
                            ? 'bg-[#3B443B] text-[#4ADE80] border-[#4ADE80] shadow-xs'
                            : 'bg-white text-[#3B443B] border-[#DCE3DC] hover:border-[#3B443B]'
                        }`}
                      >
                        {fl}
                      </button>
                    );
                  })}
                </div>

                {selectedFirstAidFloors.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#DCE3DC]/70">
                    {selectedFirstAidFloors.map((fl) => {
                      const label = getOfficialFieldFloorLabel(fl);
                      if (!label) return null;
                      return (
                        <span
                          key={`fa-fl-desc-${fl}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#DCE3DC] text-[11px] font-bold text-[#3B443B]"
                        >
                          <span className="font-mono-tabular font-extrabold text-[#16A34A]">
                            {fl}
                          </span>
                          <span>— {label}</span>
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>

              {selectedFirstAidLocations.length > 0 && (
                <div className="space-y-2.5">
                  {selectedFirstAidLocations.map((locName) => {
                    const locDisplay = formatFirstAidLocationDisplay(locName);
                    const floorSubLabel = canonicalFirstAidFloorSet.has(locName)
                      ? getOfficialFieldFloorLabel(locName)
                      : '';
                    const selectedStaffIds = (
                      firstAidLocationAssignees[locName] || []
                    ).filter((aid) =>
                      assignableFirstAidStaff.some(
                        (s) => s.id === aid || s.loginId === aid
                      )
                    );

                    return (
                      <div
                        key={`fa-assign-${locName}`}
                        className="rounded-xl border border-[#DCE3DC] bg-[#F8FAF8] p-3 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                            <span className="text-xs font-extrabold text-[#3B443B]">
                              {locDisplay} *
                            </span>
                            {floorSubLabel && (
                              <span className="text-[11px] font-semibold text-[#5A655A] truncate max-w-[260px] sm:max-w-[360px]">
                                ({floorSubLabel})
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold ${
                                selectedStaffIds.length > 0
                                  ? 'bg-[#3B443B] text-[#4ADE80]'
                                  : 'bg-white border border-[#DCE3DC] text-[#5A655A]'
                              }`}
                            >
                              الموظفون المكلّفون ({selectedStaffIds.length})
                            </span>
                            {selectedFirstAidLocations.length > 1 &&
                              selectedStaffIds.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleApplyFirstAidAssigneesToAll(
                                      selectedStaffIds
                                    )
                                  }
                                  className="px-2 py-0.5 rounded-lg border border-[#CBD5CC] bg-white hover:border-[#3B443B] text-[11px] font-bold text-[#3B443B] cursor-pointer"
                                >
                                  تطبيق على جميع المواقع
                                </button>
                              )}
                            {selectedStaffIds.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setFirstAidLocationAssignees((prev) => ({
                                    ...prev,
                                    [locName]: [],
                                  }));
                                  setFormError(null);
                                }}
                                className="text-[11px] font-bold text-[#5A655A] hover:text-[#3B443B] underline cursor-pointer"
                              >
                                مسح
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                          {assignableFirstAidStaff.map((staff) => {
                            const picked = selectedStaffIds.includes(staff.id);
                            const staffNameAr = cleanArabicReporterName(
                              getLocalizedUserName(staff, 'ar') || staff.name
                            );
                            return (
                              <button
                                key={`fa-staff-${locName}-${staff.id}`}
                                type="button"
                                onClick={() =>
                                  handleToggleFirstAidLocationAssignee(
                                    locName,
                                    staff.id
                                  )
                                }
                                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-right text-xs font-extrabold transition cursor-pointer ${
                                  picked
                                    ? 'bg-[#3B443B] text-white border-[#4ADE80] shadow-xs'
                                    : 'bg-white text-[#3B443B] border-[#DCE3DC] hover:bg-[#F4F6F4] hover:border-[#3B443B]'
                                }`}
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <span
                                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                      picked
                                        ? 'bg-[#15803D] border-[#4ADE80] text-white'
                                        : 'bg-[#F8FAF8] border-[#CBD5CC]'
                                    }`}
                                  >
                                    {picked && (
                                      <Check className="w-3 h-3 text-white" />
                                    )}
                                  </span>
                                  <span className="truncate">{staffNameAr}</span>
                                </span>
                                <span
                                  dir="ltr"
                                  className={`font-mono-tabular text-[11px] font-bold shrink-0 ${
                                    picked ? 'text-[#4ADE80]' : 'text-[#5A655A]'
                                  }`}
                                >
                                  #{staff.loginId}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#5A655A] mb-1.5">
                  الموقع المحدد تلقائياً
                </label>
                <div className="min-h-11 px-3.5 py-2 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] text-sm font-extrabold text-[#3B443B] flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#16A34A] shrink-0" />
                  <span className="leading-snug">{formattedLocation}</span>
                </div>
              </div>
            </div>
          ) : isSharedExternalTowerOnly ? (
            <div className="rounded-xl border border-[#DCE3DC] bg-[#F8FAF8] p-3.5 space-y-2">
              <div className="min-h-11 px-3.5 py-2 rounded-xl border border-[#D8DFD8] bg-white text-sm font-extrabold text-[#3B443B] flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#15803D] shrink-0" />
                <span className="leading-snug">{formattedLocation}</span>
              </div>
              <p className="text-[11px] font-bold text-[#5A655A]">
                يُعتمد الموقع تلقائياً كـ «خارج نطاق الفندق (يخص البرج)» مع إرفاق رمز الموقع ورقم المنطقة اختيارياً من الخطوة السابقة.
              </p>
            </div>
          ) : isSharedOutsideSmokeEntered && !showAllFloorsForOutsideSmoke ? (
            <div className="rounded-xl border border-[#DCE3DC] bg-[#F8FAF8] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#3B443B]">
                  الأدوار المشتركة التي كشف فيها الإنذار *
                </span>
                <span className="text-[11px] font-bold text-[#5A655A]">
                  الدور المحدد:{' '}
                  <span
                    dir="ltr"
                    className="inline-block font-mono-tabular font-extrabold text-[#15803D]"
                  >
                    {selectedFloorsLabel}
                  </span>
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {SHARED_PODIUM_QUICK_FLOORS.map((podiumFloor) => {
                  const pickedFloor =
                    normalizedSelectedFloors.includes(podiumFloor);
                  return (
                    <button
                      key={`step3-podium-${podiumFloor}`}
                      type="button"
                      title={formatOfficialFieldFloorOption(podiumFloor)}
                      onClick={() => {
                        setFormError(null);
                        setSelectedFloors([podiumFloor]);
                      }}
                      className={`h-11 px-3 rounded-xl border font-mono-tabular text-sm font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer select-none touch-manipulation transition ${
                        pickedFloor
                          ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B] shadow-xs'
                          : 'bg-white text-[#3B443B] border-[#CBD5CC] hover:border-[#3B443B]'
                      }`}
                    >
                      <span dir="ltr">{podiumFloor}</span>
                      {pickedFloor && (
                        <Check className="w-4 h-4 text-[#4ADE80] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#DCE3DC]/70">
                {normalizedSelectedFloors.map((fl) => {
                  const label = getOfficialFieldFloorLabel(fl);
                  if (!label) return null;
                  return (
                    <span
                      key={`podium-desc-${fl}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#DCE3DC] text-[11px] font-bold text-[#3B443B]"
                    >
                      <span
                        dir="ltr"
                        className="font-mono-tabular font-extrabold text-[#15803D]"
                      >
                        {fl}
                      </span>
                      <span>— {label}</span>
                    </span>
                  );
                })}
              </div>

              <div className="min-h-11 px-3.5 py-2 rounded-xl border border-[#D8DFD8] bg-white text-sm font-extrabold text-[#3B443B] flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#15803D] shrink-0" />
                <span className="leading-snug">{formattedLocation}</span>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            {LOCATION_TYPE_OPTIONS.map((locOpt) => {
              const selected = locationType === locOpt.key;
              const IconComp = locOpt.icon;
              return (
                <button
                  key={locOpt.key}
                  type="button"
                  onClick={() => handleChangeLocationType(locOpt.key)}
                  className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
                    selected
                      ? 'bg-[#3B443B] text-white border-[#3B443B]'
                      : 'bg-[#F8FAF8] text-[#3B443B] border-[#DCE3DC] hover:bg-[#F4F6F4] hover:border-[#3B443B]'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <IconComp
                      className={`w-4 h-4 shrink-0 ${
                        selected ? 'text-[#4ADE80]' : 'text-[#3B443B]'
                      }`}
                    />
                    <span className="truncate">{locOpt.labelAr}</span>
                  </span>
                  {selected && (
                    <Check className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Multi-Floor Interactive Chip Picker (P11–P13, M1–M2, 01–33) */}
          <div className="rounded-xl border border-[#DCE3DC] bg-[#F8FAF8] p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-extrabold text-[#3B443B]">
                  الأدوار المختارة ({normalizedSelectedFloors.length}):
                </span>
                {normalizedSelectedFloors.map((fl) => (
                  <span
                    key={`selected-tag-${fl}`}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#3B443B] text-[#4ADE80] font-mono-tabular text-xs font-extrabold"
                  >
                    <span>{fl}</span>
                    {normalizedSelectedFloors.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveFloorTag(fl)}
                        aria-label={`إزالة الدور ${fl}`}
                        className="hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                ))}
              </div>
              {normalizedSelectedFloors.length > 1 && (
                <button
                  type="button"
                  onClick={() =>
                    setSelectedFloors([normalizedSelectedFloors[0]])
                  }
                  className="text-[11px] font-bold text-[#5A655A] hover:text-[#3B443B] underline cursor-pointer"
                >
                  الإبقاء على دور واحد
                </button>
              )}
            </div>

            {/* Official Floor Directory Selector (P11–P13, M1–M2, 01–33 — no room numbers listed) */}
            <div>
              <select
                aria-label="دليل الأدوار الرسمي"
                value={normalizedSelectedFloors[0] || 'P11'}
                onChange={(e) => {
                  const picked = e.target.value;
                  if (!picked) return;
                  setFormError(null);
                  setSelectedFloors([picked]);
                }}
                className="w-full h-10 px-3 rounded-xl border border-[#CBD5CC] bg-white text-xs sm:text-sm font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
              >
                {orderedDirectoryFloors.map((fl) => (
                  <option key={`dir-opt-${fl}`} value={fl}>
                    {formatOfficialFieldFloorOption(fl)}
                  </option>
                ))}
              </select>
            </div>

            {/* Podium & Mezzanine Row (P11–P13, M1–M2) */}
            <div className="flex flex-wrap items-center gap-1.5">
              {locationType === 'admin_department' && (
                <button
                  type="button"
                  onClick={() => handleToggleFloor('عام')}
                  className={`px-3 py-1.5 rounded-lg border text-xs font-extrabold transition cursor-pointer ${
                    normalizedSelectedFloors.includes('عام')
                      ? 'bg-[#3B443B] text-[#4ADE80] border-[#4ADE80] shadow-xs'
                      : 'bg-white text-[#3B443B] border-[#CBD5CC] hover:border-[#3B443B]'
                  }`}
                >
                  عام
                </button>
              )}
              {specialFloorChips.map((fl) => {
                const active = normalizedSelectedFloors.includes(fl);
                return (
                  <button
                    key={`special-fl-${fl}`}
                    type="button"
                    title={formatOfficialFieldFloorOption(fl)}
                    onClick={() => handleToggleFloor(fl)}
                    className={`min-w-[46px] px-2.5 py-1.5 rounded-lg border font-mono-tabular text-xs font-extrabold transition cursor-pointer ${
                      active
                        ? 'bg-[#3B443B] text-[#4ADE80] border-[#4ADE80] shadow-xs'
                        : 'bg-white text-[#3B443B] border-[#CBD5CC] hover:border-[#3B443B]'
                    }`}
                  >
                    {fl}
                  </button>
                );
              })}
            </div>

            {/* Guest & Tower Floors Grid (01 – 33) */}
            <div className="grid grid-cols-6 sm:grid-cols-9 md:grid-cols-11 gap-1.5">
              {numericFloorChips.map((fl) => {
                const active = normalizedSelectedFloors.includes(fl);
                return (
                  <button
                    key={`num-fl-${fl}`}
                    type="button"
                    title={formatOfficialFieldFloorOption(fl)}
                    onClick={() => handleToggleFloor(fl)}
                    className={`py-1.5 rounded-lg border font-mono-tabular text-xs font-extrabold transition text-center cursor-pointer ${
                      active
                        ? 'bg-[#3B443B] text-[#4ADE80] border-[#4ADE80] shadow-xs'
                        : 'bg-white text-[#3B443B] border-[#DCE3DC] hover:border-[#3B443B]'
                    }`}
                  >
                    {fl}
                  </button>
                );
              })}
            </div>

            {/* Official Service Label Readout for Selected Floor(s) */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[#DCE3DC]/70">
              {normalizedSelectedFloors.map((fl) => {
                const label = getOfficialFieldFloorLabel(fl);
                if (!label) return null;
                return (
                  <span
                    key={`fl-desc-${fl}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#DCE3DC] text-[11px] font-bold text-[#3B443B]"
                  >
                    <span className="font-mono-tabular font-extrabold text-[#16A34A]">
                      {fl}
                    </span>
                    <span>— {label}</span>
                  </span>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            {locationType === 'floor_corridor' && (
              <>
                <div className="md:col-span-3">
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                    النطاق / الجهة
                  </label>
                  <select
                    value={locationZone}
                    onChange={(e) => setLocationZone(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#CBD5CC] bg-white text-sm font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                  >
                    {FLOOR_ZONES.map((zn) => (
                      <option key={zn.value} value={zn.value}>
                        {zn.ar}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-3">
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                    رقم الغرفة (اختياري)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={roomNumber}
                    onChange={(e) => {
                      setRoomNumber(e.target.value);
                      setFormError(null);
                    }}
                    placeholder="مثال: 1504"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#CBD5CC] bg-white text-sm font-bold font-mono-tabular text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                  />
                </div>
                <div className="md:col-span-6">
                  <label className="block text-xs font-bold text-[#5A655A] mb-1.5">
                    الموقع المعتمد (تلقائي)
                  </label>
                  <div className="min-h-11 px-3.5 py-2 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] text-sm font-extrabold text-[#3B443B] flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-[#16A34A] shrink-0" />
                    <span className="leading-snug">{formattedLocation}</span>
                  </div>
                </div>
              </>
            )}

            {locationType === 'guest_room' && (
              <>
                <div className="md:col-span-4">
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                    رقم الغرفة (اختياري)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={roomNumber}
                    onChange={(e) => {
                      setRoomNumber(e.target.value);
                      setFormError(null);
                    }}
                    placeholder="مثال: 105"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#CBD5CC] bg-white text-sm font-bold font-mono-tabular text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                  />
                </div>
                <div className="md:col-span-8">
                  <label className="block text-xs font-bold text-[#5A655A] mb-1.5">
                    الموقع المعتمد (تلقائي)
                  </label>
                  <div className="min-h-11 px-3.5 py-2 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] text-sm font-extrabold text-[#3B443B] flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-[#16A34A] shrink-0" />
                    <span className="leading-snug">{formattedLocation}</span>
                  </div>
                </div>
              </>
            )}

            {locationType === 'admin_department' && (
              <>
                <div
                  className={
                    selectedDepartment === CUSTOM_OPTION_VALUE
                      ? 'md:col-span-4'
                      : 'md:col-span-5'
                  }
                >
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                    القسم / الإدارة *
                  </label>
                  <select
                    value={selectedDepartment}
                    onChange={(e) => {
                      setSelectedDepartment(e.target.value);
                      setFormError(null);
                    }}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#CBD5CC] bg-white text-sm font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                  >
                    {ADMIN_DEPARTMENT_OPTIONS.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                    <option value={CUSTOM_OPTION_VALUE}>
                      قسم آخر (إدخال مخصص)
                    </option>
                  </select>
                </div>

                {selectedDepartment === CUSTOM_OPTION_VALUE && (
                  <div className="md:col-span-3">
                    <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                      اسم القسم المخصص *
                    </label>
                    <input
                      type="text"
                      value={customDepartment}
                      onChange={(e) => {
                        setCustomDepartment(e.target.value);
                        setFormError(null);
                      }}
                      placeholder="مثال: مكتب إدارة الجودة"
                      className="w-full h-11 px-3.5 rounded-xl border border-[#CBD5CC] bg-white text-sm font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                    />
                  </div>
                )}

                <div className="md:col-span-3">
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                    رقم الغرفة (اختياري)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={roomNumber}
                    onChange={(e) => {
                      setRoomNumber(e.target.value);
                      setFormError(null);
                    }}
                    placeholder="مثال: 1504"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#CBD5CC] bg-white text-sm font-bold font-mono-tabular text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                  />
                </div>

                <div
                  className={
                    selectedDepartment === CUSTOM_OPTION_VALUE
                      ? 'md:col-span-12'
                      : 'md:col-span-4'
                  }
                >
                  <label className="block text-xs font-bold text-[#5A655A] mb-1.5">
                    الموقع المعتمد (تلقائي)
                  </label>
                  <div className="min-h-11 px-3.5 py-2 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] text-sm font-extrabold text-[#3B443B] flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-[#16A34A] shrink-0" />
                    <span className="leading-snug">{formattedLocation}</span>
                  </div>
                </div>
              </>
            )}

            {locationType === 'warehouse_mep' && (
              <>
                <div
                  className={
                    selectedFacility === CUSTOM_OPTION_VALUE
                      ? 'md:col-span-4'
                      : 'md:col-span-5'
                  }
                >
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                    المرفق / الموقع *
                  </label>
                  <select
                    value={selectedFacility}
                    onChange={(e) => {
                      setSelectedFacility(e.target.value);
                      setFormError(null);
                    }}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#CBD5CC] bg-white text-sm font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                  >
                    {WAREHOUSE_MEP_OPTIONS.map((fac) => (
                      <option key={fac} value={fac}>
                        {fac}
                      </option>
                    ))}
                    <option value={CUSTOM_OPTION_VALUE}>
                      مرفق آخر (إدخال مخصص)
                    </option>
                  </select>
                </div>

                {selectedFacility === CUSTOM_OPTION_VALUE && (
                  <div className="md:col-span-3">
                    <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                      اسم المرفق المخصص *
                    </label>
                    <input
                      type="text"
                      value={customFacility}
                      onChange={(e) => {
                        setCustomFacility(e.target.value);
                        setFormError(null);
                      }}
                      placeholder="مثال: غرفة المحولات الشمالية"
                      className="w-full h-11 px-3.5 rounded-xl border border-[#CBD5CC] bg-white text-sm font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                    />
                  </div>
                )}

                <div className="md:col-span-3">
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                    رقم الغرفة (اختياري)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={roomNumber}
                    onChange={(e) => {
                      setRoomNumber(e.target.value);
                      setFormError(null);
                    }}
                    placeholder="مثال: 1504"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#CBD5CC] bg-white text-sm font-bold font-mono-tabular text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                  />
                </div>

                <div
                  className={
                    selectedFacility === CUSTOM_OPTION_VALUE
                      ? 'md:col-span-12'
                      : 'md:col-span-4'
                  }
                >
                  <label className="block text-xs font-bold text-[#5A655A] mb-1.5">
                    الموقع المعتمد (تلقائي)
                  </label>
                  <div className="min-h-11 px-3.5 py-2 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] text-sm font-extrabold text-[#3B443B] flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-[#16A34A] shrink-0" />
                    <span className="leading-snug">{formattedLocation}</span>
                  </div>
                </div>
              </>
            )}
          </div>
            </>
          )}
        </div>

        {/* ==============================================================
            STEP 4: Immediate Action & Responsible Department Chips
           ============================================================== */}
        <div className="space-y-4 pt-4 border-t border-[#EEF2EE]">
          {/* Immediate Action Chips */}
          {!isFirstAidComprehensiveLocationMode && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-[#3B443B] text-[#4ADE80] font-mono-tabular text-xs font-extrabold inline-flex items-center justify-center shrink-0">
                  4
                </span>
                <label className="block text-xs sm:text-sm font-extrabold text-[#3B443B]">
                  الإجراء الفوري المتخذ *
                </label>
                {isResolvedFixAction ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#EEFBF2] border border-[#86EFAC] text-[#166534] text-[11px] font-extrabold">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
                    <span>حالة الحفظ التلقائية: مغلق</span>
                  </span>
                ) : isSharedPodiumFireAlarmMode ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#F4F6F4] border border-[#CBD5CC] text-[#3B443B] text-[11px] font-extrabold">
                    <span>حالة الحفظ التلقائية: قيد المتابعة</span>
                  </span>
                ) : null}
              </div>
              {isSupportUser && !isSharedPodiumFireAlarmMode && (
                <button
                  type="button"
                  disabled={supportConfigBusy}
                  onClick={() => startSupportAdd('immediate_action')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#3B443B] hover:bg-[#2E362E] text-[#4ADE80] text-[11px] font-extrabold cursor-pointer disabled:opacity-60"
                >
                  <Plus className="w-3 h-3" />
                  <span>إضافة خيار</span>
                </button>
              )}
            </div>

            {isSupportUser &&
              !isSharedPodiumFireAlarmMode &&
              addingSection === 'immediate_action' && (
              <div className="p-2.5 rounded-xl bg-[#EEFBF2] border border-[#4ADE80]/80 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={addDraftText}
                  onChange={(e) => setAddDraftText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSupportSaveAdd();
                    } else if (e.key === 'Escape') {
                      resetSupportInlineEditors();
                    }
                  }}
                  placeholder="أدخل نص الإجراء الفوري الجديد..."
                  className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border border-[#CBD5CC] bg-white text-xs font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                />
                <select
                  value={addDraftActionStatus}
                  onChange={(e) =>
                    setAddDraftActionStatus(
                      e.target.value as UnifiedActionStatus
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-[#CBD5CC] bg-white text-xs font-bold text-[#3B443B]"
                >
                  <option value="open">مفتوح للمتابعة</option>
                  <option value="in_progress">قيد المعالجة</option>
                  <option value="resolved">تمت المعالجة فوراً</option>
                </select>
                <button
                  type="button"
                  disabled={supportConfigBusy}
                  onClick={() => void handleSupportSaveAdd()}
                  className="px-3 py-1.5 rounded-lg bg-[#3B443B] text-[#4ADE80] text-xs font-extrabold cursor-pointer"
                >
                  حفظ
                </button>
                <button
                  type="button"
                  onClick={resetSupportInlineEditors}
                  className="px-2.5 py-1.5 rounded-lg border border-[#CBD5CC] bg-white text-[#5A655A] text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {displayedImmediateActionChips.map((act, idx) => {
                const picked = selectedAction === act.labelAr;
                const isEditingThis =
                  isSupportUser &&
                  !isSharedPodiumFireAlarmMode &&
                  editingTarget?.section === 'immediate_action' &&
                  editingTarget.idOrIndex === idx;
                const isDeletingThis =
                  isSupportUser &&
                  !isSharedPodiumFireAlarmMode &&
                  deletingTarget?.section === 'immediate_action' &&
                  deletingTarget.idOrIndex === idx;

                if (isEditingThis) {
                  return (
                    <div
                      key={`edit-act-${idx}`}
                      className="p-2 rounded-xl border-2 border-[#4ADE80] bg-[#EEFBF2] flex flex-wrap items-center gap-1.5"
                    >
                      <input
                        type="text"
                        value={editDraftText}
                        onChange={(e) => setEditDraftText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleSupportSaveEdit();
                          } else if (e.key === 'Escape') {
                            resetSupportInlineEditors();
                          }
                        }}
                        className="flex-1 min-w-[150px] px-2.5 py-1.5 rounded-lg border border-[#CBD5CC] bg-white text-xs font-bold text-[#1E251E]"
                      />
                      <select
                        value={editDraftActionStatus}
                        onChange={(e) =>
                          setEditDraftActionStatus(
                            e.target.value as UnifiedActionStatus
                          )
                        }
                        className="px-2 py-1.5 rounded-lg border border-[#CBD5CC] bg-white text-[11px] font-bold text-[#3B443B]"
                      >
                        <option value="open">مفتوح للمتابعة</option>
                        <option value="in_progress">قيد المعالجة</option>
                        <option value="resolved">تمت المعالجة فوراً</option>
                      </select>
                      <button
                        type="button"
                        disabled={supportConfigBusy}
                        onClick={() => void handleSupportSaveEdit()}
                        className="px-2.5 py-1.5 rounded-lg bg-[#3B443B] text-[#4ADE80] text-[11px] font-extrabold cursor-pointer"
                      >
                        حفظ
                      </button>
                      <button
                        type="button"
                        onClick={resetSupportInlineEditors}
                        className="px-2 py-1.5 rounded-lg bg-white border border-[#CBD5CC] text-[#5A655A] text-[11px] font-bold cursor-pointer"
                      >
                        إلغاء
                      </button>
                    </div>
                  );
                }

                return (
                  <div
                    key={`${act.labelAr}-${idx}`}
                    className={`rounded-xl border transition flex items-center justify-between gap-2 overflow-hidden ${
                      picked
                        ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B] shadow-xs'
                        : 'bg-[#F8FAF8] text-[#3B443B] border-[#DCE3DC] hover:border-[#3B443B]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedAction(act.labelAr)}
                      className="flex-1 text-start px-3.5 py-2.5 text-xs font-extrabold flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span>{act.labelAr}</span>
                      {picked && (
                        <Check className="w-4 h-4 text-[#4ADE80] shrink-0" />
                      )}
                    </button>
                    {isSupportUser && (
                      <div
                        className={`flex items-center gap-1 px-2 py-1.5 border-s shrink-0 ${
                          picked
                            ? 'border-white/15 bg-black/15'
                            : 'border-[#DCE3DC] bg-white/80'
                        }`}
                      >
                        {isDeletingThis ? (
                          <>
                            <button
                              type="button"
                              disabled={supportConfigBusy}
                              onClick={() =>
                                void handleSupportConfirmDelete(
                                  'immediate_action',
                                  idx
                                )
                              }
                              className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-extrabold cursor-pointer"
                            >
                              حذف
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingTarget(null)}
                              className="px-1.5 py-0.5 rounded bg-white text-[#3B443B] border border-[#CBD5CC] text-[10px] cursor-pointer"
                            >
                              إلغاء
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                startSupportEdit(
                                  'immediate_action',
                                  idx,
                                  act.labelAr,
                                  act.actionStatus
                                )
                              }
                              className="p-1 rounded hover:bg-black/10 cursor-pointer"
                              title="تعديل"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeletingTarget({
                                  section: 'immediate_action',
                                  idOrIndex: idx,
                                })
                              }
                              className="p-1 rounded text-rose-500 hover:bg-rose-50 cursor-pointer"
                              title="حذف"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          )}

          {/* Responsible Department Chips */}
          {!isFirstAidComprehensiveLocationMode && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-[#3B443B] text-[#4ADE80] font-mono-tabular text-xs font-extrabold inline-flex items-center justify-center shrink-0">
                  5
                </span>
                <label className="block text-xs sm:text-sm font-extrabold text-[#3B443B]">
                  الجهة المسؤولة / المعنية *
                </label>
              </div>
              {isSupportUser && (
                <button
                  type="button"
                  disabled={supportConfigBusy}
                  onClick={() => startSupportAdd('responsible_dept')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#3B443B] hover:bg-[#2E362E] text-[#4ADE80] text-[11px] font-extrabold cursor-pointer disabled:opacity-60"
                >
                  <Plus className="w-3 h-3" />
                  <span>إضافة خيار</span>
                </button>
              )}
            </div>

            {isSupportUser && addingSection === 'responsible_dept' && (
              <div className="p-2.5 rounded-xl bg-[#EEFBF2] border border-[#4ADE80]/80 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={addDraftText}
                  onChange={(e) => setAddDraftText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSupportSaveAdd();
                    } else if (e.key === 'Escape') {
                      resetSupportInlineEditors();
                    }
                  }}
                  placeholder="أدخل اسم الجهة المسؤولة الجديدة..."
                  className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border border-[#CBD5CC] bg-white text-xs font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                />
                <button
                  type="button"
                  disabled={supportConfigBusy}
                  onClick={() => void handleSupportSaveAdd()}
                  className="px-3 py-1.5 rounded-lg bg-[#3B443B] text-[#4ADE80] text-xs font-extrabold cursor-pointer"
                >
                  حفظ
                </button>
                <button
                  type="button"
                  onClick={resetSupportInlineEditors}
                  className="px-2.5 py-1.5 rounded-lg border border-[#CBD5CC] bg-white text-[#5A655A] text-xs font-bold cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {displayedResponsibleDeptChips.map((dept, idx) => {
                const picked = selectedRespDept === dept.labelAr;
                const isPersistedChip = idx < responsibleDeptChips.length;
                const isEditingThis =
                  isSupportUser &&
                  isPersistedChip &&
                  editingTarget?.section === 'responsible_dept' &&
                  editingTarget.idOrIndex === idx;
                const isDeletingThis =
                  isSupportUser &&
                  isPersistedChip &&
                  deletingTarget?.section === 'responsible_dept' &&
                  deletingTarget.idOrIndex === idx;

                if (isEditingThis) {
                  return (
                    <div
                      key={`edit-dept-${idx}`}
                      className="p-1.5 rounded-xl border-2 border-[#4ADE80] bg-[#EEFBF2] flex items-center gap-1.5"
                    >
                      <input
                        type="text"
                        value={editDraftText}
                        onChange={(e) => setEditDraftText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleSupportSaveEdit();
                          } else if (e.key === 'Escape') {
                            resetSupportInlineEditors();
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg border border-[#CBD5CC] bg-white text-xs font-bold text-[#1E251E] w-40"
                      />
                      <button
                        type="button"
                        disabled={supportConfigBusy}
                        onClick={() => void handleSupportSaveEdit()}
                        className="px-2 py-1 rounded-lg bg-[#3B443B] text-[#4ADE80] text-[11px] font-extrabold cursor-pointer"
                      >
                        حفظ
                      </button>
                      <button
                        type="button"
                        onClick={resetSupportInlineEditors}
                        className="px-2 py-1 rounded-lg bg-white border border-[#CBD5CC] text-[#5A655A] text-[11px] font-bold cursor-pointer"
                      >
                        إلغاء
                      </button>
                    </div>
                  );
                }

                return (
                  <div
                    key={`${dept.labelAr}-${idx}`}
                    className={`inline-flex items-center rounded-xl border-2 transition overflow-hidden ${
                      picked
                        ? 'bg-[#3B443B] text-white border-[#4ADE80] shadow-xs'
                        : 'bg-white text-[#3B443B] border-[#DCE3DC] hover:bg-[#F4F6F4] hover:border-[#3B443B]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedRespDept(dept.labelAr)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-extrabold cursor-pointer"
                    >
                      <Wrench
                        className={`w-3.5 h-3.5 ${
                          picked ? 'text-[#4ADE80]' : 'text-[#3B443B]'
                        }`}
                      />
                      <span>{dept.labelAr}</span>
                    </button>
                    {isSupportUser && isPersistedChip && (
                      <span
                        className={`inline-flex items-center gap-1 px-1.5 py-1 border-s text-[10px] font-bold ${
                          picked
                            ? 'border-white/15 bg-black/15'
                            : 'border-[#DCE3DC] bg-[#F8FAF8]'
                        }`}
                      >
                        {isDeletingThis ? (
                          <>
                            <button
                              type="button"
                              disabled={supportConfigBusy}
                              onClick={() =>
                                void handleSupportConfirmDelete(
                                  'responsible_dept',
                                  idx
                                )
                              }
                              className="px-1.5 py-0.5 rounded bg-rose-600 text-white cursor-pointer"
                            >
                              حذف
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletingTarget(null)}
                              className="px-1 py-0.5 rounded bg-white text-[#3B443B] border border-[#CBD5CC] cursor-pointer"
                            >
                              لا
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                startSupportEdit(
                                  'responsible_dept',
                                  idx,
                                  dept.labelAr
                                )
                              }
                              className="p-1 rounded hover:bg-black/10 cursor-pointer"
                              title="تعديل"
                            >
                              <Pencil className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeletingTarget({
                                  section: 'responsible_dept',
                                  idOrIndex: idx,
                                })
                              }
                              className="p-1 rounded text-rose-500 hover:bg-rose-50 cursor-pointer"
                              title="حذف"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </>
                        )}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          )}

          {/* Severity / Risk Level Selector (4 Explicit Options) */}
          <div
            className={
              isFirstAidComprehensiveLocationMode
                ? 'space-y-2'
                : 'space-y-2 pt-2 border-t border-[#EEF2EE]'
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#3B443B] shrink-0" />
                <label className="block text-xs sm:text-sm font-extrabold text-[#3B443B]">
                  درجة الخطورة *
                </label>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border text-[11px] font-extrabold ${
                    selectedSeverity === 'critical'
                      ? 'bg-rose-50 border-rose-200 text-rose-800'
                      : 'bg-[#EEFBF2] border-[#86EFAC] text-[#166534]'
                  }`}
                >
                  {selectedSeverity === 'critical'
                    ? 'مسار الاعتماد: المشرف ⟵ مدير السلامة (اعتماد وختم نهائي)'
                    : 'مسار الاعتماد: اعتماد مباشر عند المشرف دون تصعيد'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {FIELD_REPORT_SEVERITY_OPTIONS.map((sev) => {
                const picked = selectedSeverity === sev.key;
                return (
                  <button
                    key={sev.key}
                    type="button"
                    onClick={() => setSelectedSeverity(sev.key)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border-2 text-xs font-extrabold transition cursor-pointer ${
                      picked
                        ? 'bg-[#3B443B] text-white border-[#4ADE80] shadow-xs'
                        : 'bg-white text-[#3B443B] border-[#DCE3DC] hover:bg-[#F4F6F4] hover:border-[#3B443B]'
                    }`}
                  >
                    <AlertTriangle
                      className={`w-3.5 h-3.5 ${
                        picked
                          ? 'text-[#4ADE80]'
                          : sev.key === 'critical'
                            ? 'text-rose-600'
                            : 'text-[#3B443B]'
                      }`}
                    />
                    <span>{sev.labelAr}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Collapsed Extra Note Toggle */}
          <div className="rounded-xl border border-[#DCE3DC] bg-[#F8FAF8] px-3.5 py-2.5">
            <button
              type="button"
              onClick={() => setShowOptionalExtraNote((prev) => !prev)}
              className="w-full flex items-center justify-between gap-2 text-xs font-extrabold text-[#3B443B] cursor-pointer"
            >
              <span>إضافة رقم غرفة أو ملاحظة إضافية (اختياري)</span>
              {showOptionalExtraNote ? (
                <ChevronUp className="w-4 h-4 text-[#5A655A]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#5A655A]" />
              )}
            </button>
            {showOptionalExtraNote && (
              <div className="mt-2.5">
                <input
                  type="text"
                  value={optionalExtraNote}
                  onChange={(e) => setOptionalExtraNote(e.target.value)}
                  placeholder="مثال: بجوار غرفة 1408 أو رقم البلاغ في الصيانة..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#CBD5CC] bg-white text-xs sm:text-sm font-semibold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                />
              </div>
            )}
          </div>

          {/* Live Auto-Assembled Official Arabic Text Preview */}
          <div className="rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#3B443B]">
                معاينة النص العربي الرسمي المجمّع تلقائياً
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#166534]">
                <Lock className="w-3 h-3" />
                <span>تجميع تلقائي من اختياراتك</span>
              </span>
            </div>
            <p className="text-xs sm:text-sm font-extrabold text-[#1E251E] bg-white px-3 py-2 rounded-lg border border-[#DCE3DC]">
              {autoReportPreview.title}
            </p>
            <pre className="w-full px-3 py-2.5 rounded-lg border border-[#D8DFD8] bg-white text-xs font-sans font-semibold text-[#1E251E] leading-relaxed whitespace-pre-wrap">
              {autoReportPreview.notes}
            </pre>
          </div>
        </div>

        {/* Optional Incident Photo Attachment — Strictly enabled ONLY for Incident Reports */}
        {activeTypeMeta.category === 'incident' && (
          <div className="rounded-xl border border-[#DCE3DC] bg-[#F8FAF8] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Camera className="w-4 h-4 text-[#3B443B]" />
                <span className="text-xs font-extrabold text-[#3B443B]">
                  إرفاق صورة لتقرير الحادث (اختياري)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isCompressingPhoto}
                  onClick={() => photoInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#3B443B] hover:bg-[#2E362E] text-[#4ADE80] text-xs font-extrabold cursor-pointer disabled:opacity-60"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>
                    {isCompressingPhoto
                      ? 'جاري تجهيز الصورة...'
                      : attachedPhotos.length > 0
                        ? 'استبدال الصورة'
                        : 'اختيار / التقاط صورة'}
                  </span>
                </button>
              </div>
            </div>

            {attachedPhotos.length > 0 && (
              <div className="flex items-center gap-3 p-2 rounded-xl bg-white border border-[#DCE3DC]">
                <img
                  src={attachedPhotos[0]}
                  alt="معاينة الصورة المرفقة"
                  className="w-20 h-16 object-cover rounded-lg border border-[#D8DFD8] shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-extrabold text-[#166534]">
                    تم إرفاق صورة الحادث بنجاح
                  </p>
                  <p className="text-[11px] font-semibold text-[#5A655A]">
                    ستُدمج تلقائياً داخل بطاقة التقرير الرسمية عند التصدير أو الطباعة.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAttachedPhotos([])}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white text-xs font-bold transition cursor-pointer shrink-0"
                >
                  حذف
                </button>
              </div>
            )}
          </div>
        )}

        {/* Form Submit Action */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-[#EEF2EE]">
          <button
            type="button"
            onClick={() => {
              setCardPreviewIsUnsaved(true);
              setCardPreviewReport(buildDraftPreviewReport());
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-[#F4F6F4] border border-[#3B443B]/30 text-[#3B443B] font-extrabold text-xs sm:text-sm cursor-pointer"
          >
            <Eye className="w-4 h-4" />
            <span>معاينة بطاقة التقرير الرسمية</span>
          </button>

          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white font-extrabold text-xs sm:text-sm shadow-xs cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isSubmitting ? (
              <Loader2 className="w-4 h-4 text-[#4ADE80] animate-spin" />
            ) : (
              <Send className="w-4 h-4 text-[#4ADE80]" />
            )}
            <span>
              {isSubmitting
                ? 'جاري الحفظ والإرسال...'
                : 'حفظ وإرسال البلاغ الميداني'}
            </span>
          </button>
        </div>
      </form>

      {/* Official Pullman Report Card Preview & Export Modal */}
      {cardPreviewReport && (
        <div
          dir="rtl"
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setCardPreviewReport(null)}
        >
          <div
            className="bg-[#F4F6F4] rounded-2xl border border-[#D5DDD6] shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3 bg-[#3B443B] text-white border-b-2 border-[#4ADE80]">
              <h3 className="text-sm sm:text-base font-extrabold text-white">
                معاينة بطاقة البلاغ الرسمي — فندق بولمان زمزم مكة
              </h3>
              <button
                type="button"
                onClick={() => setCardPreviewReport(null)}
                aria-label="إغلاق"
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto flex-1">
              <OfficialPullmanReportCard
                data={buildFieldReportOfficialCard(cardPreviewReport)}
              />
            </div>

            <div className="px-5 py-3.5 border-t border-[#D5DDD6] bg-white flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={savingPreviewPng}
                onClick={() => void handleSaveCardPng(cardPreviewReport)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#5CE68C] text-[#1F261F] text-xs font-extrabold cursor-pointer disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                <span>
                  {savingPreviewPng
                    ? 'جاري تجهيز الصورة...'
                    : 'حفظ كصورة للواتساب (PNG)'}
                </span>
              </button>
              {onPrintReport &&
                !cardPreviewIsUnsaved &&
                !cardPreviewReport.id.endsWith('-DRAFT') &&
                !cardPreviewReport.id.endsWith('-NEW') && (
                  <button
                    type="button"
                    onClick={() => {
                      const id = cardPreviewReport.id;
                      setCardPreviewReport(null);
                      onPrintReport(id);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold cursor-pointer"
                  >
                    <Printer className="w-4 h-4 text-[#4ADE80]" />
                    <span>طباعة / PDF</span>
                  </button>
                )}
              <button
                type="button"
                onClick={() => setCardPreviewReport(null)}
                className="px-4 py-2 rounded-xl border border-[#D5DDD6] bg-white hover:bg-[#F4F6F4] text-[#3B443B] text-xs font-bold cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
