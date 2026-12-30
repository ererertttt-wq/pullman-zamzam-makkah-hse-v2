import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  HardHat,
  History,
  MapPin,
  MessageCircle,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { getLocalizedUserName } from '../i18n';
import {
  loadActiveWorksFromFirestore,
  saveActiveWorkToFirestore,
  subscribeActiveWorks,
} from '../services/firestoreSync';
import type {
  ActiveWorkRecord,
  ActiveWorkStatus,
  ActiveWorkTimelineEntry,
  Language,
  UserAccount,
} from '../types';
import {
  ACTIVE_WORK_DETAILS_BY_TYPE,
  ACTIVE_WORK_FLOORS,
  ACTIVE_WORK_STATUS_META,
  ACTIVE_WORK_TYPES,
  ACTIVE_WORK_ZONES,
  buildActiveWorkWhatsAppText,
  formatActiveWorkLocation,
  generateActiveWorkRefId,
  isOpenActiveWork,
} from '../utils/activeWorksConfig';
import { formatMakkahTimestamp } from '../utils/makkahTime';
import {
  hasSupervisorRole,
  isSafetyManagerAccount,
  isSystemAdmin,
  matchesEmployeeIdentifier,
} from '../utils/permissions';
import {
  openWhatsAppShareUrl,
  sanitizeArabicPersonName,
} from '../utils/whatsappTemplates';

type ActiveWorksFilter = 'all' | ActiveWorkStatus;

interface ActiveWorksViewProps {
  lang: Language;
  currentUser: UserAccount;
  initialOpenWorks?: ActiveWorkRecord[];
  onSyncOpenWorks?: (openWorks: ActiveWorkRecord[]) => void;
  onToast?: (
    message: string,
    variant: 'success' | 'info' | 'warning' | 'danger'
  ) => void;
}

const PODIUM_MEZZANINE_FLOORS = ACTIVE_WORK_FLOORS.slice(0, 5); // P11, P12, P13, M1, M2
const TOWER_FLOORS = ACTIVE_WORK_FLOORS.slice(5); // 01..33

function sortActiveWorks(items: ActiveWorkRecord[]): ActiveWorkRecord[] {
  return [...items].sort((a, b) => {
    const aOpen = isOpenActiveWork(a) ? 0 : 1;
    const bOpen = isOpenActiveWork(b) ? 0 : 1;
    if (aOpen !== bOpen) return aOpen - bOpen;
    return String(b.updatedAt || b.createdAt || '').localeCompare(
      String(a.updatedAt || a.createdAt || '')
    );
  });
}

