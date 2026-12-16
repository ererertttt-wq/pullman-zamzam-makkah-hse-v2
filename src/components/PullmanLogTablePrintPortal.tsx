import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { PullmanLogo } from './PullmanLogo';
import { getMakkahDateParts } from '../utils/makkahTime';

export interface PrintLogKpiStat {
  label: string;
  value: string | number;
  tone?: 'default' | 'green' | 'amber' | 'red';
}

export interface PrintLogColumn {
  key: string;
  label: string;
  align?: 'start' | 'center';
  mono?: boolean;
}

export interface PrintLogRow {
  id: string;
  cells: Record<string, string>;
}

interface PullmanLogTablePrintPortalProps {
  open: boolean;
  onClose: () => void;
  titleAr: string;
  subtitleAr?: string;
  preparedByName?: string;
  stats?: PrintLogKpiStat[];
  columns: PrintLogColumn[];
  rows: PrintLogRow[];
}

/**
 * Renders an official Pullman Zamzam Makkah A4 structured log table into
 * `document.body` exclusively during `window.print()`, isolated from single-record
 * print sheets inside `#root` via `body.printing-log-table`.
 */
export function PullmanLogTablePrintPortal({
  open,
  onClose,
  titleAr,
  subtitleAr,
  preparedByName,
  stats = [],
  columns,
  rows,
}: PullmanLogTablePrintPortalProps) {
  useEffect(() => {
    if (!open) return;

    document.body.classList.add('printing-log-table');

    const cleanup = () => {
      document.body.classList.remove('printing-log-table');
      onClose();
    };

    const handleAfterPrint = () => {
      cleanup();
    };

    window.addEventListener('afterprint', handleAfterPrint);
    const printTimer = window.setTimeout(() => {
      window.print();
    }, 120);

    // Fallback cleanup in case afterprint does not fire in an embedded iframe
    const fallbackTimer = window.setTimeout(() => {
      cleanup();
    }, 60000);

    return () => {
      window.clearTimeout(printTimer);
      window.clearTimeout(fallbackTimer);
      window.removeEventListener('afterprint', handleAfterPrint);
      document.body.classList.remove('printing-log-table');
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const parts = getMakkahDateParts();
  const printedAt = `${parts.isoDate} · ${parts.hhmm}`;

  return createPortal(
    <div
      dir="rtl"
      className="print-only-sheet hidden bg-white text-[#1F261F] text-xs"
    >
      {/* Official Pullman Olive-Charcoal Header */}
      <div className="bg-[#3B443B] text-white rounded-xl px-5 py-4 flex items-center justify-between gap-4 border border-[#2E362E]">
        <div className="space-y-1">
          <p className="text-[11px] font-extrabold text-[#4ADE80]">
            إدارة السلامة والصحة المهنية (HSE) · فندق بولمان زمزم مكة
          </p>
          <h1 className="text-lg font-extrabold text-white">{titleAr}</h1>
          {subtitleAr && (
            <p className="text-[11px] font-semibold text-[#DCE5DD]">
              {subtitleAr}
            </p>
          )}
        </div>
        <div className="shrink-0">
          <PullmanLogo variant="light" size="sm" />
        </div>
      </div>

      {/* Metadata Strip */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#F4F6F4] border border-[#D5DDD6] text-[11px]">
        <div>
          <span className="font-bold text-[#5A655A]">تاريخ وتوقيت الطباعة: </span>
          <span className="font-extrabold text-[#1F261F] font-mono-tabular">
            {printedAt}
          </span>
        </div>
        <div>
          <span className="font-bold text-[#5A655A]">عدد السجلات: </span>
          <span className="font-extrabold text-[#3B443B] font-mono-tabular">
            {rows.length}
          </span>
        </div>
        {preparedByName && (
          <div>
            <span className="font-bold text-[#5A655A]">المُصدر: </span>
            <span className="font-extrabold text-[#1F261F]">
              {preparedByName}
            </span>
          </div>
        )}
      </div>

      {/* Summary KPI Cards */}
      {stats.length > 0 && (
        <div className="mt-3 grid grid-cols-4 gap-2 print-avoid-break">
          {stats.map((st, idx) => {
            const valueColor =
              st.tone === 'green'
                ? 'text-[#166534]'
                : st.tone === 'amber'
                  ? 'text-amber-700'
                  : st.tone === 'red'
                    ? 'text-rose-700'
                    : 'text-[#3B443B]';
            return (
              <div
                key={idx}
                className="rounded-lg border border-[#D5DDD6] bg-white px-3 py-2"
              >
                <p className="text-[10px] font-bold text-[#5A655A]">
                  {st.label}
                </p>
                <p
                  className={`text-base font-extrabold font-mono-tabular mt-0.5 ${valueColor}`}
                >
                  {st.value}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* Structured Data Table */}
      <div className="mt-3 rounded-xl border border-[#D5DDD6] overflow-hidden">
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr className="bg-[#3B443B] text-white">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`px-2.5 py-2 font-extrabold border-b border-[#2E362E] ${
                    col.align === 'center' ? 'text-center' : 'text-start'
                  }`}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4EAE5]">
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-3 py-5 text-center text-[#5A655A] font-semibold"
                >
                  لا توجد سجلات مطابقة.
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => (
                <tr
                  key={row.id}
                  className={`print-avoid-break ${
                    idx % 2 === 1 ? 'bg-[#F8FAF8]' : 'bg-white'
                  }`}
                >
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-2.5 py-2 align-top leading-snug text-[#1F261F] ${
                        col.align === 'center' ? 'text-center' : 'text-start'
                      } ${col.mono ? 'font-mono-tabular font-bold' : 'font-semibold'}`}
                    >
                      {row.cells[col.key] || '—'}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Footer Strip */}
      <div className="mt-4 bg-[#3B443B] text-white rounded-lg px-4 py-2 flex items-center justify-between text-[10px]">
        <span className="font-bold text-[#DCE5DD]">
          فندق بولمان زمزم مكة — نظام إدارة السلامة والصحة المهنية (HSE)
        </span>
        <span className="font-extrabold text-[#4ADE80]">
          مستند رسمي صادر إلكترونياً
        </span>
      </div>
    </div>,
    document.body
  );
}
