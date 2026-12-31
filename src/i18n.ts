import type { Language, SeverityLevel, ShiftType, UserAccount, UserRole, WorkflowStatus } from './types';
import { isSupportAccount, SUPPORT_DISPLAY_NAME_FULL } from './utils/permissions';

export const TRANSLATIONS = {
  ar: {
    hotelName: 'فندق بولمان زمزم مكة',
    hseDepartment: 'إدارة السلامة والصحة المهنية (HSE)',
    hseShort: 'إدارة السلامة المهنية',
    floorsCoverage: 'الطوابق P11–P13، M1–M2، و 01–33',
    loginTitle: 'تسجيل الدخول إلى النظام',
    loginSubtitle: 'نظام إدارة السلامة والعمليات الوقائية — مكة المكرمة',
    facilityLabel: 'المنشأة الفندقية',
    identifierLabel: 'اسم المستخدم / الرقم الوظيفي',
    identifierPlaceholder: 'أدخل الرقم الوظيفي أو اسم المستخدم',
    secretLabel: 'كلمة المرور / الرمز السري',
    signInButton: 'دخول إلى النظام',
    signOutButton: 'تسجيل الخروج',
    resetLoginCache: 'إعادة ضبط ذاكرة الدخول / Reset Login Cache',
    openFinalReports: 'عرض التقارير النهائية',
    roleOfficer: 'موظف سلامة',
    roleSafetyMonitor: 'غرفة التحكم (مراقب سلامة)',
    roleSupervisor: 'مشرف سلامة',
    roleLeadSupervisor: 'أول مشرف سلامة',
    roleDeputyManager: 'نائب مدير السلامة',
    roleManager: 'مدير السلامة',
    navDashboard: 'الصفحة الرئيسية',
    navManagerDashboard: 'لوحة قيادة مدير السلامة',
    navKpi: 'مؤشر الأداء والامتثال',
    navInspections: 'جولات تفتيش الطوابق',
    navTasks: 'المهام الميدانية',
    navSupervisorTasks: 'إرسال مهام لموظفي السلامة',
    navManagerTasks: 'التوجيهات والمهام القيادية',
    navReports: 'كتابة التقارير والبلاغات',
    navAdminMinutes: 'المحاضر الإدارية',
    navSupervisorReports: 'تقارير وبلاغات الموظفين',
    navMedicalCases: 'سجل الحالات الإسعافية والطبية',
    navShiftAttendance: 'تحضير الشفت والورديات',
    navShiftHandover: 'تسليم العهدة والوردية',
    navSupervisorDailyReport: 'التقارير اليومية لمدير السلامة',
    navSupervisorReview: 'اعتماد تقارير الموظفين',
    navFinalReports: 'التقارير المرفوعة للمدير',
    navManagerFinalReports: 'الاعتماد النهائي والتقارير المعتمدة',
    navOversight: 'الرقابة وسجل العمليات',
    navFloors: 'دليل طوابق الفندق',
    navManagerFloors: 'رقابة طوابق الفندق',
    navUsers: 'إدارة حسابات الموظفين والنظام',
    statusOpen: 'قيد التنفيذ / معاد',
    statusCompletedByStaff: 'منجزة من المُكلَّف — بانتظار اعتماد المدير',
    statusPendingSupervisor: 'بانتظار مراجعة المشرف',
    statusPendingManager: 'بانتظار اعتماد مدير السلامة',
    statusReturned: 'معاد للتعديل',
    statusApproved: 'معتمد نهائياً من مدير السلامة',
    statusApprovedBySupervisorDirect: 'معتمد من المشرف',
    statusApprovedSupervisor: 'معتمد من المشرف — بانتظار اعتماد المدير',
    statusCancelled: 'سجل ملغى',
    severityLow: 'منخفضة',
    severityMedium: 'متوسطة',
    severityHigh: 'عالية',
    severityCritical: 'حرجة / طارئة',
    categoryReport: 'تقرير سلامة',
    categoryIncident: 'بلاغ / ملاحظة سلامة',
    categoryInspection: 'جولة تفتيش طابق',
    shiftMorning: 'الوردية الصباحية (\u2066\u200E07:00\u200E - \u200E15:00\u200E\u2069)',
    shiftEvening: 'الوردية المسائية (\u2066\u200E15:00\u200E - \u200E23:00\u200E\u2069)',
    shiftNight: 'الوردية الليلية (\u2066\u200E23:00\u200E - \u200E07:00\u200E\u2069)',
  },
  en: {
    hotelName: 'Pullman Zamzam Makkah',
    hseDepartment: 'Health, Safety & Environment (HSE)',
    hseShort: 'HSE Operations',
    floorsCoverage: 'Floors P11–P13, M1–M2 & 01–33',
    loginTitle: 'Sign In to HSE System',
    loginSubtitle: 'Preventive Safety & Field Operations — Makkah',
    facilityLabel: 'Hotel Facility',
    identifierLabel: 'Username / Employee ID',
    identifierPlaceholder: 'Enter Employee ID, Username, or Email',
    secretLabel: 'Password / PIN',
    signInButton: 'Sign In',
    signOutButton: 'Sign Out',
    resetLoginCache: 'Reset Login Cache / إعادة ضبط ذاكرة الدخول',
    openFinalReports: 'View Final Reports',
    roleOfficer: 'Safety Officer',
    roleSafetyMonitor: 'Safety Control Room',
    roleSupervisor: 'Safety Supervisor',
    roleLeadSupervisor: 'Lead Safety Supervisor',
    roleDeputyManager: 'Deputy Safety Manager',
    roleManager: 'Safety Manager',
    navDashboard: 'Dashboard',
    navManagerDashboard: 'Manager Command Center',
    navKpi: 'Performance KPI & Analytics',
    navInspections: 'Floor Inspections',
    navTasks: 'Field Tasks',
    navSupervisorTasks: 'Assign Tasks to Officers',
    navManagerTasks: 'Directives & Task Oversight',
    navReports: 'Write Reports & Incidents',
    navAdminMinutes: 'Administrative Minutes',
    navSupervisorReports: 'Incoming Officer Reports',
    navMedicalCases: 'Medical & Emergency Cases',
    navShiftAttendance: 'Shift Roll-Call & Attendance',
    navShiftHandover: 'Shift & Equipment Handover',
    navSupervisorDailyReport: 'Daily Report to Safety Manager',
    navSupervisorReview: 'Review & Confirm Reports',
    navFinalReports: 'Escalated Final Reports',
    navManagerFinalReports: 'Final Approval & PDF',
    navOversight: 'Operations & Compliance Log',
    navFloors: 'Hotel Floors Directory',
    navManagerFloors: 'Floors Risk & Coverage',
    navUsers: 'Users & System Admin',
    statusOpen: 'In Progress / Returned',
    statusCompletedByStaff: 'Completed by Assignee — Awaiting Approval',
    statusPendingSupervisor: 'Pending Supervisor Review',
    statusPendingManager: 'Pending Safety Manager Approval',
    statusReturned: 'Returned for Edits',
    statusApproved: 'Approved by Safety Manager',
    statusApprovedBySupervisorDirect: 'Approved by Supervisor',
    statusApprovedSupervisor: 'Confirmed by Supervisor (Manager Notified)',
    statusCancelled: 'Voided Record',
    severityLow: 'Low',
    severityMedium: 'Medium',
    severityHigh: 'High',
    severityCritical: 'Critical / Emergency',
    categoryReport: 'Safety Report',
    categoryIncident: 'Incident / Hazard',
    categoryInspection: 'Floor Inspection',
    shiftMorning: 'Morning Shift (07:00 - 15:00)',
    shiftEvening: 'Evening Shift (15:00 - 23:00)',
    shiftNight: 'Night Shift (23:00 - 07:00)',
  },
} as const;

