import type { ShiftAttendanceRecord } from '../types';
import {
  buildShiftAttendanceOfficialCard,
  OfficialPullmanReportCard,
} from './OfficialPullmanReportCard';

interface PrintShiftAttendanceSheetProps {
  attendance: ShiftAttendanceRecord | null;
}

export function PrintShiftAttendanceSheet({
  attendance,
}: PrintShiftAttendanceSheetProps) {
  if (!attendance) return null;

  return (
    <div
      dir="rtl"
      className="hidden print-only-sheet bg-white p-4 max-w-4xl mx-auto text-[#14241C]"
    >
      <OfficialPullmanReportCard
        data={buildShiftAttendanceOfficialCard(attendance)}
        printMode
      />
    </div>
  );
}
