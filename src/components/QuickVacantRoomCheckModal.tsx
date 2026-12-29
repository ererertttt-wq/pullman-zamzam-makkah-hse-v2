import {
  CheckCircle2,
  DoorOpen,
  Loader2,
  Plus,
  RotateCcw,
  Send,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { subscribeFloorRoomMapCheck } from '../services/firestoreSync';
import type {
  EscapeMapStatus,
  FloorRoomMapDoc,
  Language,
  RoomPhoneStatus,
  UserAccount,
} from '../types';
import {
  detectActiveShift,
  formatMakkahTimestamp,
  getMakkahTodayDateStr,
} from '../utils/makkahTime';
import {
  buildFloorRoomMapTaskCopy,
  ESCAPE_MAP_FLOOR_SPEC_BY_ID,
  ESCAPE_MAP_FLOOR_SPECS,
  formatRoomCheckAuditDetails,
  getRoomNumbersForFloor,
  getRoomOrFacilityDisplayLabel,
  getVerifiedFloorRoomEntry,
  isDepartmentAreaKey,
  isNonGuestFloorId,
  isRoomEntryIssue,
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
  onResetRoomCheck?: (
    floor: string,
    roomKey: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onClose: () => void;
  onSubmit: (
    payload: QuickVacantRoomCheckPayload
  ) => Promise<{ ok: boolean; error?: string }>;
}

const QUICK_VACANT_NOTE_CHIP = 'غرفة شاغرة — تم الفحص';
const QUICK_CHECKED_NOTE_CHIP = 'تم الفحص';
const SUBMIT_TIMEOUT_MS = 15_000;

export function QuickVacantRoomCheckModal({
  lang,
  canAssign = false,
  assignableStaff = [],
  onDispatchFloorTask,
  onResetRoomCheck,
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
    useState<EscapeMapStatus | null>(null);
  const [defaultPhoneStatus, setDefaultPhoneStatus] =
    useState<RoomPhoneStatus | null>(null);
  const [selectedRooms, setSelectedRooms] = useState<
    Record<string, { map?: EscapeMapStatus; phone?: RoomPhoneStatus }>
  >({});
  const [note, setNote] = useState<string>(QUICK_VACANT_NOTE_CHIP);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [liveFloorDoc, setLiveFloorDoc] = useState<FloorRoomMapDoc | null>(
    null
  );
  const [showCompletedRooms, setShowCompletedRooms] = useState(true);
  const [inspectedRoomKey, setInspectedRoomKey] = useState<string | null>(null);
  const [confirmResetRoomKey, setConfirmResetRoomKey] = useState<string | null>(
    null
  );
  const [resettingRoom, setResettingRoom] = useState(false);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);

  const activeSpec = ESCAPE_MAP_FLOOR_SPEC_BY_ID[selectedFloor];
  const isP12 = selectedFloor === 'P12';
  const isServiceFloor = Boolean(activeSpec?.isServiceFloor);
  const isNonGuestFloor = isNonGuestFloorId(selectedFloor);
  const floorDepartmentArea = activeSpec?.departmentArea;

  // Live single-document Firestore listener for the currently selected floor
  useEffect(() => {
    setLiveFloorDoc(null);
    setInspectedRoomKey(null);
    const unsubscribe = subscribeFloorRoomMapCheck(selectedFloor, (docVal) => {
      setLiveFloorDoc(docVal);
    });
    return () => {
      unsubscribe();
    };
  }, [selectedFloor]);

  const validRooms = useMemo(
    () => getRoomNumbersForFloor(selectedFloor),
    [selectedFloor]
  );

  const validRoomsSet = useMemo(() => new Set(validRooms), [validRooms]);

  const completedOkRoomsSet = useMemo(() => {
    const set = new Set<string>();
    for (const rm of validRooms) {
      const entry = getVerifiedFloorRoomEntry(selectedFloor, rm, liveFloorDoc);
      if (entry && !isRoomEntryIssue(entry)) {
        set.add(rm);
      }
    }
    return set;
  }, [liveFloorDoc, validRooms, selectedFloor]);

  const flaggedIssueRoomsSet = useMemo(() => {
    const set = new Set<string>();
    for (const rm of validRooms) {
      const entry = getVerifiedFloorRoomEntry(selectedFloor, rm, liveFloorDoc);
      if (entry && isRoomEntryIssue(entry)) {
        set.add(rm);
      }
    }
    return set;
  }, [liveFloorDoc, validRooms, selectedFloor]);

  const remainingCount = validRooms.length - completedOkRoomsSet.size;

  const inspectedAuditInfo = useMemo(() => {
    if (!inspectedRoomKey) return null;
    const verified = getVerifiedFloorRoomEntry(
      selectedFloor,
      inspectedRoomKey,
      liveFloorDoc
    );
    if (!verified) return null;
    return {
      roomKey: inspectedRoomKey,
      isIssue: isRoomEntryIssue(verified),
      label: getRoomOrFacilityDisplayLabel(selectedFloor, inspectedRoomKey),
      details: formatRoomCheckAuditDetails(verified, liveFloorDoc, (iso) =>
        iso ? formatMakkahTimestamp(iso, true) : ''
      ),
    };
  }, [inspectedRoomKey, selectedFloor, liveFloorDoc]);

  const guestOnlyRooms = useMemo(
    () =>
      isServiceFloor || isP12
        ? validRooms
        : validRooms.filter((rm) => !isDepartmentAreaKey(rm)),
    [validRooms, isServiceFloor, isP12]
  );

  const filteredRoomButtons = useMemo(() => {
    const q = roomQuery.trim().toLowerCase();
    return guestOnlyRooms.filter((rm) => {
      if (!showCompletedRooms && completedOkRoomsSet.has(rm)) return false;
      if (q) {
        const label = getRoomOrFacilityDisplayLabel(selectedFloor, rm).toLowerCase();
        if (!rm.toLowerCase().includes(q) && !label.includes(q)) return false;
      }
      return true;
    });
  }, [guestOnlyRooms, roomQuery, showCompletedRooms, completedOkRoomsSet, selectedFloor]);

  const selectedRoomKeys = useMemo(
    () => validRooms.filter((rm) => Boolean(selectedRooms[rm])),
    [validRooms, selectedRooms]
  );

  const onlyDepartmentSelected =
    selectedRoomKeys.length > 0 &&
    selectedRoomKeys.every((rm) => isDepartmentAreaKey(rm));
  const useLocationCheckedNote = isNonGuestFloor || onlyDepartmentSelected;
  const activeDefaultNoteChip = useLocationCheckedNote
    ? QUICK_CHECKED_NOTE_CHIP
    : QUICK_VACANT_NOTE_CHIP;

  // Keep default note chip synced when switching between guest rooms and department/office areas
  useEffect(() => {
    setNote((prev) => {
      const trimmed = prev.trim();
      if (
        useLocationCheckedNote &&
        (trimmed === '' || trimmed === QUICK_VACANT_NOTE_CHIP)
      ) {
        return QUICK_CHECKED_NOTE_CHIP;
      }
      if (
        !useLocationCheckedNote &&
        (trimmed === '' || trimmed === QUICK_CHECKED_NOTE_CHIP)
      ) {
        return QUICK_VACANT_NOTE_CHIP;
      }
      return prev;
    });
  }, [useLocationCheckedNote]);

  const handleFloorChange = (nextFloor: string) => {
    setSelectedFloor(nextFloor);
    setSelectedRooms({});
    setDefaultMapStatus(null);
    setDefaultPhoneStatus(null);
    setRoomQuery('');
    setShowCompletedRooms(true);
    setInspectedRoomKey(null);
    setConfirmResetRoomKey(null);
    setConfirmSaveOpen(false);
    setErrorMsg(null);
    const nextIsNonGuest = isNonGuestFloorId(nextFloor);
    setNote((prev) => {
      const trimmed = prev.trim();
      if (
        trimmed === '' ||
        trimmed === QUICK_VACANT_NOTE_CHIP ||
        trimmed === QUICK_CHECKED_NOTE_CHIP
      ) {
        return nextIsNonGuest ? QUICK_CHECKED_NOTE_CHIP : QUICK_VACANT_NOTE_CHIP;
      }
      return prev;
    });
  };

  const toggleRoom = (roomNo: string) => {
    const isAlreadyChecked =
      completedOkRoomsSet.has(roomNo) || flaggedIssueRoomsSet.has(roomNo);
    const isCurrentlySelected = Boolean(selectedRooms[roomNo]);

    if (isAlreadyChecked) {
      setConfirmResetRoomKey(null);
      setInspectedRoomKey(isCurrentlySelected ? null : roomNo);
    }

    setSelectedRooms((prev) => {
      if (prev[roomNo]) {
        const next = { ...prev };
        delete next[roomNo];
        return next;
      }
      return {
        ...prev,
        [roomNo]: {
          map: defaultMapStatus ?? undefined,
          phone: defaultPhoneStatus ?? undefined,
        },
      };
    });
    setConfirmSaveOpen(false);
    setErrorMsg(null);
  };

  // Strict exact-token resolver ONLY (never loose substring matching)
  const resolveTokenToKey = (tok: string): string | null => {
    const cleanTok = tok.trim();
    if (!cleanTok) return null;
    if (validRoomsSet.has(cleanTok)) return cleanTok;
    const lower = cleanTok.toLowerCase();
    const byExactLabel = validRooms.find(
      (rm) =>
        getRoomOrFacilityDisplayLabel(selectedFloor, rm).trim().toLowerCase() ===
        lower
    );
    return byExactLabel || null;
  };

  const handleQuickAddInput = () => {
    const rawTrimmed = roomQuery.trim();
    if (!rawTrimmed) return;

    const directMatch = resolveTokenToKey(rawTrimmed);
    const tokens =
      directMatch && isServiceFloor
        ? [rawTrimmed]
        : rawTrimmed
            .split(/[\s,،]+/)
            .map((s) => s.trim())
            .filter(Boolean);
    if (tokens.length === 0) return;

    const matched: string[] = [];
    const invalid: string[] = [];
    let firstCheckedMatch: string | null = null;
    for (const tok of tokens) {
      const resolvedKey = resolveTokenToKey(tok);
      if (!resolvedKey) {
        invalid.push(tok);
      } else {
        if (
          !firstCheckedMatch &&
          (completedOkRoomsSet.has(resolvedKey) ||
            flaggedIssueRoomsSet.has(resolvedKey))
        ) {
          firstCheckedMatch = resolvedKey;
        }
        if (!matched.includes(resolvedKey)) {
          matched.push(resolvedKey);
        }
      }
    }

    if (matched.length > 0) {
      setSelectedRooms((prev) => {
        const next = { ...prev };
        for (const rm of matched) {
          if (!next[rm]) {
            next[rm] = {
              map: defaultMapStatus ?? undefined,
              phone: defaultPhoneStatus ?? undefined,
            };
          }
        }
        return next;
      });
      if (firstCheckedMatch) {
        setInspectedRoomKey(firstCheckedMatch);
        setConfirmResetRoomKey(null);
      }
      setRoomQuery('');
      setConfirmSaveOpen(false);
      setErrorMsg(null);
    }

    if (invalid.length > 0 && matched.length === 0) {
      setErrorMsg(
        lang === 'ar'
          ? isP12
            ? `رقم النقطة (${invalid.join('، ')}) غير موجود في الطابق ${selectedFloor}.`
            : isServiceFloor
              ? `الموقع (${invalid.join('، ')}) غير موجود في الطابق ${selectedFloor}.`
              : `رقم الغرفة (${invalid.join('، ')}) غير موجود في الطابق ${selectedFloor}.`
          : isP12
            ? `Map point (${invalid.join(', ')}) is not valid on Floor ${selectedFloor}.`
            : isServiceFloor
              ? `Area (${invalid.join(', ')}) is not valid on Floor ${selectedFloor}.`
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

  const canSubmitCheck = useMemo(() => {
    if (selectedRoomKeys.length === 0) return false;
    return selectedRoomKeys.every((rm) => {
      const entry = selectedRooms[rm];
      return (
        Boolean(entry) &&
        (entry.map === 'OK' || entry.map === 'X') &&
        (entry.phone === 'OK' || entry.phone === 'X')
      );
    });
  }, [selectedRoomKeys, selectedRooms]);

  const handleRequestConfirmSubmit = () => {
    if (submittingRef.current) return;
    if (
      typeof document !== 'undefined' &&
      document.activeElement instanceof HTMLElement
    ) {
      document.activeElement.blur();
    }

    if (selectedRoomKeys.length === 0) {
      setErrorMsg(
        lang === 'ar'
          ? isP12
            ? 'يرجى اختيار نقطة خريطة واحدة على الأقل قبل الإرسال.'
            : isServiceFloor
              ? 'يرجى اختيار قسم أو موقع واحد على الأقل قبل الإرسال.'
              : 'يرجى اختيار غرفة أو موقع واحد على الأقل قبل الإرسال.'
          : isP12
            ? 'Please select at least one map point before submitting.'
            : isServiceFloor
              ? 'Please select at least one area/office before submitting.'
              : 'Please select at least one room or area before submitting.'
      );
      return;
    }

    if (!canSubmitCheck) {
      setErrorMsg(
        lang === 'ar'
          ? 'يرجى اختيار حالة (OK أو X) لكل من خريطة الهروب والهاتف لجميع المواقع المحددة قبل الإرسال.'
          : 'Please explicitly choose OK or X for both Escape Map and Phone for all selected locations.'
      );
      return;
    }

    setErrorMsg(null);
    setConfirmSaveOpen(true);
  };

  const handleConfirmedSubmit = async () => {
    if (submittingRef.current || !canSubmitCheck) return;

    const finalUpdates: Record<
      string,
      { map: EscapeMapStatus; phone: RoomPhoneStatus }
    > = {};
    for (const rm of selectedRoomKeys) {
      if (!validRoomsSet.has(rm)) continue;
      const entry = selectedRooms[rm];
      if (
        (entry?.map === 'OK' || entry?.map === 'X') &&
        (entry?.phone === 'OK' || entry?.phone === 'X')
      ) {
        finalUpdates[rm] = { map: entry.map, phone: entry.phone };
      }
    }

    if (Object.keys(finalUpdates).length === 0) {
      setConfirmSaveOpen(false);
      return;
    }

    setConfirmSaveOpen(false);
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
        // Reset cleanly with BOTH statuses unselected so no accidental taps can fire next
        setSelectedRooms({});
        setRoomQuery('');
        setDefaultMapStatus(null);
        setDefaultPhoneStatus(null);
        setNote(isNonGuestFloor ? QUICK_CHECKED_NOTE_CHIP : QUICK_VACANT_NOTE_CHIP);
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
    if (remainingCount === 0) {
      setErrorMsg(
        lang === 'ar'
          ? isP12
            ? `جميع نقاط الطابق ${selectedFloor} مفحوصة ومكتملة بالفعل — لا توجد نقاط متبقية للإسناد.`
            : `جميع غرف الطابق ${selectedFloor} مفحوصة ومكتملة بالفعل — لا توجد غرف متبقية للإسناد.`
          : `All rooms on Floor ${selectedFloor} are already checked — nothing remaining to dispatch.`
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
    <div className="no-print fixed inset-0 z-[90] bg-slate-950/60 backdrop-blur-xs flex items-start sm:items-center justify-center overflow-y-auto px-3 sm:px-4 py-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="bg-white rounded-2xl border border-[#D8DFD8] shadow-2xl flex flex-col w-full max-w-lg max-h-[90dvh] my-auto overflow-hidden">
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
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch] p-4 sm:p-5 space-y-4">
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
              {lang === 'ar'
                ? 'اختر الطابق (P11–M2 · 01–33) *'
                : 'Select Floor (P11–M2 · 01–33) *'}
            </label>
            <select
              value={selectedFloor}
              onChange={(e) => handleFloorChange(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-sm font-bold text-[#1B241D] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B] cursor-pointer"
            >
              {ESCAPE_MAP_FLOOR_SPECS.map((spec) => {
                const guestList =
                  spec.guestRooms && spec.guestRooms.length > 0
                    ? spec.guestRooms
                    : spec.rooms;
                return (
                  <option key={spec.floor} value={spec.floor}>
                    {lang === 'ar'
                      ? spec.floor === 'P12'
                        ? `الطابق P12 — مطعم العنبر (نقاط خريطة 1–14 — بدون غرف)`
                        : spec.isServiceFloor
                          ? `الطابق ${spec.floor} — ${spec.serviceLabelAr || ''} (${spec.rooms.length} موقع)`
                          : `الطابق ${spec.floor}${spec.serviceLabelAr ? ` — ${spec.serviceLabelAr}` : ''} (${guestList[0]}–${guestList[guestList.length - 1]})`
                      : spec.floor === 'P12'
                        ? `Floor P12 — Al Anbar Restaurant (Map Points 1–14 — No Rooms)`
                        : spec.isServiceFloor
                          ? `Floor ${spec.floor} (${spec.rooms.length} areas)`
                          : `Floor ${spec.floor} (${guestList[0]}–${guestList[guestList.length - 1]})`}
                  </option>
                );
              })}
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
              <div className="p-3.5 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] text-xs font-semibold text-[#3B443B] leading-relaxed space-y-1.5">
                <p>
                  {lang === 'ar'
                    ? `سيتم إرسال مهمة فحص للطابق ${selectedFloor} فقط دون الحاجة لتحديد أرقام الغرف مسبقاً؛ وسيقوم الموظف المكلّف باختيار الغرف المتبقية التي أنجز فحصها (تُخفى الغرف المنجزة مسبقاً تلقائياً).`
                    : `Dispatches a Floor ${selectedFloor} inspection task without pre-selecting rooms; already-completed rooms are auto-hidden to avoid duplicate sweeps.`}
                </p>
                <p
                  className={`font-extrabold ${
                    remainingCount === 0 ? 'text-emerald-700' : 'text-[#166534]'
                  }`}
                >
                  {remainingCount === 0
                    ? lang === 'ar'
                      ? `✓ اكتمل فحص جميع غرف الطابق ${selectedFloor} بالكامل (${completedOkRoomsSet.size}/${validRooms.length}).`
                      : `✓ Floor ${selectedFloor} is completely checked (${completedOkRoomsSet.size}/${validRooms.length}).`
                    : lang === 'ar'
                      ? `المتبقي حالياً: ${remainingCount} · المنجز: ${completedOkRoomsSet.size} من ${validRooms.length}`
                      : `Remaining: ${remainingCount} · Completed: ${completedOkRoomsSet.size}/${validRooms.length}`}
                </p>
              </div>
            </div>
          ) : (
            <>

          {/* 2. Room / Area Quick Input & Picker Grid */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-extrabold text-[#3B443B]">
                {lang === 'ar'
                  ? isP12
                    ? 'اختر رقم نقطة الخريطة — مطعم العنبر (نقطة أو أكثر) *'
                    : isServiceFloor
                      ? `اختر القسم أو المكتب — الطابق ${selectedFloor} *`
                      : 'اختر رقم الغرفة الشاغرة أو القسم (واحد أو أكثر) *'
                  : isP12
                    ? 'Select Map Point(s) *'
                    : isServiceFloor
                      ? `Select Department / Area — Floor ${selectedFloor} *`
                      : 'Select Room(s) or Floor Department *'}
              </label>
              {selectedRoomKeys.length > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-[#3B443B] text-[#4ADE80] text-[11px] font-extrabold font-mono-tabular">
                  {lang === 'ar'
                    ? `${selectedRoomKeys.length} ${isP12 ? 'نقطة محددة' : isServiceFloor ? 'موقع محدد' : 'محدد'}`
                    : `${selectedRoomKeys.length} selected`}
                </span>
              )}
            </div>

            {!isServiceFloor && (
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
                        : `ابحث أو اكتب رقم الغرفة (مثال: ${guestOnlyRooms[0] || '3304'})`
                      : isP12
                        ? `Type point number (e.g., ${validRooms[0] || '1'})`
                        : `Type room number (e.g., ${guestOnlyRooms[0] || '3304'})`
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
            )}

            {/* Quick Selectable Floor Department / Service Area Button for Applicable Guest Floors (01, 02, 26–33) */}
            {floorDepartmentArea && !isServiceFloor && !isP12 && (
              (() => {
                const deptKey = floorDepartmentArea.key;
                const isDeptPicked = Boolean(selectedRooms[deptKey]);
                const isDeptDone = completedOkRoomsSet.has(deptKey);
                const isDeptFlagged = flaggedIssueRoomsSet.has(deptKey);
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl border border-[#D8DFD8] bg-[#EEF2EE]">
                    <span className="text-[11px] font-extrabold text-[#3B443B]">
                      {lang === 'ar'
                        ? `مرفق / قسم الطابق ${selectedFloor}:`
                        : `Floor ${selectedFloor} Department / Area:`}
                    </span>
                    <button
                      type="button"
                      title={
                        isDeptDone
                          ? lang === 'ar'
                            ? 'تم فحصها مسبقاً — اضغط لعرض التفاصيل أو إعادة الفحص'
                            : 'Already checked — tap to view details or re-check'
                          : isDeptFlagged
                            ? lang === 'ar'
                              ? 'نواقص X — اضغط لعرض التفاصيل أو إعادة الفحص'
                              : 'Flagged issue — tap to view details or re-check'
                            : undefined
                      }
                      onClick={() => toggleRoom(deptKey)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border transition touch-manipulation cursor-pointer ${
                        isDeptPicked
                          ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B] shadow-xs'
                          : isDeptDone
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                            : isDeptFlagged
                              ? 'bg-rose-50 text-rose-800 border-rose-300 hover:bg-rose-100'
                              : 'bg-white text-[#3B443B] border-[#3B443B]/40 hover:border-[#3B443B]'
                      }`}
                    >
                      {isDeptDone
                        ? `✓ ${floorDepartmentArea.labelAr}`
                        : isDeptFlagged
                          ? `✗ ${floorDepartmentArea.labelAr}`
                          : floorDepartmentArea.labelAr}
                    </button>
                  </div>
                );
              })()
            )}

            {/* Compact Status Legend + Optional Completed Filter */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#F4F6F4] border border-[#D8DFD8] text-[11px] font-bold text-[#3B443B]">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="inline-flex items-center gap-1 text-emerald-800">
                  <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                  <span>{lang === 'ar' ? 'أخضر ✓ منجز' : 'Green ✓ Done'}</span>
                  {completedOkRoomsSet.size > 0 && (
                    <span className="font-mono-tabular text-[10px] text-emerald-700">
                      ({completedOkRoomsSet.size})
                    </span>
                  )}
                </span>
                <span className="text-[#9CA3AF]">•</span>
                <span className="inline-flex items-center gap-1 text-rose-800">
                  <span className="inline-block w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                  <span>{lang === 'ar' ? 'أحمر ✗ نواقص' : 'Red ✗ Issues'}</span>
                  {flaggedIssueRoomsSet.size > 0 && (
                    <span className="font-mono-tabular text-[10px] text-rose-700">
                      ({flaggedIssueRoomsSet.size})
                    </span>
                  )}
                </span>
                <span className="text-[#9CA3AF]">•</span>
                <span className="inline-flex items-center gap-1 text-[#3B443B]">
                  <span className="inline-block w-2 h-2 rounded-full bg-white border border-[#9CA3AF] shrink-0" />
                  <span>{lang === 'ar' ? 'أبيض متبقي' : 'White Remaining'}</span>
                </span>
              </div>
              {completedOkRoomsSet.size > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setShowCompletedRooms((prev) => {
                      if (prev) setInspectedRoomKey(null);
                      return !prev;
                    });
                  }}
                  className="text-emerald-800 underline hover:text-emerald-950 font-extrabold cursor-pointer shrink-0"
                >
                  {showCompletedRooms
                    ? lang === 'ar'
                      ? 'إخفاء المنجزة'
                      : 'Hide done'
                    : lang === 'ar'
                      ? `إظهار المنجزة (${completedOkRoomsSet.size})`
                      : `Show done (${completedOkRoomsSet.size})`}
                </button>
              )}
            </div>

            {/* Checked Room Audit Inspector (Who checked it + Badge ID + Asia/Riyadh exact time) */}
            {inspectedAuditInfo && (
              <div
                className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                  inspectedAuditInfo.isIssue
                    ? 'border-rose-300 bg-rose-50'
                    : 'border-emerald-300 bg-emerald-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span
                      className={`font-extrabold ${
                        inspectedAuditInfo.isIssue
                          ? 'text-rose-950'
                          : 'text-emerald-950'
                      }`}
                    >
                      {lang === 'ar'
                        ? inspectedAuditInfo.isIssue
                          ? `✗ نواقص مسجّلة مسبقاً — الطابق ${selectedFloor} · ${inspectedAuditInfo.label}`
                          : `✓ تم فحصها مسبقاً — الطابق ${selectedFloor} · ${inspectedAuditInfo.label}`
                        : inspectedAuditInfo.isIssue
                          ? `✗ Flagged Issue — Floor ${selectedFloor} · ${inspectedAuditInfo.label}`
                          : `✓ Previously Checked — Floor ${selectedFloor} · ${inspectedAuditInfo.label}`}
                    </span>
                    {selectedRooms[inspectedAuditInfo.roomKey] && (
                      <p
                        className={`text-[10px] font-bold mt-0.5 ${
                          inspectedAuditInfo.isIssue
                            ? 'text-rose-800'
                            : 'text-emerald-800'
                        }`}
                      >
                        {lang === 'ar'
                          ? 'محددة الآن — يمكنك تعديل الحالة وإعادة الفحص مباشرة بالأسفل إذا لزم.'
                          : 'Selected — you can update status and re-check below if needed.'}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setInspectedRoomKey(null)}
                    aria-label={lang === 'ar' ? 'إغلاق التفاصيل' : 'Close details'}
                    className={`p-0.5 rounded-md cursor-pointer shrink-0 ${
                      inspectedAuditInfo.isIssue
                        ? 'text-rose-800 hover:bg-rose-200/70'
                        : 'text-emerald-800 hover:bg-emerald-200/70'
                    }`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div
                  className={`grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] font-semibold ${
                    inspectedAuditInfo.isIssue
                      ? 'text-rose-900'
                      : 'text-emerald-900'
                  }`}
                >
                  <p>
                    <span className="font-extrabold">
                      {lang === 'ar' ? 'الفاحص: ' : 'Checked by: '}
                    </span>
                    {inspectedAuditInfo.details.inspectorName}
                    {inspectedAuditInfo.details.inspectorBadgeId
                      ? ` (#${inspectedAuditInfo.details.inspectorBadgeId})`
                      : ''}
                  </p>
                  <p className="font-mono-tabular">
                    <span className="font-extrabold font-sans">
                      {lang === 'ar' ? 'الوقت (توقيت الرياض): ' : 'Time (Asia/Riyadh): '}
                    </span>
                    {inspectedAuditInfo.details.checkedAtRiyadh}
                  </p>
                  {inspectedAuditInfo.details.approverName && (
                    <p>
                      <span className="font-extrabold">
                        {lang === 'ar' ? 'الاعتماد: ' : 'Approved by: '}
                      </span>
                      {inspectedAuditInfo.details.approverName}
                      {inspectedAuditInfo.details.approverBadgeId
                        ? ` (#${inspectedAuditInfo.details.approverBadgeId})`
                        : ''}
                    </p>
                  )}
                  <p>
                    <span className="font-extrabold">
                      {lang === 'ar' ? 'المصدر: ' : 'Source: '}
                    </span>
                    {lang === 'ar'
                      ? inspectedAuditInfo.details.sourceLabelAr
                      : inspectedAuditInfo.details.sourceLabelEn}
                    {inspectedAuditInfo.details.taskId
                      ? ` (${inspectedAuditInfo.details.taskId})`
                      : ''}
                  </p>
                </div>
                {inspectedAuditInfo.details.note && (
                  <p className="text-[11px] font-semibold text-emerald-900/90 pt-1 border-t border-emerald-200/80">
                    <span className="font-extrabold">
                      {lang === 'ar' ? 'ملاحظة: ' : 'Note: '}
                    </span>
                    {inspectedAuditInfo.details.note}
                  </p>
                )}
                {onResetRoomCheck && (
                  <div className="pt-2 border-t border-emerald-200/80 flex flex-wrap items-center justify-between gap-2">
                    {confirmResetRoomKey === inspectedAuditInfo.roomKey ? (
                      <>
                        <span className="text-[11px] font-extrabold text-rose-800">
                          {lang === 'ar'
                            ? `تأكيد إزالة علامة (✓) وإعادة فتح «${inspectedAuditInfo.label}» للفحص؟`
                            : `Confirm clearing (✓) to re-inspect "${inspectedAuditInfo.label}"?`}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={resettingRoom}
                            onClick={() => setConfirmResetRoomKey(null)}
                            className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-bold text-slate-700 cursor-pointer"
                          >
                            {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                          </button>
                          <button
                            type="button"
                            disabled={resettingRoom}
                            onClick={async () => {
                              setResettingRoom(true);
                              try {
                                const res = await onResetRoomCheck(
                                  selectedFloor,
                                  inspectedAuditInfo.roomKey
                                );
                                if (res.ok) {
                                  setConfirmResetRoomKey(null);
                                  setInspectedRoomKey(null);
                                  setErrorMsg(null);
                                } else if (res.error) {
                                  setErrorMsg(res.error);
                                }
                              } finally {
                                setResettingRoom(false);
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-extrabold cursor-pointer disabled:opacity-50"
                          >
                            {resettingRoom && (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            )}
                            <span>
                              {lang === 'ar' ? 'تأكيد إعادة الفتح' : 'Confirm Reset'}
                            </span>
                          </button>
                        </div>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmResetRoomKey(inspectedAuditInfo.roomKey)
                        }
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-rose-300 bg-white hover:bg-rose-50 text-rose-700 text-[11px] font-extrabold cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>
                          {lang === 'ar'
                            ? 'إعادة فتح للفحص (إزالة ✓)'
                            : 'Reset for Re-Inspection (Clear ✓)'}
                        </span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}

            {filteredRoomButtons.length === 0 ? (
              <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/70 text-center text-xs font-extrabold text-emerald-900">
                {remainingCount === 0 && !roomQuery.trim()
                  ? lang === 'ar'
                    ? `✓ جميع ${isP12 ? 'نقاط' : isServiceFloor ? 'أقسام ومواقع' : 'غرف'} الطابق ${selectedFloor} مفحوصة ومكتملة بالفعل.`
                    : `✓ All ${isP12 ? 'points' : isServiceFloor ? 'areas' : 'rooms'} on Floor ${selectedFloor} are already checked.`
                  : lang === 'ar'
                    ? 'لا توجد نتائج متبقية مطابقة للبحث.'
                    : 'No remaining items match your search.'}
              </div>
            ) : (
              <div
                className={`max-h-40 overflow-y-auto overscroll-contain p-2 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] grid gap-1.5 ${
                  isServiceFloor
                    ? 'grid-cols-2 sm:grid-cols-3'
                    : 'grid-cols-5 sm:grid-cols-6'
                }`}
              >
                {filteredRoomButtons.map((rm) => {
                  const isPicked = Boolean(selectedRooms[rm]);
                  const isDoneOk = completedOkRoomsSet.has(rm);
                  const isFlagged = flaggedIssueRoomsSet.has(rm);
                  const btnLabel = isServiceFloor
                    ? getRoomOrFacilityDisplayLabel(selectedFloor, rm)
                    : rm;
                  return (
                    <button
                      key={rm}
                      type="button"
                      title={
                        isDoneOk
                          ? lang === 'ar'
                            ? 'تم فحصها مسبقاً — اضغط لعرض التفاصيل أو إعادة الفحص'
                            : 'Already checked — tap to view details or re-check'
                          : isFlagged
                            ? lang === 'ar'
                              ? 'نواقص مسجّلة (X) — اضغط لعرض التفاصيل أو إعادة الفحص'
                              : 'Flagged issue (X) — tap to view details or re-check'
                            : undefined
                      }
                      onClick={() => toggleRoom(rm)}
                      className={`py-1.5 px-2 rounded-lg text-xs font-extrabold border transition touch-manipulation cursor-pointer ${
                        isServiceFloor ? 'text-center leading-snug' : 'font-mono-tabular px-1'
                      } ${
                        isPicked
                          ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B] shadow-xs'
                          : isDoneOk
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100'
                            : isFlagged
                              ? 'bg-rose-50 text-rose-800 border-rose-300 hover:bg-rose-100'
                              : 'bg-white text-[#3B443B] border-[#D8DFD8] hover:border-[#3B443B]'
                      }`}
                    >
                      {isDoneOk
                        ? `✓ ${btnLabel}`
                        : isFlagged
                          ? `✗ ${btnLabel}`
                          : btnLabel}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Explicit Status Chips (Unselected by default — ONLY OK and X) */}
          <div className="p-3.5 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] space-y-3">
            <p className="text-xs font-extrabold text-[#3B443B]">
              {lang === 'ar'
                ? 'حالة الفحص (يرجى اختيار OK أو X لكل من الخريطة والهاتف) *'
                : 'Check Status (Explicitly choose OK or X for both items) *'}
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
                      { id: 'X', label: 'X' },
                    ] as const
                  ).map((opt) => {
                    const active = defaultMapStatus === opt.id;
                    const activeCls =
                      opt.id === 'OK'
                        ? 'bg-emerald-600 text-white border-emerald-600'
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
                    ? useLocationCheckedNote
                      ? 'تلفون الموقع'
                      : 'تلفون الغرفة'
                    : useLocationCheckedNote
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

          {/* Per-Room / Area Individual Overrides when selected */}
          {selectedRoomKeys.length > 0 && (
            <div className="rounded-xl border border-[#D8DFD8] overflow-hidden divide-y divide-[#E4E9E4]">
              <div className="grid grid-cols-[minmax(88px,1fr)_84px_84px_28px] items-center gap-1.5 px-3 py-2 bg-[#EEF2EE] text-[11px] font-extrabold text-[#3B443B]">
                <span>
                  {isP12
                    ? lang === 'ar'
                      ? 'نقطة خريطة'
                      : 'Point'
                    : isServiceFloor
                      ? lang === 'ar'
                        ? 'القسم / الموقع'
                        : 'Area'
                      : lang === 'ar'
                        ? 'الغرفة / القسم'
                        : 'Room / Area'}
                </span>
                <span>{lang === 'ar' ? 'خريطة' : 'Map'}</span>
                <span>{lang === 'ar' ? 'تلفون' : 'Phone'}</span>
                <span />
              </div>
              {selectedRoomKeys.map((rm) => {
                const entry = selectedRooms[rm];
                if (!entry) return null;
                const rowLabel = getRoomOrFacilityDisplayLabel(selectedFloor, rm);
                return (
                  <div
                    key={rm}
                    className="grid grid-cols-[minmax(88px,1fr)_84px_84px_28px] items-center gap-1.5 px-3 py-2 bg-white"
                  >
                    <div className="min-w-0">
                      <span className="font-mono-tabular font-extrabold text-xs text-[#1B241D] truncate block">
                        {rowLabel}
                      </span>
                      {completedOkRoomsSet.has(rm) && (
                        <span className="text-[10px] font-bold text-emerald-700 block">
                          {lang === 'ar' ? '✓ تم فحصها مسبقاً' : '✓ Previously checked'}
                        </span>
                      )}
                      {flaggedIssueRoomsSet.has(rm) && (
                        <span className="text-[10px] font-bold text-rose-700 block">
                          {lang === 'ar' ? '✗ نواقص سابقة' : '✗ Prior issue'}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: 'OK', label: 'OK' },
                          { id: 'X', label: 'X' },
                        ] as const
                      ).map((opt) => {
                        const active = entry.map === opt.id;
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
                      aria-label={`Remove ${rowLabel}`}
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
                onClick={() => setNote(activeDefaultNoteChip)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer touch-manipulation ${
                  note.trim() === activeDefaultNoteChip
                    ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]'
                    : 'bg-[#F4F6F4] text-[#3B443B] border-[#D8DFD8] hover:bg-[#EEF2EE]'
                }`}
              >
                {activeDefaultNoteChip}
              </button>
            </div>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={activeDefaultNoteChip}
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
              disabled={submitting || !canSubmitCheck}
              onClick={handleRequestConfirmSubmit}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1B241D] text-xs font-black shadow-xs transition cursor-pointer touch-manipulation disabled:opacity-50 disabled:cursor-not-allowed"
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

        {/* Quick Pre-Save Confirmation Overlay */}
        {confirmSaveOpen && (
          <div className="fixed inset-0 z-[95] bg-slate-950/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-[#D8DFD8] shadow-2xl w-full max-w-sm p-5 space-y-4">
              <div className="space-y-1.5">
                <h4 className="text-sm font-extrabold text-[#1B241D]">
                  {lang === 'ar' ? 'تأكيد تسجيل الفحص الميداني' : 'Confirm Field Check'}
                </h4>
                <p className="text-xs font-semibold text-[#3B443B] leading-relaxed">
                  {lang === 'ar'
                    ? 'هل تم فحص الموقع فعلياً؟ سيُسجّل الفحص باسمك والوقت الحالي.'
                    : 'Was this location physically inspected? This check will be logged under your name and current time.'}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8] text-[11px] font-bold text-[#3B443B] space-y-1">
                <p>
                  {lang === 'ar' ? `الطابق: ${selectedFloor}` : `Floor: ${selectedFloor}`}
                </p>
                <p className="font-mono-tabular break-words">
                  {lang === 'ar' ? 'المواقع: ' : 'Locations: '}
                  {selectedRoomKeys
                    .map((rm) => getRoomOrFacilityDisplayLabel(selectedFloor, rm))
                    .join('، ')}
                </p>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setConfirmSaveOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#D8DFD8] bg-white hover:bg-[#EEF2EE] text-xs font-bold text-[#3B443B] cursor-pointer"
                >
                  {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleConfirmedSubmit()}
                  className="px-4 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1B241D] text-xs font-black cursor-pointer disabled:opacity-50"
                >
                  {lang === 'ar' ? 'تأكيد' : 'Confirm'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
