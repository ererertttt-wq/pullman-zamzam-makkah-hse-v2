import {
  AlertTriangle,
  BedDouble,
  Building2,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  DoorOpen,
  Download,
  Eye,
  HeartPulse,
  Loader2,
  Lock,
  MapPin,
  MessageCircle,
  Package,
  Pencil,
  Plus,
  Printer,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  UtensilsCrossed,
  X,
  Zap,
} from 'lucide-react';
import {
  type FormEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { DeliveryChannelBadge } from '../components/DeliveryChannelField';
import {
  ManagerBatchActionBar,
  ManagerBatchConfirmModal,
  ManagerBatchSelectionHeader,
  ManagerRowCheckbox,
  ManagerSealedBadge,
} from '../components/ManagerBatchApprovalControls';
import {
  PullmanLogTablePrintPortal,
  type PrintLogRow,
} from '../components/PullmanLogTablePrintPortal';
import {
  ADMIN_DEPARTMENT_OPTIONS,
  ADMIN_OFFICE_FLOORS,
  FLOOR_ZONES,
  HOTEL_AREAS,
  type InspectionTemplate,
} from '../constants';
import { localizeZoneLabel } from '../i18n';
import type {
  HotelAreaOption,
  HseReport,
  InspectionTemplatesConfig,
  Language,
  NoteDeliveryChannel,
  SeverityLevel,
  StoredInspectionChecklistItem,
  UnifiedWorkflowPayload,
  UserAccount,
} from '../types';
import { getDefaultInspectionTemplatesConfig } from '../utils/inspectionTemplatesConfig';
import {
  buildOrderedFieldFloors,
  formatOfficialFieldFloorOption,
} from '../utils/officialFloorDirectory';
import { isRecordLockedAfterApproval } from '../utils/permissions';
import { downloadReportCardPng } from '../utils/reportExport';

const CUSTOM_DEPARTMENT_VALUE = '__custom__';

const DEFAULT_INSPECTION_QUICK_ACTIONS_AR: string[] = [
  'تمت إزالة الخطر وتأمين الموقع فوراً',
  'تم وضع لوحات تحذيرية وتطويق الموقع',
  'تم الإبلاغ والمتابعة لحين الإصلاح',
];

const INSPECTION_QUICK_ACTIONS_BY_TEMPLATE: Record<string, string[]> = {
  corridors_floors: [
    'تمت إزالة العوائق وفتح الممر/مخرج الطوارئ فوراً',
    'تم إحكام إغلاق وقفل باب الرايزر أو غرفة القمامة فوراً',
    'تم التنسيق مع الإشراف الداخلي لإزالة عربات الخدمة والمخلفات',
    'تم وضع لوحات تحذيرية وتطويق الموقع',
    'تم الإبلاغ وفتح بلاغ صيانة للمتابعة لحين الإصلاح',
  ],
  guest_rooms: [
    'تم إزالة الغطاء عن كاشف الدخان وإعادة تأمينه فوراً',
    'تم فصل الجهاز الكهربائي المعيب وتأمين الغرفة',
    'تم التنسيق مع الإشراف الداخلي لمعالجة الملاحظة فوراً',
    'تم إشعار الصيانة الهندسية لإصلاح القفل أو الهاتف أو التسرب',
    'تم إيقاف تسكين الغرفة مؤقتاً لحين استكمال الإصلاح',
  ],
  admin_offices: [
    'تم إزالة الورقيات والكراتين وتأمين مسار الخروج فوراً',
    'تم تنظيم الكابلات وفصل التوصيلات المحملة فوق طاقتها',
    'تم توفير أو تحديث خريطة الهروب أو طفاية الحريق بالموقع',
    'تم توجيه مسؤول القسم بالمعالجة الفورية والمتابعة',
    'تم الإبلاغ وفتح بلاغ صيانة للمتابعة لحين الإصلاح',
  ],
  mep_rooms: [
    'تم إخلاء الغرفة فوراً من جميع المواد القابلة للاشتعال والكراتين',
    'تم إحكام إغلاق وقفل باب غرفة الكهرباء والرايزر فوراً',
    'تم إشعار الصيانة الهندسية وشركة البرج لفحص نظام FM-200 أو اللوحة',
    'تم تطويق الموقع ووضع لوحة تحذيرية ومنع الدخول',
    'تم الإبلاغ العاجل والمتابعة لحين المعالجة الكاملة',
  ],
  warehouse: [
    'تم خفض تكدس البضائع واستعادة مسافة الأمان أسفل المرشات فوراً',
    'تم إزالة العوائق عن الممرات ومخارج الطوارئ والطفايات فوراً',
    'تم نقل وفصل المواد الكيميائية في خزانة مخصصة وتأمينها',
    'تم تنظيف وتجفيف الانسكاب وتطويق الموقع بلوحة تحذيرية',
    'تم إشعار مسؤول المستودع والصيانة لإصلاح الأرفف أو الإضاءة',
  ],
  kitchens_restaurants: [
    'تم تنظيف وتجفيف الزيوت والانسكابات وتأمين الأرضية فوراً',
    'تم إزالة العوائق عن ممرات المطبخ ومخارج الطوارئ والطفايات',
    'تم نقل المواد الكيميائية بعيداً عن الأغذية ومصادر الحرارة',
    'تم توجيه الطاقم بالالتزام بأحذية السلامة وتجهيز حقيبة الإسعافات',
    'تم إشعار المطبخ والصيانة الهندسية للمتابعة والإصلاح',
  ],
  first_aid_kits: [
    'تم استبعاد المواد منتهية الصلاحية من الحقيبة فوراً',
    'تم تعويض النواقص واستكمال المستلزمات الأساسية للحقيبة',
    'تم تنظيف الحقيبة وإعادتها إلى موقعها المعتمد والواضح',
    'تم تحديث بطاقة الفحص الدوري داخل الحقيبة',
    'تم رفع طلب توريد عاجل لاستكمال المستلزمات الناقصة',
  ],
};

const INSPECTION_RESPONSIBLE_DEPTS_AR: string[] = [
  'الصيانة الهندسية',
  'شركة البرج',
  'الإشراف الداخلي',
  'المطبخ / الأغذية والمشروبات',
  'الأمن والسلامة',
  'الدفاع المدني',
];

interface InspectionsViewProps {
  lang: Language;
  currentUser?: UserAccount | null;
  floors: string[];
  hotelAreas?: HotelAreaOption[];
  inspectionTemplatesConfig?: InspectionTemplatesConfig;
  onSaveInspectionTemplatesConfig?: (
    nextConfig: InspectionTemplatesConfig
  ) => Promise<boolean> | boolean | void;
  canManageHotelAreas?: boolean;
  onOpenManageHotelAreas?: () => void;
  inspections: HseReport[];
  preselectedFloor?: string | null;
  issuerName?: string;
  issuerRoleAr?: string;
  onSubmitInspection: (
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
      deliveryChannel?: NoteDeliveryChannel;
    } & Partial<UnifiedWorkflowPayload>
  ) => void;
  onInspectReport: (reportId: string) => void;
  onShareWhatsApp?: (report: HseReport) => void;
  onViewAutomatedDispatch?: (report: HseReport) => void;
  onPreviewPhoto?: (src: string) => void;
  canBatchApprove?: boolean;
  onBatchApproveReports?: (payload: {
    reportIds: string[];
    dailyReportIds?: string[];
  }) => Promise<boolean>;
  canManageRecords?: boolean;
  onAdminEditReport?: (report: HseReport) => void;
  onAdminDeleteReport?: (report: HseReport) => void;
}

const NON_COMPLIANT_QUICK_REASONS_AR: string[] = [
  'وجود عائق أو مخالفة سلامة بالموقع',
  'يحتاج صيانة أو إصلاح فوري',
  'توجيه القسم المختص للمعالجة العاجلة',
];

const ALLOWED_TECH_PARENTHETICALS = new Set([
  'EXIT',
  'Riser Doors',
  'Garbage Chute',
  'Pantry',
  'MEP',
  'FM-200',
  'Auto / Normal',
  'SDS',
]);

/**
 * Strips non-approved English parentheticals while keeping approved safety acronyms/terms.
 */
function stripEnglishKeepExit(text: string): string {
  return text
    .replace(/\s*\(([A-Za-z0-9\s/&_.-]+)\)/g, (_match, inner: string) => {
      const normalized = inner.trim();
      return ALLOWED_TECH_PARENTHETICALS.has(normalized)
        ? ` (${normalized})`
        : '';
    })
    .replace(/\s*\|\s*[A-Za-z][^|]*$/g, '')
    .trim();
}

function cleanArabicInspectorName(rawName?: string): string {
  const raw = (rawName || '').trim();
  if (!raw) return 'موظف السلامة';
  const beforePipe = raw.split('|')[0]?.trim() || raw;
  const cleaned = beforePipe
    .replace(/\s*\([A-Za-z0-9\s/&_-]+\)/g, '')
    .trim();
  return cleaned || 'موظف السلامة';
}

function formatCompactTitleAndLocation(item: HseReport): string {
  const cleanTitle = stripEnglishKeepExit(item.title || '');
  const floorStr = (item.floor || '').trim();
  if (!cleanTitle) {
    return floorStr ? `جولة تفتيش — الدور ${floorStr}` : 'جولة تفتيش ميدانية';
  }
  if (
    floorStr &&
    !cleanTitle.includes(`الدور ${floorStr}`) &&
    !cleanTitle.includes(`دور ${floorStr}`)
  ) {
    return `${cleanTitle} — الدور ${floorStr}`;
  }
  return cleanTitle;
}

