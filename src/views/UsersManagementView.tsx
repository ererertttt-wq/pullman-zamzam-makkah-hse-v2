import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Pencil,
  RefreshCw,
  Share2,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { type ChangeEvent, type FormEvent, useRef, useState } from 'react';
import { SupportDropdownOptionsManager } from '../components/SupportDropdownOptionsManager';
import { getRoleLabel, getShiftLabel } from '../i18n';
import { translatePersonNameSync } from '../services/nameTranslationService';
import { isProtectedSystemAccount, normalizeInput } from '../storage';
import {
  type CloudSyncStatus,
  type DropdownOptionsConfig,
  type Language,
  type ShiftType,
  type UserAccount,
  type UserRole,
  type WeekdayKey,
} from '../types';
import {
  getStandardShiftWindow,
  getWeekdayLabelAr,
  WEEKDAY_OPTIONS,
} from '../utils/makkahTime';
import {
  getVisibleStaffUsers,
  isSupportAccount,
  isSystemAdmin,
  SUPPORT_DISPLAY_NAME_FULL,
} from '../utils/permissions';
import {
  WHATSAPP_UNIFIED_HEADER,
  WHOLE_HOUR_OPTIONS,
} from '../utils/whatsappTemplates';

export const ALL_ROLES: { id: UserRole; ar: string; en: string }[] = [
  { id: 'manager', ar: 'مدير السلامة', en: 'Safety Manager' },
  { id: 'deputy_manager', ar: 'نائب مدير السلامة', en: 'Deputy Manager' },
  { id: 'lead_supervisor', ar: 'أول مشرف سلامة', en: 'Lead Supervisor' },
  { id: 'supervisor', ar: 'مشرف سلامة', en: 'Supervisor' },
  { id: 'safety_monitor', ar: 'غرفة التحكم (مراقب سلامة)', en: 'Safety Control Room' },
  { id: 'officer', ar: 'موظف سلامة', en: 'Safety Officer' },
];

interface UsersManagementViewProps {
  lang: Language;
  currentUser: UserAccount;
  users: UserAccount[];
  onCreateUser: (payload: {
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
  }) => string | null | Promise<string | null>;
  onUpdateUser: (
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
  ) => string | null | Promise<string | null>;
  onResetUserPassword: (
    userId: string,
    newPin: string
  ) => string | null | Promise<string | null>;
  onSendRecoveryEmail: (user: UserAccount, temporaryPin: string) => void;
  onDeleteUser: (userId: string) => Promise<string | null> | string | null | void;
  onExportBackup: () => void;
  onImportBackup: (rawJson: string) => void;
  cloudSyncStatus?: CloudSyncStatus;
  isSyncingCloud?: boolean;
  onTriggerCloudSync?: () => void;
  onFactoryResetAllData?: () => Promise<string | null>;
  dropdownOptionsConfig?: DropdownOptionsConfig;
  onSaveDropdownOptionsConfig?: (
    config: DropdownOptionsConfig
  ) => Promise<string | null> | string | null;
}

function splitBilingualParts(user: UserAccount): { ar: string; en: string } {
  const parts = (user.name || '').split('|').map((s) => s.trim());
  const ar =
    user.nameAr?.trim() ||
    (parts.length === 2 ? parts[0] : /[\u0600-\u06FF]/.test(user.name) ? user.name : '');
  const en =
    user.nameEn?.trim() ||
    (parts.length === 2 ? parts[1] : !/[\u0600-\u06FF]/.test(user.name) ? user.name : '');
  return { ar, en };
}

