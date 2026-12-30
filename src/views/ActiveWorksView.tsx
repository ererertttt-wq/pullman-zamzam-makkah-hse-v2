import {
  type ChangeEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertCircle,
  Ban,
  Building2,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  HardHat,
  History,
  Image as ImageIcon,
  Lock,
  MapPin,
  MessageCircle,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { getLocalizedUserName } from '../i18n';
import {
  appendActiveWorkUpdateToFirestore,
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
  isClosedOrCancelledActiveWork,
  isOpenActiveWork,
} from '../utils/activeWorksConfig';
import { formatMakkahTimestamp } from '../utils/makkahTime';
import {
  hasSupervisorRole,
  isSafetyManagerAccount,
  isSystemAdmin,
  matchesEmployeeIdentifier,
} from '../utils/permissions';
import { UnifiedPngShareModal } from '../components/UnifiedPngShareModal';
import {
  PullmanLogTablePrintPortal,
  type PrintLogRow,
} from '../components/PullmanLogTablePrintPortal';
import { generateActiveWorkCardBlob } from '../utils/pullmanCardEngine';
import { triggerBlobDownload } from '../utils/reportExport';
import { sanitizeArabicPersonName } from '../utils/whatsappTemplates';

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
  const [isPrintingLog, setIsPrintingLog] = useState<boolean>(false);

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
  // Inline confirmation step for Safety Manager reopening a closed/cancelled card
  const [confirmReopenWorkId, setConfirmReopenWorkId] = useState<string | null>(
    null
  );

  // Expanded timeline history per card
  const [expandedTimelineIds, setExpandedTimelineIds] = useState<
    Record<string, boolean>
  >({});

  // Copied state for WhatsApp caption copy feedback
  const [copiedWorkId, setCopiedWorkId] = useState<string | null>(null);
  // Active client-side PNG image generation/share state
  const [sharingImageWorkId, setSharingImageWorkId] = useState<string | null>(
    null
  );
  const [shareWork, setShareWork] = useState<ActiveWorkRecord | null>(null);
  // Temporary in-memory camera photo for iOS Safari user-gesture Web Share (never persisted/uploaded)
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const cameraTargetWorkIdRef = useRef<string | null>(null);
  const [pendingCameraPhoto, setPendingCameraPhoto] = useState<{
    workId: string;
    file: File;
    previewUrl: string;
  } | null>(null);
  const [sharingCameraWorkId, setSharingCameraWorkId] = useState<string | null>(
    null
  );
  const pendingCameraPreviewUrlRef = useRef<string | null>(null);
  pendingCameraPreviewUrlRef.current = pendingCameraPhoto?.previewUrl || null;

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
      if (pendingCameraPreviewUrlRef.current) {
        URL.revokeObjectURL(pendingCameraPreviewUrlRef.current);
        pendingCameraPreviewUrlRef.current = null;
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
    let cancelled = 0;
    for (const r of records) {
      if (r.status === 'in_progress') inProgress += 1;
      else if (r.status === 'paused') paused += 1;
      else if (r.status === 'cancelled') cancelled += 1;
      else completed += 1;
    }
    return {
      all: records.length,
      open: inProgress + paused,
      in_progress: inProgress,
      paused,
      completed,
      cancelled,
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
      if (isClosedOrCancelledActiveWork(work)) {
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
    try {
      const nextRecords = sortActiveWorks(
        records.map((item) => (item.id === editingWork.id ? updatedRecord : item))
      );
      setRecords(nextRecords);
      syncOpenUpwards(nextRecords);

      const writeRes = await appendActiveWorkUpdateToFirestore(
        updatedRecord,
        auditEntry,
        { includeDetails: true }
      );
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
    } finally {
      setSavingId(null);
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
    try {
      const nextRecords = sortActiveWorks([newRecord, ...records]);
      setRecords(nextRecords);
      syncOpenUpwards(nextRecords);

      const writeRes = await saveActiveWorkToFirestore(newRecord);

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
    } finally {
      setSavingId(null);
    }
  };

  const handleApplyStatusReason = async (
    work: ActiveWorkRecord,
    targetStatus: ActiveWorkStatus,
    reason: string
  ) => {
    const cleanReason = reason.trim();
    if (savingId || !cleanReason) return;

    // Lock guard: closed or cancelled records may ONLY be reopened by the Safety Manager
    if (isClosedOrCancelledActiveWork(work) && !isSafetyManager) {
      return;
    }
    // Soft-cancel guard: ONLY Supervisors & Safety Manager may cancel/remove an open work
    if (targetStatus === 'cancelled' && !isSupervisorOrManager) {
      return;
    }

    const nowIso = new Date().toISOString();
    const actorId = currentUser.loginId || currentUser.id;
    const nextEntry: ActiveWorkTimelineEntry = {
      status: targetStatus,
      reason: cleanReason,
      byId: actorId,
      byName: actorArabicName,
      at: nowIso,
    };

    const updatedRecord: ActiveWorkRecord = {
      ...work,
      status: targetStatus,
      lastUpdatedById: actorId,
      lastUpdatedByName: actorArabicName,
      updatedAt: nowIso,
      completedAt:
        targetStatus === 'completed' || targetStatus === 'cancelled'
          ? nowIso
          : undefined,
      isCancelled: targetStatus === 'cancelled' ? true : undefined,
      cancelledAt: targetStatus === 'cancelled' ? nowIso : undefined,
      cancelledById: targetStatus === 'cancelled' ? actorId : undefined,
      cancelledByName:
        targetStatus === 'cancelled' ? actorArabicName : undefined,
      cancelReason: targetStatus === 'cancelled' ? cleanReason : undefined,
      timeline: [...(work.timeline || []), nextEntry].slice(-60),
    };

    setSavingId(work.id);
    setPendingStatusPicker(null);
    setConfirmReopenWorkId(null);

    try {
      const nextRecords = sortActiveWorks(
        records.map((item) => (item.id === work.id ? updatedRecord : item))
      );
      setRecords(nextRecords);
      syncOpenUpwards(nextRecords);

      const writeRes = await appendActiveWorkUpdateToFirestore(
        updatedRecord,
        nextEntry
      );

      const statusLabel = ACTIVE_WORK_STATUS_META[targetStatus].labelAr;
      if (writeRes.ok) {
        onToast?.(
          targetStatus === 'cancelled'
            ? `تم إلغاء السجل (${work.id}) — ${cleanReason} ونقله إلى «ملغى / مكرر».`
            : targetStatus === 'completed'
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
    } finally {
      setSavingId(null);
    }
  };

  const handleShareWhatsApp = (work: ActiveWorkRecord) => {
    setShareWork(work);
  };

  const handleShareCardImage = async (work: ActiveWorkRecord) => {
    if (sharingImageWorkId) return;
    setSharingImageWorkId(work.id);
    try {
      const blob = await generateActiveWorkCardBlob(work);
      const fileName = `pullman-active-work-${work.id}.png`;
      const file = new File([blob], fileName, { type: 'image/png' });
      const caption = buildActiveWorkWhatsAppText(work);

      if (
        typeof navigator.share === 'function' &&
        (!navigator.canShare || navigator.canShare({ files: [file] }))
      ) {
        try {
          await navigator.share({
            title: `الأعمال الجارية | ${work.id}`,
            text: caption,
            files: [file],
          });
          onToast?.('تمت مشاركة بطاقة العمل كصورة بنجاح.', 'success');
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          }
        }
      }

      triggerBlobDownload(blob, fileName);
      onToast?.(
        'تم تحميل صورة بطاقة العمل (PNG) جاهزة للمشاركة عبر واتساب.',
        'success'
      );
    } catch {
      onToast?.('تعذّر تجهيز صورة بطاقة العمل حالياً.', 'warning');
    } finally {
      setSharingImageWorkId(null);
    }
  };

  const discardPendingCameraPhoto = useCallback(() => {
    setPendingCameraPhoto((prev) => {
      if (prev?.previewUrl) {
        URL.revokeObjectURL(prev.previewUrl);
      }
      return null;
    });
    cameraTargetWorkIdRef.current = null;
  }, []);

  const handleOpenCameraForWork = (workId: string) => {
    cameraTargetWorkIdRef.current = workId;
    if (cameraInputRef.current) {
      cameraInputRef.current.value = '';
      cameraInputRef.current.click();
    }
  };

  const handleCameraPhotoChange = (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0] || null;
    ev.target.value = '';
    const targetWorkId = cameraTargetWorkIdRef.current;
    if (!file || !targetWorkId) return;

    const previewUrl = URL.createObjectURL(file);
    setPendingCameraPhoto((prev) => {
      if (prev?.previewUrl) {
        URL.revokeObjectURL(prev.previewUrl);
      }
      return { workId: targetWorkId, file, previewUrl };
    });
  };

  const handleShareCapturedPhoto = async (work: ActiveWorkRecord) => {
    if (
      !pendingCameraPhoto ||
      pendingCameraPhoto.workId !== work.id ||
      sharingCameraWorkId
    ) {
      return;
    }
    const photo = pendingCameraPhoto.file;
    const shortCaption = buildActiveWorkWhatsAppText(work);
    setSharingCameraWorkId(work.id);

    try {
      if (
        typeof navigator.share === 'function' &&
        (!navigator.canShare || navigator.canShare({ files: [photo] }))
      ) {
        await navigator.share({
          files: [photo],
          text: shortCaption,
        });
        onToast?.('تمت مشاركة الصورة بنجاح.', 'success');
      } else {
        triggerBlobDownload(
          photo,
          photo.name || `pullman-active-work-${work.id}.jpg`
        );
        onToast?.(
          'تم تنزيل الصورة للمشاركة عبر واتساب وتم مسحها من الذاكرة.',
          'info'
        );
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        onToast?.(
          'تعذرت مشاركة الصورة مباشرة — حاول مرة أخرى أو استخدم واتساب.',
          'warning'
        );
      }
    } finally {
      setSharingCameraWorkId(null);
      discardPendingCameraPhoto();
    }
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
      {/* Hidden camera input for in-memory photo capture (never uploaded or stored) */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleCameraPhotoChange}
        className="hidden"
      />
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
              onClick={() => setIsPrintingLog(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 text-xs font-extrabold transition cursor-pointer"
            >
              <Printer className="w-4 h-4 text-[#BBF7D0]" />
              <span>طباعة السجل / PDF</span>
            </button>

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
              { key: 'cancelled', label: `ملغى / مكرر (${counts.cancelled})` },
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
                      : work.status === 'cancelled'
                        ? 'border-rose-200 opacity-90'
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

                  {/* Edit + Share-as-Image + Copy + Crisp 3-line WhatsApp Share */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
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

                    {isOpen && isSupervisorOrManager && (
                      <button
                        type="button"
                        disabled={Boolean(savingId)}
                        onClick={() =>
                          setPendingStatusPicker((prev) =>
                            prev &&
                            prev.workId === work.id &&
                            prev.targetStatus === 'cancelled'
                              ? null
                              : { workId: work.id, targetStatus: 'cancelled' }
                          )
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-extrabold transition cursor-pointer disabled:opacity-50 ${
                          activePickerStatus === 'cancelled'
                            ? 'bg-rose-700 text-white border-rose-700'
                            : 'bg-rose-50 hover:bg-rose-100 border-rose-200 text-rose-700'
                        }`}
                        title="إزالة أو إلغاء سجل مكرر / غير قائم (للمشرف ومدير السلامة فقط)"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        <span>إلغاء</span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={sharingImageWorkId === work.id}
                      onClick={() => void handleShareCardImage(work)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#E8EEE9] border border-[#D5DDD6] text-[#47524A] text-[11px] font-extrabold transition cursor-pointer disabled:opacity-50"
                      title="مشاركة بطاقة العمل كصورة (PNG)"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-[#15803D]" />
                      <span>
                        {sharingImageWorkId === work.id ? 'جاري...' : 'صورة'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenCameraForWork(work.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#E8EEE9] border border-[#D5DDD6] text-[#47524A] text-[11px] font-extrabold transition cursor-pointer touch-manipulation"
                      title="التقاط صورة ميدانية مؤقتة ومشاركتها عبر واتساب بدون حفظ"
                    >
                      <Camera className="w-3.5 h-3.5 text-[#15803D]" />
                      <span>تصوير</span>
                    </button>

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
                  {/* iOS Safari Direct User-Tap Share Strip for Captured Camera Photo (in-memory only) */}
                  {pendingCameraPhoto?.workId === work.id && (
                    <div className="rounded-xl border border-[#86EFAC] bg-[#EEFBF2] p-3 flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={pendingCameraPhoto.previewUrl}
                          alt="معاينة الصورة الملتقطة"
                          className="w-11 h-11 rounded-lg object-cover border border-[#86EFAC] shrink-0 bg-white"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-[#14532D] truncate">
                            الصورة جاهزة للمشاركة مع ملخص العمل
                          </p>
                          <p className="text-[11px] font-semibold text-[#166534]">
                            محفوظة مؤقتاً بالذاكرة فقط وتُحذف فوراً بعد المشاركة أو الإلغاء
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={sharingCameraWorkId === work.id}
                          onClick={() => void handleShareCapturedPhoto(work)}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-extrabold shadow-xs transition cursor-pointer touch-manipulation disabled:opacity-60"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>
                            {sharingCameraWorkId === work.id
                              ? 'جاري المشاركة...'
                              : 'مشاركة الصورة الآن'}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={sharingCameraWorkId === work.id}
                          onClick={discardPendingCameraPhoto}
                          className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-white hover:bg-[#F4F6F4] text-[#47524A] border border-[#D5DDD6] text-xs font-extrabold transition cursor-pointer touch-manipulation disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>إلغاء</span>
                        </button>
                      </div>
                    </div>
                  )}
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

                  {/* Status Controls: Open cards show 1-tap buttons; Closed/Cancelled cards are LOCKED */}
                  <div className="space-y-2.5 pt-2 border-t border-[#E6ECE7]">
                    {isClosedOrCancelledActiveWork(work) ? (
                      <div
                        className={`rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 ${
                          work.status === 'cancelled'
                            ? 'bg-rose-50/70 border-rose-200'
                            : 'bg-[#F4F6F4] border-[#D5DDD6]'
                        }`}
                      >
                        <div className="flex items-center gap-2 text-xs font-extrabold text-[#47524A] min-w-0">
                          <Lock
                            className={`w-4 h-4 shrink-0 ${
                              work.status === 'cancelled'
                                ? 'text-rose-700'
                                : 'text-[#47524A]'
                            }`}
                          />
                          <span>
                            {work.status === 'cancelled'
                              ? 'سجل ملغى / مكرر (مقفل — لا يظهر ضمن الأعمال المفتوحة)'
                              : 'العمل مغلق ومقفل للحماية من إعادة الفتح بالخطأ'}
                          </span>
                        </div>

                        {isSafetyManager &&
                          (confirmReopenWorkId === work.id ? (
                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              <span className="text-[11px] font-extrabold text-[#242B25]">
                                تأكيد إعادة الفتح؟
                              </span>
                              <button
                                type="button"
                                disabled={isSavingThis}
                                onClick={() =>
                                  void handleApplyStatusReason(
                                    work,
                                    'in_progress',
                                    'إعادة فتح السجل بواسطة مدير السلامة'
                                  )
                                }
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#15803D] hover:bg-[#166534] text-white text-[11px] font-extrabold transition cursor-pointer disabled:opacity-50"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>تأكيد</span>
                              </button>
                              <button
                                type="button"
                                disabled={isSavingThis}
                                onClick={() => setConfirmReopenWorkId(null)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#E8EEE9] border border-[#D5DDD6] text-[#47524A] text-[11px] font-extrabold transition cursor-pointer"
                              >
                                <span>تراجع</span>
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={isSavingThis}
                              onClick={() => setConfirmReopenWorkId(work.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-[#E8EEE9] border border-[#D5DDD6] text-[#47524A] text-[11px] font-extrabold transition cursor-pointer shrink-0 disabled:opacity-50"
                            >
                              <RotateCcw className="w-3.5 h-3.5 text-[#15803D]" />
                              <span>إعادة فتح</span>
                            </button>
                          ))}
                      </div>
                    ) : (
                      <>
                        <p className="text-[11px] font-extrabold text-[#525E54]">
                          تحديث الحالة باللمس (اختر الحالة ثم السبب الجاهز):
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          {(
                            [
                              'in_progress',
                              'paused',
                              'completed',
                            ] as ActiveWorkStatus[]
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
                          <div
                            className={`p-3.5 rounded-xl border space-y-2.5 ${
                              activePickerStatus === 'cancelled'
                                ? 'bg-rose-50/80 border-rose-200'
                                : 'bg-[#F4F6F4] border-[#D5DDD6]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <p
                                className={`text-xs font-extrabold ${
                                  activePickerStatus === 'cancelled'
                                    ? 'text-rose-900'
                                    : 'text-[#242B25]'
                                }`}
                              >
                                {activePickerStatus === 'cancelled'
                                  ? 'اختر سبب الإلغاء / الإزالة لنقل السجل إلى «ملغى / مكرر»:'
                                  : `اختر سبب التحديث لحالة «${ACTIVE_WORK_STATUS_META[activePickerStatus].labelAr}» (مطلوب لحفظ التغيير في سجل المتابعة):`}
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
                                  className={`min-h-[40px] px-3.5 py-2 rounded-xl bg-white text-xs font-extrabold border transition cursor-pointer touch-manipulation disabled:opacity-50 ${
                                    activePickerStatus === 'cancelled'
                                      ? 'text-rose-800 border-rose-300 hover:bg-rose-700 hover:text-white hover:border-rose-700'
                                      : 'text-[#242B25] border-[#CBD5CC] hover:bg-[#15803D] hover:text-white hover:border-[#15803D]'
                                  }`}
                                >
                                  {reason}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Timeline Toggle & Chronological Audit History */}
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
                          {timeline.map((entry, idx) => {
                            const entryMeta =
                              ACTIVE_WORK_STATUS_META[entry.status] ||
                              statusMeta;
                            return (
                              <li
                                key={`${entry.at}-${idx}`}
                                className="p-2.5 rounded-xl bg-[#F4F6F4] border border-[#E2E8E3] flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    dir="ltr"
                                    className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-white border border-[#D5DDD6] text-[10px] font-mono-tabular font-extrabold text-[#47524A] shrink-0"
                                  >
                                    {idx + 1}
                                  </span>
                                  <span
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-extrabold ${entryMeta.badgeClass}`}
                                  >
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full ${entryMeta.dotClass}`}
                                    />
                                    <span>{entryMeta.labelAr}</span>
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

      {shareWork && (
        <UnifiedPngShareModal
          open={Boolean(shareWork)}
          lang="ar"
          refId={shareWork.id}
          titleAr="مشاركة بطاقة الأعمال الجارية عبر واتساب"
          titleEn="Share Active Work Card"
          filenamePrefix="pullman-active-work"
          initialText={buildActiveWorkWhatsAppText(shareWork)}
          generateCardBlob={() => generateActiveWorkCardBlob(shareWork)}
          onClose={() => setShareWork(null)}
          onToast={(msg, variant) => onToast?.(msg, variant)}
        />
      )}

      <PullmanLogTablePrintPortal
        open={isPrintingLog}
        onClose={() => setIsPrintingLog(false)}
        titleAr="سجل الأعمال الجارية والمتابعة الميدانية"
        subtitleAr="كشف رسمي موثق للأعمال القائمة وحالتها في طوابق ومرافق الفندق — فندق بولمان زمزم مكة"
        preparedByName={actorArabicName}
        stats={[
          { label: 'الأعمال المفتوحة', value: counts.open },
          { label: 'جاري العمل', value: counts.in_progress, tone: 'green' },
          { label: 'متوقف مؤقتاً', value: counts.paused, tone: 'amber' },
          { label: 'مكتمل — آمن', value: counts.completed, tone: 'green' },
        ]}
        columns={[
          { key: 'ref', label: 'المرجع والتوقيت', mono: true },
          { key: 'location', label: 'الموقع والطابق' },
          { key: 'work', label: 'نوع وتفصيل العمل' },
          { key: 'status', label: 'الحالة', align: 'center' },
          { key: 'actor', label: 'المُوثّق / آخر تحديث' },
        ]}
        rows={filteredRecords.map<PrintLogRow>((work) => {
          const statusMeta =
            ACTIVE_WORK_STATUS_META[work.status] ||
            ACTIVE_WORK_STATUS_META.in_progress;
          const dateStr = work.updatedAt
            ? formatMakkahTimestamp(work.updatedAt, true)
            : work.createdAt
              ? formatMakkahTimestamp(work.createdAt, true)
              : '—';
          return {
            id: work.id,
            cells: {
              ref: `${work.id}\n${dateStr}`,
              location: formatActiveWorkLocation(work.floor, work.zone),
              work: `${work.workType}${work.workDetail ? ` — ${work.workDetail}` : ''}`,
              status: statusMeta.labelAr,
              actor: sanitizeArabicPersonName(
                work.lastUpdatedByName || work.createdByName
              ),
            },
          };
        })}
      />
    </div>
  );
}
