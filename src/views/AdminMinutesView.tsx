import {
  AlertTriangle,
  Archive,
  Ban,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileWarning,
  Lock,
  MessageCircle,
  PenTool,
  PhoneCall,
  PhoneMissed,
  PlusCircle,
  Printer,
  Search,
  ShieldCheck,
  Stamp,
  User,
  UserCheck,
} from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import {
  buildOfficialStamp,
  OfficialDigitalStampCard,
} from '../components/OfficialDigitalStamp';
import { SignaturePad } from '../components/SignaturePad';
import { StatusIndicator } from '../components/StatusIndicator';
import { UnifiedPngShareModal } from '../components/UnifiedPngShareModal';
import {
  PullmanLogTablePrintPortal,
  type PrintLogRow,
} from '../components/PullmanLogTablePrintPortal';
import { getLocalizedUserName, getShiftLabel, getUserRoleLabel } from '../i18n';
import { generateAdminMinuteCardBlob } from '../utils/pullmanCardEngine';
import { buildAdminMinuteWhatsAppText } from '../utils/whatsappTemplates';
import type {
  AdminMinuteApprovalStage,
  AdminViolationMinute,
  AdminViolationType,
  Language,
  SafetyCallCenterStatus,
  ShiftType,
  UserAccount,
} from '../types';
import {
  formatMakkahTimestamp,
  getMakkahCurrentHHMM,
  getMakkahTodayDateStr,
} from '../utils/makkahTime';
import {
  isQaTestAccount,
  isSafetyManagerAccount,
  isSupportAccount,
} from '../utils/permissions';

interface AdminMinutesViewProps {
  lang: Language;
  currentUser: UserAccount;
  users: UserAccount[];
  adminMinutes: AdminViolationMinute[];
  onCreateMinute: (minute: AdminViolationMinute) => Promise<void> | void;
  onEmployeeAcknowledge: (params: {
    minuteId: string;
    employeeSignature: string;
    employeeResponseNote?: string;
  }) => Promise<void> | void;
  onSupervisorApprove: (params: {
    minuteId: string;
    supervisorSignature: string;
    supervisorVerificationNote?: string;
  }) => Promise<void> | void;
  onManagerApprove: (params: {
    minuteId: string;
    managerSignature: string;
    managerDecisionNote?: string;
  }) => Promise<void> | void;
  onRequestVoidMinute: (minute: AdminViolationMinute) => void;
  preselectedEmployeeId?: string | null;
  preselectNonce?: number;
  resetToActiveTabNonce?: number;
}

const VIOLATION_OPTIONS: Array<{
  id: AdminViolationType;
  labelAr: string;
  defaultPoints: number;
  defaultCallStatus?: SafetyCallCenterStatus;
}> = [
  {
    id: 'call_center_no_response',
    labelAr: 'عدم الرد على كول سنتر السلامة (الرقم 13)',
    defaultPoints: 10,
    defaultCallStatus: 'no_answer',
  },
  {
    id: 'unexcused_absence',
    labelAr: 'غياب عن الوردية بدون عذر',
    defaultPoints: 15,
  },
  {
    id: 'duty_negligence',
    labelAr: 'تقصير في أداء الواجب الميداني',
    defaultPoints: 10,
  },
  {
    id: 'uniform_ppe',
    labelAr: 'مخالفة الزي الرسمي أو معدات الوقاية',
    defaultPoints: 5,
  },
  {
    id: 'attendance_delay',
    labelAr: 'تأخر عن الوردية / الانضباط الوظيفي',
    defaultPoints: 10,
  },
  {
    id: 'reporting_violation',
    labelAr: 'مخالفة إجراءات التقارير والتوثيق',
    defaultPoints: 5,
  },
  {
    id: 'safety_procedure',
    labelAr: 'مخالفة إجراءات واشتراطات السلامة',
    defaultPoints: 15,
  },
  {
    id: 'other',
    labelAr: 'مخالفة إدارية أخرى',
    defaultPoints: 5,
  },
];

const QUICK_DEDUCTION_CHIPS = [0, 5, 10, 15, 20, 25];

function getViolationLabel(type: AdminViolationType): string {
  return (
    VIOLATION_OPTIONS.find((v) => v.id === type)?.labelAr || 'مخالفة إدارية'
  );
}

function getStageLabel(stage: AdminMinuteApprovalStage): string {
  switch (stage) {
    case 'pending_employee':
      return 'بانتظار إقرار الموظف';
    case 'pending_supervisor':
      return 'بانتظار اعتماد المشرف';
    case 'pending_manager':
      return 'بانتظار اعتماد المدير والختم';
    case 'approved':
      return 'معتمد نهائياً ومقفل';
    case 'cancelled':
      return 'سجل ملغى';
    default:
      return 'قيد المعالجة';
  }
}

