import {
  getInspectionFrequencyLabel,
  inferTaskInspectionFrequency,
} from '../constants';
import { localizeAreaLabel, localizeZoneLabel } from '../i18n';
import {
  computeAttendanceSummary,
  resolveCanonicalAttendanceStatus,
} from './attendanceHelpers';
import type {
  AdminViolationMinute,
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
  PerformanceAlert,
  RiskAssessmentRecord,
  SeverityLevel,
  ShiftAttendanceEntry,
  ShiftAttendanceRecord,
  ShiftHandoverRecord,
  ShiftType,
  SupervisorDailyReport,
} from '../types';
import { stripAiNoise } from './localTextEngine';
import { isIncidentInvestigationReport } from './permissions';
import {
  getActionStatusLabel,
  resolveReportCardMetadata,
} from './unifiedWorkflow';
import type { EmployeeMonthlyEvaluation } from './employeePerformanceMetrics';

export const WHATSAPP_UNIFIED_HEADER =
  '*فندق بولمان زمزم مكة | إدارة السلامة (HSE)*';

const LRM = '\u200E';
const LRI = '\u2066';
const PDI = '\u2069';

function isolateLtrRange(from: string, to: string): string {
  return `${LRI}${LRM}${from}${LRM} - ${LRM}${to}${LRM}${PDI}`;
}

function isolateLtrDate(dateStr?: string): string {
  const clean = (dateStr || '').trim();
  if (!clean) return '—';
  const protectedDate = clean.replace(/-/g, `${LRM}-${LRM}`);
  return `${LRI}${LRM}${protectedDate}${LRM}${PDI}`;
}

export interface ConciseWhatsAppCaptionInput {
  shortDocType: string;
  refId?: string;
  shortLocationOrShiftOrDate: string;
  shortPersonLabel: string;
  arabicNameOnly: string;
  shortStatus: string;
}

/**
 * Strips badge numbers (e.g. `#3597`, `(#3597)`), English duplicates (`| Name`, `(Name)`),
 * and noisy whitespace so WhatsApp captions display clean Arabic person names only.
 */
