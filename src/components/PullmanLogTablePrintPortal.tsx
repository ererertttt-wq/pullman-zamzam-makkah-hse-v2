import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { PullmanBrandMark } from './PullmanBrand';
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
      {/* 1. Approved Unified Pullman Zamzam Makkah Horizontal Executive Header (#47524A + #15803D) */}
      <div className="bg-[#47524A] text-white rounded-t-xl px-5 py-4 border-b-4 border-[#15803D] flex items-center justify-between gap-4 print-avoid-break [print-color-adjust:exact] [-webkit-print-color-adjust:exact]">
        {/* Right side (RTL start): Department + Report Title + Subtitle */}
        <div className="min-w-0 text-right space-y-1">
          <p className="text-[11px] font-extrabold text-[#BBF7D0]">
            إدارة السلامة والصحة المهنية (HSE)
          </p>
          <h1 className="text-lg font-extrabold text-white leading-snug">
            {titleAr}
          </h1>
          {subtitleAr && (
            <p className="text-[11px] font-semibold text-[#DCE5DD] leading-snug">
              {subtitleAr}
            </p>
          )}
        </div>

        {/* Left side (RTL end): Full pullman | ZAMZAM MAKKAH | زمزم مكة Wordmark + Icon */}
        <div dir="ltr" className="flex flex-col items-start shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="text-[28px] font-normal lowercase tracking-[0.06em] leading-none text-white font-['Plus_Jakarta_Sans','Cairo',sans-serif]">
              pullman
            </span>
            <PullmanBrandMark size={38} color="#4ADE80" />
          </div>
          <div className="mt-1.5 inline-flex items-center gap-1.5 text-[10px] font-bold tracking-[0.1em] text-[#E6EFEA]">
            <span>ZAMZAM MAKKAH</span>
            <span className="text-[#4ADE80] font-normal" aria-hidden="true">
              |
            </span>
            <span dir="rtl" className="tracking-normal">
              زمزم مكة
            </span>
          </div>
        </div>
      </div>

      {/* 2. Clean Metadata Row Right Below Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 rounded-b-xl bg-[#F4F6F4] border-x border-b border-[#D5DDD6] text-[11px] print-avoid-break [print-color-adjust:exact] [-webkit-print-color-adjust:exact]">
        <div>
          <span className="font-bold text-[#47524A]">تاريخ ووقت الطباعة: </span>
          <span
            dir="ltr"
            className="inline-block font-extrabold text-[#1F261F] font-mono-tabular"
          >
            {printedAt}
          </span>
          <span className="text-[10px] font-semibold text-[#5A655A] ms-1">
            (توقيت الرياض)
          </span>
        </div>

        <div>
          <span className="font-bold text-[#47524A]">المصدّر: </span>
          <span className="font-extrabold text-[#1F261F]">
            {preparedByName || 'فريق السلامة'}
          </span>
        </div>

        <div>
          <span className="font-bold text-[#47524A]">عدد السجلات: </span>
          <span
            dir="ltr"
            className="inline-block font-extrabold text-[#15803D] font-mono-tabular"
          >
            {rows.length}
          </span>
        </div>
      </div>

      {/* 3. Summary KPI Cards */}
      {stats.length > 0 && (
        <div className="mt-3 grid grid-cols-4 gap-2 print-avoid-break">
          {stats.map((st, idx) => {
            const valueColor =
              st.tone === 'green'
                ? 'text-[#15803D]'
                : st.tone === 'amber'
                  ? 'text-amber-700'
                  : st.tone === 'red'
                    ? 'text-rose-700'
                    : 'text-[#47524A]';
            return (
              <div
                key={idx}
                className="rounded-lg border border-[#D5DDD6] bg-white px-3 py-2"
              >
                <p className="text-[10px] font-bold text-[#5A655A]">
                  {st.label}
                </p>
                <p
                  dir="ltr"
                  className={`text-base font-extrabold font-mono-tabular mt-0.5 text-right ${valueColor}`}
                >
                  {st.value}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* 4. Structured Multi-Page Data Table (Repeating thead + non-splitting tr rows) */}
      <div className="mt-3 print-table-wrap">
        <table className="w-full border-collapse text-[11px] border border-[#D5DDD6]">
          <thead className="table-header-group">
            <tr className="bg-[#47524A] text-white [print-color-adjust:exact] [-webkit-print-color-adjust:exact]">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`px-2.5 py-2 font-extrabold border border-[#3B443E] border-b-2 border-b-[#15803D] ${
                    col.align === 'center' ? 'text-center' : 'text-start'
                  }`}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr className="print-avoid-break">
                <td
                  colSpan={columns.length}
                  className="px-3 py-5 text-center text-[#5A655A] font-semibold border border-[#D5DDD6]"
                >
                  لا توجد سجلات مطابقة.
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => (
                <tr
                  key={row.id}
                  className={`print-avoid-break ${
                    idx % 2 === 1 ? 'bg-[#F4F6F4]' : 'bg-white'
                  } [print-color-adjust:exact] [-webkit-print-color-adjust:exact]`}
                >
                  {columns.map((col) => {
                    const cellVal = row.cells[col.key] || '—';
                    return (
                      <td
                        key={col.key}
                        className={`px-2.5 py-2 align-top leading-snug text-[#1F261F] border border-[#D5DDD6] whitespace-pre-line ${
                          col.align === 'center' ? 'text-center' : 'text-start'
                        } ${col.mono ? 'font-mono-tabular font-bold' : 'font-semibold'}`}
                      >
                        {col.mono ? (
                          <span dir="ltr" className="inline-block">
                            {cellVal}
                          </span>
                        ) : (
                          cellVal
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* 5. Official Footer Strip */}
      <div className="mt-4 bg-[#47524A] text-white border-t-2 border-[#15803D] rounded-lg px-4 py-2 flex items-center justify-between text-[10px] print-avoid-break [print-color-adjust:exact] [-webkit-print-color-adjust:exact]">
        <span className="font-bold text-[#DCE5DD]">
          فندق بولمان زمزم مكة — إدارة السلامة والصحة المهنية (HSE)
        </span>
        <span className="font-extrabold text-[#BBF7D0]">
          مستند رسمي صادر إلكترونياً
        </span>
      </div>
    </div>,
    document.body
  );
}
