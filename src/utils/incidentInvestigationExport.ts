import type {
  HseReport,
  IncidentAreaManagerStatus,
  IncidentInvestigationCategory,
  IncidentInvestigationData,
  IncidentPpeStatus,
} from '../types';
import { formatMakkahTimestamp } from './makkahTime';
import {
  drawPullmanFooterBar,
  drawPullmanSplitEmblem,
} from './pullmanCardEngine';
import { isIncidentInvestigationReturned } from './supervisorReview';

export function getIncidentCategoryLabelAr(
  category: IncidentInvestigationCategory
): string {
  switch (category) {
    case 'guest':
      return 'نزيل';
    case 'staff':
      return 'موظف';
    case 'visitor':
      return 'زائر';
    case 'property_damage':
      return 'تلفيات منشأة';
  }
}

export function getIncidentCategoryBadgeStyle(
  _category: IncidentInvestigationCategory
): string {
  return 'bg-[#EEF2F0] text-[#1F3A31] border-[#C8D4CE]';
}

export function getPpeStatusLabelAr(status?: IncidentPpeStatus): string {
  switch (status) {
    case 'yes':
      return 'نعم';
    case 'no':
      return 'لا';
    case 'not_applicable':
      return 'لا ينطبق';
    default:
      return '—';
  }
}

export function getYesNoAr(val?: boolean): string {
  if (val === true) return 'نعم';
  if (val === false) return 'لا';
  return '—';
}

export function getAreaManagerStatusLabelAr(
  status?: IncidentAreaManagerStatus
): string {
  switch (status) {
    case 'present_on_site':
      return 'متواجد بالموقع';
    case 'contacted_by_phone':
      return 'تم التواصل هاتفياً';
    case 'not_present':
      return 'غير متواجد';
    default:
      return '—';
  }
}

export function formatInvestigationFloorLabelAr(floor?: string): string {
  const f = (floor || '').trim();
  if (!f) return '—';
  if (f === 'G') return 'الأرضي / البهو (G)';
  if (f === 'M') return 'الميزانين (M)';
  if (f === 'P') return 'البوديوم (P)';
  return `الطابق ${f}`;
}

export function formatInvestigationFullLocationAr(
  inv: Pick<IncidentInvestigationData, 'facilityType' | 'incidentLocation'>,
  fallbackArea?: string
): string {
  const facility = (inv.facilityType || '').trim();
  const detail = (inv.incidentLocation || fallbackArea || '').trim();
  if (facility && detail) {
    if (detail.includes(facility)) return detail;
    return `${facility} — ${detail}`;
  }
  return facility || detail || '—';
}

