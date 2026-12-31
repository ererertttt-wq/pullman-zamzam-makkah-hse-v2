import { Award, CheckCircle2, Clock, FileWarning, ShieldCheck, X } from 'lucide-react';
import {
  lazy,
  startTransition,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { AdminPinConfirmRequest } from './components/AdminPinConfirmModal';
import { DEFAULT_DAILY_INSPECTION_AXES } from './constants';
import {
  LoginScreen,
  type AdminUnlockResult,
  type LoginAttemptResult,
} from './components/LoginScreen';
import { OfflineIndicator } from './components/OfflineIndicator';
import { buildOfficialStamp } from './components/OfficialDigitalStamp';
import { PrintDailyReportSheet } from './components/PrintDailyReportSheet';
import { PrintEmployeePerformanceSheet } from './components/PrintEmployeePerformanceSheet';
import { PrintKpiSheet } from './components/PrintKpiSheet';
import { PrintMedicalCaseSheet } from './components/PrintMedicalCaseSheet';
import { PrintReportSheet } from './components/PrintReportSheet';
import { PrintShiftAttendanceSheet } from './components/PrintShiftAttendanceSheet';
import { PrintShiftHandoverSheet } from './components/PrintShiftHandoverSheet';
import type { QuickVacantRoomCheckPayload } from './components/QuickVacantRoomCheckModal';
import { type NavRouteItem, Sidebar } from './components/Sidebar';
import type { SuperAdminRecordTarget } from './components/SuperAdminRecordModals';
import { TopBar } from './components/TopBar';

const AdminPinConfirmModal = lazy(() =>
  import('./components/AdminPinConfirmModal').then((m) => ({
    default: m.AdminPinConfirmModal,
  }))
);
const AutomatedDispatchModal = lazy(() =>
  import('./components/AutomatedDispatchModal').then((m) => ({
    default: m.AutomatedDispatchModal,
  }))
);
const DailyInspectionAxesModal = lazy(() =>
  import('./components/DailyInspectionAxesModal').then((m) => ({
    default: m.DailyInspectionAxesModal,
  }))
);
const EmailAccountModal = lazy(() =>
  import('./components/EmailAccountModal').then((m) => ({
    default: m.EmailAccountModal,
  }))
);
const DailyAttendancePromptModal = lazy(() =>
  import('./components/DailyAttendancePromptModal').then((m) => ({
    default: m.DailyAttendancePromptModal,
  }))
);
const EmailSendConfirmModal = lazy(() =>
  import('./components/EmailSendConfirmModal').then((m) => ({
    default: m.EmailSendConfirmModal,
  }))
);
const EmployeeProfileModal = lazy(() =>
  import('./components/EmployeeProfileModal').then((m) => ({
    default: m.EmployeeProfileModal,
  }))
);
const HotelAreasManagerModal = lazy(() =>
  import('./components/HotelAreasManagerModal').then((m) => ({
    default: m.HotelAreasManagerModal,
  }))
);
const KpiShareModal = lazy(() =>
  import('./components/KpiShareModal').then((m) => ({
    default: m.KpiShareModal,
  }))
);
const NotificationsModal = lazy(() =>
  import('./components/NotificationsModal').then((m) => ({
    default: m.NotificationsModal,
  }))
);
const PerformanceAlertsModal = lazy(() =>
  import('./components/PerformanceAlertsModal').then((m) => ({
    default: m.PerformanceAlertsModal,
  }))
);
const PhotoLightboxModal = lazy(() =>
  import('./components/PhotoLightboxModal').then((m) => ({
    default: m.PhotoLightboxModal,
  }))
);
const ReportDetailModal = lazy(() =>
  import('./components/ReportDetailModal').then((m) => ({
    default: m.ReportDetailModal,
  }))
);
const SuperAdminDeleteConfirmModal = lazy(() =>
  import('./components/SuperAdminRecordModals').then((m) => ({
    default: m.SuperAdminDeleteConfirmModal,
  }))
);
const SuperAdminEditModal = lazy(() =>
  import('./components/SuperAdminRecordModals').then((m) => ({
    default: m.SuperAdminEditModal,
  }))
);
const WhatsAppShareModal = lazy(() =>
  import('./components/WhatsAppShareModal').then((m) => ({
    default: m.WhatsAppShareModal,
  }))
);
import { getLocalizedUserName, getRoleLabel, getShiftLabel, t } from './i18n';
import {
  GmailAuthExpiredError,
  buildReportEmailDraft,
  sendGmailMessage,
} from './services/gmailService';
import {
  clearMemoryGoogleSession,
  connectGoogleAccount,
  getFirebaseAuthIdToken,
  getMemoryAccessToken,
  getMemoryGoogleSession,
  initGoogleAuthListener,
} from './services/googleAuth';
import { firestoreUpgradeUrl } from './services/firebaseApp';
import {
  acknowledgePerformanceAlertInFirestore,
  allocateSequentialReferenceId,
  batchApproveRecordsInFirestore,
  batchPurgeMonthlyArchiveInFirestore,
  clearAllNotificationsInFirestore,
  deleteLinkedNotificationsFromFirestore,
  deleteMedicalCaseFromFirestore,
  deleteNotificationFromFirestore,
  deletePerformanceAlertFromFirestore,
  deleteReportFromFirestore,
  deleteShiftAttendanceEntryFromFirestore,
  deleteShiftAttendanceFromFirestore,
  deleteShiftHandoverFromFirestore,
  deleteSupervisorDailyReportFromFirestore,
  deleteTaskFromFirestore,
  deleteUserFromFirestore,
  factoryResetAllCloudAndLocalData,
  fetchSingleReportOrDailyFromFirestore,
  fetchSingleTaskFromFirestore,
  findDailyReportByDateInFirestore,
  findUserInFirestoreByIdentifier,
  flushOfflineWriteQueueToFirestore,
  getDeletedNotificationIds,
  getPendingLocalWriteDocIds,
  invalidateCollectionReadCache,
  isDailyReportDateDeleted,
  isWriteQuotaExhausted,
  loadAdminMinutesFromFirestore,
  loadAuthUsersFromFirestore,
  loadDailyInspectionAxesFromFirestore,
  loadMedicalCasesFromFirestore,
  loadPerformanceAlertsFromFirestore,
  loadReportsFromFirestore,
  loadShiftAttendancesFromFirestore,
  loadShiftHandoversFromFirestore,
  loadSingleShiftAttendanceFromFirestore,
  loadSupervisorDailyReportsFromFirestore,
  loadSystemSettingsFromFirestore,
  loadTasksFromFirestore,
  markDailyReportDateDeletedLocally,
  markNotificationIdsDeleted,
  markNotificationsReadInFirestore,
  mergeStates,
  onQuotaStateChange,
  patchReportInFirestore,
  patchSupervisorDailyReportInFirestore,
  patchTaskInFirestore,
  recordAutoLoginCheckInToFirestore,
  resetQuotaCircuitBreaker,
  saveAdminMinuteToFirestore,
  saveAutoTaskConfigToFirestore,
  saveDailyInspectionAxesToFirestore,
  saveHotelAreasToFirestore,
  saveMedicalCaseToFirestore,
  saveNotificationsToFirestore,
  savePerformanceAlertToFirestore,
  saveReportToFirestore,
  loadOpenActiveWorksFromFirestore,
  loadDropdownOptionsConfigFromFirestore,
  saveDropdownOptionsConfigToFirestore,
  saveShiftAttendanceToFirestore,
  saveShiftHandoverToFirestore,
  saveSingleUserToFirestore,
  saveStateToFirestore,
  confirmTaskAssigneeInFirestore,
  saveSupervisorDailyReportToFirestore,
  saveTaskToFirestore,
  subscribeToNotifications,
  subscribeToPendingReportsQueue,
  subscribeToPendingTasksQueue,
  subscribeToTasks,
  syncLocalWithRemote,
  testFirestoreConnection,
  transferShiftAttendanceEntryInFirestore,
  unmarkDailyReportDateDeletedInFirestore,
  unmarkDailyReportDateDeletedLocally,
  updateDailyReportLockInFirestore,
  updateMedicalCaseInFirestore,
  updateReportInFirestore,
  updateReportLockInFirestore,
  updateShiftAttendanceInFirestore,
  updateShiftAttendanceLockInFirestore,
  updateShiftHandoverInFirestore,
  updateSupervisorDailyReportInFirestore,
  updateTaskInFirestore,
  patchFloorRoomMapChecksInFirestore,
  resetFloorRoomMapCheckInFirestore,
  voidAdminMinuteInFirestore,
  voidReportInFirestore,
  voidSupervisorDailyReportInFirestore,
  type FirestoreWriteResult,
} from './services/firestoreSync';
import {
  buildDeletedUserSet,
  buildTaskAssigneeTokens,
  clearLegacyWindowBackup,
  exportStateBackupJson,
  isProtectedCoreUser,
  isProtectedSystemAccount,
  isTaskAssignedToUser,
  isUserDeleted,
  loadActiveSessionUserId,
  loadPersistedState,
  normalizeCredentialInput,
  normalizeInput,
  parseBackupJson,
  persistIncrementalState,
  persistState,
  PRIMARY_CORE_MANAGER_BADGE,
  PRIMARY_CORE_MANAGER_ID,
  purgeLegacyLocalOperationalCache,
  refreshCoreLoginAccess,
  resolveTaskAssigneeUserIds,
  saveActiveSessionUserId,
  saveActiveSessionUserProfile,
  SUPPORT_CORE_USER_ID,
} from './storage';
import {
  initAudioUnlockListeners,
  playMedicalAlertChime,
  showDeviceNotification,
} from './utils/alertSound';
import { compileDailyUnifiedReportFromRecords } from './utils/dailyReportAutoCompiler';
import {
  getDefaultDropdownOptionsConfig,
  loadCachedDropdownOptionsConfig,
  sanitizeDropdownOptionsConfig,
  saveCachedDropdownOptionsConfig,
} from './utils/dropdownOptionsConfig';
import { getDefaultInspectionTemplatesConfig } from './utils/inspectionTemplatesConfig';
import {
  allocateLocalInvestigationId,
  getDefaultReportBuilderConfig,
} from './utils/reportBuilderConfig';
import {
  type AutoDistributionAssignment,
  type AutoTaskConfig,
  type SequentialFloorAssignment,
  getAlreadyAssignedFloorsInShift,
  getDefaultAutoTaskConfig,
  loadCachedAutoTaskConfig,
  sanitizeAutoTaskConfig,
  saveCachedAutoTaskConfig,
} from './utils/autoTaskDistributor';
import { buildKpiShareText } from './utils/kpiExport';
import type { KpiSummary } from './utils/kpiMetrics';
import {
  SHIFT_SCHEDULE_BY_TYPE,
  detectActiveShift,
  formatMakkahTimestamp,
  getEmployeeAssignedShift,
  getMakkahCurrentYear,
  getMakkahDateParts,
  getMakkahTodayDateStr,
  getMakkahYesterdayIsoDate,
  getOperationalDateForShift,
  getStandardShiftWindow,
  hasPassedMakkahMorningCutoff,
  isEmployeeOnWeeklyRestDay,
  normalizeWeeklyRestDays,
  processAutoAttendance,
} from './utils/makkahTime';
import {
  buildTargetedRecipientIds,
  findSupervisorByName,
  getUserNotificationQueryTokens,
  pickRotatingManagerApprovalAppreciation,
  resolveActiveShiftSupervisors,
  resolveManagementApprovalRecipientTokens,
  resolveSafetyManagerRecipientTokens,
} from './utils/motivationalMessages';
import { downloadReportAsHtml } from './utils/reportExport';
import { isRiskAssessmentTask } from './utils/riskAssessmentConfig';
import {
  buildRoomMapSummaryNote,
  getRoomNumbersForFloor,
  getRoomOrFacilityDisplayLabel,
  isDepartmentAreaKey,
  isNonGuestFloorId,
} from './utils/roomMapConfig';
import {
  buildAutoArabicShiftSummary,
  computeWholeHourCheckout,
  getDefaultShiftHours,
  getMedicalActionLabel,
  getMedicalCaseTypeLabel,
  getPriorityLabelOfficial,
  normalizeWholeHour,
} from './utils/whatsappTemplates';
import { hashCredential, isValidEmailAddress } from './utils/security';
import {
  isManagerTier,
  isSupervisorTier,
  type ActiveWorkRecord,
  type AdminViolationMinute,
  type CloudSyncStatus,
  type DailyInspectionAxis,
  type DropdownOptionsConfig,
  type EmailDraft,
  type GoogleAccountSession,
  type HotelAreaOption,
  type HseNotification,
  type HseReport,
  type HseState,
  type HseTask,
  type InspectionTemplatesConfig,
  type MedicalCase,
  type OfficialApprovalStamp,
  type PerformanceAlert,
  type ReportBuilderConfig,
  type ReportCategory,
  type ReportUpdateLogEntry,
  type RiskAssessmentRecord,
  type RouteId,
  type SeverityLevel,
  type ShiftAttendanceEntry,
  type ShiftAttendanceRecord,
  type ShiftHandoverRecord,
  type ShiftType,
  type SupervisorDailyReport,
  type ToastMessage,
  type UnifiedWorkflowPayload,
  type UserAccount,
  type UserRole,
  type WeekdayKey,
  type WorkflowStatus,
} from './types';
import {
  buildAttendancePromptKey,
  computeAttendanceSummary,
  hasConfirmedAttendanceForToday,
  matchesAttendanceEntryUser,
  resolveCanonicalAttendanceStatus,
  shouldPromptAttendance,
} from './utils/attendanceHelpers';
import type {
  AutoNonComplianceCandidate,
  EmployeeMonthlyEvaluation,
} from './utils/employeePerformanceMetrics';
import {
  isDailyReportPurgeable,
  isFieldReportPurgeable,
  isInspectionPurgeable,
  isMedicalCasePurgeable,
  isShiftAttendancePurgeable,
  type MonthlyArchiveDataset,
} from './utils/monthlyArchiveExport';
import {
  getCurrentRiyadhMonthKey,
  matchesMedicalCaseMonthScope,
} from './utils/monthScope';
import {
  buildShiftTeamKey,
  canAccessIncidentInvestigation,
  canAccessRouteForUser,
  canAutoCheckInUser,
  canConfirmHandoverReceipt,
  canEditEmployeeShiftSchedule,
  canEditOrDeleteShiftRosterEntry,
  canManageDailyAxes,
  canManageHotelAreas,
  canManagePerformanceAlerts,
  canManageRecords,
  canManageShiftRoster,
  canUnlockApprovedRecord,
  getOperationalStaffUsers,
  getPathnameForRoute,
  getVisibleStaffUsers,
  hasSupervisorRole,
  isControlRoomRole,
  isExcludedFromShiftAttendance,
  isExclusiveSafetyManager,
  isHandoverReceiver,
  isIncidentInvestigationReport,
  isIsolatedEmployeeRole,
  isQaTestAccount,
  isRecordLockedAfterApproval,
  isSafetyManagerAccount,
  isSupportAccount,
  isSystemAdmin,
  isTechSupport,
  matchesEmployeeIdentifier,
  resolveRouteFromPathname,
  resolveSubmissionApprovalStage,
  SUPPORT_BADGE_ID,
} from './utils/permissions';
import {
  buildAggregatedCompletionNotes,
  buildInitialAssigneeConfirmations,
  findMatchingConfirmationKey,
  getCanonicalAssigneeKey,
  getTaskConfirmationProgress,
  isTaskOpenForUser,
  resolveTaskAssigneeEntries,
} from './utils/taskConfirmations';
import {
  classifyReportApprovalTrack,
  countReportsAwaitingManagerApproval,
  getSupervisorPendingReviewSummary,
  isIncidentInvestigationReturned,
  isReportAwaitingManagerFinalSeal,
  isReportPendingSupervisorReview,
  requiresManagerFinalSeal,
} from './utils/supervisorReview';
import {
  buildAutomatedBilingualDispatchMessage,
  getActionStatusLabel,
  getExecutingPartyLabel,
  resolveReportCardMetadata,
} from './utils/unifiedWorkflow';
import {
  buildShiftAttendanceDocId,
  getDailyReportEffectiveStage,
  getLocalTodayIsoDate,
  getMakkahCurrentHHMM,
  isDailyReportPendingSupervisorReview,
} from './utils/viewHelpers';
import type { FirstAidTaskDispatchPayload } from './views/FieldReportsView';
import type { FinalReportApprovalFilter } from './views/FinalReportsView';
import type { IncidentInvestigationSubmitPayload } from './views/IncidentInvestigationView';
import type { ArchiveStatusFilter } from './views/ReportsArchiveView';
import type {
  PrefilledDirective,
  TaskStatusFilter,
  TaskUpsertPayload,
} from './views/TasksView';

const AdminMinutesView = lazy(() =>
  import('./views/AdminMinutesView').then((m) => ({
    default: m.AdminMinutesView,
  }))
);
const DailyReportsView = lazy(() =>
  import('./views/DailyReportsView').then((m) => ({
    default: m.DailyReportsView,
  }))
);
const DashboardView = lazy(() =>
  import('./views/DashboardView').then((m) => ({ default: m.DashboardView }))
);
const ElevatorAndEntrapmentReport = lazy(() =>
  import('./views/ElevatorReportsView').then((m) => ({
    default: m.ElevatorAndEntrapmentReport,
  }))
);
const EmployeePerformanceView = lazy(() =>
  import('./views/EmployeePerformanceView').then((m) => ({
    default: m.EmployeePerformanceView,
  }))
);
const FieldReportsView = lazy(() =>
  import('./views/FieldReportsView').then((m) => ({
    default: m.FieldReportsView,
  }))
);
const FinalReportsView = lazy(() =>
  import('./views/FinalReportsView').then((m) => ({
    default: m.FinalReportsView,
  }))
);
const FloorsDirectoryView = lazy(() =>
  import('./views/FloorsDirectoryView').then((m) => ({
    default: m.FloorsDirectoryView,
  }))
);
const IncidentInvestigationView = lazy(() =>
  import('./views/IncidentInvestigationView').then((m) => ({
    default: m.IncidentInvestigationView,
  }))
);
const RiskAssessmentView = lazy(() =>
  import('./views/RiskAssessmentView').then((m) => ({
    default: m.RiskAssessmentView,
  }))
);
const ActiveWorksView = lazy(() =>
  import('./views/ActiveWorksView').then((m) => ({
    default: m.ActiveWorksView,
  }))
);
const InspectionsView = lazy(() =>
  import('./views/InspectionsView').then((m) => ({
    default: m.InspectionsView,
  }))
);
const KpiView = lazy(() =>
  import('./views/KpiView').then((m) => ({ default: m.KpiView }))
);
const MedicalCasesView = lazy(() =>
  import('./views/MedicalCasesView').then((m) => ({
    default: m.MedicalCasesView,
  }))
);
const OversightView = lazy(() =>
  import('./views/OversightView').then((m) => ({ default: m.OversightView }))
);
const ReportsArchiveView = lazy(() =>
  import('./views/ReportsArchiveView').then((m) => ({
    default: m.ReportsArchiveView,
  }))
);
const ShiftAttendanceView = lazy(() =>
  import('./views/ShiftAttendanceView').then((m) => ({
    default: m.ShiftAttendanceView,
  }))
);
const ShiftHandoverView = lazy(() =>
  import('./views/ShiftHandoverView').then((m) => ({
    default: m.ShiftHandoverView,
  }))
);
const SupervisorReviewView = lazy(() =>
  import('./views/SupervisorReviewView').then((m) => ({
    default: m.SupervisorReviewView,
  }))
);
const TasksView = lazy(() =>
  import('./views/TasksView').then((m) => ({ default: m.TasksView }))
);
const UsersManagementView = lazy(() =>
  import('./views/UsersManagementView').then((m) => ({
    default: m.UsersManagementView,
  }))
);

export default function App() {
  const initialStateRef = useRef<HseState | null>(null);
  if (!initialStateRef.current) {
    initialStateRef.current = loadPersistedState();
  }

  const [state, setState] = useState<HseState>(() => initialStateRef.current!);
  const stateRef = useRef<HseState>(state);
  stateRef.current = state;

  const [activeUserId, setActiveUserId] = useState<string | null>(() => {
    const savedId = loadActiveSessionUserId();
    if (!savedId) return null;
    return initialStateRef.current!.users.some((u) => u.id === savedId)
      ? savedId
      : null;
  });

  const [activeRoute, setActiveRoute] = useState<RouteId>('dashboard');
  const [openActiveWorks, setOpenActiveWorks] = useState<ActiveWorkRecord[]>(
    []
  );
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [useDrawerMode, setUseDrawerMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const hasTouch =
      'ontouchstart' in window ||
      (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
    return window.innerWidth < 1366 || hasTouch;
  });

  useEffect(() => {
    const syncDrawerMode = () => {
      const hasTouch =
        'ontouchstart' in window ||
        (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0);
      const nextDrawer = window.innerWidth < 1366 || hasTouch;
      setUseDrawerMode(nextDrawer);
      if (!nextDrawer) {
        setMobileMenuOpen(false);
      }
    };
    syncDrawerMode();
    window.addEventListener('resize', syncDrawerMode);
    window.addEventListener('orientationchange', syncDrawerMode);
    return () => {
      window.removeEventListener('resize', syncDrawerMode);
      window.removeEventListener('orientationchange', syncDrawerMode);
    };
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [activeRoute]);
  const [inspectedReportId, setInspectedReportId] = useState<string | null>(
    null
  );
  const [pendingEditInvestigationId, setPendingEditInvestigationId] = useState<
    string | null
  >(null);
  const [printingReportId, setPrintingReportId] = useState<string | null>(null);
  const [printingMedicalCase, setPrintingMedicalCase] =
    useState<MedicalCase | null>(null);
  const [printingDailyReport, setPrintingDailyReport] =
    useState<SupervisorDailyReport | null>(null);
  const [printingShiftHandover, setPrintingShiftHandover] =
    useState<ShiftHandoverRecord | null>(null);
  const [printingShiftAttendance, setPrintingShiftAttendance] =
    useState<ShiftAttendanceRecord | null>(null);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [openedUnreadNotifications, setOpenedUnreadNotifications] = useState<
    HseNotification[]
  >([]);
  const [isClearingNotifications, setIsClearingNotifications] = useState(false);
  const [deletingNotificationId, setDeletingNotificationId] = useState<string | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<string | null>(null);
  const [preselectedFloor, setPreselectedFloor] = useState<string | null>(null);
  const [prefilledDirective, setPrefilledDirective] =
    useState<PrefilledDirective | null>(null);
  const [pendingRiskAssessmentTask, setPendingRiskAssessmentTask] =
    useState<HseTask | null>(null);
  const [pendingOpenRiskAssessmentId, setPendingOpenRiskAssessmentId] =
    useState<string | null>(null);
  const [pendingTasksFilter, setPendingTasksFilter] =
    useState<TaskStatusFilter | null>(null);
  const [pendingFinalReportsFilter, setPendingFinalReportsFilter] =
    useState<FinalReportApprovalFilter | null>(null);
  const [pendingArchiveStatusFilter, setPendingArchiveStatusFilter] =
    useState<ArchiveStatusFilter | null>(null);
  const [pendingArchiveCriticalOpenOnly, setPendingArchiveCriticalOpenOnly] =
    useState(false);
  const [adminMinutesResetNonce, setAdminMinutesResetNonce] = useState(0);
  const [hotelAreasModalOpen, setHotelAreasModalOpen] = useState(false);
  const [dailyAxesModalOpen, setDailyAxesModalOpen] = useState(false);
  const [savingDailyAxes, setSavingDailyAxes] = useState(false);
  const [reportBuilderConfig] = useState<ReportBuilderConfig>(() =>
    getDefaultReportBuilderConfig()
  );
  const [inspectionTemplatesConfig] = useState<InspectionTemplatesConfig>(() =>
    getDefaultInspectionTemplatesConfig()
  );
  const [dropdownOptionsConfig, setDropdownOptionsConfig] =
    useState<DropdownOptionsConfig>(
      () =>
        loadCachedDropdownOptionsConfig() || getDefaultDropdownOptionsConfig()
    );
  const [autoTaskConfig, setAutoTaskConfig] = useState<AutoTaskConfig>(
    () => loadCachedAutoTaskConfig() || getDefaultAutoTaskConfig()
  );
  const [attendanceConfirmBanner, setAttendanceConfirmBanner] = useState<{
    shift: ShiftType;
    checkInTime: string;
    date: string;
  } | null>(null);
  const [dailyAttendancePromptOpen, setDailyAttendancePromptOpen] =
    useState(false);
  const [submittingDailyCheckIn, setSubmittingDailyCheckIn] = useState(false);
  const [attendanceLoadedForUserId, setAttendanceLoadedForUserId] = useState<
    string | null
  >(null);
  const [handledAttendancePromptKeys, setHandledAttendancePromptKeys] =
    useState<Record<string, 'skipped' | 'checked_in'>>({});
  const [isDailyAutoCompileReady, setIsDailyAutoCompileReady] = useState(false);
  const loadedOperationalCollectionsRef = useRef<Set<string>>(new Set());
  const autoCompileInFlightDatesRef = useRef<Set<string>>(new Set());
  const autoCompileCheckedDatesRef = useRef<Set<string>>(new Set());
  const [performanceAlertModalState, setPerformanceAlertModalState] = useState<{
    open: boolean;
    targetUserId?: string;
    evaluationMonth?: string;
    autoCandidate?: AutoNonComplianceCandidate | null;
  }>({ open: false });
  const [adminMinutePreselect, setAdminMinutePreselect] = useState<{
    employeeId: string;
    nonce: number;
  } | null>(null);
  const [printingEmployeeEval, setPrintingEmployeeEval] =
    useState<EmployeeMonthlyEvaluation | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [googleSession, setGoogleSession] = useState<GoogleAccountSession | null>(
    () => getMemoryGoogleSession()
  );
  const [hasActiveGmailToken, setHasActiveGmailToken] = useState<boolean>(() =>
    Boolean(getMemoryAccessToken())
  );
  const [emailAccountOpen, setEmailAccountOpen] = useState(false);
  const [emailConnecting, setEmailConnecting] = useState(false);
  const [emailAccountError, setEmailAccountError] = useState<string | null>(null);
  const [emailDraft, setEmailDraft] = useState<EmailDraft | null>(null);
  const [emailSending, setEmailSending] = useState(false);
  const [emailSendError, setEmailSendError] = useState<string | null>(null);
  const [whatsappReport, setWhatsappReport] = useState<HseReport | null>(null);
  const [dispatchedReport, setDispatchedReport] = useState<HseReport | null>(null);
  const [printingKpi, setPrintingKpi] = useState<KpiSummary | null>(null);
  const [sharingKpi, setSharingKpi] = useState<KpiSummary | null>(null);

  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('syncing');
  const [isSyncingCloud, setIsSyncingCloud] = useState<boolean>(false);
  const [lastSyncedTime, setLastSyncedTime] = useState<string | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState<boolean>(() =>
    isWriteQuotaExhausted()
  );
  const [quotaBannerDismissed, setQuotaBannerDismissed] = useState<boolean>(false);
  const quotaToastShownRef = useRef<boolean>(false);
  const [liveMedicalAlert, setLiveMedicalAlert] = useState<MedicalCase | null>(null);
  const [highlightedMedicalCaseId, setHighlightedMedicalCaseId] = useState<
    string | null
  >(null);
  const [adminEditTarget, setAdminEditTarget] =
    useState<SuperAdminRecordTarget | null>(null);
  const [adminDeleteTarget, setAdminDeleteTarget] =
    useState<SuperAdminRecordTarget | null>(null);
  const [adminPinConfirmRequest, setAdminPinConfirmRequest] =
    useState<AdminPinConfirmRequest | null>(null);
  const [adminActionBusy, setAdminActionBusy] = useState<boolean>(false);
  const [adminActionError, setAdminActionError] = useState<string | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState<boolean>(false);
  const knownMedicalCaseIdsRef = useRef<Set<string>>(new Set());
  const medicalSnapshotReadyRef = useRef<boolean>(false);
  const knownNotificationIdsRef = useRef<Set<string>>(new Set());
  const notificationsSnapshotReadyRef = useRef<boolean>(false);

  const [previewRole, setPreviewRole] = useState<UserRole | null>(null);
  const [qaTestMode, setQaTestMode] = useState<'supervisor' | 'officer'>('supervisor');

  const loggedInUser: UserAccount | null = useMemo(
    () => state.users.find((u) => u.id === activeUserId) || null,
    [state.users, activeUserId]
  );

  const isSupportSession = useMemo(
    () => isSupportAccount(loggedInUser),
    [loggedInUser]
  );
  const isQaSession = useMemo(
    () => isQaTestAccount(loggedInUser),
    [loggedInUser]
  );
  const isPreviewMode = Boolean(isSupportSession && previewRole);

  const activeUser: UserAccount | null = useMemo(() => {
    if (!loggedInUser) return null;
    if (isQaSession) {
      return {
        ...loggedInUser,
        role: qaTestMode,
        roles: [qaTestMode],
      };
    }
    if (!isSupportSession || !previewRole) return loggedInUser;
    return {
      ...loggedInUser,
      id: `preview-${previewRole}`,
      loginId:
        previewRole === 'manager'
          ? '3569'
          : `PRV-${previewRole.toUpperCase()}`,
      username: `preview_${previewRole}`,
      name: getRoleLabel('ar', previewRole),
      nameAr: getRoleLabel('ar', previewRole),
      nameEn: getRoleLabel('en', previewRole),
      role: previewRole,
      roles: [previewRole],
    };
  }, [loggedInUser, isQaSession, qaTestMode, isSupportSession, previewRole]);

  // Global Super-Admin Edit & Delete permission: strictly Technical Support (0000) & Safety Manager (3569)
  const canManageAllRecords = useMemo(
    () => canManageRecords(activeUser),
    [activeUser]
  );

  // Exclusive Safety Manager final approval & batch stamping privilege (STRICTLY 3569 / manager only; blocked for 0000, 9999, preview mode, supervisors, officers)
  const canStampOfficialManagerApproval = useMemo(
    () =>
      Boolean(
        activeUser &&
          !isSupportSession &&
          !isQaSession &&
          !isPreviewMode &&
          isExclusiveSafetyManager(activeUser, isPreviewMode)
      ),
    [activeUser, isSupportSession, isQaSession, isPreviewMode]
  );

  // Exclusive Monthly Archive & Safe Purge access: strictly Safety Manager (3569 / محمد العصيمي) and Technical Support (0000), never preview or 9999
  const canAccessMonthlyArchive = useMemo(
    () =>
      Boolean(
        activeUser &&
          !isQaSession &&
          !isPreviewMode &&
          (isExclusiveSafetyManager(activeUser, isPreviewMode) ||
            isSupportAccount(activeUser))
      ),
    [activeUser, isQaSession, isPreviewMode]
  );

  const effectiveDailyInspectionAxes = useMemo<DailyInspectionAxis[]>(() => {
    return state.dailyInspectionAxes && state.dailyInspectionAxes.length > 0
      ? state.dailyInspectionAxes
      : DEFAULT_DAILY_INSPECTION_AXES;
  }, [state.dailyInspectionAxes]);

  // Operational staff excludes hidden Technical Support (0000) for Attendance, Tasks, Handovers, Dashboard/KPI
  const operationalUsers = useMemo(
    () => getOperationalStaffUsers(state.users),
    [state.users]
  );

  // Visible staff hides Technical Support (0000) from everyone EXCEPT Safety Manager (3569) and Technical Support (0000)
  const visibleUsers = useMemo(
    () => getVisibleStaffUsers(state.users, activeUser),
    [state.users, activeUser]
  );

  const pushToast = useCallback(
    (message: string, variant: ToastMessage['variant'] = 'info') => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, message, variant }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 3400);
    },
    []
  );

  const lastSyncedLabelRef = useRef<string>('');
  const markCloudSynced = useCallback(() => {
    const label = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
    setCloudSyncStatus((prev) => (prev === 'synced' ? prev : 'synced'));
    if (lastSyncedLabelRef.current !== label) {
      lastSyncedLabelRef.current = label;
      setLastSyncedTime(label);
    }
  }, []);

  const lastCloudReadErrorToastAtRef = useRef<number>(0);
  const notifyCloudReadFailure = useCallback(
    (source: string, err: unknown) => {
      console.warn(`[HSE Cloud Read Error: ${source}]`, err);
      const now = Date.now();
      if (now - lastCloudReadErrorToastAtRef.current >= 12_000) {
        lastCloudReadErrorToastAtRef.current = now;
        pushToast(
          'تعذّر تحديث البيانات من السحابة — تأكد من الاتصال',
          'warning'
        );
      }
    },
    [pushToast]
  );

  useEffect(() => {
    return onQuotaStateChange((exhausted) => {
      setQuotaExceeded(exhausted);
      if (exhausted) {
        setQuotaBannerDismissed(false);
        setCloudSyncStatus('quota');
      }
    });
  }, []);

  const trackCloudWrite = useCallback(
    async (
      writePromise: Promise<FirestoreWriteResult>,
      notifyOnFailure = true
    ): Promise<FirestoreWriteResult> => {
      if (isWriteQuotaExhausted()) {
        setCloudSyncStatus('quota');
        return {
          ok: false,
          mode: 'offline',
          quotaExceeded: true,
          error: 'Firestore daily write quota exceeded',
        };
      }
      setCloudSyncStatus('syncing');
      try {
        const res = await writePromise;
        if (res.queuedOffline) {
          setCloudSyncStatus('offline');
          if (notifyOnFailure) {
            const isAr = stateRef.current.lang !== 'en';
            pushToast(
              isAr
                ? 'تم الحفظ محلياً في الطابور وسيُرفع تلقائياً إلى السحابة فور عودة الاتصال.'
                : 'Saved locally to offline queue and will sync automatically once reconnected.',
              'info'
            );
          }
        } else if (res.ok) {
          quotaToastShownRef.current = false;
          markCloudSynced();
        } else if (res.quotaExceeded) {
          setCloudSyncStatus('quota');
          if (notifyOnFailure && !quotaToastShownRef.current) {
            quotaToastShownRef.current = true;
            const isAr = stateRef.current.lang !== 'en';
            pushToast(
              isAr
                ? 'تم بلوغ الحد اليومي للكتابة في Firestore المجاني. تُحفظ التغييرات مؤقتاً محلياً حتى يتجدد الحد منتصف الليل (بتوقيت المحيط الهادئ) أو تتم الترقية.'
                : 'Firestore free daily write quota reached. Changes stay in local memory until quota resets at midnight Pacific or the plan is upgraded.',
              'warning'
            );
          }
        } else {
          setCloudSyncStatus('error');
          if (notifyOnFailure) {
            const isAr = stateRef.current.lang !== 'en';
            pushToast(
              isAr
                ? `تعذر الحفظ في Cloud Firestore حالياً: ${res.error || 'تحقق من الاتصال أو قواعد Firestore'}`
                : `Cloud Firestore write failed: ${res.error || 'Check network or Firestore rules'}`,
              'warning'
            );
          }
        }
        return res;
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        setCloudSyncStatus('error');
        if (notifyOnFailure) {
          const isAr = stateRef.current.lang !== 'en';
          pushToast(
            isAr
              ? `تعذر الحفظ في Cloud Firestore حالياً: ${errorMsg}`
              : `Cloud Firestore write failed: ${errorMsg}`,
            'warning'
          );
        }
        return { ok: false, mode: 'offline', error: errorMsg };
      }
    },
    [markCloudSynced, pushToast]
  );

  // Flush locally queued user-initiated offline writes one document at a time upon reconnect
  // (max 3 retries per item; non-retryable permission/validation errors are dropped immediately)
  useEffect(() => {
    let active = true;

    const runFlush = async () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const { ok, flushedCount } = await flushOfflineWriteQueueToFirestore();
      if (!active) return;
      if (ok && flushedCount > 0) {
        markCloudSynced();
        const isAr = stateRef.current.lang !== 'en';
        pushToast(
          isAr
            ? `تمت مزامنة (${flushedCount}) عملية معلّقة مع السحابة بنجاح.`
            : `Synced ${flushedCount} queued offline operation(s) to cloud.`,
          'success'
        );
      }
    };

    void runFlush();

    const handleOnline = () => {
      void runFlush();
    };
    window.addEventListener('online', handleOnline);
    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
    };
  }, [markCloudSynced, pushToast]);

  // Fast in-memory state updater (preserves untouched collection references & avoids full deep-clone stalls)
  const updateLocalState = useCallback(
    (updater: (prev: HseState) => HseState): HseState => {
      const prev = stateRef.current;
      const next = updater(prev);
      if (next === prev) return prev;
      const saved = persistIncrementalState(prev, next);
      stateRef.current = saved;
      setState(saved);
      return saved;
    },
    []
  );

  // One-time read on page load / login (ZERO onSnapshot listeners, ZERO setInterval, ZERO background writes)
  useEffect(() => {
    let isActive = true;

    // Purge any legacy localStorage operational keys so deleted cloud items never resurface
    purgeLegacyLocalOperationalCache();

    // Before login: validate Firestore connectivity and fetch registered user directory once
    if (!activeUserId) {
      const runPreLoginSync = async () => {
        setIsSyncingCloud(true);
        setCloudSyncStatus('syncing');
        try {
          void testFirestoreConnection();
          const res = await loadAuthUsersFromFirestore();
          if (!isActive) return;
          if (!res) {
            setCloudSyncStatus('offline');
            return;
          }
          if (res.quotaExceeded) {
            setCloudSyncStatus('quota');
            return;
          }
          if (res.users.length > 0 || res.deletedUserIds.length > 0) {
            setState((prev) => {
              const combinedDeleted = Array.from(
                new Set([
                  ...(prev.deletedUserIds || []),
                  ...(res.deletedUserIds || []),
                ])
              );
              const deletedSet = buildDeletedUserSet(combinedDeleted);
              const merged = mergeStates(prev, {
                ...prev,
                users: res.users.length > 0 ? res.users : prev.users,
                deletedUserIds: combinedDeleted,
              });
              const cleaned: HseState = {
                ...merged,
                deletedUserIds: combinedDeleted,
                users: merged.users.filter((u) => !isUserDeleted(u, deletedSet)),
              };
              const saved = persistState(cleaned, true);
              stateRef.current = saved;
              return saved;
            });
          }
          markCloudSynced();
        } catch {
          if (isActive) {
            setCloudSyncStatus(isWriteQuotaExhausted() ? 'quota' : 'offline');
          }
        } finally {
          if (isActive) {
            setIsSyncingCloud(false);
          }
        }
      };

      void runPreLoginSync();
      return () => {
        isActive = false;
      };
    }

    // Authenticated session: fetch ONLY the user directory & tombstones once on login
    // (operational collections hydrate once via the bounded real-time listeners below,
    // eliminating duplicate Firestore reads and preventing iPad UI freeze).
    const runInitialAuthenticatedSync = async () => {
      setIsSyncingCloud(true);
      setCloudSyncStatus('syncing');
      setDailyAttendancePromptOpen(false);
      try {
        void testFirestoreConnection();
        const res = await loadAuthUsersFromFirestore();
        if (!isActive) return;
        if (!res) {
          setCloudSyncStatus('offline');
          return;
        }
        if (res.quotaExceeded) {
          setCloudSyncStatus('quota');
          return;
        }
        if (res.users.length > 0 || res.deletedUserIds.length > 0) {
          setState((prev) => {
            const combinedDeleted = Array.from(
              new Set([
                ...(prev.deletedUserIds || []),
                ...(res.deletedUserIds || []),
              ])
            );
            const deletedSet = buildDeletedUserSet(combinedDeleted);
            const merged = mergeStates(prev, {
              ...prev,
              users: res.users.length > 0 ? res.users : prev.users,
              deletedUserIds: combinedDeleted,
            });
            const cleaned: HseState = {
              ...merged,
              deletedUserIds: combinedDeleted,
              users: merged.users.filter((u) => !isUserDeleted(u, deletedSet)),
            };
            const saved = persistState(cleaned, true);
            stateRef.current = saved;
            return saved;
          });
        }
        markCloudSynced();
      } catch {
        if (isActive) {
          setCloudSyncStatus(isWriteQuotaExhausted() ? 'quota' : 'error');
        }
      } finally {
        if (isActive) {
          setIsSyncingCloud(false);
        }
      }
    };

    void runInitialAuthenticatedSync();

    return () => {
      isActive = false;
    };
  }, [activeUserId, markCloudSynced]);

  // Lightweight open-only Active Works query (typically 0–5 tiny docs, 60s TTL cache)
  // Powers sidebar count badge, Dashboard banner, and Shift Handover integration.
  useEffect(() => {
    if (!activeUserId) {
      setOpenActiveWorks([]);
      return;
    }
    let cancelled = false;
    void loadOpenActiveWorksFromFirestore().then((res) => {
      if (!cancelled) {
        setOpenActiveWorks(res.records);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeUserId, activeRoute]);

  const activeUserRolesKey = (activeUser?.roles || []).join(',');

  // Real-time Cloud Firestore listeners for Medical Cases, Notifications, Tasks, and Shift Handovers.
  // Bounded with limit(), read-only inside snapshot callbacks, coalesced into batched state commits, and cleaned up on unmount.
  useEffect(() => {
    if (!activeUserId) {
      medicalSnapshotReadyRef.current = false;
      knownMedicalCaseIdsRef.current = new Set();
      notificationsSnapshotReadyRef.current = false;
      knownNotificationIdsRef.current = new Set();
      setLiveMedicalAlert(null);
      setAttendanceLoadedForUserId(null);
      setDailyAttendancePromptOpen(false);
      return;
    }

    let listenerActive = true;
    setAttendanceLoadedForUserId(null);
    medicalSnapshotReadyRef.current = false;
    knownMedicalCaseIdsRef.current = new Set(
      (stateRef.current.medicalCases || []).map((c) => c.id)
    );
    notificationsSnapshotReadyRef.current = false;
    knownNotificationIdsRef.current = new Set(
      (stateRef.current.notifications || []).map((n) => n.id)
    );
    loadedOperationalCollectionsRef.current.clear();
    setIsDailyAutoCompileReady(false);

    const markOperationalCollectionReady = (
      col:
        | 'medical'
        | 'handovers'
        | 'reports'
        | 'attendances'
        | 'dailyReports'
        | 'settings'
    ) => {
      loadedOperationalCollectionsRef.current.add(col);
      if (loadedOperationalCollectionsRef.current.size >= 6) {
        setIsDailyAutoCompileReady(true);
      }
    };

    initAudioUnlockListeners();

    const matchesViewerNotification = (
      n: HseNotification,
      viewer: UserAccount
    ): boolean => {
      const isPerformanceAlert =
        Boolean(n.performanceAlertId) ||
        n.targetRoute === 'employee_performance' ||
        n.id.startsWith('NTF-ALT');

      if (isPerformanceAlert) {
        if (canManagePerformanceAlerts(viewer)) return true;
        if (n.id.startsWith('NTF-ALT-ACK')) return false;
        const linkedAlert = n.performanceAlertId
          ? (stateRef.current.performanceAlerts || []).find(
              (a) => a.id === n.performanceAlertId
            )
          : undefined;
        return matchesEmployeeIdentifier(
          [
            n.targetUserId,
            ...(n.targetUserIds || []),
            linkedAlert?.targetUserId,
            linkedAlert?.targetLoginId,
          ],
          viewer
        );
      }

      const isMedicalNotification =
        n.targetRoute === 'medical_cases' ||
        Boolean(n.medicalCaseId) ||
        n.id.startsWith('NTF-MED');

      // Medical & first-aid case notifications are routed EXCLUSIVELY to Safety Manager only
      if (isMedicalNotification) {
        return isExclusiveSafetyManager(viewer);
      }

      // Individual task/patrol notifications are strictly scoped to the assigned user ID(s)
      // — never fall back to role-based or system-wide broadcast delivery.
      if (n.targetRoute === 'tasks') {
        const strictTaskTargets = [
          ...(Array.isArray(n.recipientIds) ? n.recipientIds : []),
          n.targetUserId,
          ...(Array.isArray(n.targetUserIds) ? n.targetUserIds : []),
        ].filter(Boolean);
        if (strictTaskTargets.length === 0) return false;
        return matchesEmployeeIdentifier(strictTaskTargets, viewer);
      }

      if (n.isGlobalEmergency === true) {
        return isExclusiveSafetyManager(viewer);
      }

      if (Array.isArray(n.recipientIds) && n.recipientIds.length > 0) {
        return matchesEmployeeIdentifier(n.recipientIds, viewer);
      }

      if (
        n.targetUserId ||
        (Array.isArray(n.targetUserIds) && n.targetUserIds.length > 0)
      ) {
        return matchesEmployeeIdentifier(
          [n.targetUserId, ...(n.targetUserIds || [])],
          viewer
        );
      }

      if (!n.targetRole) return true;

      // Safety Manager (3569) & Technical Support (0000) receive critical reports,
      // inspections, and leadership/supervisor notifications (medical alerts handled above)
      if (isSystemAdmin(viewer)) {
        if (
          Boolean(n.reportId) ||
          n.targetRole === 'manager' ||
          n.targetRole === 'supervisor' ||
          n.targetRoute === 'reports' ||
          n.targetRoute === 'reports_archive' ||
          n.targetRoute === 'inspections' ||
          n.targetRoute === 'final_reports' ||
          n.targetRoute === 'supervisor_review' ||
          n.targetRoute === 'oversight' ||
          n.targetRoute === 'supervisor_daily_report'
        ) {
          return true;
        }
      }

      const viewerRoles =
        viewer.roles && viewer.roles.length > 0 ? viewer.roles : [viewer.role];
      if (n.targetRole === 'manager') {
        return isSystemAdmin(viewer) || viewerRoles.some((r) => isManagerTier(r));
      }
      if (n.targetRole === 'supervisor') {
        return viewerRoles.some((r) => isSupervisorTier(r));
      }
      return viewerRoles.includes(n.targetRole);
    };

    const isReadForViewer = (n: HseNotification, viewerId: string): boolean => {
      if (n.read) return true;
      return Boolean(
        Array.isArray(n.readByUserIds) && n.readByUserIds.includes(viewerId)
      );
    };

    const isIsolatedSession = isIsolatedEmployeeRole(activeUser);

    const mergeRemoteWithPendingLocal = <
      T extends { id: string; updatedAt?: string; createdAt?: string; submittedAt?: string }
    >(
      collectionName: string,
      remoteList: T[],
      prevList: T[]
    ): T[] => {
      const pendingIds = getPendingLocalWriteDocIds(collectionName);
      if (pendingIds.size === 0 || prevList.length === 0) {
        return remoteList;
      }
      const byId = new Map<string, T>();
      for (const item of remoteList) {
        byId.set(item.id, item);
      }
      let modified = false;
      const getItemMs = (item: T): number => {
        const raw = item.updatedAt || item.submittedAt || item.createdAt || '';
        const ms = Date.parse(raw);
        return Number.isFinite(ms) ? ms : 0;
      };
      for (const localItem of prevList) {
        if (!pendingIds.has(localItem.id)) continue;
        const remoteItem = byId.get(localItem.id);
        if (!remoteItem || getItemMs(localItem) > getItemMs(remoteItem)) {
          byId.set(localItem.id, localItem);
          modified = true;
        }
      }
      if (!modified) return remoteList;
      return Array.from(byId.values()).sort(
        (a, b) => getItemMs(b) - getItemMs(a)
      );
    };

    // Coalesce rapid initial/burst Firestore snapshot callbacks into a single React commit
    // (eliminates 15+ back-to-back full-app re-renders on login/reload).
    let pendingStateUpdaters: Array<(prev: HseState) => HseState> = [];
    let flushTimer: ReturnType<typeof setTimeout> | null = null;
    let pendingCloudSynced = false;

    const flushQueuedSnapshots = () => {
      flushTimer = null;
      if (!listenerActive) {
        pendingStateUpdaters = [];
        pendingCloudSynced = false;
        return;
      }
      const batch = pendingStateUpdaters;
      const shouldMarkSynced = pendingCloudSynced;
      pendingStateUpdaters = [];
      pendingCloudSynced = false;
      if (batch.length > 0) {
        setState((prev) => {
          let next = prev;
          for (const fn of batch) {
            next = fn(next);
          }
          stateRef.current = next;
          return next;
        });
      }
      if (shouldMarkSynced) {
        markCloudSynced();
      }
    };

    const queueSnapshotState = (
      updater: (prev: HseState) => HseState,
      markSynced = true
    ) => {
      pendingStateUpdaters.push(updater);
      if (markSynced) pendingCloudSynced = true;
      if (flushTimer === null) {
        flushTimer = setTimeout(flushQueuedSnapshots, 45);
      }
    };

    const activeRecipientTokens = activeUser
      ? getUserNotificationQueryTokens(activeUser)
      : [activeUserId];

    // Keep continuous real-time onSnapshot ONLY for active notifications on startup.
    // All secondary/historical collections (medical_cases, admin_minutes, performance_alerts,
    // shift_handovers, supervisor_daily_reports, shift_attendances) are lazy-loaded on demand.
    const unsubNotifications = subscribeToNotifications(
      activeRecipientTokens,
      (remoteNotifs) => {
        const deletedIds = getDeletedNotificationIds();
        const filteredRemote = remoteNotifs.filter((n) => !deletedIds.has(n.id));
        const activeRemoteIds = new Set(filteredRemote.map((n) => n.id));

        if (!notificationsSnapshotReadyRef.current) {
          filteredRemote.forEach((n) => knownNotificationIdsRef.current.add(n.id));
          notificationsSnapshotReadyRef.current = true;
        } else {
          const currentViewer = stateRef.current.users.find(
            (u) => u.id === activeUserId
          );
          const newlyArrivedForViewer = filteredRemote.filter((n) => {
            if (knownNotificationIdsRef.current.has(n.id)) return false;
            if (!currentViewer) return false;
            if (isReadForViewer(n, currentViewer.id)) return false;
            return matchesViewerNotification(n, currentViewer);
          });
          filteredRemote.forEach((n) => knownNotificationIdsRef.current.add(n.id));

          if (newlyArrivedForViewer.length > 0) {
            const first = newlyArrivedForViewer[0];
            const isAttendanceNotif =
              first.type === 'attendance' || first.id.startsWith('NTF-CHK');
            const isPerformanceAlert =
              Boolean(first.performanceAlertId) ||
              first.targetRoute === 'employee_performance' ||
              first.id.startsWith('NTF-ALT');
            const isUrgent =
              !isAttendanceNotif &&
              !isPerformanceAlert &&
              (first.priority === 'urgent' ||
                first.targetRoute === 'medical_cases' ||
                Boolean(first.medicalCaseId) ||
                first.id.startsWith('NTF-MED'));
            playMedicalAlertChime(isUrgent ? 'emergency' : 'standard');
            const title =
              stateRef.current.lang === 'ar' ? first.titleAr : first.titleEn;
            const body =
              stateRef.current.lang === 'ar' ? first.bodyAr : first.bodyEn;
            pushToast(title, isUrgent ? 'warning' : 'info');
            void showDeviceNotification(title, body, first.id);
          }
        }

        queueSnapshotState((prev) => {
          const prevMap = new Map(prev.notifications.map((n) => [n.id, n]));
          const mergedMap = new Map<string, HseNotification>();
          for (const n of filteredRemote) {
            const prevItem = prevMap.get(n.id);
            const mergedReadBy = Array.from(
              new Set([
                ...(Array.isArray(n.readByUserIds) ? n.readByUserIds : []),
                ...(Array.isArray(prevItem?.readByUserIds)
                  ? prevItem!.readByUserIds
                  : []),
              ])
            );
            mergedMap.set(n.id, {
              ...n,
              read: Boolean(n.read || prevItem?.read),
              ...(mergedReadBy.length > 0 ? { readByUserIds: mergedReadBy } : {}),
            });
          }
          const mergedList = Array.from(mergedMap.values()).sort(
            (a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '')
          );
          return {
            ...prev,
            notifications: mergedList,
          };
        }, false);

        setOpenedUnreadNotifications((prev) =>
          prev.length === 0
            ? prev
            : prev.filter((n) => activeRemoteIds.has(n.id) && !deletedIds.has(n.id))
        );
      },
      (err) => {
        if (!listenerActive) return;
        notifyCloudReadFailure('notifications', err);
      }
    );

    if (isIsolatedSession) {
      queueSnapshotState(
        (prev) => ({
          ...prev,
          supervisorDailyReports: [],
        }),
        false
      );
      markOperationalCollectionReady('dailyReports');
    }

    // Targeted single-document getDoc (1 read) for today's shift attendance check-in prompt
    // instead of scanning or subscribing to the entire shift_attendances collection on startup.
    if (activeUser && canAutoCheckInUser(activeUser, isPreviewMode)) {
      const assignedShift = getEmployeeAssignedShift(activeUser);
      const shiftOperationalDate = getOperationalDateForShift(assignedShift);
      void loadSingleShiftAttendanceFromFirestore(
        shiftOperationalDate,
        assignedShift
      )
        .then((todayRec) => {
          if (!listenerActive) return;
          if (todayRec) {
            queueSnapshotState((prev) => {
              const existing = prev.shiftAttendances || [];
              const merged = mergeRemoteWithPendingLocal(
                'shift_attendances',
                [
                  todayRec,
                  ...existing.filter(
                    (r) =>
                      r.id !== todayRec.id &&
                      `${r.date}__${r.shift}` !==
                        `${todayRec.date}__${todayRec.shift}`
                  ),
                ],
                existing
              );
              return { ...prev, shiftAttendances: merged };
            }, false);
          }
          setAttendanceLoadedForUserId(activeUserId);
        })
        .catch(() => {
          if (!listenerActive) return;
          setAttendanceLoadedForUserId(activeUserId);
        });
    } else {
      setAttendanceLoadedForUserId(activeUserId);
    }

    void loadSystemSettingsFromFirestore().then((remoteSettings) => {
      if (!listenerActive) return;
      if (remoteSettings.hotelAreas || remoteSettings.floors) {
        queueSnapshotState(
          (prev) => ({
            ...prev,
            ...(remoteSettings.hotelAreas
              ? { hotelAreas: remoteSettings.hotelAreas }
              : {}),
            ...(remoteSettings.floors ? { floors: remoteSettings.floors } : {}),
          }),
          false
        );
      }
      if (remoteSettings.autoTaskConfig) {
        setAutoTaskConfig(remoteSettings.autoTaskConfig);
      }
      markOperationalCollectionReady('settings');
    });

    // One-time getDoc reads for static config (zero background listeners)
    void loadDropdownOptionsConfigFromFirestore().then((remoteDropdowns) => {
      if (!listenerActive) return;
      if (remoteDropdowns) {
        setDropdownOptionsConfig(remoteDropdowns);
      }
    });

    void loadDailyInspectionAxesFromFirestore().then((remoteAxes) => {
      if (!listenerActive) return;
      queueSnapshotState(
        (prev) => ({
          ...prev,
          dailyInspectionAxes: remoteAxes,
        }),
        false
      );
    });

    return () => {
      listenerActive = false;
      if (flushTimer !== null) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      pendingStateUpdaters = [];
      unsubNotifications();
    };
  }, [
    activeUserId,
    activeUser?.loginId,
    activeUser?.username,
    activeUser?.role,
    activeUserRolesKey,
    isPreviewMode,
    markCloudSynced,
    notifyCloudReadFailure,
    pushToast,
  ]);

  // Sync HTML dir/lang attributes with active language
  useEffect(() => {
    const isAr = state.lang !== 'en';
    document.documentElement.lang = isAr ? 'ar' : 'en';
    document.documentElement.dir = isAr ? 'rtl' : 'ltr';
  }, [state.lang]);

  // Keep in-memory Google session & token state synced with Firebase Auth listener
  useEffect(() => {
    return initGoogleAuthListener((session, hasToken) => {
      setGoogleSession(session);
      setHasActiveGmailToken(hasToken);
    });
  }, []);

  const handleTriggerCloudSync = useCallback(
    async (showNotification = true) => {
      if (isSyncingCloud) return;
      resetQuotaCircuitBreaker();
      quotaToastShownRef.current = false;
      setIsSyncingCloud(true);
      setCloudSyncStatus('syncing');
      let finalStatus: CloudSyncStatus = 'synced';
      try {
        invalidateCollectionReadCache();
        const res = await syncLocalWithRemote(
          stateRef.current,
          activeUserId || undefined
        );
        if (res.success) {
          const saved = persistState(res.state, true);
          stateRef.current = saved;
          setState(saved);
          finalStatus = 'synced';
          setLastSyncedTime(
            new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
          );
          if (showNotification) {
            pushToast(
              stateRef.current.lang === 'ar'
                ? 'تم تحديث البيانات من Cloud Firestore بنجاح.'
                : 'Refreshed latest records from Cloud Firestore.',
              'success'
            );
          }
        } else {
          finalStatus = res.quotaExceeded ? 'quota' : 'error';
          if (showNotification) {
            pushToast(
              stateRef.current.lang === 'ar'
                ? res.quotaExceeded
                  ? 'تم بلوغ الحد اليومي للكتابة في Firestore المجاني. يتجدد الحد تلقائياً منتصف الليل (بتوقيت المحيط الهادئ).'
                  : `تنبيه المزامنة: ${res.error || 'تعذر الاتصال بقاعدة البيانات السحابية'}`
                : res.quotaExceeded
                  ? 'Firestore free daily quota limit reached. Quota resets daily at midnight Pacific time.'
                  : `Sync notice: ${res.error || 'Failed to reach cloud database'}`,
              'warning'
            );
          }
        }
      } catch (err) {
        finalStatus = 'error';
        if (showNotification) {
          const errMsg = err instanceof Error ? err.message : String(err);
          pushToast(
            stateRef.current.lang === 'ar'
              ? `فشل الاتصال بالسحابة: ${errMsg}`
              : `Cloud sync error: ${errMsg}`,
            'warning'
          );
        }
      } finally {
        setCloudSyncStatus(finalStatus);
        setIsSyncingCloud(false);
      }
    },
    [isSyncingCloud, activeUserId, pushToast]
  );

  const getOrCreateDeviceId = (): string => {
    const key = 'pullman_hse_device_id_v1';
    try {
      const existing = window.localStorage.getItem(key);
      if (existing && existing.length >= 12) return existing;
      const bytes = new Uint8Array(12);
      if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
        crypto.getRandomValues(bytes);
      } else {
        for (let i = 0; i < bytes.length; i += 1) {
          bytes[i] = Math.floor(Math.random() * 256);
        }
      }
      const created = Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      window.localStorage.setItem(key, created);
      return created;
    } catch {
      return 'fallback-device-session';
    }
  };

  const handleLogin = async (
    rawIdentifier: string,
    rawSecret: string
  ): Promise<LoginAttemptResult> => {
    const identifier = normalizeCredentialInput(rawIdentifier).toLowerCase();
    const secret = normalizeCredentialInput(rawSecret);

    if (!identifier || !secret) {
      return {
        error:
          state.lang === 'ar'
            ? 'يرجى إدخال اسم المستخدم أو الرقم الوظيفي وكلمة المرور.'
            : 'Please enter your Username / Employee ID and Password / PIN.',
      };
    }

    // Check local cached directory first to avoid redundant client-side Firestore reads on every login;
    // PIN verification ALWAYS runs strictly on the server (/api/auth/verify-pin).
    const initialDeletedSet = buildDeletedUserSet(stateRef.current.deletedUserIds);
    let candidateUser: UserAccount | undefined = stateRef.current.users.find((u) => {
      if (isUserDeleted(u, initialDeletedSet)) return false;
      const candidates = [u.loginId, u.username, u.email]
        .map((field) => normalizeCredentialInput(field).toLowerCase())
        .filter(Boolean);
      return candidates.includes(identifier);
    });

    if (!candidateUser && cloudSyncStatus !== 'quota') {
      try {
        const remoteLookup = await findUserInFirestoreByIdentifier(identifier);
        if (remoteLookup.quotaExceeded) {
          setCloudSyncStatus('quota');
        } else {
          const fetchedUsers = remoteLookup.allUsers?.length
            ? remoteLookup.allUsers
            : remoteLookup.user
              ? [remoteLookup.user]
              : [];
          const fetchedDeleted = remoteLookup.deletedUserIds || [];

          if (fetchedUsers.length > 0 || fetchedDeleted.length > 0) {
            const combinedDeleted = Array.from(
              new Set([
                ...(stateRef.current.deletedUserIds || []),
                ...fetchedDeleted,
              ])
            );
            const deletedSet = buildDeletedUserSet(combinedDeleted);
            const merged = mergeStates(stateRef.current, {
              ...stateRef.current,
              users: fetchedUsers.length > 0 ? fetchedUsers : stateRef.current.users,
              deletedUserIds: combinedDeleted,
            });
            const cleaned: HseState = {
              ...merged,
              deletedUserIds: combinedDeleted,
              users: merged.users.filter((u) => !isUserDeleted(u, deletedSet)),
            };
            const saved = persistState(cleaned, true);
            stateRef.current = saved;
            setState(saved);
            markCloudSynced();
          }

          if (remoteLookup.user) {
            candidateUser = remoteLookup.user;
          }
        }
      } catch {
        // Offline / throttled fallback — server /api/auth/verify-pin remains authoritative
      }
    }

    const deviceId = getOrCreateDeviceId();

    // Strictly validate PIN on backend (/api/auth/verify-pin) — server fetches hash directly from database
    try {
      const authIdToken = await getFirebaseAuthIdToken().catch(() => null);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (authIdToken) {
        headers.Authorization = `Bearer ${authIdToken}`;
      }
      const res = await fetch('/api/auth/verify-pin', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          identifier,
          pin: secret,
          deviceId,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        verified?: boolean;
        valid?: boolean;
        locked?: boolean;
        serviceUnavailable?: boolean;
        quotaExceeded?: boolean;
        error?: string;
        lockoutUntil?: number;
        lockRemainingMs?: number;
        failedAttempts?: number;
        maxAttempts?: number;
        adminBypass?: boolean;
        docId?: string;
        loginId?: string;
        userSummary?: {
          id: string;
          loginId: string;
          name: string;
          nameAr?: string;
          nameEn?: string;
          username?: string;
          email?: string;
          role: UserRole;
          department?: string;
        };
      };

      if (data.quotaExceeded) {
        setCloudSyncStatus('quota');
      }

      if (res.status === 503 || data.serviceUnavailable) {
        return {
          error:
            data.quotaExceeded
              ? state.lang === 'ar'
                ? data.error ||
                  'تم بلوغ الحد اليومي المجاني لقراءات قاعدة البيانات (Firestore Quota). تتجدد الحصة تلقائياً منتصف الليل بتوقيت المحيط الهادئ أو بترقية خطة Firebase.'
                : 'Daily free Firestore read quota exceeded. Quota resets daily at midnight Pacific time or upon upgrading the Firebase plan.'
              : data.error ||
                (state.lang === 'ar'
                  ? 'تعذر الاتصال بقاعدة البيانات السحابية للتحقق من بيانات الدخول حالياً. يرجى المحاولة مرة أخرى.'
                  : 'Unable to reach cloud database for credential verification. Please try again shortly.'),
          locked: false,
          adminBypass: true,
        };
      }

      if (data.locked) {
        return {
          error:
            state.lang === 'ar'
              ? 'تم قفل تسجيل الدخول مؤقتاً لمدة 5 دقائق بسبب تكرار المحاولات الخاطئة.'
              : 'Login temporarily locked for 5 minutes due to multiple failed attempts.',
          locked: true,
          lockoutUntil:
            data.lockoutUntil ||
            Date.now() + (data.lockRemainingMs || 5 * 60 * 1000),
          failedAttempts: data.failedAttempts,
          maxAttempts: data.maxAttempts || 5,
          adminBypass: Boolean(data.adminBypass),
        };
      }

      const serverVerified = Boolean(res.ok && (data.verified ?? data.valid));

      if (serverVerified && !candidateUser) {
        if (data.docId) {
          candidateUser = stateRef.current.users.find(
            (u) => u.id === data.docId || u.loginId === data.loginId
          );
        }
        if (!candidateUser && data.userSummary) {
          candidateUser = {
            id: data.userSummary.id,
            loginId: data.userSummary.loginId,
            name: data.userSummary.name,
            nameAr: data.userSummary.nameAr,
            nameEn: data.userSummary.nameEn,
            username: data.userSummary.username || data.userSummary.loginId,
            email: data.userSummary.email || '',
            role: data.userSummary.role || 'officer',
            roles: [data.userSummary.role || 'officer'],
            department:
              data.userSummary.department || 'إدارة السلامة والصحة المهنية',
            pin: '',
            createdAt: new Date().toISOString(),
          };
        }
      }

      if (!serverVerified || !candidateUser) {
        return {
          error:
            state.lang === 'ar'
              ? 'بيانات الدخول غير صحيحة. يرجى التحقق من الرقم الوظيفي أو البريد وكلمة المرور.'
              : 'Invalid credentials. Please verify your Employee ID / Username / Email and Password / PIN.',
          locked: false,
          failedAttempts: data.failedAttempts,
          maxAttempts: data.maxAttempts || 5,
          adminBypass: Boolean(data.adminBypass),
        };
      }
    } catch {
      return {
        error:
          state.lang === 'ar'
            ? 'تعذر الاتصال بخادم التحقق الأمني. يرجى المحاولة مرة أخرى.'
            : 'Unable to reach security verification server. Please try again.',
      };
    }

    // Store active session strictly in localStorage (ZERO Firestore writes on login)
    setAttendanceLoadedForUserId(null);
    setDailyAttendancePromptOpen(false);
    setHandledAttendancePromptKeys({});
    saveActiveSessionUserId(candidateUser.id);
    saveActiveSessionUserProfile(candidateUser);
    setActiveUserId(candidateUser.id);
    setActiveRoute('dashboard');
    pushToast(
      state.lang === 'ar'
        ? `مرحباً بك، ${candidateUser.name}`
        : `Welcome, ${candidateUser.name}`,
      'success'
    );
    return { error: null };
  };

  const handleAdminUnlock = async (
    adminCode: string,
    adminPin: string
  ): Promise<AdminUnlockResult> => {
    const cleanCode = normalizeInput(adminCode).toLowerCase();
    const cleanPin = normalizeInput(adminPin);
    const deviceId = getOrCreateDeviceId();
    try {
      const authIdToken = await getFirebaseAuthIdToken().catch(() => null);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (authIdToken) {
        headers.Authorization = `Bearer ${authIdToken}`;
      }
      const res = await fetch('/api/auth/admin-unlock', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          adminId: cleanCode,
          pin: cleanPin,
          deviceId,
        }),
      });
      if (res.ok) {
        return { unlocked: true };
      }
      return {
        unlocked: false,
        error:
          state.lang === 'ar'
            ? 'بيانات التحقق غير صحيحة. يُشترط رقم ورمز PIN الصحيح لمدير السلامة (3569) أو الدعم الفني (0000).'
            : 'Invalid credentials. Valid Safety Manager (3569) or Support (0000) ID and PIN are required.',
      };
    } catch {
      return {
        unlocked: false,
        error:
          state.lang === 'ar'
            ? 'تعذر الاتصال بخادم التحقق لفك الحظر. يرجى المحاولة مجدداً.'
            : 'Unable to reach server to clear lockout. Please retry.',
      };
    }
  };

  const handleSignOut = () => {
    saveActiveSessionUserId(null);
    saveActiveSessionUserProfile(null);
    setActiveUserId(null);
    setPreviewRole(null);
    setQaTestMode('supervisor');
    setActiveRoute('dashboard');
    setMobileMenuOpen(false);
    setInspectedReportId(null);
    setPrintingReportId(null);
    setPrintingMedicalCase(null);
    setPrintingDailyReport(null);
    setNotificationsOpen(false);
    setLightboxPhoto(null);
    setPreselectedFloor(null);
    setPrefilledDirective(null);
    setEmailAccountOpen(false);
    setEmailAccountError(null);
    setEmailDraft(null);
    setEmailSendError(null);
    setWhatsappReport(null);
    setPrintingKpi(null);
    setPrintingEmployeeEval(null);
    setSharingKpi(null);
    setAttendanceConfirmBanner(null);
    setAttendanceLoadedForUserId(null);
    setDailyAttendancePromptOpen(false);
    setHandledAttendancePromptKeys({});
    setPerformanceAlertModalState({ open: false });
    void clearMemoryGoogleSession();
    setGoogleSession(null);
    setHasActiveGmailToken(false);
  };

  const handleForgotPasswordRequest = (rawIdentifier: string) => {
    const candidate = normalizeInput(rawIdentifier).toLowerCase();
    if (!candidate) return;
    const matched = state.users.find((u) => {
      const keys = [u.loginId, u.username, u.email]
        .map((v) => normalizeInput(v).toLowerCase())
        .filter(Boolean);
      return keys.includes(candidate);
    });
    if (!matched) return;

    const nowIso = new Date().toISOString();
    const pwdRecipients = buildTargetedRecipientIds(stateRef.current.users, [
      ...resolveSafetyManagerRecipientTokens(stateRef.current.users),
      SUPPORT_CORE_USER_ID,
      SUPPORT_BADGE_ID,
    ]);
    const pwdNotif: HseNotification = {
      id: `NTF-PWD-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      targetRole: 'manager',
      recipientIds: pwdRecipients,
      isGlobalEmergency: false,
      targetRoute: 'users',
      titleAr: `طلب استعادة كلمة مرور: ${matched.loginId}`,
      titleEn: `Password Reset Request: ${matched.loginId}`,
      bodyAr: `طلب الموظف (${matched.name} — رقم الدخول: ${matched.loginId}) استعادة كلمة المرور المفقودة. افتح إدارة الحسابات لإصدار رمز مؤقت جديد.`,
      bodyEn: `Employee (${matched.name} — Login ID: ${matched.loginId}) requested a password reset. Open Users Management to issue a temporary PIN.`,
      read: false,
      createdAt: nowIso,
    };

    const next = updateLocalState((prev) => ({
      ...prev,
      notifications: [pwdNotif, ...prev.notifications],
    }));
    void trackCloudWrite(
      saveNotificationsToFirestore([pwdNotif], next, matched.id),
      false
    );
  };

  const handleResetCache = () => {
    const refreshed = refreshCoreLoginAccess(stateRef.current);
    stateRef.current = refreshed;
    setState(refreshed);
    setActiveUserId(null);
    pushToast(
      refreshed.lang === 'ar'
        ? 'تم تحديث بيانات الدخول الأساسية بأمان مع الحفاظ على جميع التقارير والمهام.'
        : 'Login access refreshed safely while preserving all reports and tasks.',
      'success'
    );
  };

  const handleGoogleLogin = async (): Promise<string | null> => {
    setEmailConnecting(true);
    try {
      const { session } = await connectGoogleAccount(state.lang);
      setGoogleSession(session);
      setHasActiveGmailToken(Boolean(getMemoryAccessToken()));

      // Targeted READ-ONLY user lookup (avoids full-database scan on Google Login)
      const sessionEmail = session.email.toLowerCase().trim();
      let currentUsers = stateRef.current.users;
      let matched = currentUsers.find(
        (u) => normalizeInput(u.email).toLowerCase() === sessionEmail
      );
      try {
        const remoteLookup = await findUserInFirestoreByIdentifier(sessionEmail);
        if (remoteLookup.quotaExceeded) {
          setCloudSyncStatus('quota');
        } else {
          const fetchedUsers = remoteLookup.allUsers?.length
            ? remoteLookup.allUsers
            : remoteLookup.user
              ? [remoteLookup.user]
              : [];
          const fetchedDeleted = remoteLookup.deletedUserIds || [];
          if (fetchedUsers.length > 0 || fetchedDeleted.length > 0) {
            const combinedDeleted = Array.from(
              new Set([
                ...(stateRef.current.deletedUserIds || []),
                ...fetchedDeleted,
              ])
            );
            const deletedSet = buildDeletedUserSet(combinedDeleted);
            const merged = mergeStates(stateRef.current, {
              ...stateRef.current,
              users: fetchedUsers.length > 0 ? fetchedUsers : stateRef.current.users,
              deletedUserIds: combinedDeleted,
            });
            const cleaned: HseState = {
              ...merged,
              deletedUserIds: combinedDeleted,
              users: merged.users.filter((u) => !isUserDeleted(u, deletedSet)),
            };
            const saved = persistState(cleaned, true);
            stateRef.current = saved;
            setState(saved);
            currentUsers = saved.users;
          }
          if (remoteLookup.user) {
            matched = remoteLookup.user;
          } else {
            matched = currentUsers.find(
              (u) => normalizeInput(u.email).toLowerCase() === sessionEmail
            );
          }
        }
      } catch {
        // Fallback to local accounts if offline
      }

      if (!matched) {
        return state.lang === 'ar'
          ? `البريد (${session.email}) غير مرتبط بحساب موظف مسجل حالياً. يمكن لمدير السلامة إضافة حسابك وتعيين بريدك، أو يمكنك الدخول برقمك الوظيفي ثم ربط Google.`
          : `Google email (${session.email}) is not linked to an employee account. Contact Safety Manager or sign in with your ID to link it.`;
      }

      setAttendanceLoadedForUserId(null);
      setDailyAttendancePromptOpen(false);
      setHandledAttendancePromptKeys({});
      saveActiveSessionUserId(matched.id);
      saveActiveSessionUserProfile(matched);
      setActiveUserId(matched.id);
      setActiveRoute('dashboard');
      pushToast(
        state.lang === 'ar'
          ? `تم الدخول الموحد عبر Google بنجاح — مرحباً ${matched.name}`
          : `Signed in via Google — Welcome, ${matched.name}`,
        'success'
      );
      return null;
    } catch (err: unknown) {
      return err instanceof Error
        ? err.message
        : state.lang === 'ar'
          ? 'تعذر تسجيل الدخول عبر Google.'
          : 'Google sign-in failed.';
    } finally {
      setEmailConnecting(false);
    }
  };

  const handleConnectAndLinkGmail = async () => {
    if (!activeUser) return;
    setEmailAccountError(null);
    setEmailConnecting(true);
    try {
      const { session } = await connectGoogleAccount(state.lang);
      setGoogleSession(session);
      setHasActiveGmailToken(Boolean(getMemoryAccessToken()));

      const clash = stateRef.current.users.some((other) => {
        if (other.id === activeUser.id) return false;
        const takenIds = [other.loginId, other.username, other.email]
          .map((v) => normalizeInput(v).toLowerCase())
          .filter(Boolean);
        return takenIds.includes(session.email);
      });

      if (clash) {
        setEmailAccountError(
          state.lang === 'ar'
            ? `البريد (${session.email}) مرتبط بالفعل بموظف آخر في النظام.`
            : `Email (${session.email}) is already linked to another employee account.`
        );
        return;
      }

      const updatedUser: UserAccount = {
        ...activeUser,
        email: session.email,
        updatedAt: new Date().toISOString(),
      };
      const next = updateLocalState((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === activeUser.id ? updatedUser : u
        ),
      }));
      void trackCloudWrite(
        saveSingleUserToFirestore(updatedUser, next, activeUser.id)
      );

      pushToast(
        state.lang === 'ar'
          ? `تم ربط حسابك الشخصي بنجاح: ${session.email}`
          : `Personal Gmail linked successfully: ${session.email}`,
        'success'
      );
    } catch (err: unknown) {
      setEmailAccountError(
        err instanceof Error
          ? err.message
          : state.lang === 'ar'
            ? 'تعذر ربط حساب Gmail.'
            : 'Failed to link Gmail account.'
      );
    } finally {
      setEmailConnecting(false);
    }
  };

  const handleSavePersonalEmail = (rawEmail: string): string | null => {
    if (!activeUser) {
      return state.lang === 'ar'
        ? 'يرجى تسجيل الدخول أولاً.'
        : 'Please sign in first.';
    }

    const cleanEmail = normalizeInput(rawEmail).toLowerCase();

    if (cleanEmail && !isValidEmailAddress(cleanEmail)) {
      return state.lang === 'ar'
        ? 'صيغة البريد الإلكتروني غير صحيحة (مثال: name@gmail.com).'
        : 'Invalid email address format (e.g. name@gmail.com).';
    }

    if (cleanEmail) {
      const clash = state.users.some((other) => {
        if (other.id === activeUser.id) return false;
        const takenIds = [other.loginId, other.username, other.email]
          .map((v) => normalizeInput(v).toLowerCase())
          .filter(Boolean);
        return takenIds.includes(cleanEmail);
      });

      if (clash) {
        return state.lang === 'ar'
          ? `البريد (${cleanEmail}) مستخدم بالفعل لحساب موظف آخر.`
          : `Email (${cleanEmail}) is already used by another employee account.`;
      }
    }

    const updatedUser: UserAccount = {
      ...activeUser,
      email: cleanEmail,
      updatedAt: new Date().toISOString(),
    };
    const next = updateLocalState((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === activeUser.id ? updatedUser : u
      ),
    }));
    void trackCloudWrite(
      saveSingleUserToFirestore(updatedUser, next, activeUser.id)
    );

    pushToast(
      cleanEmail
        ? state.lang === 'ar'
          ? `تم حفظ البريد الشخصي (${cleanEmail}) بنجاح.`
          : `Personal email (${cleanEmail}) saved.`
        : state.lang === 'ar'
          ? 'تمت إزالة البريد الإلكتروني من الحساب.'
          : 'Personal email removed.',
      'success'
    );
    return null;
  };

  const handleConnectGmailForSend = async () => {
    setEmailSendError(null);
    setEmailConnecting(true);
    try {
      const { session } = await connectGoogleAccount(state.lang);
      setGoogleSession(session);
      setHasActiveGmailToken(Boolean(getMemoryAccessToken()));

      if (activeUser && !normalizeInput(activeUser.email)) {
        const clash = stateRef.current.users.some(
          (other) =>
            other.id !== activeUser.id &&
            normalizeInput(other.email).toLowerCase() === session.email
        );
        if (!clash) {
          const updatedUser: UserAccount = {
            ...activeUser,
            email: session.email,
            updatedAt: new Date().toISOString(),
          };
          const next = updateLocalState((prev) => ({
            ...prev,
            users: prev.users.map((u) =>
              u.id === activeUser.id ? updatedUser : u
            ),
          }));
          void trackCloudWrite(
            saveSingleUserToFirestore(updatedUser, next, activeUser.id),
            false
          );
        }
      }
    } catch (err: unknown) {
      setEmailSendError(
        err instanceof Error
          ? err.message
          : state.lang === 'ar'
            ? 'تعذر الاتصال بـ Gmail.'
            : 'Failed to connect Gmail.'
      );
    } finally {
      setEmailConnecting(false);
    }
  };

  const handleDisconnectGmail = async () => {
    await clearMemoryGoogleSession();
    setGoogleSession(null);
    setHasActiveGmailToken(false);
    pushToast(
      state.lang === 'ar'
        ? 'تم فصل جلسة Gmail بنجاح.'
        : 'Gmail session disconnected.',
      'info'
    );
  };

  const handleConfirmSendEmail = async (draft: EmailDraft) => {
    setEmailSendError(null);
    const token = getMemoryAccessToken();
    if (!token) {
      setHasActiveGmailToken(false);
      setEmailSendError(
        state.lang === 'ar'
          ? 'انتهت جلسة Gmail المؤقتة. يرجى الضغط على "الاتصال بـ Gmail" ثم المحاولة.'
          : 'Temporary Gmail session expired. Please click "Connect Gmail" and try again.'
      );
      return;
    }

    setEmailSending(true);
    try {
      const sent = await sendGmailMessage(token, draft, state.lang);
      setEmailDraft(null);
      pushToast(
        sent.recipientCount > 1
          ? state.lang === 'ar'
            ? `تم إرسال التعميم الجماعي عبر Gmail إلى ${sent.recipientCount} موظفين بنجاح.`
            : `Group broadcast sent via Gmail to ${sent.recipientCount} staff members.`
          : state.lang === 'ar'
            ? `تم إرسال البريد الإلكتروني عبر Gmail إلى ${draft.to}`
            : `Email sent via Gmail to ${draft.to}`,
        'success'
      );
    } catch (err: unknown) {
      if (err instanceof GmailAuthExpiredError) {
        setHasActiveGmailToken(false);
      }
      setEmailSendError(
        err instanceof Error
          ? err.message
          : state.lang === 'ar'
            ? 'تعذر إرسال الرسالة عبر Gmail.'
            : 'Failed to send email via Gmail.'
      );
    } finally {
      setEmailSending(false);
    }
  };

  const handleOpenComposeBlank = () => {
    setEmailAccountOpen(false);
    setEmailSendError(null);
    const managerEmail =
      operationalUsers.find((u) => u.role === 'manager' && u.email)?.email || '';
    setEmailDraft({
      to: isSystemAdmin(activeUser) ? '' : managerEmail,
      subject:
        state.lang === 'ar'
          ? 'رسالة سلامة مهنية — فندق بولمان زمزم مكة'
          : 'HSE Communication — Pullman Zamzam Makkah',
      bodyText:
        state.lang === 'ar'
          ? `السلام عليكم ورحمة الله،\n\nالمرسل: ${activeUser?.name || ''}\n\n`
          : `Dear Team,\n\nFrom: ${activeUser?.name || ''}\n\n`,
      contextLabel:
        state.lang === 'ar' ? 'رسالة بريد جديدة' : 'New HSE Email',
    });
  };

  const handleOpenEmailForReport = (report: HseReport) => {
    setInspectedReportId(null);
    setEmailSendError(null);
    const authorEmail =
      operationalUsers.find((u) => u.id === report.createdById)?.email || '';
    const managerEmail =
      operationalUsers.find((u) => u.role === 'manager' && u.email)?.email || '';
    const supervisorEmail =
      operationalUsers.find((u) => u.role === 'supervisor' && u.email)?.email || '';
    const defaultTo =
      isSystemAdmin(activeUser)
        ? supervisorEmail || authorEmail
        : managerEmail || supervisorEmail;

    setEmailDraft(buildReportEmailDraft(report, state.lang, defaultTo));
  };

  const handleOpenEmailForNotification = (notification: HseNotification) => {
    setEmailSendError(null);
    const targetUserEmail = notification.targetUserId
      ? operationalUsers.find((u) => u.id === notification.targetUserId)?.email || ''
      : notification.targetRole
        ? operationalUsers.find((u) => u.role === notification.targetRole && u.email)
            ?.email || ''
        : '';

    setEmailDraft({
      to: targetUserEmail,
      subject:
        state.lang === 'ar'
          ? `[إشعار HSE] ${notification.titleAr}`
          : `[HSE Alert] ${notification.titleEn}`,
      bodyText:
        state.lang === 'ar'
          ? `${notification.titleAr}\n\n${notification.bodyAr}\n\nفندق بولمان زمزم مكة — إدارة السلامة والصحة المهنية`
          : `${notification.titleEn}\n\n${notification.bodyEn}\n\nPullman Zamzam Makkah — HSE Department`,
      contextLabel: notification.id,
    });
  };

  const supervisorPendingSummary = useMemo(
    () =>
      getSupervisorPendingReviewSummary({
        reports: state.reports,
        tasks: state.tasks,
        dailyReports: state.supervisorDailyReports || [],
        users: state.users,
      }),
    [state.reports, state.tasks, state.supervisorDailyReports, state.users]
  );

  // Distinct RBAC Navigation per Role: Manager vs Supervisor vs Officer
  const routes: NavRouteItem[] = useMemo(() => {
    if (!activeUser) return [];

    const pendingDailyForSupervisorCount =
      supervisorPendingSummary.pendingDailyReportsCount;
    const pendingDailyForManagerCount = (
      state.supervisorDailyReports || []
    ).filter((d) => getDailyReportEffectiveStage(d) === 'pending_manager').length;

    const pendingSupervisor = supervisorPendingSummary.totalPendingCount;
    const awaitingManagerSealCount = countReportsAwaitingManagerApproval(
      state.reports
    );
    const pendingInvestigationsForManager = state.reports.filter(
      (r) =>
        isIncidentInvestigationReport(r) &&
        r.status !== 'approved' &&
        !r.managerApprovedAt
    ).length;
    const pendingDailyReportsCount = isSystemAdmin(activeUser)
      ? pendingDailyForManagerCount
      : pendingDailyForSupervisorCount;
    const currentRiyadhMonth = getCurrentRiyadhMonthKey();
    const medicalCasesCount = (state.medicalCases || []).filter((mc) =>
      matchesMedicalCaseMonthScope(mc, 'current_month', currentRiyadhMonth)
    ).length;
    const pendingMyHandoversCount = (state.shiftHandovers || []).filter((h) =>
      canConfirmHandoverReceipt(h, activeUser, state.shiftAttendances)
    ).length;

    const openFieldReportsCount = state.reports.filter((r) => {
      if (r.status === 'cancelled' || Boolean(r.cancelledAt)) return false;
      if (r.category === 'inspection' && !r.workflowTrack) return false;
      if (
        r.status === 'pending_supervisor' ||
        r.status === 'pending_manager' ||
        (r.status === 'approved_by_supervisor' && !r.managerApprovedAt)
      ) {
        return true;
      }
      return (
        r.actionStatus !== 'resolved' &&
        r.status !== 'approved' &&
        !r.managerApprovedAt
      );
    }).length;

    if (isSystemAdmin(activeUser)) {
      return [
        {
          id: 'dashboard',
          label: isSupportAccount(activeUser)
            ? state.lang === 'ar'
              ? 'لوحة قيادة الدعم الفني والنظام'
              : 'Technical Support Command Center'
            : t(state.lang, 'navManagerDashboard'),
        },
        { id: 'kpi', label: t(state.lang, 'navKpi') },
        {
          id: 'employee_performance',
          label:
            state.lang === 'ar'
              ? 'تقييم الأداء والمحاضر الإدارية'
              : 'Performance & Admin Minutes',
          badge: (state.adminMinutes || []).filter(
            (m) =>
              m.status !== 'cancelled' &&
              m.approvalStage === 'pending_manager'
          ).length,
        },
        {
          id: 'medical_cases',
          label: t(state.lang, 'navMedicalCases'),
          badge: medicalCasesCount,
        },
        {
          id: 'incident_investigation',
          label: 'تقرير التحقيق في الحادث',
          badge: pendingInvestigationsForManager,
        },
        {
          id: 'risk_assessment',
          label: 'تقييم المخاطر (HSE)',
        },
        {
          id: 'reports',
          label: 'البلاغات الميدانية',
        },
        {
          id: 'elevator_reports',
          label: 'بلاغات المصاعد والاحتجاز',
        },
        {
          id: 'reports_archive',
          label: 'التقارير وسجل المتابعة',
          badge: openFieldReportsCount,
        },
        {
          id: 'supervisor_daily_report',
          label: 'التقارير اليومية الموحدة',
          badge: pendingDailyReportsCount,
        },
        {
          id: 'final_reports',
          label: t(state.lang, 'navManagerFinalReports'),
          badge: awaitingManagerSealCount,
        },
        { id: 'oversight', label: t(state.lang, 'navOversight') },
        { id: 'shift_attendance', label: t(state.lang, 'navShiftAttendance') },
        {
          id: 'shift_handover',
          label: t(state.lang, 'navShiftHandover'),
          badge: pendingMyHandoversCount,
        },
        {
          id: 'active_works',
          label: 'الأعمال الجارية',
          badge: openActiveWorks.length,
        },
        { id: 'inspections', label: t(state.lang, 'navInspections') },
        { id: 'tasks', label: t(state.lang, 'navManagerTasks') },
        { id: 'floors', label: t(state.lang, 'navManagerFloors') },
        { id: 'users', label: t(state.lang, 'navUsers') },
      ];
    }

    if (hasSupervisorRole(activeUser)) {
      const incomingReportsCount = state.reports.filter(
        (r) =>
          (r.category !== 'inspection' || Boolean(r.workflowTrack)) &&
          isReportPendingSupervisorReview(r)
      ).length;
      return [
        { id: 'dashboard', label: t(state.lang, 'navDashboard') },
        { id: 'kpi', label: t(state.lang, 'navKpi') },
        {
          id: 'medical_cases',
          label: t(state.lang, 'navMedicalCases'),
          badge: medicalCasesCount,
        },
        {
          id: 'incident_investigation',
          label: 'تقرير التحقيق في الحادث',
        },
        {
          id: 'risk_assessment',
          label: 'تقييم المخاطر (HSE)',
        },
        {
          id: 'shift_attendance',
          label: t(state.lang, 'navShiftAttendance'),
        },
        {
          id: 'shift_handover',
          label: t(state.lang, 'navShiftHandover'),
          badge: pendingMyHandoversCount,
        },
        {
          id: 'active_works',
          label: 'الأعمال الجارية',
          badge: openActiveWorks.length,
        },
        {
          id: 'reports',
          label: 'البلاغات الميدانية',
        },
        {
          id: 'elevator_reports',
          label: 'بلاغات المصاعد والاحتجاز',
        },
        {
          id: 'reports_archive',
          label: 'التقارير وسجل المتابعة',
          badge: incomingReportsCount,
        },
        {
          id: 'admin_minutes',
          label: t(state.lang, 'navAdminMinutes'),
          badge: (state.adminMinutes || []).filter(
            (m) =>
              m.status !== 'cancelled' &&
              m.approvalStage === 'pending_supervisor'
          ).length,
        },
        {
          id: 'supervisor_daily_report',
          label: 'التقارير اليومية الموحدة',
          badge: pendingDailyForSupervisorCount,
        },
        {
          id: 'supervisor_review',
          label: t(state.lang, 'navSupervisorReview'),
          badge: pendingSupervisor,
        },
        { id: 'inspections', label: t(state.lang, 'navInspections') },
        { id: 'tasks', label: t(state.lang, 'navSupervisorTasks') },
        { id: 'floors', label: t(state.lang, 'navFloors') },
      ];
    }

    // Isolated Safety Officer / Safety Monitor Navigation (Personal Track ONLY):
    // Strictly hides all hotel-wide supervision, approvals, user management, KPI,
    // colleague shift rosters, and hotel-wide floors directory tabs.
    const officerReturnedCount = state.reports.filter(
      (r) =>
        !isIncidentInvestigationReport(r) &&
        matchesEmployeeIdentifier([r.createdById], activeUser) &&
        (r.status === 'open' || r.status === 'returned')
    ).length;
    const officerOpenTasksCount = state.tasks.filter((tk) =>
      isTaskOpenForUser(tk, activeUser, state.users)
    ).length;
    const officerMedicalCasesCount = (state.medicalCases || []).filter(
      (mc) =>
        matchesEmployeeIdentifier([mc.createdById], activeUser) &&
        matchesMedicalCaseMonthScope(mc, 'current_month', currentRiyadhMonth)
    ).length;

    return [
      {
        id: 'dashboard',
        label: state.lang === 'ar' ? 'أدائي ومهامي' : 'My Dashboard',
      },
      {
        id: 'tasks',
        label: t(state.lang, 'navTasks'),
        badge: officerOpenTasksCount,
      },
      { id: 'inspections', label: t(state.lang, 'navInspections') },
      {
        id: 'risk_assessment',
        label: 'تقييم المخاطر (HSE)',
      },
      {
        id: 'reports',
        label: state.lang === 'ar' ? 'البلاغات الميدانية' : 'Field Reports',
      },
      {
        id: 'elevator_reports',
        label:
          state.lang === 'ar'
            ? 'بلاغات المصاعد والاحتجاز'
            : 'Elevator & Entrapment',
      },
      {
        id: 'reports_archive',
        label:
          state.lang === 'ar' ? 'سجل تقاريري وجولاتي' : 'My Reports Archive',
        badge: officerReturnedCount,
      },
      {
        id: 'admin_minutes',
        label: t(state.lang, 'navAdminMinutes'),
        badge: (state.adminMinutes || []).filter(
          (m) =>
            m.status !== 'cancelled' &&
            m.approvalStage === 'pending_employee' &&
            matchesEmployeeIdentifier([m.employeeId, m.employeeLoginId], activeUser)
        ).length,
      },
      {
        id: 'medical_cases',
        label: t(state.lang, 'navMedicalCases'),
        badge: officerMedicalCasesCount,
      },
      {
        id: 'shift_attendance',
        label: t(state.lang, 'navShiftAttendance'),
      },
      {
        id: 'shift_handover',
        label: t(state.lang, 'navShiftHandover'),
        badge: pendingMyHandoversCount,
      },
      {
        id: 'active_works',
        label: 'الأعمال الجارية',
        badge: openActiveWorks.length,
      },
    ];
  }, [
    activeUser,
    state.lang,
    state.reports,
    state.tasks,
    state.medicalCases,
    state.performanceAlerts,
    state.adminMinutes,
    state.supervisorDailyReports,
    state.shiftHandovers,
    state.users,
    supervisorPendingSummary,
    openActiveWorks.length,
  ]);

  const isRouteAccessibleInNav =
    routes.some((r) => r.id === activeRoute) ||
    (activeRoute === 'admin_minutes' &&
      Boolean(activeUser) &&
      isSystemAdmin(activeUser) &&
      routes.some((r) => r.id === 'employee_performance'));

  const effectiveRoute: RouteId =
    activeUser &&
    canAccessRouteForUser(activeRoute, activeUser) &&
    isRouteAccessibleInNav
      ? activeRoute
      : 'dashboard';

  const activeUserRef = useRef<UserAccount | null>(activeUser);
  activeUserRef.current = activeUser;

  // Strict Frontend & URL Route Guard:
  // Runs ONLY on login/role-change and browser popstate/hashchange events (never on in-app clicks)
  // so clicking navigation items is instantaneous with zero revert loop, while direct unauthorized
  // URLs (/admin, /supervision, /users, /oversight, etc.) are strictly blocked and redirected.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const currentUser = activeUserRef.current;
    if (!currentUser) {
      // Reset stale hash when signed out so the next user on a shared device starts cleanly on /
      if (window.location.hash) {
        try {
          window.history.replaceState(null, '', window.location.pathname || '/');
        } catch {
          // Non-fatal in restricted iframe history
        }
      }
      return;
    }

    const enforceBrowserUrlGuard = () => {
      const userNow = activeUserRef.current;
      if (!userNow) return;
      const hashRoute = resolveRouteFromPathname(window.location.hash);
      const pathRoute = resolveRouteFromPathname(window.location.pathname);
      const requested = hashRoute || pathRoute;
      if (!requested) return;

      if (!canAccessRouteForUser(requested, userNow)) {
        setActiveRoute('dashboard');
        try {
          window.history.replaceState(null, '', '/');
        } catch {
          // Non-fatal in restricted iframe history
        }
        pushToast(
          stateRef.current.lang === 'ar'
            ? 'غير مصرح لك بالوصول إلى لوحة الإشراف أو الإدارة — تم تحويلك إلى صفحتك الشخصية.'
            : 'Unauthorized route for your role — redirected to your personal workspace.',
          'warning'
        );
      } else {
        setActiveRoute((prev) => (prev === requested ? prev : requested));
      }
    };

    enforceBrowserUrlGuard();
    window.addEventListener('popstate', enforceBrowserUrlGuard);
    window.addEventListener('hashchange', enforceBrowserUrlGuard);
    return () => {
      window.removeEventListener('popstate', enforceBrowserUrlGuard);
      window.removeEventListener('hashchange', enforceBrowserUrlGuard);
    };
  }, [activeUser?.id, activeUser?.role, pushToast]);

  // Keep URL hash cleanly aligned with the active authorized route and scroll to top on navigation
  useEffect(() => {
    if (!activeUser || typeof window === 'undefined') return;
    if (!canAccessRouteForUser(activeRoute, activeUser)) {
      setActiveRoute('dashboard');
      return;
    }
    const targetHash =
      effectiveRoute === 'dashboard'
        ? ''
        : `#${getPathnameForRoute(effectiveRoute)}`;
    const hasRoutePathname = Boolean(
      resolveRouteFromPathname(window.location.pathname)
    );
    const normalizedPath = hasRoutePathname ? '/' : window.location.pathname || '/';
    if (window.location.hash !== targetHash || hasRoutePathname) {
      try {
        window.history.replaceState(null, '', `${normalizedPath}${targetHash}`);
      } catch {
        // Non-fatal
      }
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [activeUser?.id, activeUser?.role, activeRoute, effectiveRoute]);

  // Silent automatic PWA updates:
  // Checks registration.update() on launch and visibilitychange/pageshow,
  // guards controllerchange so reload happens at most ONCE per update,
  // and defers reloading while the user is actively typing, editing an unsaved form,
  // or interacting with an open dialog/modal (zero banners or popups).
  const hasReloadedForSwUpdateRef = useRef(false);
  const pendingSilentSwReloadRef = useRef(false);
  const hasUnsavedFormActivityRef = useRef(false);
  const lastFormActivityAtRef = useRef(0);
  const lastSwUpdateCheckAtRef = useRef(0);
  const prevRouteForSwUpdateRef = useRef<RouteId>(effectiveRoute);

  const isUserActivelyEditingForSwReload = useCallback((): boolean => {
    if (typeof document === 'undefined') return false;
    const activeEl = document.activeElement as HTMLElement | null;
    if (activeEl) {
      const tag = activeEl.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT' || activeEl.isContentEditable) {
        return true;
      }
      if (tag === 'INPUT') {
        const inputType = ((activeEl as HTMLInputElement).type || 'text').toLowerCase();
        if (
          inputType !== 'button' &&
          inputType !== 'submit' &&
          inputType !== 'reset' &&
          inputType !== 'hidden'
        ) {
          return true;
        }
      }
    }
    if (document.querySelector('[role="dialog"], [aria-modal="true"]')) {
      return true;
    }
    if (hasUnsavedFormActivityRef.current) {
      return true;
    }
    if (
      lastFormActivityAtRef.current > 0 &&
      Date.now() - lastFormActivityAtRef.current < 15000
    ) {
      return true;
    }
    return false;
  }, []);

  const trySilentSwReloadOnce = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (hasReloadedForSwUpdateRef.current) return;

    const reloadGuardKey = '__pullman_pwa_sw_reloaded_at';
    try {
      const lastReloadAt = Number(sessionStorage.getItem(reloadGuardKey) || '0');
      if (lastReloadAt > 0 && Date.now() - lastReloadAt < 15000) {
        hasReloadedForSwUpdateRef.current = true;
        pendingSilentSwReloadRef.current = false;
        return;
      }
    } catch {
      // Ignore storage access errors in restricted webviews
    }

    if (isUserActivelyEditingForSwReload()) {
      pendingSilentSwReloadRef.current = true;
      return;
    }

    hasReloadedForSwUpdateRef.current = true;
    pendingSilentSwReloadRef.current = false;
    try {
      sessionStorage.setItem(reloadGuardKey, String(Date.now()));
    } catch {
      // Non-fatal
    }
    window.location.reload();
  }, [isUserActivelyEditingForSwReload]);

  useEffect(() => {
    if (
      !import.meta.env.PROD ||
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator)
    ) {
      return;
    }

    let hadControllerOnMount = Boolean(navigator.serviceWorker.controller);

    const isEditableFieldTarget = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
        return true;
      }
      if (tag === 'INPUT') {
        const inputEl = target as HTMLInputElement;
        const tpe = (inputEl.type || 'text').toLowerCase();
        // Ignore pure search boxes outside forms; protect all real form entry fields
        if (tpe === 'search' && !inputEl.closest('form')) return false;
        if (tpe === 'button' || tpe === 'submit' || tpe === 'reset' || tpe === 'hidden') {
          return false;
        }
        return true;
      }
      return false;
    };

    const handleFormInputActivity = (event: Event) => {
      if (isEditableFieldTarget(event.target)) {
        hasUnsavedFormActivityRef.current = true;
        lastFormActivityAtRef.current = Date.now();
      }
    };

    const handleFormSubmit = () => {
      // Form submitted: clear dirty flag but keep a 15s quiet window so async Firestore saves complete safely
      hasUnsavedFormActivityRef.current = false;
      lastFormActivityAtRef.current = Date.now();
    };

    const checkForSwUpdate = (force = false) => {
      const now = Date.now();
      if (!force && now - lastSwUpdateCheckAtRef.current < 15000) return;
      lastSwUpdateCheckAtRef.current = now;

      const inspectRegistration = (reg: ServiceWorkerRegistration | undefined) => {
        if (!reg) return;
        if (reg.waiting) {
          try {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          } catch {
            // Non-fatal
          }
        }
        reg.update().catch(() => {});
      };

      navigator.serviceWorker
        .getRegistration('/')
        .then((reg) => {
          if (reg) {
            inspectRegistration(reg);
            return;
          }
          return navigator.serviceWorker
            .getRegistration()
            .then((fallbackReg) => {
              if (fallbackReg) {
                inspectRegistration(fallbackReg);
              } else {
                navigator.serviceWorker.ready
                  .then((readyReg) => inspectRegistration(readyReg))
                  .catch(() => {});
              }
            });
        })
        .catch(() => {});
    };

    const handleControllerChange = () => {
      if (!hadControllerOnMount) {
        hadControllerOnMount = true;
        return;
      }
      trySilentSwReloadOnce();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      if (pendingSilentSwReloadRef.current && !isUserActivelyEditingForSwReload()) {
        trySilentSwReloadOnce();
        return;
      }
      checkForSwUpdate(false);
    };

    const handlePageShow = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      if (pendingSilentSwReloadRef.current && !isUserActivelyEditingForSwReload()) {
        trySilentSwReloadOnce();
        return;
      }
      checkForSwUpdate(false);
    };

    document.addEventListener('input', handleFormInputActivity, true);
    document.addEventListener('change', handleFormInputActivity, true);
    document.addEventListener('submit', handleFormSubmit, true);
    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pageshow', handlePageShow);

    // Check immediately on launch
    checkForSwUpdate(true);

    return () => {
      document.removeEventListener('input', handleFormInputActivity, true);
      document.removeEventListener('change', handleFormInputActivity, true);
      document.removeEventListener('submit', handleFormSubmit, true);
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [isUserActivelyEditingForSwReload, trySilentSwReloadOnce]);

  // If a silent SW reload was deferred while editing a form, safely execute it once the user navigates away
  useEffect(() => {
    if (prevRouteForSwUpdateRef.current === effectiveRoute) return;
    prevRouteForSwUpdateRef.current = effectiveRoute;
    hasUnsavedFormActivityRef.current = false;

    if (!import.meta.env.PROD || !pendingSilentSwReloadRef.current) return;
    const timer = window.setTimeout(() => {
      if (pendingSilentSwReloadRef.current && !isUserActivelyEditingForSwReload()) {
        trySilentSwReloadOnce();
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [effectiveRoute, isUserActivelyEditingForSwReload, trySilentSwReloadOnce]);

  const currentPageTitle =
    routes.find((r) => r.id === effectiveRoute)?.label ||
    (effectiveRoute === 'admin_minutes'
      ? t(state.lang, 'navAdminMinutes')
      : t(state.lang, 'navDashboard'));

  const isNotificationForUser = useCallback(
    (n: HseNotification, user: UserAccount): boolean => {
      const isPerformanceAlert =
        Boolean(n.performanceAlertId) ||
        n.targetRoute === 'employee_performance' ||
        n.id.startsWith('NTF-ALT');

      if (isPerformanceAlert) {
        // Strictly private: visible ONLY to targeted employee/supervisor and Safety Manager
        if (canManagePerformanceAlerts(user)) return true;
        if (n.id.startsWith('NTF-ALT-ACK')) return false;
        const linkedAlert = n.performanceAlertId
          ? (state.performanceAlerts || []).find(
              (a) => a.id === n.performanceAlertId
            )
          : undefined;
        return matchesEmployeeIdentifier(
          [
            n.targetUserId,
            ...(n.targetUserIds || []),
            linkedAlert?.targetUserId,
            linkedAlert?.targetLoginId,
          ],
          user
        );
      }

      const isMedicalNotification =
        n.targetRoute === 'medical_cases' ||
        Boolean(n.medicalCaseId) ||
        n.id.startsWith('NTF-MED');

      // Medical & first-aid case notifications are routed EXCLUSIVELY to Safety Manager only
      if (isMedicalNotification) {
        return isExclusiveSafetyManager(user);
      }

      // Individual task/patrol notifications are strictly scoped to the assigned user ID(s)
      // — never fall back to role-based or system-wide broadcast delivery.
      if (n.targetRoute === 'tasks') {
        const strictTaskTargets = [
          ...(Array.isArray(n.recipientIds) ? n.recipientIds : []),
          n.targetUserId,
          ...(Array.isArray(n.targetUserIds) ? n.targetUserIds : []),
        ].filter(Boolean);
        if (strictTaskTargets.length === 0) return false;
        return matchesEmployeeIdentifier(strictTaskTargets, user);
      }

      if (n.isGlobalEmergency === true) {
        return isExclusiveSafetyManager(user);
      }

      if (Array.isArray(n.recipientIds) && n.recipientIds.length > 0) {
        return matchesEmployeeIdentifier(n.recipientIds, user);
      }

      if (
        n.targetUserId ||
        (Array.isArray(n.targetUserIds) && n.targetUserIds.length > 0)
      ) {
        return matchesEmployeeIdentifier(
          [n.targetUserId, ...(n.targetUserIds || [])],
          user
        );
      }

      if (!n.targetRole) return true;

      if (isSystemAdmin(user)) {
        if (
          Boolean(n.reportId) ||
          n.targetRole === 'manager' ||
          n.targetRole === 'supervisor' ||
          n.targetRoute === 'reports' ||
          n.targetRoute === 'reports_archive' ||
          n.targetRoute === 'inspections' ||
          n.targetRoute === 'final_reports' ||
          n.targetRoute === 'supervisor_review' ||
          n.targetRoute === 'oversight' ||
          n.targetRoute === 'supervisor_daily_report'
        ) {
          return true;
        }
      }

      const userRoles =
        user.roles && user.roles.length > 0 ? user.roles : [user.role];
      if (n.targetRole === 'manager') {
        return isSystemAdmin(user) || userRoles.some((r) => isManagerTier(r));
      }
      if (n.targetRole === 'supervisor') {
        return userRoles.some((r) => isSupervisorTier(r));
      }
      return userRoles.includes(n.targetRole);
    },
    [state.performanceAlerts]
  );

  const isNotificationReadByCurrentUser = useCallback(
    (n: HseNotification, user: UserAccount | null): boolean => {
      if (n.read) return true;
      if (!user) return false;
      return Boolean(
        Array.isArray(n.readByUserIds) && n.readByUserIds.includes(user.id)
      );
    },
    []
  );

  const userNotifications = useMemo(() => {
    if (!activeUser) return [];
    return state.notifications.filter((n) =>
      isNotificationForUser(n, activeUser)
    );
  }, [activeUser, isNotificationForUser, state.notifications]);

  const unreadNotifications = useMemo(
    () =>
      userNotifications.filter(
        (n) => !isNotificationReadByCurrentUser(n, activeUser)
      ),
    [activeUser, isNotificationReadByCurrentUser, userNotifications]
  );

  const unreadCount = unreadNotifications.length;
  const hasEmergencyUnread = unreadNotifications.some(
    (n) =>
      n.type !== 'attendance' &&
      !n.id.startsWith('NTF-CHK') &&
      !(
        Boolean(n.performanceAlertId) ||
        n.targetRoute === 'employee_performance' ||
        n.id.startsWith('NTF-ALT')
      ) &&
      (n.targetRoute === 'medical_cases' ||
        Boolean(n.medicalCaseId) ||
        n.id.startsWith('NTF-MED'))
  );

  const isIsolatedEmployee = isIsolatedEmployeeRole(activeUser);

  const allVisibleReportsIncludingVoided = useMemo(() => {
    if (isIsolatedEmployee && activeUser) {
      return state.reports.filter(
        (r) =>
          !isIncidentInvestigationReport(r) &&
          matchesEmployeeIdentifier([r.createdById], activeUser)
      );
    }
    if (canAccessIncidentInvestigation(activeUser)) {
      return state.reports;
    }
    return state.reports.filter((r) => !isIncidentInvestigationReport(r));
  }, [activeUser, isIsolatedEmployee, state.reports]);

  // Voided records (`سجل ملغى`) appear ONLY in the Archive — never in active operational queues/dashboards
  const visibleReportsForUser = useMemo(() => {
    return allVisibleReportsIncludingVoided.filter(
      (r) => r.status !== 'cancelled' && !r.cancelledAt
    );
  }, [allVisibleReportsIncludingVoided]);

  const visibleTasksForUser = useMemo(() => {
    if (isIsolatedEmployee && activeUser) {
      return state.tasks.filter((tk) => isTaskAssignedToUser(tk, activeUser));
    }
    return state.tasks;
  }, [activeUser, isIsolatedEmployee, state.tasks]);

  const visibleAdminMinutesForUser = useMemo(() => {
    const allMinutes = state.adminMinutes || [];
    if (isIsolatedEmployee && activeUser) {
      return allMinutes.filter((m) =>
        matchesEmployeeIdentifier([m.employeeId, m.employeeLoginId], activeUser)
      );
    }
    return allMinutes;
  }, [activeUser, isIsolatedEmployee, state.adminMinutes]);

  const visiblePerformanceAlertsForUser = useMemo(() => {
    const allAlerts = state.performanceAlerts || [];
    if (isIsolatedEmployee && activeUser) {
      return allAlerts.filter((a) =>
        matchesEmployeeIdentifier([a.targetUserId, a.targetLoginId], activeUser)
      );
    }
    return allAlerts;
  }, [activeUser, isIsolatedEmployee, state.performanceAlerts]);

  const visibleMedicalCasesForUser = useMemo(() => {
    const allCases = state.medicalCases || [];
    if (isIsolatedEmployee && activeUser) {
      return allCases.filter((mc) =>
        matchesEmployeeIdentifier([mc.createdById], activeUser)
      );
    }
    return allCases;
  }, [activeUser, isIsolatedEmployee, state.medicalCases]);

  const awaitingManagerReports = useMemo(
    () => state.reports.filter((r) => isReportAwaitingManagerFinalSeal(r)),
    [state.reports]
  );

  const pendingSupervisorItemsCount = supervisorPendingSummary.totalPendingCount;

  const officerOpenTasksCount = useMemo(() => {
    if (
      !activeUser ||
      (activeUser.role !== 'officer' && activeUser.role !== 'safety_monitor')
    ) {
      return 0;
    }
    return state.tasks.filter((tk) =>
      isTaskOpenForUser(tk, activeUser, state.users)
    ).length;
  }, [activeUser, state.tasks, state.users]);

  const officerReturnedReportsCount = useMemo(() => {
    if (!activeUser || activeUser.role !== 'officer') return 0;
    return state.reports.filter(
      (r) => r.createdById === activeUser.id && r.status === 'open'
    ).length;
  }, [activeUser, state.reports]);

  const generateNextId = (
    prefix: string,
    items: Array<{ id: string }>,
    baseNum: number
  ): string => {
    let maxNum = baseNum;
    const re = new RegExp(`^${prefix}-(\\d+)`);
    for (const item of items) {
      const m = re.exec(item.id);
      if (m) {
        const parsed = Number.parseInt(m[1], 10);
        if (Number.isFinite(parsed) && parsed > maxNum) {
          maxNum = parsed;
        }
      }
    }
    const suffix = Math.random().toString(36).slice(2, 5).toUpperCase();
    return `${prefix}-${maxNum + 1}-${suffix}`;
  };

  const syncReportAndNotifications = async (
    report: HseReport,
    notifs: HseNotification[],
    fallbackState: HseState
  ): Promise<FirestoreWriteResult> => {
    const uid = activeUser?.id;
    const reportWriteResult = await trackCloudWrite(
      saveReportToFirestore(report, fallbackState, uid).then(({ result, report: savedRep }) => {
        // Replace inline base64 with lightweight permanent Storage URLs once uploaded
        const photosChanged =
          savedRep.photos.join('|') !== report.photos.join('|') ||
          savedRep.supervisorSignature !== report.supervisorSignature ||
          savedRep.managerSignature !== report.managerSignature;
        if (photosChanged) {
          updateLocalState((prev) => ({
            ...prev,
            reports: prev.reports.map((r) =>
              r.id === savedRep.id
                ? {
                    ...r,
                    photos: savedRep.photos,
                    supervisorSignature: savedRep.supervisorSignature,
                    managerSignature: savedRep.managerSignature,
                  }
                : r
            ),
          }));
        }
        return result;
      })
    );
    // Strictly send bell notifications ONLY after the report itself is committed to Firestore
    // so recipients never receive a notification whose target page opens empty.
    if (
      notifs.length > 0 &&
      reportWriteResult.ok &&
      !reportWriteResult.queuedOffline
    ) {
      void trackCloudWrite(
        saveNotificationsToFirestore(notifs, fallbackState, uid),
        false
      );
    }
    return reportWriteResult;
  };

  const syncTaskAndNotifications = async (
    task: HseTask,
    notifs: HseNotification[],
    fallbackState: HseState
  ): Promise<FirestoreWriteResult> => {
    const uid = activeUser?.id;
    const taskWriteResult = await trackCloudWrite(
      saveTaskToFirestore(task, fallbackState, uid).then(({ result, task: savedTk }) => {
        if (savedTk.photos.join('|') !== task.photos.join('|')) {
          updateLocalState((prev) => ({
            ...prev,
            tasks: prev.tasks.map((tk) =>
              tk.id === savedTk.id ? { ...tk, photos: savedTk.photos } : tk
            ),
          }));
        }
        return result;
      })
    );
    if (
      notifs.length > 0 &&
      taskWriteResult.ok &&
      !taskWriteResult.queuedOffline
    ) {
      void trackCloudWrite(
        saveNotificationsToFirestore(notifs, fallbackState, uid),
        false
      );
    }
    return taskWriteResult;
  };

  const syncReportPatchAndNotifications = async (
    reportId: string,
    patch: Partial<HseReport>,
    notifs: HseNotification[],
    fallbackState: HseState,
    appendLogEntry?: ReportUpdateLogEntry,
    clearFields?: string[]
  ): Promise<FirestoreWriteResult> => {
    const uid = activeUser?.id;
    const reportWriteResult = await trackCloudWrite(
      patchReportInFirestore(
        reportId,
        patch,
        appendLogEntry,
        clearFields && clearFields.length > 0 ? { clearFields } : undefined
      )
    );
    if (
      notifs.length > 0 &&
      reportWriteResult.ok &&
      !reportWriteResult.queuedOffline
    ) {
      void trackCloudWrite(
        saveNotificationsToFirestore(notifs, fallbackState, uid),
        false
      );
    }
    return reportWriteResult;
  };

  const syncTaskPatchAndNotifications = async (
    taskId: string,
    patch: Partial<HseTask>,
    notifs: HseNotification[],
    fallbackState: HseState,
    clearFields?: string[]
  ): Promise<FirestoreWriteResult> => {
    const uid = activeUser?.id;
    const taskWriteResult = await trackCloudWrite(
      patchTaskInFirestore(
        taskId,
        patch,
        clearFields && clearFields.length > 0 ? { clearFields } : undefined
      )
    );
    if (
      notifs.length > 0 &&
      taskWriteResult.ok &&
      !taskWriteResult.queuedOffline
    ) {
      void trackCloudWrite(
        saveNotificationsToFirestore(notifs, fallbackState, uid),
        false
      );
    }
    return taskWriteResult;
  };

  const submissionGuardRef = useRef<
    Map<string, { at: number; promise: Promise<unknown> }>
  >(new Map());

  const runDeduplicatedSubmission = <T,>(
    fingerprint: string,
    work: () => Promise<T>,
    windowMs = 15_000
  ): Promise<T> => {
    const now = Date.now();
    const map = submissionGuardRef.current;
    for (const [key, entry] of map.entries()) {
      if (now - entry.at > 60_000) {
        map.delete(key);
      }
    }
    const existing = map.get(fingerprint);
    if (existing && now - existing.at < windowMs) {
      return existing.promise as Promise<T>;
    }
    const promise = work().catch((err) => {
      if (map.get(fingerprint)?.promise === promise) {
        map.delete(fingerprint);
      }
      throw err;
    });
    map.set(fingerprint, { at: now, promise });
    return promise;
  };

  // Operational handlers
  const handleSubmitInspection = async (
    payload: {
      inspectionTemplate?: string;
      title: string;
      floor: string;
      locationZone: string;
      area: string;
      notes: string;
      immediateAction?: string;
      responsibleDept?: string;
      photos: string[];
      severity?: SeverityLevel;
    } & Partial<UnifiedWorkflowPayload>
  ) => {
    if (!activeUser) return;
    const fingerprint = [
      'inspection',
      activeUser.id,
      payload.inspectionTemplate || '',
      String(payload.title || '').trim(),
      payload.floor,
      payload.locationZone,
      payload.area,
      payload.immediateAction || '',
      payload.responsibleDept || '',
      String((payload.notes || '').length),
    ].join('|');
    return runDeduplicatedSubmission(fingerprint, async () => {
    const nowIso = new Date().toISOString();
    const newId = await allocateSequentialReferenceId(
      'INSP',
      stateRef.current.reports.map((r) => r.id)
    );

    const hasUnifiedWorkflow = Boolean(
      payload.workflowTrack && payload.executingParty && payload.actionStatus
    );

    const approvalTrack = classifyReportApprovalTrack({
      category: 'inspection',
      inspectionTemplate: payload.inspectionTemplate,
      title: payload.title,
      notes: payload.notes,
      area: payload.area,
      severity: payload.severity || 'medium',
      workflowTrack: payload.workflowTrack,
    });
    const baseStage = resolveSubmissionApprovalStage(activeUser, isPreviewMode);
    const isSupervisorDirectRoutine =
      baseStage === 'pending_manager' && approvalTrack === 'routine';
    const approvalStage: WorkflowStatus = isSupervisorDirectRoutine
      ? 'approved'
      : baseStage;
    const isManagerDirectApproved = baseStage === 'approved';
    const issuerNameAr =
      getLocalizedUserName(activeUser, 'ar') || activeUser.name;
    const issuerRoleAr = isSupportAccount(activeUser)
      ? 'الدعم الفني'
      : getRoleLabel('ar', activeUser.role);
    const officialManagerLabel = `${issuerNameAr} — مدير السلامة`;

    const baseInspection: HseReport = {
      id: newId,
      category: 'inspection',
      approvalTrack,
      ...(payload.inspectionTemplate
        ? { inspectionTemplate: payload.inspectionTemplate }
        : {}),
      title:
        String(payload.title || 'جولة تفتيش ميدانية').trim().slice(0, 290) ||
        'جولة تفتيش ميدانية',
      floor: payload.floor,
      locationZone: payload.locationZone,
      area: payload.area,
      severity: payload.severity || 'medium',
      status: approvalStage,
      notes: payload.notes,
      ...(payload.immediateAction
        ? { immediateAction: payload.immediateAction }
        : {}),
      ...(payload.responsibleDept
        ? { responsibleDept: payload.responsibleDept }
        : {}),
      photos: payload.photos,
      createdById: activeUser.id,
      createdByLoginId: activeUser.loginId,
      createdByName: activeUser.name,
      createdAt: nowIso,
      updatedAt: nowIso,
      supervisorNotes: isSupervisorDirectRoutine
        ? `اعتماد مباشر (بلاغ روتيني دون تصعيد) — المُعد والمشرف: ${issuerNameAr} (#${activeUser.loginId}).`
        : approvalStage === 'pending_manager'
          ? 'تم إعداد ومراجعة جولة التفتيش الطارئة من المشرف ورفعها للاعتماد والختم النهائي لمدير السلامة.'
          : '',
      ...(isSupervisorDirectRoutine || approvalStage === 'pending_manager'
        ? {
            reviewedById: activeUser.id,
            reviewedByLoginId: activeUser.loginId,
          }
        : {}),
      reviewedByName:
        isSupervisorDirectRoutine || approvalStage === 'pending_manager'
          ? activeUser.name
          : '',
      reviewedAt:
        isSupervisorDirectRoutine || approvalStage === 'pending_manager'
          ? nowIso
          : '',
      ...(approvalStage === 'approved' ? { approvedAt: nowIso } : {}),
      managerNotified:
        approvalStage === 'pending_manager' || isManagerDirectApproved,
      managerNotifiedAt:
        approvalStage === 'pending_manager' || isManagerDirectApproved
          ? nowIso
          : '',
      ...(isSupervisorDirectRoutine || approvalStage === 'pending_manager'
        ? {
            supervisorStamp: buildOfficialStamp(
              activeUser,
              'supervisor',
              nowIso
            ),
          }
        : {}),
      ...(isSupervisorDirectRoutine ? { locked: true } : {}),
      ...(isManagerDirectApproved
        ? {
            managerNotes:
              'تم إعداد واعتماد جولة التفتيش نهائياً ومباشرة من مدير السلامة.',
            managerApprovedBy: officialManagerLabel,
            managerApprovedAt: nowIso,
            managerStamp: buildOfficialStamp(activeUser, 'executive', nowIso),
            locked: true,
          }
        : {}),
      deliveryChannel: payload.deliveryChannel || 'not_sent',
      preparerStamp: buildOfficialStamp(activeUser, 'preparer', nowIso),
      updateHistory: [
        {
          id: `LOG-${Date.now()}-SUB`,
          action: isManagerDirectApproved
            ? 'رفع واعتماد نهائي مباشر لجولة التفتيش من مدير السلامة'
            : isSupervisorDirectRoutine
              ? `اعتماد مباشر (جولة روتينية دون تصعيد) — المشرف: ${issuerNameAr} (#${activeUser.loginId})`
              : approvalStage === 'pending_manager'
                ? 'رفع جولة التفتيش الطارئة من المشرف — بانتظار ختم مدير السلامة'
                : 'رفع جولة التفتيش — بانتظار مراجعة المشرف',
          actorId: activeUser.id,
          actorName: issuerNameAr,
          actorRoleAr: issuerRoleAr,
          timestamp: nowIso,
          riyadhTimestamp: formatMakkahTimestamp(nowIso, true),
        },
      ],
    };

    let newInspection: HseReport = baseInspection;

    const buildInspectionNotifs = (
      titleAr: string,
      titleEn: string,
      bodyAr: string,
      bodyEn: string
    ): HseNotification[] => {
      if (approvalStage === 'approved') return [];
      const isPendingManager = approvalStage === 'pending_manager';
      const recipients = buildTargetedRecipientIds(
        stateRef.current.users,
        isPendingManager
          ? [
              activeUser,
              ...resolveManagementApprovalRecipientTokens(
                stateRef.current.users
              ),
            ]
          : [
              activeUser,
              ...resolveActiveShiftSupervisors(
                stateRef.current.users,
                stateRef.current.shiftAttendances
              ),
              ...(approvalTrack === 'emergency_entrapment'
                ? resolveSafetyManagerRecipientTokens(stateRef.current.users)
                : []),
            ]
      );
      return [
        {
          id: `NTF-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          targetRole: isPendingManager ? 'manager' : 'supervisor',
          recipientIds: recipients,
          isGlobalEmergency: false,
          targetRoute: isPendingManager ? 'final_reports' : 'supervisor_review',
          reportId: newInspection.id,
          titleAr,
          titleEn,
          bodyAr,
          bodyEn,
          read: false,
          createdAt: nowIso,
        },
      ];
    };

    if (
      hasUnifiedWorkflow &&
      payload.workflowTrack &&
      payload.executingParty &&
      payload.actionStatus &&
      payload.reportReceiver
    ) {
      const finalDispatchMessage = buildAutomatedBilingualDispatchMessage({
        sourceSection: 'inspections',
        referenceId: newId,
        workflowTrack: payload.workflowTrack,
        fireComponent: payload.fireComponent,
        fireComponentOther: payload.fireComponentOther,
        reportReceiver: payload.reportReceiver,
        executingParty: payload.executingParty,
        actionStatus: payload.actionStatus,
        floor: payload.floor,
        locationZone: payload.locationZone,
        area: payload.area,
        issuerName: issuerNameAr,
        issuerRoleAr,
        timestampIso: nowIso,
      });

      newInspection = {
        ...baseInspection,
        workflowTrack: payload.workflowTrack,
        ...(payload.fireComponent
          ? { fireComponent: payload.fireComponent }
          : {}),
        ...(payload.fireComponentOther
          ? { fireComponentOther: payload.fireComponentOther }
          : {}),
        reportReceiver: payload.reportReceiver,
        executingParty: payload.executingParty,
        actionStatus: payload.actionStatus,
        automatedDispatchMessage: finalDispatchMessage,
        automatedDispatchSentAt: nowIso,
      };

      const executorAr = getExecutingPartyLabel(payload.executingParty, 'ar');
      const executorEn = getExecutingPartyLabel(payload.executingParty, 'en');
      const statusAr = getActionStatusLabel(payload.actionStatus, 'ar');
      const statusEn = getActionStatusLabel(payload.actionStatus, 'en');

      const notifs = buildInspectionNotifs(
        approvalStage === 'pending_manager'
          ? `بلاغ وصيانة بانتظار اعتماد المدير (${executorAr}): ${newInspection.id}`
          : `بلاغ وصيانة نظام الحريق (${executorAr}): ${newInspection.id}`,
        approvalStage === 'pending_manager'
          ? `Fault & Maintenance Awaiting Manager Approval (${executorEn}): ${newInspection.id}`
          : `Fault & Maintenance Report (${executorEn}): ${newInspection.id}`,
        approvalStage === 'pending_manager'
          ? `رفع المشرف ${activeUser.name} بلاغاً (${newInspection.title} — طابق ${newInspection.floor}) إلى (${executorAr}) بانتظار اعتماد مدير السلامة.`
          : `رفع ${activeUser.name} بلاغاً عبر المسار الموحد (${newInspection.title} — طابق ${newInspection.floor}) إلى (${executorAr}) بحالة (${statusAr}) بانتظار مراجعة المشرف.`,
        approvalStage === 'pending_manager'
          ? `Supervisor ${activeUser.name} submitted (${newInspection.title} — Floor ${newInspection.floor}) to (${executorEn}) awaiting Manager approval.`
          : `${activeUser.name} submitted a unified fault/maintenance report (${newInspection.title} — Floor ${newInspection.floor}) to (${executorEn}) — (${statusEn}) awaiting Supervisor review.`
      );

      const next = updateLocalState((prev) => ({
        ...prev,
        reports: [newInspection, ...prev.reports],
        notifications: [...notifs, ...prev.notifications],
      }));
      const writeRes = await syncReportAndNotifications(
        newInspection,
        notifs,
        next
      );

      setPreselectedFloor(null);
      setDispatchedReport(newInspection);
      if (writeRes.ok && !writeRes.queuedOffline) {
        pushToast(
          approvalStage === 'approved'
            ? `تم حفظ واعتماد البلاغ (${newInspection.id}) نهائياً بنجاح.`
            : approvalStage === 'pending_manager'
              ? `تم حفظ البلاغ (${newInspection.id}) ورفعه مباشرة لمدير السلامة للاعتماد النهائي.`
              : state.lang === 'ar'
                ? `تم حفظ البلاغ وتوجيهه إلى (${executorAr}) ورفعه لمراجعة المشرف.`
                : `Report saved, routed to (${executorEn}), and submitted for Supervisor review.`,
          'success'
        );
      }
      return;
    }

    // Tab 1: Pure Field Inspection (NO Fire/Maintenance workflow or dispatch fields)
    const pureNotifs = buildInspectionNotifs(
      approvalStage === 'pending_manager'
        ? `جولة تفتيش بانتظار اعتماد مدير السلامة: ${newInspection.id}`
        : `جولة تفتيش ميدانية جديدة: ${newInspection.id}`,
      approvalStage === 'pending_manager'
        ? `Field Inspection Awaiting Manager Approval: ${newInspection.id}`
        : `New Field Inspection: ${newInspection.id}`,
      approvalStage === 'pending_manager'
        ? `رفع المشرف ${activeUser.name} جولة التفتيش (${newInspection.title} — طابق ${newInspection.floor}) للاعتماد والختم النهائي.`
        : `رفع ${activeUser.name} نموذج تفتيش ميداني (${newInspection.title} — طابق ${newInspection.floor}) لمراجعة المشرف.`,
      approvalStage === 'pending_manager'
        ? `Supervisor ${activeUser.name} submitted field inspection (${newInspection.title} — Floor ${newInspection.floor}) for final Manager approval.`
        : `${activeUser.name} submitted field inspection (${newInspection.title} — Floor ${newInspection.floor}) for Supervisor review.`
    );

    const next = updateLocalState((prev) => ({
      ...prev,
      reports: [newInspection, ...prev.reports],
      notifications: [...pureNotifs, ...prev.notifications],
    }));
    const pureWriteRes = await syncReportAndNotifications(
      newInspection,
      pureNotifs,
      next
    );

    setPreselectedFloor(null);
    if (pureWriteRes.ok && !pureWriteRes.queuedOffline) {
      pushToast(
        approvalStage === 'approved'
          ? state.lang === 'ar'
            ? `تم حفظ واعتماد جولة التفتيش (${newInspection.id}) نهائياً بنجاح.`
            : `Field inspection (${newInspection.id}) auto-approved and saved.`
          : approvalStage === 'pending_manager'
            ? state.lang === 'ar'
              ? `تم حفظ جولة التفتيش (${newInspection.id}) ورفعها مباشرة لاعتماد مدير السلامة.`
              : `Field inspection (${newInspection.id}) saved and submitted for Safety Manager approval.`
            : state.lang === 'ar'
              ? `تم حفظ جولة التفتيش الميدانية (${newInspection.id}) ورفعها لمراجعة المشرف.`
              : `Field inspection (${newInspection.id}) saved and submitted for Supervisor review.`,
        'success'
      );
    }
    });
  };

  const handleSubmitReport = async (
    payload: {
      category: ReportCategory;
      floor: string;
      locationZone: string;
      area: string;
      severity: SeverityLevel;
      title: string;
      notes: string;
      photos: string[];
    } & Partial<UnifiedWorkflowPayload>
  ) => {
    if (!activeUser) return;
    const fingerprint = [
      'report',
      activeUser.id,
      payload.category,
      String(payload.title || '').trim(),
      payload.floor,
      payload.locationZone,
      payload.area,
      payload.actionStatus || '',
      payload.executingParty || '',
      String((payload.photos || []).length),
    ].join('|');
    return runDeduplicatedSubmission(fingerprint, async () => {
    const nowIso = new Date().toISOString();
    const refPrefix =
      payload.category === 'report'
        ? 'RPT'
        : payload.category === 'inspection'
          ? 'INSP'
          : 'INC';
    const newId = await allocateSequentialReferenceId(
      refPrefix,
      stateRef.current.reports.map((r) => r.id)
    );
    const issuerNameAr =
      getLocalizedUserName(activeUser, 'ar') || activeUser.name;
    const issuerRoleAr = isSupportAccount(activeUser)
      ? 'الدعم الفني'
      : getRoleLabel('ar', activeUser.role);
    const officialManagerLabel = `${issuerNameAr} — مدير السلامة`;

    const approvalTrack = classifyReportApprovalTrack({
      category: payload.category,
      title: payload.title,
      notes: payload.notes,
      area: payload.area,
      severity: payload.severity,
      riskLevel: payload.severity,
      workflowTrack: payload.workflowTrack,
    });
    const baseStage = resolveSubmissionApprovalStage(activeUser, isPreviewMode);
    const isSupervisorDirectRoutine =
      baseStage === 'pending_manager' && approvalTrack === 'routine';
    const approvalStage: WorkflowStatus = isSupervisorDirectRoutine
      ? 'approved'
      : baseStage;
    const isManagerDirectApproved = baseStage === 'approved';

    const resolvedMeta = resolveReportCardMetadata(payload);
    const hasUnifiedReportDispatch = Boolean(
      payload.workflowTrack &&
        payload.executingParty &&
        payload.actionStatus
    );

    const finalDispatchMessage = hasUnifiedReportDispatch
      ? payload.automatedDispatchMessage ||
        buildAutomatedBilingualDispatchMessage({
          sourceSection: 'reports',
          referenceId: newId,
          workflowTrack: payload.workflowTrack!,
          fireComponent: payload.fireComponent,
          fireComponentOther: payload.fireComponentOther,
          reportReceiver: payload.reportReceiver || 'safety',
          executingParty: payload.executingParty!,
          actionStatus: payload.actionStatus!,
          floor: payload.floor,
          locationZone: payload.locationZone,
          area: payload.area,
          issuerName: issuerNameAr,
          issuerRoleAr,
          timestampIso: nowIso,
          customTrackLabelAr: resolvedMeta.reportTrackDisplayAr,
          customExecutorLabelAr: resolvedMeta.responsibleDeptAr,
          customSubCategoryAr:
            resolvedMeta.fireComponentDisplayAr || resolvedMeta.subCategoryAr,
        })
      : undefined;

    const isResolvedOnSubmit = payload.actionStatus === 'resolved';

    const newReport: HseReport = {
      id: newId,
      category: payload.category,
      approvalTrack,
      title:
        String(payload.title || 'بلاغ سلامة ميداني').trim().slice(0, 290) ||
        'بلاغ سلامة ميداني',
      floor: payload.floor,
      locationZone: payload.locationZone,
      area: payload.area,
      severity: payload.severity,
      riskLevel: payload.severity,
      status: approvalStage,
      notes: payload.notes,
      photos: payload.photos,
      createdById: activeUser.id,
      createdByLoginId: activeUser.loginId,
      createdByName: activeUser.name,
      createdAt: nowIso,
      updatedAt: nowIso,
      supervisorNotes: isSupervisorDirectRoutine
        ? `اعتماد مباشر (بلاغ روتيني دون تصعيد) — المشرف: ${issuerNameAr} (#${activeUser.loginId}).`
        : approvalStage === 'pending_manager'
          ? 'تم إعداد ومراجعة بلاغ الطوارئ / الحرج من المشرف ورفعه للختم النهائي من مدير السلامة.'
          : '',
      ...(isSupervisorDirectRoutine || approvalStage === 'pending_manager'
        ? {
            reviewedById: activeUser.id,
            reviewedByLoginId: activeUser.loginId,
            supervisorApprovedAt: nowIso,
          }
        : {}),
      reviewedByName:
        isSupervisorDirectRoutine || approvalStage === 'pending_manager'
          ? activeUser.name
          : '',
      reviewedAt:
        isSupervisorDirectRoutine || approvalStage === 'pending_manager'
          ? nowIso
          : '',
      ...(approvalStage === 'approved' ? { approvedAt: nowIso } : {}),
      managerNotified:
        approvalStage === 'pending_manager' || isManagerDirectApproved,
      managerNotifiedAt:
        approvalStage === 'pending_manager' || isManagerDirectApproved
          ? nowIso
          : '',
      ...(isSupervisorDirectRoutine || approvalStage === 'pending_manager'
        ? {
            supervisorStamp: buildOfficialStamp(
              activeUser,
              'supervisor',
              nowIso
            ),
          }
        : {}),
      ...(isSupervisorDirectRoutine ? { locked: true } : {}),
      ...(isManagerDirectApproved
        ? {
            managerNotes:
              'تم إعداد واعتماد البلاغ الميداني نهائياً ومباشرة من مدير السلامة.',
            managerApprovedBy: officialManagerLabel,
            managerApprovedAt: nowIso,
            managerStamp: buildOfficialStamp(activeUser, 'executive', nowIso),
            locked: true,
          }
        : {}),
      ...(payload.locationType ? { locationType: payload.locationType } : {}),
      ...(payload.inspectionReference
        ? { inspectionReference: payload.inspectionReference }
        : {}),
      deliveryChannel: payload.deliveryChannel || 'not_sent',
      ...(hasUnifiedReportDispatch
        ? {
            workflowTrack: payload.workflowTrack,
            ...(payload.fireComponent
              ? { fireComponent: payload.fireComponent }
              : {}),
            ...(payload.fireComponentOther
              ? { fireComponentOther: payload.fireComponentOther }
              : {}),
            reportReceiver: payload.reportReceiver || 'safety',
            executingParty: payload.executingParty,
            actionStatus: payload.actionStatus,
            automatedDispatchMessage: finalDispatchMessage,
            automatedDispatchSentAt: nowIso,
          }
        : payload.actionStatus
          ? { actionStatus: payload.actionStatus }
          : {}),
      preparerStamp: buildOfficialStamp(activeUser, 'preparer', nowIso),
      updateHistory: [
        {
          id: `LOG-${Date.now()}-SUB`,
          action: isManagerDirectApproved
            ? 'رفع واعتماد نهائي مباشر للبلاغ الميداني من مدير السلامة'
            : isSupervisorDirectRoutine
              ? `اعتماد مباشر (بلاغ روتيني دون تصعيد) — المشرف: ${issuerNameAr} (#${activeUser.loginId})`
              : approvalStage === 'pending_manager'
                ? 'رفع بلاغ الطوارئ / الاحتجاز من المشرف — بانتظار ختم مدير السلامة'
                : isResolvedOnSubmit
                  ? 'رفع البلاغ الميداني (تم الإصلاح ميدانياً) — بانتظار مراجعة المشرف'
                  : 'رفع البلاغ الميداني — بانتظار مراجعة المشرف',
          actorId: activeUser.id,
          actorName: issuerNameAr,
          actorRoleAr: issuerRoleAr,
          timestamp: nowIso,
          riyadhTimestamp: formatMakkahTimestamp(nowIso, true),
        },
      ],
    };

    const isIncident = payload.category === 'incident';
    const executorAr = hasUnifiedReportDispatch
      ? resolvedMeta.responsibleDeptAr ||
        getExecutingPartyLabel(payload.executingParty, 'ar')
      : '';
    const statusAr = isResolvedOnSubmit
      ? 'تم الإصلاح ميدانياً'
      : hasUnifiedReportDispatch
        ? getActionStatusLabel(payload.actionStatus, 'ar')
        : '';

    const notifs: HseNotification[] = [];
    if (approvalStage !== 'approved') {
      const isPendingManager = approvalStage === 'pending_manager';
      const reportRecipients = buildTargetedRecipientIds(
        stateRef.current.users,
        isPendingManager
          ? [
              activeUser,
              ...resolveManagementApprovalRecipientTokens(
                stateRef.current.users
              ),
            ]
          : [
              activeUser,
              ...resolveActiveShiftSupervisors(
                stateRef.current.users,
                stateRef.current.shiftAttendances
              ),
              ...(approvalTrack === 'emergency_entrapment'
                ? resolveSafetyManagerRecipientTokens(stateRef.current.users)
                : []),
            ]
      );

      notifs.push({
        id: `NTF-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        targetRole: isPendingManager ? 'manager' : 'supervisor',
        recipientIds: reportRecipients,
        isGlobalEmergency: false,
        targetRoute: isPendingManager ? 'final_reports' : 'supervisor_review',
        reportId: newReport.id,
        titleAr: isPendingManager
          ? isResolvedOnSubmit
            ? `بلاغ ميداني (تم الإصلاح ميدانياً — بانتظار اعتماد المدير): ${newReport.id}`
            : `بلاغ وتقرير سلامة بانتظار اعتماد المدير: ${newReport.id}`
          : isResolvedOnSubmit
            ? `بلاغ ميداني (تم الإصلاح ميدانياً — بانتظار مراجعة المشرف): ${newReport.id}`
            : hasUnifiedReportDispatch
              ? `بلاغ وتقرير سلامة (${executorAr}): ${newReport.id}`
              : isIncident
                ? `بلاغ ميداني جديد: ${newReport.id}`
                : `تقرير سلامة ميداني جديد: ${newReport.id}`,
        titleEn: isPendingManager
          ? `Field Report Awaiting Manager Approval: ${newReport.id}`
          : isResolvedOnSubmit
            ? `Field Report (Resolved in Field — Awaiting Supervisor Review): ${newReport.id}`
            : hasUnifiedReportDispatch
              ? `Safety Report (${executorAr}): ${newReport.id}`
              : isIncident
                ? `New Field Incident Report: ${newReport.id}`
                : `New Field Safety Report: ${newReport.id}`,
        bodyAr: hasUnifiedReportDispatch
          ? `أرسل ${issuerNameAr} (${newReport.title}) موجّهاً إلى (${executorAr}) بحالة (${statusAr}) — ${isPendingManager ? 'بانتظار اعتماد مدير السلامة' : 'بانتظار مراجعة المشرف'}.`
          : `أرسل ${issuerNameAr} (${newReport.title} — الطابق ${newReport.floor}) ${isPendingManager ? 'للاعتماد النهائي من مدير السلامة' : 'لمراجعة وتأكيد المشرف'}.`,
        bodyEn: hasUnifiedReportDispatch
          ? `${issuerNameAr} submitted (${newReport.title}) to (${executorAr}) — (${statusAr}) — ${isPendingManager ? 'awaiting Safety Manager approval' : 'awaiting Supervisor review'}.`
          : `${issuerNameAr} submitted (${newReport.title} — Floor ${newReport.floor}) ${isPendingManager ? 'for Safety Manager final approval' : 'for Supervisor review'}.`,
        read: false,
        createdAt: nowIso,
      });
    }

    const next = updateLocalState((prev) => ({
      ...prev,
      reports: [newReport, ...prev.reports],
      notifications: [...notifs, ...prev.notifications],
    }));
    const reportWriteRes = await syncReportAndNotifications(
      newReport,
      notifs,
      next
    );

    if (reportWriteRes.ok && !reportWriteRes.queuedOffline) {
      if (approvalStage === 'approved') {
        pushToast(
          `تم حفظ واعتماد البلاغ (${newReport.id}) نهائياً بنجاح.`,
          'success'
        );
      } else if (approvalStage === 'pending_manager') {
        pushToast(
          `تم حفظ البلاغ (${newReport.id}) ورفعه مباشرة لمدير السلامة للاعتماد النهائي.`,
          'success'
        );
      } else if (isResolvedOnSubmit) {
        pushToast(
          `تم حفظ البلاغ (${newReport.id}) بحالة (تم الإصلاح ميدانياً) ورفعه لمراجعة المشرف بنجاح.`,
          'success'
        );
      } else if (hasUnifiedReportDispatch) {
        pushToast(
          `تم حفظ البلاغ (${newReport.id}) وتوجيهه إلى (${executorAr}) ورفعه لمراجعة المشرف بنجاح.`,
          'success'
        );
      } else {
        pushToast(
          `تم حفظ ${isIncident ? 'البلاغ الميداني' : 'التقرير الميداني'} (${newReport.id}) ورفعه لمراجعة المشرف بنجاح.`,
          'success'
        );
      }
    }
    return newReport;
    });
  };

  const handleResubmitReport = (
    reportId: string,
    payload: { title: string; notes: string; photos: string[] }
  ) => {
    if (!activeUser) return;
    const target = stateRef.current.reports.find((r) => r.id === reportId);
    if (!target || target.createdById !== activeUser.id || target.status !== 'open') {
      return;
    }
    if (isRecordLockedAfterApproval(target) && !canUnlockApprovedRecord(activeUser)) {
      pushToast(
        state.lang === 'ar'
          ? 'هذا السجل معتمد ومقفل نهائياً من مدير السلامة ولا يمكن تعديله.'
          : 'This record is finally approved and locked by the Safety Manager.',
        'warning'
      );
      return;
    }
    const nowIso = new Date().toISOString();
    const approvalTrack = classifyReportApprovalTrack({
      ...target,
      title: payload.title,
      notes: payload.notes,
    });
    const baseResubmitStage = resolveSubmissionApprovalStage(
      activeUser,
      isPreviewMode
    );
    const isSupervisorDirectRoutine =
      baseResubmitStage === 'pending_manager' && approvalTrack === 'routine';
    const resubmitStage: WorkflowStatus = isSupervisorDirectRoutine
      ? 'approved'
      : baseResubmitStage;
    const isPendingManager = resubmitStage === 'pending_manager';
    const isAutoApproved = baseResubmitStage === 'approved';
    const issuerNameAr =
      getLocalizedUserName(activeUser, 'ar') || activeUser.name;

    const updatedReport: HseReport = {
      ...target,
      approvalTrack,
      title: payload.title,
      notes: payload.notes,
      photos: payload.photos,
      status: resubmitStage,
      ...(isSupervisorDirectRoutine
        ? {
            reviewedById: activeUser.id,
            reviewedByLoginId: activeUser.loginId,
            reviewedByName: activeUser.name,
            reviewedAt: nowIso,
            approvedAt: nowIso,
            supervisorNotes: `اعتماد مباشر (بلاغ روتيني دون تصعيد) — المشرف: ${issuerNameAr} (#${activeUser.loginId}).`,
            supervisorStamp: buildOfficialStamp(
              activeUser,
              'supervisor',
              nowIso
            ),
            managerNotified: false,
            managerNotifiedAt: '',
            locked: true,
          }
        : {}),
      ...(isPendingManager
        ? {
            reviewedById: activeUser.id,
            reviewedByLoginId: activeUser.loginId,
            reviewedByName: activeUser.name,
            reviewedAt: nowIso,
            managerNotified: true,
            managerNotifiedAt: nowIso,
            supervisorStamp: buildOfficialStamp(
              activeUser,
              'supervisor',
              nowIso
            ),
          }
        : {}),
      ...(isAutoApproved
        ? {
            approvedAt: nowIso,
            managerApprovedBy: `${issuerNameAr} — مدير السلامة`,
            managerApprovedAt: nowIso,
            managerStamp: buildOfficialStamp(activeUser, 'executive', nowIso),
            locked: true,
          }
        : {}),
      updatedAt: nowIso,
    };

    const notifs: HseNotification[] = [];
    if (resubmitStage !== 'approved') {
      const resubmitRecipients = buildTargetedRecipientIds(
        stateRef.current.users,
        isPendingManager
          ? [
              activeUser,
              ...resolveManagementApprovalRecipientTokens(
                stateRef.current.users
              ),
            ]
          : [
              activeUser,
              ...resolveActiveShiftSupervisors(
                stateRef.current.users,
                stateRef.current.shiftAttendances
              ),
              ...(approvalTrack === 'emergency_entrapment'
                ? resolveSafetyManagerRecipientTokens(stateRef.current.users)
                : []),
            ]
      );
      notifs.push({
        id: `NTF-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        targetRole: isPendingManager ? 'manager' : 'supervisor',
        recipientIds: resubmitRecipients,
        isGlobalEmergency: false,
        targetRoute: isPendingManager ? 'final_reports' : 'supervisor_review',
        reportId,
        titleAr: isPendingManager
          ? `إعادة إرسال بلاغ طوارئ بانتظار اعتماد المدير: ${reportId}`
          : `إعادة إرسال تقرير بعد التعديل: ${reportId}`,
        titleEn: isPendingManager
          ? `Resubmitted Emergency Report Awaiting Manager Approval: ${reportId}`
          : `Updated Report Resubmitted: ${reportId}`,
        bodyAr: `حدّث ${activeUser.name} (${payload.title} — طابق ${target.floor}) وأعاده ${isPendingManager ? 'للاعتماد النهائي' : 'لمراجعة المشرف'}.`,
        bodyEn: `${activeUser.name} updated and resubmitted (${payload.title}) for ${isPendingManager ? 'Manager approval' : 'Supervisor review'}.`,
        read: false,
        createdAt: nowIso,
      });
    }

    const next = updateLocalState((prev) => ({
      ...prev,
      reports: prev.reports.map((r) => (r.id === reportId ? updatedReport : r)),
      notifications: [...notifs, ...prev.notifications],
    }));
    syncReportAndNotifications(updatedReport, notifs, next);

    pushToast(
      isAutoApproved
        ? 'تم تحديث التقرير واعتماده نهائياً بنجاح.'
        : isPendingManager
          ? 'تم تحديث التقرير وإعادة إرساله لمدير السلامة للاعتماد النهائي.'
          : state.lang === 'ar'
            ? 'تم تحديث التقرير وإعادة إرساله إلى مشرف السلامة.'
            : 'Report updated and resubmitted to Safety Supervisor.',
      'success'
    );
  };

  const handleCloseMaintenanceReport = (report: HseReport) => {
    if (!activeUser) return;
    const target = stateRef.current.reports.find((r) => r.id === report.id);
    if (!target) return;
    if (isRecordLockedAfterApproval(target) && !canUnlockApprovedRecord(activeUser)) {
      pushToast(
        'هذا السجل معتمد ومقفل نهائياً من مدير السلامة ولا يمكن تعديله.',
        'warning'
      );
      return;
    }
    const nowIso = new Date().toISOString();
    const closureStamp = `${getLocalTodayIsoDate()} — ${getMakkahCurrentHHMM()}`;
    const closureLine = `• إغلاق البلاغ: تم توثيق إتمام المعالجة وإغلاق البلاغ بواسطة ${activeUser.name} (${closureStamp}).`;
    const nextNotes = target.notes
      ? `${target.notes.trim()}\n${closureLine}`
      : closureLine;

    const updatedReport: HseReport = {
      ...target,
      actionStatus: 'resolved',
      notes: nextNotes,
      updatedAt: nowIso,
    };

    const next = updateLocalState((prev) => ({
      ...prev,
      reports: prev.reports.map((r) =>
        r.id === updatedReport.id ? updatedReport : r
      ),
    }));
    void syncReportPatchAndNotifications(
      updatedReport.id,
      {
        actionStatus: 'resolved',
        notes: nextNotes,
        updatedAt: nowIso,
      },
      [],
      next
    );

    pushToast(
      `تم إغلاق البلاغ (${updatedReport.id}) وتوثيق إتمام المعالجة بنجاح.`,
      'success'
    );
  };

  const handleCreateTask = async (payload: TaskUpsertPayload) => {
    if (
      !activeUser ||
      (!isSystemAdmin(activeUser) &&
        !hasSupervisorRole(activeUser) &&
        activeUser.role !== 'safety_monitor')
    ) {
      return;
    }
    const nowIso = new Date().toISOString();
    const basePool = getOperationalStaffUsers(stateRef.current.users);
    const eligiblePool =
      isQaTestAccount(activeUser) && loggedInUser
        ? [...basePool, loggedInUser]
        : basePool;

    const matchedAssignees = eligiblePool.filter((u) =>
      payload.assignedToIds.includes(u.id) ||
      payload.assignedToIds.includes(u.loginId)
    );
    const finalAssignees =
      matchedAssignees.length > 0
        ? matchedAssignees
        : eligiblePool.find((u) => u.id !== activeUser.id)
          ? [eligiblePool.find((u) => u.id !== activeUser.id)!]
          : [activeUser];
    const primary = finalAssignees[0];
    const floorDisplay =
      payload.floors.length > 0 ? payload.floors.join('، ') : '01';

    const newTask: HseTask = {
      id: generateNextId('TSK', stateRef.current.tasks, 300),
      title: payload.title,
      ...(payload.inspectionFrequency
        ? { inspectionFrequency: payload.inspectionFrequency }
        : {}),
      ...(payload.taskKind ? { taskKind: payload.taskKind } : {}),
      ...(payload.roomMapCheckTask
        ? { roomMapCheckTask: payload.roomMapCheckTask }
        : {}),
      floor: floorDisplay,
      floors: payload.floors,
      locationZone: payload.locationZone,
      area: payload.area,
      priority: payload.priority,
      shift: payload.shift,
      dueDate: payload.dueDate,
      instructions: payload.instructions,
      assignedToId: primary.loginId,
      assignedToName: finalAssignees.map((u) => u.name).join('، '),
      assignedToIds: buildTaskAssigneeTokens(finalAssignees),
      assignedToNames: finalAssignees.map((u) => u.name),
      assigneeConfirmations: buildInitialAssigneeConfirmations(finalAssignees),
      status: 'open',
      completionNotes: '',
      photos: [],
      supervisorNotes: '',
      reviewedByName: '',
      deliveryChannel: payload.deliveryChannel || 'not_sent',
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    // Strictly dispatch one targeted notification per assigned employee account ID
    // (zero role-based or system-wide broadcast to unassigned personnel).
    const newNotifications: HseNotification[] = finalAssignees.map(
      (assignee, idx) => {
        const assigneeRecipientIds = buildTargetedRecipientIds(
          stateRef.current.users,
          [assignee]
        );
        return {
          id: `NTF-${Date.now()}-${idx + 1}-${Math.random()
            .toString(36)
            .slice(2, 5)}`,
          type: 'operational',
          priority: payload.priority === 'high' ? 'urgent' : 'normal',
          targetUserId: assignee.id,
          targetUserIds: assigneeRecipientIds,
          recipientIds: assigneeRecipientIds,
          isGlobalEmergency: false,
          targetRoute: 'tasks',
          titleAr: `مهمة جديدة مسندة: ${newTask.id}`,
          titleEn: `New Task Assigned: ${newTask.id}`,
          bodyAr: `أرسل ${activeUser.name} مهمة (${newTask.title} — طوابق ${floorDisplay} — ${payload.locationZone} — ${payload.area}) إلى (${assignee.name}) موعدها ${newTask.dueDate}. تفقد قسم (مهامي المسندة).`,
          bodyEn: `${activeUser.name} assigned (${newTask.title} — Floors ${floorDisplay} — ${payload.locationZone} — ${payload.area}) to (${assignee.name}), due ${newTask.dueDate}. Check "My Tasks".`,
          read: false,
          createdAt: nowIso,
        };
      }
    );

    const next = updateLocalState((prev) => ({
      ...prev,
      tasks: [newTask, ...prev.tasks],
      notifications: [...newNotifications, ...prev.notifications],
    }));

    const writeRes = await syncTaskAndNotifications(newTask, newNotifications, next);
    if (writeRes.ok) {
      pushToast(
        isSystemAdmin(activeUser)
          ? state.lang === 'ar'
            ? 'تم حفظ التوجيه القيادي في Cloud Firestore وإسناد المهمة للموظفين بنجاح.'
            : 'Executive directive saved to Cloud Firestore and assigned to staff successfully.'
          : state.lang === 'ar'
            ? 'تم حفظ المهمة في Cloud Firestore وإرسال الإشعار للموظفين بنجاح.'
            : 'Task saved to Cloud Firestore and notification dispatched successfully.',
        'success'
      );
    }
  };

  const handleDispatchFirstAidTasks = async (
    payload: FirstAidTaskDispatchPayload
  ): Promise<{ createdCount: number }> => {
    if (!activeUser || !payload.assignments || payload.assignments.length === 0) {
      return { createdCount: 0 };
    }

    const nowIso = new Date().toISOString();
    const activeShift = detectActiveShift();
    const dueDate = getOperationalDateForShift(activeShift);
    const taskPriority: SeverityLevel =
      payload.severity === 'critical' ? 'high' : payload.severity;

    const basePool = getOperationalStaffUsers(stateRef.current.users);
    const eligiblePool =
      isQaTestAccount(activeUser) && loggedInUser
        ? [...basePool, loggedInUser]
        : basePool;

    const cleanItemDetail =
      normalizeInput(payload.itemDetail) || 'تشييك ومتابعة الصندوق';
    const rawTitle = `صناديق الإسعافات الأولية — ${cleanItemDetail}`;
    const taskTitle =
      rawTitle.length > 290 ? `${rawTitle.slice(0, 287)}...` : rawTitle;
    const cleanExtraNote = normalizeInput(payload.extraNote || '');
    const issuerNameAr =
      getLocalizedUserName(activeUser, 'ar') || activeUser.name;

    const workingTasksForIdGen = [...stateRef.current.tasks];
    const createdTaskGroups: Array<{
      task: HseTask;
      notifications: HseNotification[];
    }> = [];

    for (let i = 0; i < payload.assignments.length; i += 1) {
      const entry = payload.assignments[i];
      const cleanLocation = normalizeInput(entry.location);
      const rawAssigneeIds =
        Array.isArray(entry.assigneeIds) && entry.assigneeIds.length > 0
          ? entry.assigneeIds
          : entry.assigneeId
            ? [entry.assigneeId]
            : [];
      const seenUserIds = new Set<string>();
      const finalAssignees: UserAccount[] = [];
      for (const rawId of rawAssigneeIds) {
        const cleanAssigneeId = normalizeInput(rawId);
        if (!cleanAssigneeId) continue;
        const found = eligiblePool.find(
          (u) => u.id === cleanAssigneeId || u.loginId === cleanAssigneeId
        );
        if (found && !seenUserIds.has(found.id)) {
          seenUserIds.add(found.id);
          finalAssignees.push(found);
        }
      }
      if (!cleanLocation || finalAssignees.length === 0) continue;

      const primaryAssignee = finalAssignees[0];
      const cleanFloor = normalizeInput(entry.floor || '');
      const taskFloor = cleanFloor || 'عام';
      const newTaskId = generateNextId('TSK', workingTasksForIdGen, 300);
      const assigneeNamesSummary = finalAssignees.map((u) => u.name).join('، ');
      const instructionsLines = [
        `مهمة متابعة صناديق الإسعافات الأولية — ${cleanItemDetail}`,
        `الموقع: ${cleanLocation}`,
        ...(finalAssignees.length > 1
          ? [
              `الموظفون المكلّفون (${finalAssignees.length}): ${assigneeNamesSummary}`,
            ]
          : []),
        ...(payload.reportId ? [`مرجع البلاغ: ${payload.reportId}`] : []),
        ...(cleanExtraNote ? [`ملاحظة إضافية: ${cleanExtraNote}`] : []),
      ];

      const newTask: HseTask = {
        id: newTaskId,
        title: taskTitle,
        floor: taskFloor,
        floors: [taskFloor],
        locationZone: '',
        area: cleanLocation,
        priority: taskPriority,
        shift: activeShift,
        dueDate,
        instructions: instructionsLines.join('\n'),
        assignedToId: primaryAssignee.loginId,
        assignedToName: assigneeNamesSummary,
        assignedToIds: buildTaskAssigneeTokens(finalAssignees),
        assignedToNames: finalAssignees.map((u) => u.name),
        assigneeConfirmations:
          buildInitialAssigneeConfirmations(finalAssignees),
        status: 'open',
        completionNotes: '',
        photos: [],
        supervisorNotes: '',
        reviewedByName: '',
        deliveryChannel: 'not_sent',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      workingTasksForIdGen.unshift(newTask);

      // Strictly notify ONLY the assigned employees' account IDs (no broadcast/role fan-out)
      const taskNotifications: HseNotification[] = finalAssignees.map(
        (assignee, idx) => {
          const recipientIds = buildTargetedRecipientIds(
            stateRef.current.users,
            [assignee]
          );
          return {
            id: `NTF-${Date.now()}-FA-${i + 1}-${idx + 1}-${Math.random()
              .toString(36)
              .slice(2, 5)}`,
            type: 'operational',
            priority: taskPriority === 'high' ? 'urgent' : 'normal',
            targetUserId: assignee.id,
            targetUserIds: recipientIds,
            recipientIds,
            isGlobalEmergency: false,
            targetRoute: 'tasks',
            ...(payload.reportId ? { reportId: payload.reportId } : {}),
            titleAr: `مهمة جديدة مسندة: ${newTask.id}`,
            titleEn: `New Task Assigned: ${newTask.id}`,
            bodyAr: `أرسل ${issuerNameAr} مهمة (${newTask.title} — الموقع: ${cleanLocation}) إلى (${assignee.name}) موعدها ${dueDate}. تفقد قسم (المهام الميدانية / أدائي ومهامي).`,
            bodyEn: `${issuerNameAr} assigned (${newTask.title} — Location: ${cleanLocation}) to (${assignee.name}), due ${dueDate}. Check "Field Tasks / My Dashboard".`,
            read: false,
            createdAt: nowIso,
          };
        }
      );

      createdTaskGroups.push({
        task: newTask,
        notifications: taskNotifications,
      });
    }

    if (createdTaskGroups.length === 0) {
      return { createdCount: 0 };
    }

    const createdTasks = createdTaskGroups.map((g) => g.task);
    const createdNotifications = createdTaskGroups.flatMap(
      (g) => g.notifications
    );

    const next = updateLocalState((prev) => ({
      ...prev,
      tasks: [...createdTasks, ...prev.tasks],
      notifications: [...createdNotifications, ...prev.notifications],
    }));

    for (let i = 0; i < createdTaskGroups.length; i += 1) {
      const group = createdTaskGroups[i];
      await syncTaskAndNotifications(group.task, group.notifications, next);
    }

    pushToast(
      state.lang === 'ar'
        ? `تم إنشاء وإرسال (${createdTasks.length}) مهمة ميدانية لصناديق الإسعافات الأولية وإشعار الموظفين المكلّفين فوراً.`
        : `Created and dispatched (${createdTasks.length}) First Aid Kit field task(s) and notified assigned staff immediately.`,
      'success'
    );

    return { createdCount: createdTasks.length };
  };

  const handleUpdateTask = async (taskId: string, payload: TaskUpsertPayload) => {
    if (
      !activeUser ||
      (!isSystemAdmin(activeUser) &&
        !hasSupervisorRole(activeUser) &&
        activeUser.role !== 'safety_monitor')
    ) {
      return;
    }
    const existingTask = stateRef.current.tasks.find((tk) => tk.id === taskId);
    if (!existingTask) return;
    if (
      (existingTask.status === 'approved' ||
        existingTask.status === 'approved_by_supervisor') &&
      !canUnlockApprovedRecord(activeUser)
    ) {
      pushToast(
        state.lang === 'ar'
          ? 'هذه المهمة معتمدة ومغلقة نهائياً ولا يمكن تعديلها.'
          : 'This task is finally approved and locked.',
        'warning'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const basePool = getOperationalStaffUsers(stateRef.current.users);
    const eligiblePool =
      isQaTestAccount(activeUser) && loggedInUser
        ? [...basePool, loggedInUser]
        : basePool;

    const matchedAssignees = eligiblePool.filter((u) =>
      payload.assignedToIds.includes(u.id) ||
      payload.assignedToIds.includes(u.loginId)
    );
    const finalAssignees =
      matchedAssignees.length > 0
        ? matchedAssignees
        : eligiblePool[0]
          ? [eligiblePool[0]]
          : [activeUser];
    const primary = finalAssignees[0];
    const floorDisplay =
      payload.floors.length > 0 ? payload.floors.join('، ') : '01';

    const updatedTask: HseTask = {
      ...existingTask,
      title: payload.title,
      floor: floorDisplay,
      floors: payload.floors,
      locationZone: payload.locationZone,
      area: payload.area,
      priority: payload.priority,
      shift: payload.shift,
      dueDate: payload.dueDate,
      instructions: payload.instructions,
      assignedToId: primary.loginId,
      assignedToName: finalAssignees.map((u) => u.name).join('، '),
      assignedToIds: buildTaskAssigneeTokens(finalAssignees),
      assignedToNames: finalAssignees.map((u) => u.name),
      assigneeConfirmations: buildInitialAssigneeConfirmations(
        finalAssignees,
        existingTask.assigneeConfirmations
      ),
      deliveryChannel:
        payload.deliveryChannel || existingTask.deliveryChannel || 'not_sent',
      updatedAt: nowIso,
    };
    if (payload.inspectionFrequency) {
      updatedTask.inspectionFrequency = payload.inspectionFrequency;
    } else {
      delete updatedTask.inspectionFrequency;
    }

    // Strictly notify ONLY the assigned employee(s) of task updates (no role/broadcast fan-out)
    const updateNotifs: HseNotification[] = finalAssignees.map(
      (assignee, idx) => {
        const assigneeRecipientIds = buildTargetedRecipientIds(
          stateRef.current.users,
          [assignee]
        );
        return {
          id: `NTF-${Date.now()}-UPD-${idx + 1}-${Math.random()
            .toString(36)
            .slice(2, 5)}`,
          type: 'operational',
          priority: payload.priority === 'high' ? 'urgent' : 'normal',
          targetUserId: assignee.id,
          targetUserIds: assigneeRecipientIds,
          recipientIds: assigneeRecipientIds,
          isGlobalEmergency: false,
          targetRoute: 'tasks',
          titleAr: `تحديث بيانات المهمة: ${taskId}`,
          titleEn: `Task Details Updated: ${taskId}`,
          bodyAr: `قام ${activeUser.name} بتحديث (${payload.title} — طوابق ${floorDisplay} — ${payload.locationZone} — ${payload.area}).`,
          bodyEn: `${activeUser.name} updated (${payload.title} — Floors ${floorDisplay} — ${payload.locationZone} — ${payload.area}).`,
          read: false,
          createdAt: nowIso,
        };
      }
    );

    const next = updateLocalState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((tk) => (tk.id === taskId ? updatedTask : tk)),
      notifications: [...updateNotifs, ...prev.notifications],
    }));
    const writeRes = await syncTaskAndNotifications(updatedTask, updateNotifs, next);

    if (writeRes.ok) {
      pushToast(
        state.lang === 'ar'
          ? 'تم تعديل وحفظ بيانات المهمة في Cloud Firestore بنجاح.'
          : 'Task details updated in Cloud Firestore successfully.',
        'success'
      );
    }
  };

  const handleStartTask = async (taskId: string) => {
    if (!activeUser) return;
    const nowIso = new Date().toISOString();
    const targetTask = stateRef.current.tasks.find((tk) => tk.id === taskId);
    if (
      !targetTask ||
      targetTask.status === 'approved' ||
      targetTask.status === 'approved_by_supervisor'
    ) {
      return;
    }

    const existingStartedIds = Array.isArray(targetTask.startedByIds)
      ? targetTask.startedByIds
      : [];
    const nextStartedIds = Array.from(
      new Set([
        ...existingStartedIds,
        activeUser.id,
        activeUser.loginId,
      ].filter(Boolean))
    );

    const updatedTask: HseTask = {
      ...targetTask,
      startedAt: targetTask.startedAt || nowIso,
      startedByIds: nextStartedIds,
      updatedAt: nowIso,
    };

    updateLocalState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((tk) => (tk.id === taskId ? updatedTask : tk)),
    }));

    const writeRes = await trackCloudWrite(
      updateTaskInFirestore(taskId, {
        startedAt: updatedTask.startedAt,
        startedByIds: nextStartedIds,
        updatedAt: nowIso,
      })
    );
    if (writeRes.ok) {
      pushToast(
        'تم بدء تنفيذ المهمة بنجاح — يمكنك الآن استكمال التنفيذ ثم الضغط على «إنجاز المهمة».',
        'success'
      );
    }
  };

  const handleSaveAutoTaskConfig = async (nextConfig: AutoTaskConfig) => {
    if (!activeUser || (!isSystemAdmin(activeUser) && !isTechSupport(activeUser))) {
      return;
    }
    const sanitized = sanitizeAutoTaskConfig({
      ...nextConfig,
      updatedAt: new Date().toISOString(),
      updatedBy: activeUser.id,
    });
    setAutoTaskConfig(sanitized);
    saveCachedAutoTaskConfig(sanitized);
    const res = await trackCloudWrite(
      saveAutoTaskConfigToFirestore(sanitized, activeUser.id)
    );
    if (res.ok) {
      pushToast(
        `تم حفظ إعدادات التوزيع التلقائي (الحد الشهري: ${sanitized.monthlyAutoTaskCap} مهمة / موظف) بنجاح.`,
        'success'
      );
    }
  };

  const handleAutoDistributeShiftTasks = async (
    assignments: AutoDistributionAssignment[]
  ): Promise<{ createdCount: number }> => {
    if (
      !activeUser ||
      (!isSystemAdmin(activeUser) &&
        !hasSupervisorRole(activeUser) &&
        activeUser.role !== 'safety_monitor')
    ) {
      return { createdCount: 0 };
    }
    if (!Array.isArray(assignments) || assignments.length === 0) {
      return { createdCount: 0 };
    }

    const nowIso = new Date().toISOString();
    const existingTasksSnapshot = [...stateRef.current.tasks];
    const existingAutoKeys = new Set(
      existingTasksSnapshot
        .map((tk) => tk.autoDistributionKey)
        .filter((k): k is string => Boolean(k))
    );

    const createdTasks: HseTask[] = [];
    const createdNotifications: HseNotification[] = [];
    const workingTasksForIdGen = [...existingTasksSnapshot];
    const assignedFloorsCache = new Map<string, Set<string>>();

    for (const item of assignments) {
      if (existingAutoKeys.has(item.autoDistributionKey)) {
        continue;
      }
      const shiftCacheKey = `${item.date}__${item.shift}`;
      let assignedFloorsInShift = assignedFloorsCache.get(shiftCacheKey);
      if (!assignedFloorsInShift) {
        assignedFloorsInShift = getAlreadyAssignedFloorsInShift(
          existingTasksSnapshot,
          item.date,
          item.shift
        );
        assignedFloorsCache.set(shiftCacheKey, assignedFloorsInShift);
      }
      const normFloor = String(item.floor || '').trim().toUpperCase();
      if (normFloor && assignedFloorsInShift.has(normFloor)) {
        continue;
      }
      if (normFloor) assignedFloorsInShift.add(normFloor);
      existingAutoKeys.add(item.autoDistributionKey);

      const officer = item.officer;
      const newTaskId = generateNextId('TSK', workingTasksForIdGen, 300);
      const newTask: HseTask = {
        id: newTaskId,
        title: item.template.titleAr,
        inspectionFrequency: 'daily',
        floor: item.floor,
        floors: [item.floor],
        locationZone: 'Zone 1 & Zone 2',
        area: item.template.areaAr,
        priority: 'medium',
        shift: item.shift,
        dueDate: item.date,
        instructions: item.template.instructionsAr,
        assignedToId: officer.loginId,
        assignedToName: officer.name,
        assignedToIds: buildTaskAssigneeTokens([officer]),
        assignedToNames: [officer.name],
        assigneeConfirmations: buildInitialAssigneeConfirmations([officer]),
        status: 'open',
        isAutoDistributed: true,
        autoDistributionKey: item.autoDistributionKey,
        autoTaskTemplateId: item.template.id,
        completionNotes: '',
        photos: [],
        supervisorNotes: '',
        reviewedByName: '',
        deliveryChannel: 'not_sent',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      workingTasksForIdGen.unshift(newTask);
      createdTasks.push(newTask);

      // Strictly notify ONLY the assigned officer's account ID (no broadcast/role fan-out)
      const recipientIds = buildTargetedRecipientIds(stateRef.current.users, [
        officer,
      ]);

      const notif: HseNotification = {
        id: `NTF-${Date.now()}-AUTO-${createdTasks.length}-${Math.random()
          .toString(36)
          .slice(2, 5)}`,
        type: 'operational',
        priority: 'normal',
        targetUserId: officer.id,
        targetUserIds: recipientIds,
        recipientIds,
        isGlobalEmergency: false,
        targetRoute: 'tasks',
        titleAr: 'إشعار مهمة جديدة',
        titleEn: 'New Scheduled Safety Task',
        bodyAr: `تم توزيع مهمة سلامة مجدولة لك (${item.template.titleAr}) في الطابق ${item.floor} — ${getShiftLabel('ar', item.shift)} (${item.date}). الرصيد الشهري: ${item.monthlyUsedBefore + 1}/${item.monthlyCap}.`,
        bodyEn: `Scheduled task assigned (${item.template.titleAr}) on Floor ${item.floor} — ${getShiftLabel('en', item.shift)} (${item.date}).`,
        read: false,
        createdAt: nowIso,
      };
      createdNotifications.push(notif);
    }

    if (createdTasks.length === 0) {
      pushToast(
        'جميع موظفي الوردية الحاضرين تم توزيع مهامهم التلقائية مسبقاً أو وصلوا للحد الشهري.',
        'info'
      );
      return { createdCount: 0 };
    }

    const next = updateLocalState((prev) => ({
      ...prev,
      tasks: [...createdTasks, ...prev.tasks],
      notifications: [...createdNotifications, ...prev.notifications],
    }));

    for (let i = 0; i < createdTasks.length; i += 1) {
      const tk = createdTasks[i];
      const ntf = createdNotifications[i];
      await syncTaskAndNotifications(tk, ntf ? [ntf] : [], next);
    }

    pushToast(
      `تم توزيع (${createdTasks.length}) مهمة سلامة وقائية تلقائياً على موظفي الوردية الحاضرين وإرسال الإشعارات الفورية بنجاح.`,
      'success'
    );
    return { createdCount: createdTasks.length };
  };

  const handleSequentialFloorDistribute = async (payload: {
    assignments: SequentialFloorAssignment[];
    lastFloorInBatch: string | null;
    nextOfficerOffset: number;
  }): Promise<{ createdCount: number }> => {
    if (!activeUser) return { createdCount: 0 };
    const canDispatch =
      isSystemAdmin(activeUser) ||
      hasSupervisorRole(activeUser) ||
      activeUser.role === 'safety_monitor';
    if (!canDispatch) {
      pushToast('غير مصرح لك بتوزيع المهمات.', 'warning');
      return { createdCount: 0 };
    }
    if (!payload.assignments || payload.assignments.length === 0) {
      pushToast('لا توجد مهمات جاهزة للإرسال في المعاينة الحالية.', 'info');
      return { createdCount: 0 };
    }

    const nowIso = new Date().toISOString();
    const existingTasksSnapshot = stateRef.current.tasks;
    const workingTasksForIdGen = [...existingTasksSnapshot];
    const createdTasks: HseTask[] = [];
    const createdNotifications: HseNotification[] = [];
    const assignedFloorsCache = new Map<string, Set<string>>();

    for (const item of payload.assignments) {
      const shiftCacheKey = `${item.date}__${item.shift}`;
      let assignedFloorsInShift = assignedFloorsCache.get(shiftCacheKey);
      if (!assignedFloorsInShift) {
        assignedFloorsInShift = getAlreadyAssignedFloorsInShift(
          existingTasksSnapshot,
          item.date,
          item.shift
        );
        assignedFloorsCache.set(shiftCacheKey, assignedFloorsInShift);
      }
      const normFloor = String(item.floor || '').trim().toUpperCase();
      if (normFloor && assignedFloorsInShift.has(normFloor)) {
        continue;
      }
      if (normFloor) assignedFloorsInShift.add(normFloor);
      const officer = item.officer;
      const newTaskId = generateNextId('TSK', workingTasksForIdGen, 300);
      const newTask: HseTask = {
        id: newTaskId,
        title: item.title,
        inspectionFrequency: 'daily',
        floor: item.floor,
        floors: [item.floor],
        locationZone: 'Zone 1 & Zone 2',
        area: item.area,
        priority: item.priority || 'medium',
        shift: item.shift,
        dueDate: item.date,
        instructions: item.instructions,
        assignedToId: officer.loginId,
        assignedToName: officer.name,
        assignedToIds: buildTaskAssigneeTokens([officer]),
        assignedToNames: [officer.name],
        assigneeConfirmations: buildInitialAssigneeConfirmations([officer]),
        status: 'open',
        isAutoDistributed: true,
        autoTaskTemplateId: 'sequential_floor_round',
        completionNotes: '',
        photos: [],
        supervisorNotes: '',
        reviewedByName: '',
        deliveryChannel: 'not_sent',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      workingTasksForIdGen.unshift(newTask);
      createdTasks.push(newTask);

      // Strictly notify ONLY the assigned officer's account ID (no broadcast/role fan-out)
      const recipientIds = buildTargetedRecipientIds(stateRef.current.users, [
        officer,
      ]);

      const tasksPreview = item.taskItems.slice(0, 3).join('، ');
      const moreSuffix =
        item.taskItems.length > 3 ? ` (+${item.taskItems.length - 3})` : '';

      const notif: HseNotification = {
        id: `NTF-${Date.now()}-SEQ-${createdTasks.length}-${Math.random()
          .toString(36)
          .slice(2, 5)}`,
        type: 'operational',
        priority: item.priority === 'high' ? 'urgent' : 'normal',
        targetUserId: officer.id,
        targetUserIds: recipientIds,
        recipientIds,
        isGlobalEmergency: false,
        targetRoute: 'tasks',
        titleAr: `مهمة وجولة تفتيش — الطابق ${item.floor}`,
        titleEn: `Floor Inspection Task — Floor ${item.floor}`,
        bodyAr: `تم إسناد الطابق ${item.floor} لك في ${getShiftLabel('ar', item.shift)} (${item.date}). المطلوب: ${tasksPreview}${moreSuffix}.`,
        bodyEn: `Assigned Floor ${item.floor} (${getShiftLabel('en', item.shift)}, ${item.date}): ${tasksPreview}${moreSuffix}.`,
        read: false,
        createdAt: nowIso,
      };
      createdNotifications.push(notif);
    }

    if (createdTasks.length === 0) {
      pushToast(
        'تم توزيع هذه الطوابق مسبقاً في نفس الوردية — لا توجد طوابق جديدة للتوزيع.',
        'info'
      );
      return { createdCount: 0 };
    }

    const next = updateLocalState((prev) => ({
      ...prev,
      tasks: [...createdTasks, ...prev.tasks],
      notifications: [...createdNotifications, ...prev.notifications],
    }));

    for (let i = 0; i < createdTasks.length; i += 1) {
      const tk = createdTasks[i];
      const ntf = createdNotifications[i];
      await syncTaskAndNotifications(tk, ntf ? [ntf] : [], next);
    }

    // Persist last distributed floor cursor immediately to Firestore /system/settings
    const distributedFloors = Array.from(
      new Set(payload.assignments.map((a) => a.floor).filter(Boolean))
    );
    const lastFloor =
      payload.lastFloorInBatch ||
      distributedFloors[distributedFloors.length - 1] ||
      autoTaskConfig.lastDistributedFloor;
    const updatedConfig = sanitizeAutoTaskConfig({
      ...autoTaskConfig,
      lastDistributedFloor: lastFloor,
      lastDistributedFloors: distributedFloors,
      lastDistributedAt: nowIso,
      lastDistributedBy: `${activeUser.name} (${activeUser.loginId || activeUser.id})`,
      lastDistributedShift: payload.assignments[0]?.shift,
      lastOfficerOffset: payload.nextOfficerOffset,
      updatedAt: nowIso,
      updatedBy: activeUser.id,
    });
    setAutoTaskConfig(updatedConfig);
    saveCachedAutoTaskConfig(updatedConfig);
    const cursorRes = await saveAutoTaskConfigToFirestore(
      updatedConfig,
      activeUser.id
    );
    if (!cursorRes.ok) {
      console.warn(
        '[SequentialFloorDistribute] Cursor saved locally; Firestore sync queued:',
        cursorRes.error
      );
    }

    pushToast(
      `تم إرسال (${createdTasks.length}) مهمة وجولة تفتيش للطوابق (${distributedFloors.join('، ')}) وحفظ آخر طابق موزع (${lastFloor || '—'}) تلقائياً.`,
      'success'
    );
    return { createdCount: createdTasks.length };
  };

  const handleCompleteTask = async (
    taskId: string,
    completionNotes: string,
    photos: string[],
    roomMapResults?: Record<
      string,
      { map: 'OK' | 'battery' | 'X'; phone: 'OK' | 'X' }
    >,
    options?: { linkedAssessmentId?: string }
  ) => {
    if (!activeUser) return;
    const nowIso = new Date().toISOString();
    const targetTask = stateRef.current.tasks.find((tk) => tk.id === taskId);
    if (
      !targetTask ||
      targetTask.status === 'approved' ||
      targetTask.status === 'pending_manager' ||
      targetTask.status === 'approved_by_supervisor' ||
      isRecordLockedAfterApproval(targetTask)
    ) {
      return;
    }

    const resolvedLinkedAssessmentId =
      options?.linkedAssessmentId || targetTask.linkedAssessmentId;
    if (isRiskAssessmentTask(targetTask) && !resolvedLinkedAssessmentId) {
      pushToast(
        'لا يمكن إنهاء مهمة تقييم المخاطر بملاحظة نصية فقط — يرجى فتح وتنفيذ تقييم المخاطر (HSE) وحفظه أولاً.',
        'warning'
      );
      return;
    }

    const cleanNote = String(completionNotes ?? '').trim();

    // Seed assigneeConfirmations map from all currently resolved assignees so partial/full counts are exact
    const resolvedEntries = resolveTaskAssigneeEntries(
      targetTask,
      stateRef.current.users
    );
    const updatedConfirmations: NonNullable<HseTask['assigneeConfirmations']> = {};
    for (const entry of resolvedEntries) {
      updatedConfirmations[entry.key] = {
        name: entry.name,
        confirmed: entry.confirmed,
        ...(entry.confirmed && entry.confirmedAt
          ? { confirmedAt: entry.confirmedAt }
          : {}),
        executionNote: entry.executionNote || '',
      };
    }

    const matchedKey =
      findMatchingConfirmationKey(updatedConfirmations, activeUser) ||
      getCanonicalAssigneeKey(activeUser);

    updatedConfirmations[matchedKey] = {
      name: activeUser.name,
      confirmed: true,
      confirmedAt: nowIso,
      executionNote: cleanNote,
    };

    const candidateTask: HseTask = {
      ...targetTask,
      assigneeConfirmations: updatedConfirmations,
      updatedAt: nowIso,
    };
    const progress = getTaskConfirmationProgress(
      candidateTask,
      stateRef.current.users
    );
    const aggregatedNotes = buildAggregatedCompletionNotes(
      progress.entries,
      cleanNote
    );

    const baseCompletionStage = resolveSubmissionApprovalStage(
      activeUser,
      isPreviewMode
    );
    // Task completion routing:
    // - Officer / Safety Monitor completion -> 'pending_supervisor'
    // - Supervisor completion (self-assigned task) -> 'pending_manager' (awaits Safety Manager review/approval; never self-locked)
    // - Safety Manager completion -> directly 'approved' with managerApprovedAt
    const isSupervisorSelfCompletion = baseCompletionStage === 'pending_manager';
    const isManagerDirectClosure = baseCompletionStage === 'approved';
    const effectiveCompletionStage: WorkflowStatus = isManagerDirectClosure
      ? 'approved'
      : isSupervisorSelfCompletion
        ? 'pending_manager'
        : 'pending_supervisor';
    const issuerNameAr =
      getLocalizedUserName(activeUser, 'ar') || activeUser.name;
    const actorBadge = activeUser.loginId || activeUser.id;
    const makkahNowLabel = formatMakkahTimestamp(nowIso, true);

    // Transition global task status to awaiting supervisor/manager review (or approved for manager)
    // ONLY when ALL assignees have confirmed. Otherwise keep status = 'open'.
    const nextStatus: WorkflowStatus = progress.allConfirmed
      ? effectiveCompletionStage
      : 'open';

    const assignedTaskIds = resolveTaskAssigneeUserIds(
      targetTask,
      stateRef.current.users
    );
    const isDirectApproved =
      progress.allConfirmed && effectiveCompletionStage === 'approved';
    const isAwaitingManagerReview =
      progress.allConfirmed && effectiveCompletionStage === 'pending_manager';

    const completionRecipientIds = buildTargetedRecipientIds(
      stateRef.current.users,
      isAwaitingManagerReview
        ? [
            activeUser,
            ...assignedTaskIds,
            ...resolveSafetyManagerRecipientTokens(stateRef.current.users),
          ]
        : [
            activeUser,
            ...assignedTaskIds,
            ...resolveActiveShiftSupervisors(
              stateRef.current.users,
              stateRef.current.shiftAttendances,
              targetTask.shift
            ),
          ]
    );

    const newNotifications: HseNotification[] = isDirectApproved
      ? []
      : [
          {
            id: `NTF-${Date.now()}-CMP-${Math.random().toString(36).slice(2, 5)}`,
            targetRole: isAwaitingManagerReview ? 'manager' : 'supervisor',
            recipientIds: completionRecipientIds,
            isGlobalEmergency: false,
            targetRoute: isAwaitingManagerReview ? 'tasks' : 'supervisor_review',
            reportId: taskId,
            titleAr: isAwaitingManagerReview
              ? `اكتمال تنفيذ مهمة مشرف بانتظار اعتماد مدير السلامة: ${taskId}`
              : progress.allConfirmed
                ? `اكتمال تنفيذ مهمة بانتظار اعتماد المشرف: ${taskId}`
                : `تأكيد تنفيذ فردي (${progress.confirmedCount}/${progress.total}): ${taskId}`,
            titleEn: isAwaitingManagerReview
              ? `Supervisor Task Completed — Awaiting Safety Manager Approval: ${taskId}`
              : progress.allConfirmed
                ? `Task Completed — Awaiting Supervisor Approval: ${taskId}`
                : `Individual Confirmation (${progress.confirmedCount}/${progress.total}): ${taskId}`,
            bodyAr: isAwaitingManagerReview
              ? `أكمل المشرف ${issuerNameAr} (رقم ${actorBadge}) تنفيذ المهمة المسندة إليه (${targetTask.title}) بتاريخ ${makkahNowLabel} ورُفعت لمراجعة واعتماد مدير السلامة.`
              : progress.allConfirmed
                ? `أكمل ${activeUser.name} تأكيد المهمة (${targetTask.title}) واكتمل تأكيد جميع المكلفين (${progress.confirmedCount}/${progress.total}) ورُفعت لمراجعة واعتماد المشرف.`
                : `أكد ${activeUser.name} تنفيذه للمهمة (${targetTask.title}) بملاحظة: "${cleanNote}" — بانتظار تأكيد بقية المكلفين (${progress.confirmedCount}/${progress.total}).`,
            bodyEn: isAwaitingManagerReview
              ? `Supervisor ${activeUser.name} (#${actorBadge}) submitted execution for (${targetTask.title}); awaiting Safety Manager approval.`
              : progress.allConfirmed
                ? `${activeUser.name} completed confirmation for (${targetTask.title}). All assignees confirmed (${progress.confirmedCount}/${progress.total}); awaiting Supervisor approval.`
                : `${activeUser.name} confirmed their part of (${targetTask.title}) — awaiting remaining assignees (${progress.confirmedCount}/${progress.total}).`,
            read: false,
            createdAt: nowIso,
          },
        ];

    const mergedPhotos =
      photos.length > 0
        ? Array.from(new Set([...(targetTask.photos || []), ...photos])).slice(0, 4)
        : targetTask.photos || [];

    const allowedRoomKeysForTask = targetTask.roomMapCheckTask
      ? targetTask.roomMapCheckTask.roomNumbers.length > 0
        ? targetTask.roomMapCheckTask.roomNumbers
        : getRoomNumbersForFloor(targetTask.roomMapCheckTask.floor)
      : [];

    const scopedRoomMapResults =
      targetTask.roomMapCheckTask &&
      roomMapResults &&
      Object.keys(roomMapResults).length > 0
        ? Object.fromEntries(
            allowedRoomKeysForTask
              .filter((rm) => Boolean(roomMapResults[rm]))
              .map((rm) => [rm, roomMapResults[rm]])
          )
        : undefined;

    const updatedTask: HseTask = {
      ...targetTask,
      status: nextStatus,
      ...(resolvedLinkedAssessmentId
        ? { linkedAssessmentId: resolvedLinkedAssessmentId }
        : {}),
      assigneeConfirmations: updatedConfirmations,
      completionNotes: aggregatedNotes,
      photos: mergedPhotos,
      ...(targetTask.roomMapCheckTask && scopedRoomMapResults
        ? {
            roomMapCheckTask: {
              ...targetTask.roomMapCheckTask,
              completedResults: {
                ...(targetTask.roomMapCheckTask.completedResults || {}),
                ...scopedRoomMapResults,
              },
            },
          }
        : {}),
      ...(progress.allConfirmed && isManagerDirectClosure
        ? {
            reviewedById: activeUser.id,
            reviewedByLoginId: actorBadge,
            reviewedByName: activeUser.name,
            reviewedAt: nowIso,
            approvedAt: nowIso,
            managerNotes:
              'تم تنفيذ واعتماد المهمة نهائياً ومباشرة من مدير السلامة.',
            managerApprovedBy: `${issuerNameAr} — مدير السلامة`,
            managerApprovedAt: nowIso,
            managerStamp: buildOfficialStamp(activeUser, 'executive', nowIso),
            locked: true,
          }
        : {}),
      ...(!isDirectApproved
        ? {
            locked: false,
            approvedAt: undefined,
            managerApprovedAt: undefined,
            managerApprovedBy: undefined,
            managerStamp: undefined,
          }
        : {}),
      updatedAt: nowIso,
    };

    if (
      targetTask.roomMapCheckTask &&
      scopedRoomMapResults &&
      Object.keys(scopedRoomMapResults).length > 0
    ) {
      void patchFloorRoomMapChecksInFirestore({
        floor: targetTask.roomMapCheckTask.floor,
        roomUpdates: scopedRoomMapResults,
        actorId: actorBadge,
        actorName: issuerNameAr,
        approvedById: isDirectApproved ? actorBadge : undefined,
        approvedByName: isDirectApproved ? issuerNameAr : undefined,
        approvedAt: isDirectApproved ? nowIso : undefined,
        taskId: targetTask.id,
        checkedAtRiyadh: makkahNowLabel,
        source: isDirectApproved ? 'supervisor' : 'task',
        supervisorConfirmStatus: isDirectApproved
          ? 'confirmed'
          : 'pending_supervisor',
      });
    }

    const next = updateLocalState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((tk) => (tk.id === taskId ? updatedTask : tk)),
      notifications: [...newNotifications, ...prev.notifications],
    }));

    const uid = activeUser.id;
    let committedTask: HseTask = updatedTask;
    const writeRes = await trackCloudWrite(
      confirmTaskAssigneeInFirestore({
        task: updatedTask,
        assigneeKey: matchedKey,
        assigneeName: activeUser.name,
        executionNote: cleanNote,
        confirmedAt: nowIso,
        users: stateRef.current.users,
        fallbackFullState: next,
        updatedByUserId: uid,
        completedStatus: effectiveCompletionStage,
      }).then(({ result, task: savedTk }) => {
        committedTask = savedTk;
        updateLocalState((prev) => ({
          ...prev,
          tasks: prev.tasks.map((tk) => (tk.id === savedTk.id ? savedTk : tk)),
        }));
        return result;
      })
    );

    if (newNotifications.length > 0 && writeRes.ok && !writeRes.queuedOffline) {
      void trackCloudWrite(
        saveNotificationsToFirestore(newNotifications, next, uid),
        false
      );
    }

    const finalProgress = getTaskConfirmationProgress(
      committedTask,
      stateRef.current.users
    );

    if (writeRes.ok) {
      pushToast(
        finalProgress.allConfirmed
          ? isDirectApproved
            ? 'تم تنفيذ المهمة واعتمادها وإغلاقها نهائياً بنجاح.'
            : state.lang === 'ar'
              ? 'تم تأكيد تنفيذك واكتمال تأكيد جميع المكلفين — رُفعت المهمة لاعتماد المشرف.'
              : 'All assignees confirmed — task submitted for Supervisor approval.'
          : state.lang === 'ar'
            ? `تم حفظ تأكيدك وملاحظاتك بنجاح (${finalProgress.confirmedCount}/${finalProgress.total})، وتبقى المهمة مفتوحة لبقية المكلفين.`
            : `Your confirmation and note were saved (${finalProgress.confirmedCount}/${finalProgress.total}). Task stays open for co-assignees.`,
        'success'
      );
    }
  };

  const handleQuickVacantRoomCheck = async (
    payload: QuickVacantRoomCheckPayload
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!activeUser) {
      return { ok: false, error: 'يرجى تسجيل الدخول أولاً.' };
    }
    const cleanFloor = String(payload.floor || '').trim().toUpperCase();
    const validFloorTokens = new Set(getRoomNumbersForFloor(cleanFloor));
    const verifiedRoomUpdates: Record<
      string,
      { map: 'OK' | 'X'; phone: 'OK' | 'X' }
    > = {};
    for (const [rawKey, val] of Object.entries(payload.roomUpdates || {})) {
      const cleanKey = String(rawKey || '').trim();
      if (!validFloorTokens.has(cleanKey)) continue;
      if (
        (val?.map === 'OK' || val?.map === 'X') &&
        (val?.phone === 'OK' || val?.phone === 'X')
      ) {
        verifiedRoomUpdates[cleanKey] = { map: val.map, phone: val.phone };
      }
    }
    const roomKeys = Object.keys(verifiedRoomUpdates);
    if (!cleanFloor || roomKeys.length === 0) {
      return {
        ok: false,
        error: 'يرجى اختيار موقع صالح وتحديد حالة الخريطة والهاتف (OK أو X).',
      };
    }

    const nowIso = new Date().toISOString();
    const checkedAtRiyadh = formatMakkahTimestamp(nowIso, true);
    const actorBadge = activeUser.loginId || activeUser.id;
    const actorNameAr =
      getLocalizedUserName(activeUser, 'ar') || activeUser.name;
    const isP12Floor = cleanFloor === 'P12';
    const isNonGuestCheck =
      isNonGuestFloorId(cleanFloor) ||
      roomKeys.every((k) => isDepartmentAreaKey(k));
    const cleanNote =
      normalizeInput(payload.note || '') ||
      (isNonGuestCheck ? 'تم الفحص' : 'غرفة شاغرة — تم الفحص');
    const summaryLine = buildRoomMapSummaryNote(
      cleanFloor,
      roomKeys,
      verifiedRoomUpdates
    );

    const isSupervisorDirectCheck =
      isSystemAdmin(activeUser) || hasSupervisorRole(activeUser);

    const writeRes = await trackCloudWrite(
      patchFloorRoomMapChecksInFirestore({
        floor: cleanFloor,
        roomUpdates: verifiedRoomUpdates,
        actorId: actorBadge,
        actorName: actorNameAr,
        approvedById: isSupervisorDirectCheck ? actorBadge : undefined,
        approvedByName: isSupervisorDirectCheck ? actorNameAr : undefined,
        approvedAt: isSupervisorDirectCheck ? nowIso : undefined,
        note: cleanNote,
        checkedAtRiyadh,
        source: isSupervisorDirectCheck ? 'supervisor' : 'vacant_quick_check',
        supervisorConfirmStatus: isSupervisorDirectCheck
          ? 'confirmed'
          : 'pending_supervisor',
      })
    );

    if (!writeRes.ok && !writeRes.queuedOffline) {
      const errMsg = (writeRes as { permissionDenied?: boolean }).permissionDenied
        ? 'تعذر الحفظ: لا توجد صلاحية للكتابة في سجل فحص الغرف.'
        : 'تعذر حفظ الفحص حالياً. يرجى المحاولة مرة أخرى.';
      pushToast(errMsg, 'warning');
      return { ok: false, error: errMsg };
    }

    // Routine notification to active shift Supervisor(s) ONLY — NO escalation to Safety Manager
    const activeShift = detectActiveShift();
    const supervisorRecipients = buildTargetedRecipientIds(
      stateRef.current.users,
      [
        activeUser,
        ...resolveActiveShiftSupervisors(
          stateRef.current.users,
          stateRef.current.shiftAttendances,
          activeShift
        ),
      ]
    );

    const roomsJoinedAr = roomKeys
      .map((k) => getRoomOrFacilityDisplayLabel(cleanFloor, k))
      .join('، ');
    const quickNotif: HseNotification = {
      id: `NTF-${Date.now()}-VRM-${Math.random().toString(36).slice(2, 5)}`,
      targetRole: 'supervisor',
      recipientIds: supervisorRecipients,
      isGlobalEmergency: false,
      targetRoute: 'floors',
      titleAr: isP12Floor
        ? `فحص سريع لنقاط خريطة الهروب — طابق ${cleanFloor} (${roomKeys.length} نقطة)`
        : isNonGuestCheck
          ? `فحص سريع للأقسام والمواقع — طابق ${cleanFloor} (${roomKeys.length})`
          : `فحص غرفة شاغرة سريع — طابق ${cleanFloor} (${roomKeys.length})`,
      titleEn: isP12Floor
        ? `Quick Escape Map Point Check — Floor ${cleanFloor} (${roomKeys.length})`
        : isNonGuestCheck
          ? `Quick Department Escape Map Check — Floor ${cleanFloor} (${roomKeys.length})`
          : `Quick Vacant Room Check — Floor ${cleanFloor} (${roomKeys.length})`,
      bodyAr: `أكمل ${actorNameAr} (رقم ${actorBadge}) ${isP12Floor ? 'فحص سريع لنقاط خريطة الهروب' : isNonGuestCheck ? 'فحص سريع لخريطة الهروب والهاتف' : 'فحص غرفة شاغرة'} في طابق ${cleanFloor} (${roomsJoinedAr}) — ${summaryLine}${cleanNote ? ` · ملاحظة: ${cleanNote}` : ''} · التوقيت: ${checkedAtRiyadh}.`,
      bodyEn: `${actorNameAr} (#${actorBadge}) submitted a quick ${isP12Floor ? 'map point' : isNonGuestCheck ? 'department/area' : 'vacant room'} check on Floor ${cleanFloor} (${roomsJoinedAr}) at ${checkedAtRiyadh}.`,
      read: false,
      createdAt: nowIso,
    };

    const nextState = updateLocalState((prev) => ({
      ...prev,
      notifications: [quickNotif, ...prev.notifications],
    }));

    if (writeRes.ok && !writeRes.queuedOffline) {
      void trackCloudWrite(
        saveNotificationsToFirestore([quickNotif], nextState, activeUser.id),
        false
      );
    }

    pushToast(
      state.lang === 'ar'
        ? `تم تسجيل ${isP12Floor ? 'فحص نقاط خريطة الهروب' : isNonGuestCheck ? 'فحص الموقع' : 'فحص الغرفة الشاغرة'} بنجاح وإشعار المشرف — طابق ${cleanFloor} (${roomsJoinedAr}).`
        : `${isP12Floor ? 'Map point' : isNonGuestCheck ? 'Area' : 'Vacant room'} check saved & Supervisor notified — Floor ${cleanFloor} (${roomsJoinedAr}).`,
      'success'
    );

    return { ok: true };
  };

  const handleResetFloorRoomMapCheck = async (
    floor: string,
    roomKey: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (
      !activeUser ||
      (!isSystemAdmin(activeUser) && !hasSupervisorRole(activeUser))
    ) {
      return {
        ok: false,
        error:
          state.lang === 'ar'
            ? 'إعادة فتح الغرفة للفحص متاحة للمشرفين ومدير السلامة فقط.'
            : 'Resetting a checked room is restricted to Supervisors and Safety Manager.',
      };
    }
    const cleanFloor = String(floor || '').trim().toUpperCase();
    const cleanRoom = String(roomKey || '').trim();
    const validFloorTokens = new Set(getRoomNumbersForFloor(cleanFloor));
    if (!cleanFloor || !validFloorTokens.has(cleanRoom)) {
      return {
        ok: false,
        error:
          state.lang === 'ar'
            ? 'رقم الغرفة أو الطابق غير صالح.'
            : 'Invalid floor or room token.',
      };
    }

    const actorBadge = activeUser.loginId || activeUser.id;
    const actorNameAr =
      getLocalizedUserName(activeUser, 'ar') || activeUser.name;
    const res = await trackCloudWrite(
      resetFloorRoomMapCheckInFirestore({
        floor: cleanFloor,
        roomKey: cleanRoom,
        actorId: actorBadge,
        actorName: actorNameAr,
      })
    );

    if (!res.ok) {
      const errMsg = (res as { permissionDenied?: boolean }).permissionDenied
        ? 'تعذر إعادة الفتح: لا توجد صلاحية لتعديل سجل خريطة الهروب.'
        : 'تعذر إعادة فتح الموقع للفحص حالياً. يرجى المحاولة مجدداً.';
      pushToast(errMsg, 'warning');
      return { ok: false, error: errMsg };
    }

    const label = getRoomOrFacilityDisplayLabel(cleanFloor, cleanRoom);
    pushToast(
      state.lang === 'ar'
        ? `تمت إزالة علامة (✓) وإعادة فتح «${label}» في الطابق ${cleanFloor} لإعادة الفحص.`
        : `Cleared (✓) and reset "${label}" on Floor ${cleanFloor} for re-inspection.`,
      'success'
    );
    return { ok: true };
  };

  const handleConfirmReport = (
    reportId: string,
    supervisorNote: string,
    supervisorSignature?: string,
    supervisorStamp?: OfficialApprovalStamp
  ) => {
    if (!activeUser || (!hasSupervisorRole(activeUser) && !isSystemAdmin(activeUser))) return;
    const target = stateRef.current.reports.find((r) => r.id === reportId);
    if (!target) return;
    if (isRecordLockedAfterApproval(target) && !canUnlockApprovedRecord(activeUser)) {
      pushToast(
        state.lang === 'ar'
          ? 'هذا السجل معتمد ومقفل نهائياً من مدير السلامة.'
          : 'This record is finally approved and locked.',
        'warning'
      );
      return;
    }
    if (!isReportPendingSupervisorReview(target)) {
      return;
    }

    const nowIso = new Date().toISOString();
    const approvalTrack = classifyReportApprovalTrack(target);
    const isRoutineDirect = approvalTrack === 'routine';

    const employeeAccount = stateRef.current.users.find(
      (u) => u.id === target.createdById
    );
    const employeeBadge =
      target.createdByLoginId || employeeAccount?.loginId || target.createdById;
    const supervisorBadge = activeUser.loginId || activeUser.id;
    const supervisorNameAr =
      getLocalizedUserName(activeUser, 'ar') || activeUser.name;

    const cleanNote =
      normalizeInput(supervisorNote) ||
      (isRoutineDirect
        ? state.lang === 'ar'
          ? `تم الاعتماد المباشر للبلاغ الروتيني دون تصعيد — الموظف: ${target.createdByName} (رقم ${employeeBadge}) · المشرف: ${supervisorNameAr} (رقم ${supervisorBadge}).`
          : `Routine report directly approved without escalation — Officer: ${target.createdByName} (#${employeeBadge}) · Supervisor: ${activeUser.name} (#${supervisorBadge}).`
        : state.lang === 'ar'
          ? 'تم تأكيد البلاغ عالي الخطورة / الطوارئ من المشرف ورفعه للختم النهائي لمدير السلامة.'
          : 'High-risk / emergency report confirmed by Safety Supervisor and escalated for Safety Manager final seal.');

    const appliedSupervisorStamp =
      supervisorStamp || buildOfficialStamp(activeUser, 'supervisor', nowIso);

    const supervisorLogEntry: ReportUpdateLogEntry = {
      id: `LOG-${Date.now()}-SUP-${Math.random().toString(36).slice(2, 5)}`,
      action: isRoutineDirect
        ? `اعتماد مباشر (بلاغ روتيني دون تصعيد) — الموظف: ${target.createdByName} (#${employeeBadge}) · المشرف: ${supervisorNameAr} (#${supervisorBadge})`
        : 'تأكيد المشرف (عالي الخطورة / طوارئ) — بانتظار الختم النهائي لمدير السلامة',
      actorId: activeUser.id,
      actorName: supervisorNameAr,
      actorRoleAr: getRoleLabel('ar', activeUser.role),
      timestamp: nowIso,
      riyadhTimestamp: formatMakkahTimestamp(nowIso, true),
      note: cleanNote,
    };

    const updatedReport: HseReport = isRoutineDirect
      ? {
          ...target,
          approvalTrack: 'routine',
          status: 'approved',
          createdByLoginId: employeeBadge,
          supervisorNotes: cleanNote,
          supervisorSignature: supervisorSignature || target.supervisorSignature,
          supervisorStamp: appliedSupervisorStamp,
          reviewedById: activeUser.id,
          reviewedByLoginId: supervisorBadge,
          reviewedByName: activeUser.name,
          reviewedAt: nowIso,
          supervisorApprovedAt: nowIso,
          approvedAt: nowIso,
          updatedAt: nowIso,
          managerNotified: false,
          managerNotifiedAt: '',
          managerApprovedAt: undefined,
          managerApprovedBy: undefined,
          managerStamp: undefined,
          managerNotes: undefined,
          locked: true,
          updateHistory: [...(target.updateHistory || []), supervisorLogEntry],
        }
      : {
          ...target,
          approvalTrack: 'emergency_entrapment',
          status: 'pending_manager',
          createdByLoginId: employeeBadge,
          supervisorNotes: cleanNote,
          supervisorSignature: supervisorSignature || target.supervisorSignature,
          supervisorStamp: appliedSupervisorStamp,
          reviewedById: activeUser.id,
          reviewedByLoginId: supervisorBadge,
          reviewedByName: activeUser.name,
          reviewedAt: nowIso,
          supervisorApprovedAt: nowIso,
          updatedAt: nowIso,
          managerNotified: true,
          managerNotifiedAt: nowIso,
          managerApprovedAt: undefined,
          managerApprovedBy: undefined,
          managerStamp: undefined,
          managerNotes: undefined,
          locked: false,
          updateHistory: [...(target.updateHistory || []), supervisorLogEntry],
        };

    const confirmReportRecipients = buildTargetedRecipientIds(
      stateRef.current.users,
      isRoutineDirect
        ? [target.createdById, activeUser]
        : [
            target.createdById,
            activeUser,
            ...resolveManagementApprovalRecipientTokens(stateRef.current.users),
          ]
    );

    const newNotifs: HseNotification[] = [
      isRoutineDirect
        ? {
            id: `NTF-${Date.now()}-RTN-${Math.random().toString(36).slice(2, 5)}`,
            targetRole: 'officer',
            targetUserId: target.createdById,
            recipientIds: confirmReportRecipients,
            isGlobalEmergency: false,
            targetRoute: 'reports_archive',
            reportId: target.id,
            titleAr: `اعتماد مباشر لبلاغ روتيني: ${target.id}`,
            titleEn: `Routine Report Directly Approved: ${target.id}`,
            bodyAr: `اعتمد المشرف ${supervisorNameAr} (#${supervisorBadge}) بلاغك الروتيني (${target.title} — طابق ${target.floor}) مباشرة دون تصعيد بتدوين اسم ورقم الموظف (#${employeeBadge}) والمشرف.`,
            bodyEn: `Supervisor ${activeUser.name} (#${supervisorBadge}) directly approved your routine report (${target.title} — Floor ${target.floor}) without escalation.`,
            read: false,
            createdAt: nowIso,
          }
        : {
            id: `NTF-${Date.now()}-CF-${Math.random().toString(36).slice(2, 5)}`,
            targetRole: 'manager',
            targetUserId: target.createdById,
            recipientIds: confirmReportRecipients,
            isGlobalEmergency: false,
            targetRoute: 'final_reports',
            reportId: target.id,
            titleAr: `بلاغ طوارئ / احتجاز مؤكد من المشرف بانتظار ختم مدير السلامة: ${target.id}`,
            titleEn: `Emergency/Entrapment Report Confirmed — Awaiting Safety Manager Seal: ${target.id}`,
            bodyAr: `قام المشرف ${supervisorNameAr} (#${supervisorBadge}) بتأكيد بلاغ (${target.title} — طابق ${target.floor}) ورفعه لمدير السلامة للختم النهائي: ${cleanNote}`,
            bodyEn: `Supervisor ${activeUser.name} (#${supervisorBadge}) confirmed (${target.title} — Floor ${target.floor}) and escalated it to the Safety Manager for final seal: ${cleanNote}`,
            read: false,
            createdAt: nowIso,
          },
    ];

    const next = updateLocalState((prev) => ({
      ...prev,
      reports: prev.reports.map((r) => (r.id === reportId ? updatedReport : r)),
      notifications: [...newNotifs, ...prev.notifications],
    }));
    if (supervisorSignature && supervisorSignature.startsWith('data:image/')) {
      void syncReportAndNotifications(updatedReport, newNotifs, next);
    } else {
      const reportPatch: Partial<HseReport> = isRoutineDirect
        ? {
            approvalTrack: 'routine',
            status: 'approved',
            createdByLoginId: employeeBadge,
            supervisorNotes: cleanNote,
            supervisorStamp: appliedSupervisorStamp,
            reviewedById: activeUser.id,
            reviewedByLoginId: supervisorBadge,
            reviewedByName: activeUser.name,
            reviewedAt: nowIso,
            supervisorApprovedAt: nowIso,
            approvedAt: nowIso,
            updatedAt: nowIso,
            managerNotified: false,
            managerNotifiedAt: '',
            locked: true,
          }
        : {
            approvalTrack: 'emergency_entrapment',
            status: 'pending_manager',
            createdByLoginId: employeeBadge,
            supervisorNotes: cleanNote,
            supervisorStamp: appliedSupervisorStamp,
            reviewedById: activeUser.id,
            reviewedByLoginId: supervisorBadge,
            reviewedByName: activeUser.name,
            reviewedAt: nowIso,
            supervisorApprovedAt: nowIso,
            updatedAt: nowIso,
            managerNotified: true,
            managerNotifiedAt: nowIso,
            locked: false,
          };
      void syncReportPatchAndNotifications(
        reportId,
        reportPatch,
        newNotifs,
        next,
        supervisorLogEntry
      );
    }

    pushToast(
      state.lang === 'ar'
        ? isRoutineDirect
          ? `تم اعتماد البلاغ الروتيني مباشرة بتدوين اسم ورقم الموظف (#${employeeBadge}) والمشرف (#${supervisorBadge}) دون تصعيد.`
          : 'تم تأكيد بلاغ الطوارئ / الاحتجاز وإشعار مدير السلامة للختم النهائي.'
        : isRoutineDirect
          ? `Routine report directly approved with Officer (#${employeeBadge}) and Supervisor (#${supervisorBadge}) details without escalation.`
          : 'Emergency/entrapment report confirmed and Safety Manager notified for final seal.',
      'success'
    );
  };

  const handleReturnReport = (reportId: string, supervisorNote: string) => {
    if (!activeUser || !hasSupervisorRole(activeUser)) return;
    const target = stateRef.current.reports.find((r) => r.id === reportId);
    if (!target) return;
    if (isRecordLockedAfterApproval(target) && !canUnlockApprovedRecord(activeUser)) {
      pushToast(
        state.lang === 'ar'
          ? 'هذا السجل معتمد ومقفل نهائياً من مدير السلامة ولا يمكن إعادته.'
          : 'This record is finally approved and locked by the Safety Manager.',
        'warning'
      );
      return;
    }
    const nowIso = new Date().toISOString();
    const cleanNote =
      normalizeInput(supervisorNote) ||
      (state.lang === 'ar'
        ? 'أُعيد لاستكمال الملاحظات الميدانية.'
        : 'Returned for additional field notes.');

    const updatedReport: HseReport = {
      ...target,
      status: 'open',
      supervisorNotes: cleanNote,
      reviewedByName: activeUser.name,
      reviewedAt: nowIso,
      updatedAt: nowIso,
      managerNotified: false,
    };

    const returnReportRecipients = buildTargetedRecipientIds(
      stateRef.current.users,
      [
        target.createdById,
        activeUser,
        ...resolveSafetyManagerRecipientTokens(stateRef.current.users),
      ]
    );

    const newNotif: HseNotification = {
      id: `NTF-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      targetRole: 'officer',
      targetUserId: target.createdById,
      recipientIds: returnReportRecipients,
      isGlobalEmergency: false,
      targetRoute: 'reports_archive',
      reportId,
      titleAr: `تقرير معاد بملاحظات المشرف: ${reportId}`,
      titleEn: `Report Returned with Supervisor Notes: ${reportId}`,
      bodyAr: `أعاد المشرف ${activeUser.name} (${target.title || reportId}): ${cleanNote}`,
      bodyEn: `Supervisor ${activeUser.name} returned (${target.title || reportId}): ${cleanNote}`,
      read: false,
      createdAt: nowIso,
    };

    const next = updateLocalState((prev) => ({
      ...prev,
      reports: prev.reports.map((r) => (r.id === reportId ? updatedReport : r)),
      notifications: [newNotif, ...prev.notifications],
    }));
    void syncReportPatchAndNotifications(
      reportId,
      {
        status: 'open',
        supervisorNotes: cleanNote,
        reviewedByName: activeUser.name,
        reviewedAt: nowIso,
        updatedAt: nowIso,
        managerNotified: false,
      },
      [newNotif],
      next
    );

    pushToast(
      state.lang === 'ar'
        ? 'تمت إعادة التقرير للموظف بملاحظات.'
        : 'Report returned to officer with notes.',
      'info'
    );
  };

  const handleConfirmTask = async (taskId: string, supervisorNote: string) => {
    if (!activeUser || (!isSystemAdmin(activeUser) && !hasSupervisorRole(activeUser))) return;
    const targetTask = stateRef.current.tasks.find((tk) => tk.id === taskId);
    if (!targetTask) return;
    if (
      !isSystemAdmin(activeUser) &&
      hasSupervisorRole(activeUser) &&
      isTaskAssignedToUser(targetTask, activeUser)
    ) {
      pushToast(
        state.lang === 'ar'
          ? 'لا يمكن للمشرف اعتماد وإغلاق مهمة مسندة إليه مباشرة — يرجى تنفيذ وإرسال المهمة أولاً لرفعها لمراجعة مدير السلامة.'
          : 'Supervisors cannot directly approve tasks assigned to themselves — please submit execution first for Safety Manager review.',
        'warning'
      );
      return;
    }
    const nowIso = new Date().toISOString();
    const isManagerFinalApproval = isExclusiveSafetyManager(
      activeUser,
      isPreviewMode
    );
    const actorNameAr =
      getLocalizedUserName(activeUser, 'ar') || activeUser.name;
    const actorBadge = activeUser.loginId || activeUser.id;
    const makkahTimestamp = formatMakkahTimestamp(nowIso, true);

    const userProvidedNote = normalizeInput(supervisorNote);
    const supervisorAttributionSuffix =
      state.lang === 'ar'
        ? `المشرف: ${actorNameAr} (رقم ${actorBadge}) · ${makkahTimestamp}`
        : `Supervisor: ${activeUser.name} (#${actorBadge}) · ${makkahTimestamp}`;
    const cleanNote = isManagerFinalApproval
      ? userProvidedNote ||
        (state.lang === 'ar'
          ? 'تم التحقق والاعتماد النهائي وإغلاق المهمة رسمياً من مدير السلامة.'
          : 'Verified and officially approved by Safety Manager.')
      : userProvidedNote
        ? `${userProvidedNote} — (${supervisorAttributionSuffix})`
        : state.lang === 'ar'
          ? `تم اعتماد وإغلاق المهمة الميدانية مباشرة دون تصعيد — ${supervisorAttributionSuffix}.`
          : `Field task directly approved and closed without escalation — ${supervisorAttributionSuffix}.`;

    const targetIds = resolveTaskAssigneeUserIds(
      targetTask,
      stateRef.current.users
    );
    const appreciation = isManagerFinalApproval
      ? pickRotatingManagerApprovalAppreciation()
      : null;

    // Routine field task confirmation closes directly at the Supervisor (status: 'approved')
    // and notifies ONLY the assigned employee(s) + confirming reviewer (NEVER Safety Manager).
    const confirmTaskRecipients = buildTargetedRecipientIds(
      stateRef.current.users,
      [...targetIds, activeUser]
    );

    const confirmNotifs: HseNotification[] = [
      {
        id: `NTF-${Date.now()}-CF-${Math.random().toString(36).slice(2, 5)}`,
        targetRole: 'officer',
        targetUserId: targetIds[0],
        targetUserIds: targetIds,
        recipientIds: confirmTaskRecipients,
        isGlobalEmergency: false,
        targetRoute: 'tasks',
        reportId: taskId,
        titleAr: isManagerFinalApproval
          ? `اعتماد وإغلاق المهمة الميدانية: ${taskId}`
          : `اعتماد وإغلاق المهمة الميدانية من المشرف: ${taskId}`,
        titleEn: isManagerFinalApproval
          ? `Field Task Approved & Closed: ${taskId}`
          : `Field Task Approved & Closed by Supervisor: ${taskId}`,
        bodyAr: isManagerFinalApproval
          ? appreciation
            ? `اعتمد ${actorNameAr} (#${actorBadge}) إنجاز وإغلاق (${targetTask.title || taskId}): ${cleanNote}\n${appreciation.ar}`
            : `اعتمد ${actorNameAr} (#${actorBadge}) إنجاز وإغلاق (${targetTask.title || taskId}): ${cleanNote}`
          : `اعتمد المشرف ${actorNameAr} (رقم ${actorBadge}) إنجاز وإغلاق مهمتك (${targetTask.title || taskId}) نهائياً بتاريخ ${makkahTimestamp} وتم احتسابها في مؤشرات أدائك الشهرية.`,
        bodyEn: isManagerFinalApproval
          ? appreciation
            ? `${activeUser.name} (#${actorBadge}) approved and closed (${targetTask.title || taskId}): ${cleanNote}\n${appreciation.en}`
            : `${activeUser.name} (#${actorBadge}) approved and closed (${targetTask.title || taskId}): ${cleanNote}`
          : `Supervisor ${activeUser.name} (#${actorBadge}) approved and closed your task (${targetTask.title || taskId}) at ${makkahTimestamp}; counted immediately in your monthly KPIs.`,
        read: false,
        createdAt: nowIso,
      },
    ];

    const updatedTask: HseTask = isManagerFinalApproval
      ? {
          ...targetTask,
          status: 'approved',
          reviewedById: targetTask.reviewedById || activeUser.id,
          reviewedByLoginId: targetTask.reviewedByLoginId || actorBadge,
          reviewedByName: targetTask.reviewedByName || activeUser.name,
          reviewedAt: targetTask.reviewedAt || nowIso,
          approvedAt: nowIso,
          managerNotes: cleanNote,
          managerApprovedBy: `${actorNameAr} — مدير السلامة`,
          managerApprovedAt: nowIso,
          managerStamp: buildOfficialStamp(activeUser, 'executive', nowIso),
          locked: true,
          updatedAt: nowIso,
        }
      : {
          ...targetTask,
          status: 'approved',
          supervisorNotes: cleanNote,
          reviewedById: activeUser.id,
          reviewedByLoginId: actorBadge,
          reviewedByName: activeUser.name,
          reviewedAt: nowIso,
          approvedAt: nowIso,
          supervisorStamp: buildOfficialStamp(activeUser, 'supervisor', nowIso),
          managerNotes: undefined,
          managerApprovedBy: undefined,
          managerApprovedAt: undefined,
          managerStamp: undefined,
          locked: true,
          updatedAt: nowIso,
        };

    const next = updateLocalState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((tk) => (tk.id === taskId ? updatedTask : tk)),
      notifications: [...confirmNotifs, ...prev.notifications],
    }));
    const taskConfirmPatch: Partial<HseTask> = isManagerFinalApproval
      ? {
          status: 'approved',
          reviewedById: updatedTask.reviewedById,
          reviewedByLoginId: updatedTask.reviewedByLoginId,
          reviewedByName: updatedTask.reviewedByName,
          reviewedAt: updatedTask.reviewedAt,
          approvedAt: nowIso,
          managerNotes: cleanNote,
          managerApprovedBy: updatedTask.managerApprovedBy,
          managerApprovedAt: nowIso,
          managerStamp: updatedTask.managerStamp,
          locked: true,
          updatedAt: nowIso,
        }
      : {
          status: 'approved',
          supervisorNotes: cleanNote,
          reviewedById: activeUser.id,
          reviewedByLoginId: actorBadge,
          reviewedByName: activeUser.name,
          reviewedAt: nowIso,
          approvedAt: nowIso,
          supervisorStamp: updatedTask.supervisorStamp,
          locked: true,
          updatedAt: nowIso,
        };
    const writeRes = await syncTaskPatchAndNotifications(
      taskId,
      taskConfirmPatch,
      confirmNotifs,
      next
    );

    // Real-time Escape Route patrol sync: when a supervisor/manager approves a
    // room-map check task, immediately confirm its checked rooms in `room_map_checks/{floor}`
    // so other supervisors' patrol views update in real time and hide/mark them finished.
    const approvedRoomMeta = targetTask.roomMapCheckTask;
    if (
      approvedRoomMeta &&
      approvedRoomMeta.completedResults &&
      Object.keys(approvedRoomMeta.completedResults).length > 0
    ) {
      const originalInspectorName =
        targetTask.assignedToName ||
        (targetTask.assignedToNames && targetTask.assignedToNames[0]) ||
        actorNameAr;
      const originalInspectorId =
        targetTask.assignedToId ||
        (targetTask.assignedToIds && targetTask.assignedToIds[0]) ||
        actorBadge;
      void patchFloorRoomMapChecksInFirestore({
        floor: approvedRoomMeta.floor,
        roomUpdates: approvedRoomMeta.completedResults,
        actorId: actorBadge,
        actorName: actorNameAr,
        checkedById: originalInspectorId,
        checkedByName: originalInspectorName,
        approvedById: actorBadge,
        approvedByName: actorNameAr,
        approvedAt: nowIso,
        taskId: targetTask.id,
        checkedAtRiyadh: makkahTimestamp,
        source: 'task',
        supervisorConfirmStatus: 'confirmed',
      });
    }

    if (writeRes.ok) {
      pushToast(
        isManagerFinalApproval
          ? state.lang === 'ar'
            ? 'تم اعتماد وإغلاق المهمة رسمياً في السحابة.'
            : 'Task approved and closed in cloud.'
          : state.lang === 'ar'
            ? `تم اعتماد وإغلاق المهمة نهائياً من المشرف (${actorNameAr} #${actorBadge}) واحتسابها في مؤشرات الأداء.`
            : `Task approved and closed directly by Supervisor (${activeUser.name} #${actorBadge}) and counted in KPIs.`,
        'success'
      );
    }
  };

  const handleReturnTask = async (taskId: string, supervisorNote: string) => {
    if (
      !activeUser ||
      (!isSystemAdmin(activeUser) &&
        !hasSupervisorRole(activeUser) &&
        !canUnlockApprovedRecord(activeUser))
    ) {
      return;
    }
    const targetTask = stateRef.current.tasks.find((tk) => tk.id === taskId);
    if (!targetTask) return;

    const targetProgress = getTaskConfirmationProgress(
      targetTask,
      stateRef.current.users
    );
    const hasMissingAssigneeConfirmation =
      targetProgress.total > 0 && !targetProgress.allConfirmed;

    if (
      isRecordLockedAfterApproval(targetTask) &&
      !canUnlockApprovedRecord(activeUser) &&
      !hasMissingAssigneeConfirmation
    ) {
      pushToast(
        state.lang === 'ar'
          ? 'هذه المهمة معتمدة ومقفلة نهائياً ولا يمكن إعادتها إلا من مدير السلامة أو الدعم الفني.'
          : 'This task is finally approved and locked; only Safety Manager or Technical Support can reopen it.',
        'warning'
      );
      return;
    }
    const nowIso = new Date().toISOString();
    const cleanNote =
      normalizeInput(supervisorNote) ||
      (hasMissingAssigneeConfirmation
        ? state.lang === 'ar'
          ? 'أُعيدت المهمة للموظف المُكلَّف لعدم وجود اعتماد/تنفيذ الموظف على الطلب.'
          : 'Task reopened and returned for pending employee confirmation.'
        : state.lang === 'ar'
          ? 'أُعيدت المهمة لاستكمال التنفيذ الميداني.'
          : 'Task returned to assignee for further action.');

    const targetIds = resolveTaskAssigneeUserIds(
      targetTask,
      stateRef.current.users
    );

    const returnTaskRecipients = buildTargetedRecipientIds(
      stateRef.current.users,
      [
        ...targetIds,
        activeUser,
        ...resolveActiveShiftSupervisors(
          stateRef.current.users,
          stateRef.current.shiftAttendances,
          targetTask.shift
        ),
        ...resolveSafetyManagerRecipientTokens(stateRef.current.users),
      ]
    );

    const returnNotifs: HseNotification[] = [
      {
        id: `NTF-${Date.now()}-RT-${Math.random().toString(36).slice(2, 5)}`,
        targetRole: 'officer',
        targetUserId: targetIds[0],
        targetUserIds: targetIds,
        recipientIds: returnTaskRecipients,
        isGlobalEmergency: false,
        targetRoute: 'tasks',
        reportId: taskId,
        titleAr: hasMissingAssigneeConfirmation
          ? `إعادة مهمة لاعتماد الموظف: ${taskId}`
          : `إعادة مهمة للمُكلَّف: ${taskId}`,
        titleEn: hasMissingAssigneeConfirmation
          ? `Task Returned for Employee Confirmation: ${taskId}`
          : `Task Returned to Assignee: ${taskId}`,
        bodyAr: `أعاد ${activeUser.name} المهمة (${targetTask.title || taskId}): ${cleanNote}`,
        bodyEn: `${activeUser.name} returned task (${targetTask.title || taskId}): ${cleanNote}`,
        read: false,
        createdAt: nowIso,
      },
    ];

    const resetEntries = resolveTaskAssigneeEntries(
      targetTask,
      stateRef.current.users
    );
    const existingConfirmations = targetTask.assigneeConfirmations || {};
    const resetConfirmations: NonNullable<HseTask['assigneeConfirmations']> = {};
    for (const entry of resetEntries) {
      const existingEntry = existingConfirmations[entry.key];
      if (hasMissingAssigneeConfirmation && existingEntry?.confirmed) {
        resetConfirmations[entry.key] = existingEntry;
      } else {
        resetConfirmations[entry.key] = {
          name: entry.name,
          confirmed: false,
          executionNote: '',
        };
      }
    }

    const updatedTask: HseTask = {
      ...targetTask,
      status: 'open',
      locked: false,
      approvedAt: undefined,
      managerApprovedAt: undefined,
      managerApprovedBy: undefined,
      managerNotes: undefined,
      managerStamp: undefined,
      supervisorStamp: undefined,
      assigneeConfirmations:
        Object.keys(resetConfirmations).length > 0
          ? resetConfirmations
          : targetTask.assigneeConfirmations,
      completionNotes:
        hasMissingAssigneeConfirmation && targetProgress.confirmedCount > 0
          ? targetTask.completionNotes
          : '',
      supervisorNotes: cleanNote,
      reviewedByName: activeUser.name,
      updatedAt: nowIso,
    };

    const next = updateLocalState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((tk) => (tk.id === taskId ? updatedTask : tk)),
      notifications: [...returnNotifs, ...prev.notifications],
    }));
    const writeRes = await syncTaskPatchAndNotifications(
      taskId,
      {
        status: 'open',
        locked: false,
        assigneeConfirmations: updatedTask.assigneeConfirmations,
        completionNotes: updatedTask.completionNotes,
        supervisorNotes: cleanNote,
        reviewedByName: activeUser.name,
        updatedAt: nowIso,
      },
      returnNotifs,
      next,
      [
        'approvedAt',
        'managerApprovedAt',
        'managerApprovedBy',
        'managerNotes',
        'managerStamp',
        'supervisorStamp',
        'isLocked',
      ]
    );

    if (writeRes.ok) {
      pushToast(
        state.lang === 'ar'
          ? 'تمت إعادة المهمة للموظف وحفظ التحديث.'
          : 'Task returned to officer and saved.',
        'info'
      );
    }
  };

  const handleSubmitIncidentInvestigation = async (
    payload: IncidentInvestigationSubmitPayload
  ): Promise<HseReport | null> => {
    if (!activeUser || !canAccessIncidentInvestigation(activeUser)) {
      pushToast(
        'صلاحية إنشاء تقرير التحقيق في الحادث مخصصة لمشرفي الورديات ومدير السلامة فقط.',
        'warning'
      );
      return null;
    }

    const existingToEdit = payload.editingReportId
      ? stateRef.current.reports.find((r) => r.id === payload.editingReportId)
      : undefined;
    const isResubmissionEdit = Boolean(existingToEdit);

    const fingerprint = [
      isResubmissionEdit ? `investigation-edit-${existingToEdit!.id}` : 'investigation',
      activeUser.id,
      String(payload.title || '').trim(),
      payload.floor,
      payload.area,
    ].join('|');
    return runDeduplicatedSubmission(fingerprint, async () => {
    const nowIso = new Date().toISOString();
    const riyadhTs = formatMakkahTimestamp(nowIso, true);
    const makkahYear = getMakkahCurrentYear();
    const reportId = existingToEdit
      ? existingToEdit.id
      : allocateLocalInvestigationId(
          stateRef.current.reports.map((r) => r.id),
          makkahYear
        );

    const isManagerActor = isExclusiveSafetyManager(activeUser, isPreviewMode);
    const immediateApprove =
      isManagerActor && payload.approveImmediatelyByManager;

    const actorNameAr =
      getLocalizedUserName(activeUser, 'ar')
        .replace(/\s*\|\s*[A-Za-z][^|]*$/g, '')
        .trim() || activeUser.name;
    const actorRoleAr = getRoleLabel('ar', activeUser.role);

    const preparerStamp =
      existingToEdit?.preparerStamp ||
      buildOfficialStamp(activeUser, 'preparer', nowIso);
    const supervisorStamp = !isManagerActor
      ? buildOfficialStamp(activeUser, 'supervisor', nowIso)
      : existingToEdit?.supervisorStamp;
    const managerStamp = immediateApprove
      ? buildOfficialStamp(activeUser, 'executive', nowIso)
      : undefined;

    const officialManagerLabel = `${actorNameAr} — مدير السلامة`;
    const effectiveSupervisorSig = !isManagerActor
      ? payload.signatureDataUrl ||
        existingToEdit?.supervisorSignature ||
        existingToEdit?.investigationData?.supervisorSignature ||
        undefined
      : existingToEdit?.supervisorSignature ||
        existingToEdit?.investigationData?.supervisorSignature ||
        undefined;

    const enrichedInvestigationData = {
      ...payload.investigationData,
      preparerName:
        existingToEdit?.investigationData?.preparerName || actorNameAr,
      preparerRoleAr:
        existingToEdit?.investigationData?.preparerRoleAr || actorRoleAr,
      preparedDateMakkah:
        existingToEdit?.investigationData?.preparedDateMakkah || riyadhTs,
      ...(!isManagerActor
        ? {
            supervisorVerifiedBy: actorNameAr,
            supervisorVerifiedAt: riyadhTs,
            supervisorSignature: effectiveSupervisorSig,
          }
        : {
            supervisorVerifiedBy:
              existingToEdit?.investigationData?.supervisorVerifiedBy,
            supervisorVerifiedAt:
              existingToEdit?.investigationData?.supervisorVerifiedAt,
            supervisorSignature: effectiveSupervisorSig,
          }),
      managerApprovedBy: immediateApprove ? officialManagerLabel : undefined,
      managerApprovedAt: immediateApprove ? riyadhTs : undefined,
      managerSignature:
        immediateApprove && payload.signatureDataUrl
          ? payload.signatureDataUrl
          : undefined,
    };

    const actionLog: ReportUpdateLogEntry = {
      id: `LOG-${Date.now()}-INV-${Math.random().toString(36).slice(2, 5)}`,
      action: isResubmissionEdit
        ? immediateApprove
          ? 'تعديل واعتماد نهائي لتقرير التحقيق في الحادث من مدير السلامة'
          : 'تعديل وإعادة إرسال تقرير التحقيق بعد التصحيح إلى مدير السلامة'
        : immediateApprove
          ? 'إنشاء واعتماد نهائي مباشر لتقرير التحقيق في الحادث من مدير السلامة'
          : 'إنشاء وتحقق مشرف الوردية — رفع تقرير التحقيق مباشرة لاعتماد مدير السلامة',
      actorId: activeUser.id,
      actorName: actorNameAr,
      actorRoleAr,
      timestamp: nowIso,
      riyadhTimestamp: riyadhTs,
    };

    const newReport: HseReport = {
      ...(existingToEdit ? existingToEdit : {}),
      id: reportId,
      category: 'incident',
      approvalTrack: 'emergency_entrapment',
      title: payload.title.slice(0, 290),
      floor: payload.floor || 'P11',
      area: payload.area || 'فندق بولمان زمزم مكة',
      severity: payload.severity || 'high',
      status: immediateApprove ? 'approved' : 'pending_manager',
      notes: payload.notes,
      photos: payload.photos,
      createdById: existingToEdit?.createdById || activeUser.id,
      createdByLoginId: existingToEdit?.createdByLoginId || activeUser.loginId,
      createdByName: existingToEdit?.createdByName || actorNameAr,
      createdAt: existingToEdit?.createdAt || nowIso,
      updatedAt: nowIso,
      supervisorNotes: !isManagerActor
        ? isResubmissionEdit
          ? 'تم تعديل واستكمال ملاحظات مدير السلامة وإعادة إرسال تقرير التحقيق للاعتماد النهائي.'
          : 'تم التحقق الميداني من مشرف الوردية ورفع تقرير التحقيق مباشرة للاعتماد النهائي لمدير السلامة.'
        : existingToEdit?.supervisorNotes || '',
      supervisorSignature: effectiveSupervisorSig,
      ...(!isManagerActor
        ? {
            reviewedById: activeUser.id,
            reviewedByLoginId: activeUser.loginId,
            reviewedByName: actorNameAr,
            reviewedAt: nowIso,
          }
        : {
            reviewedById: existingToEdit?.reviewedById,
            reviewedByLoginId: existingToEdit?.reviewedByLoginId,
            reviewedByName: existingToEdit?.reviewedByName || '',
            reviewedAt: existingToEdit?.reviewedAt || '',
          }),
      approvedAt: immediateApprove ? nowIso : undefined,
      managerNotified: true,
      managerNotifiedAt: nowIso,
      managerSignature:
        immediateApprove && payload.signatureDataUrl
          ? payload.signatureDataUrl
          : undefined,
      managerNotes: immediateApprove
        ? 'تم إعداد واعتماد تقرير التحقيق في الحادث نهائياً من مدير السلامة.'
        : undefined,
      managerApprovedBy: immediateApprove ? officialManagerLabel : undefined,
      managerApprovedAt: immediateApprove ? nowIso : undefined,
      managerReturnedAt: undefined,
      managerReturnedBy: undefined,
      locked: immediateApprove,
      preparerStamp,
      supervisorStamp,
      managerStamp,
      updateHistory: [...(existingToEdit?.updateHistory || []), actionLog],
      investigationData: enrichedInvestigationData,
    };

    const next = updateLocalState((prev) => ({
      ...prev,
      reports: isResubmissionEdit
        ? prev.reports.map((r) => (r.id === reportId ? newReport : r))
        : [newReport, ...prev.reports],
    }));

    // Strictly ONE Firestore write on submit (updates the exact same doc ID on edit/resubmit)
    let savedReport: HseReport = newReport;
    const writeRes = await trackCloudWrite(
      saveReportToFirestore(newReport, next, activeUser.id).then(
        ({ result, report: committed }) => {
          savedReport = committed;
          const mediaChanged =
            committed.photos.join('|') !== newReport.photos.join('|') ||
            committed.supervisorSignature !== newReport.supervisorSignature ||
            committed.managerSignature !== newReport.managerSignature;
          if (mediaChanged) {
            updateLocalState((prev) => ({
              ...prev,
              reports: prev.reports.map((r) =>
                r.id === committed.id
                  ? {
                      ...r,
                      photos: committed.photos,
                      supervisorSignature: committed.supervisorSignature,
                      managerSignature: committed.managerSignature,
                    }
                  : r
              ),
            }));
          }
          return result;
        }
      )
    );

    if (writeRes.ok) {
      // Notify Safety Manager in real time once the investigation document is persisted
      if (!immediateApprove && !writeRes.queuedOffline) {
        const invRecipients = buildTargetedRecipientIds(
          stateRef.current.users,
          [
            activeUser,
            ...resolveManagementApprovalRecipientTokens(stateRef.current.users),
          ]
        );
        const invNotif: HseNotification = {
          id: `NTF-INV-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          targetRole: 'manager',
          recipientIds: invRecipients,
          isGlobalEmergency: false,
          targetRoute: 'final_reports',
          reportId: savedReport.id,
          priority: 'urgent',
          titleAr: isResubmissionEdit
            ? `إعادة إرسال تقرير تحقيق بعد التصحيح: ${savedReport.id}`
            : `تقرير تحقيق في حادث بانتظار اعتماد مدير السلامة: ${savedReport.id}`,
          titleEn: isResubmissionEdit
            ? `Revised Incident Investigation Resubmitted: ${savedReport.id}`
            : `Incident Investigation Awaiting Manager Approval: ${savedReport.id}`,
          bodyAr: isResubmissionEdit
            ? `قام ${actorNameAr} بتعديل وإعادة إرسال تقرير التحقيق في الحادث (${savedReport.title}) بعد التصحيح بانتظار اعتماد مدير السلامة (محمد العصيمي).`
            : `أعدّ ${actorNameAr} تقرير التحقيق في الحادث (${savedReport.title}) ورفعه للاعتماد والختم النهائي.`,
          bodyEn: isResubmissionEdit
            ? `${actorNameAr} revised and resubmitted Incident Investigation (${savedReport.title}) for Safety Manager approval.`
            : `${actorNameAr} submitted Incident Investigation (${savedReport.title}) for final Safety Manager approval.`,
          read: false,
          createdAt: nowIso,
        };
        knownNotificationIdsRef.current.add(invNotif.id);
        const nextWithNotif = updateLocalState((prev) => ({
          ...prev,
          notifications: [invNotif, ...prev.notifications],
        }));
        void trackCloudWrite(
          saveNotificationsToFirestore([invNotif], nextWithNotif, activeUser.id),
          false
        );
      }
      pushToast(
        isResubmissionEdit
          ? immediateApprove
            ? `تم تعديل واعتماد تقرير التحقيق (${reportId}) نهائياً بنجاح.`
            : `تم تعديل وإعادة إرسال تقرير التحقيق (${reportId}) بنجاح إلى مدير السلامة.`
          : immediateApprove
            ? `تم حفظ واعتماد تقرير التحقيق (${reportId}) نهائياً بنجاح.`
            : `تم حفظ تقرير التحقيق (${reportId}) ورفعه مباشرة للاعتماد النهائي لمدير السلامة.`,
        'success'
      );
    }

    return savedReport;
    });
  };

  const handleManagerApproveReport = (
    reportId: string,
    managerNotes: string,
    signatureDataUrl: string,
    managerStamp?: OfficialApprovalStamp
  ) => {
    if (!activeUser || !canStampOfficialManagerApproval) {
      pushToast(
        state.lang === 'ar'
          ? 'الاعتماد والختم النهائي حصري لحساب مدير السلامة فقط (غير متاح لحسابات الدعم الفني 0000 أو التجربة 9999 أو المشرفين).'
          : 'Final official approval and stamping is restricted exclusively to the Safety Manager account.',
        'warning'
      );
      return;
    }
    const target = stateRef.current.reports.find((r) => r.id === reportId);
    if (!target) return;
    if (
      isRecordLockedAfterApproval(target) &&
      !canUnlockApprovedRecord(activeUser)
    ) {
      pushToast(
        state.lang === 'ar'
          ? 'هذا التقرير معتمد ومقفل نهائياً من مدير السلامة ولا يمكن تعديله.'
          : 'This report is finally approved and locked by the Safety Manager.',
        'warning'
      );
      return;
    }
    const nowIso = new Date().toISOString();
    const riyadhTs = formatMakkahTimestamp(nowIso, true);
    const managerNameAr =
      getLocalizedUserName(activeUser, 'ar') || activeUser.name;
    const officialManagerLabel = `${managerNameAr} — مدير السلامة`;
    const cleanNotes =
      normalizeInput(managerNotes) ||
      (state.lang === 'ar'
        ? 'تم الاعتماد النهائي وختم السجل من مدير السلامة.'
        : 'Final executive approval granted by Safety Manager.');

    const appliedManagerStamp =
      managerStamp || buildOfficialStamp(activeUser, 'executive', nowIso);

    const managerLogEntry: ReportUpdateLogEntry = {
      id: `LOG-${Date.now()}-MGR-${Math.random().toString(36).slice(2, 5)}`,
      action: 'اعتماد وختم نهائي من مدير السلامة (مختوم من المدير)',
      actorId: activeUser.id,
      actorName: managerNameAr,
      actorRoleAr: 'مدير السلامة',
      timestamp: nowIso,
      riyadhTimestamp: riyadhTs,
      note: cleanNotes,
    };

    const updatedReport: HseReport = {
      ...target,
      status: 'approved',
      approvedAt: nowIso,
      managerNotes: cleanNotes,
      managerSignature: signatureDataUrl || target.managerSignature,
      managerStamp: appliedManagerStamp,
      managerApprovedBy: officialManagerLabel,
      managerApprovedAt: nowIso,
      locked: true,
      updatedAt: nowIso,
      updateHistory: [...(target.updateHistory || []), managerLogEntry],
      ...(target.investigationData
        ? {
            investigationData: {
              ...target.investigationData,
              managerApprovedBy: officialManagerLabel,
              managerApprovedAt: riyadhTs,
              managerSignature:
                signatureDataUrl || target.investigationData.managerSignature,
            },
          }
        : {}),
    };

    const appreciation = pickRotatingManagerApprovalAppreciation();
    const reviewingSupervisor = findSupervisorByName(
      stateRef.current.users,
      target.reviewedByName
    );
    const managerApprovalRecipients = buildTargetedRecipientIds(
      stateRef.current.users,
      [
        target.createdById,
        reviewingSupervisor,
        ...(reviewingSupervisor
          ? []
          : resolveActiveShiftSupervisors(
              stateRef.current.users,
              stateRef.current.shiftAttendances
            )),
        activeUser,
        ...resolveSafetyManagerRecipientTokens(stateRef.current.users),
      ]
    );

    const newNotifs: HseNotification[] = [
      {
        id: `NTF-${Date.now()}-MGRAPP-${Math.random().toString(36).slice(2, 5)}`,
        targetRole: 'officer',
        targetUserId: target.createdById,
        recipientIds: managerApprovalRecipients,
        isGlobalEmergency: false,
        targetRoute: 'reports_archive',
        reportId: target.id,
        titleAr: `اعتماد مدير السلامة النهائي: ${target.id}`,
        titleEn: `Safety Manager Final Approval: ${target.id}`,
        bodyAr: `اعتمد وختم ${officialManagerLabel} التقرير (${target.title}) نهائياً.\n${appreciation.ar}`,
        bodyEn: `Safety Manager ${managerNameAr} granted final approval for (${target.title}).\n${appreciation.en}`,
        read: false,
        createdAt: nowIso,
      },
    ];

    const next = updateLocalState((prev) => ({
      ...prev,
      reports: prev.reports.map((r) => (r.id === reportId ? updatedReport : r)),
      notifications: [...newNotifs, ...prev.notifications],
    }));
    if (signatureDataUrl && signatureDataUrl.startsWith('data:image/')) {
      void syncReportAndNotifications(updatedReport, newNotifs, next);
    } else {
      void syncReportPatchAndNotifications(
        reportId,
        {
          status: 'approved',
          approvedAt: nowIso,
          managerNotes: cleanNotes,
          managerStamp: appliedManagerStamp,
          managerApprovedBy: officialManagerLabel,
          managerApprovedAt: nowIso,
          locked: true,
          updatedAt: nowIso,
          ...(updatedReport.investigationData
            ? { investigationData: updatedReport.investigationData }
            : {}),
        },
        newNotifs,
        next,
        managerLogEntry
      );
    }

    pushToast(
      state.lang === 'ar'
        ? 'تم الاعتماد النهائي وختم السجل بنجاح من مدير السلامة.'
        : 'Final approval and Manager stamp saved.',
      'success'
    );
  };

  const handleBatchManagerApprove = async (payload: {
    reportIds: string[];
    dailyReportIds?: string[];
  }): Promise<boolean> => {
    if (!activeUser || !canStampOfficialManagerApproval) {
      pushToast(
        state.lang === 'ar'
          ? 'صلاحية الاعتماد والختم الجماعي حصرية لحساب مدير السلامة فقط.'
          : 'Batch final approval is restricted exclusively to the Safety Manager.',
        'warning'
      );
      return false;
    }

    const reportIdSet = new Set(payload.reportIds || []);
    const dailyIdSet = new Set(payload.dailyReportIds || []);

    const targetReports = stateRef.current.reports.filter(
      (r) =>
        reportIdSet.has(r.id) &&
        r.status !== 'approved' &&
        !r.managerApprovedAt
    );
    const targetDailyReports = (
      stateRef.current.supervisorDailyReports || []
    ).filter(
      (d) =>
        dailyIdSet.has(d.id) &&
        d.status !== 'approved' &&
        !d.managerApprovedAt
    );

    const totalCount = targetReports.length + targetDailyReports.length;
    if (totalCount === 0) {
      pushToast(
        state.lang === 'ar'
          ? 'لا توجد سجلات غير معتمدة ضمن التحديد الحالي.'
          : 'No unapproved records found in current selection.',
        'info'
      );
      return false;
    }

    const nowIso = new Date().toISOString();
    const riyadhTs = formatMakkahTimestamp(nowIso, true);
    const managerNameAr =
      getLocalizedUserName(activeUser, 'ar') || activeUser.name;
    const officialManagerLabel = `${managerNameAr} — مدير السلامة`;
    const executiveStamp = buildOfficialStamp(activeUser, 'executive', nowIso);

    const updatedReportsMap = new Map<string, HseReport>();
    for (const r of targetReports) {
      const logEntry: ReportUpdateLogEntry = {
        id: `LOG-${Date.now()}-BMGR-${Math.random().toString(36).slice(2, 6)}`,
        action: `اعتماد وختم نهائي جماعي (${totalCount} سجلات) — مختوم من المدير`,
        actorId: activeUser.id,
        actorName: managerNameAr,
        actorRoleAr: 'مدير السلامة',
        timestamp: nowIso,
        riyadhTimestamp: riyadhTs,
        batchCount: totalCount,
      };
      updatedReportsMap.set(r.id, {
        ...r,
        status: 'approved',
        approvedAt: nowIso,
        managerApprovedBy: officialManagerLabel,
        managerApprovedAt: nowIso,
        managerStamp: executiveStamp,
        managerNotes:
          r.managerNotes ||
          'تم الاعتماد النهائي وختم السجل ضمن الاعتماد الجماعي من مدير السلامة.',
        locked: true,
        updatedAt: nowIso,
        updateHistory: [...(r.updateHistory || []), logEntry],
      });
    }

    const updatedDailyMap = new Map<string, SupervisorDailyReport>();
    for (const d of targetDailyReports) {
      const logEntry: ReportUpdateLogEntry = {
        id: `LOG-${Date.now()}-BDLY-${Math.random().toString(36).slice(2, 6)}`,
        action: `اعتماد وختم نهائي جماعي (${totalCount} سجلات) — مختوم من المدير`,
        actorId: activeUser.id,
        actorName: managerNameAr,
        actorRoleAr: 'مدير السلامة',
        timestamp: nowIso,
        riyadhTimestamp: riyadhTs,
        batchCount: totalCount,
      };
      updatedDailyMap.set(d.id, {
        ...d,
        status: 'approved',
        managerApprovedBy: officialManagerLabel,
        managerApprovedById: activeUser.id,
        managerApprovedAt: nowIso,
        managerStamp: executiveStamp,
        managerNotes:
          d.managerNotes ||
          'تم الاعتماد النهائي وختم التقرير اليومي ضمن الاعتماد الجماعي من مدير السلامة.',
        locked: true,
        updatedAt: nowIso,
        updateHistory: [...(d.updateHistory || []), logEntry],
      });
    }

    const updatedReportsList = Array.from(updatedReportsMap.values());
    const updatedDailyList = Array.from(updatedDailyMap.values());

    const writeRes = await trackCloudWrite(
      batchApproveRecordsInFirestore({
        reports: updatedReportsList,
        dailyReports: updatedDailyList,
      })
    );

    if (!writeRes.ok) {
      pushToast(
        state.lang === 'ar'
          ? 'تعذر حفظ الاعتماد الجماعي في قاعدة البيانات. يرجى المحاولة مجدداً.'
          : 'Failed to commit batch approval to Firestore. Please try again.',
        'danger'
      );
      return false;
    }

    updateLocalState((prev) => ({
      ...prev,
      reports: prev.reports.map((r) => updatedReportsMap.get(r.id) || r),
      supervisorDailyReports: (prev.supervisorDailyReports || []).map(
        (d) => updatedDailyMap.get(d.id) || d
      ),
    }));

    pushToast(
      state.lang === 'ar'
        ? `تم اعتماد وختم عدد (${totalCount}) سجلات نهائياً بختم ${officialManagerLabel}.`
        : `Successfully approved and stamped (${totalCount}) records.`,
      'success'
    );
    return true;
  };

  const handleExecuteMonthlySafePurge = async (
    dataset: MonthlyArchiveDataset
  ): Promise<{
    ok: boolean;
    deletedDocsCount: number;
    deletedMediaCount: number;
    updatedLogs?: ReportUpdateLogEntry[];
  }> => {
    if (!activeUser || !canAccessMonthlyArchive) {
      pushToast(
        'صلاحية الأرشفة الشهرية وتصفية السجل حصرية لمدير السلامة أو الدعم الفني فقط.',
        'warning'
      );
      return { ok: false, deletedDocsCount: 0, deletedMediaCount: 0 };
    }

    // Re-validate every candidate against latest live state so NO open/in-progress/awaiting-supervisor
    // record can ever be deleted even if reopened right before confirmation.
    const latest = stateRef.current;
    const requestedReportIds = new Set([
      ...dataset.purgeableFieldReports.map((r) => r.id),
      ...dataset.purgeableInspections.map((r) => r.id),
    ]);
    const requestedMedicalIds = new Set(
      dataset.purgeableMedicalCases.map((m) => m.id)
    );
    const requestedAttendanceIds = new Set(
      dataset.purgeableShiftAttendances.map((a) => a.id)
    );
    const requestedDailyIds = new Set(
      dataset.purgeableDailyReports.map((d) => d.id)
    );

    const verifiedReports = latest.reports.filter(
      (r) =>
        requestedReportIds.has(r.id) &&
        !isIncidentInvestigationReport(r) &&
        (r.category === 'inspection'
          ? isInspectionPurgeable(r)
          : isFieldReportPurgeable(r))
    );
    const verifiedMedical = (latest.medicalCases || []).filter(
      (m) => requestedMedicalIds.has(m.id) && isMedicalCasePurgeable(m)
    );
    const verifiedAttendances = (latest.shiftAttendances || []).filter(
      (a) => requestedAttendanceIds.has(a.id) && isShiftAttendancePurgeable(a)
    );
    const verifiedDaily = (latest.supervisorDailyReports || []).filter(
      (d) => requestedDailyIds.has(d.id) && isDailyReportPurgeable(d)
    );

    const verifiedReportIds = verifiedReports.map((r) => r.id);
    const verifiedMedicalIds = verifiedMedical.map((m) => m.id);
    const verifiedAttendanceIds = verifiedAttendances.map((a) => a.id);
    const verifiedDailyIds = verifiedDaily.map((d) => d.id);
    const verifiedDailyDates = verifiedDaily
      .map((d) => d.date)
      .filter((d): d is string => Boolean(d));

    const totalToDelete =
      verifiedReportIds.length +
      verifiedMedicalIds.length +
      verifiedAttendanceIds.length +
      verifiedDailyIds.length;

    if (totalToDelete === 0) {
      pushToast(
        'لا توجد سجلات معتمدة نهائياً أو مغلقة قابلة للتصفية في هذا الشهر.',
        'info'
      );
      return { ok: true, deletedDocsCount: 0, deletedMediaCount: 0 };
    }

    const storageUrls = new Set<string>();
    const collectHttpsStorage = (raw?: string | null) => {
      if (typeof raw !== 'string') return;
      const trimmed = raw.trim();
      if (
        /^https:\/\/(?:firebasestorage\.googleapis\.com|storage\.googleapis\.com)\//i.test(
          trimmed
        )
      ) {
        storageUrls.add(trimmed);
      }
    };
    for (const r of verifiedReports) {
      (r.photos || []).forEach(collectHttpsStorage);
      collectHttpsStorage(r.supervisorSignature);
      collectHttpsStorage(r.managerSignature);
    }
    for (const m of verifiedMedical) {
      (m.photos || []).forEach(collectHttpsStorage);
      collectHttpsStorage(m.employeeSignature);
      collectHttpsStorage(m.supervisorSignature);
      collectHttpsStorage(m.dutyManagerSignature);
    }
    for (const d of verifiedDaily) {
      (d.photos || []).forEach(collectHttpsStorage);
      collectHttpsStorage(d.signature);
      collectHttpsStorage(d.supervisorSignature);
      collectHttpsStorage(d.managerSignature);
    }

    const nowIso = new Date().toISOString();
    const riyadhTs = formatMakkahTimestamp(nowIso);
    const actorName =
      activeUser.nameAr || activeUser.name || 'مدير السلامة';
    const actorRoleAr = isSupportAccount(activeUser)
      ? 'الدعم الفني'
      : 'مدير السلامة';

    const logEntry: ReportUpdateLogEntry = {
      id: `LOG-${Date.now()}-PURGE-${Math.random().toString(36).slice(2, 6)}`,
      action: `أرشفة وتصفية آمنة لسجلات شهر (${dataset.month}) المعتمدة نهائياً`,
      actorId: activeUser.id,
      actorName,
      actorRoleAr,
      timestamp: nowIso,
      riyadhTimestamp: riyadhTs,
      batchCount: totalToDelete,
      note: `تم حذف ${verifiedReportIds.length} بلاغ/جولة، ${verifiedMedicalIds.length} حالة إسعافية، ${verifiedAttendanceIds.length} كشف تحضير، ${verifiedDailyIds.length} تقرير يومي (و${storageUrls.size} صورة تخزين) مع الإبقاء التام على السجلات المفتوحة وقيد المتابعة.`,
    };

    const purgeRes = await batchPurgeMonthlyArchiveInFirestore({
      month: dataset.month,
      reportIds: verifiedReportIds,
      medicalCaseIds: verifiedMedicalIds,
      shiftAttendanceIds: verifiedAttendanceIds,
      dailyReportIds: verifiedDailyIds,
      dailyReportDates: verifiedDailyDates,
      storageMediaUrls: Array.from(storageUrls),
      logEntry,
    });
    await trackCloudWrite(Promise.resolve(purgeRes));

    if (!purgeRes.ok) {
      pushToast(
        'تعذر تنفيذ التصفية الآمنة في قاعدة البيانات. لم يتم حذف أي سجلات.',
        'danger'
      );
      return {
        ok: false,
        deletedDocsCount: 0,
        deletedMediaCount: 0,
        updatedLogs: purgeRes.updatedLogs,
      };
    }

    const delReportSet = new Set(verifiedReportIds);
    const delMedicalSet = new Set(verifiedMedicalIds);
    const delAttendanceSet = new Set(verifiedAttendanceIds);
    const delDailySet = new Set(verifiedDailyIds);

    updateLocalState((prev) => ({
      ...prev,
      reports: prev.reports.filter((r) => !delReportSet.has(r.id)),
      medicalCases: (prev.medicalCases || []).filter(
        (m) => !delMedicalSet.has(m.id)
      ),
      shiftAttendances: (prev.shiftAttendances || []).filter(
        (a) => !delAttendanceSet.has(a.id)
      ),
      supervisorDailyReports: (prev.supervisorDailyReports || []).filter(
        (d) => !delDailySet.has(d.id)
      ),
    }));

    pushToast(
      `تمت تصفية وحذف (${purgeRes.deletedDocsCount}) سجل معتمد نهائياً لشهر ${dataset.month} بنجاح وتوثيق العملية في سجل التحديثات.`,
      'success'
    );

    return {
      ok: true,
      deletedDocsCount: purgeRes.deletedDocsCount,
      deletedMediaCount: purgeRes.deletedMediaCount,
      updatedLogs: purgeRes.updatedLogs,
    };
  };

  const handleManagerReturnToSupervisor = (
    reportId: string,
    managerNotes: string
  ) => {
    if (!activeUser || !isSystemAdmin(activeUser)) return;
    const target = stateRef.current.reports.find((r) => r.id === reportId);
    if (!target) return;
    if (isRecordLockedAfterApproval(target) && !canUnlockApprovedRecord(activeUser)) {
      pushToast(
        state.lang === 'ar'
          ? 'صلاحية فتح أو تعديل السجل المعتمد حصرية لمدير السلامة أو الدعم الفني فقط.'
          : 'Only the Safety Manager or Technical Support can unlock or amend an approved record.',
        'warning'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const riyadhTs = formatMakkahTimestamp(nowIso, true);
    const isInvestigation = isIncidentInvestigationReport(target);
    const actorNameAr =
      getLocalizedUserName(activeUser, 'ar')
        .replace(/\s*\|\s*[A-Za-z][^|]*$/g, '')
        .trim() || activeUser.name;
    const cleanNotes =
      normalizeInput(managerNotes) ||
      (state.lang === 'ar'
        ? isInvestigation
          ? 'أُعيد تقرير التحقيق من مدير السلامة للتصحيح واستكمال الملاحظات.'
          : 'أُعيد من مدير السلامة لمراجعة المشرف واستكمال الملاحظات.'
        : isInvestigation
          ? 'Incident Investigation returned by Safety Manager for correction.'
          : 'Returned by Safety Manager for Supervisor review.');

    const nextStatus: WorkflowStatus = isInvestigation
      ? 'returned'
      : 'pending_supervisor';

    const cleanedInvestigationData = target.investigationData
      ? {
          ...target.investigationData,
          managerApprovedAt: undefined,
          managerApprovedBy: undefined,
          managerSignature: undefined,
        }
      : undefined;

    const returnLogEntry: ReportUpdateLogEntry = {
      id: `LOG-${Date.now()}-RET-${Math.random().toString(36).slice(2, 5)}`,
      action: isInvestigation
        ? 'إعادة تقرير التحقيق للتصحيح من مدير السلامة'
        : 'إعادة التقرير من مدير السلامة لمراجعة المشرف',
      actorId: activeUser.id,
      actorName: actorNameAr,
      actorRoleAr: getRoleLabel('ar', activeUser.role),
      timestamp: nowIso,
      riyadhTimestamp: riyadhTs,
      note: cleanNotes,
    };

    const updatedReport: HseReport = {
      ...target,
      status: nextStatus,
      managerNotified: false,
      managerNotes: cleanNotes,
      managerReturnedAt: nowIso,
      managerReturnedBy: actorNameAr,
      approvedAt: undefined,
      managerApprovedAt: undefined,
      managerApprovedBy: undefined,
      managerSignature: undefined,
      managerStamp: undefined,
      locked: false,
      updatedAt: nowIso,
      ...(cleanedInvestigationData
        ? { investigationData: cleanedInvestigationData }
        : {}),
      updateHistory: [...(target.updateHistory || []), returnLogEntry],
    };

    const reviewingSup = findSupervisorByName(
      stateRef.current.users,
      target.reviewedByName
    );
    const managerReturnRecipients = buildTargetedRecipientIds(
      stateRef.current.users,
      [
        target.createdById,
        target.createdByLoginId,
        target.reviewedById,
        target.reviewedByLoginId,
        reviewingSup,
        ...(reviewingSup || isInvestigation
          ? []
          : resolveActiveShiftSupervisors(
              stateRef.current.users,
              stateRef.current.shiftAttendances
            )),
        activeUser,
        ...resolveSafetyManagerRecipientTokens(stateRef.current.users),
      ]
    );

    const newNotif: HseNotification = {
      id: `NTF-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      targetRole: 'supervisor',
      targetUserId: target.createdById,
      recipientIds: managerReturnRecipients,
      isGlobalEmergency: false,
      targetRoute: isInvestigation ? 'incident_investigation' : 'supervisor_review',
      reportId: target.id,
      priority: isInvestigation ? 'urgent' : 'normal',
      titleAr: isInvestigation
        ? `تقرير تحقيق معاد للتصحيح من مدير السلامة: ${target.id}`
        : `إعادة تقرير من مدير السلامة: ${target.id}`,
      titleEn: isInvestigation
        ? `Incident Investigation Returned for Correction: ${target.id}`
        : `Returned by Safety Manager: ${target.id}`,
      bodyAr: isInvestigation
        ? `أعاد مدير السلامة ${actorNameAr} تقرير التحقيق (${target.title}) للتصحيح: ${cleanNotes}`
        : `أعاد المدير ${activeUser.name} التقرير (${target.title}) للمراجعة: ${cleanNotes}`,
      bodyEn: isInvestigation
        ? `Safety Manager ${activeUser.name} returned investigation (${target.title}) for correction: ${cleanNotes}`
        : `Manager ${activeUser.name} returned (${target.title}): ${cleanNotes}`,
      read: false,
      createdAt: nowIso,
    };

    const next = updateLocalState((prev) => ({
      ...prev,
      reports: prev.reports.map((r) => (r.id === reportId ? updatedReport : r)),
      notifications: [newNotif, ...prev.notifications],
    }));
    void syncReportPatchAndNotifications(
      reportId,
      {
        status: nextStatus,
        managerNotified: false,
        managerNotes: cleanNotes,
        managerReturnedAt: nowIso,
        managerReturnedBy: actorNameAr,
        locked: false,
        updatedAt: nowIso,
        ...(cleanedInvestigationData
          ? { investigationData: cleanedInvestigationData }
          : {}),
      },
      [newNotif],
      next,
      returnLogEntry,
      [
        'approvedAt',
        'managerApprovedAt',
        'managerApprovedBy',
        'managerSignature',
        'managerStamp',
      ]
    );

    pushToast(
      state.lang === 'ar'
        ? isInvestigation
          ? `تمت إعادة تقرير التحقيق (${target.id}) للتصحيح وإشعار المشرف المُرسل.`
          : 'تمت إعادة التقرير إلى مشرف السلامة بملاحظات المدير.'
        : isInvestigation
          ? `Investigation (${target.id}) returned for correction and supervisor notified.`
          : 'Report returned to Safety Supervisor.',
      'info'
    );
  };

  const handleExportBackup = () => {
    if (!activeUser || !isSystemAdmin(activeUser)) return;
    exportStateBackupJson(stateRef.current);
    pushToast(
      state.lang === 'ar'
        ? 'تم تنزيل النسخة الاحتياطية المشفرة كلمات مرورها بنجاح.'
        : 'Privacy-protected backup file downloaded.',
      'success'
    );
  };

  const handleImportBackup = (rawJson: string) => {
    if (!activeUser || !isSystemAdmin(activeUser)) return;
    const imported = parseBackupJson(rawJson);
    if (!imported) {
      pushToast(
        state.lang === 'ar'
          ? 'ملف النسخة الاحتياطية غير صالح.'
          : 'Invalid backup JSON file.',
        'danger'
      );
      return;
    }
    const saved = persistState(imported, true);
    stateRef.current = saved;
    setState(saved);
    void trackCloudWrite(
      saveStateToFirestore(saved, activeUser.id, { explicitUserAction: true })
    );
    pushToast(
      saved.lang === 'ar'
        ? 'تمت استعادة البيانات وجاري رفعها لقاعدة البيانات السحابية.'
        : 'Data restored and syncing to cloud database.',
      'success'
    );
  };

  const handleSubmitShiftAttendance = async (
    record: ShiftAttendanceRecord,
    options?: { silent?: boolean }
  ): Promise<void> => {
    if (!activeUser) return;
    if (isPreviewMode) {
      if (!options?.silent) {
        pushToast(
          state.lang === 'ar'
            ? 'وضع المعاينة للقراءة والاختبار فقط — لا يتم حفظ تعديلات تحضير الورديات.'
            : 'Preview Mode is read-only — shift attendance changes are not saved.',
          'info'
        );
      }
      return;
    }
    if (!canManageShiftRoster(activeUser)) {
      pushToast(
        state.lang === 'ar'
          ? 'إدارة كشف تحضير الشفت مخصصة للمشرفين وإدارة السلامة فقط.'
          : 'Shift roster management is restricted to Supervisors and Safety Management.',
        'warning'
      );
      return;
    }
    const existingRec = (stateRef.current.shiftAttendances || []).find(
      (s) => s.id === record.id || (s.date === record.date && s.shift === record.shift)
    );
    const guardEntries =
      existingRec?.entries && existingRec.entries.length > 0
        ? existingRec.entries
        : record.entries;
    if (
      !canEditOrDeleteShiftRosterEntry(activeUser, existingRec, {
        entries: guardEntries,
        users: stateRef.current.users,
      })
    ) {
      pushToast(
        state.lang === 'ar'
          ? 'تعديل كشف تحضير الشفت مخصص للمشرفين والإدارة، أو للموظف المناوب (حاضر) في الشفت عند غياب المشرف.'
          : 'Editing shift attendance is restricted to Supervisors/Management, or an on-duty Present officer when no supervisor is active.',
        'warning'
      );
      return;
    }
    const isExistingLocked = isRecordLockedAfterApproval(existingRec);
    if (isExistingLocked && !canUnlockApprovedRecord(activeUser)) {
      pushToast(
        state.lang === 'ar'
          ? 'هذا الكشف معتمد ومقفل نهائياً من مدير السلامة ولا يمكن تعديله.'
          : 'This shift roster is finally approved and locked by the Safety Manager.',
        'warning'
      );
      return;
    }
    const nowIso = new Date().toISOString();
    const updatedByName = activeUser.name || getLocalizedUserName(activeUser, 'ar');
    const canonicalDocId = buildShiftAttendanceDocId(record.date, record.shift);
    // If an authorized Safety Manager / Support edits an approved-locked roster directly,
    // include the authorized unlock transition fields so Firestore security rules accept the update.
    const unlockTransitionPatch =
      isExistingLocked && canUnlockApprovedRecord(activeUser)
        ? {
            locked: false,
            unlockedById: activeUser.id,
            unlockedByName: updatedByName,
            unlockedAt: nowIso,
          }
        : {};
    const recordWithTimestamp: ShiftAttendanceRecord = {
      ...record,
      id: canonicalDocId,
      updatedBy: record.updatedBy || updatedByName,
      editedById: record.editedById || activeUser.id,
      editedByName: record.editedByName || updatedByName,
      editedAt: nowIso,
      updatedAt: nowIso,
      ...unlockTransitionPatch,
    };
    const isExistingEdit = Boolean(existingRec);

    const upsertByDateAndShift = (
      list: ShiftAttendanceRecord[],
      nextRec: ShiftAttendanceRecord
    ): ShiftAttendanceRecord[] => {
      const filtered = list.filter(
        (s) =>
          s.id !== nextRec.id &&
          !(s.date === nextRec.date && s.shift === nextRec.shift)
      );
      const SHIFT_RANK: Record<ShiftType, number> = {
        night: 3,
        evening: 2,
        morning: 1,
      };
      return [nextRec, ...filtered].sort((a, b) => {
        const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
        if (dateCmp !== 0) return dateCmp;
        return (SHIFT_RANK[b.shift] || 0) - (SHIFT_RANK[a.shift] || 0);
      });
    };

    if (options?.silent) {
      const next = updateLocalState((prev) => ({
        ...prev,
        shiftAttendances: upsertByDateAndShift(
          prev.shiftAttendances || [],
          recordWithTimestamp
        ),
      }));
      await trackCloudWrite(
        saveShiftAttendanceToFirestore(recordWithTimestamp, next, activeUser.id),
        false
      );
      return;
    }

    const next = updateLocalState((prev) => ({
      ...prev,
      shiftAttendances: upsertByDateAndShift(
        prev.shiftAttendances || [],
        recordWithTimestamp
      ),
    }));

    // Strictly ONE Firestore write on explicit save ("اعتماد وحفظ كشف الوردية")
    const writeRes = await trackCloudWrite(
      saveShiftAttendanceToFirestore(recordWithTimestamp, next, activeUser.id)
    );

    if (writeRes.ok && writeRes.queuedOffline) {
      pushToast(
        state.lang === 'ar'
          ? 'تم حفظ كشف الوردية محلياً وسيتم مزامنته سحابياً تلقائياً فور عودة الاتصال.'
          : 'Shift attendance saved locally and queued for automatic cloud sync.',
        'info'
      );
      return;
    }

    if (!writeRes.ok) {
      pushToast(
        state.lang === 'ar'
          ? 'تعذّر حفظ كشف الوردية سحابياً حالياً — يرجى التحقق من الاتصال والمحاولة مجدداً.'
          : 'Could not sync shift attendance to cloud — please check connection and retry.',
        'warning'
      );
      return;
    }

    pushToast(
      isExistingEdit
        ? state.lang === 'ar'
          ? 'تم حفظ تعديلات تحضير الشفت ومزامنتها سحابياً بنجاح.'
          : 'Shift attendance edits saved and synced to cloud.'
        : state.lang === 'ar'
          ? 'تم اعتماد وحفظ كشف الوردية سحابياً بنجاح.'
          : 'Shift attendance submitted and saved successfully.',
      'success'
    );
  };

  const handleDeleteOfficerFromShiftRoster = async (
    date: string,
    shift: ShiftType,
    entry: ShiftAttendanceEntry
  ): Promise<boolean> => {
    if (!activeUser) return false;
    if (isPreviewMode) {
      pushToast(
        'وضع المعاينة للقراءة فقط — لا يمكن حذف تحضير الموظف أثناء المعاينة.',
        'info'
      );
      return false;
    }

    const existingRec = (stateRef.current.shiftAttendances || []).find(
      (s) => s.date === date && s.shift === shift
    );
    if (
      !canEditOrDeleteShiftRosterEntry(activeUser, existingRec, {
        entries: existingRec?.entries,
        users: stateRef.current.users,
      })
    ) {
      pushToast(
        'صلاحية حذف أو تعديل التحضير مخصصة للمشرفين ومدير السلامة، أو للموظف المناوب (حاضر) عند عدم وجود مشرف مناوب.',
        'warning'
      );
      return false;
    }

    if (
      !canEditEmployeeShiftSchedule(activeUser) &&
      date !== getOperationalDateForShift(shift)
    ) {
      pushToast(
        state.lang === 'ar'
          ? 'لا يمكن حذف بيانات كشوف التحضير السابقة — صلاحية حذف السجلات السابقة مخصصة للمدير والدعم الفني فقط.'
          : 'Previous attendance records cannot be deleted — delete access is restricted to Safety Manager and Technical Support.',
        'warning'
      );
      return false;
    }

    if (
      isRecordLockedAfterApproval(existingRec) &&
      !canUnlockApprovedRecord(activeUser)
    ) {
      pushToast(
        'هذا الكشف معتمد ومقفل نهائياً من مدير السلامة ولا يمكن حذف الموظفين منه.',
        'warning'
      );
      return false;
    }

    const docId = existingRec?.id || buildShiftAttendanceDocId(date, shift);
    const actorName =
      activeUser.name || getLocalizedUserName(activeUser, 'ar');

    const { result, record, lockedError } =
      await deleteShiftAttendanceEntryFromFirestore({
        docId,
        userId: entry.userId,
        loginId: entry.loginId,
        actorId: activeUser.id,
        actorName,
        canUnlock: canUnlockApprovedRecord(activeUser),
        notesBuilder: buildAutoArabicShiftSummary,
      });

    if (lockedError) {
      pushToast(
        'هذا الكشف معتمد ومقفل نهائياً من مدير السلامة ولا يمكن تعديله.',
        'warning'
      );
      return false;
    }

    await trackCloudWrite(Promise.resolve(result));
    if (!result.ok) {
      return false;
    }

    if (record) {
      updateLocalState((prev) => {
        const list = prev.shiftAttendances || [];
        const nextList = list.some((s) => s.id === record.id)
          ? list.map((s) => (s.id === record.id ? record : s))
          : [record, ...list];
        return {
          ...prev,
          shiftAttendances: nextList,
        };
      });
    }

    pushToast(
      `تم حذف تحضير ${entry.userName} نهائياً من كشف ${getShiftLabel('ar', shift)}.`,
      'success'
    );
    return true;
  };

  const handleTransferOfficerShift = async (
    date: string,
    fromShift: ShiftType,
    toShift: ShiftType,
    entry: ShiftAttendanceEntry
  ): Promise<boolean> => {
    if (!activeUser || fromShift === toShift) return false;
    if (isPreviewMode) {
      pushToast(
        'وضع المعاينة للقراءة فقط — لا يمكن نقل الموظف بين الورديات أثناء المعاينة.',
        'info'
      );
      return false;
    }

    const existingFromRec = (stateRef.current.shiftAttendances || []).find(
      (s) => s.date === date && s.shift === fromShift
    );
    const existingToRec = (stateRef.current.shiftAttendances || []).find(
      (s) => s.date === date && s.shift === toShift
    );

    if (
      !canEditOrDeleteShiftRosterEntry(activeUser, existingFromRec, {
        entries: existingFromRec?.entries,
        users: stateRef.current.users,
      })
    ) {
      pushToast(
        'صلاحية نقل الموظف للشفت الصحيح مخصصة للمشرفين ومدير السلامة، أو للموظف المناوب (حاضر) عند عدم وجود مشرف مناوب.',
        'warning'
      );
      return false;
    }

    if (
      (isRecordLockedAfterApproval(existingFromRec) ||
        isRecordLockedAfterApproval(existingToRec)) &&
      !canUnlockApprovedRecord(activeUser)
    ) {
      pushToast(
        'أحد كشوف الورديات معتمد ومقفل نهائياً من مدير السلامة ولا يمكن النقل إليه أو منه.',
        'warning'
      );
      return false;
    }

    const targetHours = getStandardShiftWindow(toShift);
    const actorName =
      activeUser.name || getLocalizedUserName(activeUser, 'ar');
    const nowIso = new Date().toISOString();
    const nowClock = getMakkahCurrentHHMM();
    const fromShiftLabelAr =
      fromShift === 'morning'
        ? 'الوردية الصباحية'
        : fromShift === 'evening'
          ? 'الوردية المسائية'
          : 'الوردية الليلية';
    const transferNoteTag = `منقول من ${fromShiftLabelAr}`;

    // Preserve confirmed on-duty status if already marked; otherwise tag explicitly as `substitute` ("بديل")
    // so transferred staff never land as a silent blank `unmarked` entry with all-zero counters.
    const sourceCanonical = resolveCanonicalAttendanceStatus(entry);
    const isAlreadyConfirmedOnDuty =
      sourceCanonical === 'auto_present' ||
      sourceCanonical === 'manual_present' ||
      sourceCanonical === 'substitute';
    const preparedTransferredEntry: ShiftAttendanceEntry = {
      ...entry,
      status: isAlreadyConfirmedOnDuty ? sourceCanonical : 'substitute',
      shiftFrom: targetHours.from,
      shiftTo: targetHours.to,
      verificationMethod: isAlreadyConfirmedOnDuty
        ? entry.verificationMethod ||
          (sourceCanonical === 'auto_present' ? 'auto_login' : 'manual')
        : 'manual',
      checkInAt: entry.checkInAt || nowIso,
      checkInTimeLabel: entry.checkInTimeLabel || nowClock,
      reason: undefined,
      notes: transferNoteTag,
      markedById: activeUser.id,
      markedByName: actorName,
    };

    // If the target shift does NOT yet have a saved attendance sheet for `date`,
    // seed its scheduled operational staff cleanly instead of creating a 1-person sheet.
    const seedTargetEntries: ShiftAttendanceEntry[] = [];
    if (!existingToRec) {
      const allUsers = stateRef.current.users || [];
      const eligibleStaff = getOperationalStaffUsers(allUsers);
      const otherShiftIds = new Set<string>();
      const targetUserCleanLogin = String(entry.loginId || '').trim();

      for (const rec of stateRef.current.shiftAttendances || []) {
        if (rec.date !== date || rec.shift === toShift) continue;
        for (const e of rec.entries || []) {
          if (
            e.userId === entry.userId ||
            (targetUserCleanLogin &&
              String(e.loginId || '').trim() === targetUserCleanLogin)
          ) {
            continue;
          }
          otherShiftIds.add(e.userId);
          if (e.loginId) otherShiftIds.add(String(e.loginId).trim());
        }
      }

      const seenSeedIds = new Set<string>([entry.userId]);
      if (targetUserCleanLogin) seenSeedIds.add(targetUserCleanLogin);

      for (const emp of eligibleStaff) {
        if (emp.assignedShift !== toShift) continue;
        const cleanLogin = String(emp.loginId || '').trim();
        if (
          emp.role === 'manager' ||
          cleanLogin === '3569' ||
          cleanLogin === '0000' ||
          cleanLogin === '9999' ||
          isExcludedFromShiftAttendance(emp)
        ) {
          continue;
        }
        if (
          seenSeedIds.has(emp.id) ||
          (cleanLogin && seenSeedIds.has(cleanLogin)) ||
          otherShiftIds.has(emp.id) ||
          (cleanLogin && otherShiftIds.has(cleanLogin))
        ) {
          continue;
        }
        const onRestToday = isEmployeeOnWeeklyRestDay(emp, date);
        const empFromRaw = normalizeWholeHour(emp.shiftFrom, targetHours.from);
        const empToRaw = normalizeWholeHour(emp.shiftTo, targetHours.to);
        const empFrom =
          toShift === 'night'
            ? '23:00'
            : toShift === 'morning' &&
                empFromRaw === '08:00' &&
                empToRaw === '17:00'
              ? '07:00'
              : empFromRaw;
        const empTo =
          toShift === 'night'
            ? '07:00'
            : toShift === 'evening' &&
                empFromRaw === '15:00' &&
                empToRaw === '00:00'
              ? '23:00'
              : toShift === 'morning' &&
                  empFromRaw === '08:00' &&
                  empToRaw === '17:00'
                ? '15:00'
                : empToRaw;

        seenSeedIds.add(emp.id);
        if (cleanLogin) seenSeedIds.add(cleanLogin);
        seedTargetEntries.push({
          userId: emp.id,
          loginId: emp.loginId,
          userName: getLocalizedUserName(emp, stateRef.current.lang),
          userRole: emp.role,
          status: onRestToday ? 'day_off' : 'unmarked',
          shiftFrom: onRestToday ? undefined : empFrom,
          shiftTo: onRestToday ? undefined : empTo,
          verificationMethod: onRestToday ? 'manual' : undefined,
        });
      }

      // Also include unscheduled previous-shift officers for `toShift` (matching ShiftAttendanceView seeding)
      const prevShiftRec = (stateRef.current.shiftAttendances || [])
        .filter((s) => s.shift === toShift && s.date < date)
        .sort((a, b) => b.date.localeCompare(a.date))[0];
      if (prevShiftRec) {
        for (const prevEnt of prevShiftRec.entries || []) {
          const cleanLogin = String(prevEnt.loginId || '').trim();
          const matchedUser = eligibleStaff.find(
            (u) =>
              u.id === prevEnt.userId ||
              (cleanLogin && String(u.loginId || '').trim() === cleanLogin)
          );
          if (!matchedUser || isExcludedFromShiftAttendance(matchedUser)) {
            continue;
          }
          if (matchedUser.assignedShift && matchedUser.assignedShift !== toShift) {
            continue;
          }
          if (
            seenSeedIds.has(matchedUser.id) ||
            (cleanLogin && seenSeedIds.has(cleanLogin)) ||
            otherShiftIds.has(matchedUser.id) ||
            (cleanLogin && otherShiftIds.has(cleanLogin))
          ) {
            continue;
          }
          const onRestToday = isEmployeeOnWeeklyRestDay(matchedUser, date);
          seenSeedIds.add(matchedUser.id);
          if (cleanLogin) seenSeedIds.add(cleanLogin);
          seedTargetEntries.push({
            userId: matchedUser.id,
            loginId: matchedUser.loginId,
            userName: getLocalizedUserName(matchedUser, stateRef.current.lang),
            userRole: matchedUser.role,
            status: onRestToday ? 'day_off' : 'unmarked',
            shiftFrom: onRestToday ? undefined : targetHours.from,
            shiftTo: onRestToday ? undefined : targetHours.to,
            verificationMethod: onRestToday ? 'manual' : undefined,
          });
        }
      }
    }

    const { result, sourceRecord, targetRecord, lockedError } =
      await transferShiftAttendanceEntryInFirestore({
        date,
        fromShift,
        toShift,
        entry: preparedTransferredEntry,
        seedTargetEntries: !existingToRec ? seedTargetEntries : undefined,
        targetShiftFrom: targetHours.from,
        targetShiftTo: targetHours.to,
        actorId: activeUser.id,
        actorName,
        canUnlock: canUnlockApprovedRecord(activeUser),
        notesBuilder: buildAutoArabicShiftSummary,
      });

    if (lockedError) {
      pushToast(
        'أحد كشوف الورديات معتمد ومقفل نهائياً من مدير السلامة ولا يمكن النقل إليه أو منه.',
        'warning'
      );
      return false;
    }

    await trackCloudWrite(Promise.resolve(result));
    if (!result.ok) {
      return false;
    }

    updateLocalState((prev) => {
      let nextList = [...(prev.shiftAttendances || [])];
      for (const updated of [sourceRecord, targetRecord]) {
        if (!updated) continue;
        if (nextList.some((s) => s.id === updated.id)) {
          nextList = nextList.map((s) => (s.id === updated.id ? updated : s));
        } else {
          nextList = [updated, ...nextList];
        }
      }
      return {
        ...prev,
        shiftAttendances: nextList,
      };
    });

    pushToast(
      `تم نقل ${entry.userName} إلى ${getShiftLabel('ar', toShift)} بنجاح.`,
      'success'
    );
    return true;
  };

  const handleApproveAndLockShiftAttendance = async (
    record: ShiftAttendanceRecord
  ) => {
    if (!activeUser || isPreviewMode || !canUnlockApprovedRecord(activeUser)) {
      pushToast(
        state.lang === 'ar'
          ? 'الاعتماد النهائي وقفل كشف الوردية حصري لمدير السلامة أو الدعم الفني فقط.'
          : 'Final approval and roster locking is restricted to the Safety Manager or Technical Support.',
        'warning'
      );
      return;
    }
    const nowIso = new Date().toISOString();
    const actorName = getLocalizedUserName(activeUser, state.lang) || activeUser.name;
    const patch = {
      locked: true,
      managerApprovedAt: nowIso,
      managerApprovedBy: actorName,
      managerApprovedById: activeUser.id,
      updatedAt: nowIso,
    };

    updateLocalState((prev) => ({
      ...prev,
      shiftAttendances: (prev.shiftAttendances || []).map((s) =>
        s.id === record.id ? { ...s, ...patch } : s
      ),
    }));

    const res = await trackCloudWrite(
      updateShiftAttendanceLockInFirestore(record.id, patch)
    );
    if (res.ok) {
      pushToast(
        state.lang === 'ar'
          ? 'تم الاعتماد النهائي لمدير السلامة وقفل كشف الوردية للقراءة فقط.'
          : 'Shift roster finally approved by Safety Manager and locked read-only.',
        'success'
      );
    }
  };

  const handleUnlockShiftAttendance = (record: ShiftAttendanceRecord) => {
    if (!activeUser || isPreviewMode || !canUnlockApprovedRecord(activeUser)) {
      pushToast(
        state.lang === 'ar'
          ? 'فتح قفل الكشف المعتمد حصري لمدير السلامة (3569) أو الدعم الفني (0000).'
          : 'Only the Safety Manager (3569) or Technical Support (0000) can unlock an approved roster.',
        'warning'
      );
      return;
    }
    setAdminPinConfirmRequest({
      action: 'unlock_record',
      recordId: record.id,
      recordTitle:
        state.lang === 'ar'
          ? `كشف حضور وردية ${record.date} (${record.shift})`
          : `Shift Roster ${record.date} (${record.shift})`,
      recordTypeLabel:
        state.lang === 'ar'
          ? 'كشف حضور وانصراف معتمد'
          : 'Approved Shift Attendance Roster',
      defaultAdminId: activeUser.loginId,
      onVerified: async ({ actorId }) => {
        const nowIso = new Date().toISOString();
        const actorName =
          getLocalizedUserName(activeUser, state.lang) || activeUser.name;
        const patch = {
          locked: false,
          unlockedById: actorId,
          unlockedByName: actorName,
          unlockedAt: nowIso,
          updatedAt: nowIso,
        };
        updateLocalState((prev) => ({
          ...prev,
          shiftAttendances: (prev.shiftAttendances || []).map((s) =>
            s.id === record.id ? { ...s, ...patch } : s
          ),
        }));
        const res = await trackCloudWrite(
          updateShiftAttendanceLockInFirestore(record.id, patch)
        );
        if (res.ok) {
          pushToast(
            state.lang === 'ar'
              ? 'تم التحقق الأمني وفتح قفل كشف الوردية للتعديل.'
              : 'Shift roster unlocked after PIN verification.',
            'info'
          );
        }
      },
    });
  };

  const handleUnlockReport = (reportId: string) => {
    if (!activeUser || isPreviewMode || !canUnlockApprovedRecord(activeUser)) {
      pushToast(
        state.lang === 'ar'
          ? 'فتح قفل التقرير المعتمد حصري لمدير السلامة (3569) أو الدعم الفني (0000).'
          : 'Only the Safety Manager (3569) or Technical Support (0000) can unlock an approved record.',
        'warning'
      );
      return;
    }
    setAdminPinConfirmRequest({
      action: 'unlock_record',
      recordId: reportId,
      recordTitle:
        state.reports.find((r) => r.id === reportId)?.title || reportId,
      recordTypeLabel:
        state.lang === 'ar' ? 'تقرير ميداني معتمد' : 'Approved Field Report',
      defaultAdminId: activeUser.loginId,
      onVerified: async ({ actorId }) => {
        const nowIso = new Date().toISOString();
        const actorName =
          getLocalizedUserName(activeUser, state.lang) || activeUser.name;
        const patch = {
          locked: false,
          unlockedById: actorId,
          unlockedByName: actorName,
          unlockedAt: nowIso,
          updatedAt: nowIso,
        };
        updateLocalState((prev) => ({
          ...prev,
          reports: prev.reports.map((r) =>
            r.id === reportId ? { ...r, ...patch } : r
          ),
        }));
        const res = await trackCloudWrite(
          updateReportLockInFirestore(reportId, patch)
        );
        if (res.ok) {
          pushToast(
            state.lang === 'ar'
              ? 'تم التحقق الأمني وفتح قفل السجل المعتمد للتعديل.'
              : 'Approved record unlocked after PIN verification.',
            'info'
          );
        }
      },
    });
  };

  const handleUnlockDailyReport = (reportId: string) => {
    if (!activeUser || isPreviewMode || !canUnlockApprovedRecord(activeUser)) {
      pushToast(
        state.lang === 'ar'
          ? 'فتح قفل التقرير اليومي المعتمد حصري لمدير السلامة (3569) أو الدعم الفني (0000).'
          : 'Only the Safety Manager (3569) or Technical Support (0000) can unlock an approved daily report.',
        'warning'
      );
      return;
    }
    setAdminPinConfirmRequest({
      action: 'unlock_record',
      recordId: reportId,
      recordTitle: reportId,
      recordTypeLabel:
        state.lang === 'ar'
          ? 'تقرير يومي معتمد للمشرف'
          : 'Approved Supervisor Daily Report',
      defaultAdminId: activeUser.loginId,
      onVerified: async ({ actorId }) => {
        const nowIso = new Date().toISOString();
        const actorName =
          getLocalizedUserName(activeUser, state.lang) || activeUser.name;
        const patch = {
          locked: false,
          unlockedById: actorId,
          unlockedByName: actorName,
          unlockedAt: nowIso,
          updatedAt: nowIso,
        };
        updateLocalState((prev) => ({
          ...prev,
          supervisorDailyReports: (prev.supervisorDailyReports || []).map((d) =>
            d.id === reportId ? { ...d, ...patch } : d
          ),
        }));
        const res = await trackCloudWrite(
          updateDailyReportLockInFirestore(reportId, patch)
        );
        if (res.ok) {
          pushToast(
            state.lang === 'ar'
              ? 'تم التحقق الأمني وفتح قفل التقرير اليومي المعتمد للتعديل.'
              : 'Approved daily report unlocked after PIN verification.',
            'info'
          );
        }
      },
    });
  };

  // --- Soft-Void (`سجل ملغى`) for Approved Reports, Daily Reports & Administrative Minutes ---
  const handleRequestVoidReport = useCallback(
    (report: HseReport) => {
      if (!activeUser || isPreviewMode || !canUnlockApprovedRecord(activeUser)) {
        pushToast(
          'إلغاء السجلات المعتمدة (سجل ملغى) حصري لمدير السلامة (3569) أو الدعم الفني (0000).',
          'warning'
        );
        return;
      }
      setAdminPinConfirmRequest({
        action: 'void_record',
        recordId: report.id,
        recordTitle: report.title || report.id,
        recordTypeLabel:
          state.lang === 'ar' ? 'سجل تقرير معتمد' : 'Approved HSE Report',
        requireReason: true,
        defaultAdminId: activeUser.loginId,
        onVerified: async ({ actorId, reason }) => {
          const nowIso = new Date().toISOString();
          const actorName =
            getLocalizedUserName(activeUser, 'ar') || activeUser.name;
          const cleanReason = reason || 'إلغاء إداري معتمد';
          const res = await trackCloudWrite(
            voidReportInFirestore({
              reportId: report.id,
              cancelledById: actorId,
              cancelledByName: actorName,
              cancellationReason: cleanReason,
              cancelledAt: nowIso,
            })
          );
          if (res.ok) {
            updateLocalState((prev) => ({
              ...prev,
              reports: prev.reports.map((r) =>
                r.id === report.id
                  ? {
                      ...r,
                      status: 'cancelled' as WorkflowStatus,
                      locked: true,
                      cancelledAt: nowIso,
                      cancelledById: actorId,
                      cancelledByName: actorName,
                      cancellationReason: cleanReason,
                      updatedAt: nowIso,
                    }
                  : r
              ),
            }));
            pushToast(
              `تم تحويل السجل (${report.id}) إلى «سجل ملغى» في الأرشيف بنجاح.`,
              'success'
            );
          }
        },
      });
    },
    [activeUser, isPreviewMode, pushToast, trackCloudWrite, updateLocalState]
  );

  const handleRequestVoidDailyReport = useCallback(
    (dr: SupervisorDailyReport) => {
      if (!activeUser || isPreviewMode || !canUnlockApprovedRecord(activeUser)) {
        pushToast(
          'إلغاء التقارير المعتمدة (سجل ملغى) حصري لمدير السلامة (3569) أو الدعم الفني (0000).',
          'warning'
        );
        return;
      }
      setAdminPinConfirmRequest({
        action: 'void_record',
        recordId: dr.id,
        recordTitle: `${dr.date} — ${dr.supervisorName || dr.id}`,
        recordTypeLabel:
          state.lang === 'ar'
            ? 'تقرير يومي معتمد للمشرف'
            : 'Approved Daily Report',
        requireReason: true,
        defaultAdminId: activeUser.loginId,
        onVerified: async ({ actorId, reason }) => {
          const nowIso = new Date().toISOString();
          const actorName =
            getLocalizedUserName(activeUser, 'ar') || activeUser.name;
          const cleanReason = reason || 'إلغاء إداري معتمد';
          const res = await trackCloudWrite(
            voidSupervisorDailyReportInFirestore({
              reportId: dr.id,
              cancelledById: actorId,
              cancelledByName: actorName,
              cancellationReason: cleanReason,
              cancelledAt: nowIso,
            })
          );
          if (res.ok) {
            updateLocalState((prev) => ({
              ...prev,
              supervisorDailyReports: (prev.supervisorDailyReports || []).map(
                (item) =>
                  item.id === dr.id
                    ? {
                        ...item,
                        status: 'cancelled' as WorkflowStatus,
                        locked: true,
                        cancelledAt: nowIso,
                        cancelledById: actorId,
                        cancelledByName: actorName,
                        cancellationReason: cleanReason,
                        updatedAt: nowIso,
                      }
                    : item
              ),
            }));
            pushToast(
              `تم تحويل التقرير اليومي (${dr.id}) إلى «سجل ملغى» بنجاح.`,
              'success'
            );
          }
        },
      });
    },
    [activeUser, isPreviewMode, pushToast, trackCloudWrite, updateLocalState]
  );

  // --- Administrative Violation Minutes (`المحاضر الإدارية`) + Triple Approval Workflow ---
  const handleCreateAdminMinute = async (minute: AdminViolationMinute) => {
    if (!activeUser) return;
    const res = await trackCloudWrite(saveAdminMinuteToFirestore(minute));
    if (res.ok) {
      const nowIso = new Date().toISOString();
      const createAdminRecipients = buildTargetedRecipientIds(
        stateRef.current.users,
        [
          minute.employeeId,
          minute.employeeLoginId,
          activeUser,
          ...resolveSafetyManagerRecipientTokens(stateRef.current.users),
        ]
      );
      const notif: HseNotification = {
        id: `NTF-ADM-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        recipientIds: createAdminRecipients,
        targetUserId: minute.employeeId,
        targetRoute: 'admin_minutes',
        priority: 'urgent',
        titleAr: `محضر إداري بانتظار إقرارك وتوقيعك (${minute.id})`,
        titleEn: `Administrative Minute Awaiting Your Signature (${minute.id})`,
        bodyAr: `تم تحرير محضر إداري بعنوان «${minute.violationTypeLabelAr}» — يرجى الاطلاع وإقرار التوقيع الإلكتروني لإحالته للمشرف.`,
        bodyEn: `An administrative minute "${minute.violationTypeLabelAr}" requires your electronic acknowledgment signature.`,
        read: false,
        createdAt: nowIso,
      };
      knownNotificationIdsRef.current.add(notif.id);
      const nextState = updateLocalState((prev) => ({
        ...prev,
        adminMinutes: [minute, ...(prev.adminMinutes || [])],
        notifications: [notif, ...prev.notifications],
      }));
      if (!res.queuedOffline) {
        void trackCloudWrite(
          saveNotificationsToFirestore([notif], nextState, activeUser.id),
          false
        );
      }
      pushToast(
        `تم إنشاء المحضر الإداري (${minute.id}) وإرساله لإقرار الموظف.`,
        'success'
      );
    }
  };

  const handleEmployeeAcknowledgeAdminMinute = async (params: {
    minuteId: string;
    employeeSignature: string;
    employeeResponseNote?: string;
  }) => {
    if (!activeUser) return;
    const existing = (stateRef.current.adminMinutes || []).find(
      (m) => m.id === params.minuteId
    );
    if (!existing || existing.approvalStage !== 'pending_employee') return;
    const nowIso = new Date().toISOString();
    const updated: AdminViolationMinute = {
      ...existing,
      approvalStage: 'pending_supervisor',
      status: 'pending_supervisor',
      employeeAcknowledgedAt: nowIso,
      employeeSignature: params.employeeSignature,
      employeeResponseNote: params.employeeResponseNote,
      updatedAt: nowIso,
    };
    const res = await trackCloudWrite(saveAdminMinuteToFirestore(updated));
    if (res.ok) {
      const ackAdminRecipients = buildTargetedRecipientIds(
        stateRef.current.users,
        [
          existing.employeeId,
          existing.employeeLoginId,
          existing.createdById,
          activeUser,
          ...resolveActiveShiftSupervisors(
            stateRef.current.users,
            stateRef.current.shiftAttendances
          ),
          ...resolveSafetyManagerRecipientTokens(stateRef.current.users),
        ]
      );
      const notif: HseNotification = {
        id: `NTF-ADM-SUP-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        targetRole: 'supervisor',
        recipientIds: ackAdminRecipients,
        isGlobalEmergency: false,
        targetRoute: 'admin_minutes',
        priority: 'urgent',
        titleAr: `إحالة محضر إداري لاعتماد المشرف (${updated.id})`,
        titleEn: `Admin Minute Ready for Supervisor Verification (${updated.id})`,
        bodyAr: `أقرّ الموظف ${updated.employeeName} بالمحضر الإداري بالتوقيع الإلكتروني، وبانتظار تحقق واعتماد المشرف.`,
        bodyEn: `Employee ${updated.employeeName} acknowledged minute ${updated.id}. Awaiting supervisor verification.`,
        read: false,
        createdAt: nowIso,
      };
      knownNotificationIdsRef.current.add(notif.id);
      const nextState = updateLocalState((prev) => ({
        ...prev,
        adminMinutes: (prev.adminMinutes || []).map((m) =>
          m.id === updated.id ? updated : m
        ),
        notifications: [notif, ...prev.notifications],
      }));
      if (!res.queuedOffline) {
        void trackCloudWrite(
          saveNotificationsToFirestore([notif], nextState, activeUser.id),
          false
        );
      }
      pushToast(
        'تم تسجيل إقرار الموظف بالتوقيع الإلكتروني وإحالة المحضر للمشرف.',
        'success'
      );
    }
  };

  const handleSupervisorApproveAdminMinute = async (params: {
    minuteId: string;
    supervisorSignature: string;
    supervisorVerificationNote?: string;
  }) => {
    if (!activeUser) return;
    const existing = (stateRef.current.adminMinutes || []).find(
      (m) => m.id === params.minuteId
    );
    if (!existing || existing.approvalStage !== 'pending_supervisor') return;
    const nowIso = new Date().toISOString();
    const supName = getLocalizedUserName(activeUser, 'ar') || activeUser.name;
    const supStamp = buildOfficialStamp(activeUser, 'supervisor', nowIso);
    const updated: AdminViolationMinute = {
      ...existing,
      approvalStage: 'pending_manager',
      status: 'pending_manager',
      supervisorReviewedById: activeUser.id,
      supervisorReviewedByName: supName,
      supervisorReviewedAt: nowIso,
      supervisorSignature: params.supervisorSignature,
      supervisorVerificationNote: params.supervisorVerificationNote,
      supervisorStamp: supStamp,
      updatedAt: nowIso,
    };
    const res = await trackCloudWrite(saveAdminMinuteToFirestore(updated));
    if (res.ok) {
      const supAdminRecipients = buildTargetedRecipientIds(
        stateRef.current.users,
        [
          existing.employeeId,
          existing.employeeLoginId,
          activeUser,
          ...resolveManagementApprovalRecipientTokens(stateRef.current.users),
        ]
      );
      const notif: HseNotification = {
        id: `NTF-ADM-MGR-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        targetRole: 'manager',
        recipientIds: supAdminRecipients,
        isGlobalEmergency: false,
        targetRoute: 'admin_minutes',
        priority: 'urgent',
        titleAr: `محضر إداري بانتظار الاعتماد النهائي والختم (${updated.id})`,
        titleEn: `Admin Minute Awaiting Final Manager Approval (${updated.id})`,
        bodyAr: `اعتمد المشرف ${supName} صحة الواقعة في محضر الموظف ${updated.employeeName} — بانتظار الاعتماد النهائي من مدير السلامة.`,
        bodyEn: `Supervisor ${supName} verified minute ${updated.id}. Awaiting final manager seal.`,
        read: false,
        createdAt: nowIso,
      };
      knownNotificationIdsRef.current.add(notif.id);
      const nextState = updateLocalState((prev) => ({
        ...prev,
        adminMinutes: (prev.adminMinutes || []).map((m) =>
          m.id === updated.id ? updated : m
        ),
        notifications: [notif, ...prev.notifications],
      }));
      if (!res.queuedOffline) {
        void trackCloudWrite(
          saveNotificationsToFirestore([notif], nextState, activeUser.id),
          false
        );
      }
      pushToast(
        'تم اعتماد المشرف وإحالة المحضر لمدير السلامة للاعتماد النهائي.',
        'success'
      );
    }
  };

  const handleManagerApproveAdminMinute = async (params: {
    minuteId: string;
    managerSignature: string;
    managerDecisionNote?: string;
  }) => {
    if (!activeUser) return;
    const existing = (stateRef.current.adminMinutes || []).find(
      (m) => m.id === params.minuteId
    );
    if (!existing || existing.approvalStage !== 'pending_manager') return;
    const nowIso = new Date().toISOString();
    const mgrName = getLocalizedUserName(activeUser, 'ar') || activeUser.name;
    const mgrStamp = buildOfficialStamp(activeUser, 'executive', nowIso);
    const updated: AdminViolationMinute = {
      ...existing,
      approvalStage: 'approved',
      status: 'approved',
      locked: true,
      managerApprovedById: activeUser.id,
      managerApprovedByName: mgrName,
      managerApprovedAt: nowIso,
      managerSignature: params.managerSignature,
      managerDecisionNote: params.managerDecisionNote,
      managerStamp: mgrStamp,
      updatedAt: nowIso,
    };
    const res = await trackCloudWrite(saveAdminMinuteToFirestore(updated));
    if (res.ok) {
      const finalAdminRecipients = buildTargetedRecipientIds(
        stateRef.current.users,
        [
          updated.employeeId,
          updated.employeeLoginId,
          updated.supervisorReviewedById,
          activeUser,
        ]
      );
      const notif: HseNotification = {
        id: `NTF-ADM-FIN-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        recipientIds: finalAdminRecipients,
        targetUserId: updated.employeeId,
        isGlobalEmergency: false,
        targetRoute: 'admin_minutes',
        priority: 'urgent',
        titleAr: `اعتماد نهائي لمحضر إداري (${updated.id})`,
        titleEn: `Final Approval of Administrative Minute (${updated.id})`,
        bodyAr: `تم الاعتماد النهائي والختم الرقمي للمحضر (${updated.id}) وربط خصم (${updated.deductionPoints} نقطة) بمؤشر الانضباط.`,
        bodyEn: `Minute ${updated.id} received final executive approval (-${updated.deductionPoints} discipline points).`,
        read: false,
        createdAt: nowIso,
      };
      knownNotificationIdsRef.current.add(notif.id);
      const nextState = updateLocalState((prev) => ({
        ...prev,
        adminMinutes: (prev.adminMinutes || []).map((m) =>
          m.id === updated.id ? updated : m
        ),
        notifications: [notif, ...prev.notifications],
      }));
      if (!res.queuedOffline) {
        void trackCloudWrite(
          saveNotificationsToFirestore([notif], nextState, activeUser.id),
          false
        );
      }
      pushToast(
        `تم الاعتماد النهائي والختم الرقمي للمحضر (${updated.id}) وتحديث مؤشر الانضباط.`,
        'success'
      );
    }
  };

  const handleRequestVoidAdminMinute = (minute: AdminViolationMinute) => {
    if (!activeUser || isPreviewMode || !canUnlockApprovedRecord(activeUser)) {
      pushToast(
        'إلغاء المحاضر المعتمدة (سجل ملغى) حصري لمدير السلامة (3569) أو الدعم الفني (0000).',
        'warning'
      );
      return;
    }
    setAdminPinConfirmRequest({
      action: 'void_record',
      recordId: minute.id,
      recordTitle: `${minute.violationTypeLabelAr} — ${minute.employeeName} (-${minute.deductionPoints})`,
      recordTypeLabel:
        state.lang === 'ar'
          ? 'محضر مخالفة إدارية معتمد'
          : 'Approved Administrative Minute',
      requireReason: true,
      defaultAdminId: activeUser.loginId,
      onVerified: async ({ actorId, reason }) => {
        const nowIso = new Date().toISOString();
        const actorName =
          getLocalizedUserName(activeUser, 'ar') || activeUser.name;
        const cleanReason = reason || 'إلغاء إداري معتمد';
        const res = await trackCloudWrite(
          voidAdminMinuteInFirestore({
            minuteId: minute.id,
            cancelledById: actorId,
            cancelledByName: actorName,
            cancellationReason: cleanReason,
            cancelledAt: nowIso,
          })
        );
        if (res.ok) {
          updateLocalState((prev) => ({
            ...prev,
            adminMinutes: (prev.adminMinutes || []).map((m) =>
              m.id === minute.id
                ? {
                    ...m,
                    status: 'cancelled' as WorkflowStatus,
                    approvalStage: 'cancelled',
                    locked: true,
                    cancelledAt: nowIso,
                    cancelledById: actorId,
                    cancelledByName: actorName,
                    cancellationReason: cleanReason,
                    updatedAt: nowIso,
                  }
                : m
            ),
          }));
          pushToast(
            `تم تحويل المحضر (${minute.id}) إلى «سجل ملغى» وإزالة أثره من مؤشر الانضباط.`,
            'success'
          );
        }
      },
    });
  };

  // Route-driven lazy loader (one-time getDocs with 60s TTL cache).
  // Prevents eagerly fetching secondary collections (medical_cases, admin_minutes,
  // performance_alerts, shift_handovers, supervisor_daily_reports, shift_attendances) on startup.
  useEffect(() => {
    if (!activeUser) return;
    let cancelled = false;
    const isIsolated = isIsolatedEmployeeRole(activeUser);
    const scope = isIsolated ? { user: activeUser } : undefined;

    const mergePendingLocal = <
      T extends { id: string; updatedAt?: string; createdAt?: string; submittedAt?: string }
    >(
      collectionName: string,
      remoteList: T[],
      prevList: T[]
    ): T[] => {
      const pendingIds = getPendingLocalWriteDocIds(collectionName);
      if (pendingIds.size === 0 || prevList.length === 0) {
        return remoteList;
      }
      const byId = new Map<string, T>();
      for (const item of remoteList) byId.set(item.id, item);
      const getItemMs = (item: T): number => {
        const raw = item.updatedAt || item.submittedAt || item.createdAt || '';
        const ms = Date.parse(raw);
        return Number.isFinite(ms) ? ms : 0;
      };
      for (const localItem of prevList) {
        if (!pendingIds.has(localItem.id)) continue;
        const remoteItem = byId.get(localItem.id);
        if (!remoteItem || getItemMs(localItem) > getItemMs(remoteItem)) {
          byId.set(localItem.id, localItem);
        }
      }
      return Array.from(byId.values()).sort(
        (a, b) => getItemMs(b) - getItemMs(a)
      );
    };

    const dedupeAttendances = (
      remoteAttendances: ShiftAttendanceRecord[],
      prevAttendances: ShiftAttendanceRecord[]
    ): ShiftAttendanceRecord[] => {
      const mergedAttendances = mergePendingLocal(
        'shift_attendances',
        remoteAttendances,
        prevAttendances
      );
      const byDateShift = new Map<string, ShiftAttendanceRecord>();
      for (const rec of mergedAttendances) {
        const key = `${rec.date}__${rec.shift}`;
        const existing = byDateShift.get(key);
        if (!existing) {
          byDateShift.set(key, rec);
          continue;
        }
        const recMs = Date.parse(rec.updatedAt || rec.submittedAt || '') || 0;
        const existingMs =
          Date.parse(existing.updatedAt || existing.submittedAt || '') || 0;
        const canonicalId = buildShiftAttendanceDocId(rec.date, rec.shift);
        if (
          recMs > existingMs ||
          (recMs === existingMs && rec.id === canonicalId)
        ) {
          byDateShift.set(key, rec);
        }
      }
      const SHIFT_RANK: Record<ShiftType, number> = {
        night: 3,
        evening: 2,
        morning: 1,
      };
      return Array.from(byDateShift.values()).sort((a, b) => {
        const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
        if (dateCmp !== 0) return dateCmp;
        return (SHIFT_RANK[b.shift] || 0) - (SHIFT_RANK[a.shift] || 0);
      });
    };

    const needed = new Set<string>();
    switch (effectiveRoute) {
      case 'dashboard':
        needed.add('reports');
        needed.add('tasks');
        if (isSystemAdmin(activeUser)) {
          needed.add('medical_cases');
          needed.add('admin_minutes');
        }
        break;
      case 'reports':
      case 'reports_archive':
      case 'inspections':
      case 'elevator_reports':
      case 'oversight':
        needed.add('reports');
        break;
      case 'incident_investigation':
        needed.add('reports');
        needed.add('medical_cases');
        break;
      case 'tasks':
      case 'floors':
        needed.add('tasks');
        needed.add('reports');
        if (effectiveRoute === 'tasks' && !isIsolated) {
          needed.add('shift_attendances');
        }
        break;
      case 'medical_cases':
        needed.add('medical_cases');
        break;
      case 'admin_minutes':
        needed.add('admin_minutes');
        if (canAccessRouteForUser('employee_performance', activeUser)) {
          needed.add('reports');
          needed.add('tasks');
          needed.add('shift_attendances');
          needed.add('shift_handovers');
          if (!isIsolated) {
            needed.add('supervisor_daily_reports');
          }
          needed.add('performance_alerts');
        }
        break;
      case 'shift_attendance':
        needed.add('shift_attendances');
        break;
      case 'shift_handover':
        needed.add('shift_handovers');
        needed.add('reports');
        needed.add('tasks');
        needed.add('shift_attendances');
        needed.add('medical_cases');
        break;
      case 'supervisor_daily_report':
        needed.add('supervisor_daily_reports');
        needed.add('reports');
        needed.add('tasks');
        needed.add('shift_attendances');
        needed.add('shift_handovers');
        needed.add('medical_cases');
        break;
      case 'supervisor_review':
        needed.add('reports');
        needed.add('tasks');
        if (!isIsolated) {
          needed.add('supervisor_daily_reports');
        }
        break;
      case 'final_reports':
        needed.add('reports');
        needed.add('tasks');
        if (!isIsolated) {
          needed.add('supervisor_daily_reports');
          needed.add('medical_cases');
          needed.add('shift_attendances');
          needed.add('admin_minutes');
          needed.add('performance_alerts');
        }
        break;
      case 'kpi':
        needed.add('reports');
        needed.add('tasks');
        needed.add('medical_cases');
        if (!isIsolated) {
          needed.add('supervisor_daily_reports');
          needed.add('shift_attendances');
        }
        break;
      case 'employee_performance':
        needed.add('reports');
        needed.add('tasks');
        needed.add('shift_attendances');
        needed.add('shift_handovers');
        if (!isIsolated) {
          needed.add('supervisor_daily_reports');
        }
        needed.add('performance_alerts');
        needed.add('admin_minutes');
        break;
      default:
        break;
    }

    if (profileModalOpen) {
      needed.add('admin_minutes');
    }
    if (notificationsOpen) {
      needed.add('performance_alerts');
    }

    const includePendingQueues =
      !isIsolated &&
      (effectiveRoute === 'dashboard' ||
        effectiveRoute === 'shift_handover' ||
        effectiveRoute === 'supervisor_review' ||
        effectiveRoute === 'final_reports');

    const tasksToRun: Promise<void>[] = [];

    if (needed.has('reports')) {
      tasksToRun.push(
        loadReportsFromFirestore(scope, {
          includePendingQueue: includePendingQueues,
        }).then((remoteReports) => {
          if (cancelled) return;
          updateLocalState((prev) => ({
            ...prev,
            reports: mergePendingLocal('reports', remoteReports, prev.reports || []),
          }));
          loadedOperationalCollectionsRef.current.add('reports');
        })
      );
    }

    if (needed.has('tasks')) {
      tasksToRun.push(
        loadTasksFromFirestore(scope, {
          includePendingQueue: includePendingQueues,
        }).then((remoteTasks) => {
          if (cancelled) return;
          updateLocalState((prev) => ({
            ...prev,
            tasks: mergePendingLocal('tasks', remoteTasks, prev.tasks || []),
          }));
        })
      );
    }

    if (needed.has('medical_cases')) {
      tasksToRun.push(
        loadMedicalCasesFromFirestore(scope).then((remoteCases) => {
          if (cancelled) return;
          remoteCases.forEach((c) => knownMedicalCaseIdsRef.current.add(c.id));
          medicalSnapshotReadyRef.current = true;
          updateLocalState((prev) => ({
            ...prev,
            medicalCases: mergePendingLocal(
              'medical_cases',
              remoteCases,
              prev.medicalCases || []
            ),
          }));
          loadedOperationalCollectionsRef.current.add('medical');
        })
      );
    }

    let attendancesLoadPromise: Promise<ShiftAttendanceRecord[]> | null = null;
    if (needed.has('shift_attendances')) {
      attendancesLoadPromise = loadShiftAttendancesFromFirestore().then(
        (remoteAttendances) => {
          const merged = dedupeAttendances(
            remoteAttendances,
            stateRef.current.shiftAttendances || []
          );
          if (!cancelled) {
            updateLocalState((prev) => ({
              ...prev,
              shiftAttendances: dedupeAttendances(
                remoteAttendances,
                prev.shiftAttendances || []
              ),
            }));
            loadedOperationalCollectionsRef.current.add('attendances');
          }
          return merged;
        }
      );
      tasksToRun.push(attendancesLoadPromise.then(() => undefined));
    }

    if (needed.has('shift_handovers')) {
      tasksToRun.push(
        (attendancesLoadPromise
          ? attendancesLoadPromise.catch(
              () => stateRef.current.shiftAttendances || []
            )
          : Promise.resolve(stateRef.current.shiftAttendances || [])
        ).then((effectiveAttendances) =>
          loadShiftHandoversFromFirestore(scope, {
            shiftAttendances: effectiveAttendances,
          }).then((remoteHandovers) => {
            if (cancelled) return;
            updateLocalState((prev) => ({
              ...prev,
              shiftHandovers: mergePendingLocal(
                'shift_handovers',
                remoteHandovers,
                prev.shiftHandovers || []
              ),
            }));
            loadedOperationalCollectionsRef.current.add('handovers');
          })
        )
      );
    }

    if (needed.has('supervisor_daily_reports') && !isIsolated) {
      tasksToRun.push(
        loadSupervisorDailyReportsFromFirestore().then((remoteDaily) => {
          if (cancelled) return;
          updateLocalState((prev) => ({
            ...prev,
            supervisorDailyReports: mergePendingLocal(
              'supervisor_daily_reports',
              remoteDaily,
              prev.supervisorDailyReports || []
            ),
          }));
          loadedOperationalCollectionsRef.current.add('dailyReports');
        })
      );
    }

    if (needed.has('performance_alerts')) {
      tasksToRun.push(
        loadPerformanceAlertsFromFirestore(scope).then((remoteAlerts) => {
          if (cancelled) return;
          updateLocalState((prev) => ({
            ...prev,
            performanceAlerts: remoteAlerts,
          }));
        })
      );
    }

    if (needed.has('admin_minutes')) {
      tasksToRun.push(
        loadAdminMinutesFromFirestore(scope).then((remoteMinutes) => {
          if (cancelled) return;
          updateLocalState((prev) => ({
            ...prev,
            adminMinutes: remoteMinutes,
          }));
          loadedOperationalCollectionsRef.current.add('admin_minutes');
        })
      );
    }

    if (tasksToRun.length > 0) {
      void Promise.allSettled(tasksToRun).then((results) => {
        if (cancelled) return;
        const rejected = results.filter(
          (r): r is PromiseRejectedResult => r.status === 'rejected'
        );
        const fulfilledCount = results.length - rejected.length;

        if (rejected.length > 0) {
          notifyCloudReadFailure(`route:${effectiveRoute}`, rejected[0].reason);
          if (fulfilledCount === 0) {
            setCloudSyncStatus(isWriteQuotaExhausted() ? 'quota' : 'offline');
          } else {
            markCloudSynced();
          }
        } else {
          markCloudSynced();
        }

        if (
          effectiveRoute === 'supervisor_daily_report' &&
          loadedOperationalCollectionsRef.current.has('dailyReports') &&
          loadedOperationalCollectionsRef.current.has('reports') &&
          loadedOperationalCollectionsRef.current.has('attendances') &&
          loadedOperationalCollectionsRef.current.has('handovers')
        ) {
          setIsDailyAutoCompileReady(true);
        }
      });
    } else if (
      effectiveRoute === 'supervisor_daily_report' &&
      loadedOperationalCollectionsRef.current.has('dailyReports') &&
      loadedOperationalCollectionsRef.current.has('reports') &&
      loadedOperationalCollectionsRef.current.has('attendances') &&
      loadedOperationalCollectionsRef.current.has('handovers')
    ) {
      setIsDailyAutoCompileReady(true);
    }

    return () => {
      cancelled = true;
    };
  }, [
    activeUserId,
    activeUser?.role,
    activeUserRolesKey,
    effectiveRoute,
    profileModalOpen,
    notificationsOpen,
    markCloudSynced,
    notifyCloudReadFailure,
    updateLocalState,
  ]);

  // Real-time onSnapshot ONLY for the currently viewed pending queue (deduplicated & cleanly unsubscribed).
  useEffect(() => {
    if (!activeUser || !activeUserId) return;
    const isIsolated = isIsolatedEmployeeRole(activeUser);
    const scope = isIsolated ? { user: activeUser } : undefined;
    const unsubs: Array<() => void> = [];

    if (
      !isIsolated &&
      (effectiveRoute === 'supervisor_review' || effectiveRoute === 'final_reports')
    ) {
      unsubs.push(
        subscribeToPendingReportsQueue(
          (pendingReports) => {
            updateLocalState((prev) => {
              const byId = new Map<string, HseReport>();
              for (const r of prev.reports || []) byId.set(r.id, r);
              for (const r of pendingReports) byId.set(r.id, r);
              const merged = Array.from(byId.values()).sort(
                (a, b) =>
                  (Date.parse(b.createdAt || '') || 0) -
                  (Date.parse(a.createdAt || '') || 0)
              );
              return { ...prev, reports: merged };
            });
          },
          (err) => {
            notifyCloudReadFailure('pending_reports_queue', err);
          }
        )
      );
      unsubs.push(
        subscribeToPendingTasksQueue(
          (pendingTasks) => {
            updateLocalState((prev) => {
              const byId = new Map<string, HseTask>();
              for (const tk of prev.tasks || []) byId.set(tk.id, tk);
              for (const tk of pendingTasks) byId.set(tk.id, tk);
              const merged = Array.from(byId.values()).sort(
                (a, b) =>
                  (Date.parse(b.createdAt || '') || 0) -
                  (Date.parse(a.createdAt || '') || 0)
              );
              return { ...prev, tasks: merged };
            });
          },
          (err) => {
            notifyCloudReadFailure('pending_tasks_queue', err);
          }
        )
      );
    } else if (effectiveRoute === 'tasks') {
      if (isIsolated) {
        unsubs.push(
          subscribeToTasks(
            (remoteTasks) => {
              updateLocalState((prev) => ({ ...prev, tasks: remoteTasks }));
            },
            (err) => {
              notifyCloudReadFailure('tasks_live', err);
            },
            scope
          )
        );
      } else {
        unsubs.push(
          subscribeToPendingTasksQueue(
            (pendingTasks) => {
              updateLocalState((prev) => {
                const byId = new Map<string, HseTask>();
                for (const tk of prev.tasks || []) byId.set(tk.id, tk);
                for (const tk of pendingTasks) byId.set(tk.id, tk);
                const merged = Array.from(byId.values()).sort(
                  (a, b) =>
                    (Date.parse(b.createdAt || '') || 0) -
                    (Date.parse(a.createdAt || '') || 0)
                );
                return { ...prev, tasks: merged };
              });
            },
            (err) => {
              notifyCloudReadFailure('pending_tasks_queue', err);
            }
          )
        );
      }
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [
    activeUserId,
    activeUser?.role,
    activeUserRolesKey,
    effectiveRoute,
    notifyCloudReadFailure,
    updateLocalState,
  ]);

  const attendanceLoaded = Boolean(
    loggedInUser && attendanceLoadedForUserId === loggedInUser.id
  );

  // Post-Login Daily Shift Attendance Prompt ("تأكيد تسجيل الحضور والوردية"):
  // - Waits strictly until the live Firestore attendance snapshot finishes loading (`attendanceLoaded === true`).
  // - Excludes ONLY Technical Support (`0000` / `الدعم الفني`) and simulated Role Preview mode.
  // - Tracks per-user + todayDate strictly in React state (never stale localStorage/sessionStorage)
  //   so switching accounts on a shared iPad/device always prompts the newly logged-in employee.
  // - Reliably matches user by ANY identifier (`employeeId`, `loginId`, `code`, `id`, `username`, or Arabic/English name)
  //   and prompts whenever they do NOT already have a confirmed status (`Present`, `Late`, `Off`, `Leave`) for today.
  useEffect(() => {
    if (!loggedInUser) {
      setDailyAttendancePromptOpen(false);
      return;
    }

    const assignedShift = getEmployeeAssignedShift(loggedInUser);
    const shiftOperationalDate = getOperationalDateForShift(assignedShift);
    const shouldShow = shouldPromptAttendance({
      currentUser: loggedInUser,
      isPreviewMode: isPreviewMode || previewRole !== null,
      attendanceLoaded,
      shiftAttendances: state.shiftAttendances,
      todayDate: shiftOperationalDate,
      handledSessionKeys: handledAttendancePromptKeys,
    });

    setDailyAttendancePromptOpen(shouldShow);
  }, [
    loggedInUser,
    previewRole,
    isPreviewMode,
    attendanceLoaded,
    state.shiftAttendances,
    handledAttendancePromptKeys,
  ]);

  const handleSkipDailyCheckIn = () => {
    if (loggedInUser) {
      const assignedShift = getEmployeeAssignedShift(loggedInUser);
      const shiftOperationalDate = getOperationalDateForShift(assignedShift);
      const userKey = loggedInUser.id || loggedInUser.loginId || '';
      if (userKey) {
        const promptKey = buildAttendancePromptKey(
          userKey,
          shiftOperationalDate
        );
        setHandledAttendancePromptKeys((prev) => ({
          ...prev,
          [promptKey]: 'skipped',
        }));
      }
    }
    setDailyAttendancePromptOpen(false);
  };

  // Single-write Firestore check-in confirmation with cross-shift atomic daily lock
  const handleConfirmDailyCheckIn = async (chosenShift: ShiftType) => {
    if (
      !loggedInUser ||
      isPreviewMode ||
      previewRole !== null ||
      !canAutoCheckInUser(loggedInUser, isPreviewMode) ||
      submittingDailyCheckIn
    ) {
      return;
    }
    setSubmittingDailyCheckIn(true);
    try {
      // Strictly validate auto-attendance against the employee's assigned 9-hour shift window (-120m to +60m)
      const now = new Date();
      const hasExplicitShift = Boolean(
        loggedInUser.assignedShift || loggedInUser.defaultShift
      );
      const effectiveEmployeeForCheckIn = hasExplicitShift
        ? loggedInUser
        : { ...loggedInUser, assignedShift: chosenShift };
      const autoAttendance = processAutoAttendance(effectiveEmployeeForCheckIn, now);

      if (!autoAttendance) {
        const assignedShift = getEmployeeAssignedShift(effectiveEmployeeForCheckIn);
        const sched = SHIFT_SCHEDULE_BY_TYPE[assignedShift];
        setDailyAttendancePromptOpen(false);
        pushToast(
          state.lang === 'ar'
            ? `تم تجاهل التحضير الآلي لأن الوقت الحالي خارج نطاق ورديتك المسجلة (${sched.name}: ${sched.hoursLabel}).`
            : `Auto-attendance skipped: current Makkah time is outside your assigned shift window (${sched.nameEn}: ${sched.hoursLabel}).`,
          'info'
        );
        return;
      }

      const targetShift: ShiftType = autoAttendance.shift;
      const todayDate = autoAttendance.operationalDate;
      const userKey = loggedInUser.id || loggedInUser.loginId || '';
      const promptKey = userKey
        ? buildAttendancePromptKey(userKey, todayDate)
        : '';

      const alreadyConfirmedToday = hasConfirmedAttendanceForToday(
        stateRef.current.shiftAttendances,
        loggedInUser,
        todayDate
      );

      if (alreadyConfirmedToday) {
        if (promptKey) {
          setHandledAttendancePromptKeys((prev) => ({
            ...prev,
            [promptKey]: 'checked_in',
          }));
        }
        setDailyAttendancePromptOpen(false);
        pushToast(
          state.lang === 'ar'
            ? 'تم تسجيل حالتك مسبقاً لليوم في ورديتك ولا يمكن تكرار التحضير.'
            : 'Your attendance status for today is already recorded in your shift.',
          'info'
        );
        return;
      }

      const nowIso = autoAttendance.checkInTime;
      const exactTimeLabel = autoAttendance.checkInTimeLabel;
      const shiftFrom = autoAttendance.shiftFrom;
      const shiftTo = autoAttendance.shiftTo;
      const actorNameAr =
        getLocalizedUserName(loggedInUser, 'ar') || loggedInUser.name;
      const docId = buildShiftAttendanceDocId(todayDate, targetShift);

      const selfEntry: ShiftAttendanceEntry = {
        userId: loggedInUser.id,
        loginId: loggedInUser.loginId,
        userName: actorNameAr,
        userRole: loggedInUser.role,
        status: autoAttendance.canonicalStatus,
        shiftFrom,
        shiftTo,
        checkInAt: nowIso,
        checkInTimeLabel: exactTimeLabel,
        verificationMethod: 'auto_login',
      };

      const existingShiftRec = (stateRef.current.shiftAttendances || []).find(
        (r) => r.date === todayDate && r.shift === targetShift
      );
      const fallbackEntries = [
        ...(existingShiftRec?.entries || []).filter(
          (e) => !matchesAttendanceEntryUser(e, loggedInUser)
        ),
        selfEntry,
      ];
      const fallbackSummary = computeAttendanceSummary(fallbackEntries);

      const fallbackRecord: ShiftAttendanceRecord = {
        id: docId,
        date: todayDate,
        shift: targetShift,
        supervisorId: existingShiftRec?.supervisorId || 'system-auto-checkin',
        supervisorName: existingShiftRec?.supervisorName || 'التحضير الآلي',
        submittedAt: existingShiftRec?.submittedAt || nowIso,
        updatedAt: nowIso,
        editedById: loggedInUser.id,
        editedByName: actorNameAr,
        editedAt: nowIso,
        notes:
          existingShiftRec?.notes ||
          buildAutoArabicShiftSummary({
            present: fallbackSummary.present,
            substitute: fallbackSummary.substitute || 0,
            offLeave:
              (fallbackSummary.dayOff || 0) +
              (fallbackSummary.officialLeave || 0),
            sickLeave: fallbackSummary.sickLeave || 0,
            absent: fallbackSummary.absent || 0,
          }),
        entries: fallbackEntries,
        summary: fallbackSummary,
      };

      // Strictly ONE atomic Firestore transaction updating ONLY the employee's own assigned shift document
      const {
        result: checkInResult,
        record: committedRecord,
        skippedReason,
      } = await recordAutoLoginCheckInToFirestore({
        docId,
        date: todayDate,
        shift: targetShift,
        entry: selfEntry,
        actorName: actorNameAr,
        notesBuilder: buildAutoArabicShiftSummary,
        fallbackRecord,
        updatedByUserId: loggedInUser.id,
        managerNotification: null,
      });

      if (skippedReason === 'already_recorded_today') {
        if (promptKey) {
          setHandledAttendancePromptKeys((prev) => ({
            ...prev,
            [promptKey]: 'checked_in',
          }));
        }
        setDailyAttendancePromptOpen(false);
        pushToast(
          state.lang === 'ar'
            ? 'يوجد سجل حضور أو إجازة مسجل لك اليوم بالفعل — تم منع التكرار.'
            : 'An attendance or leave record already exists for you today.',
          'info'
        );
        return;
      }

      if (skippedReason === 'roster_locked') {
        setDailyAttendancePromptOpen(false);
        pushToast(
          state.lang === 'ar'
            ? 'كشف هذه الوردية معتمد ومقفل من مدير السلامة.'
            : 'This shift roster is already approved and locked by the Safety Manager.',
          'warning'
        );
        return;
      }

      await trackCloudWrite(Promise.resolve(checkInResult));
      if (!checkInResult.ok) return;

      if (promptKey) {
        setHandledAttendancePromptKeys((prev) => ({
          ...prev,
          [promptKey]: 'checked_in',
        }));
      }

      // Immediately update local state deduplicated by date + shift
      updateLocalState((prev) => {
        const filtered = (prev.shiftAttendances || []).filter(
          (s) =>
            s.id !== committedRecord.id &&
            !(s.date === committedRecord.date && s.shift === committedRecord.shift)
        );
        const SHIFT_RANK: Record<ShiftType, number> = {
          night: 3,
          evening: 2,
          morning: 1,
        };
        const nextList = [committedRecord, ...filtered].sort((a, b) => {
          const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
          if (dateCmp !== 0) return dateCmp;
          return (SHIFT_RANK[b.shift] || 0) - (SHIFT_RANK[a.shift] || 0);
        });
        return {
          ...prev,
          shiftAttendances: nextList,
        };
      });

      setDailyAttendancePromptOpen(false);
      setAttendanceConfirmBanner({
        shift: targetShift,
        checkInTime: exactTimeLabel,
        date: todayDate,
      });
      pushToast(
        state.lang === 'ar'
          ? `تم تسجيل حضورك بنجاح في ${getShiftLabel('ar', targetShift)} الساعة ${exactTimeLabel}.`
          : `Checked in successfully for ${getShiftLabel('en', targetShift)} at ${exactTimeLabel}.`,
        'success'
      );
    } finally {
      setSubmittingDailyCheckIn(false);
    }
  };

  const handleIssuePerformanceAlert = async (alert: PerformanceAlert) => {
    if (isPreviewMode) {
      pushToast(
        state.lang === 'ar'
          ? 'وضع المعاينة للقراءة فقط — لا يمكن إصدار تنبيهات أداء أثناء المعاينة.'
          : 'Preview Mode is read-only — performance alerts cannot be issued during preview.',
        'info'
      );
      return;
    }
    if (!activeUser || !canManagePerformanceAlerts(activeUser)) {
      pushToast(
        state.lang === 'ar'
          ? 'صلاحية إصدار تنبيهات الأداء والمخالفات حصرية لمدير السلامة فقط.'
          : 'Issuing performance alerts is restricted exclusively to the Safety Manager.',
        'warning'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    // Strictly private: ONLY the Targeted Employee and the Safety Manager (3569)
    const privateAlertRecipients = buildTargetedRecipientIds(
      stateRef.current.users,
      [
        alert.targetUserId,
        alert.targetLoginId,
        activeUser,
        ...resolveSafetyManagerRecipientTokens(stateRef.current.users),
      ]
    );
    const targetNotif: HseNotification = {
      id: `NTF-ALT-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      targetUserId: alert.targetUserId,
      targetUserIds: [alert.targetUserId, alert.targetLoginId || ''].filter(Boolean),
      recipientIds: privateAlertRecipients,
      isGlobalEmergency: false,
      targetRoute: 'employee_performance',
      performanceAlertId: alert.id,
      priority: 'normal',
      titleAr: alert.titleAr,
      titleEn: alert.titleEn,
      bodyAr: `${alert.description}\n— صادر بواسطة: ${alert.issuedByName}`,
      bodyEn: `${alert.description}\n— Issued by: ${alert.issuedByName}`,
      read: false,
      createdAt: nowIso,
    };

    const nextState = updateLocalState((prev) => ({
      ...prev,
      performanceAlerts: [alert, ...(prev.performanceAlerts || [])],
      notifications: [targetNotif, ...(prev.notifications || [])],
    }));

    const alertRes = await trackCloudWrite(
      savePerformanceAlertToFirestore(alert)
    );
    if (alertRes.ok && !alertRes.queuedOffline) {
      void trackCloudWrite(
        saveNotificationsToFirestore([targetNotif], nextState, activeUser.id),
        false
      );
    }

    if (alertRes.ok) {
      pushToast(
        state.lang === 'ar'
          ? `تم توثيق وإرسال التنبيه الرسمي إلى ${alert.targetUserName} بنجاح.`
          : `Official notice issued and sent to ${alert.targetUserName}.`,
        'success'
      );
    }
  };

  const handleAcknowledgePerformanceAlert = async (alertId: string) => {
    if (!activeUser || isPreviewMode) return;
    const targetAlert = (stateRef.current.performanceAlerts || []).find(
      (a) => a.id === alertId
    );
    if (!targetAlert || targetAlert.acknowledgedAt) return;

    const nowIso = new Date().toISOString();
    const actorName = getLocalizedUserName(activeUser, state.lang) || activeUser.name;

    const ackManagerRecipients = buildTargetedRecipientIds(
      stateRef.current.users,
      [
        targetAlert.issuedById,
        ...resolveSafetyManagerRecipientTokens(stateRef.current.users),
      ]
    );

    const ackNotif: HseNotification = {
      id: `NTF-ALT-ACK-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      targetRole: 'manager',
      recipientIds: ackManagerRecipients,
      isGlobalEmergency: false,
      targetRoute: 'employee_performance',
      performanceAlertId: alertId,
      titleAr: `تأكيد اطلاع موظف على تنبيه — ${actorName}`,
      titleEn: `Notice Acknowledged — ${actorName}`,
      bodyAr: `أكد ${actorName} اطلاعه على (${targetAlert.titleAr}) بتاريخ ${formatMakkahTimestamp(nowIso)}.`,
      bodyEn: `${actorName} acknowledged (${targetAlert.titleEn}) at ${formatMakkahTimestamp(nowIso)}.`,
      read: false,
      createdAt: nowIso,
    };

    const nextState = updateLocalState((prev) => ({
      ...prev,
      performanceAlerts: (prev.performanceAlerts || []).map((al) =>
        al.id === alertId
          ? {
              ...al,
              acknowledgedAt: nowIso,
              acknowledgedById: activeUser.id,
              acknowledgedByName: actorName,
              updatedAt: nowIso,
            }
          : al
      ),
      notifications: [ackNotif, ...(prev.notifications || [])],
    }));

    const res = await trackCloudWrite(
      acknowledgePerformanceAlertInFirestore({
        alertId,
        acknowledgedById: activeUser.id,
        acknowledgedByName: actorName,
        acknowledgedAt: nowIso,
      })
    );
    if (res.ok && !res.queuedOffline) {
      void trackCloudWrite(
        saveNotificationsToFirestore([ackNotif], nextState, activeUser.id),
        false
      );
    }

    if (res.ok) {
      pushToast(
        state.lang === 'ar'
          ? 'تم تسجيل تأكيد اطلاعك على التنبيه وتوثيق الوقت سحابياً.'
          : 'Notice acknowledgement timestamp recorded in cloud.',
        'success'
      );
    }
  };

  const handleDeletePerformanceAlert = async (alertId: string) => {
    if (!activeUser || isPreviewMode || !canManagePerformanceAlerts(activeUser)) return;
    const knownNotifications = stateRef.current.notifications || [];
    updateLocalState((prev) => ({
      ...prev,
      performanceAlerts: (prev.performanceAlerts || []).filter(
        (al) => al.id !== alertId
      ),
      notifications: (prev.notifications || []).filter(
        (n) => n.performanceAlertId !== alertId
      ),
    }));

    const [res] = await Promise.all([
      trackCloudWrite(deletePerformanceAlertFromFirestore(alertId)),
      deleteLinkedNotificationsFromFirestore(alertId, knownNotifications),
    ]);

    if (res.ok) {
      pushToast(
        state.lang === 'ar'
          ? 'تم حذف التنبيه وإزالة إشعاره وإعادة احتساب الامتثال النهائي بنجاح.'
          : 'Performance alert deleted, notification removed, and final compliance recalculated.',
        'info'
      );
    }
  };

  const handlePrintEmployeeEvaluation = (
    evaluation: EmployeeMonthlyEvaluation
  ) => {
    setPrintingReportId(null);
    setPrintingKpi(null);
    setPrintingMedicalCase(null);
    setPrintingDailyReport(null);
    setPrintingShiftHandover(null);
    setPrintingEmployeeEval(evaluation);
  };

  const handleSendHrEvaluationEmail = (
    evaluation: EmployeeMonthlyEvaluation
  ) => {
    const isAr = state.lang === 'ar';
    const roleLabel = getRoleLabel(state.lang, evaluation.user.role);
    const subject = isAr
      ? `كشف التقييم الشهري للأداء والامتثال (HR) — ${evaluation.localizedName} (${evaluation.evaluationMonth})`
      : `Monthly HR Performance & Compliance Evaluation — ${evaluation.localizedName} (${evaluation.evaluationMonth})`;

    const kpiSummaryAr =
      evaluation.roleTrack === 'supervisor'
        ? `- نسبة الامتثال الإشرافي: ${evaluation.supervisoryComplianceRate}%\n- تقارير المشرف اليومية للسلامة: ${evaluation.dailyReportsSubmitted}\n- مراجعات الجولات والبلاغات والمهام: ${evaluation.supervisorReviewsCompleted} (بلاغات وجولات ${evaluation.reviewedReportsCount} / مهام ${evaluation.reviewedTasksCount})\n- البلاغات المتأخرة (>48س): ${evaluation.overdueShiftReportsCount}`
        : `- نسبة إنجاز المهام: ${evaluation.taskCompletionRate}% (${evaluation.tasksCompleted}/${evaluation.tasksAssigned})\n- الجولات التفتيشية الميدانية: ${evaluation.inspectionsConducted}\n- بلاغات الحوادث والملاحظات: ${evaluation.incidentReportsSubmitted}\n- إجمالي الأنشطة الميدانية المنجزة: ${evaluation.tasksCompleted + evaluation.inspectionsConducted + evaluation.incidentReportsSubmitted}`;

    const kpiSummaryEn =
      evaluation.roleTrack === 'supervisor'
        ? `- Supervisory Compliance Rate: ${evaluation.supervisoryComplianceRate}%\n- Supervisor Daily Safety Reports: ${evaluation.dailyReportsSubmitted}\n- Inspections & Task Reviews: ${evaluation.supervisorReviewsCompleted} (Reports ${evaluation.reviewedReportsCount} / Tasks ${evaluation.reviewedTasksCount})\n- Overdue Reports (>48h): ${evaluation.overdueShiftReportsCount}`
        : `- Task Completion Rate: ${evaluation.taskCompletionRate}% (${evaluation.tasksCompleted}/${evaluation.tasksAssigned})\n- Field Inspections: ${evaluation.inspectionsConducted}\n- Incident Reports: ${evaluation.incidentReportsSubmitted}\n- Total Completed Field Activities: ${evaluation.tasksCompleted + evaluation.inspectionsConducted + evaluation.incidentReportsSubmitted}`;

    const alertsLines =
      evaluation.alertsInMonth.length === 0
        ? isAr
          ? 'لا توجد تنبيهات أو مخالفات امتثال مسجلة خلال فترة التقييم (سجل نظيف).'
          : 'No performance notices or compliance alerts recorded (Clean Record).'
        : evaluation.alertsInMonth
            .map(
              (al, idx) =>
                `${idx + 1}. [${al.incidentDate}] ${isAr ? al.titleAr : al.titleEn} — ${al.description}`
            )
            .join('\n');

    const body = isAr
      ? `السادة / إدارة الموارد البشرية (HR) الموقرين،\nتحية طيبة وبعد،\n\nمرفق أدناه ملخص كشف التقييم الشهري للأداء والامتثال الصادر عن إدارة السلامة — فندق بولمان زمزم مكة:\n\n• الاسم: ${evaluation.localizedName} (#${evaluation.user.loginId})\n• المسمى الوظيفي: ${roleLabel}\n• فترة التقييم: ${evaluation.evaluationMonth}\n• درجة الامتثال النهائية: ${evaluation.finalComplianceScore}% (الأساسي ${evaluation.baseComplianceScore}% − خصم التنبيهات ${evaluation.alertPenaltyPoints}%)\n\nمؤشرات الأداء الشهرية:\n${kpiSummaryAr}\n\nسجل التنبيهات ومخالفات الامتثال (${evaluation.alertsInMonth.length}):\n${alertsLines}\n\nمع خالص التحية،\nPullman Zamzam Makkah — Safety Department | إدارة السلامة`
      : `Dear Human Resources (HR) Team,\n\nPlease find below the Monthly Performance & Compliance Evaluation summary from Pullman Zamzam Makkah — Safety Department:\n\n• Employee: ${evaluation.localizedName} (#${evaluation.user.loginId})\n• Role: ${roleLabel}\n• Evaluation Period: ${evaluation.evaluationMonth}\n• Final Compliance Score: ${evaluation.finalComplianceScore}% (Base ${evaluation.baseComplianceScore}% − Alerts ${evaluation.alertPenaltyPoints}%)\n\nMonthly KPI Summary:\n${kpiSummaryEn}\n\nPerformance & Compliance Alerts Log (${evaluation.alertsInMonth.length}):\n${alertsLines}\n\nBest regards,\nPullman Zamzam Makkah — Safety Department | إدارة السلامة`;

    setPrintingEmployeeEval(null);
    setEmailSendError(null);
    setEmailDraft({
      to: '',
      subject,
      bodyText: body,
      contextLabel: isAr
        ? `تقييم الموارد البشرية — ${evaluation.localizedName}`
        : `HR Evaluation — ${evaluation.localizedName}`,
    });
  };

  const handleSaveHotelAreas = async (nextAreas: HotelAreaOption[]) => {
    if (!activeUser || !canManageHotelAreas(activeUser)) return;
    updateLocalState((prev) => ({
      ...prev,
      hotelAreas: nextAreas,
    }));
    const res = await trackCloudWrite(
      saveHotelAreasToFirestore(nextAreas, activeUser.id)
    );
    if (res.ok) {
      pushToast(
        state.lang === 'ar'
          ? 'تم تحديث قائمة المناطق السريعة ومزامنتها فورياً لجميع المستخدمين.'
          : 'Quick-select locations updated and synced live to all users.',
        'success'
      );
    }
  };

  const handleSaveDailyInspectionAxes = async (
    nextAxes: DailyInspectionAxis[]
  ) => {
    if (!activeUser || !canManageDailyAxes(activeUser)) return;
    setSavingDailyAxes(true);
    try {
      const normalized = nextAxes.map((ax, idx) => ({ ...ax, order: idx }));
      updateLocalState((prev) => ({
        ...prev,
        dailyInspectionAxes: normalized,
      }));
      const res = await trackCloudWrite(
        saveDailyInspectionAxesToFirestore(normalized, activeUser.id)
      );
      if (res.ok) {
        setDailyAxesModalOpen(false);
        pushToast(
          state.lang === 'ar'
            ? 'تم حفظ محاور الفحص اليومي في Cloud Firestore وتحديثها فورياً لجميع المستخدمين.'
            : 'Daily inspection axes saved to Cloud Firestore and synced live to all users.',
          'success'
        );
      }
    } finally {
      setSavingDailyAxes(false);
    }
  };

  const handleCreateShiftHandover = (record: ShiftHandoverRecord) => {
    if (!activeUser) return;
    const nowIso = new Date().toISOString();
    const recordWithTimestamp: ShiftHandoverRecord = {
      ...record,
      shiftKey: record.shiftKey || buildShiftTeamKey(record.date, record.shift),
      createdAt: record.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const handoverReceiverRecipients = buildTargetedRecipientIds(
      stateRef.current.users,
      [
        record.receiverId,
        record.receiverUserId,
        ...(record.receivingShiftRosterIds || []),
      ]
    );

    const receiverNotif: HseNotification = {
      id: `NTF-HND-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      targetUserId: record.receiverId,
      targetUserIds: Array.from(
        new Set(
          [
            record.receiverId,
            record.receiverUserId,
            ...(record.receivingShiftRosterIds || []),
          ].filter(Boolean) as string[]
        )
      ),
      recipientIds: handoverReceiverRecipients,
      isGlobalEmergency: false,
      targetRoute: 'shift_handover',
      titleAr: `طلب استلام عهدة ووردية جديد: ${record.id}`,
      titleEn: `New Shift Handover Awaiting Receipt: ${record.id}`,
      bodyAr: `قام ${record.senderName} بإرسال تقرير تسليم العهدة والوردية إليك. يرجى فتح قسم (تسليم العهدة والوردية) وتأكيد الاستلام.`,
      bodyEn: `${record.senderName} sent a Shift & Equipment Handover (${record.id}) to you. Open "Shift & Equipment Handover" to confirm receipt.`,
      read: false,
      createdAt: nowIso,
    };

    const next = updateLocalState((prev) => ({
      ...prev,
      shiftHandovers: [recordWithTimestamp, ...(prev.shiftHandovers || [])],
      notifications: [receiverNotif, ...prev.notifications],
    }));

    void trackCloudWrite(
      saveShiftHandoverToFirestore(recordWithTimestamp, next, activeUser.id).then(
        (r) => r.result
      )
    ).then((writeRes) => {
      if (writeRes.ok && !writeRes.queuedOffline) {
        void trackCloudWrite(
          saveNotificationsToFirestore([receiverNotif], next, activeUser.id),
          false
        );
      }
    });

    pushToast(
      state.lang === 'ar'
        ? `تم إرسال تسليم العهدة (${record.id}) إلى ${record.receiverName} بانتظار تأكيد الاستلام.`
        : `Handover (${record.id}) sent to ${record.receiverName} awaiting confirmation.`,
      'success'
    );
  };

  const handleConfirmShiftHandover = (
    handoverId: string,
    receiverSignature?: string
  ) => {
    if (!activeUser) return;
    const existing = (stateRef.current.shiftHandovers || []).find(
      (h) => h.id === handoverId
    );
    if (
      !existing ||
      !canConfirmHandoverReceipt(
        existing,
        activeUser,
        stateRef.current.shiftAttendances
      )
    ) {
      return;
    }

    const nowIso = new Date().toISOString();
    const isDesignatedReceiver = isHandoverReceiver(existing, activeUser);
    const confirmerDisplayName = activeUser.name || existing.receiverName;
    const confirmedRecord: ShiftHandoverRecord = {
      ...existing,
      shiftKey:
        existing.shiftKey || buildShiftTeamKey(existing.date, existing.shift),
      status: 'confirmed',
      confirmedById: isDesignatedReceiver
        ? existing.confirmedById
        : activeUser.loginId || activeUser.id,
      confirmedByName: isDesignatedReceiver
        ? existing.confirmedByName
        : activeUser.name,
      receiverSignature: receiverSignature || existing.receiverSignature,
      receiverConfirmedAt: nowIso,
      updatedAt: nowIso,
    };

    const handoverSenderRecipients = buildTargetedRecipientIds(
      stateRef.current.users,
      [
        existing.senderId,
        existing.senderUserId,
        ...(existing.shiftRosterIds || []),
      ]
    );

    const senderNotif: HseNotification = {
      id: `NTF-HND-OK-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      targetUserId: existing.senderId,
      targetUserIds: Array.from(
        new Set(
          [
            existing.senderId,
            existing.senderUserId,
            ...(existing.shiftRosterIds || []),
          ].filter(Boolean) as string[]
        )
      ),
      recipientIds: handoverSenderRecipients,
      isGlobalEmergency: false,
      targetRoute: 'shift_handover',
      titleAr: `تم تأكيد استلام العهدة واعتماد التقرير: ${existing.id}`,
      titleEn: `Handover Confirmed & Approved: ${existing.id}`,
      bodyAr: `قام ${confirmerDisplayName} بتأكيد استلام العهدة والوردية (${existing.id}). يمكنك الآن مشاركة بطاقة بولمان عبر واتساب.`,
      bodyEn: `${confirmerDisplayName} confirmed receipt of Handover (${existing.id}). Official Pullman PNG WhatsApp sharing is now unlocked.`,
      read: false,
      createdAt: nowIso,
    };

    const next = updateLocalState((prev) => ({
      ...prev,
      shiftHandovers: (prev.shiftHandovers || []).map((h) =>
        h.id === handoverId ? confirmedRecord : h
      ),
      notifications: [senderNotif, ...prev.notifications],
    }));

    void trackCloudWrite(
      saveShiftHandoverToFirestore(confirmedRecord, next, activeUser.id).then(
        (r) => r.result
      )
    ).then((writeRes) => {
      if (writeRes.ok && !writeRes.queuedOffline) {
        void trackCloudWrite(
          saveNotificationsToFirestore([senderNotif], next, activeUser.id),
          false
        );
      }
    });

    pushToast(
      state.lang === 'ar'
        ? `تم تأكيد استلام العهدة (${existing.id}) وفتح مشاركة بطاقة واتساب الرسمية بنجاح.`
        : `Handover (${existing.id}) confirmed! Official WhatsApp PNG sharing is now unlocked.`,
      'success'
    );
  };

  const handleSubmitSupervisorDailyReport = async (
    report: SupervisorDailyReport,
    isResubmission = false
  ) => {
    if (!activeUser) return;
    const existingListSnapshot = stateRef.current.supervisorDailyReports || [];
    const targetOperationalDate = (
      report.date ||
      (report as { operationalDate?: string }).operationalDate ||
      ''
    )
      .trim()
      .slice(0, 10);
    const getReportOperationalDate = (d: SupervisorDailyReport) =>
      (d.date || (d as { operationalDate?: string }).operationalDate || '')
        .trim()
        .slice(0, 10);

    let existingDaily = report.id
      ? existingListSnapshot.find((d) => d.id === report.id)
      : existingListSnapshot.find(
          (d) =>
            getReportOperationalDate(d) === targetOperationalDate &&
            d.status !== 'cancelled' &&
            !d.cancelledAt
        );
    // Also verify Cloud Firestore by operationalDate before creating a brand-new report
    if (!existingDaily && !report.id && /^\d{4}-\d{2}-\d{2}$/.test(targetOperationalDate)) {
      const cloudExisting = await findDailyReportByDateInFirestore(targetOperationalDate);
      if (cloudExisting.found && cloudExisting.report) {
        existingDaily = cloudExisting.report;
      }
    }
    if (
      isRecordLockedAfterApproval(existingDaily) &&
      !canUnlockApprovedRecord(activeUser)
    ) {
      pushToast(
        'هذا التقرير اليومي معتمد ومقفل نهائياً من مدير السلامة ولا يمكن تعديله.',
        'warning'
      );
      return;
    }

    // Explicit manual creation/submission of a daily report clears any prior deleted-date skip marker
    if (report.date && isDailyReportDateDeleted(report.date)) {
      autoCompileCheckedDatesRef.current.delete(report.date.trim());
      void unmarkDailyReportDateDeletedInFirestore(report.date);
    }

    const nowIso = new Date().toISOString();
    const resolvedId =
      existingDaily?.id ||
      (report.id && report.id.trim().length > 0
        ? report.id.trim()
        : await allocateSequentialReferenceId(
            'DLY',
            existingListSnapshot.flatMap((d) => [d.id, d.reportNumber || '']),
            report.date?.slice(0, 4)
          ));
    const serial = existingDaily?.reportNumber || resolvedId;
    const isStillCollectingShifts =
      report.status === 'open' &&
      Boolean(report.isConsolidatedFullDay) &&
      !hasPassedMakkahMorningCutoff(report.date);
    const pastCutoff = hasPassedMakkahMorningCutoff(report.date);
    const nextStatus: WorkflowStatus = isStillCollectingShifts
      ? 'open'
      : pastCutoff || report.status === 'pending_manager'
        ? 'pending_manager'
        : 'pending_supervisor';

    const reportWithTimestamp: SupervisorDailyReport = {
      ...report,
      id: resolvedId,
      reportNumber: serial,
      status: nextStatus,
      preparerStamp:
        report.preparerStamp || buildOfficialStamp(activeUser, 'preparer', nowIso),
      returnedByName: undefined,
      returnedAt: undefined,
      returnNotes: undefined,
      updatedAt: nowIso,
    };

    const shiftsCount = reportWithTimestamp.completedShifts?.length || 1;
    const dailySubmitRecipients = buildTargetedRecipientIds(
      stateRef.current.users,
      [
        activeUser,
        report.supervisorId,
        ...resolveActiveShiftSupervisors(
          stateRef.current.users,
          stateRef.current.shiftAttendances,
          report.shift
        ),
        ...resolveSafetyManagerRecipientTokens(stateRef.current.users),
      ]
    );
    const newNotif: HseNotification | null = isStillCollectingShifts
      ? null
      : {
          id: `NTF-SUPREP-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          targetRole: nextStatus === 'pending_manager' ? 'manager' : 'supervisor',
          recipientIds: dailySubmitRecipients,
          isGlobalEmergency: false,
          targetRoute:
            nextStatus === 'pending_manager'
              ? 'supervisor_daily_report'
              : 'supervisor_review',
          reportId: resolvedId,
          titleAr: isResubmission
            ? `إعادة إرسال التقرير اليومي الموحد بعد التعديل: ${serial}`
            : nextStatus === 'pending_manager'
              ? `تقرير يومي موحد جاهز لاعتماد مدير السلامة: ${serial}`
              : `تقرير يومي موحد مكتمل للمراجعة والاعتماد: ${serial}`,
          titleEn: isResubmission
            ? `Consolidated Daily Report Resubmitted: ${serial}`
            : nextStatus === 'pending_manager'
              ? `Consolidated Daily HSE Report Ready for Safety Manager: ${serial}`
              : `Consolidated Daily HSE Report Awaiting Review: ${serial}`,
          bodyAr:
            nextStatus === 'pending_manager'
              ? `تم تسليم التقرير اليومي الموحد ليوم ${report.date} (${shiftsCount}/3 ورديات — ${report.supervisorName}) مباشرة إلى قائمة اعتماد مدير السلامة.`
              : `تم إغلاق التقرير اليومي الموحد ليوم ${report.date} (${shiftsCount}/3 ورديات — ${report.supervisorName}) — متاح لمراجعة المشرف ويصل تلقائياً لمدير السلامة عند الساعة 07:00 صباحاً.`,
          bodyEn: `Consolidated Daily HSE Report for ${report.date} (${shiftsCount}/3 shifts — ${report.supervisorName}) has been compiled and routed.`,
          read: false,
          createdAt: nowIso,
        };

    const next = updateLocalState((prev) => {
      const existingList = prev.supervisorDailyReports || [];
      const existsInList = existingList.some((d) => d.id === resolvedId);
      const nextDailyReports = existsInList
        ? existingList.map((d) => (d.id === resolvedId ? reportWithTimestamp : d))
        : [reportWithTimestamp, ...existingList];
      return {
        ...prev,
        supervisorDailyReports: nextDailyReports,
        notifications: newNotif ? [newNotif, ...prev.notifications] : prev.notifications,
      };
    });

    const dailyWriteRes = await trackCloudWrite(
      saveSupervisorDailyReportToFirestore(
        reportWithTimestamp,
        next,
        activeUser.id
      ).then(({ result, report: savedRep }) => {
        if (savedRep.photos.join('|') !== reportWithTimestamp.photos.join('|')) {
          updateLocalState((prev) => ({
            ...prev,
            supervisorDailyReports: (prev.supervisorDailyReports || []).map(
              (d) =>
                d.id === savedRep.id ? { ...d, photos: savedRep.photos } : d
            ),
          }));
        }
        return result;
      })
    );
    if (newNotif && dailyWriteRes.ok && !dailyWriteRes.queuedOffline) {
      void trackCloudWrite(
        saveNotificationsToFirestore([newNotif], next, activeUser.id),
        false
      );
    }

    pushToast(
      isStillCollectingShifts
        ? `تم حفظ بيانات الوردية داخل التقرير اليومي الموحد (${serial}) — يُرفع تلقائياً لمدير السلامة عند الساعة 07:00 صباحاً بتوقيت مكة.`
        : isResubmission
          ? `تم تعديل التقرير اليومي (${serial}) وإعادة توجيهه بنجاح.`
          : nextStatus === 'pending_manager'
            ? `تم تسليم التقرير اليومي الموحد (${serial}) مباشرة إلى قائمة اعتماد مدير السلامة.`
            : `تم حفظ وإرسال التقرير اليومي الموحد (${serial}) بنجاح.`,
      'success'
    );
  };

  const handleSupervisorConfirmDailyReport = (
    reportId: string,
    supervisorNotes: string,
    supervisorSignature?: string,
    supervisorStamp?: OfficialApprovalStamp
  ) => {
    if (
      !activeUser ||
      (!hasSupervisorRole(activeUser) && !isSystemAdmin(activeUser))
    ) {
      return;
    }
    const target = (stateRef.current.supervisorDailyReports || []).find(
      (d) => d.id === reportId
    );
    if (!target) return;
    if (isRecordLockedAfterApproval(target) && !canUnlockApprovedRecord(activeUser)) {
      pushToast(
        state.lang === 'ar'
          ? 'هذا التقرير اليومي معتمد ومقفل نهائياً من مدير السلامة.'
          : 'This daily report is finally approved and locked.',
        'warning'
      );
      return;
    }
    if (!isDailyReportPendingSupervisorReview(target)) {
      return;
    }

    const nowIso = new Date().toISOString();
    const serial = target.reportNumber || target.id;
    const appliedSupervisorStamp =
      supervisorStamp || buildOfficialStamp(activeUser, 'supervisor', nowIso);

    const updatedReport: SupervisorDailyReport = {
      ...target,
      status: 'pending_manager',
      supervisorApproved: true,
      supervisorTimestamp: nowIso,
      supervisorName:
        target.supervisorId === 'system-auto-daily'
          ? activeUser.name
          : target.supervisorName,
      supervisorReviewedById: activeUser.id,
      supervisorReviewedByName: activeUser.name,
      supervisorReviewedAt: nowIso,
      supervisorReviewNotes:
        normalizeInput(supervisorNotes) ||
        (state.lang === 'ar'
          ? 'تمت المراجعة والتأكيد من مشرف السلامة ورفعه للاعتماد النهائي.'
          : 'Reviewed and confirmed by Safety Supervisor; escalated for final approval.'),
      supervisorStamp: appliedSupervisorStamp,
      ...(supervisorSignature
        ? { supervisorSignature }
        : target.supervisorSignature
          ? { supervisorSignature: target.supervisorSignature }
          : {}),
      returnedByName: undefined,
      returnedAt: undefined,
      returnNotes: undefined,
      managerApprovedAt: undefined,
      managerApprovedBy: undefined,
      managerStamp: undefined,
      managerNotes: undefined,
      locked: false,
      updatedAt: nowIso,
    };

    const dailyEscalationRecipients = buildTargetedRecipientIds(
      stateRef.current.users,
      [
        activeUser,
        target.supervisorId,
        ...resolveManagementApprovalRecipientTokens(stateRef.current.users),
      ]
    );

    const managerNotif: HseNotification = {
      id: `NTF-DLYESC-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      targetRole: 'manager',
      recipientIds: dailyEscalationRecipients,
      isGlobalEmergency: false,
      targetRoute: 'supervisor_daily_report',
      reportId: target.id,
      titleAr: `تقرير يومي مؤكد من المشرف بانتظار اعتماد المدير: ${serial}`,
      titleEn: `Supervisor-Confirmed Daily Report Awaiting Manager Sign-off: ${serial}`,
      bodyAr: `أكد المشرف ${activeUser.name} التقرير اليومي (${target.date} — مُعد بواسطة ${target.supervisorName}) ورفعه لقائمة بانتظار اعتماد المدير.`,
      bodyEn: `Supervisor ${activeUser.name} confirmed Daily HSE Report (${target.date} — by ${target.supervisorName}) and escalated it to Awaiting Manager Approval.`,
      read: false,
      createdAt: nowIso,
    };

    const next = updateLocalState((prev) => ({
      ...prev,
      supervisorDailyReports: (prev.supervisorDailyReports || []).map((d) =>
        d.id === reportId ? updatedReport : d
      ),
      notifications: [managerNotif, ...prev.notifications],
    }));

    const confirmDailyWritePromise =
      supervisorSignature && supervisorSignature.startsWith('data:image/')
        ? saveSupervisorDailyReportToFirestore(
            updatedReport,
            next,
            activeUser.id
          ).then(({ result }) => result)
        : patchSupervisorDailyReportInFirestore(reportId, {
            status: updatedReport.status,
            supervisorApproved: true,
            supervisorTimestamp: nowIso,
            supervisorName: updatedReport.supervisorName,
            supervisorReviewedById: activeUser.id,
            supervisorReviewedByName: activeUser.name,
            supervisorReviewedAt: nowIso,
            supervisorReviewNotes: updatedReport.supervisorReviewNotes,
            supervisorStamp: appliedSupervisorStamp,
            locked: false,
            updatedAt: nowIso,
          });

    void trackCloudWrite(confirmDailyWritePromise).then((writeRes) => {
      if (writeRes.ok && !writeRes.queuedOffline) {
        void trackCloudWrite(
          saveNotificationsToFirestore([managerNotif], next, activeUser.id),
          false
        );
      }
    });

    pushToast(
      state.lang === 'ar'
        ? `تم تأكيد التقرير اليومي (${serial}) وتصعيده فوراً إلى قائمة اعتماد مدير السلامة.`
        : `Daily report (${serial}) confirmed and escalated to Safety Manager approval queue.`,
      'success'
    );
  };

  const handleSupervisorReturnDailyReport = (
    reportId: string,
    returnNotes: string
  ) => {
    if (
      !activeUser ||
      (!hasSupervisorRole(activeUser) &&
        !isSystemAdmin(activeUser) &&
        !isManagerTier(activeUser.role))
    ) {
      return;
    }
    const target = (stateRef.current.supervisorDailyReports || []).find(
      (d) => d.id === reportId
    );
    if (!target) return;
    if (isRecordLockedAfterApproval(target) && !canUnlockApprovedRecord(activeUser)) {
      pushToast(
        state.lang === 'ar'
          ? 'هذا التقرير اليومي معتمد ومقفل نهائياً من مدير السلامة ولا يمكن إعادته.'
          : 'This daily report is finally approved and locked by the Safety Manager.',
        'warning'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const serial = target.reportNumber || target.id;
    const cleanReason =
      normalizeInput(returnNotes) ||
      (state.lang === 'ar'
        ? 'يرجى مراجعة الملاحظات واستكمال البيانات ثم إعادة الإرسال.'
        : 'Please review feedback, update the report, and resubmit.');

    const updatedReport: SupervisorDailyReport = {
      ...target,
      status: 'returned',
      returnedByName: activeUser.name,
      returnedAt: nowIso,
      returnNotes: cleanReason,
      updatedAt: nowIso,
    };

    const dailyReturnRecipients = buildTargetedRecipientIds(
      stateRef.current.users,
      [
        target.supervisorId,
        activeUser,
        ...resolveSafetyManagerRecipientTokens(stateRef.current.users),
      ]
    );

    const returnNotif: HseNotification = {
      id: `NTF-DLYRET-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      targetUserId: target.supervisorId,
      recipientIds: dailyReturnRecipients,
      isGlobalEmergency: false,
      targetRoute: 'supervisor_daily_report',
      reportId: target.id,
      titleAr: `إعادة التقرير اليومي للتعديل: ${serial}`,
      titleEn: `Daily HSE Report Returned for Edits: ${serial}`,
      bodyAr: `أعاد ${activeUser.name} التقرير اليومي (${target.date}) للتعديل. الملاحظة: ${cleanReason}`,
      bodyEn: `${activeUser.name} returned Daily HSE Report (${target.date}) for edits. Note: ${cleanReason}`,
      read: false,
      createdAt: nowIso,
    };

    const next = updateLocalState((prev) => ({
      ...prev,
      supervisorDailyReports: (prev.supervisorDailyReports || []).map((d) =>
        d.id === reportId ? updatedReport : d
      ),
      notifications: [returnNotif, ...prev.notifications],
    }));

    void trackCloudWrite(
      patchSupervisorDailyReportInFirestore(reportId, {
        status: 'returned',
        returnedByName: activeUser.name,
        returnedAt: nowIso,
        returnNotes: cleanReason,
        updatedAt: nowIso,
      })
    ).then((writeRes) => {
      if (writeRes.ok && !writeRes.queuedOffline) {
        void trackCloudWrite(
          saveNotificationsToFirestore([returnNotif], next, activeUser.id),
          false
        );
      }
    });

    pushToast(
      state.lang === 'ar'
        ? `تمت إعادة التقرير اليومي (${serial}) إلى مُعدّ التقرير مع إشعار فوري بالتعديل المطلوب.`
        : `Daily report (${serial}) returned to preparer with an instant notification.`,
      'info'
    );
  };

  const handleApproveDailyReport = (
    reportId: string,
    managerNotes: string,
    managerSignature?: string,
    managerStamp?: OfficialApprovalStamp
  ) => {
    if (!activeUser || !canStampOfficialManagerApproval) {
      pushToast(
        state.lang === 'ar'
          ? 'اعتماد وختم التقرير اليومي نهائياً حصري لحساب مدير السلامة فقط.'
          : 'Final approval of Daily HSE Reports is restricted exclusively to the Safety Manager.',
        'warning'
      );
      return;
    }
    const target = (stateRef.current.supervisorDailyReports || []).find(
      (d) => d.id === reportId
    );
    if (!target) return;
    if (
      isRecordLockedAfterApproval(target) &&
      !canUnlockApprovedRecord(activeUser)
    ) {
      pushToast(
        state.lang === 'ar'
          ? 'هذا التقرير اليومي معتمد ومقفل نهائياً من مدير السلامة ولا يمكن تعديله.'
          : 'This Daily HSE Report is finally approved and locked by the Safety Manager.',
        'warning'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const riyadhTs = formatMakkahTimestamp(nowIso, true);
    const serial = target.reportNumber || target.id;
    const managerNameAr =
      getLocalizedUserName(activeUser, 'ar') || activeUser.name;
    const officialManagerLabel = `${managerNameAr} — مدير السلامة`;
    const appliedManagerStamp =
      managerStamp || buildOfficialStamp(activeUser, 'executive', nowIso);
    const cleanManagerNotes =
      normalizeInput(managerNotes) ||
      (state.lang === 'ar'
        ? 'تم الاطلاع والاعتماد الرسمي النهائي من مدير السلامة.'
        : 'Reviewed and officially approved by Safety Manager.');

    const dailyLogEntry: ReportUpdateLogEntry = {
      id: `LOG-${Date.now()}-DLYMGR-${Math.random().toString(36).slice(2, 5)}`,
      action: 'اعتماد وختم نهائي للتقرير اليومي (مختوم من المدير)',
      actorId: activeUser.id,
      actorName: managerNameAr,
      actorRoleAr: 'مدير السلامة',
      timestamp: nowIso,
      riyadhTimestamp: riyadhTs,
      note: cleanManagerNotes,
    };

    const updatedReport: SupervisorDailyReport = {
      ...target,
      status: 'approved',
      managerApprovedBy: officialManagerLabel,
      managerApprovedById: activeUser.id,
      managerApprovedAt: nowIso,
      locked: true,
      managerNotes: cleanManagerNotes,
      managerStamp: appliedManagerStamp,
      ...(managerSignature
        ? { managerSignature }
        : target.managerSignature
          ? { managerSignature: target.managerSignature }
          : {}),
      updatedAt: nowIso,
      updateHistory: [...(target.updateHistory || []), dailyLogEntry],
    };

    const targetIds = Array.from(
      new Set(
        [target.supervisorId, target.supervisorReviewedById].filter(
          (id): id is string => Boolean(id && id !== activeUser.id)
        )
      )
    );

    const appreciation = pickRotatingManagerApprovalAppreciation();
    const dailyApprovalRecipients = buildTargetedRecipientIds(
      stateRef.current.users,
      [
        target.supervisorId,
        target.supervisorReviewedById,
        activeUser,
        ...resolveSafetyManagerRecipientTokens(stateRef.current.users),
      ]
    );

    const approvalNotif: HseNotification = {
      id: `NTF-DLYAPP-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      targetUserId: target.supervisorId,
      ...(targetIds.length > 0 ? { targetUserIds: targetIds } : {}),
      recipientIds: dailyApprovalRecipients,
      isGlobalEmergency: false,
      targetRoute: 'supervisor_daily_report',
      reportId: target.id,
      titleAr: `اعتماد مدير السلامة النهائي للتقرير اليومي: ${serial}`,
      titleEn: `Safety Manager Final Approval — Daily Report: ${serial}`,
      bodyAr: `اعتمد ${activeUser.name} التقرير اليومي (${target.date}) بالختم الإلكتروني الرسمي وأُغلق بنجاح.\n${appreciation.ar}`,
      bodyEn: `${activeUser.name} issued final approval with Official Stamp for Daily HSE Report (${target.date}).\n${appreciation.en}`,
      read: false,
      createdAt: nowIso,
    };

    const next = updateLocalState((prev) => ({
      ...prev,
      supervisorDailyReports: (prev.supervisorDailyReports || []).map((d) =>
        d.id === reportId ? updatedReport : d
      ),
      notifications: [approvalNotif, ...prev.notifications],
    }));

    const approveDailyWritePromise =
      managerSignature && managerSignature.startsWith('data:image/')
        ? saveSupervisorDailyReportToFirestore(
            updatedReport,
            next,
            activeUser.id
          ).then(({ result }) => result)
        : patchSupervisorDailyReportInFirestore(
            reportId,
            {
              status: 'approved',
              managerApprovedBy: officialManagerLabel,
              managerApprovedById: activeUser.id,
              managerApprovedAt: nowIso,
              locked: true,
              managerNotes: cleanManagerNotes,
              managerStamp: appliedManagerStamp,
              updatedAt: nowIso,
            },
            dailyLogEntry
          );

    void trackCloudWrite(approveDailyWritePromise).then((writeRes) => {
      if (writeRes.ok && !writeRes.queuedOffline) {
        void trackCloudWrite(
          saveNotificationsToFirestore([approvalNotif], next, activeUser.id),
          false
        );
      }
    });

    pushToast(
      state.lang === 'ar'
        ? `تم اعتماد التقرير اليومي (${serial}) نهائياً بالختم الرسمي وحفظه في السحابة.`
        : `Daily report (${serial}) finally approved with Official Stamp and saved.`,
      'success'
    );
  };

  // Safe deterministic compilation & catch-up of Daily Unified Operations Reports from live records.
  // Uses deterministic key `DLY-YYYY-MM-DD` by operationalDate + Firestore existence check to prevent duplicates.
  const ensureDailyReportForDate = useCallback(
    async (
      targetDate: string,
      options?: { silent?: boolean; forceEvenIfPreview?: boolean }
    ): Promise<SupervisorDailyReport | null> => {
      if (!activeUser) return null;
      if (previewRole !== null && !options?.forceEvenIfPreview) return null;

      const cleanDate = (targetDate || '').trim().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) return null;

      const getDailyOpDate = (d: SupervisorDailyReport) =>
        (d.date || (d as { operationalDate?: string }).operationalDate || '')
          .trim()
          .slice(0, 10);

      // 1. Check in-memory daily reports strictly by operationalDate (regardless of old/new doc ID)
      const existingLocal = (stateRef.current.supervisorDailyReports || []).find(
        (d) =>
          getDailyOpDate(d) === cleanDate &&
          d.status !== 'cancelled' &&
          !d.cancelledAt
      );

      // Silent auto-aggregation guards: wait for Firestore collections to hydrate, respect deleted tombstones,
      // and only auto-generate completed operational days (after 07:00 AM Makkah cutoff).
      if (options?.silent) {
        if (!isDailyAutoCompileReady) return null;
        if (isDailyReportDateDeleted(cleanDate)) {
          autoCompileCheckedDatesRef.current.add(cleanDate);
          return null;
        }
        if (!hasPassedMakkahMorningCutoff(cleanDate)) {
          return existingLocal || null;
        }
        if (existingLocal) {
          autoCompileCheckedDatesRef.current.add(cleanDate);
        } else if (autoCompileCheckedDatesRef.current.has(cleanDate)) {
          return null;
        }
      } else if (isDailyReportDateDeleted(cleanDate)) {
        autoCompileCheckedDatesRef.current.delete(cleanDate);
        void unmarkDailyReportDateDeletedInFirestore(cleanDate);
      }

      if (existingLocal) {
        if (
          (existingLocal.status === 'open' ||
            existingLocal.status === 'pending_supervisor') &&
          !existingLocal.managerApprovedAt &&
          hasPassedMakkahMorningCutoff(cleanDate)
        ) {
          const nowIso = new Date().toISOString();
          const routed: SupervisorDailyReport = {
            ...existingLocal,
            status: 'pending_manager',
            autoRoutedAt: existingLocal.autoRoutedAt || nowIso,
            updatedAt: nowIso,
          };
          updateLocalState((prev) => ({
            ...prev,
            supervisorDailyReports: (prev.supervisorDailyReports || []).map((d) =>
              d.id === routed.id ? routed : d
            ),
          }));
          void trackCloudWrite(
            patchSupervisorDailyReportInFirestore(routed.id, {
              status: 'pending_manager',
              autoRoutedAt: routed.autoRoutedAt,
              updatedAt: nowIso,
            }),
            false
          );
          return routed;
        }
        return existingLocal;
      }

      // 2. Guard against concurrent duplicate writes for the same operational date
      if (autoCompileInFlightDatesRef.current.has(cleanDate)) {
        return null;
      }
      autoCompileInFlightDatesRef.current.add(cleanDate);

      try {
        // 3. Verify directly against Cloud Firestore (bounded query, limit 1)
        const cloudLookup = await findDailyReportByDateInFirestore(cleanDate);
        if (cloudLookup.found && cloudLookup.report) {
          const remoteReport = cloudLookup.report;
          autoCompileCheckedDatesRef.current.add(cleanDate);
          updateLocalState((prev) => {
            const list = prev.supervisorDailyReports || [];
            if (
              list.some(
                (d) =>
                  (d.id === remoteReport.id || getDailyOpDate(d) === cleanDate) &&
                  d.status !== 'cancelled' &&
                  !d.cancelledAt
              )
            ) {
              return prev;
            }
            return {
              ...prev,
              supervisorDailyReports: [remoteReport, ...list],
            };
          });
          return remoteReport;
        }
        // If Cloud Firestore check failed/offline during silent catch-up, abort safely without creating duplicates
        if (options?.silent && !cloudLookup.checkedCloud) {
          return null;
        }

        // 4. Deterministic document ID keyed strictly by operationalDate to guarantee zero duplicates
        const deterministicId = `DLY-${cleanDate}`;

        // 5. Auto-compile directly from actual Firestore collections (24h Asia/Riyadh operational cycle)
        const snapshot = stateRef.current;
        const compiledReport = compileDailyUnifiedReportFromRecords({
          targetDate: cleanDate,
          reportId: deterministicId,
          shiftAttendances: snapshot.shiftAttendances || [],
          reports: snapshot.reports || [],
          medicalCases: snapshot.medicalCases || [],
          shiftHandovers: snapshot.shiftHandovers || [],
          users: snapshot.users || [],
          inspectionAxes: effectiveDailyInspectionAxes,
        });

        const nowIso = compiledReport.submittedAt;
        const autoDailyRecipients = buildTargetedRecipientIds(snapshot.users, [
          ...resolveSafetyManagerRecipientTokens(snapshot.users),
          ...resolveManagementApprovalRecipientTokens(snapshot.users),
        ]);
        const autoNotif: HseNotification = {
          id: `NTF-AUTO-DLY-${cleanDate}`,
          targetRole: 'manager',
          recipientIds: autoDailyRecipients,
          isGlobalEmergency: false,
          targetRoute: 'supervisor_daily_report',
          reportId: compiledReport.id,
          titleAr: `تجميع وتسليم تلقائي للتقرير اليومي الموحد (${cleanDate}): ${compiledReport.id}`,
          titleEn: `Auto-Compiled Daily HSE Report (${cleanDate}): ${compiledReport.id}`,
          bodyAr: `تم تجميع التقرير اليومي الموحد ليوم ${cleanDate} (دورة 24 ساعة — 3 ورديات) تلقائياً من سجلات التحضير والجولات والبلاغات وصيانة الحريق والحالات الإسعافية وتسليم العهدة، وتم تسليمه مباشرة إلى قائمة اعتماد مدير السلامة.`,
          bodyEn: `Daily Unified HSE Report for ${cleanDate} (24h / 3 shifts) was auto-compiled from live Firestore records and delivered directly to the Safety Manager approval queue.`,
          read: false,
          createdAt: nowIso,
        };

        const next = updateLocalState((prev) => {
          const prevList = prev.supervisorDailyReports || [];
          if (
            prevList.some(
              (d) =>
                (getDailyOpDate(d) === cleanDate || d.id === compiledReport.id) &&
                d.status !== 'cancelled' &&
                !d.cancelledAt
            )
          ) {
            return prev;
          }
          const hasNotif = prev.notifications.some((n) => n.id === autoNotif.id);
          return {
            ...prev,
            supervisorDailyReports: [compiledReport, ...prevList],
            notifications: hasNotif
              ? prev.notifications
              : [autoNotif, ...prev.notifications],
          };
        });

        const autoWriteRes = await trackCloudWrite(
          saveSupervisorDailyReportToFirestore(
            compiledReport,
            next,
            activeUser.id
          ).then(({ result }) => result),
          false
        );
        if (autoWriteRes.ok) {
          autoCompileCheckedDatesRef.current.add(cleanDate);
        }
        if (autoWriteRes.ok && !autoWriteRes.queuedOffline) {
          void trackCloudWrite(
            saveNotificationsToFirestore([autoNotif], next, activeUser.id),
            false
          );
        }

        if (!options?.silent) {
          pushToast(
            `تم تجميع وحفظ التقرير اليومي الموحد ليوم ${cleanDate} (${compiledReport.id}) تلقائياً بحالة «بانتظار اعتماد المدير».`,
            'success'
          );
        }

        return compiledReport;
      } finally {
        autoCompileInFlightDatesRef.current.delete(cleanDate);
      }
    },
    [
      activeUser,
      previewRole,
      isDailyAutoCompileReady,
      effectiveDailyInspectionAxes,
      pushToast,
      trackCloudWrite,
      updateLocalState,
    ]
  );

  const handleRecompileDailyReport = useCallback(
    async (
      existingReport: SupervisorDailyReport,
      options?: { silent?: boolean }
    ) => {
      if (!activeUser || previewRole !== null || isPreviewMode) return;
      if (
        existingReport.status === 'approved' ||
        existingReport.managerApprovedAt ||
        existingReport.locked
      ) {
        if (!options?.silent) {
          pushToast(
            state.lang === 'ar'
              ? 'هذا التقرير معتمد نهائياً ومقفل ولا يمكن تعديل إحصائياته.'
              : 'This daily report is approved and locked.',
            'warning'
          );
        }
        return;
      }

      const snapshot = stateRef.current;
      const recompiled = compileDailyUnifiedReportFromRecords({
        targetDate: existingReport.date,
        reportId: existingReport.id,
        shiftAttendances: snapshot.shiftAttendances || [],
        reports: snapshot.reports || [],
        medicalCases: snapshot.medicalCases || [],
        shiftHandovers: snapshot.shiftHandovers || [],
        users: snapshot.users || [],
        inspectionAxes: effectiveDailyInspectionAxes,
      });

      const mergedReport: SupervisorDailyReport = {
        ...existingReport,
        sections: recompiled.sections,
        shiftContributions: recompiled.shiftContributions,
        generalNotes: recompiled.generalNotes,
        completedShifts: recompiled.completedShifts,
        axesSnapshot: recompiled.axesSnapshot,
        updatedAt: new Date().toISOString(),
      };

      const next = updateLocalState((prev) => ({
        ...prev,
        supervisorDailyReports: (prev.supervisorDailyReports || []).map((d) =>
          d.id === mergedReport.id ? mergedReport : d
        ),
      }));

      await trackCloudWrite(
        saveSupervisorDailyReportToFirestore(
          mergedReport,
          next,
          activeUser.id
        ).then(({ result }) => result),
        false
      );

      if (!options?.silent) {
        pushToast(
          state.lang === 'ar'
            ? `تم تحديث إحصائيات التقرير اليومي (${mergedReport.reportNumber || mergedReport.id}) بنجاح من أحدث سجلات التحضير والعمليات.`
            : `Daily report (${mergedReport.reportNumber || mergedReport.id}) statistics refreshed from live records.`,
          'success'
        );
      }
    },
    [
      activeUser,
      previewRole,
      isPreviewMode,
      effectiveDailyInspectionAxes,
      state.lang,
      updateLocalState,
      trackCloudWrite,
      pushToast,
    ]
  );

  // Background automatic daily-report recompile & Firestore writes removed to preserve Spark quota
  // (daily report compilation/updates write to Firestore ONLY when explicitly clicked by the user).

  const handleCreateMedicalCase = async (mc: MedicalCase): Promise<MedicalCase> => {
    if (!activeUser) return mc;
    const fingerprint = [
      'medical',
      activeUser.id,
      String(mc.patientName || '').trim(),
      mc.floor,
      String(mc.roomOrLocation || '').trim(),
      mc.date,
      mc.time,
      mc.medicalCaseType,
    ].join('|');
    return runDeduplicatedSubmission(fingerprint, async () => {
    const nowIso = new Date().toISOString();
    const sequentialId = await allocateSequentialReferenceId(
      'MED',
      (stateRef.current.medicalCases || []).map((c) => c.id),
      mc.date?.slice(0, 4)
    );
    const record: MedicalCase = {
      ...mc,
      id: sequentialId,
      createdByLoginId: mc.createdByLoginId || activeUser.loginId,
      employeeSignedByName: mc.employeeSignedByName || activeUser.name,
      employeeSignedById:
        mc.employeeSignedById || activeUser.loginId || activeUser.id,
      employeeSignedAt: mc.employeeSignedAt || nowIso,
      createdAt: mc.createdAt || nowIso,
      updatedAt: nowIso,
    };

    const caseTypeAr = getMedicalCaseTypeLabel(
      record.medicalCaseType,
      record.medicalCaseTypeOther,
      'ar'
    );
    const caseTypeEn = getMedicalCaseTypeLabel(
      record.medicalCaseType,
      record.medicalCaseTypeOther,
      'en'
    );

    // Medical Case Alert: Routed EXCLUSIVELY to Safety Manager ONLY (never to supervisors or other roles)
    const safetyManagerRecipients = resolveSafetyManagerRecipientTokens(
      stateRef.current.users
    );
    const newNotif: HseNotification = {
      id: `NTF-MED-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      targetRole: 'manager',
      targetUserIds: safetyManagerRecipients,
      recipientIds: safetyManagerRecipients,
      isGlobalEmergency: false,
      targetRoute: 'medical_cases',
      medicalCaseId: record.id,
      priority: 'urgent',
      titleAr: `🚨 بلاغ حالة إسعافية عاجل: ${record.id}`,
      titleEn: `🚨 New Medical / Emergency Case: ${record.id}`,
      bodyAr: `سجّل ${activeUser.name} (#${activeUser.loginId || activeUser.id}) حالة (${caseTypeAr}) للمصاب ${record.patientName} — الطابق ${record.floor}${
        record.roomOrLocation ? ` (${record.roomOrLocation})` : ''
      }.`,
      bodyEn: `${activeUser.name} (#${activeUser.loginId || activeUser.id}) logged a ${caseTypeEn} case for ${record.patientName} — Floor ${record.floor}${
        record.roomOrLocation ? ` (${record.roomOrLocation})` : ''
      }.`,
      read: false,
      createdAt: nowIso,
    };

    // Track locally before Firestore echoes; play urgent alert only if logged-in viewer is Safety Manager
    knownMedicalCaseIdsRef.current.add(record.id);
    knownNotificationIdsRef.current.add(newNotif.id);
    if (isExclusiveSafetyManager(activeUser)) {
      playMedicalAlertChime('emergency');
      setLiveMedicalAlert(record);
    }

    const next = updateLocalState((prev) => ({
      ...prev,
      medicalCases: [record, ...(prev.medicalCases || [])],
      notifications: [newNotif, ...prev.notifications],
    }));

    const medWriteRes = await trackCloudWrite(
      saveMedicalCaseToFirestore(record, next, activeUser.id).then(
        ({ result, medicalCase: savedMc }) => {
          const mediaChanged =
            savedMc.photos.join('|') !== record.photos.join('|') ||
            savedMc.employeeSignature !== record.employeeSignature ||
            savedMc.supervisorSignature !== record.supervisorSignature ||
            savedMc.dutyManagerSignature !== record.dutyManagerSignature;
          if (mediaChanged) {
            updateLocalState((prev) => ({
              ...prev,
              medicalCases: (prev.medicalCases || []).map((item) =>
                item.id === savedMc.id
                  ? {
                      ...item,
                      photos: savedMc.photos,
                      employeeSignature: savedMc.employeeSignature,
                      supervisorSignature: savedMc.supervisorSignature,
                      dutyManagerSignature: savedMc.dutyManagerSignature,
                    }
                  : item
              ),
            }));
          }
          return result;
        }
      )
    );
    if (medWriteRes.ok && !medWriteRes.queuedOffline) {
      void trackCloudWrite(
        saveNotificationsToFirestore([newNotif], next, activeUser.id),
        false
      );
      pushToast(
        `تم توثيق الحالة الإسعافية (${record.id}) وإرسال الإشعار إلى مدير السلامة.`,
        'success'
      );
    }
    return record;
    });
  };

  const handleSignMedicalCase = (
    caseId: string,
    dutyManagerName: string,
    signatureDataUrl: string,
    dutyManagerConfirmed: boolean,
    extraSignatures?: {
      employeeSignature?: string;
      employeeSignedByName?: string;
      employeeSignedById?: string;
      supervisorSignature?: string;
      supervisorSignedByName?: string;
      supervisorSignedById?: string;
    }
  ) => {
    if (!activeUser) return;
    const target = (stateRef.current.medicalCases || []).find(
      (item) => item.id === caseId
    );
    if (!target) return;

    const nowIso = new Date().toISOString();
    const nextEmployeeSig =
      extraSignatures?.employeeSignature || target.employeeSignature;
    const employeeSigAdded =
      Boolean(extraSignatures?.employeeSignature) &&
      extraSignatures?.employeeSignature !== target.employeeSignature;

    const nextSupervisorSig =
      extraSignatures?.supervisorSignature || target.supervisorSignature;
    const supervisorSigAdded =
      Boolean(extraSignatures?.supervisorSignature) &&
      extraSignatures?.supervisorSignature !== target.supervisorSignature;
    const supervisorTextAdded =
      Boolean(extraSignatures?.supervisorSignedByName) &&
      !target.supervisorSignedByName;

    const updatedCase: MedicalCase = {
      ...target,
      employeeSignature: nextEmployeeSig,
      employeeSignedByName: employeeSigAdded
        ? normalizeInput(extraSignatures?.employeeSignedByName || activeUser.name)
        : target.employeeSignedByName || target.createdByName,
      employeeSignedById: employeeSigAdded
        ? normalizeInput(
            extraSignatures?.employeeSignedById ||
              activeUser.loginId ||
              activeUser.id
          )
        : target.employeeSignedById || target.createdByLoginId,
      employeeSignedAt: employeeSigAdded
        ? nowIso
        : target.employeeSignedAt || target.createdAt,
      supervisorSignature: nextSupervisorSig,
      supervisorSignedByName:
        supervisorSigAdded || supervisorTextAdded
          ? normalizeInput(extraSignatures?.supervisorSignedByName || activeUser.name)
          : target.supervisorSignedByName,
      supervisorSignedById:
        supervisorSigAdded || supervisorTextAdded
          ? normalizeInput(
              extraSignatures?.supervisorSignedById ||
                activeUser.loginId ||
                activeUser.id
            )
          : target.supervisorSignedById,
      supervisorSignedAt:
        supervisorSigAdded || supervisorTextAdded
          ? nowIso
          : target.supervisorSignedAt,
      dutyManagerName: normalizeInput(dutyManagerName) || target.dutyManagerName,
      dutyManagerConfirmed,
      dutyManagerSignature: signatureDataUrl || target.dutyManagerSignature,
      dutyManagerApprovedAt:
        dutyManagerConfirmed || signatureDataUrl
          ? target.dutyManagerApprovedAt || nowIso
          : target.dutyManagerApprovedAt,
      updatedAt: nowIso,
    };

    const dutyReceiptComplete = Boolean(
      updatedCase.dutyManagerSignature && updatedCase.dutyManagerConfirmed
    );

    const safetyManagerRecipients = resolveSafetyManagerRecipientTokens(
      stateRef.current.users
    );
    const updateNotif: HseNotification = {
      id: `NTF-MED-UPD-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      targetRole: 'manager',
      targetUserIds: safetyManagerRecipients,
      recipientIds: safetyManagerRecipients,
      isGlobalEmergency: false,
      targetRoute: 'medical_cases',
      medicalCaseId: updatedCase.id,
      priority: 'urgent',
      titleAr: dutyReceiptComplete
        ? `✅ توقيع المدير المناوب وإغلاق الحالة الإسعافية (${updatedCase.id})`
        : supervisorSigAdded || supervisorTextAdded
          ? `🩺 توثيق مراجعة مشرف السلامة للحالة الإسعافية (${updatedCase.id})`
          : `🩺 تحديث حالة إسعافية (${updatedCase.id})`,
      titleEn: dutyReceiptComplete
        ? `✅ Duty Manager Receipt Signed & Closed (${updatedCase.id})`
        : supervisorSigAdded || supervisorTextAdded
          ? `🩺 Safety Supervisor Recorded Review (${updatedCase.id})`
          : `🩺 Medical Case Updated (${updatedCase.id})`,
      bodyAr: `قام ${activeUser.name} بتحديث توثيق واستلام الحالة الإسعافية للمصاب ${updatedCase.patientName} — الطابق ${updatedCase.floor}.`,
      bodyEn: `${activeUser.name} updated receipt confirmation for ${updatedCase.patientName} — Floor ${updatedCase.floor}.`,
      read: false,
      createdAt: nowIso,
    };
    knownNotificationIdsRef.current.add(updateNotif.id);

    const next = updateLocalState((prev) => ({
      ...prev,
      medicalCases: (prev.medicalCases || []).map((item) =>
        item.id === caseId ? updatedCase : item
      ),
      notifications: [updateNotif, ...prev.notifications],
    }));

    void trackCloudWrite(
      saveMedicalCaseToFirestore(updatedCase, next, activeUser.id).then(
        ({ result, medicalCase: savedMc }) => {
          const mediaChanged =
            savedMc.employeeSignature !== updatedCase.employeeSignature ||
            savedMc.supervisorSignature !== updatedCase.supervisorSignature ||
            savedMc.dutyManagerSignature !== updatedCase.dutyManagerSignature;
          if (mediaChanged) {
            updateLocalState((prev) => ({
              ...prev,
              medicalCases: (prev.medicalCases || []).map((item) =>
                item.id === savedMc.id
                  ? {
                      ...item,
                      employeeSignature: savedMc.employeeSignature,
                      supervisorSignature: savedMc.supervisorSignature,
                      dutyManagerSignature: savedMc.dutyManagerSignature,
                    }
                  : item
              ),
            }));
          }
          return result;
        }
      )
    ).then((writeRes) => {
      if (writeRes.ok && !writeRes.queuedOffline) {
        void trackCloudWrite(
          saveNotificationsToFirestore([updateNotif], next, activeUser.id),
          false
        );
      }
    });

    pushToast(
      state.lang === 'ar'
        ? dutyReceiptComplete
          ? 'تم حفظ توقيع استلام وإغلاق المدير المناوب للحالة الإسعافية سحابياً.'
          : 'تم تحديث وتوثيق الحالة الإسعافية سحابياً.'
        : dutyReceiptComplete
          ? 'Duty Manager receipt signature saved and synced to cloud.'
          : 'Medical case attribution updated and synced to cloud.',
      'success'
    );
  };

  const handleCreateUser = async (payload: {
    name: string;
    nameAr?: string;
    nameEn?: string;
    loginId: string;
    username?: string;
    email?: string;
    pin: string;
    role: UserRole;
    roles?: UserRole[];
    department: string;
    assignedShift?: ShiftType;
    shiftFrom?: string;
    shiftTo?: string;
    weeklyRestDays?: WeekdayKey[];
  }): Promise<string | null> => {
    if (!activeUser || !isSystemAdmin(activeUser)) {
      return state.lang === 'ar'
        ? 'إضافة المستخدمين متاحة لمدير السلامة والدعم الفني ونائب المدير فقط.'
        : 'Only Safety Manager, Technical Support, and Deputy Manager can create users.';
    }

    const cleanName = normalizeInput(payload.name);
    const cleanNameAr = normalizeInput(payload.nameAr);
    const cleanNameEn = normalizeInput(payload.nameEn);
    const resolvedName =
      cleanNameAr && cleanNameEn
        ? `${cleanNameAr} | ${cleanNameEn}`
        : cleanName || cleanNameAr || cleanNameEn;

    const rawLoginId = normalizeInput(payload.loginId);
    const rawUsername = normalizeInput(payload.username).toLowerCase();
    const cleanLoginId = rawLoginId || rawUsername;
    const cleanUsername = rawUsername || rawLoginId;
    const cleanEmail = normalizeInput(payload.email).toLowerCase();
    const cleanPin = normalizeInput(payload.pin);
    const cleanDept = normalizeInput(payload.department);

    if (!resolvedName || !cleanLoginId || !cleanPin) {
      return state.lang === 'ar'
        ? 'يرجى إدخال الاسم والرقم الوظيفي أو اسم المستخدم وكلمة المرور.'
        : 'Please enter Name, Employee ID / Username, and Password / PIN.';
    }

    if (cleanPin.length < 4) {
      return state.lang === 'ar'
        ? 'يجب أن تتكون كلمة المرور / الرمز من 4 أحرف أو أرقام على الأقل لحماية الحساب.'
        : 'Password / PIN must be at least 4 characters for account security.';
    }

    if (cleanEmail && !isValidEmailAddress(cleanEmail)) {
      return state.lang === 'ar'
        ? 'صيغة البريد الإلكتروني غير صحيحة (مثال: name@gmail.com).'
        : 'Invalid email address format (e.g. name@gmail.com).';
    }

    const normalizedCandidateId = cleanLoginId.toLowerCase();
    const exists = stateRef.current.users.some((u) => {
      const takenIds = [u.loginId, u.username, u.email]
        .map((v) => normalizeInput(v).toLowerCase())
        .filter(Boolean);
      return (
        takenIds.includes(normalizedCandidateId) ||
        takenIds.includes(cleanUsername) ||
        (Boolean(cleanEmail) && takenIds.includes(cleanEmail))
      );
    });

    if (exists) {
      return state.lang === 'ar'
        ? 'الرقم الوظيفي أو اسم المستخدم أو البريد الإلكتروني مستخدم مسبقاً.'
        : 'Employee ID, Username, or Email already exists.';
    }

    const nowIso = new Date().toISOString();
    const resolvedAssignedShift = payload.assignedShift;
    const defaultHoursForNew = resolvedAssignedShift
      ? getStandardShiftWindow(resolvedAssignedShift)
      : undefined;
    const cleanedRestDays = Array.isArray(payload.weeklyRestDays)
      ? Array.from(new Set(payload.weeklyRestDays)).slice(0, 2)
      : undefined;
    const newEmp: UserAccount = {
      id: `emp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      loginId: cleanLoginId,
      username: cleanUsername,
      email: cleanEmail,
      pin: hashCredential(cleanPin),
      name: resolvedName,
      nameAr: cleanNameAr || undefined,
      nameEn: cleanNameEn || undefined,
      role: payload.role,
      roles:
        payload.roles && payload.roles.length > 0
          ? payload.roles
          : [payload.role],
      department: cleanDept || 'إدارة السلامة والصحة المهنية',
      assignedShift: resolvedAssignedShift,
      shiftFrom: payload.shiftFrom || defaultHoursForNew?.from,
      shiftTo: payload.shiftTo || defaultHoursForNew?.to,
      weeklyRestDays: cleanedRestDays,
      isCore: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const previousDeletedIds = stateRef.current.deletedUserIds || [];
    const reAddedKeys = new Set([cleanLoginId, cleanLoginId.toLowerCase()]);

    const next = updateLocalState((prev) => ({
      ...prev,
      users: [...prev.users, newEmp],
      deletedUserIds: (prev.deletedUserIds || []).filter(
        (entry) => !reAddedKeys.has(entry) && !reAddedKeys.has(entry.toLowerCase())
      ),
    }));

    const writeRes = await trackCloudWrite(
      saveSingleUserToFirestore(newEmp, next, activeUser.id, previousDeletedIds)
    );

    if (writeRes.ok) {
      pushToast(
        state.lang === 'ar'
          ? 'تم حفظ حساب الموظف الجديد في Cloud Firestore بنجاح ويمكنه الدخول فوراً من أي جهاز.'
          : 'Employee account saved to Cloud Firestore and ready for instant login on any device.',
        'success'
      );
    }
    return null;
  };

  const handleUpdateUser = async (
    userId: string,
    payload: {
      name: string;
      nameAr?: string;
      nameEn?: string;
      loginId: string;
      username?: string;
      email?: string;
      pin: string;
      role: UserRole;
      roles?: UserRole[];
      department: string;
      assignedShift?: ShiftType;
      shiftFrom?: string;
      shiftTo?: string;
      weeklyRestDays?: WeekdayKey[];
    }
  ): Promise<string | null> => {
    if (!activeUser || !isSystemAdmin(activeUser)) {
      return state.lang === 'ar'
        ? 'تعديل الحسابات متاحة لمدير السلامة والدعم الفني ونائب المدير فقط.'
        : 'Only Safety Manager, Technical Support, and Deputy Manager can update employee accounts.';
    }

    const target = stateRef.current.users.find((u) => u.id === userId);
    if (!target) {
      return state.lang === 'ar' ? 'الحساب غير موجود.' : 'Account not found.';
    }

    const cleanName = normalizeInput(payload.name);
    const cleanNameAr = normalizeInput(payload.nameAr);
    const cleanNameEn = normalizeInput(payload.nameEn);
    const resolvedName =
      cleanNameAr && cleanNameEn
        ? `${cleanNameAr} | ${cleanNameEn}`
        : cleanName || cleanNameAr || cleanNameEn;

    const rawEditLoginId = normalizeInput(payload.loginId);
    const rawEditUsername = normalizeInput(
      payload.username || target.username || payload.loginId
    ).toLowerCase();
    const cleanLoginId = rawEditLoginId || rawEditUsername;
    const cleanUsername = rawEditUsername || rawEditLoginId;
    const cleanEmail = normalizeInput(payload.email).toLowerCase();
    const cleanNewPin = normalizeInput(payload.pin);
    const cleanDept = normalizeInput(payload.department);

    if (!resolvedName || !cleanLoginId) {
      return state.lang === 'ar'
        ? 'الاسم والرقم الوظيفي مطلوبان.'
        : 'Name and Login ID are required.';
    }

    if (cleanNewPin && cleanNewPin.length < 4) {
      return state.lang === 'ar'
        ? 'يجب أن تتكون كلمة المرور الجديدة من 4 أحرف أو أرقام على الأقل.'
        : 'New Password / PIN must be at least 4 characters.';
    }

    if (cleanEmail && !isValidEmailAddress(cleanEmail)) {
      return state.lang === 'ar'
        ? 'صيغة البريد الإلكتروني غير صحيحة (مثال: name@gmail.com).'
        : 'Invalid email address format (e.g. name@gmail.com).';
    }

    if (userId === activeUser.id && !isManagerTier(payload.role)) {
      return state.lang === 'ar'
        ? 'لا يمكنك إلغاء الدور الإداري لحسابك النشط.'
        : 'You cannot demote your own active Safety Manager account.';
    }

    const normalizedCandidateId = cleanLoginId.toLowerCase();
    const clash = stateRef.current.users.some((other) => {
      if (other.id === userId) return false;
      const takenIds = [other.loginId, other.username, other.email]
        .map((v) => normalizeInput(v).toLowerCase())
        .filter(Boolean);
      return (
        takenIds.includes(normalizedCandidateId) ||
        takenIds.includes(cleanUsername) ||
        (Boolean(cleanEmail) && takenIds.includes(cleanEmail))
      );
    });

    if (clash) {
      return state.lang === 'ar'
        ? 'الرقم الوظيفي أو اسم المستخدم أو البريد الإلكتروني مستخدم لحساب آخر.'
        : 'Login ID, Username, or Email is already used by another account.';
    }

    const nextHashedPin = cleanNewPin ? hashCredential(cleanNewPin) : target.pin;

    const resolvedEditShift =
      payload.assignedShift !== undefined
        ? payload.assignedShift
        : target.assignedShift;
    const defaultEditHours = resolvedEditShift
      ? getStandardShiftWindow(resolvedEditShift)
      : undefined;
    const cleanedEditRestDays =
      payload.weeklyRestDays !== undefined
        ? Array.from(new Set(payload.weeklyRestDays)).slice(0, 2)
        : target.weeklyRestDays;

    const updatedUser: UserAccount = {
      ...target,
      name: resolvedName,
      nameAr: cleanNameAr || undefined,
      nameEn: cleanNameEn || undefined,
      loginId: cleanLoginId,
      username: cleanUsername,
      email: cleanEmail,
      pin: nextHashedPin,
      role: payload.role,
      roles:
        payload.roles && payload.roles.length > 0
          ? payload.roles
          : [payload.role],
      department: cleanDept || 'إدارة السلامة والصحة المهنية',
      assignedShift: resolvedEditShift,
      defaultShift: resolvedEditShift,
      shiftFrom:
        payload.shiftFrom !== undefined
          ? payload.shiftFrom
          : target.shiftFrom || defaultEditHours?.from,
      shiftTo:
        payload.shiftTo !== undefined
          ? payload.shiftTo
          : target.shiftTo || defaultEditHours?.to,
      shiftHours: (() => {
        const from =
          payload.shiftFrom !== undefined
            ? payload.shiftFrom
            : target.shiftFrom || defaultEditHours?.from;
        const to =
          payload.shiftTo !== undefined
            ? payload.shiftTo
            : target.shiftTo || defaultEditHours?.to;
        return from && to ? { from, to } : undefined;
      })(),
      weeklyRestDays: cleanedEditRestDays,
      updatedAt: new Date().toISOString(),
    };

    const next = updateLocalState((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === userId ? updatedUser : u)),
    }));

    const writeRes = await trackCloudWrite(
      saveSingleUserToFirestore(updatedUser, next, activeUser.id)
    );

    if (writeRes.ok) {
      pushToast(
        state.lang === 'ar'
          ? 'تم تحديث بيانات الحساب في السحابة بنجاح.'
          : 'Employee account updated in Cloud Firestore successfully.',
        'success'
      );
    }
    return null;
  };

  const handleUpdateEmployeeSchedule = async (
    userId: string,
    payload: {
      assignedShift: ShiftType;
      shiftFrom: string;
      shiftTo: string;
      weeklyRestDays: WeekdayKey[];
    }
  ): Promise<string | null> => {
    if (!activeUser || isPreviewMode) {
      return 'وضع المعاينة للقراءة فقط — لا يمكن حفظ إعدادات الدوام.';
    }
    if (!canEditEmployeeShiftSchedule(activeUser)) {
      return 'تعديل الوردية الأساسية وأيام الراحة الأسبوعية متاح لمدير السلامة والمشرفين فقط.';
    }

    const target = stateRef.current.users.find((u) => u.id === userId);
    if (!target) {
      return 'الحساب غير موجود.';
    }

    const cleanedRestDays = normalizeWeeklyRestDays(payload.weeklyRestDays);
    const stdHours = getStandardShiftWindow(payload.assignedShift);
    const resolvedFrom = (payload.shiftFrom || stdHours.from).trim();
    const resolvedTo = (payload.shiftTo || stdHours.to).trim();

    const updatedUser: UserAccount = {
      ...target,
      assignedShift: payload.assignedShift,
      defaultShift: payload.assignedShift,
      shiftFrom: resolvedFrom,
      shiftTo: resolvedTo,
      shiftHours: { from: resolvedFrom, to: resolvedTo },
      weeklyRestDays: cleanedRestDays,
      updatedAt: new Date().toISOString(),
    };

    const next = updateLocalState((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === userId ? updatedUser : u)),
    }));

    const writeRes = await trackCloudWrite(
      saveSingleUserToFirestore(updatedUser, next, activeUser.id)
    );

    if (!writeRes.ok) {
      return 'تعذر حفظ إعدادات الدوام في السحابة — يرجى المحاولة مرة أخرى.';
    }

    pushToast(
      `تم حفظ إعدادات الدوام ويومي الراحة الأسبوعية بنجاح (${getLocalizedUserName(updatedUser, 'ar')})`,
      'success'
    );
    return null;
  };

  const handleHydrateUserFromCloud = useCallback(
    (cloudUser: UserAccount) => {
      updateLocalState((prev) => {
        const existing = prev.users.find((u) => u.id === cloudUser.id);
        if (!existing) return prev;
        const existingTs = existing.updatedAt
          ? Date.parse(existing.updatedAt) || 0
          : 0;
        const cloudTs = cloudUser.updatedAt
          ? Date.parse(cloudUser.updatedAt) || 0
          : 0;
        if (cloudTs < existingTs) return prev;

        const nextShift =
          cloudUser.assignedShift ||
          cloudUser.defaultShift ||
          existing.assignedShift ||
          existing.defaultShift;
        const nextFrom =
          cloudUser.shiftFrom ||
          cloudUser.shiftHours?.from ||
          existing.shiftFrom ||
          existing.shiftHours?.from;
        const nextTo =
          cloudUser.shiftTo ||
          cloudUser.shiftHours?.to ||
          existing.shiftTo ||
          existing.shiftHours?.to;
        const nextRestDays = Array.isArray(cloudUser.weeklyRestDays)
          ? normalizeWeeklyRestDays(cloudUser.weeklyRestDays)
          : existing.weeklyRestDays;

        const sameSchedule =
          existing.assignedShift === nextShift &&
          existing.shiftFrom === nextFrom &&
          existing.shiftTo === nextTo &&
          JSON.stringify(existing.weeklyRestDays || []) ===
            JSON.stringify(nextRestDays || []);
        if (sameSchedule) return prev;

        return {
          ...prev,
          users: prev.users.map((u) =>
            u.id === cloudUser.id
              ? {
                  ...u,
                  assignedShift: nextShift,
                  defaultShift: nextShift,
                  shiftFrom: nextFrom,
                  shiftTo: nextTo,
                  shiftHours:
                    nextFrom && nextTo
                      ? { from: nextFrom, to: nextTo }
                      : u.shiftHours,
                  weeklyRestDays: nextRestDays,
                  updatedAt: cloudUser.updatedAt || u.updatedAt,
                }
              : u
          ),
        };
      });
    },
    [updateLocalState]
  );

  const handleResetUserPassword = async (
    userId: string,
    rawNewPin: string
  ): Promise<string | null> => {
    if (!activeUser || !isSystemAdmin(activeUser)) {
      return state.lang === 'ar'
        ? 'إعادة تعيين كلمات المرور متاحة لمدير السلامة والدعم الفني فقط.'
        : 'Only Safety Manager and Technical Support can reset employee passwords.';
    }

    const target = stateRef.current.users.find((u) => u.id === userId);
    if (!target) {
      return state.lang === 'ar' ? 'الحساب غير موجود.' : 'Account not found.';
    }

    const cleanPin = normalizeInput(rawNewPin);
    if (cleanPin.length < 4) {
      return state.lang === 'ar'
        ? 'يجب أن تتكون كلمة المرور المؤقتة من 4 أحرف أو أرقام على الأقل.'
        : 'Temporary password / PIN must be at least 4 characters.';
    }

    const nowIso = new Date().toISOString();
    const updatedUser: UserAccount = {
      ...target,
      pin: hashCredential(cleanPin),
      updatedAt: nowIso,
    };

    const resetPwdRecipients = buildTargetedRecipientIds(
      stateRef.current.users,
      [target, activeUser]
    );
    const resetNotif: HseNotification = {
      id: `NTF-RST-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      targetRole: target.role,
      targetUserId: target.id,
      recipientIds: resetPwdRecipients,
      isGlobalEmergency: false,
      titleAr: 'تم تحديث كلمة المرور الخاصة بحسابك',
      titleEn: 'Your Account Password Was Reset',
      bodyAr: `قام مدير السلامة ${activeUser.name} بإعادة تعيين كلمة مرور حسابك (${target.loginId}).`,
      bodyEn: `Safety Manager ${activeUser.name} issued a new temporary PIN for account (${target.loginId}).`,
      read: false,
      createdAt: nowIso,
    };

    const next = updateLocalState((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.id === userId ? updatedUser : u)),
      notifications: [resetNotif, ...prev.notifications],
    }));

    const writeRes = await trackCloudWrite(
      saveSingleUserToFirestore(updatedUser, next, activeUser.id)
    );
    void trackCloudWrite(
      saveNotificationsToFirestore([resetNotif], next, activeUser.id),
      false
    );

    if (writeRes.ok) {
      pushToast(
        state.lang === 'ar'
          ? `تم تعيين وحفظ كلمة المرور في Cloud Firestore لحساب (${target.loginId}) بنجاح.`
          : `New temporary password saved to Cloud Firestore for (${target.loginId}).`,
        'success'
      );
    }
    return null;
  };

  const handleSendRecoveryEmail = (
    targetUser: UserAccount,
    temporaryPin: string
  ) => {
    setEmailSendError(null);
    setEmailDraft({
      to: targetUser.email || '',
      subject:
        state.lang === 'ar'
          ? `[HSE بولمان زمزم مكة] استعادة بيانات الدخول — ${targetUser.loginId}`
          : `[Pullman Zamzam HSE] Account Password Recovery — ${targetUser.loginId}`,
      bodyText:
        state.lang === 'ar'
          ? `مرحباً ${targetUser.name}،\n\nتمت إعادة تعيين كلمة المرور المؤقتة لحسابك في نظام السلامة والصحة المهنية (Pullman Zamzam Makkah HSE):\n\nالرقم الوظيفي / الدخول: ${targetUser.loginId}\nكلمة المرور / الرمز المؤقت: ${temporaryPin}\n\nيرجى تسجيل الدخول بهذه البيانات، وفي حال الرغبة يمكنك التواصل مع مدير السلامة لتغيير الرمز.\n\nإدارة السلامة والصحة المهنية`
          : `Hello ${targetUser.name},\n\nYour temporary credentials for the Pullman Zamzam Makkah HSE system have been reset:\n\nLogin ID: ${targetUser.loginId}\nTemporary Password / PIN: ${temporaryPin}\n\nPlease use these details to sign in.\n\nHSE Management`,
      contextLabel:
        state.lang === 'ar'
          ? `إرسال رمز الاستعادة إلى ${targetUser.loginId}`
          : `Send Recovery PIN to ${targetUser.loginId}`,
    });
  };

  const handleDeleteUser = async (userId: string): Promise<string | null> => {
    if (!activeUser || !isSystemAdmin(activeUser)) {
      return state.lang === 'ar'
        ? 'حذف الحسابات متاح لمدير السلامة والدعم الفني ونائب المدير فقط.'
        : 'Only Safety Manager, Technical Support, and Deputy Manager can delete accounts.';
    }
    const target = stateRef.current.users.find((u) => u.id === userId);
    if (!target) {
      return state.lang === 'ar' ? 'الحساب غير موجود.' : 'Account not found.';
    }
    if (isProtectedSystemAccount(target)) {
      return state.lang === 'ar'
        ? 'حسابات النظام الأساسية (3569 و 0000 وحساب التجربة 9999) محمية ولا يمكن حذفها.'
        : 'Protected built-in accounts (3569, 0000, and QA 9999) cannot be deleted.';
    }
    if (target.id === activeUser.id) {
      return state.lang === 'ar'
        ? 'لا يمكنك حذف حسابك النشط حالياً.'
        : 'You cannot delete your own active account.';
    }

    const cleanLogin = normalizeInput(target.loginId);
    const tombstones = Array.from(
      new Set([userId, cleanLogin, cleanLogin.toLowerCase()].filter(Boolean))
    );

    // 1. Await actual cloud deletion (deleteDoc + deletedBadges in system/app_state) FIRST
    const res = await trackCloudWrite(
      deleteUserFromFirestore(userId, target.loginId, stateRef.current, activeUser.id)
    );

    if (!res.ok) {
      return (
        res.error ||
        (state.lang === 'ar'
          ? 'فشل حذف الحساب من Cloud Firestore. يرجى التحقق من الاتصال والصلاحيات.'
          : 'Failed to delete account from Cloud Firestore. Check network and permissions.')
      );
    }

    // 2. Remove from UI state only after cloud deleteDoc + deletedBadges succeeded
    updateLocalState((prev) => ({
      ...prev,
      users: prev.users.filter((u) => u.id !== userId),
      deletedUserIds: Array.from(
        new Set([...(prev.deletedUserIds || []), ...tombstones])
      ),
    }));

    pushToast(
      state.lang === 'ar'
        ? `تم حذف حساب (${target.name} — ${target.loginId}) نهائياً من Firestore ومنع عودته.`
        : `Permanently deleted (${target.name} — ${target.loginId}) from Firestore.`,
      'info'
    );
    return null;
  };

  // Global Super-Admin (0000 / 3569) direct Firestore updateDoc & deleteDoc handlers
  const openAdminEdit = useCallback(
    (target: SuperAdminRecordTarget) => {
      if (!canManageAllRecords) return;
      setAdminActionError(null);
      setAdminEditTarget(target);
    },
    [canManageAllRecords]
  );

  const openAdminDelete = useCallback(
    (target: SuperAdminRecordTarget) => {
      if (!canManageAllRecords) return;
      // Approved/locked reports and daily reports cannot be hard-deleted; route to PIN-verified soft-void (`سجل ملغى`)
      if (
        target.kind === 'report' &&
        (isRecordLockedAfterApproval(target.record) ||
          target.record.status === 'approved')
      ) {
        handleRequestVoidReport(target.record);
        return;
      }
      if (
        target.kind === 'daily_report' &&
        (isRecordLockedAfterApproval(target.record) ||
          target.record.status === 'approved')
      ) {
        handleRequestVoidDailyReport(target.record);
        return;
      }
      setAdminActionError(null);
      setAdminDeleteTarget(target);
    },
    [canManageAllRecords, handleRequestVoidReport, handleRequestVoidDailyReport]
  );

  const handleAdminSaveEdit = async (
    updatedTarget: SuperAdminRecordTarget
  ): Promise<void> => {
    if (!activeUser || !canManageRecords(activeUser)) return;
    setAdminActionBusy(true);
    setAdminActionError(null);

    try {
      let res: FirestoreWriteResult;
      switch (updatedTarget.kind) {
        case 'report': {
          const prevReport = stateRef.current.reports.find(
            (r) => r.id === updatedTarget.record.id
          );
          res = await trackCloudWrite(
            updateReportInFirestore(updatedTarget.record, undefined, prevReport),
            false
          );
          if (res.ok) {
            updateLocalState((prev) => ({
              ...prev,
              reports: prev.reports.map((r) =>
                r.id === updatedTarget.record.id ? updatedTarget.record : r
              ),
            }));
          }
          break;
        }
        case 'task': {
          const prevTask = stateRef.current.tasks.find(
            (tk) => tk.id === updatedTarget.record.id
          );
          res = await trackCloudWrite(
            updateTaskInFirestore(updatedTarget.record, undefined, prevTask),
            false
          );
          if (res.ok) {
            updateLocalState((prev) => ({
              ...prev,
              tasks: prev.tasks.map((tk) =>
                tk.id === updatedTarget.record.id ? updatedTarget.record : tk
              ),
            }));
          }
          break;
        }
        case 'medical_case': {
          const prevCase = (stateRef.current.medicalCases || []).find(
            (mc) => mc.id === updatedTarget.record.id
          );
          res = await trackCloudWrite(
            updateMedicalCaseInFirestore(updatedTarget.record, undefined, prevCase),
            false
          );
          if (res.ok) {
            const nowEditIso = new Date().toISOString();
            const safetyManagerRecipients = resolveSafetyManagerRecipientTokens(
              stateRef.current.users
            );
            const medEditNotif: HseNotification = {
              id: `NTF-MED-EDIT-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              targetRole: 'manager',
              targetUserIds: safetyManagerRecipients,
              recipientIds: safetyManagerRecipients,
              isGlobalEmergency: false,
              targetRoute: 'medical_cases',
              medicalCaseId: updatedTarget.record.id,
              priority: 'urgent',
              titleAr: `🩺 تحديث سجل حالة إسعافية (${updatedTarget.record.id})`,
              titleEn: `🩺 Medical Case Updated (${updatedTarget.record.id})`,
              bodyAr: `تم تحديث بيانات الحالة الإسعافية للمصاب ${updatedTarget.record.patientName} — الطابق ${updatedTarget.record.floor} بواسطة ${activeUser.name}.`,
              bodyEn: `Medical case for ${updatedTarget.record.patientName} (Floor ${updatedTarget.record.floor}) was updated by ${activeUser.name}.`,
              read: false,
              createdAt: nowEditIso,
            };
            knownNotificationIdsRef.current.add(medEditNotif.id);
            const nextMedState = updateLocalState((prev) => ({
              ...prev,
              medicalCases: (prev.medicalCases || []).map((mc) =>
                mc.id === updatedTarget.record.id ? updatedTarget.record : mc
              ),
              notifications: [medEditNotif, ...prev.notifications],
            }));
            void trackCloudWrite(
              saveNotificationsToFirestore([medEditNotif], nextMedState, activeUser.id),
              false
            );
          }
          break;
        }
        case 'shift_handover': {
          const prevHandover = (stateRef.current.shiftHandovers || []).find(
            (h) => h.id === updatedTarget.record.id
          );
          res = await trackCloudWrite(
            updateShiftHandoverInFirestore(
              updatedTarget.record,
              undefined,
              prevHandover
            ),
            false
          );
          if (res.ok) {
            updateLocalState((prev) => ({
              ...prev,
              shiftHandovers: (prev.shiftHandovers || []).map((h) =>
                h.id === updatedTarget.record.id ? updatedTarget.record : h
              ),
            }));
          }
          break;
        }
        case 'shift_attendance': {
          const prevAttendance = (stateRef.current.shiftAttendances || []).find(
            (a) => a.id === updatedTarget.record.id
          );
          res = await trackCloudWrite(
            updateShiftAttendanceInFirestore(updatedTarget.record, prevAttendance),
            false
          );
          if (res.ok) {
            updateLocalState((prev) => ({
              ...prev,
              shiftAttendances: (prev.shiftAttendances || []).map((a) =>
                a.id === updatedTarget.record.id ? updatedTarget.record : a
              ),
            }));
          }
          break;
        }
        case 'daily_report': {
          const prevDaily = (stateRef.current.supervisorDailyReports || []).find(
            (dr) => dr.id === updatedTarget.record.id
          );
          res = await trackCloudWrite(
            updateSupervisorDailyReportInFirestore(
              updatedTarget.record,
              undefined,
              prevDaily
            ),
            false
          );
          if (res.ok) {
            updateLocalState((prev) => ({
              ...prev,
              supervisorDailyReports: (prev.supervisorDailyReports || []).map(
                (dr) =>
                  dr.id === updatedTarget.record.id ? updatedTarget.record : dr
              ),
            }));
          }
          break;
        }
      }

      if (!res.ok) {
        setAdminActionError(
          res.error ||
            (state.lang === 'ar'
              ? 'تعذر حفظ التعديلات في Cloud Firestore. يرجى التحقق من الاتصال والمحاولة مرة أخرى.'
              : 'Failed to save changes to Cloud Firestore. Check your connection and try again.')
        );
        return;
      }

      setAdminEditTarget(null);
      pushToast(
        state.lang === 'ar'
          ? `تم حفظ تعديلات السجل (${updatedTarget.record.id}) وتحديثه سحابياً بنجاح.`
          : `Saved changes to record (${updatedTarget.record.id}) in Cloud Firestore.`,
        'success'
      );
    } finally {
      setAdminActionBusy(false);
    }
  };

  const handleAdminConfirmDelete = async (
    target: SuperAdminRecordTarget
  ): Promise<void> => {
    if (!activeUser || !canManageRecords(activeUser)) return;
    setAdminActionBusy(true);
    setAdminActionError(null);

    try {
      let res: FirestoreWriteResult;
      const targetId = target.record.id;
      const maybeReportNumber =
        'reportNumber' in target.record &&
        typeof target.record.reportNumber === 'string' &&
        target.record.reportNumber.trim()
          ? target.record.reportNumber.trim()
          : '';
      const extraIds = Array.from(
        new Set([maybeReportNumber].filter((v) => v && v !== targetId))
      );
      const matchTokens = new Set([targetId, ...extraIds]);

      switch (target.kind) {
        case 'report':
          res = await trackCloudWrite(
            deleteReportFromFirestore(targetId, extraIds),
            false
          );
          if (res.ok) {
            updateLocalState((prev) => ({
              ...prev,
              reports: prev.reports.filter((r) => !matchTokens.has(r.id)),
            }));
            setInspectedReportId((prevId) =>
              prevId && matchTokens.has(prevId) ? null : prevId
            );
          }
          break;
        case 'task':
          res = await trackCloudWrite(
            deleteTaskFromFirestore(targetId, extraIds),
            false
          );
          if (res.ok) {
            updateLocalState((prev) => ({
              ...prev,
              tasks: prev.tasks.filter((tk) => !matchTokens.has(tk.id)),
            }));
          }
          break;
        case 'medical_case':
          res = await trackCloudWrite(
            deleteMedicalCaseFromFirestore(
              targetId,
              undefined,
              activeUser.id,
              extraIds
            ),
            false
          );
          if (res.ok) {
            updateLocalState((prev) => ({
              ...prev,
              medicalCases: (prev.medicalCases || []).filter(
                (mc) => !matchTokens.has(mc.id)
              ),
            }));
          }
          break;
        case 'shift_handover':
          res = await trackCloudWrite(
            deleteShiftHandoverFromFirestore(targetId, extraIds),
            false
          );
          if (res.ok) {
            updateLocalState((prev) => ({
              ...prev,
              shiftHandovers: (prev.shiftHandovers || []).filter(
                (h) => !matchTokens.has(h.id)
              ),
            }));
          }
          break;
        case 'shift_attendance':
          res = await trackCloudWrite(
            deleteShiftAttendanceFromFirestore(targetId, extraIds),
            false
          );
          if (res.ok) {
            updateLocalState((prev) => ({
              ...prev,
              shiftAttendances: (prev.shiftAttendances || []).filter(
                (a) => !matchTokens.has(a.id)
              ),
            }));
          }
          break;
        case 'daily_report': {
          const matchedDaily = (
            stateRef.current.supervisorDailyReports || []
          ).find(
            (dr) =>
              matchTokens.has(dr.id) ||
              (dr.reportNumber && matchTokens.has(dr.reportNumber))
          );
          const deletedDate =
            ('date' in target.record && typeof target.record.date === 'string'
              ? target.record.date.trim()
              : '') || (matchedDaily?.date ? matchedDaily.date.trim() : '');
          const wasAlreadySkipped = deletedDate
            ? isDailyReportDateDeleted(deletedDate)
            : false;
          if (deletedDate) {
            autoCompileCheckedDatesRef.current.add(deletedDate);
            markDailyReportDateDeletedLocally(deletedDate);
          }
          res = await trackCloudWrite(
            deleteSupervisorDailyReportFromFirestore(
              targetId,
              extraIds,
              deletedDate
            ),
            false
          );
          if (res.ok) {
            updateLocalState((prev) => ({
              ...prev,
              supervisorDailyReports: (prev.supervisorDailyReports || []).filter(
                (dr) =>
                  !matchTokens.has(dr.id) &&
                  !(dr.reportNumber && matchTokens.has(dr.reportNumber))
              ),
            }));
          } else if (deletedDate && !wasAlreadySkipped) {
            autoCompileCheckedDatesRef.current.delete(deletedDate);
            unmarkDailyReportDateDeletedLocally(deletedDate);
          }
          break;
        }
      }

      if (!res.ok) {
        setAdminActionError(
          res.error ||
            (state.lang === 'ar'
              ? 'تعذر حذف السجل من Cloud Firestore. يرجى التحقق من الاتصال والمحاولة مرة أخرى.'
              : 'Failed to delete record from Cloud Firestore. Check your connection and try again.')
        );
        return;
      }

      // Permanently purge all linked notifications in Firestore & local state so dashboard counters update immediately
      const linkedPurge = await deleteLinkedNotificationsFromFirestore(
        targetId,
        stateRef.current.notifications,
        extraIds
      );
      if (linkedPurge.deletedIds.length > 0) {
        const deletedNotifSet = new Set(linkedPurge.deletedIds);
        updateLocalState((prev) => ({
          ...prev,
          notifications: prev.notifications.filter(
            (n) => !deletedNotifSet.has(n.id)
          ),
        }));
        setOpenedUnreadNotifications((prev) =>
          prev.filter((n) => !deletedNotifSet.has(n.id))
        );
      }

      if (target.kind === 'medical_case') {
        setLiveMedicalAlert((prev) => (prev?.id === targetId ? null : prev));
      }

      purgeLegacyLocalOperationalCache();
      setAdminDeleteTarget(null);
      pushToast(
        state.lang === 'ar'
          ? `تم حذف السجل (${maybeReportNumber || targetId}) نهائياً من قاعدة البيانات السحابية وتحديث كافة العدادات.`
          : `Permanently deleted record (${maybeReportNumber || targetId}) from Cloud Firestore.`,
        'info'
      );
    } finally {
      setAdminActionBusy(false);
    }
  };

  const handleFactoryResetAllData = async (): Promise<string | null> => {
    if (!activeUser || !isSystemAdmin(activeUser)) {
      return state.lang === 'ar'
        ? 'تصفير البيانات متاح لمدير السلامة والدعم الفني فقط.'
        : 'Factory reset is restricted to Safety Manager and Technical Support only.';
    }

    const res = await trackCloudWrite(
      factoryResetAllCloudAndLocalData(activeUser.id)
    );

    if (!res.ok) {
      return (
        res.error ||
        (state.lang === 'ar'
          ? 'تعذر تصفير البيانات السحابية. يرجى التحقق من الاتصال والصلاحيات.'
          : 'Failed to reset cloud data. Please check network and permissions.')
      );
    }

    try {
      window.localStorage.clear();
    } catch {
      // Ignore storage access errors
    }
    clearLegacyWindowBackup();

    if (isProtectedCoreUser(activeUser)) {
      const canonicalCoreId =
        activeUser.id === PRIMARY_CORE_MANAGER_ID ||
        normalizeInput(activeUser.loginId) === PRIMARY_CORE_MANAGER_BADGE
          ? PRIMARY_CORE_MANAGER_ID
          : SUPPORT_CORE_USER_ID;
      saveActiveSessionUserId(canonicalCoreId);
    } else {
      saveActiveSessionUserId(null);
    }

    window.location.reload();
    return null;
  };

  const handleMarkAllNotificationsRead = async () => {
    if (!activeUser) return;
    const deletedIds = getDeletedNotificationIds();
    const activeForUser = stateRef.current.notifications.filter(
      (n) => isNotificationForUser(n, activeUser) && !deletedIds.has(n.id)
    );
    const unreadItems = activeForUser.filter(
      (n) => !isNotificationReadByCurrentUser(n, activeUser)
    );
    const unreadIds = unreadItems.map((n) => n.id);
    if (unreadIds.length === 0) return;

    const sharedUnreadIds = unreadItems
      .filter(
        (n) =>
          n.isGlobalEmergency === true ||
          (Array.isArray(n.recipientIds) && n.recipientIds.length > 2) ||
          (!n.targetUserId &&
            !(Array.isArray(n.targetUserIds) && n.targetUserIds.length > 0))
      )
      .map((n) => n.id);
    const sharedSet = new Set(sharedUnreadIds);
    const readSet = new Set(unreadIds);
    const readerId = activeUser.id;

    updateLocalState((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) => {
        if (!readSet.has(n.id)) return n;
        const nextReadBy = Array.from(
          new Set([
            ...(Array.isArray(n.readByUserIds) ? n.readByUserIds : []),
            readerId,
          ])
        );
        if (sharedSet.has(n.id)) {
          return { ...n, readByUserIds: nextReadBy };
        }
        return { ...n, read: true, readByUserIds: nextReadBy };
      }),
    }));

    const res = await markNotificationsReadInFirestore(
      unreadIds,
      readerId,
      sharedUnreadIds
    );
    if (res.ok) {
      markCloudSynced();
    }
    pushToast(
      state.lang === 'ar'
        ? 'تم تحديد جميع الإشعارات كمقروءة.'
        : 'All notifications marked as read.',
      'success'
    );
  };

  const handleOpenNotifications = () => {
    if (!activeUser) return;
    const deletedIds = getDeletedNotificationIds();
    const activeForUser = stateRef.current.notifications.filter(
      (n) => isNotificationForUser(n, activeUser) && !deletedIds.has(n.id)
    );
    setOpenedUnreadNotifications(activeForUser);
    setNotificationsOpen(true);
  };

  const handleCloseNotifications = () => {
    setNotificationsOpen(false);
    setOpenedUnreadNotifications([]);
  };

  const handleDeleteNotification = async (notificationId: string) => {
    if (!notificationId || deletingNotificationId === notificationId || isClearingNotifications) {
      return;
    }
    setDeletingNotificationId(notificationId);
    // Record tombstone + remove immediately from local state so it never flashes back
    markNotificationIdsDeleted([notificationId]);
    setOpenedUnreadNotifications((prev) =>
      prev.filter((n) => n.id !== notificationId)
    );
    updateLocalState((prev) => ({
      ...prev,
      notifications: prev.notifications.filter((n) => n.id !== notificationId),
    }));

    try {
      const res = await deleteNotificationFromFirestore(notificationId);
      if (res.ok) {
        markCloudSynced();
        pushToast(
          stateRef.current.lang === 'ar'
            ? 'تم حذف الإشعار نهائياً من السحابة.'
            : 'Notification deleted from Cloud Firestore.',
          'success'
        );
      } else if (res.quotaExceeded) {
        setCloudSyncStatus('quota');
        pushToast(
          stateRef.current.lang === 'ar'
            ? 'تم إخفاء الإشعار محلياً، وتعذر حذفه من السحابة بسبب الحد اليومي لـ Firestore.'
            : 'Notification dismissed locally; Firestore daily quota limit reached.',
          'warning'
        );
      } else {
        // Keep cloud indicator green on benign errors while informing the user cleanly
        markCloudSynced();
        pushToast(
          stateRef.current.lang === 'ar'
            ? 'تم حذف الإشعار من الشاشة.'
            : 'Notification removed.',
          'info'
        );
      }
    } finally {
      setDeletingNotificationId(null);
    }
  };

  const handleClearAllNotifications = async () => {
    if (isClearingNotifications) return;
    setIsClearingNotifications(true);
    const knownIds = Array.from(
      new Set([
        ...stateRef.current.notifications.map((n) => n.id),
        ...openedUnreadNotifications.map((n) => n.id),
      ])
    );

    // Tombstone & clear locally immediately so deleted notifications never resurface
    markNotificationIdsDeleted(knownIds);
    setOpenedUnreadNotifications([]);
    updateLocalState((prev) => ({
      ...prev,
      notifications: [],
    }));

    try {
      const res = await clearAllNotificationsInFirestore(knownIds);
      if (res.result.ok) {
        markCloudSynced();
        pushToast(
          stateRef.current.lang === 'ar'
            ? 'تم مسح كافة الإشعارات نهائياً من السحابة بنجاح.'
            : 'All notifications permanently cleared from Cloud Firestore.',
          'success'
        );
      } else if (res.result.quotaExceeded) {
        setCloudSyncStatus('quota');
        pushToast(
          stateRef.current.lang === 'ar'
            ? 'تم إخفاء الإشعارات محلياً؛ تعذر الحذف السحابي بسبب الحد اليومي لـ Firestore.'
            : 'Notifications cleared locally; Firestore daily quota limit reached.',
          'warning'
        );
      } else {
        markCloudSynced();
        pushToast(
          stateRef.current.lang === 'ar'
            ? 'تم مسح الإشعارات بنجاح.'
            : 'Notifications cleared.',
          'info'
        );
      }
    } finally {
      setIsClearingNotifications(false);
    }
  };

  const handlePrintReport = (reportId: string) => {
    setInspectedReportId(null);
    setPrintingKpi(null);
    setPrintingMedicalCase(null);
    setPrintingDailyReport(null);
    setPrintingShiftHandover(null);
    setPrintingShiftAttendance(null);
    setPrintingEmployeeEval(null);
    setPrintingReportId(reportId);
    setTimeout(() => {
      window.print();
    }, 100);
  };

  const handlePrintKpi = (summary: KpiSummary) => {
    setPrintingReportId(null);
    setPrintingMedicalCase(null);
    setPrintingDailyReport(null);
    setPrintingShiftHandover(null);
    setPrintingShiftAttendance(null);
    setPrintingEmployeeEval(null);
    setPrintingKpi(summary);
    setTimeout(() => {
      window.print();
    }, 120);
  };

  const handlePrintMedicalCase = (mc: MedicalCase) => {
    setPrintingReportId(null);
    setPrintingKpi(null);
    setPrintingDailyReport(null);
    setPrintingShiftHandover(null);
    setPrintingShiftAttendance(null);
    setPrintingEmployeeEval(null);
    setPrintingMedicalCase(mc);
    setTimeout(() => {
      window.print();
    }, 120);
  };

  const handlePrintDailyReport = (rep: SupervisorDailyReport) => {
    setPrintingReportId(null);
    setPrintingKpi(null);
    setPrintingMedicalCase(null);
    setPrintingShiftHandover(null);
    setPrintingShiftAttendance(null);
    setPrintingEmployeeEval(null);
    setPrintingDailyReport(rep);
    setTimeout(() => {
      window.print();
    }, 120);
  };

  const handlePrintShiftHandover = (handover: ShiftHandoverRecord) => {
    setPrintingReportId(null);
    setPrintingKpi(null);
    setPrintingMedicalCase(null);
    setPrintingDailyReport(null);
    setPrintingShiftAttendance(null);
    setPrintingEmployeeEval(null);
    setPrintingShiftHandover(handover);
    setTimeout(() => {
      window.print();
    }, 120);
  };

  const handlePrintShiftAttendance = (attendance: ShiftAttendanceRecord) => {
    setPrintingReportId(null);
    setPrintingKpi(null);
    setPrintingMedicalCase(null);
    setPrintingDailyReport(null);
    setPrintingShiftHandover(null);
    setPrintingEmployeeEval(null);
    setPrintingShiftAttendance(attendance);
    setTimeout(() => {
      window.print();
    }, 120);
  };

  const handleOpenEmailForKpi = (summary: KpiSummary) => {
    setEmailSendError(null);
    const managerEmail =
      state.users.find((u) => u.role === 'manager' && u.email)?.email || '';
    const supervisorEmail =
      state.users.find((u) => u.role === 'supervisor' && u.email)?.email || '';
    const defaultTo =
      isSystemAdmin(activeUser)
        ? supervisorEmail
        : managerEmail || supervisorEmail;

    setEmailDraft({
      to: defaultTo,
      subject:
        state.lang === 'ar'
          ? `[مؤشر الأداء HSE] امتثال الفندق ${summary.hotelComplianceRate}% · الإنجاز ${summary.overallCompletionRate}% — فندق بولمان زمزم مكة`
          : `[HSE KPI Report] Hotel Compliance ${summary.hotelComplianceRate}% · Completion ${summary.overallCompletionRate}% — Pullman Zamzam Makkah`,
      bodyText: buildKpiShareText(summary, state.lang),
      contextLabel:
        state.lang === 'ar' ? 'تقرير مؤشر الأداء (KPI)' : 'HSE KPI Summary',
    });
  };

  const handleSaveReportFile = (report: HseReport) => {
    downloadReportAsHtml(report, state.lang);
    pushToast(
      state.lang === 'ar'
        ? `تم حفظ نسخة التقرير الكاملة (${report.id}) مع الصور على جهازك.`
        : `Complete offline report (${report.id}) with photos saved.`,
      'success'
    );
  };

  const handleOpenWhatsAppShare = (report: HseReport) => {
    setInspectedReportId(null);
    setWhatsappReport(report);
  };

  const inspectedReport = useMemo(
    () =>
      inspectedReportId
        ? state.reports.find((r) => r.id === inspectedReportId) || null
        : null,
    [inspectedReportId, state.reports]
  );
  const printingReport = useMemo(
    () =>
      printingReportId
        ? state.reports.find((r) => r.id === printingReportId) || null
        : null,
    [printingReportId, state.reports]
  );

  const visibleInspectionsForView = useMemo(() => {
    if (!activeUser) return [];
    return activeUser.role === 'officer'
      ? visibleReportsForUser.filter(
          (r) =>
            r.category === 'inspection' &&
            !r.workflowTrack &&
            r.createdById === activeUser.id
        )
      : visibleReportsForUser.filter(
          (r) => r.category === 'inspection' && !r.workflowTrack
        );
  }, [activeUser, visibleReportsForUser]);

  const archiveReportsForView = useMemo(
    () =>
      allVisibleReportsIncludingVoided.filter(
        (r) => r.category !== 'inspection' || Boolean(r.workflowTrack)
      ),
    [allVisibleReportsIncludingVoided]
  );

  const navigateRoute = useCallback((route: RouteId) => {
    startTransition(() => {
      setActiveRoute(route);
    });
  }, []);

  const viewFallback = (
    <div className="flex items-center justify-center py-16">
      <div className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-white border border-[#D8DFD8] shadow-xs text-xs font-bold text-[#3B443B]">
        <span className="w-3.5 h-3.5 rounded-full border-2 border-[#3B443B] border-t-transparent animate-spin" />
        <span>{state.lang === 'ar' ? 'جاري التحميل...' : 'Loading...'}</span>
      </div>
    </div>
  );

  return (
    <>
      {/* Dedicated Print / Save PDF Sheets — mounted strictly on demand */}
      {printingReport && (
        <PrintReportSheet report={printingReport} lang={state.lang} />
      )}
      {printingKpi && (
        <PrintKpiSheet
          summary={printingKpi}
          lang={state.lang}
          preparedByName={
            activeUser ? getLocalizedUserName(activeUser, state.lang) : undefined
          }
        />
      )}
      {printingMedicalCase && (
        <PrintMedicalCaseSheet
          medicalCase={printingMedicalCase}
          lang={state.lang}
        />
      )}
      {printingShiftHandover && (
        <PrintShiftHandoverSheet handover={printingShiftHandover} />
      )}
      {printingShiftAttendance && (
        <PrintShiftAttendanceSheet
          attendance={printingShiftAttendance}
          activeWorksCount={openActiveWorks.length}
        />
      )}
      {printingDailyReport && (
        <PrintDailyReportSheet
          report={printingDailyReport}
          lang={state.lang}
          axes={effectiveDailyInspectionAxes}
        />
      )}
      {printingEmployeeEval && (
        <PrintEmployeePerformanceSheet
          evaluation={printingEmployeeEval}
          lang={state.lang}
          preparedByName={
            activeUser ? getLocalizedUserName(activeUser, state.lang) : undefined
          }
          onClose={() => setPrintingEmployeeEval(null)}
          onSendToHrEmail={handleSendHrEvaluationEmail}
        />
      )}

      {/* Toast Stack */}
      <div className="no-print fixed bottom-4 inset-x-4 sm:inset-x-auto sm:end-5 z-50 flex flex-col gap-2 max-w-md pointer-events-none">
        {toasts.map((toast) => {
          const tone =
            toast.variant === 'success'
              ? 'bg-emerald-950 text-emerald-50 border-emerald-700'
              : toast.variant === 'warning'
                ? 'bg-[#3B443B] text-white border-[#4ADE80]/60'
                : toast.variant === 'danger'
                  ? 'bg-rose-950 text-rose-50 border-rose-700'
                  : 'bg-slate-900 text-white border-slate-700';

          return (
            <div
              key={toast.id}
              className={`pointer-events-auto px-4 py-3 rounded-xl border shadow-xl text-xs sm:text-sm font-bold ${tone}`}
            >
              {toast.message}
            </div>
          );
        })}
      </div>

      {!activeUser ? (
        <div className="no-print">
          <LoginScreen
            lang={state.lang}
            googleConnecting={emailConnecting}
            cloudSyncStatus={cloudSyncStatus}
            isSyncingCloud={isSyncingCloud}
            onTriggerCloudSync={() => void handleTriggerCloudSync(true)}
            onSubmitCredentials={handleLogin}
            onAdminUnlock={handleAdminUnlock}
            onGoogleLogin={handleGoogleLogin}
            onForgotPasswordRequest={handleForgotPasswordRequest}
            onResetCache={handleResetCache}
          />
        </div>
      ) : (
        <div
          className={`no-print min-h-screen w-full flex ${
            useDrawerMode ? 'flex-col' : 'flex-row'
          }`}
        >
          <Sidebar
            lang={state.lang}
            user={activeUser}
            activeRoute={
              isSystemAdmin(activeUser) && effectiveRoute === 'admin_minutes'
                ? 'employee_performance'
                : effectiveRoute
            }
            routes={routes}
            mobileOpen={mobileMenuOpen}
            useDrawerMode={useDrawerMode}
            canSwitchPreviewRole={isSupportSession}
            previewRole={previewRole}
            onSelectPreviewRole={(role) => {
              setPreviewRole(role);
              navigateRoute('dashboard');
              setMobileMenuOpen(false);
            }}
            onCloseMobile={() => setMobileMenuOpen(false)}
            onSelectRoute={(route) => {
              setMobileMenuOpen(false);
              navigateRoute(route);
            }}
            onOpenEmailAccount={() => {
              setMobileMenuOpen(false);
              setEmailAccountError(null);
              setEmailAccountOpen(true);
            }}
            onOpenProfile={() => {
              setMobileMenuOpen(false);
              setProfileModalOpen(true);
            }}
            onSignOut={handleSignOut}
          />

          <div
            className={`flex-1 flex flex-col min-w-0 w-full ${
              liveMedicalAlert
                ? isPreviewMode
                  ? 'pt-[calc(13.5rem+env(safe-area-inset-top))] md:pt-[calc(11.5rem+env(safe-area-inset-top))]'
                  : 'pt-[calc(11rem+env(safe-area-inset-top))] md:pt-[calc(9rem+env(safe-area-inset-top))]'
                : isPreviewMode
                  ? 'pt-[calc(6.5rem+env(safe-area-inset-top))]'
                  : 'pt-[calc(4rem+env(safe-area-inset-top))]'
            }`}
          >
            <TopBar
              lang={state.lang}
              pageTitle={currentPageTitle}
              unreadCount={unreadCount}
              hasEmergencyUnread={hasEmergencyUnread}
              emergencyAlert={liveMedicalAlert}
              linkedEmail={activeUser.email}
              hasActiveGmailSession={hasActiveGmailToken}
              cloudSyncStatus={cloudSyncStatus}
              isSyncingCloud={isSyncingCloud}
              lastSyncedTime={lastSyncedTime}
              previewRoleLabel={
                isPreviewMode && previewRole
                  ? getRoleLabel(state.lang, previewRole)
                  : null
              }
              onExitPreviewRole={() => {
                setPreviewRole(null);
                setActiveRoute('dashboard');
              }}
              qaTestMode={isQaSession ? qaTestMode : null}
              onToggleQaTestMode={() => {
                const nextMode =
                  qaTestMode === 'supervisor' ? 'officer' : 'supervisor';
                setQaTestMode(nextMode);
                pushToast(
                  nextMode === 'officer'
                    ? 'تم التبديل إلى وضع الموظف — يمكنك الآن استعراض المهام المسندة وبدء التنفيذ وإنجازها.'
                    : 'تم التبديل إلى وضع المشرف — يمكنك الآن إنشاء المهام وتعديلها وإسنادها ومراجعتها.',
                  'info'
                );
              }}
              onTriggerCloudSync={() => void handleTriggerCloudSync(true)}
              useDrawerMode={useDrawerMode}
              drawerOpen={mobileMenuOpen}
              onOpenMobileMenu={() => setMobileMenuOpen((prev) => !prev)}
              onOpenNotifications={handleOpenNotifications}
              onOpenEmailAccount={() => {
                setEmailAccountError(null);
                setEmailAccountOpen(true);
              }}
              onViewEmergencyAlert={(mc) => {
                setHighlightedMedicalCaseId(mc.id);
                setActiveRoute('medical_cases');
                setLiveMedicalAlert(null);
              }}
              onDismissEmergencyAlert={() => setLiveMedicalAlert(null)}
              onReplayEmergencySound={() => playMedicalAlertChime('emergency')}
            />

            {attendanceConfirmBanner && (
              <div className="bg-[#4ADE80] border-b-2 border-[#3B443B] px-4 sm:px-6 py-3.5 shadow-sm">
                <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start sm:items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-[#3B443B] text-[#4ADE80] flex items-center justify-center shrink-0 shadow-sm">
                      <CheckCircle2 className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[#1A241A] text-sm sm:text-base font-extrabold leading-tight">
                          {state.lang === 'ar'
                            ? 'تم تسجيل حضورك تلقائياً عند فتح التطبيق بنجاح!'
                            : 'Attendance Recorded Automatically on Login!'}
                        </p>
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#3B443B] text-[#FFFFFF] text-[11px] font-extrabold">
                          <ShieldCheck className="w-3.5 h-3.5 text-[#4ADE80]" />
                          {state.lang === 'ar' ? 'حاضر آلي' : 'Auto Present'}
                        </span>
                      </div>
                      <p className="text-[#1A241A]/90 text-xs sm:text-sm font-bold mt-1 flex flex-wrap items-center gap-2">
                        <span>{getShiftLabel(state.lang, attendanceConfirmBanner.shift)}</span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1 font-mono font-extrabold bg-[#FFFFFF]/80 text-[#3B443B] px-2 py-0.5 rounded-lg">
                          <Clock className="w-3.5 h-3.5" />
                          {state.lang === 'ar'
                            ? `وقت التحضير: ${attendanceConfirmBanner.checkInTime}`
                            : `Check-in: ${attendanceConfirmBanner.checkInTime}`}
                        </span>
                        <span className="text-xs font-mono opacity-80">
                          ({attendanceConfirmBanner.date})
                        </span>
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAttendanceConfirmBanner(null)}
                    aria-label={state.lang === 'ar' ? 'إغلاق الإشعار' : 'Dismiss'}
                    className="self-end sm:self-center inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-[#FFFFFF] text-xs font-extrabold transition cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5 text-[#4ADE80]" />
                    {state.lang === 'ar' ? 'إغلاق' : 'Close'}
                  </button>
                </div>
              </div>
            )}

            {quotaExceeded && !quotaBannerDismissed && (
              <div className="bg-rose-50 border-b border-rose-200 px-4 sm:px-6 py-3">
                <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <p className="text-rose-950 text-xs sm:text-sm font-bold">
                    {state.lang === 'ar'
                      ? 'تم بلوغ الحد اليومي المجاني لعمليات الكتابة في Cloud Firestore (يتجدد تلقائياً منتصف الليل بتوقيت المحيط الهادئ). تم إيقاف إعادة المحاولة التلقائية لحماية التطبيق، ويمكنك الاستمرار في الاستعراض أو ترقية قاعدة البيانات.'
                      : 'Cloud Firestore free daily write quota has been reached (resets automatically at midnight Pacific). Automatic write retries are paused so the app stays responsive; you can keep viewing records or upgrade the database plan.'}
                  </p>
                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={firestoreUpgradeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3.5 py-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-extrabold transition whitespace-nowrap"
                    >
                      {state.lang === 'ar' ? 'ترقية Firestore' : 'Upgrade Firestore'}
                    </a>
                    <button
                      type="button"
                      onClick={() => setQuotaBannerDismissed(true)}
                      className="px-2.5 py-1.5 rounded-xl border border-rose-300 text-rose-900 hover:bg-rose-100 text-xs font-bold transition cursor-pointer"
                    >
                      {state.lang === 'ar' ? 'إخفاء' : 'Dismiss'}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {isSystemAdmin(activeUser) && awaitingManagerReports.length > 0 && (
                <div className="bg-[#EEF2EE] border-b border-[#D8DFD8] px-4 sm:px-6 py-3">
                  <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <p className="text-[#1E251E] text-xs sm:text-sm font-bold">
                      {state.lang === 'ar'
                        ? `إشعار مدير السلامة: يوجد (${awaitingManagerReports.length}) بلاغ طوارئ/احتجاز أو تحقيق مؤكد من المشرف وبانتظار اعتماد وتوقيع المدير النهائي${awaitingManagerReports[0]?.title ? ` — أحدث تقرير: ${awaitingManagerReports[0].title}` : ''}`
                        : `Safety Manager Alert: (${awaitingManagerReports.length}) emergency/entrapment/investigation report(s) awaiting Manager sign-off${awaitingManagerReports[0]?.title ? ` — Latest: ${awaitingManagerReports[0].title}` : ''}`}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setPendingFinalReportsFilter('awaiting_manager');
                        setActiveRoute('final_reports');
                      }}
                      className="px-3.5 py-1.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-xs font-extrabold transition self-start sm:self-auto cursor-pointer whitespace-nowrap"
                    >
                      {t(state.lang, 'openFinalReports')}
                    </button>
                  </div>
                </div>
              )}

            {hasSupervisorRole(activeUser) &&
              !isSystemAdmin(activeUser) &&
              pendingSupervisorItemsCount > 0 && (
                <div className="bg-[#EEF2EE] border-b border-[#D8DFD8] px-4 sm:px-6 py-3">
                  <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <p className="text-[#1E251E] text-xs sm:text-sm font-bold">
                      {state.lang === 'ar'
                        ? `إشعار مشرف السلامة: يوجد (${pendingSupervisorItemsCount}) بلاغ/تقرير أو مهمة منجزة مرسلة من الموظفين بانتظار اطلاعك واعتمادك.`
                        : `Supervisor Alert: (${pendingSupervisorItemsCount}) officer report(s)/task(s) awaiting your review and confirmation.`}
                    </p>
                    <div className="flex flex-wrap gap-2 self-start sm:self-auto">
                      <button
                        type="button"
                        onClick={() => setActiveRoute('supervisor_review')}
                        className="px-3.5 py-1.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-xs font-extrabold transition cursor-pointer whitespace-nowrap"
                      >
                        {state.lang === 'ar' ? 'اعتماد التقارير' : 'Review Queue'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveRoute('tasks')}
                        className="px-3.5 py-1.5 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-bold transition cursor-pointer whitespace-nowrap"
                      >
                        {state.lang === 'ar' ? 'إرسال مهمة لموظف' : 'Assign Task'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

            {activeUser.role === 'officer' &&
              (officerOpenTasksCount > 0 || officerReturnedReportsCount > 0) && (
                <div className="bg-[#EEF2EE] border-b border-[#D8DFD8] px-4 sm:px-6 py-3">
                  <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <p className="text-[#1E251E] text-xs sm:text-sm font-bold">
                      {state.lang === 'ar'
                        ? `تنبيه موظف السلامة: لديك (${officerOpenTasksCount}) مهمة ميدانية مفتوحة و (${officerReturnedReportsCount}) تقرير معاد من المشرف للتعديل.`
                        : `Officer Alert: You have (${officerOpenTasksCount}) open field task(s) and (${officerReturnedReportsCount}) returned report(s).`}
                    </p>
                    <div className="flex flex-wrap gap-2 self-start sm:self-auto">
                      {officerOpenTasksCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveRoute('tasks')}
                          className="px-3.5 py-1.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-xs font-extrabold transition cursor-pointer whitespace-nowrap"
                        >
                          {state.lang === 'ar' ? 'فتح المهام' : 'Open Tasks'}
                        </button>
                      )}
                      {officerReturnedReportsCount > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveRoute('reports_archive')}
                          className="px-3.5 py-1.5 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold transition cursor-pointer whitespace-nowrap"
                        >
                          {state.lang === 'ar' ? 'مراجعة التقارير المعادة' : 'Fix Returned'}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

            <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
              <Suspense fallback={viewFallback}>
              {effectiveRoute === 'dashboard' && (
                <DashboardView
                  lang={state.lang}
                  user={activeUser}
                  users={isIsolatedEmployee ? [activeUser] : operationalUsers}
                  floors={state.floors}
                  reports={visibleReportsForUser}
                  tasks={visibleTasksForUser}
                  medicalCases={visibleMedicalCasesForUser}
                  dailyReports={
                    isIsolatedEmployee ? [] : state.supervisorDailyReports || []
                  }
                  shiftAttendances={state.shiftAttendances || []}
                  adminMinutes={visibleAdminMinutesForUser}
                  performanceAlerts={visiblePerformanceAlertsForUser}
                  openActiveWorks={openActiveWorks}
                  onNavigate={(route) => setActiveRoute(route)}
                  onOpenFilteredTasks={(filter) => {
                    setPendingTasksFilter(filter);
                    setActiveRoute('tasks');
                  }}
                  onOpenFinalReports={(filter) => {
                    setPendingFinalReportsFilter(filter);
                    setActiveRoute('final_reports');
                  }}
                  onOpenAdminMinutes={() => {
                    setAdminMinutePreselect(null);
                    setAdminMinutesResetNonce((n) => n + 1);
                    setActiveRoute('admin_minutes');
                  }}
                  onOpenCriticalReports={() => {
                    setPendingArchiveStatusFilter(null);
                    setPendingArchiveCriticalOpenOnly(true);
                    setActiveRoute('reports_archive');
                  }}
                  onAssignFloorTask={(fl, zoneLabel) => {
                    setPrefilledDirective({
                      floor: fl,
                      area: zoneLabel || undefined,
                      title:
                        state.lang === 'ar'
                          ? `توجيه جولة تفتيش — الطابق ${fl}${zoneLabel ? ` (${zoneLabel})` : ''}`
                          : `Inspection Round Directive — Floor ${fl}`,
                    });
                    setActiveRoute('tasks');
                  }}
                  onInspectReport={(id) => setInspectedReportId(id)}
                  onPrintReport={handlePrintReport}
                />
              )}

              {effectiveRoute === 'kpi' &&
                canAccessRouteForUser('kpi', activeUser) && (
                <KpiView
                  lang={state.lang}
                  reports={visibleReportsForUser}
                  tasks={state.tasks}
                  medicalCases={state.medicalCases || []}
                  supervisorDailyReports={state.supervisorDailyReports || []}
                  shiftAttendances={state.shiftAttendances || []}
                  floors={state.floors}
                  users={operationalUsers}
                  onPrintKpi={handlePrintKpi}
                  onShareKpi={(summary) => setSharingKpi(summary)}
                  onEmailKpi={handleOpenEmailForKpi}
                  onToast={pushToast}
                />
              )}

              {effectiveRoute === 'medical_cases' && (
                <MedicalCasesView
                  lang={state.lang}
                  currentUser={activeUser}
                  floors={state.floors}
                  medicalCases={visibleMedicalCasesForUser}
                  onCreateMedicalCase={handleCreateMedicalCase}
                  onSignMedicalCase={handleSignMedicalCase}
                  onPrintMedicalCase={handlePrintMedicalCase}
                  onPreviewPhoto={(src) => setLightboxPhoto(src)}
                  onToast={pushToast}
                  canManageRecords={canManageAllRecords}
                  onAdminEditMedicalCase={(mc) =>
                    openAdminEdit({ kind: 'medical_case', record: mc })
                  }
                  onAdminDeleteMedicalCase={(mc) =>
                    openAdminDelete({ kind: 'medical_case', record: mc })
                  }
                  highlightedCaseId={highlightedMedicalCaseId}
                  onConsumeHighlightedCase={() =>
                    setHighlightedMedicalCaseId(null)
                  }
                  medicalCaseTypesConfig={
                    dropdownOptionsConfig.medicalCaseTypesConfig
                  }
                />
              )}

              {effectiveRoute === 'incident_investigation' &&
                canAccessIncidentInvestigation(activeUser) && (
                  <IncidentInvestigationView
                    lang={state.lang}
                    currentUser={activeUser}
                    reports={state.reports}
                    medicalCases={state.medicalCases || []}
                    floors={state.floors}
                    facilityAreaOptions={dropdownOptionsConfig.facilityAreaTypes}
                    responsibleDepartmentOptions={
                      dropdownOptionsConfig.responsibleDepartments
                    }
                    onSubmitInvestigation={handleSubmitIncidentInvestigation}
                    onManagerApproveReport={handleManagerApproveReport}
                    onPrintReport={handlePrintReport}
                    onPreviewPhoto={(src) => setLightboxPhoto(src)}
                    initialEditReportId={pendingEditInvestigationId}
                    onConsumedInitialEditReport={() =>
                      setPendingEditInvestigationId(null)
                    }
                  />
                )}

              {effectiveRoute === 'risk_assessment' && (
                <RiskAssessmentView
                  lang={state.lang}
                  currentUser={activeUser}
                  users={isIsolatedEmployee ? [activeUser] : operationalUsers}
                  floors={state.floors}
                  departmentOptions={
                    dropdownOptionsConfig.responsibleDepartments
                  }
                  prefilledTask={pendingRiskAssessmentTask}
                  onClearPrefilledTask={() => setPendingRiskAssessmentTask(null)}
                  initialOpenAssessmentId={pendingOpenRiskAssessmentId}
                  onClearInitialOpenAssessmentId={() =>
                    setPendingOpenRiskAssessmentId(null)
                  }
                  onAssessmentSaved={async (savedRecord: RiskAssessmentRecord) => {
                    if (!savedRecord.linkedTaskId) return;
                    const linkedTask = stateRef.current.tasks.find(
                      (tk) => tk.id === savedRecord.linkedTaskId
                    );
                    if (
                      !linkedTask ||
                      linkedTask.status === 'approved' ||
                      linkedTask.status === 'cancelled' ||
                      isRecordLockedAfterApproval(linkedTask)
                    ) {
                      return;
                    }
                    const autoNote = `تم تنفيذ وحفظ تقييم المخاطر (${savedRecord.id}) بنجاح — النشاط: ${savedRecord.activityDescription}.`;
                    await handleCompleteTask(
                      linkedTask.id,
                      autoNote,
                      [],
                      undefined,
                      { linkedAssessmentId: savedRecord.id }
                    );
                  }}
                  onDispatchTask={handleCreateTask}
                  onToast={pushToast}
                />
              )}

              {effectiveRoute === 'active_works' && (
                <ActiveWorksView
                  lang={state.lang}
                  currentUser={activeUser}
                  initialOpenWorks={openActiveWorks}
                  onSyncOpenWorks={setOpenActiveWorks}
                  onToast={pushToast}
                />
              )}

              {effectiveRoute === 'inspections' && (
                <InspectionsView
                  lang={state.lang}
                  currentUser={activeUser}
                  floors={state.floors}
                  hotelAreas={state.hotelAreas}
                  inspectionTemplatesConfig={inspectionTemplatesConfig}
                  canManageHotelAreas={canManageHotelAreas(activeUser)}
                  onOpenManageHotelAreas={() => setHotelAreasModalOpen(true)}
                  inspections={visibleInspectionsForView}
                  preselectedFloor={preselectedFloor}
                  issuerName={
                    getLocalizedUserName(activeUser, 'ar') || activeUser.name
                  }
                  issuerRoleAr={
                    isSupportAccount(activeUser)
                      ? 'الدعم الفني'
                      : getRoleLabel('ar', activeUser.role)
                  }
                  onSubmitInspection={handleSubmitInspection}
                  onInspectReport={(id) => setInspectedReportId(id)}
                  onShareWhatsApp={handleOpenWhatsAppShare}
                  onViewAutomatedDispatch={(r) => setDispatchedReport(r)}
                  onPreviewPhoto={(src) => setLightboxPhoto(src)}
                  canBatchApprove={canStampOfficialManagerApproval}
                  onBatchApproveReports={handleBatchManagerApprove}
                  canManageRecords={canManageAllRecords}
                  onAdminEditReport={(r) =>
                    openAdminEdit({ kind: 'report', record: r })
                  }
                  onAdminDeleteReport={(r) =>
                    openAdminDelete({ kind: 'report', record: r })
                  }
                />
              )}

              {effectiveRoute === 'tasks' && (
                <TasksView
                  lang={state.lang}
                  user={activeUser}
                  users={isIsolatedEmployee ? [activeUser] : operationalUsers}
                  floors={state.floors}
                  hotelAreas={state.hotelAreas}
                  canManageHotelAreas={canManageHotelAreas(activeUser)}
                  onOpenManageHotelAreas={() => setHotelAreasModalOpen(true)}
                  tasks={visibleTasksForUser}
                  reports={visibleReportsForUser}
                  shiftAttendances={
                    isIsolatedEmployee ? [] : state.shiftAttendances || []
                  }
                  autoTaskConfig={autoTaskConfig}
                  onSaveAutoTaskConfig={handleSaveAutoTaskConfig}
                  onAutoDistributeTasks={handleAutoDistributeShiftTasks}
                  onSequentialFloorDistribute={handleSequentialFloorDistribute}
                  prefilledDirective={prefilledDirective}
                  onClearPrefilledDirective={() => setPrefilledDirective(null)}
                  initialStatusFilter={pendingTasksFilter}
                  onConsumeInitialStatusFilter={() => setPendingTasksFilter(null)}
                  onCreateTask={handleCreateTask}
                  onUpdateTask={handleUpdateTask}
                  onStartTask={handleStartTask}
                  onCompleteTask={handleCompleteTask}
                  onApproveTask={handleConfirmTask}
                  onReturnTask={handleReturnTask}
                  onOpenRiskAssessmentForTask={(task) => {
                    if (
                      activeUser &&
                      !task.startedByIds?.includes(activeUser.id) &&
                      task.status === 'open'
                    ) {
                      void handleStartTask(task.id);
                    }
                    setPendingRiskAssessmentTask(task);
                    navigateRoute('risk_assessment');
                  }}
                  onOpenLinkedRiskAssessment={(assessmentId) => {
                    setPendingOpenRiskAssessmentId(assessmentId);
                    navigateRoute('risk_assessment');
                  }}
                  onQuickVacantRoomCheck={handleQuickVacantRoomCheck}
                  onResetRoomCheck={
                    isSystemAdmin(activeUser) || hasSupervisorRole(activeUser)
                      ? handleResetFloorRoomMapCheck
                      : undefined
                  }
                  onPreviewPhoto={(src) => setLightboxPhoto(src)}
                  onToast={pushToast}
                  canManageRecords={canManageAllRecords}
                  onAdminEditTask={(tk) =>
                    openAdminEdit({ kind: 'task', record: tk })
                  }
                  onAdminDeleteTask={(tk) =>
                    openAdminDelete({ kind: 'task', record: tk })
                  }
                />
              )}

              {effectiveRoute === 'reports' && (
                <FieldReportsView
                  lang={state.lang}
                  user={activeUser}
                  users={operationalUsers}
                  floors={state.floors}
                  reports={visibleReportsForUser}
                  hotelAreas={state.hotelAreas}
                  reportBuilderConfig={reportBuilderConfig}
                  onSubmitReport={handleSubmitReport}
                  onDispatchFirstAidTasks={handleDispatchFirstAidTasks}
                  onPrintReport={handlePrintReport}
                  onNavigateToArchive={() => setActiveRoute('reports_archive')}
                />
              )}

              {effectiveRoute === 'elevator_reports' && (
                <ElevatorAndEntrapmentReport
                  reports={visibleReportsForUser}
                  onSubmitReport={handleSubmitReport}
                  onNavigateToArchive={() => setActiveRoute('reports_archive')}
                />
              )}

              {effectiveRoute === 'reports_archive' && (
                <ReportsArchiveView
                  lang={state.lang}
                  user={activeUser}
                  reports={archiveReportsForView}
                  onResubmitReport={handleResubmitReport}
                  onCloseMaintenanceReport={handleCloseMaintenanceReport}
                  onInspectReport={(id) => setInspectedReportId(id)}
                  onPrintReport={handlePrintReport}
                  onShareWhatsApp={handleOpenWhatsAppShare}
                  onViewAutomatedDispatch={(r) => setDispatchedReport(r)}
                  onNavigateToSubmitFieldReport={() => setActiveRoute('reports')}
                  onNavigateToAdminMinutes={() => {
                    setAdminMinutePreselect(null);
                    setAdminMinutesResetNonce((n) => n + 1);
                    setActiveRoute('admin_minutes');
                  }}
                  onRequestVoidReport={handleRequestVoidReport}
                  onAdminEditReport={(r) =>
                    openAdminEdit({ kind: 'report', record: r })
                  }
                  onAdminDeleteReport={(r) =>
                    openAdminDelete({ kind: 'report', record: r })
                  }
                  initialStatusFilter={pendingArchiveStatusFilter}
                  onConsumeInitialStatusFilter={() =>
                    setPendingArchiveStatusFilter(null)
                  }
                  initialCriticalOpenOnly={pendingArchiveCriticalOpenOnly}
                  onConsumeInitialCriticalOpenOnly={() =>
                    setPendingArchiveCriticalOpenOnly(false)
                  }
                />
              )}

              {(effectiveRoute === 'employee_performance' ||
                effectiveRoute === 'admin_minutes') && (() => {
                const canAccessPerformanceTab = canAccessRouteForUser(
                  'employee_performance',
                  activeUser
                );
                const pendingManagerMinutesCount = (
                  state.adminMinutes || []
                ).filter(
                  (m) =>
                    m.status !== 'cancelled' &&
                    m.approvalStage === 'pending_manager'
                ).length;
                const showingPerformanceTab =
                  canAccessPerformanceTab &&
                  effectiveRoute === 'employee_performance';

                return (
                  <div className="space-y-4">
                    {canAccessPerformanceTab && (
                      <div className="bg-white rounded-2xl border border-[#D8DFD8] p-1.5 shadow-xs flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => navigateRoute('employee_performance')}
                          className={`flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer ${
                            showingPerformanceTab
                              ? 'bg-[#3B443B] text-[#4ADE80] shadow-xs'
                              : 'bg-transparent text-[#3B443B] hover:bg-[#F4F6F4]'
                          }`}
                        >
                          <Award className="w-4 h-4 shrink-0" />
                          <span>
                            {state.lang === 'ar'
                              ? 'تقييم الأداء والتنبيهات'
                              : 'Performance & Alerts'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAdminMinutePreselect(null);
                            setAdminMinutesResetNonce((n) => n + 1);
                            navigateRoute('admin_minutes');
                          }}
                          className={`flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-black transition cursor-pointer ${
                            !showingPerformanceTab
                              ? 'bg-[#3B443B] text-[#4ADE80] shadow-xs'
                              : 'bg-transparent text-[#3B443B] hover:bg-[#F4F6F4]'
                          }`}
                        >
                          <FileWarning className="w-4 h-4 shrink-0" />
                          <span>
                            {state.lang === 'ar'
                              ? 'المحاضر الإدارية'
                              : 'Admin Minutes'}
                          </span>
                          {pendingManagerMinutesCount > 0 && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-mono-tabular font-black ${
                                !showingPerformanceTab
                                  ? 'bg-[#4ADE80] text-[#1B241D]'
                                  : 'bg-[#FEE2E2] text-[#991B1B]'
                              }`}
                            >
                              {pendingManagerMinutesCount}
                            </span>
                          )}
                        </button>
                      </div>
                    )}

                    {showingPerformanceTab ? (
                      <EmployeePerformanceView
                        lang={state.lang}
                        currentUser={activeUser}
                        users={operationalUsers}
                        reports={state.reports}
                        tasks={state.tasks}
                        shiftAttendances={state.shiftAttendances || []}
                        shiftHandovers={state.shiftHandovers || []}
                        supervisorDailyReports={
                          state.supervisorDailyReports || []
                        }
                        performanceAlerts={state.performanceAlerts || []}
                        adminMinutes={state.adminMinutes || []}
                        onOpenIssueAlertModal={(opts) =>
                          setPerformanceAlertModalState({
                            open: true,
                            targetUserId: opts?.targetUserId,
                            evaluationMonth: opts?.evaluationMonth,
                            autoCandidate: opts?.autoCandidate || null,
                          })
                        }
                        onAcknowledgeAlert={handleAcknowledgePerformanceAlert}
                        onDeleteAlert={handleDeletePerformanceAlert}
                        onPrintEvaluation={handlePrintEmployeeEvaluation}
                        onDraftAdminMinute={(targetUser) => {
                          setAdminMinutePreselect({
                            employeeId: targetUser.id,
                            nonce: Date.now(),
                          });
                          navigateRoute('admin_minutes');
                        }}
                      />
                    ) : (
                      <AdminMinutesView
                        lang={state.lang}
                        currentUser={activeUser}
                        users={isIsolatedEmployee ? [activeUser] : state.users}
                        adminMinutes={visibleAdminMinutesForUser}
                        onCreateMinute={handleCreateAdminMinute}
                        onEmployeeAcknowledge={
                          handleEmployeeAcknowledgeAdminMinute
                        }
                        onSupervisorApprove={handleSupervisorApproveAdminMinute}
                        onManagerApprove={handleManagerApproveAdminMinute}
                        onRequestVoidMinute={handleRequestVoidAdminMinute}
                        preselectedEmployeeId={
                          adminMinutePreselect?.employeeId ?? null
                        }
                        preselectNonce={adminMinutePreselect?.nonce ?? 0}
                        resetToActiveTabNonce={adminMinutesResetNonce}
                      />
                    )}
                  </div>
                );
              })()}

              {effectiveRoute === 'shift_attendance' &&
                canAccessRouteForUser('shift_attendance', activeUser) && (
                <ShiftAttendanceView
                  lang={state.lang}
                  currentUser={activeUser}
                  users={operationalUsers}
                  shiftAttendances={state.shiftAttendances || []}
                  onSubmitShiftAttendance={handleSubmitShiftAttendance}
                  onDeleteOfficerFromRoster={handleDeleteOfficerFromShiftRoster}
                  onTransferOfficerShift={handleTransferOfficerShift}
                  onApproveAndLockAttendance={handleApproveAndLockShiftAttendance}
                  onUnlockAttendance={handleUnlockShiftAttendance}
                  onToast={pushToast}
                  canManageRecords={canManageAllRecords}
                  onAdminEditAttendance={(rec) =>
                    openAdminEdit({ kind: 'shift_attendance', record: rec })
                  }
                  onAdminDeleteAttendance={(rec) =>
                    openAdminDelete({ kind: 'shift_attendance', record: rec })
                  }
                  onPrintAttendance={handlePrintShiftAttendance}
                  activeWorksCount={openActiveWorks.length}
                />
              )}

              {effectiveRoute === 'shift_handover' && (
                <ShiftHandoverView
                  lang={state.lang}
                  currentUser={activeUser}
                  users={operationalUsers}
                  handovers={state.shiftHandovers || []}
                  shiftAttendances={state.shiftAttendances || []}
                  medicalCases={state.medicalCases || []}
                  reports={state.reports}
                  tasks={state.tasks}
                  openActiveWorks={openActiveWorks}
                  onOpenActiveWorks={() => navigateRoute('active_works')}
                  onCreateHandover={handleCreateShiftHandover}
                  onConfirmHandover={handleConfirmShiftHandover}
                  onPrintHandover={handlePrintShiftHandover}
                  onToast={pushToast}
                  canManageRecords={canManageAllRecords}
                  onAdminEditHandover={(rec) =>
                    openAdminEdit({ kind: 'shift_handover', record: rec })
                  }
                  onAdminDeleteHandover={(rec) =>
                    openAdminDelete({ kind: 'shift_handover', record: rec })
                  }
                />
              )}

              {effectiveRoute === 'supervisor_daily_report' &&
                canAccessRouteForUser('supervisor_daily_report', activeUser) && (
                <DailyReportsView
                  lang={state.lang}
                  currentUser={activeUser}
                  reports={state.supervisorDailyReports || []}
                  fieldReports={state.reports}
                  shiftAttendances={state.shiftAttendances || []}
                  inspectionAxes={effectiveDailyInspectionAxes}
                  onManageAxes={
                    canManageDailyAxes(activeUser)
                      ? () => setDailyAxesModalOpen(true)
                      : undefined
                  }
                  isDailyAutoCompileReady={isDailyAutoCompileReady}
                  onEnsureDailyReportForDate={ensureDailyReportForDate}
                  onSubmitReport={handleSubmitSupervisorDailyReport}
                  onSupervisorConfirmDailyReport={handleSupervisorConfirmDailyReport}
                  onSupervisorReturnDailyReport={handleSupervisorReturnDailyReport}
                  onApproveDailyReport={handleApproveDailyReport}
                  onUnlockDailyReport={handleUnlockDailyReport}
                  onPrintDailyReport={handlePrintDailyReport}
                  onPreviewPhoto={(src) => setLightboxPhoto(src)}
                  onToast={pushToast}
                  canManageRecords={canManageAllRecords}
                  onAdminEditDailyReport={(dr) =>
                    openAdminEdit({ kind: 'daily_report', record: dr })
                  }
                  onAdminDeleteDailyReport={(dr) =>
                    openAdminDelete({ kind: 'daily_report', record: dr })
                  }
                />
              )}

              {effectiveRoute === 'supervisor_review' &&
                canAccessRouteForUser('supervisor_review', activeUser) && (
                <SupervisorReviewView
                  lang={state.lang}
                  currentUser={activeUser}
                  users={state.users}
                  reports={state.reports}
                  tasks={state.tasks}
                  dailyReports={state.supervisorDailyReports || []}
                  inspectionAxes={effectiveDailyInspectionAxes}
                  onConfirmReport={handleConfirmReport}
                  onReturnReport={handleReturnReport}
                  onConfirmTask={handleConfirmTask}
                  onReturnTask={handleReturnTask}
                  onConfirmDailyReport={handleSupervisorConfirmDailyReport}
                  onReturnDailyReport={handleSupervisorReturnDailyReport}
                  onPrintDailyReport={handlePrintDailyReport}
                  onPreviewPhoto={(src) => setLightboxPhoto(src)}
                  canManageRecords={canManageAllRecords}
                  onAdminEditReport={(r) =>
                    openAdminEdit({ kind: 'report', record: r })
                  }
                  onAdminDeleteReport={(r) =>
                    openAdminDelete({ kind: 'report', record: r })
                  }
                  onAdminEditTask={(tk) =>
                    openAdminEdit({ kind: 'task', record: tk })
                  }
                  onAdminDeleteTask={(tk) =>
                    openAdminDelete({ kind: 'task', record: tk })
                  }
                  onAdminEditDailyReport={(dr) =>
                    openAdminEdit({ kind: 'daily_report', record: dr })
                  }
                  onAdminDeleteDailyReport={(dr) =>
                    openAdminDelete({ kind: 'daily_report', record: dr })
                  }
                />
              )}

              {effectiveRoute === 'final_reports' &&
                canAccessRouteForUser('final_reports', activeUser) && (
                <FinalReportsView
                  lang={state.lang}
                  userRole={activeUser.role}
                  currentUser={activeUser}
                  reports={state.reports}
                  tasks={state.tasks}
                  dailyReports={state.supervisorDailyReports || []}
                  inspectionAxes={effectiveDailyInspectionAxes}
                  initialApprovalFilter={pendingFinalReportsFilter}
                  onConsumeInitialApprovalFilter={() =>
                    setPendingFinalReportsFilter(null)
                  }
                  onInspectReport={(id) => setInspectedReportId(id)}
                  onPrintReport={handlePrintReport}
                  onSaveReportFile={handleSaveReportFile}
                  onShareWhatsApp={handleOpenWhatsAppShare}
                  onManagerApproveReport={handleManagerApproveReport}
                  onManagerReturnToSupervisor={handleManagerReturnToSupervisor}
                  onManagerApproveTask={handleConfirmTask}
                  onManagerReturnTask={handleReturnTask}
                  onManagerApproveDailyReport={handleApproveDailyReport}
                  onManagerReturnDailyReport={handleSupervisorReturnDailyReport}
                  onUnlockReport={handleUnlockReport}
                  onUnlockDailyReport={handleUnlockDailyReport}
                  onRecompileDailyReport={(dr) => handleRecompileDailyReport(dr)}
                  onPrintDailyReport={handlePrintDailyReport}
                  onPreviewPhoto={(src) => setLightboxPhoto(src)}
                  canBatchApprove={canStampOfficialManagerApproval}
                  onBatchApproveReports={handleBatchManagerApprove}
                  canManageRecords={canManageAllRecords}
                  onAdminEditReport={(r) =>
                    openAdminEdit({ kind: 'report', record: r })
                  }
                  onAdminDeleteReport={(r) =>
                    openAdminDelete({ kind: 'report', record: r })
                  }
                  onAdminEditDailyReport={(dr) =>
                    openAdminEdit({ kind: 'daily_report', record: dr })
                  }
                  onAdminDeleteDailyReport={(dr) =>
                    openAdminDelete({ kind: 'daily_report', record: dr })
                  }
                  canAccessMonthlyArchive={canAccessMonthlyArchive}
                  medicalCases={state.medicalCases || []}
                  shiftAttendances={state.shiftAttendances || []}
                  shiftHandovers={state.shiftHandovers || []}
                  adminMinutes={state.adminMinutes || []}
                  performanceAlerts={state.performanceAlerts || []}
                  users={state.users}
                  onExecuteMonthlySafePurge={handleExecuteMonthlySafePurge}
                />
              )}

              {effectiveRoute === 'oversight' &&
                canAccessRouteForUser('oversight', activeUser) && (
                <OversightView
                  lang={state.lang}
                  currentUser={activeUser}
                  reports={state.reports}
                  onInspectReport={(id) => setInspectedReportId(id)}
                  onPrintReport={handlePrintReport}
                  onSaveReportFile={handleSaveReportFile}
                  onShareWhatsApp={handleOpenWhatsAppShare}
                  onPreviewPhoto={(src) => setLightboxPhoto(src)}
                  onManagerApproveReport={handleManagerApproveReport}
                  canBatchApprove={canStampOfficialManagerApproval}
                  onBatchApproveReports={handleBatchManagerApprove}
                  onIssueDirectiveFromReport={(rpt) => {
                    setPrefilledDirective({
                      floor: rpt.floor,
                      area: rpt.area,
                      priority: rpt.severity,
                      title:
                        state.lang === 'ar'
                          ? `متابعة: ${rpt.title}`
                          : `Follow-up: ${rpt.title}`,
                      instructions: rpt.notes.slice(0, 140),
                    });
                    setActiveRoute('tasks');
                  }}
                  canManageRecords={canManageAllRecords}
                  onAdminEditReport={(r) =>
                    openAdminEdit({ kind: 'report', record: r })
                  }
                  onAdminDeleteReport={(r) =>
                    openAdminDelete({ kind: 'report', record: r })
                  }
                />
              )}

              {effectiveRoute === 'floors' &&
                canAccessRouteForUser('floors', activeUser) && (
                <FloorsDirectoryView
                  lang={state.lang}
                  userRole={activeUser.role}
                  currentUser={activeUser}
                  users={operationalUsers}
                  floors={state.floors}
                  reports={visibleReportsForUser}
                  tasks={state.tasks}
                  onStartInspectionOnFloor={(fl) => {
                    setPreselectedFloor(fl);
                    setActiveRoute('inspections');
                  }}
                  onAssignDirectiveOnFloor={(fl) => {
                    setPrefilledDirective({
                      floor: fl,
                      title:
                        state.lang === 'ar'
                          ? `توجيه فحص ومتابعة — الطابق ${fl}`
                          : `Inspection Directive — Floor ${fl}`,
                    });
                    setActiveRoute('tasks');
                  }}
                  onInspectReport={(id) => setInspectedReportId(id)}
                  onCreateTask={handleCreateTask}
                  onToast={pushToast}
                />
              )}

              {effectiveRoute === 'users' &&
                canAccessRouteForUser('users', activeUser) && (
                <UsersManagementView
                  lang={state.lang}
                  currentUser={activeUser}
                  users={visibleUsers}
                  onCreateUser={handleCreateUser}
                  onUpdateUser={handleUpdateUser}
                  onResetUserPassword={handleResetUserPassword}
                  onSendRecoveryEmail={handleSendRecoveryEmail}
                  onDeleteUser={handleDeleteUser}
                  onExportBackup={handleExportBackup}
                  onImportBackup={handleImportBackup}
                  cloudSyncStatus={cloudSyncStatus}
                  isSyncingCloud={isSyncingCloud}
                  onTriggerCloudSync={() => void handleTriggerCloudSync(true)}
                  onFactoryResetAllData={handleFactoryResetAllData}
                  dropdownOptionsConfig={dropdownOptionsConfig}
                  onSaveDropdownOptionsConfig={
                    isSupportAccount(activeUser)
                      ? async (nextConfig) => {
                          const sanitized =
                            sanitizeDropdownOptionsConfig(nextConfig);
                          saveCachedDropdownOptionsConfig(sanitized);
                          setDropdownOptionsConfig(sanitized);
                          const res = await saveDropdownOptionsConfigToFirestore(
                            sanitized,
                            activeUser.id
                          );
                          if (!res.ok) {
                            const errMsg =
                              res.error ||
                              'تعذر حفظ تعديلات القوائم المنسدلة في السحابة، تم حفظها محلياً.';
                            pushToast(errMsg, 'danger');
                            return errMsg;
                          }
                          pushToast(
                            'تم حفظ خيارات القوائم المنسدلة بنجاح في السحابة.',
                            'success'
                          );
                          return null;
                        }
                      : undefined
                  }
                />
              )}
              </Suspense>
            </main>
          </div>
        </div>
      )}

      <Suspense fallback={null}>
      {inspectedReport && (
        <ReportDetailModal
          lang={state.lang}
          report={inspectedReport}
          canUnlock={canUnlockApprovedRecord(activeUser)}
          onUnlockReport={handleUnlockReport}
          canEditReturnedInvestigation={
            Boolean(inspectedReport.investigationData) &&
            isIncidentInvestigationReturned(inspectedReport) &&
            canAccessIncidentInvestigation(activeUser) &&
            (isExclusiveSafetyManager(activeUser) ||
              isSystemAdmin(activeUser) ||
              activeUser?.role === 'deputy_manager' ||
              matchesEmployeeIdentifier(
                [
                  inspectedReport.createdById,
                  inspectedReport.createdByLoginId,
                  inspectedReport.reviewedById,
                  inspectedReport.reviewedByLoginId,
                ],
                activeUser
              ) ||
              (!inspectedReport.createdById &&
                !inspectedReport.createdByLoginId))
          }
          onEditReturnedInvestigation={(rep) => {
            setInspectedReportId(null);
            setPendingEditInvestigationId(rep.id);
            setActiveRoute('incident_investigation');
          }}
          onClose={() => setInspectedReportId(null)}
          onPrint={handlePrintReport}
          onSaveReportFile={handleSaveReportFile}
          onShareWhatsApp={handleOpenWhatsAppShare}
          onEmailReport={handleOpenEmailForReport}
          onPreviewPhoto={(src) => setLightboxPhoto(src)}
        />
      )}

      {dispatchedReport && (
        <AutomatedDispatchModal
          lang={state.lang}
          report={dispatchedReport}
          onClose={() => setDispatchedReport(null)}
          onEmailReport={handleOpenEmailForReport}
        />
      )}

      {whatsappReport && (
        <WhatsAppShareModal
          lang={state.lang}
          report={whatsappReport}
          onClose={() => setWhatsappReport(null)}
          onToast={pushToast}
        />
      )}

      {sharingKpi && (
        <KpiShareModal
          lang={state.lang}
          summary={sharingKpi}
          onClose={() => setSharingKpi(null)}
          onToast={pushToast}
        />
      )}

      {notificationsOpen && (
      <NotificationsModal
        open={notificationsOpen}
        lang={state.lang}
        notifications={(() => {
          const deletedIds = getDeletedNotificationIds();
          return userNotifications.filter((n) => !deletedIds.has(n.id));
        })()}
        performanceAlerts={state.performanceAlerts || []}
        shiftAttendances={state.shiftAttendances || []}
        currentUser={activeUser}
        totalNotificationsCount={state.notifications.length}
        unreadCount={unreadCount}
        isClearingNotifications={isClearingNotifications}
        deletingNotificationId={deletingNotificationId}
        onAcknowledgeAlert={handleAcknowledgePerformanceAlert}
        onMarkAllRead={() => void handleMarkAllNotificationsRead()}
        onDeleteNotification={(id) => void handleDeleteNotification(id)}
        onClearAllNotifications={() => void handleClearAllNotifications()}
        onClose={handleCloseNotifications}
        onNavigateRoute={(route, notif) => {
          const ensureTargetLoaded = (targetId?: string) => {
            if (!targetId) return;
            const upperId = targetId.trim().toUpperCase();
            if (upperId.startsWith('TSK-')) {
              const hasTask = stateRef.current.tasks.some(
                (tk) => tk.id === targetId
              );
              if (hasTask) return;
              void fetchSingleTaskFromFirestore(targetId).then((fetchedTask) => {
                if (!fetchedTask) return;
                updateLocalState((prev) =>
                  prev.tasks.some((tk) => tk.id === fetchedTask.id)
                    ? prev
                    : { ...prev, tasks: [fetchedTask, ...prev.tasks] }
                );
              });
              return;
            }
            const hasRep = stateRef.current.reports.some(
              (r) => r.id === targetId
            );
            const hasDaily = (
              stateRef.current.supervisorDailyReports || []
            ).some((dr) => dr.id === targetId || dr.reportNumber === targetId);
            if (hasRep || hasDaily) return;
            void fetchSingleReportOrDailyFromFirestore(targetId).then(
              (fetched) => {
                if (!fetched) return;
                if (fetched.kind === 'report') {
                  updateLocalState((prev) =>
                    prev.reports.some((r) => r.id === fetched.report.id)
                      ? prev
                      : { ...prev, reports: [fetched.report, ...prev.reports] }
                  );
                } else {
                  updateLocalState((prev) =>
                    (prev.supervisorDailyReports || []).some(
                      (dr) => dr.id === fetched.dailyReport.id
                    )
                      ? prev
                      : {
                          ...prev,
                          supervisorDailyReports: [
                            fetched.dailyReport,
                            ...(prev.supervisorDailyReports || []),
                          ],
                        }
                  );
                }
              }
            );
          };

          const targetId = notif?.reportId;
          const upperTargetId = (targetId || '').trim().toUpperCase();
          if (targetId) {
            ensureTargetLoaded(targetId);
          }

          if (activeUser && !canAccessRouteForUser(route, activeUser)) {
            if (upperTargetId.startsWith('TSK-')) {
              navigateRoute('tasks');
              return;
            }
            if (
              upperTargetId.startsWith('ADM-') ||
              upperTargetId.startsWith('MIN-')
            ) {
              navigateRoute('admin_minutes');
              return;
            }
            if (upperTargetId.startsWith('INSP-')) {
              navigateRoute('inspections');
              if (targetId) setInspectedReportId(targetId);
              return;
            }
            navigateRoute('reports_archive');
            if (targetId) setInspectedReportId(targetId);
            return;
          }

          if (
            activeUser &&
            isSystemAdmin(activeUser) &&
            route === 'supervisor_review'
          ) {
            if (targetId) {
              if (upperTargetId.startsWith('TSK-')) {
                navigateRoute('tasks');
                return;
              }
              const matchedDaily = (
                stateRef.current.supervisorDailyReports || []
              ).find(
                (dr) => dr.id === targetId || dr.reportNumber === targetId
              );
              if (matchedDaily) {
                navigateRoute('supervisor_daily_report');
                return;
              }
              const matchedReport = stateRef.current.reports.find(
                (r) => r.id === targetId
              );
              if (isReportAwaitingManagerFinalSeal(matchedReport)) {
                setPendingFinalReportsFilter('awaiting_manager');
                navigateRoute('final_reports');
                return;
              }
              navigateRoute('oversight');
              setInspectedReportId(targetId);
              return;
            }
            navigateRoute('oversight');
            return;
          }

          if (route === 'final_reports') {
            if (targetId) {
              const matchedRep = stateRef.current.reports.find(
                (r) => r.id === targetId
              );
              const matchedTk = stateRef.current.tasks.find(
                (tk) => tk.id === targetId
              );
              const matchedDaily = (
                stateRef.current.supervisorDailyReports || []
              ).find(
                (dr) => dr.id === targetId || dr.reportNumber === targetId
              );
              const isAlreadyApproved =
                matchedRep?.status === 'approved' ||
                Boolean(matchedRep?.managerApprovedAt) ||
                matchedTk?.status === 'approved' ||
                Boolean(matchedTk?.managerApprovedAt) ||
                (matchedDaily &&
                  getDailyReportEffectiveStage(matchedDaily) === 'approved');
              setPendingFinalReportsFilter(
                isAlreadyApproved ? 'all' : 'awaiting_manager'
              );
            }
            navigateRoute('final_reports');
            return;
          }

          if (
            activeUser &&
            hasSupervisorRole(activeUser) &&
            !isSystemAdmin(activeUser) &&
            route === 'supervisor_review' &&
            targetId
          ) {
            if (upperTargetId.startsWith('TSK-')) {
              const matchedTk = stateRef.current.tasks.find(
                (tk) => tk.id === targetId
              );
              if (
                matchedTk &&
                matchedTk.status !== 'pending_supervisor' &&
                matchedTk.status !== 'completed_by_staff' &&
                matchedTk.status !== 'open'
              ) {
                navigateRoute('tasks');
                return;
              }
            } else {
              const matchedRep = stateRef.current.reports.find(
                (r) => r.id === targetId
              );
              if (matchedRep && matchedRep.status !== 'pending_supervisor') {
                navigateRoute(
                  upperTargetId.startsWith('INSP-') && !matchedRep.workflowTrack
                    ? 'inspections'
                    : 'reports_archive'
                );
                setInspectedReportId(targetId);
                return;
              }
            }
          }

          navigateRoute(route);
        }}
        onInspectReport={(id) => {
          const upperId = id.trim().toUpperCase();
          if (upperId.startsWith('TSK-')) {
            const matchedTk = stateRef.current.tasks.find((tk) => tk.id === id);
            if (!matchedTk) {
              void fetchSingleTaskFromFirestore(id).then((fetchedTask) => {
                if (!fetchedTask) return;
                updateLocalState((prev) =>
                  prev.tasks.some((tk) => tk.id === fetchedTask.id)
                    ? prev
                    : { ...prev, tasks: [fetchedTask, ...prev.tasks] }
                );
              });
            }
            navigateRoute('tasks');
            return;
          }

          const routeDaily = (matchedDaily: SupervisorDailyReport) => {
            const stage = getDailyReportEffectiveStage(matchedDaily);
            if (
              stage === 'pending_supervisor' &&
              activeUser &&
              hasSupervisorRole(activeUser) &&
              !isSystemAdmin(activeUser)
            ) {
              navigateRoute('supervisor_review');
            } else {
              navigateRoute('supervisor_daily_report');
            }
          };

          const matchedDaily = (
            stateRef.current.supervisorDailyReports || []
          ).find((dr) => dr.id === id || dr.reportNumber === id);
          if (matchedDaily) {
            routeDaily(matchedDaily);
            return;
          }
          const matchedReport = stateRef.current.reports.find(
            (r) => r.id === id
          );
          if (matchedReport) {
            setInspectedReportId(id);
            return;
          }
          void fetchSingleReportOrDailyFromFirestore(id).then((fetched) => {
            if (!fetched) {
              setInspectedReportId(id);
              return;
            }
            if (fetched.kind === 'daily') {
              updateLocalState((prev) =>
                (prev.supervisorDailyReports || []).some(
                  (dr) => dr.id === fetched.dailyReport.id
                )
                  ? prev
                  : {
                      ...prev,
                      supervisorDailyReports: [
                        fetched.dailyReport,
                        ...(prev.supervisorDailyReports || []),
                      ],
                    }
              );
              routeDaily(fetched.dailyReport);
            } else {
              updateLocalState((prev) =>
                prev.reports.some((r) => r.id === fetched.report.id)
                  ? prev
                  : { ...prev, reports: [fetched.report, ...prev.reports] }
              );
              setInspectedReportId(fetched.report.id);
            }
          });
        }}
        onPrintReport={(id) => {
          const matchedDaily = (state.supervisorDailyReports || []).find(
            (dr) => dr.id === id || dr.reportNumber === id
          );
          if (matchedDaily) {
            handlePrintDailyReport(matchedDaily);
            return;
          }
          handlePrintReport(id);
        }}
        onEmailNotification={handleOpenEmailForNotification}
        onViewMedicalCase={(mcId) => {
          setHighlightedMedicalCaseId(mcId);
          navigateRoute('medical_cases');
        }}
      />
      )}

      {activeUser && emailAccountOpen && (
        <EmailAccountModal
          open={emailAccountOpen}
          lang={state.lang}
          activeUser={activeUser}
          googleSession={googleSession}
          hasActiveToken={hasActiveGmailToken}
          connecting={emailConnecting}
          errorMsg={emailAccountError}
          onClose={() => setEmailAccountOpen(false)}
          onSavePersonalEmail={handleSavePersonalEmail}
          onConnectAndLink={handleConnectAndLinkGmail}
          onDisconnectSession={handleDisconnectGmail}
          onOpenCompose={handleOpenComposeBlank}
        />
      )}

      {emailDraft && (
        <EmailSendConfirmModal
          open={Boolean(emailDraft)}
          lang={state.lang}
          activeUser={activeUser}
          initialDraft={emailDraft}
          users={operationalUsers}
          googleSession={googleSession}
          hasActiveToken={hasActiveGmailToken}
          connecting={emailConnecting}
          sending={emailSending}
          errorMsg={emailSendError}
          onClose={() => {
            setEmailDraft(null);
            setEmailSendError(null);
          }}
          onConnectGmail={handleConnectGmailForSend}
          onConfirmSend={handleConfirmSendEmail}
        />
      )}

      {lightboxPhoto && (
        <PhotoLightboxModal
          src={lightboxPhoto}
          onClose={() => setLightboxPhoto(null)}
        />
      )}

      {canManageAllRecords && adminEditTarget && (
        <SuperAdminEditModal
          target={adminEditTarget}
          lang={state.lang}
          floors={state.floors}
          isBusy={adminActionBusy}
          errorMsg={adminActionError}
          onCancel={() => {
            if (!adminActionBusy) {
              setAdminEditTarget(null);
              setAdminActionError(null);
            }
          }}
          onSave={handleAdminSaveEdit}
        />
      )}

      {canManageAllRecords && adminDeleteTarget && (
        <SuperAdminDeleteConfirmModal
          target={adminDeleteTarget}
          lang={state.lang}
          isBusy={adminActionBusy}
          errorMsg={adminActionError}
          onCancel={() => {
            if (!adminActionBusy) {
              setAdminDeleteTarget(null);
              setAdminActionError(null);
            }
          }}
          onConfirm={handleAdminConfirmDelete}
        />
      )}

      {activeUser && canManageHotelAreas(activeUser) && hotelAreasModalOpen && (
        <HotelAreasManagerModal
          open={hotelAreasModalOpen}
          lang={state.lang}
          areas={state.hotelAreas || []}
          onClose={() => setHotelAreasModalOpen(false)}
          onSave={handleSaveHotelAreas}
        />
      )}

      {activeUser && canManageDailyAxes(activeUser) && dailyAxesModalOpen && (
        <DailyInspectionAxesModal
          open={dailyAxesModalOpen}
          lang={state.lang}
          axes={effectiveDailyInspectionAxes}
          saving={savingDailyAxes}
          onClose={() => setDailyAxesModalOpen(false)}
          onSave={handleSaveDailyInspectionAxes}
        />
      )}

      {activeUser &&
        canManagePerformanceAlerts(activeUser) &&
        performanceAlertModalState.open && (
        <PerformanceAlertsModal
          open={performanceAlertModalState.open}
          lang={state.lang}
          currentUser={activeUser}
          users={operationalUsers}
          initialTargetUserId={performanceAlertModalState.targetUserId}
          initialEvaluationMonth={performanceAlertModalState.evaluationMonth}
          autoCandidate={performanceAlertModalState.autoCandidate}
          onClose={() => setPerformanceAlertModalState({ open: false })}
          onSubmitAlert={handleIssuePerformanceAlert}
          onOpenEmailDraft={(draft) => {
            setEmailSendError(null);
            setEmailDraft(draft);
          }}
          onToast={pushToast}
        />
      )}

      {activeUser && profileModalOpen && (
        <EmployeeProfileModal
          open={profileModalOpen}
          lang={state.lang}
          currentUser={activeUser}
          users={state.users}
          adminMinutes={state.adminMinutes || []}
          onClose={() => setProfileModalOpen(false)}
          onHydrateUserFromCloud={handleHydrateUserFromCloud}
          onSaveSchedule={handleUpdateEmployeeSchedule}
        />
      )}

      {adminPinConfirmRequest && (
        <AdminPinConfirmModal
          request={adminPinConfirmRequest}
          lang={state.lang}
          onClose={() => setAdminPinConfirmRequest(null)}
        />
      )}

      {activeUser &&
        dailyAttendancePromptOpen &&
        previewRole === null &&
        !isPreviewMode &&
        canAutoCheckInUser(activeUser, isPreviewMode) && (
          <DailyAttendancePromptModal
            open={dailyAttendancePromptOpen}
            lang={state.lang}
            user={activeUser}
            submitting={submittingDailyCheckIn}
            isRestDayToday={(() => {
              const userShiftDate = getOperationalDateForShift(
                getEmployeeAssignedShift(activeUser)
              );
              return (
                isEmployeeOnWeeklyRestDay(activeUser, userShiftDate) ||
                (state.shiftAttendances || []).some(
                  (rec) =>
                    rec.date === userShiftDate &&
                    (rec.entries || []).some(
                      (e) =>
                        matchesAttendanceEntryUser(e, activeUser) &&
                        e.status === 'day_off'
                    )
                )
              );
            })()}
            onConfirmCheckIn={handleConfirmDailyCheckIn}
            onSkip={handleSkipDailyCheckIn}
          />
        )}
      </Suspense>

      <OfflineIndicator lang={state.lang} />
    </>
  );
}
