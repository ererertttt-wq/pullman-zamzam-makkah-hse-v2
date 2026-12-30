import { getPullmanLogoMarkSvgMarkup } from '../components/PullmanLogo';
import { getRoleLabel } from '../i18n';
import type { Language } from '../types';
import type { EmployeeKpiRow, KpiSummary } from './kpiMetrics';
import { formatMakkahTimestamp } from './makkahTime';
import {
  drawPullmanCardHeader,
  drawPullmanFooterBar,
} from './pullmanCardEngine';
import { triggerBlobDownload } from './reportExport';
import { escapeHtml, sanitizeCsvCell } from './security';
import { formatConciseWhatsAppCaption } from './whatsappTemplates';

function getKpiPerformanceColor(pct: number): string {
  if (pct >= 80) return '#16A34A';
  if (pct >= 60) return '#F59E0B';
  return '#DC2626';
}

function getKpiPerformanceTextColor(pct: number): string {
  if (pct >= 80) return '#16A34A';
  if (pct >= 60) return '#EA580C';
  return '#DC2626';
}

function getEmployeeTierLabel(
  tier: EmployeeKpiRow['statusTier'],
  lang: Language
): string {
  if (tier === 'excellent') return lang === 'ar' ? 'أداء متميز' : 'Exemplary';
  if (tier === 'good') return lang === 'ar' ? 'جيد ومستقر' : 'On Track';
  if (tier === 'attention') return lang === 'ar' ? 'يحتاج متابعة' : 'Needs Follow-up';
  return lang === 'ar' ? 'لا يوجد نشاط' : 'No Activity';
}

/**
 * Concise 3-line Arabic WhatsApp caption for KPI infographic card shares.
 */
