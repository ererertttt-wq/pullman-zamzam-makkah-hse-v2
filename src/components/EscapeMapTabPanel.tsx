import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  CheckSquare,
  Clock,
  Loader2,
  Map as MapIcon,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Square,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  loadAllRoomMapChecksFromFirestore,
  patchFloorRoomMapChecksInFirestore,
  resetFloorRoomMapCheckInFirestore,
  subscribeAllRoomMapChecks,
} from '../services/firestoreSync';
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
  getOperationalStaffUsers,
  hasSupervisorRole,
  isSystemAdmin,
} from '../utils/permissions';
import {
  buildFloorRoomMapTaskCopy,
  computeFloorRoomMapStats,
  ESCAPE_MAP_FLOOR_SPEC_BY_ID,
  ESCAPE_MAP_FLOOR_SPECS,
  formatRoomCheckAuditDetails,
  getRoomOrFacilityDisplayLabel,
  getVerifiedFloorRoomEntry,
  isRoomEntryIssue,
  SERVICE_PODIUM_MEZZANINE_FLOORS,
} from '../utils/roomMapConfig';
import type { TaskUpsertPayload } from '../views/TasksView';

interface EscapeMapTabPanelProps {
  lang: Language;
  currentUser?: UserAccount | null;
  users: UserAccount[];
  onCreateTask?: (payload: TaskUpsertPayload) => void | Promise<void>;
  onToast?: (msg: string, variant: 'success' | 'info' | 'warning') => void;
}

type FloorOverviewFilter = 'all' | 'remaining' | 'completed' | 'issues';
type RoomListFilter = 'remaining' | 'completed' | 'all' | 'issues';