export function sanitizeArabicPersonName(raw?: string): string {
  const clean = cleanMessageBody(raw);
  if (!clean) return 'فريق السلامة';

  const parts = clean
    .split(/[،,]/)
    .map((segment) => {
      let s = segment.split('|')[0].trim();
      // Remove badge IDs like (#3597), (3597), #3597
      s = s.replace(/\(\s*#?\d+\s*\)/g, '').replace(/#\d+/g, '');
      // Remove parenthetical Latin/English duplicates like (Abdullah Al-Tuwaym)
      s = s.replace(/\([A-Za-z0-9\s.'/_-]+\)/g, '');
      // If Arabic characters exist, drop trailing Latin-only duplicate fragments
      if (/[\u0600-\u06FF]/.test(s)) {
        s = s
          .replace(/\s*[-–—/]\s*[A-Za-z][A-Za-z0-9\s.'/_-]*$/g, '')
          .replace(/[A-Za-z]+(?:\s+[A-Za-z.'-]+)*/g, ' ')
          .replace(/\s{2,}/g, ' ')
          .trim();
      }
      return s.replace(/^[-–—\s]+|[-–—\s]+$/g, '').trim();
    })
    .filter(Boolean);

  const uniqueParts: string[] = [];
  for (const part of parts) {
    if (!uniqueParts.includes(part)) {
      uniqueParts.push(part);
    }
  }
  return uniqueParts.join('، ') || 'فريق السلامة';
}

function stripEnglishParentheticals(raw?: string): string {
  const clean = cleanMessageBody(raw);
  if (!clean) return '';
  let s = clean.split('|')[0].trim();
  s = s.replace(/\(\s*[A-Za-z0-9\s.'/_-]+\s*\)/g, '').trim();
  if (/[\u0600-\u06FF]/.test(s)) {
    s = s.replace(/\s*[-–—/]\s*[A-Za-z][A-Za-z0-9\s.'/_-]*$/g, '').trim();
  }
  return s.replace(/\s{2,}/g, ' ').trim();
}

function formatCleanFloorLabel(floor?: string): string {
  const clean = stripEnglishParentheticals(floor);
  if (!clean) return '';
  if (
    clean.startsWith('الطابق') ||
    clean.startsWith('الدور') ||
    clean.startsWith('الطوابق') ||
    clean.startsWith('الأدوار') ||
    clean.startsWith('خارج') ||
    clean === 'المصاعد' ||
    clean === 'الكل' ||
    clean === 'جميع الطوابق'
  ) {
    return clean;
  }
  return `الطابق ${clean}`;
}

/**
 * Joins location/scope segments cleanly without duplicate floor/zone/area text.
 */
export function formatDeduplicatedLocation(
  segments: Array<string | undefined>
): string {
  const out: string[] = [];
  for (const raw of segments) {
    const clean = stripEnglishParentheticals(raw);
    if (!clean || clean === '—') continue;
    const normalized = clean.replace(/\s+/g, ' ').trim();
    const isDuplicate = out.some(
      (existing) =>
        existing === normalized ||
        existing.includes(normalized) ||
        normalized.includes(existing)
    );
    if (isDuplicate) {
      // Prefer the more informative segment if the new one strictly wraps an existing shorter token
      const wrappedIdx = out.findIndex(
        (existing) =>
          normalized.includes(existing) && normalized.length > existing.length
      );
      if (wrappedIdx >= 0) {
        out[wrappedIdx] = normalized;
      }
      continue;
    }
    out.push(normalized);
  }
  return out.join(' — ') || '—';
}

/**
 * Single shared lightweight 3-line Arabic WhatsApp caption formatter used across ALL modules.
 * Full details, badge IDs, and headers stay inside the attached official card image.
 */
export function formatConciseWhatsAppCaption({
  shortDocType,
  refId,
  shortLocationOrShiftOrDate,
  shortPersonLabel,
  arabicNameOnly,
  shortStatus,
}: ConciseWhatsAppCaptionInput): string {
  const cleanType = stripEnglishParentheticals(shortDocType) || 'تقرير سلامة';
  const cleanRef = (refId || '').trim();
  const line1 = cleanRef ? `*${cleanType}* | ${cleanRef}` : `*${cleanType}*`;
  const line2 = cleanMessageBody(shortLocationOrShiftOrDate) || '—';
  const cleanPerson = sanitizeArabicPersonName(arabicNameOnly);
  const translatedStatus = translateSystemKey(shortStatus, 'ar');
  const cleanStatus =
    stripEnglishParentheticals(translatedStatus) ||
    stripEnglishParentheticals(shortStatus) ||
    'مسجل';
  const personPrefix = shortPersonLabel?.trim() || 'بواسطة';
  const line3 = `${personPrefix}: ${cleanPerson} – ${cleanStatus}`;
  return [line1, line2, line3].join('\n');
}

export function getExportShiftHours(shift?: ShiftType): {
  from: string;
  to: string;
} {
  if (shift === 'evening') return { from: '15:00', to: '23:00' };
  if (shift === 'night') return { from: '23:00', to: '07:00' };
  return { from: '07:00', to: '15:00' };
}

export function formatShiftLabelLtr(shift?: ShiftType): string {
  const hours = getExportShiftHours(shift);
  const name =
    shift === 'evening'
      ? 'الوردية المسائية'
      : shift === 'night'
        ? 'الوردية الليلية'
        : 'الوردية الصباحية';
  return `${name} (${isolateLtrRange(hours.from, hours.to)})`;
}

const KEY_LABELS_AR: Record<string, string> = {
  // Patient / person type
  guest: 'نزيل',
  staff: 'موظف',
  visitor: 'زائر',
  // Medical actions
  transfer: 'نقل للمستشفى',
  first_aid: 'إسعافات أولية',
  medical_service: 'خدمة طبية',
  // Hospitals
  hospital_ajyad: 'مستشفى أجياد للطوارئ',
  hospital_jiwar: 'مستشفى جوار',
  hospital_king_faisal: 'مستشفى الملك فيصل',
  hospital_al_noor: 'مستشفى النور التخصصي',
  hospital_al_bait: 'مستشفى البيت الطبي',
  hospital_other: 'مستشفى آخر',
  none: 'لا يوجد (علاج / خدمة بالموقع)',
  // Priorities & severities
  critical: 'حرج',
  extreme: 'شديد جداً',
  high: 'عاجلة',
  medium: 'متوسطة',
  low: 'اعتيادية',
  normal: 'اعتيادية',
  // Shifts (standard operational shifts — Asia/Riyadh 07:00 cutoff, clean LTR hours)
  morning: `الوردية الصباحية (${isolateLtrRange('07:00', '15:00')})`,
  evening: `الوردية المسائية (${isolateLtrRange('15:00', '23:00')})`,
  night: `الوردية الليلية (${isolateLtrRange('23:00', '07:00')})`,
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
  report: 'بلاغ ميداني',
  incident: 'بلاغ حالة سلامة',
  inspection: 'جولة تفتيش',
  // Workflow, approval, work & handover statuses
  open: 'مفتوح',
  in_progress: 'قيد التنفيذ',
  paused: 'متوقف مؤقتاً',
  monitoring: 'تحت المتابعة',
  completed: 'مكتمل',
  completed_by_staff: 'بانتظار مراجعة المشرف',
  pending: 'قيد الانتظار',
  pending_employee: 'بانتظار توقيع الموظف',
  pending_receiver: 'بانتظار الاستلام والتأكيد',
  pending_supervisor: 'بانتظار مراجعة المشرف',
  pending_manager: 'بانتظار اعتماد المدير',
  approved: 'معتمد',
  approved_by_supervisor: 'معتمد من المشرف',
  approved_by_manager: 'معتمد نهائياً',
  confirmed: 'مؤكد ومعتمد',
  resolved: 'تمت المعالجة',
  closed: 'مغلق',
  returned: 'معاد للتعديل',
  rejected: 'مرفوض',
  cancelled: 'ملغى',
  draft: 'مسودة',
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
  critical: 'Critical',
  extreme: 'Extreme',
  high: 'Urgent',
  medium: 'Medium',
  low: 'Normal',
  normal: 'Normal',
  morning: 'Morning Shift (07:00 - 15:00)',
  evening: 'Evening Shift (15:00 - 23:00)',
  night: 'Night Shift (23:00 - 07:00)',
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
  open: 'Open',
  in_progress: 'In Progress',
  paused: 'Paused',
  monitoring: 'Monitoring',
  completed: 'Completed',
  completed_by_staff: 'Completed by Assignee — Awaiting Review',
  pending: 'Pending',
  pending_employee: 'Pending Employee Signature',
  pending_receiver: 'Pending Receiver Confirmation',
  pending_supervisor: 'Pending Supervisor Review',
  pending_manager: 'Pending Manager Approval',
  approved: 'Approved',
  approved_by_supervisor: 'Approved by Supervisor',
  approved_by_manager: 'Final Manager Approved',
  confirmed: 'Confirmed',
  resolved: 'Resolved',
  closed: 'Closed',
  returned: 'Returned for Revision',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
  draft: 'Draft',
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
 * Automatically calculates Check-out Time by adding exactly +8 hours to a whole-hour Check-in Time.
 */
export function computeWholeHourCheckout(checkInHour: string): string {
  const clean = normalizeWholeHour(checkInHour, '07:00');
  const startHour = Number(clean.slice(0, 2));
  const endHour = (startHour + 8) % 24;
  return `${String(endHour).padStart(2, '0')}:00`;
}

export function getDefaultShiftHours(shift?: ShiftType): {
  from: string;
  to: string;
} {
  if (shift === 'evening') return { from: '15:00', to: '23:00' };
  if (shift === 'night') return { from: '23:00', to: '07:00' };
  return { from: '07:00', to: '15:00' };
}

export interface ShiftSummaryCountsInput {
  present: number;
  substitute?: number;
  offLeave?: number;
  sickLeave?: number;
  absent?: number;
  unmarked?: number;
  activeWorksCount?: number;
}

const AUTO_SHIFT_BULLET_PREFIXES = [
  '• تم استلام الوردية وتوزيع الكادر المباشر',
  'تم استلام الوردية وتوزيع الكادر المباشر',
  '• جرى التشييك على مداخل ومخارج الطوارئ',
  'جرى التشييك على مداخل ومخارج الطوارئ',
  '• الأعمال الجارية القائمة:',
  'الأعمال الجارية القائمة:',
  '• الوضع العام مستقر وتحت المتابعة المستمرة',
  'الوضع العام مستقر وتحت المتابعة المستمرة',
];

function extractCustomShiftSummaryNote(text?: string): string {
  const clean = (text || '').trim();
  if (!clean) return '';
  if (clean.startsWith('تم استلام الوردية وتوزيع الكادر المتواجد')) {
    return '';
  }
  const lines = clean
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const customLines = lines
    .filter(
      (line) =>
        !AUTO_SHIFT_BULLET_PREFIXES.some((prefix) => line.startsWith(prefix))
    )
    .map((line) => line.replace(/^ملاحظة المشرف\s*:\s*/, '').trim())
    .filter(Boolean);
  return customLines.join('\n');
}

/**
 * Clean 4-bullet Arabic Operational Shift Summary for all 3 shifts (Morning/Evening/Night),
 * showing live total on-duty count and already-loaded active works count (zero extra Firestore reads).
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
  const activeWorksCount =
    typeof input === 'number'
      ? 0
      : Math.max(0, Math.floor(Number(input.activeWorksCount) || 0));

  const onDutyTotal = present + substitute;
  const activeWorksBullet =
    activeWorksCount > 0
      ? `• الأعمال الجارية القائمة: يوجد (${activeWorksCount}) عمل قائم تحت المتابعة.`
      : '• الأعمال الجارية القائمة: لا يوجد أعمال قائمة.';

  return [
    `• تم استلام الوردية وتوزيع الكادر المباشر (العدد: ${onDutyTotal}) على المواقع التشغيلية.`,
    '• جرى التشييك على مداخل ومخارج الطوارئ، أنظمة الإنذار ومكافحة الحريق، ومسارات الإخلاء.',
    activeWorksBullet,
    '• الوضع العام مستقر وتحت المتابعة المستمرة.',
  ].join('\n');
}

/**
 * Dynamically resolves the 4-bullet operational summary text for a shift attendance record:
 * - Always renders the 4 clean Arabic bullets with live on-duty and active-works counts.
 * - If the supervisor entered a custom summary note, preserves it cleanly below the bullets.
 */
export function resolveDynamicShiftSummaryNotes(
  rec: Pick<ShiftAttendanceRecord, 'entries' | 'notes'>,
  entriesOverride?: ShiftAttendanceEntry[],
  activeWorksCount = 0
): string {
  const activeEntries = entriesOverride ?? rec.entries ?? [];
  const summary = computeAttendanceSummary(activeEntries);
  const unmarked = activeEntries.filter(
    (e) => resolveCanonicalAttendanceStatus(e) === 'unmarked'
  ).length;
  const bullets = buildAutoArabicShiftSummary({
    present: summary.present,
    substitute: summary.substitute || 0,
    offLeave: (summary.dayOff || 0) + (summary.officialLeave || 0),
    sickLeave: summary.sickLeave || 0,
    absent: summary.absent || 0,
    unmarked,
    activeWorksCount,
  });
  const customNote = extractCustomShiftSummaryNote(rec.notes);
  return customNote ? `${bullets}\nملاحظة المشرف: ${customNote}` : bullets;
}

export function cleanMessageBody(raw: string | undefined): string {
  return stripAiNoise(raw || '')
    .replace(/\*{2,}/g, '')
    .trim();
}

/**
 * 1. Medical & Emergency Cases — Crisp 3-Line Arabic WhatsApp Caption
 */
export function buildMedicalCaseWhatsAppText(
  mc: MedicalCase,
  _lang: Language = 'ar'
): string {
  const actionAr = getMedicalActionLabel(mc.actionTaken, 'ar');
  const locationText = formatDeduplicatedLocation([
    mc.floor ? formatCleanFloorLabel(mc.floor) : '',
    mc.roomOrLocation?.trim() || '',
  ]);
  const line2 =
    locationText !== '—'
      ? locationText
      : mc.date || mc.createdAt?.slice(0, 10) || '—';

  return formatConciseWhatsAppCaption({
    shortDocType: 'حالة إسعافية',
    refId: mc.id,
    shortLocationOrShiftOrDate: line2,
    shortPersonLabel: 'بواسطة',
    arabicNameOnly: mc.createdByName || mc.dutyManagerName || 'فريق السلامة',
    shortStatus: actionAr,
  });
}

/**
 * 1B. Medical & Emergency Cases Modal Alias
 */
export function buildMedicalCaseConciseBilingualWhatsAppText(
  mc: MedicalCase
): string {
  return buildMedicalCaseWhatsAppText(mc, 'ar');
}

/**
 * 2A. Field Reports, Inspections/Tours, Evacuation Map Checks & Incident Investigations
 * Crisp 3-Line Arabic WhatsApp Caption
 */
export function buildUnifiedReportWhatsAppText(
  report: HseReport,
  _lang: Language = 'ar'
): string {
  const resolved = resolveReportCardMetadata(report);
  const titleStr = report.title || '';
  const notesStr = report.notes || '';
  const isSharedPodiumFireAlarm =
    notesStr.includes('نطاق موقع الإنذار:') ||
    notesStr.includes('مناطق مشتركة أو خارج نطاق الفندق');

  const statusAr = report.managerApprovedAt
    ? 'معتمد نهائياً'
    : report.actionStatus
      ? getActionStatusLabel(report.actionStatus, 'ar')
      : translateSystemKey(report.status, 'ar');

  if (isSharedPodiumFireAlarm) {
    const extractField = (label: string): string => {
      const m = notesStr.match(new RegExp(`${label}\\s*:\\s*([^\\n]+)`));
      return m ? m[1].trim() : '';
    };
    const alarmTypeAr = extractField('نوع الإنذار') || 'إنذار حريق';
    const scopeFullAr = extractField('نطاق موقع الإنذار');
    const sourceFieldAr = extractField('مصدر الإنذار');
    const locationCode = extractField('رمز الموقع');
    const zoneNumber = extractField('رقم المنطقة');
    const isInsideHotel =
      sourceFieldAr === 'داخل الفندق' ||
      scopeFullAr.includes('داخل نطاق الفندق');
    const isOutsideSmoke = scopeFullAr.includes('والريحة/الدخان');
    const isExternalTowerOnly = !isInsideHotel && !isOutsideSmoke;
    const sourceTagAr = isInsideHotel ? 'داخل الفندق' : 'خارج الفندق';
    const scopeSummaryAr = isInsideHotel
      ? 'داخل الفندق'
      : isOutsideSmoke
        ? 'خارج الفندق — دخول دخان أو رائحة للداخل'
        : 'خارج نطاق الفندق (يخص البرج)';

    const floorDisplay = isExternalTowerOnly
      ? ''
      : formatCleanFloorLabel(report.floor);
    const line2Parts = [
      floorDisplay,
      scopeSummaryAr,
      locationCode ? `رمز الموقع ${locationCode}` : '',
      zoneNumber ? `رقم المنطقة ${zoneNumber}` : '',
    ].filter(Boolean);

    const sharedStatusAr = report.managerApprovedAt
      ? 'معتمد نهائياً'
      : report.actionStatus === 'resolved'
        ? 'مغلق'
        : report.actionStatus === 'in_progress'
          ? 'قيد المتابعة'
          : statusAr;

    return formatConciseWhatsAppCaption({
      shortDocType: `${alarmTypeAr} (${sourceTagAr})`,
      refId: report.id,
      shortLocationOrShiftOrDate:
        line2Parts.join(' — ') || report.createdAt?.slice(0, 10) || '—',
      shortPersonLabel: 'بواسطة',
      arabicNameOnly: report.createdByName || 'فريق السلامة',
      shortStatus: sharedStatusAr,
    });
  }

  const isEvacMapCheck =
    report.area === 'room_evacuation_map' ||
    titleStr.includes('خريطة الهروب') ||
    titleStr.includes('فحص غرفة شاغرة');

  let shortDocType: string;
  if (isIncidentInvestigationReport(report)) {
    shortDocType = 'تحقيق حادث';
  } else if (isEvacMapCheck) {
    shortDocType = 'تشييك خريطة الهروب';
  } else if (report.category === 'inspection') {
    shortDocType = 'جولة تفتيش';
  } else if (
    report.floor === 'المصاعد' ||
    titleStr.includes('مصعد') ||
    titleStr.includes('المصاعد')
  ) {
    shortDocType = report.category === 'incident' ? 'احتجاز مصعد' : 'بلاغ مصعد';
  } else {
    shortDocType =
      stripEnglishParentheticals(resolved.reportTrackDisplayAr) || 'بلاغ ميداني';
  }

  const zoneAr = report.locationZone
    ? localizeZoneLabel('ar', report.locationZone)
    : '';
  const areaAr = report.area ? localizeAreaLabel('ar', report.area) : '';
  const locationText = formatDeduplicatedLocation([
    formatCleanFloorLabel(report.floor),
    zoneAr,
    areaAr,
  ]);
  const dateFallback = report.createdAt?.slice(0, 10) || '';
  const line2 = locationText !== '—' ? locationText : dateFallback || '—';

  return formatConciseWhatsAppCaption({
    shortDocType,
    refId: report.id,
    shortLocationOrShiftOrDate: line2,
    shortPersonLabel: 'بواسطة',
    arabicNameOnly: report.createdByName || 'فريق السلامة',
    shortStatus: statusAr,
  });
}

/**
 * 2B. Unified Daily Report — Crisp 3-Line Arabic WhatsApp Caption
 */
export function buildDailyReportWhatsAppText(
  rep: SupervisorDailyReport,
  _lang: Language = 'ar'
): string {
  const shiftAr = formatShiftLabelLtr(rep.shift);
  const approvalLabel = rep.managerApprovedAt
    ? 'معتمد نهائياً'
    : rep.status === 'pending_manager'
      ? 'بانتظار اعتماد المدير'
      : rep.status === 'returned'
        ? 'معاد للتعديل'
        : 'بانتظار المشرف';

  return formatConciseWhatsAppCaption({
    shortDocType: 'التقرير اليومي الموحد',
    refId: rep.id,
    shortLocationOrShiftOrDate: `${shiftAr} — ${rep.date}`,
    shortPersonLabel: 'بواسطة',
    arabicNameOnly:
      rep.supervisorReviewedByName || rep.supervisorName || 'فريق السلامة',
    shortStatus: approvalLabel,
  });
}

/**
 * 3. Leadership Tasks, Periodic Inspections, Risk Assessment & Evacuation Map Check Tasks
 * Crisp 3-Line Arabic WhatsApp Caption
 */
export function buildTaskWhatsAppText(
  task: HseTask,
  _lang: Language = 'ar'
): string {
  const floorsRaw =
    Array.isArray(task.floors) && task.floors.length > 0
      ? task.floors.length > 1
        ? `الطوابق ${task.floors.join('، ')}`
        : formatCleanFloorLabel(task.floors[0])
      : formatCleanFloorLabel(task.floor);
  const zoneAr = task.locationZone
    ? localizeZoneLabel('ar', task.locationZone)
    : '';
  const shiftAr = formatShiftLabelLtr(task.shift || 'morning');
  const statusAr = translateSystemKey(task.status, 'ar');
  const assigneesText =
    Array.isArray(task.assignedToNames) && task.assignedToNames.length > 0
      ? task.assignedToNames.join('، ')
      : task.assignedToName;
  const cleanTitle = cleanMessageBody(task.title);
  const freqKey = inferTaskInspectionFrequency(task);
  const freqLabel = getInspectionFrequencyLabel(freqKey);

  let shortDocType: string;
  if (
    task.area === 'room_evacuation_map' ||
    cleanTitle.includes('خريطة الهروب') ||
    cleanTitle.includes('فحص غرفة شاغرة')
  ) {
    shortDocType = 'تشييك خريطة الهروب';
  } else if (cleanTitle.includes('تقييم مخاطر')) {
    shortDocType = 'مهمة تقييم مخاطر';
  } else if (freqLabel) {
    shortDocType = `مهمة ${freqLabel}`;
  } else {
    shortDocType = 'مهمة ميدانية';
  }

  const locationPart = formatDeduplicatedLocation([floorsRaw, zoneAr]);
  const line2 =
    locationPart !== '—' ? `${locationPart} — ${shiftAr}` : shiftAr;

  return formatConciseWhatsAppCaption({
    shortDocType,
    refId: task.id,
    shortLocationOrShiftOrDate: line2,
    shortPersonLabel: 'بواسطة',
    arabicNameOnly: assigneesText || 'فريق السلامة',
    shortStatus: statusAr,
  });
}

/**
 * Detects whether a shift attendance note is the default auto-generated operational summary
 * so verbose boilerplate can be omitted from compact WhatsApp group shares.
 */
export function isAutoGeneratedShiftSummaryText(text?: string): boolean {
  const clean = (text || '').trim();
  if (!clean) return true;
  if (clean.startsWith('تم استلام الوردية وتوزيع الكادر المتواجد')) {
    return true;
  }
  return extractCustomShiftSummaryNote(clean) === '';
}

/**
 * 4. Shift Attendance Roster — Crisp 3-Line Arabic WhatsApp Caption
 */
export function buildShiftAttendanceWhatsAppText(
  rec: ShiftAttendanceRecord,
  _lang: Language = 'ar'
): string {
  const shiftAr = formatShiftLabelLtr(rec.shift);
  const summary = computeAttendanceSummary(rec.entries || []);
  const onDutyCount = summary.present + (summary.substitute || 0);
  const statusAr = rec.locked
    ? `مباشر ${onDutyCount} (معتمد)`
    : `مباشر ${onDutyCount} (محفوظ)`;

  return formatConciseWhatsAppCaption({
    shortDocType: 'تحضير الوردية',
    refId: rec.id,
    shortLocationOrShiftOrDate: `${shiftAr} — ${isolateLtrDate(rec.date)}`,
    shortPersonLabel: 'بواسطة',
    arabicNameOnly: rec.editedByName || rec.supervisorName || 'فريق السلامة',
    shortStatus: statusAr,
  });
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
 * 5. Shift & Equipment Handover — Crisp 3-Line Arabic WhatsApp Caption
 */
export function buildShiftHandoverWhatsAppText(
  rec: ShiftHandoverRecord,
  _lang: Language = 'ar'
): string {
  const shiftAr = formatShiftLabelLtr(rec.shift);
  const statusAr =
    rec.status === 'confirmed' ? 'مؤكد ومعتمد' : 'بانتظار الاستلام والتأكيد';

  return formatConciseWhatsAppCaption({
    shortDocType: 'تسليم العهدة والوردية',
    refId: rec.id,
    shortLocationOrShiftOrDate: `${shiftAr} — ${rec.date}`,
    shortPersonLabel: 'بواسطة',
    arabicNameOnly: rec.senderName || 'فريق السلامة',
    shortStatus: statusAr,
  });
}

/**
 * 6. Risk Assessment — Crisp 3-Line Arabic WhatsApp Caption
 */
export function buildRiskAssessmentWhatsAppText(
  ra: RiskAssessmentRecord
): string {
  const loc = formatDeduplicatedLocation([
    formatCleanFloorLabel(ra.floor),
    ra.department,
    ra.areaDetail,
  ]);
  const line2 =
    loc !== '—'
      ? `${loc} — ${ra.executionDate}`
      : ra.executionDate || ra.createdAt?.slice(0, 10) || '—';
  const statusAr =
    ra.managerApprovedAt || ra.status === 'approved_by_manager'
      ? 'معتمد نهائياً'
      : ra.status === 'approved_by_supervisor'
        ? 'معتمد من المشرف'
        : ra.status === 'pending_manager'
          ? 'بانتظار اعتماد المدير'
          : 'بانتظار مراجعة المشرف';

  return formatConciseWhatsAppCaption({
    shortDocType: 'تقييم المخاطر',
    refId: ra.id,
    shortLocationOrShiftOrDate: line2,
    shortPersonLabel: 'بواسطة',
    arabicNameOnly: ra.assessorName || ra.createdByName || 'فريق السلامة',
    shortStatus: statusAr,
  });
}

/**
 * 7. Administrative Violation Minutes — Crisp 3-Line Arabic WhatsApp Caption
 */
export function buildAdminMinuteWhatsAppText(
  minute: AdminViolationMinute
): string {
  const shiftAr = formatShiftLabelLtr(minute.shift);
  const datePart = minute.violationDate || minute.createdAt?.slice(0, 10) || '';
  const line2 = datePart ? `${shiftAr} — ${datePart}` : shiftAr;
  const statusAr =
    minute.approvalStage === 'approved' || minute.managerApprovedAt
      ? 'معتمد نهائياً'
      : minute.approvalStage === 'pending_manager'
        ? 'بانتظار اعتماد المدير'
        : minute.approvalStage === 'pending_supervisor'
          ? 'بانتظار مراجعة المشرف'
          : minute.approvalStage === 'cancelled'
            ? 'ملغى'
            : 'بانتظار توقيع الموظف';

  return formatConciseWhatsAppCaption({
    shortDocType: 'محضر إداري',
    refId: minute.id,
    shortLocationOrShiftOrDate: `${minute.employeeName || 'موظف السلامة'} — ${line2}`,
    shortPersonLabel: 'بواسطة',
    arabicNameOnly: minute.createdByName || minute.employeeName || 'فريق السلامة',
    shortStatus: statusAr,
  });
}

/**
 * 8. Performance Alerts — Crisp 3-Line Arabic WhatsApp Caption
 */
export function buildPerformanceAlertWhatsAppText(
  alert:
    | PerformanceAlert
    | {
        id?: string;
        targetUserName: string;
        incidentDate: string;
        categoryLabelAr: string;
        severityLabelAr: string;
        acknowledgedAt?: string;
      }
): string {
  const refId = alert.id || '';
  const datePart = alert.incidentDate || '—';
  const categoryOrDate =
    'categoryLabelAr' in alert
      ? [alert.categoryLabelAr, datePart].filter(Boolean).join(' — ')
      : datePart;
  const statusAr =
    'severityLabelAr' in alert
      ? alert.severityLabelAr
      : alert.acknowledgedAt
        ? 'تم الاطلاع'
        : 'بانتظار الاطلاع';

  return formatConciseWhatsAppCaption({
    shortDocType: 'تنبيه أداء',
    refId,
    shortLocationOrShiftOrDate: categoryOrDate,
    shortPersonLabel: 'بواسطة',
    arabicNameOnly: alert.targetUserName || 'موظف السلامة',
    shortStatus: statusAr,
  });
}

/**
 * 9. HR Monthly Performance & Compliance Evaluation — Crisp 3-Line Arabic WhatsApp Caption
 */
export function buildEmployeeEvaluationWhatsAppText(
  ev: EmployeeMonthlyEvaluation,
  preparedByName?: string
): string {
  const refId = `HR-${ev.evaluationMonth}-${ev.user.loginId}`;
  const empName = sanitizeArabicPersonName(ev.localizedName || ev.user.name);
  const gradeAr =
    ev.finalComplianceScore >= 90
      ? 'ممتاز'
      : ev.finalComplianceScore >= 80
        ? 'جيد جداً'
        : ev.finalComplianceScore >= 70
          ? 'جيد'
          : 'يحتاج تحسين';
  const scoreLabel = ev.hasAttendanceData
    ? `الامتثال ${ev.finalComplianceScore}% (${gradeAr})`
    : 'لا يوجد دوام مسجل';

  return formatConciseWhatsAppCaption({
    shortDocType: 'تقييم الأداء الشهري (HR)',
    refId,
    shortLocationOrShiftOrDate: `${empName} (#${ev.user.loginId}) — إدارة السلامة`,
    shortPersonLabel: 'بواسطة',
    arabicNameOnly: preparedByName || 'مدير السلامة',
    shortStatus: scoreLabel,
  });
}

export function openWhatsAppShareUrl(text: string): void {
  const url = `https://wa.me/?text=${encodeURIComponent(text)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}