export type TranslationKey = keyof typeof TRANSLATIONS.ar;

export function t(lang: Language, key: TranslationKey): string {
  return TRANSLATIONS[lang][key] ?? key;
}

export function getRoleLabel(
  lang: Language,
  role: UserRole,
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username'> | null
): string {
  if (user && isSupportAccount(user)) return SUPPORT_DISPLAY_NAME_FULL;
  if (role === 'manager') return t(lang, 'roleManager');
  if (role === 'deputy_manager') return t(lang, 'roleDeputyManager');
  if (role === 'lead_supervisor') return t(lang, 'roleLeadSupervisor');
  if (role === 'supervisor') return t(lang, 'roleSupervisor');
  if (role === 'safety_monitor') return t(lang, 'roleSafetyMonitor');
  return t(lang, 'roleOfficer');
}

/**
 * Returns the user's official display role / job title badge.
 * Account `0000` strictly displays `"الدعم الفني | Technical Support"`
 * (never `"مدير السلامة"` / `"Safety Manager"`), while keeping `"مدير السلامة"`
 * strictly for Safety Manager (`3569`).
 */
export function getUserRoleLabel(
  lang: Language,
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username' | 'role'> | null
): string {
  if (!user) return t(lang, 'roleOfficer');
  if (isSupportAccount(user)) return SUPPORT_DISPLAY_NAME_FULL;
  return getRoleLabel(lang, user.role);
}

