import {
  getInspectionFrequencyLabel,
  inferTaskInspectionFrequency,
} from '../constants';
import { localizeAreaLabel, localizeZoneLabel } from '../i18n';
import {
  computeAttendanceSummary,
  getEntryReasonText,
  isPresentEntry,
} from './attendanceHelpers';
import type {
  AttendanceStatus,
  EquipmentCustodyStatus,
  HseReport,
  HseTask,
  Language,
  MedicalActionType,
  MedicalCase,
  MedicalCaseTypeKey,
  MedicalHealthStatusKey,
  MedicalHospitalKey,
  MedicalPatientType,
  MedicalReportingDepartmentKey,
  MedicalReportingSourceKey,
  SeverityLevel,
  ShiftAttendanceRecord,
  ShiftHandoverRecord,
  ShiftType,
  SupervisorDailyReport,
} from '../types';
import { stripAiNoise } from './localTextEngine';
import {
  getActionStatusLabel,
  resolveReportCardMetadata,
} from './unifiedWorkflow';

export const WHATSAPP_UNIFIED_HEADER =
  '*فندق بولمان زمزم مكة | إدارة السلامة (HSE)*';

interface RoutineWhatsAppFields {
  typeTitle: string;
  refId: string;
  scope: string;
  statusOrParty: string;
  staffName: string;
}

/**
 * Shared concise 5-line WhatsApp format for ALL routine & operational HSE modules.
 * Prevents WhatsApp truncation while directing recipients to the attached Pullman PNG card.
 */
function formatRoutineFiveLineWhatsApp({
  typeTitle,
  refId,
  scope,
  statusOrParty,
  staffName,
}: RoutineWhatsAppFields): string {
  return [
    '*فندق بولمان زمزم مكة | إدارة السلامة (HSE)*',
    `*النوع:* ${typeTitle} (\`${refId}\`)`,
    `*الموقع / النطاق:* ${scope}`,
    `*الحالة / الجهة:* ${statusOrParty}`,
    `*بواسطة:* ${staffName || 'فريق السلامة'} — (التفاصيل الكاملة في البطاقة المرفقة)`,
  ].join('\n');
}

const KEY_LABELS_AR: Record<string, string> = {
  // Patient / person type
  guest: 'نزيل',
  staff: 'موظف',
  visitor: 'زائر',
  // Medical actions
  transfer: 'نقل إسعافي للمستشفى',
  first_aid: 'إسعافات أولية موضعية',
  medical_service: 'تقديم خدمة طبية',
  // Hospitals
  hospital_ajyad: 'مستشفى أجياد للطوارئ',
  hospital_jiwar: 'مستشفى جوار',
  hospital_king_faisal: 'مستشفى الملك فيصل',
  hospital_al_noor: 'مستشفى النور التخصصي',
  hospital_al_bait: 'مستشفى البيت الطبي',
  hospital_other: 'مستشفى آخر',
  none: 'لا يوجد (علاج / خدمة بالموقع)',
  // Priorities & severities
  high: 'عاجلة',
  medium: 'متوسطة',
  low: 'اعتيادية',
  normal: 'اعتيادية',
  // Shifts (9-hour Pullman operational shifts — Asia/Riyadh)
  morning: 'الوردية الصباحية (08:00 - 17:00)',
  evening: 'الوردية المسائية (15:00 - 00:00)',
  night: 'الوردية الليلية (23:00 - 08:00)',
  // Attendance statuses
  auto_present: 'حاضر آلي',
  manual_present: 'حاضر يدوي',
  unmarked: 'بانتظار التحضير',
  present: 'حاضر',
  absent: 'غائب',
  official_leave: 'إجازة رسمية',
  sick_leave: 'إجازة مرضية',
  day_off: 'راحة',
  // Report categories
  report: 'تقرير سلامة يومي',
  incident: 'بلاغ حالة سلامة',
  inspection: 'جولة تفتيش ميدانية',
  // Workflow statuses
  open: 'قيد التنفيذ',
  completed_by_staff: 'منجزة من المُكلَّف — بانتظار اعتماد المدير',
  pending_supervisor: 'بانتظار الاعتماد',
  approved_by_supervisor: 'معتمد رسمياً',
};

