import {
  Building2,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Edit3,
  Eye,
  Layers,
  ListTodo,
  Lock,
  MessageCircle,
  Play,
  Plus,
  RotateCcw,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  Wand2,
  X,
} from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { MonthScopeToggle } from '../components/MonthScopeToggle';
import {
  QuickVacantRoomCheckModal,
  type QuickVacantRoomCheckPayload,
} from '../components/QuickVacantRoomCheckModal';
import { SeverityIndicator, StatusIndicator } from '../components/StatusIndicator';
import { StructuredHotelLocationPicker } from '../components/StructuredHotelLocationPicker';
import { SuperAdminRecordActions } from '../components/SuperAdminRecordActions';
import { TaskAssigneeConfirmationsPanel } from '../components/TaskAssigneeConfirmationsPanel';
import { UnifiedPngShareModal } from '../components/UnifiedPngShareModal';
import {
  FLOOR_ZONES,
  HOTEL_AREAS,
  TASK_INSPECTION_FREQUENCIES,
  getInspectionFrequencyLabel,
  inferTaskInspectionFrequency,
} from '../constants';
import { getRoleLabel, getShiftLabel, localizeAreaLabel, localizeZoneLabel } from '../i18n';
import {
  isTaskAssignedToUser,
  normalizeInput,
  resolveTaskAssigneeUserIds,
} from '../storage';
import { subscribeFloorRoomMapCheck } from '../services/firestoreSync';
import {
  getCurrentRiyadhMonthKey,
  matchesTaskMonthScope,
  type MonthScopeMode,
} from '../utils/monthScope';
import {
  type EscapeMapStatus,
  type FloorRoomMapDoc,
  type HotelAreaOption,
  type HseReport,
  type HseTask,
  type InspectionFrequencyKey,
  type Language,
  type NoteDeliveryChannel,
  type RoomMapCheckTaskMeta,
  type RoomPhoneStatus,
  type SeverityLevel,
  type ShiftAttendanceRecord,
  type ShiftType,
  type UserAccount,
} from '../types';
import {
  CORRIDORS_FLOOR_AREA,
  CUSTOM_LOCATION_AREA_VALUE,
  HOTEL_LOCATION_FLOORS,
  type StructuredHotelLocationValue,
  formatStructuredHotelLocation,
  getAvailableAreasForFloor,
  isTechnicalRoomArea,
  resolveStructuredAreaName,
  stripParkingHotelAreas,
  validateStructuredHotelLocation,
} from '../utils/hotelLocationConfig';
import {
  buildRoomMapSummaryNote,
  formatRoomCheckAuditDetails,
  getRoomNumbersForFloor,
  getRoomOrFacilityDisplayLabel,
  getVerifiedFloorRoomEntry,
  isRoomEntryIssue,
} from '../utils/roomMapConfig';
import {
  getDeduplicatedShiftEntries,
  isAttendanceExcludedEntry,
  isOnDutyAttendanceEntry,
  isPresentEntry,
  matchesAttendanceEntryUser,
} from '../utils/attendanceHelpers';
import {
  type AutoDistributionAssignment,
  type AutoTaskConfig,
  type SequentialFloorAssignment,
  buildSequentialFloorDistributionPreview,
  buildShiftAutoDistributionPreview,
  getAlreadyAssignedFloorsInShift,
  getDefaultAutoTaskConfig,
  getNextSequentialFloors,
  isConfirmedOnDutyEntry,
  PREVENTIVE_AUTO_TASK_TEMPLATES,
  resolveActiveShiftOfficers,
  SEQUENTIAL_INSPECTION_PRESETS,
} from '../utils/autoTaskDistributor';
import {
  detectActiveShift,
  formatMakkahTimestamp,
  getMakkahTodayDateStr,
  getOperationalDateForShift,
  getOperationalShiftDate,
} from '../utils/makkahTime';
import {
  pickRotatingTaskCompletionAppreciation,
  TASK_COMPLETION_QUICK_NOTES,
} from '../utils/motivationalMessages';
import {
  canUnlockApprovedRecord,
  getOperationalStaffUsers,
  hasSupervisorRole,
  isExclusiveSafetyManager,
  isQaTestAccount,
  isRecordLockedAfterApproval,
  isSafetyManagerAccount,
  isSupportAccount,
  isSystemAdmin,
  isTechSupport,
} from '../utils/permissions';
import { generateTaskCardBlob } from '../utils/pullmanCardEngine';
import { isRiskAssessmentTask } from '../utils/riskAssessmentConfig';
import {
  getTaskConfirmationProgress,
  hasUserConfirmedTask,
  isTaskOpenForUser,
} from '../utils/taskConfirmations';
import { buildTaskWhatsAppText } from '../utils/whatsappTemplates';

export type TaskStatusFilter =
  | 'all'
  | 'open_pending'
  | 'open'
  | 'completed_by_staff'
  | 'pending_supervisor'
  | 'approved_by_supervisor';

export interface PrefilledDirective {
  floor: string;
  area?: string;
  title?: string;
  priority?: SeverityLevel;
  instructions?: string;
}

export interface TaskUpsertPayload {
  title: string;
  inspectionFrequency?: InspectionFrequencyKey;
  floors: string[];
  locationZone: string;
  area: string;
  priority: SeverityLevel;
  shift: ShiftType;
  assignedToIds: string[];
  dueDate: string;
  instructions: string;
  deliveryChannel?: NoteDeliveryChannel;
  taskKind?: 'risk_assessment' | 'general';
  roomMapCheckTask?: RoomMapCheckTaskMeta;
}

