import { Check, MapPin, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { HOTEL_AREAS } from '../constants';
import type { HotelAreaOption, Language } from '../types';

interface HotelAreasManagerModalProps {
  open: boolean;
  lang: Language;
  areas: HotelAreaOption[];
  onClose: () => void;
  onSave: (nextAreas: HotelAreaOption[]) => Promise<void> | void;
}

export function HotelAreasManagerModal({
  open,
  lang,
  areas,
  onClose,
  onSave,
}: HotelAreasManagerModalProps) {
  const [draftAreas, setDraftAreas] = useState<HotelAreaOption[]>(areas);
  const [newAr, setNewAr] = useState('');
  const [newEn, setNewEn] = useState('');
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editAr, setEditAr] = useState('');
  const [editEn, setEditEn] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (open) {
      setDraftAreas(areas.length > 0 ? areas.map((a) => ({ ...a })) : [...HOTEL_AREAS]);
      setNewAr('');
      setNewEn('');
      setEditingIndex(null);
      setErrorMsg('');
    }
  }, [open, areas]);

  if (!open) return null;

  const buildAreaOption = (arRaw: string, enRaw: string): HotelAreaOption => {
    const ar = arRaw.trim();
    const en = enRaw.trim() || ar;
    const value = en && en !== ar ? `${ar} | ${en}` : ar;
    return { value, ar, en };
  };

  const handleAdd = () => {
    const cleanAr = newAr.trim();
    if (!cleanAr) {
      setErrorMsg(
        lang === 'ar'
          ? 'يرجى كتابة اسم المنطقة بالعربية أولاً.'
          : 'Please enter the area name first.'
      );
      return;
    }
    const candidate = buildAreaOption(cleanAr, newEn);
    const exists = draftAreas.some(
      (a) =>
        a.ar.trim().toLowerCase() === candidate.ar.toLowerCase() ||
        a.value.trim().toLowerCase() === candidate.value.toLowerCase()
    );
    if (exists) {
      setErrorMsg(
        lang === 'ar'
          ? 'هذه المنطقة موجودة بالفعل في القائمة.'
          : 'This area already exists in the list.'
      );
      return;
    }
    setDraftAreas((prev) => [...prev, candidate]);
    setNewAr('');
    setNewEn('');
    setErrorMsg('');
  };

  const handleStartEdit = (idx: number) => {
    const item = draftAreas[idx];
    if (!item) return;
    setEditingIndex(idx);
    setEditAr(item.ar);
    setEditEn(item.en);
    setErrorMsg('');
  };

  const handleApplyEdit = (idx: number) => {
    const cleanAr = editAr.trim();
    if (!cleanAr) {
      setErrorMsg(
        lang === 'ar'
          ? 'اسم المنطقة لا يمكن أن يكون فارغاً.'
          : 'Area name cannot be empty.'
      );
      return;
    }
    const updated = buildAreaOption(cleanAr, editEn);
    setDraftAreas((prev) => prev.map((item, i) => (i === idx ? updated : item)));
    setEditingIndex(null);
    setErrorMsg('');
  };

  const handleDelete = (idx: number) => {
    if (draftAreas.length <= 1) {
      setErrorMsg(
        lang === 'ar'
          ? 'يجب بقاء منطقة واحدة على الأقل في القائمة.'
          : 'At least one area must remain in the list.'
      );
      return;
    }
    setDraftAreas((prev) => prev.filter((_, i) => i !== idx));
    if (editingIndex === idx) setEditingIndex(null);
    setErrorMsg('');
  };

  const handleRestoreDefaults = () => {
    setDraftAreas(HOTEL_AREAS.map((a) => ({ ...a })));
    setEditingIndex(null);
    setErrorMsg('');
  };

  const handleSaveChanges = async () => {
    if (draftAreas.length === 0) return;
    setSaving(true);
    setErrorMsg('');
    try {
      await onSave(draftAreas);
      onClose();
    } catch {
      setErrorMsg(
        lang === 'ar'
          ? 'تعذر حفظ القائمة في السحابة، يرجى المحاولة مجدداً.'
          : 'Could not save areas to cloud. Please retry.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="navy-surface text-white px-5 py-4 border-b-4 border-[#4ADE80] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
              <MapPin className="w-5 h-5 text-[#4ADE80]" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                {lang === 'ar'
                  ? 'إدارة قائمة المناطق السريعة (اسم المنطقة)'
                  : 'Manage Quick-Select Locations / Areas'}
              </h3>
              <p className="text-[11px] text-emerald-200/90 mt-0.5 truncate">
                {lang === 'ar'
                  ? 'صلاحية حصرية للدعم الفني (0000) — تتحدث فورياً لدى جميع الموظفين عبر السحابة'
                  : 'Technical Support (0000) exclusive — syncs live to all staff via Firestore'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800">
              {errorMsg}
            </div>
          )}

          {/* Add New Location Row */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2.5">
            <div className="text-xs font-extrabold text-slate-800">
              {lang === 'ar' ? 'إضافة منطقة / موقع جديد:' : 'Add New Location / Area:'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={newAr}
                onChange={(e) => setNewAr(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAdd();
                  }
                }}
                placeholder={
                  lang === 'ar'
                    ? 'اسم المنطقة بالعربية (مثال: مصلى الدور P11)'
                    : 'Arabic location name'
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#2D3A33]"
              />
              <input
                type="text"
                value={newEn}
                onChange={(e) => setNewEn(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAdd();
                  }
                }}
                placeholder={
                  lang === 'ar'
                    ? 'الاسم بالإنجليزية (اختياري)'
                    : 'English location name (optional)'
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#2D3A33]"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleAdd}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2D3A33] text-white text-xs font-bold hover:bg-[#1f2924]"
              >
                <Plus className="w-3.5 h-3.5 text-[#4ADE80]" />
                {lang === 'ar' ? 'إضافة للقائمة' : 'Add to List'}
              </button>
              <button
                type="button"
                onClick={handleRestoreDefaults}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold hover:bg-slate-100"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {lang === 'ar' ? 'استعادة الافتراضي' : 'Restore Defaults'}
              </button>
            </div>
          </div>

          {/* Current Areas List */}
          <div className="space-y-2">
            <div className="text-xs font-extrabold text-slate-600">
              {lang === 'ar'
                ? `المناطق الحالية (${draftAreas.length})`
                : `Current Locations (${draftAreas.length})`}
            </div>
            {draftAreas.map((area, idx) => {
              const isEditing = editingIndex === idx;
              return (
                <div
                  key={`${area.value}-${idx}`}
                  className="p-3 rounded-xl border border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                >
                  {isEditing ? (
                    <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={editAr}
                        onChange={(e) => setEditAr(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold"
                        placeholder="الاسم بالعربية"
                      />
                      <input
                        type="text"
                        value={editEn}
                        onChange={(e) => setEditEn(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                        placeholder="English Name"
                      />
                    </div>
                  ) : (
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-slate-900 truncate">
                        {area.ar}
                      </div>
                      {area.en && area.en !== area.ar && (
                        <div className="text-[11px] text-slate-500 truncate">
                          {area.en}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-center gap-1.5 shrink-0">
                    {isEditing ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleApplyEdit(idx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
                        >
                          <Check className="w-3.5 h-3.5" />
                          {lang === 'ar' ? 'تطبيق' : 'Apply'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingIndex(null)}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-50"
                        >
                          {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => handleStartEdit(idx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          {lang === 'ar' ? 'تعديل' : 'Edit'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(idx)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-700 bg-rose-50 text-xs font-bold hover:bg-rose-100"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {lang === 'ar' ? 'حذف' : 'Delete'}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-bold hover:bg-slate-100"
          >
            {lang === 'ar' ? 'إغلاق' : 'Close'}
          </button>
          <button
            type="button"
            onClick={handleSaveChanges}
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#2D3A33] text-white text-xs font-extrabold hover:bg-[#1f2924] disabled:opacity-60"
          >
            <Check className="w-4 h-4 text-[#4ADE80]" />
            {saving
              ? lang === 'ar'
                ? 'جاري الحفظ والمزامنة...'
                : 'Saving & Syncing...'
              : lang === 'ar'
                ? 'حفظ ومزامنة للجميع'
                : 'Save & Sync to All Users'}
          </button>
        </div>
      </div>
    </div>
  );
}
