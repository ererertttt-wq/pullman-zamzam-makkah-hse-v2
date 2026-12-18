import {
  ArrowLeftRight,
  CalendarOff,
  Check,
  Clock,
  Lock,
  Moon,
  Save,
  Sun,
  Sunset,
  User,
  Users,
  X,
} from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getLocalizedUserName, getUserRoleLabel } from '../i18n';
import { fetchSingleUserFromFirestore } from '../services/firestoreSync';
import type {
  AdminViolationMinute,
  Language,
  ShiftType,
  UserAccount,
  WeekdayKey,
} from '../types';
import {
  getStandardShiftWindow,
  getWeekdayLabelAr,
  normalizeWeeklyRestDays,
  WEEKDAY_OPTIONS,
} from '../utils/makkahTime';
import {
  canEditEmployeeShiftSchedule,
  getOperationalStaffUsers,
} from '../utils/permissions';
import { WHOLE_HOUR_OPTIONS } from '../utils/whatsappTemplates';

interface EmployeeProfileModalProps {
  open: boolean;
  lang: Language;
  currentUser: UserAccount;
  users: UserAccount[];
  adminMinutes?: AdminViolationMinute[];
  onClose: () => void;
  onHydrateUserFromCloud?: (user: UserAccount) => void;
  onSaveSchedule: (
    userId: string,
    payload: {
      assignedShift: ShiftType;
      shiftFrom: string;
      shiftTo: string;
      weeklyRestDays: WeekdayKey[];
    }
  ) => Promise<string | null> | string | null;
}

const SHIFT_CHOICES: Array<{
  id: ShiftType;
  label: string;
  hours: string;
  icon: typeof Sun;
}> = [
  {
    id: 'morning',
    label: 'الوردية الصباحية',
    hours: '08:00 - 17:00',
    icon: Sun,
  },
  {
    id: 'evening',
    label: 'الوردية المسائية',
    hours: '15:00 - 00:00',
    icon: Sunset,
  },
  {
    id: 'night',
    label: 'الوردية الليلية',
    hours: '23:00 - 08:00',
    icon: Moon,
  },
];

function cleanArabicDepartment(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return 'إدارة السلامة والصحة المهنية';
  const stripped = trimmed.replace(/\s*\|\s*[A-Za-z][^|]*$/g, '').trim();
  if (!stripped || /^[A-Za-z\s&/-]+$/.test(stripped)) {
    return 'إدارة السلامة والصحة المهنية';
  }
  return stripped;
}

