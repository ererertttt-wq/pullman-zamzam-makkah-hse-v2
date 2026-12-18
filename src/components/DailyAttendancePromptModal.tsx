import {
  CalendarCheck,
  CheckCircle2,
  Clock,
  Moon,
  Sun,
  Sunset,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { getLocalizedUserName } from '../i18n';
import type { Language, ShiftType, UserAccount } from '../types';
import {
  SHIFT_SCHEDULE,
  getEmployeeAssignedShift,
  getMakkahWeekdayKey,
  getOperationalDateForShift,
  getWeekdayLabelAr,
  isEmployeeOnWeeklyRestDay,
} from '../utils/makkahTime';
import {
  detectActiveShift,
  getMakkahCurrentHHMM,
} from '../views/ShiftAttendanceView';

interface DailyAttendancePromptModalProps {
  open: boolean;
  lang: Language;
  user: UserAccount;
  isRestDayToday?: boolean;
  submitting?: boolean;
  onConfirmCheckIn: (shift: ShiftType) => Promise<void> | void;
  onSkip: () => void;
}

const SHIFT_OPTIONS: Array<{
  id: ShiftType;
  arLabel: string;
  enLabel: string;
  hoursLabel: string;
  icon: typeof Sun;
}> = [
  {
    id: 'morning',
    arLabel: SHIFT_SCHEDULE.MORNING.name,
    enLabel: SHIFT_SCHEDULE.MORNING.nameEn,
    hoursLabel: SHIFT_SCHEDULE.MORNING.hoursLabel,
    icon: Sun,
  },
  {
    id: 'evening',
    arLabel: SHIFT_SCHEDULE.EVENING.name,
    enLabel: SHIFT_SCHEDULE.EVENING.nameEn,
    hoursLabel: SHIFT_SCHEDULE.EVENING.hoursLabel,
    icon: Sunset,
  },
  {
    id: 'night',
    arLabel: SHIFT_SCHEDULE.NIGHT.name,
    enLabel: SHIFT_SCHEDULE.NIGHT.nameEn,
    hoursLabel: SHIFT_SCHEDULE.NIGHT.hoursLabel,
    icon: Moon,
  },
];

export function DailyAttendancePromptModal({
  open,
  lang,
  user,
  isRestDayToday = false,
  submitting = false,
  onConfirmCheckIn,
  onSkip,
}: DailyAttendancePromptModalProps) {
  const isAr = lang === 'ar';
  const hasExplicitShift = Boolean(user.assignedShift || user.defaultShift);
  const assignedShift: ShiftType | undefined = hasExplicitShift
    ? getEmployeeAssignedShift(user)
    : undefined;
  const [suggestedShift, setSuggestedShift] = useState<ShiftType>(
    () => assignedShift || detectActiveShift()
  );
  const [selectedShift, setSelectedShift] = useState<ShiftType>(
    () => assignedShift || detectActiveShift()
  );
  const [currentTime, setCurrentTime] = useState<string>(() =>
    getMakkahCurrentHHMM()
  );
  const [todayDate, setTodayDate] = useState<string>(() =>
    getOperationalDateForShift(assignedShift || detectActiveShift())
  );

  useEffect(() => {
    if (!open) return;
    const effectiveShift = assignedShift || detectActiveShift();
    setSuggestedShift(effectiveShift);
    setSelectedShift(effectiveShift);
    setCurrentTime(getMakkahCurrentHHMM());
    setTodayDate(getOperationalDateForShift(effectiveShift));
    const timer = window.setInterval(() => {
      const activeShift = assignedShift || detectActiveShift();
      setSuggestedShift(activeShift);
      setCurrentTime(getMakkahCurrentHHMM());
      setTodayDate(getOperationalDateForShift(activeShift));
    }, 15000);
    return () => window.clearInterval(timer);
  }, [open, user.id, assignedShift]);

  useEffect(() => {
    if (!open) return;
    setTodayDate(getOperationalDateForShift(selectedShift));
  }, [open, selectedShift]);

  if (!open) return null;

  const employeeName = getLocalizedUserName(user, 'ar') || user.name;
  const effectiveRestDayToday =
    isRestDayToday || isEmployeeOnWeeklyRestDay(user, todayDate);
  const todayWeekdayAr = getWeekdayLabelAr(getMakkahWeekdayKey(todayDate));
  const visibleShiftOptions = assignedShift
    ? SHIFT_OPTIONS.filter((opt) => opt.id === assignedShift)
    : SHIFT_OPTIONS;

  return (
    <div
      dir="rtl"
      className="no-print fixed inset-0 z-[95] bg-[#1F261F]/70 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="daily-attendance-modal-title"
    >
      <div className="w-full max-w-md bg-[#FFFFFF] rounded-2xl border border-[#D5DDD6] shadow-2xl overflow-hidden">
        {/* Pullman Olive-Charcoal Header (#3B443B) with Mint Accent (#4ADE80) */}
        <div className="bg-[#3B443B] border-b-4 border-[#4ADE80] px-5 py-5 text-[#FFFFFF]">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-[#FFFFFF]/10 border border-[#4ADE80]/60 text-[#4ADE80] flex items-center justify-center shrink-0">
              <CalendarCheck className="w-6 h-6" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-[11px] font-extrabold text-[#4ADE80] font-mono-tabular tracking-wide">
                فندق بولمان زمزم مكة • {todayDate}
              </p>
              <h2
                id="daily-attendance-modal-title"
                className="text-base sm:text-lg font-black text-[#FFFFFF] leading-snug"
              >
                تأكيد تسجيل الحضور والوردية
              </h2>
            </div>
          </div>
        </div>

        {/* Crisp White Body (#FFFFFF) */}
        <div className="bg-[#FFFFFF] p-5 sm:p-6 space-y-4">
          <div className="space-y-1.5">
            <h3 className="text-sm sm:text-[15px] font-black text-[#1F261F] leading-relaxed">
              مرحباً {employeeName} — هل ترغب في تسجيل حضورك لوردية اليوم الآن؟
            </h3>
            <p className="text-xs text-[#525E54] leading-relaxed font-medium">
              {isAr
                ? 'سيتم تسجيل حضورك بحالة «حاضر» في ورديتك المجدولة فقط لتاريخ اليوم بتوقيت مكة المكرمة دون التأثير على أي وردية أخرى.'
                : 'Your attendance will be saved strictly to your assigned shift roster as Present with exact Makkah timestamp.'}
            </p>
            {effectiveRestDayToday && (
              <div className="mt-2 p-3 rounded-xl bg-[#F4F6F4] border border-[#4ADE80] text-xs font-extrabold text-[#3B443B] leading-relaxed">
                ملاحظة: اليوم ({todayWeekdayAr}) مسجل كـ «راحة أسبوعية» في جدولك — يمكنك الضغط على «تخطي الآن» أو تسجيل حضورك في حال العمل الإضافي أو التغطية.
              </div>
            )}
          </div>

          {/* Makkah Live Clock Bar */}
          <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-[#F4F6F4] border border-[#D5DDD6] text-xs font-extrabold text-[#3B443B]">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-[#3B443B]" />
              <span>توقيت مكة المكرمة</span>
            </span>
            <span
              dir="ltr"
              className="px-2.5 py-0.5 rounded-lg bg-[#4ADE80]/25 text-[#1F261F] border border-[#4ADE80] font-mono-tabular font-black"
            >
              {currentTime}
            </span>
          </div>

          {/* Makkah Shift Selector Buttons — strictly bound to assigned shift when defined */}
          <div className="space-y-2">
            {visibleShiftOptions.map((opt) => {
              const Icon = opt.icon;
              const isSelected = selectedShift === opt.id;
              const isSuggested = suggestedShift === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={submitting || Boolean(assignedShift)}
                  onClick={() => setSelectedShift(opt.id)}
                  className={`w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border text-start transition cursor-pointer disabled:cursor-default ${
                    isSelected
                      ? 'bg-[#3B443B] text-[#FFFFFF] border-[#3B443B] shadow-xs'
                      : 'bg-[#FFFFFF] text-[#1F261F] border-[#D5DDD6] hover:border-[#3B443B]/45 hover:bg-[#F4F6F4]/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-[#4ADE80]/20 text-[#4ADE80]'
                          : 'bg-[#F4F6F4] text-[#3B443B]'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-extrabold flex items-center gap-1.5 flex-wrap">
                        <span>
                          {opt.arLabel} ({opt.hoursLabel})
                        </span>
                      </div>
                      {isSuggested && (
                        <div
                          className={`text-[10.5px] font-bold mt-0.5 ${
                            isSelected ? 'text-[#4ADE80]' : 'text-[#525E54]'
                          }`}
                        >
                          {assignedShift
                            ? 'ورديتك المسجلة رسمياً في جدول الفريق'
                            : 'مقترحة تلقائياً حسب توقيت مكة الحالي'}
                        </div>
                      )}
                    </div>
                  </div>

                  {isSelected && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#4ADE80] text-[#1F261F] text-[10.5px] font-black shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{assignedShift ? 'ورديتك' : 'مختارة'}</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col gap-2.5 pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void onConfirmCheckIn(selectedShift)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl bg-[#4ADE80] hover:bg-[#5CE68C] text-[#1F261F] text-sm font-black shadow-sm transition cursor-pointer disabled:opacity-60"
            >
              <CheckCircle2 className="w-4 h-4 text-[#3B443B] shrink-0" />
              <span>
                {submitting
                  ? 'جارٍ تسجيل حضورك الآن...'
                  : 'نعم، تسجيل حضوري الآن'}
              </span>
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={onSkip}
              className="w-full inline-flex items-center justify-center px-4 py-3 rounded-xl bg-[#FFFFFF] hover:bg-[#F4F6F4] border border-[#D5DDD6] text-[#3B443B] text-xs sm:text-sm font-extrabold transition cursor-pointer disabled:opacity-50"
            >
              تخطي الآن
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