export function getStatusLabel(
  lang: Language,
  status: WorkflowStatus,
  options?: { isSupervisorDirect?: boolean }
): string {
  if (status === 'cancelled') return t(lang, 'statusCancelled');
  if (status === 'approved') {
    return options?.isSupervisorDirect
      ? t(lang, 'statusApprovedBySupervisorDirect')
      : t(lang, 'statusApproved');
  }
  if (status === 'approved_by_supervisor') return t(lang, 'statusApprovedSupervisor');
  if (status === 'pending_manager') return t(lang, 'statusPendingManager');
  if (status === 'returned') return t(lang, 'statusReturned');
  if (status === 'completed_by_staff') return t(lang, 'statusCompletedByStaff');
  if (status === 'pending_supervisor') return t(lang, 'statusPendingSupervisor');
  return t(lang, 'statusOpen');
}

export function getSeverityLabel(lang: Language, level: SeverityLevel): string {
  if (level === 'critical') return t(lang, 'severityCritical');
  if (level === 'high') return t(lang, 'severityHigh');
  if (level === 'medium') return t(lang, 'severityMedium');
  return t(lang, 'severityLow');
}

export function getShiftLabel(lang: Language, shift?: ShiftType): string {
  if (shift === 'evening') return t(lang, 'shiftEvening');
  if (shift === 'night') return t(lang, 'shiftNight');
  return t(lang, 'shiftMorning');
}

export function localizeAreaLabel(lang: Language, areaValue: string): string {
  if (!areaValue) return '—';
  const parts = areaValue.split('|').map((s) => s.trim());
  if (parts.length === 2) {
    return lang === 'ar' ? parts[0] : parts[1];
  }
  return areaValue;
}

export function localizeZoneLabel(lang: Language, zoneValue?: string): string {
  const clean = (zoneValue || '').trim();
  if (!clean) return '';
  if (clean === 'Zone 1') {
    return lang === 'ar' ? 'الموقع: المنطقة 1' : 'Location: Zone 1';
  }
  if (clean === 'Zone 2') {
    return lang === 'ar' ? 'الموقع: المنطقة 2' : 'Location: Zone 2';
  }
  if (clean === 'Zone 1 & Zone 2') {
    return lang === 'ar'
      ? 'الموقع: المنطقة 1 والمنطقة 2'
      : 'Location: Zone 1 & Zone 2';
  }
  return lang === 'ar' ? `الموقع: ${clean}` : `Location: ${clean}`;
}

export function getLocalizedUserName(
  user: { name: string; nameAr?: string; nameEn?: string },
  lang: Language
): string {
  const mapLegacy = (raw: string, targetLang: Language): string => {
    const clean = raw.trim();
    const low = clean.toLowerCase();
    if (
      clean === 'سبورت | Support' ||
      clean === 'سبورت' ||
      low === 'support'
    ) {
      return targetLang === 'ar' ? 'الدعم الفني' : 'Technical Support';
    }
    return clean;
  };
  if (lang === 'ar' && user.nameAr?.trim()) return mapLegacy(user.nameAr, 'ar');
  if (lang === 'en' && user.nameEn?.trim()) return mapLegacy(user.nameEn, 'en');
  const parts = (user.name || '').split('|').map((s) => s.trim());
  if (parts.length === 2) {
    return lang === 'ar'
      ? mapLegacy(parts[0] || user.name, 'ar')
      : mapLegacy(parts[1] || user.name, 'en');
  }
  return mapLegacy(user.name || '', lang);
}

