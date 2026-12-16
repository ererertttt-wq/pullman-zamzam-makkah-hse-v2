import type { Language, MedicalCase } from '../types';
import {
  buildMedicalCaseOfficialCard,
  OfficialPullmanReportCard,
} from './OfficialPullmanReportCard';

interface PrintMedicalCaseSheetProps {
  medicalCase: MedicalCase | null;
  lang: Language;
}

export function PrintMedicalCaseSheet({
  medicalCase,
}: PrintMedicalCaseSheetProps) {
  if (!medicalCase) return null;

  return (
    <div
      dir="rtl"
      className="hidden print-only-sheet bg-white p-4 max-w-4xl mx-auto text-[#16241D]"
    >
      <OfficialPullmanReportCard
        data={buildMedicalCaseOfficialCard(medicalCase)}
        printMode
      />
    </div>
  );
}
