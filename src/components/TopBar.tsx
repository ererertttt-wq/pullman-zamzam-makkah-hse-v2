import {
  ArrowLeftRight,
  Bell,
  CheckCircle2,
  Cloud,
  CloudOff,
  Eye,
  HeartPulse,
  Mail,
  Menu,
  RefreshCw,
  RotateCcw,
  Volume2,
  X,
} from 'lucide-react';
import { t } from '../i18n';
import type { CloudSyncStatus, Language, MedicalCase } from '../types';
import {
  getMedicalActionLabel,
  getMedicalCaseTypeLabel,
  getPriorityLabelOfficial,
} from '../utils/whatsappTemplates';
import { PWAInstallButton } from './PWAInstallButton';

interface TopBarProps {
  lang: Language;
  pageTitle: string;
  unreadCount: number;
  hasEmergencyUnread?: boolean;
  emergencyAlert?: MedicalCase | null;
  linkedEmail?: string;
  hasActiveGmailSession?: boolean;
  cloudSyncStatus?: CloudSyncStatus;
  isSyncingCloud?: boolean;
  lastSyncedTime?: string | null;
  onTriggerCloudSync?: () => void;
  useDrawerMode: boolean;
  drawerOpen?: boolean;
  onOpenMobileMenu: () => void;
  onOpenNotifications: () => void;
  onOpenEmailAccount: () => void;
  onViewEmergencyAlert?: (mc: MedicalCase) => void;
  onDismissEmergencyAlert?: () => void;
  onReplayEmergencySound?: () => void;
  previewRoleLabel?: string | null;
  onExitPreviewRole?: () => void;
  qaTestMode?: 'supervisor' | 'officer' | null;
  onToggleQaTestMode?: () => void;
}

