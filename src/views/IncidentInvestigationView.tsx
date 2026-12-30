import {
  AlertTriangle,
  Building2,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Download,
  Edit3,
  Eye,
  FilePlus2,
  FileSearch,
  Lock,
  MapPin,
  MessageCircle,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  Trash2,
  UserCheck,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react';
import { OfficialIncidentInvestigationCard } from '../components/OfficialIncidentInvestigationCard';
import { SignaturePad } from '../components/SignaturePad';
import { UnifiedPngShareModal } from '../components/UnifiedPngShareModal';
import { getLocalizedUserName, getRoleLabel } from '../i18n';
import type {
  HseReport,
  IncidentAreaManagerStatus,
  IncidentInvestigationCategory,
  IncidentInvestigationData,
  IncidentPpeStatus,
  IncidentWitnessEntry,
  Language,
  MedicalCase,
  MedicalHospitalKey,
  SeverityLevel,
  UserAccount,
} from '../types';
import {
  CUSTOM_LOCATION_AREA_VALUE,
  ELECTRICAL_ROOM_AREA,
  HOTEL_LOCATION_FLOORS,
  HOTEL_LOCATION_ZONES,
  getAvailableAreasForFloor,
  isTechnicalRoomArea,
} from '../utils/hotelLocationConfig';
import {
  compressAttachedPhotos,
  estimateDataUrlByteSize,
} from '../utils/imageCompression';
import {
  buildInvestigationSummaryNotes,
  downloadIncidentInvestigationPng,
  formatInvestigationFullLocationAr,
  getIncidentCategoryBadgeStyle,
  getIncidentCategoryLabelAr,
  renderIncidentInvestigationCardBlob,
} from '../utils/incidentInvestigationExport';
import { downloadReportAsHtml } from '../utils/reportExport';
import { buildUnifiedReportWhatsAppText } from '../utils/whatsappTemplates';
import {
  formatMakkahTimestamp,
  getMakkahCurrentHHMM,
  getMakkahTodayDateStr,
} from '../utils/makkahTime';
import {
  canAccessIncidentInvestigation,
  hasSupervisorRole,
  isExclusiveSafetyManager,
  isIncidentInvestigationReport,
  isSystemAdmin,
  matchesEmployeeIdentifier,
} from '../utils/permissions';
import { isIncidentInvestigationReturned } from '../utils/supervisorReview';
import { getMedicalCaseTypeLabel } from '../utils/whatsappTemplates';

export interface IncidentInvestigationSubmitPayload {
  editingReportId?: string;
  title: string;
  floor: string;
  area: string;
  severity: SeverityLevel;
  photos: string[];
  notes: string;
  investigationData: IncidentInvestigationData;
  approveImmediatelyByManager: boolean;
  signatureDataUrl: string;
}

interface IncidentInvestigationViewProps {
  lang: Language;
  currentUser: UserAccount;
  reports: HseReport[];
  medicalCases: MedicalCase[];
  floors: string[];
  facilityAreaOptions?: string[];
  responsibleDepartmentOptions?: string[];
  onSubmitInvestigation: (
    payload: IncidentInvestigationSubmitPayload
  ) => Promise<HseReport | null> | HseReport | null;
  onManagerApproveReport?: (
    reportId: string,
    managerNotes: string,
    signatureDataUrl: string
  ) => void;
  onPrintReport: (reportId: string) => void;
  onPreviewPhoto: (src: string) => void;
  initialEditReportId?: string | null;
  onConsumedInitialEditReport?: () => void;
}

const CATEGORY_OPTIONS: Array<{
  key: IncidentInvestigationCategory;
  labelAr: string;
  subLabelAr: string;
}> = [
  {
    key: 'guest',
    labelAr: 'نزيل',
    subLabelAr: 'حادثة أو إصابة نزيل',
  },
  {
    key: 'staff',
    labelAr: 'موظف',
    subLabelAr: 'حادثة عمل / موظف',
  },
  {
    key: 'visitor',
    labelAr: 'زائر',
    subLabelAr: 'حادثة زائر في الفندق',
  },
  {
    key: 'property_damage',
    labelAr: 'تلفيات منشأة',
    subLabelAr: 'أضرار ممتلكات بدون إصابة',
  },
];

const PULLMAN_INVESTIGATION_FLOOR_OPTIONS: Array<{
  value: string;
  labelAr: string;
}> = HOTEL_LOCATION_FLOORS.map((fl) => ({
  value: fl,
  labelAr: `الطابق ${fl}`,
}));

const INCIDENT_TYPE_OPTIONS: readonly string[] = [
  'انزلاق / تعثر',
  'سقوط',
  'احتجاز مصعد',
  'حرق',
  'كهرباء',
  'إغماء / حالة طبية',
  'حريق / دخان',
  'تلفيات',
  'أخرى',
];

const AREA_MANAGER_STATUS_OPTIONS: Array<{
  value: IncidentAreaManagerStatus;
  labelAr: string;
}> = [
  { value: 'present_on_site', labelAr: 'متواجد بالموقع' },
  { value: 'contacted_by_phone', labelAr: 'تم التواصل هاتفياً' },
  { value: 'not_present', labelAr: 'غير متواجد' },
];

const MEDICAL_HOSPITAL_LABELS_AR: Record<MedicalHospitalKey, string> = {
  hospital_ajyad: 'مستشفى أجياد للطوارئ',
  hospital_jiwar: 'مستشفى جوار',
  hospital_king_faisal: 'مستشفى الملك فيصل',
  hospital_al_noor: 'مستشفى النور التخصصي',
  hospital_al_bait: 'مستشفى البيت الطبي',
  hospital_other: 'مستشفى آخر',
  none: '',
};

const HOTEL_RESPONSIBLE_DEPARTMENTS: readonly string[] = [
  'الأغذية والمشروبات (F&B)',
  'الإشراف الداخلي (Housekeeping)',
  'الصيانة الهندسية (Engineering)',
  'المكاتب الأمامية وعلاقات النزلاء (Front Office)',
  'الأمن والسلامة (Safety & Security)',
  'الموارد البشرية (HR)',
  'شركة البرج / مقاول خارجي',
];

const PPE_OPTIONS: Array<{ value: IncidentPpeStatus; labelAr: string }> = [
  { value: 'yes', labelAr: 'نعم' },
  { value: 'no', labelAr: 'لا' },
  { value: 'not_applicable', labelAr: 'لا ينطبق' },
];

function normalizeFloorForHotelConfig(rawFloor?: string): string | null {
  const cleaned = String(rawFloor || '')
    .trim()
    .replace(/^(الدور|الطابق)\s*/i, '')
    .trim()
    .toUpperCase();
  if (!cleaned) return null;
  if (HOTEL_LOCATION_FLOORS.includes(cleaned)) return cleaned;
  const num = Number.parseInt(cleaned, 10);
  if (Number.isFinite(num) && num >= 1 && num <= 33) {
    const padded = String(num).padStart(2, '0');
    if (HOTEL_LOCATION_FLOORS.includes(padded)) return padded;
  }
  return null;
}

function extractRoomNumberCandidate(rawLocation?: string): string {
  const clean = String(rawLocation || '').trim();
  if (!clean) return '';
  if (/^\d{3,4}[A-Za-z]?$/.test(clean)) return clean;
  const match = clean.match(/(?:غرفة|غرفه|room|rm)?\s*#?\s*(\d{3,4})/i);
  return match ? match[1] : '';
}

function inferIncidentTypeFromMedicalCase(mc: MedicalCase): string {
  const combined = `${mc.medicalCaseType || ''} ${mc.medicalCaseLabel || ''} ${mc.medicalCaseTypeOther || ''} ${mc.details || ''}`.toLowerCase();
  if (mc.medicalCaseType === 'fall_fracture' || /سقوط|كسر|fall/.test(combined)) {
    return 'سقوط';
  }
  if (/انزلاق|تعثر|slip|trip/.test(combined)) {
    return 'انزلاق / تعثر';
  }
  if (mc.medicalCaseType === 'burn' || /حرق|burn/.test(combined)) {
    return 'حرق';
  }
  if (/مصعد|احتجاز|elevator/.test(combined)) {
    return 'احتجاز مصعد';
  }
  if (/كهرباء|صعق|electric/.test(combined)) {
    return 'كهرباء';
  }
  if (mc.medicalCaseType) {
    return 'إغماء / حالة طبية';
  }
  return '';
}

function getMedicalCaseDisplayId(mc: MedicalCase): string {
  const rec = mc as unknown as {
    id?: string;
    caseId?: string;
    caseNumber?: string;
  };
  return String(rec.id || rec.caseId || rec.caseNumber || '').trim();
}

export function IncidentInvestigationView({
  lang,
  currentUser,
  reports,
  medicalCases,
  responsibleDepartmentOptions,
  onSubmitInvestigation,
  onManagerApproveReport,
  onPrintReport,
  onPreviewPhoto,
  initialEditReportId,
  onConsumedInitialEditReport,
}: IncidentInvestigationViewProps) {
  const hasAccess = canAccessIncidentInvestigation(currentUser);
  const isSafetyManager = isExclusiveSafetyManager(currentUser);

  const activeResponsibleDepartmentOptions = useMemo<string[]>(
    () =>
      Array.isArray(responsibleDepartmentOptions) &&
      responsibleDepartmentOptions.length > 0
        ? responsibleDepartmentOptions
        : [...HOTEL_RESPONSIBLE_DEPARTMENTS],
    [responsibleDepartmentOptions]
  );

  const sortedMedicalCases = useMemo<MedicalCase[]>(() => {
    const list = Array.isArray(medicalCases) ? medicalCases : [];
    return [...list].sort((a, b) => {
      const dateTimeA = a.date ? `${a.date}T${a.time || '00:00'}` : '';
      const dateTimeB = b.date ? `${b.date}T${b.time || '00:00'}` : '';
      const timeA = Date.parse(a.createdAt || dateTimeA);
      const timeB = Date.parse(b.createdAt || dateTimeB);
      const msA = Number.isFinite(timeA) ? timeA : 0;
      const msB = Number.isFinite(timeB) ? timeB : 0;
      if (msB !== msA) return msB - msA;
      return getMedicalCaseDisplayId(b).localeCompare(
        getMedicalCaseDisplayId(a)
      );
    });
  }, [medicalCases]);

  const [activeTab, setActiveTab] = useState<'create' | 'archive'>('create');
  const [showLivePreview, setShowLivePreview] = useState(false);

  // Track manually touched fields vs. auto-filled fields so linking/switching a medical case never overwrites user edits
  const touchedFieldsRef = useRef<Set<string>>(new Set());
  const autoFilledFieldsRef = useRef<Set<string>>(new Set());
  const markFieldTouched = (field: string) => {
    touchedFieldsRef.current.add(field);
    autoFilledFieldsRef.current.delete(field);
  };

  // Category Selector
  const [incidentCategory, setIncidentCategory] =
    useState<IncidentInvestigationCategory>('guest');

  // Section 1: معلومات عامة عن الحادثة
  const [incidentDate, setIncidentDate] = useState(() =>
    getMakkahTodayDateStr()
  );
  const [incidentTime, setIncidentTime] = useState(() =>
    getMakkahCurrentHHMM()
  );
  const [incidentType, setIncidentType] = useState<string>('');
  const [linkedMedicalCaseId, setLinkedMedicalCaseId] = useState<string>('');
  const [floor, setFloor] = useState<string>('P11');
  const [facilityType, setFacilityType] = useState<string>(
    () => getAvailableAreasForFloor('P11')[0] || 'اللوبي'
  );
  const [customFacilityType, setCustomFacilityType] = useState<string>('');
  const [locationZone, setLocationZone] = useState<'' | 'Zone 1' | 'Zone 2'>('');
  const [incidentLocation, setIncidentLocation] = useState('');
  const [responsibleDepartment, setResponsibleDepartment] = useState<string>(
    () =>
      activeResponsibleDepartmentOptions.includes(
        'المكاتب الأمامية وعلاقات النزلاء (Front Office)'
      )
        ? 'المكاتب الأمامية وعلاقات النزلاء (Front Office)'
        : activeResponsibleDepartmentOptions[0] ||
          'المكاتب الأمامية وعلاقات النزلاء (Front Office)'
  );
  const [severity, setSeverity] = useState<SeverityLevel>('high');

  const floorAreaOptions = useMemo<string[]>(
    () => getAvailableAreasForFloor(floor),
    [floor]
  );

  const isTechRoomSelected = isTechnicalRoomArea(facilityType);
  const isCustomFacilitySelected = facilityType === CUSTOM_LOCATION_AREA_VALUE;

  const autoMapResponsibleDepartment = (nextFacility: string) => {
    if (touchedFieldsRef.current.has('responsibleDepartment')) return;
    if (
      /مطعم|مطبخ|كافتيريا|الروم سيرفس|الستيورد|الأغذية/.test(nextFacility) &&
      activeResponsibleDepartmentOptions.includes('الأغذية والمشروبات (F&B)')
    ) {
      setResponsibleDepartment('الأغذية والمشروبات (F&B)');
    } else if (
      /غرف النزلاء|قسم النظافة|مغسلة/.test(nextFacility) &&
      activeResponsibleDepartmentOptions.includes(
        'الإشراف الداخلي (Housekeeping)'
      )
    ) {
      setResponsibleDepartment('الإشراف الداخلي (Housekeeping)');
    } else if (
      /غرفة كهربائية|غرفة ميكانيكا|قسم الصيانة|غرف المصاعد/.test(nextFacility) &&
      activeResponsibleDepartmentOptions.includes(
        'الصيانة الهندسية (Engineering)'
      )
    ) {
      setResponsibleDepartment('الصيانة الهندسية (Engineering)');
    } else if (
      /اللوبي|قسم الاستقبال/.test(nextFacility) &&
      activeResponsibleDepartmentOptions.includes(
        'المكاتب الأمامية وعلاقات النزلاء (Front Office)'
      )
    ) {
      setResponsibleDepartment(
        'المكاتب الأمامية وعلاقات النزلاء (Front Office)'
      );
    } else if (
      /قسم السلامة/.test(nextFacility) &&
      activeResponsibleDepartmentOptions.includes(
        'الأمن والسلامة (Safety & Security)'
      )
    ) {
      setResponsibleDepartment('الأمن والسلامة (Safety & Security)');
    }
  };

  const handleSelectFloor = (nextFloor: string, isUserAction = true) => {
    if (isUserAction) markFieldTouched('floor');
    setFloor(nextFloor);
    const nextAreas = getAvailableAreasForFloor(nextFloor);
    const keepCurrent =
      facilityType === CUSTOM_LOCATION_AREA_VALUE ||
      isTechnicalRoomArea(facilityType) ||
      nextAreas.includes(facilityType);
    if (!keepCurrent) {
      const fallbackArea = nextAreas[0] || CUSTOM_LOCATION_AREA_VALUE;
      setFacilityType(fallbackArea);
      if (fallbackArea !== CUSTOM_LOCATION_AREA_VALUE) {
        setCustomFacilityType('');
      }
      if (!isTechnicalRoomArea(fallbackArea)) {
        setLocationZone('');
      }
      autoMapResponsibleDepartment(fallbackArea);
    }
  };

  const handleSelectFacilityType = (nextFacility: string) => {
    markFieldTouched('facilityType');
    setFacilityType(nextFacility);
    if (nextFacility !== CUSTOM_LOCATION_AREA_VALUE) {
      setCustomFacilityType('');
    }
    if (isTechnicalRoomArea(nextFacility)) {
      setLocationZone((prev) => prev || 'Zone 1');
    } else {
      setLocationZone('');
    }
    autoMapResponsibleDepartment(nextFacility);
  };

  // Section 2: بيانات الشخص المصاب (or Property Damage)
  const [injuredFullName, setInjuredFullName] = useState('');
  const [roomNumber, setRoomNumber] = useState('');
  const [nationality, setNationality] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [dutyManagerFrontOfficeNotified, setDutyManagerFrontOfficeNotified] =
    useState(false);
  const [employeeId, setEmployeeId] = useState('');
  const [employeeDepartment, setEmployeeDepartment] = useState('');
  const [ppeWorn, setPpeWorn] = useState<IncidentPpeStatus>('yes');
  const [hrNotified, setHrNotified] = useState(false);
  const [injuryType, setInjuryType] = useState('');
  const [firstAidOnSite, setFirstAidOnSite] = useState(true);
  const [externalAmbulanceCalled, setExternalAmbulanceCalled] = useState(false);
  const [transferredToHospital, setTransferredToHospital] = useState(false);
  const [hospitalName, setHospitalName] = useState('');

  // Property Damage fields (when incidentCategory === 'property_damage')
  const [propertyDamageSummary, setPropertyDamageSummary] = useState('');
  const [damagedAssetArea, setDamagedAssetArea] = useState('');
  const [responsibleOrCausingParty, setResponsibleOrCausingParty] =
    useState('');

  // Section 3: بيانات الشهود (up to 3) + أقوال مسؤول المكان (اختياري)
  const [witnesses, setWitnesses] = useState<IncidentWitnessEntry[]>([
    { name: '', phone: '', role: '' },
  ]);
  const [areaManagerStatus, setAreaManagerStatus] = useState<
    '' | IncidentAreaManagerStatus
  >('');
  const [areaManagerName, setAreaManagerName] = useState('');
  const [areaManagerRoleDept, setAreaManagerRoleDept] = useState('');
  const [areaManagerStatement, setAreaManagerStatement] = useState('');

  const handleSelectMedicalCase = (caseId: string) => {
    setLinkedMedicalCaseId(caseId);
    if (!caseId) return;
    const mc = sortedMedicalCases.find(
      (item) => getMedicalCaseDisplayId(item) === caseId
    );
    if (!mc) return;

    const canAutoFillText = (field: string, currentVal: string) =>
      !touchedFieldsRef.current.has(field) &&
      (!currentVal.trim() || autoFilledFieldsRef.current.has(field));

    const canAutoFillDefault = (field: string) =>
      !touchedFieldsRef.current.has(field);

    if (
      canAutoFillDefault('incidentCategory') &&
      (mc.patientType === 'guest' ||
        mc.patientType === 'staff' ||
        mc.patientType === 'visitor')
    ) {
      setIncidentCategory(mc.patientType);
      autoFilledFieldsRef.current.add('incidentCategory');
    }

    if (mc.date && canAutoFillDefault('incidentDate')) {
      setIncidentDate(mc.date);
      autoFilledFieldsRef.current.add('incidentDate');
    }

    if (mc.time && canAutoFillDefault('incidentTime')) {
      setIncidentTime(mc.time.slice(0, 5));
      autoFilledFieldsRef.current.add('incidentTime');
    }

    const normalizedFloor = normalizeFloorForHotelConfig(mc.floor);
    if (normalizedFloor && canAutoFillDefault('floor')) {
      handleSelectFloor(normalizedFloor, false);
      autoFilledFieldsRef.current.add('floor');

      // Also match facilityType on that floor if untouched
      if (canAutoFillDefault('facilityType')) {
        const floorAreas = getAvailableAreasForFloor(normalizedFloor);
        const rawLoc = String(mc.roomOrLocation || '').trim();
        const matchedArea = floorAreas.find(
          (area) => rawLoc && rawLoc.includes(area)
        );
        const hasGuestRoomNum = Boolean(extractRoomNumberCandidate(rawLoc));
        const inferredArea =
          matchedArea ||
          (hasGuestRoomNum && floorAreas.includes('غرف النزلاء')
            ? 'غرف النزلاء'
            : null);
        if (inferredArea) {
          setFacilityType(inferredArea);
          setCustomFacilityType('');
          if (!isTechnicalRoomArea(inferredArea)) {
            setLocationZone('');
          }
          autoMapResponsibleDepartment(inferredArea);
          autoFilledFieldsRef.current.add('facilityType');
        }
      }
    }

    if (
      mc.roomOrLocation?.trim() &&
      canAutoFillText('incidentLocation', incidentLocation)
    ) {
      setIncidentLocation(mc.roomOrLocation.trim());
      autoFilledFieldsRef.current.add('incidentLocation');
    }

    if (
      mc.patientName?.trim() &&
      canAutoFillText('injuredFullName', injuredFullName)
    ) {
      setInjuredFullName(mc.patientName.trim());
      autoFilledFieldsRef.current.add('injuredFullName');
    }

    if (
      mc.roomOrLocation?.trim() &&
      canAutoFillText('roomNumber', roomNumber)
    ) {
      const candidateRoom = extractRoomNumberCandidate(mc.roomOrLocation);
      if (candidateRoom) {
        setRoomNumber(candidateRoom);
        autoFilledFieldsRef.current.add('roomNumber');
      }
    }

    if (
      mc.patientNationality?.trim() &&
      canAutoFillText('nationality', nationality)
    ) {
      setNationality(mc.patientNationality.trim());
      autoFilledFieldsRef.current.add('nationality');
    }

    const possiblePhone = String(
      (mc as unknown as { contactPhone?: string; patientPhone?: string })
        .contactPhone ||
        (mc as unknown as { contactPhone?: string; patientPhone?: string })
          .patientPhone ||
        ''
    ).trim();
    if (possiblePhone && canAutoFillText('contactPhone', contactPhone)) {
      setContactPhone(possiblePhone);
      autoFilledFieldsRef.current.add('contactPhone');
    }

    if (canAutoFillText('injuryType', injuryType)) {
      const label = getMedicalCaseTypeLabel(
        mc.medicalCaseType,
        mc.medicalCaseTypeOther,
        'ar',
        mc.medicalCaseLabel
      );
      const cleanLabel = label && label !== 'غير محدد' ? label : '';
      const combinedInjury = [cleanLabel, mc.injuryBodySite?.trim()]
        .filter(Boolean)
        .join(' — ');
      if (combinedInjury) {
        setInjuryType(combinedInjury);
        autoFilledFieldsRef.current.add('injuryType');
      }
    }

    if (canAutoFillText('incidentType', incidentType)) {
      const inferred = inferIncidentTypeFromMedicalCase(mc);
      if (inferred) {
        setIncidentType(inferred);
        autoFilledFieldsRef.current.add('incidentType');
      }
    }

    if (
      mc.dutyManagerName?.trim() &&
      mc.patientType === 'guest' &&
      canAutoFillDefault('dutyManagerFrontOfficeNotified')
    ) {
      setDutyManagerFrontOfficeNotified(true);
      autoFilledFieldsRef.current.add('dutyManagerFrontOfficeNotified');
    }

    if (canAutoFillDefault('firstAidOnSite')) {
      const hadFirstAid =
        mc.actionTaken === 'first_aid' ||
        mc.actionTaken === 'medical_service' ||
        (Array.isArray(mc.subActions) && mc.subActions.length > 0);
      setFirstAidOnSite(hadFirstAid);
      autoFilledFieldsRef.current.add('firstAidOnSite');
    }

    if (canAutoFillDefault('externalAmbulanceCalled')) {
      setExternalAmbulanceCalled(Boolean(mc.redCrescentNotified));
      autoFilledFieldsRef.current.add('externalAmbulanceCalled');
    }

    const didTransfer =
      mc.actionTaken === 'transfer' ||
      Boolean(mc.transferDestination && mc.transferDestination !== 'none');
    if (canAutoFillDefault('transferredToHospital')) {
      setTransferredToHospital(didTransfer);
      autoFilledFieldsRef.current.add('transferredToHospital');
    }

    if (didTransfer && canAutoFillText('hospitalName', hospitalName)) {
      const resolvedHospital =
        mc.transferDestination === 'hospital_other'
          ? mc.otherHospitalName?.trim() || ''
          : mc.transferDestination
            ? MEDICAL_HOSPITAL_LABELS_AR[mc.transferDestination] || ''
            : '';
      if (resolvedHospital) {
        setHospitalName(resolvedHospital);
        autoFilledFieldsRef.current.add('hospitalName');
      }
    }
  };

  // Section 4: وصف الحادث والأدلة
  const [detailedDescription, setDetailedDescription] = useState('');
  const [cctvAvailable, setCctvAvailable] = useState(true);
  const [sitePhotosAvailable, setSitePhotosAvailable] = useState(false);
  const [photos, setPhotos] = useState<string[]>([]);
  const [compressingPhotos, setCompressingPhotos] = useState(false);
  const [otherEvidence, setOtherEvidence] = useState('');
  const [warningSignsPresent, setWarningSignsPresent] = useState(true);

  // Section 5: تحليل الأسباب الجذرية
  const [directCause, setDirectCause] = useState('');
  const [rootCause, setRootCause] = useState('');

  // Section 6: الإجراءات التصحيحية والوقائية
  const [immediateAction, setImmediateAction] = useState('');
  const [preventiveAction, setPreventiveAction] = useState('');

  // Section 7: الاعتماد والتوقيع
  const [signatureDataUrl, setSignatureDataUrl] = useState('');
  const [approveImmediatelyByManager, setApproveImmediatelyByManager] =
    useState(isSafetyManager);

  // Submission & Feedback
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [submittedReport, setSubmittedReport] = useState<HseReport | null>(
    null
  );
  const [editingReport, setEditingReport] = useState<HseReport | null>(null);
  const [exportingPngId, setExportingPngId] = useState<string | null>(null);

  // Archive filters & modal
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCategory, setFilterCategory] = useState<
    'all' | IncidentInvestigationCategory
  >('all');
  const [filterStatus, setFilterStatus] = useState<
    'all' | 'returned' | 'pending_manager' | 'approved'
  >('all');
  const [selectedArchiveReport, setSelectedArchiveReport] =
    useState<HseReport | null>(null);
  const [shareReport, setShareReport] = useState<HseReport | null>(null);

  const preparerName = useMemo(
    () =>
      getLocalizedUserName(currentUser, 'ar')
        .replace(/\s*\|\s*[A-Za-z][^|]*$/g, '')
        .trim() || currentUser.name,
    [currentUser]
  );

  const preparerRoleAr = useMemo(
    () => getRoleLabel('ar', currentUser.role),
    [currentUser.role]
  );

  const investigationReports = useMemo(
    () =>
      reports
        .filter((r) => isIncidentInvestigationReport(r))
        .sort(
          (a, b) =>
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        ),
    [reports]
  );

  const filteredArchiveReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return investigationReports.filter((r) => {
      const inv = r.investigationData;
      if (filterCategory !== 'all' && inv?.incidentCategory !== filterCategory) {
        return false;
      }
      const isApproved =
        r.status === 'approved' || Boolean(r.managerApprovedAt);
      const isReturned = !isApproved && isIncidentInvestigationReturned(r);
      if (filterStatus === 'approved' && !isApproved) return false;
      if (filterStatus === 'returned' && !isReturned) return false;
      if (filterStatus === 'pending_manager' && (isApproved || isReturned)) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        r.id,
        r.title,
        r.area,
        r.managerNotes,
        inv?.incidentType,
        inv?.linkedMedicalCaseId,
        inv?.facilityType,
        inv?.incidentLocation,
        inv?.responsibleDepartment,
        inv?.injuredFullName,
        inv?.roomNumber,
        inv?.employeeId,
        inv?.areaManagerName,
        inv?.areaManagerRoleDept,
        inv?.detailedDescription,
        inv?.preparerName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [investigationReports, filterCategory, filterStatus, searchQuery]);

  const returnedCount = useMemo(
    () =>
      investigationReports.filter((r) => isIncidentInvestigationReturned(r))
        .length,
    [investigationReports]
  );

  const pendingManagerCount = useMemo(
    () =>
      investigationReports.filter(
        (r) =>
          r.status !== 'approved' &&
          !r.managerApprovedAt &&
          !isIncidentInvestigationReturned(r)
      ).length,
    [investigationReports]
  );

  const approvedCount = useMemo(
    () =>
      investigationReports.filter(
        (r) => r.status === 'approved' || Boolean(r.managerApprovedAt)
      ).length,
    [investigationReports]
  );

  const canEditReturnedReport = (rep: HseReport): boolean => {
    if (!isIncidentInvestigationReturned(rep)) return false;
    if (
      isSafetyManager ||
      isSystemAdmin(currentUser) ||
      currentUser.role === 'deputy_manager'
    ) {
      return true;
    }
    if (
      matchesEmployeeIdentifier(
        [
          rep.createdById,
          rep.createdByLoginId,
          rep.reviewedById,
          rep.reviewedByLoginId,
        ],
        currentUser
      )
    ) {
      return true;
    }
    if (hasSupervisorRole(currentUser)) {
      const savedPreparer = (
        rep.investigationData?.preparerName ||
        rep.createdByName ||
        ''
      ).trim();
      if (savedPreparer && savedPreparer === preparerName.trim()) {
        return true;
      }
      // Allow shift supervisors when legacy records lack createdById
      if (!rep.createdById && !rep.createdByLoginId) {
        return true;
      }
    }
    return false;
  };

  const activeModalReport = useMemo(
    () =>
      selectedArchiveReport
        ? reports.find((r) => r.id === selectedArchiveReport.id) ||
          selectedArchiveReport
        : null,
    [reports, selectedArchiveReport]
  );

  // Strict RBAC guard — officers / safety monitors can never access this module
  if (!hasAccess) {
    return (
      <div
        dir="rtl"
        className="max-w-2xl mx-auto mt-10 rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm space-y-3"
      >
        <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-700 flex items-center justify-center mx-auto border border-rose-200">
          <Lock className="w-7 h-7" />
        </div>
        <h2 className="text-lg font-black text-slate-900">
          صلاحية مقيدة — مشرفو الورديات ومدير السلامة فقط
        </h2>
        <p className="text-sm font-semibold text-slate-600 leading-relaxed">
          وحدة «تقرير التحقيق في الحادث» مخصصة حصرياً لمشرفي الورديات ومدير
          السلامة في فندق بولمان زمزم مكة.
        </p>
      </div>
    );
  }

  const resolveFacilityTypeForSave = (): string => {
    const base =
      facilityType === CUSTOM_LOCATION_AREA_VALUE
        ? customFacilityType.trim()
        : facilityType.trim();
    if (!base) return '';
    if (isTechnicalRoomArea(facilityType) && locationZone) {
      return `${base} — ${locationZone}`;
    }
    return base;
  };

  const buildDraftInvestigationData = (): IncidentInvestigationData => {
    const nowMakkah = formatMakkahTimestamp(new Date().toISOString(), true);
    const cleanedWitnesses = witnesses
      .map((w) => ({
        name: w.name.trim(),
        phone: w.phone.trim(),
        role: w.role.trim(),
      }))
      .filter((w) => w.name || w.phone || w.role)
      .slice(0, 3);

    const isPropertyOnly = incidentCategory === 'property_damage';
    const resolvedFacility = resolveFacilityTypeForSave();
    const showAreaMgrDetails =
      areaManagerStatus === 'present_on_site' ||
      areaManagerStatus === 'contacted_by_phone';

    return {
      incidentCategory,
      incidentDate: incidentDate || getMakkahTodayDateStr(),
      incidentTime: incidentTime || getMakkahCurrentHHMM(),
      incidentType: incidentType.trim() || undefined,
      linkedMedicalCaseId: linkedMedicalCaseId.trim() || undefined,
      facilityType: resolvedFacility || undefined,
      locationZone:
        isTechnicalRoomArea(facilityType) && locationZone
          ? locationZone
          : undefined,
      incidentLocation: incidentLocation.trim(),
      responsibleDepartment: responsibleDepartment.trim(),
      ...(isPropertyOnly
        ? {
            propertyDamageSummary: propertyDamageSummary.trim(),
            damagedAssetArea:
              damagedAssetArea.trim() || incidentLocation.trim(),
            responsibleOrCausingParty: responsibleOrCausingParty.trim(),
          }
        : {
            injuredFullName: injuredFullName.trim(),
            contactPhone: contactPhone.trim(),
            ...(incidentCategory === 'guest'
              ? {
                  roomNumber: roomNumber.trim(),
                  nationality: nationality.trim(),
                  dutyManagerFrontOfficeNotified,
                }
              : {}),
            ...(incidentCategory === 'staff'
              ? {
                  employeeId: employeeId.trim(),
                  employeeDepartment: employeeDepartment.trim(),
                  ppeWorn,
                  hrNotified,
                }
              : {}),
            ...(incidentCategory === 'visitor'
              ? {
                  nationality: nationality.trim(),
                }
              : {}),
            injuryType: injuryType.trim(),
            firstAidOnSite,
            externalAmbulanceCalled,
            transferredToHospital,
            hospitalName: transferredToHospital
              ? hospitalName.trim()
              : undefined,
          }),
      witnesses: cleanedWitnesses,
      areaManagerStatus: areaManagerStatus || undefined,
      areaManagerName:
        showAreaMgrDetails && areaManagerName.trim()
          ? areaManagerName.trim()
          : undefined,
      areaManagerRoleDept:
        showAreaMgrDetails && areaManagerRoleDept.trim()
          ? areaManagerRoleDept.trim()
          : undefined,
      areaManagerStatement:
        showAreaMgrDetails && areaManagerStatement.trim()
          ? areaManagerStatement.trim()
          : undefined,
      detailedDescription: detailedDescription.trim(),
      cctvAvailable,
      sitePhotosAvailable: sitePhotosAvailable || photos.length > 0,
      sitePhotosCount: photos.length,
      otherEvidence: otherEvidence.trim() || undefined,
      warningSignsPresent,
      directCause: directCause.trim(),
      rootCause: rootCause.trim(),
      immediateAction: immediateAction.trim(),
      preventiveAction: preventiveAction.trim(),
      preparerName,
      preparerRoleAr,
      preparedDateMakkah: nowMakkah,
      supervisorVerifiedBy: !isSafetyManager ? preparerName : undefined,
      supervisorVerifiedAt: !isSafetyManager ? nowMakkah : undefined,
      supervisorSignature:
        !isSafetyManager && signatureDataUrl ? signatureDataUrl : undefined,
      managerApprovedBy:
        isSafetyManager && approveImmediatelyByManager
          ? `${preparerName} — مدير السلامة`
          : undefined,
      managerApprovedAt:
        isSafetyManager && approveImmediatelyByManager ? nowMakkah : undefined,
      managerSignature:
        isSafetyManager && approveImmediatelyByManager && signatureDataUrl
          ? signatureDataUrl
          : undefined,
    };
  };

  const livePreviewReport: HseReport = useMemo(() => {
    const inv = buildDraftInvestigationData();
    const catLabel = getIncidentCategoryLabelAr(inv.incidentCategory);
    const fullLocation = formatInvestigationFullLocationAr(inv);
    const title = `تقرير التحقيق في الحادث — ${catLabel}${
      fullLocation && fullLocation !== '—' ? ` — ${fullLocation}` : ''
    }`;
    const isImmediateApproved = isSafetyManager && approveImmediatelyByManager;

    return {
      id: editingReport?.id || submittedReport?.id || 'INV-PREVIEW',
      category: 'incident',
      title,
      floor,
      area: fullLocation !== '—' ? fullLocation : 'فندق بولمان زمزم مكة',
      severity,
      status: isImmediateApproved ? 'approved' : 'approved_by_supervisor',
      notes: buildInvestigationSummaryNotes(inv),
      photos,
      createdById: currentUser.id,
      createdByName: preparerName,
      createdAt: new Date().toISOString(),
      supervisorNotes: '',
      supervisorSignature: !isSafetyManager ? signatureDataUrl || undefined : undefined,
      reviewedByName: !isSafetyManager ? preparerName : '',
      reviewedAt: !isSafetyManager ? new Date().toISOString() : '',
      managerNotified: true,
      managerNotifiedAt: new Date().toISOString(),
      managerSignature:
        isImmediateApproved && signatureDataUrl ? signatureDataUrl : undefined,
      managerApprovedBy: isImmediateApproved
        ? `${preparerName} — مدير السلامة`
        : undefined,
      managerApprovedAt: isImmediateApproved
        ? new Date().toISOString()
        : undefined,
      investigationData: inv,
    };
  }, [
    incidentCategory,
    incidentDate,
    incidentTime,
    incidentType,
    linkedMedicalCaseId,
    floor,
    facilityType,
    customFacilityType,
    locationZone,
    incidentLocation,
    responsibleDepartment,
    severity,
    injuredFullName,
    roomNumber,
    nationality,
    contactPhone,
    dutyManagerFrontOfficeNotified,
    employeeId,
    employeeDepartment,
    ppeWorn,
    hrNotified,
    injuryType,
    firstAidOnSite,
    externalAmbulanceCalled,
    transferredToHospital,
    hospitalName,
    propertyDamageSummary,
    damagedAssetArea,
    responsibleOrCausingParty,
    witnesses,
    areaManagerStatus,
    areaManagerName,
    areaManagerRoleDept,
    areaManagerStatement,
    detailedDescription,
    cctvAvailable,
    sitePhotosAvailable,
    photos,
    otherEvidence,
    warningSignsPresent,
    directCause,
    rootCause,
    immediateAction,
    preventiveAction,
    signatureDataUrl,
    approveImmediatelyByManager,
    isSafetyManager,
    preparerName,
    preparerRoleAr,
    currentUser.id,
    editingReport?.id,
    submittedReport?.id,
  ]);

  const handlePhotoUpload = async (ev: ChangeEvent<HTMLInputElement>) => {
    const fileList = ev.target.files;
    if (!fileList || fileList.length === 0) return;
    const remainingSlots = Math.max(0, 4 - photos.length);
    if (remainingSlots === 0) {
      ev.target.value = '';
      return;
    }

    setCompressingPhotos(true);
    try {
      const compressed = await compressAttachedPhotos(fileList, remainingSlots, {
        maxWidth: 1024,
        quality: 0.65,
        maxBytes: 200 * 1024,
      });
      if (compressed.length > 0) {
        setPhotos((prev) => [...prev, ...compressed].slice(0, 4));
        setSitePhotosAvailable(true);
      }
    } finally {
      setCompressingPhotos(false);
      ev.target.value = '';
    }
  };

  const handleAddWitness = () => {
    if (witnesses.length >= 3) return;
    setWitnesses((prev) => [...prev, { name: '', phone: '', role: '' }]);
  };

  const handleUpdateWitness = (
    idx: number,
    field: keyof IncidentWitnessEntry,
    value: string
  ) => {
    setWitnesses((prev) =>
      prev.map((w, i) => (i === idx ? { ...w, [field]: value } : w))
    );
  };

  const handleRemoveWitness = (idx: number) => {
    setWitnesses((prev) =>
      prev.length <= 1
        ? [{ name: '', phone: '', role: '' }]
        : prev.filter((_, i) => i !== idx)
    );
  };

  const resetForm = () => {
    touchedFieldsRef.current.clear();
    autoFilledFieldsRef.current.clear();
    setIncidentDate(getMakkahTodayDateStr());
    setIncidentTime(getMakkahCurrentHHMM());
    setIncidentType('');
    setLinkedMedicalCaseId('');
    setFloor('P11');
    setFacilityType(getAvailableAreasForFloor('P11')[0] || 'اللوبي');
    setCustomFacilityType('');
    setLocationZone('');
    setResponsibleDepartment('المكاتب الأمامية وعلاقات النزلاء (Front Office)');
    setIncidentLocation('');
    setInjuredFullName('');
    setRoomNumber('');
    setNationality('');
    setContactPhone('');
    setDutyManagerFrontOfficeNotified(false);
    setEmployeeId('');
    setEmployeeDepartment('');
    setPpeWorn('yes');
    setHrNotified(false);
    setInjuryType('');
    setFirstAidOnSite(true);
    setExternalAmbulanceCalled(false);
    setTransferredToHospital(false);
    setHospitalName('');
    setPropertyDamageSummary('');
    setDamagedAssetArea('');
    setResponsibleOrCausingParty('');
    setWitnesses([{ name: '', phone: '', role: '' }]);
    setAreaManagerStatus('');
    setAreaManagerName('');
    setAreaManagerRoleDept('');
    setAreaManagerStatement('');
    setDetailedDescription('');
    setCctvAvailable(true);
    setSitePhotosAvailable(false);
    setPhotos([]);
    setOtherEvidence('');
    setWarningSignsPresent(true);
    setDirectCause('');
    setRootCause('');
    setImmediateAction('');
    setPreventiveAction('');
    setSignatureDataUrl('');
    setFormError('');
    setEditingReport(null);
  };

  const handleStartEditReturnedReport = (rep: HseReport) => {
    const inv = rep.investigationData;
    if (!inv) return;

    // Mark all fields touched so medical-case auto-fill or floor mapping never overwrites loaded values
    touchedFieldsRef.current = new Set([
      'incidentCategory',
      'incidentDate',
      'incidentTime',
      'incidentType',
      'floor',
      'facilityType',
      'incidentLocation',
      'responsibleDepartment',
      'injuredFullName',
      'roomNumber',
      'nationality',
      'contactPhone',
      'dutyManagerFrontOfficeNotified',
      'injuryType',
      'firstAidOnSite',
      'externalAmbulanceCalled',
      'transferredToHospital',
      'hospitalName',
    ]);
    autoFilledFieldsRef.current.clear();

    const normFloor = normalizeFloorForHotelConfig(rep.floor) || 'P11';
    const availableAreas = getAvailableAreasForFloor(normFloor);
    const rawFacility = (inv.facilityType || '').trim();
    const techMatch = rawFacility.match(
      /^(غرفة كهربائية|غرفة ميكانيكا)(?:\s*[—-]\s*(Zone\s*[12]))?$/i
    );

    setIncidentCategory(inv.incidentCategory || 'guest');
    setIncidentDate(inv.incidentDate || getMakkahTodayDateStr());
    setIncidentTime((inv.incidentTime || getMakkahCurrentHHMM()).slice(0, 5));
    setIncidentType(inv.incidentType || '');
    setLinkedMedicalCaseId(inv.linkedMedicalCaseId || '');
    setFloor(normFloor);

    if (techMatch) {
      const baseTech = techMatch[1];
      const zoneFromStr =
        techMatch[2]?.toLowerCase() === 'zone 2'
          ? 'Zone 2'
          : techMatch[2]?.toLowerCase() === 'zone 1'
            ? 'Zone 1'
            : '';
      setFacilityType(baseTech);
      setCustomFacilityType('');
      setLocationZone(inv.locationZone || zoneFromStr || 'Zone 1');
    } else if (rawFacility && availableAreas.includes(rawFacility)) {
      setFacilityType(rawFacility);
      setCustomFacilityType('');
      setLocationZone('');
    } else if (rawFacility) {
      setFacilityType(CUSTOM_LOCATION_AREA_VALUE);
      setCustomFacilityType(rawFacility);
      setLocationZone('');
    } else {
      setFacilityType(availableAreas[0] || 'اللوبي');
      setCustomFacilityType('');
      setLocationZone('');
    }

    setIncidentLocation(inv.incidentLocation || rep.area || '');
    setResponsibleDepartment(
      inv.responsibleDepartment ||
        activeResponsibleDepartmentOptions[0] ||
        'المكاتب الأمامية وعلاقات النزلاء (Front Office)'
    );
    setSeverity(rep.severity || 'high');

    // Section 2
    setInjuredFullName(inv.injuredFullName || '');
    setRoomNumber(inv.roomNumber || '');
    setNationality(inv.nationality || '');
    setContactPhone(inv.contactPhone || '');
    setDutyManagerFrontOfficeNotified(
      Boolean(inv.dutyManagerFrontOfficeNotified)
    );
    setEmployeeId(inv.employeeId || '');
    setEmployeeDepartment(inv.employeeDepartment || '');
    setPpeWorn(inv.ppeWorn || 'yes');
    setHrNotified(Boolean(inv.hrNotified));
    setInjuryType(inv.injuryType || '');
    setFirstAidOnSite(
      inv.firstAidOnSite !== undefined ? Boolean(inv.firstAidOnSite) : true
    );
    setExternalAmbulanceCalled(Boolean(inv.externalAmbulanceCalled));
    setTransferredToHospital(Boolean(inv.transferredToHospital));
    setHospitalName(inv.hospitalName || '');
    setPropertyDamageSummary(inv.propertyDamageSummary || '');
    setDamagedAssetArea(inv.damagedAssetArea || '');
    setResponsibleOrCausingParty(inv.responsibleOrCausingParty || '');

    // Section 3
    setWitnesses(
      inv.witnesses && inv.witnesses.length > 0
        ? inv.witnesses.slice(0, 3).map((w) => ({
            name: w.name || '',
            phone: w.phone || '',
            role: w.role || '',
          }))
        : [{ name: '', phone: '', role: '' }]
    );
    setAreaManagerStatus(inv.areaManagerStatus || '');
    setAreaManagerName(inv.areaManagerName || '');
    setAreaManagerRoleDept(inv.areaManagerRoleDept || '');
    setAreaManagerStatement(inv.areaManagerStatement || '');

    // Section 4
    setDetailedDescription(inv.detailedDescription || '');
    setCctvAvailable(
      inv.cctvAvailable !== undefined ? Boolean(inv.cctvAvailable) : true
    );
    setSitePhotosAvailable(
      Boolean(inv.sitePhotosAvailable || (rep.photos && rep.photos.length > 0))
    );
    setPhotos(Array.isArray(rep.photos) ? [...rep.photos] : []);
    setOtherEvidence(inv.otherEvidence || '');
    setWarningSignsPresent(
      inv.warningSignsPresent !== undefined
        ? Boolean(inv.warningSignsPresent)
        : true
    );

    // Section 5 & 6
    setDirectCause(inv.directCause || '');
    setRootCause(inv.rootCause || '');
    setImmediateAction(inv.immediateAction || '');
    setPreventiveAction(inv.preventiveAction || '');

    // Section 7
    setSignatureDataUrl(
      rep.supervisorSignature || inv.supervisorSignature || ''
    );
    setApproveImmediatelyByManager(isSafetyManager);
    setFormError('');
    setSubmittedReport(null);
    setSelectedArchiveReport(null);
    setEditingReport(rep);
    setActiveTab('create');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    if (!initialEditReportId) return;
    const target = reports.find((r) => r.id === initialEditReportId);
    if (!target) return;
    if (canEditReturnedReport(target)) {
      handleStartEditReturnedReport(target);
    }
    onConsumedInitialEditReport?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialEditReportId, reports]);

  const submittingRef = useRef(false);

  const handleSubmit = async () => {
    if (submittingRef.current || submitting) return;
    setFormError('');
    if (
      facilityType === CUSTOM_LOCATION_AREA_VALUE &&
      !customFacilityType.trim()
    ) {
      setFormError('يرجى إدخال نوع الموقع / المرفق المخصص في القسم (1).');
      return;
    }
    if (isTechnicalRoomArea(facilityType) && !locationZone) {
      setFormError(
        `يرجى تحديد Zone 1 أو Zone 2 لـ ${facilityType} في القسم (1).`
      );
      return;
    }
    if (!incidentLocation.trim()) {
      setFormError('يرجى إدخال موقع الحادثة في القسم (1).');
      return;
    }
    if (!responsibleDepartment.trim()) {
      setFormError('يرجى تحديد القسم المسؤول عن المنطقة في القسم (1).');
      return;
    }
    if (incidentCategory !== 'property_damage') {
      if (!injuredFullName.trim()) {
        setFormError('يرجى إدخال الاسم الكامل للشخص المصاب في القسم (2).');
        return;
      }
      if (incidentCategory === 'guest' && !roomNumber.trim()) {
        setFormError('يرجى إدخال رقم الغرفة للنزيل المصاب في القسم (2).');
        return;
      }
      if (incidentCategory === 'staff' && !employeeId.trim()) {
        setFormError('يرجى إدخال الرقم الوظيفي للموظف المصاب في القسم (2).');
        return;
      }
    } else if (!propertyDamageSummary.trim()) {
      setFormError('يرجى إدخال وصف تلفيات المنشأة في القسم (2).');
      return;
    }
    if (!detailedDescription.trim()) {
      setFormError('يرجى إدخال الوصف التفصيلي للحادث في القسم (4).');
      return;
    }
    if (!directCause.trim() || !rootCause.trim()) {
      setFormError(
        'يرجى إدخال السبب المباشر والسبب الجذري للحادث في القسم (5).'
      );
      return;
    }
    if (!immediateAction.trim() || !preventiveAction.trim()) {
      setFormError(
        'يرجى إدخال الإجراء الفوري والإجراء الوقائي في القسم (6).'
      );
      return;
    }

    const invData = buildDraftInvestigationData();
    const catLabel = getIncidentCategoryLabelAr(invData.incidentCategory);
    const fullLocation = formatInvestigationFullLocationAr(invData);
    const title = `تقرير التحقيق في الحادث — ${catLabel} — ${fullLocation}`;

    submittingRef.current = true;
    setSubmitting(true);
    try {
      const created = await onSubmitInvestigation({
        editingReportId: editingReport?.id,
        title,
        floor,
        area: fullLocation,
        severity,
        photos,
        notes: buildInvestigationSummaryNotes(invData),
        investigationData: invData,
        approveImmediatelyByManager:
          isSafetyManager && approveImmediatelyByManager,
        signatureDataUrl,
      });

      if (created) {
        setSubmittedReport(created);
        resetForm();
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleDownloadPng = async (report: HseReport) => {
    setExportingPngId(report.id);
    try {
      await downloadIncidentInvestigationPng(report);
    } finally {
      setExportingPngId(null);
    }
  };

  const isPropertyOnly = incidentCategory === 'property_damage';

  return (
    <div
      dir="rtl"
      className="w-full max-w-full min-w-0 overflow-x-hidden space-y-5 pb-10"
    >
      {/* Executive Pullman Zamzam Makkah Header (Unified Reports Design) */}
      <header className="w-full max-w-full min-w-0 bg-[#3B443B] rounded-2xl px-4 py-4 sm:px-6 sm:py-5 text-white border border-[#2E362E]">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg sm:text-xl font-extrabold text-white flex items-center gap-2 leading-snug">
                <ShieldAlert className="w-5 h-5 text-[#4ADE80] shrink-0" />
                <span>تقرير التحقيق في الحادث</span>
              </h2>
              <span className="px-2 py-0.5 rounded-lg bg-[#4ADE80]/20 border border-[#4ADE80]/40 text-[#4ADE80] font-mono-tabular text-[11px] font-extrabold">
                INV-
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-white/10 text-[#DCE5DD] text-[11px] font-bold">
                للمشرفين ومدير السلامة فقط
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[#DCE5DD] leading-relaxed">
              النموذج الرسمي المعتمد للتحقيق في حوادث النزلاء والموظفين والزوار وتلفيات المنشأة — فندق بولمان زمزم مكة (التوقيت المعتمد: مكة المكرمة).
            </p>
          </div>

          {/* Unified Action Tabs */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('create')}
              className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition whitespace-nowrap cursor-pointer ${
                activeTab === 'create'
                  ? 'bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A]'
                  : 'bg-white/10 hover:bg-white/15 text-white border border-white/15'
              }`}
            >
              <FilePlus2 className="w-4 h-4 shrink-0" />
              <span>إنشاء تقرير تحقيق</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('archive')}
              className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition whitespace-nowrap cursor-pointer ${
                activeTab === 'archive'
                  ? 'bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A]'
                  : 'bg-white/10 hover:bg-white/15 text-white border border-white/15'
              }`}
            >
              <FileSearch className="w-4 h-4 shrink-0" />
              <span>سجل التحقيقات ({investigationReports.length})</span>
              {returnedCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-amber-400 text-[#1A241A] font-mono-tabular text-[10px] font-black">
                  معاد {returnedCount}
                </span>
              )}
              {pendingManagerCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-rose-600 text-white font-mono-tabular text-[10px] font-black">
                  {pendingManagerCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Post-Submit Official Confirmation Banner & Card Preview */}
      {submittedReport && activeTab === 'create' && (
        <section className="w-full max-w-full min-w-0 overflow-x-hidden rounded-2xl border-2 border-emerald-400 bg-emerald-50/70 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0" />
              <div>
                <p className="text-sm font-black text-emerald-950">
                  تم حفظ وإرسال تقرير التحقيق بنجاح ({submittedReport.id})
                </p>
                <p className="text-xs font-semibold text-emerald-800">
                  {submittedReport.status === 'approved'
                    ? 'تم الاعتماد النهائي وختم التقرير من مدير السلامة بنجاح.'
                    : 'تم تسجيل تحقق مشرف الوردية ورفع التقرير مباشرة للاعتماد النهائي من مدير السلامة.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={exportingPngId === submittedReport.id}
                onClick={() => void handleDownloadPng(submittedReport)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
              >
                <Download className="w-4 h-4" />
                <span>
                  {exportingPngId === submittedReport.id
                    ? 'جاري التصدير...'
                    : 'تصدير صورة (PNG)'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onPrintReport(submittedReport.id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#3B443B] bg-white hover:bg-emerald-50 text-[#3B443B] text-xs font-extrabold cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>طباعة A4</span>
              </button>
              <button
                type="button"
                onClick={() => setSubmittedReport(null)}
                className="p-2 rounded-xl text-slate-500 hover:bg-white cursor-pointer"
                aria-label="إغلاق المعاينة"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <OfficialIncidentInvestigationCard
            report={submittedReport}
            onPreviewPhoto={onPreviewPhoto}
          />
        </section>
      )}

      {/* TAB 1: CREATE INVESTIGATION FORM */}
      {activeTab === 'create' && (
        <div className="w-full max-w-full min-w-0 overflow-x-hidden space-y-5">
          {/* Active Returned-Report Revision Banner */}
          {editingReport && (
            <section className="w-full max-w-full min-w-0 overflow-x-hidden rounded-2xl border-2 border-rose-300 bg-rose-50/90 p-4 space-y-2.5 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-rose-700 text-white text-[11px] font-black">
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>معاد للتصحيح</span>
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-[#3B443B] text-[#4ADE80] font-mono-tabular text-xs font-black">
                      {editingReport.id}
                    </span>
                    <h3 className="text-sm font-black text-rose-950">
                      تعديل وإعادة إرسال تقرير التحقيق
                    </h3>
                  </div>
                  <p className="text-xs font-bold text-rose-900 leading-relaxed whitespace-pre-line">
                    ملاحظات مدير السلامة:{' '}
                    {editingReport.managerNotes?.trim() ||
                      'أُعيد التقرير للتصحيح واستكمال الملاحظات قبل إعادة الإرسال.'}
                  </p>
                  <p className="text-[11px] font-semibold text-rose-800/90">
                    تم تحميل جميع البيانات المحفوظة مسبقاً في النموذج أدناه — عند الحفظ سيتم تحديث نفس السجل ({editingReport.id}) وإعادته لاعتماد مدير السلامة دون إنشاء نسخة مكررة.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setActiveTab('archive');
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-300 bg-white hover:bg-rose-100 text-rose-800 text-xs font-extrabold shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                  <span>إلغاء التعديل</span>
                </button>
              </div>
            </section>
          )}

          {/* Dynamic Incident Category Selector */}
          <section className="w-full max-w-full min-w-0 overflow-x-hidden bg-white rounded-2xl border border-[#DCE3DC] p-4 sm:p-5 shadow-xs space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-black text-[#3B443B]">
                  حالة الحادثة (اختر التصنيف لتخصيص حقول النموذج تلقائياً)
                </h2>
                <p className="text-xs font-semibold text-slate-500 mt-0.5">
                  يتكيف القسم (2) تلقائياً حسب اختيارك (نزيل / موظف / زائر /
                  تلفيات منشأة).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLivePreview((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#3B443B]/30 bg-[#F4F6F4] hover:bg-[#EEF2EE] text-[#3B443B] text-xs font-extrabold cursor-pointer"
              >
                <Eye className="w-4 h-4" />
                <span>
                  {showLivePreview
                    ? 'إخفاء معاينة البطاقة الرسمية'
                    : 'معاينة البطاقة الرسمية المباشرة'}
                </span>
              </button>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 w-full max-w-full min-w-0">
              {CATEGORY_OPTIONS.map((opt) => {
                const selected = incidentCategory === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      markFieldTouched('incidentCategory');
                      setIncidentCategory(opt.key);
                    }}
                    className={`w-full max-w-full min-w-0 rounded-xl border-2 p-3.5 text-right transition cursor-pointer ${
                      selected
                        ? 'border-[#3B443B] bg-[#3B443B] text-white shadow-sm'
                        : 'border-[#DCE3DC] bg-[#F4F6F4] hover:border-[#3B443B]/50 text-slate-800'
                    }`}
                  >
                    <p
                      className={`text-sm font-black ${
                        selected ? 'text-[#4ADE80]' : 'text-[#3B443B]'
                      }`}
                    >
                      {opt.labelAr}
                    </p>
                    <p
                      className={`text-[11px] font-semibold mt-0.5 ${
                        selected ? 'text-emerald-100/90' : 'text-slate-500'
                      }`}
                    >
                      {opt.subLabelAr}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* SECTION 1: معلومات عامة عن الحادثة */}
          <section className="w-full max-w-full min-w-0 bg-white rounded-2xl border border-[#DCE3DC] overflow-hidden shadow-xs">
            <SectionHeader
              number="1"
              title="معلومات عامة عن الحادثة"
              icon={<MapPin className="w-4 h-4 text-[#3B443B]" />}
            />
            <div className="w-full max-w-full min-w-0 overflow-x-hidden p-4 sm:p-5 space-y-4">
              {/* Date & Time Row — explicit overflow-safe wrapper for iPhone Safari */}
              <div className="w-full max-w-full min-w-0 overflow-x-hidden grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="w-full max-w-full min-w-0 overflow-hidden">
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    تاريخ الحادث *
                  </label>
                  <input
                    type="date"
                    value={incidentDate}
                    onChange={(e) => {
                      markFieldTouched('incidentDate');
                      setIncidentDate(e.target.value);
                    }}
                    className="block w-full max-w-full min-w-0 box-border appearance-none rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                  />
                </div>

                <div className="w-full max-w-full min-w-0 overflow-hidden">
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    وقت الحادث (بتوقيت مكة المكرمة) *
                  </label>
                  <input
                    type="time"
                    value={incidentTime}
                    onChange={(e) => {
                      markFieldTouched('incidentTime');
                      setIncidentTime(e.target.value);
                    }}
                    className="block w-full max-w-full min-w-0 box-border appearance-none rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                  />
                </div>

                <div className="w-full max-w-full min-w-0">
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    نوع الحادث
                  </label>
                  <select
                    value={incidentType}
                    onChange={(e) => {
                      markFieldTouched('incidentType');
                      setIncidentType(e.target.value);
                    }}
                    className="w-full max-w-full min-w-0 box-border rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                  >
                    <option value="">اختر نوع الحادث...</option>
                    {INCIDENT_TYPE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="w-full max-w-full min-w-0 sm:col-span-2 lg:col-span-3">
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    ربط بحالة إسعافية (اختياري)
                  </label>
                  <select
                    value={linkedMedicalCaseId}
                    onChange={(e) => handleSelectMedicalCase(e.target.value)}
                    className="w-full max-w-full min-w-0 box-border rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                  >
                    <option value="">بدون ربط</option>
                    {sortedMedicalCases.map((mc, idx) => {
                      const caseId =
                        getMedicalCaseDisplayId(mc) || `MED-${idx + 1}`;
                      const briefParts = [
                        mc.patientName?.trim() || 'بدون اسم',
                        mc.date?.trim() || '',
                      ].filter(Boolean);
                      return (
                        <option key={`${caseId}-${idx}`} value={caseId}>
                          {`${caseId} — ${briefParts.join(' / ')}`}
                        </option>
                      );
                    })}
                  </select>
                  {linkedMedicalCaseId && (
                    <p className="mt-1.5 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#EEFBF2] border border-[#BBF7D0] text-[11px] font-extrabold text-[#166534] font-mono-tabular max-w-full">
                      <Stethoscope className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        مرتبط بالحالة الإسعافية: {linkedMedicalCaseId} (يمكنك تعديل الحقول المعبأة تلقائياً بحرية)
                      </span>
                    </p>
                  )}
                </div>

                <div className="w-full max-w-full min-w-0">
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    الطابق / المستوى *
                  </label>
                  <select
                    value={floor}
                    onChange={(e) => handleSelectFloor(e.target.value)}
                    className="w-full max-w-full min-w-0 box-border rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                  >
                    {PULLMAN_INVESTIGATION_FLOOR_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.labelAr}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="w-full max-w-full min-w-0">
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    نوع الموقع / المرفق *
                  </label>
                  <select
                    value={facilityType}
                    onChange={(e) => handleSelectFacilityType(e.target.value)}
                    className="w-full max-w-full min-w-0 box-border rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                  >
                    {floorAreaOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                    <option value={CUSTOM_LOCATION_AREA_VALUE}>
                      أخرى (تحديد يدوي)
                    </option>
                  </select>
                </div>

                {isTechRoomSelected && (
                  <div className="w-full max-w-full min-w-0">
                    <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                      Zone ({facilityType}) *
                    </label>
                    <select
                      value={locationZone}
                      onChange={(e) =>
                        setLocationZone(
                          e.target.value as '' | 'Zone 1' | 'Zone 2'
                        )
                      }
                      className="w-full max-w-full min-w-0 box-border rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                    >
                      {HOTEL_LOCATION_ZONES.map((z) => (
                        <option key={z.value} value={z.value}>
                          {z.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {isCustomFacilitySelected && (
                  <div className="w-full max-w-full min-w-0">
                    <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                      تحديد الموقع / المرفق يدوياً *
                    </label>
                    <input
                      type="text"
                      value={customFacilityType}
                      onChange={(e) => setCustomFacilityType(e.target.value)}
                      placeholder="اكتب اسم الموقع أو المرفق..."
                      className="w-full max-w-full min-w-0 box-border rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                    />
                  </div>
                )}

                {facilityType === ELECTRICAL_ROOM_AREA && (
                  <div className="w-full max-w-full min-w-0 sm:col-span-2 lg:col-span-3">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#166534] bg-[#EEFBF2] border border-[#BBF7D0] px-2.5 py-1 rounded-lg max-w-full">
                      <Zap className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                      <span>نظام الإخماد المعتمد للغرف الكهربائية: FM-200</span>
                    </div>
                  </div>
                )}

                <div className="w-full max-w-full min-w-0 sm:col-span-2 lg:col-span-3">
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    تفاصيل الموقع الدقيق *
                  </label>
                  <input
                    type="text"
                    value={incidentLocation}
                    onChange={(e) => {
                      markFieldTouched('incidentLocation');
                      setIncidentLocation(e.target.value);
                    }}
                    placeholder="مثال: مطعم الياسمين، دورة مياه الرجال M1، أمام مصعد 4"
                    className="w-full max-w-full min-w-0 box-border rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                  />
                </div>

                <div className="w-full max-w-full min-w-0 sm:col-span-2">
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    القسم المسؤول عن المنطقة *
                  </label>
                  <select
                    value={responsibleDepartment}
                    onChange={(e) => {
                      markFieldTouched('responsibleDepartment');
                      setResponsibleDepartment(e.target.value);
                    }}
                    className="w-full max-w-full min-w-0 box-border rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                  >
                    {activeResponsibleDepartmentOptions.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                    {responsibleDepartment &&
                      !activeResponsibleDepartmentOptions.includes(
                        responsibleDepartment
                      ) && (
                        <option value={responsibleDepartment}>
                          {responsibleDepartment}
                        </option>
                      )}
                  </select>
                </div>

                <div className="w-full max-w-full min-w-0">
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    درجة خطورة الحادث
                  </label>
                  <div className="grid grid-cols-3 gap-1.5 w-full max-w-full min-w-0">
                    {(
                      [
                        { k: 'low', l: 'منخفضة' },
                        { k: 'medium', l: 'متوسطة' },
                        { k: 'high', l: 'عالية' },
                      ] as const
                    ).map((sev) => (
                      <button
                        key={sev.k}
                        type="button"
                        onClick={() => setSeverity(sev.k)}
                        className={`w-full min-w-0 py-2 rounded-xl border text-xs font-extrabold cursor-pointer transition ${
                          severity === sev.k
                            ? sev.k === 'high'
                              ? 'bg-rose-600 text-white border-rose-600'
                              : sev.k === 'medium'
                                ? 'bg-amber-500 text-white border-amber-500'
                                : 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {sev.l}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* SECTION 2: DYNAMICALLY HIDDEN WHEN تلفيات منشأة IS SELECTED */}
          {isPropertyOnly ? (
            <section className="w-full max-w-full min-w-0 bg-white rounded-2xl border border-rose-200 overflow-hidden shadow-xs">
              <div className="bg-rose-50 px-4 py-3 border-b border-rose-200 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-lg bg-rose-700 text-white text-xs font-black flex items-center justify-center shrink-0">
                    2
                  </span>
                  <Building2 className="w-4 h-4 text-rose-700" />
                  <h2 className="text-sm font-black text-rose-950">
                    تفاصيل تلفيات المنشأة (تم إخفاء قسم بيانات المصاب تلقائياً)
                  </h2>
                </div>
              </div>
              <div className="p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    الأصل أو الممتلك المتضرر
                  </label>
                  <input
                    type="text"
                    value={damagedAssetArea}
                    onChange={(e) => setDamagedAssetArea(e.target.value)}
                    placeholder="مثال: باب زجاجي، جدار جبسي، عربة خدمة، مرش حريق..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    الجهة أو الطرف المتسبب (إن وجد)
                  </label>
                  <input
                    type="text"
                    value={responsibleOrCausingParty}
                    onChange={(e) =>
                      setResponsibleOrCausingParty(e.target.value)
                    }
                    placeholder="مثال: مقاول خارجي / عطل فني / حادث عرضي..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    وصف التلفيات والممتلكات المتضررة *
                  </label>
                  <textarea
                    rows={3}
                    value={propertyDamageSummary}
                    onChange={(e) => setPropertyDamageSummary(e.target.value)}
                    placeholder="اشرح حجم الضرر والتلفيات التي لحقت بالمنشأة أو المعدات..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                  />
                </div>
              </div>
            </section>
          ) : (
            <section className="w-full max-w-full min-w-0 bg-white rounded-2xl border border-[#DCE3DC] overflow-hidden shadow-xs">
              <SectionHeader
                number="2"
                title={`بيانات الشخص المصاب (${getIncidentCategoryLabelAr(incidentCategory)})`}
                icon={<Stethoscope className="w-4 h-4 text-[#3B443B]" />}
              />
              <div className="p-4 sm:p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                      الاسم الكامل *
                    </label>
                    <input
                      type="text"
                      value={injuredFullName}
                      onChange={(e) => {
                        markFieldTouched('injuredFullName');
                        setInjuredFullName(e.target.value);
                      }}
                      placeholder="الاسم الكامل للشخص المصاب"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                    />
                  </div>

                  {/* Guest-specific fields */}
                  {incidentCategory === 'guest' && (
                    <>
                      <div>
                        <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                          رقم الغرفة *
                        </label>
                        <input
                          type="text"
                          value={roomNumber}
                          onChange={(e) => {
                            markFieldTouched('roomNumber');
                            setRoomNumber(e.target.value);
                          }}
                          placeholder="مثال: 1804"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                          الجنسية
                        </label>
                        <input
                          type="text"
                          value={nationality}
                          onChange={(e) => {
                            markFieldTouched('nationality');
                            setNationality(e.target.value);
                          }}
                          placeholder="مثال: سعودي / إندونيسي / مصري..."
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                        />
                      </div>
                    </>
                  )}

                  {/* Staff-specific fields */}
                  {incidentCategory === 'staff' && (
                    <>
                      <div>
                        <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                          الرقم الوظيفي *
                        </label>
                        <input
                          type="text"
                          value={employeeId}
                          onChange={(e) => setEmployeeId(e.target.value)}
                          placeholder="الرقم الوظيفي للموظف"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                          القسم
                        </label>
                        <input
                          type="text"
                          value={employeeDepartment}
                          onChange={(e) =>
                            setEmployeeDepartment(e.target.value)
                          }
                          placeholder="القسم الذي يتبع له الموظف"
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                        />
                      </div>
                    </>
                  )}

                  {/* Visitor-specific field */}
                  {incidentCategory === 'visitor' && (
                    <div>
                      <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                        الجنسية
                      </label>
                      <input
                        type="text"
                        value={nationality}
                        onChange={(e) => {
                          markFieldTouched('nationality');
                          setNationality(e.target.value);
                        }}
                        placeholder="الجنسية"
                        className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                      رقم التواصل
                    </label>
                    <input
                      type="tel"
                      value={contactPhone}
                      onChange={(e) => {
                        markFieldTouched('contactPhone');
                        setContactPhone(e.target.value);
                      }}
                      placeholder="05XXXXXXXX"
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                      نوع الإصابة
                    </label>
                    <input
                      type="text"
                      value={injuryType}
                      onChange={(e) => {
                        markFieldTouched('injuryType');
                        setInjuryType(e.target.value);
                      }}
                      placeholder="مثال: انزلاق وكدمة في الركبة / جرح سطحي / إغماء / حرق بسيط..."
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Guest Notification Confirmation Checkbox */}
                {incidentCategory === 'guest' && (
                  <label className="flex items-center gap-3 p-3.5 rounded-xl border border-sky-200 bg-sky-50/70 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={dutyManagerFrontOfficeNotified}
                      onChange={(e) => {
                        markFieldTouched('dutyManagerFrontOfficeNotified');
                        setDutyManagerFrontOfficeNotified(e.target.checked);
                      }}
                      className="w-4 h-4 accent-[#3B443B] rounded"
                    />
                    <span className="text-xs font-extrabold text-sky-950">
                      تم إشعار مدير المناوبة وعلاقات النزلاء (Duty Manager /
                      Front Office)
                    </span>
                  </label>
                )}

                {/* Staff PPE Toggle & HR Notification Checkbox */}
                {incidentCategory === 'staff' && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/60 space-y-2">
                      <p className="text-xs font-extrabold text-amber-950">
                        هل كان يرتدي معدات الوقاية الشخصية (PPE)؟
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {PPE_OPTIONS.map((opt) => (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => setPpeWorn(opt.value)}
                            className={`py-2 rounded-lg border text-xs font-extrabold cursor-pointer transition ${
                              ppeWorn === opt.value
                                ? 'bg-[#3B443B] text-white border-[#3B443B]'
                                : 'bg-white text-slate-700 border-amber-200 hover:bg-amber-50'
                            }`}
                          >
                            {opt.labelAr}
                          </button>
                        ))}
                      </div>
                    </div>

                    <label className="flex items-center gap-3 p-3.5 rounded-xl border border-amber-200 bg-amber-50/60 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hrNotified}
                        onChange={(e) => setHrNotified(e.target.checked)}
                        className="w-4 h-4 accent-[#3B443B] rounded"
                      />
                      <span className="text-xs font-extrabold text-amber-950">
                        تم إشعار الموارد البشرية (HR)
                      </span>
                    </label>
                  </div>
                )}

                {/* Medical Response Yes/No Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 w-full max-w-full min-w-0">
                  <YesNoToggle
                    label="الإسعافات الأولية في الموقع"
                    value={firstAidOnSite}
                    onChange={(val) => {
                      markFieldTouched('firstAidOnSite');
                      setFirstAidOnSite(val);
                    }}
                  />
                  <YesNoToggle
                    label="استدعاء الإسعاف الخارجي"
                    value={externalAmbulanceCalled}
                    onChange={(val) => {
                      markFieldTouched('externalAmbulanceCalled');
                      setExternalAmbulanceCalled(val);
                    }}
                  />
                  <YesNoToggle
                    label="نقل المصاب إلى المستشفى"
                    value={transferredToHospital}
                    onChange={(val) => {
                      markFieldTouched('transferredToHospital');
                      setTransferredToHospital(val);
                    }}
                  />
                </div>

                {transferredToHospital && (
                  <div>
                    <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                      اسم المستشفى المنقول إليه المصاب
                    </label>
                    <input
                      type="text"
                      value={hospitalName}
                      onChange={(e) => {
                        markFieldTouched('hospitalName');
                        setHospitalName(e.target.value);
                      }}
                      placeholder="مثال: مستشفى أجياد للطوارئ / مستشفى النور التخصصي..."
                      className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </section>
          )}

          {/* SECTION 3: بيانات الشهود (إن وجد) — up to 3 */}
          <section className="w-full max-w-full min-w-0 bg-white rounded-2xl border border-[#DCE3DC] overflow-hidden shadow-xs">
            <div className="bg-[#F4F6F4] px-4 py-3 border-b border-[#D4E0D9] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-[#3B443B] text-white text-xs font-black flex items-center justify-center shrink-0">
                  3
                </span>
                <Users className="w-4 h-4 text-[#3B443B]" />
                <h2 className="text-sm font-black text-[#3B443B]">
                  بيانات الشهود (إن وجد — حتى 3 شهود)
                </h2>
              </div>
              {witnesses.length < 3 && (
                <button
                  type="button"
                  onClick={handleAddWitness}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>إضافة شاهد</span>
                </button>
              )}
            </div>
            <div className="p-4 sm:p-5 space-y-3">
              {witnesses.map((w, idx) => (
                <div
                  key={`witness-form-${idx}`}
                  className="rounded-xl border border-[#DCE3DC] bg-[#F4F6F4] p-3 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
                >
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                      اسم الشاهد {idx + 1}
                    </label>
                    <input
                      type="text"
                      value={w.name}
                      onChange={(e) =>
                        handleUpdateWitness(idx, 'name', e.target.value)
                      }
                      placeholder="الاسم الكامل"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                      رقم التواصل
                    </label>
                    <input
                      type="tel"
                      value={w.phone}
                      onChange={(e) =>
                        handleUpdateWitness(idx, 'phone', e.target.value)
                      }
                      placeholder="05XXXXXXXX"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-extrabold text-slate-600 mb-1">
                      الصفة
                    </label>
                    <input
                      type="text"
                      value={w.role}
                      onChange={(e) =>
                        handleUpdateWitness(idx, 'role', e.target.value)
                      }
                      placeholder="موظف / نزيل / مرافق"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleRemoveWitness(idx)}
                      className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                      aria-label="حذف الشاهد"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}

              {/* Optional Compact Sub-section: أقوال مسؤول المكان (اختياري) */}
              <div className="w-full max-w-full min-w-0 overflow-x-hidden pt-4 mt-2 border-t border-[#DCE3DC] space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs sm:text-sm font-black text-[#3B443B]">
                      أقوال مسؤول المكان (اختياري)
                    </h3>
                    <p className="text-[11px] font-semibold text-slate-500">
                      حدد حالة تواجد مسؤول المنطقة أو التواصل معه لتوثيق إفادته ضمن التحقيق.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full max-w-full min-w-0">
                  {AREA_MANAGER_STATUS_OPTIONS.map((opt) => {
                    const active = areaManagerStatus === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          setAreaManagerStatus((prev) =>
                            prev === opt.value ? '' : opt.value
                          )
                        }
                        className={`w-full min-w-0 px-3 py-2 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
                          active
                            ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B] shadow-xs'
                            : 'bg-[#F4F6F4] text-[#3B443B] border-[#DCE3DC] hover:border-[#3B443B]/60'
                        }`}
                      >
                        {opt.labelAr}
                      </button>
                    );
                  })}
                </div>

                {(areaManagerStatus === 'present_on_site' ||
                  areaManagerStatus === 'contacted_by_phone') && (
                  <div className="w-full max-w-full min-w-0 rounded-xl border border-[#DCE3DC] bg-[#F4F6F4] p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="w-full max-w-full min-w-0">
                      <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                        اسم مسؤول المكان
                      </label>
                      <input
                        type="text"
                        value={areaManagerName}
                        onChange={(e) => setAreaManagerName(e.target.value)}
                        placeholder="الاسم الكامل لمسؤول المكان"
                        className="w-full max-w-full min-w-0 box-border rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                      />
                    </div>
                    <div className="w-full max-w-full min-w-0">
                      <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                        القسم / الصفة
                      </label>
                      <input
                        type="text"
                        value={areaManagerRoleDept}
                        onChange={(e) => setAreaManagerRoleDept(e.target.value)}
                        placeholder="مثال: مشرف المطعم / مشرف النظافة / الصيانة"
                        className="w-full max-w-full min-w-0 box-border rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                      />
                    </div>
                    <div className="w-full max-w-full min-w-0 sm:col-span-2">
                      <label className="block text-[11px] font-extrabold text-slate-700 mb-1">
                        إفادة مسؤول المكان
                      </label>
                      <textarea
                        rows={2}
                        value={areaManagerStatement}
                        onChange={(e) =>
                          setAreaManagerStatement(e.target.value)
                        }
                        placeholder="اكتب خلاصة إفادة وملاحظات مسؤول المكان حول الواقعة..."
                        className="w-full max-w-full min-w-0 box-border rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* SECTION 4: وصف الحادث والأدلة */}
          <section className="w-full max-w-full min-w-0 bg-white rounded-2xl border border-[#DCE3DC] overflow-hidden shadow-xs">
            <SectionHeader
              number="4"
              title="وصف الحادث والأدلة"
              icon={<FileSearch className="w-4 h-4 text-[#3B443B]" />}
            />
            <div className="p-4 sm:p-5 space-y-4">
              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                  وصف تفصيلي للحادث وكيفية وقوعه ومن كان متواجداً *
                </label>
                <textarea
                  rows={4}
                  value={detailedDescription}
                  onChange={(e) => setDetailedDescription(e.target.value)}
                  placeholder="اكتب تسلسل وقائع الحادث بدقة، كيفية وقوعه، والأشخاص أو الفرق المتواجدة في الموقع..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <YesNoToggle
                  label="مراقبة كاميرات (CCTV)"
                  value={cctvAvailable}
                  onChange={setCctvAvailable}
                />
                <YesNoToggle
                  label="صور فوتوغرافية للموقع"
                  value={sitePhotosAvailable}
                  onChange={setSitePhotosAvailable}
                />
                <YesNoToggle
                  label="وجود لوحات تحذيرية"
                  value={warningSignsPresent}
                  onChange={setWarningSignsPresent}
                />
              </div>

              {/* Compressed Photo Uploader (< 200 KB) */}
              <div className="rounded-xl border border-[#D4E0D9] bg-[#F4F6F4] p-3.5 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-extrabold text-[#3B443B] flex items-center gap-1.5">
                      <Camera className="w-4 h-4" />
                      <span>
                        إرفاق صور فوتوغرافية للموقع ({photos.length} / 4)
                      </span>
                    </p>
                    <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                      يتم ضغط الصور تلقائياً قبل الحفظ (الحد الأقصى 1024px وحجم
                      أقل من 200 كيلوبايت لكل صورة).
                    </p>
                  </div>
                  <label className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold cursor-pointer shrink-0">
                    <Camera className="w-4 h-4" />
                    <span>
                      {compressingPhotos ? 'جاري ضغط الصور...' : 'إضافة صور'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      disabled={compressingPhotos || photos.length >= 4}
                      onChange={(e) => void handlePhotoUpload(e)}
                      className="hidden"
                    />
                  </label>
                </div>

                {photos.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {photos.map((src, idx) => {
                      const sizeKb = Math.max(
                        1,
                        Math.round(estimateDataUrlByteSize(src) / 1024)
                      );
                      return (
                        <div
                          key={`upload-inv-photo-${idx}`}
                          className="relative rounded-xl overflow-hidden border border-[#DCE3DC] bg-white"
                        >
                          <img
                            src={src}
                            alt={`صورة ${idx + 1}`}
                            onClick={() => onPreviewPhoto(src)}
                            className="w-full h-24 object-cover cursor-pointer"
                          />
                          <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/65 text-white text-[10px] font-bold">
                            {sizeKb} KB
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setPhotos((prev) =>
                                prev.filter((_, i) => i !== idx)
                              )
                            }
                            className="absolute top-1.5 left-1.5 p-1 rounded-lg bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
                            aria-label="حذف الصورة"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                  أدلة أخرى (إن وجدت)
                </label>
                <input
                  type="text"
                  value={otherEvidence}
                  onChange={(e) => setOtherEvidence(e.target.value)}
                  placeholder="مثال: تقرير فني من الهندسة، سجل دخول الغرفة، تصريح عمل، تقرير إسعافي..."
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                />
              </div>
            </div>
          </section>

          {/* SECTION 5 & SECTION 6 */}
          <div className="w-full max-w-full min-w-0 grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* SECTION 5: تحليل الأسباب الجذرية */}
            <section className="w-full max-w-full min-w-0 bg-white rounded-2xl border border-[#DCE3DC] overflow-hidden shadow-xs">
              <SectionHeader
                number="5"
                title="تحليل الأسباب الجذرية"
                icon={<AlertTriangle className="w-4 h-4 text-[#3B443B]" />}
              />
              <div className="p-4 sm:p-5 space-y-4">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    السبب المباشر للحادث *
                  </label>
                  <textarea
                    rows={3}
                    value={directCause}
                    onChange={(e) => setDirectCause(e.target.value)}
                    placeholder="ما هو السبب المباشر الذي أدى إلى وقوع الحادث لحظياً؟"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    السبب الجذري للحادث *
                  </label>
                  <textarea
                    rows={3}
                    value={rootCause}
                    onChange={(e) => setRootCause(e.target.value)}
                    placeholder="ما هو السبب الجذري الأساسي (تنظيمي / فني / إجرائي) الذي سمح بحدوث السبب المباشر؟"
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                  />
                </div>
              </div>
            </section>

            {/* SECTION 6: الإجراءات التصحيحية والوقائية */}
            <section className="w-full max-w-full min-w-0 bg-white rounded-2xl border border-[#DCE3DC] overflow-hidden shadow-xs">
              <SectionHeader
                number="6"
                title="الإجراءات التصحيحية والوقائية"
                icon={<ClipboardCheck className="w-4 h-4 text-[#3B443B]" />}
              />
              <div className="p-4 sm:p-5 space-y-4">
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    الإجراء الفوري لتأمين الموقع *
                  </label>
                  <textarea
                    rows={3}
                    value={immediateAction}
                    onChange={(e) => setImmediateAction(e.target.value)}
                    placeholder="الإجراءات العاجلة التي تم تنفيذها فور وقوع الحادث لإزالة الخطر وتأمين الموقع..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-slate-700 mb-1.5">
                    الإجراء الوقائي لمنع تكراره مستقبلاً *
                  </label>
                  <textarea
                    rows={3}
                    value={preventiveAction}
                    onChange={(e) => setPreventiveAction(e.target.value)}
                    placeholder="التوصيات والإجراءات الوقائية طويلة المدى لمنع تكرار الحادث مستقبلاً..."
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-bold text-slate-900 focus:border-[#3B443B] focus:outline-none"
                  />
                </div>
              </div>
            </section>
          </div>

          {/* SECTION 7: الاعتماد والتوقيع */}
          <section className="w-full max-w-full min-w-0 bg-white rounded-2xl border-2 border-[#3B443B]/25 overflow-hidden shadow-xs">
            <div className="bg-[#3B443B] text-white px-4 py-3 flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-[#4ADE80] text-[#3B443B] text-xs font-black flex items-center justify-center shrink-0">
                7
              </span>
              <UserCheck className="w-4 h-4 text-[#4ADE80]" />
              <h2 className="text-sm font-black">الاعتماد والتوقيع الرسمي</h2>
            </div>
            <div className="p-4 sm:p-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl border border-[#DCE3DC] bg-[#F4F6F4] p-3 space-y-1">
                  <p className="text-[11px] font-black text-[#3B443B]">
                    معد التقرير (تلقائي)
                  </p>
                  <p className="text-sm font-extrabold text-slate-900">
                    {preparerName}
                  </p>
                  <p className="text-[11px] font-semibold text-slate-600">
                    {preparerRoleAr}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    التاريخ (مكة): {getMakkahTodayDateStr()} —{' '}
                    {getMakkahCurrentHHMM()}
                  </p>
                </div>

                <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-3 space-y-1">
                  <p className="text-[11px] font-black text-teal-900">
                    مسار مشرف الوردية
                  </p>
                  <p className="text-xs font-bold text-slate-700 leading-relaxed">
                    {isSafetyManager
                      ? 'تم الإعداد مباشرة بواسطة مدير السلامة.'
                      : 'عند الإرسال يتم تثبيت توقيع وتحقق مشرف الوردية ورفع التقرير مباشرة للاعتماد النهائي من مدير السلامة.'}
                  </p>
                </div>

                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 space-y-1.5">
                  <p className="text-[11px] font-black text-emerald-950">
                    اعتماد مدير السلامة (محمد العصيمي)
                  </p>
                  {isSafetyManager ? (
                    <label className="flex items-start gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={approveImmediatelyByManager}
                        onChange={(e) =>
                          setApproveImmediatelyByManager(e.target.checked)
                        }
                        className="w-4 h-4 mt-0.5 accent-[#3B443B]"
                      />
                      <span className="text-xs font-extrabold text-emerald-950 leading-snug">
                        اعتماد وختم التقرير نهائياً فور الإرسال (مختوم من
                        المدير)
                      </span>
                    </label>
                  ) : (
                    <p className="text-xs font-bold text-amber-800">
                      يُحال تلقائياً إلى قائمة الاعتماد النهائي لمدير السلامة
                      محمد العصيمي.
                    </p>
                  )}
                </div>
              </div>

              <SignaturePad
                lang={lang}
                label={
                  isSafetyManager
                    ? 'توقيع مدير السلامة (اختياري مع الختم الإلكتروني)'
                    : 'توقيع مشرف الوردية للتحقق الميداني'
                }
                value={signatureDataUrl}
                onChange={setSignatureDataUrl}
              />

              {formError && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs font-extrabold text-rose-800 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
                <p className="text-[11px] font-bold text-slate-500">
                  يُحفظ التقرير بعملية كتابة واحدة فقط في قاعدة البيانات عند
                  الضغط على زر الإرسال.
                </p>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setShowLivePreview((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#3B443B]/35 bg-white hover:bg-[#F4F6F4] text-[#3B443B] text-xs font-extrabold cursor-pointer"
                  >
                    <Eye className="w-4 h-4" />
                    <span>معاينة البطاقة</span>
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleSubmit()}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-black shadow-sm transition cursor-pointer disabled:opacity-60"
                  >
                    <Send className="w-4 h-4 text-[#4ADE80]" />
                    <span>
                      {submitting
                        ? editingReport
                          ? 'جاري حفظ وإعادة إرسال التقرير...'
                          : 'جاري إرسال تقرير التحقيق...'
                        : editingReport
                          ? isSafetyManager && approveImmediatelyByManager
                            ? `حفظ واعتماد التقرير نهائياً (${editingReport.id})`
                            : `حفظ وإعادة إرسال التقرير (${editingReport.id})`
                          : isSafetyManager && approveImmediatelyByManager
                            ? 'إرسال واعتماد تقرير التحقيق نهائياً'
                            : 'إرسال تقرير التحقيق'}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Live Preview Panel */}
          {showLivePreview && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-[#3B443B]">
                  معاينة البطاقة الرسمية المباشرة لتقرير التحقيق
                </h3>
                <button
                  type="button"
                  onClick={() => setShowLivePreview(false)}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  إغلاق المعاينة
                </button>
              </div>
              <OfficialIncidentInvestigationCard
                report={livePreviewReport}
                onPreviewPhoto={onPreviewPhoto}
              />
            </section>
          )}
        </div>
      )}

      {/* TAB 2: INVESTIGATION ARCHIVE (INV-) — Unified ReportsArchiveView Design */}
      {activeTab === 'archive' && (
        <div className="space-y-4">
          {/* Status Filter Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            {(
              [
                {
                  key: 'all',
                  label: 'كل تقارير التحقيق',
                  count: investigationReports.length,
                },
                {
                  key: 'returned',
                  label: 'معاد للتصحيح',
                  count: returnedCount,
                },
                {
                  key: 'pending_manager',
                  label: 'بانتظار اعتماد مدير السلامة',
                  count: pendingManagerCount,
                },
                {
                  key: 'approved',
                  label: 'معتمد نهائياً',
                  count: approvedCount,
                },
              ] as const
            ).map((tab) => {
              const active = filterStatus === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setFilterStatus(tab.key)}
                  className={`rounded-xl px-3.5 py-2.5 border text-start transition cursor-pointer flex items-center justify-between gap-2 ${
                    active
                      ? 'bg-[#3B443B] text-white border-[#3B443B] shadow-xs'
                      : 'bg-white text-[#3B443B] border-[#DCE3DC] hover:border-[#3B443B]'
                  }`}
                >
                  <span className="text-xs font-extrabold truncate">
                    {tab.label}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-md font-mono-tabular text-[11px] font-black shrink-0 ${
                      active
                        ? 'bg-[#4ADE80] text-[#1A241A]'
                        : 'bg-[#F4F6F4] text-[#3B443B]'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Search & Category Filter Row */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <h3 className="text-sm sm:text-base font-extrabold text-[#3B443B] flex items-center gap-2">
              <span>سجل تقارير التحقيق الرسمية</span>
              <span className="font-mono-tabular text-xs font-bold text-[#5A655A]">
                ({filteredArchiveReports.length})
              </span>
            </h3>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 sm:flex-initial">
                <Search className="w-4 h-4 text-[#5A655A] absolute top-1/2 -translate-y-1/2 start-3" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="بحث برقم INV- أو الموقع أو اسم المصاب..."
                  className="w-full sm:w-64 ps-9 pe-3 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-semibold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                />
              </div>

              <select
                value={filterCategory}
                onChange={(e) =>
                  setFilterCategory(
                    e.target.value as 'all' | IncidentInvestigationCategory
                  )
                }
                className="px-3 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-bold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
              >
                <option value="all">جميع الحالات</option>
                <option value="guest">نزيل</option>
                <option value="staff">موظف</option>
                <option value="visitor">زائر</option>
                <option value="property_damage">تلفيات منشأة</option>
              </select>
            </div>
          </div>

          {filteredArchiveReports.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#DCE3DC] p-10 text-center space-y-3">
              <FileSearch className="w-10 h-10 text-[#9AA89B] mx-auto" />
              <p className="text-sm font-extrabold text-[#3B443B]">
                لا توجد تقارير تحقيق مطابقة حالياً
              </p>
              <p className="text-xs font-semibold text-[#5A655A]">
                يمكنك إنشاء تقرير تحقيق رسمي جديد من تبويب «إنشاء تقرير تحقيق».
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Executive Table (Matching ReportsArchiveView) */}
              <div className="hidden lg:block bg-white rounded-2xl border border-[#DCE3DC] overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#3B443B] text-white">
                        <th className="px-3.5 py-3 text-start font-extrabold whitespace-nowrap">
                          المرجع والتاريخ
                        </th>
                        <th className="px-3.5 py-3 text-start font-extrabold">
                          تقرير التحقيق والموقع
                        </th>
                        <th className="px-3.5 py-3 text-start font-extrabold">
                          التصنيف والقسم المسؤول
                        </th>
                        <th className="px-3.5 py-3 text-start font-extrabold">
                          المُعد
                        </th>
                        <th className="px-3.5 py-3 text-start font-extrabold whitespace-nowrap">
                          حالة الاعتماد
                        </th>
                        <th className="px-3.5 py-3 text-center font-extrabold whitespace-nowrap">
                          الإجراءات
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E8EEE9]">
                      {filteredArchiveReports.map((rep, idx) => {
                        const inv = rep.investigationData;
                        const isApproved =
                          rep.status === 'approved' ||
                          Boolean(rep.managerApprovedAt);
                        const isReturned =
                          !isApproved && isIncidentInvestigationReturned(rep);
                        const canEdit = canEditReturnedReport(rep);
                        return (
                          <tr
                            key={rep.id}
                            className={`hover:bg-[#F4F8F4] transition ${
                              idx % 2 === 1 ? 'bg-[#FAFCFA]' : 'bg-white'
                            }`}
                          >
                            <td className="px-3.5 py-3 align-top whitespace-nowrap">
                              <p className="font-mono-tabular font-extrabold text-[#3B443B]">
                                {rep.id}
                              </p>
                              <p className="font-mono-tabular text-[11px] font-semibold text-[#5A655A] mt-0.5">
                                {inv?.incidentDate ||
                                  formatMakkahTimestamp(rep.createdAt, false)}
                              </p>
                            </td>
                            <td className="px-3.5 py-3 align-top">
                              <p className="font-extrabold text-[#1E251E] text-[13px] leading-snug">
                                {rep.title}
                              </p>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                {inv?.incidentType && (
                                  <span className="inline-flex px-2 py-0.5 rounded-md bg-[#F4F6F4] border border-[#D8DFD8] text-[#3B443B] text-[10px] font-extrabold">
                                    {inv.incidentType}
                                  </span>
                                )}
                                {inv?.linkedMedicalCaseId && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEFBF2] border border-[#86EFAC] text-[#166534] font-mono-tabular text-[10px] font-extrabold">
                                    <Stethoscope className="w-3 h-3" />
                                    <span>{inv.linkedMedicalCaseId}</span>
                                  </span>
                                )}
                              </div>
                              {inv?.injuredFullName && (
                                <p className="text-[11px] font-semibold text-[#5A655A] mt-0.5">
                                  المصاب: {inv.injuredFullName}
                                </p>
                              )}
                              {isReturned && (
                                <div className="mt-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-900 leading-snug">
                                  <span className="font-black text-rose-800">
                                    ملاحظة مدير السلامة:{' '}
                                  </span>
                                  {rep.managerNotes?.trim() ||
                                    'أُعيد للتصحيح واستكمال الملاحظات.'}
                                </div>
                              )}
                            </td>
                            <td className="px-3.5 py-3 align-top">
                              {inv && (
                                <span
                                  className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-extrabold ${getIncidentCategoryBadgeStyle(
                                    inv.incidentCategory
                                  )}`}
                                >
                                  {getIncidentCategoryLabelAr(
                                    inv.incidentCategory
                                  )}
                                </span>
                              )}
                              <p className="text-[11px] font-semibold text-[#5A655A] mt-1">
                                {inv?.responsibleDepartment || '—'}
                              </p>
                            </td>
                            <td className="px-3.5 py-3 align-top font-bold text-[#3B443B]">
                              {inv?.preparerName || rep.createdByName}
                            </td>
                            <td className="px-3.5 py-3 align-top whitespace-nowrap">
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-extrabold ${
                                  isApproved
                                    ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]'
                                    : isReturned
                                      ? 'bg-rose-50 text-rose-800 border-rose-300'
                                      : 'bg-[#EEFBF2] text-[#166534] border-[#86EFAC]'
                                }`}
                              >
                                {isApproved ? (
                                  <>
                                    <ShieldCheck className="w-3.5 h-3.5" />
                                    <span>معتمد نهائياً</span>
                                  </>
                                ) : isReturned ? (
                                  <>
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>معاد للتصحيح</span>
                                  </>
                                ) : (
                                  <>
                                    <Clock className="w-3.5 h-3.5" />
                                    <span>بانتظار اعتماد المدير</span>
                                  </>
                                )}
                              </span>
                            </td>
                            <td className="px-3.5 py-3 align-top text-center whitespace-nowrap">
                              <div className="inline-flex flex-wrap items-center justify-center gap-1.5">
                                {canEdit && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleStartEditReturnedReport(rep)
                                    }
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-[11px] font-extrabold cursor-pointer"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                    <span>تعديل وإعادة إرسال</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setSelectedArchiveReport(rep)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D8DFD8] bg-white hover:bg-[#F4F6F4] text-[#3B443B] text-[11px] font-extrabold cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  <span>معاينة</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setShareReport(rep)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-[11px] font-extrabold cursor-pointer"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  <span>واتساب</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setShareReport(rep)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-[11px] font-extrabold cursor-pointer"
                                >
                                  <MessageCircle className="w-3.5 h-3.5" />
                                  <span>واتساب</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={exportingPngId === rep.id}
                                  onClick={() => void handleDownloadPng(rep)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#3B443B] hover:bg-[#2E362E] text-white text-[11px] font-extrabold cursor-pointer disabled:opacity-60"
                                >
                                  <Download className="w-3.5 h-3.5 text-[#4ADE80]" />
                                  <span>
                                    {exportingPngId === rep.id ? '...' : 'PNG'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onPrintReport(rep.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D8DFD8] bg-white hover:bg-[#F4F6F4] text-[#3B443B] text-[11px] font-extrabold cursor-pointer"
                                >
                                  <Printer className="w-3.5 h-3.5" />
                                  <span>A4</span>
                                </button>
                                {isSafetyManager &&
                                  !isApproved &&
                                  !isReturned &&
                                  onManagerApproveReport && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onManagerApproveReport(
                                          rep.id,
                                          'تم مراجعة واعتماد تقرير التحقيق في الحادث نهائياً من مدير السلامة.',
                                          ''
                                        )
                                      }
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-[11px] font-extrabold cursor-pointer"
                                    >
                                      <ShieldCheck className="w-3.5 h-3.5" />
                                      <span>اعتماد</span>
                                    </button>
                                  )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile Archive Cards */}
              <div className="grid grid-cols-1 gap-3 lg:hidden">
                {filteredArchiveReports.map((rep) => {
                  const inv = rep.investigationData;
                  const isApproved =
                    rep.status === 'approved' || Boolean(rep.managerApprovedAt);
                  const isReturned =
                    !isApproved && isIncidentInvestigationReturned(rep);
                  const canEdit = canEditReturnedReport(rep);
                  return (
                    <div
                      key={rep.id}
                      className="bg-white rounded-2xl border border-[#DCE3DC] p-4 space-y-3"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-2.5 py-0.5 rounded-lg bg-[#3B443B] text-[#4ADE80] font-mono-tabular text-xs font-black">
                            {rep.id}
                          </span>
                          {inv && (
                            <span
                              className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-extrabold ${getIncidentCategoryBadgeStyle(
                                inv.incidentCategory
                              )}`}
                            >
                              {getIncidentCategoryLabelAr(inv.incidentCategory)}
                            </span>
                          )}
                          {inv?.incidentType && (
                            <span className="px-2 py-0.5 rounded-lg bg-[#F4F6F4] border border-[#D8DFD8] text-[#3B443B] text-[11px] font-extrabold">
                              {inv.incidentType}
                            </span>
                          )}
                          {inv?.linkedMedicalCaseId && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#EEFBF2] border border-[#86EFAC] text-[#166534] font-mono-tabular text-[11px] font-extrabold">
                              <Stethoscope className="w-3 h-3" />
                              <span>{inv.linkedMedicalCaseId}</span>
                            </span>
                          )}
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border text-[11px] font-extrabold ${
                              isApproved
                                ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]'
                                : isReturned
                                  ? 'bg-rose-50 text-rose-800 border-rose-300'
                                  : 'bg-[#EEFBF2] text-[#166534] border-[#86EFAC]'
                            }`}
                          >
                            {isApproved ? (
                              <>
                                <ShieldCheck className="w-3.5 h-3.5" />
                                <span>معتمد نهائياً</span>
                              </>
                            ) : isReturned ? (
                              <>
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>معاد للتصحيح</span>
                              </>
                            ) : (
                              <>
                                <Clock className="w-3.5 h-3.5" />
                                <span>بانتظار مدير السلامة</span>
                              </>
                            )}
                          </span>
                        </div>

                        <h3 className="text-sm font-extrabold text-[#1E251E]">
                          {rep.title}
                        </h3>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-semibold text-[#5A655A]">
                          <span>
                            التاريخ:{' '}
                            {inv?.incidentDate ||
                              formatMakkahTimestamp(rep.createdAt, false)}{' '}
                            {inv?.incidentTime ? `(${inv.incidentTime})` : ''}
                          </span>
                          <span>
                            القسم: {inv?.responsibleDepartment || '—'}
                          </span>
                          <span>
                            المُعد: {inv?.preparerName || rep.createdByName}
                          </span>
                        </div>

                        {isReturned && (
                          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-900 leading-relaxed">
                            <span className="font-black text-rose-800">
                              ملاحظة مدير السلامة:{' '}
                            </span>
                            {rep.managerNotes?.trim() ||
                              'أُعيد تقرير التحقيق من مدير السلامة للتصحيح واستكمال الملاحظات.'}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#EEF2EE]">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => handleStartEditReturnedReport(rep)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-extrabold cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>تعديل وإعادة إرسال</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setSelectedArchiveReport(rep)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] hover:bg-[#EEF2EE] text-[#3B443B] text-xs font-extrabold cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>معاينة</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShareReport(rep)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-extrabold cursor-pointer"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>واتساب / بطاقة</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShareReport(rep)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-extrabold cursor-pointer"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>واتساب / بطاقة</span>
                        </button>
                        <button
                          type="button"
                          disabled={exportingPngId === rep.id}
                          onClick={() => void handleDownloadPng(rep)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                        >
                          <Download className="w-3.5 h-3.5 text-[#4ADE80]" />
                          <span>PNG</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onPrintReport(rep.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D8DFD8] bg-white text-[#3B443B] text-xs font-extrabold cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>طباعة A4</span>
                        </button>
                        {isSafetyManager &&
                          !isApproved &&
                          !isReturned &&
                          onManagerApproveReport && (
                            <button
                              type="button"
                              onClick={() =>
                                onManagerApproveReport(
                                  rep.id,
                                  'تم مراجعة واعتماد تقرير التحقيق في الحادث نهائياً من مدير السلامة.',
                                  ''
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-xs font-extrabold cursor-pointer"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>اعتماد نهائي</span>
                            </button>
                          )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Archive Preview Modal */}
      {activeModalReport && (
        <div
          dir="rtl"
          className="no-print fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
        >
          <div className="bg-white rounded-2xl border border-[#DCE3DC] shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 bg-[#3B443B] text-white border-b-2 border-[#4ADE80]">
              <span className="text-xs font-black">
                معاينة تقرير التحقيق الرسمي ({activeModalReport.id})
              </span>
              <button
                type="button"
                onClick={() => setSelectedArchiveReport(null)}
                className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto bg-[#F4F6F4]">
              <OfficialIncidentInvestigationCard
                report={activeModalReport}
                onPreviewPhoto={onPreviewPhoto}
              />
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2">
              <div>
                {canEditReturnedReport(activeModalReport) && (
                  <button
                    type="button"
                    onClick={() =>
                      handleStartEditReturnedReport(activeModalReport)
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-black cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                    <span>تعديل وإعادة إرسال</span>
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedArchiveReport(null)}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  إغلاق
                </button>
                <button
                  type="button"
                  onClick={() => setShareReport(activeModalReport)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-extrabold cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>مشاركة بطاقة التقرير</span>
                </button>
                <button
                  type="button"
                  disabled={exportingPngId === activeModalReport.id}
                  onClick={() => void handleDownloadPng(activeModalReport)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-4 h-4" />
                  <span>تصدير كصورة (PNG)</span>
                </button>
                <button
                  type="button"
                  onClick={() => onPrintReport(activeModalReport.id)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#5CE68C] text-[#3B443B] text-xs font-black cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>طباعة A4</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {shareReport && (
        <UnifiedPngShareModal
          open={Boolean(shareReport)}
          lang={lang}
          refId={shareReport.id}
          titleAr="مشاركة تقرير التحقيق في الحادث عبر واتساب"
          titleEn="Share Incident Investigation Report"
          filenamePrefix="pullman-hse-investigation"
          initialText={buildUnifiedReportWhatsAppText(shareReport, 'ar')}
          generateCardBlob={async () => {
            const blob = await renderIncidentInvestigationCardBlob(shareReport);
            if (!blob) throw new Error('Failed to generate investigation card');
            return blob;
          }}
          onDownloadHtml={() => downloadReportAsHtml(shareReport, lang)}
          onClose={() => setShareReport(null)}
        />
      )}
    </div>
  );
}

function SectionHeader({
  number,
  title,
  icon,
}: {
  number: string;
  title: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="bg-[#F4F6F4] px-4 py-3 border-b border-[#DCE3DC] flex items-center gap-2">
      <span className="w-6 h-6 rounded-lg bg-[#3B443B] text-[#4ADE80] text-xs font-black flex items-center justify-center shrink-0">
        {number}
      </span>
      {icon}
      <h2 className="text-sm font-extrabold text-[#3B443B]">{title}</h2>
    </div>
  );
}

function YesNoToggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <div className="rounded-xl border border-[#DCE3DC] bg-[#F4F6F4] p-3 space-y-2">
      <p className="text-xs font-extrabold text-[#3B443B]">{label}</p>
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => onChange(true)}
          className={`py-1.5 rounded-xl border text-xs font-extrabold cursor-pointer transition ${
            value
              ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]'
              : 'bg-white text-[#5A655A] border-[#D8DFD8] hover:border-[#3B443B]'
          }`}
        >
          نعم
        </button>
        <button
          type="button"
          onClick={() => onChange(false)}
          className={`py-1.5 rounded-xl border text-xs font-extrabold cursor-pointer transition ${
            !value
              ? 'bg-[#3B443B] text-white border-[#3B443B]'
              : 'bg-white text-[#5A655A] border-[#D8DFD8] hover:border-[#3B443B]'
          }`}
        >
          لا
        </button>
      </div>
    </div>
  );
}
