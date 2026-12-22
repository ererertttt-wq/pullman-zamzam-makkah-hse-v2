import type { ShiftType, SupervisorDailyReport } from '../types';
import {
  getMakkahCurrentHHMM as getMakkahHHMM,
  getOperationalShiftDate,
  hasPassedMakkahMorningCutoff,
} from './makkahTime';
import { isDailyReportPendingSupervisorQueue } from './supervisorReview';

export function getLocalTodayIsoDate(now: Date = new Date()): string {
  return getOperationalShiftDate(now);
}

export function getMakkahCurrentHHMM(now: Date = new Date()): string {
  return getMakkahHHMM(now);
}

export function buildShiftAttendanceDocId(
  date: string,
  shift: ShiftType
): string {
  const compactDate = String(date || '').trim().replace(/-/g, '');
  return `ATT-${compactDate}-${shift}`;
}

export function isDailyReportPendingSupervisorReview(
  rep: SupervisorDailyReport
): boolean {
  return isDailyReportPendingSupervisorQueue(rep);
}

export function getDailyReportEffectiveStage(
  rep: SupervisorDailyReport
):
  | 'collecting'
  | 'pending_supervisor'
  | 'pending_manager'
  | 'returned'
  | 'approved' {
  if (rep.status === 'approved') return 'approved';
  if (rep.status === 'returned') return 'returned';
  if (
    rep.status === 'pending_manager' ||
    rep.status === 'approved_by_supervisor'
  ) {
    return 'pending_manager';
  }
  if (hasPassedMakkahMorningCutoff(rep.date)) {
    return 'pending_manager';
  }
  if (rep.status === 'open' && rep.isConsolidatedFullDay) {
    return 'collecting';
  }
  return 'pending_supervisor';
}
