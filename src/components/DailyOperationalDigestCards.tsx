import {
  ClipboardCheck,
  Flame,
  HeartPulse,
  Radio,
  Users,
} from 'lucide-react';
import { useMemo } from 'react';

interface ParsedShiftAttendanceRow {
  shiftLabel: string;
  present: string;
  autoManual: string;
  absent: string;
  sickLeave: string;
  otherLeave: string;
}

interface ParsedInspectionDigest {
  totalTours: string;
  floorsCount: string;
  floorsList: string;
  compliantItems: string;
  nonCompliantItems: string;
  compliancePct: string;
  rawLine: string;
}

interface ParsedIncidentItem {
  index: string;
  track: string;
  title: string;
  floor: string;
}

interface ParsedIncidentDigest {
  total: string;
  fieldCount: string;
  fireCount: string;
  items: ParsedIncidentItem[];
  emptyMessage: string;
}

interface ParsedMedicalItem {
  index: string;
  caseLabel: string;
  location: string;
  action: string;
}

interface ParsedMedicalDigest {
  total: string;
  transfers: string;
  firstAid: string;
  items: ParsedMedicalItem[];
  emptyMessage: string;
}

interface ParsedDailyDigest {
  isAutoCompiled: boolean;
  headerMeta: string;
  attendanceTotals: {
    present: string;
    absent: string;
    sickLeave: string;
    officialLeave: string;
  };
  attendanceRows: ParsedShiftAttendanceRow[];
  inspections: ParsedInspectionDigest;
  incidents: ParsedIncidentDigest;
  medical: ParsedMedicalDigest;
  handoverLine: string;
}

function stripBullet(line: string): string {
  return line.replace(/^[•\-*]\s*/, '').trim();
}

