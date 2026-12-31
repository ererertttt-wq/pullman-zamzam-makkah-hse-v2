import type {
  HseReport,
  HseTask,
  ReportApprovalTrack,
  SupervisorDailyReport,
  UserAccount,
} from '../types';
import { hasPassedMakkahMorningCutoff } from './makkahTime';
import { getTaskConfirmationProgress } from './taskConfirmations';

const EMERGENCY_ENTRAPMENT_PATTERN =
  /احتجاز|عالق|بلاغ\s*احتجاز|حالة\s*طوارئ|بلاغ\s*طوارئ|نشوب\s*حريق|حريق\s*فعلي|حريق\s*داخل|حريق\s*في|دخان\s*كثيف|إخلاء|اخلاء|تسرب\s*غاز|تماس\s*كهربائي|إصابة\s*بليغة|اصابة\s*بليغة|حالة\s*حرجة|entrapment|trapped|emergency\s*report|active\s*fire|evacuation/i;

/**
 * Classifies a report into its mandatory approval track:
 * - 'routine': Routine reports & floor inspections — approved directly by Supervisor recording Employee & Supervisor name + badge ID (NO escalation to Safety Manager).
 * - 'emergency_entrapment': Emergency reports, elevator entrapments, and incident investigations — flows Employee -> Supervisor -> Final official seal by Safety Manager.
 */
export function classifyReportApprovalTrack(
  report?: Partial<HseReport> | null
): ReportApprovalTrack {
  if (!report) return 'routine';
  // Incident Investigations ALWAYS require Safety Manager final seal
  if (
    Boolean(report.investigationData) ||
    String(report.id || '').toUpperCase().startsWith('INV-')
  ) {
    return 'emergency_entrapment';
  }
  const isHighOrCriticalSeverity =
    report.severity === 'high' ||
    report.severity === 'critical' ||
    report.riskLevel === 'high' ||
    report.riskLevel === 'critical';
  // High-risk / Critical / Emergency field reports ALWAYS escalate to Safety Manager for final approval & stamp
  if (isHighOrCriticalSeverity) {
    return 'emergency_entrapment';
  }
  // Pure routine floor inspections (no emergency workflow track) NEVER escalate to Safety Manager
  if (report.category === 'inspection' && !report.workflowTrack) {
    return 'routine';
  }
  if (report.approvalTrack === 'emergency_entrapment') {
    return 'emergency_entrapment';
  }
  if (report.approvalTrack === 'routine') {
    return 'routine';
  }
  const combinedText = [
    report.title || '',
    report.notes || '',
  ].join(' ');
  if (EMERGENCY_ENTRAPMENT_PATTERN.test(combinedText)) {
    return 'emergency_entrapment';
  }
  // Routine / Low-Medium field reports finalize directly at Supervisor level
  return 'routine';
}

export function requiresManagerFinalSeal(
  report?: Partial<HseReport> | null
): boolean {
  return classifyReportApprovalTrack(report) === 'emergency_entrapment';
}

export function isDirectSupervisorApprovedRoutineReport(
  report?: HseReport | null
): boolean {
  if (!report) return false;
  if (report.status === 'cancelled' || Boolean(report.cancelledAt)) return false;
  return (
    report.status === 'approved' &&
    !report.managerApprovedAt &&
    !report.managerStamp &&
    (report.approvalTrack === 'routine' ||
      classifyReportApprovalTrack(report) === 'routine')
  );
}

/**
 * Canonical predicate determining whether an Incident Investigation (`INV-`)
 * has been returned by the Safety Manager for correction (`معاد للتصحيح`).
 * Also rescues legacy records (e.g. `INV-2026-0002`) whose old status string
 * was saved as `pending_supervisor` / `open` or stayed stuck while carrying a
 * Safety Manager return comment / timestamp.
 */
