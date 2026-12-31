import type {
  HseReport,
  HseTask,
  MedicalCase,
  ShiftAttendanceRecord,
  ShiftHandoverRecord,
  SupervisorDailyReport,
} from '../types';
import {
  getDefaultCurrentArchiveMonth,
  getRecordMonthKey,
  isDailyReportPurgeable,
  isFieldReportPurgeable,
  isInspectionPurgeable,
  isMedicalCasePurgeable,
  isShiftAttendancePurgeable,
} from './monthlyArchiveExport';
import { isIncidentInvestigationReport } from './permissions';
import { isDirectSupervisorApprovedRoutineReport } from './supervisorReview';
import { getDailyReportEffectiveStage } from './viewHelpers';

export type MonthScopeMode = 'current_month' | 'all';

/**
 * Returns the current operational calendar month key (`YYYY-MM`) in `Asia/Riyadh` time.
 */
export function getCurrentRiyadhMonthKey(now: Date = new Date()): string {
  return getDefaultCurrentArchiveMonth(now);
}

export function isRecordInRiyadhMonth(
  dateStr?: string | null,
  isoTimestamp?: unknown,
  monthKey: string = getCurrentRiyadhMonthKey()
): boolean {
  return getRecordMonthKey(dateStr, isoTimestamp) === monthKey;
}

/**
 * Tasks: ALWAYS keep open, in-progress, returned, or awaiting-approval tasks visible
 * regardless of month (e.g. Night Shift tasks crossing midnight until 07:00 AM).
 */
export function isTaskOpenOrPending(tk: HseTask): boolean {
  if (tk.status === 'cancelled') return false;
  if (
    tk.status === 'approved' ||
    tk.status === 'approved_by_supervisor' ||
    Boolean(tk.managerApprovedAt) ||
    Boolean(tk.approvedAt)
  ) {
    return false;
  }
  return true;
}

export function matchesTaskMonthScope(
  tk: HseTask,
  mode: MonthScopeMode,
  monthKey: string = getCurrentRiyadhMonthKey()
): boolean {
  if (mode === 'all') return true;
  if (isTaskOpenOrPending(tk)) return true;
  return (
    isRecordInRiyadhMonth(tk.dueDate, undefined, monthKey) ||
    isRecordInRiyadhMonth(undefined, tk.createdAt, monthKey) ||
    (Boolean(tk.updatedAt) &&
      isRecordInRiyadhMonth(undefined, tk.updatedAt, monthKey))
  );
}

/**
 * Field Reports & Inspections:
 * - Incident Investigations (`INV-`) are ALWAYS kept intact as protected historical records.
 * - Any open, in-progress, returned, or awaiting-review report/inspection ALWAYS stays visible.
 * - Closed/approved/cancelled items are scoped to the current Riyadh month by default.
 */
export function isReportOpenOrPending(r: HseReport): boolean {
  if (isIncidentInvestigationReport(r)) return true;
  if (r.status === 'cancelled' || Boolean(r.cancelledAt)) return false;

  if (r.category === 'inspection' && !r.workflowTrack) {
    if (isInspectionPurgeable(r) || isDirectSupervisorApprovedRoutineReport(r)) {
      return false;
    }
    return true;
  }

  if (isFieldReportPurgeable(r) || isDirectSupervisorApprovedRoutineReport(r)) {
    return false;
  }
  return true;
}

export function matchesReportMonthScope(
  r: HseReport,
  mode: MonthScopeMode,
  monthKey: string = getCurrentRiyadhMonthKey()
): boolean {
  if (mode === 'all') return true;
  if (isReportOpenOrPending(r)) return true;
  return isRecordInRiyadhMonth(undefined, r.createdAt, monthKey);
}

/**
 * Medical Cases:
 * - Unconfirmed / open cases ALWAYS remain visible regardless of month.
 * - Confirmed/closed cases are scoped to the current Riyadh month by default.
 */
export function isMedicalCaseOpenOrPending(mc: MedicalCase): boolean {
  return !isMedicalCasePurgeable(mc) && !mc.dutyManagerSignature;
}

export function matchesMedicalCaseMonthScope(
  mc: MedicalCase,
  mode: MonthScopeMode,
  monthKey: string = getCurrentRiyadhMonthKey()
): boolean {
  if (mode === 'all') return true;
  if (isMedicalCaseOpenOrPending(mc)) return true;
  return isRecordInRiyadhMonth(mc.date, mc.createdAt, monthKey);
}

/**
 * Shift Attendances:
 * - Unlocked / unapproved attendance rosters ALWAYS remain visible regardless of month.
 * - Approved/locked rosters are scoped to the current Riyadh month by default.
 */
export function isShiftAttendanceOpenOrPending(
  sa: ShiftAttendanceRecord
): boolean {
  return !isShiftAttendancePurgeable(sa);
}

export function matchesShiftAttendanceMonthScope(
  sa: ShiftAttendanceRecord,
  mode: MonthScopeMode,
  monthKey: string = getCurrentRiyadhMonthKey()
): boolean {
  if (mode === 'all') return true;
  if (isShiftAttendanceOpenOrPending(sa)) return true;
  return isRecordInRiyadhMonth(sa.date, sa.submittedAt, monthKey);
}

/**
 * Consolidated Daily Reports:
 * - Any report still collecting shifts, awaiting supervisor/manager review, or returned
 *   ALWAYS remains visible regardless of month.
 * - Finally approved daily reports are scoped to the current Riyadh month by default.
 */
export function isDailyReportOpenOrPending(
  dr: SupervisorDailyReport
): boolean {
  if (
    isDailyReportPurgeable(dr) ||
    getDailyReportEffectiveStage(dr) === 'approved' ||
    Boolean(dr.managerApprovedAt)
  ) {
    return false;
  }
  return true;
}

export function matchesDailyReportMonthScope(
  dr: SupervisorDailyReport,
  mode: MonthScopeMode,
  monthKey: string = getCurrentRiyadhMonthKey()
): boolean {
  if (mode === 'all') return true;
  if (isDailyReportOpenOrPending(dr)) return true;
  return isRecordInRiyadhMonth(dr.date, dr.submittedAt, monthKey);
}

/**
 * Shift Handovers:
 * - Pending-receipt handovers ALWAYS remain visible regardless of month.
 * - Confirmed handovers are scoped to the current Riyadh month by default.
 */
export function isShiftHandoverOpenOrPending(
  h: ShiftHandoverRecord
): boolean {
  return h.status !== 'confirmed';
}

export function matchesShiftHandoverMonthScope(
  h: ShiftHandoverRecord,
  mode: MonthScopeMode,
  monthKey: string = getCurrentRiyadhMonthKey()
): boolean {
  if (mode === 'all') return true;
  if (isShiftHandoverOpenOrPending(h)) return true;
  return isRecordInRiyadhMonth(h.date, h.createdAt, monthKey);
}