export function buildKpiShareText(
  summary: KpiSummary,
  _lang: Language = 'ar'
): string {
  const datePart = summary.generatedAt?.slice(0, 10) || '';
  return formatConciseWhatsAppCaption({
    shortDocType: 'مؤشرات الأداء والامتثال',
    refId: datePart,
    shortLocationOrShiftOrDate: summary.scopeLabelAr || 'التقرير الشهري',
    shortPersonLabel: 'الامتثال',
    arabicNameOnly: `${summary.hotelComplianceRate}%`,
    shortStatus: `الإنجاز ${summary.overallCompletionRate}%`,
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
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawGaugeOnCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  pct: number,
  color: string,
  label: string,
  subLabel: string,
  fontStack: string
) {
  const safePct = Math.max(0, Math.min(100, pct));
  ctx.save();
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';

  // Track
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.strokeStyle = '#E2E8F0';
  ctx.stroke();

  // Value arc
  if (safePct > 0) {
    const startAngle = -Math.PI / 2;
    const endAngle = startAngle + (Math.PI * 2 * safePct) / 100;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, startAngle, endAngle);
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = getKpiPerformanceTextColor(safePct);
  ctx.font = `800 32px monospace`;
  ctx.fillText(`${safePct}%`, cx, cy + 10);

  ctx.fillStyle = '#0F172A';
  ctx.font = `800 17px ${fontStack}`;
  ctx.fillText(label, cx, cy + radius + 34);

  ctx.fillStyle = '#64748B';
  ctx.font = `600 14px ${fontStack}`;
  ctx.fillText(subLabel, cx, cy + radius + 56);
  ctx.restore();
}

export async function generateKpiCardBlob(
  summary: KpiSummary,
  lang: Language
): Promise<Blob> {
  try {
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      await document.fonts.ready;
    }
  } catch {
    // fallback fonts
  }

  const isAr = lang === 'ar';
  const dpr = 2;
  const width = 1240;
  const pad = 44;
  const innerW = width - pad * 2;
  const fontStack = isAr
    ? '"Cairo", system-ui, -apple-system, sans-serif'
    : '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';

  const visibleEmployees = summary.employees.slice(0, 8);
  const headerH = 174;
  const gaugesH = 264;
  const zoneRowH = 44;
  const zonesH = 82 + Math.max(1, summary.zones.length) * zoneRowH;
  const empRowH = 52;
  const employeesH = 96 + Math.max(1, visibleEmployees.length) * empRowH;
  const footerH = 72;
  const totalHeight =
    headerH + 28 + gaugesH + 24 + zonesH + 24 + employeesH + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = width * dpr;
  canvas.height = totalHeight * dpr;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.scale(dpr, dpr);
  ctx.direction = isAr ? 'rtl' : 'ltr';
  const alignStart = isAr ? 'right' : 'left';

  // Canvas Background (#F4F6F4)
  ctx.fillStyle = '#F4F6F4';
  ctx.fillRect(0, 0, width, totalHeight);

  // Unified Pullman Official Header Banner (#3B443B + #4ADE80 split-stripe emblem)
  drawPullmanCardHeader(
    ctx,
    width,
    'تقرير مؤشر الأداء ونسبة الامتثال',
    'EXECUTIVE HSE KPI & COMPLIANCE REPORT',
    '"Cairo", system-ui, -apple-system, sans-serif',
    '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif'
  );

  let y = headerH + 28;

  // Section 1: 4 Visual Circular KPI Gauges
  drawRoundedRect(ctx, pad, y, innerW, gaugesH, 18);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const gaugeItems = [
    {
      pct: summary.hotelComplianceRate,
      color: getKpiPerformanceColor(summary.hotelComplianceRate),
      label: isAr ? 'امتثال الفندق' : 'Hotel Compliance',
      sub: isAr
        ? `مؤشر شامل (${summary.totalOperations} عملية)`
        : `Composite (${summary.totalOperations} ops)`,
    },
    {
      pct: summary.overallCompletionRate,
      color: getKpiPerformanceColor(summary.overallCompletionRate),
      label: isAr ? 'نسبة الإنجاز' : 'Completion Rate',
      sub: `${summary.approvedReports + summary.completedTasks} / ${summary.totalOperations}`,
    },
    {
      pct: summary.floorCoverageRate,
      color: getKpiPerformanceColor(summary.floorCoverageRate),
      label: isAr ? 'تغطية الطوابق' : 'Floor Coverage',
      sub: `${summary.coveredFloorsCount} / ${summary.totalFloorsCount}`,
    },
    {
      pct: summary.highRiskResolutionRate,
      color: getKpiPerformanceColor(summary.highRiskResolutionRate),
      label: isAr ? 'معالجة الخطر العالي' : 'High-Risk Closure',
      sub: `${summary.highRiskClosed} / ${summary.highRiskTotal}`,
    },
  ];

  const colW = innerW / 4;
  gaugeItems.forEach((g, idx) => {
    const visualIndex = isAr ? 3 - idx : idx;
    const cx = pad + colW * visualIndex + colW / 2;
    drawGaugeOnCanvas(
      ctx,
      cx,
      y + 106,
      62,
      g.pct,
      g.color,
      g.label,
      g.sub,
      fontStack
    );
  });

  y += gaugesH + 24;

  // Section 2: Hotel Floor Zones Wide Horizontal Bar Chart (4 Unified Zones)
  drawRoundedRect(ctx, pad, y, innerW, zonesH, 18);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = alignStart;
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 20px ${fontStack}`;
  ctx.fillText(
    isAr
      ? 'الامتثال والتغطية حسب مناطق وطوابق الفندق'
      : 'Compliance & Coverage by Hotel Floor Zone',
    isAr ? width - pad - 24 : pad + 24,
    y + 38
  );

  summary.zones.forEach((zone, idx) => {
    const rowY = y + 70 + idx * zoneRowH;
    const labelText = isAr ? zone.labelAr : zone.labelEn;
    const barW = innerW - 490;
    const barX = isAr ? pad + 135 : pad + 335;

    ctx.textAlign = alignStart;
    ctx.fillStyle = '#334155';
    ctx.font = `700 15px ${fontStack}`;
    ctx.fillText(
      labelText,
      isAr ? width - pad - 24 : pad + 24,
      rowY + 18,
      300
    );

    // Track
    drawRoundedRect(ctx, barX, rowY + 4, barW, 18, 9);
    ctx.fillStyle = '#E2E8F0';
    ctx.fill();

    // Fill
    const fillW = Math.max(0, Math.round((barW * zone.compliancePct) / 100));
    if (fillW > 0) {
      drawRoundedRect(
        ctx,
        isAr ? barX + (barW - fillW) : barX,
        rowY + 4,
        fillW,
        18,
        9
      );
      ctx.fillStyle = getKpiPerformanceColor(zone.compliancePct);
      ctx.fill();
    }

    ctx.textAlign = isAr ? 'left' : 'right';
    ctx.fillStyle = getKpiPerformanceTextColor(zone.compliancePct);
    ctx.font = `800 15px monospace`;
    ctx.fillText(
      `${zone.compliancePct}% (${zone.coveredFloors}/${zone.totalFloors})`,
      isAr ? pad + 24 : width - pad - 24,
      rowY + 18
    );
  });

  y += zonesH + 24;

  // Section 3: Employee Performance Comparison Chart & Stats
  drawRoundedRect(ctx, pad, y, innerW, employeesH, 18);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = alignStart;
  ctx.fillStyle = '#0F172A';
  ctx.font = `800 20px ${fontStack}`;
  ctx.fillText(
    isAr
      ? 'بيانات ونسبة إنجاز فريق السلامة المهنية'
      : 'Staff Performance & Completion Breakdown',
    isAr ? width - pad - 24 : pad + 24,
    y + 38
  );

  if (visibleEmployees.length === 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#64748B';
    ctx.font = `600 16px ${fontStack}`;
    ctx.fillText(
      isAr ? 'لا توجد بيانات موظفين ضمن هذا النطاق.' : 'No staff records in scope.',
      width / 2,
      y + 100
    );
  } else {
    visibleEmployees.forEach((emp, idx) => {
      const rowY = y + 72 + idx * empRowH;
      if (idx > 0) {
        ctx.strokeStyle = '#F1F5F9';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pad + 24, rowY - 8);
        ctx.lineTo(width - pad - 24, rowY - 8);
        ctx.stroke();
      }

      const roleText = getRoleLabel(lang, emp.role);
      ctx.textAlign = alignStart;
      ctx.fillStyle = '#0F172A';
      ctx.font = `700 16px ${fontStack}`;
      ctx.fillText(
        `${emp.localizedName} (${roleText})`,
        isAr ? width - pad - 24 : pad + 24,
        rowY + 18,
        280
      );

      // Stats middle text
      const statsStr = isAr
        ? `تقارير: ${emp.reportsCount} · مهام: ${emp.tasksCompletedCount}/${emp.tasksAssignedCount} · اعتماد: ${emp.reviewsCompletedCount}`
        : `Rpts: ${emp.reportsCount} · Tasks: ${emp.tasksCompletedCount}/${emp.tasksAssignedCount} · Reviews: ${emp.reviewsCompletedCount}`;
      ctx.fillStyle = '#475569';
      ctx.font = `600 14px ${fontStack}`;
      ctx.fillText(
        statsStr,
        isAr ? width - pad - 330 : pad + 330,
        rowY + 18,
        320
      );

      // Bar
      const barW = 280;
      const barX = isAr ? pad + 170 : width - pad - 170 - barW;
      drawRoundedRect(ctx, barX, rowY + 4, barW, 16, 8);
      ctx.fillStyle = '#E2E8F0';
      ctx.fill();

      const fillW = Math.round((barW * emp.completionPct) / 100);
      if (fillW > 0) {
        drawRoundedRect(
          ctx,
          isAr ? barX + (barW - fillW) : barX,
          rowY + 4,
          fillW,
          16,
          8
        );
        ctx.fillStyle = getKpiPerformanceColor(emp.completionPct);
        ctx.fill();
      }

      ctx.textAlign = isAr ? 'left' : 'right';
      ctx.fillStyle = getKpiPerformanceTextColor(emp.completionPct);
      ctx.font = `800 16px monospace`;
      ctx.fillText(
        `${emp.completionPct}%`,
        isAr ? pad + 24 : width - pad - 24,
        rowY + 18
      );
    });
  }

  // Unified Pullman Footer Bar
  drawPullmanFooterBar(
    ctx,
    width,
    totalHeight,
    '"Cairo", system-ui, -apple-system, sans-serif'
  );

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Failed to encode KPI card image'));
      },
      'image/png',
      0.95
    );
  });
}

function buildSvgGauge(pct: number, color: string, label: string): string {
  const safe = Math.max(0, Math.min(100, pct));
  const r = 40;
  const c = 2 * Math.PI * r;
  const offset = c - (safe / 100) * c;
  return `<div class="gauge-card">
    <svg width="104" height="104" viewBox="0 0 104 104" aria-hidden="true">
      <circle cx="52" cy="52" r="${r}" fill="none" stroke="#e2e8f0" stroke-width="10" />
      <circle cx="52" cy="52" r="${r}" fill="none" stroke="${color}" stroke-width="10" stroke-linecap="round"
        stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
        transform="rotate(-90 52 52)" />
      <text x="52" y="57" text-anchor="middle" font-size="20" font-weight="800" fill="${getKpiPerformanceTextColor(safe)}" font-family="monospace">${safe}%</text>
    </svg>
    <div class="gauge-lbl">${escapeHtml(label)}</div>
  </div>`;
}

export function downloadKpiHtmlReport(
  summary: KpiSummary,
  lang: Language
): void {
  const isAr = lang === 'ar';
  const dir = isAr ? 'rtl' : 'ltr';
  const dateStr = formatMakkahTimestamp(summary.generatedAt);

  const gaugesHtml = [
    buildSvgGauge(
      summary.hotelComplianceRate,
      getKpiPerformanceColor(summary.hotelComplianceRate),
      isAr ? 'نسبة امتثال الفندق' : 'Hotel Compliance'
    ),
    buildSvgGauge(
      summary.overallCompletionRate,
      getKpiPerformanceColor(summary.overallCompletionRate),
      isAr ? 'نسبة الإنجاز الكلية' : 'Completion Rate'
    ),
    buildSvgGauge(
      summary.floorCoverageRate,
      getKpiPerformanceColor(summary.floorCoverageRate),
      isAr ? 'تغطية الطوابق' : 'Floor Coverage'
    ),
    buildSvgGauge(
      summary.highRiskResolutionRate,
      getKpiPerformanceColor(summary.highRiskResolutionRate),
      isAr ? 'معالجة المخاطر العالية' : 'High-Risk Closure'
    ),
  ].join('');

  const zonesRowsHtml = summary.zones
    .map((z) => {
      const barColor = getKpiPerformanceColor(z.compliancePct);
      const textColor = getKpiPerformanceTextColor(z.compliancePct);
      return `<tr>
        <td><strong>${escapeHtml(isAr ? z.nameAr : z.nameEn)}</strong> <span dir="ltr" class="range-ltr">(${escapeHtml(z.rangeLtr)})</span></td>
        <td class="num">${z.coveredFloors} / ${z.totalFloors} (${z.coveragePct}%)</td>
        <td class="num">${z.closedItems} / ${z.totalItems}</td>
        <td class="num">${z.openHighRisk}</td>
        <td>
          <div class="bar-wrap">
            <div class="bar-track"><div class="bar-fill" style="width:${z.compliancePct}%;background:${barColor};"></div></div>
            <span class="num" style="color:${textColor};font-weight:800;">${z.compliancePct}%</span>
          </div>
        </td>
      </tr>`;
    })
    .join('');

  const empRowsHtml = summary.employees
    .map((emp) => {
      const barColor = getKpiPerformanceColor(emp.completionPct);
      const completionTextColor = getKpiPerformanceTextColor(emp.completionPct);
      const complianceTextColor = getKpiPerformanceTextColor(emp.complianceScore);
      return `<tr>
        <td><strong>${escapeHtml(emp.localizedName)}</strong><br/><span class="muted">${escapeHtml(emp.loginId)}</span></td>
        <td>${escapeHtml(getRoleLabel(lang, emp.role))}</td>
        <td>${escapeHtml(emp.department)}</td>
        <td class="num">${emp.reportsCount} (${emp.approvedReportsCount})</td>
        <td class="num">${emp.tasksCompletedCount} / ${emp.tasksAssignedCount}</td>
        <td class="num">${emp.reviewsCompletedCount}</td>
        <td>
          <div class="bar-wrap">
            <div class="bar-track"><div class="bar-fill" style="width:${emp.completionPct}%;background:${barColor};"></div></div>
            <span class="num" style="color:${completionTextColor};font-weight:800;">${emp.completionPct}%</span>
          </div>
        </td>
        <td class="num" style="color:${complianceTextColor};"><strong>${emp.complianceScore}%</strong></td>
        <td>${escapeHtml(getEmployeeTierLabel(emp.statusTier, lang))}</td>
      </tr>`;
    })
    .join('');

  const logoSvg = getPullmanLogoMarkSvgMarkup(48);

  const html = `<!doctype html>
<html lang="${isAr ? 'ar' : 'en'}" dir="${dir}">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https:; style-src 'unsafe-inline';" />
<title>${escapeHtml(isAr ? 'تقرير مؤشر الأداء (HSE KPI) — فندق بولمان زمزم مكة' : 'HSE Performance KPI Report — Pullman Zamzam Makkah')}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: 'Cairo', system-ui, -apple-system, 'Segoe UI', sans-serif; margin: 0; padding: 24px; background: #F4F6F4; color: #1F261F; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .toolbar { max-width: 980px; margin: 0 auto 14px; display: flex; justify-content: space-between; align-items: center; background: #FFFFFF; border: 1px solid #D5DDD6; border-radius: 10px; padding: 10px 14px; font-size: 12px; color: #3B443B; }
  .sheet { max-width: 980px; margin: 0 auto; background: #FFFFFF; border: 1.5px solid #D5DDD6; border-radius: 14px; overflow: hidden; }
  .header { background: #47524A; color: #FFFFFF; padding: 20px 26px; border-bottom: 4px solid #15803D; display: flex; justify-content: space-between; align-items: center; gap: 16px; direction: rtl; }
  .header-right { text-align: right; }
  .header-right .dept { font-size: 12px; color: #BBF7D0; font-weight: 800; margin: 0; }
  .header-right h1 { margin: 4px 0 2px; font-size: 20px; font-weight: 800; color: #FFFFFF; }
  .header-right .en { margin: 0; font-size: 10.5px; letter-spacing: 0.08em; color: #DCE5DD; font-weight: 700; text-transform: uppercase; }
  .header-left { display: flex; flex-direction: column; align-items: flex-start; direction: ltr; text-align: left; }
  .brand-top { display: flex; align-items: center; gap: 10px; }
  .wordmark { font-size: 28px; font-weight: 400; letter-spacing: 0.06em; line-height: 1; color: #FFFFFF; text-transform: lowercase; }
  .subbrand { font-size: 9.5px; font-weight: 700; color: #E6EFEA; margin-top: 5px; letter-spacing: 0.1em; }
  .meta-bar { background: #F4F6F4; padding: 10px 26px; border-bottom: 1px solid #D5DDD6; display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; font-size: 11.5px; }
  .badge { background: #15803D; color: #FFFFFF; padding: 4px 12px; border-radius: 999px; font-weight: 800; font-size: 11.5px; display: inline-block; white-space: nowrap; }
  .body-pad { padding: 20px 26px; }
  .gauges { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin-bottom: 18px; break-inside: avoid; page-break-inside: avoid; }
  .gauge-card { border: 1px solid #D5DDD6; border-radius: 12px; padding: 14px 10px; text-align: center; background: #F4F6F4; }
  .gauge-lbl { margin-top: 6px; font-size: 12px; font-weight: 800; color: #1F261F; }
  .medical-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 20px; break-inside: avoid; page-break-inside: avoid; }
  .medical-box { border: 1px solid #D5DDD6; border-radius: 10px; padding: 10px 12px; background: #F4F6F4; }
  .medical-box.rose { border-color: #fecdd3; background: #fff1f2; }
  .medical-box.emerald { border-color: #86EFAC; background: #F4FBF6; }
  .medical-box.sky { border-color: #bae6fd; background: #f0f9ff; }
  .medical-box .lbl { font-size: 11px; font-weight: 700; color: #525E54; }
  .medical-box .val { font-size: 18px; font-weight: 800; font-family: monospace; color: #1F261F; margin-top: 4px; }
  .range-ltr { display: inline-block; direction: ltr; font-family: monospace; font-size: 11px; color: #47524A; }
  h2 { font-size: 14px; margin: 18px 0 10px; color: #47524A; background: #F4F6F4; border: 1px solid #D5DDD6; border-right: 4px solid #15803D; border-radius: 8px; padding: 8px 12px; break-after: avoid; page-break-after: avoid; }
  table { width: 100%; border-collapse: collapse; font-size: 11.5px; margin-bottom: 16px; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  th, td { border: 1px solid #D5DDD6; padding: 8px 10px; text-align: start; }
  th { background: #47524A; color: #FFFFFF; font-weight: 800; border-bottom: 2px solid #15803D; }
  .num { font-family: monospace; font-variant-numeric: tabular-nums; white-space: nowrap; direction: ltr; }
  .muted { color: #5B685E; font-size: 11px; font-family: monospace; direction: ltr; display: inline-block; }
  .bar-wrap { display: flex; align-items: center; gap: 8px; }
  .bar-track { flex: 1; min-width: 72px; height: 8px; background: #e2e8f0; border-radius: 999px; overflow: hidden; }
  .bar-fill { height: 100%; border-radius: 999px; }
  .footer { background: #47524A; color: #FFFFFF; border-top: 3px solid #15803D; padding: 12px 20px; text-align: center; font-size: 12px; font-weight: 800; break-inside: avoid; page-break-inside: avoid; }
  @media print {
    @page { size: A4; margin: 10mm; }
    .toolbar { display: none !important; }
    body { background: #FFFFFF; padding: 0; font-family: 'Cairo', 'Plus Jakarta Sans', 'Segoe UI', Tahoma, Arial, sans-serif; }
    .sheet { border-radius: 0; border: none; overflow: visible; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; page-break-inside: avoid; }
  }
</style>
</head>
<body>
  <div class="toolbar"><span>${escapeHtml(isAr ? 'تقرير مؤشر الأداء الرسمي — قابل للطباعة والحفظ PDF' : 'Official HSE KPI Report — Ready for Print / PDF')}</span><strong>${escapeHtml(isAr ? 'Ctrl + P / Cmd + P للطباعة' : 'Press Ctrl + P / Cmd + P to Print')}</strong></div>
  <div class="sheet">
    <div class="header">
      <div class="header-right">
        <p class="dept">إدارة السلامة والصحة المهنية (HSE)</p>
        <h1>${escapeHtml(isAr ? 'التقرير التنفيذي لمؤشر الأداء والامتثال (HSE KPI)' : 'Executive Performance KPI & Compliance Report')}</h1>
        <p class="en">EXECUTIVE HSE KPI & COMPLIANCE REPORT</p>
      </div>
      <div class="header-left">
        <div class="brand-top">
          <span class="wordmark">pullman</span>
          ${logoSvg}
        </div>
        <div class="subbrand">ZAMZAM MAKKAH | زمزم مكة</div>
      </div>
    </div>
    <div class="meta-bar">
      <span class="badge">${escapeHtml(isAr ? summary.scopeLabelAr : summary.scopeLabelEn)}</span>
      <span class="muted">${escapeHtml(dateStr)}</span>
    </div>
    <div class="body-pad">

    <div class="gauges">${gaugesHtml}</div>

    <h2>${escapeHtml(isAr ? 'مؤشر الحالات الإسعافية والطبية (Medical & Emergency Cases KPI)' : 'Medical & Emergency Cases KPI')}</h2>
    <div class="medical-grid">
      <div class="medical-box">
        <div class="lbl">${escapeHtml(isAr ? 'إجمالي الحالات الإسعافية' : 'Total Medical Cases')}</div>
        <div class="val">${summary.medicalTotal}</div>
      </div>
      <div class="medical-box rose">
        <div class="lbl">${escapeHtml(isAr ? 'نقل إسعافي للمستشفى' : 'Hospital Transfer')}</div>
        <div class="val">${summary.medicalTransfers}</div>
      </div>
      <div class="medical-box emerald">
        <div class="lbl">${escapeHtml(isAr ? 'إسعافات أولية موضعية' : 'On-Site First Aid')}</div>
        <div class="val">${summary.medicalFirstAid}</div>
      </div>
      <div class="medical-box sky">
        <div class="lbl">${escapeHtml(isAr ? 'تقديم خدمة طبية' : 'Medical Service')}</div>
        <div class="val">${summary.medicalServiceCount}</div>
      </div>
    </div>

    <h2>${escapeHtml(isAr ? 'تحليل الامتثال والتغطية حسب مناطق الفندق (38 طابقاً)' : 'Hotel Floor Zones Compliance & Coverage (38 Floors)')}</h2>
    <table>
      <thead>
        <tr>
          <th>${escapeHtml(isAr ? 'المنطقة / النطاق' : 'Hotel Zone')}</th>
          <th>${escapeHtml(isAr ? 'تغطية الطوابق' : 'Floor Coverage')}</th>
          <th>${escapeHtml(isAr ? 'العمليات المنجزة' : 'Closed Operations')}</th>
          <th>${escapeHtml(isAr ? 'مخاطر عالية مفتوحة' : 'Open High-Risk')}</th>
          <th>${escapeHtml(isAr ? 'مؤشر الامتثال' : 'Compliance')}</th>
        </tr>
      </thead>
      <tbody>${zonesRowsHtml}</tbody>
    </table>

    <h2>${escapeHtml(isAr ? 'بيانات ونسبة إنجاز موظفي السلامة المهنية' : 'Safety Staff Performance & Completion Data')}</h2>
    <table>
      <thead>
        <tr>
          <th>${escapeHtml(isAr ? 'الموظف' : 'Staff Member')}</th>
          <th>${escapeHtml(isAr ? 'الدور' : 'Role')}</th>
          <th>${escapeHtml(isAr ? 'القسم' : 'Department')}</th>
          <th>${escapeHtml(isAr ? 'التقارير (المعتمدة)' : 'Reports (Closed)')}</th>
          <th>${escapeHtml(isAr ? 'المهام المنجزة' : 'Tasks Done')}</th>
          <th>${escapeHtml(isAr ? 'اعتمادات الإشراف' : 'Reviews')}</th>
          <th>${escapeHtml(isAr ? 'نسبة الإنجاز' : 'Completion %')}</th>
          <th>${escapeHtml(isAr ? 'الامتثال' : 'Compliance')}</th>
          <th>${escapeHtml(isAr ? 'التقييم' : 'Status')}</th>
        </tr>
      </thead>
      <tbody>${empRowsHtml}</tbody>
    </table>
    </div>
    <div class="footer">فندق بولمان زمزم مكة | إدارة السلامة والصحة المهنية (HSE)</div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  triggerBlobDownload(
    blob,
    `pullman-zamzam-hse-kpi-${summary.generatedAt.slice(0, 10)}.html`
  );
}

export function downloadKpiCsv(summary: KpiSummary, lang: Language): void {
  const isAr = lang === 'ar';
  const summaryHeaders = isAr
    ? ['المؤشر العام', 'القيمة']
    : ['Hotel KPI Metric', 'Value'];

  const summaryRows = [
    [
      isAr ? 'نسبة امتثال الفندق' : 'Hotel Compliance Rate',
      `${summary.hotelComplianceRate}%`,
    ],
    [
      isAr ? 'نسبة الإنجاز الكلية' : 'Overall Completion Rate',
      `${summary.overallCompletionRate}%`,
    ],
    [
      isAr ? 'نسبة إغلاق التقارير' : 'Report Closure Rate',
      `${summary.reportClosureRate}% (${summary.approvedReports}/${summary.totalReports})`,
    ],
    [
      isAr ? 'نسبة إنجاز المهام' : 'Task Completion Rate',
      `${summary.taskCompletionRate}% (${summary.completedTasks}/${summary.totalTasks})`,
    ],
    [
      isAr ? 'تغطية طوابق الفندق' : 'Hotel Floor Coverage',
      `${summary.floorCoverageRate}% (${summary.coveredFloorsCount}/${summary.totalFloorsCount})`,
    ],
    [
      isAr ? 'إجمالي الحالات الإسعافية والطبية' : 'Total Medical & Emergency Cases',
      `${summary.medicalTotal} (${isAr ? 'نقل' : 'Transfer'}: ${summary.medicalTransfers} | ${isAr ? 'إسعافات أولية' : 'First Aid'}: ${summary.medicalFirstAid} | ${isAr ? 'خدمة طبية' : 'Medical Service'}: ${summary.medicalServiceCount})`,
    ],
    [
      isAr ? 'نسبة الاعتماد النهائي للمدير' : 'Manager Final Seal Rate',
      `${summary.managerSealRate}% (${summary.managerApprovedReports}/${summary.approvedReports})`,
    ],
  ];

  const zoneHeaders = isAr
    ? ['المنطقة / النطاق', 'تغطية الطوابق', 'العمليات المغلقة', 'مؤشر الامتثال %']
    : ['Hotel Zone', 'Floor Coverage', 'Closed Operations', 'Compliance %'];

  const zoneRows = summary.zones.map((z) => [
    isAr ? z.labelAr : z.labelEn,
    `${z.coveredFloors}/${z.totalFloors} (${z.coveragePct}%)`,
    `${z.closedItems}/${z.totalItems}`,
    `${z.compliancePct}%`,
  ]);

  const empHeaders = isAr
    ? [
        'الرقم الوظيفي',
        'اسم الموظف',
        'الدور',
        'القسم',
        'إجمالي التقارير',
        'التقارير المعتمدة',
        'إجمالي المهام',
        'المهام المنجزة',
        'اعتمادات الإشراف',
        'نسبة الإنجاز %',
        'مؤشر الامتثال %',
      ]
    : [
        'Login ID',
        'Employee Name',
        'Role',
        'Department',
        'Reports Submitted',
        'Approved Reports',
        'Tasks Assigned',
        'Tasks Completed',
        'Supervisor Reviews',
        'Completion %',
        'Compliance %',
      ];

  const empRows = summary.employees.map((e) => [
    e.loginId,
    e.localizedName,
    getRoleLabel(lang, e.role),
    e.department,
    e.reportsCount,
    e.approvedReportsCount,
    e.tasksAssignedCount,
    e.tasksCompletedCount,
    e.reviewsCompletedCount,
    `${e.completionPct}%`,
    `${e.complianceScore}%`,
  ]);

  const lines = [
    summaryHeaders.map(sanitizeCsvCell).join(','),
    ...summaryRows.map((r) => r.map(sanitizeCsvCell).join(',')),
    '',
    zoneHeaders.map(sanitizeCsvCell).join(','),
    ...zoneRows.map((r) => r.map(sanitizeCsvCell).join(',')),
    '',
    empHeaders.map(sanitizeCsvCell).join(','),
    ...empRows.map((r) => r.map(sanitizeCsvCell).join(',')),
  ].join('\r\n');

  const blob = new Blob(['\uFEFF' + lines], {
    type: 'text/csv;charset=utf-8;',
  });
  triggerBlobDownload(
    blob,
    `pullman-zamzam-hse-kpi-${summary.generatedAt.slice(0, 10)}.csv`
  );
}
