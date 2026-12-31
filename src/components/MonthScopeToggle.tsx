import type { MonthScopeMode } from '../utils/monthScope';

interface MonthScopeToggleProps {
  value: MonthScopeMode;
  onChange: (next: MonthScopeMode) => void;
  currentMonthCount?: number;
  allCount?: number;
}

/**
 * Compact 2-option Arabic toggle for non-destructive monthly display scoping.
 * Uses the Pullman Zamzam Makkah palette (`#47524A`, `#15803D`, `#F4F6F4`, `#FFFFFF`).
 */
export function MonthScopeToggle({
  value,
  onChange,
  currentMonthCount,
  allCount,
}: MonthScopeToggleProps) {
  return (
    <div
      role="tablist"
      aria-label="نطاق العرض الشهري"
      className="inline-flex items-center rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] p-0.5 text-xs"
    >
      <button
        type="button"
        role="tab"
        aria-selected={value === 'current_month'}
        onClick={() => onChange('current_month')}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-extrabold transition cursor-pointer whitespace-nowrap ${
          value === 'current_month'
            ? 'bg-[#47524A] text-white shadow-xs'
            : 'text-[#47524A] hover:bg-white/70'
        }`}
      >
        <span
          className={`w-1.5 h-1.5 rounded-full ${
            value === 'current_month' ? 'bg-[#15803D] ring-2 ring-white/80' : 'bg-[#47524A]/30'
          }`}
        />
        <span>الشهر الحالي</span>
        {typeof currentMonthCount === 'number' && (
          <span
            className={`font-mono-tabular text-[10px] px-1.5 py-0.5 rounded-md ${
              value === 'current_month'
                ? 'bg-[#15803D] text-white'
                : 'bg-white text-[#47524A] border border-[#D8DFD8]'
            }`}
          >
            {currentMonthCount}
          </span>
        )}
      </button>

      <button
        type="button"
        role="tab"
        aria-selected={value === 'all'}
        onClick={() => onChange('all')}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-extrabold transition cursor-pointer whitespace-nowrap ${
          value === 'all'
            ? 'bg-[#47524A] text-white shadow-xs'
            : 'text-[#47524A] hover:bg-white/70'
        }`}
      >
        <span>كل السجلات (الأرشيف)</span>
        {typeof allCount === 'number' && (
          <span
            className={`font-mono-tabular text-[10px] px-1.5 py-0.5 rounded-md ${
              value === 'all'
                ? 'bg-[#15803D] text-white'
                : 'bg-white text-[#47524A] border border-[#D8DFD8]'
            }`}
          >
            {allCount}
          </span>
        )}
      </button>
    </div>
  );
}