export function ActiveWorksView({
  currentUser,
  initialOpenWorks = [],
  onSyncOpenWorks,
  onToast,
}: ActiveWorksViewProps) {
  const [records, setRecords] = useState<ActiveWorkRecord[]>(() =>
    sortActiveWorks(initialOpenWorks)
  );
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<{
    code: string;
    permissionDenied: boolean;
  } | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<ActiveWorksFilter>('all');

  // Keep parent callbacks in refs so mount-only subscription NEVER re-runs or loops on parent re-renders
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;
  const onSyncOpenWorksRef = useRef(onSyncOpenWorks);
  onSyncOpenWorksRef.current = onSyncOpenWorks;
  const lastOpenSigRef = useRef<string>('');
  const refreshingRef = useRef<boolean>(false);

  // Fast 3-Tap Create / Edit Form (100% tap-only — zero text inputs)
  const [showCreateForm, setShowCreateForm] = useState<boolean>(false);
  const [editingWork, setEditingWork] = useState<ActiveWorkRecord | null>(null);
  const [selectedFloor, setSelectedFloor] = useState<string>('P11');
  const [selectedZone, setSelectedZone] = useState<string>('');
  const [selectedWorkType, setSelectedWorkType] = useState<string>('');
  const [selectedWorkDetail, setSelectedWorkDetail] = useState<string>('');
  const [showAllTowerFloors, setShowAllTowerFloors] = useState<boolean>(false);
  const [duplicateMatch, setDuplicateMatch] = useState<ActiveWorkRecord | null>(
    null
  );
  const [highlightedWorkId, setHighlightedWorkId] = useState<string | null>(
    null
  );
  const formSectionRef = useRef<HTMLElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});
  const highlightTimerRef = useRef<number | null>(null);

  // Per-card active status-reason picker (tapping status reveals preset reason chips)
  const [pendingStatusPicker, setPendingStatusPicker] = useState<{
    workId: string;
    targetStatus: ActiveWorkStatus;
  } | null>(null);

  // Expanded timeline history per card
  const [expandedTimelineIds, setExpandedTimelineIds] = useState<
    Record<string, boolean>
  >({});

  // Copied state for WhatsApp caption copy feedback
  const [copiedWorkId, setCopiedWorkId] = useState<string | null>(null);

  const actorArabicName = useMemo(
    () =>
      sanitizeArabicPersonName(
        getLocalizedUserName(currentUser, 'ar') || currentUser.name
      ),
    [currentUser]
  );

  const syncOpenUpwards = useCallback((nextList: ActiveWorkRecord[]) => {
    const syncFn = onSyncOpenWorksRef.current;
    if (!syncFn) return;
    const openOnly = nextList.filter(isOpenActiveWork);
    const sig = openOnly
      .map((w) => `${w.id}:${w.status}:${w.updatedAt || ''}`)
      .join('|');
    if (sig === lastOpenSigRef.current) return;
    lastOpenSigRef.current = sig;
    syncFn(openOnly);
  }, []);

  const fetchAllWorks = useCallback(
    async (forceRefresh = false) => {
      if (refreshingRef.current) return;
      refreshingRef.current = true;
      if (forceRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const res = await loadActiveWorksFromFirestore({ forceRefresh });
        const sorted = sortActiveWorks(res.records);
        setRecords(sorted);
        syncOpenUpwards(sorted);
        if (res.permissionDenied || res.error) {
          const code = res.error || 'permission-denied';
          setSyncError({ code, permissionDenied: res.permissionDenied });
          onToastRef.current?.(
            `تعذّر تحميل الأعمال الجارية — رمز الخطأ: ${code}`,
            res.permissionDenied ? 'danger' : 'warning'
          );
        } else {
          setSyncError(null);
          if (forceRefresh) {
            onToastRef.current?.(
              `تم تحديث الأعمال الجارية من السحابة (${sorted.length}).`,
              'success'
            );
          }
        }
      } finally {
        refreshingRef.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    },
    [syncOpenUpwards]
  );

  // Single mount-only bounded Cloud Firestore listener (limit 60, no composite index needed).
  // Uses stable refs so parent state/toast updates NEVER tear down or loop the subscription.
  useEffect(() => {
    let active = true;
    setLoading(true);
    const unsubscribe = subscribeActiveWorks(
      (liveRecords) => {
        if (!active) return;
        const sorted = sortActiveWorks(liveRecords);
        setSyncError(null);
        setRecords(sorted);
        syncOpenUpwards(sorted);
        setLoading(false);
      },
      ({ permissionDenied, error }) => {
        if (!active) return;
        const code = error || (permissionDenied ? 'permission-denied' : 'read-failed');
        setSyncError({ code, permissionDenied });
        setLoading(false);
        onToastRef.current?.(
          `تعذّر تحميل الأعمال الجارية — رمز الخطأ: ${code}`,
          permissionDenied ? 'danger' : 'warning'
        );
      }
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [syncOpenUpwards]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, []);

  // Clear any stale duplicate warning whenever form selections change
  useEffect(() => {
    setDuplicateMatch(null);
  }, [selectedFloor, selectedZone, selectedWorkType, selectedWorkDetail]);

  const counts = useMemo(() => {
    let inProgress = 0;
    let paused = 0;
    let completed = 0;
    for (const r of records) {
      if (r.status === 'in_progress') inProgress += 1;
      else if (r.status === 'paused') paused += 1;
      else completed += 1;
    }
    return {
      all: records.length,
      open: inProgress + paused,
      in_progress: inProgress,
      paused,
      completed,
    };
  }, [records]);

  const filteredRecords = useMemo(() => {
    const base =
      filter === 'all'
        ? records
        : records.filter((r) => r.status === filter);
    return sortActiveWorks(base);
  }, [filter, records]);

  const isSafetyManager = useMemo(
    () =>
      isSafetyManagerAccount(currentUser) || currentUser.role === 'manager',
    [currentUser]
  );

  const isSupervisorOrManager = useMemo(
    () =>
      isSafetyManager ||
      hasSupervisorRole(currentUser) ||
      isSystemAdmin(currentUser),
    [currentUser, isSafetyManager]
  );

  const canEditWork = useCallback(
    (work: ActiveWorkRecord): boolean => {
      if (work.status === 'completed') {
        return isSafetyManager;
      }
      return (
        isSupervisorOrManager ||
        matchesEmployeeIdentifier([work.createdById], currentUser)
      );
    },
    [currentUser, isSafetyManager, isSupervisorOrManager]
  );

  const availableWorkDetails = useMemo(() => {
    if (!selectedWorkType) return [];
    const base = ACTIVE_WORK_DETAILS_BY_TYPE[selectedWorkType] || [];
    if (
      editingWork &&
      editingWork.workType === selectedWorkType &&
      editingWork.workDetail &&
      !base.includes(editingWork.workDetail)
    ) {
      return [editingWork.workDetail, ...base];
    }
    return base;
  }, [selectedWorkType, editingWork]);

  const canCreate = Boolean(
    selectedFloor && selectedWorkType && selectedWorkDetail
  );

  const handleCloseForm = () => {
    setShowCreateForm(false);
    setEditingWork(null);
    setDuplicateMatch(null);
    setShowAllTowerFloors(false);
  };

  const handleJumpToExistingWork = (target: ActiveWorkRecord) => {
    handleCloseForm();
    if (filter !== 'all' && filter !== target.status) {
      setFilter('all');
    }
    setHighlightedWorkId(target.id);
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    window.setTimeout(() => {
      cardRefs.current[target.id]?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 60);
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedWorkId((prev) => (prev === target.id ? null : prev));
      highlightTimerRef.current = null;
    }, 3200);
  };

  const handleStartEdit = (work: ActiveWorkRecord) => {
    setPendingStatusPicker(null);
    setEditingWork(work);
    setSelectedFloor(work.floor || 'P11');
    setSelectedZone(work.zone || '');
    setSelectedWorkType(work.workType || '');
    setSelectedWorkDetail(work.workDetail || '');
    setShowAllTowerFloors(false);
    setShowCreateForm(true);
    window.setTimeout(() => {
      formSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 30);
  };

  const handleSelectWorkType = (wType: string) => {
    if (wType !== selectedWorkType) {
      setSelectedWorkType(wType);
      setSelectedWorkDetail('');
    }
  };

  const handleSaveEdit = async () => {
    if (!editingWork || !canCreate || savingId) return;
    const nextZone = selectedZone || undefined;
    const prevZone = editingWork.zone || undefined;
    const hasChanged =
      selectedFloor !== editingWork.floor ||
      nextZone !== prevZone ||
      selectedWorkType !== editingWork.workType ||
      selectedWorkDetail !== editingWork.workDetail;

    if (!hasChanged) {
      handleCloseForm();
      onToast?.('لم يتم إجراء أي تغيير على تفاصيل العمل.', 'info');
      return;
    }

    const nowIso = new Date().toISOString();
    const locLabel = formatActiveWorkLocation(selectedFloor, nextZone);
    const editSummary =
      `تم تعديل التفاصيل: ${locLabel} • ${selectedWorkType} (${selectedWorkDetail})`.slice(
        0,
        200
      );

    const auditEntry: ActiveWorkTimelineEntry = {
      status: editingWork.status,
      reason: editSummary,
      byId: currentUser.loginId || currentUser.id,
      byName: actorArabicName,
      at: nowIso,
    };

    const updatedRecord: ActiveWorkRecord = {
      ...editingWork,
      floor: selectedFloor,
      zone: nextZone,
      workType: selectedWorkType,
      workDetail: selectedWorkDetail,
      lastUpdatedById: currentUser.loginId || currentUser.id,
      lastUpdatedByName: actorArabicName,
      updatedAt: nowIso,
      timeline: [...(editingWork.timeline || []), auditEntry].slice(-60),
    };

    setSavingId(editingWork.id);
    const nextRecords = sortActiveWorks(
      records.map((item) => (item.id === editingWork.id ? updatedRecord : item))
    );
    setRecords(nextRecords);
    syncOpenUpwards(nextRecords);

    const writeRes = await saveActiveWorkToFirestore(updatedRecord);
    setSavingId(null);
    handleCloseForm();

    if (writeRes.ok) {
      onToast?.(
        `تم حفظ تعديل تفاصيل العمل (${updatedRecord.id}) ومزامنته سحابياً.`,
        'success'
      );
    } else if (writeRes.permissionDenied) {
      onToast?.(
        `تعذر حفظ التعديل للعمل (${updatedRecord.id}) في السحابة بسبب صلاحية قواعد Firestore — محفوظ محلياً فقط.`,
        'danger'
      );
    } else {
      onToast?.(
        `تعذر مزامنة تعديل العمل (${updatedRecord.id}) مع السحابة — محفوظ محلياً على هذا الجهاز فقط.`,
        'warning'
      );
    }
  };

  const findMatchingOpenWork = useCallback((): ActiveWorkRecord | null => {
    const normFloor = selectedFloor.trim();
    const normZone = selectedZone.trim();
    const normType = selectedWorkType.trim();
    const normDetail = selectedWorkDetail.trim();
    return (
      records.find(
        (item) =>
          isOpenActiveWork(item) &&
          (item.floor || '').trim() === normFloor &&
          (item.zone || '').trim() === normZone &&
          (item.workType || '').trim() === normType &&
          (item.workDetail || '').trim() === normDetail
      ) || null
    );
  }, [
    records,
    selectedFloor,
    selectedZone,
    selectedWorkType,
    selectedWorkDetail,
  ]);

  const handleCreateWork = async (bypassDuplicateCheck = false) => {
    if (!canCreate || savingId) return;

    if (!bypassDuplicateCheck) {
      const existingOpen = findMatchingOpenWork();
      if (existingOpen) {
        setDuplicateMatch(existingOpen);
        return;
      }
    }

    setDuplicateMatch(null);
    const nowIso = new Date().toISOString();
    const refId = generateActiveWorkRefId();
    const initialEntry: ActiveWorkTimelineEntry = {
      status: 'in_progress',
      reason: 'بدء متابعة العمل في الموقع',
      byId: currentUser.loginId || currentUser.id,
      byName: actorArabicName,
      at: nowIso,
    };

    const newRecord: ActiveWorkRecord = {
      id: refId,
      floor: selectedFloor,
      zone: selectedZone || undefined,
      workType: selectedWorkType,
      workDetail: selectedWorkDetail,
      status: 'in_progress',
      createdById: currentUser.loginId || currentUser.id,
      createdByName: actorArabicName,
      createdAt: nowIso,
      lastUpdatedById: currentUser.loginId || currentUser.id,
      lastUpdatedByName: actorArabicName,
      updatedAt: nowIso,
      timeline: [initialEntry],
    };

    setSavingId(refId);
    const nextRecords = sortActiveWorks([newRecord, ...records]);
    setRecords(nextRecords);
    syncOpenUpwards(nextRecords);

    const writeRes = await saveActiveWorkToFirestore(newRecord);
    setSavingId(null);

    setShowCreateForm(false);
    setDuplicateMatch(null);
    setSelectedZone('');
    setSelectedWorkType('');
    setSelectedWorkDetail('');
    setShowAllTowerFloors(false);

    if (writeRes.ok) {
      onToast?.(
        `تم تسجيل وحفظ العمل الجاري في السحابة (${refId}) — ${formatActiveWorkLocation(newRecord.floor, newRecord.zone)}`,
        'success'
      );
    } else if (writeRes.permissionDenied) {
      onToast?.(
        `تعذر حفظ العمل (${refId}) في السحابة بسبب صلاحية قواعد Firestore — محفوظ محلياً على هذا الجهاز فقط.`,
        'danger'
      );
    } else {
      onToast?.(
        `تعذر مزامنة العمل (${refId}) مع السحابة حالياً — محفوظ محلياً على هذا الجهاز فقط.`,
        'warning'
      );
    }
  };

  const handleApplyStatusReason = async (
    work: ActiveWorkRecord,
    targetStatus: ActiveWorkStatus,
    reason: string
  ) => {
    const cleanReason = reason.trim();
    if (savingId || !cleanReason) return;
    const nowIso = new Date().toISOString();
    const nextEntry: ActiveWorkTimelineEntry = {
      status: targetStatus,
      reason: cleanReason,
      byId: currentUser.loginId || currentUser.id,
      byName: actorArabicName,
      at: nowIso,
    };

    const updatedRecord: ActiveWorkRecord = {
      ...work,
      status: targetStatus,
      lastUpdatedById: currentUser.loginId || currentUser.id,
      lastUpdatedByName: actorArabicName,
      updatedAt: nowIso,
      completedAt:
        targetStatus === 'completed' ? nowIso : undefined,
      timeline: [...(work.timeline || []), nextEntry].slice(-60),
    };

    setSavingId(work.id);
    setPendingStatusPicker(null);

    const nextRecords = sortActiveWorks(
      records.map((item) => (item.id === work.id ? updatedRecord : item))
    );
    setRecords(nextRecords);
    syncOpenUpwards(nextRecords);

    const writeRes = await saveActiveWorkToFirestore(updatedRecord);
    setSavingId(null);

    const statusLabel = ACTIVE_WORK_STATUS_META[targetStatus].labelAr;
    if (writeRes.ok) {
      onToast?.(
        targetStatus === 'completed'
          ? `تم إغلاق العمل (${work.id}) — ${cleanReason} وتوثيقه في سجل المتابعة.`
          : `تم تحديث حالة العمل (${work.id}) إلى "${statusLabel}" — ${cleanReason}.`,
        'success'
      );
    } else if (writeRes.permissionDenied) {
      onToast?.(
        `تعذر حفظ التحديث للعمل (${work.id}) في السحابة بسبب صلاحية قواعد Firestore — محفوظ محلياً فقط.`,
        'danger'
      );
    } else {
      onToast?.(
        `تعذر مزامنة تحديث العمل (${work.id}) مع السحابة — محفوظ محلياً على هذا الجهاز فقط.`,
        'warning'
      );
    }
  };

  const handleShareWhatsApp = (work: ActiveWorkRecord) => {
    const caption = buildActiveWorkWhatsAppText(work);
    openWhatsAppShareUrl(caption);
  };

  const handleCopyWhatsApp = async (work: ActiveWorkRecord) => {
    const caption = buildActiveWorkWhatsAppText(work);
    try {
      await navigator.clipboard.writeText(caption);
      setCopiedWorkId(work.id);
      onToast?.('تم نسخ ملخص العمل الجاهز للواتساب.', 'success');
      setTimeout(() => {
        setCopiedWorkId((prev) => (prev === work.id ? null : prev));
      }, 2000);
    } catch {
      onToast?.('تعذر النسخ التلقائي — استخدم زر واتساب المباشر.', 'warning');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Banner — Pullman HSE (#47524A, #15803D, #F4F6F4, #FFFFFF) */}
      <div className="rounded-2xl bg-[#47524A] text-white p-5 sm:p-6 shadow-sm border-b-4 border-[#15803D]">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-extrabold text-[#BBF7D0]">
              <HardHat className="w-4 h-4" />
              <span>متابعة ميدانية سريعة باللمس — مرتبطة تلقائياً بتسليم الوردية</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white">
              الأعمال الجارية
            </h2>
            <p className="text-xs sm:text-sm text-[#DCE5DD] leading-relaxed max-w-2xl">
              سجّل وتابع الأعمال القائمة في الطوابق بالاختيار المباشر بدون كتابة. تظهر الأعمال المفتوحة تلقائياً في تنبيهات الوردية القادمة وتقرير تسليم العهدة حتى يتم إغلاقها كـ «مكتمل — الموقع آمن».
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void fetchAllWorks(true)}
              disabled={refreshing}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 text-xs font-extrabold transition cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`}
              />
              <span>تحديث</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (showCreateForm) {
                  handleCloseForm();
                } else {
                  setEditingWork(null);
                  setSelectedZone('');
                  setSelectedWorkType('');
                  setSelectedWorkDetail('');
                  setShowAllTowerFloors(false);
                  setShowCreateForm(true);
                }
              }}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white font-extrabold text-xs sm:text-sm shadow-sm border border-[#22C55E]/40 transition cursor-pointer"
            >
              {showCreateForm ? (
                <>
                  <X className="w-4 h-4" />
                  <span>إغلاق النموذج</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" />
                  <span>+ عمل جديد</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Live Status Counters Strip */}
        <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`text-start p-3 rounded-xl border transition cursor-pointer ${
              filter === 'all'
                ? 'bg-[#15803D] border-[#4ADE80]'
                : 'bg-white/8 border-white/12 hover:bg-white/12'
            }`}
          >
            <p className="text-[11px] font-bold text-[#DCE5DD]">
              الأعمال المفتوحة حالياً
            </p>
            <p className="text-2xl font-extrabold text-white font-mono-tabular mt-0.5">
              {counts.open}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setFilter('in_progress')}
            className={`text-start p-3 rounded-xl border transition cursor-pointer ${
              filter === 'in_progress'
                ? 'bg-[#15803D] border-[#4ADE80]'
                : 'bg-white/8 border-white/12 hover:bg-white/12'
            }`}
          >
            <p className="text-[11px] font-bold text-[#DCE5DD]">جاري العمل</p>
            <p className="text-2xl font-extrabold text-[#BBF7D0] font-mono-tabular mt-0.5">
              {counts.in_progress}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setFilter('paused')}
            className={`text-start p-3 rounded-xl border transition cursor-pointer ${
              filter === 'paused'
                ? 'bg-[#15803D] border-[#4ADE80]'
                : 'bg-white/8 border-white/12 hover:bg-white/12'
            }`}
          >
            <p className="text-[11px] font-bold text-[#DCE5DD]">متوقف مؤقتاً</p>
            <p className="text-2xl font-extrabold text-amber-200 font-mono-tabular mt-0.5">
              {counts.paused}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setFilter('completed')}
            className={`text-start p-3 rounded-xl border transition cursor-pointer ${
              filter === 'completed'
                ? 'bg-[#15803D] border-[#4ADE80]'
                : 'bg-white/8 border-white/12 hover:bg-white/12'
            }`}
          >
            <p className="text-[11px] font-bold text-[#DCE5DD]">مكتمل — آمن</p>
            <p className="text-2xl font-extrabold text-white font-mono-tabular mt-0.5">
              {counts.completed}
            </p>
          </button>
        </div>
      </div>

      {/* Fast 3-Tap Form ("+ عمل جديد" / "تعديل تفاصيل العمل") — 100% Zero-Typing */}
      {showCreateForm && (
        <section
          ref={formSectionRef}
          className="bg-white rounded-2xl border border-[#D5DDD6] shadow-sm overflow-hidden"
        >
          <div className="px-5 py-3.5 bg-[#F4F6F4] border-b border-[#D5DDD6] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-[#15803D] text-white flex items-center justify-center shrink-0">
                {editingWork ? (
                  <Pencil className="w-4 h-4" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-[#242B25]">
                  {editingWork
                    ? `تعديل تفاصيل العمل (${editingWork.id})`
                    : 'تسجيل عمل جاري جديد (3 نقرات فقط)'}
                </h3>
                <p className="text-[11px] font-semibold text-[#525E54]">
                  {editingWork
                    ? 'عدّل الطابق أو المنطقة أو نوع وتفصيل العمل باللمس، ثم اضغط «حفظ التعديل».'
                    : 'اختر الطابق ← نوع العمل ← تفصيل العمل، ثم اضغط حفظ بدون أي كتابة.'}
                </p>
              </div>
            </div>

            <span className="text-[11px] font-extrabold text-[#15803D] bg-[#EEFBF2] border border-[#BBF7D0] px-2.5 py-1 rounded-lg">
              {editingWork ? `المُعدِّل: ${actorArabicName}` : `المُوثّق: ${actorArabicName}`}
            </span>
          </div>

          <div className="p-5 space-y-5">
            {/* Step 1: Unified Floor Selector (P11, P12, P13, M1, M2, 01–33) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-extrabold text-[#242B25] flex items-center gap-1.5">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#47524A] text-white text-[11px] font-mono-tabular">
                    1
                  </span>
                  <span>اختر الطابق *</span>
                </p>
                <span className="text-xs font-extrabold text-[#15803D] bg-[#EEFBF2] border border-[#BBF7D0] px-2.5 py-0.5 rounded-lg">
                  المحدد: الطابق {selectedFloor}
                </span>
              </div>

              {/* Podium & Mezzanine Row */}
              <div className="flex flex-wrap gap-2">
                {PODIUM_MEZZANINE_FLOORS.map((fl) => {
                  const active = selectedFloor === fl;
                  return (
                    <button
                      key={fl}
                      type="button"
                      onClick={() => setSelectedFloor(fl)}
                      className={`min-w-[58px] min-h-[42px] px-3 py-2 rounded-xl text-xs font-extrabold font-mono-tabular border transition cursor-pointer touch-manipulation ${
                        active
                          ? 'bg-[#15803D] text-white border-[#15803D] shadow-xs'
                          : 'bg-[#F4F6F4] text-[#242B25] border-[#D5DDD6] hover:bg-[#E8EEE9]'
                      }`}
                    >
                      {fl}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => setShowAllTowerFloors((v) => !v)}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-extrabold border border-[#47524A]/30 bg-white text-[#47524A] hover:bg-[#F4F6F4] transition cursor-pointer touch-manipulation"
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>
                    {showAllTowerFloors
                      ? 'إخفاء طوابق البرج (01–33)'
                      : 'طوابق البرج (01–33)'}
                  </span>
                  {showAllTowerFloors ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              {/* Tower Floors 01–33 Grid */}
              {showAllTowerFloors && (
                <div className="p-3 rounded-xl bg-[#F4F6F4] border border-[#D5DDD6] grid grid-cols-6 sm:grid-cols-11 gap-1.5">
                  {TOWER_FLOORS.map((fl) => {
                    const active = selectedFloor === fl;
                    return (
                      <button
                        key={fl}
                        type="button"
                        onClick={() => {
                          setSelectedFloor(fl);
                          setShowAllTowerFloors(false);
                        }}
                        className={`min-h-[38px] rounded-lg text-xs font-extrabold font-mono-tabular border transition cursor-pointer touch-manipulation ${
                          active
                            ? 'bg-[#15803D] text-white border-[#15803D] shadow-xs'
                            : 'bg-white text-[#242B25] border-[#D5DDD6] hover:border-[#15803D]'
                        }`}
                      >
                        {fl}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Optional Zone Chips — balanced 2 equal rows of 5 on iPad/desktop */}
              <div className="pt-1 space-y-1.5">
                <p className="text-[11px] font-bold text-[#525E54] flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#47524A]" />
                  <span>المنطقة / الموقع (اختياري):</span>
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {ACTIVE_WORK_ZONES.map((zone) => {
                    const active = selectedZone === zone;
                    return (
                      <button
                        key={zone}
                        type="button"
                        onClick={() =>
                          setSelectedZone((prev) => (prev === zone ? '' : zone))
                        }
                        className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-bold text-center border transition cursor-pointer touch-manipulation ${
                          active
                            ? 'bg-[#47524A] text-white border-[#47524A]'
                            : 'bg-white text-[#47524A] border-[#D5DDD6] hover:bg-[#F4F6F4]'
                        }`}
                      >
                        {zone}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Step 2: Work Type Chips */}
            <div className="space-y-2 pt-3 border-t border-[#E6ECE7]">
              <p className="text-xs font-extrabold text-[#242B25] flex items-center gap-1.5">
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#47524A] text-white text-[11px] font-mono-tabular">
                  2
                </span>
                <span>نوع العمل *</span>
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {ACTIVE_WORK_TYPES.map((wType) => {
                  const active = selectedWorkType === wType;
                  return (
                    <button
                      key={wType}
                      type="button"
                      onClick={() => handleSelectWorkType(wType)}
                      className={`min-h-[44px] px-3 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold border text-center transition cursor-pointer touch-manipulation ${
                        active
                          ? 'bg-[#15803D] text-white border-[#15803D] shadow-xs'
                          : 'bg-[#F4F6F4] text-[#242B25] border-[#D5DDD6] hover:bg-[#E8EEE9]'
                      }`}
                    >
                      {wType}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Step 3: Cascading Work Detail Chips (ONLY relevant sub-options for Step 2) */}
            <div className="space-y-2 pt-3 border-t border-[#E6ECE7]">
              <p className="text-xs font-extrabold text-[#242B25] flex items-center gap-1.5">
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#47524A] text-white text-[11px] font-mono-tabular">
                  3
                </span>
                <span>
                  تفصيل العمل *
                  {selectedWorkType ? (
                    <span className="text-[#15803D] font-bold ms-1.5">
                      ({selectedWorkType})
                    </span>
                  ) : null}
                </span>
              </p>
              {availableWorkDetails.length === 0 ? (
                <div className="px-3.5 py-3 rounded-xl bg-[#F4F6F4] border border-dashed border-[#C7D2C9] text-xs font-bold text-[#525E54]">
                  اختر «نوع العمل» في الخطوة 2 أولاً لعرض التفاصيل المناسبة.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {availableWorkDetails.map((detail) => {
                    const active = selectedWorkDetail === detail;
                    return (
                      <button
                        key={detail}
                        type="button"
                        onClick={() => setSelectedWorkDetail(detail)}
                        className={`min-h-[44px] px-3 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold border text-center transition cursor-pointer touch-manipulation ${
                          active
                            ? 'bg-[#15803D] text-white border-[#15803D] shadow-xs'
                            : 'bg-white text-[#242B25] border-[#D5DDD6] hover:bg-[#F4F6F4]'
                        }`}
                      >
                        {detail}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Inline Duplicate Open-Work Warning Card (in-memory check, zero extra Firestore reads) */}
            {!editingWork && duplicateMatch && (
              <div className="rounded-xl border-2 border-amber-400 bg-amber-50/90 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                  <div className="space-y-1.5 min-w-0">
                    <p className="text-xs sm:text-sm font-extrabold text-amber-950">
                      تنبيه: يوجد عمل مفتوح مسجّل بالفعل في نفس الموقع ونوع العمل
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold text-[#242B25]">
                      <span>
                        المسجِّل:{' '}
                        <strong className="font-extrabold">
                          {sanitizeArabicPersonName(
                            duplicateMatch.createdByName || 'موظف السلامة'
                          )}
                        </strong>
                      </span>
                      <span className="text-amber-400">•</span>
                      <span>
                        المرجع:{' '}
                        <span
                          dir="ltr"
                          className="font-mono-tabular font-extrabold text-[#47524A]"
                        >
                          {duplicateMatch.id}
                        </span>
                      </span>
                      <span className="text-amber-400">•</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        <span>
                          وقت البدء:{' '}
                          <span dir="ltr" className="font-mono-tabular">
                            {formatMakkahTimestamp(
                              duplicateMatch.createdAt,
                              true
                            )}
                          </span>
                        </span>
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleJumpToExistingWork(duplicateMatch)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs sm:text-sm font-extrabold shadow-xs transition cursor-pointer touch-manipulation"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>فتح السجل الموجود</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(savingId)}
                    onClick={() => void handleCreateWork(true)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-[#F4F6F4] text-[#47524A] border border-[#D5DDD6] text-xs font-extrabold transition cursor-pointer touch-manipulation disabled:opacity-50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>حفظ كعمل جديد مختلف</span>
                  </button>
                </div>
              </div>
            )}

            {/* Selection Preview & One-Tap Save */}
            <div className="pt-4 border-t border-[#E6ECE7] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="text-xs font-bold text-[#47524A] bg-[#F4F6F4] border border-[#D5DDD6] rounded-xl px-3.5 py-2.5 flex flex-wrap items-center gap-1.5">
                <span className="text-[#15803D] font-extrabold">الملخص:</span>
                <span>{formatActiveWorkLocation(selectedFloor, selectedZone)}</span>
                {selectedWorkType && (
                  <>
                    <span className="text-[#8B978D]">•</span>
                    <span>{selectedWorkType}</span>
                  </>
                )}
                {selectedWorkDetail && (
                  <>
                    <span className="text-[#8B978D]">•</span>
                    <span>({selectedWorkDetail})</span>
                  </>
                )}
                <span className="text-[#8B978D]">•</span>
                <span className="text-[#15803D]">
                  {editingWork
                    ? `الحالة الحالية: ${ACTIVE_WORK_STATUS_META[editingWork.status].shortLabelAr}`
                    : 'الحالة الافتراضية: جاري العمل'}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                {!canCreate && (
                  <span className="text-[11px] font-bold text-[#525E54]">
                    اختر تفصيل العمل لتفعيل الحفظ
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleCloseForm}
                  className="px-4 py-2.5 rounded-xl bg-white hover:bg-[#F4F6F4] text-[#47524A] border border-[#D5DDD6] text-xs font-extrabold transition cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  disabled={!canCreate || Boolean(savingId)}
                  onClick={() =>
                    void (editingWork ? handleSaveEdit() : handleCreateWork())
                  }
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs sm:text-sm font-extrabold shadow-sm transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{editingWork ? 'حفظ التعديل' : 'حفظ وبدء المتابعة'}</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white rounded-2xl border border-[#D5DDD6] p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: 'all', label: `الكل (${counts.all})` },
              { key: 'in_progress', label: `جاري العمل (${counts.in_progress})` },
              { key: 'paused', label: `متوقف مؤقتاً (${counts.paused})` },
              { key: 'completed', label: `مكتمل (${counts.completed})` },
            ] as Array<{ key: ActiveWorksFilter; label: string }>
          ).map((tab) => {
            const active = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer touch-manipulation ${
                  active
                    ? 'bg-[#47524A] text-white border-[#47524A]'
                    : 'bg-[#F4F6F4] text-[#47524A] border-[#D5DDD6] hover:bg-[#E6ECE7]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <p className="text-[11px] font-bold text-[#525E54] px-1">
          الأعمال المفتوحة مثبّتة تلقائياً في الأعلى
        </p>
      </div>

      {/* Subtle Red Inline Error Banner when Cloud Firestore read fails */}
      {syncError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex items-center gap-2 text-rose-800 font-extrabold min-w-0">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span className="break-words">
              تعذّر تحميل الأعمال الجارية — رمز الخطأ:{' '}
              <span dir="ltr" className="font-mono-tabular underline">
                {syncError.code}
              </span>
            </span>
          </div>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void fetchAllWorks(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-rose-100 text-rose-800 border border-rose-300 font-extrabold transition cursor-pointer shrink-0 disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
            />
            <span>إعادة المحاولة</span>
          </button>
        </div>
      )}

      {/* Active Works Cards List */}
      {loading && records.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#D5DDD6] p-10 text-center space-y-2">
          <div className="w-7 h-7 mx-auto rounded-full border-2 border-[#D5DDD6] border-t-[#15803D] animate-spin" />
          <p className="text-xs font-bold text-[#525E54]">
            جاري تحميل الأعمال الجارية...
          </p>
        </div>
      ) : filteredRecords.length === 0 ? (
        syncError ? (
          <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center space-y-3">
            <div className="w-11 h-11 mx-auto rounded-2xl bg-rose-50 text-rose-700 flex items-center justify-center">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-extrabold text-rose-900">
                تعذّر تحميل الأعمال الجارية من السحابة
              </h3>
              <p className="text-xs font-bold text-rose-700">
                رمز الخطأ:{' '}
                <span dir="ltr" className="font-mono-tabular">
                  {syncError.code}
                </span>
              </p>
            </div>
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void fetchAllWorks(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#47524A] hover:bg-[#3A433C] text-white text-xs font-extrabold transition cursor-pointer disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
              />
              <span>إعادة المحاولة</span>
            </button>
          </div>
        ) : (
        <div className="bg-white rounded-2xl border border-[#D5DDD6] p-10 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-[#F4F6F4] text-[#47524A] flex items-center justify-center">
            <ShieldCheck className="w-6 h-6 text-[#15803D]" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-extrabold text-[#242B25]">
              {filter === 'all'
                ? 'لا توجد أعمال جارية مسجلة حالياً'
                : 'لا توجد أعمال مطابقة للتصفية المختارة'}
            </h3>
            <p className="text-xs text-[#525E54]">
              اضغط على «+ عمل جديد» لتسجيل أي عمل ميداني أو صيانة بـ 3 نقرات فقط.
            </p>
          </div>
          {!showCreateForm && (
            <button
              type="button"
              onClick={() => setShowCreateForm(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-extrabold transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>+ عمل جديد</span>
            </button>
          )}
        </div>
        )
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filteredRecords.map((work) => {
            const statusMeta = ACTIVE_WORK_STATUS_META[work.status];
            const isOpen = isOpenActiveWork(work);
            const isSavingThis = savingId === work.id;
            const activePickerStatus =
              pendingStatusPicker?.workId === work.id
                ? pendingStatusPicker.targetStatus
                : null;
            const timeline = Array.isArray(work.timeline) ? work.timeline : [];
            const lastEntry =
              timeline.length > 0 ? timeline[timeline.length - 1] : undefined;
            const isTimelineExpanded = Boolean(expandedTimelineIds[work.id]);

            return (
              <article
                key={work.id}
                ref={(el) => {
                  if (el) {
                    cardRefs.current[work.id] = el;
                  } else {
                    delete cardRefs.current[work.id];
                  }
                }}
                className={`bg-white rounded-2xl border shadow-xs overflow-hidden transition-all duration-300 ${
                  highlightedWorkId === work.id
                    ? 'border-[#15803D] ring-4 ring-[#15803D]/25 shadow-md'
                    : isOpen
                      ? work.status === 'paused'
                        ? 'border-amber-300'
                        : 'border-[#86EFAC]'
                      : 'border-[#D5DDD6] opacity-95'
                }`}
              >
                {/* Card Top Strip */}
                <div className="px-4 sm:px-5 py-3.5 bg-[#F4F6F4] border-b border-[#E2E8E3] flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-extrabold ${statusMeta.badgeClass}`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${statusMeta.dotClass}`}
                      />
                      <span>{statusMeta.labelAr}</span>
                    </span>

                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#47524A] text-white text-xs font-extrabold">
                      <MapPin className="w-3.5 h-3.5 text-[#BBF7D0]" />
                      <span>{formatActiveWorkLocation(work.floor, work.zone)}</span>
                    </span>

                    <span
                      dir="ltr"
                      className="text-[11px] font-mono-tabular font-bold text-[#525E54]"
                    >
                      {work.id}
                    </span>
                  </div>

                  {/* Edit + Crisp 3-line WhatsApp Share + Copy */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {canEditWork(work) && (
                      <button
                        type="button"
                        disabled={Boolean(savingId)}
                        onClick={() => handleStartEdit(work)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#E8EEE9] border border-[#D5DDD6] text-[#47524A] text-[11px] font-extrabold transition cursor-pointer disabled:opacity-50"
                        title="تعديل تفاصيل العمل باللمس"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>تعديل</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleCopyWhatsApp(work)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#E8EEE9] border border-[#D5DDD6] text-[#47524A] text-[11px] font-extrabold transition cursor-pointer"
                      title="نسخ ملخص واتساب (3 أسطر)"
                    >
                      {copiedWorkId === work.id ? (
                        <Check className="w-3.5 h-3.5 text-[#15803D]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedWorkId === work.id ? 'تم النسخ' : 'نسخ'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleShareWhatsApp(work)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-[11px] font-extrabold transition cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>واتساب</span>
                    </button>
                  </div>
                </div>

                {/* Card Main Body */}
                <div className="p-4 sm:p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                    <div className="space-y-1">
                      <h3 className="text-base font-extrabold text-[#242B25]">
                        {work.workType} —{' '}
                        <span className="text-[#15803D]">{work.workDetail}</span>
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-[#525E54]">
                        <span>
                          بواسطة:{' '}
                          <strong className="text-[#242B25]">
                            {sanitizeArabicPersonName(work.createdByName)}
                          </strong>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-[#47524A]" />
                          <span dir="ltr" className="font-mono-tabular">
                            {formatMakkahTimestamp(work.createdAt, true)}
                          </span>
                        </span>
                      </div>
                    </div>

                    {lastEntry &&
                      (() => {
                        const lastMeta =
                          ACTIVE_WORK_STATUS_META[lastEntry.status] ||
                          statusMeta;
                        return (
                          <div className="text-[11px] font-bold text-[#47524A] bg-[#F4F6F4] border border-[#E2E8E3] rounded-xl px-3 py-2 sm:max-w-sm space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[#525E54] font-extrabold">
                                آخر تحديث:
                              </span>
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-extrabold ${lastMeta.badgeClass}`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${lastMeta.dotClass}`}
                                />
                                <span>{lastMeta.shortLabelAr}</span>
                              </span>
                            </div>
                            <p className="text-[#242B25] font-extrabold leading-snug">
                              {lastEntry.reason}
                            </p>
                            <p className="text-[#525E54]">
                              {sanitizeArabicPersonName(lastEntry.byName)} ·{' '}
                              <span dir="ltr" className="font-mono-tabular">
                                {formatMakkahTimestamp(lastEntry.at, true)}
                              </span>
                            </p>
                          </div>
                        );
                      })()}
                  </div>

                  {/* Three One-Tap Status Buttons */}
                  <div className="space-y-2.5 pt-2 border-t border-[#E6ECE7]">
                    <p className="text-[11px] font-extrabold text-[#525E54]">
                      تحديث الحالة باللمس (اختر الحالة ثم السبب الجاهز):
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {(
                        ['in_progress', 'paused', 'completed'] as ActiveWorkStatus[]
                      ).map((st) => {
                        const meta = ACTIVE_WORK_STATUS_META[st];
                        const isPickerOpen = activePickerStatus === st;
                        const isCurrent = work.status === st;
                        const Icon =
                          st === 'in_progress'
                            ? PlayCircle
                            : st === 'paused'
                              ? PauseCircle
                              : ShieldCheck;

                        return (
                          <button
                            key={st}
                            type="button"
                            disabled={isSavingThis}
                            onClick={() =>
                              setPendingStatusPicker((prev) =>
                                prev &&
                                prev.workId === work.id &&
                                prev.targetStatus === st
                                  ? null
                                  : { workId: work.id, targetStatus: st }
                              )
                            }
                            className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition cursor-pointer touch-manipulation disabled:opacity-60 ${
                              isPickerOpen || isCurrent
                                ? meta.buttonActiveClass
                                : meta.buttonIdleClass
                            }`}
                          >
                            <Icon className="w-4 h-4 shrink-0" />
                            <span>{meta.buttonLabelAr}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Instant One-Tap Preset Reason Chips (NO text box!) */}
                    {activePickerStatus && (
                      <div className="p-3.5 rounded-xl bg-[#F4F6F4] border border-[#D5DDD6] space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-extrabold text-[#242B25]">
                            اختر سبب التحديث لحالة «
                            {ACTIVE_WORK_STATUS_META[activePickerStatus].labelAr}
                            » (مطلوب لحفظ التغيير في سجل المتابعة):
                          </p>
                          <button
                            type="button"
                            onClick={() => setPendingStatusPicker(null)}
                            className="p-1 rounded-lg text-[#525E54] hover:bg-white cursor-pointer"
                            aria-label="إغلاق خيارات السبب"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {ACTIVE_WORK_STATUS_META[
                            activePickerStatus
                          ].presetReasons.map((reason) => (
                            <button
                              key={reason}
                              type="button"
                              disabled={isSavingThis}
                              onClick={() =>
                                void handleApplyStatusReason(
                                  work,
                                  activePickerStatus,
                                  reason
                                )
                              }
                              className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#15803D] hover:text-white text-[#242B25] border border-[#CBD5CC] hover:border-[#15803D] text-xs font-extrabold transition cursor-pointer touch-manipulation disabled:opacity-50"
                            >
                              {reason}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Timeline Toggle & History */}
                  {timeline.length > 0 && (
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTimelineIds((prev) => ({
                            ...prev,
                            [work.id]: !prev[work.id],
                          }))
                        }
                        className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#47524A] hover:text-[#15803D] transition cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5" />
                        <span>
                          سجل المتابعة ({timeline.length}{' '}
                          {timeline.length === 1 ? 'تحديث' : 'تحديثات'})
                        </span>
                        {isTimelineExpanded ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>

                      {isTimelineExpanded && (
                        <ol className="mt-2.5 space-y-2 border-s-2 border-[#D5DDD6] ps-3.5">
                          {[...timeline].reverse().map((entry, idx) => {
                            const entryMeta =
                              ACTIVE_WORK_STATUS_META[entry.status];
                            return (
                              <li
                                key={`${entry.at}-${idx}`}
                                className="p-2.5 rounded-xl bg-[#F4F6F4] border border-[#E2E8E3] flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-extrabold ${entryMeta.badgeClass}`}
                                  >
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full ${entryMeta.dotClass}`}
                                    />
                                    <span>{entryMeta.shortLabelAr}</span>
                                  </span>
                                  <span className="font-extrabold text-[#242B25]">
                                    {entry.reason}
                                  </span>
                                </div>
                                <div className="text-[11px] font-bold text-[#525E54] flex items-center gap-2">
                                  <span>
                                    {sanitizeArabicPersonName(entry.byName)}
                                  </span>
                                  <span dir="ltr" className="font-mono-tabular">
                                    {formatMakkahTimestamp(entry.at, true)}
                                  </span>
                                </div>
                              </li>
                            );
                          })}
                        </ol>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
