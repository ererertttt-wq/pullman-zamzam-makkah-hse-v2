import { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowUpDown,
  Award,
  BarChart3,
  Building2,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Eye,
  FileCheck2,
  FilePlus2,
  FileWarning,
  FolderSearch,
  HardHat,
  HeartPulse,
  LayoutDashboard,
  ListTodo,
  LogOut,
  Mail,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { getLocalizedUserName, getRoleLabel, getUserRoleLabel, t } from '../i18n';
import type { Language, RouteId, UserAccount, UserRole } from '../types';
import { PWAInstallButton } from './PWAInstallButton';
import { PullmanLogo } from './PullmanLogo';

export interface NavRouteItem {
  id: RouteId;
  label: string;
  badge?: number;
}

const PREVIEWABLE_ROLES: UserRole[] = [
  'manager',
  'deputy_manager',
  'lead_supervisor',
  'supervisor',
  'safety_monitor',
  'officer',
];

interface SidebarProps {
  lang: Language;
  user: UserAccount;
  activeRoute: RouteId;
  routes: NavRouteItem[];
  mobileOpen: boolean;
  useDrawerMode: boolean;
  canSwitchPreviewRole?: boolean;
  previewRole?: UserRole | null;
  onSelectPreviewRole?: (role: UserRole | null) => void;
  onCloseMobile: () => void;
  onSelectRoute: (route: RouteId) => void;
  onOpenProfile?: () => void;
  onOpenEmailAccount: () => void;
  onSignOut: () => void;
}

const ROUTE_ICONS: Record<RouteId, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard,
  kpi: BarChart3,
  inspections: ClipboardCheck,
  tasks: ListTodo,
  reports: FilePlus2,
  reports_archive: FolderSearch,
  medical_cases: HeartPulse,
  shift_attendance: UserCheck,
  shift_handover: ArrowLeftRight,
  supervisor_daily_report: FileCheck2,
  supervisor_review: CheckCircle2,
  final_reports: FileCheck2,
  employee_performance: Award,
  oversight: ShieldCheck,
  floors: Building2,
  users: Users,
  incident_investigation: ShieldAlert,
  risk_assessment: AlertTriangle,
  active_works: HardHat,
  elevator_reports: ArrowUpDown,
  admin_minutes: FileWarning,
};

interface NavGroupConfig {
  id: string;
  labelAr: string;
  labelEn: string;
  routeIds: ReadonlyArray<RouteId>;
}

const NAV_GROUPS: ReadonlyArray<NavGroupConfig> = [
  {
    id: 'daily_work',
    labelAr: 'العمل اليومي والمتابعة',
    labelEn: 'Daily Work & Follow-Up',
    routeIds: [
      'dashboard',
      'final_reports',
      'supervisor_review',
      'active_works',
      'tasks',
      'inspections',
      'floors',
    ],
  },
  {
    id: 'reports_safety',
    labelAr: 'البلاغات والسلامة',
    labelEn: 'Reports & Safety',
    routeIds: [
      'reports',
      'elevator_reports',
      'medical_cases',
      'incident_investigation',
      'risk_assessment',
    ],
  },
  {
    id: 'shifts_handover',
    labelAr: 'الورديات والتسليم',
    labelEn: 'Shifts & Handover',
    routeIds: ['shift_attendance', 'shift_handover'],
  },
  {
    id: 'records_admin',
    labelAr: 'السجلات والإدارة',
    labelEn: 'Records & Administration',
    routeIds: [
      'supervisor_daily_report',
      'reports_archive',
      'employee_performance',
      'admin_minutes',
      'kpi',
      'oversight',
      'users',
    ],
  },
];

