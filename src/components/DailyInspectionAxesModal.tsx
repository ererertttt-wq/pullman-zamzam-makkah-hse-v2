import {
  ArrowDown,
  ArrowUp,
  Building,
  DoorClosed,
  FileText,
  Lightbulb,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Signpost,
  Trash2,
  Warehouse,
  Wrench,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { DEFAULT_DAILY_INSPECTION_AXES } from '../constants';
import type {
  DailyAxisIconKey,
  DailyInspectionAxis,
  Language,
} from '../types';

interface DailyInspectionAxesModalProps {
  open: boolean;
  lang: Language;
  axes: DailyInspectionAxis[];
  saving?: boolean;
  onSave: (nextAxes: DailyInspectionAxis[]) => Promise<void> | void;
  onClose: () => void;
}

const ICON_OPTIONS: Array<{
  key: DailyAxisIconKey;
  ar: string;
  en: string;
  icon: typeof Warehouse;
}> = [
  { key: 'warehouse', ar: 'مستودعات', en: 'Warehouse', icon: Warehouse },
  { key: 'building', ar: 'مبنى / طوابق', en: 'Building', icon: Building },
  { key: 'file', ar: 'مكاتب', en: 'Offices', icon: FileText },
  { key: 'door', ar: 'أبواب طوارئ', en: 'Exit Door', icon: DoorClosed },
  { key: 'lightbulb', ar: 'إضاءة', en: 'Lighting', icon: Lightbulb },
  { key: 'signpost', ar: 'لوحات إرشادية', en: 'Signage', icon: Signpost },
  { key: 'shield', ar: 'سلامة عامة', en: 'Safety', icon: ShieldCheck },
  { key: 'wrench', ar: 'صيانة ومعدات', en: 'MEP / Tech', icon: Wrench },
];

export function getDailyAxisIcon(iconKey?: DailyAxisIconKey) {
  const found = ICON_OPTIONS.find((o) => o.key === iconKey);
  return found ? found.icon : ShieldCheck;
}

export function DailyInspectionAxesModal({
  open,
  lang,
  axes,
  saving = false,
  onSave,
  onClose,
}: DailyInspectionAxesModalProps) {
  const isAr = lang === 'ar';
  const [draft, setDraft] = useState<DailyInspectionAxis[]>([]);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editTitleAr, setEditTitleAr] = useState('');
  const [editTitleEn, setEditTitleEn] = useState('');
  const [editDescAr, setEditDescAr] = useState('');
  const [editDescEn, setEditDescEn] = useState('');
  const [editIconKey, setEditIconKey] = useState<DailyAxisIconKey>('shield');

  const [newTitleAr, setNewTitleAr] = useState('');
  const [newTitleEn, setNewTitleEn] = useState('');
  const [newDescAr, setNewDescAr] = useState('');
  const [newDescEn, setNewDescEn] = useState('');
  const [newIconKey, setNewIconKey] = useState<DailyAxisIconKey>('shield');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      const sorted = (
        axes.length > 0 ? axes : DEFAULT_DAILY_INSPECTION_AXES
      ).map((item, idx) => ({ ...item, order: idx }));
      setDraft(sorted);
      setEditingIdx(null);
      setNewTitleAr('');
      setNewTitleEn('');
      setNewDescAr('');
      setNewDescEn('');
      setNewIconKey('shield');
      setErrorMsg(null);
    }
  }, [open, axes]);

  if (!open) return null;

  const handleAddAxis = () => {
    setErrorMsg(null);
    const titleAr = newTitleAr.trim();
    const titleEn = newTitleEn.trim() || titleAr;
    const descAr = newDescAr.trim();
    const descEn = newDescEn.trim() || descAr;
    if (!titleAr) {
      setErrorMsg(
        isAr
          ? 'يرجى إدخال عنوان المحور باللغة العربية.'
          : 'Please enter the Arabic title for the new axis.'
      );
      return;
    }
    const key = `axis_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    setDraft((prev) => [
      ...prev,
      {
        key,
        titleAr,
        titleEn,
        descAr,
        descEn,
        iconKey: newIconKey,
        order: prev.length,
      },
    ]);
    setNewTitleAr('');
    setNewTitleEn('');
    setNewDescAr('');
    setNewDescEn('');
    setNewIconKey('shield');
  };

  const startEdit = (idx: number) => {
    const item = draft[idx];
    if (!item) return;
    setEditingIdx(idx);
    setEditTitleAr(item.titleAr);
    setEditTitleEn(item.titleEn);
    setEditDescAr(item.descAr);
    setEditDescEn(item.descEn);
    setEditIconKey(item.iconKey || 'shield');
    setErrorMsg(null);
  };

  const commitEdit = () => {
    if (editingIdx === null) return;
    const titleAr = editTitleAr.trim();
    const titleEn = editTitleEn.trim() || titleAr;
    if (!titleAr) {
      setErrorMsg(
        isAr
          ? 'عنوان المحور لا يمكن أن يكون فارغاً.'
          : 'Axis title cannot be empty.'
      );
      return;
    }
    setDraft((prev) =>
      prev.map((item, idx) =>
        idx === editingIdx
          ? {
              ...item,
              titleAr,
              titleEn,
              descAr: editDescAr.trim(),
              descEn: editDescEn.trim() || editDescAr.trim(),
              iconKey: editIconKey,
            }
          : item
      )
    );
    setEditingIdx(null);
    setErrorMsg(null);
  };

  const handleMove = (idx: number, direction: -1 | 1) => {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= draft.length) return;
    setDraft((prev) => {
      const next = [...prev];
      const temp = next[idx];
      next[idx] = next[targetIdx];
      next[targetIdx] = temp;
      return next.map((item, i) => ({ ...item, order: i }));
    });
    if (editingIdx === idx) setEditingIdx(targetIdx);
    else if (editingIdx === targetIdx) setEditingIdx(idx);
  };

  const handleDelete = (idx: number) => {
    if (draft.length <= 1) {
      setErrorMsg(
        isAr
          ? 'يجب الإبقاء على محور فحص واحد على الأقل.'
          : 'At least one inspection axis must remain.'
      );
      return;
    }
    setDraft((prev) =>
      prev.filter((_, i) => i !== idx).map((item, i) => ({ ...item, order: i }))
    );
    if (editingIdx === idx) setEditingIdx(null);
    setErrorMsg(null);
  };

  const handleRestoreDefaults = () => {
    setDraft(DEFAULT_DAILY_INSPECTION_AXES.map((a, idx) => ({ ...a, order: idx })));
    setEditingIdx(null);
    setErrorMsg(null);
  };

  const handleSaveAll = async () => {
    if (draft.length === 0) {
      setErrorMsg(
        isAr
          ? 'أضف محور فحص واحداً على الأقل قبل الحفظ.'
          : 'Add at least one axis before saving.'
      );
      return;
    }
    const ordered = draft.map((a, idx) => ({ ...a, order: idx }));
    await onSave(ordered);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      dir={isAr ? 'rtl' : 'ltr'}
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-[#3B443B] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-[#4ADE80]" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                {isAr
                  ? 'إدارة محاور الفحص للتقرير اليومي'
                  : 'Manage Daily Report Inspection Axes'}
              </h3>
              <p className="text-[11px] text-white/75 truncate">
                {isAr
                  ? 'صلاحية المشرفين والإدارة — إضافة، تعديل، إعادة ترتيب، أو حذف محاور الفحص بمزامنة فورية عبر Cloud Firestore'
                  : 'Supervisors & Management — Add, edit, reorder, or delete axes synced live via Cloud Firestore'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="p-1.5 rounded-lg text-white/70 hover:text-white hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold">
              {errorMsg}
            </div>
          )}

          {/* Add New Axis Card */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="text-xs font-extrabold text-slate-800 flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-[#2D6A42]" />
              <span>
                {isAr ? 'إضافة محور فحص جديد' : 'Add New Inspection Axis'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={newTitleAr}
                onChange={(e) => setNewTitleAr(e.target.value)}
                placeholder={
                  isAr
                    ? 'عنوان المحور بالعربية * (مثال: فحص لوحات إنذار الحريق FACP)'
                    : 'Arabic title * (e.g. فحص لوحات إنذار الحريق FACP)'
                }
                className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900"
              />
              <input
                type="text"
                value={newTitleEn}
                onChange={(e) => setNewTitleEn(e.target.value)}
                placeholder={
                  isAr
                    ? 'عنوان المحور بالإنجليزية (اختياري)'
                    : 'English title (optional)'
                }
                className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900"
              />
              <input
                type="text"
                value={newDescAr}
                onChange={(e) => setNewDescAr(e.target.value)}
                placeholder={
                  isAr
                    ? 'وصف نقاط الفحص بالعربية (اختياري)...'
                    : 'Arabic checklist description (optional)...'
                }
                className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-800"
              />
              <input
                type="text"
                value={newDescEn}
                onChange={(e) => setNewDescEn(e.target.value)}
                placeholder={
                  isAr
                    ? 'وصف نقاط الفحص بالإنجليزية (اختياري)...'
                    : 'English checklist description (optional)...'
                }
                className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-800"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-slate-600">
                  {isAr ? 'الأيقونة:' : 'Icon:'}
                </span>
                <select
                  value={newIconKey}
                  onChange={(e) =>
                    setNewIconKey(e.target.value as DailyAxisIconKey)
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800"
                >
                  {ICON_OPTIONS.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {isAr ? opt.ar : opt.en}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={handleAddAxis}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2D6A42] hover:bg-[#245635] text-white text-xs font-extrabold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isAr ? 'إضافة المحور للقائمة' : 'Add Axis'}</span>
              </button>
            </div>
          </div>

          {/* Existing Axes List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-800">
                {isAr
                  ? `محاور الفحص الحالية (${draft.length})`
                  : `Current Inspection Axes (${draft.length})`}
              </span>
              <button
                type="button"
                onClick={handleRestoreDefaults}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>
                  {isAr
                    ? 'استعادة المحاور الثمانية الافتراضية'
                    : 'Restore 8 Default Axes'}
                </span>
              </button>
            </div>

            <div className="space-y-2">
              {draft.map((axis, idx) => {
                const Icon = getDailyAxisIcon(axis.iconKey);
                const isEditing = editingIdx === idx;

                return (
                  <div
                    key={axis.key}
                    className="p-3 rounded-xl border border-slate-200 bg-white space-y-2"
                  >
                    {isEditing ? (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={editTitleAr}
                            onChange={(e) => setEditTitleAr(e.target.value)}
                            placeholder={isAr ? 'العنوان بالعربية' : 'Arabic Title'}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold"
                          />
                          <input
                            type="text"
                            value={editTitleEn}
                            onChange={(e) => setEditTitleEn(e.target.value)}
                            placeholder={isAr ? 'العنوان بالإنجليزية' : 'English Title'}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                          />
                          <input
                            type="text"
                            value={editDescAr}
                            onChange={(e) => setEditDescAr(e.target.value)}
                            placeholder={isAr ? 'الوصف بالعربية' : 'Arabic Description'}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                          />
                          <input
                            type="text"
                            value={editDescEn}
                            onChange={(e) => setEditDescEn(e.target.value)}
                            placeholder={isAr ? 'الوصف بالإنجليزية' : 'English Description'}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <select
                            value={editIconKey}
                            onChange={(e) =>
                              setEditIconKey(e.target.value as DailyAxisIconKey)
                            }
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                          >
                            {ICON_OPTIONS.map((opt) => (
                              <option key={opt.key} value={opt.key}>
                                {isAr ? opt.ar : opt.en}
                              </option>
                            ))}
                          </select>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingIdx(null)}
                              className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 text-xs font-bold cursor-pointer"
                            >
                              {isAr ? 'إلغاء' : 'Cancel'}
                            </button>
                            <button
                              type="button"
                              onClick={commitEdit}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                            >
                              {isAr ? 'تطبيق التعديل' : 'Apply'}
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-700 font-mono-tabular text-[11px] font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                            {idx + 1}
                          </span>
                          <div className="w-7 h-7 rounded-lg bg-[#EEF2EE] text-[#3B443B] flex items-center justify-center shrink-0 mt-0.5">
                            <Icon className="w-3.5 h-3.5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-slate-900">
                              {axis.titleAr}
                              {axis.titleEn && axis.titleEn !== axis.titleAr ? (
                                <span className="text-slate-400 font-normal ms-1.5">
                                  ({axis.titleEn})
                                </span>
                              ) : null}
                            </div>
                            {axis.descAr && (
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                {axis.descAr}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleMove(idx, -1)}
                            disabled={idx === 0}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35 cursor-pointer"
                            title={isAr ? 'تحريك لأعلى' : 'Move Up'}
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMove(idx, 1)}
                            disabled={idx === draft.length - 1}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-35 cursor-pointer"
                            title={isAr ? 'تحريك لأسفل' : 'Move Down'}
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(idx)}
                            className="p-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
                            title={isAr ? 'تعديل' : 'Edit'}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(idx)}
                            className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title={isAr ? 'حذف' : 'Delete'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold cursor-pointer"
          >
            {isAr ? 'إلغاء' : 'Cancel'}
          </button>
          <button
            type="button"
            onClick={() => void handleSaveAll()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl navy-surface text-white text-xs font-extrabold hover:opacity-95 disabled:opacity-60 cursor-pointer"
          >
            <Save className="w-4 h-4 text-[#4ADE80]" />
            <span>
              {saving
                ? isAr
                  ? 'جاري الحفظ والمزامنة...'
                  : 'Saving...'
                : isAr
                  ? 'حفظ ونشر محاور الفحص سحابياً'
                  : 'Save & Sync Inspection Axes'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
