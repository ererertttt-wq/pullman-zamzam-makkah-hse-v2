import {
  Activity,
  Ambulance,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  HeartPulse,
  Lock,
  MessageCircle,
  Pencil,
  PenTool,
  Plus,
  Printer,
  Send,
  ShieldCheck,
  Stethoscope,
  Trash2,
  X,
} from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { MedicalCaseWhatsAppModal } from '../components/MedicalCaseWhatsAppModal';
import { MonthScopeToggle } from '../components/MonthScopeToggle';
import {
  OfficialPullmanReportCard,
  buildMedicalCaseOfficialCard,
} from '../components/OfficialPullmanReportCard';
import { SignaturePad } from '../components/SignaturePad';
import { SuperAdminRecordActions } from '../components/SuperAdminRecordActions';
import {
  PullmanLogTablePrintPortal,
  type PrintLogRow,
} from '../components/PullmanLogTablePrintPortal';
import { generateMedicalCaseCardBlob } from '../utils/medicalCaseCard';
import {
  CURRENT_MEDICAL_CASE_SCHEMA_VERSION,
  getDefaultMedicalCaseTypesConfig,
  sanitizeMedicalCaseTypesConfig,
} from '../utils/medicalCaseTypesConfig';
import { triggerBlobDownload } from '../utils/reportExport';
import type {
  CustomMedicalCaseCategory,
  CustomMedicalCaseCondition,
  Language,
  MedicalActionType,
  MedicalCase,
  MedicalCaseTypesConfig,
  MedicalHealthStatusKey,
  MedicalHospitalKey,
  MedicalPatientGender,
  MedicalPatientType,
  MedicalReportingDepartmentKey,
  MedicalReportingSourceKey,
  SeverityLevel,
  UserAccount,
} from '../types';
import { getMakkahCurrentHHMM, getOperationalShiftDate } from '../utils/makkahTime';
import {
  getCurrentRiyadhMonthKey,
  matchesMedicalCaseMonthScope,
  type MonthScopeMode,
} from '../utils/monthScope';
import {
  buildAutoArabicMedicalDetails,
  getDutyManagerConfirmationLabel,
  getHospitalLabel,
  getMedicalActionLabel,
  getMedicalCaseTypeLabel,
  getMedicalHealthStatusLabel,
  getMedicalReportingSourceLabel,
  getPatientGenderLabel,
  getPatientTypeLabel,
  getPriorityLabelOfficial,
  MEDICAL_HEALTH_STATUS_OPTIONS,
  MEDICAL_INJURY_BODY_SITE_OPTIONS,
  MEDICAL_INJURY_BODY_SITE_OTHER_VALUE,
  MEDICAL_REPORTING_DEPARTMENT_OPTIONS,
  MEDICAL_REPORTING_SOURCE_OPTIONS,
} from '../utils/whatsappTemplates';

interface MedicalCasesViewProps {
  lang: Language;
  currentUser: UserAccount;
  floors: string[];
  medicalCases: MedicalCase[];
  onCreateMedicalCase: (mc: MedicalCase) => Promise<MedicalCase> | MedicalCase | void;
  onSignMedicalCase: (
    caseId: string,
    dutyManagerName: string,
    signatureDataUrl: string,
    dutyManagerConfirmed: boolean,
    extraSignatures?: {
      employeeSignature?: string;
      employeeSignedByName?: string;
      employeeSignedById?: string;
      supervisorSignature?: string;
      supervisorSignedByName?: string;
      supervisorSignedById?: string;
    }
  ) => void;
  onPrintMedicalCase: (mc: MedicalCase) => void;
  onPreviewPhoto: (src: string) => void;
  onToast?: (msg: string, variant: 'success' | 'info' | 'warning') => void;
  canManageRecords?: boolean;
  onAdminEditMedicalCase?: (mc: MedicalCase) => void;
  onAdminDeleteMedicalCase?: (mc: MedicalCase) => void;
  highlightedCaseId?: string | null;
  onConsumeHighlightedCase?: () => void;
  medicalCaseTypesConfig?: MedicalCaseTypesConfig;
  onSaveMedicalCaseTypesConfig?: (
    config: MedicalCaseTypesConfig
  ) => Promise<boolean> | boolean;
}

const FIRST_AID_SUB_OPTIONS: Array<{ id: string; ar: string }> = [
  {
    id: 'vitals',
    ar: 'قياس العلامات الحيوية (ضغط / سكر / أكسجين)',
  },
  {
    id: 'wound',
    ar: 'تضميد جروح وإيقاف نزيف',
  },
  {
    id: 'faint',
    ar: 'إسعاف حالة إغماء أو إجهاد حراري',
  },
  {
    id: 'burns',
    ar: 'تبريد وعلاج حروق بسيطة',
  },
  {
    id: 'fracture',
    ar: 'تثبيت كسور أو التواءات',
  },
  {
    id: 'cpr_aed',
    ar: 'إنعاش قلبي رئوي / استخدام جهاز الصدمات الآلي',
  },
  {
    id: 'other',
    ar: 'أخرى',
  },
];

const MEDICAL_SERVICE_SUB_OPTIONS: Array<{ id: string; ar: string }> = [
  {
    id: 'wheelchair',
    ar: 'توفير كرسي متحرك / عربة نقل',
  },
  {
    id: 'glucometer',
    ar: 'توفير جهاز قياس السكر',
  },
  {
    id: 'bp_monitor',
    ar: 'توفير جهاز قياس الضغط',
  },
  {
    id: 'bandages',
    ar: 'توفير لصقات جروح / مستلزمات بسيطة',
  },
  {
    id: 'other',
    ar: 'أخرى',
  },
];

const HOSPITAL_OPTIONS: Array<{ value: MedicalHospitalKey; ar: string }> = [
  { value: 'hospital_ajyad', ar: 'مستشفى أجياد للطوارئ' },
  { value: 'hospital_jiwar', ar: 'مستشفى جوار' },
  { value: 'hospital_king_faisal', ar: 'مستشفى الملك فيصل' },
  { value: 'hospital_al_noor', ar: 'مستشفى النور التخصصي' },
  { value: 'hospital_al_bait', ar: 'مستشفى البيت الطبي' },
  { value: 'hospital_other', ar: 'مستشفى آخر' },
];

const COMMON_NATIONALITIES: string[] = [
  'سعودي',
  'تركي',
  'مصري',
  'إندونيسي',
  'باكستاني',
  'هندي',
  'ماليزي',
  'جزائري',
  'مغربي',
];