const KEY_LABELS_EN: Record<string, string> = {
  guest: 'Guest',
  staff: 'Staff',
  visitor: 'Visitor',
  transfer: 'Ambulance Transfer to Hospital',
  first_aid: 'On-Site First Aid',
  medical_service: 'Medical Service Assistance',
  hospital_ajyad: 'Ajyad Emergency Hospital',
  hospital_jiwar: 'Jiwar Hospital',
  hospital_king_faisal: 'King Faisal Hospital',
  hospital_al_noor: 'Al-Noor Specialist Hospital',
  hospital_al_bait: 'Al Bait Medical Hospital',
  hospital_other: 'Other Hospital',
  none: 'N/A (On-site care)',
  high: 'Urgent',
  medium: 'Medium',
  low: 'Normal',
  normal: 'Normal',
  morning: 'Morning Shift (08:00 - 17:00)',
  evening: 'Evening Shift (15:00 - 00:00)',
  night: 'Night Shift (23:00 - 08:00)',
  auto_present: 'Auto Present',
  manual_present: 'Manual Present',
  unmarked: 'Unmarked',
  present: 'Present',
  absent: 'Absent',
  official_leave: 'Official Leave',
  sick_leave: 'Sick Leave',
  day_off: 'Day Off',
  report: 'Safety Report',
  incident: 'Safety Incident',
  inspection: 'Floor Safety Inspection',
  open: 'In Progress',
  completed_by_staff: 'Completed by Assignee — Awaiting Approval',
  pending_supervisor: 'Pending Approval',
  approved_by_supervisor: 'Approved',
};

export function translateSystemKey(
  key: string | undefined,
  lang: Language = 'ar'
): string {
  if (!key) return '—';
  const normalized = key.trim().toLowerCase();
  if (lang === 'en') {
    return KEY_LABELS_EN[normalized] || key;
  }
  return KEY_LABELS_AR[normalized] || key;
}

export function getPatientTypeLabel(
  type: MedicalPatientType,
  lang: Language = 'ar'
): string {
  return translateSystemKey(type, lang);
}

export function getMedicalActionLabel(
  action: MedicalActionType,
  lang: Language = 'ar'
): string {
  return translateSystemKey(action, lang);
}

export const MEDICAL_REPORTING_SOURCE_OPTIONS: Array<{
  value: MedicalReportingSourceKey;
  ar: string;
}> = [
  { value: 'hotel_call_center', ar: 'الكول سنتر للفندق' },
  { value: 'duty_manager', ar: 'المدير المناوب' },
  { value: 'hotel_department', ar: 'قسم في الفندق' },
  { value: 'other', ar: 'أخرى' },
];

export const MEDICAL_REPORTING_DEPARTMENT_OPTIONS: Array<{
  value: MedicalReportingDepartmentKey;
  ar: string;
}> = [
  { value: 'reception', ar: 'الاستقبال' },
  { value: 'housekeeping', ar: 'التدبير الفندقي' },
  { value: 'security', ar: 'الأمن' },
  { value: 'maintenance', ar: 'الصيانة' },
  { value: 'restaurants', ar: 'المطاعم' },
  { value: 'other', ar: 'أخرى' },
];

export function getMedicalReportingSourceLabel(
  source?: MedicalReportingSourceKey,
  department?: MedicalReportingDepartmentKey,
  otherText?: string
): string {
  if (!source) return 'غير محدد';
  if (source === 'hotel_department') {
    const deptFound = MEDICAL_REPORTING_DEPARTMENT_OPTIONS.find(
      (d) => d.value === department
    );
    const custom = otherText?.trim();
    if (department === 'other' && custom) {
      return `قسم في الفندق — ${custom}`;
    }
    if (deptFound) {
      return `قسم في الفندق — ${deptFound.ar}`;
    }
    return 'قسم في الفندق';
  }
  if (source === 'other') {
    const custom = otherText?.trim();
    return custom || 'أخرى';
  }
  const found = MEDICAL_REPORTING_SOURCE_OPTIONS.find(
    (opt) => opt.value === source
  );
  return found ? found.ar : 'غير محدد';
}