function getTemplateIcon(templateId: string) {
  switch (templateId) {
    case 'corridors_floors':
      return DoorOpen;
    case 'guest_rooms':
      return BedDouble;
    case 'admin_offices':
      return Building2;
    case 'mep_rooms':
      return Zap;
    case 'warehouse':
      return Package;
    case 'kitchens_restaurants':
      return UtensilsCrossed;
    case 'first_aid_kits':
      return HeartPulse;
    default:
      return ClipboardCheck;
  }
}

function extractInspectionComplianceCounts(item: HseReport): {
  compCount: number;
  nonCompCount: number;
} {
  const notesText = item.notes || '';
  const explicitNonComp = (notesText.match(/✗\s*\[غير\s*مطابق\]/g) || [])
    .length;
  const explicitComp = (notesText.match(/✓\s*\[مطابق\]/g) || []).length;

  if (explicitNonComp > 0 || explicitComp > 0) {
    return { compCount: explicitComp, nonCompCount: explicitNonComp };
  }

  const summaryNonCompMatch = notesText.match(
    /وجود\s*\(?([0-9]+)\)?\s*بنود\s*غير\s*مطابقة/i
  );
  const summaryCompMatch = notesText.match(
    /مطابقة[^0-9\n]*\(?([0-9]+)\)?\s*بند/i
  );

  if (
    /الموقع\s*سليم|لا\s*توجد\s*ملاحظات|عدم\s*وجود\s*أي\s*ملاحظات/i.test(
      notesText
    )
  ) {
    return {
      compCount: summaryCompMatch ? Number(summaryCompMatch[1]) : 0,
      nonCompCount: 0,
    };
  }

  const nonCompCount = summaryNonCompMatch
    ? Number(summaryNonCompMatch[1])
    : item.severity === 'high' || item.severity === 'medium'
      ? 1
      : 0;
  const compCount = summaryCompMatch ? Number(summaryCompMatch[1]) : 0;

  return { compCount, nonCompCount };
}