export function buildInvestigationSummaryNotes(
  data: IncidentInvestigationData
): string {
  const fullLocation = formatInvestigationFullLocationAr(data);
  const lines: string[] = [
    `المسار الرئيسي: تقرير التحقيق في الحادث`,
    `حالة الحادثة: ${getIncidentCategoryLabelAr(data.incidentCategory)}`,
    ...(data.incidentType ? [`نوع الحادث: ${data.incidentType}`] : []),
    ...(data.linkedMedicalCaseId
      ? [`الحالة الإسعافية المرتبطة: ${data.linkedMedicalCaseId}`]
      : []),
    `تاريخ ووقت الحادث: ${data.incidentDate || '—'} — ${data.incidentTime || '—'} (بتوقيت مكة)`,
    `موقع الحادثة: ${fullLocation}`,
    `القسم المسؤول عن المنطقة: ${data.responsibleDepartment || '—'}`,
  ];

  if (data.incidentCategory !== 'property_damage') {
    if (data.injuredFullName) {
      lines.push(`اسم الشخص المصاب: ${data.injuredFullName}`);
    }
    if (data.incidentCategory === 'guest' && data.roomNumber) {
      lines.push(`رقم الغرفة: ${data.roomNumber}`);
    }
    if (data.incidentCategory === 'staff' && data.employeeId) {
      lines.push(
        `الرقم الوظيفي: ${data.employeeId}${data.employeeDepartment ? ` — القسم: ${data.employeeDepartment}` : ''}`
      );
    }
    if (data.injuryType) {
      lines.push(`نوع الإصابة: ${data.injuryType}`);
    }
  } else if (data.propertyDamageSummary) {
    lines.push(`ملخص تلفيات المنشأة: ${data.propertyDamageSummary}`);
  }

  if (
    data.areaManagerStatus ||
    data.areaManagerName ||
    data.areaManagerStatement
  ) {
    const statusText = getAreaManagerStatusLabelAr(data.areaManagerStatus);
    const mgrParts = [
      `أقوال مسؤول المكان: ${statusText}`,
      data.areaManagerName ? `الاسم: ${data.areaManagerName}` : '',
      data.areaManagerRoleDept ? `القسم/الصفة: ${data.areaManagerRoleDept}` : '',
      data.areaManagerStatement ? `الإفادة: ${data.areaManagerStatement}` : '',
    ].filter(Boolean);
    lines.push(mgrParts.join(' | '));
  }

  if (data.detailedDescription) {
    lines.push(`وصف الحادث: ${data.detailedDescription}`);
  }
  if (data.directCause) {
    lines.push(`السبب المباشر: ${data.directCause}`);
  }
  if (data.rootCause) {
    lines.push(`السبب الجذري: ${data.rootCause}`);
  }
  if (data.immediateAction) {
    lines.push(`الإجراء الفوري: ${data.immediateAction}`);
  }
  if (data.preventiveAction) {
    lines.push(`الإجراء الوقائي: ${data.preventiveAction}`);
  }

  return lines.join('\n');
}

function loadCanvasImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapRtlLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = (text || '—').split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }

  return lines.length > 0 ? lines : ['—'];
}

interface ExportSectionBlock {
  number: string;
  title: string;
  fields: Array<{ label: string; value: string; fullWidth?: boolean }>;
}

