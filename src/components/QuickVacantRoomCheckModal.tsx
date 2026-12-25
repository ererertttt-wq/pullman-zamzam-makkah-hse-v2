import { CheckCircle2, DoorOpen, Loader2, Plus, Send, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type {
  EscapeMapStatus,
  Language,
  RoomPhoneStatus,
  UserAccount,
} from '../types';
import { detectActiveShift, getMakkahTodayDateStr } from '../utils/makkahTime';
import {
  buildFloorRoomMapTaskCopy,
  ESCAPE_MAP_FLOOR_SPECS,
  getRoomNumbersForFloor,
} from '../utils/roomMapConfig';
import type { TaskUpsertPayload } from '../views/TasksView';

export interface QuickVacantRoomCheckPayload {
  floor: string;
  roomUpdates: Record<string, { map: EscapeMapStatus; phone: RoomPhoneStatus }>;
  note?: string;
}

interface QuickVacantRoomCheckModalProps {
  lang: Language;
  canAssign?: boolean;
  assignableStaff?: UserAccount[];
  onDispatchFloorTask?: (payload: TaskUpsertPayload) => void | Promise<void>;
  onClose: () => void;
  onSubmit: (
    payload: QuickVacantRoomCheckPayload
  ) => Promise<{ ok: boolean; error?: string }>;
}

const QUICK_VACANT_NOTE_CHIP = 'غرفة شاغرة — تم الفحص';
const SUBMIT_TIMEOUT_MS = 15_000;

export function QuickVacantRoomCheckModal({
  lang,
  canAssign = false,
  assignableStaff = [],
  onDispatchFloorTask,
  onClose,
  onSubmit,
}: QuickVacantRoomCheckModalProps) {
  const canDispatch = Boolean(
    canAssign && onDispatchFloorTask && assignableStaff.length > 0
  );
  const [modalMode, setModalMode] = useState<'check' | 'dispatch'>('check');
  const [assignedEmployeeId, setAssignedEmployeeId] = useState<string>('');
  const [selectedFloor, setSelectedFloor] = useState<string>('01');
  const [roomQuery, setRoomQuery] = useState('');
  const [defaultMapStatus, setDefaultMapStatus] =
    useState<EscapeMapStatus>('OK');
  const [defaultPhoneStatus, setDefaultPhoneStatus] =
    useState<RoomPhoneStatus>('OK');
  const [selectedRooms, setSelectedRooms] = useState<
    Record<string, { map: EscapeMapStatus; phone: RoomPhoneStatus }>
  >({});
  const [note, setNote] = useState<string>(QUICK_VACANT_NOTE_CHIP);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const isP12 = selectedFloor === 'P12';

  const validRooms = useMemo(
    () => getRoomNumbersForFloor(selectedFloor),
    [selectedFloor]
  );

  const validRoomsSet = useMemo(() => new Set(validRooms), [validRooms]);

  const filteredRoomButtons = useMemo(() => {
    const q = roomQuery.trim().toLowerCase();
    if (!q) return validRooms;
    return validRooms.filter((rm) => rm.toLowerCase().includes(q));
  }, [validRooms, roomQuery]);

  const selectedRoomKeys = useMemo(
    () => validRooms.filter((rm) => Boolean(selectedRooms[rm])),
    [validRooms, selectedRooms]
  );

  const handleFloorChange = (nextFloor: string) => {
    setSelectedFloor(nextFloor);
    setSelectedRooms({});
    setRoomQuery('');
    setErrorMsg(null);
  };

  const toggleRoom = (roomNo: string) => {
    setSelectedRooms((prev) => {
      if (prev[roomNo]) {
        const next = { ...prev };
        delete next[roomNo];
        return next;
      }
      return {
        ...prev,
        [roomNo]: { map: defaultMapStatus, phone: defaultPhoneStatus },
      };
    });
    setErrorMsg(null);
  };

  const handleQuickAddInput = () => {
    const tokens = roomQuery
      .split(/[\s,،]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (tokens.length === 0) return;

    const matched: string[] = [];
    const invalid: string[] = [];
    for (const tok of tokens) {
      if (validRoomsSet.has(tok)) {
        matched.push(tok);
      } else {
        invalid.push(tok);
      }
    }

    if (matched.length > 0) {
      setSelectedRooms((prev) => {
        const next = { ...prev };
        for (const rm of matched) {
          if (!next[rm]) {
            next[rm] = { map: defaultMapStatus, phone: defaultPhoneStatus };
          }
        }
        return next;
      });
      setRoomQuery('');
      setErrorMsg(null);
    }

    if (invalid.length > 0 && matched.length === 0) {
      setErrorMsg(
        lang === 'ar'
          ? isP12
            ? `رقم النقطة (${invalid.join('، ')}) غير موجود في الطابق ${selectedFloor}.`
            : `رقم الغرفة (${invalid.join('، ')}) غير موجود في الطابق ${selectedFloor}.`
          : isP12
            ? `Map point (${invalid.join(', ')}) is not valid on Floor ${selectedFloor}.`
            : `Room (${invalid.join(', ')}) is not valid on Floor ${selectedFloor}.`
      );
    }
  };

  const applyGlobalMapStatus = (nextMap: EscapeMapStatus) => {
    setDefaultMapStatus(nextMap);
    setSelectedRooms((prev) => {
      const keys = Object.keys(prev);
      if (keys.length === 0) return prev;
      const next: typeof prev = {};
      for (const k of keys) {
        next[k] = { ...prev[k], map: nextMap };
      }
      return next;
    });
  };

  const applyGlobalPhoneStatus = (nextPhone: RoomPhoneStatus) => {
    setDefaultPhoneStatus(nextPhone);
    setSelectedRooms((prev) => {
      const keys = Object.keys(prev);
      if (keys.length === 0) return prev;
      const next: typeof prev = {};
      for (const k of keys) {
        next[k] = { ...prev[k], phone: nextPhone };
      }
      return next;
    });
  };

  const handleSubmit = async () => {
    if (submittingRef.current) return;
    if (
      typeof document !== 'undefined' &&
      document.activeElement instanceof HTMLElement
    ) {
      document.activeElement.blur();
    }

    // Also accept a single typed valid room number even if user didn't tap "+ إضافة" first
    let finalUpdates = { ...selectedRooms };
    if (Object.keys(finalUpdates).length === 0 && roomQuery.trim()) {
      const tokens = roomQuery
        .split(/[\s,،]+/)
        .map((s) => s.trim())
        .filter((tok) => validRoomsSet.has(tok));
      for (const rm of tokens) {
        finalUpdates[rm] = { map: defaultMapStatus, phone: defaultPhoneStatus };
      }
    }

    if (Object.keys(finalUpdates).length === 0) {
      setErrorMsg(
        lang === 'ar'
          ? isP12
            ? 'يرجى اختيار نقطة خريطة واحدة على الأقل قبل الإرسال.'
            : 'يرجى اختيار غرفة شاغرة واحدة على الأقل قبل الإرسال.'
          : isP12
            ? 'Please select at least one map point before submitting.'
            : 'Please select at least one vacant room before submitting.'
      );
      return;
    }

    setErrorMsg(null);
    submittingRef.current = true;
    setSubmitting(true);

    let timerId: number | undefined;
    try {
      const timeoutPromise = new Promise<{ ok: boolean; error?: string }>(
        (resolve) => {
          timerId = window.setTimeout(() => {
            resolve({
              ok: false,
              error:
                lang === 'ar'
                  ? 'استغرق الإرسال وقتاً أطول من المعتاد — تم الحفظ محلياً ويمكنك المحاولة مجدداً.'
                  : 'Submission timed out — saved locally; please try again.',
            });
          }, SUBMIT_TIMEOUT_MS);
        }
      );

      const res = await Promise.race([
        onSubmit({
          floor: selectedFloor,
          roomUpdates: finalUpdates,
          note: note.trim() || undefined,
        }),
        timeoutPromise,
      ]);

      if (res.ok) {
        // Reset cleanly so employee can immediately check the next vacant room
        setSelectedRooms({});
        setRoomQuery('');
        setDefaultMapStatus('OK');
        setDefaultPhoneStatus('OK');
        setNote(QUICK_VACANT_NOTE_CHIP);
        setErrorMsg(null);
      } else if (res.error) {
        setErrorMsg(res.error);
      }
    } catch {
      setErrorMsg(
        lang === 'ar'
          ? 'تعذر إكمال الإرسال حالياً. يرجى المحاولة مرة أخرى.'
          : 'Could not complete submission right now. Please try again.'
      );
    } finally {
      if (timerId !== undefined) window.clearTimeout(timerId);
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleDispatchFloorOnly = async () => {
    if (submittingRef.current || !onDispatchFloorTask) return;
    if (!assignedEmployeeId) {
      setErrorMsg(
        lang === 'ar'
          ? 'يرجى اختيار الموظف المكلّف أولاً.'
          : 'Please select an assigned employee first.'
      );
      return;
    }
    setErrorMsg(null);
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const taskCopy = buildFloorRoomMapTaskCopy({ floor: selectedFloor });
      await onDispatchFloorTask({
        title: taskCopy.title,
        floors: [selectedFloor],
        locationZone: 'Zone 1 & Zone 2',
        area: taskCopy.area,
        priority: 'medium',
        shift: detectActiveShift(),
        assignedToIds: [assignedEmployeeId],
        dueDate: getMakkahTodayDateStr(),
        instructions: taskCopy.instructions,
        roomMapCheckTask: {
          floor: selectedFloor,
          roomNumbers: [],
        },
      });
      setAssignedEmployeeId('');
      setErrorMsg(null);
      onClose();
    } catch {
      setErrorMsg(
        lang === 'ar'
          ? 'تعذر إرسال المهمة حالياً. يرجى المحاولة مرة أخرى.'
          : 'Could not dispatch task right now. Please try again.'
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="bg-white rounded-2xl border border-[#D8DFD8] shadow-2xl flex flex-col w-full max-w-lg max-h-[86vh] supports-[height:100dvh]:max-h-[86dvh] overflow-hidden">
        {/* Pinned Header */}
        <div className="shrink-0 flex items-center justify-between px-5 py-4 border-b border-[#2E362E] bg-[#3B443B] text-white">
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold text-[#4ADE80]">
              {lang === 'ar'
                ? 'فحص ميداني فوري — خريطة الهروب والهاتف'
                : 'INSTANT FIELD CHECK — ESCAPE MAP & PHONE'}
            </p>
            <h3 className="text-base font-extrabold text-white mt-0.5 flex items-center gap-2">
              <DoorOpen className="w-4 h-4 text-[#4ADE80] shrink-0" />
              <span>
                {lang === 'ar'
                  ? 'فحص غرفة شاغرة سريع'
                  : 'Quick Vacant Room Check'}
              </span>
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
            className="p-2 rounded-xl text-white/75 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0 touch-manipulation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Middle Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch] p-5 space-y-4">
          {canDispatch && (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#EEF2EE] border border-[#D8DFD8]">
              <button
                type="button"
                onClick={() => {
                  setModalMode('check');
                  setErrorMsg(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-extrabold transition cursor-pointer touch-manipulation ${
                  modalMode === 'check'
                    ? 'bg-[#3B443B] text-[#4ADE80] shadow-xs'
                    : 'text-[#3B443B] hover:bg-white/60'
                }`}
              >
                {lang === 'ar' ? 'فحص مباشر الآن' : 'Submit Check Now'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setModalMode('dispatch');
                  setErrorMsg(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-extrabold transition cursor-pointer touch-manipulation ${
                  modalMode === 'dispatch'
                    ? 'bg-[#3B443B] text-[#4ADE80] shadow-xs'
                    : 'text-[#3B443B] hover:bg-white/60'
                }`}
              >
                {lang === 'ar' ? 'إرسال كمهمة للموظف' : 'Send as Task'}
              </button>
            </div>
          )}

          {errorMsg && (
            <p className="p-3 rounded-xl bg-[#FEE2E2] border border-[#FCA5A5] text-[#991B1B] text-xs font-bold">
              {errorMsg}
            </p>
          )}

          {/* 1. Floor Selector */}
          <div>
            <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
              {lang === 'ar' ? 'اختر الطابق (01–33 + P12) *' : 'Select Floor (01–33 + P12) *'}
            </label>
            <select
              value={selectedFloor}
              onChange={(e) => handleFloorChange(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-sm font-bold text-[#1B241D] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B] cursor-pointer"
            >
              {ESCAPE_MAP_FLOOR_SPECS.map((spec) => (
                <option key={spec.floor} value={spec.floor}>
                  {lang === 'ar'
                    ? spec.floor === 'P12'
                      ? `الطابق ${spec.floor}${spec.serviceLabelAr ? ` — ${spec.serviceLabelAr}` : ''} (نقاط خريطة ${spec.rooms[0]}–${spec.rooms[spec.rooms.length - 1]})`
                      : `الطابق ${spec.floor}${spec.serviceLabelAr ? ` — ${spec.serviceLabelAr}` : ''} (${spec.rooms[0]}–${spec.rooms[spec.rooms.length - 1]})`
                    : spec.floor === 'P12'
                      ? `Floor ${spec.floor} (Map Points ${spec.rooms[0]}–${spec.rooms[spec.rooms.length - 1]})`
                      : `Floor ${spec.floor} (${spec.rooms[0]}–${spec.rooms[spec.rooms.length - 1]})`}
                </option>
              ))}
            </select>
          </div>

          {modalMode === 'dispatch' && canDispatch ? (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                  {lang === 'ar' ? 'اختر الموظف المكلّف *' : 'Select Assigned Employee *'}
                </label>
                <select
                  value={assignedEmployeeId}
                  onChange={(e) => {
                    setAssignedEmployeeId(e.target.value);
                    setErrorMsg(null);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-sm font-bold text-[#1B241D] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B] cursor-pointer"
                >
                  <option value="">
                    {lang === 'ar'
                      ? 'اختر الموظف المكلّف...'
                      : 'Select assigned employee...'}
                  </option>
                  {assignableStaff.map((staff) => (
                    <option key={staff.id} value={staff.id}>
                      {staff.name.split('|')[0].trim()} ({staff.loginId})
                    </option>
                  ))}
                </select>
              </div>
              <div className="p-3.5 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] text-xs font-semibold text-[#3B443B] leading-relaxed">
                {lang === 'ar'
                  ? `سيتم إرسال مهمة فحص للطابق ${selectedFloor} فقط دون الحاجة لتحديد أرقام الغرف مسبقاً؛ وسيقوم الموظف المكلّف باختيار الغرف التي أنجز فحصها عند تأكيد الإنجاز.`
                  : `Dispatches a Floor ${selectedFloor} inspection task without pre-selecting rooms; the employee will pick the exact checked rooms on completion.`}
              </div>
            </div>
          ) : (
            <>

          {/* 2. Room Number Quick Input & Picker Grid */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-extrabold text-[#3B443B]">
                {lang === 'ar'
                  ? isP12
                    ? 'اختر رقم نقطة الخريطة (نقطة أو أكثر) *'
                    : 'اختر رقم الغرفة الشاغرة (غرفة أو أكثر) *'
                  : isP12
                    ? 'Select Map Point(s) *'
                    : 'Select Vacant Room(s) *'}
              </label>
              {selectedRoomKeys.length > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-[#3B443B] text-[#4ADE80] text-[11px] font-extrabold font-mono-tabular">
                  {lang === 'ar'
                    ? `${selectedRoomKeys.length} ${isP12 ? 'نقطة محددة' : 'محدد'}`
                    : `${selectedRoomKeys.length} selected`}
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                inputMode="numeric"
                value={roomQuery}
                onChange={(e) => {
                  setRoomQuery(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleQuickAddInput();
                  }
                }}
                placeholder={
                  lang === 'ar'
                    ? isP12
                      ? `ابحث أو اكتب رقم النقطة (مثال: ${validRooms[0] || '1'})`
                      : `ابحث أو اكتب رقم الغرفة (مثال: ${validRooms[0] || '3304'})`
                    : isP12
                      ? `Type point number (e.g., ${validRooms[0] || '1'})`
                      : `Type room number (e.g., ${validRooms[0] || '3304'})`
                }
                className="flex-1 px-3.5 py-2 rounded-xl border border-[#D8DFD8] bg-white text-sm font-semibold text-[#1B241D] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
              />
              <button
                type="button"
                onClick={handleQuickAddInput}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-[#4ADE80] text-xs font-extrabold cursor-pointer touch-manipulation shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'إضافة' : 'Add'}</span>
              </button>
            </div>

            <div className="max-h-36 overflow-y-auto overscroll-contain p-2 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] grid grid-cols-5 sm:grid-cols-6 gap-1.5">
              {filteredRoomButtons.map((rm) => {
                const isPicked = Boolean(selectedRooms[rm]);
                return (
                  <button
                    key={rm}
                    type="button"
                    onClick={() => toggleRoom(rm)}
                    className={`py-1.5 px-1 rounded-lg text-xs font-mono-tabular font-extrabold border transition cursor-pointer touch-manipulation ${
                      isPicked
                        ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B] shadow-xs'
                        : 'bg-white text-[#3B443B] border-[#D8DFD8] hover:border-[#3B443B]'
                    }`}
                  >
                    {rm}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Fast Status Chips (Pre-selected to OK) */}
          <div className="p-3.5 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] space-y-3">
            <p className="text-xs font-extrabold text-[#3B443B]">
              {lang === 'ar'
                ? 'حالة الفحص السريع (مُحدد مسبقاً OK للسرعة):'
                : 'Quick Check Status (Pre-selected OK):'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <span className="block text-[11px] font-bold text-[#4B5563]">
                  {lang === 'ar' ? 'خريطة الهروب' : 'Escape Map'}
                </span>
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: 'OK', label: 'OK' },
                      { id: 'battery', label: 'بطارية' },
                      { id: 'X', label: 'X' },
                    ] as const
                  ).map((opt) => {
                    const active = defaultMapStatus === opt.id;
                    const activeCls =
                      opt.id === 'OK'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : opt.id === 'battery'
                          ? 'bg-amber-500 text-white border-amber-500'
                          : 'bg-rose-600 text-white border-rose-600';
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => applyGlobalMapStatus(opt.id)}
                        className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-extrabold border transition cursor-pointer touch-manipulation ${
                          active
                            ? activeCls
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-[11px] font-bold text-[#4B5563]">
                  {lang === 'ar'
                    ? isP12
                      ? 'تلفون الموقع'
                      : 'تلفون الغرفة'
                    : isP12
                      ? 'Location Phone'
                      : 'Room Phone'}
                </span>
                <div className="flex items-center gap-1.5">
                  {(
                    [
                      { id: 'OK', label: 'OK' },
                      { id: 'X', label: 'X' },
                    ] as const
                  ).map((opt) => {
                    const active = defaultPhoneStatus === opt.id;
                    const activeCls =
                      opt.id === 'OK'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-rose-600 text-white border-rose-600';
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => applyGlobalPhoneStatus(opt.id)}
                        className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-extrabold border transition cursor-pointer touch-manipulation ${
                          active
                            ? activeCls
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Per-Room Individual Overrides when multiple rooms are selected */}
          {selectedRoomKeys.length > 0 && (
            <div className="rounded-xl border border-[#D8DFD8] overflow-hidden divide-y divide-[#E4E9E4]">
              <div className="grid grid-cols-[72px_1fr_84px_28px] items-center gap-1.5 px-3 py-2 bg-[#EEF2EE] text-[11px] font-extrabold text-[#3B443B]">
                <span>
                  {isP12
                    ? lang === 'ar'
                      ? 'نقطة خريطة'
                      : 'Point'
                    : lang === 'ar'
                      ? 'الغرفة'
                      : 'Room'}
                </span>
                <span>{lang === 'ar' ? 'خريطة' : 'Map'}</span>
                <span>{lang === 'ar' ? 'تلفون' : 'Phone'}</span>
                <span />
              </div>
              {selectedRoomKeys.map((rm) => {
                const entry = selectedRooms[rm];
                if (!entry) return null;
                return (
                  <div
                    key={rm}
                    className="grid grid-cols-[72px_1fr_84px_28px] items-center gap-1.5 px-3 py-2 bg-white"
                  >
                    <span className="font-mono-tabular font-extrabold text-xs text-[#1B241D]">
                      {isP12 ? (lang === 'ar' ? `نقطة ${rm}` : `Pt ${rm}`) : rm}
                    </span>
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: 'OK', label: 'OK' },
                          { id: 'battery', label: 'بطارية' },
                          { id: 'X', label: 'X' },
                        ] as const
                      ).map((opt) => {
                        const active = entry.map === opt.id;
                        const activeCls =
                          opt.id === 'OK'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : opt.id === 'battery'
                              ? 'bg-amber-500 text-white border-amber-500'
                              : 'bg-rose-600 text-white border-rose-600';
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setSelectedRooms((prev) => ({
                                ...prev,
                                [rm]: { ...prev[rm], map: opt.id },
                              }))
                            }
                            className={`px-2 py-1 rounded-lg text-[11px] font-extrabold border transition cursor-pointer touch-manipulation ${
                              active
                                ? activeCls
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: 'OK', label: 'OK' },
                          { id: 'X', label: 'X' },
                        ] as const
                      ).map((opt) => {
                        const active = entry.phone === opt.id;
                        const activeCls =
                          opt.id === 'OK'
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-rose-600 text-white border-rose-600';
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setSelectedRooms((prev) => ({
                                ...prev,
                                [rm]: { ...prev[rm], phone: opt.id },
                              }))
                            }
                            className={`px-2 py-1 rounded-lg text-[11px] font-extrabold border transition cursor-pointer touch-manipulation ${
                              active
                                ? activeCls
                                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleRoom(rm)}
                      aria-label={`Remove ${rm}`}
                      className="p-1 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer touch-manipulation"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* 4. Optional Quick Note Chip & Field */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-extrabold text-[#3B443B]">
                {lang === 'ar' ? 'ملاحظة قصيرة (اختياري)' : 'Short Note (Optional)'}
              </label>
              <button
                type="button"
                onClick={() => setNote(QUICK_VACANT_NOTE_CHIP)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer touch-manipulation ${
                  note.trim() === QUICK_VACANT_NOTE_CHIP
                    ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]'
                    : 'bg-[#F4F6F4] text-[#3B443B] border-[#D8DFD8] hover:bg-[#EEF2EE]'
                }`}
              >
                {QUICK_VACANT_NOTE_CHIP}
              </button>
            </div>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={QUICK_VACANT_NOTE_CHIP}
              className="w-full px-3.5 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-semibold text-[#1B241D] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
            />
          </div>
            </>
          )}
        </div>

        {/* Pinned iOS PWA-Safe Footer */}
        <div className="shrink-0 px-5 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-[#E4E9E4] bg-[#F4F6F4] flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl border border-[#D8DFD8] bg-white hover:bg-[#EEF2EE] text-xs font-bold text-[#3B443B] cursor-pointer touch-manipulation disabled:opacity-50"
          >
            {lang === 'ar' ? 'إغلاق' : 'Close'}
          </button>
          {modalMode === 'dispatch' && canDispatch ? (
            <button
              type="button"
              disabled={submitting || !assignedEmployeeId}
              onClick={() => void handleDispatchFloorOnly()}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1B241D] text-xs font-black shadow-xs transition cursor-pointer touch-manipulation disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>
                {submitting
                  ? lang === 'ar'
                    ? 'جاري الإرسال...'
                    : 'Sending...'
                  : lang === 'ar'
                    ? 'إرسال كمهمة للموظف'
                    : 'Send as Task to Employee'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSubmit()}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1B241D] text-xs font-black shadow-xs transition cursor-pointer touch-manipulation disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              <span>
                {submitting
                  ? lang === 'ar'
                    ? 'جاري الإرسال...'
                    : 'Submitting...'
                  : lang === 'ar'
                    ? 'إرسال وتأكيد فوراً'
                    : 'Submit & Confirm Now'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
