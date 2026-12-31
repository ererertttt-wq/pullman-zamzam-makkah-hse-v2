import type { ShiftAttendanceRecord } from '../types';
import {
  buildShiftAttendanceOfficialCard,
  OfficialPullmanReportCard,
} from './OfficialPullmanReportCard';

interface PrintShiftAttendanceSheetProps {
  attendance: ShiftAttendanceRecord | null;
  activeWorksCount?: number;
}

export function PrintShiftAttendanceSheet({
  attendance,
  activeWorksCount = 0,
}: PrintShiftAttendanceSheetProps) {
  if (!attendance) return null;

  return (
    <div
      dir="rtl"
      className="hidden print-only-sheet bg-white p-4 max-w-4xl mx-auto text-[#14241C]"
    >
      <OfficialPullmanReportCard
        data={buildShiftAttendanceOfficialCard(attendance, activeWorksCount)}
        printMode
      />
    </div>
  );
}