export function InspectionsView({
  currentUser,
  floors,
  hotelAreas,
  inspectionTemplatesConfig,
  onSaveInspectionTemplatesConfig,
  inspections,
  preselectedFloor,
  onSubmitInspection,
  onInspectReport,
  onShareWhatsApp,
  canBatchApprove = false,
  onBatchApproveReports,
  canManageRecords,
  onAdminEditReport,
  onAdminDeleteReport,
}: InspectionsViewProps) {
  // Dynamic form customization UI removed — use clean static inspection templates
  const canEditTemplates = false;
  void currentUser;
  void inspectionTemplatesConfig;
  void onSaveInspectionTemplatesConfig;
  const canUseBatch = Boolean(canBatchApprove && onBatchApproveReports);

  const areasList =
    hotelAreas && hotelAreas.length > 0 ? hotelAreas : HOTEL_AREAS;

  const [localTemplatesConfig, setLocalTemplatesConfig] =
    useState<InspectionTemplatesConfig>(() =>
      getDefaultInspectionTemplatesConfig()
    );

  const templates = localTemplatesConfig.templates;
  const [templateId, setTemplateId] = useState<string>(
    () => localTemplatesConfig.templates[0]?.id || 'corridors_floors'
  );

  useEffect(() => {
    if (
      templates.length > 0 &&
      !templates.some((tpl) => tpl.id === templateId)
    ) {
      setTemplateId(templates[0].id);
    }
  }, [templates, templateId]);

  const activeTemplate =
    templates.find((tpl) => tpl.id === templateId) || templates[0];

  const persistTemplatesConfig = (nextConfig: InspectionTemplatesConfig) => {
    if (!canEditTemplates) return;
    setLocalTemplatesConfig(nextConfig);
    void onSaveInspectionTemplatesConfig?.(nextConfig);
  };

  // Dynamic template fields
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [floor, setFloor] = useState(preselectedFloor || '01');
  const [locationZone, setLocationZone] = useState(FLOOR_ZONES[0].value);
  const [area, setArea] = useState(
    activeTemplate?.defaultAreaValue || HOTEL_AREAS[0].value
  );

  // Admin Offices template specific fields
  const [selectedDepartment, setSelectedDepartment] = useState<string>(
    ADMIN_DEPARTMENT_OPTIONS[0]
  );
  const [customDepartment, setCustomDepartment] = useState<string>('');
  const [adminFloor, setAdminFloor] = useState<string>(
    preselectedFloor && ADMIN_OFFICE_FLOORS.includes(preselectedFloor)
      ? preselectedFloor
      : 'M1'
  );

  // Guest Rooms template specific field
  const [roomNumber, setRoomNumber] = useState<string>('');

  // Per-item compliance: itemId -> 'compliant' | 'non_compliant'
  const [itemStatuses, setItemStatuses] = useState<
    Record<string, 'compliant' | 'non_compliant'>
  >({});
  const [itemNotes, setItemNotes] = useState<Record<string, string>>({});

  // Multi-select quick actions, responsible department, and collapsed extra note
  const [selectedQuickActions, setSelectedQuickActions] = useState<string[]>(
    []
  );
  const [selectedRespDept, setSelectedRespDept] = useState<string>('');
  const [showOptionalExtraNote, setShowOptionalExtraNote] = useState(false);
  const [optionalExtraNote, setOptionalExtraNote] = useState('');
  const [isPrintingLog, setIsPrintingLog] = useState(false);

  // Technical Support (`0000`) template & checklist CRUD state (hidden for all other users)
  const [showAddItemModal, setShowAddItemModal] = useState(false);
  const [newItemAr, setNewItemAr] = useState('');
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingItemText, setEditingItemText] = useState('');
  const [confirmDeleteItemId, setConfirmDeleteItemId] = useState<string | null>(
    null
  );

  const [showAddTemplateModal, setShowAddTemplateModal] = useState(false);
  const [newTplAr, setNewTplAr] = useState('');
  const [newTplArea, setNewTplArea] = useState(HOTEL_AREAS[0].value);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(
    null
  );
  const [editingTemplateName, setEditingTemplateName] = useState('');
  const [confirmDeleteTemplateId, setConfirmDeleteTemplateId] = useState<
    string | null
  >(null);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'pending_supervisor' | 'approved_by_supervisor' | 'approved'
  >('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [confirmBatchOpen, setConfirmBatchOpen] = useState(false);
  const [batchSubmitting, setBatchSubmitting] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(
    Boolean(preselectedFloor)
  );

  useEffect(() => {
    if (preselectedFloor) {
      setFloor(preselectedFloor);
      if (ADMIN_OFFICE_FLOORS.includes(preselectedFloor)) {
        setAdminFloor(preselectedFloor);
      }
      setShowCreateForm(true);
    }
  }, [preselectedFloor]);

  const isAdminOffices = activeTemplate.id === 'admin_offices';
  const isGuestRoomsTemplate = activeTemplate.id === 'guest_rooms';

  const orderedInspectionFloors = useMemo(
    () => buildOrderedFieldFloors(floors),
    [floors]
  );

  const orderedAdminFloors = useMemo(
    () => buildOrderedFieldFloors(floors, { includeGeneral: true }),
    [floors]
  );

  const allItems = useMemo<StoredInspectionChecklistItem[]>(
    () => activeTemplate.items,
    [activeTemplate.items]
  );

  const activeQuickActions = useMemo<string[]>(
    () =>
      INSPECTION_QUICK_ACTIONS_BY_TEMPLATE[activeTemplate.id] ||
      DEFAULT_INSPECTION_QUICK_ACTIONS_AR,
    [activeTemplate.id]
  );

  const resolvedDepartmentName =
    selectedDepartment === CUSTOM_DEPARTMENT_VALUE
      ? customDepartment.trim()
      : selectedDepartment;

  // Dynamic formatted Title & Location according to exact specification
  const dynamicTitleAndLocation = useMemo(() => {
    const cleanRoom = roomNumber.trim();
    const optionalRoomSuffix = cleanRoom ? ` — غرفة رقم ${cleanRoom}` : '';
    if (isAdminOffices) {
      const dept = resolvedDepartmentName || 'القسم الإداري';
      return `${dept} — الدور ${adminFloor}${optionalRoomSuffix}`;
    }
    if (isGuestRoomsTemplate) {
      return cleanRoom
        ? `جولة غرف النزلاء — الدور ${floor} — غرفة رقم ${cleanRoom}`
        : `جولة غرف النزلاء — الدور ${floor}`;
    }
    const zoneAr = localizeZoneLabel('ar', locationZone);
    return `${stripEnglishKeepExit(activeTemplate.ar)} — الدور ${floor} (${zoneAr})${optionalRoomSuffix}`;
  }, [
    isAdminOffices,
    resolvedDepartmentName,
    adminFloor,
    isGuestRoomsTemplate,
    floor,
    roomNumber,
    locationZone,
    activeTemplate.ar,
  ]);

  const handleSelectTemplate = (nextId: string) => {
    const nextTpl =
      templates.find((tpl) => tpl.id === nextId) || templates[0];
    setTemplateId(nextTpl.id);
    setArea(nextTpl.defaultAreaValue);
    setItemStatuses({});
    setItemNotes({});
    setSelectedQuickActions([]);
    setSelectedRespDept('');
    setEditingItemId(null);
    setConfirmDeleteItemId(null);
    setErrorMsg(null);
  };

  const toggleQuickAction = (action: string) => {
    setSelectedQuickActions((prev) =>
      prev.includes(action)
        ? prev.filter((item) => item !== action)
        : [...prev, action]
    );
  };

  const setItemCompliance = (
    id: string,
    status: 'compliant' | 'non_compliant'
  ) => {
    setItemStatuses((prev) => {
      if (prev[id] === status) {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: status };
    });
  };

  const setItemNote = (id: string, note: string) => {
    setItemNotes((prev) => ({
      ...prev,
      [id]: prev[id] === note ? '' : note,
    }));
  };

  const compliantCount = allItems.filter(
    (c) => itemStatuses[c.id] === 'compliant'
  ).length;
  const nonCompliantEntries = allItems
    .map((c, idx) => ({ item: c, index: idx + 1 }))
    .filter(({ item }) => itemStatuses[item.id] === 'non_compliant');
  const nonCompliantCount = nonCompliantEntries.length;
  const evaluatedItemsCount = compliantCount + nonCompliantCount;
  const isFullyCompliant = evaluatedItemsCount > 0 && nonCompliantCount === 0;

  // Automatically clear immediate action and responsible dept whenever there are no non-compliant items
  useEffect(() => {
    if (nonCompliantCount === 0) {
      setSelectedQuickActions([]);
      setSelectedRespDept('');
    }
  }, [nonCompliantCount]);

  const joinedQuickActions = selectedQuickActions.join(' · ');

  const autoGeneratedSummary =
    evaluatedItemsCount === 0
      ? 'حدد حالة بنود الفحص أعلاه (مطابق / غير مطابق) لتوليد ملخص الجولة والتوصيات إلكترونياً.'
      : nonCompliantCount === 0
        ? [
            `تم تنفيذ الجولة التفتيشية في (${dynamicTitleAndLocation}) — الموقع سليم — جميع البنود مطابقة (${compliantCount} بند) ولا توجد ملاحظات أو إجراءات فورية مطلوبة.`,
            ...(optionalExtraNote.trim()
              ? [`ملاحظة إضافية: ${optionalExtraNote.trim()}`]
              : []),
          ].join('\n')
        : [
            `تم تنفيذ الجولة التفتيشية في (${dynamicTitleAndLocation})، وتبيّن وجود (${nonCompliantCount}) بنود غير مطابقة لاشتراطات السلامة:`,
            ...nonCompliantEntries.map(({ item, index }) => {
              const reason = (itemNotes[item.id] || '').trim();
              const cleanItemAr = stripEnglishKeepExit(item.ar);
              return `${index}. ${cleanItemAr}${reason ? ` — (${reason})` : ''}`;
            }),
            ...(joinedQuickActions
              ? [`الإجراء الفوري المتخذ: ${joinedQuickActions}`]
              : []),
            ...(selectedRespDept ? [`الجهة المسؤولة: ${selectedRespDept}`] : []),
            ...(optionalExtraNote.trim()
              ? [`ملاحظة إضافية: ${optionalExtraNote.trim()}`]
              : []),
            'التوصية الآلية المعتمدة: يُوصى بسرعة معالجة البنود غير المطابقة بالتنسيق مع القسم المختص وإعادة الفحص للتحقق من إغلاقها.',
          ].join('\n');

  const handleMarkAllCompliant = () => {
    const allComp: Record<string, 'compliant'> = {};
    allItems.forEach((item) => {
      allComp[item.id] = 'compliant';
    });
    setItemStatuses(allComp);
    setSelectedQuickActions([]);
    setSelectedRespDept('');
    setErrorMsg(null);
  };

  const updateActiveChecklistItems = (
    updater: (
      items: StoredInspectionChecklistItem[]
    ) => StoredInspectionChecklistItem[]
  ) => {
    if (!canEditTemplates) return;
    persistTemplatesConfig({
      ...localTemplatesConfig,
      templates: localTemplatesConfig.templates.map((tpl) =>
        tpl.id === activeTemplate.id
          ? { ...tpl, items: updater(tpl.items) }
          : tpl
      ),
    });
  };

  const handleAddCustomItem = (ev: FormEvent) => {
    ev.preventDefault();
    if (!canEditTemplates) return;
    const cleanAr = newItemAr.trim();
    if (!cleanAr) return;
    const id = `item-${Date.now()}`;
    updateActiveChecklistItems((items) => [
      ...items,
      { id, ar: cleanAr, en: cleanAr },
    ]);
    setNewItemAr('');
    setShowAddItemModal(false);
  };

  const handleSaveEditedItem = (itemId: string) => {
    if (!canEditTemplates) return;
    const cleanAr = editingItemText.trim();
    if (!cleanAr) return;
    updateActiveChecklistItems((items) =>
      items.map((it) =>
        it.id === itemId ? { ...it, ar: cleanAr, en: cleanAr } : it
      )
    );
    setEditingItemId(null);
    setEditingItemText('');
  };

  const handleDeleteChecklistItem = (itemId: string) => {
    if (!canEditTemplates) return;
    if (allItems.length <= 1) {
      setErrorMsg('يجب الإبقاء على بند فحص واحد على الأقل داخل النموذج.');
      setConfirmDeleteItemId(null);
      return;
    }
    updateActiveChecklistItems((items) =>
      items.filter((it) => it.id !== itemId)
    );
    setItemStatuses((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
    setItemNotes((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
    setConfirmDeleteItemId(null);
    setErrorMsg(null);
  };

  const handleCreateTemplate = (ev: FormEvent) => {
    ev.preventDefault();
    if (!canEditTemplates) return;
    const cleanAr = newTplAr.trim();
    if (!cleanAr) return;
    const newId = `tpl-${Date.now()}`;
    const newTpl: InspectionTemplate = {
      id: newId,
      ar: cleanAr,
      en: cleanAr,
      descAr: '',
      descEn: '',
      defaultAreaValue: newTplArea,
      defaultTitleAr: `جولة تفتيش: ${cleanAr}`,
      defaultTitleEn: `جولة تفتيش: ${cleanAr}`,
      items: [
        {
          id: `${newId}-1`,
          ar: 'التحقق من خلو الممرات ومخارج الطوارئ وجاهزية معدات السلامة.',
          en: 'التحقق من خلو الممرات ومخارج الطوارئ وجاهزية معدات السلامة.',
        },
        {
          id: `${newId}-2`,
          ar: 'التأكد من التزام الكادر بإجراءات الوقاية والسلامة المعتمدة.',
          en: 'التأكد من التزام الكادر بإجراءات الوقاية والسلامة المعتمدة.',
        },
      ],
    };
    persistTemplatesConfig({
      ...localTemplatesConfig,
      templates: [...localTemplatesConfig.templates, newTpl],
    });
    setTemplateId(newId);
    setArea(newTplArea);
    setItemStatuses({});
    setItemNotes({});
    setNewTplAr('');
    setShowAddTemplateModal(false);
  };

  const handleSaveRenamedTemplate = (tplId: string) => {
    if (!canEditTemplates) return;
    const cleanAr = editingTemplateName.trim();
    if (!cleanAr) return;
    persistTemplatesConfig({
      ...localTemplatesConfig,
      templates: localTemplatesConfig.templates.map((tpl) =>
        tpl.id === tplId
          ? {
              ...tpl,
              ar: cleanAr,
              en: cleanAr,
              defaultTitleAr: `جولة تفتيش: ${cleanAr}`,
              defaultTitleEn: `جولة تفتيش: ${cleanAr}`,
            }
          : tpl
      ),
    });
    setEditingTemplateId(null);
    setEditingTemplateName('');
  };

  const handleDeleteTemplate = (tplId: string) => {
    if (!canEditTemplates) return;
    if (localTemplatesConfig.templates.length <= 1) {
      setErrorMsg('يجب الإبقاء على نموذج تفتيش واحد على الأقل.');
      setConfirmDeleteTemplateId(null);
      return;
    }
    const remaining = localTemplatesConfig.templates.filter(
      (tpl) => tpl.id !== tplId
    );
    persistTemplatesConfig({
      ...localTemplatesConfig,
      templates: remaining,
    });
    if (templateId === tplId && remaining[0]) {
      setTemplateId(remaining[0].id);
      setArea(remaining[0].defaultAreaValue);
      setItemStatuses({});
      setItemNotes({});
    }
    setConfirmDeleteTemplateId(null);
    setErrorMsg(null);
  };

  const handleSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (submittingRef.current) return;
    setErrorMsg(null);

    if (isAdminOffices && !resolvedDepartmentName) {
      setErrorMsg('يرجى إدخال اسم القسم أو الإدارة قبل حفظ الجولة.');
      return;
    }

    const compliantList = allItems
      .filter((c) => itemStatuses[c.id] === 'compliant')
      .map((c) => `✓ [مطابق]: ${stripEnglishKeepExit(c.ar)}`);

    const nonCompliantList = allItems
      .filter((c) => itemStatuses[c.id] === 'non_compliant')
      .map((c) => {
        const itemNote = (itemNotes[c.id] || '').trim();
        return `✗ [غير مطابق]: ${stripEnglishKeepExit(c.ar)}${
          itemNote ? `\n   ↳ الإجراء المحدد: ${itemNote}` : ''
        }`;
      });

    if (compliantList.length === 0 && nonCompliantList.length === 0) {
      setErrorMsg(
        'يرجى تقييم بند واحد على الأقل من قائمة الفحص (مطابق / غير مطابق) قبل الحفظ.'
      );
      return;
    }

    const hasFindings = nonCompliantList.length > 0;
    const resolvedImmediateAction =
      hasFindings && selectedQuickActions.length > 0
        ? selectedQuickActions.join(' · ')
        : undefined;
    const resolvedResponsibleDept =
      hasFindings && selectedRespDept.trim()
        ? selectedRespDept.trim()
        : undefined;

    const cleanRoom = roomNumber.trim();
    const resolvedFloor = isAdminOffices ? adminFloor : floor;
    const resolvedZone =
      isAdminOffices || isGuestRoomsTemplate ? '' : locationZone;
    const resolvedArea = isAdminOffices
      ? cleanRoom
        ? `${resolvedDepartmentName} — غرفة رقم ${cleanRoom}`
        : resolvedDepartmentName
      : isGuestRoomsTemplate
        ? cleanRoom
          ? `غرفة رقم ${cleanRoom}`
          : 'غرف النزلاء'
        : cleanRoom
          ? `${area} — غرفة رقم ${cleanRoom}`
          : area;

    const templateLabelAr = stripEnglishKeepExit(activeTemplate.ar);

    const templateHeader = `النموذج المعتمد: ${templateLabelAr} · ${dynamicTitleAndLocation}`;
    const noteSections = [templateHeader, autoGeneratedSummary];

    if (compliantList.length > 0) {
      noteSections.push(`بنود الفحص المطابقة:\n${compliantList.join('\n')}`);
    }
    if (nonCompliantList.length > 0) {
      noteSections.push(
        `بنود الفحص غير المطابقة (تتطلب متابعة وتصحيح):\n${nonCompliantList.join('\n')}`
      );
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    try {
      await onSubmitInspection({
        inspectionTemplate: activeTemplate.id,
        title: dynamicTitleAndLocation,
        floor: resolvedFloor,
        locationZone: resolvedZone,
        area: resolvedArea,
        notes: noteSections.join('\n\n'),
        ...(resolvedImmediateAction
          ? { immediateAction: resolvedImmediateAction }
          : {}),
        ...(resolvedResponsibleDept
          ? { responsibleDept: resolvedResponsibleDept }
          : {}),
        photos: [],
        severity: hasFindings ? 'medium' : 'low',
        deliveryChannel: 'not_sent',
      });

      setItemStatuses({});
      setItemNotes({});
      setRoomNumber('');
      setCustomDepartment('');
      setSelectedQuickActions([]);
      setSelectedRespDept('');
      setOptionalExtraNote('');
      setShowOptionalExtraNote(false);
      setShowCreateForm(false);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const filtered = useMemo(() => {
    const matched = inspections.filter((item) => {
      if (item.cancelledAt) return false;
      if (statusFilter !== 'all') {
        const isManagerFinal =
          item.status === 'approved' || Boolean(item.managerApprovedAt);
        const isAwaitingManager =
          (item.status === 'approved_by_supervisor' ||
            item.status === 'pending_manager') &&
          !isManagerFinal;
        if (statusFilter === 'approved' && !isManagerFinal) return false;
        if (statusFilter === 'approved_by_supervisor' && !isAwaitingManager) {
          return false;
        }
        if (
          statusFilter === 'pending_supervisor' &&
          (isManagerFinal || isAwaitingManager)
        ) {
          return false;
        }
      }
      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        (item.title || '').toLowerCase().includes(q) ||
        (item.id || '').toLowerCase().includes(q) ||
        (item.floor || '').toLowerCase().includes(q) ||
        (item.area || '').toLowerCase().includes(q) ||
        (item.createdByName || '').toLowerCase().includes(q) ||
        (item.notes || '').toLowerCase().includes(q)
      );
    });
    return [...matched].sort((a, b) => {
      const ta = new Date(a.createdAt || a.updatedAt || 0).getTime();
      const tb = new Date(b.createdAt || b.updatedAt || 0).getTime();
      return tb - ta;
    });
  }, [inspections, statusFilter, searchQuery]);

  const selectableInspections = useMemo(
    () =>
      filtered.filter((i) => i.status !== 'approved' && !i.managerApprovedAt),
    [filtered]
  );

  const selectableIdSet = useMemo(
    () => new Set(selectableInspections.map((i) => i.id)),
    [selectableInspections]
  );

  const activeSelectedIds = useMemo(
    () => selectedIds.filter((id) => selectableIdSet.has(id)),
    [selectedIds, selectableIdSet]
  );

  const activeSelectedSet = useMemo(
    () => new Set(activeSelectedIds),
    [activeSelectedIds]
  );

  const allSelectableSelected =
    selectableInspections.length > 0 &&
    activeSelectedIds.length === selectableInspections.length;

  const toggleSelectInspection = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleSelectAllInspections = () => {
    if (allSelectableSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(selectableInspections.map((i) => i.id));
    }
  };

  const handleConfirmBatchApproveInspections = async () => {
    if (!onBatchApproveReports || activeSelectedIds.length === 0) return;
    setBatchSubmitting(true);
    try {
      const ok = await onBatchApproveReports({ reportIds: activeSelectedIds });
      if (ok) {
        setSelectedIds([]);
        setConfirmBatchOpen(false);
      }
    } finally {
      setBatchSubmitting(false);
    }
  };

  return (
    <div dir="rtl" className="space-y-4">
      {/* Clean Unclipped Executive Header Banner */}
      <header className="bg-[#3B443B] rounded-2xl px-4 py-4 sm:px-6 sm:py-5 text-white border border-[#2E362E]">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3.5">
          <div className="min-w-0 space-y-1">
            <h2 className="text-lg sm:text-xl font-extrabold text-white flex items-center gap-2 leading-snug">
              <MapPin className="w-5 h-5 text-[#4ADE80] shrink-0" />
              <span className="truncate">جولات تفتيش الطوابق والمناطق</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#DCE5DD] leading-relaxed">
              توثيق ومتابعة الجولات التفتيشية الميدانية للمكاتب والأقسام وغرف النزلاء والممرات والمرافق الحيوية.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setShowCreateForm((prev) => !prev);
                setErrorMsg(null);
              }}
              className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition whitespace-nowrap shrink-0 cursor-pointer ${
                showCreateForm
                  ? 'border border-white/25 bg-white/15 hover:bg-white/20 text-white'
                  : 'bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A]'
              }`}
            >
              {showCreateForm ? (
                <>
                  <X className="w-4 h-4 shrink-0" />
                  <span>إغلاق النموذج</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>بدء جولة تفتيش جديدة</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Streamlined Field Inspection Creation Form (Dedicated to Inspections Only) */}
      {showCreateForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-white rounded-2xl p-4 sm:p-5 border border-[#DCE3DC] space-y-4 relative"
        >
          {/* Compact Top Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF2EE] pb-3.5">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-lg bg-[#3B443B] text-[#4ADE80] inline-flex items-center justify-center shrink-0">
                <ClipboardCheck className="w-4 h-4" />
              </span>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-[#3B443B]">
                  نموذج جولة التفتيش الميداني
                </h3>
                <p className="text-[11px] font-semibold text-[#5A655A]">
                  اختر نوع التفتيش وحدد الموقع وقيّم بنود السلامة ثم حدد قناة إرسال الملاحظات.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                aria-label="إغلاق النموذج"
                className="w-8 h-8 inline-flex items-center justify-center rounded-lg text-[#5A655A] hover:text-[#3B443B] hover:bg-[#F4F6F4] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Clean Inspection Template Cards (7 Independent Templates) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
            {templates.map((tpl) => {
              const selected = tpl.id === activeTemplate.id;
              const IconComponent = getTemplateIcon(tpl.id);
              const isEditingThisTpl =
                canEditTemplates && editingTemplateId === tpl.id;
              const isConfirmingDeleteTpl =
                canEditTemplates && confirmDeleteTemplateId === tpl.id;

              return (
                <div
                  key={tpl.id}
                  className={`rounded-xl border transition flex flex-col justify-between ${
                    selected
                      ? 'bg-[#3B443B] text-white border-[#3B443B] shadow-xs'
                      : 'bg-white hover:bg-[#F4F6F4] text-[#3B443B] border-[#DCE3DC]'
                  }`}
                >
                  {isEditingThisTpl ? (
                    <div className="p-2.5 space-y-2 bg-white rounded-xl text-[#3B443B]">
                      <input
                        type="text"
                        value={editingTemplateName}
                        onChange={(e) => setEditingTemplateName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveRenamedTemplate(tpl.id);
                          }
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-[#3B443B] text-xs font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                        placeholder="اسم النموذج..."
                      />
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTemplateId(null);
                            setEditingTemplateName('');
                          }}
                          className="px-2 py-1 rounded-md border border-[#CBD5CC] text-[10px] font-bold text-[#3B443B] cursor-pointer"
                        >
                          إلغاء
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveRenamedTemplate(tpl.id)}
                          className="px-2.5 py-1 rounded-md bg-[#3B443B] text-[#4ADE80] text-[10px] font-extrabold cursor-pointer"
                        >
                          حفظ
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => handleSelectTemplate(tpl.id)}
                        className="flex items-center gap-2.5 text-start px-3 py-3 w-full cursor-pointer"
                      >
                        <span
                          className={`w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 ${
                            selected
                              ? 'bg-white/10 text-[#4ADE80]'
                              : 'bg-[#F4F6F4] text-[#3B443B]'
                          }`}
                        >
                          <IconComponent className="w-4 h-4" />
                        </span>
                        <span className="text-xs font-extrabold leading-snug flex-1 min-w-0">
                          {stripEnglishKeepExit(tpl.ar)}
                        </span>
                      </button>

                      {canEditTemplates && (
                        <div
                          className={`px-2.5 pb-2 pt-1 flex items-center justify-end gap-1 border-t ${
                            selected ? 'border-white/10' : 'border-[#EEF2EE]'
                          }`}
                        >
                          {isConfirmingDeleteTpl ? (
                            <div className="flex items-center gap-1 w-full justify-between">
                              <span
                                className={`text-[10px] font-extrabold ${
                                  selected ? 'text-rose-200' : 'text-rose-700'
                                }`}
                              >
                                تأكيد الحذف؟
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteTemplate(tpl.id)}
                                  className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-extrabold cursor-pointer"
                                >
                                  حذف
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmDeleteTemplateId(null)
                                  }
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                                    selected
                                      ? 'bg-white/15 text-white'
                                      : 'bg-[#F4F6F4] text-[#3B443B]'
                                  }`}
                                >
                                  إلغاء
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteTemplateId(null);
                                  setEditingTemplateId(tpl.id);
                                  setEditingTemplateName(
                                    stripEnglishKeepExit(tpl.ar)
                                  );
                                }}
                                title="تعديل اسم النموذج"
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                                  selected
                                    ? 'bg-white/10 hover:bg-white/20 text-[#4ADE80]'
                                    : 'bg-[#F4F6F4] hover:bg-[#3B443B] text-[#3B443B] hover:text-[#4ADE80]'
                                }`}
                              >
                                <Pencil className="w-2.5 h-2.5" />
                                <span>تعديل</span>
                              </button>
                              {templates.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingTemplateId(null);
                                    setConfirmDeleteTemplateId(tpl.id);
                                  }}
                                  title="حذف النموذج"
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold transition cursor-pointer ${
                                    selected
                                      ? 'bg-rose-500/25 hover:bg-rose-600 text-rose-100 hover:text-white'
                                      : 'bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white'
                                  }`}
                                >
                                  <Trash2 className="w-2.5 h-2.5" />
                                  <span>حذف</span>
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {/* Dynamic Location & Title Fields by Template */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            {isAdminOffices ? (
              <>
                <div
                  className={
                    selectedDepartment === CUSTOM_DEPARTMENT_VALUE
                      ? 'md:col-span-4'
                      : 'md:col-span-5'
                  }
                >
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                    القسم / الإدارة *
                  </label>
                  <select
                    value={selectedDepartment}
                    onChange={(e) => {
                      setSelectedDepartment(e.target.value);
                      setErrorMsg(null);
                    }}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#CBD5CC] bg-white text-sm font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                  >
                    {ADMIN_DEPARTMENT_OPTIONS.map((dept) => (
                      <option key={dept} value={dept}>
                        {dept}
                      </option>
                    ))}
                    <option value={CUSTOM_DEPARTMENT_VALUE}>
                      قسم آخر (إدخال مخصص)
                    </option>
                  </select>
                </div>

                {selectedDepartment === CUSTOM_DEPARTMENT_VALUE && (
                  <div className="md:col-span-3">
                    <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                      اسم القسم المخصص *
                    </label>
                    <input
                      type="text"
                      value={customDepartment}
                      onChange={(e) => {
                        setCustomDepartment(e.target.value);
                        setErrorMsg(null);
                      }}
                      placeholder="مثال: مكتب إدارة الجودة"
                      className="w-full h-11 px-3.5 rounded-xl border border-[#CBD5CC] bg-white text-sm font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                    />
                  </div>
                )}

                <div className="md:col-span-3">
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                    الدور
                  </label>
                  <select
                    value={adminFloor}
                    onChange={(e) => setAdminFloor(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#CBD5CC] bg-white text-sm font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                  >
                    {orderedAdminFloors.map((fl) => (
                      <option key={fl} value={fl}>
                        {formatOfficialFieldFloorOption(fl)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                    رقم الغرفة (اختياري)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={roomNumber}
                    onChange={(e) => {
                      setRoomNumber(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder="مثال: 105"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#CBD5CC] bg-white text-sm font-bold font-mono-tabular text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                  />
                </div>

                <div
                  className={
                    selectedDepartment === CUSTOM_DEPARTMENT_VALUE
                      ? 'md:col-span-12'
                      : 'md:col-span-12'
                  }
                >
                  <label className="block text-xs font-bold text-[#5A655A] mb-1.5">
                    عنوان وموقع الجولة (تلقائي)
                  </label>
                  <div className="h-11 px-3.5 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] text-sm font-extrabold text-[#3B443B] flex items-center gap-2 overflow-hidden">
                    <MapPin className="w-4 h-4 text-[#16A34A] shrink-0" />
                    <span className="truncate">{dynamicTitleAndLocation}</span>
                  </div>
                </div>
              </>
            ) : isGuestRoomsTemplate ? (
              <>
                <div className="md:col-span-4">
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                    الدور
                  </label>
                  <select
                    value={floor}
                    onChange={(e) => setFloor(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#CBD5CC] bg-white text-sm font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                  >
                    {orderedInspectionFloors.map((fl) => (
                      <option key={fl} value={fl}>
                        {formatOfficialFieldFloorOption(fl)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                    رقم الغرفة (اختياري)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={roomNumber}
                    onChange={(e) => {
                      setRoomNumber(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder="مثال: 105"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#CBD5CC] bg-white text-sm font-bold font-mono-tabular text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                  />
                </div>

                <div className="md:col-span-5">
                  <label className="block text-xs font-bold text-[#5A655A] mb-1.5">
                    عنوان وموقع الجولة (تلقائي)
                  </label>
                  <div className="h-11 px-3.5 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] text-sm font-extrabold text-[#3B443B] flex items-center gap-2 overflow-hidden">
                    <MapPin className="w-4 h-4 text-[#16A34A] shrink-0" />
                    <span className="truncate">{dynamicTitleAndLocation}</span>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="md:col-span-4">
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                    الدور
                  </label>
                  <select
                    value={floor}
                    onChange={(e) => setFloor(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#CBD5CC] bg-white text-sm font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                  >
                    {orderedInspectionFloors.map((fl) => (
                      <option key={fl} value={fl}>
                        {formatOfficialFieldFloorOption(fl)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                    المنطقة
                  </label>
                  <select
                    value={locationZone}
                    onChange={(e) => setLocationZone(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-[#CBD5CC] bg-white text-sm font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                  >
                    {FLOOR_ZONES.map((zn) => (
                      <option key={zn.value} value={zn.value}>
                        {zn.ar}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
                    رقم الغرفة (اختياري)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={roomNumber}
                    onChange={(e) => {
                      setRoomNumber(e.target.value);
                      setErrorMsg(null);
                    }}
                    placeholder="مثال: 105"
                    className="w-full h-11 px-3.5 rounded-xl border border-[#CBD5CC] bg-white text-sm font-bold font-mono-tabular text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
                  />
                </div>

                <div className="md:col-span-3">
                  <label className="block text-xs font-bold text-[#5A655A] mb-1.5">
                    عنوان وموقع الجولة (تلقائي)
                  </label>
                  <div className="h-11 px-3.5 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] text-sm font-extrabold text-[#3B443B] flex items-center gap-2 overflow-hidden">
                    <MapPin className="w-4 h-4 text-[#16A34A] shrink-0" />
                    <span className="truncate">{dynamicTitleAndLocation}</span>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Checklist Section */}
          <div className="space-y-2.5 p-3.5 sm:p-4 rounded-2xl border border-[#DCE3DC] bg-[#F8FAF8]">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
              <span className="text-xs sm:text-sm font-extrabold text-[#3B443B]">
                {`بنود الفحص والامتثال (${allItems.length})`}
              </span>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleMarkAllCompliant}
                  className="inline-flex items-center gap-1 text-xs font-extrabold text-[#16A34A] hover:underline cursor-pointer"
                >
                  <CheckSquare className="w-3.5 h-3.5" />
                  <span>تحديد الكل كمطابق</span>
                </button>
                {canEditTemplates && (
                  <>
                    <span className="text-[#CBD5CC]" aria-hidden="true">
                      ·
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAddItemModal(true)}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[#3B443B] hover:underline cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>إضافة بند</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="space-y-2">
              {allItems.map((chk, idx) => {
                const currentStatus = itemStatuses[chk.id];
                const isNonCompliant = currentStatus === 'non_compliant';
                const isCompliant = currentStatus === 'compliant';
                const isEditingThisItem =
                  canEditTemplates && editingItemId === chk.id;
                const isConfirmingDeleteItem =
                  canEditTemplates && confirmDeleteItemId === chk.id;

                return (
                  <div
                    key={chk.id}
                    className={`px-3.5 py-2.5 rounded-xl border transition space-y-2 ${
                      isNonCompliant
                        ? 'border-rose-300 bg-rose-50/70'
                        : isCompliant
                          ? 'border-[#4ADE80] bg-[#EEFBF2]/80'
                          : 'border-[#DCE3DC] bg-white'
                    }`}
                  >
                    {isEditingThisItem ? (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <input
                          type="text"
                          value={editingItemText}
                          onChange={(e) => setEditingItemText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveEditedItem(chk.id);
                            }
                          }}
                          className="flex-1 px-3 py-1.5 rounded-lg border border-[#3B443B] bg-white text-xs font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                          placeholder="تعديل نص البند..."
                        />
                        <div className="flex items-center gap-1.5 shrink-0 justify-end">
                          <button
                            type="button"
                            onClick={() => handleSaveEditedItem(chk.id)}
                            className="px-3 py-1.5 rounded-lg bg-[#3B443B] text-[#4ADE80] text-xs font-extrabold cursor-pointer"
                          >
                            حفظ
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingItemId(null);
                              setEditingItemText('');
                            }}
                            className="px-3 py-1.5 rounded-lg border border-[#CBD5CC] bg-white text-[#3B443B] text-xs font-bold cursor-pointer"
                          >
                            إلغاء
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <p className="text-xs sm:text-sm font-semibold text-[#1E251E] leading-snug flex-1">
                          <span className="font-mono-tabular font-extrabold text-[#5A655A] me-1.5">
                            {idx + 1}.
                          </span>
                          {stripEnglishKeepExit(chk.ar)}
                        </p>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {canEditTemplates &&
                            (isConfirmingDeleteItem ? (
                              <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 border border-rose-200">
                                <span className="text-[11px] font-extrabold text-rose-700">
                                  تأكيد؟
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleDeleteChecklistItem(chk.id)
                                  }
                                  className="px-2 py-0.5 rounded bg-rose-600 text-white text-[11px] font-extrabold cursor-pointer"
                                >
                                  حذف
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteItemId(null)}
                                  className="px-2 py-0.5 rounded bg-white border border-[#CBD5CC] text-[#3B443B] text-[11px] font-bold cursor-pointer"
                                >
                                  إلغاء
                                </button>
                              </div>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setConfirmDeleteItemId(null);
                                    setEditingItemId(chk.id);
                                    setEditingItemText(
                                      stripEnglishKeepExit(chk.ar)
                                    );
                                  }}
                                  title="تعديل البند"
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#F4F6F4] hover:bg-[#3B443B] text-[#3B443B] hover:text-[#4ADE80] border border-[#DCE3DC] text-[11px] font-bold transition cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                  <span>تعديل</span>
                                </button>
                                {allItems.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingItemId(null);
                                      setConfirmDeleteItemId(chk.id);
                                    }}
                                    title="حذف البند"
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200 text-[11px] font-bold transition cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    <span>حذف</span>
                                  </button>
                                )}
                              </>
                            ))}

                          <button
                            type="button"
                            onClick={() =>
                              setItemCompliance(chk.id, 'compliant')
                            }
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-extrabold border transition whitespace-nowrap cursor-pointer ${
                              isCompliant
                                ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]'
                                : 'bg-white text-[#3B443B] border-[#CBD5CC] hover:border-[#4ADE80]'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>مطابق</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setItemCompliance(chk.id, 'non_compliant')
                            }
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-extrabold border transition whitespace-nowrap cursor-pointer ${
                              isNonCompliant
                                ? 'bg-rose-600 text-white border-rose-600'
                                : 'bg-white text-[#3B443B] border-[#CBD5CC] hover:border-rose-400 hover:text-rose-700'
                            }`}
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>غير مطابق</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {isNonCompliant && (
                      <div className="pt-2 border-t border-rose-200 flex flex-wrap items-center gap-1.5">
                        {NON_COMPLIANT_QUICK_REASONS_AR.map((reason) => {
                          const picked = itemNotes[chk.id] === reason;
                          return (
                            <button
                              key={reason}
                              type="button"
                              onClick={() => setItemNote(chk.id, reason)}
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                                picked
                                  ? 'bg-[#3B443B] text-[#4ADE80] border-[#2E362E]'
                                  : 'bg-white text-[#3B443B] border-rose-200 hover:border-rose-400'
                              }`}
                            >
                              {reason}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Compact Auto-Generated Read-Only Summary */}
          <div className="rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-[#3B443B]">
                ملخص وتوصيات التفتيش الآلي
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[#5A655A]">
                <Lock className="w-3 h-3 text-[#3B443B]" />
                <span>توليد تلقائي</span>
              </span>
            </div>
            <textarea
              readOnly
              rows={
                nonCompliantCount > 0 ? Math.min(6, 2 + nonCompliantCount) : 2
              }
              value={autoGeneratedSummary}
              aria-label="ملخص وتوصيات التفتيش الآلي"
              className="w-full px-3 py-2 rounded-lg border border-[#D8DFD8] bg-white text-xs font-semibold text-[#1E251E] leading-relaxed resize-none focus:outline-none cursor-default"
            />
          </div>

          {/* Compliance Status OR Quick Actions & Responsible Dept + Optional Extra Note */}
          <div className="space-y-3 rounded-xl border border-[#DCE3DC] bg-[#F8FAF8] p-3.5 sm:p-4">
            {isFullyCompliant && (
              <div className="flex items-center gap-2.5 px-3.5 py-3 rounded-xl bg-[#EEFBF2] border border-[#86EFAC] text-[#166534]">
                <ShieldCheck className="w-5 h-5 text-[#16A34A] shrink-0" />
                <p className="text-xs sm:text-sm font-extrabold leading-snug">
                  الموقع سليم — جميع البنود مطابقة ولا توجد ملاحظات أو إجراءات فورية مطلوبة
                </p>
              </div>
            )}

            {nonCompliantCount > 0 && (
              <>
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="block text-xs font-extrabold text-[#3B443B]">
                      الإجراء الفوري المتخذ (اختيار متعدد سريع)
                    </span>
                    {selectedQuickActions.length > 0 && (
                      <span className="text-[11px] font-extrabold text-[#166534] bg-[#EEFBF2] border border-[#BBF7D0] px-2 py-0.5 rounded-md font-mono-tabular">
                        تم تحديد {selectedQuickActions.length}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {activeQuickActions.map((act) => {
                      const picked = selectedQuickActions.includes(act);
                      return (
                        <button
                          key={act}
                          type="button"
                          onClick={() => toggleQuickAction(act)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                            picked
                              ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]'
                              : 'bg-white text-[#3B443B] border-[#DCE3DC] hover:border-[#3B443B]'
                          }`}
                        >
                          {picked && <Check className="w-3 h-3 shrink-0" />}
                          <span>{act}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="block text-xs font-extrabold text-[#3B443B]">
                    الجهة المسؤولة / المعنية (اختيار سريع)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {INSPECTION_RESPONSIBLE_DEPTS_AR.map((dept) => {
                      const picked = selectedRespDept === dept;
                      return (
                        <button
                          key={dept}
                          type="button"
                          onClick={() =>
                            setSelectedRespDept((prev) =>
                              prev === dept ? '' : dept
                            )
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                            picked
                              ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]'
                              : 'bg-white text-[#3B443B] border-[#DCE3DC] hover:border-[#3B443B]'
                          }`}
                        >
                          {picked && <Check className="w-3 h-3 shrink-0" />}
                          <span>{dept}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {/* Optional Collapsed Extra Note Toggle */}
            <div className="rounded-xl border border-[#DCE3DC] bg-white px-3 py-2">
              <button
                type="button"
                onClick={() => setShowOptionalExtraNote((prev) => !prev)}
                className="w-full flex items-center justify-between gap-2 text-xs font-extrabold text-[#3B443B] cursor-pointer"
              >
                <span>إضافة رقم غرفة أو ملاحظة إضافية (اختياري)</span>
                {showOptionalExtraNote ? (
                  <ChevronUp className="w-4 h-4 text-[#5A655A]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#5A655A]" />
                )}
              </button>
              {showOptionalExtraNote && (
                <input
                  type="text"
                  value={optionalExtraNote}
                  onChange={(e) => setOptionalExtraNote(e.target.value)}
                  placeholder="مثال: رقم الغرفة أو تفاصيل إضافية..."
                  className="mt-2 w-full px-3 py-2 rounded-lg border border-[#CBD5CC] text-xs font-semibold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
                />
              )}
            </div>
          </div>

          {/* Sticky Bottom Action Bar with Live Counts */}
          <div className="sticky bottom-0 z-20 -mx-4 sm:-mx-5 -mb-4 sm:-mb-5 px-4 sm:px-5 py-3 bg-white/95 backdrop-blur-xs border-t border-[#D8DFD8] rounded-b-2xl flex flex-wrap items-center justify-between gap-3 shadow-[0_-4px_12px_rgba(59,68,59,0.06)]">
            <div className="flex flex-wrap items-center gap-3 text-xs font-extrabold">
              <span className="inline-flex items-center gap-1.5 text-[#16A34A]">
                <Check className="w-4 h-4" />
                <span>مطابق:</span>
                <span className="font-mono-tabular text-sm">
                  {compliantCount}
                </span>
              </span>
              <span className="text-[#CBD5CC]" aria-hidden="true">
                ·
              </span>
              <span className="inline-flex items-center gap-1.5 text-rose-600">
                <AlertTriangle className="w-4 h-4" />
                <span>غير مطابق:</span>
                <span className="font-mono-tabular text-sm">
                  {nonCompliantCount}
                </span>
              </span>
              <span
                className="hidden sm:inline text-[#CBD5CC]"
                aria-hidden="true"
              >
                ·
              </span>
              <span className="hidden sm:inline text-[#5A655A] font-bold font-mono-tabular">
                {`${evaluatedItemsCount} / ${allItems.length}`}
              </span>
            </div>

            <div className="flex items-center gap-2 ms-auto">
              <button
                type="button"
                onClick={() => setShowCreateForm(false)}
                className="px-4 py-2.5 rounded-xl border border-[#CBD5CC] bg-white hover:bg-[#F4F6F4] text-[#3B443B] font-bold text-xs sm:text-sm whitespace-nowrap cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white font-extrabold text-xs sm:text-sm whitespace-nowrap cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {isSubmitting ? (
                  <Loader2 className="w-4 h-4 text-[#4ADE80] animate-spin" />
                ) : (
                  <Send className="w-4 h-4 text-[#4ADE80]" />
                )}
                <span>
                  {isSubmitting
                    ? 'جاري الحفظ والرفع...'
                    : 'حفظ ورفع جولة التفتيش'}
                </span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Add Custom Checklist Item Modal (Technical Support `0000` ONLY) */}
      {canEditTemplates && showAddItemModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleAddCustomItem}
            className="bg-white rounded-2xl border border-[#DCE3DC] shadow-2xl w-full max-w-md overflow-hidden space-y-4 p-5"
          >
            <div className="flex items-center justify-between border-b border-[#EEF2EE] pb-3">
              <h3 className="text-sm font-extrabold text-[#3B443B]">
                إضافة بند فحص مخصص
              </h3>
              <button
                type="button"
                onClick={() => setShowAddItemModal(false)}
                className="text-[#5A655A] hover:text-[#3B443B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#3B443B] mb-1.5">
                نص البند *
              </label>
              <input
                type="text"
                value={newItemAr}
                onChange={(e) => setNewItemAr(e.target.value)}
                placeholder="مثال: فحص لوحات إنذار الحريق (FACP)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#CBD5CC] text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#EEF2EE]">
              <button
                type="button"
                onClick={() => setShowAddItemModal(false)}
                className="px-3.5 py-2 rounded-xl border border-[#CBD5CC] bg-white text-xs font-bold text-[#3B443B] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#3B443B] text-[#4ADE80] text-xs font-extrabold cursor-pointer"
              >
                إضافة البند
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Custom Template Modal (Technical Support `0000` ONLY) */}
      {canEditTemplates && showAddTemplateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleCreateTemplate}
            className="bg-white rounded-2xl border border-[#DCE3DC] shadow-2xl w-full max-w-md overflow-hidden space-y-4 p-5"
          >
            <div className="flex items-center justify-between border-b border-[#EEF2EE] pb-3">
              <h3 className="text-sm font-extrabold text-[#3B443B]">
                إنشاء نموذج تفتيش مخصص
              </h3>
              <button
                type="button"
                onClick={() => setShowAddTemplateModal(false)}
                className="text-[#5A655A] hover:text-[#3B443B] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-bold text-[#3B443B] mb-1.5">
                اسم النموذج *
              </label>
              <input
                type="text"
                value={newTplAr}
                onChange={(e) => setNewTplAr(e.target.value)}
                placeholder="مثال: المواقف السفلية"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#CBD5CC] text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#3B443B] mb-1.5">
                المنطقة الافتراضية
              </label>
              <select
                value={newTplArea}
                onChange={(e) => setNewTplArea(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#CBD5CC] bg-white text-xs font-bold text-[#1E251E]"
              >
                {areasList.map((a) => (
                  <option key={a.value} value={a.value}>
                    {stripEnglishKeepExit(a.ar)}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#EEF2EE]">
              <button
                type="button"
                onClick={() => setShowAddTemplateModal(false)}
                className="px-3.5 py-2 rounded-xl border border-[#CBD5CC] bg-white text-xs font-bold text-[#3B443B] cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#3B443B] text-[#4ADE80] text-xs font-extrabold cursor-pointer"
              >
                إنشاء النموذج
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Compact Single-Row Inspections Log */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <h3 className="text-sm sm:text-base font-extrabold text-[#3B443B] flex items-center gap-2">
            <span>سجل الجولات التفتيشية</span>
            <span className="font-mono-tabular text-xs font-bold text-[#5A655A]">
              ({filtered.length})
            </span>
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial">
              <Search className="w-4 h-4 text-[#5A655A] absolute top-1/2 -translate-y-1/2 start-3" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث برقم الجولة أو الموقع أو المفتش..."
                className="w-full sm:w-64 ps-9 pe-3 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-semibold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) =>
                setStatusFilter(
                  e.target.value as
                    | 'all'
                    | 'pending_supervisor'
                    | 'approved_by_supervisor'
                    | 'approved'
                )
              }
              className="px-3 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-bold text-[#3B443B] focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
            >
              <option value="all">جميع الحالات</option>
              <option value="pending_supervisor">بانتظار مراجعة المشرف</option>
              <option value="approved_by_supervisor">معتمد من المشرف — بانتظار المدير</option>
              <option value="approved">معتمد نهائياً من مدير السلامة</option>
            </select>

            {filtered.length > 0 && (
              <button
                type="button"
                onClick={() => setIsPrintingLog(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-white text-xs font-extrabold cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5 text-[#4ADE80]" />
                <span>طباعة السجل / PDF</span>
              </button>
            )}
          </div>
        </div>

        <ManagerBatchActionBar
          canBatchApprove={canUseBatch}
          selectedCount={activeSelectedIds.length}
          isSubmitting={batchSubmitting}
          onOpenConfirm={() => setConfirmBatchOpen(true)}
          onClearSelection={() => setSelectedIds([])}
          lang="ar"
        />

        <ManagerBatchSelectionHeader
          canBatchApprove={canUseBatch}
          selectableCount={selectableInspections.length}
          selectedCount={activeSelectedIds.length}
          allSelected={allSelectableSelected}
          onToggleSelectAll={handleToggleSelectAllInspections}
          onClearSelection={() => setSelectedIds([])}
          lang="ar"
        />

        {filtered.length === 0 ? (
          <div className="bg-white p-8 rounded-2xl border border-[#DCE3DC] text-center space-y-3">
            <p className="text-sm font-semibold text-[#5A655A]">
              لا توجد جولات تفتيش مسجلة مطابقة للبحث.
            </p>
            {!showCreateForm && (
              <button
                type="button"
                onClick={() => setShowCreateForm(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3B443B] text-[#4ADE80] text-xs font-extrabold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>بدء أول جولة تفتيش</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {/* عرض الجدول التنفيذي المنظم لجولات تفتيش الطوابق */}
            <div className="hidden lg:block bg-white rounded-2xl border border-[#DCE3DC] overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#3B443B] text-white">
                      {canUseBatch && (
                        <th className="px-3 py-3 text-center w-10">
                          {selectableInspections.length > 0 && (
                            <ManagerRowCheckbox
                              checked={allSelectableSelected}
                              onToggle={handleToggleSelectAllInspections}
                              ariaLabel="تحديد الكل"
                            />
                          )}
                        </th>
                      )}
                      <th className="px-3.5 py-3 text-start font-extrabold whitespace-nowrap">
                        المرجع والتاريخ
                      </th>
                      <th className="px-3.5 py-3 text-start font-extrabold">
                        الجولة والموقع
                      </th>
                      <th className="px-3.5 py-3 text-start font-extrabold">
                        المفتش
                      </th>
                      <th className="px-3.5 py-3 text-center font-extrabold whitespace-nowrap">
                        نتيجة الامتثال
                      </th>
                      <th className="px-3.5 py-3 text-start font-extrabold whitespace-nowrap">
                        الحالة
                      </th>
                      <th className="px-3.5 py-3 text-center font-extrabold whitespace-nowrap">
                        الإجراءات
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E8EEE9]">
                    {filtered.map((item, idx) => {
                      const isManagerFinal = item.status === 'approved';
                      const locked =
                        isManagerFinal || isRecordLockedAfterApproval(item);
                      const isSupervisorApproved =
                        (item.status === 'approved_by_supervisor' ||
                          item.status === 'pending_manager') &&
                        !isManagerFinal;
                      const isSelected = activeSelectedSet.has(item.id);
                      const compactTitle = formatCompactTitleAndLocation(item);
                      const inspectorNameAr = cleanArabicInspectorName(
                        item.createdByName
                      );
                      const { compCount, nonCompCount } =
                        extractInspectionComplianceCounts(item);

                      return (
                        <tr
                          key={item.id}
                          onClick={() => onInspectReport(item.id)}
                          className={`hover:bg-[#F4F8F4] transition cursor-pointer ${
                            isSelected
                              ? 'bg-[#EEFBF2]'
                              : idx % 2 === 1
                                ? 'bg-[#FAFCFA]'
                                : 'bg-white'
                          }`}
                        >
                          {canUseBatch && (
                            <td
                              className="px-3 py-3 align-top text-center"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {!isManagerFinal ? (
                                <ManagerRowCheckbox
                                  checked={isSelected}
                                  onToggle={() => toggleSelectInspection(item.id)}
                                  ariaLabel={`تحديد الجولة ${item.id}`}
                                />
                              ) : (
                                <span className="inline-flex items-center justify-center text-emerald-600">
                                  <Check className="w-4 h-4" />
                                </span>
                              )}
                            </td>
                          )}
                          <td className="px-3.5 py-3 align-top whitespace-nowrap">
                            <p className="font-mono-tabular font-extrabold text-[#3B443B]">
                              {item.id}
                            </p>
                            {item.createdAt && (
                              <p className="font-mono-tabular text-[11px] font-semibold text-[#5A655A] mt-0.5">
                                {item.createdAt.slice(0, 10)}
                              </p>
                            )}
                          </td>

                          <td className="px-3.5 py-3 align-top">
                            <p
                              title={compactTitle}
                              className="font-extrabold text-[#1E251E] text-[13px] leading-snug"
                            >
                              {compactTitle}
                            </p>
                            {item.floor && (
                              <p className="text-[11px] font-semibold text-[#5A655A] mt-0.5">
                                الطابق {item.floor}
                              </p>
                            )}
                            {(item.immediateAction || item.responsibleDept) && (
                              <div className="mt-1 space-y-0.5 text-[11px]">
                                {item.immediateAction && (
                                  <p className="font-semibold text-[#3B443B] line-clamp-1">
                                    الإجراء الفوري: {item.immediateAction}
                                  </p>
                                )}
                                {item.responsibleDept && (
                                  <p className="font-bold text-[#5A655A]">
                                    الجهة المعنية: {item.responsibleDept}
                                  </p>
                                )}
                              </div>
                            )}
                          </td>

                          <td className="px-3.5 py-3 align-top">
                            <p className="font-bold text-[#1F261F]">
                              {inspectorNameAr}
                            </p>
                            <div className="mt-1">
                              <DeliveryChannelBadge
                                channel={item.deliveryChannel}
                              />
                            </div>
                          </td>

                          <td className="px-3.5 py-3 align-top text-center whitespace-nowrap font-mono-tabular">
                            {nonCompCount > 0 ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-extrabold">
                                <span>{nonCompCount} ملاحظة</span>
                                {compCount > 0 && (
                                  <>
                                    <span>·</span>
                                    <span>{compCount} سليم</span>
                                  </>
                                )}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEFBF2] text-[#166534] border border-[#BBF7D0] text-[11px] font-extrabold">
                                <span>
                                  {compCount > 0
                                    ? `سليم بالكامل (${compCount})`
                                    : 'سليم بالكامل'}
                                </span>
                              </span>
                            )}
                          </td>

                          <td className="px-3.5 py-3 align-top whitespace-nowrap">
                            {isManagerFinal ? (
                              <div className="flex flex-col items-start gap-1">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#3B443B] text-[#4ADE80] text-[11px] font-extrabold">
                                  <Lock className="w-3 h-3 shrink-0" />
                                  <span>معتمد نهائياً من مدير السلامة</span>
                                </span>
                                <ManagerSealedBadge lang="ar" compact />
                              </div>
                            ) : isSupervisorApproved ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-extrabold">
                                <Check className="w-3 h-3 shrink-0" />
                                <span>معتمد من المشرف — بانتظار اعتماد المدير</span>
                              </span>
                            ) : locked ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#3B443B] text-[#4ADE80] text-[11px] font-extrabold">
                                <Lock className="w-3 h-3 shrink-0" />
                                <span>معتمد ومقفل</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#F4F6F4] text-[#3B443B] border border-[#D8DFD8] text-[11px] font-bold">
                                بانتظار مراجعة المشرف
                              </span>
                            )}
                          </td>

                          <td
                            className="px-3.5 py-3 align-top"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  void downloadReportCardPng(item, 'ar')
                                }
                                title="حفظ كصورة للواتساب (PNG)"
                                aria-label="حفظ كصورة للواتساب (PNG)"
                                className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#4ADE80]/25 hover:bg-[#4ADE80] text-[#1F261F] transition cursor-pointer"
                              >
                                <Download className="w-4 h-4" />
                              </button>

                              {onShareWhatsApp && (
                                <button
                                  type="button"
                                  onClick={() => onShareWhatsApp(item)}
                                  title="مشاركة واتساب"
                                  aria-label="مشاركة واتساب"
                                  className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#EEFBF2] hover:bg-[#4ADE80] text-[#166534] hover:text-[#1F261F] transition cursor-pointer"
                                >
                                  <MessageCircle className="w-4 h-4" />
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => onInspectReport(item.id)}
                                title="تفاصيل الجولة"
                                aria-label="تفاصيل الجولة"
                                className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#F4F6F4] hover:bg-[#3B443B] text-[#3B443B] hover:text-[#4ADE80] transition cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>

                              {canManageRecords && onAdminEditReport && (
                                <button
                                  type="button"
                                  onClick={() => onAdminEditReport(item)}
                                  title="تعديل"
                                  aria-label="تعديل"
                                  className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#F4F6F4] hover:bg-[#3B443B] text-[#3B443B] hover:text-[#4ADE80] transition cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                              )}

                              {canManageRecords && onAdminDeleteReport && (
                                <button
                                  type="button"
                                  onClick={() => onAdminDeleteReport(item)}
                                  title="حذف"
                                  aria-label="حذف"
                                  className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white transition cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* عرض البطاقات المنظمة للجوال */}
            <div className="grid grid-cols-1 gap-3 lg:hidden">
              {filtered.map((item) => {
                const isManagerFinal = item.status === 'approved';
                const locked =
                  isManagerFinal || isRecordLockedAfterApproval(item);
                const isSupervisorApproved =
                  (item.status === 'approved_by_supervisor' ||
                    item.status === 'pending_manager') &&
                  !isManagerFinal;
                const isSelected = activeSelectedSet.has(item.id);
                const compactTitle = formatCompactTitleAndLocation(item);
                const inspectorNameAr = cleanArabicInspectorName(
                  item.createdByName
                );
                const { nonCompCount } =
                  extractInspectionComplianceCounts(item);

                return (
                  <article
                    key={item.id}
                    onClick={() => onInspectReport(item.id)}
                    className={`rounded-2xl p-4 border space-y-2.5 cursor-pointer transition ${
                      isSelected
                        ? 'bg-[#F4FBF6] border-[#4ADE80] ring-1 ring-[#4ADE80]/50'
                        : 'bg-white border-[#DCE3DC]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E8EEE9]">
                      <div className="flex items-center gap-2 text-xs font-mono-tabular">
                        {canUseBatch && !isManagerFinal && (
                          <span onClick={(e) => e.stopPropagation()}>
                            <ManagerRowCheckbox
                              checked={isSelected}
                              onToggle={() => toggleSelectInspection(item.id)}
                              ariaLabel={`تحديد الجولة ${item.id}`}
                            />
                          </span>
                        )}
                        <span className="font-extrabold text-[#3B443B]">
                          {item.id}
                        </span>
                        {item.createdAt && (
                          <>
                            <span className="text-[#CBD5CC]">·</span>
                            <span className="text-[#5A655A]">
                              {item.createdAt.slice(0, 10)}
                            </span>
                          </>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-1">
                        {isManagerFinal ? (
                          <>
                            <ManagerSealedBadge lang="ar" compact />
                          </>
                        ) : isSupervisorApproved ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-extrabold">
                            <Check className="w-3 h-3" />
                            <span>معتمد من المشرف — بانتظار المدير</span>
                          </span>
                        ) : locked ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#3B443B] text-[#4ADE80] text-[11px] font-extrabold">
                            <Lock className="w-3 h-3" />
                            <span>معتمد ومقفل</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#F4F6F4] text-[#3B443B] border border-[#D8DFD8] text-[11px] font-bold">
                            بانتظار مراجعة المشرف
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="font-extrabold text-sm text-[#1E251E] leading-snug">
                      {compactTitle}
                    </p>

                    {(item.immediateAction || item.responsibleDept) && (
                      <div className="space-y-1 rounded-xl bg-[#F4F6F4] px-3 py-2 border border-[#DCE3DC] text-[11px]">
                        {item.immediateAction && (
                          <p className="font-semibold text-[#3B443B]">
                            <span className="font-extrabold">الإجراء الفوري:</span>{' '}
                            {item.immediateAction}
                          </p>
                        )}
                        {item.responsibleDept && (
                          <p className="font-semibold text-[#5A655A]">
                            <span className="font-extrabold text-[#3B443B]">
                              الجهة المعنية:
                            </span>{' '}
                            {item.responsibleDept}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-[#F8FAF8] rounded-xl px-3 py-2 border border-[#E6ECE7]">
                      <span className="font-bold text-[#3B443B]">
                        {inspectorNameAr}
                      </span>
                      <span className="font-mono-tabular font-bold text-[#5A655A]">
                        {nonCompCount > 0
                          ? `${nonCompCount} ملاحظة`
                          : 'سليم بالكامل'}
                      </span>
                    </div>

                    <div
                      className="flex items-center justify-between gap-2 pt-2 border-t border-[#E8EEE9]"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <DeliveryChannelBadge channel={item.deliveryChannel} />
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void downloadReportCardPng(item, 'ar')}
                          title="حفظ كصورة للواتساب (PNG)"
                          className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#4ADE80]/25 text-[#1F261F] cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        {onShareWhatsApp && (
                          <button
                            type="button"
                            onClick={() => onShareWhatsApp(item)}
                            title="مشاركة واتساب"
                            className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#EEFBF2] text-[#166534] cursor-pointer"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onInspectReport(item.id)}
                          title="تفاصيل الجولة"
                          className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#F4F6F4] text-[#3B443B] cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {canManageRecords && onAdminEditReport && (
                          <button
                            type="button"
                            onClick={() => onAdminEditReport(item)}
                            title="تعديل"
                            className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-[#F4F6F4] text-[#3B443B] cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {canManageRecords && onAdminDeleteReport && (
                          <button
                            type="button"
                            onClick={() => onAdminDeleteReport(item)}
                            title="حذف"
                            className="w-8 h-8 inline-flex items-center justify-center rounded-lg bg-rose-50 text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}

        {/* بوابة طباعة سجل جولات التفتيش بتنسيق A4 الرسمي */}
        <PullmanLogTablePrintPortal
          open={isPrintingLog}
          onClose={() => setIsPrintingLog(false)}
          titleAr="سجل جولات تفتيش الطوابق والمرافق"
          subtitleAr="كشف رسمي موثق لنتائج جولات التفتيش اليومية ومعدل الامتثال — فندق بولمان زمزم مكة"
          preparedByName={currentUser?.name}
          stats={[
            { label: 'إجمالي الجولات', value: filtered.length },
            {
              label: 'معتمد نهائياً من المدير',
              value: filtered.filter(
                (i) => i.status === 'approved' || Boolean(i.managerApprovedAt)
              ).length,
              tone: 'green',
            },
            {
              label: 'قيد المراجعة والاعتماد',
              value: filtered.filter(
                (i) => i.status !== 'approved' && !i.managerApprovedAt
              ).length,
              tone: 'amber',
            },
            {
              label: 'جولات بها ملاحظات',
              value: filtered.filter(
                (i) => i.severity === 'high' || i.severity === 'medium'
              ).length,
              tone: 'red',
            },
          ]}
          columns={[
            { key: 'ref', label: 'المرجع والتاريخ', mono: true },
            { key: 'title', label: 'الجولة والموقع' },
            { key: 'inspector', label: 'المفتش' },
            { key: 'compliance', label: 'نتيجة الفحص', align: 'center' },
            { key: 'status', label: 'الحالة', align: 'center' },
          ]}
          rows={filtered.map<PrintLogRow>((item) => {
            const { nonCompCount: nonComp } =
              extractInspectionComplianceCounts(item);
            const isManagerFinal = item.status === 'approved';
            const isSupervisorApproved =
              (item.status === 'approved_by_supervisor' ||
                item.status === 'pending_manager') &&
              !isManagerFinal;
            return {
              id: item.id,
              cells: {
                ref: `${item.id}${item.createdAt ? ` · ${item.createdAt.slice(0, 10)}` : ''}`,
                title: formatCompactTitleAndLocation(item),
                inspector: cleanArabicInspectorName(item.createdByName),
                compliance: nonComp > 0 ? `${nonComp} ملاحظة` : 'سليم بالكامل',
                status: isManagerFinal
                  ? 'معتمد نهائياً من مدير السلامة'
                  : isSupervisorApproved
                    ? 'معتمد من المشرف — بانتظار اعتماد المدير'
                    : 'بانتظار مراجعة المشرف',
              },
            };
          })}
        />

        <ManagerBatchConfirmModal
          open={confirmBatchOpen && canUseBatch}
          selectedCount={activeSelectedIds.length}
          isSubmitting={batchSubmitting}
          onCancel={() => setConfirmBatchOpen(false)}
          onConfirm={() => void handleConfirmBatchApproveInspections()}
          lang="ar"
        />
      </section>
    </div>
  );
}
