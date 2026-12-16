import { getSeverityLabel, getStatusLabel, localizeAreaLabel } from '../i18n';
import type { HseReport, Language } from '../types';
import { formatMakkahTimestamp } from './makkahTime';
import { sanitizeCsvCell } from './security';

const escapeCsvCell = sanitizeCsvCell;

export function downloadReportsCsv(
  reports: HseReport[],
  lang: Language,
  filenamePrefix = 'pullman-zamzam-hse-reports'
): void {
  const headers =
    lang === 'ar'
      ? [
          'رقم التقرير',
          'النوع',
          'العنوان',
          'الطابق',
          'الموقع (Zone)',
          'المنطقة',
          'الخطورة',
          'الحالة',
          'مُعد التقرير',
          'معتمد من المشرف',
          'ملاحظات المشرف',
          'التاريخ',
        ]
      : [
          'Report ID',
          'Category',
          'Title',
          'Floor',
          'Location (Zone)',
          'Area',
          'Severity',
          'Status',
          'Prepared By',
          'Reviewed By',
          'Supervisor Notes',
          'Created At',
        ];

  const rows = reports.map((r) => [
    r.id,
    r.category,
    r.title,
    r.floor,
    r.locationZone || '—',
    localizeAreaLabel(lang, r.area),
    getSeverityLabel(lang, r.severity),
    getStatusLabel(lang, r.status),
    r.createdByName,
    r.reviewedByName || '—',
    r.supervisorNotes || '—',
    formatMakkahTimestamp(r.createdAt),
  ]);

  const csvBody = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ].join('\r\n');

  // UTF-8 BOM ensures Arabic text renders cleanly in Excel
  const blob = new Blob(['\uFEFF' + csvBody], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
