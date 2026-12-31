import {
  AlertTriangle,
  ArrowUpRight,
  Bell,
  BellRing,
  CheckCheck,
  CheckCircle2,
  Clock,
  Eye,
  HeartPulse,
  Mail,
  Printer,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { getShiftLabel } from '../i18n';
import type {
  HseNotification,
  Language,
  PerformanceAlert,
  RouteId,
  ShiftAttendanceRecord,
  ShiftType,
  UserAccount,
} from '../types';
import {
  getDeviceNotificationStatus,
  isAudioUnlocked,
  playMedicalAlertChime,
  requestDeviceNotificationPermission,
  showDeviceNotification,
  unlockAudioContext,
  type DeviceNotificationStatus,
} from '../utils/alertSound';
import {
  computeAttendanceSummary,
  resolveCanonicalAttendanceStatus,
} from '../utils/attendanceHelpers';
import {
  detectActiveShift,
  formatMakkahTimestamp,
  getMakkahCurrentHHMM,
  getOperationalShiftDate,
} from '../utils/makkahTime';
import { splitNotificationAppreciation } from '../utils/motivationalMessages';
import {
  canManagePerformanceAlerts,
  isExclusiveSafetyManager,
  isSafetyManagerAccount,
  isSupportAccount,
  matchesEmployeeIdentifier,
} from '../utils/permissions';

interface NotificationsModalProps {
  open: boolean;
  lang: Language;
  notifications: HseNotification[];
  performanceAlerts?: PerformanceAlert[];
  shiftAttendances?: ShiftAttendanceRecord[];
  currentUser?: UserAccount | null;
  totalNotificationsCount?: number;
  unreadCount?: number;
  isClearingNotifications?: boolean;
  deletingNotificationId?: string | null;
  onAcknowledgeAlert?: (alertId: string) => Promise<void> | void;
  onMarkAllRead?: () => Promise<void> | void;
  onDeleteNotification?: (notificationId: string) => Promise<void> | void;
  onClearAllNotifications?: () => Promise<void> | void;
  onClose: () => void;
  onNavigateRoute: (route: RouteId, notification?: HseNotification) => void;
  onInspectReport: (reportId: string) => void;
  onPrintReport: (reportId: string) => void;
  onEmailNotification: (notification: HseNotification) => void;
  onViewMedicalCase?: (medicalCaseId: string) => void;
}

export function NotificationsModal({
  open,
  lang,
  notifications,
  performanceAlerts = [],
  shiftAttendances = [],
  currentUser = null,
  totalNotificationsCount = 0,
  unreadCount = 0,
  isClearingNotifications = false,
  deletingNotificationId = null,
  onAcknowledgeAlert,
  onMarkAllRead,
  onDeleteNotification,
  onClearAllNotifications,
  onClose,
  onNavigateRoute,
  onInspectReport,
  onPrintReport,
  onEmailNotification,
  onViewMedicalCase,
}: NotificationsModalProps) {
  const [acknowledgingAlertId, setAcknowledgingAlertId] = useState<string | null>(
    null
  );
  const [permStatus, setPermStatus] = useState<DeviceNotificationStatus>(() =>
    getDeviceNotificationStatus()
  );
  const [audioReady, setAudioReady] = useState<boolean>(() => isAudioUnlocked());
  const [enablingAlerts, setEnablingAlerts] = useState(false);
  const [diagnosticMsg, setDiagnosticMsg] = useState<string | null>(null);
  const [activeInboxFilter, setActiveInboxFilter] = useState<
    'all' | 'operations' | 'attendance'
  >('all');

  useEffect(() => {
    if (open) {
      setPermStatus(getDeviceNotificationStatus());
      setAudioReady(isAudioUnlocked());
      setDiagnosticMsg(null);
      setActiveInboxFilter('all');
    }
  }, [open]);

  if (!open) return null;

  const isAr = lang === 'ar';

  // Strict privacy & targeted recipient guard:
  // 1) Performance & Compliance alerts are visible ONLY to targeted employee & Safety Manager.
  // 2) Medical & first-aid case alerts are visible EXCLUSIVELY to Safety Manager only.
  // 3) Targeted operational notifications (`recipientIds`) are visible ONLY to listed recipients.
  const isSafetyMgr = canManagePerformanceAlerts(currentUser);
  const isExclusiveMgr = isExclusiveSafetyManager(currentUser);
  const visibleNotifications = notifications.filter((n) => {
    const isPerfNotice =
      Boolean(n.performanceAlertId) ||
      n.targetRoute === 'employee_performance' ||
      n.id.startsWith('NTF-ALT');
    if (isPerfNotice) {
      if (isSafetyMgr) return true;
      if (n.id.startsWith('NTF-ALT-ACK')) return false;
      const linked = n.performanceAlertId
        ? performanceAlerts.find((a) => a.id === n.performanceAlertId)
        : undefined;
      return matchesEmployeeIdentifier(
        [
          ...(n.recipientIds || []),
          n.targetUserId,
          ...(n.targetUserIds || []),
          linked?.targetUserId,
          linked?.targetLoginId,
        ],
        currentUser
      );
    }
    const isMedicalNotice =
      n.targetRoute === 'medical_cases' ||
      Boolean(n.medicalCaseId) ||
      n.id.startsWith('NTF-MED');
    if (isMedicalNotice || n.isGlobalEmergency) {
      return isExclusiveMgr;
    }
    if (n.targetRoute === 'tasks') {
      const strictTaskTargets = [
        ...(Array.isArray(n.recipientIds) ? n.recipientIds : []),
        n.targetUserId,
        ...(Array.isArray(n.targetUserIds) ? n.targetUserIds : []),
      ].filter(Boolean);
      if (strictTaskTargets.length === 0) return false;
      return matchesEmployeeIdentifier(strictTaskTargets, currentUser);
    }
    if (Array.isArray(n.recipientIds) && n.recipientIds.length > 0) {
      return matchesEmployeeIdentifier(n.recipientIds, currentUser);
    }
    return true;
  });

  const isAttendanceItem = (n: HseNotification): boolean =>
    n.type === 'attendance' || n.id.startsWith('NTF-CHK');

  const operationalNotifications = visibleNotifications.filter(
    (n) => !isAttendanceItem(n)
  );
  const attendanceNotifications = visibleNotifications.filter((n) =>
    isAttendanceItem(n)
  );

  const isRealSafetyManager =
    Boolean(currentUser) &&
    !isSupportAccount(currentUser) &&
    (isSafetyManagerAccount(currentUser) || currentUser?.role === 'manager');

  const operationalShiftDate = getOperationalShiftDate();
  const activeMakkahShift: ShiftType = detectActiveShift();
  const makkahClockNow = getMakkahCurrentHHMM();

  const todayShiftRecords = shiftAttendances.filter(
    (rec) => rec.date === operationalShiftDate
  );
  const activeShiftRecord =
    todayShiftRecords.find((rec) => rec.shift === activeMakkahShift) || null;

  const isHiddenAttendanceToken = (entry: {
    userId?: string;
    loginId?: string;
  }): boolean => {
    const idToken = String(entry.userId || '').trim().toLowerCase();
    const loginToken = String(entry.loginId || '').trim().toLowerCase();
    return (
      idToken === '0000' ||
      idToken === 'core-sup-0000' ||
      idToken === 'support' ||
      loginToken === '0000' ||
      idToken === '9999' ||
      idToken === 'core-qa-9999' ||
      idToken === 'qa.tester' ||
      loginToken === '9999'
    );
  };

  const activeShiftEntries = (activeShiftRecord?.entries || []).filter(
    (entry) => !isHiddenAttendanceToken(entry)
  );

  const liveShiftRows = activeShiftRecord
    ? activeShiftEntries
        .filter((e) => e.status !== 'unmarked')
        .map((entry) => ({
          key: `${activeShiftRecord.id}-${entry.userId || entry.loginId || entry.userName}`,
          shift: activeShiftRecord.shift,
          entry,
          canonicalStatus: resolveCanonicalAttendanceStatus(entry),
          timeLabel:
            entry.checkInTimeLabel ||
            (entry.checkInAt ? formatMakkahTimestamp(entry.checkInAt, false) : '—'),
          sortMs: entry.checkInAt ? Date.parse(entry.checkInAt) || 0 : 0,
        }))
        .sort((a, b) => b.sortMs - a.sortMs)
    : [];

  const liveShiftSummary = computeAttendanceSummary(activeShiftEntries);

  const hasAnyNotificationsToClear =
    visibleNotifications.length > 0 || totalNotificationsCount > 0;

  const handleEnableAndTestAlerts = async () => {
    if (enablingAlerts) return;
    setEnablingAlerts(true);
    setDiagnosticMsg(null);
    try {
      // 1. Unlock mobile Safari Web Audio inside this explicit tap handler
      const unlocked = unlockAudioContext();
      setAudioReady(unlocked || isAudioUnlocked());

      // 2. Request OS / Browser Notification permission
      const updatedStatus = await requestDeviceNotificationPermission();
      setPermStatus(updatedStatus);

      // 3. Play sample urgent chime immediately so staff confirm audio output
      playMedicalAlertChime('emergency');

      // 4. Fire a real sample device notification if permission is granted
      if (updatedStatus === 'granted') {
        const sent = await showDeviceNotification(
          isAr
            ? 'تنبيه تجريبي — إدارة السلامة (Pullman HSE)'
            : 'Test Alert — Pullman Zamzam Makkah HSE',
          isAr
            ? 'تم تفعيل تنبيهات الجهاز والصوت العاجل بنجاح. ستصلك الحالات الإسعافية والبلاغات لحظياً.'
            : 'Device notifications and urgent alert sound are active. Emergency medical cases and critical alerts will arrive in real time.',
          'pullman-hse-test-alert'
        );
        setDiagnosticMsg(
          sent
            ? isAr
              ? 'تم تفعيل تنبيهات الجهاز بنجاح وتشغيل نغمة وصوت التنبيه التجريبي.'
              : 'Device alerts enabled! Sample notification and urgent chime triggered.'
            : isAr
              ? 'تم تفعيل الصلاحية والصوت بنجاح. ملاحظة: بعض الأوضاع الصامتة قد تؤجل عرض إشعار المتصفح.'
              : 'Permission and audio enabled. Note: silent/DND mode may suppress banner display.'
        );
      } else if (updatedStatus === 'ios_needs_install') {
        setDiagnosticMsg(
          isAr
            ? 'تم تفعيل صوت التنبيه داخل التطبيق. لتفعيل إشعارات شاشة القفل على iPhone/iPad، اضغط زر المشاركة في Safari ثم اختر «إضافة إلى الشاشة الرئيسية».'
            : 'In-app alert sound unlocked! For iPhone/iPad lock-screen alerts, tap Share in Safari and select "Add to Home Screen".'
        );
      } else if (updatedStatus === 'denied') {
        setDiagnosticMsg(
          isAr
            ? 'تم تشغيل صوت التنبيه، لكن إشعارات المتصفح محظورة حالياً. يمكنك السماح بها من إعدادات المتصفح أو إعدادات الإشعارات في الهاتف.'
            : 'Alert sound tested, but browser notifications are blocked. Enable them in browser or device notification settings.'
        );
      } else {
        setDiagnosticMsg(
          isAr
            ? 'تم اختبار صوت التنبيه بنجاح. لم يتم منح صلاحية إشعارات المتصفح بعد.'
            : 'Alert sound tested. Browser notification permission was not granted yet.'
        );
      }
    } finally {
      setEnablingAlerts(false);
    }
  };

  const statusMeta: Record<
    DeviceNotificationStatus,
    { labelAr: string; labelEn: string; badgeClass: string }
  > = {
    granted: {
      labelAr: 'مفعّلة (Granted)',
      labelEn: 'Granted',
      badgeClass: 'bg-[#DCFCE7] text-[#166534] border-[#86EFAC]',
    },
    denied: {
      labelAr: 'محظورة (Denied)',
      labelEn: 'Denied',
      badgeClass: 'bg-[#FEE2E2] text-[#991B1B] border-[#FCA5A5]',
    },
    default: {
      labelAr: 'غير مفعّلة بعد (Default)',
      labelEn: 'Not Enabled Yet',
      badgeClass: 'bg-[#EEF2EE] text-[#3B443B] border-[#D8DFD8]',
    },
    ios_needs_install: {
      labelAr: 'يتطلب التثبيت على الشاشة الرئيسية (iOS)',
      labelEn: 'Needs Home Screen Install on iOS',
      badgeClass: 'bg-[#EEF2EE] text-[#3B443B] border-[#C6D2C6]',
    },
    unsupported: {
      labelAr: 'غير مدعوم في هذا المتصفح',
      labelEn: 'Unsupported Browser',
      badgeClass: 'bg-[#F4F6F4] text-[#3B443B] border-[#D8DFD8]',
    },
  };

  const activeMeta = statusMeta[permStatus];

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[88vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#2E362E] bg-[#3B443B] text-white gap-3">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-extrabold text-white flex items-center gap-2">
              <Bell className="w-5 h-5 text-[#4ADE80] shrink-0" />
              <span>
                {isAr
                  ? `الإشعارات والتنبيهات الفورية (${visibleNotifications.length})`
                  : `Real-Time Notifications (${visibleNotifications.length})`}
              </span>
            </h3>
            <p className="text-[11px] text-[#DCE5DD] mt-0.5">
              {isAr
                ? 'مزامنة لحظية من السحابة للحالات الإسعافية والتقارير والمهام.'
                : 'Live Cloud Firestore alerts for medical emergencies, reports, and tasks.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onMarkAllRead && (
              <button
                type="button"
                disabled={unreadCount === 0}
                onClick={() => void onMarkAllRead()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-[#4ADE80]/50 text-white text-xs font-extrabold transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <CheckCheck className="w-3.5 h-3.5 text-[#4ADE80]" />
                <span>{isAr ? 'تحديد الكل كمقروء' : 'Mark All Read'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="p-2 rounded-xl text-[#DCE5DD] hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Device & iOS PWA Notification Permission + Audio Diagnostics */}
        <div className="px-6 py-3.5 border-b border-slate-200 bg-[#F4F6F4] space-y-2.5 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[#242B25]">
              <Smartphone className="w-4 h-4 text-[#2D6A42] shrink-0" />
              <span>
                {isAr
                  ? 'حالة تنبيهات الجهاز (PWA / iOS):'
                  : 'Device Alert Status (PWA / iOS):'}
              </span>
            </div>
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg border text-[11px] font-extrabold ${activeMeta.badgeClass}`}
            >
              {permStatus === 'granted' ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5" />
              )}
              <span>{isAr ? activeMeta.labelAr : activeMeta.labelEn}</span>
            </span>
          </div>

          {permStatus === 'ios_needs_install' && (
            <p className="text-[11px] text-[#3B443B] bg-white border border-[#C6D2C6] rounded-lg px-3 py-2 leading-relaxed font-semibold">
              {isAr
                ? 'على أجهزة iPhone و iPad (Safari): يلزم تثبيت التطبيق أولاً عبر زر المشاركة ⬆️ ثم «إضافة إلى الشاشة الرئيسية» لتفعيل إشعارات النظام.'
                : 'On iPhone / iPad Safari: Install this app via Share -> "Add to Home Screen" first to enable native iOS PWA notifications.'}
            </p>
          )}

          {permStatus === 'denied' && (
            <p className="text-[11px] text-[#991B1B] bg-[#FEE2E2] border border-[#FCA5A5] rounded-lg px-3 py-2 leading-relaxed font-semibold">
              {isAr
                ? 'إشعارات المتصفح محظورة على هذا الجهاز. لتفعيلها افتح إعدادات الموقع في المتصفح أو إعدادات الإشعارات بالهاتف واسمح لتطبيق Pullman HSE.'
                : 'Browser notifications are currently blocked. Allow notifications for Pullman HSE in your browser or phone settings.'}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={enablingAlerts}
              onClick={() => void handleEnableAndTestAlerts()}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-extrabold shadow-xs transition cursor-pointer disabled:opacity-60"
            >
              <BellRing className="w-4 h-4 text-[#4ADE80]" />
              <span>
                {enablingAlerts
                  ? isAr
                    ? 'جاري التفعيل والاختبار...'
                    : 'Enabling & Testing...'
                  : permStatus === 'granted'
                    ? isAr
                      ? 'اختبار تنبيه الجهاز والصوت'
                      : 'Test Device Alert & Sound'
                    : isAr
                      ? 'تفعيل تنبيهات الجهاز (Enable Alerts)'
                      : 'Enable Device Alerts'}
              </span>
            </button>

            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#3B443B]">
              <Volume2
                className={`w-3.5 h-3.5 ${
                  audioReady ? 'text-[#16A34A]' : 'text-[#3B443B]'
                }`}
              />
              <span>
                {audioReady
                  ? isAr
                    ? 'الصوت العاجل جاهز'
                    : 'Alert Audio Ready'
                  : isAr
                    ? 'انقر لتفعيل الصوت على الجوال'
                    : 'Tap to Unlock Mobile Audio'}
              </span>
            </span>
          </div>

          {diagnosticMsg && (
            <p className="text-[11px] font-bold text-[#1F4D2F] bg-white border border-[#B7E8C7] rounded-lg px-3 py-2 leading-relaxed">
              {diagnosticMsg}
            </p>
          )}
        </div>

        {/* Inbox Filter Tabs: Visually Separate Emergency/Operational Alerts from Daily Check-in Alerts */}
        {(visibleNotifications.length > 0 || isRealSafetyManager) && (
          <div className="px-6 py-2.5 border-b border-[#D8DFD8] bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="inline-flex items-center gap-1.5 bg-[#F4F6F4] p-1 rounded-xl border border-[#D8DFD8]">
              <button
                type="button"
                onClick={() => setActiveInboxFilter('all')}
                className={`px-3 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                  activeInboxFilter === 'all'
                    ? 'bg-[#3B443B] text-[#4ADE80] shadow-xs'
                    : 'text-[#3B443B] hover:bg-white'
                }`}
              >
                {isAr
                  ? `الكل (${visibleNotifications.length})`
                  : `All (${visibleNotifications.length})`}
              </button>
              <button
                type="button"
                onClick={() => setActiveInboxFilter('operations')}
                className={`px-3 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                  activeInboxFilter === 'operations'
                    ? 'bg-[#3B443B] text-[#4ADE80] shadow-xs'
                    : 'text-[#3B443B] hover:bg-white'
                }`}
              >
                {isAr
                  ? `البلاغات والطوارئ (${operationalNotifications.length})`
                  : `Incidents & Ops (${operationalNotifications.length})`}
              </button>
              <button
                type="button"
                onClick={() => setActiveInboxFilter('attendance')}
                className={`px-3 py-1 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                  activeInboxFilter === 'attendance'
                    ? 'bg-[#3B443B] text-[#4ADE80] shadow-xs'
                    : 'text-[#3B443B] hover:bg-white'
                }`}
              >
                {isAr
                  ? `بدء الدوام (${Math.max(attendanceNotifications.length, liveShiftRows.length)})`
                  : `Shift Check-Ins (${Math.max(attendanceNotifications.length, liveShiftRows.length)})`}
              </button>
            </div>
            {unreadCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#DCFCE7] border border-[#86EFAC] text-[#166534] text-[10px] font-extrabold font-mono-tabular">
                {isAr ? `غير مقروء: ${unreadCount}` : `Unread: ${unreadCount}`}
              </span>
            )}
          </div>
        )}

        <div className="p-6 overflow-y-auto space-y-4">
          {visibleNotifications.length === 0 && !isRealSafetyManager ? (
            <p className="text-sm text-slate-500 text-center py-6">
              {isAr
                ? 'لا توجد إشعارات حالياً.'
                : 'No notifications at this time.'}
            </p>
          ) : (() => {
            const renderNotificationCard = (n: HseNotification) => {
              const isAttendanceCheckIn = isAttendanceItem(n);

              const isPerformanceAlert =
                !isAttendanceCheckIn &&
                (Boolean(n.performanceAlertId) ||
                  n.targetRoute === 'employee_performance' ||
                  n.id.startsWith('NTF-ALT'));

              const isMedicalEmergency =
                !isAttendanceCheckIn &&
                !isPerformanceAlert &&
                (n.targetRoute === 'medical_cases' ||
                  Boolean(n.medicalCaseId) ||
                  n.id.startsWith('NTF-MED'));

              const isUrgentSafetyAlert =
                !isAttendanceCheckIn &&
                !isPerformanceAlert &&
                !isMedicalEmergency &&
                n.priority === 'urgent';

              const linkedAlert = n.performanceAlertId
                ? performanceAlerts.find((a) => a.id === n.performanceAlertId)
                : undefined;

              const isAckReceiptNotif = n.id.startsWith('NTF-ALT-ACK');
              const isFormalWarning =
                isPerformanceAlert &&
                !isAckReceiptNotif &&
                (linkedAlert?.severity === 'formal_warning' ||
                  n.titleAr.includes('إنذار رسمي') ||
                  n.titleEn.toLowerCase().includes('formal warning'));

              const isTargetRecipient =
                matchesEmployeeIdentifier(
                  [
                    linkedAlert?.targetUserId,
                    linkedAlert?.targetLoginId,
                    n.targetUserId,
                    ...(n.targetUserIds || []),
                  ],
                  currentUser
                );

              const alertIdToAcknowledge =
                linkedAlert?.id || n.performanceAlertId || null;

              const cardStyleClass = isMedicalEmergency
                ? 'border-[#FCA5A5] bg-[#FEE2E2]/45'
                : isFormalWarning
                  ? 'border-[#FCA5A5] bg-[#FEE2E2]/30'
                  : isAttendanceCheckIn
                    ? 'border-[#86EFAC] bg-[#F0FDF4]'
                    : isPerformanceAlert
                      ? 'border-[#C6D2C6] bg-[#F4F6F4]'
                      : isUrgentSafetyAlert
                        ? 'border-[#FCA5A5] bg-[#FEE2E2]/25'
                        : 'border-[#D8DFD8] bg-[#F8FAF8]';

              return (
                <div
                  key={n.id}
                  className={`p-4 rounded-xl border space-y-2.5 ${cardStyleClass}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1.5">
                      {isAttendanceCheckIn && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#DCFCE7] text-[#166534] border border-[#86EFAC] text-[10px] font-extrabold">
                          <UserCheck className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {isAr
                              ? 'تحضير دوام | Shift Attendance'
                              : 'Shift Attendance | تحضير دوام'}
                          </span>
                        </span>
                      )}

                      {isMedicalEmergency && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#991B1B] text-white text-[10px] font-extrabold">
                          <HeartPulse className="w-3 h-3 shrink-0" />
                          <span>
                            {isAr
                              ? 'حالة إسعافية طارئة | Medical Emergency'
                              : 'Medical Emergency | حالة إسعافية طارئة'}
                          </span>
                        </span>
                      )}

                      {isPerformanceAlert && !isAckReceiptNotif && (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md border text-[10px] font-extrabold ${
                            isFormalWarning
                              ? 'bg-[#FEE2E2] text-[#991B1B] border-[#FCA5A5]'
                              : 'bg-[#3B443B] text-[#4ADE80] border-[#2F372F]'
                          }`}
                        >
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {isFormalWarning
                              ? isAr
                                ? 'إنذار رسمي | Formal Warning'
                                : 'Formal Warning | إنذار رسمي'
                              : isAr
                                ? 'تنبيه إداري / أداء | Performance & Compliance Notice'
                                : 'Performance & Compliance Notice | تنبيه إداري / أداء'}
                          </span>
                        </span>
                      )}

                      {isPerformanceAlert && isAckReceiptNotif && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#DCFCE7] text-[#166534] border border-[#86EFAC] text-[10px] font-extrabold">
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {isAr
                              ? 'تأكيد اطلاع إداري | Notice Acknowledged'
                              : 'Notice Acknowledged | تأكيد اطلاع إداري'}
                          </span>
                        </span>
                      )}

                      {isUrgentSafetyAlert && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#FEE2E2] text-[#991B1B] border border-[#FCA5A5] text-[10px] font-extrabold">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {isAr
                              ? 'بلاغ سلامة عاجل | Urgent Safety Alert'
                              : 'Urgent Safety Alert | بلاغ سلامة عاجل'}
                          </span>
                        </span>
                      )}

                      <p
                        className={`text-xs sm:text-sm font-extrabold ${
                          isMedicalEmergency || isFormalWarning
                            ? 'text-[#991B1B]'
                            : 'text-[#3B443B]'
                        }`}
                      >
                        {isAr ? n.titleAr : n.titleEn}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        dir="ltr"
                        title="Asia/Riyadh (Makkah)"
                        className="text-[11px] font-mono-tabular text-[#4B5563]"
                      >
                        {formatMakkahTimestamp(n.createdAt)}
                      </span>
                      {onDeleteNotification && (
                        <button
                          type="button"
                          disabled={
                            isClearingNotifications ||
                            deletingNotificationId === n.id
                          }
                          onClick={() => void onDeleteNotification(n.id)}
                          title={
                            isAr ? 'حذف الإشعار نهائياً' : 'Delete notification'
                          }
                          aria-label={
                            isAr ? 'حذف الإشعار' : 'Delete notification'
                          }
                          className="p-1.5 rounded-lg text-[#4B5563] hover:text-[#991B1B] hover:bg-[#FEE2E2] transition cursor-pointer disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  {(() => {
                    const rawBody = isAr ? n.bodyAr : n.bodyEn;
                    const { mainBody, appreciationLine } =
                      splitNotificationAppreciation(rawBody);
                    return (
                      <div className="space-y-2">
                        {mainBody && (
                          <p className="text-xs text-[#3B443B] leading-relaxed whitespace-pre-line">
                            {mainBody}
                          </p>
                        )}
                        {appreciationLine && (
                          <div className="p-3 rounded-xl bg-[#DCFCE7] border border-[#86EFAC] space-y-1">
                            <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#3B443B] text-[#4ADE80] text-[10px] font-extrabold">
                              <Sparkles className="w-3 h-3 shrink-0" />
                              <span>تقدير مدير السلامة</span>
                            </div>
                            <p className="text-xs font-extrabold text-[#166534] leading-relaxed">
                              {appreciationLine}
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Mandatory Employee Acknowledgement Bar on Performance / Compliance Notices */}
                  {isPerformanceAlert && !isAckReceiptNotif && alertIdToAcknowledge && (
                    <div
                      className={`mt-2 p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2.5 ${
                        isFormalWarning
                          ? 'bg-white border-[#FCA5A5]'
                          : 'bg-white border-[#C6D2C6]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-[#3B443B]">
                        <ShieldAlert
                          className={`w-4 h-4 shrink-0 ${
                            isFormalWarning ? 'text-[#991B1B]' : 'text-[#3B443B]'
                          }`}
                        />
                        <span>
                          {isFormalWarning
                            ? isAr
                              ? 'إنذار رسمي يتطلب تأكيد الاطلاع'
                              : 'Formal Warning — Acknowledgement Required'
                            : isAr
                              ? 'تنبيه إداري / أداء يتطلب تأكيد الاطلاع'
                              : 'Performance Notice — Acknowledgement Required'}
                        </span>
                      </div>

                      {linkedAlert?.acknowledgedAt ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#DCFCE7] text-[#166534] border border-[#86EFAC] text-[11px] font-extrabold font-mono-tabular">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {isAr ? 'تم تأكيد الاطلاع' : 'Acknowledged'}{' '}
                            {formatMakkahTimestamp(linkedAlert.acknowledgedAt)}
                          </span>
                        </span>
                      ) : isTargetRecipient && onAcknowledgeAlert ? (
                        <button
                          type="button"
                          disabled={acknowledgingAlertId === alertIdToAcknowledge}
                          onClick={async () => {
                            setAcknowledgingAlertId(alertIdToAcknowledge);
                            try {
                              await onAcknowledgeAlert(alertIdToAcknowledge);
                            } finally {
                              setAcknowledgingAlertId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1B241D] text-xs font-black shadow-xs transition cursor-pointer disabled:opacity-50"
                        >
                          <UserCheck className="w-4 h-4" />
                          <span>
                            {acknowledgingAlertId === alertIdToAcknowledge
                              ? isAr
                                ? 'جارٍ التوثيق...'
                                : 'Confirming...'
                              : isAr
                                ? 'تأكيد الاطلاع | Acknowledge Notice'
                                : 'Acknowledge Notice | تأكيد الاطلاع'}
                          </span>
                        </button>
                      ) : (
                        <span className="px-2.5 py-1 rounded-lg bg-[#FEE2E2] text-[#991B1B] border border-[#FCA5A5] text-[10px] font-extrabold">
                          {isAr ? 'بانتظار تأكيد الاطلاع' : 'Pending Acknowledgement'}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {n.medicalCaseId && onViewMedicalCase ? (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onViewMedicalCase(n.medicalCaseId!);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#991B1B] hover:bg-[#7F1D1D] text-white text-xs font-extrabold cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>
                          {isAr ? 'عرض الحالة الإسعافية' : 'View Medical Case'}
                        </span>
                      </button>
                    ) : (
                      n.targetRoute && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onNavigateRoute(n.targetRoute!, n);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#3B443B] hover:bg-[#2F372F] text-[#4ADE80] text-xs font-extrabold cursor-pointer"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                          <span>
                            {isPerformanceAlert
                              ? isAr
                                ? 'عرض سجل الأداء والامتثال'
                                : 'View Performance Record'
                              : isAr
                                ? 'فتح القسم المختص'
                                : 'Open Section'}
                          </span>
                        </button>
                      )
                    )}
                    {n.reportId && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onInspectReport(n.reportId!);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-slate-700" />
                          <span>
                            {isAr ? 'معاينة التقرير' : 'View Report'}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onPrintReport(n.reportId!);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg navy-surface text-white text-xs font-bold cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5 text-[#4ADE80]" />
                          <span>{isAr ? 'طباعة / PDF' : 'Print / PDF'}</span>
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onEmailNotification(n);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-bold cursor-pointer"
                    >
                      <Mail className="w-3.5 h-3.5 text-[#2D6A42]" />
                      <span>{isAr ? 'إرسال بالبريد' : 'Email'}</span>
                    </button>
                  </div>
                </div>
              );
            };

            const showOpsSection =
              (activeInboxFilter === 'all' || activeInboxFilter === 'operations') &&
              operationalNotifications.length > 0;
            const showAttendanceSection =
              (activeInboxFilter === 'all' || activeInboxFilter === 'attendance') &&
              (attendanceNotifications.length > 0 || isRealSafetyManager);

            if (!showOpsSection && !showAttendanceSection) {
              return (
                <p className="text-sm text-slate-500 text-center py-6">
                  {activeInboxFilter === 'attendance'
                    ? isAr
                      ? 'لا توجد إشعارات بدء دوام حالياً.'
                      : 'No shift check-in alerts at this time.'
                    : isAr
                      ? 'لا توجد بلاغات أو تنبيهات تشغيلية حالياً.'
                      : 'No incident or operational alerts at this time.'}
                </p>
              );
            }

            const renderLiveStatusChip = (status: string) => {
              if (status === 'auto_present') {
                return (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#4ADE80] text-[#3B443B] text-[10px] font-black">
                    <ShieldCheck className="w-3 h-3" />
                    <span>{isAr ? 'حاضر آلي' : 'Auto Present'}</span>
                  </span>
                );
              }
              if (status === 'manual_present') {
                return (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#DCFCE7] text-[#166534] border border-[#86EFAC] text-[10px] font-extrabold">
                    <UserCheck className="w-3 h-3" />
                    <span>{isAr ? 'حاضر يدوي' : 'Present'}</span>
                  </span>
                );
              }
              if (status === 'day_off') {
                return (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#EEF2EE] text-[#3B443B] border border-[#C6D2C6] text-[10px] font-extrabold">
                    {isAr ? 'راحة' : 'Day Off'}
                  </span>
                );
              }
              if (status === 'official_leave' || status === 'sick_leave') {
                return (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#E8EFE9] text-[#3B443B] border border-[#B9C9BA] text-[10px] font-extrabold">
                    {isAr ? 'إجازة' : 'Leave'}
                  </span>
                );
              }
              return (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#FEE2E2] text-[#991B1B] border border-[#FCA5A5] text-[10px] font-extrabold">
                  {isAr ? 'غائب' : 'Absent'}
                </span>
              );
            };

            return (
              <div className="space-y-5">
                {showOpsSection && (
                  <div className="space-y-3">
                    {activeInboxFilter === 'all' &&
                      (attendanceNotifications.length > 0 || isRealSafetyManager) && (
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#D8DFD8]">
                          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#3B443B]">
                            <AlertTriangle className="w-3.5 h-3.5 text-[#991B1B]" />
                            <span>
                              {isAr
                                ? 'البلاغات والطوارئ والمهام التشغيلية'
                                : 'Incidents, Emergencies & Operational Alerts'}
                            </span>
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-[#3B443B] text-[#4ADE80] text-[10px] font-extrabold font-mono-tabular">
                            {operationalNotifications.length}
                          </span>
                        </div>
                      )}
                    {operationalNotifications.map(renderNotificationCard)}
                  </div>
                )}

                {showAttendanceSection && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8]">
                      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#3B443B]">
                        <UserCheck className="w-4 h-4 text-[#16A34A]" />
                        <span>
                          {isAr
                            ? 'متابعة وإشعارات بدء الدوام اليومي (توقيت مكة)'
                            : 'Live Staff Shift Check-Ins (Makkah Time)'}
                        </span>
                      </span>
                      <span
                        dir="ltr"
                        className="px-2 py-0.5 rounded-md bg-[#DCFCE7] border border-[#86EFAC] text-[#166534] text-[10px] font-extrabold font-mono-tabular"
                      >
                        {operationalShiftDate} • {makkahClockNow}
                      </span>
                    </div>

                    {/* Safety Manager Real-Time Shift Check-In & Status Monitor */}
                    {isRealSafetyManager && (
                      <div className="rounded-xl border border-[#D8DFD8] bg-[#FFFFFF] overflow-hidden shadow-xs">
                        <div className="px-3.5 py-2.5 bg-[#3B443B] text-[#FFFFFF] flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#4ADE80]">
                          <div className="flex items-center gap-2 min-w-0">
                            <Users className="w-4 h-4 text-[#4ADE80] shrink-0" />
                            <span className="text-xs font-black truncate">
                              {isAr
                                ? `حالة الوردية النشطة: ${getShiftLabel(
                                    'ar',
                                    activeShiftRecord?.shift || activeMakkahShift
                                  )}`
                                : `Active Shift: ${getShiftLabel(
                                    'en',
                                    activeShiftRecord?.shift || activeMakkahShift
                                  )}`}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onNavigateRoute('shift_attendance');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FFFFFF]/10 hover:bg-[#FFFFFF]/20 text-[#4ADE80] text-[10px] font-extrabold cursor-pointer"
                          >
                            <span>{isAr ? 'فتح كشف الورديات' : 'Open Roster'}</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        </div>

                        <div className="p-3 space-y-2.5 bg-[#F4F6F4]/60">
                          <div className="grid grid-cols-4 gap-1.5 text-center">
                            <div className="p-2 rounded-lg bg-[#FFFFFF] border border-[#86EFAC]">
                              <span className="block text-[10px] font-bold text-[#166534]">
                                {isAr ? 'حاضر' : 'Present'}
                              </span>
                              <span className="text-sm font-black font-mono-tabular text-[#166534]">
                                {liveShiftSummary.present}
                              </span>
                            </div>
                            <div className="p-2 rounded-lg bg-[#FFFFFF] border border-[#D8DFD8]">
                              <span className="block text-[10px] font-bold text-[#3B443B]">
                                {isAr ? 'راحة' : 'Day Off'}
                              </span>
                              <span className="text-sm font-black font-mono-tabular text-[#3B443B]">
                                {liveShiftSummary.dayOff || 0}
                              </span>
                            </div>
                            <div className="p-2 rounded-lg bg-[#FFFFFF] border border-[#D8DFD8]">
                              <span className="block text-[10px] font-bold text-[#3B443B]">
                                {isAr ? 'إجازة' : 'Leave'}
                              </span>
                              <span className="text-sm font-black font-mono-tabular text-[#3B443B]">
                                {(liveShiftSummary.officialLeave || 0) +
                                  (liveShiftSummary.sickLeave || 0)}
                              </span>
                            </div>
                            <div className="p-2 rounded-lg bg-[#FFFFFF] border border-[#FCA5A5]">
                              <span className="block text-[10px] font-bold text-[#991B1B]">
                                {isAr ? 'غائب' : 'Absent'}
                              </span>
                              <span className="text-sm font-black font-mono-tabular text-[#991B1B]">
                                {liveShiftSummary.absent}
                              </span>
                            </div>
                          </div>

                          {liveShiftRows.length === 0 ? (
                            <p className="text-[11px] text-[#4B5563] text-center py-2 font-semibold">
                              {isAr
                                ? 'لم يقم أي موظف بتسجيل حضوره في الوردية التشغيلية الحالية بعد.'
                                : 'No staff check-ins recorded for the current operational shift yet.'}
                            </p>
                          ) : (
                            <div className="space-y-1.5 max-h-48 overflow-y-auto pe-0.5">
                              {liveShiftRows.map((row) => (
                                <div
                                  key={row.key}
                                  className="px-2.5 py-2 rounded-lg bg-[#FFFFFF] border border-[#D8DFD8] flex items-center justify-between gap-2"
                                >
                                  <div className="min-w-0">
                                    <p className="text-xs font-extrabold text-[#3B443B] truncate">
                                      {row.entry.userName}
                                    </p>
                                    <div className="flex items-center gap-1.5 text-[10px] text-[#4B5563] font-semibold">
                                      <span>{getShiftLabel(lang, row.shift)}</span>
                                      {row.timeLabel && row.timeLabel !== '—' && (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span
                                            dir="ltr"
                                            className="inline-flex items-center gap-0.5 font-mono-tabular text-[#166534] font-bold"
                                          >
                                            <Clock className="w-2.5 h-2.5" />
                                            {row.timeLabel}
                                          </span>
                                        </>
                                      )}
                                    </div>
                                  </div>
                                  <div className="shrink-0">
                                    {renderLiveStatusChip(row.canonicalStatus)}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {attendanceNotifications.map(renderNotificationCard)}
                  </div>
                )}
              </div>
            );
          })()}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          {onClearAllNotifications ? (
            <button
              type="button"
              disabled={isClearingNotifications || !hasAnyNotificationsToClear}
              onClick={() => void onClearAllNotifications()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-extrabold transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>
                {isClearingNotifications
                  ? isAr
                    ? 'جاري مسح الإشعارات...'
                    : 'Clearing...'
                  : isAr
                    ? 'مسح كافة الإشعارات'
                    : 'Clear All Notifications'}
              </span>
            </button>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl navy-surface text-white text-xs font-bold cursor-pointer"
          >
            {isAr ? 'إغلاق' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
}