function generateTemporaryPin(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return String(100000 + (arr[0] % 900000));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

export interface CredentialsCardData {
  name: string;
  loginId: string;
  username: string;
  pin: string;
  role: UserRole;
  roles?: UserRole[];
  email?: string;
  department?: string;
  isNew: boolean;
}

export function UsersManagementView({
  lang,
  currentUser,
  users,
  onCreateUser,
  onUpdateUser,
  onResetUserPassword,
  onSendRecoveryEmail,
  onDeleteUser,
  onExportBackup,
  onImportBackup,
  cloudSyncStatus = 'synced',
  isSyncingCloud = false,
  onTriggerCloudSync,
  onFactoryResetAllData,
  dropdownOptionsConfig,
  onSaveDropdownOptionsConfig,
}: UsersManagementViewProps) {
  const [name, setName] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [usernameManuallyEdited, setUsernameManuallyEdited] = useState(false);

  const [loginId, setLoginId] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [pin, setPin] = useState('');
  const [showNewPin, setShowNewPin] = useState(false);
  const [role, setRole] = useState<UserRole>('officer');
  const [selectedRoles, setSelectedRoles] = useState<UserRole[]>(['officer']);
  const [department, setDepartment] = useState('');
  const [assignedShift, setAssignedShift] = useState<ShiftType>('morning');
  const [shiftFrom, setShiftFrom] = useState<string>('08:00');
  const [shiftTo, setShiftTo] = useState<string>('17:00');
  const [weeklyRestDays, setWeeklyRestDays] = useState<WeekdayKey[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);

  const [credentialsCard, setCredentialsCard] =
    useState<CredentialsCardData | null>(null);
  const [copiedCard, setCopiedCard] = useState(false);
  const [showCardPin, setShowCardPin] = useState(true);

  const [editingUser, setEditingUser] = useState<UserAccount | null>(null);
  const [editName, setEditName] = useState('');
  const [editNameAr, setEditNameAr] = useState('');
  const [editNameEn, setEditNameEn] = useState('');
  const [editLoginId, setEditLoginId] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPin, setEditPin] = useState('');
  const [showEditPin, setShowEditPin] = useState(false);
  const [editRole, setEditRole] = useState<UserRole>('officer');
  const [editSelectedRoles, setEditSelectedRoles] = useState<UserRole[]>(['officer']);
  const [editDept, setEditDept] = useState('');
  const [editAssignedShift, setEditAssignedShift] = useState<ShiftType>('morning');
  const [editShiftFrom, setEditShiftFrom] = useState<string>('08:00');
  const [editShiftTo, setEditShiftTo] = useState<string>('17:00');
  const [editWeeklyRestDays, setEditWeeklyRestDays] = useState<WeekdayKey[]>([]);
  const [editError, setEditError] = useState<string | null>(null);

  const [resetUser, setResetUser] = useState<UserAccount | null>(null);
  const [resetPinInput, setResetPinInput] = useState('');
  const [showResetPin, setShowResetPin] = useState(true);
  const [resetError, setResetError] = useState<string | null>(null);
  const [completedResetPin, setCompletedResetPin] = useState<string | null>(null);
  const [copiedReset, setCopiedReset] = useState(false);

  const [deletingUser, setDeletingUser] = useState<UserAccount | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [confirmFactoryReset, setConfirmFactoryReset] = useState(false);
  const [isFactoryResetting, setIsFactoryResetting] = useState(false);
  const [factoryResetError, setFactoryResetError] = useState<string | null>(null);
  const backupFileInputRef = useRef<HTMLInputElement | null>(null);

  // Hide Technical Support (0000) and QA Test account (9999) from all regular staff/supervisors/managers;
  // accessible only when logged in directly as 0000 or 9999.
  const visibleUsers = getVisibleStaffUsers(users, currentUser);

  if (!isSystemAdmin(currentUser)) {
    return (
      <div className="bg-white rounded-2xl p-6 border border-rose-200 text-rose-800 text-sm font-bold">
        {lang === 'ar'
          ? 'إدارة حسابات الموظفين متاحة لمدير السلامة ونائب المدير فقط.'
          : 'Employee account management is restricted to Safety Manager and Deputy Manager only.'}
      </div>
    );
  }

  const applyLocalTranslationForCreate = (rawInput: string, forceUsername = false) => {
    const clean = normalizeInput(rawInput);
    if (!clean) return;
    const result = translatePersonNameSync(clean);
    setNameAr(result.nameAr);
    setNameEn(result.nameEn);
    if ((forceUsername || !usernameManuallyEdited) && result.suggestedUsername) {
      setUsername(result.suggestedUsername);
    }
  };

  const handleSuggestUsername = () => {
    const candidate =
      normalizeInput(nameEn) || normalizeInput(nameAr) || normalizeInput(name);
    if (candidate) {
      const result = translatePersonNameSync(candidate);
      if (result.suggestedUsername) {
        setUsername(result.suggestedUsername);
        setUsernameManuallyEdited(false);
        return;
      }
    }
    const cleanId = normalizeInput(loginId);
    if (cleanId) {
      setUsername(`user.${cleanId}`);
      return;
    }
    setUsername('officer.hse');
  };

  const handleCreateSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    setFormError(null);
    setSavedBanner(null);

    const cleanAr = normalizeInput(nameAr);
    const cleanEn = normalizeInput(nameEn);
    const cleanCombined =
      cleanAr && cleanEn
        ? `${cleanAr} | ${cleanEn}`
        : normalizeInput(name) || cleanAr || cleanEn;

    const cleanLoginId = normalizeInput(loginId);
    const cleanUsername = normalizeInput(username || loginId).toLowerCase();
    const cleanPin = normalizeInput(pin);
    const cleanDept = normalizeInput(department);
    const cleanEmail = normalizeInput(email);

    const effectiveRoles = selectedRoles.length > 0 ? selectedRoles : [role];
    const primaryRole = effectiveRoles.includes(role) ? role : effectiveRoles[0];

    const err = await onCreateUser({
      name: cleanCombined,
      nameAr: cleanAr || undefined,
      nameEn: cleanEn || undefined,
      loginId: cleanLoginId,
      username: cleanUsername,
      email: cleanEmail,
      pin: cleanPin,
      role: primaryRole,
      roles: effectiveRoles,
      department: cleanDept,
      assignedShift,
      shiftFrom,
      shiftTo,
      weeklyRestDays: weeklyRestDays.slice(0, 2),
    });

    if (err) {
      setFormError(err);
      return;
    }

    setCredentialsCard({
      name: cleanCombined,
      loginId: cleanLoginId,
      username: cleanUsername,
      pin: cleanPin,
      role: primaryRole,
      roles: effectiveRoles,
      email: cleanEmail || undefined,
      department: cleanDept || undefined,
      isNew: true,
    });
    setCopiedCard(false);
    setShowCardPin(true);

    setSavedBanner(
      lang === 'ar'
        ? `تم حفظ حساب الموظف (${cleanCombined}) بنجاح. تظهر بطاقة الاعتماد أدناه لنسخ وتزويد الموظف ببيانات الدخول.`
        : `Saved employee account (${cleanCombined}). Credentials card is ready below.`
    );
    setName('');
    setNameAr('');
    setNameEn('');
    setLoginId('');
    setUsername('');
    setUsernameManuallyEdited(false);
    setEmail('');
    setPin('');
    setDepartment('');
    setAssignedShift('morning');
    setShiftFrom('08:00');
    setShiftTo('17:00');
    setWeeklyRestDays([]);
    setRole('officer');
    setSelectedRoles(['officer']);
    setShowCreateForm(false);
  };

  const openEdit = (u: UserAccount) => {
    setSavedBanner(null);
    const { ar, en } = splitBilingualParts(u);
    const uShift = u.assignedShift || 'morning';
    const defWindow = getStandardShiftWindow(uShift);
    setEditingUser(u);
    setEditName(String(u.name ?? ''));
    setEditNameAr(ar);
    setEditNameEn(en);
    setEditLoginId(String(u.loginId ?? ''));
    setEditUsername(String(u.username ?? u.loginId ?? ''));
    setEditEmail(String(u.email ?? ''));
    setEditPin('');
    setShowEditPin(false);
    setEditRole(u.role);
    const uRoles = Array.isArray(u.roles) && u.roles.length > 0 ? u.roles : [u.role];
    setEditSelectedRoles(uRoles);
    setEditDept(String(u.department ?? ''));
    setEditAssignedShift(uShift);
    setEditShiftFrom(u.shiftFrom || defWindow.from);
    setEditShiftTo(u.shiftTo || defWindow.to);
    setEditWeeklyRestDays(
      Array.isArray(u.weeklyRestDays) ? u.weeklyRestDays.slice(0, 2) : []
    );
    setEditError(null);
  };

  const handleEditSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!editingUser) return;
    setEditError(null);

    const cleanAr = normalizeInput(editNameAr);
    const cleanEn = normalizeInput(editNameEn);
    const cleanCombined =
      cleanAr && cleanEn
        ? `${cleanAr} | ${cleanEn}`
        : normalizeInput(editName) || cleanAr || cleanEn;
    const cleanEditLoginId = normalizeInput(editLoginId);
    const cleanEditUsername = normalizeInput(editUsername || editLoginId).toLowerCase();
    const cleanEditEmail = normalizeInput(editEmail);
    const cleanEditPin = normalizeInput(editPin);
    const cleanEditDept = normalizeInput(editDept);

    const effectiveEditRoles = editSelectedRoles.length > 0 ? editSelectedRoles : [editRole];
    const primaryEditRole = effectiveEditRoles.includes(editRole) ? editRole : effectiveEditRoles[0];

    const err = await onUpdateUser(editingUser.id, {
      name: cleanCombined,
      nameAr: cleanAr || undefined,
      nameEn: cleanEn || undefined,
      loginId: cleanEditLoginId,
      username: cleanEditUsername,
      email: cleanEditEmail,
      pin: cleanEditPin,
      role: primaryEditRole,
      roles: effectiveEditRoles,
      department: cleanEditDept,
      assignedShift: editAssignedShift,
      shiftFrom: editShiftFrom,
      shiftTo: editShiftTo,
      weeklyRestDays: editWeeklyRestDays.slice(0, 2),
    });

    if (err) {
      setEditError(err);
      return;
    }

    if (cleanEditPin) {
      setCredentialsCard({
        name: cleanCombined,
        loginId: cleanEditLoginId,
        username: cleanEditUsername,
        pin: cleanEditPin,
        role: primaryEditRole,
        roles: effectiveEditRoles,
        email: cleanEditEmail || undefined,
        department: cleanEditDept || undefined,
        isNew: false,
      });
      setCopiedCard(false);
      setShowCardPin(true);
    }

    setSavedBanner(
      lang === 'ar'
        ? `تم تحديث حساب (${cleanCombined})${cleanEditEmail ? ` — البريد: ${cleanEditEmail.toLowerCase()}` : ''} بنجاح.`
        : `Updated account (${cleanCombined})${cleanEditEmail ? ` — Email: ${cleanEditEmail.toLowerCase()}` : ''}.`
    );
    setEditingUser(null);
  };

  const openResetPasswordModal = (u: UserAccount) => {
    setResetUser(u);
    setResetPinInput(generateTemporaryPin());
    setShowResetPin(true);
    setResetError(null);
    setCompletedResetPin(null);
    setCopiedReset(false);
  };

  const handleResetPasswordSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!resetUser) return;
    setResetError(null);

    const cleanPin = normalizeInput(resetPinInput);
    const err = await onResetUserPassword(resetUser.id, cleanPin);
    if (err) {
      setResetError(err);
      return;
    }

    setCompletedResetPin(cleanPin);
    setCredentialsCard({
      name: resetUser.name,
      loginId: resetUser.loginId,
      username: resetUser.username || resetUser.loginId,
      pin: cleanPin,
      role: resetUser.role,
      email: resetUser.email,
      department: resetUser.department,
      isNew: false,
    });
    setCopiedCard(false);
    setShowCardPin(true);
  };

  const handleCopyCredentials = async () => {
    if (!resetUser || !completedResetPin) return;
    const text =
      lang === 'ar'
        ? `بيانات الدخول — ${resetUser.name}\nاسم المستخدم: ${resetUser.username || resetUser.loginId}\nالرقم الوظيفي: ${resetUser.loginId}\nكلمة المرور المؤقتة: ${completedResetPin}`
        : `Login Credentials — ${resetUser.name}\nUsername: ${resetUser.username || resetUser.loginId}\nEmployee ID: ${resetUser.loginId}\nTemporary PIN: ${completedResetPin}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedReset(true);
      setTimeout(() => setCopiedReset(false), 2500);
    } catch {
      // Clipboard fallback
    }
  };

  const buildCredentialsCardShareText = (card: CredentialsCardData): string => {
    const roleDisplay = isSupportAccount({
      id: card.loginId,
      loginId: card.loginId,
      username: card.username,
    })
      ? SUPPORT_DISPLAY_NAME_FULL
      : getRoleLabel(lang, card.role);

    if (lang === 'ar') {
      return [
        WHATSAPP_UNIFIED_HEADER,
        `🔑 *بيانات اعتماد حساب الموظف:*`,
        `• الاسم: ${card.name}`,
        `• الدور: ${roleDisplay}`,
        `• الرقم الوظيفي (ID): ${card.loginId}`,
        `• اسم المستخدم (Username): ${card.username}`,
        `• كلمة المرور / الرمز: ${card.pin}`,
        card.email ? `• البريد المرتبط: ${card.email}` : '',
        `يرجى الاحتفاظ بهذه البيانات وتغيير الرمز عند الحاجة.`,
      ]
        .filter(Boolean)
        .join('\n');
    }
    return [
      WHATSAPP_UNIFIED_HEADER,
      `🔑 *Employee Login Credentials:*`,
      `• Name: ${card.name}`,
      `• Role: ${roleDisplay}`,
      `• Employee ID: ${card.loginId}`,
      `• Username: ${card.username}`,
      `• Password / PIN: ${card.pin}`,
      card.email ? `• Linked Email: ${card.email}` : '',
      `Please keep these credentials secure.`,
    ]
      .filter(Boolean)
      .join('\n');
  };

  const handleCopyFullCard = async (card: CredentialsCardData) => {
    const text = buildCredentialsCardShareText(card);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCard(true);
      setTimeout(() => setCopiedCard(false), 2500);
    } catch {
      // Clipboard fallback
    }
  };

  const handleWhatsAppCardShare = (card: CredentialsCardData) => {
    const text = buildCredentialsCardShareText(card);
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };

  const handleBackupUpload = (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onImportBackup(reader.result);
      }
      if (backupFileInputRef.current) {
        backupFileInputRef.current.value = '';
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#3B443B] rounded-2xl p-5 sm:p-6 text-white border border-[#2E362E] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-extrabold tracking-wide text-[#4ADE80]">
            {lang === 'ar'
              ? 'إدارة الصلاحيات والهوية · النظام السحابي'
              : 'IDENTITY & ACCESS GOVERNANCE'}
          </p>
          <h2 className="text-xl sm:text-2xl font-extrabold text-white">
            {lang === 'ar'
              ? 'إدارة حسابات الموظفين والصلاحيات'
              : 'Employee Accounts & Permissions Management'}
          </h2>
          <p className="text-xs sm:text-sm text-[#DCE5DD] leading-relaxed">
            {lang === 'ar'
              ? 'استعراض وتعديل وحذف حسابات فريق السلامة وإدارة الصلاحيات وكلمات المرور مع المزامنة الفورية.'
              : 'View, edit, or delete safety staff accounts, manage roles and credentials with live cloud sync.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowCreateForm((prev) => !prev);
            setFormError(null);
          }}
          className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-extrabold transition cursor-pointer whitespace-nowrap shrink-0 ${
            showCreateForm
              ? 'bg-white/15 hover:bg-white/20 text-white border border-white/25'
              : 'bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A]'
          }`}
        >
          {showCreateForm ? (
            <>
              <X className="w-4 h-4" />
              <span>{lang === 'ar' ? 'إغلاق نموذج الإضافة' : 'Close Form'}</span>
            </>
          ) : (
            <>
              <UserPlus className="w-4 h-4 text-[#1A241A]" />
              <span>
                {lang === 'ar' ? '+ إضافة حساب موظف جديد' : '+ Add New Employee'}
              </span>
            </>
          )}
        </button>
      </div>

      {savedBanner && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm font-bold flex items-center justify-between gap-3">
          <span>{savedBanner}</span>
          <button
            type="button"
            onClick={() => setSavedBanner(null)}
            className="text-emerald-700 hover:text-emerald-950 cursor-pointer shrink-0"
            aria-label="Dismiss"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {showCreateForm && (
      <form
        onSubmit={handleCreateSubmit}
        noValidate
        autoComplete="off"
        className="bg-white rounded-2xl p-5 sm:p-6 border border-[#D8DFD8] shadow-sm space-y-4"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              {lang === 'ar'
                ? 'إضافة حساب موظف جديد'
                : 'Create New Employee Account'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {lang === 'ar'
                ? 'بمجرد كتابة اسم الموظف بالعربية يتم تحويله فوراً إلى الإنجليزية وتوليد اسم المستخدم تلقائياً دون الحاجة لأي اتصال خارجي.'
                : 'Type the employee name to instantly transliterate into English and auto-generate a username offline.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCreateForm(false)}
            aria-label="Close form"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {formError && (
          <p className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
            {formError}
          </p>
        )}

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                {lang === 'ar'
                  ? 'الاسم الكامل (عربي أو إنجليزي) *'
                  : 'Full Name (Arabic or English) *'}
              </label>
              <input
                type="text"
                name="employee-full-name"
                autoComplete="off"
                value={name}
                onChange={(e) => {
                  const val = e.target.value;
                  setName(val);
                  if (formError) setFormError(null);
                  if (val.trim()) {
                    applyLocalTranslationForCreate(val);
                  } else {
                    setNameAr('');
                    setNameEn('');
                    if (!usernameManuallyEdited) setUsername('');
                  }
                }}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold"
                placeholder={
                  lang === 'ar'
                    ? 'مثال: محمد المالكي أو Mohammed Al-Malki'
                    : 'e.g. Mohammed Al-Malki or محمد المالكي'
                }
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                {lang === 'ar' ? 'الاسم بالعربية' : 'Arabic Name'}
              </label>
              <input
                type="text"
                dir="rtl"
                autoComplete="off"
                value={nameAr}
                onChange={(e) => {
                  const val = e.target.value;
                  setNameAr(val);
                  if (val.trim()) {
                    const res = translatePersonNameSync(val);
                    setNameEn(res.nameEn);
                    setName(res.combined);
                    if (!usernameManuallyEdited && res.suggestedUsername) {
                      setUsername(res.suggestedUsername);
                    }
                  }
                }}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                placeholder="مثال: محمد المالكي"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                {lang === 'ar' ? 'الاسم بالإنجليزية' : 'English Name'}
              </label>
              <input
                type="text"
                dir="ltr"
                autoComplete="off"
                value={nameEn}
                onChange={(e) => {
                  const val = e.target.value;
                  setNameEn(val);
                  if (nameAr.trim() && val.trim()) {
                    setName(`${nameAr.trim()} | ${val.trim()}`);
                  }
                  if (!usernameManuallyEdited && val.trim()) {
                    const res = translatePersonNameSync(val);
                    if (res.suggestedUsername) setUsername(res.suggestedUsername);
                  }
                }}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                placeholder="e.g. Mohammed Al-Malki"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              {lang === 'ar' ? 'الرقم الوظيفي (ID) *' : 'Employee ID *'}
            </label>
            <input
              type="text"
              name="employee-login-id"
              autoComplete="off"
              spellCheck={false}
              value={loginId}
              onChange={(e) => {
                setLoginId(e.target.value);
                if (formError) setFormError(null);
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono-tabular"
              placeholder="e.g. 4005"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-bold text-slate-700">
                {lang === 'ar' ? 'اسم المستخدم (Username) *' : 'Username *'}
              </label>
              <button
                type="button"
                onClick={handleSuggestUsername}
                className="text-[10px] font-bold text-[#3B443B] hover:text-[#1A241A] hover:underline cursor-pointer"
              >
                {lang === 'ar' ? 'اقتراح تلقائي' : 'Auto Suggest'}
              </button>
            </div>
            <input
              type="text"
              name="employee-username"
              dir="ltr"
              autoComplete="off"
              spellCheck={false}
              value={username}
              onChange={(e) => {
                setUsername(e.target.value);
                setUsernameManuallyEdited(Boolean(e.target.value.trim()));
                if (formError) setFormError(null);
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono-tabular"
              placeholder="e.g. mohammed.almalki"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              {lang === 'ar' ? 'كلمة المرور / PIN *' : 'Password / PIN *'}
            </label>
            <div className="relative">
              <input
                type={showNewPin ? 'text' : 'password'}
                name="employee-new-pin"
                autoComplete="new-password"
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value);
                  if (formError) setFormError(null);
                }}
                className="w-full px-3.5 py-2.5 pe-10 rounded-xl border border-slate-300 text-sm font-mono-tabular"
                placeholder="••••"
              />
              <button
                type="button"
                onClick={() => setShowNewPin((prev) => !prev)}
                aria-label={
                  showNewPin
                    ? lang === 'ar'
                      ? 'إخفاء الرمز'
                      : 'Hide PIN'
                    : lang === 'ar'
                      ? 'إظهار الرمز'
                      : 'Show PIN'
                }
                className="absolute inset-y-0 end-2 flex items-center px-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                {showNewPin ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
            <p className="text-[10px] text-slate-500 mt-1">
              {lang === 'ar'
                ? 'ستظهر كلمة المرور ببطاقة اعتماد لنسخها فور الحفظ.'
                : 'Will appear in credentials card for copying upon save.'}
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              {lang === 'ar'
                ? 'البريد الإلكتروني الشخصي (اختياري)'
                : 'Personal Email (Optional)'}
            </label>
            <input
              type="email"
              dir="ltr"
              name="employee-email"
              autoComplete="off"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (formError) setFormError(null);
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono-tabular"
              placeholder="name@gmail.com"
            />
          </div>

          <div className="sm:col-span-2 lg:col-span-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="block text-xs font-bold text-slate-800">
                {lang === 'ar' ? 'الأدوار والمناصب المعتمدة (تعدد الأدوار) *' : 'Assigned Roles & Positions (Multi-Role) *'}
              </label>
              <span className="text-[11px] text-slate-500">
                {lang === 'ar' ? 'حدد دوراً أو أكثر، مع تعيين الدور الأساسي' : 'Select one or more roles, plus primary'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {ALL_ROLES.map((r) => {
                const checked = selectedRoles.includes(r.id);
                return (
                  <label
                    key={r.id}
                    className={`flex items-center gap-2 p-2.5 rounded-xl border text-xs font-bold cursor-pointer transition ${
                      checked
                        ? 'bg-[#EEF2EE] border-[#3B443B] text-[#1A241A]'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        if (e.target.checked) {
                          const updated = [...selectedRoles, r.id];
                          setSelectedRoles(updated);
                          if (!selectedRoles.includes(role)) {
                            setRole(r.id);
                          }
                        } else {
                          if (selectedRoles.length > 1) {
                            const updated = selectedRoles.filter((id) => id !== r.id);
                            setSelectedRoles(updated);
                            if (role === r.id) {
                              setRole(updated[0]);
                            }
                          }
                        }
                      }}
                      className="rounded accent-[#3B443B] focus:ring-[#4ADE80]"
                    />
                    <span>{lang === 'ar' ? r.ar : r.en}</span>
                  </label>
                );
              })}
            </div>

            <div className="flex items-center gap-3 pt-2 border-t border-slate-200">
              <label className="text-xs font-bold text-slate-700 whitespace-nowrap">
                {lang === 'ar' ? 'الدور الأساسي عند الدخول:' : 'Primary Login Role:'}
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-900"
              >
                {ALL_ROLES.filter((r) => selectedRoles.includes(r.id)).map((r) => (
                  <option key={r.id} value={r.id}>
                    {lang === 'ar' ? r.ar : r.en}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1.5">
              القسم
            </label>
            <input
              type="text"
              name="employee-department"
              autoComplete="off"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              placeholder="إدارة السلامة والصحة المهنية"
            />
          </div>

          <div className="sm:col-span-2 p-4 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8] space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-extrabold text-[#3B443B] mb-1">
                  الوردية الأساسية
                </label>
                <select
                  value={assignedShift}
                  onChange={(e) => {
                    const nextShift = e.target.value as ShiftType;
                    const win = getStandardShiftWindow(nextShift);
                    setAssignedShift(nextShift);
                    setShiftFrom(win.from);
                    setShiftTo(win.to);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-bold text-[#3B443B]"
                >
                  <option value="morning">الوردية الصباحية (08:00 - 17:00)</option>
                  <option value="evening">الوردية المسائية (15:00 - 00:00)</option>
                  <option value="night">الوردية الليلية (23:00 - 08:00)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-extrabold text-[#3B443B] mb-1">
                  بداية الدوام (من)
                </label>
                <select
                  dir="ltr"
                  value={shiftFrom}
                  onChange={(e) => setShiftFrom(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-mono-tabular font-bold text-[#3B443B]"
                >
                  {WHOLE_HOUR_OPTIONS.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-extrabold text-[#3B443B] mb-1">
                  نهاية الدوام (إلى)
                </label>
                <select
                  dir="ltr"
                  value={shiftTo}
                  onChange={(e) => setShiftTo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-mono-tabular font-bold text-[#3B443B]"
                >
                  {WHOLE_HOUR_OPTIONS.map((h) => (
                    <option key={h} value={h}>
                      {h}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-extrabold text-[#3B443B]">
                  يومي الراحة الأسبوعية (الحد الأقصى يومان)
                </span>
                <span className="font-mono-tabular font-bold text-[#4B5563]">
                  {weeklyRestDays.length} / 2
                </span>
              </div>
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                {WEEKDAY_OPTIONS.map((day) => {
                  const selected = weeklyRestDays.includes(day.key);
                  return (
                    <button
                      key={day.key}
                      type="button"
                      onClick={() =>
                        setWeeklyRestDays((prev) =>
                          prev.includes(day.key)
                            ? prev.filter((d) => d !== day.key)
                            : prev.length < 2
                              ? [...prev, day.key]
                              : prev
                        )
                      }
                      className={`py-2 px-2 rounded-lg border text-xs font-extrabold transition cursor-pointer ${
                        selected
                          ? 'bg-[#4ADE80] text-[#3B443B] border-[#3B443B]'
                          : 'bg-white text-[#3B443B] border-[#D8DFD8] hover:border-[#3B443B]/45'
                      }`}
                    >
                      {day.ar}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => {
              setShowCreateForm(false);
              setFormError(null);
            }}
            className="px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-sm cursor-pointer"
          >
            {lang === 'ar' ? 'إلغاء' : 'Cancel'}
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1A241A] font-extrabold text-sm cursor-pointer"
          >
            <UserPlus className="w-4 h-4 text-[#1A241A]" />
            <span>
              {lang === 'ar' ? 'حفظ حساب الموظف' : 'Save Employee Account'}
            </span>
          </button>
        </div>
      </form>
      )}

      <section className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200 space-y-4">
        <h3 className="text-base font-extrabold text-slate-900">
          {lang === 'ar'
            ? `الحسابات المسجلة (${visibleUsers.length})`
            : `Employee Accounts (${visibleUsers.length})`}
        </h3>

        <div className="overflow-x-auto">
          <table className="w-full text-start text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-extrabold text-slate-600">
                <th className="py-3 px-4 text-start">
                  {lang === 'ar' ? 'الاسم (ثنائي اللغة)' : 'Name (Bilingual)'}
                </th>
                <th className="py-3 px-4 text-start">
                  {lang === 'ar' ? 'اسم المستخدم' : 'Username'}
                </th>
                <th className="py-3 px-4 text-start">
                  {lang === 'ar' ? 'الرقم الوظيفي' : 'Employee ID'}
                </th>
                <th className="py-3 px-4 text-start">
                  {lang === 'ar' ? 'البريد الشخصي' : 'Personal Email'}
                </th>
                <th className="py-3 px-4 text-start">
                  {lang === 'ar' ? 'كلمة المرور / الاستعادة' : 'Password / Recovery'}
                </th>
                <th className="py-3 px-4 text-start">
                  {lang === 'ar' ? 'الدور' : 'Role'}
                </th>
                <th className="py-3 px-4 text-start">
                  الوردية ويومي الراحة
                </th>
                <th className="py-3 px-4 text-start">
                  القسم
                </th>
                <th className="py-3 px-4 text-start">
                  الإجراءات
                </th>
              </tr>
            </thead>
            <tbody>
              {visibleUsers.map((u) => {
                const isCore = isProtectedSystemAccount(u);
                const isSelf = u.id === currentUser.id;
                const bilingual = splitBilingualParts(u);

                return (
                  <tr
                    key={u.id}
                    className="border-b border-slate-100 hover:bg-slate-50/80"
                  >
                    <td className="py-3.5 px-4">
                      {bilingual.ar && bilingual.en ? (
                        <div className="space-y-0.5">
                          <p className="font-bold text-slate-900">{bilingual.ar}</p>
                          <p dir="ltr" className="text-xs font-semibold text-slate-500">
                            {bilingual.en}
                          </p>
                        </div>
                      ) : (
                        <p className="font-bold text-slate-900">{u.name}</p>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        dir="ltr"
                        className="font-mono text-xs font-bold text-slate-800 bg-slate-100/70 px-2 py-0.5 rounded-md"
                      >
                        {u.username || u.loginId}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-mono-tabular font-extrabold text-[#3B443B]">
                      {u.loginId}
                    </td>
                    <td className="py-3.5 px-4">
                      {isSupportAccount(u) ? (
                        <span
                          dir="ltr"
                          className="inline-block text-xs font-mono-tabular font-semibold text-slate-400"
                        >
                          ••••••••@••••.com
                        </span>
                      ) : u.email ? (
                        <span
                          dir="ltr"
                          className="inline-block text-xs font-mono-tabular font-semibold text-slate-700"
                        >
                          {u.email}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openEdit(u)}
                          className="text-[11px] font-bold text-[#3B443B] hover:underline cursor-pointer"
                        >
                          {lang === 'ar' ? '+ إضافة بريد' : '+ Add email'}
                        </button>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          title={
                            lang === 'ar'
                              ? 'تُحفظ بتشفير أحادي الاتجاه ولا يمكن عرضها نصياً'
                              : 'Stored as one-way SHA-256 hash; cannot be revealed in plaintext'
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold"
                        >
                          <Lock className="w-3 h-3" />
                          <span>
                            {lang === 'ar' ? 'محمية ومشفرة' : 'Encrypted'}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => openResetPasswordModal(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EEF2EE] hover:bg-[#E2E8E2] border border-[#D8DFD8] text-[#3B443B] text-[11px] font-extrabold cursor-pointer"
                        >
                          <KeyRound className="w-3 h-3" />
                          <span>
                            {lang === 'ar' ? 'استعادة / تغيير' : 'Reset PIN'}
                          </span>
                        </button>
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex flex-wrap items-center gap-1">
                        {isSupportAccount(u) ? (
                          <span
                            className="px-2.5 py-0.5 rounded text-[11px] font-extrabold bg-[#EEFBF2] text-[#1B241D] border border-[#4ADE80]/80"
                            title={
                              lang === 'ar'
                                ? 'حساب الدعم الفني — صلاحيات إدارة النظام الكاملة'
                                : 'Technical Support — Full System Super-Admin Privileges'
                            }
                          >
                            {SUPPORT_DISPLAY_NAME_FULL}
                          </span>
                        ) : (
                          (u.roles && u.roles.length > 0 ? u.roles : [u.role]).map((r) => (
                            <span
                              key={r}
                              className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                                r === u.role
                                  ? 'bg-[#EEF2EE] text-[#3B443B] border border-[#3B443B]/30'
                                  : 'bg-slate-100 text-slate-700 border border-slate-200'
                              }`}
                              title={r === u.role ? (lang === 'ar' ? 'الدور الأساسي' : 'Primary Role') : undefined}
                            >
                              {getRoleLabel(lang, r)}
                            </span>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      <div className="space-y-1">
                        <p className="font-extrabold text-[#3B443B]">
                          {u.assignedShift
                            ? getShiftLabel('ar', u.assignedShift)
                            : 'الوردية الصباحية'}
                        </p>
                        <p className="text-[11px] font-semibold text-[#4B5563]">
                          {u.weeklyRestDays && u.weeklyRestDays.length > 0
                            ? `راحة: ${u.weeklyRestDays.map(getWeekdayLabelAr).join('، ')}`
                            : 'راحة: غير محددة'}
                        </p>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-500">
                      {(u.department || 'إدارة السلامة والصحة المهنية')
                        .replace(/\s*\|\s*[A-Za-z][^|]*$/g, '')
                        .trim() || 'إدارة السلامة والصحة المهنية'}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(u)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>{lang === 'ar' ? 'تعديل' : 'Edit'}</span>
                        </button>
                        {isCore ? (
                          <span className="text-[11px] text-[#3B443B] bg-[#EEF2EE] border border-[#D8DFD8] px-2.5 py-1 rounded-lg font-extrabold">
                            {lang === 'ar' ? 'أساسي' : 'Core'}
                          </span>
                        ) : isSelf ? (
                          <span className="text-[11px] text-slate-500 font-semibold px-2">
                            {lang === 'ar' ? 'الحساب النشط' : 'Active'}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setDeletingUser(u);
                            }}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{lang === 'ar' ? 'حذف' : 'Delete'}</span>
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
      </section>

      <section className="bg-emerald-50/80 rounded-2xl p-4 sm:p-5 border border-emerald-200 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
        <div className="space-y-1 text-xs text-emerald-950 leading-relaxed">
          <p className="font-extrabold">
            {lang === 'ar'
              ? 'لماذا لا تظهر كلمة المرور وكيف يتم استعادتها للموظف؟'
              : 'Why Passwords Are Hidden & How to Recover Lost Access'}
          </p>
          <p className="text-emerald-900">
            {lang === 'ar'
              ? 'تُحفظ كلمات المرور بتشفير أحادي الاتجاه (SHA-256 مملّح) لحماية الحسابات ومنع كشفها حتى للمسؤولين. إذا نسي الموظف كلمته، اضغط زر "استعادة / تغيير" أمام اسمه في الجدول أعلاه لتوليد رمز مؤقت جديد فوراً ونسخه أو إرساله له عبر البريد، أو يمكنه الدخول بحساب Google المرتبط.'
              : 'Passwords are stored using one-way salted SHA-256 hashing so they can never be exposed in plaintext. If an employee forgets their password, click "Reset PIN" in their row to generate a new temporary PIN immediately and copy or email it to them, or they can sign in via their linked Google account.'}
          </p>
        </div>
      </section>

      <section className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-extrabold text-slate-900">
            {lang === 'ar'
              ? 'النسخ الاحتياطي ونقل البيانات (JSON)'
              : 'Data Backup & Device Transfer (JSON)'}
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            {lang === 'ar'
              ? 'تصدير نسخة احتياطية للتقارير والمهام والحسابات (مع بقاء كلمات المرور مشفرة) أو استعادتها على جهاز آخر.'
              : 'Export a backup of reports, tasks, and accounts (with hashed credentials protected), or restore it onto another device.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {onTriggerCloudSync && (
            <button
              type="button"
              disabled={isSyncingCloud}
              onClick={onTriggerCloudSync}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-extrabold cursor-pointer"
            >
              {isSyncingCloud || cloudSyncStatus === 'syncing' ? (
                <RefreshCw className="w-4 h-4 animate-spin text-emerald-700" />
              ) : (
                <Cloud className="w-4 h-4 text-emerald-700" />
              )}
              <span>
                {isSyncingCloud || cloudSyncStatus === 'syncing'
                  ? lang === 'ar'
                    ? 'جاري المزامنة السحابية...'
                    : 'Syncing...'
                  : lang === 'ar'
                    ? 'مزامنة سحابية فورية'
                    : 'Sync with Cloud'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onExportBackup}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#D8DFD8] bg-white hover:bg-[#F4F6F4] text-[#3B443B] text-xs font-bold cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#3B443B]" />
            <span>
              {lang === 'ar' ? 'تنزيل نسخة احتياطية' : 'Download Backup'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => backupFileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl navy-surface text-white text-xs font-extrabold cursor-pointer"
          >
            <Upload className="w-4 h-4 text-[#4ADE80]" />
            <span>
              {lang === 'ar' ? 'استيراد نسخة احتياطية' : 'Restore Backup'}
            </span>
          </button>

          <input
            ref={backupFileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleBackupUpload}
            className="hidden"
          />
        </div>
      </section>

      {isSupportAccount(currentUser) &&
        dropdownOptionsConfig &&
        onSaveDropdownOptionsConfig && (
          <SupportDropdownOptionsManager
            lang={lang}
            config={dropdownOptionsConfig}
            onSaveConfig={onSaveDropdownOptionsConfig}
          />
        )}

      {onFactoryResetAllData && (
        <section className="bg-rose-50/90 rounded-2xl p-5 sm:p-6 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-base font-extrabold text-rose-950">
                {lang === 'ar'
                  ? 'إعادة ضبط المصنع وتنظيف قاعدة البيانات بالكامل'
                  : 'Factory Reset & Full Cloud/Local Data Wipe'}
              </h3>
              <p className="text-xs text-rose-900 mt-1 leading-relaxed">
                {lang === 'ar'
                  ? 'يحذف كافة التقارير والمهام وسجلات الحضور والتفتيش والحالات الإسعافية وجميع الموظفين من Cloud Firestore وذاكرة المتصفح، ويُبقي فقط على حسابي مدير السلامة (3569) والدعم الفني (0000).'
                  : 'Deletes all reports, tasks, attendance, inspections, emergency cases, and non-core staff from Cloud Firestore and localStorage, keeping only Safety Manager (3569) and Technical Support (0000).'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setFactoryResetError(null);
              setConfirmFactoryReset(true);
            }}
            className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-sm cursor-pointer shrink-0 transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            <span>
              {lang === 'ar'
                ? 'تصفير وتنظيف كافة البيانات السحابية والمحلية'
                : 'Reset & Wipe All Cloud & Local Data'}
            </span>
          </button>
        </section>
      )}

      {/* Edit Employee Modal */}
      {editingUser && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={handleEditSubmit}
            noValidate
            autoComplete="off"
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50 shrink-0">
              <h3 className="text-base font-extrabold text-slate-900">
                {lang === 'ar'
                  ? `تعديل حساب الموظف (${editingUser.loginId})`
                  : `Edit Employee (${editingUser.loginId})`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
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

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-end gap-2">
                  <div className="flex-1">
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      {lang === 'ar' ? 'الاسم الكامل' : 'Full Name'}
                    </label>
                    <input
                      type="text"
                      autoComplete="off"
                      value={editName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditName(val);
                        if (editError) setEditError(null);
                        if (val.trim()) {
                          const res = translatePersonNameSync(val);
                          setEditNameAr(res.nameAr);
                          setEditNameEn(res.nameEn);
                        }
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      {lang === 'ar' ? 'الاسم بالعربية' : 'Arabic Name'}
                    </label>
                    <input
                      type="text"
                      dir="rtl"
                      autoComplete="off"
                      value={editNameAr}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditNameAr(val);
                        if (val.trim()) {
                          const res = translatePersonNameSync(val);
                          setEditNameEn(res.nameEn);
                          setEditName(res.combined);
                        }
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      {lang === 'ar' ? 'الاسم بالإنجليزية' : 'English Name'}
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      autoComplete="off"
                      value={editNameEn}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditNameEn(val);
                        if (editNameAr.trim() && val.trim()) {
                          setEditName(`${editNameAr.trim()} | ${val.trim()}`);
                        }
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {lang === 'ar' ? 'الرقم الوظيفي (ID)' : 'Employee ID'}
                  </label>
                  <input
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    value={editLoginId}
                    onChange={(e) => {
                      setEditLoginId(e.target.value);
                      if (editError) setEditError(null);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono-tabular"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {lang === 'ar' ? 'اسم المستخدم (Username)' : 'Username'}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    autoComplete="off"
                    spellCheck={false}
                    value={editUsername}
                    onChange={(e) => {
                      setEditUsername(e.target.value);
                      if (editError) setEditError(null);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono-tabular"
                  />
                </div>
                <div className="sm:col-span-3 p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-slate-800">
                      {lang === 'ar' ? 'الأدوار والمناصب المعتمدة (تعدد الأدوار)' : 'Assigned Roles & Positions (Multi-Role)'}
                    </label>
                  </div>
                  {isSupportAccount(editingUser) ? (
                    <div className="p-3 rounded-lg bg-[#EEFBF2] border border-[#4ADE80]/80 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[#1B241D]">
                        {SUPPORT_DISPLAY_NAME_FULL}
                      </span>
                      <span className="text-[11px] font-semibold text-[#2D6A42]">
                        {lang === 'ar'
                          ? 'صلاحيات إدارة النظام والتعديل والحذف الكاملة (حساب الدعم الفني المحمي)'
                          : 'Full System Super-Admin & Record Management Privileges (Protected)'}
                      </span>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {ALL_ROLES.map((r) => {
                          const checked = editSelectedRoles.includes(r.id);
                          return (
                            <label
                              key={r.id}
                              className={`flex items-center gap-1.5 p-2 rounded-lg border text-xs font-bold cursor-pointer transition ${
                                checked
                                  ? 'bg-[#EEF2EE] border-[#3B443B] text-[#1A241A]'
                                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    const updated = [...editSelectedRoles, r.id];
                                    setEditSelectedRoles(updated);
                                    if (!editSelectedRoles.includes(editRole)) {
                                      setEditRole(r.id);
                                    }
                                  } else {
                                    if (editSelectedRoles.length > 1) {
                                      const updated = editSelectedRoles.filter((id) => id !== r.id);
                                      setEditSelectedRoles(updated);
                                      if (editRole === r.id) {
                                        setEditRole(updated[0]);
                                      }
                                    }
                                  }
                                }}
                                className="rounded accent-[#3B443B] focus:ring-[#4ADE80]"
                              />
                              <span className="truncate">{lang === 'ar' ? r.ar : r.en}</span>
                            </label>
                          );
                        })}
                      </div>
                      <div className="flex items-center gap-2 pt-2 border-t border-slate-200">
                        <label className="text-xs font-bold text-slate-700 whitespace-nowrap">
                          {lang === 'ar' ? 'الدور الأساسي:' : 'Primary Role:'}
                        </label>
                        <select
                          value={editRole}
                          onChange={(e) => {
                            setEditRole(e.target.value as UserRole);
                            if (editError) setEditError(null);
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                        >
                          {ALL_ROLES.filter((r) => editSelectedRoles.includes(r.id)).map((r) => (
                            <option key={r.id} value={r.id}>
                              {lang === 'ar' ? r.ar : r.en}
                            </option>
                          ))}
                        </select>
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {lang === 'ar'
                    ? 'كلمة المرور / PIN جديدة (اختياري)'
                    : 'New Password / PIN (Optional)'}
                </label>
                <div className="relative">
                  <input
                    type={showEditPin ? 'text' : 'password'}
                    autoComplete="new-password"
                    value={editPin}
                    onChange={(e) => {
                      setEditPin(e.target.value);
                      if (editError) setEditError(null);
                    }}
                    placeholder={
                      lang === 'ar'
                        ? 'اتركه فارغاً للإبقاء على الحالية'
                        : 'Leave blank to keep current'
                    }
                    className="w-full px-3.5 py-2.5 pe-10 rounded-xl border border-slate-300 text-sm font-mono-tabular"
                  />
                  <button
                    type="button"
                    onClick={() => setShowEditPin((prev) => !prev)}
                    aria-label={
                      showEditPin
                        ? lang === 'ar'
                          ? 'إخفاء الرمز'
                          : 'Hide PIN'
                        : lang === 'ar'
                          ? 'إظهار الرمز'
                          : 'Show PIN'
                    }
                    className="absolute inset-y-0 end-2 flex items-center px-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showEditPin ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {lang === 'ar' ? 'البريد الإلكتروني الشخصي' : 'Personal Email'}
                </label>
                <input
                  type="email"
                  dir="ltr"
                  name="edit-employee-personal-email"
                  autoComplete="off"
                  value={editEmail}
                  onChange={(e) => {
                    setEditEmail(e.target.value);
                    if (editError) setEditError(null);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono-tabular"
                  placeholder="name@gmail.com"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  القسم
                </label>
                <input
                  type="text"
                  autoComplete="off"
                  value={editDept}
                  onChange={(e) => setEditDept(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="p-4 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8] space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-xs font-extrabold text-[#3B443B] mb-1">
                      الوردية الأساسية
                    </label>
                    <select
                      value={editAssignedShift}
                      onChange={(e) => {
                        const nextShift = e.target.value as ShiftType;
                        const win = getStandardShiftWindow(nextShift);
                        setEditAssignedShift(nextShift);
                        setEditShiftFrom(win.from);
                        setEditShiftTo(win.to);
                      }}
                      className="w-full px-2.5 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-bold text-[#3B443B]"
                    >
                      <option value="morning">الصباحية (08:00 - 17:00)</option>
                      <option value="evening">المسائية (15:00 - 00:00)</option>
                      <option value="night">الليلية (23:00 - 08:00)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-[#3B443B] mb-1">
                      من الساعة
                    </label>
                    <select
                      dir="ltr"
                      value={editShiftFrom}
                      onChange={(e) => setEditShiftFrom(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-mono-tabular font-bold text-[#3B443B]"
                    >
                      {WHOLE_HOUR_OPTIONS.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-extrabold text-[#3B443B] mb-1">
                      إلى الساعة
                    </label>
                    <select
                      dir="ltr"
                      value={editShiftTo}
                      onChange={(e) => setEditShiftTo(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-xl border border-[#D8DFD8] bg-white text-xs font-mono-tabular font-bold text-[#3B443B]"
                    >
                      {WHOLE_HOUR_OPTIONS.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-extrabold text-[#3B443B]">
                      يومي الراحة الأسبوعية
                    </span>
                    <span className="font-mono-tabular font-bold text-[#4B5563]">
                      {editWeeklyRestDays.length} / 2
                    </span>
                  </div>
                  <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                    {WEEKDAY_OPTIONS.map((day) => {
                      const selected = editWeeklyRestDays.includes(day.key);
                      return (
                        <button
                          key={day.key}
                          type="button"
                          onClick={() =>
                            setEditWeeklyRestDays((prev) =>
                              prev.includes(day.key)
                                ? prev.filter((d) => d !== day.key)
                                : prev.length < 2
                                  ? [...prev, day.key]
                                  : prev
                            )
                          }
                          className={`py-2 px-1.5 rounded-lg border text-[11px] font-extrabold transition cursor-pointer ${
                            selected
                              ? 'bg-[#4ADE80] text-[#3B443B] border-[#3B443B]'
                              : 'bg-white text-[#3B443B] border-[#D8DFD8] hover:border-[#3B443B]/45'
                          }`}
                        >
                          {day.ar}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setEditingUser(null)}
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

      {/* Password Recovery / Reset PIN Modal */}
      {resetUser && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl navy-surface flex items-center justify-center">
                  <KeyRound className="w-4 h-4 text-[#4ADE80]" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    {lang === 'ar'
                      ? 'استعادة / إعادة تعيين كلمة المرور'
                      : 'Recover / Reset Employee PIN'}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    {resetUser.name} · {resetUser.loginId}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setResetUser(null)}
                aria-label="Close modal"
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {completedResetPin ? (
              <div className="p-6 space-y-4">
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2.5">
                  <div className="flex items-center gap-2 text-emerald-900 font-extrabold text-sm">
                    <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>
                      {lang === 'ar'
                        ? 'تم تعيين كلمة المرور المؤقتة بنجاح'
                        : 'Temporary Password Saved'}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-white border border-emerald-200 space-y-1 text-xs">
                    <p className="text-slate-600">
                      {lang === 'ar' ? 'الرقم الوظيفي:' : 'Login ID:'}{' '}
                      <strong className="font-mono-tabular text-slate-900">
                        {resetUser.loginId}
                      </strong>
                    </p>
                    <p className="text-slate-600">
                      {lang === 'ar'
                        ? 'كلمة المرور المؤقتة الجديدة:'
                        : 'New Temporary PIN:'}{' '}
                      <strong className="font-mono-tabular text-base text-[#3B443B]">
                        {completedResetPin}
                      </strong>
                    </p>
                  </div>
                  <p className="text-[11px] text-emerald-800 leading-relaxed">
                    {lang === 'ar'
                      ? 'انسخ هذا الرمز أو أرسله للموظف الآن، حيث سيُحفظ مشفراً ولن يظهر مجدداً بعد إغلاق هذه النافذة.'
                      : 'Copy or email this PIN to the employee now. It is stored encrypted and will not be displayed again once closed.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={handleCopyCredentials}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 cursor-pointer"
                  >
                    {copiedReset ? (
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedReset
                        ? lang === 'ar'
                          ? 'تم النسخ'
                          : 'Copied'
                        : lang === 'ar'
                          ? 'نسخ بيانات الدخول'
                          : 'Copy Credentials'}
                    </span>
                  </button>

                  {resetUser.email && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = resetUser;
                        const pinValue = completedResetPin;
                        setResetUser(null);
                        onSendRecoveryEmail(target, pinValue);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl gold-action text-slate-950 text-xs font-extrabold cursor-pointer"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'ar'
                          ? 'إرسال للموظف عبر Gmail'
                          : 'Email PIN via Gmail'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setResetUser(null)}
                    className="px-4 py-2 rounded-xl navy-surface text-white text-xs font-extrabold cursor-pointer"
                  >
                    {lang === 'ar' ? 'تم' : 'Done'}
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleResetPasswordSubmit}
                noValidate
                autoComplete="off"
                className="p-6 space-y-4"
              >
                <p className="text-xs text-slate-600 leading-relaxed">
                  {lang === 'ar'
                    ? 'في حال فقدان الموظف لكلمة المرور، يمكنك توليد رمز مؤقت جديد أو كتابة رمز من اختيارك ثم تسليمه للموظف لاستعادة الدخول فوراً.'
                    : 'If an employee loses their password, generate a random temporary PIN or enter a custom PIN to restore their access immediately.'}
                </p>

                {resetError && (
                  <p className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
                    {resetError}
                  </p>
                )}

                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="block text-xs font-bold text-slate-700">
                      {lang === 'ar'
                        ? 'كلمة المرور / الرمز المؤقت الجديد *'
                        : 'New Temporary Password / PIN *'}
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setResetPinInput(generateTemporaryPin());
                        if (resetError) setResetError(null);
                      }}
                      className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#3B443B] hover:underline cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>
                        {lang === 'ar'
                          ? 'توليد رمز عشوائي'
                          : 'Generate Random PIN'}
                      </span>
                    </button>
                  </div>

                  <div className="relative">
                    <input
                      type={showResetPin ? 'text' : 'password'}
                      dir="ltr"
                      autoComplete="new-password"
                      value={resetPinInput}
                      onChange={(e) => {
                        setResetPinInput(e.target.value);
                        if (resetError) setResetError(null);
                      }}
                      className="w-full px-3.5 py-2.5 pe-10 rounded-xl border border-slate-300 text-sm font-mono-tabular font-bold"
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetPin((prev) => !prev)}
                      aria-label="Toggle PIN visibility"
                      className="absolute inset-y-0 end-2 flex items-center px-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {showResetPin ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex justify-end gap-2.5 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setResetUser(null)}
                    className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl navy-surface text-white text-xs font-extrabold cursor-pointer"
                  >
                    {lang === 'ar'
                      ? 'اعتماد الرمز المؤقت'
                      : 'Save Temporary PIN'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Instant Credentials Confirmation Card Modal */}
      {credentialsCard && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl navy-surface flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5 text-[#4ADE80]" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    {lang === 'ar'
                      ? 'بطاقة اعتماد بيانات الدخول'
                      : 'Account Credentials Card'}
                  </h3>
                  <p className="text-[11px] text-slate-500 font-semibold">
                    {credentialsCard.isNew
                      ? lang === 'ar'
                        ? 'تم إنشاء الحساب بنجاح — انسخ البيانات لتسليمها للموظف'
                        : 'Account created — copy credentials to deliver to employee'
                      : lang === 'ar'
                        ? 'تم تحديث كلمة المرور — انسخ البيانات لتسليمها للموظف'
                        : 'Credentials updated — copy to deliver to employee'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCredentialsCard(null)}
                aria-label="Close credentials card"
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <span className="text-xs text-slate-500 font-bold">
                    {lang === 'ar' ? 'اسم الموظف' : 'Employee Name'}
                  </span>
                  <span className="text-sm font-extrabold text-slate-900">
                    {credentialsCard.name}
                  </span>
                </div>

                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <span className="text-xs text-slate-500 font-bold">
                    {lang === 'ar' ? 'الدور الوظيفي' : 'Role'}
                  </span>
                  <div className="text-end">
                    <span className="text-xs font-bold text-slate-800">
                      {isSupportAccount({
                        id: credentialsCard.loginId,
                        loginId: credentialsCard.loginId,
                        username: credentialsCard.username,
                      })
                        ? SUPPORT_DISPLAY_NAME_FULL
                        : getRoleLabel(lang, credentialsCard.role)}
                    </span>
                    {!isSupportAccount({
                      id: credentialsCard.loginId,
                      loginId: credentialsCard.loginId,
                      username: credentialsCard.username,
                    }) &&
                      credentialsCard.roles &&
                      credentialsCard.roles.length > 1 && (
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          {lang === 'ar' ? 'الأدوار الإضافية: ' : 'Additional: '}
                          {credentialsCard.roles
                            .filter((r) => r !== credentialsCard.role)
                            .map((r) => getRoleLabel(lang, r))
                            .join(', ')}
                        </p>
                      )}
                  </div>
                </div>

                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <span className="text-xs text-slate-500 font-bold">
                    {lang === 'ar' ? 'الرقم الوظيفي (ID)' : 'Employee ID'}
                  </span>
                  <span className="text-sm font-mono-tabular font-extrabold text-[#3B443B]">
                    {credentialsCard.loginId}
                  </span>
                </div>

                <div className="flex items-center justify-between pb-2 border-b border-slate-200">
                  <span className="text-xs text-slate-500 font-bold">
                    {lang === 'ar' ? 'اسم المستخدم (Username)' : 'Username'}
                  </span>
                  <span dir="ltr" className="text-sm font-mono font-bold text-slate-900 bg-white px-2.5 py-0.5 rounded border border-slate-300">
                    {credentialsCard.username}
                  </span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-xs text-slate-500 font-bold">
                    {lang === 'ar' ? 'كلمة المرور / الرمز' : 'Password / PIN'}
                  </span>
                  <div className="flex items-center gap-2">
                    <span
                      dir="ltr"
                      className="font-mono text-base font-black text-[#3B443B] bg-[#EEF2EE] px-3 py-1 rounded-lg border border-[#D8DFD8] tracking-wider"
                    >
                      {showCardPin ? credentialsCard.pin : '••••••••'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowCardPin((prev) => !prev)}
                      aria-label="Toggle password visibility"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 cursor-pointer"
                    >
                      {showCardPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {credentialsCard.email && (
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                    <span className="text-xs text-slate-500 font-bold">
                      {lang === 'ar' ? 'البريد المرتبط' : 'Linked Email'}
                    </span>
                    <span dir="ltr" className="text-xs font-mono text-slate-700">
                      {credentialsCard.email}
                    </span>
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8] text-xs text-[#3B443B] flex items-start gap-2.5">
                <Lock className="w-4 h-4 text-[#3B443B] shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  {lang === 'ar'
                    ? 'تنبيه أمني: تُحفظ كلمة المرور في قاعدة البيانات باستخدام تشفير أحادي الاتجاه SHA-256 لحماية خصوصية الحساب. لن تظهر كلمة المرور مرة أخرى كنص صريح بعد إغلاق هذه النافذة.'
                    : 'Security Notice: Password is saved in database using one-way SHA-256 hash. It will not be shown in plaintext again once closed.'}
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => handleCopyFullCard(credentialsCard)}
                  className="w-full sm:flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl navy-surface text-white text-xs font-extrabold cursor-pointer"
                >
                  {copiedCard ? (
                    <Check className="w-4 h-4 text-[#4ADE80]" />
                  ) : (
                    <Copy className="w-4 h-4 text-[#4ADE80]" />
                  )}
                  <span>
                    {copiedCard
                      ? lang === 'ar'
                        ? 'تم نسخ بيانات الاعتماد!'
                        : 'Credentials Copied!'
                      : lang === 'ar'
                        ? 'نسخ كامل بيانات الدخول'
                        : 'Copy Full Credentials'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleWhatsAppCardShare(credentialsCard)}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-extrabold cursor-pointer whitespace-nowrap"
                >
                  <Share2 className="w-4 h-4 text-emerald-700" />
                  <span>{lang === 'ar' ? 'مشاركة عبر WhatsApp' : 'Share WhatsApp'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCredentialsCard(null)}
                  className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  {lang === 'ar' ? 'إغلاق' : 'Close'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {deletingUser && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h3 className="text-base font-extrabold text-slate-900">
                {lang === 'ar' ? 'حذف حساب موظف نهائياً' : 'Permanently Delete Account'}
              </h3>
            </div>
            <div className="p-6 space-y-3">
              <p className="text-sm text-slate-700">
                {lang === 'ar'
                  ? `هل تريد حذف حساب (${deletingUser.name} — ${deletingUser.loginId}) نهائياً من قاعدة البيانات السحابية؟`
                  : `Permanently delete (${deletingUser.name} — ${deletingUser.loginId}) from Cloud Firestore?`}
              </p>
              {deleteError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800 break-words">
                  {lang === 'ar' ? `فشل الحذف: ${deleteError}` : `Delete failed: ${deleteError}`}
                </div>
              )}
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-3">
              <button
                type="button"
                disabled={isDeletingUser}
                onClick={() => {
                  setDeleteError(null);
                  setDeletingUser(null);
                }}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-50"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={isDeletingUser}
                onClick={async () => {
                  if (isDeletingUser) return;
                  setIsDeletingUser(true);
                  setDeleteError(null);
                  try {
                    const err = await onDeleteUser(deletingUser.id);
                    if (err) {
                      setDeleteError(err);
                    } else {
                      setDeletingUser(null);
                    }
                  } catch (e) {
                    setDeleteError(
                      e instanceof Error ? e.message : String(e)
                    );
                  } finally {
                    setIsDeletingUser(false);
                  }
                }}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
              >
                {isDeletingUser && (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>
                  {isDeletingUser
                    ? lang === 'ar'
                      ? 'جاري الحذف من السحابة...'
                      : 'Deleting from Cloud...'
                    : lang === 'ar'
                      ? 'تأكيد الحذف النهائي'
                      : 'Confirm Permanent Delete'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmFactoryReset && onFactoryResetAllData && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-rose-200 shadow-2xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-rose-200 bg-rose-50 flex items-center gap-2.5">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
              <h3 className="text-base font-extrabold text-rose-950">
                {lang === 'ar'
                  ? 'تأكيد تصفير وتنظيف كافة البيانات'
                  : 'Confirm Full Factory Reset'}
              </h3>
            </div>
            <div className="p-6 space-y-3">
              <p className="text-sm font-bold text-slate-900 leading-relaxed">
                {lang === 'ar'
                  ? 'هل أنت متأكد من تصفير وتنظيف كافة البيانات السحابية والمحلية؟ لا يمكن التراجع عن هذا الإجراء.'
                  : 'Are you sure you want to permanently wipe all Cloud Firestore and local data? This action cannot be undone.'}
              </p>
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1.5 leading-relaxed">
                <p>
                  {lang === 'ar'
                    ? '• سيتم حذف جميع المستندات من: التقارير، المهام، الحضور والورديات، جولات التفتيش، الحالات الإسعافية، الإشعارات، وحالة النظام (system/app_state).'
                    : '• All documents will be deleted from: reports, tasks, attendance, inspections, medical/emergency cases, notifications, and system/app_state.'}
                </p>
                <p>
                  {lang === 'ar'
                    ? '• سيتم حذف جميع حسابات الموظفين الأخرى والإبقاء فقط على حسابي مدير السلامة (3569) والدعم الفني (0000).'
                    : '• All non-core employee accounts will be deleted, keeping ONLY Safety Manager (3569) and Technical Support (0000).'}
                </p>
                <p>
                  {lang === 'ar'
                    ? '• سيتم مسح ذاكرة المتصفح (localStorage) وإعادة تحميل التطبيق نظيفاً من الصفر.'
                    : '• Browser localStorage will be cleared and the app will reload completely clean.'}
                </p>
              </div>
              {factoryResetError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800 break-words">
                  {lang === 'ar'
                    ? `فشل التصفير: ${factoryResetError}`
                    : `Reset failed: ${factoryResetError}`}
                </div>
              )}
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-3">
              <button
                type="button"
                disabled={isFactoryResetting}
                onClick={() => {
                  setFactoryResetError(null);
                  setConfirmFactoryReset(false);
                }}
                className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-50"
              >
                {lang === 'ar' ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={isFactoryResetting}
                onClick={async () => {
                  if (isFactoryResetting) return;
                  setIsFactoryResetting(true);
                  setFactoryResetError(null);
                  try {
                    const err = await onFactoryResetAllData();
                    if (err) {
                      setFactoryResetError(err);
                      setIsFactoryResetting(false);
                    }
                  } catch (e) {
                    setFactoryResetError(
                      e instanceof Error ? e.message : String(e)
                    );
                    setIsFactoryResetting(false);
                  }
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
              >
                {isFactoryResetting && (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>
                  {isFactoryResetting
                    ? lang === 'ar'
                      ? 'جاري التصفير والتنظيف...'
                      : 'Wiping Cloud & Local Data...'
                    : lang === 'ar'
                      ? 'نعم، تصفير وتنظيف الكل الآن'
                      : 'Yes, Wipe All Data Now'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
