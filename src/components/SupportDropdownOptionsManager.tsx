import {
  ArrowDown,
  ArrowUp,
  Building2,
  CheckCircle2,
  HeartPulse,
  ListChecks,
  MapPin,
  Plus,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  CustomMedicalCaseCondition,
  DropdownOptionsConfig,
  Language,
} from '../types';
import {
  getDefaultDropdownOptionsConfig,
  sanitizeDropdownOptionsConfig,
} from '../utils/dropdownOptionsConfig';

interface SupportDropdownOptionsManagerProps {
  lang: Language;
  config: DropdownOptionsConfig;
  onSaveConfig: (
    nextConfig: DropdownOptionsConfig
  ) => Promise<string | null> | string | null;
}

type ManagerTab = 'medical' | 'facilities' | 'departments';

function moveItem<T>(arr: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (target < 0 || target >= arr.length) return arr;
  const copy = [...arr];
  const [moved] = copy.splice(index, 1);
  copy.splice(target, 0, moved);
  return copy;
}

export function SupportDropdownOptionsManager({
  config,
  onSaveConfig,
}: SupportDropdownOptionsManagerProps) {
  const [activeTab, setActiveTab] = useState<ManagerTab>('medical');
  const [draft, setDraft] = useState<DropdownOptionsConfig>(() =>
    sanitizeDropdownOptionsConfig(config)
  );
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(
    () =>
      sanitizeDropdownOptionsConfig(config).medicalCaseTypesConfig
        .categories[0]?.id || 'cat-internal-vitals'
  );
  const [newOptionLabel, setNewOptionLabel] = useState('');
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!hasUnsavedChanges) {
      const sanitized = sanitizeDropdownOptionsConfig(config);
      setDraft(sanitized);
      setSelectedCategoryId((prev) =>
        sanitized.medicalCaseTypesConfig.categories.some((c) => c.id === prev)
          ? prev
          : sanitized.medicalCaseTypesConfig.categories[0]?.id ||
            'cat-internal-vitals'
      );
    }
  }, [config, hasUnsavedChanges]);

  const categories = draft.medicalCaseTypesConfig.categories;
  const activeCategory =
    categories.find((c) => c.id === selectedCategoryId) || categories[0];

  const markDirty = (updater: (prev: DropdownOptionsConfig) => DropdownOptionsConfig) => {
    setDraft((prev) => updater(prev));
    setHasUnsavedChanges(true);
    setStatusMessage(null);
  };

  // --- Medical Sub-types Handlers ---
  const handleAddMedicalCondition = () => {
    const clean = newOptionLabel.trim();
    if (!clean || !activeCategory) return;
    const exists = activeCategory.conditions.some(
      (c) => c.labelAr.trim() === clean
    );
    if (exists) {
      setStatusMessage({
        type: 'error',
        text: 'هذا الخيار موجود مسبقاً في هذا التصنيف.',
      });
      return;
    }
    const newCond: CustomMedicalCaseCondition = {
      id: `cond-custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      labelAr: clean,
      legacyKey: 'general_fatigue',
    };
    markDirty((prev) => ({
      ...prev,
      medicalCaseTypesConfig: {
        ...prev.medicalCaseTypesConfig,
        categories: prev.medicalCaseTypesConfig.categories.map((cat) =>
          cat.id === activeCategory.id
            ? { ...cat, conditions: [...cat.conditions, newCond] }
            : cat
        ),
      },
    }));
    setNewOptionLabel('');
  };

  const handleEditMedicalCondition = (condId: string, nextLabel: string) => {
    if (!activeCategory) return;
    markDirty((prev) => ({
      ...prev,
      medicalCaseTypesConfig: {
        ...prev.medicalCaseTypesConfig,
        categories: prev.medicalCaseTypesConfig.categories.map((cat) =>
          cat.id === activeCategory.id
            ? {
                ...cat,
                conditions: cat.conditions.map((c) =>
                  c.id === condId ? { ...c, labelAr: nextLabel } : c
                ),
              }
            : cat
        ),
      },
    }));
  };

  const handleMoveMedicalCondition = (index: number, direction: -1 | 1) => {
    if (!activeCategory) return;
    markDirty((prev) => ({
      ...prev,
      medicalCaseTypesConfig: {
        ...prev.medicalCaseTypesConfig,
        categories: prev.medicalCaseTypesConfig.categories.map((cat) =>
          cat.id === activeCategory.id
            ? { ...cat, conditions: moveItem(cat.conditions, index, direction) }
            : cat
        ),
      },
    }));
  };

  const handleDeleteMedicalCondition = (condId: string) => {
    if (!activeCategory) return;
    if (activeCategory.conditions.length <= 1) {
      setStatusMessage({
        type: 'error',
        text: 'يجب الإبقاء على خيار واحد على الأقل داخل كل تصنيف.',
      });
      return;
    }
    markDirty((prev) => ({
      ...prev,
      medicalCaseTypesConfig: {
        ...prev.medicalCaseTypesConfig,
        categories: prev.medicalCaseTypesConfig.categories.map((cat) =>
          cat.id === activeCategory.id
            ? {
                ...cat,
                conditions: cat.conditions.filter((c) => c.id !== condId),
              }
            : cat
        ),
      },
    }));
  };

  // --- Facility Locations & Responsible Departments Handlers ---
  const activeStringList =
    activeTab === 'facilities'
      ? draft.facilityAreaTypes
      : draft.responsibleDepartments;

  const updateStringList = (updater: (list: string[]) => string[]) => {
    markDirty((prev) =>
      activeTab === 'facilities'
        ? { ...prev, facilityAreaTypes: updater(prev.facilityAreaTypes) }
        : {
            ...prev,
            responsibleDepartments: updater(prev.responsibleDepartments),
          }
    );
  };

  const handleAddStringOption = () => {
    const clean = newOptionLabel.trim();
    if (!clean) return;
    if (activeStringList.some((item) => item.trim() === clean)) {
      setStatusMessage({
        type: 'error',
        text: 'هذا الخيار موجود مسبقاً في القائمة.',
      });
      return;
    }
    updateStringList((list) => [...list, clean]);
    setNewOptionLabel('');
  };

  const handleEditStringOption = (index: number, nextValue: string) => {
    updateStringList((list) =>
      list.map((item, idx) => (idx === index ? nextValue : item))
    );
  };

  const handleMoveStringOption = (index: number, direction: -1 | 1) => {
    updateStringList((list) => moveItem(list, index, direction));
  };

  const handleDeleteStringOption = (index: number) => {
    if (activeStringList.length <= 1) {
      setStatusMessage({
        type: 'error',
        text: 'يجب الإبقاء على خيار واحد على الأقل في القائمة.',
      });
      return;
    }
    updateStringList((list) => list.filter((_, idx) => idx !== index));
  };

  const handleResetDefaults = () => {
    const defaults = getDefaultDropdownOptionsConfig();
    setDraft(defaults);
    setSelectedCategoryId(
      defaults.medicalCaseTypesConfig.categories[0]?.id || 'cat-internal-vitals'
    );
    setHasUnsavedChanges(true);
    setStatusMessage({
      type: 'success',
      text: 'تمت استعادة الخيارات الافتراضية في المسودة — اضغط «حفظ التعديلات» لاعتمادها سحابياً.',
    });
  };

  const handleSave = async () => {
    if (isSaving) return;
    const sanitized = sanitizeDropdownOptionsConfig(draft);
    setIsSaving(true);
    setStatusMessage(null);
    try {
      const err = await onSaveConfig(sanitized);
      if (err) {
        setStatusMessage({ type: 'error', text: err });
      } else {
        setDraft(sanitized);
        setHasUnsavedChanges(false);
        setStatusMessage({
          type: 'success',
          text: 'تم حفظ تعديلات القوائم المنسدلة بنجاح في قاعدة البيانات السحابية (كتابة واحدة).',
        });
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <section
      dir="rtl"
      className="bg-[#FFFFFF] rounded-2xl p-5 sm:p-6 border border-[#D8DFD8] shadow-xs space-y-5"
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#E6ECE7]">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#3B443B] text-[#4ADE80] flex items-center justify-center shrink-0">
            <ListChecks className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-extrabold text-[#3B443B]">
                إدارة خيارات القوائم المنسدلة
              </h3>
              <span className="px-2 py-0.5 rounded-md bg-[#3B443B] text-[#4ADE80] text-[11px] font-extrabold">
                صلاحية الدعم الفني (0000) فقط
              </span>
              {hasUnsavedChanges && (
                <span className="px-2 py-0.5 rounded-md bg-amber-100 border border-amber-300 text-amber-900 text-[11px] font-extrabold">
                  تعديلات غير محفوظة
                </span>
              )}
            </div>
            <p className="text-xs text-[#5A665C] mt-1 leading-relaxed">
              إضافة أو تعديل أو إعادة ترتيب خيارات الحالات الإسعافية ومواقع ومرافق تقارير التحقيق والأقسام المسؤولة. لا يتم أي حفظ تلقائي — تُحفظ التعديلات بعملية كتابة واحدة فقط عند الضغط على «حفظ التعديلات».
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] hover:bg-[#E6ECE7] text-[#3B443B] text-xs font-extrabold cursor-pointer transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>استعادة الافتراضي</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={isSaving || !hasUnsavedChanges}
            className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-extrabold shadow-xs transition ${
              hasUnsavedChanges && !isSaving
                ? 'bg-[#3B443B] hover:bg-[#2F372F] text-white cursor-pointer'
                : 'bg-[#E6ECE7] text-[#7A877C] cursor-not-allowed'
            }`}
          >
            <Save className="w-4 h-4 text-[#4ADE80]" />
            <span>{isSaving ? 'جاري الحفظ...' : 'حفظ التعديلات'}</span>
          </button>
        </div>
      </div>

      {/* Status feedback */}
      {statusMessage && (
        <div
          className={`px-4 py-3 rounded-xl border text-xs font-extrabold flex items-center gap-2 ${
            statusMessage.type === 'success'
              ? 'bg-[#EEFBF2] border-[#4ADE80]/70 text-[#1F4D2F]'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMessage.text}</span>
        </div>
      )}

      {/* 3 Management Tabs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => {
            setActiveTab('medical');
            setNewOptionLabel('');
            setStatusMessage(null);
          }}
          className={`flex items-center justify-center gap-2 px-4 py-3 rounded-xl border text-xs font-extrabold cursor-pointer transition ${
            activeTab === 'medical'
              ? 'bg-[#3B443B] text-white border-[#4ADE80] shadow-xs'
              : 'bg-[#F4F6F4] text-[#3B443B] border-[#D8DFD8] hover:bg-[#E6ECE7]'
          }`}
        >
          <HeartPulse
            className={`w-4 h-4 ${
              activeTab === 'medical' ? 'text-[#4ADE80]' : 'text-[#3B443B]'
            }`}
          />
          <span>الحالات الإسعافية والطبية</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('facilities');
            setNewOptionLabel('');
            setStatusMessage(null);
          }}
          className={`flex items-center justify-center gap-2 px-4 py-3 rounded-xl border text-xs font-extrabold cursor-pointer transition ${
            activeTab === 'facilities'
              ? 'bg-[#3B443B] text-white border-[#4ADE80] shadow-xs'
              : 'bg-[#F4F6F4] text-[#3B443B] border-[#D8DFD8] hover:bg-[#E6ECE7]'
          }`}
        >
          <MapPin
            className={`w-4 h-4 ${
              activeTab === 'facilities' ? 'text-[#4ADE80]' : 'text-[#3B443B]'
            }`}
          />
          <span>نوع الموقع / المرفق (INV-)</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('departments');
            setNewOptionLabel('');
            setStatusMessage(null);
          }}
          className={`flex items-center justify-center gap-2 px-4 py-3 rounded-xl border text-xs font-extrabold cursor-pointer transition ${
            activeTab === 'departments'
              ? 'bg-[#3B443B] text-white border-[#4ADE80] shadow-xs'
              : 'bg-[#F4F6F4] text-[#3B443B] border-[#D8DFD8] hover:bg-[#E6ECE7]'
          }`}
        >
          <Building2
            className={`w-4 h-4 ${
              activeTab === 'departments' ? 'text-[#4ADE80]' : 'text-[#3B443B]'
            }`}
          />
          <span>الأقسام المسؤولة عن المنطقة (INV-)</span>
        </button>
      </div>

      {/* Tab Content: Medical Sub-Types */}
      {activeTab === 'medical' && activeCategory && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {categories.map((cat) => {
              const selected = cat.id === activeCategory.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setSelectedCategoryId(cat.id);
                    setNewOptionLabel('');
                    setStatusMessage(null);
                  }}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-extrabold cursor-pointer transition ${
                    selected
                      ? 'bg-[#3B443B] text-[#4ADE80] border-[#3B443B]'
                      : 'bg-[#F4F6F4] text-[#3B443B] border-[#D8DFD8] hover:border-[#3B443B]'
                  }`}
                >
                  {cat.labelAr} ({cat.conditions.length})
                </button>
              );
            })}
          </div>

          {/* Add new condition row */}
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={newOptionLabel}
              onChange={(e) => setNewOptionLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddMedicalCondition();
                }
              }}
              placeholder={`إضافة نوع حالة جديد ضمن «${activeCategory.labelAr}»...`}
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-xs sm:text-sm font-bold text-[#3B443B] focus:outline-none focus:border-[#3B443B]"
            />
            <button
              type="button"
              onClick={handleAddMedicalCondition}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-white text-xs font-extrabold cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4 text-[#4ADE80]" />
              <span>إضافة خيار</span>
            </button>
          </div>

          {/* Editable / Reorderable list */}
          <div className="space-y-2 max-h-96 overflow-y-auto pe-1">
            {activeCategory.conditions.map((cond, idx) => (
              <div
                key={cond.id}
                className="flex items-center gap-2 p-2.5 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8]"
              >
                <span className="w-7 h-7 rounded-lg bg-white border border-[#D8DFD8] text-[11px] font-black text-[#3B443B] flex items-center justify-center shrink-0">
                  {idx + 1}
                </span>
                <input
                  type="text"
                  value={cond.labelAr}
                  onChange={(e) =>
                    handleEditMedicalCondition(cond.id, e.target.value)
                  }
                  className="flex-1 px-3 py-2 rounded-lg border border-[#D8DFD8] bg-white text-xs font-bold text-[#3B443B] focus:outline-none focus:border-[#3B443B]"
                />
                <button
                  type="button"
                  onClick={() => handleMoveMedicalCondition(idx, -1)}
                  disabled={idx === 0}
                  title="تحريك لأعلى"
                  className="p-2 rounded-lg border border-[#D8DFD8] bg-white hover:bg-[#E6ECE7] text-[#3B443B] disabled:opacity-40 cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleMoveMedicalCondition(idx, 1)}
                  disabled={idx === activeCategory.conditions.length - 1}
                  title="تحريك لأسفل"
                  className="p-2 rounded-lg border border-[#D8DFD8] bg-white hover:bg-[#E6ECE7] text-[#3B443B] disabled:opacity-40 cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteMedicalCondition(cond.id)}
                  title="حذف الخيار"
                  className="p-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab Content: Facility Locations or Responsible Departments */}
      {(activeTab === 'facilities' || activeTab === 'departments') && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={newOptionLabel}
              onChange={(e) => setNewOptionLabel(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddStringOption();
                }
              }}
              placeholder={
                activeTab === 'facilities'
                  ? 'إضافة نوع موقع أو مرفق جديد...'
                  : 'إضافة قسم مسؤول جديد...'
              }
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-[#D8DFD8] bg-white text-xs sm:text-sm font-bold text-[#3B443B] focus:outline-none focus:border-[#3B443B]"
            />
            <button
              type="button"
              onClick={handleAddStringOption}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#3B443B] hover:bg-[#2F372F] text-white text-xs font-extrabold cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4 text-[#4ADE80]" />
              <span>إضافة خيار</span>
            </button>
          </div>

          <div className="space-y-2 max-h-96 overflow-y-auto pe-1">
            {activeStringList.map((item, idx) => (
              <div
                key={`${activeTab}-${idx}`}
                className="flex items-center gap-2 p-2.5 rounded-xl bg-[#F4F6F4] border border-[#D8DFD8]"
              >
                <span className="w-7 h-7 rounded-lg bg-white border border-[#D8DFD8] text-[11px] font-black text-[#3B443B] flex items-center justify-center shrink-0">
                  {idx + 1}
                </span>
                <input
                  type="text"
                  value={item}
                  onChange={(e) => handleEditStringOption(idx, e.target.value)}
                  className="flex-1 px-3 py-2 rounded-lg border border-[#D8DFD8] bg-white text-xs font-bold text-[#3B443B] focus:outline-none focus:border-[#3B443B]"
                />
                <button
                  type="button"
                  onClick={() => handleMoveStringOption(idx, -1)}
                  disabled={idx === 0}
                  title="تحريك لأعلى"
                  className="p-2 rounded-lg border border-[#D8DFD8] bg-white hover:bg-[#E6ECE7] text-[#3B443B] disabled:opacity-40 cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleMoveStringOption(idx, 1)}
                  disabled={idx === activeStringList.length - 1}
                  title="تحريك لأسفل"
                  className="p-2 rounded-lg border border-[#D8DFD8] bg-white hover:bg-[#E6ECE7] text-[#3B443B] disabled:opacity-40 cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteStringOption(idx)}
                  title="حذف الخيار"
                  className="p-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