interface TasksViewProps {
  lang: Language;
  user: UserAccount;
  users: UserAccount[];
  floors: string[];
  hotelAreas?: HotelAreaOption[];
  canManageHotelAreas?: boolean;
  onOpenManageHotelAreas?: () => void;
  tasks: HseTask[];
  reports?: HseReport[];
  shiftAttendances?: ShiftAttendanceRecord[];
  autoTaskConfig?: AutoTaskConfig;
  onSaveAutoTaskConfig?: (config: AutoTaskConfig) => void | Promise<void>;
  onAutoDistributeTasks?: (
    assignments: AutoDistributionAssignment[]
  ) => Promise<{ createdCount: number }> | void;
  onSequentialFloorDistribute?: (payload: {
    assignments: SequentialFloorAssignment[];
    lastFloorInBatch: string | null;
    nextOfficerOffset: number;
  }) => Promise<{ createdCount: number }> | void;
  prefilledDirective?: PrefilledDirective | null;
  onClearPrefilledDirective?: () => void;
  initialStatusFilter?: TaskStatusFilter | null;
  onConsumeInitialStatusFilter?: () => void;
  onCreateTask: (payload: TaskUpsertPayload) => void | Promise<void>;
  onUpdateTask: (taskId: string, payload: TaskUpsertPayload) => void | Promise<void>;
  onStartTask?: (taskId: string) => void | Promise<void>;
  onCompleteTask: (
    taskId: string,
    completionNotes: string,
    photos: string[],
    roomMapResults?: Record<
      string,
      { map: EscapeMapStatus; phone: RoomPhoneStatus }
    >
  ) => void | Promise<void>;
  onApproveTask?: (taskId: string, note: string) => void | Promise<void>;
  onReturnTask?: (taskId: string, note: string) => void | Promise<void>;
  onOpenRiskAssessmentForTask?: (task: HseTask) => void;
  onOpenLinkedRiskAssessment?: (assessmentId: string) => void;
  onQuickVacantRoomCheck?: (
    payload: QuickVacantRoomCheckPayload
  ) => Promise<{ ok: boolean; error?: string }>;
  onResetRoomCheck?: (
    floor: string,
    roomKey: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onPreviewPhoto?: (src: string) => void;
  onToast?: (msg: string, variant: 'success' | 'info' | 'warning') => void;
  canManageRecords?: boolean;
  onAdminEditTask?: (task: HseTask) => void;
  onAdminDeleteTask?: (task: HseTask) => void;
}

const SHIFT_OPTIONS: Array<{
  id: ShiftType;
  ar: string;
  en: string;
  hours: string;
}> = [
  { id: 'morning', ar: 'الوردية الصباحية', en: 'Morning Shift', hours: '07:00 - 15:00' },
  { id: 'evening', ar: 'الوردية المسائية', en: 'Evening Shift', hours: '15:00 - 23:00' },
  { id: 'night', ar: 'الوردية الليلية', en: 'Night Shift', hours: '23:00 - 07:00' },
];

type TaskRequestTypeKey =
  | ''
  | 'inspection'
  | 'risk_assessment'
  | 'observation_followup'
  | 'site_securing'
  | 'preventive_tour'
  | 'corrective_action'
  | 'handover_audit';

interface TaskRequestTemplate {
  key: Exclude<TaskRequestTypeKey, ''>;
  labelAr: string;
  labelEn: string;
  instructionAr: string;
  instructionEn: string;
}

const TASK_REQUEST_TEMPLATES: TaskRequestTemplate[] = [
  {
    key: 'inspection',
    labelAr: 'فحص',
    labelEn: 'Inspection',
    instructionAr:
      'يرجى التوجه للموقع المحدد وتنفيذ بنود الفحص المعتمدة ورفع التقرير فور الانتهاء.',
    instructionEn:
      'Please proceed to the designated location, complete the approved inspection checklist items, and submit the report immediately upon completion.',
  },
  {
    key: 'risk_assessment',
    labelAr: 'إجراء تقييم مخاطر HSE',
    labelEn: 'Conduct HSE Risk Assessment',
    instructionAr:
      'يرجى فتح شاشة «تقييم المخاطر (HSE)» وتنفيذ تقييم مخاطر وفق مصفوفة 5×5 وتحديد تدابير السيطرة والتحكم للموقع والنشاط المحددين ثم حفظه للرفع والاعتماد.',
    instructionEn:
      'Please open the HSE Risk Assessment screen, complete the 5x5 risk assessment and control plan for the specified location and activity, and save it for approval.',
  },
  {
    key: 'observation_followup',
    labelAr: 'متابعة ملاحظة',
    labelEn: 'Observation Follow-up',
    instructionAr:
      'يرجى متابعة الملاحظة المرصودة في الموقع والتأكد من معالجتها بالكامل وإغلاقها مع توثيق الوضع بالصور.',
    instructionEn:
      'Please follow up on the logged observation at the location, verify complete resolution and closure, and document the status with photos.',
  },
  {
    key: 'site_securing',
    labelAr: 'تأمين موقع',
    labelEn: 'Site Securing',
    instructionAr:
      'يرجى التواجد في الموقع المحدد وتطبيق اشتراطات السلامة وتأمين المسارات واللوحات الإرشادية طوال فترة العمل.',
    instructionEn:
      'Please remain on-site at the specified location, enforce safety requirements, and secure pathways and warning signage throughout the work period.',
  },
  {
    key: 'preventive_tour',
    labelAr: 'جولة وقائية',
    labelEn: 'Preventive Tour',
    instructionAr:
      'يرجى تنفيذ جولة ميدانية في الطوابق والمناطق المحددة ورصد أي عوائق أو مخالفات سلامة ومعالجتها فوراً.',
    instructionEn:
      'Please carry out a preventive field tour across the assigned floors and zones, identify any obstructions or safety violations, and address them immediately.',
  },
  {
    key: 'corrective_action',
    labelAr: 'إجراء تصحيحي',
    labelEn: 'Corrective Action',
    instructionAr:
      'يرجى تنفيذ الإجراء التصحيحي المطلوب وفق معايير السلامة المعتمدة وإشعار الإدارة فور الإنجاز.',
    instructionEn:
      'Please execute the required corrective action in accordance with approved HSE standards and notify management upon completion.',
  },
  {
    key: 'handover_audit',
    labelAr: 'استلام وتدقيق',
    labelEn: 'Handover & Audit',
    instructionAr:
      'يرجى مراجعة وتدقيق العهدة والسجلات في الموقع المحدد والتأكد من اكتمال الجاهزية التشغيلية.',
    instructionEn:
      'Please review and audit equipment custody and logs at the specified location and verify full operational readiness.',
  },
];

type SupervisorPresetFrequency = 'daily' | 'weekly' | 'monthly';
type TaskPresetAudience = 'staff' | 'supervisor';

interface ReadyTaskPreset {
  id: string;
  audience: TaskPresetAudience;
  frequency: SupervisorPresetFrequency;
  title: string;
  target: string;
  instructions: string;
}

const PRESET_AUDIENCE_OPTIONS: ReadonlyArray<{
  key: TaskPresetAudience;
  label: string;
}> = [
  { key: 'staff', label: 'مهام الموظفين' },
  { key: 'supervisor', label: 'مهام المشرفين' },
];

const SUPERVISOR_PRESET_FILTERS: ReadonlyArray<{
  key: SupervisorPresetFrequency;
  label: string;
}> = [
  { key: 'daily', label: 'يومي' },
  { key: 'weekly', label: 'أسبوعي' },
  { key: 'monthly', label: 'شهري' },
];

const READY_TASK_PRESETS: ReadonlyArray<ReadyTaskPreset> = [
  // ======================== مهام الموظفين ========================
  // يومي
  {
    id: 'staff-daily-panels-exits',
    audience: 'staff',
    frequency: 'daily',
    title: 'فحص يومي: اللوحات والمخارج والطفايات والإسعافات',
    target: 'تغطية 100% من النطاق المحدد',
    instructions:
      'يرجى فحص لوحات الإنذار ومخارج الطوارئ والطفايات وصناديق الإسعافات الأولية في النطاق المحدد.\nالهدف: تغطية 100% من النطاق المحدد.\nاكتب أرقام الطوابق وأي ملاحظة قبل إغلاق المهمة.',
  },
  {
    id: 'staff-daily-floor-tour',
    audience: 'staff',
    frequency: 'daily',
    title: 'جولة ميدانية في الطوابق المحددة',
    target: 'جولتان أو 3 طوابق',
    instructions:
      'يرجى تنفيذ جولة ميدانية شاملة في الطوابق المحددة والتأكد من خلو الممرات ومخارج الطوارئ من العوائق.\nالهدف: جولتان أو 3 طوابق.\nاكتب أسماء الطوابق والملاحظات قبل إغلاق المهمة.',
  },
  // أسبوعي
  {
    id: 'staff-weekly-service-rooms',
    audience: 'staff',
    frequency: 'weekly',
    title: 'فحص أسبوعي: غرف الخدمات والمحابس وأبواب الحريق والمستودعات',
    target: '100% من غرف النطاق المحدد',
    instructions:
      'يرجى فحص غرف الخدمات والمحابس وأبواب الحريق والمستودعات والتأكد من سلامتها وخلوها من العوائق أو التخزين غير المسموح.\nالهدف: 100% من غرف النطاق المحدد.\nاكتب عدد الغرف المفحوصة والملاحظات قبل الإغلاق.',
  },
  {
    id: 'staff-weekly-shared-podium',
    audience: 'staff',
    frequency: 'weekly',
    title: 'جولة الطوابق المشتركة (P11–P13)',
    target: '3 طوابق كاملة',
    instructions:
      'يرجى المرور على الطوابق المشتركة (P11 وP12 مطعم العنبر وP13) للتأكد من سلامة المخارج والطفايات وعدم وجود روائح أو دخان قادم من الجهة الخارجية.\nالهدف: 3 طوابق كاملة.\nاكتب حالة كل طابق قبل الإغلاق.',
  },
  {
    id: 'staff-weekly-main-kitchen',
    audience: 'staff',
    frequency: 'weekly',
    title: 'جولة المطبخ الرئيسي (M1)',
    target: 'جولة واحدة كاملة',
    instructions:
      'يرجى التشييك الميداني على المطبخ الرئيسي (M1) للتأكد من خلو الممرات ومخارج الطوارئ من العوائق وصلاحية الطفايات وعدم وجود مخاطر انزلاق أو كهرباء مكشوفة.\nالهدف: جولة واحدة كاملة.\nاكتب عدد الملاحظات المسجّلة قبل الإغلاق.',
  },
  // شهري
  {
    id: 'staff-monthly-extinguishers-hoses',
    audience: 'staff',
    frequency: 'monthly',
    title: 'فحص شهري: وزن الطفايات وإضاءة المخارج وخراطيم الإطفاء',
    target: '100% من نقاط النطاق المحدد',
    instructions:
      'يرجى فحص وزن وضغط الطفايات وإضاءة المخارج (EXIT) وخراطيم الإطفاء في النطاق المحدد والتأكد من جاهزيتها.\nالهدف: 100% من نقاط النطاق المحدد.\nاكتب عدد النقاط المفحوصة وأي ملاحظة صيانة قبل الإغلاق.',
  },
  {
    id: 'staff-monthly-escape-maps',
    audience: 'staff',
    frequency: 'monthly',
    title: 'فحص خرائط الإخلاء في الغرف (01–33)',
    target: 'طابقان أو 30 غرفة',
    instructions:
      'يرجى فحص خرائط الإخلاء داخل الغرف في الطوابق المحددة (01–33 فقط، بدون P12) والتأكد من ثباتها ووضوحها ومطابقتها لاتجاه الغرفة ومخارج الطوارئ.\nالهدف: طابقان أو 30 غرفة.\nاكتب عدد الغرف المفحوصة وأرقام المحتاجة استبدالاً قبل الإغلاق.',
  },
  {
    id: 'staff-monthly-electrical-fm200',
    audience: 'staff',
    frequency: 'monthly',
    title: 'فحص غرف الكهرباء (FM-200)',
    target: '100% من غرف النطاق المحدد',
    instructions:
      'يرجى المرور على غرف الكهرباء في النطاق المحدد والتأكد من سلامة لوحة نظام (FM-200) ومؤشرات الضغط وخلو الغرف من أي تخزين أو عوائق.\nالهدف: 100% من غرف النطاق المحدد.\nاكتب أرقام الطوابق والغرف المفحوصة قبل الإغلاق.',
  },
  // ======================== مهام المشرفين ========================
  // يومي
  {
    id: 'sup-daily-distribute-motivate',
    audience: 'supervisor',
    frequency: 'daily',
    title: 'توزيع العمل وتحفيز فريق الوردية',
    target: 'توزيع 100% من فريق الوردية',
    instructions:
      'يرجى مراجعة تسليم الوردية السابقة، وتوزيع المهام والعمل بوضوح على كل موظف حسب الطوابق، وتحفيز الفريق لبدء الجولات في وقتها.\nالهدف: توزيع 100% من فريق الوردية.\nاكتب عدد الموزّعين والمهام المرسلة لهم قبل الإغلاق.',
  },
  {
    id: 'sup-daily-followup-pending',
    audience: 'supervisor',
    frequency: 'daily',
    title: 'متابعة إنجاز الموظفين والبلاغات المعلّقة',
    target: 'إغلاق أو تصعيد 100% من المعلّق',
    instructions:
      'يرجى متابعة تقدم الموظفين خلال الوردية، وتشجيعهم على إغلاق الجولات والبلاغات المعلّقة أولاً بأول، وتصعيد الحالات الحرجة لمدير السلامة.\nالهدف: إغلاق أو تصعيد 100% من المعلّق.\nاكتب عدد المهام والبلاغات التي أُنجزت قبل الإغلاق.',
  },
  {
    id: 'sup-daily-active-works',
    audience: 'supervisor',
    frequency: 'daily',
    title: 'متابعة الأعمال الجارية والمقاولين',
    target: '100% من المواقع النشطة',
    instructions:
      'يرجى المرور على مواقع الأعمال الجارية خلال ورديتك وتوجيه الموظفين لمتابعة التزام المقاولين باشتراطات السلامة وتحديث الحالة في التطبيق.\nالهدف: 100% من المواقع النشطة.\nاكتب عدد المواقع المتابَعة قبل الإغلاق.',
  },
  // أسبوعي
  {
    id: 'sup-weekly-motivate-performance',
    audience: 'supervisor',
    frequency: 'weekly',
    title: 'تحفيز ومتابعة الأداء الأسبوعي للفريق',
    target: 'مراجعة 100% من أفراد الفريق',
    instructions:
      'يرجى مراجعة إنجاز كل موظف خلال الأسبوع، وشكر المتميزين وتحفيز الفريق على تحسين سرعة وجودة التقارير، ومساعدة من لديه مهام متأخرة.\nالهدف: مراجعة 100% من أفراد الفريق.\nاكتب أبرز نقاط التحسن والملاحظات قبل الإغلاق.',
  },
  {
    id: 'sup-weekly-recurring-faults',
    audience: 'supervisor',
    frequency: 'weekly',
    title: 'متابعة الأعطال والبلاغات المتكررة',
    target: 'حصر كل عطل تكرر مرتين فأكثر',
    instructions:
      'يرجى حصر أي عطل أو إنذار متكرر خلال الأسبوع والتنسيق مع الجهة المعنية (الصيانة / قسم الحريق) وتوجيه الفريق للمتابعة.\nالهدف: حصر كل عطل تكرر مرتين فأكثر.\nاكتب عدد الأعطال وآخر تحديث قبل الإغلاق.',
  },
  // شهري
  {
    id: 'sup-monthly-risk-assessment',
    audience: 'supervisor',
    frequency: 'monthly',
    title: 'تنفيذ تقييم المخاطر (HSE) وإشراك الفريق',
    target: 'تقييم واحد على الأقل',
    instructions:
      'يرجى فتح شاشة «تقييم المخاطر (HSE)» وتنفيذ تقييم مخاطر فعلي للموقع المحدد باستخدام مصفوفة 5×5 وتحديث إجراءات السيطرة وحفظه في السحابة.\nالهدف: تقييم واحد على الأقل.\nاكتب رقم السجل المحفوظ قبل الإغلاق.',
  },
  {
    id: 'sup-monthly-escape-maps-coverage',
    audience: 'supervisor',
    frequency: 'monthly',
    title: 'متابعة تغطية خرائط الإخلاء في الغرف (01–33)',
    target: 'إكمال الطوابق الموزعة للشهر',
    instructions:
      'يرجى توزيع طوابق الغرف (01–33 فقط، بدون P12) على موظفي الوردية ومتابعة فحصهم لخرائط الإخلاء وحصر أي خرائط تالفة أو مفقودة لرفعها للمدير.\nالهدف: إكمال الطوابق الموزعة للشهر.\nاكتب عدد الطوابق المغطاة وأرقام الغرف التي تحتاج استبدالاً قبل الإغلاق.',
  },
];

type AssigneeQuickFilterMode = 'all' | 'staff' | 'shift' | 'supervisor';

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((isoDate || '').trim());
  if (!match) return isoDate;
  const shifted = new Date(
    Date.UTC(
      Number(match[1]),
      Number(match[2]) - 1,
      Number(match[3]) + deltaDays,
      12,
      0,
      0
    )
  );
  const y = String(shifted.getUTCFullYear());
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseTaskFloors(tk: HseTask): string[] {
  if (Array.isArray(tk.floors) && tk.floors.length > 0) return tk.floors;
  const split = String(tk.floor || '')
    .split(/[،,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return split.length > 0 ? split : ['01'];
}

/**
 * Assignable task recipients strictly include Safety Supervisors (`مشرف سلامة` / `أول مشرف سلامة`)
 * and Safety Officers / Control Room (`موظف سلامة` / `غرفة التحكم`) only.
 * Always excludes Technical Support (`0000`) and Safety Manager / System Admin accounts
 * (`محمد العصيمي` / `Mohammad Al-Osaimi` / `3569` / `isSystemAdmin(user)` / `مدير السلامة`).
 */
function isAssignableTaskStaff(u: UserAccount): boolean {
  if (
    isTechSupport(u) ||
    isSupportAccount(u) ||
    isQaTestAccount(u) ||
    isSafetyManagerAccount(u) ||
    isSystemAdmin(u)
  ) {
    return false;
  }
  const normalizedId = normalizeInput(u.id).toLowerCase();
  const normalizedLogin = normalizeInput(u.loginId).toLowerCase();
  if (
    normalizedId === '3569' ||
    normalizedId === 'core-mgr-3569' ||
    normalizedLogin === '3569' ||
    normalizedId === '0000' ||
    normalizedId === 'core-sup-0000' ||
    normalizedLogin === '0000'
  ) {
    return false;
  }
  const combinedName = `${u.name || ''} ${u.nameAr || ''} ${u.nameEn || ''}`.toLowerCase();
  if (
    combinedName.includes('محمد العصيمي') ||
    combinedName.includes('mohammad al-osaimi') ||
    combinedName.includes('mohammed al-osaimi')
  ) {
    return false;
  }
  const roles = [u.role, ...(Array.isArray(u.roles) ? u.roles : [])]
    .map((r) => String(r || '').trim().toLowerCase())
    .filter(Boolean);
  if (
    roles.some(
      (r) =>
        r === 'manager' ||
        r === 'safety_manager' ||
        r === 'deputy_manager' ||
        r === 'مدير السلامة' ||
        r === 'نائب مدير السلامة'
    )
  ) {
    return false;
  }
  return roles.some(
    (r) =>
      r === 'supervisor' ||
      r === 'lead_supervisor' ||
      r === 'officer' ||
      r === 'safety_monitor'
  );
}

export function TasksView({
  lang,
  user,
  users,
  floors,
  hotelAreas,
  canManageHotelAreas = false,
  onOpenManageHotelAreas,
  tasks,
  reports = [],
  shiftAttendances = [],
  autoTaskConfig,
  onSaveAutoTaskConfig,
  onAutoDistributeTasks,
  onSequentialFloorDistribute,
  prefilledDirective,
  onClearPrefilledDirective,
  initialStatusFilter,
  onConsumeInitialStatusFilter,
  onCreateTask,
  onUpdateTask,
  onStartTask,
  onCompleteTask,
  onApproveTask,
  onReturnTask,
  onOpenRiskAssessmentForTask,
  onOpenLinkedRiskAssessment,
  onQuickVacantRoomCheck,
  onResetRoomCheck,
  onToast,
  canManageRecords = false,
  onAdminEditTask,
  onAdminDeleteTask,
}: TasksViewProps) {
  const isManager = isSystemAdmin(user);
  const isExclusiveManager = isExclusiveSafetyManager(user);
  const isSupervisor = hasSupervisorRole(user);
  const isQaTester = isQaTestAccount(user);
  const canAssign = isManager || isSupervisor || user.role === 'safety_monitor';
  const canEditAutoTaskConfig = isManager || isTechSupport(user);
  const effectiveAutoTaskConfig = useMemo(
    () => autoTaskConfig || getDefaultAutoTaskConfig(),
    [autoTaskConfig]
  );
  const areasList = useMemo(
    () =>
      stripParkingHotelAreas(
        hotelAreas && hotelAreas.length > 0 ? hotelAreas : HOTEL_AREAS
      ),
    [hotelAreas]
  );

  // Assignable field staff ONLY (Safety Supervisors & Safety Officers — strictly excludes Support 0000, QA 9999, & Safety Manager / System Admins).
  // Account 9999 can see/assign itself ONLY when logged in directly as 9999 for QA testing.
  const assignees = useMemo(() => {
    const eligible = getOperationalStaffUsers(users).filter(isAssignableTaskStaff);
    const others = eligible.filter((u) => u.id !== user.id);
    const baseList = others.length > 0 ? others : eligible;
    if (isQaTester) {
      const qaSelf: UserAccount = {
        ...user,
        role: 'supervisor',
        roles: ['supervisor', 'officer'],
      };
      return [qaSelf, ...baseList.filter((u) => u.id !== qaSelf.id)];
    }
    return baseList;
  }, [isQaTester, user, users]);

  const [showAutoDistributor, setShowAutoDistributor] = useState(false);
  const [autoShift, setAutoShift] = useState<ShiftType>(() => detectActiveShift());
  const [isAutoDistributing, setIsAutoDistributing] = useState(false);
  const [capDraft, setCapDraft] = useState<string>(
    String(effectiveAutoTaskConfig.monthlyAutoTaskCap)
  );
  const [isSavingCap, setIsSavingCap] = useState(false);

  useEffect(() => {
    setCapDraft(String(effectiveAutoTaskConfig.monthlyAutoTaskCap));
  }, [effectiveAutoTaskConfig.monthlyAutoTaskCap]);

  const autoOperationalDate = useMemo(
    () => getOperationalDateForShift(autoShift),
    [autoShift]
  );

  const autoDistributionPreview = useMemo(
    () =>
      buildShiftAutoDistributionPreview({
        date: autoOperationalDate,
        shift: autoShift,
        users,
        shiftAttendances,
        tasks,
        reports,
        floors,
        config: effectiveAutoTaskConfig,
      }),
    [
      autoOperationalDate,
      autoShift,
      users,
      shiftAttendances,
      tasks,
      reports,
      floors,
      effectiveAutoTaskConfig,
    ]
  );

  const handleConfirmAutoDistribution = async () => {
    if (!onAutoDistributeTasks || isAutoDistributing) return;
    if (autoDistributionPreview.assignments.length === 0) return;
    setIsAutoDistributing(true);
    try {
      await onAutoDistributeTasks(autoDistributionPreview.assignments);
    } finally {
      setIsAutoDistributing(false);
    }
  };

  // ============================================================================
  // SEQUENTIAL 4-FLOOR & INSPECTION ROUNDS AUTO-DISTRIBUTION STATE
  // ============================================================================
  const [showSequentialDistributor, setShowSequentialDistributor] =
    useState(false);
  const [seqShift, setSeqShift] = useState<ShiftType>(() => detectActiveShift());
  const [seqPriority, setSeqPriority] = useState<SeverityLevel>('medium');
  const [seqSelectedPresets, setSeqSelectedPresets] = useState<string[]>([
    SEQUENTIAL_INSPECTION_PRESETS[0].labelAr,
    SEQUENTIAL_INSPECTION_PRESETS[1].labelAr,
  ]);
  const [seqCustomTasks, setSeqCustomTasks] = useState<string[]>([]);
  const [seqCustomInput, setSeqCustomInput] = useState('');
  const [seqExcludedOfficerIds, setSeqExcludedOfficerIds] = useState<string[]>(
    []
  );
  const [isSendingSequential, setIsSendingSequential] = useState(false);

  const seqOperationalDate = useMemo(
    () => getOperationalDateForShift(seqShift),
    [seqShift]
  );

  const activeShiftOfficersResult = useMemo(
    () =>
      resolveActiveShiftOfficers({
        shift: seqShift,
        date: seqOperationalDate,
        users,
        shiftAttendances,
      }),
    [seqShift, seqOperationalDate, users, shiftAttendances]
  );

  // Reset manual exclusions when switching shift
  useEffect(() => {
    setSeqExcludedOfficerIds([]);
  }, [seqShift, seqOperationalDate]);

  const seqIncludedOfficers = useMemo(() => {
    const excludedSet = new Set(seqExcludedOfficerIds);
    return activeShiftOfficersResult.officers.filter(
      (o) => !excludedSet.has(o.id)
    );
  }, [activeShiftOfficersResult.officers, seqExcludedOfficerIds]);

  const defaultSeqFloorCount = seqIncludedOfficers.length;

  const sequentialFloorSuggestion = useMemo(
    () =>
      getNextSequentialFloors({
        floors,
        lastDistributedFloor: effectiveAutoTaskConfig.lastDistributedFloor,
        count: defaultSeqFloorCount,
        tasks,
        date: seqOperationalDate,
        shift: seqShift,
      }),
    [
      floors,
      effectiveAutoTaskConfig.lastDistributedFloor,
      defaultSeqFloorCount,
      tasks,
      seqOperationalDate,
      seqShift,
    ]
  );

  const suggestedFloorsKey = sequentialFloorSuggestion.suggestedFloors.join('|');

  const [seqFloors, setSeqFloors] = useState<string[]>(
    () => sequentialFloorSuggestion.suggestedFloors
  );

  // Automatically sync suggested consecutive floors (1 floor per active shift employee) when staff count or cursor changes
  useEffect(() => {
    setSeqFloors(sequentialFloorSuggestion.suggestedFloors);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [suggestedFloorsKey]);

  const formatSeqFloorCountAr = (count: number) => {
    if (count === 1) return 'دور واحد';
    if (count === 2) return 'دورين';
    if (count <= 10) return `${count} أدوار`;
    return `${count} دوراً`;
  };

  const seqAllTaskItems = useMemo(
    () => Array.from(new Set([...seqSelectedPresets, ...seqCustomTasks])),
    [seqSelectedPresets, seqCustomTasks]
  );

  const sequentialPreview = useMemo(
    () =>
      buildSequentialFloorDistributionPreview({
        shift: seqShift,
        date: seqOperationalDate,
        selectedFloors: seqFloors,
        selectedTaskItems: seqAllTaskItems,
        officers: seqIncludedOfficers,
        tasks,
        officerOffset: effectiveAutoTaskConfig.lastOfficerOffset ?? 0,
        priority: seqPriority,
      }),
    [
      seqShift,
      seqOperationalDate,
      seqFloors,
      seqAllTaskItems,
      seqIncludedOfficers,
      tasks,
      effectiveAutoTaskConfig.lastOfficerOffset,
      seqPriority,
    ]
  );

  const handleSeqFloorSlotChange = (slotIdx: number, nextFloor: string) => {
    setSeqFloors((prev) => {
      const copy = [...prev];
      copy[slotIdx] = nextFloor;
      return copy;
    });
  };

  const handleAddExtraSeqFloor = () => {
    const cycle = sequentialFloorSuggestion.orderedCycle;
    if (cycle.length === 0) return;
    const alreadyAssignedInShift = getAlreadyAssignedFloorsInShift(
      tasks,
      seqOperationalDate,
      seqShift
    );
    setSeqFloors((prev) => {
      const lastFloor = prev[prev.length - 1];
      const lastIdx = lastFloor ? cycle.indexOf(lastFloor) : -1;
      const usedSet = new Set(prev.map((f) => String(f || '').trim().toUpperCase()));
      let nextFloor: string | null = null;
      for (let step = 1; step <= cycle.length; step++) {
        const candidate = cycle[(lastIdx + step + cycle.length) % cycle.length];
        const norm = candidate.trim().toUpperCase();
        if (!usedSet.has(norm) && !alreadyAssignedInShift.has(norm)) {
          nextFloor = candidate;
          break;
        }
      }
      if (!nextFloor) {
        return prev;
      }
      return [...prev, nextFloor];
    });
  };

  const handleRemoveSeqFloorSlot = (slotIdx: number) => {
    setSeqFloors((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((_, i) => i !== slotIdx);
    });
  };

  const handleToggleSeqPreset = (labelAr: string) => {
    setSeqSelectedPresets((prev) =>
      prev.includes(labelAr)
        ? prev.filter((item) => item !== labelAr)
        : [...prev, labelAr]
    );
  };

  const handleAddSeqCustomTask = () => {
    const cleaned = seqCustomInput.trim();
    if (!cleaned) return;
    if (seqAllTaskItems.includes(cleaned)) {
      setSeqCustomInput('');
      return;
    }
    setSeqCustomTasks((prev) => [...prev, cleaned]);
    setSeqCustomInput('');
  };

  const handleRemoveSeqCustomTask = (label: string) => {
    setSeqCustomTasks((prev) => prev.filter((item) => item !== label));
  };

  const handleToggleSeqOfficer = (officerId: string) => {
    setSeqExcludedOfficerIds((prev) =>
      prev.includes(officerId)
        ? prev.filter((id) => id !== officerId)
        : [...prev, officerId]
    );
  };

  const handleConfirmSequentialDistribution = async () => {
    if (!onSequentialFloorDistribute || isSendingSequential) return;
    if (seqAllTaskItems.length === 0) {
      onToast?.(
        'يرجى اختيار مهمة أو جولة تفتيش واحدة على الأقل قبل الإرسال.',
        'warning'
      );
      return;
    }
    if (sequentialPreview.assignments.length === 0) {
      onToast?.(
        'لا توجد مهمات جاهزة للإرسال. تأكد من وجود موظفين في الشفت النشط وتحديد الأدوار.',
        'warning'
      );
      return;
    }
    setIsSendingSequential(true);
    try {
      await onSequentialFloorDistribute({
        assignments: sequentialPreview.assignments,
        lastFloorInBatch: sequentialPreview.lastFloorInBatch,
        nextOfficerOffset: sequentialPreview.nextOfficerOffset,
      });
    } finally {
      setIsSendingSequential(false);
    }
  };

  const handleSaveMonthlyCap = async () => {
    if (!onSaveAutoTaskConfig || !canEditAutoTaskConfig || isSavingCap) return;
    const parsed = Number.parseInt(capDraft, 10);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > 60) {
      onToast?.(
        'يرجى إدخال حد شهري صحيح بين 1 و 60 مهمة لكل موظف.',
        'warning'
      );
      return;
    }
    setIsSavingCap(true);
    try {
      await onSaveAutoTaskConfig({
        ...effectiveAutoTaskConfig,
        monthlyAutoTaskCap: parsed,
      });
    } finally {
      setIsSavingCap(false);
    }
  };

  const [activeTab, setActiveTab] = useState<'my' | 'all'>(
    !isManager && (user.role === 'officer' || user.role === 'safety_monitor')
      ? 'my'
      : 'all'
  );

  const [title, setTitle] = useState('');
  const [taskRequestType, setTaskRequestType] = useState<TaskRequestTypeKey>('');
  const [riskActivityDesc, setRiskActivityDesc] = useState('');
  const [inspectionFrequency, setInspectionFrequency] = useState<
    InspectionFrequencyKey | ''
  >('');
  const [taskLocation, setTaskLocation] =
    useState<StructuredHotelLocationValue>({
      floor: '01',
      areaType: CORRIDORS_FLOOR_AREA,
      customArea: '',
      techSubType: '',
      zone: 'Zone 1',
      roomNumber: '',
    });
  const [selectedFloors, setSelectedFloors] = useState<string[]>(['01']);
  const [floorPickerOpen, setFloorPickerOpen] = useState(false);
  const [floorToAdd, setFloorToAdd] = useState('01');
  const [locationZone, setLocationZone] = useState('Zone 1');
  const [area, setArea] = useState<string>(CORRIDORS_FLOOR_AREA);

  const handleTaskLocationChange = (next: StructuredHotelLocationValue) => {
    setFormError(null);
    setTaskLocation((prev) => {
      setSelectedFloors((curr) => {
        const extras = curr.filter((f) => f !== prev.floor && f !== next.floor);
        return [next.floor, ...extras];
      });
      return next;
    });
    setLocationZone(next.zone || '');
    const resolvedBase = resolveStructuredAreaName(next);
    const cleanRoom = next.roomNumber.trim();
    setArea(
      cleanRoom && resolvedBase
        ? isTechnicalRoomArea(next.areaType)
          ? `${resolvedBase} — ${cleanRoom}`
          : `${resolvedBase} — غرفة رقم ${cleanRoom}`
        : resolvedBase || (cleanRoom ? `غرفة رقم ${cleanRoom}` : '')
    );
  };
  const [priority, setPriority] = useState<SeverityLevel>('medium');
  const [shift, setShift] = useState<ShiftType>(() => detectActiveShift());
  const [assigneeFilterMode, setAssigneeFilterMode] =
    useState<AssigneeQuickFilterMode>('all');
  const [assignQuickNotice, setAssignQuickNotice] = useState<{
    tone: 'success' | 'warning' | 'info';
    text: string;
  } | null>(null);
  const [selectedAssigneeIds, setSelectedAssigneeIds] = useState<string[]>(
    assignees[0]?.id ? [assignees[0].id] : []
  );
  const [dueDate, setDueDate] = useState(() => getOperationalShiftDate());
  const [instructions, setInstructions] = useState('');
  const [presetAudience, setPresetAudience] =
    useState<TaskPresetAudience>('staff');
  const [supervisorPresetFreq, setSupervisorPresetFreq] =
    useState<SupervisorPresetFrequency>('daily');
  const [selectedSupervisorPresetId, setSelectedSupervisorPresetId] = useState<
    string | null
  >(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmittingTask, setIsSubmittingTask] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(Boolean(prefilledDirective));

  const filteredSupervisorPresets = useMemo(
    () =>
      READY_TASK_PRESETS.filter(
        (preset) =>
          preset.audience === presetAudience &&
          preset.frequency === supervisorPresetFreq
      ),
    [presetAudience, supervisorPresetFreq]
  );

  const handleApplySupervisorPreset = (preset: ReadyTaskPreset) => {
    setTitle(preset.title);
    setInstructions(preset.instructions);
    setSelectedSupervisorPresetId(preset.id);
    if (preset.audience === 'staff') {
      setTaskRequestType('inspection');
      setInspectionFrequency(preset.frequency);
    } else {
      setTaskRequestType(
        preset.id === 'sup-monthly-risk-assessment'
          ? 'risk_assessment'
          : preset.id === 'sup-daily-distribute-motivate'
            ? 'handover_audit'
            : 'observation_followup'
      );
      setInspectionFrequency('');
    }
    setFormError(null);
  };

  const [statusFilter, setStatusFilter] = useState<TaskStatusFilter>(
    initialStatusFilter || 'all'
  );
  const [shiftFilter, setShiftFilter] = useState<'all' | ShiftType>('all');
  const [monthScope, setMonthScope] = useState<MonthScopeMode>('current_month');
  const [searchQuery, setSearchQuery] = useState('');

  // Complete task modal state
  const [viewingTask, setViewingTask] = useState<HseTask | null>(null);
  const [completingTask, setCompletingTask] = useState<HseTask | null>(null);
  const [sharingTask, setSharingTask] = useState<HseTask | null>(null);
  const [showQuickVacantModal, setShowQuickVacantModal] = useState(false);
  const [completionNotes, setCompletionNotes] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [roomCheckDraft, setRoomCheckDraft] = useState<
    Record<string, { map?: EscapeMapStatus; phone?: RoomPhoneStatus }>
  >({});
  const [taskRoomQuery, setTaskRoomQuery] = useState('');
  const [liveTaskFloorDoc, setLiveTaskFloorDoc] =
    useState<FloorRoomMapDoc | null>(null);
  const [showCompletedTaskRooms, setShowCompletedTaskRooms] = useState(false);
  const [inspectedTaskAuditRoom, setInspectedTaskAuditRoom] = useState<
    string | null
  >(null);
  const [confirmResetTaskRoomKey, setConfirmResetTaskRoomKey] = useState<
    string | null
  >(null);
  const [resettingTaskRoom, setResettingTaskRoom] = useState(false);
  const [confirmRoomTaskSubmitOpen, setConfirmRoomTaskSubmitOpen] =
    useState(false);

  useEffect(() => {
    setTaskRoomQuery('');
    setShowCompletedTaskRooms(false);
    setInspectedTaskAuditRoom(null);
    setConfirmResetTaskRoomKey(null);
    setConfirmRoomTaskSubmitOpen(false);
    setLiveTaskFloorDoc(null);
    const meta = completingTask?.roomMapCheckTask;
    if (!meta) {
      setRoomCheckDraft({});
      return;
    }

    const seeded: Record<
      string,
      { map?: EscapeMapStatus; phone?: RoomPhoneStatus }
    > = {};
    if (meta.roomNumbers.length === 0) {
      if (meta.completedResults) {
        for (const [rm, res] of Object.entries(meta.completedResults)) {
          if (res?.map && res?.phone) {
            seeded[rm] = { map: res.map, phone: res.phone };
          }
        }
      }
    } else {
      for (const rm of meta.roomNumbers) {
        const existing = meta.completedResults?.[rm];
        if (existing) {
          seeded[rm] = { map: existing.map, phone: existing.phone };
        }
      }
    }
    setRoomCheckDraft(seeded);

    // Real-time single-floor listener while the completion modal is open
    const unsubscribe = subscribeFloorRoomMapCheck(meta.floor, (floorDoc) => {
      setLiveTaskFloorDoc(floorDoc);
      if (!floorDoc) return;

      if (meta.roomNumbers.length === 0) {
        // Floor-only patrol: prune rooms newly completed & approved by another supervisor
        // unless they were already part of this task's own saved results.
        setRoomCheckDraft((prev) => {
          const keys = Object.keys(prev);
          if (keys.length === 0) return prev;
          let changed = false;
          const next = { ...prev };
          for (const rm of keys) {
            if (meta.completedResults?.[rm]) continue;
            const saved = getVerifiedFloorRoomEntry(meta.floor, rm, floorDoc);
            if (saved && !isRoomEntryIssue(saved)) {
              delete next[rm];
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      } else {
        // Pre-assigned rooms: pre-fill live statuses for rooms already verified
        setRoomCheckDraft((prev) => {
          const next = { ...prev };
          let changed = false;
          for (const rm of meta.roomNumbers) {
            if (next[rm]?.map && next[rm]?.phone) continue;
            const saved = getVerifiedFloorRoomEntry(meta.floor, rm, floorDoc);
            if (saved) {
              next[rm] = {
                map: next[rm]?.map || saved.map,
                phone: next[rm]?.phone || saved.phone,
              };
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      }
    });

    return () => {
      unsubscribe();
    };
  }, [completingTask]);
  const [appreciationBanner, setAppreciationBanner] = useState<{
    taskId: string;
    taskTitle: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!appreciationBanner) return;
    const timer = window.setTimeout(() => {
      setAppreciationBanner(null);
    }, 9000);
    return () => window.clearTimeout(timer);
  }, [appreciationBanner]);

  const generateTaskCard = useCallback(() => {
    if (!sharingTask) return Promise.reject(new Error('No task selected'));
    return generateTaskCardBlob(sharingTask, lang);
  }, [sharingTask, lang]);

  // Edit task modal state
  const [editingTask, setEditingTask] = useState<HseTask | null>(null);

  // Sync active tab when QA account 9999 switches between Supervisor mode and Officer mode
  useEffect(() => {
    if (!isQaTester) return;
    if (user.role === 'officer') {
      setActiveTab('my');
      setShowCreateForm(false);
      setEditingTask(null);
    } else if (user.role === 'supervisor') {
      setActiveTab('all');
    }
  }, [isQaTester, user.role]);
  const [editTitle, setEditTitle] = useState('');
  const [editInspectionFrequency, setEditInspectionFrequency] = useState<
    InspectionFrequencyKey | ''
  >('');
  const [editFloors, setEditFloors] = useState<string[]>(['01']);
  const [editFloorToAdd, setEditFloorToAdd] = useState('01');
  const [editLocationZone, setEditLocationZone] = useState(FLOOR_ZONES[0].value);
  const [editArea, setEditArea] = useState('');
  const [editPriority, setEditPriority] = useState<SeverityLevel>('medium');
  const [editShift, setEditShift] = useState<ShiftType>('morning');
  const [editAssigneeIds, setEditAssigneeIds] = useState<string[]>([]);
  const [editDueDate, setEditDueDate] = useState('');
  const [editInstructions, setEditInstructions] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    if (prefilledDirective) {
      const targetFloor = prefilledDirective.floor || '01';
      setSelectedFloors([targetFloor]);
      const localizedArea = prefilledDirective.area
        ? localizeAreaLabel(lang, prefilledDirective.area)
        : '';
      const available = getAvailableAreasForFloor(targetFloor);
      if (localizedArea && available.includes(localizedArea)) {
        setTaskLocation({
          floor: targetFloor,
          areaType: localizedArea,
          customArea: '',
          techSubType: '',
          zone: '',
          roomNumber: '',
        });
        setArea(localizedArea);
      } else if (localizedArea) {
        setTaskLocation({
          floor: targetFloor,
          areaType: CUSTOM_LOCATION_AREA_VALUE,
          customArea: localizedArea,
          techSubType: '',
          zone: '',
          roomNumber: '',
        });
        setArea(localizedArea);
      } else {
        const fallbackArea = available[0] || CORRIDORS_FLOOR_AREA;
        setTaskLocation({
          floor: targetFloor,
          areaType: fallbackArea,
          customArea: '',
          techSubType: '',
          zone: 'Zone 1',
          roomNumber: '',
        });
        setArea(fallbackArea);
      }
      if (prefilledDirective.title) setTitle(prefilledDirective.title);
      if (prefilledDirective.priority) setPriority(prefilledDirective.priority);
      if (prefilledDirective.instructions)
        setInstructions(prefilledDirective.instructions);
      setShowCreateForm(true);
      onClearPrefilledDirective?.();
    }
  }, [prefilledDirective, onClearPrefilledDirective, lang]);

  useEffect(() => {
    if (initialStatusFilter) {
      setStatusFilter(initialStatusFilter);
      if (isManager || isSupervisor) {
        setActiveTab('all');
      }
      setShiftFilter('all');
      setSearchQuery('');
      onConsumeInitialStatusFilter?.();
    }
  }, [initialStatusFilter, isManager, isSupervisor, onConsumeInitialStatusFilter]);

  useEffect(() => {
    const allowedIds = new Set(assignees.map((a) => a.id));
    setSelectedAssigneeIds((prev) => prev.filter((id) => allowedIds.has(id)));
  }, [assignees]);

  // Role-segmented assignee lists & today's shift attendance lookup (strictly mutually exclusive)
  const supervisorAssignees = useMemo(
    () => assignees.filter((u) => hasSupervisorRole(u)),
    [assignees]
  );

  const staffAssignees = useMemo(
    () =>
      assignees.filter(
        (u) =>
          !hasSupervisorRole(u) &&
          (u.role === 'officer' || u.role === 'safety_monitor')
      ),
    [assignees]
  );

  const resolvedShiftAttendance = useMemo(() => {
    const operationalDate = getOperationalDateForShift(shift);
    const cleanDueDate = /^\d{4}-\d{2}-\d{2}$/.test(dueDate.trim())
      ? dueDate.trim()
      : '';
    const makkahCalendarToday = getMakkahTodayDateStr();

    const candidateDates: string[] = [];
    const pushDate = (d?: string) => {
      const clean = (d || '').trim().slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(clean) && !candidateDates.includes(clean)) {
        candidateDates.push(clean);
      }
    };

    // Primary: exact Makkah (Asia/Riyadh) 08:00 operational date for the selected shift
    pushDate(operationalDate);
    pushDate(cleanDueDate);
    // Safe fallback for Night Shift (23:00–08:00): check adjacent calendar date so no legacy post-midnight record is missed
    if (shift === 'night') {
      pushDate(makkahCalendarToday);
      pushDate(shiftIsoDate(operationalDate, 1));
      pushDate(shiftIsoDate(operationalDate, -1));
    }

    const findBestRecordForDate = (targetDate: string) => {
      const matching = shiftAttendances.filter(
        (rec) =>
          rec.shift === shift &&
          String(rec.date || '').trim().slice(0, 10) === targetDate
      );
      if (matching.length === 0) return null;
      return [...matching].sort((a, b) =>
        (b.updatedAt || b.submittedAt || '').localeCompare(
          a.updatedAt || a.submittedAt || ''
        )
      )[0];
    };

    const resolvePresentIdsForDate = (targetDate: string): string[] => {
      const dedupedEntries = getDeduplicatedShiftEntries(
        shiftAttendances,
        targetDate,
        shift
      );
      const onDutyEntries = dedupedEntries.filter(
        (e) =>
          Boolean(e) &&
          !isAttendanceExcludedEntry(e) &&
          (isOnDutyAttendanceEntry(e) ||
            isConfirmedOnDutyEntry(e) ||
            isPresentEntry(e))
      );
      const matchedIds: string[] = [];
      for (const entry of onDutyEntries) {
        const matched = assignees.find((u) =>
          matchesAttendanceEntryUser(entry, u)
        );
        if (matched && !matchedIds.includes(matched.id)) {
          matchedIds.push(matched.id);
        }
      }
      return matchedIds;
    };

    let fallbackRecord: ShiftAttendanceRecord | null = null;
    for (const candidateDate of candidateDates) {
      const rec = findBestRecordForDate(candidateDate);
      if (!rec) continue;
      if (!fallbackRecord) fallbackRecord = rec;
      const presentIds = resolvePresentIdsForDate(candidateDate);
      if (presentIds.length > 0) {
        return { record: rec, presentUserIds: presentIds };
      }
    }

    return { record: fallbackRecord, presentUserIds: [] as string[] };
  }, [shiftAttendances, shift, dueDate, assignees]);

  const activeShiftAttendance = resolvedShiftAttendance.record;
  const presentShiftUserIds = resolvedShiftAttendance.presentUserIds;

  const activeShiftSupervisor = useMemo(() => {
    if (activeShiftAttendance) {
      const bySupId = supervisorAssignees.find(
        (u) => u.id === activeShiftAttendance.supervisorId
      );
      if (bySupId) return bySupId;
      const presentSup = supervisorAssignees.find((u) =>
        presentShiftUserIds.includes(u.id)
      );
      if (presentSup) return presentSup;
    }
    return supervisorAssignees[0] || null;
  }, [activeShiftAttendance, supervisorAssignees, presentShiftUserIds]);

  const displayedAssignees = useMemo(() => {
    if (assigneeFilterMode === 'staff') {
      return staffAssignees;
    }
    if (assigneeFilterMode === 'supervisor') {
      return supervisorAssignees;
    }
    if (assigneeFilterMode === 'shift' && presentShiftUserIds.length > 0) {
      const presentSet = new Set(presentShiftUserIds);
      return assignees.filter((u) => presentSet.has(u.id));
    }
    return assignees;
  }, [
    assigneeFilterMode,
    staffAssignees,
    supervisorAssignees,
    presentShiftUserIds,
    assignees,
  ]);

  const handleSelectPresetAudience = (audience: TaskPresetAudience) => {
    setPresetAudience(audience);
    setSelectedSupervisorPresetId(null);
    if (audience === 'staff') {
      const staffIdSet = new Set(staffAssignees.map((u) => u.id));
      setAssigneeFilterMode('staff');
      setSelectedAssigneeIds((prev) => prev.filter((id) => staffIdSet.has(id)));
      setAssignQuickNotice({
        tone: 'info',
        text: `تم تصفية المكلفين تلقائياً إلى «إسناد موظف» (${staffAssignees.length}) وتفريغ أي مشرف محدد.`,
      });
    } else {
      if (taskRequestType === 'inspection') {
        setTaskRequestType('');
        setInspectionFrequency('');
      }
      const supIdSet = new Set(supervisorAssignees.map((u) => u.id));
      setAssigneeFilterMode('supervisor');
      setSelectedAssigneeIds((prev) => prev.filter((id) => supIdSet.has(id)));
      setAssignQuickNotice({
        tone: 'info',
        text: `تم تصفية المكلفين تلقائياً إلى «إسناد مشرف» (${supervisorAssignees.length}) وتفريغ أي موظف محدد.`,
      });
    }
  };

  const handleQuickAssignStaff = () => {
    setAssignQuickNotice(null);
    if (assigneeFilterMode === 'staff') {
      setAssigneeFilterMode('all');
      return;
    }
    const staffIdSet = new Set(staffAssignees.map((u) => u.id));
    setAssigneeFilterMode('staff');
    setSelectedAssigneeIds((prev) => prev.filter((id) => staffIdSet.has(id)));
    setAssignQuickNotice({
      tone: 'info',
      text:
        lang === 'ar'
          ? `تم تصفية القائمة لعرض موظفي السلامة الميدانيين (${staffAssignees.length}) — اختر موظفاً أو أكثر.`
          : `Filtered to operational safety staff (${staffAssignees.length}) — pick one or more staff members.`,
    });
  };

  const handleQuickAssignShift = () => {
    const shiftLabel = getShiftLabel(lang, shift);
    if (presentShiftUserIds.length > 0) {
      setAssigneeFilterMode('shift');
      setSelectedAssigneeIds(presentShiftUserIds);
      setAssignQuickNotice({
        tone: 'success',
        text:
          lang === 'ar'
            ? `تم تحديد ${presentShiftUserIds.length} موظف حاضر في ${shiftLabel} تلقائياً من كشف التحضير.`
            : `Auto-selected ${presentShiftUserIds.length} present staff for ${shiftLabel} from today's attendance.`,
      });
    } else {
      setAssigneeFilterMode('all');
      setAssignQuickNotice({
        tone: 'warning',
        text:
          lang === 'ar'
            ? `لم يُسجّل تحضير لـ ${shiftLabel} اليوم بعد — يمكنك اختيار موظفي الشفت يدوياً من القائمة أدناه.`
            : `No attendance is recorded yet for ${shiftLabel} today — select shift staff manually below.`,
      });
    }
  };

  const handleQuickAssignSupervisor = () => {
    if (assigneeFilterMode === 'supervisor') {
      setAssigneeFilterMode('all');
      setAssignQuickNotice(null);
      return;
    }
    const supIdSet = new Set(supervisorAssignees.map((u) => u.id));
    setAssigneeFilterMode('supervisor');
    if (activeShiftSupervisor) {
      setSelectedAssigneeIds((prev) => {
        const keptSups = prev.filter((id) => supIdSet.has(id));
        return keptSups.includes(activeShiftSupervisor.id)
          ? keptSups
          : [activeShiftSupervisor.id];
      });
      setAssignQuickNotice({
        tone: 'success',
        text:
          lang === 'ar'
            ? `تم تصفية القائمة للمشرفين (${supervisorAssignees.length}) وتحديد المشرف المناوب: ${activeShiftSupervisor.name}.`
            : `Filtered to supervisors (${supervisorAssignees.length}) and selected active supervisor: ${activeShiftSupervisor.name}.`,
      });
    } else {
      setSelectedAssigneeIds([]);
      setAssignQuickNotice({
        tone: 'warning',
        text:
          lang === 'ar'
            ? 'لا يوجد حسابات مشرفي سلامة مسجلة حالياً ضمن القائمة.'
            : 'No supervisor accounts are currently listed.',
      });
    }
  };

  const handleSelectInspectionFrequency = (nextFreq: InspectionFrequencyKey) => {
    setSelectedSupervisorPresetId(null);
    setTaskRequestType('inspection');
    setInspectionFrequency(nextFreq);
    setFormError(null);
    const freqOpt = TASK_INSPECTION_FREQUENCIES.find((f) => f.key === nextFreq);
    if (!freqOpt) return;
    setInstructions(freqOpt.checklistText);

    const trimmedTitle = title.trim();
    const allFreqLabels = TASK_INSPECTION_FREQUENCIES.map((f) => f.labelAr);
    const isAutoOrEmpty =
      !trimmedTitle ||
      TASK_REQUEST_TEMPLATES.some(
        (tItem) => tItem.labelAr === trimmedTitle || tItem.labelEn === trimmedTitle
      ) ||
      allFreqLabels.includes(trimmedTitle);

    if (isAutoOrEmpty) {
      setTitle(freqOpt.labelAr);
      return;
    }

    const matchedPrefix = allFreqLabels.find((lbl) =>
      trimmedTitle.startsWith(lbl)
    );
    if (matchedPrefix) {
      setTitle(
        `${freqOpt.labelAr}${trimmedTitle.slice(matchedPrefix.length)}`
      );
    } else {
      setTitle(`${freqOpt.labelAr} — ${trimmedTitle}`);
    }
  };

  const handleSelectTaskRequestType = (nextKey: TaskRequestTypeKey) => {
    setSelectedSupervisorPresetId(null);
    setTaskRequestType(nextKey);
    setFormError(null);
    if (!nextKey) {
      setInspectionFrequency('');
      return;
    }
    if (nextKey === 'inspection') {
      if (inspectionFrequency) {
        const freqOpt = TASK_INSPECTION_FREQUENCIES.find(
          (f) => f.key === inspectionFrequency
        );
        if (freqOpt) {
          setInstructions(freqOpt.checklistText);
        }
      }
      return;
    }

    setInspectionFrequency('');
    const tpl = TASK_REQUEST_TEMPLATES.find((tItem) => tItem.key === nextKey);
    if (!tpl) return;
    setInstructions(lang === 'ar' ? tpl.instructionAr : tpl.instructionEn);
    // Only auto-populate title if empty or matches another template/frequency label
    const trimmedTitle = title.trim();
    const isAutoTitle =
      !trimmedTitle ||
      TASK_REQUEST_TEMPLATES.some(
        (tItem) => tItem.labelAr === trimmedTitle || tItem.labelEn === trimmedTitle
      ) ||
      TASK_INSPECTION_FREQUENCIES.some((f) => f.labelAr === trimmedTitle);
    if (isAutoTitle) {
      setTitle(lang === 'ar' ? tpl.labelAr : tpl.labelEn);
    }
  };

  const toggleFloorSelection = (
    fl: string,
    currentList: string[],
    setter: (next: string[]) => void
  ) => {
    if (currentList.includes(fl)) {
      if (currentList.length === 1) return; // keep at least 1 floor
      setter(currentList.filter((item) => item !== fl));
    } else {
      setter([...currentList, fl]);
    }
  };

  const toggleAssigneeSelection = (
    empId: string,
    currentList: string[],
    setter: (next: string[]) => void
  ) => {
    if (currentList.includes(empId)) {
      setter(currentList.filter((id) => id !== empId));
    } else {
      setter([...currentList, empId]);
    }
  };

  const handleAssignSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (isSubmittingTask) return;
    setFormError(null);
    const cleanTitle = normalizeInput(title);
    const locationError = validateStructuredHotelLocation(taskLocation);
    if (locationError) {
      setFormError(locationError);
      return;
    }

    const cleanArea =
      normalizeInput(area) || resolveStructuredAreaName(taskLocation);

    if (taskRequestType === 'inspection' && !inspectionFrequency) {
      setFormError(
        'يرجى تحديد نوع / دورية الفحص (فحص يومي أو فحص أسبوعي أو فحص شهري) قبل إصدار المهمة.'
      );
      return;
    }
    if (!cleanTitle) {
      setFormError(
        lang === 'ar' ? 'يرجى إدخال عنوان المهمة.' : 'Please enter a task title.'
      );
      return;
    }
    if (!cleanArea) {
      setFormError(
        lang === 'ar'
          ? 'يرجى اختيار المنطقة / نوع الموقع.'
          : 'Please select the area / location.'
      );
      return;
    }
    if (selectedFloors.length === 0) {
      setFormError(
        lang === 'ar'
          ? 'يرجى اختيار طابق واحد على الأقل.'
          : 'Please select at least one floor.'
      );
      return;
    }
    if (selectedAssigneeIds.length === 0) {
      setFormError(
        lang === 'ar'
          ? 'يرجى تكليف موظف واحد على الأقل بهذه المهمة.'
          : 'Please assign at least one employee to this task.'
      );
      return;
    }
    setIsSubmittingTask(true);
    try {
      const cleanRiskActivity =
        taskRequestType === 'risk_assessment'
          ? normalizeInput(riskActivityDesc)
          : '';
      const baseInstructions = normalizeInput(instructions) || cleanTitle;
      const finalInstructions = cleanRiskActivity
        ? `${baseInstructions}\nالنشاط / العملية المطلوب تقييمها: ${cleanRiskActivity}`
        : baseInstructions;
      const finalTitle =
        cleanRiskActivity && !cleanTitle.includes(cleanRiskActivity)
          ? `${cleanTitle} — ${cleanRiskActivity}`
          : cleanTitle;

      await onCreateTask({
        title: finalTitle,
        inspectionFrequency: inspectionFrequency || undefined,
        floors: selectedFloors,
        locationZone,
        area: cleanArea,
        priority,
        shift,
        assignedToIds: selectedAssigneeIds,
        dueDate,
        instructions: finalInstructions,
        deliveryChannel: 'not_sent',
        taskKind:
          taskRequestType === 'risk_assessment' ? 'risk_assessment' : undefined,
      });
      setTitle('');
      setTaskRequestType('');
      setRiskActivityDesc('');
      setInspectionFrequency('');
      setInstructions('');
      setSelectedSupervisorPresetId(null);
      setAssigneeFilterMode('all');
      setAssignQuickNotice(null);
      setShowCreateForm(false);
    } finally {
      setIsSubmittingTask(false);
    }
  };

  const handleOpenEditTask = (tk: HseTask) => {
    setEditingTask(tk);
    setEditTitle(tk.title);
    setEditInspectionFrequency(inferTaskInspectionFrequency(tk) || '');
    setEditFloors(parseTaskFloors(tk));
    setEditFloorToAdd(floors[0] || '01');
    setEditLocationZone(tk.locationZone || FLOOR_ZONES[0].value);
    setEditArea(localizeAreaLabel(lang, tk.area));
    setEditPriority(tk.priority);
    setEditShift(tk.shift || 'morning');
    const allowedAssigneeIds = new Set(assignees.map((u) => u.id));
    setEditAssigneeIds(
      resolveTaskAssigneeUserIds(tk, users).filter((id) =>
        allowedAssigneeIds.has(id)
      )
    );
    setEditDueDate(tk.dueDate);
    setEditInstructions(tk.instructions);
    setEditError(null);
  };

  const handleSaveEditTask = (ev: FormEvent) => {
    ev.preventDefault();
    if (!editingTask) return;
    setEditError(null);

    const cleanTitle = normalizeInput(editTitle);
    const cleanArea = normalizeInput(editArea);

    if (!cleanTitle || !cleanArea) {
      setEditError(
        lang === 'ar'
          ? 'عنوان المهمة واسم المنطقة مطلوبان.'
          : 'Task title and area name are required.'
      );
      return;
    }
    if (editFloors.length === 0) {
      setEditError(
        lang === 'ar'
          ? 'يرجى اختيار طابق واحد على الأقل.'
          : 'Select at least one floor.'
      );
      return;
    }
    if (editAssigneeIds.length === 0) {
      setEditError(
        lang === 'ar'
          ? 'يرجى تكليف موظف واحد على الأقل.'
          : 'Assign at least one employee.'
      );
      return;
    }

    onUpdateTask(editingTask.id, {
      title: cleanTitle,
      inspectionFrequency: editInspectionFrequency || undefined,
      floors: editFloors,
      locationZone: editLocationZone,
      area: cleanArea,
      priority: editPriority,
      shift: editShift,
      assignedToIds: editAssigneeIds,
      dueDate: editDueDate,
      instructions: normalizeInput(editInstructions) || cleanTitle,
      deliveryChannel: editingTask.deliveryChannel || 'not_sent',
    });
    setEditingTask(null);
  };

  const triggerMotivationalAppreciation = (tk: HseTask) => {
    const praise = pickRotatingTaskCompletionAppreciation(lang);
    setAppreciationBanner({
      taskId: tk.id,
      taskTitle: tk.title,
      message: praise,
    });
    onToast?.(praise, 'success');
  };

  const validateRoomMapTaskReady = (): {
    ready: boolean;
    error?: string;
    orderedChecked?: string[];
    finalizedResults?: Record<
      string,
      { map: EscapeMapStatus; phone: RoomPhoneStatus }
    >;
  } => {
    const roomMeta = completingTask?.roomMapCheckTask;
    if (!roomMeta) return { ready: true };
    const isP12Task = roomMeta.floor.trim().toUpperCase() === 'P12';
    const validFloorRooms = getRoomNumbersForFloor(roomMeta.floor);

    if (roomMeta.roomNumbers.length === 0) {
      const selectedKeys = validFloorRooms.filter((rm) =>
        Boolean(roomCheckDraft[rm])
      );
      if (selectedKeys.length === 0) {
        return {
          ready: false,
          error:
            lang === 'ar'
              ? isP12Task
                ? `يرجى اختيار نقطة خريطة واحدة على الأقل قمت بفحصها في الطابق ${roomMeta.floor}.`
                : `يرجى اختيار غرفة أو موقع واحد على الأقل قمت بفحصه في الطابق ${roomMeta.floor}.`
              : isP12Task
                ? `Please select at least one checked map point on Floor ${roomMeta.floor}.`
                : `Please select at least one checked room on Floor ${roomMeta.floor}.`,
        };
      }
      const finalizedResults: Record<
        string,
        { map: EscapeMapStatus; phone: RoomPhoneStatus }
      > = {};
      const incomplete: string[] = [];
      for (const rm of selectedKeys) {
        const st = roomCheckDraft[rm];
        if (
          (st?.map === 'OK' || st?.map === 'X') &&
          (st?.phone === 'OK' || st?.phone === 'X')
        ) {
          finalizedResults[rm] = { map: st.map, phone: st.phone };
        } else {
          incomplete.push(rm);
        }
      }
      if (incomplete.length > 0) {
        return {
          ready: false,
          error:
            lang === 'ar'
              ? `يرجى تحديد حالة (OK أو X) لكل من الخريطة والهاتف لجميع المواقع المحددة (متبقي ${incomplete.length}).`
              : `Please explicitly choose OK or X for both Escape Map and Phone (${incomplete.length} incomplete).`,
        };
      }
      return { ready: true, orderedChecked: selectedKeys, finalizedResults };
    }

    const finalizedResults: Record<
      string,
      { map: EscapeMapStatus; phone: RoomPhoneStatus }
    > = {};
    const missingRooms: string[] = [];
    for (const rm of roomMeta.roomNumbers) {
      const st = roomCheckDraft[rm];
      if (
        (st?.map === 'OK' || st?.map === 'X') &&
        (st?.phone === 'OK' || st?.phone === 'X')
      ) {
        finalizedResults[rm] = { map: st.map, phone: st.phone };
      } else {
        missingRooms.push(rm);
      }
    }
    if (missingRooms.length > 0) {
      return {
        ready: false,
        error:
          lang === 'ar'
            ? `يرجى تحديد حالة الخريطة والهاتف (OK أو X) لجميع ${isP12Task ? 'النقاط' : 'الغرف'} المسندة (متبقي ${missingRooms.length}).`
            : `Please explicitly choose OK or X for both Escape Map and Phone for all assigned items (${missingRooms.length} remaining).`,
      };
    }
    return {
      ready: true,
      orderedChecked: roomMeta.roomNumbers,
      finalizedResults,
    };
  };

  const commitRoomMapTaskCompletion = () => {
    if (!completingTask?.roomMapCheckTask) return;
    const roomMeta = completingTask.roomMapCheckTask;
    const validation = validateRoomMapTaskReady();
    if (!validation.ready || !validation.finalizedResults || !validation.orderedChecked) {
      setConfirmRoomTaskSubmitOpen(false);
      if (validation.error) setModalError(validation.error);
      return;
    }
    const summaryNote = buildRoomMapSummaryNote(
      roomMeta.floor,
      validation.orderedChecked,
      validation.finalizedResults
    );
    const extraNote = normalizeInput(completionNotes);
    const combinedNotes = extraNote
      ? `${summaryNote}\nملاحظة إضافية: ${extraNote}`
      : summaryNote;

    const completedTarget = completingTask;
    setConfirmRoomTaskSubmitOpen(false);
    void onCompleteTask(
      completedTarget.id,
      combinedNotes,
      [],
      validation.finalizedResults
    );
    setCompletingTask(null);
    setCompletionNotes('');
    setRoomCheckDraft({});
    setTaskRoomQuery('');
    setInspectedTaskAuditRoom(null);
    triggerMotivationalAppreciation(completedTarget);
  };

  const executeCompleteSubmit = () => {
    if (
      typeof document !== 'undefined' &&
      document.activeElement instanceof HTMLElement
    ) {
      document.activeElement.blur();
    }
    if (!completingTask) return;
    if (
      isRiskAssessmentTask(completingTask) &&
      !completingTask.linkedAssessmentId
    ) {
      setModalError(
        'لا يمكن إغلاق مهمة تقييم المخاطر بملاحظة نصية فقط — يرجى فتح وتنفيذ تقييم المخاطر (HSE) وحفظه أولاً.'
      );
      return;
    }
    setModalError(null);
    const roomMeta = completingTask.roomMapCheckTask;

    if (roomMeta) {
      const validation = validateRoomMapTaskReady();
      if (!validation.ready) {
        if (validation.error) setModalError(validation.error);
        return;
      }
      setConfirmRoomTaskSubmitOpen(true);
      return;
    }

    const cleanNotes = normalizeInput(completionNotes);
    if (!cleanNotes) {
      setModalError(
        lang === 'ar'
          ? 'يرجى كتابة ملاحظات إنجاز المهمة أو اختيار إحدى العبارات الجاهزة.'
          : 'Please enter task completion notes or tap a quick-fill note.'
      );
      return;
    }
    const completedTarget = completingTask;
    void onCompleteTask(completedTarget.id, cleanNotes, []);
    setCompletingTask(null);
    setCompletionNotes('');
    triggerMotivationalAppreciation(completedTarget);
  };

  const handleCompleteSubmit = (ev: FormEvent) => {
    ev.preventDefault();
    executeCompleteSubmit();
  };

  // Filter based on activeTab (My Tasks vs All Tasks) + non-destructive current-month scoping
  // (ALWAYS preserves open, in-progress, returned, and pending-approval tasks regardless of month)
  const isAssigned = (tk: HseTask) => isTaskAssignedToUser(tk, user);
  const currentRiyadhMonth = getCurrentRiyadhMonthKey();
  const currentMonthTasksCount = tasks.filter((tk) =>
    matchesTaskMonthScope(tk, 'current_month', currentRiyadhMonth)
  ).length;
  const monthScopedTasks = tasks.filter((tk) =>
    matchesTaskMonthScope(tk, monthScope, currentRiyadhMonth)
  );

  const myTasksCount = monthScopedTasks.filter(isAssigned).length;
  const roleScopedTasks = [
    ...(activeTab === 'my'
      ? monthScopedTasks.filter(isAssigned)
      : monthScopedTasks),
  ].sort((a, b) => {
    const ta = new Date(a.createdAt || a.updatedAt || 0).getTime();
    const tb = new Date(b.createdAt || b.updatedAt || 0).getTime();
    return tb - ta;
  });

  const filtered = roleScopedTasks.filter((tk) => {
    if (statusFilter === 'open_pending') {
      if (
        tk.status !== 'open' &&
        tk.status !== 'completed_by_staff' &&
        tk.status !== 'pending_supervisor' &&
        tk.status !== 'pending_manager'
      ) {
        return false;
      }
    } else if (statusFilter === 'open') {
      if (activeTab === 'my') {
        if (!isTaskOpenForUser(tk, user, users)) {
          return false;
        }
      } else if (tk.status !== 'open') {
        return false;
      }
    } else if (statusFilter === 'pending_supervisor') {
      if (
        tk.status !== 'pending_supervisor' &&
        tk.status !== 'completed_by_staff' &&
        tk.status !== 'pending_manager'
      ) {
        return false;
      }
    } else if (statusFilter === 'approved_by_supervisor') {
      if (
        tk.status !== 'approved' &&
        tk.status !== 'approved_by_supervisor' &&
        !tk.managerApprovedAt
      ) {
        return false;
      }
    } else if (statusFilter !== 'all' && tk.status !== statusFilter) {
      return false;
    }
    const tkShift = tk.shift || 'morning';
    if (shiftFilter !== 'all' && tkShift !== shiftFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      tk.title.toLowerCase().includes(q) ||
      tk.id.toLowerCase().includes(q) ||
      tk.floor.toLowerCase().includes(q) ||
      tk.area.toLowerCase().includes(q) ||
      tk.assignedToName.toLowerCase().includes(q)
    );
  });

  return (
    <div className="w-full max-w-full min-w-0 overflow-x-hidden space-y-6">
      {/* Unified Dark Executive Hero Banner */}
      <div className="bg-[#3B443B] rounded-2xl p-5 sm:p-6 text-white border border-[#2E362E] flex flex-col gap-4">
        <div className="space-y-1.5 min-w-0">
          <p className="text-xs font-extrabold tracking-wide text-[#4ADE80]">
            {lang === 'ar'
              ? 'القيادة الميدانية والمتابعة التشغيلية'
              : 'FIELD COMMAND & OPERATIONAL DIRECTIVES'}
          </p>
          <h2 className="text-xl sm:text-2xl font-extrabold text-white flex items-center gap-2.5">
            <ListTodo className="w-6 h-6 text-[#4ADE80] shrink-0" />
            <span>
              {lang === 'ar'
                ? 'التوجيهات والمهام القيادية'
                : 'Leadership Directives & Field Tasks'}
            </span>
          </h2>
          <p className="text-xs sm:text-sm text-[#DCE5DD] leading-relaxed max-w-3xl">
            {lang === 'ar'
              ? 'استعرض مهامك المسندة وسجل مهام الفريق، أو أصدر توجيهاً قيادياً / مهمة ميدانية جديدة.'
              : 'Track assigned tasks and team directives, or issue a new multi-floor directive.'}
          </p>
        </div>

        {(canAssign || Boolean(onQuickVacantRoomCheck)) && (
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {onQuickVacantRoomCheck && (
              <button
                type="button"
                onClick={() => setShowQuickVacantModal(true)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition cursor-pointer shrink-0 bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A]"
              >
                <Plus className="w-4 h-4 text-[#1A241A] shrink-0" />
                <span>
                  {lang === 'ar'
                    ? '+ فحص غرفة شاغرة سريع'
                    : '+ Quick Vacant Room Check'}
                </span>
              </button>
            )}

            {canAssign && (
              <>
                {onSequentialFloorDistribute && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowSequentialDistributor((prev) => !prev);
                      setShowAutoDistributor(false);
                      setShowCreateForm(false);
                    }}
                    className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition cursor-pointer shrink-0 border ${
                      showSequentialDistributor
                        ? 'border-[#4ADE80] bg-[#4ADE80] text-[#1A241A]'
                        : 'border-[#4ADE80] bg-white/15 hover:bg-white/25 text-white'
                    }`}
                  >
                    <Layers className="w-4 h-4 shrink-0" />
                    <span>
                      توزيع {formatSeqFloorCountAr(seqFloors.length)} ومهام جولات تفتيش تلقائياً
                    </span>
                  </button>
                )}

                {onAutoDistributeTasks && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowAutoDistributor((prev) => !prev);
                      setShowSequentialDistributor(false);
                      setShowCreateForm(false);
                    }}
                    className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition cursor-pointer shrink-0 border ${
                      showAutoDistributor
                        ? 'border-[#4ADE80] bg-[#4ADE80]/20 text-[#4ADE80]'
                        : 'border-[#4ADE80]/70 bg-white/10 hover:bg-white/20 text-[#4ADE80]'
                    }`}
                  >
                    <Wand2 className="w-4 h-4 shrink-0" />
                    <span>توزيع مهام الوردية التلقائي</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowCreateForm((prev) => !prev);
                    setShowAutoDistributor(false);
                    setShowSequentialDistributor(false);
                    setFormError(null);
                  }}
                  className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-extrabold transition cursor-pointer shrink-0 ${
                    showCreateForm
                      ? 'border border-white/25 bg-white/15 hover:bg-white/20 text-white'
                      : 'bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A]'
                  }`}
                >
                  {showCreateForm ? (
                    <>
                      <X className="w-4 h-4" />
                      <span>{lang === 'ar' ? 'إغلاق نموذج التوجيه' : 'Close Form'}</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-4 h-4 text-[#1A241A]" />
                      <span>
                        {lang === 'ar'
                          ? '+ إصدار توجيه / مهمة جديدة'
                          : '+ Issue New Directive / Task'}
                      </span>
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Sequential 4-Floor & Inspection Rounds Auto-Distribution Panel */}
      {canAssign &&
        showSequentialDistributor &&
        onSequentialFloorDistribute && (
          <section className="bg-white rounded-2xl border-2 border-[#3B443B] shadow-sm overflow-hidden">
            <div className="bg-[#3B443B] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#4ADE80]">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Layers className="w-5 h-5 text-[#4ADE80] shrink-0" />
                  <h3 className="text-sm sm:text-base font-black text-white">
                    التوزيع التلقائي المتسلسل لـ {formatSeqFloorCountAr(seqFloors.length)} ومهام وجولات التفتيش
                  </h3>
                </div>
                <p className="text-xs text-[#DCE5DD]">
                  يقترح تلقائياً دوراً واحداً متتالياً لكل موظف نشط في الشفت بدون تكرار بدءاً من الدور التالي لآخر دور تم توزيعه، مع إمكانية إضافة أدوار إضافية أو التعديل اليدوي ومعاينة كاملة قبل الإرسال.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSequentialDistributor(false)}
                className="p-1.5 rounded-lg text-[#DCE5DD] hover:bg-white/10 transition cursor-pointer"
                aria-label="إغلاق لوحة التوزيع المتسلسل للأدوار"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {/* Row 1: Active Receiving Shift + Cycle Cursor Status */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-[#E4E9E4]">
                <div className="flex flex-wrap items-center gap-2">
                  {SHIFT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSeqShift(opt.id)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer border ${
                        seqShift === opt.id
                          ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]'
                          : 'bg-[#F4F6F4] text-[#3B443B] border-[#D8DFD8] hover:bg-[#E6ECE7]'
                      }`}
                    >
                      {opt.ar} ({opt.hours})
                    </button>
                  ))}
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EEF2EE] text-[#3B443B] text-xs font-extrabold font-mono-tabular">
                    <CalendarClock className="w-3.5 h-3.5 text-[#3B443B]" />
                    <span>التاريخ التشغيلي: {seqOperationalDate}</span>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="px-3 py-1.5 rounded-lg bg-[#F8FAF8] border border-[#DCE3DC] font-extrabold text-[#3B443B]">
                    آخر دور موزع سابقاً:{' '}
                    <span className="font-mono-tabular text-[#166534]">
                      {sequentialFloorSuggestion.lastFloorUsed
                        ? `الطابق ${sequentialFloorSuggestion.lastFloorUsed}`
                        : 'لا يوجد (بداية الدورة)'}
                    </span>
                  </span>
                  {sequentialFloorSuggestion.wrappedAround && (
                    <span className="px-2.5 py-1.5 rounded-lg bg-[#EEFBF2] border border-[#86EFAC] text-[#166534] font-extrabold">
                      اكتملت الدورة وبدأت من أول طابق تلقائياً
                    </span>
                  )}
                </div>
              </div>

              {/* Row 2: 4 Consecutive Floors Picker (Auto-Suggested + Manual Override) */}
              <div className="p-4 rounded-xl bg-[#F8FAF8] border border-[#DCE3DC] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-[#3B443B] shrink-0" />
                    <h4 className="text-xs sm:text-sm font-black text-[#3B443B]">
                      1. الأدوار المتتالية المقترحة ({formatSeqFloorCountAr(seqFloors.length)} — دور لكل موظف نشط مع إمكانية التعديل اليدوي)
                    </h4>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-bold text-[#4B5563]">
                        الأولوية:
                      </span>
                      {(
                        [
                          { id: 'low', ar: 'عادي' },
                          { id: 'medium', ar: 'متوسط' },
                          { id: 'high', ar: 'عاجل' },
                        ] as const
                      ).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setSeqPriority(p.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border transition cursor-pointer ${
                            seqPriority === p.id
                              ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]'
                              : 'bg-white text-[#3B443B] border-[#D8DFD8] hover:bg-[#EEF2EE]'
                          }`}
                        >
                          {p.ar}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={handleAddExtraSeqFloor}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#3B443B] hover:bg-[#2F372F] text-[#4ADE80] text-[11px] font-extrabold transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>إضافة دور إضافي</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSeqFloors(sequentialFloorSuggestion.suggestedFloors)
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#CBD5CC] hover:bg-[#EEFBF2] text-[#3B443B] text-[11px] font-extrabold transition cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>
                        إعادة اقتراح ({formatSeqFloorCountAr(defaultSeqFloorCount)})
                      </span>
                    </button>
                  </div>
                </div>

                <div
                  className={`grid gap-3 ${
                    seqFloors.length === 1
                      ? 'grid-cols-1 sm:grid-cols-2'
                      : seqFloors.length === 2
                        ? 'grid-cols-2'
                        : seqFloors.length === 3
                          ? 'grid-cols-2 sm:grid-cols-3'
                          : 'grid-cols-2 sm:grid-cols-4'
                  }`}
                >
                  {seqFloors.map((floorVal, idx) => (
                    <div
                      key={`seq-floor-slot-${idx}`}
                      className="p-3 rounded-xl bg-white border border-[#DCE3DC] space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <label className="block text-[11px] font-extrabold text-[#5A655A]">
                          الدور {idx + 1} في الدفعة
                        </label>
                        {seqFloors.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveSeqFloorSlot(idx)}
                            className="p-0.5 rounded text-[#7A847A] hover:text-rose-700 hover:bg-rose-50 transition cursor-pointer"
                            title="إزالة هذا الدور من الدفعة"
                            aria-label={`إزالة الدور ${idx + 1} من الدفعة`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <select
                        value={floorVal}
                        onChange={(e) =>
                          handleSeqFloorSlotChange(idx, e.target.value)
                        }
                        className="w-full px-3 py-2 rounded-lg border border-[#CBD5CC] bg-[#F8FAF8] text-sm font-black font-mono-tabular text-[#3B443B] focus:outline-none focus:border-[#3B443B]"
                      >
                        {sequentialFloorSuggestion.orderedCycle.map((fl) => (
                          <option key={fl} value={fl}>
                            الطابق {fl}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              {/* Row 3: Required Tasks & Inspection Rounds (Presets + Custom) */}
              <div className="p-4 rounded-xl bg-[#F8FAF8] border border-[#DCE3DC] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ClipboardCheck className="w-4 h-4 text-[#16A34A] shrink-0" />
                    <h4 className="text-xs sm:text-sm font-black text-[#3B443B]">
                      2. المهام وجولات التفتيش المطلوبة مع كل دور ({seqAllTaskItems.length} محدد)
                    </h4>
                  </div>
                  <span className="text-[11px] font-bold text-[#5A655A]">
                    اختر من القائمة الجاهزة أو أضف مهمة/جولة مخصصة
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {SEQUENTIAL_INSPECTION_PRESETS.map((preset) => {
                    const active = seqSelectedPresets.includes(preset.labelAr);
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleToggleSeqPreset(preset.labelAr)}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                          active
                            ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]'
                            : 'bg-white text-[#3B443B] border-[#CBD5CC] hover:bg-[#EEFBF2]'
                        }`}
                      >
                        <CheckCircle2
                          className={`w-3.5 h-3.5 shrink-0 ${
                            active ? 'text-[#4ADE80]' : 'text-[#9CA3AF]'
                          }`}
                        />
                        <span>{preset.labelAr}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Custom Task/Inspection Round Adder */}
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    type="text"
                    value={seqCustomInput}
                    onChange={(e) => setSeqCustomInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddSeqCustomTask();
                      }
                    }}
                    placeholder="أضف مهمة أو جولة تفتيش مخصصة (مثال: فحص غرف الخدمات أو التأكد من اللوحات الإرشادية)..."
                    className="flex-1 px-3.5 py-2 rounded-xl border border-[#CBD5CC] bg-white text-xs sm:text-sm text-[#1F2937] focus:outline-none focus:border-[#3B443B]"
                  />
                  <button
                    type="button"
                    onClick={handleAddSeqCustomTask}
                    disabled={!seqCustomInput.trim()}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-[#4ADE80] text-xs font-extrabold transition cursor-pointer disabled:opacity-45 shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>إضافة مهمة مخصصة</span>
                  </button>
                </div>

                {seqCustomTasks.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-[11px] font-extrabold text-[#5A655A]">
                      المهام المخصصة المضافة:
                    </span>
                    {seqCustomTasks.map((customLabel) => (
                      <span
                        key={customLabel}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#EEFBF2] border border-[#86EFAC] text-[#166534] text-xs font-extrabold"
                      >
                        <span>{customLabel}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveSeqCustomTask(customLabel)}
                          className="p-0.5 rounded hover:bg-[#86EFAC]/40 cursor-pointer"
                          aria-label={`إزالة ${customLabel}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Row 4: Active Receiving Shift Officers */}
              <div className="p-4 rounded-xl bg-[#F8FAF8] border border-[#DCE3DC] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#3B443B] shrink-0" />
                    <h4 className="text-xs sm:text-sm font-black text-[#3B443B]">
                      3. موظفو الشفت المستلم / الوردية النشطة ({seqIncludedOfficers.length} من {activeShiftOfficersResult.officers.length})
                    </h4>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border ${
                      activeShiftOfficersResult.source === 'attendance_sheet'
                        ? 'bg-[#EEFBF2] border-[#86EFAC] text-[#166534]'
                        : 'bg-amber-50 border-amber-200 text-amber-800'
                    }`}
                  >
                    {activeShiftOfficersResult.source === 'attendance_sheet'
                      ? 'تم الجلب تلقائياً من سجل تحضير الشفت الفعلي'
                      : activeShiftOfficersResult.source ===
                          'assigned_shift_fallback'
                        ? 'تم الجلب من جدول موظفي الوردية النشطة (لم يُسجّل تحضير الشفت بعد)'
                        : 'لا يوجد موظفون مسجلون في هذه الوردية'}
                  </span>
                </div>

                {activeShiftOfficersResult.officers.length === 0 ? (
                  <p className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                    لم يتم العثور على موظفي سلامة نشطين في هذه الوردية حالياً. يرجى التأكد من تسجيل تحضير الشفت أو اختيار الوردية المناسبة.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {activeShiftOfficersResult.officers.map((officer) => {
                      const included = !seqExcludedOfficerIds.includes(
                        officer.id
                      );
                      return (
                        <button
                          key={officer.id}
                          type="button"
                          onClick={() => handleToggleSeqOfficer(officer.id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                            included
                              ? 'bg-white border-[#3B443B] text-[#3B443B]'
                              : 'bg-slate-100 border-slate-200 text-slate-400 line-through'
                          }`}
                        >
                          <UserCheck
                            className={`w-3.5 h-3.5 ${
                              included ? 'text-[#16A34A]' : 'text-slate-400'
                            }`}
                          />
                          <span>{officer.name}</span>
                          <span className="font-mono-tabular text-[10px] opacity-75">
                            ({officer.loginId || officer.id})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Row 5: Clear Pre-Send Preview Table */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs sm:text-sm font-black text-[#3B443B] flex items-center gap-2">
                    <Eye className="w-4 h-4 text-[#3B443B]" />
                    <span>
                      4. معاينة التوزيع قبل الإرسال ({sequentialPreview.assignments.length} إسناد جاهز)
                    </span>
                  </h4>
                  <span className="text-[11px] font-bold text-[#166534] bg-[#EEFBF2] border border-[#BBF7D0] px-2.5 py-1 rounded-lg">
                    المسار: الموظف ⟵ المشرف للاعتماد والإغلاق النهائي (يُحتسب في الإحصائيات ومؤشرات الأداء)
                  </span>
                </div>

                {sequentialPreview.assignments.length === 0 ? (
                  <div className="p-4 rounded-xl bg-[#F8FAF8] border border-dashed border-[#CBD5CC] text-center text-xs font-bold text-[#5A655A]">
                    {seqAllTaskItems.length === 0
                      ? 'يرجى تحديد مهمة أو جولة تفتيش واحدة على الأقل لعرض المعاينة.'
                      : 'لا توجد إسنادات متاحة للمعاينة. تأكد من اختيار موظف واحد على الأقل في الشفت النشط.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-[#DCE3DC]">
                    <table className="w-full text-right text-xs">
                      <thead className="bg-[#3B443B] text-white">
                        <tr>
                          <th className="px-3 py-2.5 font-extrabold w-10">#</th>
                          <th className="px-3 py-2.5 font-extrabold">
                            اسم الموظف
                          </th>
                          <th className="px-3 py-2.5 font-extrabold">
                            الدور المسند
                          </th>
                          <th className="px-3 py-2.5 font-extrabold">
                            المهام وجولات التفتيش المطلوبة
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E4E9E4] bg-white">
                        {sequentialPreview.assignments.map((row, idx) => (
                          <tr
                            key={`${row.floor}-${row.officer.id}-${idx}`}
                            className="hover:bg-[#F8FAF8]"
                          >
                            <td className="px-3 py-3 font-mono-tabular font-black text-[#5A655A]">
                              {idx + 1}
                            </td>
                            <td className="px-3 py-3">
                              <div className="font-extrabold text-[#1F2937]">
                                {row.officer.name}
                              </div>
                              <div className="text-[11px] font-mono-tabular text-[#5A655A]">
                                #{row.officer.loginId || row.officer.id}
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#3B443B] text-[#4ADE80] font-mono-tabular font-black text-xs">
                                <Building2 className="w-3.5 h-3.5" />
                                <span>الطابق {row.floor}</span>
                              </span>
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex flex-wrap gap-1.5">
                                {row.taskItems.map((item) => (
                                  <span
                                    key={item}
                                    className="px-2 py-0.5 rounded-md bg-[#EEFBF2] border border-[#BBF7D0] text-[#166534] text-[11px] font-bold"
                                  >
                                    {item}
                                  </span>
                                ))}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#E4E9E4]">
                <p className="text-[11px] font-bold text-[#5A655A]">
                  فور الضغط على «إرسال»، سيحفظ النظام تلقائياً آخر دور تم توزيعه (
                  <span className="font-mono-tabular font-black text-[#3B443B]">
                    {sequentialPreview.lastFloorInBatch
                      ? `الطابق ${sequentialPreview.lastFloorInBatch}`
                      : '—'}
                  </span>
                  ) في قاعدة البيانات السحابية لتبدأ الدفعة القادمة من الدور الذي يليه مباشرة.
                </p>
                <button
                  type="button"
                  disabled={
                    isSendingSequential ||
                    sequentialPreview.assignments.length === 0 ||
                    seqAllTaskItems.length === 0
                  }
                  onClick={() => void handleConfirmSequentialDistribution()}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-[#4ADE80] text-xs sm:text-sm font-black transition cursor-pointer disabled:opacity-45 shrink-0"
                >
                  <Send className="w-4 h-4 shrink-0" />
                  <span>
                    {isSendingSequential
                      ? 'جاري إرسال المهمات وحفظ الدور...'
                      : `إرسال المهمات والجولات (${sequentialPreview.assignments.length})`}
                  </span>
                </button>
              </div>
            </div>
          </section>
        )}

      {/* Attendance-Driven Fair Shift Task Auto-Distributor Panel */}
      {canAssign && showAutoDistributor && onAutoDistributeTasks && (
        <section className="bg-white rounded-2xl border-2 border-[#3B443B] shadow-sm overflow-hidden">
          <div className="bg-[#3B443B] text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#4ADE80]">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Wand2 className="w-5 h-5 text-[#4ADE80] shrink-0" />
                <h3 className="text-sm sm:text-base font-black text-white">
                  الموزع العادل التلقائي لمهام الوردية (مرتبط بسجل الحضور الفعلي)
                </h3>
              </div>
              <p className="text-xs text-[#DCE5DD]">
                يوزّع مهمة وقائية واحدة لكل موظف سلامة حاضر أو متأخر في الوردية مع تدوير الطوابق الأقل فحصاً (P11–P13، M1–M2، 01–33) وبسقف شهري عادل.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAutoDistributor(false)}
              className="p-1.5 rounded-lg text-[#DCE5DD] hover:bg-white/10 transition cursor-pointer"
              aria-label="إغلاق لوحة التوزيع التلقائي"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-4">
            {/* Shift selector + Operational Date + Configurable Monthly Ceiling */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-[#E4E9E4]">
              <div className="flex flex-wrap items-center gap-2">
                {SHIFT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAutoShift(opt.id)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer border ${
                      autoShift === opt.id
                        ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]'
                        : 'bg-[#F4F6F4] text-[#3B443B] border-[#D8DFD8] hover:bg-[#E6ECE7]'
                    }`}
                  >
                    {opt.ar} ({opt.hours})
                  </button>
                ))}
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#EEF2EE] text-[#3B443B] text-xs font-extrabold font-mono-tabular">
                  <CalendarClock className="w-3.5 h-3.5 text-[#3B443B]" />
                  <span>التاريخ التشغيلي (مكة): {autoOperationalDate}</span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-extrabold text-[#3B443B]">
                  السقف الشهري للمهام التلقائية:
                </span>
                {canEditAutoTaskConfig && onSaveAutoTaskConfig ? (
                  <div className="inline-flex items-center gap-1.5">
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={capDraft}
                      onChange={(e) => setCapDraft(e.target.value)}
                      className="w-16 px-2.5 py-1.5 rounded-lg border border-[#D8DFD8] text-center text-xs font-mono-tabular font-black text-[#3B443B] focus:outline-none focus:border-[#3B443B]"
                    />
                    <span className="text-[11px] font-bold text-[#4B5563]">
                      مهمة / شهر
                    </span>
                    <button
                      type="button"
                      disabled={isSavingCap}
                      onClick={() => void handleSaveMonthlyCap()}
                      className="px-3 py-1.5 rounded-lg bg-[#3B443B] hover:bg-[#2F372F] text-[#4ADE80] text-xs font-extrabold transition cursor-pointer disabled:opacity-50"
                    >
                      {isSavingCap ? 'جاري الحفظ...' : 'حفظ الحد'}
                    </button>
                  </div>
                ) : (
                  <span className="px-2.5 py-1 rounded-lg bg-[#DCFCE7] text-[#166534] border border-[#86EFAC] text-xs font-black font-mono-tabular">
                    {effectiveAutoTaskConfig.monthlyAutoTaskCap} مهمة / شهر لكل موظف
                  </span>
                )}
              </div>
            </div>

            {/* Separation banner: Scheduled Preventive Tasks vs Ad-hoc Field/Medical Reports */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8] space-y-1.5">
                <p className="font-black text-[#3B443B]">
                  المهام المجدولة المشمولة في التوزيع التلقائي (5 مهام وقائية):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {PREVENTIVE_AUTO_TASK_TEMPLATES.map((tpl) => (
                    <span
                      key={tpl.id}
                      className="px-2 py-0.5 rounded-md bg-white border border-[#D8DFD8] text-[11px] font-bold text-[#3B443B]"
                    >
                      {tpl.titleAr}
                    </span>
                  ))}
                </div>
              </div>
              <div className="p-3.5 rounded-xl bg-[#EEFBF2] border border-[#86EFAC] space-y-1">
                <p className="font-black text-[#166534]">
                  فصل البلاغات الميدانية والإسعافية عن الحصة الشهرية:
                </p>
                <p className="text-[11px] font-semibold text-[#1F4D2F] leading-relaxed">
                  البلاغات الميدانية والحالات الإسعافية خارج حصة التوزيع التلقائي؛ يرفعها الموظف فور وقوع الحادث وتُحتسب كنشاط ميداني إيجابي في تقييم الأداء دون استهلاك سقف الـ {effectiveAutoTaskConfig.monthlyAutoTaskCap} مهمة شهرياً.
                </p>
              </div>
            </div>

            {/* Live Attendance-Driven Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3 rounded-xl bg-[#F8FAF8] border border-[#D8DFD8]">
                <div className="text-[11px] font-bold text-[#4B5563]">
                  موظفو السلامة الحاضرون
                </div>
                <div className="text-xl font-black font-mono-tabular text-[#3B443B] mt-0.5">
                  {autoDistributionPreview.presentOfficersCount}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#DCFCE7] border border-[#86EFAC]">
                <div className="text-[11px] font-bold text-[#166534]">
                  مهام جاهزة للتوزيع الآن
                </div>
                <div className="text-xl font-black font-mono-tabular text-[#166534] mt-0.5">
                  {autoDistributionPreview.assignments.length}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#F8FAF8] border border-[#D8DFD8]">
                <div className="text-[11px] font-bold text-[#4B5563]">
                  مستثنون (موزّع مسبقاً / اكتمل السقف)
                </div>
                <div className="text-xl font-black font-mono-tabular text-[#3B443B] mt-0.5">
                  {autoDistributionPreview.skipped.length}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#3B443B] text-white">
                <div className="text-[11px] font-bold text-[#DCE5DD]">
                  الحصة لكل وردية حضور
                </div>
                <div className="text-xl font-black font-mono-tabular text-[#4ADE80] mt-0.5">
                  1 مهمة / وردية
                </div>
              </div>
            </div>

            {/* Planned Assignments Table or Clear Empty State */}
            {autoDistributionPreview.presentOfficersCount === 0 ? (
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold leading-relaxed">
                لا يوجد موظفو سلامة مؤكد حضورهم (حاضر / متأخر) في سجل تحضير{' '}
                <strong>{getShiftLabel('ar', autoShift)}</strong> لتاريخ{' '}
                <strong className="font-mono-tabular">{autoOperationalDate}</strong>.
                يرجى التأكد من تسجيل حضور موظفي الوردية أولاً في قسم «تحضير الشفت والورديات» (يُستثنى تلقائياً الغائبون، الإجازات، والراحة الأسبوعية).
              </div>
            ) : (
              <div className="space-y-3">
                {autoDistributionPreview.assignments.length > 0 && (
                  <div className="overflow-x-auto rounded-xl border border-[#D8DFD8]">
                    <table className="w-full text-start border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#3B443B] text-white">
                          <th className="py-2.5 px-3 text-start font-extrabold">
                            موظف السلامة (حاضر)
                          </th>
                          <th className="py-2.5 px-3 text-start font-extrabold">
                            المهمة الوقائية المقترحة
                          </th>
                          <th className="py-2.5 px-3 text-center font-extrabold">
                            الطابق (الأقل فحصاً)
                          </th>
                          <th className="py-2.5 px-3 text-center font-extrabold">
                            الرصيد الشهري بعد التوزيع
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E4E9E4]">
                        {autoDistributionPreview.assignments.map((item) => (
                          <tr key={item.autoDistributionKey} className="bg-white">
                            <td className="py-2.5 px-3 font-extrabold text-[#3B443B]">
                              {item.officer.name}{' '}
                              <span className="text-[11px] font-mono-tabular text-[#4B5563]">
                                (#{item.officer.loginId})
                              </span>
                            </td>
                            <td className="py-2.5 px-3 font-bold text-[#3B443B]">
                              {item.template.titleAr}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-[#3B443B] text-[#4ADE80] font-mono-tabular font-black">
                                <Building2 className="w-3 h-3" />
                                <span>الطابق {item.floor}</span>
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-center font-mono-tabular font-extrabold text-[#166534]">
                              {item.monthlyUsedBefore + 1} / {item.monthlyCap}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {autoDistributionPreview.skipped.length > 0 && (
                  <div className="p-3 rounded-xl bg-[#F8FAF8] border border-[#D8DFD8] space-y-1.5">
                    <p className="text-xs font-black text-[#3B443B]">
                      موظفون حاضرون تم تخطيهم لمنع التكرار أو لاكتمال الحد الشهري:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {autoDistributionPreview.skipped.map((sk) => (
                        <span
                          key={sk.officer.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#D8DFD8] text-[11px] font-bold text-[#3B443B]"
                        >
                          <span>{sk.officer.name}</span>
                          <span className="text-[#4B5563]">•</span>
                          <span
                            className={
                              sk.reason === 'monthly_cap_reached'
                                ? 'text-amber-700 font-extrabold'
                                : 'text-[#166534] font-extrabold'
                            }
                          >
                            {sk.reason === 'monthly_cap_reached'
                              ? `اكتمل السقف الشهري (${sk.monthlyUsed}/${sk.monthlyCap})`
                              : `تم التوزيع له في هذه الوردية (${sk.monthlyUsed}/${sk.monthlyCap})`}
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <p className="text-xs text-[#4B5563] font-semibold">
                    سيتم إنشاء المهام فوراً في Cloud Firestore وإرسال «إشعار مهمة جديدة» لكل موظف مكلّف.
                  </p>
                  <button
                    type="button"
                    disabled={
                      isAutoDistributing ||
                      autoDistributionPreview.assignments.length === 0
                    }
                    onClick={() => void handleConfirmAutoDistribution()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] disabled:bg-slate-200 disabled:text-slate-500 text-[#1A241A] text-xs sm:text-sm font-black shadow-sm transition cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Wand2 className="w-4 h-4" />
                    <span>
                      {isAutoDistributing
                        ? 'جارٍ توزيع المهام وإرسال الإشعارات...'
                        : `تأكيد وتوزيع (${autoDistributionPreview.assignments.length}) مهمة الآن`}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Instant Motivational Appreciation Banner after Task Completion / Closure */}
      {appreciationBanner && (
        <div
          role="status"
          className="rounded-2xl border-2 border-[#4ADE80] bg-[#DCFCE7] p-4 sm:p-5 shadow-sm flex items-start justify-between gap-3 animate-pullman-card-rise"
        >
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#3B443B] text-[#4ADE80] flex items-center justify-center shrink-0 shadow-xs">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#3B443B] text-[#4ADE80] text-[11px] font-extrabold">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>
                    {lang === 'ar'
                      ? 'تقدير إدارة السلامة — تم إنجاز المهمة بنجاح'
                      : 'Safety Department Appreciation — Task Completed'}
                  </span>
                </span>
                <span className="text-[11px] font-mono-tabular font-extrabold text-[#166534]">
                  {appreciationBanner.taskId}
                </span>
              </div>
              <p className="text-xs sm:text-sm font-black text-[#1B241D] leading-relaxed">
                {appreciationBanner.message}
              </p>
              <p className="text-[11px] font-bold text-[#3B443B] truncate">
                {appreciationBanner.taskTitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAppreciationBanner(null)}
            aria-label={lang === 'ar' ? 'إغلاق الرسالة' : 'Dismiss message'}
            className="p-1.5 rounded-lg text-[#166534] hover:bg-[#4ADE80]/30 transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {canAssign && showCreateForm && (
        <form
          onSubmit={handleAssignSubmit}
          className="w-full max-w-full min-w-0 overflow-x-hidden bg-white rounded-2xl p-4 sm:p-6 border border-slate-200 space-y-5"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                {isManager
                  ? lang === 'ar'
                    ? 'إصدار توجيه قيادي أو مهمة سلامة متعددة الطوابق والموظفين'
                    : 'Issue Multi-Floor / Multi-Officer Directive or Task'
                  : lang === 'ar'
                    ? 'إسناد مهمة ميدانية لموظفي السلامة'
                    : 'Assign Field Task to Safety Officers'}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                {lang === 'ar'
                  ? 'يمكنك تعديل اسم المنطقة بحرية، اختيار أكثر من طابق، تكليف أكثر من موظف، وتحديد الشفت (صباحي / مسائي / ليلي).'
                  : 'Customize the area name, pick multiple floors, assign multiple officers, and select the shift (Morning / Evening / Night).'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {onSequentialFloorDistribute && (
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateForm(false);
                    setShowSequentialDistributor(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-[#4ADE80] text-xs font-extrabold transition cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    توزيع {formatSeqFloorCountAr(seqFloors.length)} ومهام جولات تفتيش تلقائياً
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {formError && (
            <p className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
              {formError}
            </p>
          )}

          {isManager && (
            <section
              dir="rtl"
              className="w-full max-w-full min-w-0 overflow-hidden p-3.5 sm:p-4 rounded-2xl border border-[#47524A]/20 bg-[#F4F6F4] space-y-3"
            >
              <div className="flex items-center gap-2 min-w-0">
                <ClipboardCheck className="w-4 h-4 text-[#15803D] shrink-0" />
                <h4 className="text-xs sm:text-sm font-extrabold text-[#47524A] break-words">
                  قوالب المهام الجاهزة (مع أهداف رقمية)
                </h4>
              </div>

              {/* 2-Option Segmented Toggle: Employee Tasks vs Supervisor Tasks */}
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#FFFFFF] border border-[#47524A]/20 w-full">
                {PRESET_AUDIENCE_OPTIONS.map((opt) => {
                  const isActive = presetAudience === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => handleSelectPresetAudience(opt.key)}
                      className={`w-full py-2 px-3 rounded-lg text-xs sm:text-sm font-extrabold text-center transition cursor-pointer ${
                        isActive
                          ? 'bg-[#47524A] text-[#FFFFFF]'
                          : 'bg-transparent text-[#47524A] hover:bg-[#F4F6F4]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {/* 3 Frequency Chips right below the segmented toggle */}
              <div className="grid grid-cols-3 gap-2 w-full">
                {SUPERVISOR_PRESET_FILTERS.map((filterOpt) => {
                  const isActive = supervisorPresetFreq === filterOpt.key;
                  return (
                    <button
                      key={filterOpt.key}
                      type="button"
                      onClick={() => setSupervisorPresetFreq(filterOpt.key)}
                      className={`w-full py-1.5 px-2.5 rounded-lg border text-xs font-extrabold text-center transition cursor-pointer ${
                        isActive
                          ? 'bg-[#15803D] text-[#FFFFFF] border-[#15803D]'
                          : 'bg-[#FFFFFF] text-[#47524A] border-[#47524A]/20 hover:border-[#15803D] hover:text-[#15803D]'
                      }`}
                    >
                      {filterOpt.label}
                    </button>
                  );
                })}
              </div>

              {/* Uniform Equal-Height Preset Cards Grid */}
              <div
                className={`grid grid-cols-1 ${
                  filteredSupervisorPresets.length === 3
                    ? 'md:grid-cols-3'
                    : 'md:grid-cols-2'
                } gap-2.5 items-stretch w-full min-w-0`}
              >
                {filteredSupervisorPresets.map((preset) => {
                  const isSelected = selectedSupervisorPresetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplySupervisorPreset(preset)}
                      className={`w-full h-full min-w-0 text-right rounded-xl border p-3 transition cursor-pointer flex flex-col justify-between gap-1.5 whitespace-normal break-words ${
                        isSelected
                          ? 'bg-[#15803D] text-[#FFFFFF] border-[#15803D]'
                          : 'bg-[#FFFFFF] text-[#47524A] border-[#47524A]/20 hover:border-[#15803D]'
                      }`}
                    >
                      <span className="block w-full text-xs sm:text-[13px] font-extrabold leading-snug break-words">
                        {preset.title}
                      </span>
                      <span
                        className={`block w-full text-[11px] font-bold leading-snug break-words ${
                          isSelected ? 'text-[#FFFFFF]/90' : 'text-[#15803D]'
                        }`}
                      >
                        الهدف: {preset.target}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          {/* Section 1: 1 - دورية وبنود الفحص */}
          <section className="p-4 rounded-2xl border border-[#DCE3DC] bg-[#F8FAF8] space-y-4 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4EAE4] pb-2.5">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-[#3B443B] text-[#4ADE80] font-mono-tabular text-xs font-extrabold inline-flex items-center justify-center shrink-0">
                  1
                </span>
                <h4 className="text-xs sm:text-sm font-extrabold text-[#3B443B]">
                  1 - دورية وبنود الفحص
                </h4>
              </div>
              <span className="text-[11px] font-bold text-[#5A655A]">
                حدد نوع الطلب ودورية الفحص لتعبئة العنوان وبنود الفحص المعتمدة تلقائياً
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
              <div className="min-w-0">
                <label className="block text-xs font-bold text-slate-700 mb-1.5 flex items-center gap-1">
                  <ClipboardCheck className="w-3.5 h-3.5 text-[#2D6A42]" />
                  <span>نوع المهمة / الطلب</span>
                </label>
                <select
                  value={taskRequestType}
                  onChange={(e) =>
                    handleSelectTaskRequestType(
                      e.target.value as TaskRequestTypeKey
                    )
                  }
                  className="w-full min-w-0 px-3 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                >
                  <option value="">اختر نوع الطلب...</option>
                  {TASK_REQUEST_TEMPLATES.map((tpl) => (
                    <option key={tpl.key} value={tpl.key}>
                      {tpl.labelAr}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  عنوان المهمة / التوجيه *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full min-w-0 px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                  placeholder="مثال: فحص يومي — لوحات إنذار الحريق ومخارج الطوارئ"
                />
              </div>

              <div className="min-w-0">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  الأولوية
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as SeverityLevel)}
                  className="w-full min-w-0 px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-sm font-bold"
                >
                  <option value="low">منخفض</option>
                  <option value="medium">متوسط</option>
                  <option value="high">عاجل</option>
                </select>
              </div>

              <div className="min-w-0 max-w-full overflow-hidden">
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  تاريخ التنفيذ
                </label>
                <div className="w-full max-w-full min-w-0 overflow-hidden rounded-xl border border-[#D8DFD8] bg-white">
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="block w-full min-w-0 max-w-full box-border overflow-hidden px-3 py-2.5 bg-transparent text-sm font-mono-tabular appearance-none focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                  />
                </div>
              </div>
            </div>

            {taskRequestType === 'risk_assessment' && (
              <div className="p-3 rounded-xl bg-[#EEFBF2] border border-[#BBF7D0] space-y-1.5">
                <label className="block text-xs font-extrabold text-[#166534]">
                  وصف النشاط أو العملية المطلوب تقييمها (اختياري)
                </label>
                <input
                  type="text"
                  value={riskActivityDesc}
                  onChange={(e) => setRiskActivityDesc(e.target.value)}
                  placeholder="مثال: أعمال صيانة مقاول في مطعم العنبر أو تنظيف غرف المصاعد..."
                  className="w-full px-3.5 py-2 rounded-xl border border-[#86EFAC] bg-white text-sm text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                />
              </div>
            )}

            {/* Inspection Frequency Selector & Auto Checklist (hidden when Manager selects supervisor presets) */}
            {!(isManager && presetAudience === 'supervisor') &&
              (taskRequestType === 'inspection' || taskRequestType === '') && (
              <div className="space-y-3 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-extrabold text-[#3B443B] flex items-center gap-1.5">
                    <CalendarClock className="w-4 h-4 text-[#16A34A] shrink-0" />
                    <span>
                      نوع / دورية الفحص{taskRequestType === 'inspection' ? ' *' : ''}
                    </span>
                  </label>
                  <span className="text-[11px] font-bold text-[#5A655A]">
                    فحص يومي · فحص أسبوعي · فحص شهري
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {TASK_INSPECTION_FREQUENCIES.map((freqOpt) => {
                    const isSelected =
                      taskRequestType === 'inspection' &&
                      inspectionFrequency === freqOpt.key;
                    return (
                      <button
                        key={freqOpt.key}
                        type="button"
                        onClick={() => handleSelectInspectionFrequency(freqOpt.key)}
                        className={`text-start p-3 rounded-xl border-2 transition cursor-pointer flex items-start justify-between gap-2 ${
                          isSelected
                            ? 'bg-[#3B443B] text-white border-[#4ADE80] shadow-xs'
                            : 'bg-white text-[#3B443B] border-[#CBD5CC] hover:bg-[#EEFBF2] hover:border-[#3B443B]'
                        }`}
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs sm:text-sm font-extrabold">
                            {freqOpt.labelAr}
                          </div>
                          <p
                            className={`text-[11px] leading-snug ${
                              isSelected ? 'text-[#DCE5DD]' : 'text-[#5A655A]'
                            }`}
                          >
                            {freqOpt.subtitleAr}
                          </p>
                        </div>
                        {isSelected && (
                          <CheckCircle2 className="w-4 h-4 text-[#4ADE80] shrink-0 mt-0.5" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {taskRequestType === 'inspection' &&
                  (inspectionFrequency ? (
                    !selectedSupervisorPresetId && (
                      <div className="p-3 rounded-xl bg-white border border-[#DCE3DC] space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-[#3B443B] flex items-center gap-1.5">
                            <ClipboardCheck className="w-3.5 h-3.5 text-[#16A34A]" />
                            <span>
                              بنود الفحص المطلوبة ({getInspectionFrequencyLabel(inspectionFrequency)}):
                            </span>
                          </span>
                          <span className="text-[11px] font-bold text-[#166534] bg-[#EEFBF2] border border-[#BBF7D0] px-2 py-0.5 rounded-md">
                            أُدرجت تلقائياً في التعليمات
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {(
                            TASK_INSPECTION_FREQUENCIES.find(
                              (f) => f.key === inspectionFrequency
                            )?.items || []
                          ).map((item, idx) => (
                            <div
                              key={item}
                              className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#F8FAF8] border border-[#E6ECE7] text-xs font-bold text-[#1E251E]"
                            >
                              <span className="w-5 h-5 rounded-md bg-[#3B443B] text-[#4ADE80] font-mono-tabular text-[10px] font-extrabold inline-flex items-center justify-center shrink-0">
                                {idx + 1}
                              </span>
                              <span className="leading-snug">{item}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )
                  ) : (
                    <p className="text-xs font-bold text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                      يرجى اختيار دورية الفحص (فحص يومي / فحص أسبوعي / فحص شهري) لإظهار بنود الفحص المعتمدة.
                    </p>
                  ))}
              </div>
            )}
          </section>

          {/* Section 2: 2 - الموقع والمنطقة والطوابق */}
          <section className="w-full max-w-full min-w-0 overflow-x-hidden p-4 rounded-2xl border border-[#DCE3DC] bg-slate-50/70 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-6 h-6 rounded-lg bg-[#3B443B] text-[#4ADE80] font-mono-tabular text-xs font-extrabold inline-flex items-center justify-center shrink-0">
                  2
                </span>
                <h4 className="text-xs sm:text-sm font-extrabold text-[#3B443B]">
                  2 - الموقع والمنطقة والطوابق
                </h4>
              </div>
              {canManageHotelAreas && onOpenManageHotelAreas && (
                <button
                  type="button"
                  onClick={onOpenManageHotelAreas}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#2D3A33] text-white text-[11px] font-bold hover:bg-[#1f2924] cursor-pointer shrink-0"
                  title="إدارة قائمة المناطق"
                >
                  <Settings2 className="w-3 h-3 text-[#4ADE80]" />
                  <span>إدارة المناطق</span>
                </button>
              )}
            </div>

            {/* Unified Cascading Hotel Location Picker */}
            <div className="w-full max-w-full min-w-0 p-3.5 rounded-xl border border-slate-200 bg-white">
              <StructuredHotelLocationPicker
                value={taskLocation}
                onChange={handleTaskLocationChange}
                previewLabel="موقع المهمة المنسّق تلقائياً"
                previewValue={formatStructuredHotelLocation(taskLocation)}
                showRoomNumber
                roomNumberLabel="رقم الغرفة (اختياري)"
                compact
              />
            </div>

            {/* Optional Multi-Floor Extension */}
            <div className="w-full max-w-full min-w-0 p-3.5 rounded-xl border border-slate-200 bg-white space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
                  <Building2 className="w-4 h-4 text-[#3B443B] shrink-0" />
                  <span>{`الطوابق المشمولة بالمهمة (${selectedFloors.length})`}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setFloorPickerOpen((prev) => !prev)}
                  className="text-xs font-bold text-[#3B443B] hover:underline cursor-pointer"
                >
                  {floorPickerOpen
                    ? 'إخفاء شبكة الطوابق الإضافية'
                    : 'إضافة طوابق متعددة (اختياري)'}
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {selectedFloors.map((fl) => (
                  <span
                    key={fl}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg navy-surface text-white text-xs font-bold font-mono-tabular"
                  >
                    <span>{`الدور ${fl}`}</span>
                    {selectedFloors.length > 1 && fl !== taskLocation.floor && (
                      <button
                        type="button"
                        onClick={() =>
                          toggleFloorSelection(
                            fl,
                            selectedFloors,
                            setSelectedFloors
                          )
                        }
                        aria-label={`إزالة الدور ${fl}`}
                        className="text-[#4ADE80] hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </span>
                ))}
              </div>

              {floorPickerOpen && (
                <div className="pt-2 border-t border-slate-200 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={floorToAdd}
                      onChange={(e) => setFloorToAdd(e.target.value)}
                      className="flex-1 min-w-[140px] px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                    >
                      {HOTEL_LOCATION_FLOORS.map((fl) => (
                        <option key={fl} value={fl}>
                          {`الدور ${fl}`}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        if (!selectedFloors.includes(floorToAdd)) {
                          setSelectedFloors([...selectedFloors, floorToAdd]);
                        }
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-xs font-extrabold cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>إضافة دور</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedFloors([...HOTEL_LOCATION_FLOORS])
                      }
                      className="px-2.5 py-2 rounded-xl bg-white border border-slate-300 text-[11px] font-bold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      تحديد الكل
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedFloors([taskLocation.floor])}
                      className="px-2.5 py-2 rounded-xl bg-white border border-slate-300 text-[11px] font-bold text-rose-700 hover:bg-rose-50 cursor-pointer"
                    >
                      الدور الأساسي فقط
                    </button>
                  </div>
                  <div className="grid grid-cols-6 sm:grid-cols-9 gap-1.5 max-h-40 overflow-y-auto p-1">
                    {HOTEL_LOCATION_FLOORS.map((fl) => {
                      const active = selectedFloors.includes(fl);
                      return (
                        <button
                          key={fl}
                          type="button"
                          onClick={() =>
                            toggleFloorSelection(
                              fl,
                              selectedFloors,
                              setSelectedFloors
                            )
                          }
                          className={`py-1.5 rounded-lg text-[11px] font-bold font-mono-tabular border transition cursor-pointer ${
                            active
                              ? 'navy-surface text-[#4ADE80] border-[#3B443B]'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {fl}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Section 3: 3 - الشفت / الوردية */}
          <section className="p-4 rounded-2xl border border-[#DCE3DC] bg-slate-50/70 space-y-3">
            <div className="flex items-center gap-2 border-b border-slate-200 pb-2.5">
              <span className="w-6 h-6 rounded-lg bg-[#3B443B] text-[#4ADE80] font-mono-tabular text-xs font-extrabold inline-flex items-center justify-center shrink-0">
                3
              </span>
              <h4 className="text-xs sm:text-sm font-extrabold text-[#3B443B]">
                3 - الشفت / الوردية
              </h4>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {SHIFT_OPTIONS.map((opt) => {
                const active = shift === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setShift(opt.id);
                      setAssignQuickNotice(null);
                      if (assigneeFilterMode === 'shift') {
                        setAssigneeFilterMode('all');
                      }
                    }}
                    className={`px-3.5 py-2.5 rounded-xl border text-start transition cursor-pointer ${
                      active
                        ? 'navy-surface text-white border-[#3B443B] shadow-xs'
                        : 'bg-white hover:bg-slate-100 text-slate-800 border-slate-300'
                    }`}
                  >
                    <p className="text-xs sm:text-sm font-extrabold">{opt.ar}</p>
                    <p
                      className={`text-[11px] font-mono-tabular mt-0.5 ${
                        active ? 'text-[#4ADE80]' : 'text-slate-500'
                      }`}
                    >
                      {opt.hours}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 4: 4 - الموظفون المكلفون + Static Instructions + Submit */}
          <section className="p-4 rounded-2xl border border-[#DCE3DC] bg-slate-50/70 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5">
              <div className="flex items-center gap-2">
                <span className="w-6 h-6 rounded-lg bg-[#3B443B] text-[#4ADE80] font-mono-tabular text-xs font-extrabold inline-flex items-center justify-center shrink-0">
                  4
                </span>
                <h4 className="text-xs sm:text-sm font-extrabold text-[#3B443B] inline-flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-[#3B443B]" />
                  <span>{`4 - الموظفون المكلفون (${selectedAssigneeIds.length})`}</span>
                </h4>
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setAssigneeFilterMode('all');
                    setAssignQuickNotice(null);
                    setSelectedAssigneeIds(assignees.map((u) => u.id));
                  }}
                  className="text-xs font-extrabold text-[#3B443B] hover:underline cursor-pointer"
                >
                  تكليف الجميع
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedAssigneeIds([]);
                    setAssignQuickNotice(null);
                  }}
                  className="text-xs font-bold text-slate-500 hover:underline cursor-pointer"
                >
                  تفريغ
                </button>
              </div>
            </div>

            {/* 3 Quick Role & Shift Assignment Buttons */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleQuickAssignStaff}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-extrabold border transition cursor-pointer ${
                  assigneeFilterMode === 'staff'
                    ? 'navy-surface text-white border-slate-900 shadow-xs'
                    : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5 text-[#4ADE80]" />
                <span>إسناد موظف</span>
                <span
                  className={`px-1.5 py-0.2 rounded-md text-[10px] font-mono-tabular ${
                    assigneeFilterMode === 'staff'
                      ? 'bg-white/15 text-[#4ADE80]'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {staffAssignees.length}
                </span>
              </button>

              <button
                type="button"
                onClick={handleQuickAssignShift}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-extrabold border transition cursor-pointer ${
                  assigneeFilterMode === 'shift'
                    ? 'bg-emerald-700 text-white border-emerald-800 shadow-xs'
                    : 'bg-emerald-50 text-emerald-950 border-emerald-300 hover:bg-emerald-100'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>إسناد شفت</span>
                {presentShiftUserIds.length > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded-md text-[10px] font-mono-tabular ${
                      assigneeFilterMode === 'shift'
                        ? 'bg-white/20 text-white'
                        : 'bg-emerald-200/80 text-emerald-950'
                    }`}
                  >
                    {presentShiftUserIds.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={handleQuickAssignSupervisor}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-extrabold border transition cursor-pointer ${
                  assigneeFilterMode === 'supervisor'
                    ? 'bg-[#3B443B] text-white border-[#3B443B] shadow-xs'
                    : 'bg-[#EEF2EE] text-[#3B443B] border-[#D8DFD8] hover:bg-[#E2E8E2]'
                }`}
              >
                <ShieldCheck
                  className={`w-3.5 h-3.5 ${
                    assigneeFilterMode === 'supervisor'
                      ? 'text-[#4ADE80]'
                      : 'text-[#3B443B]'
                  }`}
                />
                <span>إسناد مشرف</span>
                <span
                  className={`px-1.5 py-0.2 rounded-md text-[10px] font-mono-tabular ${
                    assigneeFilterMode === 'supervisor'
                      ? 'bg-white/15 text-[#4ADE80]'
                      : 'bg-white text-[#3B443B]'
                  }`}
                >
                  {supervisorAssignees.length}
                </span>
              </button>

              {assigneeFilterMode !== 'all' && (
                <button
                  type="button"
                  onClick={() => {
                    setAssigneeFilterMode('all');
                    setAssignQuickNotice(null);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  <span>عرض الكل</span>
                </button>
              )}
            </div>

            {assignQuickNotice && (
              <div
                className={`px-3 py-2 rounded-lg border text-[11px] font-bold ${
                  assignQuickNotice.tone === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : assignQuickNotice.tone === 'warning'
                      ? 'bg-[#EEF2EE] border-[#D8DFD8] text-[#3B443B]'
                      : 'bg-[#F4F6F4] border-[#D8DFD8] text-[#3B443B]'
                }`}
              >
                {assignQuickNotice.text}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto">
              {displayedAssignees.length === 0 ? (
                <p className="col-span-full text-xs font-bold text-[#47524A] bg-[#FFFFFF] border border-[#47524A]/15 rounded-xl p-3 text-center">
                  {assigneeFilterMode === 'supervisor'
                    ? 'لا توجد حسابات مشرفي سلامة مطابقة حالياً.'
                    : 'لا توجد حسابات موظفي سلامة مطابقة حالياً.'}
                </p>
              ) : (
                displayedAssignees.map((u) => {
                const checked = selectedAssigneeIds.includes(u.id);
                const isPresentOnShift = presentShiftUserIds.includes(u.id);
                return (
                  <label
                    key={u.id}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border cursor-pointer transition ${
                      checked
                        ? 'bg-[#EEF2EE] border-[#3B443B] text-[#1A241A]'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        toggleAssigneeSelection(
                          u.id,
                          selectedAssigneeIds,
                          setSelectedAssigneeIds
                        )
                      }
                      className="w-4 h-4 accent-[#3B443B] rounded cursor-pointer shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <p className="text-xs font-extrabold truncate">
                          {u.name}
                        </p>
                        {isPresentOnShift && (
                          <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 text-[9px] font-extrabold shrink-0">
                            حاضر
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-500 truncate">
                        {getRoleLabel('ar', u.role)} · {u.loginId}
                      </p>
                    </div>
                  </label>
                );
              })
              )}
            </div>

            {/* Static Pre-Formatted Checklist Instructions (Editable) & Submit */}
            <div className="pt-3 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-4 gap-4 items-end">
              <div className="lg:col-span-3 space-y-1.5">
                <label className="block text-xs font-extrabold text-[#3B443B]">
                  تعليمات تنفيذ المهمة (نص ثابت ومحدد) *
                </label>
                <textarea
                  rows={4}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                  placeholder="تُعبّأ بنود الفحص المعتمدة تلقائياً عند اختيار دورية الفحص (فحص يومي / فحص أسبوعي / فحص شهري)، ويمكنك تعديلها يدوياً..."
                />
              </div>

              <div className="flex flex-col sm:flex-row lg:flex-col gap-2">
                <button
                  type="submit"
                  disabled={isSubmittingTask}
                  className="w-full px-5 py-2.5 rounded-xl navy-surface text-white font-extrabold text-sm cursor-pointer shadow disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isSubmittingTask
                    ? 'جاري الحفظ في السحابة...'
                    : '+ إسناد المهمة للفريق'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="w-full px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            </div>
          </section>
        </form>
      )}

      <section className="space-y-4">
        {/* View Tabs: My Tasks vs All Tasks */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('my')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                activeTab === 'my'
                  ? 'navy-surface text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <UserCheck className="w-4 h-4 text-[#4ADE80]" />
              <span>{lang === 'ar' ? 'مهامي المسندة' : 'My Tasks'}</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono-tabular ${
                  activeTab === 'my'
                    ? 'bg-[#4ADE80] text-[#1B241D] font-bold'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {myTasksCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                activeTab === 'all'
                  ? 'navy-surface text-white shadow-xs'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <ListTodo className="w-4 h-4 text-[#4ADE80]" />
              <span>{lang === 'ar' ? 'سجل جميع المهام والتوجيهات' : 'All Tasks & Directives'}</span>
              <span
                className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono-tabular ${
                  activeTab === 'all'
                    ? 'bg-[#4ADE80] text-[#1B241D] font-bold'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {monthScopedTasks.length}
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <MonthScopeToggle
              value={monthScope}
              onChange={setMonthScope}
              currentMonthCount={currentMonthTasksCount}
              allCount={tasks.length}
            />
            <p className="text-xs text-slate-500 font-semibold">
              {lang === 'ar'
                ? `المعروض حالياً: ${filtered.length} مهمة`
                : `Showing: ${filtered.length} tasks`}
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-base font-extrabold text-slate-900">
            {activeTab === 'my'
              ? lang === 'ar'
                ? `مهامي الميدانية المباشرة (${filtered.length})`
                : `My Field Tasks (${filtered.length})`
              : lang === 'ar'
                ? `جميع المهام والتوجيهات للفريق (${filtered.length})`
                : `All Team Tasks & Directives (${filtered.length})`}
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={lang === 'ar' ? 'بحث في المهام...' : 'Search tasks...'}
                className="ps-9 pe-3 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
              />
            </div>

            <select
              value={shiftFilter}
              onChange={(e) =>
                setShiftFilter(e.target.value as 'all' | ShiftType)
              }
              className="px-3 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-bold text-[#3B443B]"
            >
              <option value="all">
                {lang === 'ar' ? 'جميع الشفتات' : 'All Shifts'}
              </option>
              <option value="morning">
                {lang === 'ar' ? 'شفت صباحي' : 'Morning Shift'}
              </option>
              <option value="evening">
                {lang === 'ar' ? 'شفت مسائي' : 'Evening Shift'}
              </option>
              <option value="night">
                {lang === 'ar' ? 'شفت ليلي' : 'Night Shift'}
              </option>
            </select>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  'all',
                  'open_pending',
                  'open',
                  'pending_supervisor',
                  'approved_by_supervisor',
                ] as const
              ).map((stKey) => (
                <button
                  key={stKey}
                  type="button"
                  onClick={() => setStatusFilter(stKey)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer whitespace-nowrap ${
                    statusFilter === stKey
                      ? 'bg-[#3B443B] text-white border-[#3B443B]'
                      : 'bg-white text-[#3B443B] border-[#D8DFD8] hover:bg-[#F4F6F4]'
                  }`}
                >
                  {stKey === 'all'
                    ? lang === 'ar'
                      ? 'الكل'
                      : 'All'
                    : stKey === 'open_pending'
                      ? lang === 'ar'
                        ? `متأخرة / مفتوحة (${roleScopedTasks.filter((tItem) => tItem.status === 'open' || tItem.status === 'completed_by_staff' || tItem.status === 'pending_supervisor' || tItem.status === 'pending_manager').length})`
                        : `Open & Pending (${roleScopedTasks.filter((tItem) => tItem.status === 'open' || tItem.status === 'completed_by_staff' || tItem.status === 'pending_supervisor' || tItem.status === 'pending_manager').length})`
                      : stKey === 'open'
                        ? lang === 'ar'
                          ? 'مفتوحة'
                          : 'Open'
                        : stKey === 'pending_supervisor'
                          ? lang === 'ar'
                            ? 'بانتظار الاعتماد'
                            : 'Awaiting Approval'
                          : lang === 'ar'
                            ? 'معتمدة'
                            : 'Approved'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center text-sm text-slate-500">
            {lang === 'ar' ? 'لا توجد مهام مطابقة.' : 'No matching tasks found.'}
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((tk) => {
              const isTaskLocked = isRecordLockedAfterApproval(tk);
              const isAwaitingManagerStage =
                (tk.status === 'pending_manager' ||
                  tk.status === 'approved_by_supervisor') &&
                !isTaskLocked;
              const isAssignedToUser = isTaskAssignedToUser(tk, user);
              const userConfirmed = hasUserConfirmedTask(tk, user, users);
              const confirmationProgress = getTaskConfirmationProgress(tk, users);

              const isQaSupervisorView = isQaTester && user.role === 'supervisor';
              const hasStartedExecution =
                Boolean(tk.startedAt) ||
                (Array.isArray(tk.startedByIds) &&
                  (tk.startedByIds.includes(user.id) ||
                    tk.startedByIds.includes(user.loginId)));

              const canAssigneeSubmitExecution =
                !isTaskLocked &&
                !isAwaitingManagerStage &&
                isAssignedToUser &&
                !userConfirmed &&
                !isQaSupervisorView;
              const isAwaitingOthersAfterMyConfirmation =
                !isTaskLocked &&
                !isAwaitingManagerStage &&
                isAssignedToUser &&
                userConfirmed;
              const isAwaitingAssigneeExecution =
                tk.status === 'open' &&
                (!isAssignedToUser || isQaSupervisorView) &&
                (isManager || isSupervisor) &&
                !confirmationProgress.allConfirmed;
              const isSupervisorSelfAssigned =
                !isManager && isSupervisor && isAssignedToUser;
              const canReviewerApproveAnytime =
                !isTaskLocked &&
                !isSupervisorSelfAssigned &&
                (isAwaitingManagerStage
                  ? isExclusiveManager
                  : isExclusiveManager || isSupervisor);
              const hasMissingEmployeeConfirmation =
                confirmationProgress.total > 0 &&
                !confirmationProgress.allConfirmed;
              const canReopenLockedForEmployeeConfirmation =
                isTaskLocked &&
                (isManager || isSupervisor || canUnlockApprovedRecord(user)) &&
                (hasMissingEmployeeConfirmation ||
                  canUnlockApprovedRecord(user));
              const canReviewerReturn =
                (!isTaskLocked &&
                  (isManager || isSupervisor) &&
                  (tk.status === 'completed_by_staff' ||
                    tk.status === 'pending_supervisor' ||
                    isAwaitingManagerStage ||
                    confirmationProgress.hasAnyConfirmed)) ||
                canReopenLockedForEmployeeConfirmation;

              const canEditThisTask =
                canAssign && (!isTaskLocked || canUnlockApprovedRecord(user));
              const taskFreq = inferTaskInspectionFrequency(tk);
              const taskFreqLabel = getInspectionFrequencyLabel(taskFreq);

              return (
                <article
                  key={tk.id}
                  className="p-4 sm:p-5 rounded-2xl border border-slate-200 bg-white space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono-tabular font-extrabold text-slate-900">
                        {tk.id}
                      </span>
                      {taskFreqLabel && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#3B443B] text-[#4ADE80] text-[11px] font-extrabold whitespace-nowrap">
                          <ClipboardCheck className="w-3 h-3 shrink-0" />
                          <span>{taskFreqLabel}</span>
                        </span>
                      )}
                      {tk.isAutoDistributed && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#DCFCE7] text-[#166534] border border-[#86EFAC] text-[11px] font-extrabold whitespace-nowrap">
                          <Wand2 className="w-3 h-3 shrink-0" />
                          <span>توزيع تلقائي</span>
                        </span>
                      )}
                      {isTaskLocked && Boolean(tk.managerApprovedAt) && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FEE2E2] text-[#991B1B] border border-[#FECACA] text-[11px] font-extrabold">
                          <Lock className="w-3 h-3 shrink-0" />
                          <span>
                            {lang === 'ar'
                              ? 'معتمد ومقفل'
                              : 'Approved & Locked'}
                          </span>
                        </span>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-bold text-slate-800">
                        {lang === 'ar' ? `الطوابق: ${tk.floor}` : `Floors: ${tk.floor}`}
                      </span>
                      {tk.locationZone && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-bold text-[#3B443B]">
                            {localizeZoneLabel(lang, tk.locationZone)}
                          </span>
                        </>
                      )}
                      {tk.area && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{localizeAreaLabel(lang, tk.area)}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEF2EE] text-[#3B443B] font-bold">
                        <Clock className="w-3 h-3 text-[#3B443B]" />
                        {(() => {
                          const shOpt = SHIFT_OPTIONS.find(
                            (o) => o.id === (tk.shift || 'morning')
                          );
                          if (!shOpt) {
                            return <span>{getShiftLabel(lang, tk.shift)}</span>;
                          }
                          return (
                            <span className="inline-flex items-center gap-1">
                              <span>{lang === 'ar' ? shOpt.ar : shOpt.en}</span>
                              <span
                                dir="ltr"
                                className="inline-block font-mono-tabular [unicode-bidi:isolate]"
                              >
                                ({shOpt.hours})
                              </span>
                            </span>
                          );
                        })()}
                      </span>
                      {tk.linkedAssessmentId && (
                        <>
                          <span aria-hidden="true">·</span>
                          <button
                            type="button"
                            onClick={() =>
                              onOpenLinkedRiskAssessment?.(tk.linkedAssessmentId!)
                            }
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEFBF2] border border-[#86EFAC] text-[#15803D] font-extrabold font-mono-tabular hover:bg-[#DCFCE7] transition cursor-pointer"
                          >
                            <ClipboardCheck className="w-3 h-3 shrink-0" />
                            <span>
                              {lang === 'ar'
                                ? `تقييم المخاطر: ${tk.linkedAssessmentId}`
                                : `Risk Assessment: ${tk.linkedAssessmentId}`}
                            </span>
                          </button>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <SeverityIndicator level={tk.priority} lang={lang} />
                      <span aria-hidden="true">·</span>
                      <StatusIndicator
                        status={tk.status}
                        lang={lang}
                        isSupervisorDirect={
                          tk.status === 'approved' && !tk.managerApprovedAt
                        }
                      />
                    </div>
                    <span className="font-mono-tabular">
                      {lang === 'ar' ? 'الاستحقاق: ' : 'Due: '}
                      {tk.dueDate}
                    </span>
                  </div>

                  <h4 className="font-extrabold text-slate-900 text-base">
                    {tk.title}
                  </h4>
                  <p className="text-xs sm:text-sm text-slate-600 whitespace-pre-line leading-relaxed">
                    {tk.instructions}
                  </p>

                  {/* Per-Assignee Confirmation & Individual Execution Notes Breakdown */}
                  <TaskAssigneeConfirmationsPanel
                    task={tk}
                    users={users}
                    currentUser={user}
                    lang={lang}
                  />

                  {confirmationProgress.entries.length === 0 && tk.completionNotes && (
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800">
                      <strong>
                        {lang === 'ar' ? 'ملاحظات التنفيذ: ' : 'Completion Notes: '}
                      </strong>
                      {tk.completionNotes}
                    </div>
                  )}

                  {tk.supervisorNotes && (
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950">
                      <strong>
                        {lang === 'ar' ? 'ملاحظة المشرف: ' : 'Supervisor Note: '}
                      </strong>
                      {tk.supervisorNotes}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <span className="text-xs text-slate-500">
                      {lang === 'ar' ? 'المكلفون: ' : 'Assigned To: '}
                      <strong className="text-slate-800">
                        {Array.isArray(tk.assignedToNames) &&
                        tk.assignedToNames.length > 0
                          ? tk.assignedToNames.join('، ')
                          : tk.assignedToName}
                      </strong>
                    </span>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setViewingTask(tk)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D8DFD8] bg-[#F8FAF8] hover:bg-[#3B443B] text-[#3B443B] hover:text-[#4ADE80] font-extrabold text-xs transition cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>التفاصيل</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setSharingTask(tk)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs cursor-pointer"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>{lang === 'ar' ? 'مشاركة واتساب' : 'WhatsApp'}</span>
                      </button>

                      {canEditThisTask && (
                        <button
                          type="button"
                          onClick={() => handleOpenEditTask(tk)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D8DFD8] bg-white hover:bg-[#F4F6F4] text-[#3B443B] font-bold text-xs cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-[#3B443B]" />
                          <span>
                            {lang === 'ar' ? 'تعديل بيانات المهمة' : 'Edit Task'}
                          </span>
                        </button>
                      )}

                      {isAwaitingAssigneeExecution && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EEF2EE] border border-[#D8DFD8] text-[#3B443B] font-extrabold text-xs">
                          <Clock className="w-3.5 h-3.5 text-[#3B443B]" />
                          <span>
                            {lang === 'ar'
                              ? `بانتظار بقية المكلفين (${confirmationProgress.confirmedCount}/${confirmationProgress.total})`
                              : `Awaiting Assignees (${confirmationProgress.confirmedCount}/${confirmationProgress.total})`}
                          </span>
                        </span>
                      )}

                      {isAwaitingOthersAfterMyConfirmation && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#DCFCE7] border border-[#86EFAC] text-[#14532D] font-extrabold text-xs">
                          <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A]" />
                          <span>
                            {confirmationProgress.allConfirmed
                              ? lang === 'ar'
                                ? 'تم تأكيدك — بانتظار الاعتماد'
                                : 'Confirmed — Awaiting Approval'
                              : lang === 'ar'
                                ? `تم تسجيل تأكيدك (${confirmationProgress.confirmedCount}/${confirmationProgress.total})`
                                : `Your Confirmation Saved (${confirmationProgress.confirmedCount}/${confirmationProgress.total})`}
                          </span>
                        </span>
                      )}

                      {canAssigneeSubmitExecution && (
                        <>
                          {hasStartedExecution ? (
                            <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#EEF2EE] border border-[#3B443B]/30 text-[#3B443B] font-extrabold text-xs">
                              <Play className="w-3.5 h-3.5 text-[#16A34A] fill-current" />
                              <span>قيد التنفيذ</span>
                            </span>
                          ) : (
                            onStartTask && (
                              <button
                                type="button"
                                onClick={() => void onStartTask(tk.id)}
                                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-white font-extrabold text-xs shadow-xs cursor-pointer"
                              >
                                <Play className="w-3.5 h-3.5 text-[#4ADE80] fill-current" />
                                <span>بَدْء التنفيذ</span>
                              </button>
                            )
                          )}
                          {isRiskAssessmentTask(tk) && !tk.linkedAssessmentId ? (
                            <button
                              type="button"
                              onClick={() => onOpenRiskAssessmentForTask?.(tk)}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] font-extrabold text-xs shadow-xs cursor-pointer"
                            >
                              <ClipboardCheck className="w-4 h-4" />
                              <span>فتح وتنفيذ تقييم المخاطر (HSE)</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setCompletingTask(tk);
                                setCompletionNotes('');
                                setModalError(null);
                              }}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] font-extrabold text-xs shadow-xs cursor-pointer"
                            >
                              <CheckCircle2 className="w-4 h-4" />
                              <span>إنجاز المهمة</span>
                            </button>
                          )}
                        </>
                      )}

                      {canReviewerReturn && onReturnTask && (
                        <button
                          type="button"
                          onClick={() =>
                            onReturnTask(
                              tk.id,
                              isTaskLocked && hasMissingEmployeeConfirmation
                                ? lang === 'ar'
                                  ? 'أُعيدت المهمة للموظف المُكلَّف لعدم وجود اعتماد/تنفيذ الموظف على الطلب.'
                                  : 'Returned to assignee due to missing employee confirmation.'
                                : lang === 'ar'
                                  ? 'أعيدت المهمة للمُكلَّف لاستكمال التنفيذ والملاحظات.'
                                  : 'Returned to assignee for follow-up.'
                            )
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border font-extrabold text-xs cursor-pointer ${
                            isTaskLocked && hasMissingEmployeeConfirmation
                              ? 'border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900'
                              : 'border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-800'
                          }`}
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>
                            {isTaskLocked && hasMissingEmployeeConfirmation
                              ? lang === 'ar'
                                ? 'إعادة لاعتماد الموظف'
                                : 'Return for Employee Confirmation'
                              : lang === 'ar'
                                ? 'إعادة للمُكلَّف'
                                : 'Return to Assignee'}
                          </span>
                        </button>
                      )}

                      {canReviewerApproveAnytime && onApproveTask && (
                        <button
                          type="button"
                          onClick={() => {
                            void onApproveTask(
                              tk.id,
                              lang === 'ar'
                                ? 'تم التحقق واعتماد إغلاق المهمة رسمياً.'
                                : 'Verified and officially approved.'
                            );
                            triggerMotivationalAppreciation(tk);
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-white font-extrabold text-xs shadow-xs cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4 text-[#4ADE80]" />
                          <span>
                            {isExclusiveManager
                              ? lang === 'ar'
                                ? 'اعتماد وختم نهائي وإغلاق المهمة'
                                : 'Final Approve & Close Task'
                              : lang === 'ar'
                                ? 'اعتماد وإغلاق المهمة'
                                : 'Approve & Close Task'}
                          </span>
                        </button>
                      )}

                      <SuperAdminRecordActions
                        lang={lang}
                        canManage={canManageRecords}
                        onEdit={() => onAdminEditTask?.(tk)}
                        onDelete={() => onAdminDeleteTask?.(tk)}
                        compact
                      />
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Edit Task Modal */}
      {editingTask && canAssign && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditTask}
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h3 className="text-base font-extrabold text-slate-900">
                {lang === 'ar'
                  ? `تعديل بيانات المهمة (${editingTask.id})`
                  : `Edit Task Details (${editingTask.id})`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {editError && (
                <p className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
                  {editError}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'عنوان المهمة *' : 'Task Title *'}
                  </label>
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    دورية الفحص (لمهام الفحص)
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditInspectionFrequency('')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border transition cursor-pointer ${
                        editInspectionFrequency === ''
                          ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]'
                          : 'bg-white text-[#3B443B] border-[#CBD5CC] hover:bg-[#F4F6F4]'
                      }`}
                    >
                      بدون دورية
                    </button>
                    {TASK_INSPECTION_FREQUENCIES.map((freqOpt) => {
                      const active = editInspectionFrequency === freqOpt.key;
                      return (
                        <button
                          key={freqOpt.key}
                          type="button"
                          onClick={() => {
                            setEditInspectionFrequency(freqOpt.key);
                            setEditInstructions(freqOpt.checklistText);
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border transition cursor-pointer ${
                            active
                              ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]'
                              : 'bg-white text-[#3B443B] border-[#CBD5CC] hover:bg-[#EEFBF2]'
                          }`}
                        >
                          {freqOpt.labelAr}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      {lang === 'ar' ? 'اسم المنطقة (قابل للتعديل) *' : 'Area Name *'}
                    </label>
                    <select
                      aria-label="Edit area presets"
                      value=""
                      onChange={(e) => {
                        if (e.target.value) {
                          setEditArea(localizeAreaLabel(lang, e.target.value));
                        }
                      }}
                      className="px-2 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-bold text-slate-700"
                    >
                      <option value="">
                        {lang === 'ar' ? 'اختيار سريع...' : 'Preset...'}
                      </option>
                      {areasList.map((a) => (
                        <option key={a.value} value={a.value}>
                          {lang === 'ar' ? a.ar : a.en}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={editArea}
                      onChange={(e) => setEditArea(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-bold"
                    />
                    <select
                      aria-label={lang === 'ar' ? 'الموقع Zone 1 / 2' : 'Location Zone'}
                      value={editLocationZone}
                      onChange={(e) => setEditLocationZone(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-bold"
                    >
                      {FLOOR_ZONES.map((z) => (
                        <option key={z.value} value={z.value}>
                          {lang === 'ar' ? z.ar : z.en}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'الشفت' : 'Shift'}
                  </label>
                  <select
                    value={editShift}
                    onChange={(e) => setEditShift(e.target.value as ShiftType)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-bold"
                  >
                    {SHIFT_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {lang === 'ar' ? `${opt.ar} (${opt.hours})` : `${opt.en} (${opt.hours})`}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'الأولوية' : 'Priority'}
                  </label>
                  <select
                    value={editPriority}
                    onChange={(e) =>
                      setEditPriority(e.target.value as SeverityLevel)
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-bold"
                  >
                    <option value="low">{lang === 'ar' ? 'منخفض' : 'Low'}</option>
                    <option value="medium">{lang === 'ar' ? 'متوسط' : 'Medium'}</option>
                    <option value="high">{lang === 'ar' ? 'عاجل' : 'High / Urgent'}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    {lang === 'ar' ? 'تاريخ الاستحقاق' : 'Due Date'}
                  </label>
                  <input
                    type="date"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono-tabular"
                  />
                </div>
              </div>

              {/* Edit Multi-Floors */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-extrabold text-slate-800">
                    {lang === 'ar'
                      ? `الطوابق (${editFloors.length})`
                      : `Floors (${editFloors.length})`}
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditFloors([...floors])}
                      className="text-[11px] font-bold text-[#3B443B] hover:underline cursor-pointer"
                    >
                      {lang === 'ar' ? 'جميع الطوابق' : 'All'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditFloors([floors[0] || '01'])}
                      className="text-[11px] font-bold text-slate-500 hover:underline cursor-pointer"
                    >
                      {lang === 'ar' ? 'طابق واحد' : 'Reset'}
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {editFloors.map((fl) => (
                    <span
                      key={fl}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg navy-surface text-white text-xs font-bold font-mono-tabular"
                    >
                      <span>{fl}</span>
                      {editFloors.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            toggleFloorSelection(fl, editFloors, setEditFloors)
                          }
                          className="text-[#4ADE80] hover:text-white cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={editFloorToAdd}
                    onChange={(e) => setEditFloorToAdd(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold"
                  >
                    {floors.map((fl) => (
                      <option key={fl} value={fl}>
                        {lang === 'ar' ? `الطابق ${fl}` : `Floor ${fl}`}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      if (!editFloors.includes(editFloorToAdd)) {
                        setEditFloors([...editFloors, editFloorToAdd]);
                      }
                    }}
                    className="px-3 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] text-xs font-extrabold cursor-pointer"
                  >
                    {lang === 'ar' ? '+ إضافة طابق' : '+ Add Floor'}
                  </button>
                </div>
              </div>

              {/* Edit Multi-Employees */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-extrabold text-slate-800">
                    {lang === 'ar'
                      ? `الموظفون المكلفون (${editAssigneeIds.length})`
                      : `Assigned Employees (${editAssigneeIds.length})`}
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setEditAssigneeIds(assignees.map((u) => u.id))
                      }
                      className="text-[11px] font-bold text-[#3B443B] hover:underline cursor-pointer"
                    >
                      {lang === 'ar' ? 'تكليف الجميع' : 'Select All'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditAssigneeIds([])}
                      className="text-[11px] font-bold text-slate-500 hover:underline cursor-pointer"
                    >
                      {lang === 'ar' ? 'تفريغ' : 'Clear'}
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto">
                  {assignees.map((u) => {
                    const checked = editAssigneeIds.includes(u.id);
                    return (
                      <label
                        key={u.id}
                        className={`flex items-center gap-2 p-2 rounded-xl border cursor-pointer text-xs ${
                          checked
                            ? 'bg-[#EEF2EE] border-[#3B443B] font-bold text-[#1A241A]'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            toggleAssigneeSelection(
                              u.id,
                              editAssigneeIds,
                              setEditAssigneeIds
                            )
                          }
                          className="w-4 h-4 accent-[#3B443B]"
                        />
                        <span className="truncate">{u.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  {lang === 'ar' ? 'التعليمات' : 'Instructions'}
                </label>
                <textarea
                  rows={2}
                  value={editInstructions}
                  onChange={(e) => setEditInstructions(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditingTask(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl navy-surface text-white text-xs font-extrabold cursor-pointer"
              >
                {lang === 'ar' ? 'حفظ التعديلات' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Complete Task Modal */}
      {completingTask && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pt-[max(1rem,env(safe-area-inset-top))] sm:pb-[max(1rem,env(safe-area-inset-bottom))]">
          <form
            onSubmit={handleCompleteSubmit}
            className="bg-white rounded-2xl border border-[#D8DFD8] shadow-2xl flex flex-col w-full max-w-lg max-h-[86vh] supports-[height:100dvh]:max-h-[86dvh] overflow-hidden"
          >
            <div className="shrink-0 flex items-center justify-between px-6 py-4 border-b border-[#2E362E] bg-[#3B443B] text-white">
              <div className="min-w-0">
                <p className="text-[11px] font-extrabold text-[#4ADE80]">
                  {lang === 'ar'
                    ? 'إدارة السلامة — فندق بولمان زمزم مكة'
                    : 'Pullman Zamzam Makkah — Safety Department'}
                </p>
                <h3 className="text-base font-extrabold text-white mt-0.5">
                  {lang === 'ar'
                    ? `إنجاز المهمة | Complete Task (${completingTask.id})`
                    : `Complete Task | إنجاز المهمة (${completingTask.id})`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCompletingTask(null)}
                aria-label={lang === 'ar' ? 'إغلاق' : 'Close'}
                className="p-2 rounded-xl text-white/75 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0 touch-manipulation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch] p-6 space-y-4">
              <div className="p-3 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8] space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs font-extrabold text-[#3B443B]">
                    {completingTask.title}
                  </p>
                  {getInspectionFrequencyLabel(
                    inferTaskInspectionFrequency(completingTask)
                  ) && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#3B443B] text-[#4ADE80] text-[10px] font-extrabold">
                      <ClipboardCheck className="w-3 h-3 shrink-0" />
                      <span>
                        {getInspectionFrequencyLabel(
                          inferTaskInspectionFrequency(completingTask)
                        )}
                      </span>
                    </span>
                  )}
                </div>
                <p className="text-[11px] font-semibold text-[#5C675E]">
                  {lang === 'ar'
                    ? `الطوابق: ${completingTask.floor} · ${localizeAreaLabel(lang, completingTask.area)}`
                    : `Floors: ${completingTask.floor} · ${localizeAreaLabel(lang, completingTask.area)}`}
                </p>
                {completingTask.instructions &&
                  completingTask.instructions !== completingTask.title && (
                    <p className="text-[11px] font-semibold text-[#3B443B] whitespace-pre-line leading-relaxed pt-1.5 border-t border-[#DCE3DC]">
                      {completingTask.instructions}
                    </p>
                  )}
                {getTaskConfirmationProgress(completingTask, users).total > 1 && (
                  <p className="mt-2 pt-2 border-t border-[#DCE3DC] text-[11px] font-bold text-[#14532D]">
                    {lang === 'ar'
                      ? `سيُحفظ تأكيدك وملاحظاتك باسم (${user.name}) بشكل مستقل، وتبقى المهمة مفتوحة لبقية المكلفين حتى يؤكد الجميع إنجازها.`
                      : `Your confirmation and note will be saved independently under (${user.name}); the task stays open for remaining co-assignees.`}
                  </p>
                )}
              </div>

              {modalError && (
                <p className="p-3 rounded-xl bg-[#FEE2E2] border border-[#FCA5A5] text-[#991B1B] text-xs font-bold">
                  {modalError}
                </p>
              )}

              {/* Room Escape Map & Phone Check Editor (Floor-only picker OR pre-assigned rooms) */}
              {completingTask.roomMapCheckTask ? (
                (() => {
                  const meta = completingTask.roomMapCheckTask!;
                  const isP12Floor = meta.floor.trim().toUpperCase() === 'P12';
                  const isFloorOnlyMode = meta.roomNumbers.length === 0;
                  const validFloorRooms = getRoomNumbersForFloor(meta.floor);
                  const validRoomsSet = new Set(validFloorRooms);
                  const completedOkTaskRoomsSet = new Set<string>(
                    validFloorRooms.filter((rm) => {
                      if (meta.completedResults?.[rm]) return false;
                      const saved = getVerifiedFloorRoomEntry(
                        meta.floor,
                        rm,
                        liveTaskFloorDoc
                      );
                      return Boolean(saved) && !isRoomEntryIssue(saved);
                    })
                  );
                  const inspectedTaskAuditInfo = inspectedTaskAuditRoom
                    ? (() => {
                        const verified = getVerifiedFloorRoomEntry(
                          meta.floor,
                          inspectedTaskAuditRoom,
                          liveTaskFloorDoc
                        );
                        if (!verified) return null;
                        return {
                          roomKey: inspectedTaskAuditRoom,
                          label: getRoomOrFacilityDisplayLabel(
                            meta.floor,
                            inspectedTaskAuditRoom
                          ),
                          details: formatRoomCheckAuditDetails(
                            verified,
                            liveTaskFloorDoc,
                            (iso) => (iso ? formatMakkahTimestamp(iso, true) : '')
                          ),
                        };
                      })()
                    : null;
                  const remainingFloorRoomsCount =
                    validFloorRooms.length - completedOkTaskRoomsSet.size;
                  const queryClean = taskRoomQuery.trim().toLowerCase();
                  const filteredPickerRooms = validFloorRooms.filter((rm) => {
                    if (
                      !showCompletedTaskRooms &&
                      completedOkTaskRoomsSet.has(rm)
                    ) {
                      return false;
                    }
                    if (!queryClean) return true;
                    const label = getRoomOrFacilityDisplayLabel(
                      meta.floor,
                      rm
                    ).toLowerCase();
                    return (
                      rm.toLowerCase().includes(queryClean) ||
                      label.includes(queryClean)
                    );
                  });
                  const activeRoomRows = isFloorOnlyMode
                    ? validFloorRooms.filter((rm) => Boolean(roomCheckDraft[rm]))
                    : meta.roomNumbers;

                  const handleAddTypedTaskRooms = () => {
                    const tokens = taskRoomQuery
                      .split(/[\s,،]+/)
                      .map((s) => s.trim())
                      .filter(Boolean);
                    if (tokens.length === 0) return;
                    const matched = tokens.filter(
                      (t) =>
                        validRoomsSet.has(t) && !completedOkTaskRoomsSet.has(t)
                    );
                    const alreadyDone = tokens.filter((t) =>
                      completedOkTaskRoomsSet.has(t)
                    );
                    const invalid = tokens.filter((t) => !validRoomsSet.has(t));
                    if (matched.length > 0) {
                      setRoomCheckDraft((prev) => {
                        const next = { ...prev };
                        for (const rm of matched) {
                          if (!next[rm]) {
                            next[rm] = {};
                          }
                        }
                        return next;
                      });
                      setTaskRoomQuery('');
                      setModalError(null);
                    }
                    if (alreadyDone.length > 0 && matched.length === 0) {
                      setModalError(
                        lang === 'ar'
                          ? isP12Floor
                            ? `النقطة (${alreadyDone.join('، ')}) تم فحصها مسبقاً في الطابق ${meta.floor}.`
                            : `الغرفة (${alreadyDone.join('، ')}) تم فحصها مسبقاً في الطابق ${meta.floor}.`
                          : isP12Floor
                            ? `Map point (${alreadyDone.join(', ')}) is already checked on Floor ${meta.floor}.`
                            : `Room (${alreadyDone.join(', ')}) is already checked on Floor ${meta.floor}.`
                      );
                      return;
                    }
                    if (invalid.length > 0 && matched.length === 0) {
                      setModalError(
                        lang === 'ar'
                          ? isP12Floor
                            ? `رقم النقطة (${invalid.join('، ')}) غير موجود في الطابق ${meta.floor}.`
                            : `رقم الغرفة (${invalid.join('، ')}) غير موجود في الطابق ${meta.floor}.`
                          : isP12Floor
                            ? `Map point (${invalid.join(', ')}) is not valid on Floor ${meta.floor}.`
                            : `Room (${invalid.join(', ')}) is not valid on Floor ${meta.floor}.`
                      );
                    }
                  };

                  return (
                    <div className="space-y-3">
                      {isFloorOnlyMode ? (
                        <>
                          <div className="p-3 rounded-xl bg-[#EEF2EE] border border-[#D8DFD8] space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-extrabold text-[#3B443B]">
                                {lang === 'ar'
                                  ? isP12Floor
                                    ? `الطابق ${meta.floor} — اختر نقاط الخريطة التي تم فحصها *`
                                    : `الطابق ${meta.floor} — اختر الغرف التي تم فحصها *`
                                  : isP12Floor
                                    ? `Floor ${meta.floor} — Select Checked Map Points *`
                                    : `Floor ${meta.floor} — Select Checked Rooms *`}
                              </p>
                              {activeRoomRows.length > 0 && (
                                <span className="px-2 py-0.5 rounded-md bg-[#3B443B] text-[#4ADE80] text-[11px] font-extrabold font-mono-tabular">
                                  {lang === 'ar'
                                    ? `${activeRoomRows.length} ${isP12Floor ? 'نقطة' : 'غرفة'}`
                                    : `${activeRoomRows.length} selected`}
                                </span>
                              )}
                            </div>

                            {completedOkTaskRoomsSet.size > 0 && (
                              <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-900">
                                <span>
                                  {lang === 'ar'
                                    ? `المتبقية: ${remainingFloorRoomsCount} · تم إخفاء ${completedOkTaskRoomsSet.size} ${isP12Floor ? 'نقطة منجزة' : 'غرفة منجزة'} تلقائياً`
                                    : `Remaining: ${remainingFloorRoomsCount} · ${completedOkTaskRoomsSet.size} completed auto-hidden`}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setShowCompletedTaskRooms((prev) => !prev)
                                  }
                                  className="text-emerald-800 underline font-extrabold cursor-pointer"
                                >
                                  {showCompletedTaskRooms
                                    ? lang === 'ar'
                                      ? 'إخفاء المنجزة'
                                      : 'Hide done'
                                    : lang === 'ar'
                                      ? `إظهار المنجزة (${completedOkTaskRoomsSet.size})`
                                      : `Show done (${completedOkTaskRoomsSet.size})`}
                                </button>
                              </div>
                            )}

                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                inputMode="numeric"
                                value={taskRoomQuery}
                                onChange={(e) => {
                                  setTaskRoomQuery(e.target.value);
                                  if (modalError) setModalError(null);
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleAddTypedTaskRooms();
                                  }
                                }}
                                placeholder={
                                  lang === 'ar'
                                    ? isP12Floor
                                      ? `ابحث أو اكتب رقم النقطة (مثال: ${validFloorRooms[0] || '1'})`
                                      : `ابحث أو اكتب رقم الغرفة (مثال: ${validFloorRooms[0] || '3301'})`
                                    : isP12Floor
                                      ? `Type point number (e.g., ${validFloorRooms[0] || '1'})`
                                      : `Type room number (e.g., ${validFloorRooms[0] || '3301'})`
                                }
                                className="flex-1 px-3 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-semibold text-[#1B241D] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                              />
                              <button
                                type="button"
                                onClick={handleAddTypedTaskRooms}
                                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-[#4ADE80] text-xs font-extrabold cursor-pointer touch-manipulation shrink-0"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>{lang === 'ar' ? 'إضافة' : 'Add'}</span>
                              </button>
                            </div>

                            {inspectedTaskAuditInfo && (
                              <div className="p-2.5 rounded-xl border border-emerald-300 bg-emerald-50 text-[11px] space-y-1 text-emerald-950">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-extrabold">
                                    {lang === 'ar'
                                      ? `✓ تفاصيل الفحص — الطابق ${meta.floor} · ${inspectedTaskAuditInfo.label}`
                                      : `✓ Check Audit — Floor ${meta.floor} · ${inspectedTaskAuditInfo.label}`}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setInspectedTaskAuditRoom(null)
                                    }
                                    className="px-1.5 py-0.5 rounded bg-white border border-emerald-300 text-emerald-900 font-bold cursor-pointer"
                                  >
                                    {lang === 'ar' ? 'إغلاق' : 'Close'}
                                  </button>
                                </div>
                                <p className="font-semibold">
                                  <span className="font-extrabold">
                                    {lang === 'ar' ? 'الفاحص: ' : 'By: '}
                                  </span>
                                  {inspectedTaskAuditInfo.details.inspectorName}
                                  {inspectedTaskAuditInfo.details.inspectorBadgeId
                                    ? ` (#${inspectedTaskAuditInfo.details.inspectorBadgeId})`
                                    : ''}
                                  {' · '}
                                  <span className="font-mono-tabular">
                                    {inspectedTaskAuditInfo.details.checkedAtRiyadh}
                                  </span>
                                </p>
                                {onResetRoomCheck && (isManager || isSupervisor) && (
                                  <div className="pt-1.5 border-t border-emerald-200/80 flex flex-wrap items-center justify-between gap-2">
                                    {confirmResetTaskRoomKey ===
                                    inspectedTaskAuditInfo.roomKey ? (
                                      <>
                                        <span className="font-extrabold text-rose-800">
                                          {lang === 'ar'
                                            ? `تأكيد إزالة علامة (✓) عن «${inspectedTaskAuditInfo.label}»؟`
                                            : `Confirm clearing (✓) for "${inspectedTaskAuditInfo.label}"?`}
                                        </span>
                                        <div className="flex items-center gap-1.5">
                                          <button
                                            type="button"
                                            disabled={resettingTaskRoom}
                                            onClick={() =>
                                              setConfirmResetTaskRoomKey(null)
                                            }
                                            className="px-2 py-0.5 rounded bg-white border border-slate-300 text-slate-700 font-bold cursor-pointer"
                                          >
                                            {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                                          </button>
                                          <button
                                            type="button"
                                            disabled={resettingTaskRoom}
                                            onClick={async () => {
                                              setResettingTaskRoom(true);
                                              try {
                                                const res =
                                                  await onResetRoomCheck(
                                                    meta.floor,
                                                    inspectedTaskAuditInfo.roomKey
                                                  );
                                                if (res.ok) {
                                                  setConfirmResetTaskRoomKey(
                                                    null
                                                  );
                                                  setInspectedTaskAuditRoom(
                                                    null
                                                  );
                                                } else if (res.error) {
                                                  setModalError(res.error);
                                                }
                                              } finally {
                                                setResettingTaskRoom(false);
                                              }
                                            }}
                                            className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white font-extrabold cursor-pointer disabled:opacity-50"
                                          >
                                            {lang === 'ar'
                                              ? 'تأكيد إعادة الفتح'
                                              : 'Confirm Reset'}
                                          </button>
                                        </div>
                                      </>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setConfirmResetTaskRoomKey(
                                            inspectedTaskAuditInfo.roomKey
                                          )
                                        }
                                        className="px-2 py-0.5 rounded border border-rose-300 bg-white hover:bg-rose-50 text-rose-700 font-extrabold cursor-pointer"
                                      >
                                        {lang === 'ar'
                                          ? 'إعادة فتح للفحص (إزالة ✓)'
                                          : 'Reset for Re-Inspection (Clear ✓)'}
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}

                            {filteredPickerRooms.length === 0 ? (
                              <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/70 text-center text-xs font-extrabold text-emerald-900">
                                {remainingFloorRoomsCount === 0 && !queryClean
                                  ? lang === 'ar'
                                    ? `✓ جميع ${isP12Floor ? 'نقاط' : 'غرف'} الطابق ${meta.floor} مفحوصة ومكتملة بالفعل.`
                                    : `✓ All ${isP12Floor ? 'points' : 'rooms'} on Floor ${meta.floor} are already checked.`
                                  : lang === 'ar'
                                    ? 'لا توجد غرف متبقية مطابقة للبحث.'
                                    : 'No remaining rooms match your search.'}
                              </div>
                            ) : (
                              <div className="max-h-36 overflow-y-auto overscroll-contain p-2 rounded-xl border border-[#D8DFD8] bg-white grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                                {filteredPickerRooms.map((rm) => {
                                  const isPicked = Boolean(roomCheckDraft[rm]);
                                  const isDoneOk =
                                    completedOkTaskRoomsSet.has(rm);
                                  const isInspected =
                                    inspectedTaskAuditRoom === rm;
                                  const itemLabel = getRoomOrFacilityDisplayLabel(
                                    meta.floor,
                                    rm
                                  );
                                  return (
                                    <button
                                      key={rm}
                                      type="button"
                                      title={
                                        isDoneOk
                                          ? lang === 'ar'
                                            ? 'منجز مسبقاً — اضغط لعرض اسم الفاحص والوقت'
                                            : 'Already checked — tap to view inspector & timestamp'
                                          : undefined
                                      }
                                      onClick={() => {
                                        if (isDoneOk) {
                                          setInspectedTaskAuditRoom((prev) =>
                                            prev === rm ? null : rm
                                          );
                                          return;
                                        }
                                        setRoomCheckDraft((prev) => {
                                          if (prev[rm]) {
                                            const next = { ...prev };
                                            delete next[rm];
                                            return next;
                                          }
                                          return {
                                            ...prev,
                                            [rm]: {},
                                          };
                                        });
                                        setModalError(null);
                                      }}
                                      className={`py-1.5 px-1.5 rounded-lg text-xs font-mono-tabular font-extrabold border transition touch-manipulation truncate cursor-pointer ${
                                        isDoneOk
                                          ? isInspected
                                            ? 'bg-emerald-700 text-white border-emerald-700'
                                            : 'bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-200'
                                          : isPicked
                                            ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B] shadow-xs'
                                            : 'bg-[#F4F6F4] text-[#3B443B] border-[#D8DFD8] hover:border-[#3B443B]'
                                      }`}
                                    >
                                      {isDoneOk ? `✓ ${itemLabel}` : itemLabel}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-[#EEF2EE] border border-[#D8DFD8]">
                          <div>
                            <p className="text-xs font-extrabold text-[#3B443B]">
                              {lang === 'ar'
                                ? `الطابق ${meta.floor} — ${isP12Floor ? 'النقاط المسندة' : 'الغرف المسندة'} (${meta.roomNumbers.length} ${isP12Floor ? 'نقطة' : 'غرفة'})`
                                : `Floor ${meta.floor} — Assigned (${meta.roomNumbers.length})`}
                            </p>
                            <p className="text-[11px] font-semibold text-[#5C675E] mt-0.5 font-mono-tabular">
                              {meta.roomNumbers
                                .map((rm) =>
                                  getRoomOrFacilityDisplayLabel(meta.floor, rm)
                                )
                                .join('، ')}
                            </p>
                          </div>
                        </div>
                      )}

                      {activeRoomRows.length > 0 && (
                        <div className="rounded-xl border border-[#D8DFD8] overflow-hidden divide-y divide-[#E4E9E4]">
                          <div
                            className={`grid ${
                              isFloorOnlyMode
                                ? 'grid-cols-[minmax(68px,1fr)_auto_auto_24px]'
                                : 'grid-cols-[minmax(68px,1fr)_auto_auto]'
                            } items-center gap-2 px-3 py-2 bg-[#F4F6F4] text-[11px] font-extrabold text-[#3B443B]`}
                          >
                            <span>
                              {isP12Floor
                                ? lang === 'ar'
                                  ? 'نقطة خريطة'
                                  : 'Map Point'
                                : lang === 'ar'
                                  ? 'الغرفة / الموقع'
                                  : 'Room / Site'}
                            </span>
                            <span>{lang === 'ar' ? 'خريطة' : 'Map'}</span>
                            <span>{lang === 'ar' ? 'تلفون' : 'Phone'}</span>
                            {isFloorOnlyMode && <span />}
                          </div>
                          {activeRoomRows.map((rm) => {
                            const entry = roomCheckDraft[rm] || {};
                            const savedLive = getVerifiedFloorRoomEntry(
                              meta.floor,
                              rm,
                              liveTaskFloorDoc
                            );
                            const alreadyDoneLive =
                              !isFloorOnlyMode &&
                              Boolean(savedLive) &&
                              !isRoomEntryIssue(savedLive);
                            const liveAudit = savedLive
                              ? formatRoomCheckAuditDetails(
                                  savedLive,
                                  liveTaskFloorDoc,
                                  (iso) =>
                                    iso ? formatMakkahTimestamp(iso, true) : ''
                                )
                              : null;
                            const displayLabel = getRoomOrFacilityDisplayLabel(
                              meta.floor,
                              rm
                            );
                            return (
                              <div
                                key={rm}
                                className={`grid ${
                                  isFloorOnlyMode
                                    ? 'grid-cols-[minmax(68px,1fr)_auto_auto_24px]'
                                    : 'grid-cols-[minmax(68px,1fr)_auto_auto]'
                                } items-center gap-2 px-3 py-2 ${
                                  alreadyDoneLive ? 'bg-emerald-50/50' : 'bg-white'
                                }`}
                              >
                                <div className="min-w-0">
                                  <span className="font-mono-tabular font-extrabold text-xs text-[#1B241D]">
                                    {displayLabel}
                                  </span>
                                  {alreadyDoneLive && liveAudit && (
                                    <span className="block text-[10px] font-bold text-emerald-700 truncate">
                                      {lang === 'ar'
                                        ? `✓ ${liveAudit.inspectorName}${liveAudit.inspectorBadgeId ? ` (#${liveAudit.inspectorBadgeId})` : ''} · ${liveAudit.checkedAtRiyadh}`
                                        : `✓ ${liveAudit.inspectorName}${liveAudit.inspectorBadgeId ? ` (#${liveAudit.inspectorBadgeId})` : ''} · ${liveAudit.checkedAtRiyadh}`}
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
                                        onClick={() => {
                                          setRoomCheckDraft((prev) => ({
                                            ...prev,
                                            [rm]: {
                                              ...prev[rm],
                                              map: opt.id,
                                            },
                                          }));
                                          setModalError(null);
                                        }}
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
                                  {entry.map === 'battery' && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-extrabold">
                                      {lang === 'ar' ? 'بطارية (سابق)' : 'Legacy'}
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
                                    const active = entry.phone === opt.id;
                                    const activeCls =
                                      opt.id === 'OK'
                                        ? 'bg-emerald-600 text-white border-emerald-600'
                                        : 'bg-rose-600 text-white border-rose-600';
                                    return (
                                      <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => {
                                          setRoomCheckDraft((prev) => ({
                                            ...prev,
                                            [rm]: {
                                              ...prev[rm],
                                              phone: opt.id,
                                            },
                                          }));
                                          setModalError(null);
                                        }}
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
                                {isFloorOnlyMode && (
                                  <button
                                    type="button"
                                    aria-label={`Remove ${rm}`}
                                    onClick={() => {
                                      setRoomCheckDraft((prev) => {
                                        const next = { ...prev };
                                        delete next[rm];
                                        return next;
                                      });
                                    }}
                                    className="p-0.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer touch-manipulation"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                          {lang === 'ar'
                            ? 'ملاحظات إضافية (اختياري)'
                            : 'Additional Notes (Optional)'}
                        </label>
                        <textarea
                          rows={2}
                          value={completionNotes}
                          onChange={(e) => setCompletionNotes(e.target.value)}
                          className="w-full px-3.5 py-2 rounded-xl border border-[#D8DFD8] bg-white text-sm text-[#1B241D] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                          placeholder={
                            lang === 'ar'
                              ? 'ملاحظة إضافية إن وجدت (يتم توثيق أرقام ونتائج الغرف تلقائياً)...'
                              : 'Optional note (checked rooms are summarized automatically)...'
                          }
                        />
                      </div>
                    </div>
                  );
                })()
              ) : (
                <>
                  {/* Quick-Fill Execution Note Chips */}
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#3B443B]">
                      <Sparkles className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
                      <span>
                        {lang === 'ar'
                          ? 'إدراج سريع لملاحظة تنفيذ جاهزة (يمكنك التعديل بعدها):'
                          : 'Quick-Fill Execution Notes (editable after insert):'}
                      </span>
                    </div>
                    <div className="flex flex-col gap-2">
                      {TASK_COMPLETION_QUICK_NOTES.map((chip) => {
                        const chipText = lang === 'ar' ? chip.ar : chip.en;
                        const isSelected = completionNotes.trim() === chipText.trim();
                        return (
                          <button
                            key={chip.id}
                            type="button"
                            onClick={() => {
                              setCompletionNotes(chipText);
                              setModalError(null);
                            }}
                            className={`w-full text-start px-3.5 py-2.5 rounded-xl border text-xs font-bold leading-relaxed transition cursor-pointer flex items-start gap-2 ${
                              isSelected
                                ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B] shadow-xs'
                                : 'bg-[#F4F6F4] hover:bg-[#DCFCE7] text-[#3B443B] border-[#D8DFD8] hover:border-[#4ADE80]'
                            }`}
                          >
                            <CheckCircle2
                              className={`w-4 h-4 shrink-0 mt-0.5 ${
                                isSelected ? 'text-[#4ADE80]' : 'text-[#16A34A]'
                              }`}
                            />
                            <span>{chipText}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                      {lang === 'ar' ? 'ملاحظات التنفيذ *' : 'Execution / Completion Notes *'}
                    </label>
                    <textarea
                      rows={3}
                      value={completionNotes}
                      onChange={(e) => {
                        setCompletionNotes(e.target.value);
                        if (modalError) setModalError(null);
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-sm text-[#1B241D] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                      placeholder={
                        lang === 'ar'
                          ? 'صف ما تم تنفيذه ميدانياً أو اختر إحدى العبارات الجاهزة أعلاه...'
                          : 'Describe the completed actions in the field or pick a quick-fill note above...'
                      }
                    />
                  </div>
                </>
              )}
            </div>

            <div className="shrink-0 px-6 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-[#E4E9E4] bg-[#F4F6F4] flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setCompletingTask(null)}
                className="px-4 py-2 rounded-xl border border-[#D8DFD8] bg-white hover:bg-[#EEF2EE] text-xs font-bold text-[#3B443B] cursor-pointer touch-manipulation"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={
                  Boolean(completingTask.roomMapCheckTask) &&
                  !validateRoomMapTaskReady().ready
                }
                onClick={executeCompleteSubmit}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1B241D] text-xs font-black shadow-xs transition cursor-pointer touch-manipulation disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {lang === 'ar'
                    ? 'تأكيد تنفيذي وحفظ الملاحظة'
                    : 'Confirm My Execution & Save Note'}
                </span>
              </button>
            </div>

            {confirmRoomTaskSubmitOpen && completingTask.roomMapCheckTask && (
              <div className="fixed inset-0 z-60 bg-slate-950/60 flex items-center justify-center p-4">
                <div className="bg-white rounded-2xl border border-[#D8DFD8] shadow-2xl w-full max-w-sm p-5 space-y-4">
                  <div className="space-y-1.5">
                    <h4 className="text-sm font-extrabold text-[#1B241D]">
                      {lang === 'ar'
                        ? 'تأكيد تسجيل الفحص الميداني'
                        : 'Confirm Field Check'}
                    </h4>
                    <p className="text-xs font-semibold text-[#3B443B] leading-relaxed">
                      {lang === 'ar'
                        ? 'هل تم فحص الموقع فعلياً؟ سيُسجّل الفحص باسمك والوقت الحالي.'
                        : 'Was this location physically inspected? This check will be logged under your name and current time.'}
                    </p>
                  </div>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmRoomTaskSubmitOpen(false)}
                      className="px-4 py-2 rounded-xl border border-[#D8DFD8] bg-white hover:bg-[#EEF2EE] text-xs font-bold text-[#3B443B] cursor-pointer"
                    >
                      {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      onClick={commitRoomMapTaskCompletion}
                      className="px-4 py-2 rounded-xl bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1B241D] text-xs font-black cursor-pointer"
                    >
                      {lang === 'ar' ? 'تأكيد' : 'Confirm'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </form>
        </div>
      )}
      {/* Task Details Modal */}
      {viewingTask && (
        <div
          dir="rtl"
          className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl border border-[#DCE3DC] shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-4 bg-[#3B443B] text-white">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono-tabular text-xs font-extrabold text-[#4ADE80]">
                    {viewingTask.id}
                  </span>
                  {getInspectionFrequencyLabel(
                    inferTaskInspectionFrequency(viewingTask)
                  ) && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-[#4ADE80] text-[#1A241A] text-[11px] font-extrabold">
                      <ClipboardCheck className="w-3 h-3 shrink-0" />
                      <span>
                        {getInspectionFrequencyLabel(
                          inferTaskInspectionFrequency(viewingTask)
                        )}
                      </span>
                    </span>
                  )}
                </div>
                <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                  {viewingTask.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setViewingTask(null)}
                aria-label="إغلاق"
                className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-2.5 rounded-xl bg-[#F8FAF8] border border-[#DCE3DC]">
                  <p className="text-[10px] font-bold text-[#5A655A]">الطوابق</p>
                  <p className="text-xs font-extrabold text-[#1E251E] mt-0.5 font-mono-tabular">
                    {viewingTask.floor}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-[#F8FAF8] border border-[#DCE3DC]">
                  <p className="text-[10px] font-bold text-[#5A655A]">المنطقة</p>
                  <p className="text-xs font-extrabold text-[#1E251E] mt-0.5 truncate">
                    {localizeAreaLabel(lang, viewingTask.area)}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-[#F8FAF8] border border-[#DCE3DC]">
                  <p className="text-[10px] font-bold text-[#5A655A]">الشفت</p>
                  <p className="text-xs font-extrabold text-[#1E251E] mt-0.5">
                    {(() => {
                      const shOpt = SHIFT_OPTIONS.find(
                        (o) => o.id === (viewingTask.shift || 'morning')
                      );
                      if (!shOpt) return getShiftLabel(lang, viewingTask.shift);
                      return (
                        <span className="inline-flex items-center gap-1 flex-wrap">
                          <span>{lang === 'ar' ? shOpt.ar : shOpt.en}</span>
                          <span
                            dir="ltr"
                            className="inline-block font-mono-tabular [unicode-bidi:isolate]"
                          >
                            ({shOpt.hours})
                          </span>
                        </span>
                      );
                    })()}
                  </p>
                </div>
                <div className="p-2.5 rounded-xl bg-[#F8FAF8] border border-[#DCE3DC]">
                  <p className="text-[10px] font-bold text-[#5A655A]">الاستحقاق</p>
                  <p className="text-xs font-extrabold text-[#1E251E] mt-0.5 font-mono-tabular">
                    {viewingTask.dueDate}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <SeverityIndicator level={viewingTask.priority} lang={lang} />
                <StatusIndicator
                  status={viewingTask.status}
                  lang={lang}
                  isSupervisorDirect={
                    viewingTask.status === 'approved' &&
                    !viewingTask.managerApprovedAt
                  }
                />
                {viewingTask.linkedAssessmentId && (
                  <button
                    type="button"
                    onClick={() => {
                      const id = viewingTask.linkedAssessmentId!;
                      setViewingTask(null);
                      onOpenLinkedRiskAssessment?.(id);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#EEFBF2] border border-[#86EFAC] text-[#15803D] text-xs font-extrabold font-mono-tabular cursor-pointer"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    <span>تقييم المخاطر: {viewingTask.linkedAssessmentId}</span>
                  </button>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-[#F8FAF8] border border-[#DCE3DC] space-y-1.5">
                <h4 className="text-xs font-extrabold text-[#3B443B]">
                  بنود الفحص وتعليمات التنفيذ
                </h4>
                <p className="text-xs sm:text-sm text-[#1E251E] whitespace-pre-line leading-relaxed">
                  {viewingTask.instructions}
                </p>
              </div>

              <TaskAssigneeConfirmationsPanel
                task={viewingTask}
                users={users}
                currentUser={user}
                lang={lang}
              />

              {viewingTask.supervisorNotes && (
                <div className="p-3 rounded-xl bg-[#EEFBF2] border border-[#BBF7D0] text-xs text-[#14532D]">
                  <strong>ملاحظة المشرف: </strong>
                  {viewingTask.supervisorNotes}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 bg-[#F4F6F4] border-t border-[#DCE3DC] flex flex-wrap items-center justify-end gap-2">
              {(() => {
                const viewingLocked =
                  viewingTask.status === 'approved' ||
                  Boolean(viewingTask.managerApprovedAt) ||
                  Boolean(viewingTask.locked);
                const viewingProgress = getTaskConfirmationProgress(
                  viewingTask,
                  users
                );
                const viewingMissingEmp =
                  viewingProgress.total > 0 && !viewingProgress.allConfirmed;
                const canReturnViewing =
                  Boolean(onReturnTask) &&
                  (isManager || isSupervisor || canUnlockApprovedRecord(user)) &&
                  ((!viewingLocked &&
                    (viewingTask.status === 'completed_by_staff' ||
                      viewingTask.status === 'pending_supervisor' ||
                      viewingTask.status === 'pending_manager' ||
                      viewingTask.status === 'approved_by_supervisor' ||
                      viewingProgress.hasAnyConfirmed)) ||
                    (viewingLocked &&
                      (viewingMissingEmp || canUnlockApprovedRecord(user))));
                if (!canReturnViewing || !onReturnTask) return null;
                return (
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = viewingTask.id;
                      const note =
                        viewingLocked && viewingMissingEmp
                          ? lang === 'ar'
                            ? 'أُعيدت المهمة للموظف المُكلَّف لعدم وجود اعتماد/تنفيذ الموظف على الطلب.'
                            : 'Returned to assignee due to missing employee confirmation.'
                          : lang === 'ar'
                            ? 'أعيدت المهمة للمُكلَّف لاستكمال التنفيذ والملاحظات.'
                            : 'Returned to assignee for follow-up.';
                      setViewingTask(null);
                      void onReturnTask(targetId, note);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-extrabold cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>
                      {viewingLocked && viewingMissingEmp
                        ? lang === 'ar'
                          ? 'إعادة لاعتماد الموظف'
                          : 'Return for Employee Confirmation'
                        : lang === 'ar'
                          ? 'إعادة للمُكلَّف'
                          : 'Return to Assignee'}
                    </span>
                  </button>
                );
              })()}
              <button
                type="button"
                onClick={() => {
                  const target = viewingTask;
                  setViewingTask(null);
                  setSharingTask(target);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-[#4ADE80] text-xs font-extrabold cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>مشاركة واتساب</span>
              </button>
              <button
                type="button"
                onClick={() => setViewingTask(null)}
                className="px-4 py-2 rounded-xl border border-[#CBD5CC] bg-white hover:bg-[#EEF2EE] text-xs font-bold text-[#3B443B] cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unified Pullman Official PNG Card + WhatsApp Share Modal */}
      {sharingTask && (
        <UnifiedPngShareModal
          open={Boolean(sharingTask)}
          lang={lang}
          refId={sharingTask.id}
          titleAr="مشاركة التوجيه / المهمة الميدانية"
          titleEn="Share Field Directive / Task"
          filenamePrefix="pullman-task"
          initialText={buildTaskWhatsAppText(sharingTask, lang)}
          generateCardBlob={generateTaskCard}
          onClose={() => setSharingTask(null)}
          onToast={onToast}
        />
      )}

      {/* Quick Vacant Room Check Modal (Employee-facing + Supervisor/Manager floor dispatch) */}
      {showQuickVacantModal && onQuickVacantRoomCheck && (
        <QuickVacantRoomCheckModal
          lang={lang}
          canAssign={isManager || isSupervisor}
          assignableStaff={assignees}
          onDispatchFloorTask={onCreateTask}
          onResetRoomCheck={onResetRoomCheck}
          onClose={() => setShowQuickVacantModal(false)}
          onSubmit={onQuickVacantRoomCheck}
        />
      )}
    </div>
  );
}
