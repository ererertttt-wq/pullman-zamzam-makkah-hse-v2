import type { ShiftHandoverRecord } from '../types';
import {
  buildShiftHandoverOfficialCard,
  OfficialPullmanReportCard,
} from './OfficialPullmanReportCard';

interface PrintShiftHandoverSheetProps {
  handover: ShiftHandoverRecord | null;
}

export function PrintShiftHandoverSheet({
  handover,
}: PrintShiftHandoverSheetProps) {
  if (!handover) return null;

  return (
    <div
      dir="rtl"
      className="hidden print-only-sheet bg-white p-4 max-w-4xl mx-auto text-[#16241D]"
    >
      <OfficialPullmanReportCard
        data={buildShiftHandoverOfficialCard(handover)}
        printMode
      />
    </div>
  );
}