export const MEDICAL_CASE_TYPE_OPTIONS: Array<{
  value: MedicalCaseTypeKey;
  ar: string;
  en: string;
}> = [
  {
    value: 'fainting_dizziness',
    ar: 'حالة إغماء / دوخة',
    en: 'حالة إغماء / دوخة',
  },
  {
    value: 'blood_sugar',
    ar: 'هبوط أو ارتفاع مستوى السكر',
    en: 'هبوط أو ارتفاع مستوى السكر',
  },
  {
    value: 'blood_pressure',
    ar: 'ارتفاع أو انخفاض ضغط الدم',
    en: 'ارتفاع أو انخفاض ضغط الدم',
  },
  {
    value: 'shortness_of_breath',
    ar: 'ضيق في التنفس / أزمة ربو',
    en: 'ضيق في التنفس / أزمة ربو',
  },
  {
    value: 'chest_pain',
    ar: 'ألم في الصدر / اشتباه حالة قلبية',
    en: 'ألم في الصدر / اشتباه حالة قلبية',
  },
  {
    value: 'injury_wound',
    ar: 'جرح سطحي أو عميق / نزيف',
    en: 'جرح سطحي أو عميق / نزيف',
  },
  {
    value: 'fall_fracture',
    ar: 'سقوط / اشتباه كسر أو التواء',
    en: 'سقوط / اشتباه كسر أو التواء',
  },
  {
    value: 'burn',
    ar: 'حرق بسيط / إجهاد حراري',
    en: 'حرق بسيط / إجهاد حراري',
  },
  {
    value: 'general_fatigue',
    ar: 'وعكة صحية عامة / طلب مساعدة طبية',
    en: 'وعكة صحية عامة / طلب مساعدة طبية',
  },
  {
    value: 'other',
    ar: 'حالة طارئة أخرى',
    en: 'حالة طارئة أخرى',
  },
];

export function getMedicalCaseTypeLabel(
  caseType?: MedicalCaseTypeKey,
  otherText?: string,
  _lang: Language = 'ar',
  explicitLabel?: string
): string {
  const cleanOther = otherText?.trim();
  const cleanExplicit = explicitLabel?.trim();
  if (caseType === 'other' && cleanOther) {
    return cleanOther;
  }
  if (cleanExplicit) {
    return cleanExplicit;
  }
  if (!caseType) {
    return 'غير محدد';
  }
  if (caseType === 'blood_sugar_pressure') {
    return 'ارتفاع أو انخفاض السكر أو الضغط';
  }
  if (caseType === 'other') {
    return cleanOther || 'حالة طارئة أخرى';
  }
  const found = MEDICAL_CASE_TYPE_OPTIONS.find((opt) => opt.value === caseType);
  if (!found) return caseType;
  return found.ar;
}

export function getMedicalCaseTypeBilingual(
  caseType?: MedicalCaseTypeKey,
  otherText?: string
): string {
  return getMedicalCaseTypeLabel(caseType, otherText, 'ar');
}

export const MEDICAL_HEALTH_STATUS_OPTIONS: Array<{
  value: MedicalHealthStatusKey;
  ar: string;
}> = [
  {
    value: 'stable_no_transfer',
    ar: 'مستقرة (لا تستدعي النقل)',
  },
  {
    value: 'stable_recommend_hospital',
    ar: 'مستقرة مع التوصية بمراجعة المستشفى',
  },
  {
    value: 'unstable_urgent_transfer',
    ar: 'غير مستقرة / تتطلب نقلاً إسعافياً عاجلاً',
  },
  {
    value: 'critical',
    ar: 'حرجة',
  },
  {
    value: 'refused_ambulance_personal_responsibility',
    ar: 'رفض استدعاء الإسعاف والنقل للمستشفى على مسؤوليته الشخصية',
  },
];

export function getMedicalHealthStatusLabel(
  status?: MedicalHealthStatusKey | ''
): string {
  if (!status) return 'لم يُحدد بعد';
  const found = MEDICAL_HEALTH_STATUS_OPTIONS.find(
    (opt) => opt.value === status
  );
  return found ? found.ar : 'لم يُحدد بعد';
}

export interface AutoArabicMedicalDetailsInput {
  reportingSource?: MedicalReportingSourceKey;
  reportingDepartment?: MedicalReportingDepartmentKey;
  reportingSourceOther?: string;
  medicalCaseCategory?: string;
  medicalCaseLabel?: string;
  medicalCaseType?: MedicalCaseTypeKey | '';
  medicalCaseTypeOther?: string;
  patientType: MedicalPatientType;
  patientGender?: 'male' | 'female' | '';
  patientAge?: string;
  patientNationality?: string;
  injuryBodySite?: string;
  floor: string;
  roomOrLocation?: string;
  caseClassification: SeverityLevel;
  actionTaken: MedicalActionType;
  subActions?: string[];
  otherSubActionNote?: string;
  healthStatusAssessment?: MedicalHealthStatusKey | '';
  redCrescentNotified?: boolean;
  transferDestination?: MedicalHospitalKey;
  otherHospitalName?: string;
  dutyManagerName?: string;
}

export const MEDICAL_INJURY_BODY_SITE_OTHER_VALUE = 'أخرى (تحديد يدوي)';

export const MEDICAL_INJURY_BODY_SITE_OPTIONS: string[] = [
  'الرأس / الوجه',
  'اليد / الأصابع / الذراع',
  'القدم / الساق / الكاحل',
  'الظهر / الكتف / الرقبة',
  'الصدر / البطن',
  MEDICAL_INJURY_BODY_SITE_OTHER_VALUE,
];