export function isIncidentInvestigationReturned(
  report?: HseReport | null
): boolean {
  if (!report) return false;
  if (report.status === 'cancelled' || Boolean(report.cancelledAt)) return false;
  if (report.status === 'approved' || Boolean(report.managerApprovedAt)) {
    return false;
  }
  const isInv =
    Boolean(report.investigationData) ||
    String(report.id || '')
      .trim()
      .toUpperCase()
      .startsWith('INV-');
  if (!isInv) return false;

  if (
    report.status === 'returned' ||
    report.status === 'pending_supervisor' ||
    report.status === 'open'
  ) {
    return true;
  }
  if (Boolean(report.managerReturnedAt)) {
    return true;
  }
  if (
    report.managerNotified === false &&
    Boolean(String(report.managerNotes || '').trim())
  ) {
    return true;
  }
  return false;
}

/**
 * Single canonical predicate matching ALL records awaiting Safety Manager approval,
 * electronic stamp, or signature (including escalated/high-risk/pending-manager
 * field reports, floor inspections, elevator entrapments, emergency reports, and
 * incident investigations flagged for manager sign-off).
 * Used identically by the Pending Manager Banner, sidebar badge, dashboard counter,
 * and the FinalReportsView `awaiting_manager` tab.
 */
export function isReportAwaitingManagerFinalSeal(
  report?: HseReport | null
): boolean {
  if (!report) return false;
  if (report.status === 'cancelled' || Boolean(report.cancelledAt)) return false;
  if (isDirectSupervisorApprovedRoutineReport(report)) return false;
  if (
    report.status === 'approved' ||
    Boolean(report.managerApprovedAt) ||
    Boolean(report.managerStamp)
  ) {
    return false;
  }
  if (isIncidentInvestigationReturned(report)) {
    return false;
  }
  if (report.status === 'returned' || report.status === 'open') {
    return false;
  }
  // Officer submissions must pass Supervisor review before entering the Safety Manager queue
  // (Supervisor/Manager direct submissions already start at `pending_manager` or `approved`).
  if (report.status === 'pending_supervisor' && !report.supervisorApprovedAt) {
    return false;
  }
  if (
    report.status === 'approved_by_supervisor' ||
    report.status === 'pending_manager'
  ) {
    return true;
  }
  if (Boolean(report.managerNotified)) {
    return true;
  }
  const isHighOrCriticalRisk =
    report.severity === 'high' ||
    report.severity === 'critical' ||
    report.riskLevel === 'high' ||
    report.riskLevel === 'critical';
  if (isHighOrCriticalRisk || requiresManagerFinalSeal(report)) {
    return true;
  }
  return false;
}

/**
 * Canonical predicate determining whether a report belongs in FinalReportsView
 * (either currently awaiting Manager approval/stamp OR already stamped/approved by Manager).
 */
export function isReportInManagerFinalQueue(
  report?: HseReport | null
): boolean {
  if (!report) return false;
  if (report.status === 'cancelled' || Boolean(report.cancelledAt)) return false;
  if (isDirectSupervisorApprovedRoutineReport(report)) return false;
  if (isReportAwaitingManagerFinalSeal(report)) return true;
  return Boolean(
    report.managerApprovedAt ||
      report.managerStamp ||
      (requiresManagerFinalSeal(report) && report.status === 'approved')
  );
}

/**
 * Shared single source of truth for the count of records awaiting Safety Manager approval.
 */
export function countReportsAwaitingManagerApproval(
  reports?: ReadonlyArray<HseReport> | null
): number {
  if (!Array.isArray(reports) || reports.length === 0) return 0;
  let count = 0;
  for (const r of reports) {
    if (isReportAwaitingManagerFinalSeal(r)) {
      count += 1;
    }
  }
  return count;
}

/**
 * Strictly matches reports truly awaiting Supervisor review & confirmation.
 * NEVER includes reports whose status is already `pending_manager`,
 * `approved_by_supervisor`, `approved`, `returned`, `open`, `completed_by_staff`, or `cancelled`.
 */
export function isReportPendingSupervisorReview(
  report?: HseReport | null
): boolean {
  if (!report || Boolean(report.cancelledAt)) return false;
  return report.status === 'pending_supervisor';
}

