import { getPullmanLogoMarkSvgMarkup } from '../components/PullmanLogo';
import {
  getSeverityLabel,
  getStatusLabel,
  localizeAreaLabel,
  localizeZoneLabel,
} from '../i18n';
import type { HseReport, Language } from '../types';
import {
  formatMakkahDateTimeWithShift,
  formatMakkahTimestamp,
} from './makkahTime';
import { generateUnifiedReportCardBlob } from './pullmanCardEngine';
import { escapeHtml, sanitizeImageDataUrl } from './security';
import {
  getActionStatusLabel,
  resolveReportCardMetadata,
} from './unifiedWorkflow';
import { buildUnifiedReportWhatsAppText } from './whatsappTemplates';

export function buildWhatsAppReportText(
  report: HseReport,
  lang: Language
): string {
  return buildUnifiedReportWhatsAppText(report, lang);
}

export async function generateReportCardBlob(
  report: HseReport,
  lang: Language
): Promise<Blob> {
  return generateUnifiedReportCardBlob(report, lang);
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function dataUrlToFile(
  dataUrl: string,
  filename: string
): Promise<File | null> {
  const safeSrc = sanitizeImageDataUrl(dataUrl);
  if (!safeSrc) return null;
  try {
    const res = await fetch(safeSrc);
    const blob = await res.blob();
    const ext = blob.type.includes('png') ? 'png' : 'jpg';
    const finalName = filename.includes('.') ? filename : `${filename}.${ext}`;
    return new File([blob], finalName, { type: blob.type || 'image/jpeg' });
  } catch {
    return null;
  }
}

export async function downloadReportCardPng(
  report: HseReport,
  lang: Language
): Promise<void> {
  const blob = await generateReportCardBlob(report, lang);
  triggerBlobDownload(blob, `pullman-hse-${report.id}.png`);
}

export function downloadReportAsHtml(report: HseReport, _lang: Language): void {
  const resolved = resolveReportCardMetadata(report);
  const area = localizeAreaLabel('ar', report.area);
  const sev = getSeverityLabel('ar', report.severity);
  const status = getStatusLabel('ar', report.status);
  const actionAr = report.actionStatus
    ? getActionStatusLabel(report.actionStatus, 'ar')
    : status;
  const executorAr = resolved.responsibleDeptAr;
  const receiverAr = resolved.receivedViaAr;
  const trackAr = resolved.reportTrackDisplayAr;
  const makkahCreatedDisplay = formatMakkahDateTimeWithShift(
    report.createdAt,
    'ar'
  );

  const isApproved =
    Boolean(report.managerApprovedAt) ||
    report.status === 'approved_by_supervisor' ||
    report.actionStatus === 'resolved';

  const safeSupSig = sanitizeImageDataUrl(report.supervisorSignature);
  const safeMgrSig = sanitizeImageDataUrl(report.managerSignature);
  const approverSig = safeMgrSig || safeSupSig;
  const approverName =
    report.managerApprovedBy || report.reviewedByName || 'مدير / مشرف السلامة';
  const approverTime = report.managerApprovedAt
    ? formatMakkahTimestamp(report.managerApprovedAt)
    : report.reviewedAt
      ? formatMakkahTimestamp(report.reviewedAt)
      : 'بانتظار الاعتماد';

  const logoSvg = getPullmanLogoMarkSvgMarkup(48);

  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https:; style-src 'unsafe-inline';" />
<title>${escapeHtml(report.id)} — ${escapeHtml(report.title)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: 'Cairo', system-ui, -apple-system, 'Segoe UI', sans-serif; margin: 0; padding: 20px; background: #F4F6F4; color: #1F261F; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .toolbar { max-width: 900px; margin: 0 auto 12px; display: flex; justify-content: space-between; align-items: center; background: #FFFFFF; border: 1px solid #D5DDD6; border-radius: 10px; padding: 10px 14px; font-size: 12px; color: #3B443B; }
  .sheet { max-width: 900px; margin: 0 auto; background: #FFFFFF; border: 1.5px solid #D5DDD6; border-radius: 14px; overflow: hidden; }
  .header { background: #3B443B; color: #FFFFFF; padding: 22px 26px; border-bottom: 4px solid #4ADE80; display: flex; justify-content: space-between; align-items: center; gap: 16px; direction: rtl; }
  .header-right { text-align: right; }
  .header-right .dept { font-size: 13px; color: #4ADE80; font-weight: 800; margin: 0; }
  .header-right h1 { font-size: 22px; font-weight: 800; margin: 4px 0 2px; color: #FFFFFF; }
  .header-right .en { font-size: 11px; letter-spacing: 0.08em; color: #C8D5C9; font-weight: 700; margin: 0; text-transform: uppercase; }
  .header-left { display: flex; align-items: center; gap: 12px; direction: ltr; text-align: left; }
  .wordmark { font-size: 32px; font-weight: 600; letter-spacing: 0.04em; line-height: 1; color: #FFFFFF; text-transform: lowercase; }
  .subbrand { font-size: 10px; font-weight: 700; color: #E5ECE6; margin-top: 4px; letter-spacing: 0.08em; }
  .ref-row { background: #FFFFFF; padding: 14px 26px; border-bottom: 1px solid #E4EAE5; display: flex; justify-content: space-between; align-items: center; gap: 12px; }
  .pill { display: inline-flex; align-items: center; gap: 8px; padding: 6px 14px; border-radius: 999px; font-size: 12px; font-weight: 800; background: ${isApproved ? '#4ADE80' : '#FEF3C7'}; color: ${isApproved ? '#1F261F' : '#92400E'}; }
  .pill-chk { width: 18px; height: 18px; border-radius: 999px; background: ${isApproved ? '#3B443B' : '#92400E'}; color: ${isApproved ? '#4ADE80' : '#FFFFFF'}; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 900; }
  .ref-id { font-size: 14px; font-weight: 800; color: #3B443B; font-family: monospace; }
  .body { padding: 18px 26px; display: flex; flex-direction: column; gap: 14px; }
  .section { border: 1px solid #D5DDD6; border-radius: 10px; overflow: hidden; background: #FFFFFF; }
  .sec-head { background: #F4F6F4; padding: 10px 16px; border-bottom: 1px solid #D5DDD6; display: flex; justify-content: space-between; align-items: center; font-size: 13px; font-weight: 800; color: #3B443B; }
  .sec-head .en { font-size: 11px; color: #525E54; font-weight: 700; direction: ltr; }
  .grid4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; padding: 12px; }
  .cell { background: #FFFFFF; border: 1px solid #D5DDD6; border-radius: 8px; padding: 9px 11px; }
  .cell .lbl { font-size: 10.5px; color: #5B685E; font-weight: 700; }
  .cell .val { font-size: 12.5px; color: #1F261F; font-weight: 800; margin-top: 3px; }
  .tile { background: #FFFFFF; border: 1px solid #D5DDD6; border-radius: 8px; padding: 10px 12px; }
  .tile-top { display: flex; align-items: center; gap: 6px; font-size: 11px; color: #5B685E; font-weight: 700; }
  .chk { width: 18px; height: 18px; border-radius: 999px; background: #4ADE80; color: #1F261F; display: inline-flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 900; }
  .tile-val { font-size: 13px; font-weight: 800; color: #1F261F; margin-top: 6px; }
  .rows { padding: 4px 16px; }
  .row-item { padding: 10px 0; border-bottom: 1px solid #E4EAE5; font-size: 13px; line-height: 1.65; color: #1F261F; }
  .row-item:last-child { border-bottom: none; }
  .row-item strong { color: #3B443B; }
  .sigs { display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px; padding: 12px; }
  .sig-card { border: 1px solid #D5DDD6; border-radius: 10px; padding: 14px; text-align: center; background: #FFFFFF; }
  .sig-title { font-size: 13px; font-weight: 800; color: #3B443B; }
  .sig-sub { font-size: 11px; color: #5B685E; margin-top: 2px; }
  .sig-cursive { font-size: 22px; font-style: italic; font-weight: 700; color: #3B443B; margin: 12px 0 8px; font-family: Georgia, serif; }
  .sig-card img { height: 56px; object-fit: contain; margin: 10px auto 6px; display: block; }
  .sig-time { font-size: 11px; color: #525E54; font-family: monospace; border-top: 1px solid #E4EAE5; padding-top: 6px; margin-top: 6px; }
  .footer { background: #3B443B; color: #FFFFFF; border-top: 3px solid #4ADE80; padding: 12px 20px; text-align: center; font-size: 12px; font-weight: 800; }
  @media print { .toolbar { display: none; } body { background: #fff; padding: 0; } .sheet { border-radius: 0; } }
</style>
</head>
<body>
  <div class="toolbar"><span>نسخة رسمية موحدة — فندق بولمان زمزم مكة</span><strong>للطباعة أو الحفظ PDF: Ctrl + P / Cmd + P</strong></div>
  <div class="sheet">
    <div class="header">
      <div class="header-right">
        <p class="dept">إدارة السلامة والصحة المهنية (HSE)</p>
        <h1>${escapeHtml(resolved.moduleTitleAr)}</h1>
        <p class="en">${escapeHtml(resolved.moduleTitleEn)}</p>
      </div>
      <div class="header-left">
        ${logoSvg}
        <div>
          <div class="wordmark">pullman</div>
          <div class="subbrand">ZAMZAM MAKKAH | زمزم مكة</div>
        </div>
      </div>
    </div>
    <div class="ref-row">
      <span class="pill"><span class="pill-chk">✓</span>${isApproved ? 'مؤكد ومعتمد | CONFIRMED & APPROVED' : escapeHtml(status)}</span>
      <span class="ref-id">الرقم المرجعي: ${escapeHtml(report.id)}</span>
    </div>
    <div class="body">
      <div class="section">
        <div class="sec-head"><span>بيانات البلاغ والموقع</span><span class="en">Report & Location Details</span></div>
        <div class="grid4">
          <div class="cell"><div class="lbl">مسار البلاغ</div><div class="val">${escapeHtml(trackAr)}</div></div>
          <div class="cell"><div class="lbl">الطابق والموقع</div><div class="val">الطابق ${escapeHtml(report.floor)}${report.locationZone ? ` — ${escapeHtml(localizeZoneLabel('ar', report.locationZone))}` : ''}</div></div>
          <div class="cell"><div class="lbl">المنطقة</div><div class="val">${escapeHtml(area)}</div></div>
          <div class="cell"><div class="lbl">جهة التلقي / الرصد</div><div class="val">${escapeHtml(receiverAr)}</div></div>
          <div class="cell"><div class="lbl">التاريخ والوقت</div><div class="val">${escapeHtml(makkahCreatedDisplay)}</div></div>
          <div class="cell"><div class="lbl">الجهة المسؤولة</div><div class="val">${escapeHtml(executorAr)}</div></div>
          <div class="cell"><div class="lbl">مُعد البلاغ</div><div class="val">${escapeHtml(report.createdByName)}</div></div>
          <div class="cell"><div class="lbl">الاعتماد</div><div class="val">${escapeHtml(approverName)}</div></div>
        </div>
      </div>
      <div class="section">
        <div class="sec-head"><span>حالة التصنيف والاستجابة الميدانية</span><span class="en">Severity & Response Status</span></div>
        <div class="grid4">
          <div class="tile"><div class="tile-top"><span class="chk">✓</span><span>مستوى الخطورة</span></div><div class="tile-val">${escapeHtml(sev)}</div></div>
          <div class="tile"><div class="tile-top"><span class="chk">✓</span><span>حالة الإجراء</span></div><div class="tile-val">${escapeHtml(actionAr)}</div></div>
          <div class="tile"><div class="tile-top"><span class="chk">✓</span><span>الجهة المسؤولة</span></div><div class="tile-val">${escapeHtml(executorAr)}</div></div>
          <div class="tile"><div class="tile-top"><span class="chk">✓</span><span>التأكيد والاعتماد</span></div><div class="tile-val">${isApproved ? 'مؤكد ومعتمد' : 'قيد المراجعة'}</div></div>
        </div>
      </div>
      <div class="section">
        <div class="sec-head"><span>ملخص البلاغ والإجراءات المنفذة</span><span class="en">Report & Field Response Summary</span></div>
        <div class="rows">
          <div class="row-item"><strong>عنوان البلاغ:</strong> ${escapeHtml(report.title)}</div>
          <div class="row-item"><strong>الملاحظات الميدانية:</strong> ${escapeHtml(report.notes)}</div>
          ${report.supervisorNotes ? `<div class="row-item"><strong>ملاحظات المشرف:</strong> ${escapeHtml(report.supervisorNotes)}</div>` : ''}
          ${report.managerNotes ? `<div class="row-item"><strong>اعتماد مدير السلامة:</strong> ${escapeHtml(report.managerNotes)}</div>` : ''}
        </div>
      </div>
      <div class="section">
        <div class="sec-head"><span>التوقيعات والاعتماد</span><span class="en">Signatures & Approvals</span></div>
        <div class="sigs">
          <div class="sig-card">
            <div class="sig-title">مُعد البلاغ (إدارة السلامة)</div>
            <div class="sig-sub">Reporting Officer</div>
            <div class="sig-cursive">${escapeHtml(report.createdByName)}</div>
            <div class="sig-time">${escapeHtml(makkahCreatedDisplay)}</div>
          </div>
          <div class="sig-card">
            <div class="sig-title">اعتماد المشرف / المدير</div>
            <div class="sig-sub">Supervisor / Manager Approval</div>
            ${approverSig ? `<img src="${escapeHtml(approverSig)}" alt="Signature" />` : `<div class="sig-cursive">${escapeHtml(approverName)}</div>`}
            <div class="sig-time">${escapeHtml(approverTime)}</div>
          </div>
        </div>
      </div>
    </div>
    <div class="footer">فندق بولمان زمزم مكة | إدارة السلامة والصحة المهنية (HSE)</div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
  triggerBlobDownload(blob, `pullman-hse-${report.id}.html`);
}