export function getPatientGenderLabel(
  gender?: 'male' | 'female' | '',
  lang: Language = 'ar'
): string {
  if (gender === 'male') return lang === 'ar' ? 'ذكر' : 'Male';
  if (gender === 'female') return lang === 'ar' ? 'أنثى' : 'Female';
  return lang === 'ar' ? 'غير محدد' : 'Not Specified';
}

export function buildAutoArabicMedicalDetails(
  input: AutoArabicMedicalDetailsInput
): string {
  const sourceLabel = input.reportingSource
    ? getMedicalReportingSourceLabel(
        input.reportingSource,
        input.reportingDepartment,
        input.reportingSourceOther
      )
    : 'لم يُحدد بعد';

  const specificCaseLabel =
    input.medicalCaseType || input.medicalCaseLabel?.trim()
      ? getMedicalCaseTypeLabel(
          input.medicalCaseType || undefined,
          input.medicalCaseTypeOther,
          'ar',
          input.medicalCaseLabel
        )
      : '';
  const caseTypeLabel = specificCaseLabel
    ? input.medicalCaseCategory?.trim()
      ? `${input.medicalCaseCategory.trim()} — ${specificCaseLabel}`
      : specificCaseLabel
    : 'لم يُحدد بعد';

  const patientTypeLabel = getPatientTypeLabel(input.patientType, 'ar');

  const locationLabel = [
    input.floor ? `الطابق ${input.floor}` : '',
    input.roomOrLocation?.trim() || '',
  ]
    .filter(Boolean)
    .join(' — ') || 'غير محدد';

  const severityLabel =
    input.caseClassification === 'high'
      ? 'عاجلة (طارئة)'
      : input.caseClassification === 'medium'
        ? 'متوسطة'
        : 'اعتيادية (بسيطة)';

  const actionLabel = getMedicalActionLabel(input.actionTaken, 'ar');

  const allSubs = [
    ...(input.subActions || []).map((s) => s.trim()).filter(Boolean),
    ...(input.otherSubActionNote?.trim()
      ? [input.otherSubActionNote.trim()]
      : []),
  ];

  const subsClause =
    allSubs.length > 0 ? ` وشمل ذلك: (${allSubs.join('، ')})` : '';

  const hospitalLabel =
    input.actionTaken === 'transfer'
      ? getHospitalLabel(
          input.transferDestination,
          input.otherHospitalName,
          'ar'
        )
      : '';

  let externalClause = '';
  if (input.redCrescentNotified && hospitalLabel) {
    externalClause = `، مع إشعار هيئة الهلال الأحمر السعودي 997 ونقل الحالة إلى ${hospitalLabel}`;
  } else if (input.redCrescentNotified) {
    externalClause = '، مع إشعار هيئة الهلال الأحمر السعودي 997';
  } else if (hospitalLabel) {
    externalClause = `، ونقل الحالة إلى ${hospitalLabel}`;
  }

  const healthAssessmentLabel = getMedicalHealthStatusLabel(
    input.healthStatusAssessment
  );
  const dmLabel = input.dutyManagerName?.trim() || 'لم يُحدد بعد';

  const demographicsParts = [
    input.patientGender
      ? `الجنس: ${getPatientGenderLabel(input.patientGender, 'ar')}`
      : '',
    input.patientAge?.trim() ? `العمر: ${input.patientAge.trim()}` : '',
    input.patientNationality?.trim()
      ? `الجنسية: ${input.patientNationality.trim()}`
      : '',
  ].filter(Boolean);
  const demographicsClause =
    demographicsParts.length > 0 ? ` (${demographicsParts.join(' — ')})` : '';

  const bodySiteClause = input.injuryBodySite?.trim()
    ? ` — موضع الإصابة: (${input.injuryBodySite.trim()})`
    : '';

  return `ورد بلاغ من (${sourceLabel}) بشأن حالة (${caseTypeLabel})${bodySiteClause} لـ (${patientTypeLabel})${demographicsClause} في (${locationLabel}) بتصنيف (${severityLabel})، وتمت مباشرة الحالة واتخاذ الإجراء اللازم: (${actionLabel})${subsClause}${externalClause}، وتم تقييم الحالة الصحية للمصاب بأنها: (${healthAssessmentLabel})، وتم إبلاغ المدير المناوب / ${dmLabel}.`;
}