export function EscapeMapTabPanel({
  lang,
  currentUser,
  users,
  onCreateTask,
  onToast,
}: EscapeMapTabPanelProps) {
  const [floorDocs, setFloorDocs] = useState<Record<string, FloorRoomMapDoc>>(
    {}
  );
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [overviewFilter, setOverviewFilter] =
    useState<FloorOverviewFilter>('all');
  const [floorSearch, setFloorSearch] = useState('');

  const [selectedFloorId, setSelectedFloorId] = useState<string | null>(null);
  const [roomFilter, setRoomFilter] = useState<RoomListFilter>('remaining');
  const [roomSearch, setRoomSearch] = useState('');
  const [selectedRooms, setSelectedRooms] = useState<string[]>([]);
  const [assignedEmployeeId, setAssignedEmployeeId] = useState<string>('');
  const [quickDispatchFloor, setQuickDispatchFloor] = useState<string>('01');
  const [dispatchingTask, setDispatchingTask] = useState(false);

  // Pending direct edits made by supervisor/manager before saving
  const [draftEdits, setDraftEdits] = useState<
    Record<string, { map?: EscapeMapStatus; phone?: RoomPhoneStatus }>
  >({});
  const [savingEdits, setSavingEdits] = useState(false);
  const [confirmSaveEditsOpen, setConfirmSaveEditsOpen] = useState(false);
  const [inspectedAuditRoom, setInspectedAuditRoom] = useState<string | null>(
    null
  );
  const [confirmResetRoomKey, setConfirmResetRoomKey] = useState<string | null>(
    null
  );
  const [resettingRoom, setResettingRoom] = useState(false);

  // Manual refresh helper (kept for the Refresh button)
  const fetchRoomMapChecks = async (forceRefresh = false) => {
    if (forceRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const res = await loadAllRoomMapChecksFromFirestore({ forceRefresh });
      setFloorDocs(res.docs);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // Real-time subscription mounted ONLY while this Escape Route patrol tab is open
  // (bounded to max 40 floor docs, zero startup reads, clean unsubscribe on unmount).
  useEffect(() => {
    setLoading(true);
    const unsubscribe = subscribeAllRoomMapChecks(
      (liveDocs) => {
        setFloorDocs(liveDocs);
        setLoading(false);
      },
      () => {
        setLoading(false);
      }
    );
    return () => {
      unsubscribe();
    };
  }, []);

  const assignableStaff = useMemo(() => {
    return getOperationalStaffUsers(users);
  }, [users]);

  const panelTopRef = useRef<HTMLDivElement | null>(null);

  const floorStatsMap = useMemo(() => {
    const out: Record<string, ReturnType<typeof computeFloorRoomMapStats>> = {};
    for (const spec of ESCAPE_MAP_FLOOR_SPECS) {
      out[spec.floor] = computeFloorRoomMapStats(spec, floorDocs[spec.floor]);
    }
    return out;
  }, [floorDocs]);

  const overallStats = useMemo(() => {
    let totalRooms = 0;
    let completed = 0;
    let remaining = 0;
    let issues = 0;
    for (const spec of ESCAPE_MAP_FLOOR_SPECS) {
      const st = floorStatsMap[spec.floor];
      if (!st) continue;
      totalRooms += st.total;
      completed += st.completed;
      remaining += st.remaining;
      issues += st.issues;
    }
    const pct = totalRooms > 0 ? Math.round((completed / totalRooms) * 100) : 0;
    return { totalRooms, completed, remaining, issues, pct };
  }, [floorStatsMap]);

  const filteredOverviewFloors = useMemo(() => {
    const q = floorSearch.trim().toLowerCase();
    return ESCAPE_MAP_FLOOR_SPECS.filter((spec) => {
      const st = floorStatsMap[spec.floor];
      if (q) {
        const matchFloor = spec.floor.toLowerCase().includes(q);
        const matchLabel = (spec.serviceLabelAr || '').toLowerCase().includes(q);
        if (!matchFloor && !matchLabel) return false;
      }
      if (overviewFilter === 'remaining') return st.remaining > 0;
      if (overviewFilter === 'completed') return st.remaining === 0 && st.total > 0;
      if (overviewFilter === 'issues') return st.issues > 0;
      return true;
    });
  }, [floorSearch, overviewFilter, floorStatsMap]);

  const activeSpec = selectedFloorId
    ? ESCAPE_MAP_FLOOR_SPEC_BY_ID[selectedFloorId] || null
    : null;
  const activeFloorDoc = selectedFloorId ? floorDocs[selectedFloorId] : undefined;
  const activeFloorStats = selectedFloorId
    ? floorStatsMap[selectedFloorId]
    : undefined;

  const openFloorDetails = (floorId: string) => {
    const cleanId = floorId.trim().toUpperCase();
    if (!ESCAPE_MAP_FLOOR_SPEC_BY_ID[cleanId]) return;
    setSelectedFloorId(cleanId);
    const st = floorStatsMap[cleanId];
    setRoomFilter(st && st.remaining > 0 ? 'remaining' : 'all');
    setRoomSearch('');
    setSelectedRooms([]);
    setDraftEdits({});
    setInspectedAuditRoom(null);
    setConfirmResetRoomKey(null);
    setConfirmSaveEditsOpen(false);
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        panelTopRef.current?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      });
    }
  };

  const getEffectiveRoomEntry = (roomNo: string) => {
    const draft = draftEdits[roomNo];
    const saved = activeSpec
      ? getVerifiedFloorRoomEntry(activeSpec.floor, roomNo, activeFloorDoc)
      : null;
    if (draft) {
      return {
        map: draft.map,
        phone: draft.phone,
        checkedAt: saved?.checkedAt,
        checkedAtRiyadh: saved?.checkedAtRiyadh,
        checkedById: saved?.checkedById,
        checkedByName: saved?.checkedByName,
        approvedById: saved?.approvedById,
        approvedByName: saved?.approvedByName,
        supervisorConfirmStatus: saved?.supervisorConfirmStatus,
        source: saved?.source,
        isDraft: true,
      };
    }
    if (saved) {
      return {
        ...saved,
        isDraft: false,
      };
    }
    return null;
  };

  const remainingRoomNumbersOnFloor = useMemo(() => {
    if (!activeSpec) return [];
    return activeSpec.rooms.filter(
      (rm) => !getVerifiedFloorRoomEntry(activeSpec.floor, rm, activeFloorDoc)
    );
  }, [activeSpec, activeFloorDoc]);

  const inspectedAuditInfo = useMemo(() => {
    if (!activeSpec || !inspectedAuditRoom) return null;
    const verified = getVerifiedFloorRoomEntry(
      activeSpec.floor,
      inspectedAuditRoom,
      activeFloorDoc
    );
    if (!verified) return null;
    return {
      roomKey: inspectedAuditRoom,
      label: getRoomOrFacilityDisplayLabel(activeSpec.floor, inspectedAuditRoom),
      details: formatRoomCheckAuditDetails(verified, activeFloorDoc, (iso) =>
        iso ? formatMakkahTimestamp(iso, true) : ''
      ),
    };
  }, [activeSpec, inspectedAuditRoom, activeFloorDoc]);

  // Real-time duplicate prevention: whenever another supervisor checks & approves
  // rooms on the active floor, immediately remove those rooms from local selection
  // and unsaved drafts so no redundant sweep or overwrite occurs.
  const currentActorId = currentUser?.loginId || currentUser?.id || '';
  const prevActiveRoomsRef = useRef<Record<string, boolean>>({});
  useEffect(() => {
    if (!selectedFloorId || !activeSpec) {
      prevActiveRoomsRef.current = {};
      return;
    }
    const prevCompleted = prevActiveRoomsRef.current;
    const nextCompleted: Record<string, boolean> = {};
    const newlyCompletedByOther: string[] = [];

    for (const rm of activeSpec.rooms) {
      const verified = getVerifiedFloorRoomEntry(
        activeSpec.floor,
        rm,
        activeFloorDoc
      );
      const done = Boolean(verified);
      nextCompleted[rm] = done;
      if (done && verified && !prevCompleted[rm]) {
        const byOther =
          Boolean(currentActorId) &&
          verified.checkedById !== currentActorId &&
          verified.approvedById !== currentActorId;
        if (byOther) {
          newlyCompletedByOther.push(rm);
        }
      }
    }
    prevActiveRoomsRef.current = nextCompleted;

    // Prune completed (non-issue) rooms from pending selection automatically
    setSelectedRooms((prev) => {
      if (prev.length === 0) return prev;
      const filtered = prev.filter((rm) => {
        const verified = getVerifiedFloorRoomEntry(
          activeSpec.floor,
          rm,
          activeFloorDoc
        );
        return !verified || isRoomEntryIssue(verified);
      });
      return filtered.length === prev.length ? prev : filtered;
    });

    // Prune unsaved drafts that were just completed & approved by another supervisor
    if (newlyCompletedByOther.length > 0) {
      setDraftEdits((prev) => {
        const keys = Object.keys(prev);
        if (keys.length === 0) return prev;
        const removed: string[] = [];
        const next = { ...prev };
        for (const rm of newlyCompletedByOther) {
          const verified = getVerifiedFloorRoomEntry(
            activeSpec.floor,
            rm,
            activeFloorDoc
          );
          if (next[rm] && verified && !isRoomEntryIssue(verified)) {
            delete next[rm];
            removed.push(rm);
          }
        }
        if (removed.length > 0) {
          onToast?.(
            lang === 'ar'
              ? `تم تحديث (${removed.join('، ')}) تلقائياً بعد فحصها واعتمادها من مشرف آخر.`
              : `Rooms (${removed.join(', ')}) were automatically updated after another supervisor completed them.`,
            'info'
          );
          return next;
        }
        return prev;
      });
    }
  }, [selectedFloorId, activeSpec, activeFloorDoc, currentActorId, lang, onToast]);

  const filteredRooms = useMemo(() => {
    if (!activeSpec) return [];
    const q = roomSearch.trim().toLowerCase();
    return activeSpec.rooms.filter((rm) => {
      const displayLabel = getRoomOrFacilityDisplayLabel(
        activeSpec.floor,
        rm
      ).toLowerCase();
      if (q && !rm.toLowerCase().includes(q) && !displayLabel.includes(q)) {
        return false;
      }
      const verified = getVerifiedFloorRoomEntry(
        activeSpec.floor,
        rm,
        activeFloorDoc
      );
      const completed = Boolean(verified);
      const issue = isRoomEntryIssue(verified);
      if (roomFilter === 'remaining') return !completed;
      if (roomFilter === 'completed') return completed;
      if (roomFilter === 'issues') return issue;
      return true;
    });
  }, [activeSpec, activeFloorDoc, roomFilter, roomSearch]);

  const toggleRoomSelection = (roomNo: string) => {
    if (!activeSpec) return;
    const saved = getVerifiedFloorRoomEntry(
      activeSpec.floor,
      roomNo,
      activeFloorDoc
    );
    if (saved && !isRoomEntryIssue(saved)) {
      return;
    }
    setSelectedRooms((prev) =>
      prev.includes(roomNo)
        ? prev.filter((r) => r !== roomNo)
        : [...prev, roomNo]
    );
  };

  const allRemainingSelected =
    remainingRoomNumbersOnFloor.length > 0 &&
    remainingRoomNumbersOnFloor.every((rm) => selectedRooms.includes(rm));

  const handleToggleSelectAllRemaining = () => {
    if (allRemainingSelected) {
      setSelectedRooms((prev) =>
        prev.filter((rm) => !remainingRoomNumbersOnFloor.includes(rm))
      );
    } else {
      setSelectedRooms((prev) =>
        Array.from(new Set([...prev, ...remainingRoomNumbersOnFloor]))
      );
    }
  };

  // Never auto-default the other field to 'OK'; both map and phone must be explicitly selected
  const handleDirectRoomEdit = (
    roomNo: string,
    field: 'map' | 'phone',
    value: EscapeMapStatus | RoomPhoneStatus
  ) => {
    const saved = activeSpec
      ? getVerifiedFloorRoomEntry(activeSpec.floor, roomNo, activeFloorDoc)
      : null;
    const existing = draftEdits[roomNo];
    const nextMap: EscapeMapStatus | undefined =
      field === 'map'
        ? (value as EscapeMapStatus)
        : existing?.map ?? saved?.map;
    const nextPhone: RoomPhoneStatus | undefined =
      field === 'phone'
        ? (value as RoomPhoneStatus)
        : existing?.phone ?? saved?.phone;
    setDraftEdits((prev) => ({
      ...prev,
      [roomNo]: { map: nextMap, phone: nextPhone },
    }));
  };

  const draftEditEntries = Object.entries(draftEdits);
  const draftEditCount = draftEditEntries.length;
  const allDraftEditsComplete =
    draftEditCount > 0 &&
    draftEditEntries.every(
      ([, v]) =>
        (v.map === 'OK' || v.map === 'X') &&
        (v.phone === 'OK' || v.phone === 'X')
    );

  const handleSaveDirectEdits = async () => {
    if (
      !selectedFloorId ||
      !allDraftEditsComplete ||
      !currentUser
    ) {
      return;
    }
    const completeUpdates: Record<
      string,
      { map: EscapeMapStatus; phone: RoomPhoneStatus }
    > = {};
    for (const [rm, val] of draftEditEntries) {
      if (
        (val.map === 'OK' || val.map === 'X') &&
        (val.phone === 'OK' || val.phone === 'X')
      ) {
        completeUpdates[rm] = { map: val.map, phone: val.phone };
      }
    }
    const updateCount = Object.keys(completeUpdates).length;
    if (updateCount === 0) return;

    setConfirmSaveEditsOpen(false);
    setSavingEdits(true);
    try {
      const nowIso = new Date().toISOString();
      const actorId = currentUser.loginId || currentUser.id;
      const isSupervisorActor =
        isSystemAdmin(currentUser) || hasSupervisorRole(currentUser);
      const res = await patchFloorRoomMapChecksInFirestore({
        floor: selectedFloorId,
        roomUpdates: completeUpdates,
        actorId,
        actorName: currentUser.name,
        approvedById: isSupervisorActor ? actorId : undefined,
        approvedByName: isSupervisorActor ? currentUser.name : undefined,
        approvedAt: isSupervisorActor ? nowIso : undefined,
        checkedAtRiyadh: formatMakkahTimestamp(nowIso, true),
        source: isSupervisorActor ? 'supervisor' : 'task',
        supervisorConfirmStatus: isSupervisorActor
          ? 'confirmed'
          : 'pending_supervisor',
      });
      setDraftEdits({});
      if (res.ok) {
        const isP12Floor = selectedFloorId === 'P12';
        const isServiceTarget = Boolean(
          ESCAPE_MAP_FLOOR_SPEC_BY_ID[selectedFloorId]?.isServiceFloor
        );
        const unitAr = isP12Floor ? 'نقطة' : isServiceTarget ? 'موقع' : 'غرفة';
        const unitEn = isP12Floor ? 'point' : isServiceTarget ? 'area' : 'room';
        onToast?.(
          lang === 'ar'
            ? isSupervisorActor
              ? `تم فحص واعتماد ${updateCount} ${unitAr} في الطابق ${selectedFloorId} وتحديث جميع المشرفين فورياً.`
              : `تم حفظ حالة ${updateCount} ${unitAr} في الطابق ${selectedFloorId} بنجاح.`
            : isSupervisorActor
              ? `Approved ${updateCount} ${unitEn} checks on Floor ${selectedFloorId} and synced all supervisors live.`
              : `Saved ${updateCount} ${unitEn} checks on Floor ${selectedFloorId}.`,
          'success'
        );
      } else {
        onToast?.(
          lang === 'ar'
            ? `تم حفظ التحديث محلياً للطابق ${selectedFloorId} (يتطلب تفعيل صلاحية مجموعة room_map_checks في قواعد Firestore للمزامنة السحابية).`
            : `Saved locally for Floor ${selectedFloorId} (Firestore rule required for room_map_checks cloud sync).`,
          'warning'
        );
      }
    } finally {
      setSavingEdits(false);
    }
  };

  const canResetCheckedRoom = Boolean(
    currentUser && (isSystemAdmin(currentUser) || hasSupervisorRole(currentUser))
  );

  const handleResetCheckedRoom = async (roomKey: string) => {
    if (!selectedFloorId || !currentUser || !canResetCheckedRoom) return;
    setResettingRoom(true);
    try {
      const actorId = currentUser.loginId || currentUser.id;
      const res = await resetFloorRoomMapCheckInFirestore({
        floor: selectedFloorId,
        roomKey,
        actorId,
        actorName: currentUser.name,
      });
      if (res.ok) {
        setDraftEdits((prev) => {
          if (!prev[roomKey]) return prev;
          const next = { ...prev };
          delete next[roomKey];
          return next;
        });
        setConfirmResetRoomKey(null);
        setInspectedAuditRoom(null);
        const label = getRoomOrFacilityDisplayLabel(selectedFloorId, roomKey);
        onToast?.(
          lang === 'ar'
            ? `تمت إزالة علامة (✓) وإعادة فتح «${label}» في الطابق ${selectedFloorId} لإعادة الفحص.`
            : `Cleared (✓) and reset "${label}" on Floor ${selectedFloorId} for re-inspection.`,
          'success'
        );
      } else {
        onToast?.(
          lang === 'ar'
            ? 'تعذر إعادة فتح الموقع للفحص حالياً. يرجى المحاولة مجدداً.'
            : 'Could not reset room check right now. Please try again.',
          'warning'
        );
      }
    } finally {
      setResettingRoom(false);
    }
  };

  const dispatchFloorTask = async (
    floorId: string,
    optionalRoomIds?: string[]
  ) => {
    if (!onCreateTask) return;
    if (!assignedEmployeeId) {
      onToast?.(
        lang === 'ar'
          ? 'يرجى اختيار الموظف المكلّف أولاً.'
          : 'Please select an assigned employee first.',
        'warning'
      );
      return;
    }

    const cleanFloorId = floorId.trim().toUpperCase();
    const targetFloorDoc = floorDocs[cleanFloorId];
    const spec = ESCAPE_MAP_FLOOR_SPEC_BY_ID[cleanFloorId];
    const isP12Target = cleanFloorId === 'P12';
    const isServiceTarget = Boolean(spec?.isServiceFloor);

    // Filter out already-completed OK rooms to prevent redundant sweeps
    let filteredRoomIds: string[] | undefined = optionalRoomIds;
    if (optionalRoomIds && optionalRoomIds.length > 0) {
      filteredRoomIds = optionalRoomIds.filter((rm) => {
        const saved = getVerifiedFloorRoomEntry(
          cleanFloorId,
          rm,
          targetFloorDoc
        );
        return !saved || isRoomEntryIssue(saved);
      });
      if (filteredRoomIds.length === 0) {
        onToast?.(
          lang === 'ar'
            ? isP12Target
              ? 'جميع النقاط المحددة تم فحصها واعتمادها مسبقاً.'
              : isServiceTarget
                ? 'جميع المواقع المحددة تم فحصها واعتمادها مسبقاً.'
                : 'جميع الغرف المحددة تم فحصها واعتمادها مسبقاً.'
            : 'All selected locations are already checked and approved.',
          'info'
        );
        setSelectedRooms([]);
        return;
      }
    } else if (spec) {
      const remainingOnFloor = spec.rooms.filter(
        (rm) => !getVerifiedFloorRoomEntry(cleanFloorId, rm, targetFloorDoc)
      );
      if (remainingOnFloor.length === 0) {
        onToast?.(
          lang === 'ar'
            ? isP12Target
              ? `جميع نقاط الطابق ${cleanFloorId} مفحوصة ومكتملة بالفعل.`
              : isServiceTarget
                ? `جميع مواقع الطابق ${cleanFloorId} مفحوصة ومكتملة بالفعل.`
                : `جميع غرف الطابق ${cleanFloorId} مفحوصة ومكتملة بالفعل.`
            : `All items on Floor ${cleanFloorId} are already completed.`,
          'info'
        );
        return;
      }
    }

    const taskCopy = buildFloorRoomMapTaskCopy({
      floor: cleanFloorId,
      selectedRooms: filteredRoomIds,
    });

    const payload: TaskUpsertPayload = {
      title: taskCopy.title,
      floors: [cleanFloorId],
      locationZone: 'Zone 1 & Zone 2',
      area: taskCopy.area,
      priority: 'medium',
      shift: detectActiveShift(),
      assignedToIds: [assignedEmployeeId],
      dueDate: getMakkahTodayDateStr(),
      instructions: taskCopy.instructions,
      roomMapCheckTask: {
        floor: cleanFloorId,
        roomNumbers: taskCopy.roomNumbers,
      },
    };

    setDispatchingTask(true);
    try {
      await onCreateTask(payload);
      setSelectedRooms([]);
    } finally {
      setDispatchingTask(false);
    }
  };

  const handleDispatchRoomTask = async () => {
    if (!activeSpec) return;
    await dispatchFloorTask(
      activeSpec.floor,
      selectedRooms.length > 0 ? selectedRooms : undefined
    );
  };

  if (loading) {
    return (
      <div className="bg-white rounded-2xl p-10 border border-[#D8DFD8] flex items-center justify-center gap-3 text-sm font-bold text-[#3B443B]">
        <Loader2 className="w-5 h-5 animate-spin text-[#16A34A]" />
        <span>
          {lang === 'ar'
            ? 'جاري تحميل سجل خريطة الهروب والهواتف...'
            : 'Loading escape map & room phone checks...'}
        </span>
      </div>
    );
  }

  /* ========================================================================
   * DETAIL VIEW: SELECTED FLOOR ROOM LIST
   * ======================================================================== */
  if (activeSpec && activeFloorStats) {
    const isP12 = activeSpec.floor === 'P12';
    const roomCounts = {
      remaining: activeFloorStats.remaining,
      completed: activeFloorStats.completed,
      all: activeFloorStats.total,
      issues: activeFloorStats.issues,
    };

    return (
      <div ref={panelTopRef} className="space-y-5">
        {/* Floor Header + Back Button */}
        <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#D8DFD8] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => {
                  setSelectedFloorId(null);
                  setSelectedRooms([]);
                  setDraftEdits({});
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] hover:bg-[#EEF2EE] text-xs font-extrabold text-[#3B443B] cursor-pointer shrink-0"
              >
                <ArrowRight className="w-4 h-4" />
                <span>{lang === 'ar' ? 'جميع الطوابق' : 'All Floors'}</span>
              </button>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base sm:text-lg font-extrabold text-[#3B443B]">
                    {lang === 'ar'
                      ? `خريطة الهروب والهاتف — الطابق ${activeSpec.floor}`
                      : `Escape Map & Phone — Floor ${activeSpec.floor}`}
                  </h3>
                  {activeSpec.serviceLabelAr && !activeSpec.isServiceFloor && (
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-[#EEF2EE] border border-[#D8DFD8] text-[11px] font-bold text-[#3B443B]">
                      {activeSpec.serviceLabelAr}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[#4B5563] font-semibold mt-0.5 font-mono-tabular">
                  {activeSpec.isServiceFloor
                    ? lang === 'ar'
                      ? `${activeSpec.rooms.length} قسم / موقع إداري وخدمي`
                      : `${activeSpec.rooms.length} service outlets / facilities`
                    : isP12
                      ? `${activeSpec.rooms[0]} – ${activeSpec.rooms[activeSpec.rooms.length - 1]} (${activeSpec.rooms.length} ${lang === 'ar' ? 'نقطة' : 'points'})`
                      : (() => {
                          const gRooms =
                            activeSpec.guestRooms &&
                            activeSpec.guestRooms.length > 0
                              ? activeSpec.guestRooms
                              : activeSpec.rooms;
                          const deptSuffix = activeSpec.departmentArea
                            ? ` + ${activeSpec.departmentArea.labelAr}`
                            : '';
                          return `${gRooms[0]} – ${gRooms[gRooms.length - 1]} (${gRooms.length} ${lang === 'ar' ? 'غرفة' : 'rooms'}${deptSuffix})`;
                        })()}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              {draftEditCount > 0 && (
                <button
                  type="button"
                  disabled={savingEdits || !allDraftEditsComplete}
                  title={
                    !allDraftEditsComplete
                      ? lang === 'ar'
                        ? 'يرجى تحديد OK أو X لكل من الخريطة والهاتف قبل الحفظ'
                        : 'Select OK or X for both Map and Phone before saving'
                      : undefined
                  }
                  onClick={() => setConfirmSaveEditsOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1A241A] text-xs font-black transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {savingEdits ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {lang === 'ar'
                      ? allDraftEditsComplete
                        ? `حفظ التعديلات (${draftEditCount})`
                        : `أكمل الخريطة والهاتف (${draftEditCount})`
                      : allDraftEditsComplete
                        ? `Save Edits (${draftEditCount})`
                        : `Select Both (${draftEditCount})`}
                  </span>
                </button>
              )}
              <button
                type="button"
                disabled={refreshing}
                onClick={() => void fetchRoomMapChecks(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#D8DFD8] bg-white hover:bg-[#F4F6F4] text-xs font-bold text-[#3B443B] cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
                />
                <span>{lang === 'ar' ? 'تحديث' : 'Refresh'}</span>
              </button>
            </div>
          </div>

          {/* Floor Stats Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4]">
              <p className="text-[11px] font-bold text-[#4B5563]">
                {isP12
                  ? lang === 'ar'
                    ? 'إجمالي النقاط'
                    : 'Total Points'
                  : activeSpec.isServiceFloor
                    ? lang === 'ar'
                      ? 'إجمالي المواقع'
                      : 'Total Areas'
                    : lang === 'ar'
                      ? 'إجمالي الغرف'
                      : 'Total Rooms'}
              </p>
              <p className="text-lg font-extrabold text-[#3B443B] font-mono-tabular mt-0.5">
                {activeFloorStats.total}
              </p>
            </div>
            <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/60">
              <p className="text-[11px] font-bold text-emerald-800">
                {lang === 'ar' ? 'منجز' : 'Completed'}
              </p>
              <p className="text-lg font-extrabold text-emerald-900 font-mono-tabular mt-0.5">
                {activeFloorStats.completed}
              </p>
            </div>
            <div className="p-3 rounded-xl border border-[#D8DFD8] bg-[#EEF2EE]">
              <p className="text-[11px] font-bold text-[#3B443B]">
                {lang === 'ar' ? 'متبقي' : 'Remaining'}
              </p>
              <p className="text-lg font-extrabold text-[#3B443B] font-mono-tabular mt-0.5">
                {activeFloorStats.remaining}
              </p>
            </div>
            <div className="p-3 rounded-xl border border-rose-200 bg-rose-50/60">
              <p className="text-[11px] font-bold text-rose-800">
                {lang === 'ar' ? 'النواقص (X)' : 'Issues (X)'}
              </p>
              <p className="text-lg font-extrabold text-rose-900 font-mono-tabular mt-0.5">
                {activeFloorStats.issues}
              </p>
            </div>
          </div>

          {/* Room Filter Bar + Search */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 pt-3 border-t border-[#D8DFD8]/60">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  {
                    id: 'remaining',
                    ar: `المتبقية فقط (${roomCounts.remaining})`,
                    en: `Remaining (${roomCounts.remaining})`,
                  },
                  {
                    id: 'completed',
                    ar: `المنجزة (${roomCounts.completed})`,
                    en: `Completed (${roomCounts.completed})`,
                  },
                  {
                    id: 'all',
                    ar: `الكل (${roomCounts.all})`,
                    en: `All (${roomCounts.all})`,
                  },
                  {
                    id: 'issues',
                    ar: `النواقص (X) (${roomCounts.issues})`,
                    en: `Issues (${roomCounts.issues})`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRoomFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
                    roomFilter === tab.id
                      ? 'bg-[#3B443B] text-white border-[#3B443B]'
                      : 'bg-white text-[#3B443B] border-[#D8DFD8] hover:bg-[#F4F6F4]'
                  }`}
                >
                  {lang === 'ar' ? tab.ar : tab.en}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={roomSearch}
                onChange={(e) => setRoomSearch(e.target.value)}
                placeholder={
                  isP12
                    ? lang === 'ar'
                      ? 'بحث برقم النقطة...'
                      : 'Search point...'
                    : activeSpec.isServiceFloor
                      ? lang === 'ar'
                        ? 'بحث باسم القسم / الموقع...'
                        : 'Search area...'
                      : lang === 'ar'
                        ? 'بحث برقم الغرفة أو القسم...'
                        : 'Search room or area...'
                }
                className="w-full sm:w-40 ps-8 pe-3 py-1.5 rounded-xl border border-[#D8DFD8] bg-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
              />
            </div>
          </div>

          {/* Multi-Select & Task Dispatch Bar */}
          <div className="p-3.5 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={remainingRoomNumbersOnFloor.length === 0}
                onClick={handleToggleSelectAllRemaining}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#3B443B] bg-white hover:bg-[#EEF2EE] text-xs font-extrabold text-[#3B443B] cursor-pointer disabled:opacity-50"
              >
                {allRemainingSelected ? (
                  <CheckSquare className="w-3.5 h-3.5 text-[#16A34A]" />
                ) : (
                  <Square className="w-3.5 h-3.5 text-[#3B443B]" />
                )}
                <span>
                  {allRemainingSelected
                    ? lang === 'ar'
                      ? 'إلغاء تحديد المتبقية'
                      : 'Unselect Remaining'
                    : lang === 'ar'
                      ? `تحديد كل المتبقية (${remainingRoomNumbersOnFloor.length})`
                      : `Select All Remaining (${remainingRoomNumbersOnFloor.length})`}
                </span>
              </button>

              {selectedRooms.length > 0 && (
                <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#3B443B] text-[#4ADE80] text-xs font-extrabold font-mono-tabular">
                  {lang === 'ar'
                    ? `المحدد: ${selectedRooms.length} ${isP12 ? 'نقطة' : activeSpec.isServiceFloor ? 'موقع' : 'غرفة'}`
                    : `Selected: ${selectedRooms.length}`}
                </span>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <select
                aria-label={lang === 'ar' ? 'اختر الموظف المكلّف' : 'Select employee'}
                value={assignedEmployeeId}
                onChange={(e) => setAssignedEmployeeId(e.target.value)}
                className="px-3 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-bold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B] cursor-pointer"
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

              <button
                type="button"
                disabled={
                  dispatchingTask ||
                  !assignedEmployeeId ||
                  !onCreateTask
                }
                onClick={() => void handleDispatchRoomTask()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1A241A] text-xs font-black transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {dispatchingTask ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>
                  {lang === 'ar'
                    ? 'إرسال كمهمة للموظف'
                    : 'Send as Task to Employee'}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Rooms Table */}
        <div className="bg-white rounded-2xl p-4 sm:p-6 border border-[#D8DFD8] space-y-3">
          {roomFilter === 'remaining' &&
            activeFloorStats.completed > 0 &&
            activeFloorStats.remaining > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50/80 border border-emerald-200 text-xs font-bold text-emerald-900">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    {lang === 'ar'
                      ? `تم إخفاء ${activeFloorStats.completed} ${isP12 ? 'نقطة منجزة' : activeSpec.isServiceFloor ? 'موقع منجز' : 'غرفة منجزة'} تلقائياً لمنع التكرار (تحديث لحظي بين المشرفين).`
                      : `${activeFloorStats.completed} completed ${isP12 ? 'points' : activeSpec.isServiceFloor ? 'areas' : 'rooms'} auto-hidden to prevent duplicate sweeps (live sync).`}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setRoomFilter('completed')}
                  className="px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100 text-[11px] font-extrabold cursor-pointer"
                >
                  {lang === 'ar'
                    ? `عرض المنجزة (${activeFloorStats.completed})`
                    : `View Completed (${activeFloorStats.completed})`}
                </button>
              </div>
            )}

          {/* Inspected Checked Room Audit Detail Panel */}
          {inspectedAuditInfo && (
            <div className="p-3.5 rounded-xl border border-emerald-300 bg-emerald-50 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold text-emerald-950">
                  {lang === 'ar'
                    ? `✓ سجل الفحص المعتمد — الطابق ${activeSpec.floor} · ${inspectedAuditInfo.label}`
                    : `✓ Check Audit Record — Floor ${activeSpec.floor} · ${inspectedAuditInfo.label}`}
                </span>
                <button
                  type="button"
                  onClick={() => setInspectedAuditRoom(null)}
                  className="px-2 py-0.5 rounded-md bg-white border border-emerald-300 text-emerald-900 text-[11px] font-bold hover:bg-emerald-100 cursor-pointer"
                >
                  {lang === 'ar' ? 'إغلاق' : 'Close'}
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 text-[11px] font-semibold text-emerald-900">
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
                    {lang === 'ar' ? 'التاريخ والوقت (الرياض): ' : 'Time (Asia/Riyadh): '}
                  </span>
                  {inspectedAuditInfo.details.checkedAtRiyadh}
                </p>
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
                {inspectedAuditInfo.details.approverName && (
                  <p>
                    <span className="font-extrabold">
                      {lang === 'ar' ? 'اعتماد المشرف: ' : 'Approved by: '}
                    </span>
                    {inspectedAuditInfo.details.approverName}
                    {inspectedAuditInfo.details.approverBadgeId
                      ? ` (#${inspectedAuditInfo.details.approverBadgeId})`
                      : ''}
                  </p>
                )}
                {inspectedAuditInfo.details.note && (
                  <p className="sm:col-span-2">
                    <span className="font-extrabold">
                      {lang === 'ar' ? 'الملاحظة: ' : 'Note: '}
                    </span>
                    {inspectedAuditInfo.details.note}
                  </p>
                )}
              </div>
              {canResetCheckedRoom && (
                <div className="pt-2 border-t border-emerald-200/80 flex flex-wrap items-center justify-between gap-2">
                  {confirmResetRoomKey === inspectedAuditInfo.roomKey ? (
                    <>
                      <span className="text-[11px] font-extrabold text-rose-800">
                        {lang === 'ar'
                          ? `تأكيد إزالة علامة (✓) وإعادة فتح «${inspectedAuditInfo.label}» لإعادة الفحص؟`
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
                          onClick={() =>
                            void handleResetCheckedRoom(
                              inspectedAuditInfo.roomKey
                            )
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-extrabold cursor-pointer disabled:opacity-50"
                        >
                          {resettingRoom && (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          )}
                          <span>
                            {lang === 'ar'
                              ? 'تأكيد إعادة الفتح'
                              : 'Confirm Reset'}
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

          {filteredRooms.length === 0 ? (
            roomFilter === 'remaining' &&
            activeFloorStats.remaining === 0 &&
            !roomSearch.trim() ? (
              <div className="p-8 text-center rounded-xl border border-emerald-200 bg-emerald-50/70 space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                <p className="text-sm font-extrabold text-emerald-900">
                  {lang === 'ar'
                    ? isP12
                      ? `اكتمل فحص جميع نقاط الطابق ${activeSpec.floor} بالكامل.`
                      : activeSpec.isServiceFloor
                        ? `اكتمل فحص جميع مواقع الطابق ${activeSpec.floor} بالكامل.`
                        : `اكتمل فحص جميع غرف الطابق ${activeSpec.floor} بالكامل.`
                    : `All ${isP12 ? 'points' : activeSpec.isServiceFloor ? 'areas' : 'rooms'} on Floor ${activeSpec.floor} are completely checked.`}
                </p>
                <button
                  type="button"
                  onClick={() => setRoomFilter('completed')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-800 text-xs font-extrabold hover:bg-emerald-100 cursor-pointer"
                >
                  {lang === 'ar'
                    ? `مراجعة السجل المنجز (${activeFloorStats.completed})`
                    : `Review Completed (${activeFloorStats.completed})`}
                </button>
              </div>
            ) : (
              <div className="p-8 text-center rounded-xl border border-dashed border-[#D8DFD8] bg-[#F4F6F4]">
                <p className="text-sm font-extrabold text-[#3B443B]">
                  {isP12
                    ? lang === 'ar'
                      ? 'لا توجد نقاط مطابقة لهذا الفلتر حالياً.'
                      : 'No points match this filter right now.'
                    : activeSpec.isServiceFloor
                      ? lang === 'ar'
                        ? 'لا توجد مواقع مطابقة لهذا الفلتر حالياً.'
                        : 'No areas match this filter right now.'
                      : lang === 'ar'
                        ? 'لا توجد غرف مطابقة لهذا الفلتر حالياً.'
                        : 'No rooms match this filter right now.'}
                </p>
              </div>
            )
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-extrabold text-slate-600">
                    <th className="py-3 px-3 text-start w-10">
                      {lang === 'ar' ? 'تحديد' : 'Sel'}
                    </th>
                    <th className="py-3 px-3 text-start">
                      {activeSpec.isServiceFloor
                        ? lang === 'ar'
                          ? 'المرفق / الموقع'
                          : 'Facility / Outlet'
                        : isP12
                          ? lang === 'ar'
                            ? 'نقطة خريطة'
                            : 'Map Point'
                          : lang === 'ar'
                            ? 'الغرفة / القسم'
                            : 'Room / Dept'}
                    </th>
                    <th className="py-3 px-3 text-start">
                      {lang === 'ar' ? 'خريطة الهروب' : 'Escape Map'}
                    </th>
                    <th className="py-3 px-3 text-start">
                      {activeSpec.isServiceFloor || isP12
                        ? lang === 'ar'
                          ? 'تلفون الموقع'
                          : 'Location Phone'
                        : lang === 'ar'
                          ? 'تلفون الغرفة'
                          : 'Room Phone'}
                    </th>
                    <th className="py-3 px-3 text-start">
                      {lang === 'ar' ? 'الحالة / الفاحص' : 'Status / Inspector'}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRooms.map((roomNo) => {
                    const eff = getEffectiveRoomEntry(roomNo);
                    const savedEntry = getVerifiedFloorRoomEntry(
                      activeSpec.floor,
                      roomNo,
                      activeFloorDoc
                    );
                    const isCompletedOk =
                      Boolean(savedEntry) && !isRoomEntryIssue(savedEntry);
                    const isSelected = selectedRooms.includes(roomNo);
                    const isDone = Boolean(savedEntry);
                    const isSupervisorConfirmed =
                      savedEntry?.supervisorConfirmStatus === 'confirmed' ||
                      savedEntry?.source === 'supervisor';
                    const displayLabel = getRoomOrFacilityDisplayLabel(
                      activeSpec.floor,
                      roomNo
                    );
                    const audit = savedEntry
                      ? formatRoomCheckAuditDetails(
                          savedEntry,
                          activeFloorDoc,
                          (iso) => (iso ? formatMakkahTimestamp(iso, true) : '')
                        )
                      : null;

                    return (
                      <tr
                        key={roomNo}
                        className={`border-b border-slate-100 transition ${
                          isSelected
                            ? 'bg-[#EEF2EE]/70'
                            : isCompletedOk && !eff?.isDraft
                              ? 'bg-emerald-50/35 hover:bg-emerald-50/60'
                              : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-2.5 px-3">
                          {isCompletedOk ? (
                            <button
                              type="button"
                              onClick={() =>
                                setInspectedAuditRoom((prev) =>
                                  prev === roomNo ? null : roomNo
                                )
                              }
                              title={
                                lang === 'ar'
                                  ? 'تم الفحص مسبقاً — اضغط لعرض اسم الفاحص والوقت'
                                  : 'Already checked — tap to view inspector & timestamp'
                              }
                              className="inline-flex items-center justify-center p-1 rounded-lg text-emerald-600 hover:bg-emerald-100 cursor-pointer"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => toggleRoomSelection(roomNo)}
                              aria-label={`Select ${displayLabel}`}
                              className="p-1 rounded-lg hover:bg-slate-200/70 cursor-pointer"
                            >
                              {isSelected ? (
                                <CheckSquare className="w-4 h-4 text-[#16A34A]" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-400" />
                              )}
                            </button>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono-tabular font-extrabold text-sm text-slate-900">
                          {isDone ? (
                            <button
                              type="button"
                              onClick={() =>
                                setInspectedAuditRoom((prev) =>
                                  prev === roomNo ? null : roomNo
                                )
                              }
                              className="text-start hover:underline cursor-pointer"
                            >
                              {displayLabel}
                            </button>
                          ) : (
                            displayLabel
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="inline-flex items-center gap-1 flex-wrap">
                            {(
                              [
                                { id: 'OK', label: 'OK' },
                                { id: 'X', label: 'X' },
                              ] as const
                            ).map((opt) => {
                              const active = eff?.map === opt.id;
                              const activeCls =
                                opt.id === 'OK'
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-rose-600 text-white border-rose-600';
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() =>
                                    handleDirectRoomEdit(roomNo, 'map', opt.id)
                                  }
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition cursor-pointer ${
                                    active
                                      ? activeCls
                                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                            {eff?.map === 'battery' && (
                              <span
                                title={
                                  lang === 'ar'
                                    ? 'سجل تاريخي سابق'
                                    : 'Legacy historical record'
                                }
                                className="px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-extrabold"
                              >
                                {lang === 'ar' ? 'بطارية (سابق)' : 'Battery (legacy)'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="inline-flex items-center gap-1">
                            {(
                              [
                                { id: 'OK', label: 'OK' },
                                { id: 'X', label: 'X' },
                              ] as const
                            ).map((opt) => {
                              const active = eff?.phone === opt.id;
                              const activeCls =
                                opt.id === 'OK'
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-rose-600 text-white border-rose-600';
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() =>
                                    handleDirectRoomEdit(roomNo, 'phone', opt.id)
                                  }
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition cursor-pointer ${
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
                        </td>
                        <td className="py-2.5 px-3 text-xs">
                          {eff?.isDraft ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 font-bold text-[11px]">
                              {eff.map && eff.phone
                                ? lang === 'ar'
                                  ? 'تعديل غير محفوظ'
                                  : 'Unsaved edit'
                                : lang === 'ar'
                                  ? 'اختر الخريطة والهاتف'
                                  : 'Choose Map & Phone'}
                            </span>
                          ) : isDone && audit ? (
                            <button
                              type="button"
                              onClick={() =>
                                setInspectedAuditRoom((prev) =>
                                  prev === roomNo ? null : roomNo
                                )
                              }
                              className="flex flex-wrap items-center gap-1.5 text-start hover:opacity-90 cursor-pointer"
                            >
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-bold text-[11px] ${
                                  isSupervisorConfirmed
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                    : 'bg-sky-50 border-sky-200 text-sky-800'
                                }`}
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>
                                  {isSupervisorConfirmed
                                    ? lang === 'ar'
                                      ? 'منجز ومعتمد'
                                      : 'Approved'
                                    : lang === 'ar'
                                      ? 'مفحوص'
                                      : 'Checked'}
                                </span>
                              </span>
                              <span className="text-[11px] font-bold text-slate-700 truncate max-w-[200px]">
                                {audit.inspectorName}
                                {audit.inspectorBadgeId
                                  ? ` (#${audit.inspectorBadgeId})`
                                  : ''}
                              </span>
                              <span className="text-[10px] font-mono-tabular text-slate-500">
                                {audit.checkedAtRiyadh}
                              </span>
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEF2EE] border border-[#D8DFD8] text-[#3B443B] font-bold text-[11px]">
                              <Clock className="w-3 h-3" />
                              <span>{lang === 'ar' ? 'متبقي' : 'Remaining'}</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Quick Pre-Save Confirmation Dialog for Direct Supervisor Edits */}
        {confirmSaveEditsOpen && (
          <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-[#D8DFD8] shadow-2xl w-full max-w-sm p-5 space-y-4">
              <div className="space-y-1.5">
                <h4 className="text-sm font-extrabold text-[#1B241D]">
                  {lang === 'ar' ? 'تأكيد حفظ الفحص' : 'Confirm Check Save'}
                </h4>
                <p className="text-xs font-semibold text-[#3B443B] leading-relaxed">
                  {lang === 'ar'
                    ? 'هل تم فحص الموقع فعلياً؟ سيُسجّل الفحص باسمك والوقت الحالي.'
                    : 'Was this location physically inspected? This check will be logged under your name and current time.'}
                </p>
              </div>
              <div className="p-2.5 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8] text-[11px] font-bold text-[#3B443B] space-y-1">
                <p>
                  {lang === 'ar'
                    ? `الطابق: ${activeSpec.floor}`
                    : `Floor: ${activeSpec.floor}`}
                </p>
                <p className="font-mono-tabular break-words">
                  {lang === 'ar' ? 'المواقع: ' : 'Locations: '}
                  {draftEditEntries
                    .map(([rm]) =>
                      getRoomOrFacilityDisplayLabel(activeSpec.floor, rm)
                    )
                    .join('، ')}
                </p>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={savingEdits}
                  onClick={() => setConfirmSaveEditsOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#D8DFD8] bg-white hover:bg-[#EEF2EE] text-xs font-bold text-[#3B443B] cursor-pointer"
                >
                  {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="button"
                  disabled={savingEdits}
                  onClick={() => void handleSaveDirectEdits()}
                  className="px-4 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1A241A] text-xs font-black cursor-pointer disabled:opacity-50"
                >
                  {lang === 'ar' ? 'تأكيد' : 'Confirm'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  /* ========================================================================
   * OVERVIEW: ALL FLOORS (P12 + 01–33) + SERVICE FLOORS REFERENCE
   * ======================================================================== */
  return (
    <div ref={panelTopRef} className="space-y-6">
      {/* KPI Strip & Filter Controls */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#D8DFD8] space-y-5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4]">
            <div className="flex items-center justify-between text-[#4B5563] text-[11px] font-bold">
              <span>{lang === 'ar' ? 'إجمالي الغرف' : 'Total Rooms'}</span>
              <MapIcon className="w-3.5 h-3.5 text-[#3B443B]" />
            </div>
            <p className="text-xl font-extrabold text-[#3B443B] font-mono-tabular mt-1">
              {overallStats.totalRooms}
            </p>
            <p className="text-[10px] text-[#4B5563] mt-0.5">
              P11–M2 · 01–33 ({ESCAPE_MAP_FLOOR_SPECS.length}{' '}
              {lang === 'ar' ? 'طابق' : 'floors'})
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/60">
            <div className="flex items-center justify-between text-emerald-800 text-[11px] font-bold">
              <span>{lang === 'ar' ? 'منجز' : 'Completed'}</span>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            </div>
            <p className="text-xl font-extrabold text-emerald-900 font-mono-tabular mt-1">
              {overallStats.completed}{' '}
              <span className="text-xs font-semibold text-emerald-700">
                ({overallStats.pct}%)
              </span>
            </p>
            <div className="w-full bg-emerald-200/80 rounded-full h-1.5 mt-2 overflow-hidden">
              <div
                className="bg-emerald-600 h-1.5 rounded-full transition-all duration-300"
                style={{ width: `${overallStats.pct}%` }}
              />
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-[#D8DFD8] bg-[#EEF2EE]">
            <div className="flex items-center justify-between text-[#3B443B] text-[11px] font-bold">
              <span>{lang === 'ar' ? 'متبقي' : 'Remaining'}</span>
              <Clock className="w-3.5 h-3.5 text-[#3B443B]" />
            </div>
            <p className="text-xl font-extrabold text-[#3B443B] font-mono-tabular mt-1">
              {overallStats.remaining}
            </p>
            <p className="text-[10px] text-[#4B5563] mt-0.5 font-bold">
              {lang === 'ar'
                ? 'غرف ومواقع بانتظار فحص الخريطة والهاتف'
                : 'Rooms & areas awaiting check'}
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-rose-200 bg-rose-50/60">
            <div className="flex items-center justify-between text-rose-800 text-[11px] font-bold">
              <span>{lang === 'ar' ? 'نواقص (X)' : 'Issues (X)'}</span>
              <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
            </div>
            <p className="text-xl font-extrabold text-rose-900 font-mono-tabular mt-1">
              {overallStats.issues}
            </p>
            <p className="text-[10px] text-rose-700 mt-0.5 font-semibold">
              {lang === 'ar'
                ? 'تتطلب متابعة وصيانة'
                : 'Require maintenance follow-up'}
            </p>
          </div>
        </div>

        {/* Filter Controls */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 pt-3 border-t border-[#D8DFD8]/60">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', ar: 'جميع الطوابق', en: 'All Floors' },
                { id: 'remaining', ar: 'بها غرف متبقية', en: 'Has Remaining' },
                { id: 'completed', ar: 'مكتملة 100%', en: 'Completed' },
                { id: 'issues', ar: 'بها نواقص (X)', en: 'Has Issues (X)' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setOverviewFilter(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
                  overviewFilter === tab.id
                    ? 'bg-[#3B443B] text-white border-[#3B443B]'
                    : 'bg-white text-[#3B443B] border-[#D8DFD8] hover:bg-[#F4F6F4]'
                }`}
              >
                {lang === 'ar' ? tab.ar : tab.en}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={floorSearch}
                onChange={(e) => setFloorSearch(e.target.value)}
                placeholder={
                  lang === 'ar' ? 'بحث بالطابق أو الخدمة...' : 'Search floor...'
                }
                className="w-full sm:w-44 ps-8 pe-3 py-1.5 rounded-xl border border-[#D8DFD8] bg-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
              />
            </div>

            <button
              type="button"
              disabled={refreshing}
              onClick={() => void fetchRoomMapChecks(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D8DFD8] bg-white hover:bg-[#F4F6F4] text-xs font-bold text-[#3B443B] cursor-pointer shrink-0"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
              />
              <span>{lang === 'ar' ? 'تحديث' : 'Refresh'}</span>
            </button>
          </div>
        </div>

        {/* Fast Floor-Only Task Dispatch Strip (Floor + Employee — no room pre-selection required) */}
        {onCreateTask && (
          <div className="p-3.5 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] flex flex-col lg:flex-row lg:items-center lg:flex-wrap gap-3 overflow-hidden">
            <div className="min-w-0 lg:min-w-[240px] lg:flex-1">
              <p className="text-xs font-extrabold text-[#3B443B] leading-relaxed">
                {lang === 'ar'
                  ? 'إرسال مهمة فحص بالطابق فقط (يحدد الموظف الغرف المفحوصة عند الإنجاز)'
                  : 'Dispatch by Floor Only (employee selects checked rooms on completion)'}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 flex-1 lg:flex-[2] min-w-0">
              <select
                aria-label={lang === 'ar' ? 'اختر الطابق' : 'Select floor'}
                value={quickDispatchFloor}
                onChange={(e) => setQuickDispatchFloor(e.target.value)}
                className="flex-1 min-w-[220px] px-3 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-bold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B] cursor-pointer"
              >
                {ESCAPE_MAP_FLOOR_SPECS.map((spec) => (
                  <option key={`qdf-${spec.floor}`} value={spec.floor}>
                    {lang === 'ar'
                      ? spec.floor === 'P12'
                        ? `الطابق P12 — ${spec.serviceLabelAr || 'مطعم العنبر'} (نقاط خريطة 1–14 — بدون غرف)`
                        : `الطابق ${spec.floor}${spec.serviceLabelAr ? ` — ${spec.serviceLabelAr}` : ''}`
                      : `Floor ${spec.floor}`}
                  </option>
                ))}
              </select>

              <select
                aria-label={lang === 'ar' ? 'اختر الموظف المكلّف' : 'Select employee'}
                value={assignedEmployeeId}
                onChange={(e) => setAssignedEmployeeId(e.target.value)}
                className="flex-1 min-w-[180px] px-3 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-bold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B] cursor-pointer"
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

              <button
                type="button"
                disabled={dispatchingTask || !assignedEmployeeId}
                onClick={() => void dispatchFloorTask(quickDispatchFloor)}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1A241A] text-xs font-black transition cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {dispatchingTask ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>
                  {lang === 'ar'
                    ? 'إرسال كمهمة للموظف'
                    : 'Send as Task to Employee'}
                </span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Floors Grid (P12 + 01–33) */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-slate-700">
            {lang === 'ar'
              ? `طوابق فحص خريطة الهروب والهاتف (${filteredOverviewFloors.length} طابق) — اضغط على أي طابق لعرض الغرف وتكليف موظف`
              : `Escape Map & Phone Floors (${filteredOverviewFloors.length})`}
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          {filteredOverviewFloors.map((spec) => {
            const st = floorStatsMap[spec.floor];
            const isComplete = st.remaining === 0 && st.total > 0;
            const hasIssues = st.issues > 0;

            return (
              <button
                key={spec.floor}
                type="button"
                onClick={() => openFloorDetails(spec.floor)}
                className={`text-start rounded-xl border p-3.5 flex flex-col justify-between transition-all hover:shadow-md cursor-pointer ${
                  hasIssues
                    ? 'border-rose-300 bg-rose-50/40 hover:border-rose-500'
                    : isComplete
                      ? 'border-emerald-200 bg-emerald-50/40 hover:border-emerald-400'
                      : 'border-[#D8DFD8] bg-white hover:border-[#3B443B]'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xl font-extrabold font-mono-tabular text-slate-900">
                      {spec.floor}
                    </span>
                    <span className="text-[11px] font-bold font-mono-tabular px-2 py-0.5 rounded-md bg-[#F4F6F4] border border-[#D8DFD8] text-[#3B443B]">
                      {st.total}{' '}
                      {spec.floor === 'P12'
                        ? lang === 'ar'
                          ? 'نقطة'
                          : 'pts'
                        : spec.isServiceFloor
                          ? lang === 'ar'
                            ? 'موقع'
                            : 'areas'
                          : lang === 'ar'
                            ? 'غرفة'
                            : 'rm'}
                    </span>
                  </div>

                  {spec.serviceLabelAr && (
                    <p className="text-[11px] font-bold text-[#3B443B] bg-[#EEF2EE] px-2 py-0.5 rounded-md truncate">
                      {spec.serviceLabelAr}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-1.5 mt-3 pt-2.5 border-t border-slate-200/70 text-center">
                  <div className="rounded-lg bg-emerald-50 border border-emerald-200/80 py-1 px-1">
                    <p className="text-[10px] font-bold text-emerald-700">
                      {lang === 'ar' ? 'منجز' : 'Done'}
                    </p>
                    <p className="text-xs font-extrabold font-mono-tabular text-emerald-900">
                      {st.completed}
                    </p>
                  </div>
                  <div className="rounded-lg bg-[#EEF2EE] border border-[#D8DFD8] py-1 px-1">
                    <p className="text-[10px] font-bold text-[#3B443B]">
                      {lang === 'ar' ? 'متبقي' : 'Left'}
                    </p>
                    <p className="text-xs font-extrabold font-mono-tabular text-[#3B443B]">
                      {st.remaining}
                    </p>
                  </div>
                  <div
                    className={`rounded-lg py-1 px-1 border ${
                      hasIssues
                        ? 'bg-rose-100 border-rose-300'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <p
                      className={`text-[10px] font-bold ${
                        hasIssues ? 'text-rose-800' : 'text-slate-500'
                      }`}
                    >
                      {lang === 'ar' ? 'نواقص X' : 'Issues'}
                    </p>
                    <p
                      className={`text-xs font-extrabold font-mono-tabular ${
                        hasIssues ? 'text-rose-900' : 'text-slate-700'
                      }`}
                    >
                      {st.issues}
                    </p>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Official Service Floors Guide (P11, P12, P13, M1, M2) */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#D8DFD8] space-y-3">
        <div className="flex items-center gap-2 text-sm font-extrabold text-[#3B443B]">
          <Building2 className="w-4 h-4 text-[#16A34A]" />
          <span>
            {lang === 'ar'
              ? 'دليل الطوابق الإدارية والخدمية (P11 · P12 · P13 · M1 · M2)'
              : 'Service & Mezzanine Floors Guide (P11 · P12 · P13 · M1 · M2)'}
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {SERVICE_PODIUM_MEZZANINE_FLOORS.map((item) => {
            const st = floorStatsMap[item.floor];
            return (
              <button
                key={item.floor}
                type="button"
                onClick={() => openFloorDetails(item.floor)}
                className="w-full text-start p-3 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] hover:border-[#3B443B] hover:bg-[#EEF2EE] transition cursor-pointer flex items-start justify-between gap-2.5"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <span className="px-2.5 py-1 rounded-lg bg-[#3B443B] text-[#4ADE80] font-mono-tabular text-xs font-extrabold shrink-0">
                    {item.floor}
                  </span>
                  <div className="min-w-0 space-y-1">
                    <p className="text-xs font-bold text-[#3B443B] leading-relaxed">
                      {item.labelAr}
                    </p>
                    {st && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold font-mono-tabular">
                        <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800">
                          {lang === 'ar' ? `منجز ${st.completed}` : `Done ${st.completed}`}
                        </span>
                        <span className="px-1.5 py-0.5 rounded-md bg-white border border-[#D8DFD8] text-[#3B443B]">
                          {lang === 'ar' ? `متبقي ${st.remaining}` : `Left ${st.remaining}`}
                        </span>
                        {st.issues > 0 && (
                          <span className="px-1.5 py-0.5 rounded-md bg-rose-100 border border-rose-300 text-rose-900">
                            {lang === 'ar' ? `نواقص ${st.issues}` : `Issues ${st.issues}`}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
