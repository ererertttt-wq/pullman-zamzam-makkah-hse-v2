import type { HseReport, Language } from '../types';
import { OfficialIncidentInvestigationCard } from './OfficialIncidentInvestigationCard';
import {
  buildFieldReportOfficialCard,
  OfficialPullmanReportCard,
} from './OfficialPullmanReportCard';

interface PrintReportSheetProps {
  report: HseReport | null;
  lang: Language;
}

export function PrintReportSheet({ report }: PrintReportSheetProps) {
  if (!report) return null;

  return (
    <div
      dir="rtl"
      className="hidden print-only-sheet bg-white p-4 max-w-4xl mx-auto text-[#16241D]"
    >
      {report.investigationData ? (
        <OfficialIncidentInvestigationCard report={report} printMode />
      ) : (
        <OfficialPullmanReportCard
          data={buildFieldReportOfficialCard(report)}
          printMode
        />
      )}
    </div>
  );
}