export function getDutyManagerConfirmationLabel(
  confirmed?: boolean,
  lang: Language = 'ar'
): string {
  if (confirmed) {
    return lang === 'ar' ? 'مؤكد' : 'Confirmed';
  }
  return lang === 'ar' ? 'بانتظار التأكيد' : 'Pending Confirmation';
}

export function getHospitalLabel(
  hospital?: MedicalHospitalKey,
  otherName?: string,
  lang: Language = 'ar'
): string {
  if (!hospital || hospital === 'none') {
    return translateSystemKey('none', lang);
  }
  if (hospital === 'hospital_other' && otherName?.trim()) {
    return otherName.trim();
  }
  return translateSystemKey(hospital, lang);
}

export function getPriorityLabelOfficial(
  level: SeverityLevel | 'normal',
  lang: Language = 'ar'
): string {
  return translateSystemKey(level, lang);
}

export function getAttendanceLabelOfficial(
  status: AttendanceStatus,
  lang: Language = 'ar'
): string {
  return translateSystemKey(status, lang);
}

export const WHOLE_HOUR_OPTIONS: string[] = Array.from(
  { length: 24 },
  (_, hour) => `${String(hour).padStart(2, '0')}:00`
);

export function normalizeWholeHour(
  raw?: string,
  fallback = '07:00'
): string {
  const clean = (raw || '').trim();
  const match = clean.match(/^(\d{1,2})/);
  if (!match) return fallback;
  const hour = Number(match[1]);
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) return fallback;
  return `${String(hour).padStart(2, '0')}:00`;
}

/**
 * Automatically calculates Check-out Time by adding exactly +9 hours to a whole-hour Check-in Time.
 */
export function computeWholeHourCheckout(checkInHour: string): string {
  const clean = normalizeWholeHour(checkInHour, '07:00');
  const startHour = Number(clean.slice(0, 2));
  const endHour = (startHour + 9) % 24;
  return `${String(endHour).padStart(2, '0')}:00`;
}

export function getDefaultShiftHours(shift?: ShiftType): {
  from: string;
  to: string;
} {
  if (shift === 'evening') return { from: '15:00', to: '00:00' };
  if (shift === 'night') return { from: '23:00', to: '08:00' };
  return { from: '08:00', to: '17:00' };
}

export interface ShiftSummaryCountsInput {
  present: number;
  substitute?: number;
  offLeave?: number;
  sickLeave?: number;
  absent?: number;
}

/**
 * Automatic Arabic-Only Operational Shift Summary dynamically inserting real-time counts
 * directly from the displayed shift cards (`حاضر`، `بديل`، `إجازة / راحة`، `إجازة مرضية`، `غائب`).
 */
export function buildAutoArabicShiftSummary(
  input: number | ShiftSummaryCountsInput
): string {
  const present = Math.max(
    0,
    Math.floor(Number(typeof input === 'number' ? input : input.present) || 0)
  );
  const substitute =
    typeof input === 'number'
      ? 0
      : Math.max(0, Math.floor(Number(input.substitute) || 0));
  const offLeave =
    typeof input === 'number'
      ? 0
      : Math.max(0, Math.floor(Number(input.offLeave) || 0));
  const sickLeave =
    typeof input === 'number'
      ? 0
      : Math.max(0, Math.floor(Number(input.sickLeave) || 0));
  const absent =
    typeof input === 'number'
      ? 0
      : Math.max(0, Math.floor(Number(input.absent) || 0));

  const onDutyTotal = present + substitute;
  const breakdownParts: string[] = [
    `حاضر: ${present}`,
    `بديل: ${substitute}`,
    `إجازة / راحة: ${offLeave}`,
    `إجازة مرضية: ${sickLeave}`,
    `غائب: ${absent}`,
  ];

  return `تم استلام الوردية وتوزيع الكادر المتواجد على رأس العمل (إجمالي المباشرين: ${onDutyTotal} — ${breakdownParts.join(' · ')}) على النقاط والمواقع التشغيلية. جرى التشييك الميداني على مداخل ومخارج الطوارئ، أنظمة الإنذار ومكافحة الحريق، ومسارات الإخلاء، مع متابعة سير العمل والالتزام باشتراطات السلامة والصحة المهنية في جميع مرافق الفندق، والوضع العام مستقر وتحت المتابعة المستمرة.`;
}

export function cleanMessageBody(raw: string | undefined): string {
  return stripAiNoise(raw || '')
    .replace(/\*{2,}/g, '')
    .trim();
}

/**
 * 1. Medical & Emergency Cases — Concise Pure Arabic WhatsApp Caption
 */