export function Sidebar({
  lang,
  user,
  activeRoute,
  routes,
  mobileOpen,
  useDrawerMode,
  canSwitchPreviewRole = false,
  previewRole = null,
  onSelectPreviewRole,
  onCloseMobile,
  onSelectRoute,
  onOpenProfile,
  onOpenEmailAccount,
  onSignOut,
}: SidebarProps) {
  const [isRolePreviewOpen, setIsRolePreviewOpen] = useState(false);

  const displayUserName = getLocalizedUserName(user, lang)
    .replace(/\s*\|\s*[A-Za-z][^|]*$/g, '')
    .trim();
  const initials = (displayUserName || user.name || 'PZ').trim().slice(0, 2);
  const displayDepartment = (() => {
    const raw = (user.department || '').trim();
    const cleaned = raw.replace(/\s*\|\s*[A-Za-z][^|]*$/g, '').trim();
    if (!cleaned || /^[A-Za-z\s&/-]+$/.test(cleaned)) {
      return 'إدارة السلامة والصحة المهنية';
    }
    return cleaned;
  })();

  const isDrawerVisible = !useDrawerMode || mobileOpen;

  const groupedNavSections = (() => {
    const routeMap = new Map<RouteId, NavRouteItem>();
    for (const r of routes) {
      routeMap.set(r.id, r);
    }
    const assigned = new Set<RouteId>();
    const sections = NAV_GROUPS.map((group) => {
      const items: NavRouteItem[] = [];
      for (const id of group.routeIds) {
        const match = routeMap.get(id);
        if (match) {
          items.push(match);
          assigned.add(id);
        }
      }
      return {
        id: group.id,
        label: lang === 'ar' ? group.labelAr : group.labelEn,
        items,
      };
    }).filter((sec) => sec.items.length > 0);

    // Defensive fallback: ensure no route is ever dropped if a new RouteId is added later
    const ungrouped = routes.filter((r) => !assigned.has(r.id));
    if (ungrouped.length > 0) {
      if (sections.length > 0) {
        sections[sections.length - 1].items.push(...ungrouped);
      } else {
        sections.push({
          id: 'other',
          label: lang === 'ar' ? 'السجلات والإدارة' : 'Records & Administration',
          items: ungrouped,
        });
      }
    }

    return sections;
  })();

  return (
    <>
      {useDrawerMode && mobileOpen && (
        <div
          role="button"
          tabIndex={-1}
          aria-label={lang === 'ar' ? 'إغلاق القائمة الجانبية' : 'Close navigation drawer'}
          onClick={onCloseMobile}
          className="no-print fixed inset-0 z-[75] bg-slate-950/55 backdrop-blur-[1px] pointer-events-auto touch-manipulation cursor-pointer"
        />
      )}

      <aside
        aria-hidden={useDrawerMode ? !mobileOpen : undefined}
        className={`no-print navy-surface text-white flex flex-col overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shrink-0 ${
          useDrawerMode
            ? `fixed inset-y-0 start-0 z-[80] h-full w-80 max-w-[85vw] shadow-2xl transform transition-transform duration-200 ease-out ${
                mobileOpen
                  ? 'translate-x-0 pointer-events-auto visible'
                  : '-translate-x-full rtl:translate-x-full pointer-events-none invisible'
              }`
            : 'sticky top-0 z-40 h-screen w-80 translate-x-0 pointer-events-auto'
        }`}
      >
        <div className="px-3.5 py-3 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
          <PullmanLogo variant="dark" size="sm" showDepartment />

          {useDrawerMode && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label={lang === 'ar' ? 'إغلاق القائمة' : 'Close navigation'}
              className="relative z-[85] pointer-events-auto touch-manipulation inline-flex items-center justify-center min-w-[40px] min-h-[40px] p-1.5 rounded-xl bg-white/10 hover:bg-white/20 active:bg-white/25 text-white border border-white/15 transition cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
          <div className="p-3 mx-3 mt-2.5 rounded-xl bg-white/6 border border-white/10">
            <button
              type="button"
              tabIndex={isDrawerVisible ? 0 : -1}
              onClick={() => {
                onCloseMobile();
                onOpenProfile?.();
              }}
              className="w-full text-start rounded-lg p-1 -m-1 hover:bg-white/8 transition touch-manipulation cursor-pointer group"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#4ADE80]/15 border border-[#4ADE80]/40 text-[#4ADE80] font-extrabold flex items-center justify-center text-xs shrink-0">
                  {initials}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-bold text-white truncate">
                    {displayUserName}
                  </p>
                  <p className="text-[11px] font-bold text-[#4ADE80] mt-0.5 truncate">
                    {getUserRoleLabel(lang, user)} ·{' '}
                    <span className="font-mono-tabular">{user.loginId}</span>
                  </p>
                </div>
              </div>
              <p className="text-[11px] text-[#C8D3C9] mt-1.5 truncate">
                {displayDepartment}
              </p>
              <div className="mt-1.5 flex items-center justify-between gap-1.5 text-[11px] font-extrabold text-[#4ADE80] group-hover:text-white transition">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">الملف الشخصي وإعدادات الدوام</span>
                </span>
              </div>
            </button>

            <button
              type="button"
              tabIndex={isDrawerVisible ? 0 : -1}
              onClick={() => {
                onCloseMobile();
                onOpenEmailAccount();
              }}
              className="mt-2 w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/6 hover:bg-white/12 border border-white/12 text-[11px] text-[#E6ECE7] transition touch-manipulation cursor-pointer"
            >
              <Mail className="w-3.5 h-3.5 text-[#4ADE80] shrink-0" />
              <span className="truncate font-mono-tabular">
                {user.email ? user.email : 'ربط البريد الشخصي'}
              </span>
            </button>
          </div>

          <nav className="flex flex-col px-2.5 py-2.5">
            {groupedNavSections.map((section, sectionIdx) => (
              <div
                key={section.id}
                className={
                  sectionIdx > 0
                    ? 'mt-2 pt-2 border-t border-white/10'
                    : ''
                }
              >
                <p className="px-2.5 pb-1 text-[11px] font-bold text-[#B3C2B5] tracking-wide select-none">
                  {section.label}
                </p>
                <div className="flex flex-col gap-0.5">
                  {section.items.map((route) => {
                    const Icon = ROUTE_ICONS[route.id];
                    const active = route.id === activeRoute;

                    return (
                      <button
                        key={route.id}
                        type="button"
                        tabIndex={isDrawerVisible ? 0 : -1}
                        onClick={() => {
                          onSelectRoute(route.id);
                          onCloseMobile();
                        }}
                        className={`w-full min-h-[38px] flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[13px] text-start leading-snug transition touch-manipulation cursor-pointer ${
                          active
                            ? 'bg-[#4ADE80] text-[#1B241D] font-extrabold shadow-sm'
                            : 'text-[#E6ECE7] hover:bg-white/10 hover:text-white font-semibold'
                        }`}
                      >
                        <span className="flex items-center gap-2.5 min-w-0">
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="leading-snug truncate">
                            {route.label}
                          </span>
                        </span>
                        {typeof route.badge === 'number' && route.badge > 0 && (
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[11px] font-extrabold font-mono-tabular shrink-0 ${
                              active
                                ? 'bg-[#2E362F] text-[#4ADE80]'
                                : 'bg-white/15 text-[#4ADE80]'
                            }`}
                          >
                            {route.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          {canSwitchPreviewRole && onSelectPreviewRole && (
            <div className="px-3 py-2 border-t border-white/10">
              <div className="rounded-xl bg-white/6 border border-[#4ADE80]/30 overflow-hidden">
                <div className="flex items-center justify-between gap-1">
                  <button
                    type="button"
                    tabIndex={isDrawerVisible ? 0 : -1}
                    aria-expanded={isRolePreviewOpen}
                    onClick={() => setIsRolePreviewOpen((prev) => !prev)}
                    className="flex-1 min-h-[40px] flex items-center justify-between gap-2 px-3 py-2 text-xs font-extrabold text-[#4ADE80] hover:bg-white/8 transition touch-manipulation cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <Eye className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {lang === 'ar'
                          ? 'معاينة الأدوار (الدعم الفني)'
                          : 'Role Preview (Support)'}
                      </span>
                    </span>
                    {isRolePreviewOpen ? (
                      <ChevronUp className="w-4 h-4 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 shrink-0" />
                    )}
                  </button>

                  {previewRole && (
                    <button
                      type="button"
                      tabIndex={isDrawerVisible ? 0 : -1}
                      onClick={() => {
                        onSelectPreviewRole(null);
                        onCloseMobile();
                      }}
                      className="me-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#4ADE80] text-[#1B241D] text-[11px] font-black transition touch-manipulation cursor-pointer shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>{lang === 'ar' ? 'إلغاء' : 'Reset'}</span>
                    </button>
                  )}
                </div>

                {isRolePreviewOpen && (
                  <div className="px-3 pb-3 pt-1 border-t border-white/10">
                    <div className="grid grid-cols-2 gap-2 mt-2">
                      {PREVIEWABLE_ROLES.map((r) => {
                        const isSelected = previewRole === r;
                        return (
                          <button
                            key={r}
                            type="button"
                            tabIndex={isDrawerVisible ? 0 : -1}
                            onClick={() => {
                              onSelectPreviewRole(isSelected ? null : r);
                              onCloseMobile();
                            }}
                            className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-extrabold text-center leading-snug transition touch-manipulation cursor-pointer border ${
                              isSelected
                                ? 'bg-[#4ADE80] text-[#1B241D] border-[#4ADE80] shadow-sm'
                                : 'bg-white/6 text-[#E6ECE7] border-white/10 hover:bg-white/12'
                            }`}
                          >
                            {getRoleLabel(lang, r)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="px-3 py-2.5 border-t border-white/10 space-y-2 shrink-0 bg-inherit">
          <PWAInstallButton
            lang={lang}
            variant="sidebar"
            onActionComplete={onCloseMobile}
          />
          <button
            type="button"
            tabIndex={isDrawerVisible ? 0 : -1}
            onClick={() => {
              onCloseMobile();
              onSignOut();
            }}
            className="w-full min-h-[40px] py-2 px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/25 text-xs font-extrabold flex items-center justify-center gap-2 transition touch-manipulation cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{t(lang, 'signOutButton')}</span>
          </button>
        </div>
      </aside>
    </>
  );
}