/**
 * Strictly matches Daily HSE Reports truly awaiting Supervisor review & confirmation.
 * Only `status === 'pending_supervisor'` (never `pending_manager`, `approved_by_supervisor`,
 * `approved`, `returned`, `open`, or `cancelled`, and never past the 07:00 AM Makkah auto-escalation cutoff).
 */
export function isDailyReportPendingSupervisorQueue(
  rep?: SupervisorDailyReport | null
): boolean {
  if (!rep || Boolean(rep.cancelledAt)) return false;
  if (rep.status !== 'pending_supervisor') return false;
  if (
    rep.supervisorApproved ||
    rep.supervisorTimestamp ||
    rep.supervisorReviewedAt ||
    rep.supervisorStamp
  ) {
    return false;
  }
  if (hasPassedMakkahMorningCutoff(rep.date)) {
    return false;
  }
  return true;
}

/**
 * Strictly matches staff tasks truly awaiting Supervisor review & confirmation.
 */
export function isTaskPendingSupervisorReview(
  task?: HseTask | null,
  users: UserAccount[] = []
): boolean {
  if (!task) return false;
  if (
    task.status === 'cancelled' ||
    task.status === 'approved' ||
    task.status === 'pending_manager' ||
    task.status === 'approved_by_supervisor'
  ) {
    return false;
  }
  if (
    task.status === 'pending_supervisor' ||
    task.status === 'completed_by_staff'
  ) {
    return true;
  }
  if (task.status === 'open') {
    return getTaskConfirmationProgress(task, users).hasAnyConfirmed;
  }
  return false;
}

export interface SupervisorPendingReviewSummary {
  pendingReports: HseReport[];
  pendingTasks: HseTask[];
  pendingDailyReports: SupervisorDailyReport[];
  pendingReportsCount: number;
  pendingTasksCount: number;
  pendingDailyReportsCount: number;
  totalPendingCount: number;
}

/**
 * Single source of truth for Supervisor pending review items and counters across:
 * - Sidebar badge ("اعتماد تقارير الموظفين")
 * - Top supervisor alert banner
 * - Supervisor Dashboard cards & action button
 * - SupervisorReviewView ("مراجعة وتأكيد المشرف")
 */
export function getSupervisorPendingReviewSummary(params: {
  reports?: HseReport[] | null;
  tasks?: HseTask[] | null;
  dailyReports?: SupervisorDailyReport[] | null;
  users?: UserAccount[] | null;
}): SupervisorPendingReviewSummary {
  const users = params.users || [];

  const pendingReports = [...(params.reports || [])]
    .filter((r) => isReportPendingSupervisorReview(r))
    .sort((a, b) => {
      const ta = new Date(a.createdAt || a.updatedAt || 0).getTime();
      const tb = new Date(b.createdAt || b.updatedAt || 0).getTime();
      return tb - ta;
    });

  const pendingTasks = [...(params.tasks || [])]
    .filter((tk) => isTaskPendingSupervisorReview(tk, users))
    .sort((a, b) => {
      const ta = new Date(a.updatedAt || a.createdAt || 0).getTime();
      const tb = new Date(b.updatedAt || b.createdAt || 0).getTime();
      return tb - ta;
    });

  const pendingDailyReports = [...(params.dailyReports || [])]
    .filter((dr) => isDailyReportPendingSupervisorQueue(dr))
    .sort((a, b) => {
      const ta = new Date(a.submittedAt || a.date || 0).getTime();
      const tb = new Date(b.submittedAt || b.date || 0).getTime();
      return tb - ta;
    });

  const pendingReportsCount = pendingReports.length;
  const pendingTasksCount = pendingTasks.length;
  const pendingDailyReportsCount = pendingDailyReports.length;

  return {
    pendingReports,
    pendingTasks,
    pendingDailyReports,
    pendingReportsCount,
    pendingTasksCount,
    pendingDailyReportsCount,
    totalPendingCount:
      pendingReportsCount + pendingTasksCount + pendingDailyReportsCount,
  };
}