export function AdminMinutesView({
  lang,
  currentUser,
  users,
  adminMinutes,
  onCreateMinute,
  onEmployeeAcknowledge,
  onSupervisorApprove,
  onManagerApprove,
  onRequestVoidMinute,
  preselectedEmployeeId,
  preselectNonce,
  resetToActiveTabNonce,
}: AdminMinutesViewProps) {
  const isManager =
    isSafetyManagerAccount(currentUser) || currentUser.role === 'manager';
  const isSupport = isSupportAccount(currentUser);
  const isDeputy = currentUser.role === 'deputy_manager';
  const isQa = isQaTestAccount(currentUser);

  const canCreateMinute =
    isManager ||
    isSupport ||
    isDeputy ||
    isQa ||
    currentUser.role === 'supervisor' ||
    currentUser.role === 'lead_supervisor';

  const canSupervisorApprove =
    isManager ||
    isSupport ||
    isDeputy ||
    isQa ||
    currentUser.role === 'supervisor' ||
    currentUser.role === 'lead_supervisor';

  const canManagerApprove = isManager || isSupport || isDeputy;
  const canVoidApproved = isManager || isSupport;

  const [activeTab, setActiveTab] = useState<'active' | 'create' | 'archive'>(
    'active'
  );
  const [stageFilter, setStageFilter] = useState<
    'all' | 'pending_employee' | 'pending_supervisor' | 'pending_manager' | 'approved'
  >('all');
  const [listSearch, setListSearch] = useState('');

  // --- Create Form State ---
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [violationType, setViolationType] = useState<AdminViolationType>(
    'call_center_no_response'
  );
  const [violationTitle, setViolationTitle] = useState(
    'عدم الرد على كول سنتر السلامة (الرقم 13)'
  );
  const [violationSummary, setViolationSummary] = useState('');
  const [location, setLocation] = useState('');
  const [shift, setShift] = useState<ShiftType>(
    currentUser.assignedShift || currentUser.defaultShift || 'morning'
  );
  const [callCenterStatus, setCallCenterStatus] =
    useState<SafetyCallCenterStatus>('no_answer');
  const [callAttemptTime, setCallAttemptTime] = useState(getMakkahCurrentHHMM());
  const [deductionPoints, setDeductionPoints] = useState<number>(10);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  const [submittingCreate, setSubmittingCreate] = useState(false);

  // --- Per-Minute Action Panel State ---
  const [expandedActionMinuteId, setExpandedActionMinuteId] = useState<
    string | null
  >(null);
  const [shareMinute, setShareMinute] =
    useState<AdminViolationMinute | null>(null);
  const [isPrintingLog, setIsPrintingLog] = useState(false);
  const [actionSignature, setActionSignature] = useState('');
  const [actionNote, setActionNote] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [submittingAction, setSubmittingAction] = useState(false);

  // Searchable employee directory (excludes core Support 0000, Safety Manager 3569, and QA test account #9999)
  const searchableEmployees = useMemo(() => {
    return users
      .filter(
        (u) =>
          !isSupportAccount(u) &&
          !isQaTestAccount(u) &&
          !isSafetyManagerAccount(u) &&
          u.role !== 'manager' &&
          String(u.loginId || '').trim() !== '0000' &&
          String(u.loginId || '').trim() !== '3569' &&
          String(u.loginId || '').trim() !== '9999' &&
          String(u.id || '').trim().toLowerCase() !== 'core-qa-9999' &&
          String(u.username || '').trim().toLowerCase() !== 'qa.tester'
      )
      .sort((a, b) =>
        getLocalizedUserName(a, 'ar').localeCompare(
          getLocalizedUserName(b, 'ar'),
          'ar'
        )
      );
  }, [users]);

  // Allow quick jump from Performance & Alerts tab directly into Create Minute with that employee pre-selected
  useEffect(() => {
    if (!preselectedEmployeeId || !canCreateMinute) return;
    const matched = searchableEmployees.find(
      (emp) =>
        emp.id === preselectedEmployeeId ||
        String(emp.loginId || '').trim() ===
          String(preselectedEmployeeId).trim()
    );
    if (!matched) return;
    setSelectedEmployeeId(matched.id);
    if (matched.assignedShift || matched.defaultShift) {
      setShift(matched.assignedShift || matched.defaultShift || 'morning');
    }
    setEmployeeSearch('');
    setFormError(null);
    setFormSuccess(null);
    setActiveTab('create');
  }, [preselectedEmployeeId, preselectNonce, canCreateMinute, searchableEmployees]);

  // Explicit tab sync when navigated from Manager Dashboard KPI card or Admin Minutes tab button
  useEffect(() => {
    if (!resetToActiveTabNonce) return;
    setActiveTab('active');
    setStageFilter('all');
  }, [resetToActiveTabNonce]);

  const filteredEmployeeChoices = useMemo(() => {
    const q = employeeSearch.trim().toLowerCase();
    if (!q) return searchableEmployees;
    return searchableEmployees.filter((emp) => {
      const hay = [
        emp.loginId,
        emp.name,
        emp.nameAr,
        emp.nameEn,
        emp.department,
        getUserRoleLabel('ar', emp),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [searchableEmployees, employeeSearch]);

  const selectedEmployee = useMemo(
    () => searchableEmployees.find((u) => u.id === selectedEmployeeId) || null,
    [searchableEmployees, selectedEmployeeId]
  );

  // Live discipline index helper for any employee (ignores voided records!)
  const getEmployeeDisciplineSummary = (empId: string, empLoginId?: string) => {
    const approvedMinutes = adminMinutes.filter((m) => {
      if (
        m.status === 'cancelled' ||
        m.approvalStage === 'cancelled' ||
        Boolean(m.cancelledAt)
      ) {
        return false;
      }
      if (m.approvalStage !== 'approved' && m.status !== 'approved') {
        return false;
      }
      return (
        m.employeeId === empId ||
        (empLoginId && m.employeeLoginId === empLoginId)
      );
    });
    const totalDeducted = approvedMinutes.reduce(
      (sum, m) => sum + (Number(m.deductionPoints) || 0),
      0
    );
    return {
      count: approvedMinutes.length,
      totalDeducted,
      disciplineIndex: Math.max(0, 100 - totalDeducted),
    };
  };

  // Visibility scoping: officers/monitors see their own minutes; supervisors/managers/support see all
  const visibleMinutes = useMemo(() => {
    const canSeeAll = canSupervisorApprove || canManagerApprove || isSupport;
    if (canSeeAll) return adminMinutes;
    return adminMinutes.filter(
      (m) =>
        m.employeeId === currentUser.id ||
        m.employeeLoginId === currentUser.loginId ||
        m.createdById === currentUser.id
    );
  }, [
    adminMinutes,
    canSupervisorApprove,
    canManagerApprove,
    isSupport,
    currentUser.id,
    currentUser.loginId,
  ]);

  const activeMinutes = useMemo(
    () =>
      visibleMinutes.filter(
        (m) =>
          m.status !== 'cancelled' &&
          m.approvalStage !== 'cancelled' &&
          !m.cancelledAt
      ),
    [visibleMinutes]
  );

  const archivedVoidedMinutes = useMemo(
    () =>
      visibleMinutes.filter(
        (m) =>
          m.status === 'cancelled' ||
          m.approvalStage === 'cancelled' ||
          Boolean(m.cancelledAt)
      ),
    [visibleMinutes]
  );

  const filteredActiveMinutes = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    return activeMinutes.filter((m) => {
      if (stageFilter !== 'all' && m.approvalStage !== stageFilter) return false;
      if (!q) return true;
      const hay = [
        m.id,
        m.employeeName,
        m.employeeLoginId,
        m.violationTypeLabelAr,
        m.summary,
        m.location,
        m.createdByName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [activeMinutes, stageFilter, listSearch]);

  const filteredArchiveMinutes = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    if (!q) return archivedVoidedMinutes;
    return archivedVoidedMinutes.filter((m) => {
      const hay = [
        m.id,
        m.employeeName,
        m.employeeLoginId,
        m.violationTypeLabelAr,
        m.cancellationReason,
        m.cancelledByName,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [archivedVoidedMinutes, listSearch]);

  // Counters
  const counts = useMemo(() => {
    return {
      totalActive: activeMinutes.length,
      pendingEmployee: activeMinutes.filter(
        (m) => m.approvalStage === 'pending_employee'
      ).length,
      pendingSupervisor: activeMinutes.filter(
        (m) => m.approvalStage === 'pending_supervisor'
      ).length,
      pendingManager: activeMinutes.filter(
        (m) => m.approvalStage === 'pending_manager'
      ).length,
      approved: activeMinutes.filter((m) => m.approvalStage === 'approved')
        .length,
      cancelled: archivedVoidedMinutes.length,
    };
  }, [activeMinutes, archivedVoidedMinutes]);

  const handleSelectViolationType = (type: AdminViolationType) => {
    setViolationType(type);
    const meta = VIOLATION_OPTIONS.find((v) => v.id === type);
    if (meta) {
      setViolationTitle(meta.labelAr);
      setDeductionPoints(meta.defaultPoints);
      if (meta.defaultCallStatus) {
        setCallCenterStatus(meta.defaultCallStatus);
      }
    }
  };

  const handleSelectEmployee = (emp: UserAccount) => {
    setSelectedEmployeeId(emp.id);
    if (emp.assignedShift || emp.defaultShift) {
      setShift(emp.assignedShift || emp.defaultShift || 'morning');
    }
    setFormError(null);
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canCreateMinute || submittingCreate) return;
    setFormError(null);
    setFormSuccess(null);

    if (!selectedEmployee) {
      setFormError('يرجى البحث واختيار الموظف المعني بالمحضر الإداري أولاً.');
      return;
    }
    if (!violationSummary.trim() || violationSummary.trim().length < 6) {
      setFormError('يرجى كتابة تفاصيل المخالفة الإدارية بشكل واضح ومكتمل.');
      return;
    }

    const nowIso = new Date().toISOString();
    const todayIso = getMakkahTodayDateStr();
    const timeHHMM = getMakkahCurrentHHMM();
    const numSuffix = String(Math.floor(1000 + Math.random() * 9000));
    const minuteId = `ADM-${todayIso.replace(/-/g, '')}-${numSuffix}`;

    const newMinute: AdminViolationMinute = {
      id: minuteId,
      employeeId: selectedEmployee.id,
      employeeLoginId: selectedEmployee.loginId,
      employeeName: getLocalizedUserName(selectedEmployee, 'ar'),
      employeeRole: selectedEmployee.role,
      employeeDepartment:
        selectedEmployee.department || 'إدارة السلامة والصحة المهنية',
      employeeShift:
        selectedEmployee.assignedShift || selectedEmployee.defaultShift || shift,
      violationDate: todayIso,
      violationTime: timeHHMM,
      shift,
      violationType,
      violationTypeLabelAr:
        violationTitle.trim() || getViolationLabel(violationType),
      safetyCallCenterExt: '13',
      callCenterStatus:
        violationType === 'call_center_no_response'
          ? callCenterStatus
          : 'answered',
      callAttemptTime:
        violationType === 'call_center_no_response'
          ? callAttemptTime.trim() || timeHHMM
          : undefined,
      location: location.trim() || 'فندق بولمان زمزم مكة',
      summary: violationSummary.trim(),
      deductionPoints: Math.max(0, Math.min(50, Math.round(deductionPoints))),
      status: 'open',
      approvalStage: 'pending_employee',
      createdById: currentUser.id,
      createdByName: getLocalizedUserName(currentUser, 'ar'),
      createdAt: nowIso,
      updatedAt: nowIso,
      locked: false,
    };

    setSubmittingCreate(true);
    try {
      await onCreateMinute(newMinute);
      setFormSuccess(
        `تم إنشاء المحضر الإداري (${minuteId}) وإرساله لإقرار الموظف (${newMinute.employeeName}) بالتوقيع الإلكتروني.`
      );
      setSelectedEmployeeId('');
      setEmployeeSearch('');
      setViolationSummary('');
      setLocation('');
      setActiveTab('active');
    } finally {
      setSubmittingCreate(false);
    }
  };

  const openActionPanel = (minuteId: string) => {
    if (expandedActionMinuteId === minuteId) {
      setExpandedActionMinuteId(null);
      return;
    }
    setExpandedActionMinuteId(minuteId);
    setActionSignature('');
    setActionNote('');
    setActionError(null);
  };

  const handleStageActionSubmit = async (
    minute: AdminViolationMinute,
    stage: 'employee' | 'supervisor' | 'manager'
  ) => {
    setActionError(null);
    if (!actionSignature) {
      setActionError('التوقيع الإلكتروني إلزامي لإتمام هذه المرحلة من الاعتماد.');
      return;
    }

    setSubmittingAction(true);
    try {
      if (stage === 'employee') {
        await onEmployeeAcknowledge({
          minuteId: minute.id,
          employeeSignature: actionSignature,
          employeeResponseNote: actionNote.trim() || undefined,
        });
      } else if (stage === 'supervisor') {
        await onSupervisorApprove({
          minuteId: minute.id,
          supervisorSignature: actionSignature,
          supervisorVerificationNote: actionNote.trim() || undefined,
        });
      } else {
        await onManagerApprove({
          minuteId: minute.id,
          managerSignature: actionSignature,
          managerDecisionNote: actionNote.trim() || undefined,
        });
      }
      setExpandedActionMinuteId(null);
      setActionSignature('');
      setActionNote('');
    } finally {
      setSubmittingAction(false);
    }
  };

  const renderMinuteCard = (
    minute: AdminViolationMinute,
    isVoidArchive = false
  ) => {
    const isTargetEmployee =
      currentUser.id === minute.employeeId ||
      currentUser.loginId === minute.employeeLoginId ||
      isSupport ||
      isQa;

    const showEmployeeStep =
      !isVoidArchive &&
      minute.approvalStage === 'pending_employee' &&
      isTargetEmployee;

    const showSupervisorStep =
      !isVoidArchive &&
      minute.approvalStage === 'pending_supervisor' &&
      canSupervisorApprove;

    const showManagerStep =
      !isVoidArchive &&
      minute.approvalStage === 'pending_manager' &&
      canManagerApprove;

    const isExpanded = expandedActionMinuteId === minute.id;

    const step1Done = Boolean(minute.employeeAcknowledgedAt);
    const step2Done = Boolean(minute.supervisorReviewedAt);
    const step3Done = Boolean(minute.managerApprovedAt);

    const empDiscipline = getEmployeeDisciplineSummary(
      minute.employeeId,
      minute.employeeLoginId
    );

    const effectiveSupervisorStamp =
      minute.supervisorStamp ||
      (minute.supervisorReviewedAt && minute.supervisorReviewedByName
        ? buildOfficialStamp(
            {
              id: minute.supervisorReviewedById || 'supervisor',
              loginId: '',
              name: minute.supervisorReviewedByName,
              role: 'supervisor',
            },
            'supervisor',
            minute.supervisorReviewedAt
          )
        : undefined);

    const effectiveManagerStamp =
      minute.managerStamp ||
      (minute.managerApprovedAt && minute.managerApprovedByName
        ? buildOfficialStamp(
            {
              id: minute.managerApprovedById || 'manager',
              loginId: '3569',
              name: minute.managerApprovedByName,
              role: 'manager',
            },
            'executive',
            minute.managerApprovedAt
          )
        : undefined);

    return (
      <div
        key={minute.id}
        className={`rounded-2xl border overflow-hidden shadow-xs transition ${
          isVoidArchive
            ? 'bg-slate-50 border-slate-300'
            : 'bg-white border-[#DCE3DC]'
        }`}
      >
        {/* Top Banner */}
        <div
          className={`px-4 sm:px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-2.5 ${
            isVoidArchive
              ? 'bg-slate-200/80 border-slate-300'
              : minute.approvalStage === 'approved'
                ? 'bg-[#F4F8F4] border-[#DCE3DC]'
                : 'bg-[#FAFBF9] border-[#E4E9E4]'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span
              dir="ltr"
              className="px-2.5 py-1 rounded-lg bg-[#3B443B] text-[#4ADE80] text-xs font-mono-tabular font-black"
            >
              {minute.id}
            </span>
            <h3
              className={`text-sm sm:text-base font-black ${
                isVoidArchive ? 'text-slate-600 line-through' : 'text-[#2B332B]'
              }`}
            >
              {minute.violationTypeLabelAr}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isVoidArchive ? (
              <StatusIndicator status="cancelled" lang={lang} />
            ) : (
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-extrabold border ${
                  minute.approvalStage === 'approved'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : minute.approvalStage === 'pending_manager'
                      ? 'bg-indigo-50 text-indigo-800 border-indigo-200'
                      : minute.approvalStage === 'pending_supervisor'
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-rose-50 text-rose-800 border-rose-200'
                }`}
              >
                {minute.approvalStage === 'approved' ? (
                  <Lock className="w-3.5 h-3.5" />
                ) : (
                  <Clock className="w-3.5 h-3.5" />
                )}
                <span>{getStageLabel(minute.approvalStage)}</span>
              </span>
            )}

            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-black border ${
                isVoidArchive
                  ? 'bg-slate-100 text-slate-500 border-slate-300 line-through'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              <span>
                {isVoidArchive
                  ? `ملغى (${minute.deductionPoints}- نقطة — أثر صفري)`
                  : `خصم ${minute.deductionPoints}- نقطة`}
              </span>
            </span>

            <button
              type="button"
              onClick={() => setShareMinute(minute)}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-xs font-extrabold transition cursor-pointer"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>واتساب / بطاقة</span>
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-4">
          {/* Employee & Call Center 13 Info Grid */}
          <div
            className={`grid grid-cols-1 ${
              minute.violationType === 'call_center_no_response'
                ? 'md:grid-cols-3'
                : 'md:grid-cols-2'
            } gap-3`}
          >
            <div className="p-3 rounded-xl bg-[#F8FAF8] border border-[#DCE3DC] space-y-1">
              <p className="text-[11px] font-extrabold text-[#5F6862]">
                بيانات الموظف المعني
              </p>
              <p className="text-sm font-black text-[#2B332B]">
                {minute.employeeName}
              </p>
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-[#4B5563]">
                <span
                  dir="ltr"
                  className="px-2 py-0.5 rounded bg-white border border-[#DCE3DC] font-mono-tabular text-[#3B443B]"
                >
                  #{minute.employeeLoginId}
                </span>
                <span>{minute.employeeDepartment}</span>
              </div>
              <p className="text-[11px] font-extrabold text-[#3B443B] pt-1">
                مؤشر الانضباط الحالي:{' '}
                <span
                  className={`font-mono-tabular ${
                    empDiscipline.disciplineIndex >= 85
                      ? 'text-emerald-700'
                      : empDiscipline.disciplineIndex >= 70
                        ? 'text-amber-700'
                        : 'text-rose-700'
                  }`}
                >
                  {empDiscipline.disciplineIndex}%
                </span>
              </p>
            </div>

            {minute.violationType === 'call_center_no_response' && (
              <div className="p-3 rounded-xl bg-[#F8FAF8] border border-[#DCE3DC] space-y-1.5">
                <p className="text-[11px] font-extrabold text-[#5F6862]">
                  مؤشر اتصال كول سنتر السلامة (الرقم {minute.safetyCallCenterExt || '13'})
                </p>
                <div className="flex items-center gap-2">
                  {minute.callCenterStatus === 'answered' ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-100 border border-emerald-300 text-emerald-900 text-xs font-black">
                      <PhoneCall className="w-3.5 h-3.5" />
                      <span>تم الرد على الرقم 13</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-100 border border-rose-300 text-rose-900 text-xs font-black">
                      <PhoneMissed className="w-3.5 h-3.5" />
                      <span>لم يتم الرد على الرقم 13</span>
                    </span>
                  )}
                </div>
                {minute.callAttemptTime && (
                  <p className="text-[11px] font-bold text-[#4B5563]">
                    وقت الاتصال:{' '}
                    <span dir="ltr" className="font-mono-tabular">
                      {minute.callAttemptTime}
                    </span>
                  </p>
                )}
              </div>
            )}

            <div className="p-3 rounded-xl bg-[#F8FAF8] border border-[#DCE3DC] space-y-1">
              <p className="text-[11px] font-extrabold text-[#5F6862]">
                تفاصيل التوثيق والوردية
              </p>
              <p className="text-xs font-extrabold text-[#2B332B]">
                {getShiftLabel('ar', minute.shift)}
              </p>
              <p className="text-xs font-bold text-[#4B5563]" dir="ltr">
                {minute.violationDate}
                {minute.violationTime ? ` · ${minute.violationTime}` : ''}
              </p>
              {minute.location && (
                <p className="text-xs font-bold text-[#4B5563]">
                  الموقع: {minute.location}
                </p>
              )}
              <p className="text-[11px] font-bold text-[#5F6862]">
                حُرر بواسطة: {minute.createdByName}
              </p>
            </div>
          </div>

          {/* Violation Details */}
          <div className="p-3.5 rounded-xl bg-white border border-[#E4E9E4]">
            <p className="text-[11px] font-extrabold text-[#5F6862] mb-1">
              وقائع وتفاصيل المخالفة الإدارية:
            </p>
            <p className="text-xs sm:text-sm font-semibold text-[#1F2621] leading-relaxed whitespace-pre-wrap">
              {minute.summary}
            </p>
          </div>

          {/* Void Notice Banner (Archive only) */}
          {isVoidArchive && (
            <div className="p-3.5 rounded-xl bg-slate-100 border-2 border-slate-300 space-y-1">
              <div className="flex items-center gap-2 text-xs font-black text-slate-800">
                <Ban className="w-4 h-4 text-slate-600" />
                <span>
                  سجل ملغى إدارياً — محفوظ للأرشفة والتدقيق فقط (لا يؤثر على مؤشر الانضباط أو التقييم)
                </span>
              </div>
              <p className="text-xs font-bold text-slate-700">
                سبب الإلغاء: {minute.cancellationReason || '—'}
              </p>
              <p className="text-[11px] font-semibold text-slate-600">
                بواسطة: {minute.cancelledByName || 'الإدارة'} ·{' '}
                <span dir="ltr" className="font-mono-tabular">
                  {formatMakkahTimestamp(minute.cancelledAt, true)}
                </span>
              </p>
            </div>
          )}

          {/* Triple Approval Stepper */}
          <div className="p-3.5 rounded-xl bg-[#F4F6F4] border border-[#DCE3DC]">
            <p className="text-[11px] font-black text-[#3B443B] mb-3">
              مسار الاعتماد الثلاثي الإلزامي (الموظف ← المشرف ← مدير السلامة):
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {/* Step 1: Employee */}
              <div
                className={`p-3 rounded-xl border ${
                  step1Done
                    ? 'bg-emerald-50 border-emerald-300'
                    : minute.approvalStage === 'pending_employee'
                      ? 'bg-white border-[#3B443B] ring-1 ring-[#3B443B]/20'
                      : 'bg-white/70 border-[#DCE3DC]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-black text-[#2B332B]">
                    1. إقرار الموظف
                  </span>
                  {step1Done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  ) : (
                    <PenTool className="w-3.5 h-3.5 text-amber-600" />
                  )}
                </div>
                {step1Done ? (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold text-emerald-800">
                      تم الإقرار والتوقيع الإلكتروني
                    </p>
                    <p
                      dir="ltr"
                      className="text-[10px] font-mono-tabular text-slate-600"
                    >
                      {formatMakkahTimestamp(minute.employeeAcknowledgedAt, true)}
                    </p>
                    {minute.employeeResponseNote && (
                      <p className="text-[11px] text-slate-700 bg-white/80 p-1.5 rounded border border-emerald-200">
                        إفادة الموظف: {minute.employeeResponseNote}
                      </p>
                    )}
                    {minute.employeeSignature && (
                      <img
                        src={minute.employeeSignature}
                        alt="توقيع الموظف"
                        className="h-12 object-contain bg-white rounded border border-emerald-200 p-1"
                      />
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] font-semibold text-slate-600">
                    بانتظار إقرار الموظف بالتوقيع الإلكتروني قبل الإحالة للمشرف.
                  </p>
                )}
              </div>

              {/* Step 2: Supervisor */}
              <div
                className={`p-3 rounded-xl border ${
                  step2Done
                    ? 'bg-emerald-50 border-emerald-300'
                    : minute.approvalStage === 'pending_supervisor'
                      ? 'bg-white border-[#3B443B] ring-1 ring-[#3B443B]/20'
                      : 'bg-white/70 border-[#DCE3DC]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-xs font-black text-[#2B332B]">
                    2. اعتماد المشرف
                  </span>
                  {step2Done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                  ) : (
                    <ClipboardCheck className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </div>
                {step2Done ? (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold text-emerald-800">
                      تم التحقق من صحة الواقعة ({minute.supervisorReviewedByName})
                    </p>
                    {minute.supervisorVerificationNote && (
                      <p className="text-[11px] text-slate-700 bg-white/80 p-1.5 rounded border border-emerald-200">
                        {minute.supervisorVerificationNote}
                      </p>
                    )}
                    {minute.supervisorSignature && (
                      <img
                        src={minute.supervisorSignature}
                        alt="توقيع المشرف"
                        className="h-12 object-contain bg-white rounded border border-emerald-200 p-1"
                      />
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] font-semibold text-slate-600">
                    {step1Done
                      ? 'بانتظار مراجعة المشرف للتحقق من صحة الواقعة واعتمادها.'
                      : 'مقفل حتى يكمل الموظف خطوة الإقرار والتوقيع.'}
                  </p>
                )}
              </div>

              {/* Step 3: Manager */}
              <div
                className={`p-3 rounded-xl border ${
                  step3Done
                    ? 'bg-[#3B443B] text-white border-[#4ADE80]'
                    : minute.approvalStage === 'pending_manager'
                      ? 'bg-white border-[#3B443B] ring-1 ring-[#3B443B]/20'
                      : 'bg-white/70 border-[#DCE3DC]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span
                    className={`text-xs font-black ${
                      step3Done ? 'text-[#4ADE80]' : 'text-[#2B332B]'
                    }`}
                  >
                    3. الاعتماد النهائي والختم
                  </span>
                  {step3Done ? (
                    <Stamp className="w-4 h-4 text-[#4ADE80]" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                  )}
                </div>
                {step3Done ? (
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold text-white">
                      معتمد نهائياً — {minute.managerApprovedByName}
                    </p>
                    {minute.managerDecisionNote && (
                      <p className="text-[11px] text-[#DCE5DD] bg-white/10 p-1.5 rounded border border-[#4ADE80]/30">
                        {minute.managerDecisionNote}
                      </p>
                    )}
                    {minute.managerSignature && (
                      <img
                        src={minute.managerSignature}
                        alt="توقيع مدير السلامة"
                        className="h-12 object-contain bg-white rounded border border-[#4ADE80]/50 p-1"
                      />
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] font-semibold text-slate-600">
                    {step2Done
                      ? 'بانتظار الاعتماد النهائي والختم الرقمي من مدير السلامة.'
                      : 'مقفل حتى اعتماد المشرف أولاً.'}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Official Digital Stamps when Supervisor/Manager approved */}
          {(effectiveSupervisorStamp || effectiveManagerStamp) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {effectiveSupervisorStamp && (
                <OfficialDigitalStampCard
                  stamp={effectiveSupervisorStamp}
                  lang={lang}
                  compact
                />
              )}
              {effectiveManagerStamp && (
                <OfficialDigitalStampCard
                  stamp={effectiveManagerStamp}
                  lang={lang}
                  compact
                />
              )}
            </div>
          )}

          {/* Interactive Stage Action Button / Expanded Signature Form */}
          {(showEmployeeStep || showSupervisorStep || showManagerStep) && (
            <div className="pt-2 border-t border-[#E4E9E4] space-y-3">
              {!isExpanded ? (
                <button
                  type="button"
                  onClick={() => openActionPanel(minute.id)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-white text-xs sm:text-sm font-black transition cursor-pointer"
                >
                  <PenTool className="w-4 h-4 text-[#4ADE80]" />
                  <span>
                    {showEmployeeStep
                      ? 'توقيع إقرار الموظف وإحالة المحضر للمشرف'
                      : showSupervisorStep
                        ? 'مراجعة واعتماد المشرف للتحقق من الواقعة'
                        : 'الاعتماد النهائي والختم الرقمي (مدير السلامة)'}
                  </span>
                </button>
              ) : (
                <div className="p-4 rounded-xl bg-[#F8FAF8] border-2 border-[#3B443B] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs sm:text-sm font-black text-[#2B332B]">
                      {showEmployeeStep
                        ? 'المرحلة 1: إقرار الموظف بالتوقيع الإلكتروني'
                        : showSupervisorStep
                          ? 'المرحلة 2: اعتماد المشرف للتحقق من صحة الواقعة'
                          : 'المرحلة 3: الاعتماد النهائي والختم الرقمي من مدير السلامة'}
                    </h4>
                    <button
                      type="button"
                      onClick={() => setExpandedActionMinuteId(null)}
                      className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      إغلاق
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold text-[#3B443B] mb-1">
                      {showEmployeeStep
                        ? 'إفادة أو ملاحظة الموظف (اختياري):'
                        : showSupervisorStep
                          ? 'ملاحظات التحقق من صحة الواقعة (اختياري):'
                          : 'قرار وتوجيه مدير السلامة (اختياري):'}
                    </label>
                    <textarea
                      rows={2}
                      value={actionNote}
                      onChange={(e) => setActionNote(e.target.value)}
                      placeholder={
                        showEmployeeStep
                          ? 'أقرّ باطلاعي على تفاصيل المحضر الإداري...'
                          : showSupervisorStep
                            ? 'تم التحقق ميدانياً من صحة الواقعة...'
                            : 'يُعتمد المحضر الإداري وتُطبق نقاط الخصم على مؤشر الانضباط...'
                      }
                      className="w-full px-3 py-2 rounded-xl bg-white border border-[#DCE3DC] text-xs sm:text-sm font-semibold text-[#1F2621] focus:outline-none focus:border-[#3B443B]"
                    />
                  </div>

                  <SignaturePad
                    lang={lang}
                    label={
                      showEmployeeStep
                        ? 'التوقيع الإلكتروني للموظف (إلزامي)'
                        : showSupervisorStep
                          ? 'التوقيع الإلكتروني للمشرف (إلزامي)'
                          : 'التوقيع الإلكتروني لمدير السلامة (إلزامي)'
                    }
                    value={actionSignature}
                    onChange={(sig) => {
                      setActionSignature(sig);
                      setActionError(null);
                    }}
                  />

                  {actionError && (
                    <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800">
                      {actionError}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setExpandedActionMinuteId(null)}
                      className="px-4 py-2 rounded-xl border border-[#DCE3DC] bg-white text-xs font-extrabold text-[#3B443B] cursor-pointer"
                    >
                      إلغاء
                    </button>
                    <button
                      type="button"
                      disabled={submittingAction}
                      onClick={() =>
                        handleStageActionSubmit(
                          minute,
                          showEmployeeStep
                            ? 'employee'
                            : showSupervisorStep
                              ? 'supervisor'
                              : 'manager'
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-white text-xs font-black transition cursor-pointer disabled:opacity-60"
                    >
                      <CheckCircle2 className="w-4 h-4 text-[#4ADE80]" />
                      <span>
                        {submittingAction
                          ? 'جارٍ الحفظ والاعتماد...'
                          : showEmployeeStep
                            ? 'تأكيد الإقرار وإحالة للمشرف'
                            : showSupervisorStep
                              ? 'تأكيد اعتماد المشرف وإحالة للمدير'
                              : 'تأكيد الاعتماد النهائي والختم الرقمي'}
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Soft-Void Action for Manager (3569) & Support (0000) ONLY on Approved Minutes */}
          {!isVoidArchive &&
            minute.approvalStage === 'approved' &&
            canVoidApproved && (
              <div className="pt-2 border-t border-[#E4E9E4] flex items-center justify-between gap-2 flex-wrap">
                <p className="text-[11px] font-bold text-[#5F6862]">
                  السجلات المعتمدة مقفلة نهائياً ولا يمكن حذفها أو تعديلها. لإلغاء أثر المحضر يُحوَّل إلى «سجل ملغى» عبر PIN المدير/الدعم.
                </p>
                <button
                  type="button"
                  onClick={() => onRequestVoidMinute(minute)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-800 text-xs font-black transition cursor-pointer"
                >
                  <Ban className="w-3.5 h-3.5" />
                  <span>إلغاء السجل (سجل ملغى)</span>
                </button>
              </div>
            )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Executive Header */}
      <div className="rounded-2xl bg-[#3B443B] text-white border-b-4 border-[#4ADE80] p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[#4ADE80] text-xs font-black">
              <FileWarning className="w-4 h-4" />
              <span>إدارة السلامة والصحة المهنية — فندق بولمان زمزم مكة</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight">
              المحاضر الإدارية ومسار الاعتماد الثلاثي
            </h1>
            <p className="text-xs sm:text-sm text-[#DCE5DD] font-semibold">
              توثيق المخالفات الإدارية ومؤشر اتصال كول سنتر السلامة (الرقم 13) وربط نقاط الخصم تلقائياً بمؤشر الانضباط بعد الاعتماد الثلاثي.
            </p>
          </div>
          {canCreateMinute && (
            <button
              type="button"
              onClick={() => setActiveTab('create')}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1A241A] text-xs sm:text-sm font-black transition cursor-pointer shrink-0"
            >
              <PlusCircle className="w-4 h-4" />
              <span>إنشاء محضر إداري جديد</span>
            </button>
          )}
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 mt-5">
          <div className="p-3 rounded-xl bg-white/10 border border-white/15">
            <p className="text-[11px] font-bold text-[#DCE5DD]">
              بانتظار إقرار الموظف
            </p>
            <p className="text-xl font-black font-mono-tabular text-white mt-0.5">
              {counts.pendingEmployee}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-white/10 border border-white/15">
            <p className="text-[11px] font-bold text-[#DCE5DD]">
              بانتظار المشرف
            </p>
            <p className="text-xl font-black font-mono-tabular text-amber-300 mt-0.5">
              {counts.pendingSupervisor}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-white/10 border border-white/15">
            <p className="text-[11px] font-bold text-[#DCE5DD]">
              بانتظار المدير
            </p>
            <p className="text-xl font-black font-mono-tabular text-sky-300 mt-0.5">
              {counts.pendingManager}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-white/10 border border-white/15">
            <p className="text-[11px] font-bold text-[#DCE5DD]">
              معتمدة ومطبقة
            </p>
            <p className="text-xl font-black font-mono-tabular text-[#4ADE80] mt-0.5">
              {counts.approved}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-white/10 border border-white/15 col-span-2 sm:col-span-1">
            <p className="text-[11px] font-bold text-[#DCE5DD]">
              سجلات ملغاة (أرشيف)
            </p>
            <p className="text-xl font-black font-mono-tabular text-slate-300 mt-0.5">
              {counts.cancelled}
            </p>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-2xl border border-[#DCE3DC]">
        <button
          type="button"
          onClick={() => setActiveTab('active')}
          className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer ${
            activeTab === 'active'
              ? 'bg-[#3B443B] text-white'
              : 'text-[#3B443B] hover:bg-[#F4F6F4]'
          }`}
        >
          <ClipboardCheck className="w-4 h-4 text-[#4ADE80]" />
          <span>المحاضر النشطة ({counts.totalActive})</span>
        </button>

        {canCreateMinute && (
          <button
            type="button"
            onClick={() => setActiveTab('create')}
            className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer ${
              activeTab === 'create'
                ? 'bg-[#3B443B] text-white'
                : 'text-[#3B443B] hover:bg-[#F4F6F4]'
            }`}
          >
            <PlusCircle className="w-4 h-4 text-[#4ADE80]" />
            <span>إنشاء محضر جديد</span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveTab('archive')}
          className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer ${
            activeTab === 'archive'
              ? 'bg-[#3B443B] text-white'
              : 'text-[#3B443B] hover:bg-[#F4F6F4]'
          }`}
        >
          <Archive className="w-4 h-4 text-[#4ADE80]" />
          <span>أرشيف السجلات الملغاة ({counts.cancelled})</span>
        </button>
      </div>

      {formSuccess && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-xs sm:text-sm font-extrabold text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{formSuccess}</span>
        </div>
      )}

      {/* TAB 2: CREATE FORM */}
      {activeTab === 'create' && canCreateMinute && (
        <form
          onSubmit={handleCreateSubmit}
          className="bg-white rounded-2xl border border-[#DCE3DC] p-5 sm:p-6 space-y-6 shadow-xs"
        >
          <div className="border-b border-[#E4E9E4] pb-3">
            <h2 className="text-base sm:text-lg font-black text-[#2B332B]">
              نموذج تحرير محضر مخالفة إدارية جديد
            </h2>
            <p className="text-xs font-semibold text-[#5F6862] mt-0.5">
              يُرسل المحضر فور حفظه إلى حساب الموظف للتوقيع والإقرار الإلكتروني، ثم يُحال للمشرف ثم لمدير السلامة للاعتماد النهائي.
            </p>
          </div>

          {/* 1. Smart Employee Search & Auto-Fill */}
          <div className="space-y-3">
            <label className="flex items-center gap-1.5 text-xs sm:text-sm font-black text-[#3B443B]">
              <UserCheck className="w-4 h-4 text-[#4ADE80]" />
              <span>
                1. البحث واختيار الموظف (سحب تلقائي للرقم الوظيفي والبيانات الأساسية)
              </span>
            </label>

            <div className="relative">
              <Search className="w-4 h-4 text-[#5F6862] absolute start-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={employeeSearch}
                onChange={(e) => setEmployeeSearch(e.target.value)}
                placeholder="ابحث بالاسم أو الرقم الوظيفي للموظف..."
                className="w-full h-11 ps-10 pe-4 rounded-xl bg-[#F8FAF8] border border-[#DCE3DC] text-xs sm:text-sm font-bold text-[#1F2621] focus:outline-none focus:border-[#3B443B] focus:bg-white"
              />
            </div>

            <div className="max-h-52 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 p-2 rounded-xl bg-[#F4F6F4] border border-[#DCE3DC]">
              {filteredEmployeeChoices.length === 0 ? (
                <p className="col-span-full text-center py-4 text-xs font-bold text-[#5F6862]">
                  لا توجد نتائج مطابقة للبحث.
                </p>
              ) : (
                filteredEmployeeChoices.map((emp) => {
                  const selected = emp.id === selectedEmployeeId;
                  const empStats = getEmployeeDisciplineSummary(
                    emp.id,
                    emp.loginId
                  );
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() => handleSelectEmployee(emp)}
                      className={`p-3 rounded-xl border text-start transition cursor-pointer ${
                        selected
                          ? 'bg-[#3B443B] text-white border-[#3B443B] shadow-xs'
                          : 'bg-white text-[#2B332B] border-[#DCE3DC] hover:border-[#3B443B]/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black truncate">
                          {getLocalizedUserName(emp, 'ar')}
                        </span>
                        <span
                          dir="ltr"
                          className={`text-[11px] font-mono-tabular font-black px-1.5 py-0.5 rounded ${
                            selected
                              ? 'bg-[#4ADE80]/20 text-[#4ADE80]'
                              : 'bg-[#F4F6F4] text-[#3B443B]'
                          }`}
                        >
                          #{emp.loginId}
                        </span>
                      </div>
                      <div
                        className={`flex items-center justify-between gap-2 mt-1.5 text-[11px] font-bold ${
                          selected ? 'text-[#DCE5DD]' : 'text-[#5F6862]'
                        }`}
                      >
                        <span className="truncate">
                          {getUserRoleLabel('ar', emp)}
                        </span>
                        <span className="font-mono-tabular shrink-0">
                          انضباط {empStats.disciplineIndex}%
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Auto-Filled Employee Summary Card */}
            {selectedEmployee && (
              <div className="p-3.5 rounded-xl bg-[#F4F8F4] border-2 border-[#4ADE80]/70 grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <p className="text-[10px] font-extrabold text-[#5F6862]">
                    الاسم الكامل
                  </p>
                  <p className="text-xs sm:text-sm font-black text-[#2B332B]">
                    {getLocalizedUserName(selectedEmployee, 'ar')}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-extrabold text-[#5F6862]">
                    الرقم الوظيفي
                  </p>
                  <p
                    dir="ltr"
                    className="text-xs sm:text-sm font-mono-tabular font-black text-[#3B443B] text-right"
                  >
                    #{selectedEmployee.loginId}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-extrabold text-[#5F6862]">
                    الصفة الوظيفية
                  </p>
                  <p className="text-xs font-bold text-[#2B332B]">
                    {getUserRoleLabel('ar', selectedEmployee)}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-extrabold text-[#5F6862]">
                    مؤشر الانضباط الحالي
                  </p>
                  <p className="text-xs sm:text-sm font-mono-tabular font-black text-emerald-700">
                    {
                      getEmployeeDisciplineSummary(
                        selectedEmployee.id,
                        selectedEmployee.loginId
                      ).disciplineIndex
                    }
                    %
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* 2. Violation Type & Title */}
          <div className="space-y-2.5">
            <label className="block text-xs sm:text-sm font-black text-[#3B443B]">
              2. تصنيف المخالفة الإدارية
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {VIOLATION_OPTIONS.map((opt) => {
                const active = violationType === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectViolationType(opt.id)}
                    className={`p-3 rounded-xl border text-start text-xs font-extrabold transition cursor-pointer flex items-center justify-between gap-2 ${
                      active
                        ? 'bg-[#3B443B] text-white border-[#3B443B]'
                        : 'bg-white text-[#2B332B] border-[#DCE3DC] hover:border-[#3B443B]/45'
                    }`}
                  >
                    <span>{opt.labelAr}</span>
                    <span
                      className={`text-[11px] font-mono-tabular shrink-0 px-1.5 py-0.5 rounded ${
                        active
                          ? 'bg-[#4ADE80]/20 text-[#4ADE80]'
                          : 'bg-[#F4F6F4] text-[#5F6862]'
                      }`}
                    >
                      -{opt.defaultPoints}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Safety Call Center Extension 13 Indicator (ONLY when Call Center No-Response is selected) */}
          {violationType === 'call_center_no_response' && (
            <div className="p-4 rounded-xl bg-[#F8FAF8] border border-[#DCE3DC] space-y-3 overflow-x-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 text-xs sm:text-sm font-black text-[#3B443B]">
                  <PhoneCall className="w-4 h-4 text-[#4ADE80] shrink-0" />
                  <span>3. حالة الاتصال بكول سنتر السلامة — الرقم (13)</span>
                </label>
                <span className="px-2.5 py-1 rounded-lg bg-[#3B443B] text-[#4ADE80] text-xs font-mono-tabular font-black shrink-0">
                  التحويلة المعتمدة: 13
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setCallCenterStatus('answered')}
                  className={`p-3 rounded-xl border-2 text-xs sm:text-sm font-black transition cursor-pointer flex items-center justify-center gap-2 min-w-0 ${
                    callCenterStatus === 'answered'
                      ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                      : 'bg-white text-emerald-900 border-[#DCE3DC] hover:border-emerald-400'
                  }`}
                >
                  <PhoneCall className="w-4 h-4 shrink-0" />
                  <span>تم الرد (الرقم 13)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCallCenterStatus('no_answer')}
                  className={`p-3 rounded-xl border-2 text-xs sm:text-sm font-black transition cursor-pointer flex items-center justify-center gap-2 min-w-0 ${
                    callCenterStatus === 'no_answer'
                      ? 'bg-rose-600 text-white border-rose-700 shadow-xs'
                      : 'bg-white text-rose-900 border-[#DCE3DC] hover:border-rose-400'
                  }`}
                >
                  <PhoneMissed className="w-4 h-4 shrink-0" />
                  <span>لم يتم الرد (الرقم 13)</span>
                </button>

                <div className="min-w-0 w-full max-w-full overflow-hidden">
                  <label className="block text-[11px] font-extrabold text-[#5F6862] mb-1 truncate">
                    وقت محاولة الاتصال بالرقم 13
                  </label>
                  <input
                    type="time"
                    value={callAttemptTime}
                    onChange={(e) => setCallAttemptTime(e.target.value)}
                    className="block w-full max-w-full min-w-0 box-border appearance-none h-10 px-3 rounded-xl bg-white border border-[#DCE3DC] text-xs font-mono-tabular font-black text-[#2B332B]"
                  />
                </div>
              </div>
            </div>
          )}

          {/* 4. Discipline Deduction Points & Shift/Location */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-[#F8FAF8] border border-[#DCE3DC] space-y-2.5 min-w-0">
              <label className="block text-xs sm:text-sm font-black text-[#3B443B]">
                {violationType === 'call_center_no_response' ? '4.' : '3.'} نقاط الخصم من مؤشر الانضباط في ملف الموظف
              </label>
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 items-stretch">
                {QUICK_DEDUCTION_CHIPS.map((pts) => (
                  <button
                    key={pts}
                    type="button"
                    onClick={() => setDeductionPoints(pts)}
                    className={`h-9 px-2 rounded-lg border text-xs font-mono-tabular font-black transition cursor-pointer flex items-center justify-center ${
                      deductionPoints === pts
                        ? 'bg-rose-700 text-white border-rose-800'
                        : 'bg-white text-[#2B332B] border-[#DCE3DC] hover:border-rose-400'
                    }`}
                  >
                    -{pts}
                  </button>
                ))}
                <div className="col-span-2 sm:col-span-1 flex items-center h-9 px-2 rounded-lg bg-white border border-[#DCE3DC] focus-within:border-[#3B443B] min-w-0">
                  <span className="text-[11px] font-black text-[#5F6862] select-none">
                    -
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={50}
                    aria-label="نقاط خصم مخصصة"
                    value={deductionPoints}
                    onChange={(e) =>
                      setDeductionPoints(
                        Math.max(0, Math.min(50, Number(e.target.value) || 0))
                      )
                    }
                    className="w-full min-w-0 h-full bg-transparent text-xs font-mono-tabular font-black text-[#2B332B] text-center focus:outline-none"
                  />
                </div>
              </div>
              <p className="text-[11px] font-semibold text-[#5F6862]">
                تُخصم النقاط تلقائياً من مؤشر الانضباط للموظف فور الاعتماد النهائي من مدير السلامة.
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#F8FAF8] border border-[#DCE3DC] space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-1">
                    الوردية
                  </label>
                  <select
                    value={shift}
                    onChange={(e) => setShift(e.target.value as ShiftType)}
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#DCE3DC] text-xs font-bold text-[#2B332B]"
                  >
                    <option value="morning">الوردية الصباحية</option>
                    <option value="evening">الوردية المسائية</option>
                    <option value="night">الوردية الليلية</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-1">
                    الموقع / الدور
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="مثال: غرفة التحكم / الدور M1"
                    className="w-full h-10 px-3 rounded-xl bg-white border border-[#DCE3DC] text-xs font-bold text-[#2B332B]"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 5. Details */}
          <div className="space-y-1.5">
            <label className="block text-xs sm:text-sm font-black text-[#3B443B]">
              5. تفاصيل المخالفة والواقعة
            </label>
            <textarea
              rows={4}
              value={violationSummary}
              onChange={(e) => setViolationSummary(e.target.value)}
              placeholder="اكتب وصفاً دقيقاً للواقعة أو المخالفة الإدارية ووقت حدوثها..."
              className="w-full px-3.5 py-3 rounded-xl bg-[#F8FAF8] border border-[#DCE3DC] text-xs sm:text-sm font-semibold text-[#1F2621] focus:outline-none focus:border-[#3B443B] focus:bg-white"
            />
          </div>

          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E4E9E4]">
            <button
              type="button"
              onClick={() => setActiveTab('active')}
              className="px-4 py-2.5 rounded-xl border border-[#DCE3DC] bg-white text-xs font-extrabold text-[#3B443B] cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={submittingCreate}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-white text-xs sm:text-sm font-black transition cursor-pointer disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4 text-[#4ADE80]" />
              <span>
                {submittingCreate
                  ? 'جارٍ الحفظ والإرسال...'
                  : 'حفظ المحضر وإرساله لإقرار الموظف'}
              </span>
            </button>
          </div>
        </form>
      )}

      {/* TAB 1 & TAB 3: LIST & FILTERS */}
      {(activeTab === 'active' || activeTab === 'archive') && (
        <div className="space-y-4">
          {/* Search & Filter Bar */}
          <div className="bg-white rounded-2xl border border-[#DCE3DC] p-3.5 flex flex-col md:flex-row items-stretch md:items-center gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#5F6862] absolute start-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={listSearch}
                onChange={(e) => setListSearch(e.target.value)}
                placeholder="بحث برقم المحضر، اسم الموظف، أو الرقم الوظيفي..."
                className="w-full h-10 ps-10 pe-4 rounded-xl bg-[#F8FAF8] border border-[#DCE3DC] text-xs sm:text-sm font-bold text-[#1F2621] focus:outline-none focus:border-[#3B443B]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {activeTab === 'active' &&
                (
                  [
                    { id: 'all', label: 'الكل' },
                    { id: 'pending_employee', label: 'بانتظار الموظف' },
                    { id: 'pending_supervisor', label: 'بانتظار المشرف' },
                    { id: 'pending_manager', label: 'بانتظار المدير' },
                    { id: 'approved', label: 'معتمد نهائياً' },
                  ] as const
                ).map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setStageFilter(chip.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                      stageFilter === chip.id
                        ? 'bg-[#3B443B] text-white'
                        : 'bg-[#F4F6F4] text-[#3B443B] hover:bg-[#E7ECE7]'
                    }`}
                  >
                    {chip.label}
                  </button>
                ))}
              <button
                type="button"
                onClick={() => setIsPrintingLog(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#47524A] hover:bg-[#3A433C] text-white text-xs font-extrabold transition cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-[#4ADE80]" />
                <span>طباعة السجل / PDF</span>
              </button>
            </div>
          </div>

          {/* Cards */}
          {activeTab === 'active' ? (
            filteredActiveMinutes.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#DCE3DC] p-10 text-center space-y-2">
                <User className="w-8 h-8 text-[#5F6862] mx-auto opacity-60" />
                <p className="text-sm font-black text-[#2B332B]">
                  لا توجد محاضر إدارية نشطة مطابقة للفلتر الحالي
                </p>
                <p className="text-xs font-semibold text-[#5F6862]">
                  {canCreateMinute
                    ? 'يمكنك تحرير محضر إداري جديد من الزر أعلاه.'
                    : 'ستظهر هنا أي محاضر إدارية موجهة إليك للإقرار والتوقيع الإلكتروني.'}
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredActiveMinutes.map((minute) =>
                  renderMinuteCard(minute, false)
                )}
              </div>
            )
          ) : filteredArchiveMinutes.length === 0 ? (
            <div className="bg-white rounded-2xl border border-[#DCE3DC] p-10 text-center space-y-2">
              <Archive className="w-8 h-8 text-[#5F6862] mx-auto opacity-60" />
              <p className="text-sm font-black text-[#2B332B]">
                لا توجد محاضر إدارية ملغاة في الأرشيف
              </p>
              <p className="text-xs font-semibold text-[#5F6862]">
                السجلات الملغاة تظهر في الأرشيف فقط دون أي أثر على مؤشر الانضباط أو التقييم الشهري.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredArchiveMinutes.map((minute) =>
                renderMinuteCard(minute, true)
              )}
            </div>
          )}
        </div>
      )}

      {shareMinute && (
        <UnifiedPngShareModal
          open={Boolean(shareMinute)}
          lang={lang}
          refId={shareMinute.id}
          titleAr="مشاركة بطاقة المحضر الإداري عبر واتساب"
          titleEn="Share Administrative Minute Card"
          filenamePrefix="pullman-hse-minute"
          initialText={buildAdminMinuteWhatsAppText(shareMinute)}
          generateCardBlob={() => generateAdminMinuteCardBlob(shareMinute)}
          onClose={() => setShareMinute(null)}
        />
      )}

      <PullmanLogTablePrintPortal
        open={isPrintingLog}
        onClose={() => setIsPrintingLog(false)}
        titleAr={
          activeTab === 'archive'
            ? 'أرشيف المحاضر الإدارية الملغاة'
            : 'سجل المحاضر الإدارية ومسار الاعتماد'
        }
        subtitleAr="كشف رسمي موثق للمحاضر الإدارية والمخالفات وحالة التوقيع والاعتماد — فندق بولمان زمزم مكة"
        preparedByName={getLocalizedUserName(currentUser, 'ar') || currentUser.name}
        stats={[
          { label: 'إجمالي النشطة', value: counts.totalActive },
          { label: 'بانتظار الموظف', value: counts.pendingEmployee, tone: 'red' },
          {
            label: 'بانتظار المشرف / المدير',
            value: counts.pendingSupervisor + counts.pendingManager,
            tone: 'amber',
          },
          { label: 'معتمد نهائياً', value: counts.approved, tone: 'green' },
        ]}
        columns={[
          { key: 'ref', label: 'رقم المحضر والتاريخ', mono: true },
          { key: 'employee', label: 'الموظف المعني' },
          { key: 'violation', label: 'نوع وتفاصيل المخالفة' },
          { key: 'shift', label: 'الوردية والموقع' },
          { key: 'stage', label: 'مرحلة الاعتماد', align: 'center' },
          { key: 'creator', label: 'المُحرر' },
        ]}
        rows={(activeTab === 'archive'
          ? filteredArchiveMinutes
          : filteredActiveMinutes
        ).map<PrintLogRow>((minute) => ({
          id: minute.id,
          cells: {
            ref: `${minute.id}\n${minute.violationDate || ''}${minute.violationTime ? ` ${minute.violationTime}` : ''}`,
            employee: `${minute.employeeName || '—'}${minute.employeeLoginId ? ` (#${minute.employeeLoginId})` : ''}`,
            violation: `${minute.violationTypeLabelAr}${minute.summary ? ` — ${minute.summary}` : ''}`,
            shift: `${getShiftLabel('ar', minute.shift)}${minute.location ? ` · ${minute.location}` : ''}`,
            stage:
              activeTab === 'archive'
                ? 'ملغى إدارياً'
                : getStageLabel(minute.approvalStage),
            creator: minute.createdByName || '—',
          },
        }))}
      />
    </div>
  );
}