export function parseDailyOperationalDigest(
  rawNotes?: string
): ParsedDailyDigest | null {
  const text = (rawNotes || '').trim();
  if (!text) return null;

  const hasAutoHeader =
    text.includes('ملخص التجميع الآلي لدورة العمليات اليومية') ||
    (text.includes('1. تحضير الورديات') &&
      text.includes('2. جولات تفتيش الطوابق') &&
      text.includes('3. البلاغات وصيانة أنظمة الحريق'));

  if (!hasAutoHeader) return null;

  const lines = text.split('\n').map((l) => l.trimEnd());
  const firstNonEmpty = lines.find((l) => l.trim().length > 0) || '';
  const headerMetaMatch = /\(([^)]+)\)/.exec(firstNonEmpty);
  const headerMeta = headerMetaMatch ? headerMetaMatch[1].trim() : '';

  type SectionKey = 'none' | 'attendance' | 'inspections' | 'incidents' | 'medical' | 'handover';
  let currentSection: SectionKey = 'none';
  const sectionBuffers: Record<Exclude<SectionKey, 'none'>, string[]> = {
    attendance: [],
    inspections: [],
    incidents: [],
    medical: [],
    handover: [],
  };

  let attendanceHeaderLine = '';

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('ملخص التجميع الآلي لدورة العمليات اليومية')) {
      continue;
    }
    if (/^1\.\s*تحضير الورديات/.test(trimmed)) {
      currentSection = 'attendance';
      attendanceHeaderLine = trimmed;
      continue;
    }
    if (/^2\.\s*جولات تفتيش الطوابق/.test(trimmed)) {
      currentSection = 'inspections';
      continue;
    }
    if (/^3\.\s*البلاغات وصيانة أنظمة الحريق/.test(trimmed)) {
      currentSection = 'incidents';
      continue;
    }
    if (/^4\.\s*الحالات الإسعافية والطبية/.test(trimmed)) {
      currentSection = 'medical';
      continue;
    }
    if (/^5\.\s*تسليم العهدة والوردية/.test(trimmed)) {
      currentSection = 'handover';
      continue;
    }
    if (currentSection !== 'none') {
      sectionBuffers[currentSection].push(trimmed);
    }
  }

  // 1. Parse Attendance Totals & Shift Rows
  const attendanceTotals = {
    present: /إجمالي الحضور:\s*(\d+)/.exec(attendanceHeaderLine)?.[1] || '0',
    absent: /غياب:\s*(\d+)/.exec(attendanceHeaderLine)?.[1] || '0',
    sickLeave: /إجازة مرضية:\s*(\d+)/.exec(attendanceHeaderLine)?.[1] || '0',
    officialLeave: /إجازة رسمية:\s*(\d+)/.exec(attendanceHeaderLine)?.[1] || '0',
  };

  const attendanceRows: ParsedShiftAttendanceRow[] = sectionBuffers.attendance.map(
    (raw) => {
      const clean = stripBullet(raw);
      const splitBeforePresent = /^(.*?):\s*(?=حضور\b)/.exec(clean);
      let shiftLabel = clean;
      let rest = '';
      if (splitBeforePresent) {
        shiftLabel = splitBeforePresent[1].trim();
        rest = clean.slice(splitBeforePresent[0].length).trim();
      } else {
        const parenColonIdx = clean.indexOf('):');
        const colonIdx = parenColonIdx >= 0 ? parenColonIdx + 1 : clean.indexOf(':');
        shiftLabel = colonIdx >= 0 ? clean.slice(0, colonIdx).trim() : clean;
        rest = colonIdx >= 0 ? clean.slice(colonIdx + 1).trim() : '';
      }

      const presentMatch = /حضور\s*(\d+)/.exec(rest);
      const autoManualMatch = /\((آلي[^)]+)\)/.exec(rest);
      const absentMatch = /غياب\s*(\d+)/.exec(rest);
      const sickMatch = /إجازة مرضية\s*(\d+)/.exec(rest);
      const officialMatch = /إجازة رسمية\s*(\d+)/.exec(rest);
      const dayOffMatch = /راحة\s*(\d+)/.exec(rest);

      const extras: string[] = [];
      if (officialMatch && officialMatch[1] !== '0') {
        extras.push(`إجازة رسمية: ${officialMatch[1]}`);
      }
      if (dayOffMatch && dayOffMatch[1] !== '0') {
        extras.push(`راحة: ${dayOffMatch[1]}`);
      }

      return {
        shiftLabel,
        present: presentMatch?.[1] || '0',
        autoManual: autoManualMatch?.[1] || '—',
        absent: absentMatch?.[1] || '0',
        sickLeave: sickMatch?.[1] || '0',
        otherLeave: extras.length > 0 ? extras.join(' · ') : '—',
      };
    }
  );

  // 2. Parse Floor Inspections
  const inspRaw = sectionBuffers.inspections.map(stripBullet).join(' ');
  const totalTours = /إجمالي الجولات:\s*\(?(\d+)\)?/.exec(inspRaw)?.[1] || '0';
  const floorsCount = /عبر\s*\(?(\d+)\)?\s*طوابق/.exec(inspRaw)?.[1] || '0';
  const floorsListMatch = /طوابق\s*\(([^)]+)\)/.exec(inspRaw);
  const compliantItems = /البنود المطابقة:\s*(\d+)/.exec(inspRaw)?.[1] || '0';
  const nonCompliantItems = /غير المطابقة:\s*(\d+)/.exec(inspRaw)?.[1] || '0';
  const compliancePct = /نسبة الامتثال:\s*(\d+%)/.exec(inspRaw)?.[1] || '0%';

  const inspections: ParsedInspectionDigest = {
    totalTours,
    floorsCount,
    floorsList: floorsListMatch?.[1]?.trim() || '—',
    compliantItems,
    nonCompliantItems,
    compliancePct,
    rawLine: inspRaw || 'لم تُسجل جولات تفتيش طوابق خلال هذه الدورة (0 جولات).',
  };

  // 3. Parse Incidents & Fire Maintenance
  const incSummaryLine = stripBullet(sectionBuffers.incidents[0] || '');
  const incTotal =
    /إجمالي البلاغات والتقارير:\s*\(?(\d+)\)?/.exec(incSummaryLine)?.[1] || '0';
  const incField =
    /(?:بلاغات ميدانية|بلاغات وتقارير سلامة):\s*\(?(\d+)\)?/.exec(
      incSummaryLine
    )?.[1] || '0';
  const incFire =
    /(?:صيانة أنظمة الحريق|أنظمة الحريق):\s*\(?(\d+)\)?/.exec(
      incSummaryLine
    )?.[1] || '0';

  const incidentItems: ParsedIncidentItem[] = sectionBuffers.incidents
    .slice(1)
    .map((line, i) => {
      const m = /^(\d+)\.\s*\[([^\]]+)\]\s*(.+)$/.exec(line.trim());
      if (m) {
        const body = m[3].trim();
        const floorSplit = body.lastIndexOf('— الطابق');
        if (floorSplit >= 0) {
          return {
            index: m[1],
            track: m[2].trim(),
            title: body.slice(0, floorSplit).trim(),
            floor: body.slice(floorSplit + '— الطابق'.length).trim() || '—',
          };
        }
        return {
          index: m[1],
          track: m[2].trim(),
          title: body,
          floor: '—',
        };
      }
      return {
        index: String(i + 1),
        track: 'بلاغ ميداني',
        title: stripBullet(line),
        floor: '—',
      };
    });

  const incidents: ParsedIncidentDigest = {
    total: incTotal,
    fieldCount: incField,
    fireCount: incFire,
    items: incidentItems,
    emptyMessage:
      incSummaryLine && incTotal === '0'
        ? incSummaryLine
        : 'لا توجد بلاغات ميدانية أو أعطال صيانة أنظمة حريق مسجلة خلال الدورة.',
  };

  // 4. Parse Medical & Emergency Cases
  const medSummaryLine = stripBullet(sectionBuffers.medical[0] || '');
  const medTotal =
    /إجمالي الحالات الإسعافية والطبية:\s*\(?(\d+)\)?/.exec(medSummaryLine)?.[1] ||
    '0';
  const medTransfers =
    /نقل إسعافي للمستشفى:\s*\(?(\d+)\)?/.exec(medSummaryLine)?.[1] || '0';
  const medFirstAid =
    /إسعافات أولية\/خدمة طبية بالموقع:\s*\(?(\d+)\)?/.exec(medSummaryLine)?.[1] ||
    '0';

  const medicalItems: ParsedMedicalItem[] = sectionBuffers.medical
    .slice(1)
    .map((line, i) => {
      const m = /^(\d+)\.\s*(.+)$/.exec(line.trim());
      const content = m ? m[2].trim() : stripBullet(line);
      const parts = content.split('—').map((p) => p.trim());
      return {
        index: m ? m[1] : String(i + 1),
        caseLabel: parts[0] || content,
        location: parts[1] || '—',
        action: parts.slice(2).join(' — ') || '—',
      };
    });

  const medical: ParsedMedicalDigest = {
    total: medTotal,
    transfers: medTransfers,
    firstAid: medFirstAid,
    items: medicalItems,
    emptyMessage:
      medSummaryLine && medTotal === '0'
        ? medSummaryLine
        : 'لا توجد حالات إسعافية أو طبية مسجلة خلال الدورة.',
  };

  const handoverLine = sectionBuffers.handover.map(stripBullet).join(' — ');

  return {
    isAutoCompiled: true,
    headerMeta,
    attendanceTotals,
    attendanceRows,
    inspections,
    incidents,
    medical,
    handoverLine,
  };
}