function buildExportSections(
  report: HseReport,
  inv: IncidentInvestigationData
): ExportSectionBlock[] {
  const sections: ExportSectionBlock[] = [];

  // 1. General info
  const fullLocation = formatInvestigationFullLocationAr(inv, report.area);
  const sec1Fields: Array<{ label: string; value: string; fullWidth?: boolean }> = [
    { label: 'حالة الحادثة', value: getIncidentCategoryLabelAr(inv.incidentCategory) },
    { label: 'الطابق / المستوى', value: formatInvestigationFloorLabelAr(report.floor) },
    { label: 'تاريخ الحادث', value: inv.incidentDate || '—' },
    { label: 'وقت الحادث (بتوقيت مكة)', value: inv.incidentTime || '—' },
  ];
  if (inv.incidentType) {
    sec1Fields.push({ label: 'نوع الحادث', value: inv.incidentType });
  }
  if (inv.linkedMedicalCaseId) {
    sec1Fields.push({
      label: 'الحالة الإسعافية المرتبطة',
      value: inv.linkedMedicalCaseId,
    });
  }
  sec1Fields.push(
    {
      label: 'نوع الموقع والموقع الدقيق',
      value: fullLocation,
      fullWidth: true,
    },
    {
      label: 'القسم المسؤول عن المنطقة',
      value: inv.responsibleDepartment || '—',
      fullWidth: true,
    }
  );
  sections.push({
    number: '1',
    title: 'معلومات عامة عن الحادثة',
    fields: sec1Fields,
  });

  // 2. Injured person (hidden if property_damage) OR property damage focus
  if (inv.incidentCategory === 'property_damage') {
    sections.push({
      number: '2',
      title: 'تفاصيل تلفيات المنشأة والممتلكات المتضررة',
      fields: [
        {
          label: 'وصف التلفيات والممتلكات المتضررة',
          value: inv.propertyDamageSummary || '—',
          fullWidth: true,
        },
        {
          label: 'الموقع / الأصل المتضرر',
          value: inv.damagedAssetArea || inv.incidentLocation || '—',
        },
        {
          label: 'الجهة أو الطرف المتسبب (إن وجد)',
          value: inv.responsibleOrCausingParty || '—',
        },
      ],
    });
  } else {
    const sec2Fields: Array<{ label: string; value: string; fullWidth?: boolean }> = [
      { label: 'الاسم الكامل', value: inv.injuredFullName || '—' },
      { label: 'رقم التواصل', value: inv.contactPhone || '—' },
    ];

    if (inv.incidentCategory === 'guest') {
      sec2Fields.push(
        { label: 'رقم الغرفة', value: inv.roomNumber || '—' },
        { label: 'الجنسية', value: inv.nationality || '—' },
        {
          label: 'إشعار مدير المناوبة وعلاقات النزلاء (Duty Manager / Front Office)',
          value: inv.dutyManagerFrontOfficeNotified
            ? 'تم الإشعار والتنسيق ✓'
            : 'لم يتم الإشعار',
          fullWidth: true,
        }
      );
    } else if (inv.incidentCategory === 'staff') {
      sec2Fields.push(
        { label: 'الرقم الوظيفي', value: inv.employeeId || '—' },
        { label: 'القسم', value: inv.employeeDepartment || '—' },
        {
          label: 'ارتداء معدات الوقاية الشخصية (PPE)',
          value: getPpeStatusLabelAr(inv.ppeWorn),
        },
        {
          label: 'إشعار الموارد البشرية (HR)',
          value: inv.hrNotified ? 'تم إشعار الموارد البشرية ✓' : 'لم يتم الإشعار',
        }
      );
    } else {
      sec2Fields.push({ label: 'الجنسية', value: inv.nationality || '—' });
    }

    sec2Fields.push(
      { label: 'نوع الإصابة', value: inv.injuryType || '—', fullWidth: true },
      {
        label: 'الإسعافات الأولية في الموقع',
        value: getYesNoAr(inv.firstAidOnSite),
      },
      {
        label: 'استدعاء الإسعاف الخارجي',
        value: getYesNoAr(inv.externalAmbulanceCalled),
      },
      {
        label: 'نقل المصاب إلى المستشفى',
        value:
          inv.transferredToHospital && inv.hospitalName
            ? `نعم — ${inv.hospitalName}`
            : getYesNoAr(inv.transferredToHospital),
        fullWidth: true,
      }
    );

    sections.push({
      number: '2',
      title: 'بيانات الشخص المصاب',
      fields: sec2Fields,
    });
  }

  // 3. Witnesses & optional Area Manager Statement
  const witnesses = (inv.witnesses || []).filter(
    (w) => w.name || w.phone || w.role
  );
  const sec3Fields: Array<{ label: string; value: string; fullWidth?: boolean }> =
    witnesses.length > 0
      ? witnesses.map((w, idx) => ({
          label: `الشاهد ${idx + 1}`,
          value: `${w.name || '—'} | الصفة: ${w.role || '—'} | التواصل: ${w.phone || '—'}`,
          fullWidth: true,
        }))
      : [{ label: 'الشهود', value: 'لا يوجد شهود مسجلون', fullWidth: true }];

  if (
    inv.areaManagerStatus ||
    inv.areaManagerName ||
    inv.areaManagerRoleDept ||
    inv.areaManagerStatement
  ) {
    sec3Fields.push({
      label: 'أقوال مسؤول المكان — الحالة',
      value: getAreaManagerStatusLabelAr(inv.areaManagerStatus),
      fullWidth: inv.areaManagerStatus === 'not_present',
    });
    if (inv.areaManagerStatus !== 'not_present') {
      if (inv.areaManagerName || inv.areaManagerRoleDept) {
        sec3Fields.push({
          label: 'مسؤول المكان والقسم / الصفة',
          value: [inv.areaManagerName, inv.areaManagerRoleDept]
            .filter(Boolean)
            .join(' — '),
        });
      }
      if (inv.areaManagerStatement) {
        sec3Fields.push({
          label: 'إفادة مسؤول المكان',
          value: inv.areaManagerStatement,
          fullWidth: true,
        });
      }
    }
  }

  sections.push({
    number: '3',
    title: 'بيانات الشهود وأقوال مسؤول المكان (إن وجد)',
    fields: sec3Fields,
  });

  // 4. Description & Evidence
  sections.push({
    number: '4',
    title: 'وصف الحادث والأدلة',
    fields: [
      {
        label: 'وصف تفصيلي للحادث وكيفية وقوعه ومن كان متواجداً',
        value: inv.detailedDescription || '—',
        fullWidth: true,
      },
      { label: 'مراقبة كاميرات (CCTV)', value: getYesNoAr(inv.cctvAvailable) },
      {
        label: 'صور فوتوغرافية للموقع',
        value: inv.sitePhotosAvailable
          ? `نعم (${inv.sitePhotosCount || report.photos.length} صورة)`
          : 'لا',
      },
      {
        label: 'وجود لوحات تحذيرية',
        value: getYesNoAr(inv.warningSignsPresent),
      },
      { label: 'أدلة أخرى', value: inv.otherEvidence || 'لا يوجد' },
    ],
  });

  // 5. Root cause analysis
  sections.push({
    number: '5',
    title: 'تحليل الأسباب الجذرية',
    fields: [
      {
        label: 'السبب المباشر للحادث',
        value: inv.directCause || '—',
        fullWidth: true,
      },
      {
        label: 'السبب الجذري للحادث',
        value: inv.rootCause || '—',
        fullWidth: true,
      },
    ],
  });

  // 6. Corrective & preventive actions
  sections.push({
    number: '6',
    title: 'الإجراءات التصحيحية والوقائية',
    fields: [
      {
        label: 'الإجراء الفوري لتأمين الموقع',
        value: inv.immediateAction || '—',
        fullWidth: true,
      },
      {
        label: 'الإجراء الوقائي لمنع تكراره مستقبلاً',
        value: inv.preventiveAction || '—',
        fullWidth: true,
      },
    ],
  });

  return sections;
}