export function TopBar({
  lang,
  pageTitle,
  unreadCount,
  hasEmergencyUnread = false,
  emergencyAlert = null,
  linkedEmail,
  hasActiveGmailSession = false,
  cloudSyncStatus = 'synced',
  isSyncingCloud = false,
  lastSyncedTime,
  onTriggerCloudSync,
  useDrawerMode,
  drawerOpen = false,
  onOpenMobileMenu,
  onOpenNotifications,
  onOpenEmailAccount,
  onViewEmergencyAlert,
  onDismissEmergencyAlert,
  onReplayEmergencySound,
  previewRoleLabel = null,
  onExitPreviewRole,
  qaTestMode = null,
  onToggleQaTestMode,
}: TopBarProps) {
  const isAr = lang === 'ar';

  const getSyncLabel = () => {
    if (isSyncingCloud || cloudSyncStatus === 'syncing') {
      return isAr ? 'جاري المزامنة...' : 'Syncing...';
    }
    if (cloudSyncStatus === 'quota') {
      return isAr ? 'حد السحابة اليومي' : 'Quota Limit';
    }
    if (cloudSyncStatus === 'offline') {
      return isAr ? 'وضع غير متصل' : 'Offline';
    }
    if (cloudSyncStatus === 'error') {
      return isAr ? 'إعادة المزامنة' : 'Retry Sync';
    }
    return isAr ? 'سحابي متصل' : 'Cloud Synced';
  };

  const getSyncTooltip = () => {
    if (cloudSyncStatus === 'quota') {
      return isAr
        ? 'تم بلوغ الحد اليومي للكتابة في Cloud Firestore (يتجدد منتصف الليل بتوقيت المحيط الهادئ) — اضغط لتحديث البيانات'
        : 'Firestore daily free write quota reached (resets midnight Pacific) — click to refresh';
    }
    if (lastSyncedTime) {
      return isAr
        ? `قاعدة البيانات السحابية متصلة — آخر مزامنة: ${lastSyncedTime}`
        : `Cloud Database Connected — Last synced at: ${lastSyncedTime}`;
    }
    return isAr
      ? 'اضغط للمزامنة الفورية مع قاعدة البيانات السحابية'
      : 'Click to trigger immediate cloud synchronization';
  };

  const hasUrgentBellState =
    unreadCount > 0 && (hasEmergencyUnread || Boolean(emergencyAlert));

  return (
    <div
      className={`no-print fixed top-0 inset-x-0 ${
        useDrawerMode ? '' : 'start-72'
      } z-[60] bg-white/95 backdrop-blur-md border-b border-[#D5DDD6] pt-[env(safe-area-inset-top)]`}
    >
      {previewRoleLabel && onExitPreviewRole && (
        <div className="bg-[#3B443B] text-white border-b border-[#4ADE80]/40 px-4 sm:px-6 py-2">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-extrabold min-w-0">
              <Eye className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />
              <span className="truncate">
                {isAr
                  ? `وضع المعاينة: ${previewRoleLabel}`
                  : `Preview Mode: ${previewRoleLabel}`}
              </span>
              <span className="hidden sm:inline text-[11px] font-semibold text-[#D6DFD7]">
                {isAr
                  ? '— لا يتم تسجيل حضور تلقائي أو تعديل التقييمات'
                  : '— Live auto check-in & evaluation edits paused'}
              </span>
            </div>
            <button
              type="button"
              onClick={onExitPreviewRole}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1B241D] text-[11px] font-black transition cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>
                {isAr ? 'العودة للدعم الفني' : 'Return to Technical Support'}
              </span>
            </button>
          </div>
        </div>
      )}
      <header className="px-3 sm:px-6 min-h-16 py-2 flex items-center justify-between gap-2.5 sm:gap-4">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          {useDrawerMode && (
            <button
              type="button"
              onClick={onOpenMobileMenu}
              aria-label={isAr ? 'فتح القائمة الجانبية' : 'Open navigation menu'}
              aria-expanded={drawerOpen}
              className="relative z-[65] pointer-events-auto touch-manipulation inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2.5 rounded-xl border border-[#D5DDD6] bg-white text-[#242B25] hover:bg-[#F4F6F4] active:bg-[#E6ECE7] shadow-2xs transition cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="text-sm sm:text-lg font-extrabold text-[#242B25] leading-snug break-words">
              {pageTitle}
            </h1>
            <p className="text-xs text-[#5A665C] truncate hidden sm:block">
              {t(lang, 'hotelName')} · {t(lang, 'floorsCoverage')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* Dual-role QA Testing Mode Switcher pill — exclusively for account 9999 */}
          {qaTestMode && onToggleQaTestMode && (
            <button
              type="button"
              onClick={onToggleQaTestMode}
              title={
                qaTestMode === 'supervisor'
                  ? 'الوضع الحالي: وضع المشرف — اضغط للتبديل إلى وضع الموظف'
                  : 'الوضع الحالي: وضع الموظف — اضغط للتبديل إلى وضع المشرف'
              }
              className={`inline-flex items-center gap-2 px-3 sm:px-3.5 py-1.5 rounded-full border-2 text-xs font-extrabold transition-all shadow-sm cursor-pointer whitespace-nowrap ${
                qaTestMode === 'supervisor'
                  ? 'bg-[#3B443B] border-[#4ADE80] text-white hover:bg-[#2F372F]'
                  : 'bg-[#4ADE80] border-[#3B443B] text-[#1A241A] hover:bg-[#3FCF74]'
              }`}
            >
              <ArrowLeftRight
                className={`w-3.5 h-3.5 shrink-0 ${
                  qaTestMode === 'supervisor' ? 'text-[#4ADE80]' : 'text-[#3B443B]'
                }`}
              />
              <span>تبديل وضع التجربة</span>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-black ${
                  qaTestMode === 'supervisor'
                    ? 'bg-[#4ADE80] text-[#1A241A]'
                    : 'bg-[#3B443B] text-[#4ADE80]'
                }`}
              >
                {qaTestMode === 'supervisor' ? 'وضع المشرف' : 'وضع الموظف'}
              </span>
            </button>
          )}

          {/* Mobile PWA Install button */}
          <PWAInstallButton lang={lang} variant="topbar" />

          {/* Real-time Cloud Sync button & live indicator */}
          <button
            type="button"
            onClick={onTriggerCloudSync}
            disabled={isSyncingCloud}
            title={getSyncTooltip()}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-extrabold transition cursor-pointer whitespace-nowrap ${
              isSyncingCloud || cloudSyncStatus === 'syncing'
                ? 'bg-[#F4F6F4] border-[#3B443B]/35 text-[#3B443B]'
                : cloudSyncStatus === 'synced'
                  ? 'bg-[#EEFBF2] border-[#4ADE80]/60 text-[#1F4D2F] hover:bg-[#DCFCE7]'
                  : cloudSyncStatus === 'offline'
                    ? 'bg-[#F4F6F4] border-[#D8DFD8] text-[#3B443B] hover:bg-[#E6ECE7]'
                    : 'bg-rose-50 border-rose-200 text-rose-800 hover:bg-rose-100'
            }`}
          >
            {isSyncingCloud || cloudSyncStatus === 'syncing' ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#3B443B]" />
            ) : cloudSyncStatus === 'synced' ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
            ) : cloudSyncStatus === 'offline' ? (
              <CloudOff className="w-3.5 h-3.5 text-[#4B5563]" />
            ) : (
              <Cloud className="w-3.5 h-3.5 text-rose-600" />
            )}
            <span className="hidden sm:inline">{getSyncLabel()}</span>
          </button>

          {/* Personal Email / Gmail Session link */}
          <button
            type="button"
            onClick={onOpenEmailAccount}
            title={
              linkedEmail
                ? `${linkedEmail}`
                : isAr
                  ? 'ربط البريد الشخصي و Gmail'
                  : 'Link Personal Gmail'
            }
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-extrabold transition cursor-pointer whitespace-nowrap ${
              hasActiveGmailSession
                ? 'bg-[#EEFBF2] border-[#4ADE80]/60 text-[#1F4D2F] hover:bg-[#DCFCE7]'
                : linkedEmail
                  ? 'bg-[#E6ECE7] border-[#C5D1C7] text-[#242B25] hover:bg-[#DAE3DC]'
                  : 'bg-[#F4F6F4] border-[#D5DDD6] text-[#3B443B] hover:bg-[#E6ECE7]'
            }`}
          >
            <Mail className="w-4 h-4 shrink-0 text-[#2D6A42]" />
            <span className="hidden md:inline">
              {linkedEmail || hasActiveGmailSession
                ? isAr
                  ? 'البريد المرتبط'
                  : 'Linked Email'
                : isAr
                  ? 'ربط Gmail'
                  : 'Link Gmail'}
            </span>
          </button>

          {/* Real-time Notification Bell with prominent pulsing red badge */}
          <button
            type="button"
            onClick={onOpenNotifications}
            aria-label={isAr ? 'الإشعارات' : 'Notifications'}
            className={`relative p-2.5 rounded-xl border transition cursor-pointer ${
              hasUrgentBellState
                ? 'border-rose-400 bg-rose-50 hover:bg-rose-100 text-rose-700 shadow-sm ring-2 ring-rose-500/25'
                : unreadCount > 0
                  ? 'border-rose-300 bg-rose-50/70 hover:bg-rose-100/80 text-rose-700'
                  : 'border-[#D5DDD6] bg-[#F4F6F4] hover:bg-[#E6ECE7] text-[#3B443B]'
            }`}
          >
            <Bell className={`w-5 h-5 ${hasUrgentBellState ? 'animate-pulse' : ''}`} />
            {unreadCount > 0 && (
              <span className="absolute -top-1.5 -end-1.5 flex items-center justify-center">
                <span className="absolute inline-flex h-full w-full rounded-full bg-rose-500 opacity-75 animate-ping" />
                <span className="relative min-w-[22px] h-[22px] px-1.5 rounded-full bg-rose-600 text-white text-[11px] font-extrabold font-mono-tabular flex items-center justify-center shadow-md border-2 border-white">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Unmistakable Top-Level Emergency Medical Case Alert Banner */}
      {emergencyAlert && (
        <div
          role="alert"
          className="bg-gradient-to-r from-rose-700 via-red-600 to-rose-700 text-white border-b-2 border-rose-900/60 px-4 sm:px-6 py-3 shadow-lg"
        >
          <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="relative flex items-center justify-center w-9 h-9 rounded-xl bg-white/15 border border-white/30 shrink-0 mt-0.5">
                <span className="absolute inset-0 rounded-xl bg-white/35 animate-ping" />
                <HeartPulse className="relative w-5 h-5 text-white" />
              </div>

              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white text-rose-700 text-[10px] font-black tracking-wide uppercase">
                    {isAr
                      ? 'تنبيه حالة إسعافية طارئة'
                      : 'EMERGENCY MEDICAL ALERT'}
                  </span>
                  <span className="font-mono-tabular text-xs font-extrabold text-rose-100">
                    {emergencyAlert.id}
                  </span>
                  {emergencyAlert.time && (
                    <span className="font-mono-tabular text-[11px] font-semibold text-rose-100/90">
                      · {emergencyAlert.time}
                    </span>
                  )}
                </div>

                <p className="text-xs sm:text-sm font-extrabold text-white leading-snug">
                  {isAr
                    ? `${getMedicalCaseTypeLabel(
                        emergencyAlert.medicalCaseType,
                        emergencyAlert.medicalCaseTypeOther,
                        'ar'
                      )} — المصاب: ${emergencyAlert.patientName} | الطابق ${emergencyAlert.floor}${
                        emergencyAlert.roomOrLocation
                          ? ` (${emergencyAlert.roomOrLocation})`
                          : ''
                      }`
                    : `${getMedicalCaseTypeLabel(
                        emergencyAlert.medicalCaseType,
                        emergencyAlert.medicalCaseTypeOther,
                        'en'
                      )} — Patient: ${emergencyAlert.patientName} | Floor ${emergencyAlert.floor}${
                        emergencyAlert.roomOrLocation
                          ? ` (${emergencyAlert.roomOrLocation})`
                          : ''
                      }`}
                </p>

                <p className="text-[11px] font-semibold text-rose-100">
                  {isAr
                    ? `التصنيف: ${getPriorityLabelOfficial(
                        emergencyAlert.caseClassification,
                        'ar'
                      )} · الإجراء: ${getMedicalActionLabel(
                        emergencyAlert.actionTaken,
                        'ar'
                      )}${emergencyAlert.createdByName ? ` · بواسطة: ${emergencyAlert.createdByName}` : ''}`
                    : `Severity: ${getPriorityLabelOfficial(
                        emergencyAlert.caseClassification,
                        'en'
                      )} · Action: ${getMedicalActionLabel(
                        emergencyAlert.actionTaken,
                        'en'
                      )}${emergencyAlert.createdByName ? ` · By: ${emergencyAlert.createdByName}` : ''}`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0 self-start md:self-center">
              {onReplayEmergencySound && (
                <button
                  type="button"
                  onClick={onReplayEmergencySound}
                  title={isAr ? 'إعادة تشغيل نغمة التنبيه' : 'Replay Alert Sound'}
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 border border-white/30 text-white text-xs font-bold transition cursor-pointer"
                >
                  <Volume2 className="w-4 h-4" />
                  <span className="hidden sm:inline">
                    {isAr ? 'الصوت' : 'Sound'}
                  </span>
                </button>
              )}

              {onViewEmergencyAlert && (
                <button
                  type="button"
                  onClick={() => onViewEmergencyAlert(emergencyAlert)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-rose-50 text-rose-700 text-xs font-extrabold shadow-sm transition cursor-pointer whitespace-nowrap"
                >
                  <Eye className="w-4 h-4" />
                  <span>{isAr ? 'عرض الحالة فوراً' : 'Quick View Case'}</span>
                </button>
              )}

              {onDismissEmergencyAlert && (
                <button
                  type="button"
                  onClick={onDismissEmergencyAlert}
                  aria-label={isAr ? 'إغلاق التنبيه' : 'Dismiss alert'}
                  className="p-2 rounded-xl border border-white/35 text-white hover:bg-rose-800/80 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
