import { formatMakkahTimestamp } from '../utils/makkahTime';
import {
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Filter,
  Layers,
  LayoutGrid,
  ListPlus,
  Map as MapIcon,
  MapPin,
  Search,
  ShieldAlert,
  Table as TableIcon,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { EscapeMapTabPanel } from '../components/EscapeMapTabPanel';
import { StatusIndicator } from '../components/StatusIndicator';
import type { TaskUpsertPayload } from './TasksView';
import { INSPECTION_TEMPLATES } from '../constants';
import { localizeZoneLabel } from '../i18n';
import { isTaskAssignedToUser } from '../storage';
import {
  isSupervisorTier,
  type HseReport,
  type HseTask,
  type Language,
  type UserAccount,
  type UserRole,
} from '../types';
import { hasSupervisorRole, isSystemAdmin } from '../utils/permissions';

interface FloorsDirectoryViewProps {
  lang: Language;
  userRole: UserRole;
  currentUser?: UserAccount | null;
  users?: UserAccount[];
  floors: string[];
  reports: HseReport[];
  tasks: HseTask[];
  onStartInspectionOnFloor: (floor: string, zone?: string) => void;
  onAssignDirectiveOnFloor: (floor: string) => void;
  onInspectReport: (reportId: string) => void;
  onCreateTask?: (payload: TaskUpsertPayload) => void | Promise<void>;
  onToast?: (msg: string, variant: 'success' | 'info' | 'warning') => void;
}

type FloorFilterCategory =
  | 'all'
  | 'inspected'
  | 'remaining'
  | 'p'
  | 'm'
  | 'guest'
  | 'active';

type ViewMode = 'grid' | 'roster' | 'escape_map';

export function FloorsDirectoryView({
  lang,
  userRole,
  currentUser,
  users = [],
  floors,
  reports,
  tasks,
  onStartInspectionOnFloor,
  onAssignDirectiveOnFloor,
  onInspectReport,
  onCreateTask,
  onToast,
}: FloorsDirectoryViewProps) {
  const [filterCategory, setFilterCategory] =
    useState<FloorFilterCategory>('all');
  const [selectedInspector, setSelectedInspector] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [selectedFloor, setSelectedFloor] = useState<string | null>(null);

  const isManagementOrSupervisor =
    isSystemAdmin(currentUser) ||
    hasSupervisorRole(currentUser) ||
    isSupervisorTier(userRole);
  const canAssignFromFloor = isManagementOrSupervisor;
  const effectiveViewMode: ViewMode =
    viewMode === 'escape_map' && !isManagementOrSupervisor ? 'grid' : viewMode;

  const taskMatchesFloor = (task: HseTask, fl: string) => {
    if (task.floors && task.floors.length > 0) {
      return task.floors.includes(fl);
    }
    return task.floor
      .split(/[،,]+/)
      .map((s) => s.trim())
      .includes(fl);
  };

  const taskAssignedToUser = (task: HseTask, userId: string) => {
    const matchedUser =
      (currentUser && currentUser.id === userId ? currentUser : null) ||
      users.find((u) => u.id === userId);
    if (matchedUser) {
      return isTaskAssignedToUser(task, matchedUser);
    }
    return (
      task.assignedToId === userId ||
      (Array.isArray(task.assignedToIds) && task.assignedToIds.includes(userId))
    );
  };

  // Role-based visible floors:
  // Supervisors & Managers see all 38 floors; Field staff see ONLY floors assigned to them via tasks
  const baseFloors = useMemo(() => {
    if (isManagementOrSupervisor) return floors;
    if (!currentUser) return [];

    const assignedSet = new Set<string>();
    tasks.forEach((tk) => {
      if (!taskAssignedToUser(tk, currentUser.id)) return;
      if (Array.isArray(tk.floors) && tk.floors.length > 0) {
        tk.floors.forEach((f) => assignedSet.add(f.trim()));
      } else if (tk.floor) {
        tk.floor
          .split(/[،,]+/)
          .map((s) => s.trim())
          .filter(Boolean)
          .forEach((f) => assignedSet.add(f));
      }
    });

    return floors.filter((fl) => assignedSet.has(fl));
  }, [isManagementOrSupervisor, floors, tasks, currentUser]);

  // Pre-calculate per-floor inspection and activity metadata
  const floorStatusMap = useMemo(() => {
    const map = new Map<
      string,
      {
        floor: string;
        allReports: HseReport[];
        inspections: HseReport[];
        tasks: HseTask[];
        latestInspection: HseReport | null;
        isInspected: boolean;
        hasPending: boolean;
        hasHighRisk: boolean;
        inspectedByMe: boolean;
        inspectorName: string;
        inspectorId: string;
        inspectionDate: string;
        inspectionZone: string;
        templateName: string;
      }
    >();

    baseFloors.forEach((fl) => {
      const flReports = reports.filter((r) => r.floor === fl);
      const flInspections = flReports
        .filter((r) => r.category === 'inspection')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const flTasks = tasks.filter((t) => taskMatchesFloor(t, fl));
      const approvedFloorTasks = flTasks
        .filter(
          (t) => t.status === 'approved' || t.status === 'approved_by_supervisor'
        )
        .sort((a, b) =>
          String(b.approvedAt || b.updatedAt || b.createdAt).localeCompare(
            String(a.approvedAt || a.updatedAt || a.createdAt)
          )
        );

      const latestInspection = flInspections[0] || null;
      const latestApprovedTask = approvedFloorTasks[0] || null;
      const isInspected = Boolean(latestInspection || latestApprovedTask);

      const hasHighRisk = flReports.some(
        (r) =>
          (r.severity === 'high' || r.severity === 'critical') &&
          r.status !== 'approved' &&
          !r.managerApprovedAt
      );
      const hasPending =
        flReports.some(
          (r) =>
            r.status !== 'approved_by_supervisor' &&
            r.status !== 'approved' &&
            !r.managerApprovedAt
        ) ||
        flTasks.some(
          (t) =>
            t.status !== 'approved_by_supervisor' && t.status !== 'approved'
        );

      const inspectedByMe = Boolean(
        currentUser &&
          ((latestInspection &&
            (latestInspection.createdById === currentUser.id ||
              latestInspection.createdByName.includes(currentUser.name))) ||
            approvedFloorTasks.some((t) => taskAssignedToUser(t, currentUser.id)))
      );

      let templateName = '';
      if (latestInspection?.inspectionTemplate) {
        const tpl = INSPECTION_TEMPLATES.find(
          (t) => t.id === latestInspection.inspectionTemplate
        );
        if (tpl) {
          templateName = lang === 'ar' ? tpl.ar : tpl.en;
        }
      } else if (latestApprovedTask) {
        templateName = latestApprovedTask.title;
      }

      const useTaskAsLatest =
        Boolean(latestApprovedTask) &&
        (!latestInspection ||
          String(
            latestApprovedTask!.approvedAt ||
              latestApprovedTask!.updatedAt ||
              latestApprovedTask!.createdAt
          ).localeCompare(latestInspection.createdAt) > 0);

      map.set(fl, {
        floor: fl,
        allReports: flReports,
        inspections: flInspections,
        tasks: flTasks,
        latestInspection,
        isInspected,
        hasPending,
        hasHighRisk,
        inspectedByMe,
        inspectorName: useTaskAsLatest
          ? latestApprovedTask?.assignedToName || ''
          : latestInspection?.createdByName || '',
        inspectorId: useTaskAsLatest
          ? latestApprovedTask?.assignedToId || ''
          : latestInspection?.createdById || '',
        inspectionDate: useTaskAsLatest
          ? latestApprovedTask?.approvedAt ||
            latestApprovedTask?.updatedAt ||
            latestApprovedTask?.createdAt ||
            ''
          : latestInspection?.createdAt || '',
        inspectionZone:
          latestInspection?.locationZone ||
          latestApprovedTask?.locationZone ||
          'Zone 1 & Zone 2',
        templateName,
      });
    });

    return map;
  }, [baseFloors, reports, tasks, currentUser, lang]);

  // Overall Coverage KPI Metrics
  const metrics = useMemo(() => {
    let inspectedTotal = 0;
    let myInspectedTotal = 0;
    let highRiskFloors = 0;

    baseFloors.forEach((fl) => {
      const data = floorStatusMap.get(fl);
      if (data?.isInspected) inspectedTotal += 1;
      if (data?.inspectedByMe) myInspectedTotal += 1;
      if (data?.hasHighRisk) highRiskFloors += 1;
    });

    const totalFloors = baseFloors.length;
    const remainingTotal = Math.max(0, totalFloors - inspectedTotal);
    const coveragePercentage =
      totalFloors > 0 ? Math.round((inspectedTotal / totalFloors) * 100) : 0;

    return {
      totalFloors,
      inspectedTotal,
      remainingTotal,
      myInspectedTotal,
      highRiskFloors,
      coveragePercentage,
    };
  }, [baseFloors, floorStatusMap]);

  // Distinct employees/inspectors for Supervisor/Manager tracking dropdown
  const activeInspectors = useMemo(() => {
    const map = new Map<string, { id: string; name: string; count: number }>();

    users.forEach((u) => {
      if (!isSystemAdmin(u) || u.id === currentUser?.id) {
        map.set(u.id, { id: u.id, name: u.name, count: 0 });
      }
    });

    floorStatusMap.forEach((meta) => {
      if (meta.isInspected && meta.inspectorId) {
        const existing = map.get(meta.inspectorId);
        if (existing) {
          existing.count += 1;
        } else {
          map.set(meta.inspectorId, {
            id: meta.inspectorId,
            name: meta.inspectorName,
            count: 1,
          });
        }
      }
    });

    return Array.from(map.values());
  }, [floorStatusMap, users, currentUser?.id]);

  // Filtered floors list
  const filteredFloors = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return baseFloors.filter((fl) => {
      const meta = floorStatusMap.get(fl);
      if (!meta) return true;

      // Search match
      if (query) {
        const matchFloor = fl.toLowerCase().includes(query);
        const matchInspector = meta.inspectorName.toLowerCase().includes(query);
        const matchTemplate = meta.templateName.toLowerCase().includes(query);
        if (!matchFloor && !matchInspector && !matchTemplate) return false;
      }

      // Employee / Inspector filter (for supervisors & managers)
      if (isManagementOrSupervisor) {
        if (selectedInspector === 'mine') {
          if (
            !meta.inspectedByMe &&
            !(currentUser && meta.tasks.some((t) => taskAssignedToUser(t, currentUser.id)))
          ) {
            return false;
          }
        } else if (selectedInspector !== 'all') {
          const inspectedByTarget = meta.inspectorId === selectedInspector;
          const assignedToTarget = meta.tasks.some((t) =>
            taskAssignedToUser(t, selectedInspector)
          );
          if (!inspectedByTarget && !assignedToTarget) return false;
        }
      }

      // Category tab filter
      if (filterCategory === 'p') return fl.startsWith('P');
      if (filterCategory === 'm') return fl.startsWith('M');
      if (filterCategory === 'guest')
        return !fl.startsWith('P') && !fl.startsWith('M');
      if (filterCategory === 'inspected') return meta.isInspected;
      if (filterCategory === 'remaining') return !meta.isInspected;
      if (filterCategory === 'active') {
        return meta.allReports.length > 0 || meta.tasks.length > 0;
      }

      return true;
    });
  }, [
    baseFloors,
    floorStatusMap,
    searchQuery,
    selectedInspector,
    filterCategory,
    isManagementOrSupervisor,
    currentUser,
  ]);

  const selectedFloorMeta = selectedFloor
    ? floorStatusMap.get(selectedFloor) || null
    : null;

  return (
    <div className="space-y-6">
      {/* Unified Dark Executive Hero Banner */}
      <div className="bg-[#3B443B] rounded-2xl p-5 sm:p-6 text-white border border-[#2E362E]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-extrabold tracking-wide text-[#4ADE80]">
              {lang === 'ar'
                ? 'التغطية الميدانية للطوابق · 38 طابقاً'
                : 'FIELD FLOOR COVERAGE · 38 LEVELS'}
            </p>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white flex items-center gap-2.5">
              <Layers className="w-6 h-6 text-[#4ADE80] shrink-0" />
              <span>
                {lang === 'ar'
                  ? 'دليل طوابق الفندق وجدول التفتيش الميداني'
                  : 'Hotel Floors Directory & Inspection Roster'}
              </span>
            </h2>
            <p className="text-xs sm:text-sm text-[#DCE5DD] leading-relaxed max-w-3xl">
              {isManagementOrSupervisor
                ? lang === 'ar'
                  ? 'متابعة إنجاز الـ 38 طابقاً لكل موظف وتحديد الطوابق المتبقية لإتمام التغطية الميدانية الشاملة لفندق بولمان زمزم مكة.'
                  : 'Monitor 38-floor inspection coverage per employee and track remaining floors for complete hotel safety compliance.'
                : lang === 'ar'
                  ? 'يعرض هذا الدليل الطوابق المسندة إليك فقط ضمن جدول المهام الميدانية لمتابعة التفتيش والإنجاز بدقة.'
                  : 'Showing only the floors assigned to you in the field tasks schedule to track your inspections clearly.'}
            </p>
          </div>

          <div className="flex items-center gap-2 self-start lg:self-auto shrink-0">
            <div className="flex items-center p-1 bg-white/10 rounded-xl border border-white/15">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-[#4ADE80] text-[#1A241A]'
                    : 'text-[#DCE5DD] hover:text-white hover:bg-white/10'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'شبكة الطوابق' : 'Grid'}</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('roster')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                  viewMode === 'roster'
                    ? 'bg-[#4ADE80] text-[#1A241A]'
                    : 'text-[#DCE5DD] hover:text-white hover:bg-white/10'
                }`}
              >
                <TableIcon className="w-3.5 h-3.5" />
                <span>{lang === 'ar' ? 'جدول المهام' : 'Roster Table'}</span>
              </button>
              {isManagementOrSupervisor && (
                <button
                  type="button"
                  onClick={() => setViewMode('escape_map')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                    viewMode === 'escape_map'
                      ? 'bg-[#4ADE80] text-[#1A241A]'
                      : 'text-[#DCE5DD] hover:text-white hover:bg-white/10'
                  }`}
                >
                  <MapIcon className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'خريطة الهروب' : 'Escape Map'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* VIEW 3: ESCAPE MAP & ROOM PHONE CHECKS (Supervisors & Safety Manager ONLY) */}
      {isManagementOrSupervisor && viewMode === 'escape_map' && (
        <EscapeMapTabPanel
          lang={lang}
          currentUser={currentUser}
          users={users}
          onCreateTask={onCreateTask}
          onToast={onToast}
        />
      )}

      {/* Coverage KPI Strip & Filters Card */}
      {!(isManagementOrSupervisor && viewMode === 'escape_map') && (
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#D8DFD8] space-y-5">
        {/* Coverage Progress Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3.5 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4]">
            <div className="flex items-center justify-between text-[#4B5563] text-[11px] font-bold">
              <span>
                {isManagementOrSupervisor
                  ? lang === 'ar'
                    ? 'إجمالي الطوابق'
                    : 'Total Floors'
                  : lang === 'ar'
                    ? 'الطوابق المسندة إليّ'
                    : 'My Assigned Floors'}
              </span>
              <Layers className="w-3.5 h-3.5 text-[#3B443B]" />
            </div>
            <p className="text-xl font-extrabold text-[#3B443B] font-mono-tabular mt-1">
              {metrics.totalFloors}
            </p>
            <p className="text-[10px] text-[#4B5563] mt-0.5">
              {isManagementOrSupervisor
                ? 'P11–P13 · M1–M2 · 01–33'
                : lang === 'ar'
                  ? 'حسب جدول المهام المسندة'
                  : 'Based on assigned tasks'}
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/60">
            <div className="flex items-center justify-between text-emerald-800 text-[11px] font-bold">
              <span>{lang === 'ar' ? 'تم تفتيشها' : 'Inspected'}</span>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            </div>
            <p className="text-xl font-extrabold text-emerald-900 font-mono-tabular mt-1">
              {metrics.inspectedTotal}{' '}
              <span className="text-xs font-semibold text-emerald-700">
                ({metrics.coveragePercentage}%)
              </span>
            </p>
            <div className="w-full bg-emerald-200/80 rounded-full h-1.5 mt-2 overflow-hidden">
              <div
                className="bg-emerald-600 h-1.5 rounded-full transition-all duration-300"
                style={{ width: `${metrics.coveragePercentage}%` }}
              />
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-[#D8DFD8] bg-[#EEF2EE]">
            <div className="flex items-center justify-between text-[#3B443B] text-[11px] font-bold">
              <span>{lang === 'ar' ? 'متبقية بحاجة فحص' : 'Remaining Floors'}</span>
              <Clock className="w-3.5 h-3.5 text-[#3B443B]" />
            </div>
            <p className="text-xl font-extrabold text-[#3B443B] font-mono-tabular mt-1">
              {metrics.remainingTotal}
            </p>
            <p className="text-[10px] text-[#4B5563] mt-0.5 font-bold">
              {lang === 'ar'
                ? 'جاهزة لبدء الجولة الميدانية'
                : 'Pending inspection rounds'}
            </p>
          </div>

          <div className="p-3.5 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4]">
            <div className="flex items-center justify-between text-[#3B443B] text-[11px] font-bold">
              <span>
                {lang === 'ar' ? 'تفتيشاتي الميدانية' : 'My Inspected Floors'}
              </span>
              <UserCheck className="w-3.5 h-3.5 text-[#16A34A]" />
            </div>
            <p className="text-xl font-extrabold text-[#3B443B] font-mono-tabular mt-1">
              {metrics.myInspectedTotal}
            </p>
            <p className="text-[10px] text-[#4B5563] mt-0.5 truncate font-semibold">
              {currentUser?.name.split('|')[0].trim() || '—'}
            </p>
          </div>
        </div>

        {/* Filter Controls Bar */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 pt-3 border-t border-[#D8DFD8]/60">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', ar: 'جميع الطوابق', en: 'All' },
                { id: 'remaining', ar: 'المتبقية', en: 'Remaining' },
                { id: 'inspected', ar: 'المفتشة ✓', en: 'Inspected ✓' },
                { id: 'p', ar: 'السفلية P', en: 'Podium (P)' },
                { id: 'm', ar: 'الميزانين M', en: 'Mezzanine M' },
                { id: 'guest', ar: 'غرف النزلاء 01–33', en: 'Guest Rooms' },
                { id: 'active', ar: 'ذات بلاغات نشطة', en: 'With Activity' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterCategory(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
                  filterCategory === tab.id
                    ? 'bg-[#3B443B] text-white border-[#3B443B]'
                    : 'bg-white text-[#3B443B] border-[#D8DFD8] hover:bg-[#F4F6F4]'
                }`}
              >
                {lang === 'ar' ? tab.ar : tab.en}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Inspector Filter (Supervisors & Managers only) */}
            {isManagementOrSupervisor && (
              <div className="flex items-center gap-1.5 bg-[#F4F6F4] border border-[#D8DFD8] rounded-xl px-2.5 py-1.5">
                <User className="w-3.5 h-3.5 text-[#3B443B] shrink-0" />
                <select
                  aria-label="Filter by inspector"
                  value={selectedInspector}
                  onChange={(e) => setSelectedInspector(e.target.value)}
                  className="bg-transparent text-xs font-bold text-[#3B443B] focus:outline-none cursor-pointer"
                >
                  <option value="all">
                    {lang === 'ar'
                      ? 'جميع الموظفين (التغطية العامة)'
                      : 'All Staff (General Coverage)'}
                  </option>
                  {currentUser && (
                    <option value="mine">
                      {lang === 'ar'
                        ? `تفتيشاتي ومهامي (${currentUser.name.split('|')[0].trim()})`
                        : `My Floors (${currentUser.name.split('|')[0].trim()})`}
                    </option>
                  )}
                  {activeInspectors.map((insp) => (
                    <option key={insp.id} value={insp.id}>
                      {insp.name.split('|')[0].trim()} ({insp.count}{' '}
                      {lang === 'ar' ? 'طابق' : 'fl'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Fast Floor Search */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={lang === 'ar' ? 'بحث عن دور...' : 'Search floor...'}
                className="w-28 sm:w-36 ps-8 pe-3 py-1.5 rounded-xl border border-[#D8DFD8] bg-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
              />
            </div>
          </div>
        </div>
      </div>
      )}

      {/* VIEW 1: INTERACTIVE FLOOR GRID */}
      {effectiveViewMode === 'grid' && (
        <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-slate-700">
              {lang === 'ar'
                ? `عرض الطوابق (${filteredFloors.length} طابق)`
                : `Floors Display (${filteredFloors.length})`}
            </h3>
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <span>{lang === 'ar' ? 'مكتمل الفحص' : 'Inspected'}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-[#3B443B]" />
                <span>{lang === 'ar' ? 'بانتظار الفحص' : 'Remaining'}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
                <span>{lang === 'ar' ? 'ملاحظة حرجة' : 'High Risk'}</span>
              </span>
            </div>
          </div>

          {filteredFloors.length === 0 ? (
            <div className="p-10 rounded-2xl border border-dashed border-slate-300 bg-slate-50 text-center space-y-2">
              <p className="text-sm font-extrabold text-slate-800">
                {!isManagementOrSupervisor && baseFloors.length === 0
                  ? lang === 'ar'
                    ? 'لا توجد طوابق مسندة إليك حالياً في جدول المهام الميدانية'
                    : 'No floors are currently assigned to you in the tasks schedule'
                  : lang === 'ar'
                    ? 'لا توجد طوابق مطابقة لخيارات البحث والتصفية الحالية'
                    : 'No floors match the current search and filter criteria'}
              </p>
              <p className="text-xs text-slate-500">
                {!isManagementOrSupervisor && baseFloors.length === 0
                  ? lang === 'ar'
                    ? 'بمجرد إسناد مهمة تفتيش إليك من المشرف أو مدير السلامة، ستظهر طوابقك هنا تلقائياً.'
                    : 'Once a supervisor or Safety Manager assigns floors to you, they will appear here automatically.'
                  : lang === 'ar'
                    ? 'جرّب تغيير الفلتر أو مسح نص البحث لعرض الطوابق.'
                    : 'Try adjusting the filters or clearing your search query.'}
              </p>
            </div>
          ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {filteredFloors.map((fl) => {
              const meta = floorStatusMap.get(fl);
              if (!meta) return null;

              return (
                <div
                  key={fl}
                  className={`group relative rounded-xl border p-3.5 flex flex-col justify-between transition-all hover:shadow-md ${
                    meta.hasHighRisk
                      ? 'border-rose-300 bg-rose-50/50 hover:border-rose-500'
                      : meta.isInspected
                        ? 'border-emerald-200 bg-emerald-50/40 hover:border-emerald-400'
                        : meta.hasPending
                          ? 'border-[#D8DFD8] bg-[#EEF2EE]/70 hover:border-[#3B443B]'
                          : 'border-[#D8DFD8] bg-white hover:border-[#3B443B]'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1.5">
                      <span className="text-xl font-extrabold font-mono-tabular text-slate-900">
                        {fl}
                      </span>
                      {meta.isInspected ? (
                        <span
                          title={meta.inspectorName}
                          className={`inline-flex items-center gap-1 text-[11px] font-extrabold px-1.5 py-0.5 rounded-md ${
                            meta.inspectedByMe
                              ? 'bg-[#EEF2EE] text-[#3B443B] border border-[#D8DFD8]'
                              : 'bg-emerald-100 text-emerald-900 border border-emerald-200'
                          }`}
                        >
                          <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                          <span>
                            {meta.inspectedByMe
                              ? lang === 'ar'
                                ? 'فحصك'
                              : 'Done by you'
                              : lang === 'ar'
                                ? 'مكتمل'
                                : 'Done'}
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold px-1.5 py-0.5 rounded-md bg-[#EEF2EE] text-[#3B443B] border border-[#D8DFD8]">
                          <Clock className="w-3 h-3 text-[#3B443B]" />
                          <span>{lang === 'ar' ? 'متبقي' : 'Pending'}</span>
                        </span>
                      )}
                    </div>

                    {meta.isInspected ? (
                      <div className="space-y-0.5 my-2">
                        <p className="text-[11px] font-bold text-slate-800 truncate">
                          {meta.inspectorName.split('|')[0].trim()}
                        </p>
                        <p className="text-[10px] text-slate-500 font-mono-tabular">
                          {meta.inspectionDate.slice(5, 16).replace('T', ' ')}
                        </p>
                        {meta.inspectionZone && (
                          <p className="text-[10px] font-semibold text-[#3B443B] truncate">
                            {localizeZoneLabel(lang, meta.inspectionZone)}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="my-3 text-[11px] text-slate-400 font-semibold">
                        {lang === 'ar' ? 'بانتظار التفتيش' : 'Awaiting inspection'}
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-slate-200/70 space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-semibold text-slate-500">
                      <span>{meta.allReports.length} {lang === 'ar' ? 'بلاغ' : 'rpt'}</span>
                      <span>{meta.tasks.length} {lang === 'ar' ? 'مهمة' : 'tsk'}</span>
                    </div>

                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => setSelectedFloor(fl)}
                        className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold transition cursor-pointer text-center"
                      >
                        {lang === 'ar' ? 'الملف' : 'Profile'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartInspectionOnFloor(fl, meta.inspectionZone)}
                        className="px-2 py-1 rounded-lg navy-surface text-white text-[11px] font-extrabold transition cursor-pointer text-center hover:opacity-90"
                      >
                        {lang === 'ar' ? 'تفتيش' : 'Inspect'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          )}
        </div>
      )}

      {/* VIEW 2: OPERATIONAL SCHEDULE & ROSTER TABLE */}
      {effectiveViewMode === 'roster' && (
        <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200 space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                {lang === 'ar'
                  ? 'الجدول التشغيلي لمتابعة تفتيش الطوابق'
                  : 'Floor Inspection Roster & Schedule'}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {lang === 'ar'
                  ? 'بيانات دقيقة لكل دور توضح المفتش، وقت الإنجاز، النطاق المفتش، والإجراء المباشر.'
                  : 'Detailed per-floor roster showing inspector, timestamp, zone coverage, and actions.'}
              </p>
            </div>
            <span className="text-xs font-bold text-slate-600 bg-slate-100 px-3 py-1.5 rounded-xl font-mono-tabular">
              {filteredFloors.length} / {baseFloors.length}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-start text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-extrabold text-slate-600">
                  <th className="py-3 px-3.5 text-start">{lang === 'ar' ? 'الطابق' : 'Floor'}</th>
                  <th className="py-3 px-3.5 text-start">{lang === 'ar' ? 'الموقع / النطاق' : 'Zone'}</th>
                  <th className="py-3 px-3.5 text-start">{lang === 'ar' ? 'حالة التفتيش' : 'Status'}</th>
                  <th className="py-3 px-3.5 text-start">{lang === 'ar' ? 'المفتش المسؤول' : 'Inspector'}</th>
                  <th className="py-3 px-3.5 text-start">{lang === 'ar' ? 'تاريخ ووقت الفحص' : 'Last Inspection'}</th>
                  <th className="py-3 px-3.5 text-start">{lang === 'ar' ? 'النموذج المعتمد' : 'Template'}</th>
                  <th className="py-3 px-3.5 text-start">{lang === 'ar' ? 'الإجراء الميداني' : 'Action'}</th>
                </tr>
              </thead>
              <tbody>
                {filteredFloors.length === 0 && (
                  <tr>
                    <td
                      colSpan={7}
                      className="py-10 px-4 text-center text-xs font-bold text-slate-500"
                    >
                      {!isManagementOrSupervisor && baseFloors.length === 0
                        ? lang === 'ar'
                          ? 'لا توجد طوابق مسندة إليك حالياً في جدول المهام الميدانية.'
                          : 'No floors are currently assigned to you.'
                        : lang === 'ar'
                          ? 'لا توجد طوابق مطابقة للتصفية الحالية.'
                          : 'No matching floors found.'}
                    </td>
                  </tr>
                )}
                {filteredFloors.map((fl) => {
                  const meta = floorStatusMap.get(fl);
                  if (!meta) return null;

                  return (
                    <tr
                      key={fl}
                      className="border-b border-slate-100 hover:bg-slate-50/80 transition"
                    >
                      <td className="py-3 px-3.5 font-mono-tabular font-extrabold text-base text-slate-900">
                        {fl}
                      </td>
                      <td className="py-3 px-3.5 text-xs font-bold text-slate-700">
                        {meta.inspectionZone
                          ? localizeZoneLabel(lang, meta.inspectionZone)
                          : 'Zone 1 & Zone 2'}
                      </td>
                      <td className="py-3 px-3.5">
                        {meta.isInspected ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-50 border border-emerald-200 text-emerald-800">
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span>
                              {meta.inspectedByMe
                                ? lang === 'ar'
                                  ? 'أنجزت تفتيشه ✓'
                                  : 'Done by you ✓'
                                : lang === 'ar'
                                  ? 'مكتمل الفحص ✓'
                                  : 'Inspected ✓'}
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-[#EEF2EE] border border-[#D8DFD8] text-[#3B443B]">
                            <Clock className="w-3.5 h-3.5 text-[#3B443B]" />
                            <span>
                              {lang === 'ar' ? 'بانتظار التفتيش' : 'Awaiting'}
                            </span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3.5 text-xs font-bold text-slate-900">
                        {meta.inspectorName ? (
                          <div className="flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-slate-400" />
                            <span>{meta.inspectorName.split('|')[0].trim()}</span>
                          </div>
                        ) : (
                          <span className="text-slate-400 font-normal">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3.5 text-xs font-mono-tabular text-slate-600">
                        {meta.inspectionDate
                          ? formatMakkahTimestamp(meta.inspectionDate)
                          : '—'}
                      </td>
                      <td className="py-3 px-3.5 text-xs text-slate-700 font-semibold truncate max-w-xs">
                        {meta.templateName || (meta.isInspected ? (lang === 'ar' ? 'جولة عامة' : 'General') : '—')}
                      </td>
                      <td className="py-3 px-3.5">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onStartInspectionOnFloor(fl, meta.inspectionZone)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg navy-surface text-white text-xs font-extrabold cursor-pointer hover:opacity-90"
                          >
                            <ClipboardCheck className="w-3.5 h-3.5 text-[#4ADE80]" />
                            <span>{lang === 'ar' ? 'بدء التفتيش' : 'Inspect'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setSelectedFloor(fl)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                          >
                            {lang === 'ar' ? 'التفاصيل' : 'Details'}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* DETAILED SAFETY PROFILE MODAL FOR SELECTED FLOOR */}
      {selectedFloor && selectedFloorMeta && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl navy-surface flex items-center justify-center text-[#4ADE80] font-black text-sm">
                  {selectedFloor}
                </span>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    {lang === 'ar'
                      ? `ملف السلامة — الطابق ${selectedFloor}`
                      : `Safety Profile — Floor ${selectedFloor}`}
                  </h3>
                  <p className="text-[11px] text-slate-500 font-semibold">
                    {selectedFloorMeta.isInspected
                      ? lang === 'ar'
                        ? `تم الفحص بواسطة ${selectedFloorMeta.inspectorName.split('|')[0].trim()} (${selectedFloorMeta.inspectionDate.slice(0, 10)})`
                        : `Inspected by ${selectedFloorMeta.inspectorName.split('|')[0].trim()}`
                      : lang === 'ar'
                        ? 'لم يتم تفتيش هذا الدور بعد'
                        : 'Not inspected yet'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedFloor(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              {/* Status summary banner */}
              <div
                className={`p-4 rounded-xl border flex items-center justify-between gap-3 ${
                  selectedFloorMeta.isInspected
                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                    : 'border-[#D8DFD8] bg-[#EEF2EE] text-[#3B443B]'
                }`}
              >
                <div className="flex items-center gap-2.5 text-xs font-bold">
                  {selectedFloorMeta.isInspected ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                  ) : (
                    <Clock className="w-5 h-5 text-[#3B443B] shrink-0" />
                  )}
                  <div>
                    <p className="font-extrabold">
                      {selectedFloorMeta.isInspected
                        ? lang === 'ar'
                          ? 'الطابق مكتمل التفتيش'
                          : 'Floor Fully Inspected'
                        : lang === 'ar'
                          ? 'الطابق بانتظار التفتيش الميداني'
                          : 'Floor Awaiting Inspection'}
                    </p>
                    <p className="text-[11px] opacity-80">
                      {selectedFloorMeta.templateName || (lang === 'ar' ? 'فحص شامل' : 'General Check')}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const target = selectedFloor;
                    setSelectedFloor(null);
                    onStartInspectionOnFloor(target, selectedFloorMeta.inspectionZone);
                  }}
                  className="px-3 py-1.5 rounded-lg navy-surface text-white text-xs font-extrabold cursor-pointer"
                >
                  {selectedFloorMeta.isInspected
                    ? lang === 'ar'
                      ? 'تحديث الفحص'
                      : 'Re-Inspect'
                    : lang === 'ar'
                      ? 'بدء التفتيش الآن'
                      : 'Inspect Now'}
                </button>
              </div>

              {/* Reports list */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-extrabold text-slate-700">
                  {lang === 'ar'
                    ? `سجلات التفتيش والبلاغات (${selectedFloorMeta.allReports.length})`
                    : `Inspection Reports & Incidents (${selectedFloorMeta.allReports.length})`}
                </h4>
                {selectedFloorMeta.allReports.length === 0 ? (
                  <p className="text-xs text-slate-400 p-3 rounded-xl bg-slate-50 border border-slate-100">
                    {lang === 'ar'
                      ? 'لا توجد بلاغات مسجلة لهذا الطابق.'
                      : 'No reports recorded for this floor.'}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedFloorMeta.allReports.map((r) => (
                      <div
                        key={r.id}
                        className="p-3 rounded-xl border border-slate-200 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-slate-900 truncate">
                            <span className="font-mono-tabular text-[#3B443B] me-1.5">
                              {r.id}
                            </span>
                            {r.title}
                          </p>
                          <div className="mt-1 flex items-center gap-2">
                            <StatusIndicator status={r.status} lang={lang} />
                            <span className="text-[10px] text-slate-400 font-mono-tabular">
                              {r.createdAt.slice(0, 10)}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedFloor(null);
                            onInspectReport(r.id);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800 cursor-pointer shrink-0"
                        >
                          {lang === 'ar' ? 'عرض' : 'View'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Tasks list */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-extrabold text-slate-700">
                  {lang === 'ar'
                    ? `المهام الميدانية المسندة (${selectedFloorMeta.tasks.length})`
                    : `Assigned Tasks (${selectedFloorMeta.tasks.length})`}
                </h4>
                {selectedFloorMeta.tasks.length === 0 ? (
                  <p className="text-xs text-slate-400 p-3 rounded-xl bg-slate-50 border border-slate-100">
                    {lang === 'ar'
                      ? 'لا توجد مهام مسندة لهذا الطابق.'
                      : 'No tasks assigned for this floor.'}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {selectedFloorMeta.tasks.map((tk) => (
                      <div
                        key={tk.id}
                        className="p-3 rounded-xl border border-slate-200 space-y-1"
                      >
                        <p className="text-xs font-extrabold text-slate-900">
                          <span className="font-mono-tabular text-[#3B443B] me-1.5">
                            {tk.id}
                          </span>
                          {tk.title}
                        </p>
                        <div className="flex items-center justify-between text-xs">
                          <StatusIndicator
                            status={tk.status}
                            lang={lang}
                            isSupervisorDirect={
                              tk.status === 'approved' && !tk.managerApprovedAt
                            }
                          />
                          <span className="text-[11px] text-slate-500 font-semibold">
                            {tk.assignedToName.split('|')[0].trim()}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setSelectedFloor(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer"
              >
                {lang === 'ar' ? 'إغلاق' : 'Close'}
              </button>

              {canAssignFromFloor && (
                <button
                  type="button"
                  onClick={() => {
                    const target = selectedFloor;
                    setSelectedFloor(null);
                    onAssignDirectiveOnFloor(target);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[#D8DFD8] bg-white hover:bg-[#F4F6F4] text-[#3B443B] text-xs font-bold cursor-pointer"
                >
                  <ListPlus className="w-4 h-4 text-[#3B443B]" />
                  <span>
                    {lang === 'ar'
                      ? `إصدار توجيه للدور ${selectedFloor}`
                      : `Issue Directive for ${selectedFloor}`}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  const target = selectedFloor;
                  setSelectedFloor(null);
                  onStartInspectionOnFloor(target, selectedFloorMeta.inspectionZone);
                }}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-xs font-extrabold cursor-pointer"
              >
                <ClipboardCheck className="w-4 h-4 text-[#1A241A]" />
                <span>
                  {lang === 'ar'
                    ? `بدء تفتيش الطابق ${selectedFloor}`
                    : `Inspect Floor ${selectedFloor}`}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