/**
 * Generates a crisp high-DPI PNG image of the official Pullman Zamzam Makkah
 * Incident Investigation Report card (#133A2A emerald header, all 7 sections,
 * compressed photos, and approval signatures/stamps).
 */
export async function renderIncidentInvestigationCardBlob(
  report: HseReport
): Promise<Blob | null> {
  const inv = report.investigationData;
  if (!inv) return null;

  const WIDTH = 1240;
  const PADDING = 44;
  const INNER_W = WIDTH - PADDING * 2;
  const COL_GAP = 16;
  const HALF_W = (INNER_W - COL_GAP) / 2;
  const FONT = '"Cairo", "Tajawal", "Segoe UI", Tahoma, Arial, sans-serif';

  // Measure height dynamically first
  const measureCanvas = document.createElement('canvas');
  measureCanvas.width = WIDTH;
  measureCanvas.height = 100;
  const mctx = measureCanvas.getContext('2d');
  if (!mctx) return null;

  const sections = buildExportSections(report, inv);
  const loadedPhotos = (
    await Promise.all((report.photos || []).slice(0, 4).map(loadCanvasImage))
  ).filter((img): img is HTMLImageElement => Boolean(img));
  const supSigImg = await loadCanvasImage(
    report.supervisorSignature || inv.supervisorSignature || ''
  );
  const mgrSigImg = await loadCanvasImage(
    report.managerSignature || inv.managerSignature || ''
  );

  type LayoutRow =
    | { kind: 'full'; label: string; lines: string[]; height: number }
    | {
        kind: 'pair';
        right: { label: string; lines: string[] };
        left?: { label: string; lines: string[] };
        height: number;
      };

  const laidOutSections = sections.map((sec) => {
    const rows: LayoutRow[] = [];
    let i = 0;
    while (i < sec.fields.length) {
      const f = sec.fields[i];
      if (f.fullWidth) {
        mctx.font = `600 18px ${FONT}`;
        const lines = wrapRtlLines(mctx, f.value, INNER_W - 44);
        const h = Math.max(66, 36 + lines.length * 26 + 14);
        rows.push({ kind: 'full', label: f.label, lines, height: h });
        i += 1;
      } else {
        const next = sec.fields[i + 1];
        const hasLeft = Boolean(next && !next.fullWidth);
        mctx.font = `600 18px ${FONT}`;
        const rLines = wrapRtlLines(mctx, f.value, HALF_W - 36);
        const lLines = hasLeft
          ? wrapRtlLines(mctx, next.value, HALF_W - 36)
          : [];
        const maxLines = Math.max(rLines.length, lLines.length, 1);
        const h = Math.max(68, 36 + maxLines * 26 + 14);
        rows.push({
          kind: 'pair',
          right: { label: f.label, lines: rLines },
          left: hasLeft ? { label: next.label, lines: lLines } : undefined,
          height: h,
        });
        i += hasLeft ? 2 : 1;
      }
    }
    const totalSecHeight =
      52 + rows.reduce((sum, r) => sum + r.height + 10, 0) + 12;
    return { ...sec, rows, totalSecHeight };
  });

  const HEADER_H = 204;
  const PHOTOS_H =
    loadedPhotos.length > 0
      ? 62 + Math.ceil(loadedPhotos.length / 2) * 230 + 24
      : 0;
  const APPROVAL_H = 290;
  const FOOTER_H = 82;

  const sectionsTotalH = laidOutSections.reduce(
    (sum, s) => sum + s.totalSecHeight + 18,
    0
  );
  const TOTAL_H =
    PADDING + HEADER_H + 24 + sectionsTotalH + PHOTOS_H + APPROVAL_H + FOOTER_H + PADDING;

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = Math.ceil(TOTAL_H);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.direction = 'rtl';
  ctx.fillStyle = '#F4F6F4';
  ctx.fillRect(0, 0, WIDTH, canvas.height);

  // Outer card sheet
  drawRoundedRect(ctx, PADDING - 12, PADDING - 12, INNER_W + 24, canvas.height - (PADDING - 12) * 2, 22);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#CBD5CE';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Approved Official Pullman Zamzam Makkah Dark Olive Header (#47524A)
  let y = PADDING;
  drawRoundedRect(ctx, PADDING, y, INNER_W, HEADER_H, 18);
  ctx.fillStyle = '#47524A';
  ctx.fill();

  // Approved Emerald (#15803D) accent divider inside header
  ctx.fillStyle = '#15803D';
  ctx.fillRect(PADDING + 24, y + HEADER_H - 6, INNER_W - 48, 5);

  // Right side: Official hotel title & report title
  ctx.textAlign = 'right';
  ctx.fillStyle = '#BBF7D0';
  ctx.font = `800 18px ${FONT}`;
  ctx.fillText(
    'فندق بولمان زمزم مكة — إدارة السلامة والصحة المهنية',
    PADDING + INNER_W - 28,
    y + 44
  );

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 32px ${FONT}`;
  ctx.fillText('تقرير التحقيق في الحادث', PADDING + INNER_W - 28, y + 92);

  ctx.fillStyle = '#DCE5DD';
  ctx.font = `700 14.5px "Plus Jakarta Sans", ${FONT}`;
  ctx.fillText(
    'OFFICIAL INCIDENT INVESTIGATION REPORT — PULLMAN ZAMZAM MAKKAH',
    PADDING + INNER_W - 28,
    y + 124
  );

  // Category pill & status inside header (right)
  const catText = `حالة الحادثة: ${getIncidentCategoryLabelAr(inv.incidentCategory)}`;
  ctx.font = `700 15px ${FONT}`;
  const catW = ctx.measureText(catText).width + 32;
  drawRoundedRect(ctx, PADDING + INNER_W - 28 - catW, y + 144, catW, 34, 10);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(catText, PADDING + INNER_W - 44, y + 167);

  const isApproved =
    report.status === 'approved' || Boolean(report.managerApprovedAt);
  const isReturned = !isApproved && isIncidentInvestigationReturned(report);
  const statusLabel = isApproved
    ? 'معتمد نهائياً ✓'
    : isReturned
      ? 'معاد للتعديل'
      : 'بانتظار اعتماد مدير السلامة';
  ctx.font = `800 14.5px ${FONT}`;
  const statusW = ctx.measureText(statusLabel).width + 34;
  const statusX = PADDING + INNER_W - 28 - catW - 12 - statusW;
  drawRoundedRect(ctx, statusX, y + 144, statusW, 34, 10);
  ctx.fillStyle = isApproved ? '#15803D' : isReturned ? '#BE123C' : '#9A5B04';
  ctx.fill();
  ctx.strokeStyle = isApproved
    ? 'rgba(134,239,172,0.7)'
    : isReturned
      ? 'rgba(253,164,175,0.75)'
      : 'rgba(231,210,163,0.5)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.fillText(statusLabel, statusX + statusW / 2, y + 166);

  // Left side of header: Official Pullman Zamzam Makkah Logo Lockup + REF Pill
  ctx.save();
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `400 40px "Plus Jakarta Sans", system-ui, sans-serif`;
  let wx = PADDING + 28;
  for (const ch of 'pullman') {
    ctx.fillText(ch, wx, y + 66);
    wx += ctx.measureText(ch).width + 2.2;
  }
  drawPullmanSplitEmblem(ctx, wx + 32, y + 54, 26, '#86EFAC');

  ctx.font = `700 13.5px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillStyle = '#EDF2EE';
  const enSub = 'ZAMZAM MAKKAH';
  ctx.fillText(enSub, PADDING + 30, y + 96);
  const enSubW = ctx.measureText(enSub).width;
  ctx.fillStyle = '#86EFAC';
  ctx.fillText(' | ', PADDING + 30 + enSubW, y + 96);
  const pipeW = ctx.measureText(' | ').width;
  ctx.fillStyle = '#EDF2EE';
  ctx.font = `700 14px ${FONT}`;
  ctx.fillText('زمزم مكة', PADDING + 30 + enSubW + pipeW, y + 96);

  // Reference ID pill underneath logo lockup
  drawRoundedRect(ctx, PADDING + 28, y + 114, 285, 58, 12);
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(134,239,172,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#BBF7D0';
  ctx.font = `700 12.5px ${FONT}`;
  ctx.fillText('الرقم المرجعي للتحقيق · REF:', PADDING + 44, y + 135);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 20px "IBM Plex Mono", ${FONT}`;
  ctx.fillText(`REF: ${report.id}`, PADDING + 44, y + 161);
  ctx.restore();

  y += HEADER_H + 24;

  // Draw all sections
  for (const sec of laidOutSections) {
    // Unified Pullman Neutral Section Header Bar
    drawRoundedRect(ctx, PADDING, y, INNER_W, 44, 10);
    ctx.fillStyle = '#F4F6F4';
    ctx.fill();
    ctx.strokeStyle = '#CBD5CE';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Number badge on right
    ctx.fillStyle = '#47524A';
    drawRoundedRect(ctx, PADDING + INNER_W - 40, y + 7, 30, 30, 8);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.font = `800 16px ${FONT}`;
    ctx.fillText(sec.number, PADDING + INNER_W - 25, y + 28);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#47524A';
    ctx.font = `800 19px ${FONT}`;
    ctx.fillText(sec.title, PADDING + INNER_W - 52, y + 29);

    y += 52;

    for (const row of sec.rows) {
      if (row.kind === 'full') {
        drawRoundedRect(ctx, PADDING, y, INNER_W, row.height, 10);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = '#CBD5CE';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.textAlign = 'right';
        ctx.fillStyle = '#47524A';
        ctx.font = `700 14px ${FONT}`;
        ctx.fillText(row.label, PADDING + INNER_W - 18, y + 24);

        ctx.fillStyle = '#1F2922';
        ctx.font = `600 18px ${FONT}`;
        let ly = y + 50;
        for (const line of row.lines) {
          ctx.fillText(line, PADDING + INNER_W - 18, ly);
          ly += 26;
        }
      } else {
        // Right box
        const rx = PADDING + HALF_W + COL_GAP;
        drawRoundedRect(ctx, rx, y, HALF_W, row.height, 10);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = '#CBD5CE';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.textAlign = 'right';
        ctx.fillStyle = '#47524A';
        ctx.font = `700 14px ${FONT}`;
        ctx.fillText(row.right.label, rx + HALF_W - 16, y + 24);

        ctx.fillStyle = '#1F2922';
        ctx.font = `600 18px ${FONT}`;
        let rly = y + 50;
        for (const line of row.right.lines) {
          ctx.fillText(line, rx + HALF_W - 16, rly);
          rly += 26;
        }

        // Left box
        if (row.left) {
          const lx = PADDING;
          drawRoundedRect(ctx, lx, y, HALF_W, row.height, 10);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.strokeStyle = '#CBD5CE';
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.textAlign = 'right';
          ctx.fillStyle = '#47524A';
          ctx.font = `700 14px ${FONT}`;
          ctx.fillText(row.left.label, lx + HALF_W - 16, y + 24);

          ctx.fillStyle = '#1F2922';
          ctx.font = `600 18px ${FONT}`;
          let lly = y + 50;
          for (const line of row.left.lines) {
            ctx.fillText(line, lx + HALF_W - 16, lly);
            lly += 26;
          }
        }
      }

      y += row.height + 10;
    }

    y += 18;
  }

  // Photos section if present
  if (loadedPhotos.length > 0) {
    drawRoundedRect(ctx, PADDING, y, INNER_W, 44, 10);
    ctx.fillStyle = '#EEF2F0';
    ctx.fill();
    ctx.textAlign = 'right';
    ctx.fillStyle = '#1F3A31';
    ctx.font = `800 18px ${FONT}`;
    ctx.fillText(
      `الصور الفوتوغرافية المرفقة للموقع (${loadedPhotos.length})`,
      PADDING + INNER_W - 18,
      y + 29
    );
    y += 56;

    const photoW = (INNER_W - 18) / 2;
    const photoH = 212;
    loadedPhotos.forEach((img, idx) => {
      const col = idx % 2;
      const rowIdx = Math.floor(idx / 2);
      const px = col === 0 ? PADDING + photoW + 18 : PADDING;
      const py = y + rowIdx * (photoH + 18);
      ctx.save();
      drawRoundedRect(ctx, px, py, photoW, photoH, 12);
      ctx.clip();
      const scale = Math.max(photoW / img.width, photoH / img.height);
      const dw = img.width * scale;
      const dh = img.height * scale;
      ctx.drawImage(img, px + (photoW - dw) / 2, py + (photoH - dh) / 2, dw, dh);
      ctx.restore();
      drawRoundedRect(ctx, px, py, photoW, photoH, 12);
      ctx.strokeStyle = '#CED7D2';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    });

    y += Math.ceil(loadedPhotos.length / 2) * (photoH + 18) + 12;
  }

  // Section 7: Signatures & Approvals
  drawRoundedRect(ctx, PADDING, y, INNER_W, 44, 10);
  ctx.fillStyle = '#47524A';
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'right';
  ctx.font = `800 19px ${FONT}`;
  ctx.fillText('7- الاعتماد والتوقيع الرسمي', PADDING + INNER_W - 20, y + 29);
  y += 56;

  const boxW = (INNER_W - 28) / 3;
  const boxH = 212;
  const boxes = [
    {
      x: PADDING + (boxW + 14) * 2,
      title: 'معد التقرير',
      name: inv.preparerName || report.createdByName || '—',
      role: inv.preparerRoleAr || 'مشرف السلامة',
      time: inv.preparedDateMakkah || formatMakkahTimestamp(report.createdAt, true),
      sig: null as HTMLImageElement | null,
      stamped: true,
      accent: '#47524A',
    },
    {
      x: PADDING + boxW + 14,
      title: 'مشرف الوردية (التحقق)',
      name:
        inv.supervisorVerifiedBy ||
        report.reviewedByName ||
        report.supervisorStamp?.approverName ||
        '—',
      role: 'مشرف وردية السلامة',
      time:
        inv.supervisorVerifiedAt ||
        (report.reviewedAt ? formatMakkahTimestamp(report.reviewedAt, true) : '—'),
      sig: supSigImg,
      stamped: Boolean(inv.supervisorVerifiedBy || report.reviewedByName || report.supervisorStamp),
      accent: '#47524A',
    },
    {
      x: PADDING,
      title: 'مدير السلامة (الاعتماد النهائي)',
      name: isApproved
        ? inv.managerApprovedBy || report.managerApprovedBy || 'محمد العصيمي — مدير السلامة'
        : isReturned
          ? 'معاد للتصحيح من مدير السلامة'
          : 'بانتظار اعتماد مدير السلامة',
      role: 'محمد العصيمي — مدير السلامة',
      time: isApproved
        ? inv.managerApprovedAt ||
          (report.managerApprovedAt
            ? formatMakkahTimestamp(report.managerApprovedAt, true)
            : '—')
        : isReturned
          ? report.managerReturnedAt
            ? formatMakkahTimestamp(report.managerReturnedAt, true)
            : 'معاد للتصحيح'
          : 'غير مختوم بعد',
      sig: isReturned ? null : mgrSigImg,
      stamped: isApproved,
      accent: isApproved ? '#15803D' : isReturned ? '#BE123C' : '#9A5B04',
    },
  ];

  for (const b of boxes) {
    drawRoundedRect(ctx, b.x, y, boxW, boxH, 12);
    ctx.fillStyle = b.stamped ? '#F4F6F4' : '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = b.stamped ? '#86EFAC' : '#CBD5CE';
    ctx.lineWidth = b.stamped ? 1.8 : 1;
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.fillStyle = b.accent;
    ctx.font = `800 15px ${FONT}`;
    ctx.fillText(b.title, b.x + boxW - 14, y + 28);

    ctx.fillStyle = '#1F2922';
    ctx.font = `800 17px ${FONT}`;
    ctx.fillText(b.name, b.x + boxW - 14, y + 58);

    ctx.fillStyle = '#5C6960';
    ctx.font = `600 13px ${FONT}`;
    ctx.fillText(b.time, b.x + boxW - 14, y + 82);

    if (b.sig) {
      const sw = Math.min(boxW - 32, 220);
      const sh = 74;
      ctx.drawImage(b.sig, b.x + (boxW - sw) / 2, y + 102, sw, sh);
    } else if (b.stamped) {
      drawRoundedRect(ctx, b.x + 18, y + 124, boxW - 36, 44, 10);
      ctx.fillStyle = '#ECFDF5';
      ctx.fill();
      ctx.strokeStyle = '#86EFAC';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#15803D';
      ctx.font = `800 14px ${FONT}`;
      ctx.fillText('تم التحقق والاعتماد الإلكتروني ✓', b.x + boxW / 2, y + 152);
    }
  }

  y += boxH + 22;

  // Official Pullman Zamzam Makkah Deep Emerald Footer Bar (#133A2A)
  drawPullmanFooterBar(
    ctx,
    WIDTH,
    canvas.height,
    FONT,
    '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif',
    formatMakkahTimestamp(report.updatedAt || report.createdAt, true)
  );

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png', 0.96);
  });
}

export async function downloadIncidentInvestigationPng(
  report: HseReport
): Promise<boolean> {
  const blob = await renderIncidentInvestigationCardBlob(report);
  if (!blob) return false;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `تقرير_التحقيق_في_الحادث_${report.id}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return true;
}
