import { CheckCircle2, Clock, Users } from 'lucide-react';
import type { HseTask, Language, UserAccount } from '../types';
import { formatMakkahTimestamp } from '../utils/makkahTime';
import {
  findAssigneeConfirmationForUser,
  getTaskConfirmationProgress,
  type TaskAssigneeUserLike,
} from '../utils/taskConfirmations';

interface TaskAssigneeConfirmationsPanelProps {
  task: HseTask;
  users?: UserAccount[];
  currentUser?: TaskAssigneeUserLike | null;
  lang: Language;
  compact?: boolean;
}

/**
 * Displays every assigned employee on a task with their individual confirmation badge,
 * Makkah confirmation timestamp, and personal execution note.
 */
export function TaskAssigneeConfirmationsPanel({
  task,
  users = [],
  currentUser,
  lang,
  compact = false,
}: TaskAssigneeConfirmationsPanelProps) {
  const progress = getTaskConfirmationProgress(task, users);
  if (progress.entries.length === 0) {
    return null;
  }

  const currentUserEntry = currentUser
    ? findAssigneeConfirmationForUser(task, currentUser, users)
    : null;

  return (
    <div
      className={`rounded-xl border border-[#D8DFD8] bg-[#F8FAF8] ${
        compact ? 'p-3 space-y-2' : 'p-3.5 space-y-2.5'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6ECE7] pb-2">
        <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#3B443B]">
          <Users className="w-3.5 h-3.5 text-[#3B443B] shrink-0" />
          <span>
            {lang === 'ar'
              ? 'حالة التأكيد وملاحظات التنفيذ لكل موظف مكلف'
              : 'Per-Assignee Confirmation & Execution Notes'}
          </span>
        </div>

        <span
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-extrabold font-mono-tabular ${
            progress.allConfirmed
              ? 'bg-[#DCFCE7] text-[#14532D] border border-[#86EFAC]'
              : progress.hasAnyConfirmed
                ? 'bg-[#EEF2EE] text-[#3B443B] border border-[#C6D2C7]'
                : 'bg-white text-[#4B5563] border border-[#D8DFD8]'
          }`}
        >
          {progress.allConfirmed ? (
            <CheckCircle2 className="w-3 h-3 text-[#16A34A] shrink-0" />
          ) : (
            <Clock className="w-3 h-3 text-[#3B443B] shrink-0" />
          )}
          <span>
            {lang === 'ar'
              ? `تأكيد المكلفين: ${progress.confirmedCount} / ${progress.total}`
              : `Confirmed: ${progress.confirmedCount} / ${progress.total}`}
          </span>
        </span>
      </div>

      <div className="space-y-2">
        {progress.entries.map((entry) => {
          const isMe = Boolean(
            currentUserEntry && currentUserEntry.key === entry.key
          );
          const timestampLabel =
            entry.confirmed && entry.confirmedAt
              ? formatMakkahTimestamp(entry.confirmedAt, true)
              : '';

          return (
            <div
              key={entry.key}
              className={`rounded-xl border px-3 py-2.5 transition ${
                entry.confirmed
                  ? 'bg-white border-[#BBF7D0]'
                  : 'bg-white/80 border-[#E2E8E2]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span className="text-xs font-extrabold text-[#1F2937]">
                    {entry.name}
                  </span>
                  {isMe && (
                    <span className="px-1.5 py-0.5 rounded-md bg-[#3B443B] text-[#4ADE80] text-[10px] font-extrabold">
                      {lang === 'ar' ? 'أنت' : 'You'}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {entry.confirmed ? (
                    <>
                      {timestampLabel && (
                        <span className="text-[11px] font-mono-tabular font-semibold text-[#4B5563]">
                          {timestampLabel}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#DCFCE7] text-[#14532D] border border-[#86EFAC] text-[11px] font-extrabold">
                        <CheckCircle2 className="w-3 h-3 text-[#16A34A] shrink-0" />
                        <span>
                          {lang === 'ar' ? '✅ تم التأكيد' : '✅ Confirmed'}
                        </span>
                      </span>
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#F3F5F3] text-[#4B5563] border border-[#D8DFD8] text-[11px] font-bold">
                      <Clock className="w-3 h-3 text-[#6B7280] shrink-0" />
                      <span>
                        {lang === 'ar'
                          ? '⏳ بانتظار التأكيد'
                          : '⏳ Awaiting Confirmation'}
                      </span>
                    </span>
                  )}
                </div>
              </div>

              {entry.confirmed && entry.executionNote && (
                <p className="mt-2 text-xs text-[#1F2937] bg-[#F4FBF6] border border-[#DCFCE7] rounded-lg px-2.5 py-2 leading-relaxed whitespace-pre-line">
                  <span className="font-extrabold text-[#14532D]">
                    {lang === 'ar' ? 'ملاحظة التنفيذ: ' : 'Execution Note: '}
                  </span>
                  {entry.executionNote}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
