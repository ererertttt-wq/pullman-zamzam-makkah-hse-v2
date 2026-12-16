import React from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import type { Language } from '../types';

export interface SuperAdminRecordActionsProps {
  canManage?: boolean;
  lang: Language;
  onEdit?: () => void;
  onDelete?: () => void;
  compact?: boolean;
  className?: string;
}

/**
 * Global Super-Admin inline action pair ("تعديل" & red "حذف").
 * Strictly rendered ONLY when `canManage === true` (Technical Support `0000` & Safety Manager `3569`).
 */
export const SuperAdminRecordActions: React.FC<SuperAdminRecordActionsProps> = ({
  canManage,
  lang,
  onEdit,
  onDelete,
  compact = false,
  className = '',
}) => {
  if (!canManage || (!onEdit && !onDelete)) return null;

  const isAr = lang === 'ar';
  const btnPadding = compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3 py-1.5 text-xs';

  return (
    <div
      className={`inline-flex items-center gap-1.5 shrink-0 ${className}`}
      onClick={(e) => e.stopPropagation()}
    >
      {onEdit && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEdit();
          }}
          title={isAr ? 'تعديل السجل مباشرة' : 'Edit record'}
          className={`inline-flex items-center gap-1.5 rounded-lg bg-[#3B443B] text-white hover:bg-[#2E362E] border border-[#4ADE80]/40 font-bold shadow-xs transition cursor-pointer ${btnPadding}`}
        >
          <Pencil className="w-3.5 h-3.5 text-[#4ADE80]" />
          <span>{isAr ? 'تعديل' : 'Edit'}</span>
        </button>
      )}
      {onDelete && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          title={isAr ? 'حذف السجل نهائياً من قاعدة البيانات' : 'Delete record permanently'}
          className={`inline-flex items-center gap-1.5 rounded-lg bg-rose-600 text-white hover:bg-rose-700 border border-rose-700 font-bold shadow-xs transition cursor-pointer ${btnPadding}`}
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>{isAr ? 'حذف' : 'Delete'}</span>
        </button>
      )}
    </div>
  );
};
