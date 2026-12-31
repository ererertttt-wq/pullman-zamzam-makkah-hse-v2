import { getSeverityLabel, getStatusLabel } from '../i18n';
import type { Language, SeverityLevel, WorkflowStatus } from '../types';

export function StatusIndicator({
  status,
  lang,
  isSupervisorDirect,
}: {
  status: WorkflowStatus;
  lang: Language;
  isSupervisorDirect?: boolean;
}) {
  const label = getStatusLabel(lang, status, { isSupervisorDirect });

  if (status === 'cancelled') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-rose-800 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-md">
        <span className="w-2 h-2 rounded-full bg-rose-600 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }

  if (status === 'approved') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
        <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }

  if (status === 'approved_by_supervisor') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700">
        <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }

  if (status === 'pending_manager') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-700">
        <span className="w-2 h-2 rounded-full bg-indigo-600 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }

  if (status === 'returned') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-700">
        <span className="w-2 h-2 rounded-full bg-rose-600 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }

  if (status === 'completed_by_staff') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-700">
        <span className="w-2 h-2 rounded-full bg-sky-600 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }

  if (status === 'pending_supervisor') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#3B443B]">
        <span className="w-2 h-2 rounded-full bg-[#3B443B] shrink-0" />
        <span>{label}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600">
      <span className="w-2 h-2 rounded-full bg-slate-400 shrink-0" />
      <span>{label}</span>
    </span>
  );
}

export function SeverityIndicator({
  level,
  lang,
}: {
  level: SeverityLevel;
  lang: Language;
}) {
  const label = getSeverityLabel(lang, level);
  if (level === 'critical') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-xs font-extrabold text-rose-800">
        {lang === 'ar' ? `الخطورة: ${label}` : `Severity: ${label}`}
      </span>
    );
  }
  const tone =
    level === 'high'
      ? 'text-rose-700'
      : level === 'medium'
        ? 'text-[#3B443B]'
        : 'text-slate-600';

  return (
    <span className={`text-xs font-bold ${tone}`}>
      {lang === 'ar' ? `الخطورة: ${label}` : `Severity: ${label}`}
    </span>
  );
}
