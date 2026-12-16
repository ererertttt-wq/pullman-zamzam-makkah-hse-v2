import {
  BadgeCheck,
  CheckSquare,
  Clock,
  History,
  Loader2,
  ShieldCheck,
  Square,
  Stamp,
  X,
} from 'lucide-react';
import type { Language, ReportUpdateLogEntry } from '../types';

export function formatRecordCountAr(count: number): string {
  if (count === 1) return 'سجل واحد (1)';
  if (count === 2) return 'سجلين (2)';
  if (count >= 3 && count <= 10) return `${count} سجلات`;
  return `${count} سجلاً`;
}

/**
 * Green official badge displayed ONLY when a record has received final Safety Manager approval.
 */
export function ManagerSealedBadge({
  lang,
  compact = false,
}: {
  lang: Language;
  compact?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 text-emerald-800 font-extrabold whitespace-nowrap ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      }`}
    >
      <BadgeCheck className={compact ? 'w-3 h-3 shrink-0 text-emerald-600' : 'w-3.5 h-3.5 shrink-0 text-emerald-600'} />
      <span>{lang === 'ar' ? 'مختوم من المدير' : 'Manager Stamped'}</span>
    </span>
  );
}

/**
 * Clean row-level selection checkbox — rendered EXCLUSIVELY for Safety Manager on unapproved records.
 */
export function ManagerRowCheckbox({
  checked,
  onToggle,
  ariaLabel,
}: {
  checked: boolean;
  onToggle: () => void;
  ariaLabel?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={ariaLabel || 'تحديد السجل للاعتماد'}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className={`w-5 h-5 rounded-md border-2 flex items-center justify-center transition cursor-pointer shrink-0 ${
        checked
          ? 'bg-[#3B443B] border-[#3B443B] text-[#4ADE80]'
          : 'bg-white border-slate-300 text-transparent hover:border-[#3B443B]'
      }`}
    >
      {checked ? (
        <CheckSquare className="w-4 h-4" />
      ) : (
        <Square className="w-3.5 h-3.5 text-slate-300" />
      )}
    </button>
  );
}

/**
 * Master selection bar rendered EXCLUSIVELY for Safety Manager at the top of a list/table.
 */
export function ManagerBatchSelectionHeader({
  canBatchApprove,
  selectableCount,
  selectedCount,
  allSelected,
  onToggleSelectAll,
  onClearSelection,
  lang,
}: {
  canBatchApprove: boolean;
  selectableCount: number;
  selectedCount: number;
  allSelected: boolean;
  onToggleSelectAll: () => void;
  onClearSelection: () => void;
  lang: Language;
}) {
  if (!canBatchApprove || selectableCount === 0) return null;
  const isAr = lang === 'ar';

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-[#3B443B]/20 bg-[#F4F6F4] no-print">
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onToggleSelectAll}
          className="inline-flex items-center gap-2 text-xs font-extrabold text-[#3B443B] hover:text-[#1E251E] cursor-pointer"
        >
          <span
            className={`w-4 h-4 rounded border-2 flex items-center justify-center transition ${
              allSelected
                ? 'bg-[#3B443B] border-[#3B443B] text-[#4ADE80]'
                : 'bg-white border-slate-400'
            }`}
          >
            {allSelected && <CheckSquare className="w-3.5 h-3.5" />}
          </span>
          <span>
            {isAr
              ? `تحديد الكل (${selectableCount})`
              : `Select All (${selectableCount})`}
          </span>
        </button>

        {selectedCount > 0 && (
          <button
            type="button"
            onClick={onClearSelection}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <X className="w-3 h-3" />
            <span>{isAr ? 'إلغاء التحديد' : 'Clear Selection'}</span>
          </button>
        )}
      </div>

      <span className="text-[11px] font-semibold text-slate-500">
        {isAr
          ? 'صلاحية حصرية لمدير السلامة — الاعتماد والختم الجماعي للسجلات غير المعتمدة'
          : 'Safety Manager Exclusive — Batch Final Approval'}
      </span>
    </div>
  );
}

/**
 * Floating/sticky action bar displayed ONLY when Safety Manager has selected 1+ records.
 */
export function ManagerBatchActionBar({
  canBatchApprove,
  selectedCount,
  isSubmitting,
  onOpenConfirm,
  onClearSelection,
  lang,
}: {
  canBatchApprove: boolean;
  selectedCount: number;
  isSubmitting: boolean;
  onOpenConfirm: () => void;
  onClearSelection: () => void;
  lang: Language;
}) {
  if (!canBatchApprove || selectedCount === 0) return null;
  const isAr = lang === 'ar';

  return (
    <div className="sticky top-2 z-20 flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border-2 border-[#4ADE80] bg-[#3B443B] text-white shadow-md no-print">
      <div className="flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-[#4ADE80]/20 border border-[#4ADE80]/50 flex items-center justify-center shrink-0">
          <Stamp className="w-4 h-4 text-[#4ADE80]" />
        </div>
        <div>
          <p className="text-xs sm:text-sm font-extrabold text-white">
            {isAr
              ? `تم تحديد ${selectedCount} سجلات`
              : `${selectedCount} records selected`}
          </p>
          <p className="text-[11px] text-[#DCE5DD]">
            {isAr
              ? 'جاهز للاعتماد النهائي وختم محمد العصيمي — مدير السلامة بتوقيت الرياض'
              : 'Ready for final approval & official stamp'}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={isSubmitting}
          onClick={onClearSelection}
          className="px-3 py-2 rounded-lg border border-white/25 bg-white/10 text-xs font-bold text-white hover:bg-white/20 transition cursor-pointer disabled:opacity-50"
        >
          {isAr ? 'إلغاء التحديد' : 'Cancel'}
        </button>
        <button
          type="button"
          disabled={isSubmitting}
          onClick={onOpenConfirm}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#4ADE80] hover:bg-[#3FCF74] text-[#1A241A] text-xs font-extrabold transition cursor-pointer disabled:opacity-60 shadow-xs"
        >
          {isSubmitting ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <ShieldCheck className="w-4 h-4" />
          )}
          <span>
            {isAr
              ? `اعتماد وختم المحدد (${selectedCount})`
              : `Approve & Stamp Selected (${selectedCount})`}
          </span>
        </button>
      </div>
    </div>
  );
}

/**
 * Confirmation modal before committing batch final approval via Firestore `writeBatch`.
 */
export function ManagerBatchConfirmModal({
  open,
  selectedCount,
  isSubmitting,
  onCancel,
  onConfirm,
  lang,
}: {
  open: boolean;
  selectedCount: number;
  isSubmitting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  lang: Language;
}) {
  if (!open || selectedCount === 0) return null;
  const isAr = lang === 'ar';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 no-print"
      dir={isAr ? 'rtl' : 'ltr'}
      onClick={() => {
        if (!isSubmitting) onCancel();
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#3B443B] px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-white">
            <div className="w-9 h-9 rounded-xl bg-[#4ADE80]/20 border border-[#4ADE80]/50 flex items-center justify-center shrink-0">
              <Stamp className="w-5 h-5 text-[#4ADE80]" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold">
                {isAr
                  ? 'تأكيد الاعتماد والختم النهائي الجماعي'
                  : 'Confirm Batch Final Approval'}
              </h3>
              <p className="text-[11px] text-[#DCE5DD]">
                {isAr ? 'محمد العصيمي — مدير السلامة' : 'Safety Manager Official Seal'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm font-bold text-slate-900 leading-relaxed">
            {isAr
              ? `هل أنت متأكد من اعتماد وختم عدد (${selectedCount}) سجلات محددة نهائياً؟`
              : `Are you sure you want to finally approve and stamp (${selectedCount}) selected records?`}
          </p>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900 space-y-1">
            <p className="font-extrabold">
              {isAr ? 'سيتم تنفيذ الإجراءات التالية بشكل فوري:' : 'This will atomically:'}
            </p>
            <ul className="list-disc list-inside space-y-0.5 text-[11px] font-semibold">
              <li>
                {isAr
                  ? 'تحديث حالة السجلات المحددة إلى (معتمد نهائياً من مدير السلامة).'
                  : 'Set status to Finally Approved by Safety Manager.'}
              </li>
              <li>
                {isAr
                  ? 'إرفاق شارة (مختوم من المدير) والختم الرسمي (محمد العصيمي — مدير السلامة) بتوقيت الرياض.'
                  : 'Attach official Safety Manager stamp with Riyadh timestamp.'}
              </li>
              <li>
                {isAr
                  ? 'قفل السجلات وتوثيق الاعتماد داخل سجل التحديثات.'
                  : 'Lock records and log the action in update history.'}
              </li>
            </ul>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onCancel}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onConfirm}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2F362F] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
            >
              {isSubmitting ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#4ADE80]" />
              ) : (
                <BadgeCheck className="w-4 h-4 text-[#4ADE80]" />
              )}
              <span>
                {isSubmitting
                  ? isAr
                    ? 'جاري الاعتماد والختم...'
                    : 'Approving...'
                  : isAr
                    ? `تأكيد اعتماد وختم (${selectedCount})`
                    : `Confirm & Stamp (${selectedCount})`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Clean audit trail section displaying `سجل التحديثات` for reports and inspections.
 */
export function ReportUpdateHistorySection({
  entries,
  lang,
}: {
  entries?: ReportUpdateLogEntry[];
  lang: Language;
}) {
  if (!Array.isArray(entries) || entries.length === 0) return null;
  const isAr = lang === 'ar';

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
      <div className="flex items-center gap-2 text-xs font-extrabold text-[#3B443B]">
        <History className="w-4 h-4 text-[#3B443B]" />
        <span>{isAr ? 'سجل التحديثات والاعتمادات' : 'Update & Approval History'}</span>
      </div>
      <div className="space-y-2">
        {entries.map((item) => (
          <div
            key={item.id}
            className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"
          >
            <div className="space-y-0.5">
              <p className="font-extrabold text-slate-900">{item.action}</p>
              <p className="text-[11px] font-semibold text-slate-600">
                {item.actorName} — {item.actorRoleAr}
              </p>
              {item.note && (
                <p className="text-[11px] text-slate-500">{item.note}</p>
              )}
            </div>
            <span
              dir="ltr"
              className="inline-flex items-center gap-1 text-[11px] font-mono-tabular font-bold text-slate-500"
            >
              <Clock className="w-3 h-3 text-slate-400" />
              <span>{item.riyadhTimestamp}</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