interface DailyOperationalDigestCardsProps {
  generalNotes?: string;
  printMode?: boolean;
}

export function DailyOperationalDigestCards({
  generalNotes,
  printMode = false,
}: DailyOperationalDigestCardsProps) {
  const parsed = useMemo(
    () => parseDailyOperationalDigest(generalNotes),
    [generalNotes]
  );

  if (!generalNotes?.trim()) return null;

  if (!parsed) {
    return <StructuredNotesKeyValueCard notes={generalNotes} printMode={printMode} />;
  }

  return (
    <div dir="rtl" className="space-y-3.5">
      {/* Unified Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl bg-[#3B443B] text-white border border-[#2E362E]">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#4ADE80] shrink-0" />
          <h4 className="text-xs sm:text-sm font-extrabold text-white">
            ملخص التجميع الآلي لدورة العمليات اليومية
          </h4>
        </div>
        {parsed.headerMeta && (
          <span className="text-[11px] font-bold text-[#DCE5DD] font-mono-tabular">
            {parsed.headerMeta}
          </span>
        )}
      </div>

      {/* 4 Clean Separated Operational Cards / Tables */}
      <div
        className={`grid grid-cols-1 ${
          printMode ? 'gap-3' : 'xl:grid-cols-2 gap-3.5'
        }`}
      >
        {/* Card 1: ملخص تحضير الورديات */}
        <section className="print-avoid-break bg-white rounded-xl border border-[#D5DDD6] overflow-hidden flex flex-col">
          <div className="bg-[#F4F6F4] px-3.5 py-2.5 border-b border-[#D5DDD6] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-6 h-6 rounded-lg bg-[#3B443B] text-[#4ADE80] inline-flex items-center justify-center shrink-0">
                <Users className="w-3.5 h-3.5" />
              </span>
              <h5 className="text-xs sm:text-[13px] font-extrabold text-[#3B443B] truncate">
                ملخص تحضير الورديات
              </h5>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-bold text-[#3B443B] font-mono-tabular shrink-0">
              <span className="text-[#166534]">
                حضور: {parsed.attendanceTotals.present}
              </span>
              <span aria-hidden="true" className="text-[#CBD5CC]">
                ·
              </span>
              <span
                className={
                  Number(parsed.attendanceTotals.absent) > 0
                    ? 'text-rose-700'
                    : 'text-[#5A655A]'
                }
              >
                غياب: {parsed.attendanceTotals.absent}
              </span>
              <span aria-hidden="true" className="text-[#CBD5CC]">
                ·
              </span>
              <span className="text-amber-700">
                مرضية: {parsed.attendanceTotals.sickLeave}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-[#3B443B]/95 text-white">
                  <th className="px-3 py-2 text-start font-extrabold">الوردية</th>
                  <th className="px-2.5 py-2 text-center font-extrabold">الحضور</th>
                  <th className="px-2.5 py-2 text-center font-extrabold">التفصيل</th>
                  <th className="px-2.5 py-2 text-center font-extrabold">الغياب</th>
                  <th className="px-2.5 py-2 text-center font-extrabold">مرضية</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8EEE9]">
                {parsed.attendanceRows.length > 0 ? (
                  parsed.attendanceRows.map((row, idx) => (
                    <tr
                      key={idx}
                      className={idx % 2 === 1 ? 'bg-[#F9FBF9]' : 'bg-white'}
                    >
                      <td className="px-3 py-2 font-bold text-[#1F261F] whitespace-nowrap">
                        {row.shiftLabel}
                      </td>
                      <td className="px-2.5 py-2 text-center font-mono-tabular font-extrabold text-[#166534]">
                        {row.present}
                      </td>
                      <td className="px-2.5 py-2 text-center text-[11px] font-semibold text-[#5A655A] font-mono-tabular">
                        {row.autoManual}
                      </td>
                      <td
                        className={`px-2.5 py-2 text-center font-mono-tabular font-extrabold ${
                          Number(row.absent) > 0
                            ? 'text-rose-700'
                            : 'text-[#5A655A]'
                        }`}
                      >
                        {row.absent}
                      </td>
                      <td className="px-2.5 py-2 text-center font-mono-tabular font-bold text-amber-700">
                        {row.sickLeave}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-3 py-3 text-center text-[#5A655A] font-semibold"
                    >
                      لا توجد بيانات تحضير مسجلة لهذه الدورة.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Card 2: جولات تفتيش الطوابق */}
        <section className="print-avoid-break bg-white rounded-xl border border-[#D5DDD6] overflow-hidden flex flex-col">
          <div className="bg-[#F4F6F4] px-3.5 py-2.5 border-b border-[#D5DDD6] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-6 h-6 rounded-lg bg-[#3B443B] text-[#4ADE80] inline-flex items-center justify-center shrink-0">
                <ClipboardCheck className="w-3.5 h-3.5" />
              </span>
              <h5 className="text-xs sm:text-[13px] font-extrabold text-[#3B443B] truncate">
                جولات تفتيش الطوابق
              </h5>
            </div>
            <span className="text-xs font-extrabold font-mono-tabular text-[#166534]">
              نسبة الامتثال: {parsed.inspections.compliancePct}
            </span>
          </div>

          <div className="p-3.5 space-y-3 flex-1 flex flex-col justify-between">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-lg bg-[#F8FAF8] border border-[#E2E8E2] px-3 py-2">
                <p className="text-[10.5px] font-bold text-[#5A655A]">
                  إجمالي الجولات
                </p>
                <p className="text-lg font-extrabold font-mono-tabular text-[#3B443B] mt-0.5">
                  {parsed.inspections.totalTours}
                </p>
              </div>
              <div className="rounded-lg bg-[#F8FAF8] border border-[#E2E8E2] px-3 py-2">
                <p className="text-[10.5px] font-bold text-[#5A655A]">
                  الطوابق المغطاة
                </p>
                <p className="text-lg font-extrabold font-mono-tabular text-[#3B443B] mt-0.5">
                  {parsed.inspections.floorsCount}
                </p>
              </div>
              <div className="rounded-lg bg-[#EEFBF2] border border-[#BBF7D0] px-3 py-2">
                <p className="text-[10.5px] font-bold text-[#166534]">
                  بنود مطابقة
                </p>
                <p className="text-lg font-extrabold font-mono-tabular text-[#166534] mt-0.5">
                  {parsed.inspections.compliantItems}
                </p>
              </div>
              <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2">
                <p className="text-[10.5px] font-bold text-rose-700">
                  غير مطابقة
                </p>
                <p className="text-lg font-extrabold font-mono-tabular text-rose-700 mt-0.5">
                  {parsed.inspections.nonCompliantItems}
                </p>
              </div>
            </div>

            <div className="rounded-lg bg-[#F9FBF9] border border-[#E8EEE9] px-3 py-2 text-xs text-[#3B443B]">
              {Number(parsed.inspections.totalTours) > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-extrabold text-[#3B443B]">
                    الطوابق المشمولة بالتفتيش:
                  </span>
                  <span className="font-mono-tabular font-semibold text-[#1F261F]">
                    {parsed.inspections.floorsList}
                  </span>
                </div>
              ) : (
                <p className="font-semibold text-[#5A655A]">
                  {parsed.inspections.rawLine}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Card 3: البلاغات وصيانة أنظمة الحريق */}
        <section className="print-avoid-break bg-white rounded-xl border border-[#D5DDD6] overflow-hidden flex flex-col">
          <div className="bg-[#F4F6F4] px-3.5 py-2.5 border-b border-[#D5DDD6] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-6 h-6 rounded-lg bg-[#3B443B] text-[#4ADE80] inline-flex items-center justify-center shrink-0">
                <Flame className="w-3.5 h-3.5" />
              </span>
              <h5 className="text-xs sm:text-[13px] font-extrabold text-[#3B443B] truncate">
                البلاغات وصيانة أنظمة الحريق
              </h5>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-bold font-mono-tabular text-[#3B443B] shrink-0">
              <span>الإجمالي: {parsed.incidents.total}</span>
              <span aria-hidden="true" className="text-[#CBD5CC]">
                ·
              </span>
              <span>ميداني: {parsed.incidents.fieldCount}</span>
              <span aria-hidden="true" className="text-[#CBD5CC]">
                ·
              </span>
              <span className="text-rose-700">
                حريق: {parsed.incidents.fireCount}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto flex-1">
            {parsed.incidents.items.length > 0 ? (
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-[#3B443B]/95 text-white">
                    <th className="px-2.5 py-2 text-center font-extrabold w-8">
                      #
                    </th>
                    <th className="px-2.5 py-2 text-start font-extrabold w-24">
                      التصنيف
                    </th>
                    <th className="px-2.5 py-2 text-start font-extrabold">
                      تفاصيل البلاغ / العطل
                    </th>
                    <th className="px-2.5 py-2 text-center font-extrabold w-20">
                      الطابق
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EEE9]">
                  {parsed.incidents.items.map((item, idx) => (
                    <tr
                      key={idx}
                      className={idx % 2 === 1 ? 'bg-[#F9FBF9]' : 'bg-white'}
                    >
                      <td className="px-2.5 py-2 text-center font-mono-tabular font-bold text-[#5A655A]">
                        {item.index}
                      </td>
                      <td className="px-2.5 py-2 font-extrabold text-[#3B443B] whitespace-nowrap">
                        {item.track}
                      </td>
                      <td className="px-2.5 py-2 font-semibold text-[#1F261F] leading-snug">
                        {item.title}
                      </td>
                      <td className="px-2.5 py-2 text-center font-mono-tabular font-bold text-[#3B443B] whitespace-nowrap">
                        {item.floor}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="px-3.5 py-4 text-xs font-semibold text-[#5A655A] text-center">
                {parsed.incidents.emptyMessage}
              </div>
            )}
          </div>
        </section>

        {/* Card 4: الحالات الإسعافية والطبية */}
        <section className="print-avoid-break bg-white rounded-xl border border-[#D5DDD6] overflow-hidden flex flex-col">
          <div className="bg-[#F4F6F4] px-3.5 py-2.5 border-b border-[#D5DDD6] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-6 h-6 rounded-lg bg-[#3B443B] text-[#4ADE80] inline-flex items-center justify-center shrink-0">
                <HeartPulse className="w-3.5 h-3.5" />
              </span>
              <h5 className="text-xs sm:text-[13px] font-extrabold text-[#3B443B] truncate">
                الحالات الإسعافية والطبية
              </h5>
            </div>
            <div className="flex items-center gap-2 text-[11px] font-bold font-mono-tabular text-[#3B443B] shrink-0">
              <span>الإجمالي: {parsed.medical.total}</span>
              <span aria-hidden="true" className="text-[#CBD5CC]">
                ·
              </span>
              <span
                className={
                  Number(parsed.medical.transfers) > 0
                    ? 'text-rose-700'
                    : 'text-[#5A655A]'
                }
              >
                نقل: {parsed.medical.transfers}
              </span>
              <span aria-hidden="true" className="text-[#CBD5CC]">
                ·
              </span>
              <span className="text-[#166534]">
                بالموقع: {parsed.medical.firstAid}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto flex-1">
            {parsed.medical.items.length > 0 ? (
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-[#3B443B]/95 text-white">
                    <th className="px-2.5 py-2 text-center font-extrabold w-8">
                      #
                    </th>
                    <th className="px-2.5 py-2 text-start font-extrabold">
                      نوع الحالة
                    </th>
                    <th className="px-2.5 py-2 text-start font-extrabold">
                      الموقع
                    </th>
                    <th className="px-2.5 py-2 text-start font-extrabold">
                      الإجراء المتخذ
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8EEE9]">
                  {parsed.medical.items.map((item, idx) => (
                    <tr
                      key={idx}
                      className={idx % 2 === 1 ? 'bg-[#F9FBF9]' : 'bg-white'}
                    >
                      <td className="px-2.5 py-2 text-center font-mono-tabular font-bold text-[#5A655A]">
                        {item.index}
                      </td>
                      <td className="px-2.5 py-2 font-extrabold text-[#1F261F]">
                        {item.caseLabel}
                      </td>
                      <td className="px-2.5 py-2 font-semibold text-[#3B443B]">
                        {item.location}
                      </td>
                      <td className="px-2.5 py-2 font-semibold text-[#166534]">
                        {item.action}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="px-3.5 py-4 text-xs font-semibold text-[#5A655A] text-center">
                {parsed.medical.emptyMessage}
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Optional Shift Custody Handover Summary Strip */}
      {parsed.handoverLine && (
        <div className="print-avoid-break rounded-xl bg-[#F8FAF8] border border-[#D5DDD6] px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[#3B443B]">
          <span className="w-6 h-6 rounded-lg bg-[#3B443B] text-[#4ADE80] inline-flex items-center justify-center shrink-0 mt-0.5">
            <Radio className="w-3.5 h-3.5" />
          </span>
          <div className="min-w-0">
            <span className="font-extrabold text-[#3B443B] me-1.5">
              تسليم العهدة والوردية (جوال القسم واللاسلكي):
            </span>
            <span className="font-semibold text-[#1F261F]">
              {parsed.handoverLine}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Cleanly formats structured key: value multi-line report notes (used in Field Reports & Final Approvals)
 * into a scannable executive key-value grid instead of a dense plain-text block.
 */
export function StructuredNotesKeyValueCard({
  notes,
  printMode = false,
}: {
  notes?: string;
  printMode?: boolean;
}) {
  const rows = useMemo(() => {
    const raw = (notes || '').trim();
    if (!raw) return [];
    const lines = raw
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const kvPairs: Array<{ label: string; value: string }> = [];
    for (const line of lines) {
      const idx = line.indexOf(':');
      if (idx > 1 && idx < 42) {
        const label = line.slice(0, idx).replace(/^[•\-*]\s*/, '').trim();
        const value = line.slice(idx + 1).trim();
        if (label && value) {
          kvPairs.push({ label, value });
          continue;
        }
      }
      return [];
    }
    return kvPairs.length >= 2 ? kvPairs : [];
  }, [notes]);

  if (!notes?.trim()) return null;

  if (rows.length === 0) {
    return (
      <div
        className={`rounded-xl border border-[#D5DDD6] bg-[#F8FAF8] px-3.5 py-3 text-xs sm:text-sm text-[#1F261F] leading-relaxed whitespace-pre-line ${
          printMode ? 'print-avoid-break' : ''
        }`}
      >
        {notes}
      </div>
    );
  }

  return (
    <div
      dir="rtl"
      className={`rounded-xl border border-[#D5DDD6] bg-white overflow-hidden ${
        printMode ? 'print-avoid-break' : ''
      }`}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 divide-[#E8EEE9]">
        {rows.map((row, idx) => (
          <div
            key={idx}
            className="px-3.5 py-2 border-b border-[#E8EEE9] last:border-b-0 flex flex-col gap-0.5 odd:sm:border-e odd:sm:border-[#E8EEE9]"
          >
            <span className="text-[11px] font-extrabold text-[#5A655A]">
              {row.label}
            </span>
            <span className="text-xs font-bold text-[#1F261F] leading-snug">
              {row.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