export function MedicalCasesView({
  currentUser,
  floors,
  medicalCases,
  onCreateMedicalCase,
  onSignMedicalCase,
  onPrintMedicalCase,
  onPreviewPhoto,
  onToast,
  canManageRecords = false,
  onAdminEditMedicalCase,
  onAdminDeleteMedicalCase,
  highlightedCaseId = null,
  onConsumeHighlightedCase,
  medicalCaseTypesConfig,
  onSaveMedicalCaseTypesConfig,
}: MedicalCasesViewProps) {
  // Inline editing on the form stays disabled; Support (0000) manages options centrally from the Support panel.
  const isSupportUser = false;
  void onSaveMedicalCaseTypesConfig;
  const activeMedicalConfig = useMemo<MedicalCaseTypesConfig>(
    () =>
      medicalCaseTypesConfig
        ? sanitizeMedicalCaseTypesConfig(medicalCaseTypesConfig)
        : getDefaultMedicalCaseTypesConfig(),
    [medicalCaseTypesConfig]
  );
  const medicalCategories = activeMedicalConfig.categories;

  const [date, setDate] = useState(() => getOperationalShiftDate());
  const [time, setTime] = useState(() => getMakkahCurrentHHMM());
  const [reportingSource, setReportingSource] = useState<
    MedicalReportingSourceKey | ''
  >('');
  const [reportingDepartment, setReportingDepartment] = useState<
    MedicalReportingDepartmentKey | ''
  >('');
  const [reportingSourceOther, setReportingSourceOther] = useState('');
  const [patientName, setPatientName] = useState('');
  const [patientType, setPatientType] = useState<MedicalPatientType>('guest');
  const [patientGender, setPatientGender] = useState<MedicalPatientGender | ''>(
    ''
  );
  const [injuryBodySiteOption, setInjuryBodySiteOption] = useState('');
  const [injuryBodySiteOther, setInjuryBodySiteOther] = useState('');
  const [patientAge, setPatientAge] = useState('');
  const [patientNationality, setPatientNationality] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const [selectedConditionId, setSelectedConditionId] = useState<string>('');
  const [medicalCaseTypeOther, setMedicalCaseTypeOther] = useState('');
  const [isPrintingLog, setIsPrintingLog] = useState(false);

  // Support-only (0000) inline CRUD state for Medical Case Categories & Specific Conditions
  const [savingMedicalTypes, setSavingMedicalTypes] = useState(false);
  const [addingCategoryOpen, setAddingCategoryOpen] = useState(false);
  const [newCategoryLabel, setNewCategoryLabel] = useState('');
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [editingCategoryLabel, setEditingCategoryLabel] = useState('');
  const [addingConditionOpen, setAddingConditionOpen] = useState(false);
  const [newConditionLabel, setNewConditionLabel] = useState('');
  const [editingConditionId, setEditingConditionId] = useState<string | null>(
    null
  );
  const [editingConditionLabel, setEditingConditionLabel] = useState('');

  const [floor, setFloor] = useState(floors[0] || '01');
  const [roomOrLocation, setRoomOrLocation] = useState('');
  const [caseClassification, setCaseClassification] = useState<SeverityLevel>('medium');
  const [actionTaken, setActionTaken] = useState<MedicalActionType>('first_aid');
  const [selectedSubActions, setSelectedSubActions] = useState<string[]>([]);
  const [hasOtherSubAction, setHasOtherSubAction] = useState(false);
  const [otherSubActionNote, setOtherSubActionNote] = useState('');
  const [healthStatusAssessment, setHealthStatusAssessment] = useState<
    MedicalHealthStatusKey | ''
  >('');
  const [transferDestination, setTransferDestination] =
    useState<MedicalHospitalKey>('hospital_ajyad');
  const [otherHospitalName, setOtherHospitalName] = useState('');
  const [redCrescentNotified, setRedCrescentNotified] = useState(false);
  const [dutyManagerName, setDutyManagerName] = useState('');
  const [dutyManagerConfirmed, setDutyManagerConfirmed] = useState(false);
  const [dutyManagerSignature, setDutyManagerSignature] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [filterAction, setFilterAction] = useState<'all' | MedicalActionType>('all');

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [viewingCase, setViewingCase] = useState<MedicalCase | null>(null);
  const [signingCase, setSigningCase] = useState<MedicalCase | null>(null);
  const [modalSupervisorAck, setModalSupervisorAck] = useState(false);
  const [modalDutyName, setModalDutyName] = useState('');
  const [modalDutyConfirmed, setModalDutyConfirmed] = useState(false);
  const [modalDutySignature, setModalDutySignature] = useState('');
  const [sharingCase, setSharingCase] = useState<MedicalCase | null>(null);
  const dateInputRef = useRef<HTMLInputElement | null>(null);
  const timeInputRef = useRef<HTMLInputElement | null>(null);

  const selectedCategory = useMemo<CustomMedicalCaseCategory | undefined>(
    () => medicalCategories.find((c) => c.id === selectedCategoryId),
    [medicalCategories, selectedCategoryId]
  );

  const selectedCondition = useMemo<CustomMedicalCaseCondition | undefined>(
    () =>
      selectedCategory?.conditions.find((c) => c.id === selectedConditionId),
    [selectedCategory, selectedConditionId]
  );

  const persistMedicalCaseTypesConfig = async (
    nextCategories: CustomMedicalCaseCategory[]
  ) => {
    if (!isSupportUser || !onSaveMedicalCaseTypesConfig) return false;
    setSavingMedicalTypes(true);
    try {
      const ok = await onSaveMedicalCaseTypesConfig({
        ...activeMedicalConfig,
        schemaVersion: CURRENT_MEDICAL_CASE_SCHEMA_VERSION,
        categories: nextCategories,
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser.id,
      });
      return Boolean(ok);
    } finally {
      setSavingMedicalTypes(false);
    }
  };

  const handleAddCategory = async () => {
    if (!isSupportUser) return;
    const clean = newCategoryLabel.trim();
    if (!clean) return;
    const newId = `cat-custom-${Date.now()}`;
    const nextCategories: CustomMedicalCaseCategory[] = [
      ...medicalCategories,
      { id: newId, labelAr: clean, conditions: [] },
    ];
    const ok = await persistMedicalCaseTypesConfig(nextCategories);
    if (ok) {
      setNewCategoryLabel('');
      setAddingCategoryOpen(false);
      setSelectedCategoryId(newId);
      setSelectedConditionId('');
    }
  };

  const handleSaveEditCategory = async () => {
    if (!isSupportUser || !editingCategoryId) return;
    const clean = editingCategoryLabel.trim();
    if (!clean) return;
    const nextCategories = medicalCategories.map((cat) =>
      cat.id === editingCategoryId ? { ...cat, labelAr: clean } : cat
    );
    const ok = await persistMedicalCaseTypesConfig(nextCategories);
    if (ok) {
      setEditingCategoryId(null);
      setEditingCategoryLabel('');
    }
  };

  const handleDeleteCategory = async (catId: string) => {
    if (!isSupportUser) return;
    if (medicalCategories.length <= 1) {
      onToast?.('يجب الإبقاء على تصنيف واحد على الأقل.', 'warning');
      return;
    }
    const nextCategories = medicalCategories.filter((cat) => cat.id !== catId);
    const ok = await persistMedicalCaseTypesConfig(nextCategories);
    if (ok && selectedCategoryId === catId) {
      setSelectedCategoryId('');
      setSelectedConditionId('');
      setMedicalCaseTypeOther('');
    }
  };

  const handleAddCondition = async () => {
    if (!isSupportUser || !selectedCategory) return;
    const clean = newConditionLabel.trim();
    if (!clean) return;
    const newId = `cond-custom-${Date.now()}`;
    const nextCategories = medicalCategories.map((cat) =>
      cat.id === selectedCategory.id
        ? {
            ...cat,
            conditions: [
              ...cat.conditions,
              { id: newId, labelAr: clean, legacyKey: 'other' as const },
            ],
          }
        : cat
    );
    const ok = await persistMedicalCaseTypesConfig(nextCategories);
    if (ok) {
      setNewConditionLabel('');
      setAddingConditionOpen(false);
      setSelectedConditionId(newId);
      setMedicalCaseTypeOther('');
    }
  };

  const handleSaveEditCondition = async () => {
    if (!isSupportUser || !selectedCategory || !editingConditionId) return;
    const clean = editingConditionLabel.trim();
    if (!clean) return;
    const nextCategories = medicalCategories.map((cat) =>
      cat.id === selectedCategory.id
        ? {
            ...cat,
            conditions: cat.conditions.map((cond) =>
              cond.id === editingConditionId
                ? { ...cond, labelAr: clean }
                : cond
            ),
          }
        : cat
    );
    const ok = await persistMedicalCaseTypesConfig(nextCategories);
    if (ok) {
      setEditingConditionId(null);
      setEditingConditionLabel('');
    }
  };

  const handleDeleteCondition = async (condId: string) => {
    if (!isSupportUser || !selectedCategory) return;
    const nextCategories = medicalCategories.map((cat) =>
      cat.id === selectedCategory.id
        ? {
            ...cat,
            conditions: cat.conditions.filter((cond) => cond.id !== condId),
          }
        : cat
    );
    const ok = await persistMedicalCaseTypesConfig(nextCategories);
    if (ok && selectedConditionId === condId) {
      setSelectedConditionId('');
      setMedicalCaseTypeOther('');
    }
  };

  useEffect(() => {
    if (!highlightedCaseId) return;
    const match = medicalCases.find((c) => c.id === highlightedCaseId);
    if (match) {
      setViewingCase(match);
      onConsumeHighlightedCase?.();
    }
  }, [highlightedCaseId, medicalCases, onConsumeHighlightedCase]);

  const [monthScope, setMonthScope] = useState<MonthScopeMode>('current_month');
  const currentRiyadhMonth = getCurrentRiyadhMonthKey();

  const currentMonthCasesCount = useMemo(
    () =>
      medicalCases.filter((c) =>
        matchesMedicalCaseMonthScope(c, 'current_month', currentRiyadhMonth)
      ).length,
    [medicalCases, currentRiyadhMonth]
  );

  const monthScopedCases = useMemo(
    () =>
      medicalCases.filter((c) =>
        matchesMedicalCaseMonthScope(c, monthScope, currentRiyadhMonth)
      ),
    [medicalCases, monthScope, currentRiyadhMonth]
  );

  const stats = useMemo(() => {
    const total = monthScopedCases.length;
    const transfers = monthScopedCases.filter((c) => c.actionTaken === 'transfer').length;
    const firstAid = monthScopedCases.filter((c) => c.actionTaken === 'first_aid').length;
    const medicalService = monthScopedCases.filter(
      (c) => c.actionTaken === 'medical_service'
    ).length;
    return { total, transfers, firstAid, medicalService };
  }, [monthScopedCases]);

  const filteredCases = useMemo(() => {
    if (filterAction === 'all') return monthScopedCases;
    return monthScopedCases.filter((c) => c.actionTaken === filterAction);
  }, [monthScopedCases, filterAction]);

  const activeSubOptions =
    actionTaken === 'first_aid'
      ? FIRST_AID_SUB_OPTIONS
      : actionTaken === 'medical_service'
        ? MEDICAL_SERVICE_SUB_OPTIONS
        : [];

  const resolvedMedicalCaseType = selectedCondition
    ? selectedCondition.legacyKey || 'other'
    : '';
  const resolvedMedicalCaseLabel = selectedCondition
    ? selectedCondition.requiresOtherNote
      ? medicalCaseTypeOther.trim() || selectedCondition.labelAr
      : selectedCondition.labelAr
    : '';

  const resolvedInjuryBodySite =
    injuryBodySiteOption === MEDICAL_INJURY_BODY_SITE_OTHER_VALUE
      ? injuryBodySiteOther.trim()
      : injuryBodySiteOption.trim();

  const autoGeneratedDetails = useMemo(
    () =>
      buildAutoArabicMedicalDetails({
        reportingSource: reportingSource || undefined,
        reportingDepartment:
          reportingSource === 'hotel_department'
            ? reportingDepartment || undefined
            : undefined,
        reportingSourceOther:
          reportingSource === 'other' ||
          (reportingSource === 'hotel_department' &&
            reportingDepartment === 'other')
            ? reportingSourceOther.trim() || undefined
            : undefined,
        medicalCaseCategory: selectedCategory?.labelAr || undefined,
        medicalCaseLabel: resolvedMedicalCaseLabel || undefined,
        medicalCaseType: resolvedMedicalCaseType,
        medicalCaseTypeOther: selectedCondition?.requiresOtherNote
          ? medicalCaseTypeOther
          : resolvedMedicalCaseType === 'other'
            ? resolvedMedicalCaseLabel
            : undefined,
        patientType,
        patientGender: patientGender || undefined,
        injuryBodySite: resolvedInjuryBodySite || undefined,
        patientAge: patientAge.trim() || undefined,
        patientNationality: patientNationality.trim() || undefined,
        floor,
        roomOrLocation,
        caseClassification,
        actionTaken,
        subActions: selectedSubActions,
        otherSubActionNote: hasOtherSubAction ? otherSubActionNote : undefined,
        healthStatusAssessment,
        redCrescentNotified,
        transferDestination,
        otherHospitalName,
        dutyManagerName,
      }),
    [
      reportingSource,
      reportingDepartment,
      reportingSourceOther,
      selectedCategory,
      selectedCondition,
      resolvedMedicalCaseLabel,
      resolvedMedicalCaseType,
      medicalCaseTypeOther,
      patientType,
      patientGender,
      resolvedInjuryBodySite,
      patientAge,
      patientNationality,
      floor,
      roomOrLocation,
      caseClassification,
      actionTaken,
      selectedSubActions,
      hasOtherSubAction,
      otherSubActionNote,
      healthStatusAssessment,
      redCrescentNotified,
      transferDestination,
      otherHospitalName,
      dutyManagerName,
    ]
  );

  const visibleHealthStatusOptions = useMemo(
    () =>
      actionTaken === 'transfer'
        ? MEDICAL_HEALTH_STATUS_OPTIONS.filter(
            (opt) => opt.value !== 'stable_no_transfer'
          )
        : MEDICAL_HEALTH_STATUS_OPTIONS,
    [actionTaken]
  );

  const handleActionChange = (nextAction: MedicalActionType) => {
    setActionTaken(nextAction);
    setSelectedSubActions([]);
    setHasOtherSubAction(false);
    setOtherSubActionNote('');
    if (nextAction === 'transfer') {
      setRedCrescentNotified(true);
      setHealthStatusAssessment((prev) =>
        !prev || prev === 'stable_no_transfer'
          ? 'unstable_urgent_transfer'
          : prev
      );
    }
  };

  const toggleSubOption = (opt: { id: string; ar: string }) => {
    if (opt.id === 'other') {
      setHasOtherSubAction((prev) => {
        if (prev) setOtherSubActionNote('');
        return !prev;
      });
      return;
    }
    const label = opt.ar;
    setSelectedSubActions((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label]
    );
  };

  const handleSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (submittingRef.current || isSubmitting) return;
    setFormError(null);

    if (!reportingSource) {
      setFormError('يرجى تحديد جهة تلقي البلاغ.');
      return;
    }

    if (reportingSource === 'hotel_department' && !reportingDepartment) {
      setFormError('يرجى تحديد القسم المبلّغ داخل الفندق.');
      return;
    }

    if (
      (reportingSource === 'other' ||
        (reportingSource === 'hotel_department' &&
          reportingDepartment === 'other')) &&
      !reportingSourceOther.trim()
    ) {
      setFormError('يرجى كتابة اسم الجهة أو القسم المبلّغ.');
      return;
    }

    const cleanPatient = patientName.trim();
    if (!cleanPatient) {
      setFormError('يرجى إدخال اسم الحالة / المصاب.');
      return;
    }

    if (!patientGender) {
      setFormError('يرجى تحديد الجنس (ذكر / أنثى).');
      return;
    }

    if (
      injuryBodySiteOption === MEDICAL_INJURY_BODY_SITE_OTHER_VALUE &&
      !injuryBodySiteOther.trim()
    ) {
      setFormError('يرجى كتابة موضع / مكان الإصابة في الجسم.');
      return;
    }

    if (!selectedCategory || !selectedCondition) {
      setFormError('يرجى تحديد تصنيف الحالة الإسعافية ونوع الحالة الدقيقة.');
      return;
    }

    if (selectedCondition.requiresOtherNote && !medicalCaseTypeOther.trim()) {
      setFormError('يرجى كتابة وصف نوع الحالة الطارئة الأخرى.');
      return;
    }

    if (!healthStatusAssessment) {
      setFormError('يرجى اختيار تقييم الحالة الصحية للمصاب.');
      return;
    }

    if (
      actionTaken === 'transfer' &&
      healthStatusAssessment === 'stable_no_transfer'
    ) {
      setFormError(
        'لا يمكن اختيار «مستقرة (لا تستدعي النقل)» عند وجود نقل إسعافي للمستشفى؛ يرجى اختيار تقييم مناسب لحالة النقل.'
      );
      return;
    }

    if (!dutyManagerName.trim()) {
      setFormError('يرجى كتابة اسم المدير المناوب للاستلام والإغلاق قبل حفظ وتوثيق الحالة.');
      return;
    }

    if (!dutyManagerConfirmed) {
      setFormError(
        'يرجى تفعيل خيار «تم استلام وتأكيد الحالة من قبل المدير المناوب» قبل الحفظ والإغلاق.'
      );
      return;
    }

    if (!dutyManagerSignature.trim()) {
      setFormError(
        'يرجى رسم التوقيع الإلكتروني اليدوي للمدير المناوب للاستلام والإغلاق قبل حفظ الحالة الإسعافية.'
      );
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const canonicalCaseType = selectedCondition.legacyKey || 'other';
      const finalCaseLabel = selectedCondition.requiresOtherNote
        ? medicalCaseTypeOther.trim()
        : selectedCondition.labelAr;
      const draftCase: MedicalCase = {
        id: '',
        date,
        time,
        reportingSource,
        reportingDepartment:
          reportingSource === 'hotel_department'
            ? reportingDepartment || undefined
            : undefined,
        reportingSourceOther:
          reportingSource === 'other' ||
          (reportingSource === 'hotel_department' &&
            reportingDepartment === 'other')
            ? reportingSourceOther.trim() || undefined
            : undefined,
        patientName: cleanPatient,
        patientType,
        patientGender,
        injuryBodySite: resolvedInjuryBodySite || undefined,
        patientAge: patientAge.trim() || undefined,
        patientNationality: patientNationality.trim() || undefined,
        medicalCaseCategory: selectedCategory.labelAr,
        medicalCaseLabel: finalCaseLabel,
        medicalCaseType: canonicalCaseType,
        medicalCaseTypeOther: selectedCondition.requiresOtherNote
          ? medicalCaseTypeOther.trim() || undefined
          : canonicalCaseType === 'other'
            ? selectedCondition.labelAr
            : undefined,
        floor,
        roomOrLocation: roomOrLocation.trim(),
        caseClassification,
        actionTaken,
        subActions: selectedSubActions,
        otherSubActionNote: hasOtherSubAction
          ? otherSubActionNote.trim() || undefined
          : undefined,
        healthStatusAssessment,
        transferDestination:
          actionTaken === 'transfer' ? transferDestination : 'none',
        otherHospitalName:
          actionTaken === 'transfer' && transferDestination === 'hospital_other'
            ? otherHospitalName.trim() || undefined
            : undefined,
        redCrescentNotified,
        details: autoGeneratedDetails,
        photos: [],
        createdById: currentUser.id,
        createdByLoginId: currentUser.loginId,
        createdByName: currentUser.name,
        employeeSignedByName: currentUser.name,
        employeeSignedById: currentUser.loginId || currentUser.id,
        employeeSignedAt: nowIso,
        supervisorSignedByName:
          currentUser.role === 'supervisor' ||
          currentUser.role === 'lead_supervisor'
            ? currentUser.name
            : undefined,
        supervisorSignedById:
          currentUser.role === 'supervisor' ||
          currentUser.role === 'lead_supervisor'
            ? currentUser.loginId || currentUser.id
            : undefined,
        supervisorSignedAt:
          currentUser.role === 'supervisor' ||
          currentUser.role === 'lead_supervisor'
            ? nowIso
            : undefined,
        dutyManagerName: dutyManagerName.trim(),
        dutyManagerConfirmed,
        dutyManagerSignature: dutyManagerSignature || undefined,
        dutyManagerApprovedAt:
          dutyManagerConfirmed || dutyManagerSignature ? nowIso : undefined,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const savedCase = await onCreateMedicalCase(draftCase);
      setSharingCase(savedCase || draftCase);

      setReportingSource('');
      setReportingDepartment('');
      setReportingSourceOther('');
      setPatientName('');
      setPatientGender('');
      setInjuryBodySiteOption('');
      setInjuryBodySiteOther('');
      setPatientAge('');
      setPatientNationality('');
      setSelectedCategoryId('');
      setSelectedConditionId('');
      setMedicalCaseTypeOther('');
      setRoomOrLocation('');
      setSelectedSubActions([]);
      setHasOtherSubAction(false);
      setOtherSubActionNote('');
      setHealthStatusAssessment('');
      setOtherHospitalName('');
      setDutyManagerName('');
      setDutyManagerConfirmed(false);
      setDutyManagerSignature('');
      setDate(getOperationalShiftDate());
      setTime(getMakkahCurrentHHMM());
      setShowCreateForm(false);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleShareWhatsApp = (mc: MedicalCase) => {
    setSharingCase(mc);
  };

  const isCurrentUserSupervisor =
    currentUser.role === 'supervisor' || currentUser.role === 'lead_supervisor';

  const handleOpenSignModal = (mc: MedicalCase) => {
    setSigningCase(mc);
    setModalSupervisorAck(Boolean(mc.supervisorSignedByName || mc.supervisorSignature));
    setModalDutyName(mc.dutyManagerName || '');
    setModalDutyConfirmed(Boolean(mc.dutyManagerConfirmed));
    setModalDutySignature(mc.dutyManagerSignature || '');
  };

  const isDutyManagerApprovalComplete = Boolean(
    dutyManagerConfirmed &&
      dutyManagerName.trim().length > 0 &&
      dutyManagerSignature.trim().length > 0
  );

  const isModalDutyApprovalComplete = Boolean(
    (modalDutyConfirmed &&
      modalDutyName.trim().length > 0 &&
      modalDutySignature.trim().length > 0) ||
      (isCurrentUserSupervisor &&
        modalSupervisorAck &&
        !signingCase?.supervisorSignedByName)
  );

  const handleConfirmDutySign = () => {
    if (!signingCase) return;
    const hasNewSupervisorAck = Boolean(
      isCurrentUserSupervisor &&
        modalSupervisorAck &&
        !signingCase.supervisorSignedByName
    );
    const hasDutyReady = Boolean(
      modalDutyConfirmed &&
        modalDutyName.trim() &&
        modalDutySignature.trim()
    );
    if (!hasDutyReady && !hasNewSupervisorAck) {
      onToast?.(
        'يرجى إدخال اسم المدير المناوب وتأكيد الاستلام ورسم التوقيع الإلكتروني اليدوي للمدير المناوب قبل الحفظ.',
        'warning'
      );
      return;
    }
    onSignMedicalCase(
      signingCase.id,
      modalDutyName.trim() || signingCase.dutyManagerName,
      modalDutySignature || signingCase.dutyManagerSignature || '',
      modalDutyConfirmed,
      {
        employeeSignedByName:
          signingCase.employeeSignedByName ||
          signingCase.createdByName ||
          currentUser.name,
        employeeSignedById:
          signingCase.employeeSignedById ||
          signingCase.createdByLoginId ||
          currentUser.loginId,
        ...(hasNewSupervisorAck
          ? {
              supervisorSignedByName: currentUser.name,
              supervisorSignedById: currentUser.loginId || currentUser.id,
            }
          : {}),
      }
    );
    setSigningCase(null);
    setModalSupervisorAck(false);
    setModalDutyName('');
    setModalDutyConfirmed(false);
    setModalDutySignature('');
  };

  return (
    <div dir="rtl" className="space-y-6">
      {/* الترويسة التنفيذية الموحدة */}
      <section className="bg-[#3B443B] rounded-2xl p-5 sm:p-6 text-white border border-[#2E362E] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-extrabold tracking-wide text-[#4ADE80]">
            الاستجابة الإسعافية والطبية · فندق بولمان زمزم مكة
          </p>
          <h2 className="text-xl sm:text-2xl font-extrabold text-white flex items-center gap-2">
            <HeartPulse className="w-5 h-5 text-[#4ADE80] shrink-0" />
            <span>سجل الحالات الإسعافية والطبية</span>
          </h2>
          <p className="text-xs sm:text-sm text-[#DCE5DD] leading-relaxed">
            استعراض الحالات المسجلة وتوثيق جهة البلاغ واعتماد توقيع المدير المناوب وطباعة التقارير الرسمية ومشاركتها في مجموعات واتساب.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowCreateForm((prev) => !prev);
            setFormError(null);
          }}
          className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-extrabold transition shadow-sm cursor-pointer shrink-0 whitespace-nowrap ${
            showCreateForm
              ? 'bg-white/12 hover:bg-white/20 text-white border border-white/20'
              : 'bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A]'
          }`}
        >
          {showCreateForm ? (
            <>
              <X className="w-4 h-4" />
              <span>إغلاق نموذج التسجيل</span>
            </>
          ) : (
            <>
              <Plus className="w-4 h-4 text-[#1A241A]" />
              <span>تسجيل حالة إسعافية جديدة</span>
            </>
          )}
        </button>
      </section>

      {/* بطاقات المؤشرات الأربع */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => setFilterAction('all')}
          className={`text-start bg-white rounded-2xl p-4 sm:p-5 border transition cursor-pointer ${
            filterAction === 'all'
              ? 'border-[#3B443B] ring-2 ring-[#3B443B]/15'
              : 'border-[#D8DFD8] hover:border-[#3B443B]/50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#4B5563]">إجمالي الحالات</span>
            <Activity className="w-4 h-4 text-[#3B443B]" />
          </div>
          <p className="text-3xl font-extrabold text-[#3B443B] font-mono-tabular mt-2">
            {stats.total}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilterAction('transfer')}
          className={`text-start bg-white rounded-2xl p-4 sm:p-5 border transition cursor-pointer ${
            filterAction === 'transfer'
              ? 'border-[#DC2626] ring-2 ring-[#DC2626]/15'
              : 'border-rose-200 hover:border-rose-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-rose-800">نقل للمستشفى</span>
            <Ambulance className="w-4 h-4 text-[#DC2626]" />
          </div>
          <p className="text-3xl font-extrabold text-[#DC2626] font-mono-tabular mt-2">
            {stats.transfers}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilterAction('first_aid')}
          className={`text-start bg-white rounded-2xl p-4 sm:p-5 border transition cursor-pointer ${
            filterAction === 'first_aid'
              ? 'border-[#3B443B] ring-2 ring-[#3B443B]/15'
              : 'border-[#D8DFD8] hover:border-[#3B443B]/50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#3B443B]">إسعافات أولية</span>
            <HeartPulse className="w-4 h-4 text-[#3B443B]" />
          </div>
          <p className="text-3xl font-extrabold text-[#3B443B] font-mono-tabular mt-2">
            {stats.firstAid}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilterAction('medical_service')}
          className={`text-start bg-white rounded-2xl p-4 sm:p-5 border transition cursor-pointer ${
            filterAction === 'medical_service'
              ? 'border-emerald-600 ring-2 ring-emerald-500/15'
              : 'border-emerald-200 hover:border-emerald-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-800">تقديم خدمة طبية</span>
            <Stethoscope className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-3xl font-extrabold text-emerald-700 font-mono-tabular mt-2">
            {stats.medicalService}
          </p>
        </button>
      </section>

      {/* نموذج تسجيل حالة إسعافية جديدة — 3 بطاقات فرعية منظمة */}
      {showCreateForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-[#F4F6F4] rounded-2xl p-4 sm:p-6 border border-[#D8DFD8] flex flex-col gap-5"
        >
          {/* ترويسة النموذج */}
          <div className="bg-[#FFFFFF] rounded-2xl px-5 py-4 border border-[#D8DFD8] flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#3B443B] flex items-center gap-2">
                <HeartPulse className="w-5 h-5 text-rose-600 shrink-0" />
                <span>تسجيل حالة إسعافية أو خدمة طبية جديدة</span>
              </h2>
              <p className="text-xs text-[#5A665C] mt-1">
                توثيق إلكتروني فوري بتوقيت مكة المكرمة واعتماد المدير المناوب مع رقم مرجعي تسلسلي رسمي.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              aria-label="إغلاق"
              className="p-2 rounded-xl text-[#5A665C] hover:text-[#3B443B] hover:bg-[#F4F6F4] cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {formError && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
              {formError}
            </div>
          )}

          {/* القسم 1: بيانات البلاغ والتوقيت */}
          <section className="bg-[#FFFFFF] rounded-2xl p-5 sm:p-6 border border-[#D8DFD8] space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-[#E6ECE7]">
              <span className="w-7 h-7 rounded-xl bg-[#3B443B] text-[#4ADE80] text-xs font-black flex items-center justify-center shrink-0">
                1
              </span>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-[#3B443B]">
                  بيانات البلاغ والتوقيت
                </h3>
                <p className="text-[11px] font-semibold text-[#5A665C]">
                  تحديد جهة تلقي البلاغ وتاريخ ووقت تسجيل الحالة بتوقيت مكة المكرمة (نظام 24 ساعة)
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* جهة تلقي البلاغ */}
              <div className="lg:col-span-6 space-y-2.5">
                <label className="block text-xs font-extrabold text-[#3B443B]">
                  جهة تلقي البلاغ *
                </label>
                <select
                  required
                  value={reportingSource}
                  onChange={(e) => {
                    const next = e.target.value as MedicalReportingSourceKey | '';
                    setReportingSource(next);
                    if (next !== 'hotel_department') setReportingDepartment('');
                    if (next !== 'other') setReportingSourceOther('');
                  }}
                  className="w-full h-[52px] px-3.5 rounded-xl border border-[#D8DFD8] bg-[#FFFFFF] text-sm font-bold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                >
                  <option value="">— اختر جهة تلقي البلاغ —</option>
                  {MEDICAL_REPORTING_SOURCE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.ar}
                    </option>
                  ))}
                </select>

                {reportingSource === 'hotel_department' && (
                  <div className="p-3.5 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8] space-y-2">
                    <label className="block text-[11px] font-extrabold text-[#3B443B]">
                      تحديد القسم داخل الفندق *
                    </label>
                    <select
                      required
                      value={reportingDepartment}
                      onChange={(e) => {
                        const dept = e.target.value as
                          | MedicalReportingDepartmentKey
                          | '';
                        setReportingDepartment(dept);
                        if (dept !== 'other') setReportingSourceOther('');
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-[#FFFFFF] text-sm font-bold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                    >
                      <option value="">— اختر القسم —</option>
                      {MEDICAL_REPORTING_DEPARTMENT_OPTIONS.map((dept) => (
                        <option key={dept.value} value={dept.value}>
                          {dept.ar}
                        </option>
                      ))}
                    </select>
                    {reportingDepartment === 'other' && (
                      <input
                        type="text"
                        required
                        value={reportingSourceOther}
                        onChange={(e) => setReportingSourceOther(e.target.value)}
                        placeholder="اكتب اسم القسم المبلّغ..."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-[#FFFFFF] text-sm text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                      />
                    )}
                  </div>
                )}

                {reportingSource === 'other' && (
                  <input
                    type="text"
                    required
                    value={reportingSourceOther}
                    onChange={(e) => setReportingSourceOther(e.target.value)}
                    placeholder="اكتب اسم الجهة المبلّغة..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-[#FFFFFF] text-sm text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                  />
                )}
              </div>

              {/* بطاقتا التاريخ والوقت المنفصلتان بتباعد واضح */}
              <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* بطاقة التاريخ */}
                <div className="space-y-2">
                  <label
                    htmlFor="medical-case-date"
                    className="block text-xs font-extrabold text-[#3B443B]"
                  >
                    التاريخ *
                  </label>
                  <div
                    onClick={() => {
                      const el = dateInputRef.current;
                      if (!el) return;
                      if (typeof el.showPicker === 'function') {
                        try {
                          el.showPicker();
                          return;
                        } catch {
                          // Fallback to focus
                        }
                      }
                      el.focus();
                    }}
                    className="relative bg-[#FFFFFF] rounded-xl border border-[#D8DFD8] hover:border-[#3B443B] focus-within:border-[#3B443B] focus-within:ring-2 focus-within:ring-[#4ADE80] px-3.5 py-2.5 h-[52px] flex items-center justify-between gap-3 transition cursor-pointer shadow-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-lg bg-[#3B443B] text-[#4ADE80] flex items-center justify-center shrink-0">
                        <Calendar className="w-4 h-4" />
                      </span>
                      <span
                        dir="ltr"
                        className="font-mono-tabular text-sm font-extrabold text-[#3B443B] tracking-wide"
                      >
                        {date || 'YYYY-MM-DD'}
                      </span>
                    </div>
                    <span className="text-[10px] font-extrabold text-[#5A665C] bg-[#F4F6F4] border border-[#D8DFD8] px-2 py-0.5 rounded-md shrink-0">
                      تعديل
                    </span>
                    <input
                      ref={dateInputRef}
                      id="medical-case-date"
                      type="date"
                      lang="en"
                      required
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                  </div>
                </div>

                {/* بطاقة الوقت */}
                <div className="space-y-2">
                  <label
                    htmlFor="medical-case-time"
                    className="block text-xs font-extrabold text-[#3B443B]"
                  >
                    الوقت *
                  </label>
                  <div
                    onClick={() => {
                      const el = timeInputRef.current;
                      if (!el) return;
                      if (typeof el.showPicker === 'function') {
                        try {
                          el.showPicker();
                          return;
                        } catch {
                          // Fallback to focus
                        }
                      }
                      el.focus();
                    }}
                    className="relative bg-[#FFFFFF] rounded-xl border border-[#D8DFD8] hover:border-[#3B443B] focus-within:border-[#3B443B] focus-within:ring-2 focus-within:ring-[#4ADE80] px-3.5 py-2.5 h-[52px] flex items-center justify-between gap-3 transition cursor-pointer shadow-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-lg bg-[#3B443B] text-[#4ADE80] flex items-center justify-center shrink-0">
                        <Clock className="w-4 h-4" />
                      </span>
                      <span
                        dir="ltr"
                        className="font-mono-tabular text-sm font-extrabold text-[#3B443B] tracking-wide"
                      >
                        {time || '00:00'}
                      </span>
                    </div>
                    <span className="text-[10px] font-extrabold text-[#5A665C] bg-[#F4F6F4] border border-[#D8DFD8] px-2 py-0.5 rounded-md shrink-0">
                      24 ساعة
                    </span>
                    <input
                      ref={timeInputRef}
                      id="medical-case-time"
                      type="time"
                      lang="en-GB"
                      required
                      value={time}
                      onChange={(e) => setTime(e.target.value)}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* القسم 2: بيانات الحالة والموقع */}
          <section className="bg-[#FFFFFF] rounded-2xl p-5 sm:p-6 border border-[#D8DFD8] space-y-5">
            <div className="flex items-center gap-2.5 pb-3 border-b border-[#E6ECE7]">
              <span className="w-7 h-7 rounded-xl bg-[#3B443B] text-[#4ADE80] text-xs font-black flex items-center justify-center shrink-0">
                2
              </span>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-[#3B443B]">
                  بيانات الحالة والموقع
                </h3>
                <p className="text-[11px] font-semibold text-[#5A665C]">
                  معلومات المصاب ونوع الحالة الطبية وتحديد الطابق والموقع الدقيق ودرجة الأولوية
                </p>
              </div>
            </div>

            {/* الصف 1: 3 أعمدة منظمة على التابلت وسطح المكتب */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                  اسم الحالة / المصاب *
                </label>
                <input
                  type="text"
                  value={patientName}
                  onChange={(e) => setPatientName(e.target.value)}
                  placeholder="الاسم الكامل للحالة"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-[#FFFFFF] text-sm font-semibold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                  صفة الحالة *
                </label>
                <select
                  value={patientType}
                  onChange={(e) => setPatientType(e.target.value as MedicalPatientType)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-[#FFFFFF] text-sm font-bold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                >
                  <option value="guest">نزيل</option>
                  <option value="staff">موظف</option>
                  <option value="visitor">زائر</option>
                </select>
              </div>
            </div>

            {/* اختيار نوع الحالة الإسعافية / الطبية على مرحلتين: تصنيف الحالة ثم نوع الحالة الدقيقة */}
            <div className="rounded-2xl border border-[#D8DFD8] bg-[#F4F6F4] p-4 space-y-4">
              {/* المرحلة الأولى (أ): تصنيف الحالة الإسعافية */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-[#3B443B] text-[#4ADE80] text-xs font-black inline-flex items-center justify-center shrink-0">
                      1
                    </span>
                    <label className="text-xs sm:text-sm font-extrabold text-[#3B443B]">
                      تصنيف الحالة الإسعافية *
                    </label>
                  </div>
                  {isSupportUser && (
                    <button
                      type="button"
                      disabled={savingMedicalTypes}
                      onClick={() => {
                        setAddingCategoryOpen((prev) => !prev);
                        setNewCategoryLabel('');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#3B443B] hover:bg-[#2F372F] text-[#4ADE80] text-[11px] font-extrabold cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>إضافة تصنيف</span>
                    </button>
                  )}
                </div>

                {isSupportUser && addingCategoryOpen && (
                  <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-white border border-[#3B443B]/30">
                    <input
                      type="text"
                      value={newCategoryLabel}
                      onChange={(e) => setNewCategoryLabel(e.target.value)}
                      placeholder="اكتب اسم التصنيف الجديد..."
                      className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border border-[#D8DFD8] text-xs font-bold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                    />
                    <button
                      type="button"
                      disabled={savingMedicalTypes || !newCategoryLabel.trim()}
                      onClick={handleAddCategory}
                      className="px-3 py-1.5 rounded-lg bg-[#3B443B] text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                    >
                      حفظ
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddingCategoryOpen(false);
                        setNewCategoryLabel('');
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                    >
                      إلغاء
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {medicalCategories.map((cat) => {
                    const isActive = cat.id === selectedCategoryId;
                    const isEditing = editingCategoryId === cat.id;

                    if (isSupportUser && isEditing) {
                      return (
                        <div
                          key={cat.id}
                          className="p-2 rounded-xl bg-white border-2 border-[#3B443B] space-y-2"
                        >
                          <input
                            type="text"
                            value={editingCategoryLabel}
                            onChange={(e) =>
                              setEditingCategoryLabel(e.target.value)
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#D8DFD8] text-xs font-bold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                          />
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={
                                savingMedicalTypes || !editingCategoryLabel.trim()
                              }
                              onClick={handleSaveEditCategory}
                              className="flex-1 px-2 py-1 rounded-lg bg-[#3B443B] text-white text-[11px] font-extrabold cursor-pointer disabled:opacity-50"
                            >
                              حفظ
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCategoryId(null);
                                setEditingCategoryLabel('');
                              }}
                              className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold cursor-pointer"
                            >
                              إلغاء
                            </button>
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={cat.id}
                        className={`rounded-xl border transition-all flex items-center justify-between gap-1.5 px-3 py-2.5 ${
                          isActive
                            ? 'bg-[#3B443B] border-[#3B443B] text-white shadow-xs'
                            : 'bg-white border-[#D8DFD8] text-[#3B443B] hover:border-[#3B443B]/60'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedCategoryId !== cat.id) {
                              setSelectedCategoryId(cat.id);
                              setSelectedConditionId('');
                              setMedicalCaseTypeOther('');
                              setAddingConditionOpen(false);
                              setEditingConditionId(null);
                            }
                          }}
                          className="flex-1 text-right flex items-center gap-2 min-w-0 cursor-pointer"
                        >
                          <span
                            className={`w-4 h-4 rounded-full inline-flex items-center justify-center shrink-0 border ${
                              isActive
                                ? 'bg-[#4ADE80] border-[#4ADE80] text-[#1F261F]'
                                : 'border-[#CBD5CE] bg-[#F4F6F4]'
                            }`}
                          >
                            {isActive && <Check className="w-3 h-3 stroke-[3]" />}
                          </span>
                          <span className="text-xs font-extrabold leading-snug break-words">
                            {cat.labelAr}
                          </span>
                        </button>

                        {isSupportUser && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              title="تعديل التصنيف"
                              onClick={() => {
                                setEditingCategoryId(cat.id);
                                setEditingCategoryLabel(cat.labelAr);
                              }}
                              className={`p-1 rounded-md cursor-pointer ${
                                isActive
                                  ? 'hover:bg-white/15 text-[#4ADE80]'
                                  : 'hover:bg-[#F4F6F4] text-[#3B443B]'
                              }`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="حذف التصنيف"
                              disabled={savingMedicalTypes}
                              onClick={() => handleDeleteCategory(cat.id)}
                              className={`p-1 rounded-md cursor-pointer ${
                                isActive
                                  ? 'hover:bg-rose-500/25 text-rose-300'
                                  : 'hover:bg-rose-50 text-rose-600'
                              }`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* المرحلة الثانية (ب): نوع الحالة الدقيقة (تتصفى تلقائياً حسب التصنيف المختار) */}
              <div className="pt-3 border-t border-[#D8DFD8] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-[#3B443B] text-[#4ADE80] text-xs font-black inline-flex items-center justify-center shrink-0">
                      2
                    </span>
                    <label className="text-xs sm:text-sm font-extrabold text-[#3B443B]">
                      نوع الحالة الدقيقة *
                      {selectedCategory && (
                        <span className="text-[11px] font-bold text-[#5A665C] mr-1.5">
                          ({selectedCategory.labelAr})
                        </span>
                      )}
                    </label>
                  </div>
                  {isSupportUser && selectedCategory && (
                    <button
                      type="button"
                      disabled={savingMedicalTypes}
                      onClick={() => {
                        setAddingConditionOpen((prev) => !prev);
                        setNewConditionLabel('');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#3B443B] hover:bg-[#2F372F] text-[#4ADE80] text-[11px] font-extrabold cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>إضافة خيار</span>
                    </button>
                  )}
                </div>

                {!selectedCategory ? (
                  <p className="text-xs font-bold text-[#5A665C] bg-white rounded-xl border border-dashed border-[#CBD5CE] px-3.5 py-3">
                    اختر تصنيف الحالة الإسعافية أولاً لعرض الحالات الدقيقة المرتبطة به.
                  </p>
                ) : (
                  <>
                    {isSupportUser && addingConditionOpen && (
                      <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-white border border-[#3B443B]/30">
                        <input
                          type="text"
                          value={newConditionLabel}
                          onChange={(e) => setNewConditionLabel(e.target.value)}
                          placeholder="اكتب نوع الحالة الدقيقة الجديدة..."
                          className="flex-1 min-w-[180px] px-3 py-1.5 rounded-lg border border-[#D8DFD8] text-xs font-bold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                        />
                        <button
                          type="button"
                          disabled={
                            savingMedicalTypes || !newConditionLabel.trim()
                          }
                          onClick={handleAddCondition}
                          className="px-3 py-1.5 rounded-lg bg-[#3B443B] text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                        >
                          حفظ
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAddingConditionOpen(false);
                            setNewConditionLabel('');
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                        >
                          إلغاء
                        </button>
                      </div>
                    )}

                    {selectedCategory.conditions.length === 0 ? (
                      <p className="text-xs font-bold text-[#5A665C] bg-white rounded-xl border border-dashed border-[#CBD5CE] px-3.5 py-3">
                        لا توجد حالات مضافة ضمن هذا التصنيف حالياً.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {selectedCategory.conditions.map((cond) => {
                          const isCondActive = cond.id === selectedConditionId;
                          const isEditingCond = editingConditionId === cond.id;

                          if (isSupportUser && isEditingCond) {
                            return (
                              <div
                                key={cond.id}
                                className="p-2 rounded-xl bg-white border-2 border-[#3B443B] space-y-2"
                              >
                                <input
                                  type="text"
                                  value={editingConditionLabel}
                                  onChange={(e) =>
                                    setEditingConditionLabel(e.target.value)
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#D8DFD8] text-xs font-bold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                                />
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={
                                      savingMedicalTypes ||
                                      !editingConditionLabel.trim()
                                    }
                                    onClick={handleSaveEditCondition}
                                    className="flex-1 px-2 py-1 rounded-lg bg-[#3B443B] text-white text-[11px] font-extrabold cursor-pointer disabled:opacity-50"
                                  >
                                    حفظ
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingConditionId(null);
                                      setEditingConditionLabel('');
                                    }}
                                    className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-[11px] font-bold cursor-pointer"
                                  >
                                    إلغاء
                                  </button>
                                </div>
                              </div>
                            );
                          }

                          return (
                            <div
                              key={cond.id}
                              className={`rounded-xl border transition-all flex items-center justify-between gap-1.5 px-3 py-2.5 ${
                                isCondActive
                                  ? 'bg-[#EEFBF2] border-[#4ADE80] text-[#1F261F] ring-1 ring-[#4ADE80]'
                                  : 'bg-white border-[#D8DFD8] text-[#3B443B] hover:border-[#3B443B]/60'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedConditionId(cond.id);
                                  if (!cond.requiresOtherNote) {
                                    setMedicalCaseTypeOther('');
                                  }
                                }}
                                className="flex-1 text-right flex items-center gap-2 min-w-0 cursor-pointer"
                              >
                                <span
                                  className={`w-4 h-4 rounded-full inline-flex items-center justify-center shrink-0 border ${
                                    isCondActive
                                      ? 'bg-[#3B443B] border-[#3B443B] text-[#4ADE80]'
                                      : 'border-[#CBD5CE] bg-[#F4F6F4]'
                                  }`}
                                >
                                  {isCondActive && (
                                    <Check className="w-3 h-3 stroke-[3]" />
                                  )}
                                </span>
                                <span className="text-xs font-extrabold leading-snug break-words">
                                  {cond.labelAr}
                                </span>
                              </button>

                              {isSupportUser && (
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    title="تعديل الحالة"
                                    onClick={() => {
                                      setEditingConditionId(cond.id);
                                      setEditingConditionLabel(cond.labelAr);
                                    }}
                                    className="p-1 rounded-md hover:bg-[#3B443B]/10 text-[#3B443B] cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    title="حذف الحالة"
                                    disabled={savingMedicalTypes}
                                    onClick={() =>
                                      handleDeleteCondition(cond.id)
                                    }
                                    className="p-1 rounded-md hover:bg-rose-50 text-rose-600 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {selectedCondition?.requiresOtherNote && (
                      <input
                        type="text"
                        required
                        value={medicalCaseTypeOther}
                        onChange={(e) => setMedicalCaseTypeOther(e.target.value)}
                        placeholder="اكتب وصف الحالة الطارئة بالتفصيل..."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-rose-300 bg-white text-sm font-semibold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    )}
                  </>
                )}
              </div>
            </div>

            {/* صف الجنس وموضع / مكان الإصابة في الجسم */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                  الجنس *
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      { value: 'male' as MedicalPatientGender, label: 'ذكر' },
                      { value: 'female' as MedicalPatientGender, label: 'أنثى' },
                    ] as const
                  ).map((opt) => {
                    const isSelected = patientGender === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setPatientGender(opt.value)}
                        aria-pressed={isSelected}
                        className={`flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border text-sm font-extrabold transition cursor-pointer ${
                          isSelected
                            ? 'bg-[#3B443B] border-[#3B443B] text-white shadow-xs'
                            : 'bg-[#FFFFFF] border-[#D8DFD8] text-[#3B443B] hover:border-[#3B443B]/60'
                        }`}
                      >
                        <span
                          className={`w-4 h-4 rounded-full inline-flex items-center justify-center border ${
                            isSelected
                              ? 'bg-[#4ADE80] border-[#4ADE80] text-[#1F261F]'
                              : 'border-[#CBD5CE] bg-[#F4F6F4]'
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="medical-injury-body-site"
                  className="block text-xs font-extrabold text-[#3B443B]"
                >
                  موضع / مكان الإصابة في الجسم
                </label>
                <select
                  id="medical-injury-body-site"
                  value={injuryBodySiteOption}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setInjuryBodySiteOption(nextVal);
                    if (nextVal !== MEDICAL_INJURY_BODY_SITE_OTHER_VALUE) {
                      setInjuryBodySiteOther('');
                    }
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-[#FFFFFF] text-sm font-bold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                >
                  <option value="">اختر موضع الإصابة (اختياري)...</option>
                  {MEDICAL_INJURY_BODY_SITE_OPTIONS.map((site) => (
                    <option key={site} value={site}>
                      {site}
                    </option>
                  ))}
                </select>
                {injuryBodySiteOption === MEDICAL_INJURY_BODY_SITE_OTHER_VALUE && (
                  <input
                    type="text"
                    required
                    value={injuryBodySiteOther}
                    onChange={(e) => setInjuryBodySiteOther(e.target.value)}
                    placeholder="اكتب موضع / مكان الإصابة في الجسم بالتحديد..."
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#3B443B]/40 bg-[#FFFFFF] text-sm font-semibold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                  />
                )}
              </div>
            </div>

            {/* صف العمر والجنسية — أسفل الجنس وموضع الإصابة */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="medical-patient-age"
                  className="block text-xs font-extrabold text-[#3B443B] mb-1.5"
                >
                  العمر
                </label>
                <input
                  id="medical-patient-age"
                  type="text"
                  value={patientAge}
                  onChange={(e) => setPatientAge(e.target.value)}
                  placeholder="مثال: 7 سنوات أو 45 سنة"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-[#FFFFFF] text-sm font-semibold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                />
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="medical-patient-nationality"
                  className="block text-xs font-extrabold text-[#3B443B]"
                >
                  الجنسية
                </label>
                <input
                  id="medical-patient-nationality"
                  type="text"
                  list="medical-nationalities-list"
                  value={patientNationality}
                  onChange={(e) => setPatientNationality(e.target.value)}
                  placeholder="اختر من القائمة أو اكتب الجنسية..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-[#FFFFFF] text-sm font-semibold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                />
                <datalist id="medical-nationalities-list">
                  {COMMON_NATIONALITIES.map((nat) => (
                    <option key={nat} value={nat} />
                  ))}
                </datalist>
                <div className="flex flex-wrap gap-1.5">
                  {COMMON_NATIONALITIES.map((nat) => {
                    const isSelected = patientNationality.trim() === nat;
                    return (
                      <button
                        key={nat}
                        type="button"
                        onClick={() =>
                          setPatientNationality(isSelected ? '' : nat)
                        }
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                          isSelected
                            ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]'
                            : 'bg-[#F4F6F4] text-[#3B443B] border-[#D8DFD8] hover:border-[#3B443B]'
                        }`}
                      >
                        {nat}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* الصف 2: 3 أعمدة منظمة — الطابق، الموقع / رقم الغرفة، تصنيف الحالة */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                  الطابق *
                </label>
                <select
                  value={floor}
                  onChange={(e) => setFloor(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-[#FFFFFF] text-sm font-mono-tabular font-bold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                >
                  {floors.map((fl) => (
                    <option key={fl} value={fl}>
                      الطابق {fl}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                  الموقع / رقم الغرفة
                </label>
                <input
                  type="text"
                  value={roomOrLocation}
                  onChange={(e) => setRoomOrLocation(e.target.value)}
                  placeholder="مثال: غرفة 1812 أو البهو الرئيسي"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-[#FFFFFF] text-sm font-semibold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                  تصنيف الحالة *
                </label>
                <select
                  value={caseClassification}
                  onChange={(e) =>
                    setCaseClassification(e.target.value as SeverityLevel)
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-[#FFFFFF] text-sm font-bold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                >
                  <option value="high">عاجلة (طارئة)</option>
                  <option value="medium">متوسطة</option>
                  <option value="low">اعتيادية (بسيطة)</option>
                </select>
              </div>
            </div>
          </section>

          {/* القسم 3: الإجراء وتقييم الحالة الصحية والتقرير الآلي */}
          <section className="bg-[#FFFFFF] rounded-2xl p-5 sm:p-6 border border-[#D8DFD8] space-y-5">
            <div className="flex items-center gap-2.5 pb-3 border-b border-[#E6ECE7]">
              <span className="w-7 h-7 rounded-xl bg-[#3B443B] text-[#4ADE80] text-xs font-black flex items-center justify-center shrink-0">
                3
              </span>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-[#3B443B]">
                  الإجراء وتقييم الحالة الصحية والتقرير الآلي
                </h3>
                <p className="text-[11px] font-semibold text-[#5A665C]">
                  تحديد الإجراء الميداني وتقييم الوضع الصحي وتوليد التقرير الإلكتروني الموحد واعتماد المدير المناوب
                </p>
              </div>
            </div>

            {/* نوع الإجراء المتخذ */}
            <div className="space-y-3">
              <label className="block text-xs font-extrabold text-[#3B443B]">
                نوع الإجراء المتخذ *
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {(
                  [
                    {
                      id: 'transfer' as MedicalActionType,
                      ar: 'نقل إسعافي للمستشفى',
                      icon: Ambulance,
                      activeStyle: 'bg-rose-600 text-white border-rose-600',
                    },
                    {
                      id: 'first_aid' as MedicalActionType,
                      ar: 'إسعافات أولية موضعية',
                      icon: HeartPulse,
                      activeStyle: 'bg-[#3B443B] text-white border-[#3B443B]',
                    },
                    {
                      id: 'medical_service' as MedicalActionType,
                      ar: 'تقديم خدمة طبية',
                      icon: Stethoscope,
                      activeStyle: 'bg-emerald-600 text-white border-emerald-600',
                    },
                  ]
                ).map((opt) => {
                  const Icon = opt.icon;
                  const active = actionTaken === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleActionChange(opt.id)}
                      className={`flex items-center justify-center gap-2 px-4 py-3 rounded-xl border text-xs sm:text-sm font-extrabold transition cursor-pointer ${
                        active
                          ? `${opt.activeStyle} shadow-sm`
                          : 'bg-[#F4F6F4] border-[#D8DFD8] text-[#3B443B] hover:bg-[#E6ECE7]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{opt.ar}</span>
                    </button>
                  );
                })}
              </div>

              {actionTaken === 'transfer' && (
                <div className="p-4 rounded-xl bg-rose-50/70 border border-rose-200 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-rose-950 mb-1.5">
                      جهة النقل (المستشفى) *
                    </label>
                    <select
                      value={transferDestination}
                      onChange={(e) =>
                        setTransferDestination(e.target.value as MedicalHospitalKey)
                      }
                      className="w-full px-3.5 py-2.5 rounded-xl border border-rose-300 bg-white text-sm font-bold"
                    >
                      {HOSPITAL_OPTIONS.map((h) => (
                        <option key={h.value} value={h.value}>
                          {h.ar}
                        </option>
                      ))}
                    </select>
                    {transferDestination === 'hospital_other' && (
                      <input
                        type="text"
                        value={otherHospitalName}
                        onChange={(e) => setOtherHospitalName(e.target.value)}
                        placeholder="اكتب اسم المستشفى..."
                        className="mt-2 w-full px-3.5 py-2 rounded-xl border border-rose-300 bg-white text-sm"
                      />
                    )}
                  </div>

                  <div className="flex items-center">
                    <label className="inline-flex items-center gap-2.5 px-4 py-3 rounded-xl bg-white border border-rose-200 cursor-pointer select-none w-full">
                      <input
                        type="checkbox"
                        checked={redCrescentNotified}
                        onChange={(e) => setRedCrescentNotified(e.target.checked)}
                        className="w-4 h-4 accent-rose-600 rounded"
                      />
                      <span className="text-xs font-extrabold text-rose-950">
                        تم إشعار هيئة الهلال الأحمر السعودي (997)
                      </span>
                    </label>
                  </div>
                </div>
              )}

              {activeSubOptions.length > 0 && (
                <div className="p-4 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-[#3B443B]">
                      {actionTaken === 'first_aid'
                        ? 'الإجراءات الإسعافية المنفذة (اختر كل ما ينطبق):'
                        : 'تفاصيل الخدمة الطبية المقدمة (اختر كل ما ينطبق):'}
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-xs font-bold text-[#3B443B] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={redCrescentNotified}
                        onChange={(e) => setRedCrescentNotified(e.target.checked)}
                        className="w-3.5 h-3.5 accent-rose-600"
                      />
                      <span>إشعار الهلال الأحمر 997</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {activeSubOptions.map((opt) => {
                      const checked =
                        opt.id === 'other'
                          ? hasOtherSubAction
                          : selectedSubActions.includes(opt.ar);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => toggleSubOption(opt)}
                          className={`text-start px-3 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                            checked
                              ? 'bg-[#3B443B] text-white border-[#4ADE80] shadow-xs'
                              : 'bg-white border-[#D8DFD8] text-[#3B443B] hover:border-[#3B443B]'
                          }`}
                        >
                          <CheckCircle2
                            className={`w-4 h-4 shrink-0 ${
                              checked ? 'text-[#4ADE80]' : 'text-[#D8DFD8]'
                            }`}
                          />
                          <span>{opt.ar}</span>
                        </button>
                      );
                    })}
                  </div>

                  {hasOtherSubAction && (
                    <div>
                      <input
                        type="text"
                        value={otherSubActionNote}
                        onChange={(e) => setOtherSubActionNote(e.target.value)}
                        placeholder="اكتب وصف الإجراء أو الخدمة الإضافية..."
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-sm"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* تقييم الحالة الصحية وقرار النقل الإسعافي * */}
            <div className="space-y-2.5 pt-3 border-t border-[#E6ECE7]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-xs font-extrabold text-[#3B443B]">
                  تقييم الحالة الصحية وقرار النقل الإسعافي *
                </label>
                {actionTaken === 'transfer' && (
                  <span className="text-[11px] font-bold text-[#3B443B] bg-[#F4F6F4] border border-[#D8DFD8] px-2.5 py-0.5 rounded-md">
                    خيارات متوافقة مع النقل الإسعافي للمستشفى
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {visibleHealthStatusOptions.map((opt) => {
                  const selected = healthStatusAssessment === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setHealthStatusAssessment(opt.value)}
                      className={`text-start px-4 py-3 rounded-xl border-2 text-xs sm:text-sm font-extrabold flex items-center justify-between gap-2.5 transition cursor-pointer ${
                        selected
                          ? 'bg-[#3B443B] text-white border-[#4ADE80] shadow-sm'
                          : 'bg-[#FFFFFF] text-[#3B443B] border-[#D8DFD8] hover:border-[#3B443B]'
                      }`}
                    >
                      <span className="leading-snug">{opt.ar}</span>
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 ${
                          selected ? 'text-[#4ADE80]' : 'text-[#D8DFD8]'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            {/* ملخص الحالة والإجراء الميداني الآلي (للقراءة فقط) */}
            <div className="space-y-2 pt-3 border-t border-[#E6ECE7]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-[#3B443B] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#16A34A]" />
                  <span>ملخص الحالة والإجراء الميداني الآلي — توليد إلكتروني تلقائي</span>
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#EEFBF2] border border-[#4ADE80]/60 text-[#1F4D2F] text-[11px] font-extrabold">
                  للقراءة فقط · يُحدّث تلقائياً
                </span>
              </div>
              <div
                aria-readonly="true"
                className="w-full px-4 py-3.5 rounded-xl border border-[#3B443B]/25 bg-[#F4F6F4] text-xs sm:text-sm font-bold text-[#242B25] leading-relaxed select-text"
              >
                {autoGeneratedDetails}
              </div>
            </div>

            {/* التوثيق التلقائي لمُعد الحالة + التوقيع الإلكتروني الإلزامي للمدير المناوب */}
            <div className="p-4 sm:p-5 rounded-2xl bg-[#F4F6F4] border border-[#D8DFD8] space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#D8DFD8]">
                <h4 className="text-sm font-extrabold text-[#3B443B]">
                  التوثيق الرسمي واستلام المدير المناوب
                </h4>
                <span className="text-[11px] font-bold text-[#5A655A]">
                  1. توثيق تلقائي لحساب الموظف/المشرف · 2. توقيع المدير المناوب للاستلام والإغلاق (إلزامي)
                </span>
              </div>

              {/* 1. التوثيق التلقائي لمُعد الحالة (بدون توقيع يدوي) */}
              <div className="p-3.5 rounded-xl bg-white border border-[#D8DFD8] space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[#3B443B]">
                    1){' '}
                    {isCurrentUserSupervisor
                      ? 'مشرف السلامة مُعد الحالة (توثيق تلقائي من الحساب)'
                      : 'موظف السلامة مُعد الحالة (توثيق تلقائي من الحساب)'}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-extrabold bg-[#EEFBF2] text-[#166534] border border-[#BBF7D0]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>مُوثّق تلقائياً بالاسم والرقم</span>
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs bg-[#F8FAF8] rounded-xl p-3 border border-[#E6ECE7]">
                  <div>
                    <span className="text-[10.5px] font-bold text-[#5A655A] block">
                      {isCurrentUserSupervisor ? 'اسم المشرف' : 'اسم الموظف'}
                    </span>
                    <span className="font-extrabold text-[#1F261F]">
                      {currentUser.name}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10.5px] font-bold text-[#5A655A] block">
                      الرقم الوظيفي
                    </span>
                    <span dir="ltr" className="font-mono-tabular font-extrabold text-[#3B443B]">
                      #{currentUser.loginId || currentUser.id}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10.5px] font-bold text-[#5A655A] block">
                      التاريخ والوقت (مكة المكرمة)
                    </span>
                    <span dir="ltr" className="font-mono-tabular font-extrabold text-[#3B443B]">
                      {date} · {time}
                    </span>
                  </div>
                </div>
              </div>

              {/* 2. التوقيع الإلكتروني اليدوي الإلزامي للمدير المناوب للاستلام والإغلاق */}
              <div className="p-3.5 rounded-xl bg-white border border-[#D8DFD8] space-y-3">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-end">
                  <div>
                    <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                      2) اسم المدير المناوب (للاستلام والإغلاق) *
                    </label>
                    <input
                      type="text"
                      value={dutyManagerName}
                      onChange={(e) => setDutyManagerName(e.target.value)}
                      placeholder="اكتب الاسم الكامل للمدير المناوب المستلم"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-[#FFFFFF] text-sm font-bold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#3B443B]">
                        استلام وتأكيد المدير المناوب
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-extrabold ${
                          dutyManagerConfirmed
                            ? 'bg-[#EEFBF2] text-[#1F4D2F] border border-[#4ADE80]/50'
                            : 'bg-[#FFFFFF] text-[#3B443B] border border-[#D8DFD8]'
                        }`}
                      >
                        {dutyManagerConfirmed ? (
                          <ShieldCheck className="w-3.5 h-3.5 text-[#16A34A]" />
                        ) : (
                          <Clock className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {getDutyManagerConfirmationLabel(dutyManagerConfirmed, 'ar')}
                        </span>
                      </span>
                    </div>

                    <label
                      className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl border cursor-pointer select-none transition ${
                        dutyManagerConfirmed
                          ? 'bg-[#EEFBF2] border-[#4ADE80] text-[#1F4D2F]'
                          : 'bg-[#FFFFFF] border-[#D8DFD8] text-[#3B443B] hover:border-[#3B443B]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={dutyManagerConfirmed}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setDutyManagerConfirmed(checked);
                          if (!checked) {
                            setDutyManagerSignature('');
                          }
                        }}
                        className="w-4 h-4 accent-[#3B443B] rounded shrink-0"
                      />
                      <span className="text-xs font-extrabold leading-snug">
                        تم استلام وتأكيد الحالة الإسعافية من قبل المدير المناوب
                      </span>
                    </label>
                  </div>
                </div>

                {dutyManagerConfirmed && (
                  <SignaturePad
                    lang="ar"
                    size="large"
                    label="التوقيع الإلكتروني اليدوي للمدير المناوب للاستلام والإغلاق (إلزامي)"
                    value={dutyManagerSignature}
                    onChange={setDutyManagerSignature}
                  />
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="px-5 py-3 rounded-xl border border-[#D8DFD8] bg-[#FFFFFF] hover:bg-[#F4F6F4] text-[#3B443B] text-sm font-bold cursor-pointer"
              >
                إلغاء
              </button>
              {isDutyManagerApprovalComplete ? (
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#3B443B] text-white text-sm font-extrabold hover:opacity-95 disabled:opacity-60 shadow cursor-pointer"
                >
                  <Plus className="w-4 h-4 text-[#4ADE80]" />
                  <span>
                    {isSubmitting
                      ? 'جاري الحفظ وتوليد الرقم المرجعي...'
                      : 'حفظ وتوثيق الحالة الإسعافية'}
                  </span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#F4F6F4] border border-dashed border-[#CBD5CC] text-xs font-bold text-[#5A665C]">
                  <ShieldCheck className="w-4 h-4 text-[#3B443B] shrink-0" />
                  <span>
                    يرجى إدخال اسم وتأكيد وتوقيع المدير المناوب للاستلام والإغلاق لإظهار زر الحفظ
                  </span>
                </div>
              )}
            </div>
          </section>
        </form>
      )}

      {/* أرشيف الحالات الإسعافية والطبية — جدول تنفيذي منظم + بطاقات للجوال + طباعة A4 */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h3 className="text-base font-extrabold text-[#3B443B] flex items-center gap-2">
            <Stethoscope className="w-5 h-5 text-[#166534]" />
            <span>سجل الحالات الإسعافية والطبية</span>
            <span className="font-mono-tabular text-xs font-bold text-[#5A655A]">
              ({filteredCases.length})
            </span>
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <MonthScopeToggle
              value={monthScope}
              onChange={setMonthScope}
              currentMonthCount={currentMonthCasesCount}
              allCount={medicalCases.length}
            />
            {filterAction !== 'all' && (
              <button
                type="button"
                onClick={() => setFilterAction('all')}
                className="px-3 py-1.5 rounded-xl border border-[#D8DFD8] bg-white hover:bg-[#F4F6F4] text-xs font-bold text-[#3B443B] cursor-pointer"
              >
                عرض جميع الحالات
              </button>
            )}
            {filteredCases.length > 0 && (
              <button
                type="button"
                onClick={() => setIsPrintingLog(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-white text-xs font-extrabold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-[#4ADE80]" />
                <span>طباعة السجل / PDF</span>
              </button>
            )}
          </div>
        </div>

        {filteredCases.length === 0 ? (
          <div className="bg-white p-8 rounded-2xl border border-[#D8DFD8] text-center text-sm font-semibold text-[#5A655A]">
            لا توجد حالات إسعافية مسجلة في هذا التصنيف حالياً.
          </div>
        ) : (
          <>
            {/* عرض الجدول التنفيذي المنظم للشاشات المتوسطة والكبيرة */}
            <div className="hidden lg:block bg-white rounded-2xl border border-[#D8DFD8] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#3B443B] text-white">
                      <th className="px-3.5 py-3 text-start font-extrabold whitespace-nowrap">
                        المرجع والتوقيت
                      </th>
                      <th className="px-3.5 py-3 text-start font-extrabold">
                        المصاب والبيانات الشخصية
                      </th>
                      <th className="px-3.5 py-3 text-start font-extrabold">
                        نوع الحالة وموضع الإصابة
                      </th>
                      <th className="px-3.5 py-3 text-start font-extrabold">
                        الموقع وجهة البلاغ
                      </th>
                      <th className="px-3.5 py-3 text-start font-extrabold">
                        الإجراء والتقييم
                      </th>
                      <th className="px-3.5 py-3 text-start font-extrabold">
                        المدير المناوب
                      </th>
                      <th className="px-3.5 py-3 text-center font-extrabold whitespace-nowrap">
                        الإجراءات
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8EEE9]">
                    {filteredCases.map((mc, idx) => {
                      const sourceLabel = getMedicalReportingSourceLabel(
                        mc.reportingSource,
                        mc.reportingDepartment,
                        mc.reportingSourceOther
                      );
                      const genderLabel = mc.patientGender
                        ? getPatientGenderLabel(mc.patientGender, 'ar')
                        : '';
                      const caseLabel =
                        mc.medicalCaseType || mc.medicalCaseLabel
                          ? getMedicalCaseTypeLabel(
                              mc.medicalCaseType,
                              mc.medicalCaseTypeOther,
                              'ar',
                              mc.medicalCaseLabel
                            )
                          : 'حالة إسعافية';
                      return (
                        <tr
                          key={mc.id}
                          onClick={() => setViewingCase(mc)}
                          className={`transition hover:bg-[#F4F8F4] cursor-pointer ${
                            idx % 2 === 1 ? 'bg-[#FAFCFA]' : 'bg-white'
                          }`}
                        >
                          <td className="px-3.5 py-3 align-top whitespace-nowrap">
                            <p className="font-mono-tabular font-extrabold text-[#3B443B]">
                              {mc.id}
                            </p>
                            <p className="font-mono-tabular text-[11px] font-semibold text-[#5A655A] mt-0.5">
                              {mc.date} · {mc.time}
                            </p>
                            <p className="text-[10.5px] font-semibold text-[#647065] mt-0.5 truncate max-w-[130px]">
                              {mc.createdByName}
                            </p>
                          </td>

                          <td className="px-3.5 py-3 align-top">
                            <p className="font-extrabold text-[#1F261F] text-[13px]">
                              {mc.patientName}
                            </p>
                            <p className="text-[11px] font-semibold text-[#5A655A] mt-0.5">
                              {getPatientTypeLabel(mc.patientType, 'ar')}
                              {genderLabel ? ` · ${genderLabel}` : ''}
                              {mc.patientAge ? ` · ${mc.patientAge}` : ''}
                              {mc.patientNationality
                                ? ` · ${mc.patientNationality}`
                                : ''}
                            </p>
                          </td>

                          <td className="px-3.5 py-3 align-top">
                            <p className="font-extrabold text-[#3B443B]">
                              {caseLabel}
                            </p>
                            {mc.medicalCaseCategory && (
                              <p className="text-[11px] font-semibold text-[#5A655A] mt-0.5">
                                {mc.medicalCaseCategory}
                              </p>
                            )}
                            {mc.injuryBodySite && (
                              <p className="text-[11px] font-bold text-[#166534] mt-0.5">
                                موضع الإصابة: {mc.injuryBodySite}
                              </p>
                            )}
                          </td>

                          <td className="px-3.5 py-3 align-top">
                            <p className="font-bold text-[#1F261F]">
                              الطابق {mc.floor}
                              {mc.roomOrLocation ? ` — ${mc.roomOrLocation}` : ''}
                            </p>
                            <p className="text-[11px] font-semibold text-[#5A655A] mt-0.5">
                              البلاغ: {sourceLabel}
                            </p>
                            {mc.actionTaken === 'transfer' && (
                              <p className="text-[11px] font-bold text-rose-700 mt-0.5">
                                {getHospitalLabel(
                                  mc.transferDestination,
                                  mc.otherHospitalName,
                                  'ar'
                                )}
                              </p>
                            )}
                          </td>

                          <td className="px-3.5 py-3 align-top">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-extrabold border ${
                                mc.actionTaken === 'transfer'
                                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                                  : mc.actionTaken === 'first_aid'
                                    ? 'bg-[#EEF2EE] text-[#3B443B] border-[#D8DFD8]'
                                    : 'bg-[#EEFBF2] text-[#166534] border-[#BBF7D0]'
                              }`}
                            >
                              {getMedicalActionLabel(mc.actionTaken, 'ar')}
                            </span>
                            <p className="text-[11px] font-semibold text-[#5A655A] mt-1">
                              {getPriorityLabelOfficial(mc.caseClassification, 'ar')}
                              {mc.redCrescentNotified ? ' · الهلال الأحمر 997' : ''}
                            </p>
                            {mc.healthStatusAssessment && (
                              <p className="text-[11px] font-bold text-[#3B443B] mt-0.5">
                                {getMedicalHealthStatusLabel(mc.healthStatusAssessment)}
                              </p>
                            )}
                          </td>

                          <td
                            className="px-3.5 py-3 align-top"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <p className="font-extrabold text-[#1F261F] text-xs">
                              {mc.dutyManagerName || 'غير محدد'}
                            </p>
                            <div className="mt-1 flex flex-wrap gap-1">
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-[#EEFBF2] text-[#166534] border border-[#BBF7D0]">
                                ✓ المُعد{mc.employeeSignedById || mc.createdByLoginId ? ` #${mc.employeeSignedById || mc.createdByLoginId}` : ''}
                              </span>
                              {(mc.supervisorSignedByName || mc.supervisorSignature) && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-[#EEFBF2] text-[#166534] border border-[#BBF7D0]">
                                  ✓ المشرف
                                </span>
                              )}
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-extrabold ${
                                  mc.dutyManagerConfirmed && mc.dutyManagerSignature
                                    ? 'bg-[#EEFBF2] text-[#166534] border border-[#BBF7D0]'
                                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                                }`}
                              >
                                {mc.dutyManagerConfirmed && mc.dutyManagerSignature
                                  ? '✓ استلام المناوب'
                                  : '○ بانتظار توقيع المناوب'}
                              </span>
                            </div>
                            {(!mc.dutyManagerSignature || !mc.dutyManagerConfirmed) && (
                              <div className="mt-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpenSignModal(mc)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-[10.5px] font-extrabold cursor-pointer"
                                >
                                  <PenTool className="w-3 h-3" />
                                  <span>توقيع استلام المناوب</span>
                                </button>
                              </div>
                            )}
                          </td>

                          <td
                            className="px-3.5 py-3 align-top"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex flex-wrap items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => setViewingCase(mc)}
                                title="عرض البطاقة الرسمية"
                                className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#F4F6F4] hover:bg-[#3B443B] text-[#3B443B] hover:text-[#4ADE80] transition cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleShareWhatsApp(mc)}
                                title="مشاركة البلاغ في واتساب"
                                className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#EEFBF2] hover:bg-[#4ADE80] text-[#166534] hover:text-[#1A241A] transition cursor-pointer"
                              >
                                <MessageCircle className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onPrintMedicalCase(mc)}
                                title="طباعة / PDF"
                                className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#F4F6F4] hover:bg-[#3B443B] text-[#3B443B] hover:text-[#4ADE80] transition cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                              <SuperAdminRecordActions
                                lang="ar"
                                canManage={canManageRecords}
                                onEdit={() => onAdminEditMedicalCase?.(mc)}
                                onDelete={() => onAdminDeleteMedicalCase?.(mc)}
                                compact
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* عرض البطاقات المنظمة للجوال والأجهزة اللوحية */}
            <div className="grid grid-cols-1 gap-3.5 lg:hidden">
              {filteredCases.map((mc) => {
                const allSubs = [
                  ...(mc.subActions || []),
                  ...(mc.otherSubActionNote ? [mc.otherSubActionNote] : []),
                ];
                const sourceLabel = getMedicalReportingSourceLabel(
                  mc.reportingSource,
                  mc.reportingDepartment,
                  mc.reportingSourceOther
                );
                const genderLabel = mc.patientGender
                  ? getPatientGenderLabel(mc.patientGender, 'ar')
                  : '';
                return (
                  <div
                    key={mc.id}
                    className="bg-white rounded-2xl p-4 border border-[#D8DFD8] space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#E8EEE9]">
                      <div className="flex items-center gap-2 text-xs font-mono-tabular">
                        <span className="font-extrabold text-[#3B443B]">
                          {mc.id}
                        </span>
                        <span className="text-[#CBD5CC]">·</span>
                        <span className="text-[#5A655A]">
                          {mc.date} {mc.time}
                        </span>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-md text-[11px] font-extrabold border ${
                          mc.actionTaken === 'transfer'
                            ? 'bg-rose-50 text-rose-800 border-rose-200'
                            : mc.actionTaken === 'first_aid'
                              ? 'bg-[#EEF2EE] text-[#3B443B] border-[#D8DFD8]'
                              : 'bg-[#EEFBF2] text-[#166534] border-[#BBF7D0]'
                        }`}
                      >
                        {getMedicalActionLabel(mc.actionTaken, 'ar')}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <h4 className="text-sm font-extrabold text-[#1F261F]">
                        {mc.patientName}
                      </h4>
                      <p className="text-xs font-semibold text-[#5A655A]">
                        {getPatientTypeLabel(mc.patientType, 'ar')}
                        {genderLabel ? ` · ${genderLabel}` : ''}
                        {mc.patientAge ? ` · ${mc.patientAge}` : ''}
                        {mc.patientNationality ? ` · ${mc.patientNationality}` : ''}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-[#F8FAF8] rounded-xl p-3 border border-[#E6ECE7]">
                      <div>
                        <span className="text-[10.5px] font-bold text-[#5A655A] block">
                          نوع الحالة
                        </span>
                        <span className="font-extrabold text-[#3B443B]">
                          {getMedicalCaseTypeLabel(
                            mc.medicalCaseType,
                            mc.medicalCaseTypeOther,
                            'ar',
                            mc.medicalCaseLabel
                          )}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10.5px] font-bold text-[#5A655A] block">
                          موضع الإصابة
                        </span>
                        <span className="font-extrabold text-[#1F261F]">
                          {mc.injuryBodySite || 'غير محدد'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10.5px] font-bold text-[#5A655A] block">
                          الموقع
                        </span>
                        <span className="font-bold text-[#1F261F]">
                          الطابق {mc.floor}
                          {mc.roomOrLocation ? ` — ${mc.roomOrLocation}` : ''}
                        </span>
                      </div>
                      <div>
                        <span className="text-[10.5px] font-bold text-[#5A655A] block">
                          جهة البلاغ
                        </span>
                        <span className="font-bold text-[#1F261F]">
                          {sourceLabel}
                        </span>
                      </div>
                    </div>

                    {allSubs.length > 0 && (
                      <p className="text-[11px] font-semibold text-[#166534]">
                        الإجراءات: {allSubs.join(' · ')}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8] text-xs">
                      <div className="min-w-0 space-y-1">
                        <span className="text-[10.5px] font-bold text-[#5A655A] block">
                          التوثيق واستلام المدير المناوب
                        </span>
                        <span className="font-extrabold text-[#1F261F] truncate block">
                          المدير المناوب: {mc.dutyManagerName || 'غير محدد بعد'}
                        </span>
                        <div className="flex flex-wrap gap-1">
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-[#EEFBF2] text-[#166534]">
                            ✓ المُعد{mc.employeeSignedById || mc.createdByLoginId ? ` #${mc.employeeSignedById || mc.createdByLoginId}` : ''}
                          </span>
                          {(mc.supervisorSignedByName || mc.supervisorSignature) && (
                            <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-[#EEFBF2] text-[#166534]">
                              ✓ المشرف
                            </span>
                          )}
                          <span className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${mc.dutyManagerSignature && mc.dutyManagerConfirmed ? 'bg-[#EEFBF2] text-[#166534]' : 'bg-amber-50 text-amber-800'}`}>
                            {mc.dutyManagerSignature && mc.dutyManagerConfirmed ? '✓ استلام المناوب' : '○ بانتظار توقيع المناوب'}
                          </span>
                        </div>
                      </div>
                      {!mc.dutyManagerSignature || !mc.dutyManagerConfirmed ? (
                        <button
                          type="button"
                          onClick={() => handleOpenSignModal(mc)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#16A34A] text-white text-[11px] font-extrabold cursor-pointer shrink-0"
                        >
                          <PenTool className="w-3 h-3" />
                          <span>توقيع استلام المناوب</span>
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEFBF2] text-[#166534] border border-[#BBF7D0] text-[10.5px] font-extrabold shrink-0">
                          <ShieldCheck className="w-3 h-3" />
                          <span>مستلم ومغلق</span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E8EEE9]">
                      <span className="text-[11px] font-semibold text-[#5A655A]">
                        المُعد:{' '}
                        <strong className="text-[#1F261F]">
                          {mc.createdByName}
                        </strong>
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewingCase(mc)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D8DFD8] bg-white text-[#3B443B] text-xs font-bold cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>عرض</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleShareWhatsApp(mc)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#3B443B] text-white text-xs font-extrabold cursor-pointer"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-[#4ADE80]" />
                          <span>واتساب</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onPrintMedicalCase(mc)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#D8DFD8] bg-white text-[#3B443B] text-xs font-bold cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>طباعة</span>
                        </button>
                        <SuperAdminRecordActions
                          lang="ar"
                          canManage={canManageRecords}
                          onEdit={() => onAdminEditMedicalCase?.(mc)}
                          onDelete={() => onAdminDeleteMedicalCase?.(mc)}
                          compact
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* بوابة طباعة سجل الحالات الإسعافية بتنسيق A4 الرسمي */}
        <PullmanLogTablePrintPortal
          open={isPrintingLog}
          onClose={() => setIsPrintingLog(false)}
          titleAr="سجل الحالات الإسعافية والطبية"
          subtitleAr="كشف رسمي موثق لجميع الحالات الإسعافية والخدمات الطبية — فندق بولمان زمزم مكة"
          preparedByName={currentUser.name}
          stats={[
            { label: 'إجمالي الحالات', value: stats.total },
            { label: 'نقل للمستشفى', value: stats.transfers, tone: 'red' },
            { label: 'إسعافات أولية', value: stats.firstAid },
            { label: 'تقديم خدمة طبية', value: stats.medicalService, tone: 'green' },
          ]}
          columns={[
            { key: 'ref', label: 'المرجع والتوقيت', mono: true },
            { key: 'patient', label: 'المصاب (الجنس / العمر / الجنسية)' },
            { key: 'condition', label: 'نوع الحالة وموضع الإصابة' },
            { key: 'location', label: 'الموقع وجهة البلاغ' },
            { key: 'action', label: 'الإجراء والتقييم الصحي' },
            { key: 'duty', label: 'المدير المناوب' },
          ]}
          rows={filteredCases.map<PrintLogRow>((mc) => {
            const genderAr = mc.patientGender
              ? getPatientGenderLabel(mc.patientGender, 'ar')
              : 'غير محدد';
            const caseLabel = getMedicalCaseTypeLabel(
              mc.medicalCaseType,
              mc.medicalCaseTypeOther,
              'ar',
              mc.medicalCaseLabel
            );
            const sourceLabel = getMedicalReportingSourceLabel(
              mc.reportingSource,
              mc.reportingDepartment,
              mc.reportingSourceOther
            );
            return {
              id: mc.id,
              cells: {
                ref: `${mc.id}\n${mc.date} ${mc.time}`,
                patient: `${mc.patientName} (${getPatientTypeLabel(mc.patientType, 'ar')} · ${genderAr}${mc.patientAge ? ` · ${mc.patientAge}` : ''}${mc.patientNationality ? ` · ${mc.patientNationality}` : ''})`,
                condition: `${caseLabel}${mc.injuryBodySite ? ` — موضع الإصابة: ${mc.injuryBodySite}` : ''}`,
                location: `الطابق ${mc.floor}${mc.roomOrLocation ? ` — ${mc.roomOrLocation}` : ''} (${sourceLabel})`,
                action: `${getMedicalActionLabel(mc.actionTaken, 'ar')}${mc.healthStatusAssessment ? ` · ${getMedicalHealthStatusLabel(mc.healthStatusAssessment)}` : ''}`,
                duty: `${mc.dutyManagerName || 'غير محدد'} (${getDutyManagerConfirmationLabel(Boolean(mc.dutyManagerConfirmed), 'ar')})`,
              },
            };
          })}
        />
      </section>

      {/* نافذة تفاصيل الحالة الإسعافية — بطاقة بولمان الرسمية الموحدة */}
      {viewingCase && (
        <div
          dir="rtl"
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
          onClick={() => setViewingCase(null)}
        >
          <div
            className="bg-[#F4F6F4] rounded-2xl border border-[#D5DDD6] shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top Utility Bar */}
            <div className="flex items-center justify-between px-5 py-3 bg-[#3B443B] text-white border-b-2 border-[#4ADE80]">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                  بطاقة الحالة الإسعافية الرسمية ({viewingCase.id})
                </h3>
                <p className="text-[11px] text-white/80 font-mono-tabular">
                  {viewingCase.date} · {viewingCase.time}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    const target = viewingCase;
                    setViewingCase(null);
                    handleOpenSignModal(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-extrabold cursor-pointer"
                >
                  <PenTool className="w-3.5 h-3.5 text-[#4ADE80]" />
                  <span>تحديث التأكيد / التوقيع</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewingCase(null)}
                  aria-label="إغلاق"
                  className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Unified Official Pullman Report Card Body */}
            <div className="p-4 sm:p-5 overflow-y-auto flex-1">
              <OfficialPullmanReportCard
                data={buildMedicalCaseOfficialCard(viewingCase)}
              />
            </div>

            {/* Export & Actions Footer */}
            <div className="px-5 py-3.5 border-t border-[#D4E0D8] bg-white flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {(!viewingCase.dutyManagerSignature ||
                  !viewingCase.dutyManagerConfirmed) && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = viewingCase;
                      setViewingCase(null);
                      handleOpenSignModal(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-xs font-extrabold cursor-pointer"
                  >
                    <PenTool className="w-4 h-4" />
                    <span>توقيع / تأكيد المناوب</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const blob = await generateMedicalCaseCardBlob(
                        viewingCase,
                        'ar'
                      );
                      triggerBlobDownload(
                        blob,
                        `pullman-medical-${viewingCase.id}.png`
                      );
                      onToast?.(
                        'تم حفظ بطاقة الحالة الإسعافية كصورة للواتساب (PNG).',
                        'success'
                      );
                    } catch {
                      onToast?.(
                        'تعذر تصدير الصورة حالياً، يرجى المحاولة مرة أخرى.',
                        'warning'
                      );
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#5CE68C] text-[#1F261F] text-xs font-extrabold cursor-pointer shadow-xs"
                >
                  <Download className="w-4 h-4" />
                  <span>حفظ كصورة للواتساب (PNG)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const target = viewingCase;
                    setViewingCase(null);
                    handleShareWhatsApp(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#EEFBF2] hover:bg-[#DCFCE7] text-[#1F261F] border border-[#4ADE80] text-xs font-extrabold cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4 text-[#16A34A]" />
                  <span>مشاركة في واتساب</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const target = viewingCase;
                    setViewingCase(null);
                    onPrintMedicalCase(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold cursor-pointer shadow-xs"
                >
                  <Printer className="w-4 h-4 text-[#4ADE80]" />
                  <span>طباعة / PDF</span>
                </button>

                <button
                  type="button"
                  onClick={() => setViewingCase(null)}
                  className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  إغلاق
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* نافذة تأكيد وتوقيع المدير المناوب للاستلام والإغلاق */}
      {signingCase && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  استلام وتوقيع المدير المناوب للحالة الإسعافية ({signingCase.id})
                </h3>
                <p className="text-[11px] text-slate-500 font-semibold mt-0.5">
                  توثيق تلقائي لحساب الموظف/المشرف · توقيع المدير المناوب اليدوي للاستلام والإغلاق
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSigningCase(null)}
                aria-label="إغلاق"
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 1. بيانات مُعد الحالة (توثيق تلقائي — بدون توقيع يدوي) */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-800">
                  1) مُعد الحالة (توثيق تلقائي):{' '}
                  {signingCase.employeeSignedByName || signingCase.createdByName}
                  {signingCase.employeeSignedById || signingCase.createdByLoginId
                    ? ` (#${signingCase.employeeSignedById || signingCase.createdByLoginId})`
                    : ''}
                </span>
                <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-50 text-emerald-700">
                  مُوثّق تلقائياً
                </span>
              </div>
              <p className="text-[11px] font-semibold text-slate-500 font-mono-tabular">
                {signingCase.date} · {signingCase.time}
              </p>
              {signingCase.employeeSignature && (
                <div className="pt-1">
                  <img
                    src={signingCase.employeeSignature}
                    alt="توقيع محفوظ مسبقاً"
                    className="h-12 object-contain border border-slate-200 rounded-lg bg-white px-2 py-1"
                  />
                </div>
              )}
            </div>

            {/* 2. توثيق مشرف السلامة (إن وُجد أو للمشرف المسجل حالياً — نصي تلقائي بدون مربع توقيع) */}
            {(signingCase.supervisorSignedByName ||
              signingCase.supervisorSignature ||
              isCurrentUserSupervisor) && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-slate-800">
                    2) توثيق مشرف السلامة (نصي تلقائي من الحساب)
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                      signingCase.supervisorSignedByName || modalSupervisorAck
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {signingCase.supervisorSignedByName
                      ? `${signingCase.supervisorSignedByName}${signingCase.supervisorSignedById ? ` (#${signingCase.supervisorSignedById})` : ''}`
                      : modalSupervisorAck
                        ? `${currentUser.name} (#${currentUser.loginId})`
                        : 'اختياري'}
                  </span>
                </div>
                {!signingCase.supervisorSignedByName && isCurrentUserSupervisor && (
                  <label className="flex items-center gap-2.5 px-3 py-2 rounded-xl border border-slate-300 bg-white cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={modalSupervisorAck}
                      onChange={(e) => setModalSupervisorAck(e.target.checked)}
                      className="w-4 h-4 accent-emerald-600 rounded"
                    />
                    <span className="text-xs font-extrabold text-slate-800">
                      تدوين مراجعة مشرف السلامة: {currentUser.name} (#{currentUser.loginId})
                    </span>
                  </label>
                )}
                {signingCase.supervisorSignature && (
                  <div className="pt-1">
                    <img
                      src={signingCase.supervisorSignature}
                      alt="توقيع مشرف محفوظ مسبقاً"
                      className="h-12 object-contain border border-slate-200 rounded-lg bg-white px-2 py-1"
                    />
                  </div>
                )}
              </div>
            )}

            {/* 3. التوقيع الإلكتروني اليدوي للمدير المناوب للاستلام والإغلاق (إلزامي) */}
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div>
                <label className="block text-xs font-extrabold text-slate-800 mb-1.5">
                  اسم المدير المناوب (للاستلام والإغلاق) *
                </label>
                <input
                  type="text"
                  value={modalDutyName}
                  onChange={(e) => setModalDutyName(e.target.value)}
                  placeholder="أدخل الاسم الكامل للمدير المناوب المستلم"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-bold"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-700">
                    حالة استلام المدير المناوب:
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-extrabold ${
                      modalDutyConfirmed
                        ? 'bg-[#EEFBF2] text-[#1F4D2F] border border-[#4ADE80]/50'
                        : 'bg-[#F4F6F4] text-[#3B443B] border border-[#D8DFD8]'
                    }`}
                  >
                    {modalDutyConfirmed ? (
                      <ShieldCheck className="w-3.5 h-3.5" />
                    ) : (
                      <Clock className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {getDutyManagerConfirmationLabel(modalDutyConfirmed, 'ar')}
                    </span>
                  </span>
                </div>
                <label
                  className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xl border cursor-pointer select-none transition ${
                    modalDutyConfirmed
                      ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                      : 'bg-white border-slate-300 text-slate-800'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={modalDutyConfirmed}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setModalDutyConfirmed(checked);
                      if (!checked) {
                        setModalDutySignature('');
                      }
                    }}
                    className="w-4 h-4 accent-emerald-600 rounded shrink-0"
                  />
                  <span className="text-xs font-extrabold">
                    تم استلام وتأكيد الحالة من قبل المدير المناوب
                  </span>
                </label>
              </div>

              {modalDutyConfirmed && (
                <SignaturePad
                  lang="ar"
                  size="large"
                  label="التوقيع الإلكتروني اليدوي للمدير المناوب للاستلام والإغلاق (إلزامي)"
                  value={modalDutySignature}
                  onChange={setModalDutySignature}
                />
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSigningCase(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold cursor-pointer"
              >
                إلغاء
              </button>
              {isModalDutyApprovalComplete ? (
                <button
                  type="button"
                  onClick={handleConfirmDutySign}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>حفظ الاستلام والتوقيع</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F4F6F4] border border-dashed border-[#CBD5CC] text-[11px] font-bold text-[#5A665C]">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#3B443B] shrink-0" />
                  <span>
                    يرجى إدخال اسم المدير المناوب وتأكيد الاستلام ورسم التوقيع للحفظ
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* نافذة مشاركة البلاغ المصور في واتساب */}
      <MedicalCaseWhatsAppModal
        lang="ar"
        medicalCase={sharingCase}
        onClose={() => setSharingCase(null)}
        onToast={onToast}
      />
    </div>
  );
}