export function buildMedicalCaseWhatsAppText(
  mc: MedicalCase,
  _lang: Language = 'ar'
): string {
  const reportingSourceAr = getMedicalReportingSourceLabel(
    mc.reportingSource,
    mc.reportingDepartment,
    mc.reportingSourceOther
  );
  const patientTypeAr = getPatientTypeLabel(mc.patientType, 'ar');
  const specificCaseTypeAr = getMedicalCaseTypeLabel(
    mc.medicalCaseType,
    mc.medicalCaseTypeOther,
    'ar',
    mc.medicalCaseLabel
  );
  const caseTypeAr = mc.medicalCaseCategory?.trim()
    ? `${mc.medicalCaseCategory.trim()} — ${specificCaseTypeAr}`
    : specificCaseTypeAr;
  const severityAr =
    mc.caseClassification === 'high'
      ? 'عاجلة (طارئة)'
      : mc.caseClassification === 'medium'
        ? 'متوسطة'
        : 'اعتيادية (بسيطة)';
  const actionAr = getMedicalActionLabel(mc.actionTaken, 'ar');

  const locationText =
    [
      mc.floor ? `الطابق ${mc.floor}` : '',
      mc.roomOrLocation?.trim() || '',
    ]
      .filter(Boolean)
      .join(' — ') || 'غير محدد';

  const healthAssessmentAr = getMedicalHealthStatusLabel(
    mc.healthStatusAssessment
  );
  const dmName = mc.dutyManagerName?.trim() || 'غير محدد';
  const genderText = mc.patientGender
    ? getPatientGenderLabel(mc.patientGender, 'ar')
    : '';
  const ageText = mc.patientAge?.trim();
  const nationalityText = mc.patientNationality?.trim();
  const bodySiteText = mc.injuryBodySite?.trim();

  return [
    'بلاغ حالة إسعافية — إدارة السلامة (فندق بولمان زمزم مكة)',
    `• جهة البلاغ: ${reportingSourceAr}`,
    `• الحالة: ${caseTypeAr} (${patientTypeAr}) — تصنيف: ${severityAr}`,
    ...(bodySiteText ? [`• موضع الإصابة في الجسم: ${bodySiteText}`] : []),
    `• الموقع: ${locationText}`,
    ...(genderText ? [`• الجنس: ${genderText}`] : []),
    ...(ageText ? [`• العمر: ${ageText}`] : []),
    ...(nationalityText ? [`• الجنسية: ${nationalityText}`] : []),
    `• الإجراء: ${actionAr}`,
    `• تقييم الحالة الصحية: ${healthAssessmentAr}`,
    `• التنسيق: تم إبلاغ المدير المناوب / ${dmName}`,
  ].join('\n');
}

/**
 * 1B. Medical & Emergency Cases Modal Alias (Pure Arabic Concise Caption)
 */
export function buildMedicalCaseConciseBilingualWhatsAppText(
  mc: MedicalCase
): string {
  return buildMedicalCaseWhatsAppText(mc, 'ar');
}

/**
 * 2A. Field Inspections & Fire System Reports/Maintenance — Concise 5-Line Format
 */