export function EmployeeProfileModal({
  open,
  lang,
  currentUser,
  users,
  adminMinutes = [],
  onClose,
  onHydrateUserFromCloud,
  onSaveSchedule,
}: EmployeeProfileModalProps) {
  const canEdit = canEditEmployeeShiftSchedule(currentUser);

  const editableEmployees = useMemo(() => {
    const ops = getOperationalStaffUsers(users);
    const hasCurrent = ops.some((u) => u.id === currentUser.id);
    const list = hasCurrent ? ops : [currentUser, ...ops];
    return [...list].sort((a, b) => {
      if (a.id === currentUser.id) return -1;
      if (b.id === currentUser.id) return 1;
      return getLocalizedUserName(a, 'ar').localeCompare(
        getLocalizedUserName(b, 'ar'),
        'ar'
      );
    });
  }, [users, currentUser]);

  const [selectedUserId, setSelectedUserId] = useState<string>(currentUser.id);

  const targetUser = useMemo(() => {
    if (!canEdit) return currentUser;
    return (
      editableEmployees.find((u) => u.id === selectedUserId) || currentUser
    );
  }, [canEdit, editableEmployees, selectedUserId, currentUser]);

  const initialShift =
    targetUser.assignedShift || targetUser.defaultShift || 'morning';
  const [assignedShift, setAssignedShift] = useState<ShiftType>(initialShift);
  const [shiftFrom, setShiftFrom] = useState<string>(
    targetUser.shiftFrom ||
      targetUser.shiftHours?.from ||
      getStandardShiftWindow(initialShift).from
  );
  const [shiftTo, setShiftTo] = useState<string>(
    targetUser.shiftTo ||
      targetUser.shiftHours?.to ||
      getStandardShiftWindow(initialShift).to
  );
  const [weeklyRestDays, setWeeklyRestDays] = useState<WeekdayKey[]>(
    normalizeWeeklyRestDays(targetUser.weeklyRestDays)
  );
  const [saving, setSaving] = useState(false);
  const [loadingCloudUser, setLoadingCloudUser] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const prevOpenRef = useRef(false);
  const isDirtyRef = useRef(false);
  const activeTargetIdRef = useRef(targetUser.id);
  const latestTargetUserRef = useRef(targetUser);
  latestTargetUserRef.current = targetUser;
  const onHydrateUserFromCloudRef = useRef(onHydrateUserFromCloud);
  onHydrateUserFromCloudRef.current = onHydrateUserFromCloud;

  const applyUserScheduleToForm = useCallback((user: UserAccount) => {
    const shift = user.assignedShift || user.defaultShift || 'morning';
    const defWindow = getStandardShiftWindow(shift);
    setAssignedShift(shift);
    setShiftFrom(user.shiftFrom || user.shiftHours?.from || defWindow.from);
    setShiftTo(user.shiftTo || user.shiftHours?.to || defWindow.to);
    setWeeklyRestDays(normalizeWeeklyRestDays(user.weeklyRestDays));
  }, []);

  // Initialize cleanly ONLY on modal open transition (never reset on users array updates)
  useEffect(() => {
    if (open && !prevOpenRef.current) {
      isDirtyRef.current = false;
      setSelectedUserId(currentUser.id);
      activeTargetIdRef.current = currentUser.id;
      applyUserScheduleToForm(currentUser);
      setErrorMsg(null);
      setSavedNotice(null);
    }
    prevOpenRef.current = open;
  }, [open, currentUser, applyUserScheduleToForm]);

  const effectiveTargetId = canEdit ? selectedUserId : currentUser.id;

  // Fetch the latest saved schedule & weeklyRestDays directly from Firestore when opening or switching employees
  useEffect(() => {
    if (!open || !effectiveTargetId) return;
    activeTargetIdRef.current = effectiveTargetId;
    let cancelled = false;
    setLoadingCloudUser(true);

    fetchSingleUserFromFirestore(effectiveTargetId)
      .then((cloudUser) => {
        if (
          cancelled ||
          !cloudUser ||
          activeTargetIdRef.current !== effectiveTargetId
        ) {
          return;
        }
        onHydrateUserFromCloudRef.current?.(cloudUser);
        if (isDirtyRef.current) return;

        const localUser = latestTargetUserRef.current;
        const localTs = localUser.updatedAt
          ? Date.parse(localUser.updatedAt) || 0
          : 0;
        const cloudTs = cloudUser.updatedAt
          ? Date.parse(cloudUser.updatedAt) || 0
          : 0;
        const preferCloud = cloudTs >= localTs;

        const resolvedShift =
          (preferCloud
            ? cloudUser.assignedShift ||
              cloudUser.defaultShift ||
              localUser.assignedShift ||
              localUser.defaultShift
            : localUser.assignedShift ||
              localUser.defaultShift ||
              cloudUser.assignedShift ||
              cloudUser.defaultShift) || 'morning';
        const defWindow = getStandardShiftWindow(resolvedShift);
        const resolvedFrom =
          (preferCloud
            ? cloudUser.shiftFrom ||
              cloudUser.shiftHours?.from ||
              localUser.shiftFrom ||
              localUser.shiftHours?.from
            : localUser.shiftFrom ||
              localUser.shiftHours?.from ||
              cloudUser.shiftFrom ||
              cloudUser.shiftHours?.from) || defWindow.from;
        const resolvedTo =
          (preferCloud
            ? cloudUser.shiftTo ||
              cloudUser.shiftHours?.to ||
              localUser.shiftTo ||
              localUser.shiftHours?.to
            : localUser.shiftTo ||
              localUser.shiftHours?.to ||
              cloudUser.shiftTo ||
              cloudUser.shiftHours?.to) || defWindow.to;
        const resolvedRestDays = preferCloud
          ? Array.isArray(cloudUser.weeklyRestDays)
            ? normalizeWeeklyRestDays(cloudUser.weeklyRestDays)
            : normalizeWeeklyRestDays(localUser.weeklyRestDays)
          : Array.isArray(localUser.weeklyRestDays)
            ? normalizeWeeklyRestDays(localUser.weeklyRestDays)
            : normalizeWeeklyRestDays(cloudUser.weeklyRestDays);

        setAssignedShift(resolvedShift);
        setShiftFrom(resolvedFrom);
        setShiftTo(resolvedTo);
        setWeeklyRestDays(resolvedRestDays);
      })
      .finally(() => {
        if (!cancelled) setLoadingCloudUser(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, effectiveTargetId]);

  if (!open) return null;

  const handleSelectEmployee = (newUserId: string) => {
    isDirtyRef.current = false;
    setSelectedUserId(newUserId);
    activeTargetIdRef.current = newUserId;
    const nextUser =
      editableEmployees.find((u) => u.id === newUserId) || currentUser;
    applyUserScheduleToForm(nextUser);
    setErrorMsg(null);
    setSavedNotice(null);
  };

  const handleSelectShift = (shift: ShiftType) => {
    if (!canEdit) return;
    isDirtyRef.current = true;
    setAssignedShift(shift);
    const defWindow = getStandardShiftWindow(shift);
    setShiftFrom(defWindow.from);
    setShiftTo(defWindow.to);
    setErrorMsg(null);
    setSavedNotice(null);
  };

  const handleToggleRestDay = (day: WeekdayKey) => {
    if (!canEdit) return;
    isDirtyRef.current = true;
    setErrorMsg(null);
    setSavedNotice(null);
    setWeeklyRestDays((prev) => {
      if (prev.includes(day)) {
        return prev.filter((d) => d !== day);
      }
      if (prev.length >= 2) {
        setErrorMsg('يمكن اختيار يومين راحة أسبوعية كحد أقصى لكل موظف.');
        return prev;
      }
      return [...prev, day];
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit || saving) return;
    setSaving(true);
    setErrorMsg(null);
    setSavedNotice(null);
    const cleanedRestDays = normalizeWeeklyRestDays(weeklyRestDays);
    try {
      const err = await onSaveSchedule(targetUser.id, {
        assignedShift,
        shiftFrom,
        shiftTo,
        weeklyRestDays: cleanedRestDays,
      });
      if (err) {
        setErrorMsg(err);
      } else {
        isDirtyRef.current = false;
        setWeeklyRestDays(cleanedRestDays);
        setSavedNotice('تم حفظ إعدادات الدوام ويومي الراحة الأسبوعية بنجاح');
      }
    } finally {
      setSaving(false);
    }
  };

  const displayName = getLocalizedUserName(targetUser, 'ar') || targetUser.name;
  const initials = displayName.trim().slice(0, 2);
  const roleLabel = getUserRoleLabel(lang, targetUser);
  const departmentLabel = cleanArabicDepartment(targetUser.department);

  return (
    <div
      className="no-print fixed inset-0 z-[95] bg-[#1A201A]/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-xl max-h-[92vh] bg-[#FFFFFF] rounded-2xl border border-[#D8DFD8] shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="bg-[#3B443B] border-b-4 border-[#4ADE80] px-5 py-4 text-[#FFFFFF] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-[#4ADE80]/15 border border-[#4ADE80]/50 text-[#4ADE80] font-black flex items-center justify-center text-sm shrink-0">
              {initials}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-extrabold text-[#4ADE80]">
                إدارة السلامة والصحة المهنية
              </p>
              <h2 className="text-base sm:text-lg font-black text-[#FFFFFF] truncate">
                الملف الشخصي وإعدادات الدوام
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-2 rounded-xl text-[#FFFFFF]/80 hover:bg-[#FFFFFF]/10 transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form
          onSubmit={handleSubmit}
          className="p-5 sm:p-6 overflow-y-auto space-y-5 bg-[#FFFFFF]"
        >
          {/* Manager / Supervisor Quick Staff Picker */}
          {canEdit && editableEmployees.length > 1 && (
            <div className="p-3.5 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8] space-y-2">
              <label
                htmlFor="profile-employee-selector"
                className="flex items-center gap-1.5 text-xs font-extrabold text-[#3B443B]"
              >
                <Users className="w-4 h-4 text-[#3B443B]" />
                <span>عرض / تعديل جدول الدوام للموظف:</span>
              </label>
              <select
                id="profile-employee-selector"
                value={targetUser.id}
                onChange={(e) => handleSelectEmployee(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-[#FFFFFF] border border-[#D8DFD8] text-xs sm:text-sm font-bold text-[#3B443B] focus:outline-none focus:border-[#3B443B]"
              >
                {editableEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {getLocalizedUserName(emp, 'ar')} (#{emp.loginId}) —{' '}
                    {getUserRoleLabel('ar', emp)}
                    {emp.id === currentUser.id ? ' (حسابي)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Employee Summary Card */}
          <div className="p-4 rounded-xl bg-[#F8FAF8] border border-[#D8DFD8] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#3B443B] text-[#4ADE80] flex items-center justify-center shrink-0">
                <User className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-black text-[#3B443B] truncate">
                  {displayName}
                </p>
                <p className="text-xs font-bold text-[#4B5563] mt-0.5">
                  {roleLabel} ·{' '}
                  <span dir="ltr" className="font-mono-tabular text-[#3B443B]">
                    #{targetUser.loginId}
                  </span>
                </p>
              </div>
            </div>
            <span className="text-xs font-extrabold text-[#3B443B]">
              {departmentLabel}
            </span>
          </div>

          {/* Live Discipline Index linked to Approved Administrative Minutes (Voided = 0 impact) */}
          {(() => {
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
                m.employeeId === targetUser.id ||
                m.employeeLoginId === targetUser.loginId
              );
            });
            const deductedPoints = approvedMinutes.reduce(
              (sum, m) => sum + (Number(m.deductionPoints) || 0),
              0
            );
            const disciplineIndex = Math.max(0, 100 - deductedPoints);
            return (
              <div className="p-3.5 rounded-xl bg-[#F4F8F4] border border-[#DCE3DC] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-black text-[#3B443B]">
                    مؤشر الانضباط الوظيفي (مرتبط بالمحاضر الإدارية المعتمدة)
                  </p>
                  <p className="text-[11px] font-semibold text-[#5F6862] mt-0.5">
                    عدد المحاضر المعتمدة: {approvedMinutes.length} · إجمالي نقاط الخصم: -{deductedPoints} نقطة (السجلات الملغاة لا تؤثر)
                  </p>
                </div>
                <div
                  className={`px-3.5 py-1.5 rounded-xl font-mono-tabular text-sm font-black border ${
                    disciplineIndex >= 85
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                      : disciplineIndex >= 70
                        ? 'bg-amber-50 text-amber-800 border-amber-300'
                        : 'bg-rose-50 text-rose-800 border-rose-300'
                  }`}
                >
                  {disciplineIndex}%
                </div>
              </div>
            );
          })()}

          {/* Read-only notice for regular officers */}
          {!canEdit && (
            <div className="p-3.5 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8] flex items-start gap-2.5 text-xs text-[#3B443B]">
              <Lock className="w-4 h-4 text-[#3B443B] shrink-0 mt-0.5" />
              <p className="font-bold leading-relaxed">
                إعدادات الوردية الأساسية ويومي الراحة الأسبوعية للقراءة فقط. يتم تحديث جدول الدوام عبر مدير السلامة أو مشرف السلامة فقط.
              </p>
            </div>
          )}

          {/* 1. Primary Shift Selector */}
          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs sm:text-sm font-black text-[#3B443B]">
              <Clock className="w-4 h-4 text-[#4ADE80]" />
              <span>الوردية الأساسية</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {SHIFT_CHOICES.map((opt) => {
                const Icon = opt.icon;
                const active = assignedShift === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => handleSelectShift(opt.id)}
                    className={`p-3 rounded-xl border text-start transition flex flex-col gap-1.5 ${
                      active
                        ? 'bg-[#3B443B] text-[#FFFFFF] border-[#3B443B] shadow-xs'
                        : 'bg-[#FFFFFF] text-[#3B443B] border-[#D8DFD8] hover:border-[#3B443B]/45'
                    } ${canEdit ? 'cursor-pointer' : 'cursor-default opacity-90'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className={`w-7 h-7 rounded-lg flex items-center justify-center ${
                          active
                            ? 'bg-[#4ADE80]/20 text-[#4ADE80]'
                            : 'bg-[#F4F6F4] text-[#3B443B]'
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      {active && (
                        <Check className="w-4 h-4 text-[#4ADE80] shrink-0" />
                      )}
                    </div>
                    <span className="text-xs font-extrabold">{opt.label}</span>
                    <span
                      dir="ltr"
                      className={`text-[11px] font-mono-tabular font-bold ${
                        active ? 'text-[#4ADE80]' : 'text-[#4B5563]'
                      }`}
                    >
                      {opt.hours}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. Work Hours (From -> To) */}
          <div className="space-y-2">
            <label className="block text-xs sm:text-sm font-black text-[#3B443B]">
              ساعات الدوام (من ← إلى)
            </label>
            <div
              dir="ltr"
              className="flex items-center gap-2.5 p-3 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8]"
            >
              <div className="flex-1">
                <span className="block text-[10px] font-extrabold text-[#4B5563] mb-1 text-right">
                  من الساعة
                </span>
                <select
                  aria-label="بداية الدوام"
                  value={shiftFrom}
                  disabled={!canEdit}
                  onChange={(e) => {
                    isDirtyRef.current = true;
                    setShiftFrom(e.target.value);
                    setSavedNotice(null);
                  }}
                  className="w-full h-11 px-3 rounded-xl bg-[#FFFFFF] border border-[#D8DFD8] text-sm font-mono-tabular font-extrabold text-[#3B443B] disabled:opacity-80 disabled:cursor-not-allowed"
                >
                  {WHOLE_HOUR_OPTIONS.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
              <ArrowLeftRight className="w-4 h-4 text-[#3B443B] shrink-0 mt-4" />
              <div className="flex-1">
                <span className="block text-[10px] font-extrabold text-[#4B5563] mb-1 text-right">
                  إلى الساعة
                </span>
                <select
                  aria-label="نهاية الدوام"
                  value={shiftTo}
                  disabled={!canEdit}
                  onChange={(e) => {
                    isDirtyRef.current = true;
                    setShiftTo(e.target.value);
                    setSavedNotice(null);
                  }}
                  className="w-full h-11 px-3 rounded-xl bg-[#FFFFFF] border border-[#D8DFD8] text-sm font-mono-tabular font-extrabold text-[#3B443B] disabled:opacity-80 disabled:cursor-not-allowed"
                >
                  {WHOLE_HOUR_OPTIONS.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* 3. Two Weekly Rest Days Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-xs sm:text-sm font-black text-[#3B443B]">
                <CalendarOff className="w-4 h-4 text-[#4ADE80]" />
                <span>يومي الراحة الأسبوعية</span>
              </label>
              <span className="text-[11px] font-extrabold text-[#4B5563] font-mono-tabular">
                {weeklyRestDays.length} / 2 أيام
              </span>
            </div>

            <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
              {WEEKDAY_OPTIONS.map((day) => {
                const selected = weeklyRestDays.includes(day.key);
                return (
                  <button
                    key={day.key}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => handleToggleRestDay(day.key)}
                    className={`py-2.5 px-2 rounded-xl border text-xs font-extrabold transition text-center ${
                      selected
                        ? 'bg-[#4ADE80] text-[#3B443B] border-[#3B443B] shadow-xs'
                        : 'bg-[#FFFFFF] text-[#3B443B] border-[#D8DFD8] hover:border-[#3B443B]/45'
                    } ${canEdit ? 'cursor-pointer' : 'cursor-default opacity-85'}`}
                  >
                    {day.ar}
                  </button>
                );
              })}
            </div>

            <p className="text-[11px] font-semibold text-[#4B5563]">
              {weeklyRestDays.length > 0
                ? `أيام الراحة المحددة: ${weeklyRestDays.map(getWeekdayLabelAr).join('، ')} — يتم تسجيل الموظف تلقائياً بحالة «راحة» في هذه الأيام ولا يُحسب غياباً.`
                : 'لم يتم تحديد أيام راحة أسبوعية بعد.'}
            </p>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-[#FEE2E2] border border-[#FCA5A5] text-xs font-bold text-[#991B1B]">
              {errorMsg}
            </div>
          )}

          {savedNotice && (
            <div className="p-3 rounded-xl bg-[#DCFCE7] border border-[#4ADE80] text-xs font-extrabold text-[#166534]">
              {savedNotice}
            </div>
          )}

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-[#E4E9E4]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-[#D8DFD8] bg-[#FFFFFF] hover:bg-[#F4F6F4] text-xs font-extrabold text-[#3B443B] transition cursor-pointer"
            >
              إغلاق
            </button>
            {canEdit && (
              <button
                type="submit"
                disabled={saving || loadingCloudUser}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-[#FFFFFF] text-xs font-black transition cursor-pointer disabled:opacity-60"
              >
                <Save className="w-4 h-4 text-[#4ADE80]" />
                <span>
                  {saving
                    ? 'جارٍ الحفظ...'
                    : loadingCloudUser
                      ? 'جارٍ التحميل...'
                      : 'حفظ إعدادات الدوام'}
                </span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