export function buildUnifiedReportWhatsAppText(
  report: HseReport,
  _lang: Language = 'ar'
): string {
  const resolved = resolveReportCardMetadata(report);
  const typeTitle = resolved.reportTrackDisplayAr || resolved.moduleTitleAr;

  const zoneAr = report.locationZone
    ? localizeZoneLabel('ar', report.locationZone)
    : '';
  const areaAr = report.area ? localizeAreaLabel('ar', report.area) : '';
  const scope = [
    `الطابق ${report.floor}`,
    zoneAr ? `(${zoneAr})` : '',
    areaAr ? `— ${areaAr}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const statusAr = report.managerApprovedAt
    ? 'معتمد نهائياً'
    : translateSystemKey(report.status, 'ar');
  const executorAr = resolved.responsibleDeptAr;
  const actionAr = report.actionStatus
    ? getActionStatusLabel(report.actionStatus, 'ar')
    : '';

  const statusOrParty = executorAr
    ? `${statusAr} — ${executorAr}${actionAr ? ` (${actionAr})` : ''}`
    : `${statusAr} (${getPriorityLabelOfficial(report.severity, 'ar')})`;

  return formatRoutineFiveLineWhatsApp({
    typeTitle,
    refId: report.id,
    scope,
    statusOrParty,
    staffName: report.createdByName,
  });
}

/**
 * 2B. Daily Manager Report — Concise 5-Line Format
 */
export function buildDailyReportWhatsAppText(
  rep: SupervisorDailyReport,
  _lang: Language = 'ar'
): string {
  const sectionEntries = Object.values(rep.sections || {});
  const totalSections = sectionEntries.length || 8;
  const compliantCount = sectionEntries.filter(
    (s) => s.status === 'compliant'
  ).length;
  const compliancePct = Math.round((compliantCount / totalSections) * 100);
  const shiftAr = translateSystemKey(rep.shift, 'ar');

  const approvalLabel = rep.managerApprovedAt
    ? `معتمد نهائياً من مدير السلامة (${rep.managerApprovedBy || ''})`
    : rep.status === 'pending_manager'
      ? `مؤكد من المشرف (${rep.supervisorReviewedByName || 'المشرف'}) — بانتظار اعتماد المدير`
      : rep.status === 'returned'
        ? 'معاد للتعديل'
        : 'بانتظار مراجعة وتأكيد المشرف';

  return formatRoutineFiveLineWhatsApp({
    typeTitle: 'التقرير اليومي لعمليات السلامة (HSE)',
    refId: rep.id,
    scope: `${shiftAr} — ${rep.date}`,
    statusOrParty: `امتثال ${compliancePct}% (${compliantCount}/${totalSections}) — ${approvalLabel}`,
    staffName: rep.supervisorName,
  });
}

/**
 * 3. Leadership Tasks & Directives — Concise 5-Line Format
 */
export function buildTaskWhatsAppText(
  task: HseTask,
  _lang: Language = 'ar'
): string {
  const floorsText =
    Array.isArray(task.floors) && task.floors.length > 0
      ? task.floors.join('، ')
      : task.floor;
  const zoneAr = task.locationZone
    ? localizeZoneLabel('ar', task.locationZone)
    : '';
  const areaAr = task.area ? localizeAreaLabel('ar', task.area) : '';
  const shiftAr = translateSystemKey(task.shift || 'morning', 'ar');
  const statusAr = translateSystemKey(task.status, 'ar');
  const priorityAr = getPriorityLabelOfficial(task.priority, 'ar');
  const assigneesText =
    Array.isArray(task.assignedToNames) && task.assignedToNames.length > 0
      ? task.assignedToNames.join('، ')
      : task.assignedToName;
  const cleanTitle = cleanMessageBody(task.title);
  const freqKey = inferTaskInspectionFrequency(task);
  const freqLabel = getInspectionFrequencyLabel(freqKey);

  const scope = [
    `الطوابق ${floorsText}`,
    zoneAr ? `(${zoneAr})` : '',
    areaAr ? `— ${areaAr}` : '',
    `— ${shiftAr}`,
  ]
    .filter(Boolean)
    .join(' ');

  const baseTypeTitle = freqLabel
    ? cleanTitle && !cleanTitle.includes(freqLabel)
      ? `مهمة ${freqLabel} — ${cleanTitle}`
      : `مهمة ${cleanTitle || freqLabel}`
    : cleanTitle
      ? `مهمة قيادية — ${cleanTitle}`
      : 'توجيه / مهمة قيادية';

  const lines = [
    '*فندق بولمان زمزم مكة | إدارة السلامة (HSE)*',
    `*النوع:* ${baseTypeTitle} (\`${task.id}\`)`,
    ...(freqLabel ? [`*دورية الفحص:* ${freqLabel}`] : []),
    `*الموقع / النطاق:* ${scope}`,
    `*الحالة / الجهة:* ${statusAr} (${priorityAr}) — المكلف: ${assigneesText || 'فريق السلامة'}`,
    `*بواسطة:* ${task.reviewedByName || assigneesText || 'إدارة السلامة'} — (التفاصيل الكاملة في البطاقة المرفقة)`,
  ];

  return lines.join('\n');
}

/**
 * Detects whether a shift attendance note is the default auto-generated operational summary
 * so verbose boilerplate can be omitted from compact WhatsApp group shares.
 */
function isAutoGeneratedShiftSummaryText(text: string): boolean {
  const clean = text.trim();
  if (!clean) return true;
  return clean.startsWith('تم استلام الوردية وتوزيع الكادر المتواجد');
}

/**
 * 4. Shift Attendance Roster — Crisp, Compact WhatsApp Group Format
 */
export function buildShiftAttendanceWhatsAppText(
  rec: ShiftAttendanceRecord,
  _lang: Language = 'ar'
): string {
  const shiftAr = translateSystemKey(rec.shift, 'ar');
  const defaultHours = getDefaultShiftHours(rec.shift);
  const summary = computeAttendanceSummary(rec.entries || []);
  const leaveCount = (summary.officialLeave || 0) + (summary.sickLeave || 0);
  const dayOffCount = summary.dayOff || 0;

  const presentEntries = (rec.entries || []).filter((e) => isPresentEntry(e));
  const leaveEntries = (rec.entries || []).filter(
    (e) => e.status === 'official_leave' || e.status === 'sick_leave'
  );
  const dayOffEntries = (rec.entries || []).filter(
    (e) => e.status === 'day_off'
  );
  const absentEntries = (rec.entries || []).filter(
    (e) =>
      !isPresentEntry(e) &&
      e.status !== 'unmarked' &&
      e.status !== 'day_off' &&
      e.status !== 'official_leave' &&
      e.status !== 'sick_leave'
  );

  const lines: string[] = [
    '*فندق بولمان زمزم مكة | إدارة السلامة*',
    `*كشف ${shiftAr} (${defaultHours.from} - ${defaultHours.to})*`,
    `التاريخ: ${rec.date} | مُعدّ الكشف: ${rec.editedByName || rec.supervisorName || 'فريق السلامة'}`,
    `الإحصائية: حاضر (${presentEntries.length}) | غائب (${absentEntries.length}) | إجازة (${leaveCount}) | راحة (${dayOffCount})`,
    '',
    '*المتواجدون:*',
  ];

  if (presentEntries.length === 0) {
    lines.push('— لا يوجد');
  } else {
    presentEntries.forEach((e, idx) => {
      const from = normalizeWholeHour(e.shiftFrom, defaultHours.from);
      const to = e.shiftTo
        ? normalizeWholeHour(e.shiftTo, defaultHours.to)
        : computeWholeHourCheckout(from);
      lines.push(`${idx + 1}. ${e.userName} (${from} - ${to})`);
    });
  }

  const nonDutyCount =
    absentEntries.length + leaveEntries.length + dayOffEntries.length;
  if (nonDutyCount > 0) {
    lines.push('', '*الغياب / الإجازة / الراحة:*');
    absentEntries.forEach((e) => {
      const reason = getEntryReasonText(e, 'ar');
      lines.push(`• ${e.userName} — غائب${reason ? ` (${reason})` : ''}`);
    });
    leaveEntries.forEach((e) => {
      lines.push(`• ${e.userName} — إجازة`);
    });
    dayOffEntries.forEach((e) => {
      lines.push(`• ${e.userName} — راحة`);
    });
  }

  // Only include a note if the user explicitly typed a custom note (never the verbose auto summary)
  const customNote = cleanMessageBody(rec.notes);
  if (customNote && !isAutoGeneratedShiftSummaryText(customNote)) {
    lines.push('', `*ملاحظة:* ${customNote}`);
  }

  return lines.join('\n');
}

export function getEquipmentCustodyLabel(
  status: EquipmentCustodyStatus,
  lang: Language = 'ar'
): string {
  if (status === 'issue') {
    return lang === 'en' ? 'Needs Attention / Issue' : 'يوجد ملاحظة / عطل';
  }
  if (status === 'missing') {
    return lang === 'en' ? 'Missing / Not Handed Over' : 'غير متوفر / مفقود';
  }
  return lang === 'en' ? 'Operational (Handed Over)' : 'سليم (تم التسليم)';
}

/**
 * 5. Shift & Equipment Handover (Strictly Two-Party) — Concise 5-Line Format
 */
export function buildShiftHandoverWhatsAppText(
  rec: ShiftHandoverRecord,
  _lang: Language = 'ar'
): string {
  const shiftAr = translateSystemKey(rec.shift, 'ar');
  const statusAr =
    rec.status === 'confirmed'
      ? 'مؤكد ومعتمد'
      : 'بانتظار تأكيد المُستلِم';
  const mobileAr = getEquipmentCustodyLabel(rec.departmentMobileStatus, 'ar');
  const radioAr = getEquipmentCustodyLabel(rec.radioDeviceStatus, 'ar');
  const senderDisplay = `${rec.senderName}${rec.senderId ? ` (#${rec.senderId})` : ''}`;
  const receiverDisplay = `${rec.receiverName}${rec.receiverId ? ` (#${rec.receiverId})` : ''}`;

  return formatRoutineFiveLineWhatsApp({
    typeTitle: 'تسليم العهدة والوردية',
    refId: rec.id,
    scope: `${shiftAr} — ${rec.date} (${rec.time}) | العهدة: الجوال (${mobileAr}) · اللاسلكي (${radioAr})`,
    statusOrParty: `${statusAr} — المُستلِم: ${receiverDisplay}`,
    staffName: senderDisplay,
  });
}

export function openWhatsAppShareUrl(text: string): void {
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}
