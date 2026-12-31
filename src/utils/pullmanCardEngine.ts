import {
  getInspectionFrequencyLabel,
  inferTaskInspectionFrequency,
} from '../constants';
import {
  getRoleLabel,
  getSeverityLabel,
  getShiftLabel,
  getStatusLabel,
  localizeAreaLabel,
  localizeZoneLabel,
} from '../i18n';
import type {
  ActiveWorkRecord,
  AdminViolationMinute,
  HseReport,
  HseTask,
  Language,
  MedicalCase,
  RiskAssessmentRecord,
  ShiftAttendanceRecord,
  ShiftHandoverRecord,
  SupervisorDailyReport,
} from '../types';
import type { EmployeeMonthlyEvaluation } from './employeePerformanceMetrics';
import {
  computeAttendanceSummary,
  getCanonicalStatusLabel,
  getEntryReasonText,
  isOnDutyAttendanceEntry,
} from './attendanceHelpers';
import {
  ACTIVE_WORK_STATUS_META,
  formatActiveWorkHandoverSummaryLine,
  formatActiveWorkLocation,
} from './activeWorksConfig';
import {
  formatMakkahDateAndTimeWithShift,
  formatMakkahDateTimeWithShift,
  formatMakkahTimestamp,
  resolveUnifiedDisplayShiftHours,
} from './makkahTime';
import { isDirectSupervisorApprovedRoutineReport } from './supervisorReview';
import {
  getActionStatusLabel,
  resolveReportCardMetadata,
} from './unifiedWorkflow';
import { sanitizeImageDataUrl } from './security';
import {
  cleanMessageBody,
  getAttendanceLabelOfficial,
  getDutyManagerConfirmationLabel,
  getEquipmentCustodyLabel,
  getExportShiftHours,
  getHospitalLabel,
  getMedicalActionLabel,
  resolveDynamicShiftSummaryNotes,
  getMedicalCaseTypeLabel,
  getMedicalHealthStatusLabel,
  getMedicalReportingSourceLabel,
  getPatientGenderLabel,
  getPatientTypeLabel,
  getPriorityLabelOfficial,
  sanitizeArabicPersonName,
  translateSystemKey,
} from './whatsappTemplates';

export const PULLMAN_COLORS = {
  oliveDark: '#47524A',
  oliveDeep: '#3A433C',
  emeraldBanner: '#47524A',
  emeraldDeep: '#3A433C',
  mintAccent: '#15803D',
  mintBright: '#86EFAC',
  mintDarkText: '#1F2922',
  mintTintBg: '#ECFDF5',
  canvasBg: '#F4F6F4',
  cardBg: '#FFFFFF',
  cardHeaderBg: '#F4F6F4',
  border: '#CBD5CE',
  divider: '#DCE4DE',
  textPrimary: '#1F2922',
  textSecondary: '#47524A',
  textMuted: '#5C6960',
  signatureBlue: '#1D4ED8',
};

export interface CardGridCell {
  ar: string;
  en: string;
  labelAr?: string;
  labelEn?: string;
  value?: string;
}

export interface CardStatusTile {
  ar: string;
  en: string;
  valueAr?: string;
  tone: 'ok' | 'warn' | 'danger' | 'info' | 'neutral';
  badgeText?: string;
}

export interface CardSummaryRow {
  ar: string;
  en?: string;
  labelAr?: string;
  labelEn?: string;
  valueAr?: string;
}

export interface CardSignatureBox {
  titleAr: string;
  titleEn: string;
  signerName: string;
  signatureImage?: HTMLImageElement | null;
  timestamp?: string;
  textOnly?: boolean;
  subtitleAr?: string;
}

export type CardSection =
  | {
      kind: 'grid';
      titleAr: string;
      titleEn: string;
      columns?: 2 | 3 | 4;
      cells: CardGridCell[];
    }
  | {
      kind: 'tiles';
      titleAr: string;
      titleEn: string;
      columns?: 2 | 3 | 4 | 5;
      tiles: CardStatusTile[];
    }
  | {
      kind: 'rows';
      titleAr: string;
      titleEn: string;
      rows: CardSummaryRow[];
    }
  | {
      kind: 'photo';
      titleAr: string;
      titleEn: string;
      image: HTMLImageElement;
      captionAr?: string;
    };

export interface PullmanCardBlueprint {
  moduleTitleAr: string;
  moduleTitleEn: string;
  refId: string;
  statusPillText: string;
  statusTone?: 'ok' | 'warn' | 'danger' | 'info';
  sections: CardSection[];
  signaturesTitleAr?: string;
  signaturesTitleEn?: string;
  signatures: CardSignatureBox[];
}

function loadImageElement(
  src: string,
  useAnonymousCors: boolean
): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (useAnonymousCors) {
      img.crossOrigin = 'anonymous';
    }
    const timer = setTimeout(() => resolve(null), 5500);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

export async function loadCanvasImageSafe(
  src?: string
): Promise<HTMLImageElement | null> {
  const safeSrc = sanitizeImageDataUrl(src);
  if (!safeSrc) return null;

  if (safeSrc.startsWith('data:') || safeSrc.startsWith('blob:')) {
    return loadImageElement(safeSrc, false);
  }

  const direct = await loadImageElement(safeSrc, true);
  if (direct) return direct;

  // Fallback for cross-origin URLs (e.g. Firebase Storage) via fetch -> objectURL so canvas never taints
  try {
    const response = await fetch(safeSrc, { mode: 'cors' });
    if (!response.ok) return null;
    const blob = await response.blob();
    const objUrl = URL.createObjectURL(blob);
    try {
      const img = await loadImageElement(objUrl, false);
      return img;
    } finally {
      URL.revokeObjectURL(objUrl);
    }
  } catch {
    return null;
  }
}

export function drawRoundedRect(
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
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawTopRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

const BIDI_CONTROL_RE = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const CANVAS_LTR_TOKEN_RE =
  /(\(\s*\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}\s*\)|\d{4}-\d{2}-\d{2}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?|\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}|\d{1,2}:\d{2})/g;

/**
 * Draws mixed Arabic/RTL text containing ISO dates (`2026-12-31`) or shift time
 * ranges (`(23:00 - 07:00)`, `15:00 - 23:00`) onto Canvas 2D by rendering each
 * LTR token in its own explicit `ctx.direction = 'ltr'` draw call so Safari/WebKit
 * and Chromium Canvas 2D can never reverse dates or shift hours.
 */
function drawBidiSafeCanvasText(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  x: number,
  y: number,
  maxWidth: number,
  align: 'right' | 'center' = 'right'
) {
  const clean = (rawText || '').replace(BIDI_CONTROL_RE, '');
  if (!clean) return;

  // Pure LTR text (e.g. `2026-12-31 23:05` with no Arabic chars)
  if (!/[\u0600-\u06FF]/.test(clean)) {
    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = align;
    ctx.fillText(clean, x, y, maxWidth);
    ctx.restore();
    return;
  }

  CANVAS_LTR_TOKEN_RE.lastIndex = 0;
  if (!CANVAS_LTR_TOKEN_RE.test(clean)) {
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = align;
    ctx.fillText(clean, x, y, maxWidth);
    ctx.restore();
    return;
  }

  CANVAS_LTR_TOKEN_RE.lastIndex = 0;
  const segments: Array<{ text: string; isLtr: boolean }> = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = CANVAS_LTR_TOKEN_RE.exec(clean)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        text: clean.slice(lastIndex, match.index),
        isLtr: false,
      });
    }
    segments.push({ text: match[0], isLtr: true });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < clean.length) {
    segments.push({ text: clean.slice(lastIndex), isLtr: false });
  }

  ctx.save();
  const measured = segments.map((seg) => {
    ctx.direction = seg.isLtr ? 'ltr' : 'rtl';
    return { ...seg, width: ctx.measureText(seg.text).width };
  });
  const totalWidth = measured.reduce((sum, seg) => sum + seg.width, 0);
  const scaleX =
    maxWidth > 0 && totalWidth > maxWidth ? maxWidth / totalWidth : 1;

  ctx.translate(x, y);
  if (scaleX < 1) {
    ctx.scale(scaleX, 1);
  }
  let cursorX = align === 'center' ? totalWidth / 2 : 0;
  for (const seg of measured) {
    ctx.direction = seg.isLtr ? 'ltr' : 'rtl';
    ctx.textAlign = 'right';
    ctx.fillText(seg.text, cursorX, 0);
    cursorX -= seg.width;
  }
  ctx.restore();
}

export function wrapCanvasLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 8
): string[] {
  const paragraphs = String(text || '').split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      continue;
    }
    let current = words[0];
    for (let i = 1; i < words.length; i += 1) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
        if (lines.length >= maxLines) {
          lines[lines.length - 1] = `${lines[lines.length - 1]}…`;
          return lines;
        }
      }
    }
    lines.push(current);
    if (lines.length >= maxLines) {
      return lines.slice(0, maxLines);
    }
  }
  return lines.length > 0 ? lines : ['—'];
}

/**
 * Draws the iconic Pullman split-offset 45° diagonal-striped circle emblem
 * in Electric Mint Green (#4ADE80), matching Reference Images 1 & 2.
 */
export function drawPullmanSplitEmblem(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color = '#8BB5A3'
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  ctx.translate(cx, cy);
  ctx.rotate(-Math.PI / 4);

  const pitch = r * 0.285;
  const stripeH = pitch * 0.5;
  const extent = r * 1.45;

  ctx.fillStyle = color;

  // Left half (x < 0)
  ctx.save();
  ctx.beginPath();
  ctx.rect(-extent, -extent, extent, extent * 2);
  ctx.clip();
  for (let y = -extent; y <= extent; y += pitch) {
    ctx.fillRect(-extent, y, extent, stripeH);
  }
  ctx.restore();

  // Right half (x >= 0), shifted by half a pitch to form the checkered diagonal seam
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, -extent, extent, extent * 2);
  ctx.clip();
  for (let y = -extent + stripeH; y <= extent + pitch; y += pitch) {
    ctx.fillRect(0, y, extent, stripeH);
  }
  ctx.restore();

  ctx.restore();
}

/**
 * Draws the unified Official Pullman Zamzam Makkah Forest-Charcoal (#1F3A31) header banner:
 * - Left: white lowercase geometric "pullman" wordmark + striped circular sphere emblem + "ZAMZAM MAKKAH | زمزم مكة"
 * - Right: bold "فندق زمزم بولمان مكة — إدارة السلامة والصحة المهنية" + Arabic report title + English uppercase subtitle + refId badge
 */
export function drawPullmanCardHeader(
  ctx: CanvasRenderingContext2D,
  width: number,
  moduleTitleAr: string,
  moduleTitleEn: string,
  fontStackAr: string,
  fontStackEn: string,
  refId?: string
): number {
  const headerH = 176;

  // Approved Official Pullman Zamzam Makkah Dark Olive (#47524A) banner
  ctx.fillStyle = '#47524A';
  ctx.fillRect(0, 0, width, headerH);

  // Approved Emerald (#15803D) accent divider
  ctx.fillStyle = '#15803D';
  ctx.fillRect(0, headerH - 6, width, 6);

  // Left Brand Lockup (always LTR)
  ctx.save();
  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `400 48px ${fontStackEn}`;
  const word = 'pullman';
  let wx = 46;
  for (const ch of word) {
    ctx.fillText(ch, wx, 78);
    wx += ctx.measureText(ch).width + 2.6;
  }

  // Diagonal-striped circular Pullman sphere emblem (#86EFAC)
  const emblemCx = wx + 40;
  const emblemCy = 64;
  drawPullmanSplitEmblem(ctx, emblemCx, emblemCy, 33, '#86EFAC');

  // Bilingual property lockup beneath wordmark
  ctx.font = `700 15px ${fontStackEn}`;
  ctx.fillStyle = '#EDF2EE';
  const enSub = 'ZAMZAM MAKKAH';
  ctx.fillText(enSub, 48, 114);
  const enSubW = ctx.measureText(enSub).width;
  ctx.fillStyle = '#86EFAC';
  ctx.fillText(' | ', 48 + enSubW, 114);
  const pipeW = ctx.measureText(' | ').width;
  ctx.fillStyle = '#EDF2EE';
  ctx.font = `700 15.5px ${fontStackAr}`;
  ctx.fillText('زمزم مكة', 48 + enSubW + pipeW, 114);

  // Reference code pill neatly inside the official letterhead (when provided)
  if (refId) {
    ctx.font = `800 14px "IBM Plex Mono", ${fontStackEn}`;
    const refText = `REF: ${refId}`;
    const badgeW = Math.min(340, Math.max(170, ctx.measureText(refText).width + 28));
    drawRoundedRect(ctx, 46, 128, badgeW, 30, 8);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(134, 239, 172, 0.45)';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(refText, 60, 148, badgeW - 24);
  }
  ctx.restore();

  // Right Bilingual Module Title (RTL aligned)
  ctx.save();
  const maxTitleW = width - 480;
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  const rx = width - 46;

  ctx.fillStyle = '#BBF7D0';
  ctx.font = `800 19px ${fontStackAr}`;
  ctx.fillText(
    'فندق بولمان زمزم مكة — إدارة السلامة والصحة المهنية',
    rx,
    46,
    maxTitleW
  );

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 33px ${fontStackAr}`;
  ctx.fillText(moduleTitleAr, rx, 98, maxTitleW);

  ctx.direction = 'ltr';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#DCE5DD';
  ctx.font = `700 14px ${fontStackEn}`;
  ctx.fillText(moduleTitleEn.toUpperCase(), rx, 134, maxTitleW);
  ctx.restore();

  return headerH;
}

/**
 * Draws the unified Official Pullman Zamzam Makkah Dark Olive (#47524A) bottom footer bar
 * with emerald top divider (#15803D) and unified Makkah timestamp (Asia/Riyadh).
 */
export function drawPullmanFooterBar(
  ctx: CanvasRenderingContext2D,
  width: number,
  totalHeight: number,
  fontStackAr: string,
  fontStackEn = '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif',
  makkahTimestamp?: string
) {
  const footerH = 74;
  const fy = totalHeight - footerH;
  ctx.fillStyle = '#47524A';
  ctx.fillRect(0, fy, width, footerH);

  ctx.fillStyle = '#15803D';
  ctx.fillRect(0, fy, width, 4);

  const stampText = makkahTimestamp || formatMakkahTimestamp(new Date().toISOString(), true);

  ctx.save();
  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 15.5px ${fontStackAr}`;
  ctx.fillText(
    `فندق بولمان زمزم مكة — إدارة السلامة والصحة المهنية  |  توقيت مكة المكرمة (Asia/Riyadh): \u2066${stampText}\u2069`,
    width / 2,
    fy + 32,
    width - 60
  );

  ctx.direction = 'ltr';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#BBF7D0';
  ctx.font = `700 12.5px ${fontStackEn}`;
  ctx.fillText(
    'PULLMAN ZAMZAM MAKKAH — Safety & Occupational Health Department',
    width / 2,
    fy + 56,
    width - 60
  );
  ctx.restore();
}

function getTonePalette(tone: 'ok' | 'warn' | 'danger' | 'info' | 'neutral') {
  switch (tone) {
    case 'ok':
      return {
        bg: '#FFFFFF',
        border: '#CBD5CE',
        badgeBg: '#15803D',
        badgeText: '#FFFFFF',
        symbol: '✓',
        text: '#1F2922',
        subText: '#47524A',
      };
    case 'warn':
      return {
        bg: '#FFFFFF',
        border: '#E7D2A3',
        badgeBg: '#9A5B04',
        badgeText: '#FFFFFF',
        symbol: '!',
        text: '#1F2922',
        subText: '#7C4A03',
      };
    case 'danger':
      return {
        bg: '#FFFFFF',
        border: '#DEC2C2',
        badgeBg: '#991B1B',
        badgeText: '#FFFFFF',
        symbol: '!',
        text: '#7F1D1D',
        subText: '#991B1B',
      };
    case 'info':
      return {
        bg: '#FFFFFF',
        border: '#CBD5CE',
        badgeBg: '#47524A',
        badgeText: '#FFFFFF',
        symbol: '✓',
        text: '#1F2922',
        subText: '#47524A',
      };
    default:
      return {
        bg: '#FFFFFF',
        border: '#CBD5CE',
        badgeBg: '#5C6960',
        badgeText: '#FFFFFF',
        symbol: '✓',
        text: '#1F2922',
        subText: '#5C6960',
      };
  }
}

function getStatusPillColors(tone: 'ok' | 'warn' | 'danger' | 'info' = 'ok') {
  switch (tone) {
    case 'warn':
      return { bg: '#FEF9EC', border: '#E7D2A3', text: '#7C4A03', checkBg: '#9A5B04' };
    case 'danger':
      return { bg: '#FEF2F2', border: '#FECACA', text: '#991B1B', checkBg: '#991B1B' };
    case 'info':
      return { bg: '#F4F6F4', border: '#CBD5CE', text: '#47524A', checkBg: '#47524A' };
    default:
      return { bg: '#ECFDF5', border: '#86EFAC', text: '#15803D', checkBg: '#15803D' };
  }
}

/**
 * Renders any PullmanCardBlueprint into a high-resolution PNG Blob matching Reference Image 2.
 */
export async function renderPullmanCardBlob(
  blueprint: PullmanCardBlueprint
): Promise<Blob> {
  try {
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      await document.fonts.ready;
    }
  } catch {
    // Fallback to system font
  }

  const width = 1200;
  const pad = 42;
  const innerW = width - pad * 2;
  const fontStackAr = '"Cairo", system-ui, -apple-system, sans-serif';
  const fontStackEn = '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
  const fontSignature =
    '"Aref Ruqaa", "Dancing Script", "Cairo", Georgia, cursive';

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) {
    throw new Error('Canvas 2D context unavailable');
  }

  // Pre-measure every section height cleanly
  interface MeasuredSection {
    section: CardSection;
    height: number;
    measuredRows?: Array<{ arLines: string[]; enLines: string[]; rowH: number }>;
    photoRect?: { drawW: number; drawH: number };
  }

  const secHeaderH = 48;
  const measuredSections: MeasuredSection[] = blueprint.sections.map((sec) => {
    if (sec.kind === 'grid') {
      const cols = sec.columns || (sec.cells.length >= 6 ? 4 : 2);
      const rowCount = Math.ceil(sec.cells.length / cols);
      const rowH = cols >= 4 ? 86 : 78;
      const gap = 12;
      return {
        section: sec,
        height:
          secHeaderH +
          16 +
          rowCount * rowH +
          Math.max(0, rowCount - 1) * gap +
          16,
      };
    }

    if (sec.kind === 'tiles') {
      const cols = sec.columns || 4;
      const rowCount = Math.ceil(sec.tiles.length / cols);
      const tileH = cols >= 4 ? 104 : 78;
      const gap = 14;
      return {
        section: sec,
        height:
          secHeaderH +
          18 +
          rowCount * tileH +
          Math.max(0, rowCount - 1) * gap +
          18,
      };
    }

    if (sec.kind === 'photo') {
      const maxW = innerW - 40;
      const maxH = 420;
      const natW = Math.max(1, sec.image.naturalWidth || sec.image.width || 800);
      const natH = Math.max(1, sec.image.naturalHeight || sec.image.height || 600);
      const scale = Math.min(maxW / natW, maxH / natH, 1);
      const drawW = Math.round(natW * scale);
      const drawH = Math.round(natH * scale);
      return {
        section: sec,
        height: secHeaderH + 20 + drawH + (sec.captionAr ? 34 : 20),
        photoRect: { drawW, drawH },
      };
    }

    // rows
    const measuredRows = sec.rows.map((r) => {
      const mainText = r.labelAr && r.valueAr ? `${r.labelAr}: ${r.valueAr}` : r.ar;
      mCtx.font = `700 19px ${fontStackAr}`;
      const arLines = wrapCanvasLines(mCtx, mainText, innerW - 56, 10);
      const subText = r.labelEn || r.en || '';
      mCtx.font = `500 14px ${fontStackEn}`;
      const enLines = subText ? wrapCanvasLines(mCtx, subText, innerW - 56, 2) : [];
      const rowH =
        14 +
        arLines.length * 29 +
        (enLines.length > 0 ? 4 + enLines.length * 20 : 0) +
        14;
      return { arLines, enLines, rowH };
    });
    const rowsTotal = measuredRows.reduce((sum, item) => sum + item.rowH, 0);
    return {
      section: sec,
      height: secHeaderH + Math.max(rowsTotal, 58) + 10,
      measuredRows,
    };
  });

  const headerH = 176;
  const refBarH = 74;
  const sectionGap = 18;
  const sectionsTotalH = measuredSections.reduce(
    (sum, s) => sum + s.height + sectionGap,
    0
  );
  const sigSectionH = blueprint.signatures.length > 0 ? secHeaderH + 190 : 0;
  const footerH = 74;
  const totalHeight =
    headerH +
    refBarH +
    14 +
    sectionsTotalH +
    (sigSectionH > 0 ? sigSectionH + 22 : 12) +
    footerH;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = totalHeight;
  const ctx = canvas.getContext('2d')!;

  // Crisp Pure White Canvas Background (#FFFFFF)
  ctx.fillStyle = PULLMAN_COLORS.canvasBg;
  ctx.fillRect(0, 0, width, totalHeight);

  // 1. Top Pullman Zamzam Makkah Deep Emerald Banner (#133A2A)
  drawPullmanCardHeader(
    ctx,
    width,
    blueprint.moduleTitleAr,
    blueprint.moduleTitleEn,
    fontStackAr,
    fontStackEn,
    blueprint.refId
  );

  // 2. Crisp Pure White Reference & Status Pill Bar:
  //    Left: "الرقم المرجعي: <REF_ID>"
  //    Right: Bright green pill badge with checkmark "مؤكد ومعتمد | CONFIRMED & APPROVED"
  const refTop = headerH;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, refTop, width, refBarH);
  ctx.beginPath();
  ctx.moveTo(pad, refTop + refBarH - 1);
  ctx.lineTo(width - pad, refTop + refBarH - 1);
  ctx.strokeStyle = PULLMAN_COLORS.divider;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.save();
  // Left side: Reference Number (cleanly aligned left)
  ctx.direction = 'rtl';
  ctx.textAlign = 'left';
  ctx.fillStyle = PULLMAN_COLORS.emeraldBanner;
  ctx.font = `800 20px ${fontStackAr}`;
  ctx.fillText(`الرقم المرجعي: ${blueprint.refId}`, pad, refTop + 44, innerW * 0.46);

  // Right side: Bright Green Pill Badge with Checkmark
  const pillColors = getStatusPillColors(blueprint.statusTone || 'ok');
  ctx.font = `800 16px ${fontStackAr}`;
  const pillLabel = blueprint.statusPillText;
  const pillTextW = ctx.measureText(pillLabel).width;
  const pillW = Math.min(innerW * 0.52, Math.max(270, pillTextW + 70));
  const pillH = 40;
  const pillX = width - pad - pillW;
  const pillY = refTop + Math.round((refBarH - pillH) / 2);

  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 20);
  ctx.fillStyle = pillColors.bg;
  ctx.fill();
  ctx.strokeStyle = pillColors.border;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Checkmark circle inside pill (right side)
  const chkR = 11;
  const chkCx = pillX + pillW - 22;
  const chkCy = pillY + pillH / 2;
  ctx.beginPath();
  ctx.arc(chkCx, chkCy, chkR, 0, Math.PI * 2);
  ctx.fillStyle = pillColors.checkBg;
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `900 13px ${fontStackEn}`;
  ctx.fillText('✓', chkCx, chkCy + 4.5);

  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = pillColors.text;
  ctx.font = `800 16px ${fontStackAr}`;
  ctx.fillText(pillLabel, chkCx - chkR - 10, pillY + 26, pillW - 52);
  ctx.restore();

  let y = headerH + refBarH + 14;

  // Helper to draw a unified section card with #F1F5F2 light gray title bar
  const drawUnifiedSectionFrame = (
    topY: number,
    cardH: number,
    titleAr: string,
    titleEn: string
  ) => {
    drawRoundedRect(ctx, pad, topY, innerW, cardH, 12);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();

    // Light gray title bar (#F1F5F2)
    drawTopRoundedRect(ctx, pad, topY, innerW, secHeaderH, 12);
    ctx.fillStyle = PULLMAN_COLORS.cardHeaderBg;
    ctx.fill();

    // Clean hairline border
    drawRoundedRect(ctx, pad, topY, innerW, cardH, 12);
    ctx.strokeStyle = PULLMAN_COLORS.border;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(pad, topY + secHeaderH);
    ctx.lineTo(pad + innerW, topY + secHeaderH);
    ctx.strokeStyle = PULLMAN_COLORS.border;
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // Bilingual section header (Arabic right, English left)
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.fillStyle = PULLMAN_COLORS.emeraldBanner;
    ctx.font = `800 19px ${fontStackAr}`;
    ctx.fillText(titleAr, width - pad - 20, topY + 31, innerW * 0.56);

    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.fillStyle = PULLMAN_COLORS.textSecondary;
    ctx.font = `700 14px ${fontStackEn}`;
    ctx.fillText(titleEn, pad + 20, topY + 30, innerW * 0.42);
    ctx.restore();
  };

  // 3. Render Structured Clean White Sections
  for (const ms of measuredSections) {
    const sec = ms.section;
    const cardH = ms.height;
    drawUnifiedSectionFrame(y, cardH, sec.titleAr, sec.titleEn);

    const bodyTop = y + secHeaderH;

    if (sec.kind === 'grid') {
      const cols = sec.columns || (sec.cells.length >= 6 ? 4 : 2);
      const gap = 12;
      const rowH = cols >= 4 ? 86 : 78;
      const areaW = innerW - 36;
      const cellW = (areaW - gap * (cols - 1)) / cols;

      sec.cells.forEach((cell, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        // Right-to-left column placement
        const bx = width - pad - 18 - (col + 1) * cellW - col * gap;
        const by = bodyTop + 16 + row * (rowH + gap);

        drawRoundedRect(ctx, bx, by, cellW, rowH, 10);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.strokeStyle = PULLMAN_COLORS.border;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.save();
        if (cell.labelAr && cell.value !== undefined) {
          ctx.direction = 'rtl';
          ctx.textAlign = 'right';
          ctx.fillStyle = PULLMAN_COLORS.textMuted;
          ctx.font = `700 13.5px ${fontStackAr}`;
          ctx.fillText(cell.labelAr, bx + cellW - 14, by + 24, cellW - 28);

          ctx.fillStyle = PULLMAN_COLORS.textPrimary;
          ctx.font = `800 17.5px ${fontStackAr}`;
          drawBidiSafeCanvasText(
            ctx,
            cell.value || '—',
            bx + cellW - 14,
            by + 54,
            cellW - 28,
            'right'
          );

          if (cell.labelEn) {
            ctx.direction = 'ltr';
            ctx.textAlign = 'right';
            ctx.fillStyle = '#85968C';
            ctx.font = `600 11.5px ${fontStackEn}`;
            ctx.fillText(cell.labelEn, bx + cellW - 14, by + 75, cellW - 28);
          }
        } else {
          ctx.fillStyle = PULLMAN_COLORS.textPrimary;
          ctx.font = `800 17.5px ${fontStackAr}`;
          drawBidiSafeCanvasText(
            ctx,
            cell.ar,
            bx + cellW - 14,
            by + 32,
            cellW - 28,
            'right'
          );

          ctx.direction = 'ltr';
          ctx.textAlign = 'right';
          ctx.fillStyle = PULLMAN_COLORS.textSecondary;
          ctx.font = `600 13.5px ${fontStackEn}`;
          ctx.fillText(cell.en, bx + cellW - 14, by + 58, cellW - 28);
        }
        ctx.restore();
      });
    } else if (sec.kind === 'tiles') {
      const cols = sec.columns || 4;
      const gap = 14;
      const tileH = cols >= 4 ? 104 : 78;
      const areaW = innerW - 36;
      const tileW = (areaW - gap * (cols - 1)) / cols;

      sec.tiles.forEach((tile, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const tx = width - pad - 18 - (col + 1) * tileW - col * gap;
        const ty = bodyTop + 18 + row * (tileH + gap);
        const pal = getTonePalette(tile.tone);

        drawRoundedRect(ctx, tx, ty, tileW, tileH, 10);
        ctx.fillStyle = pal.bg;
        ctx.fill();
        ctx.strokeStyle = pal.border;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        if (cols >= 4 && tile.badgeText !== undefined) {
          // Compact numeric stat tile (e.g. Shift Attendance 5 counters)
          ctx.save();
          ctx.textAlign = 'center';
          ctx.fillStyle = pal.text;
          ctx.font = `800 28px ${fontStackEn}`;
          ctx.fillText(tile.badgeText, tx + tileW / 2, ty + 38, tileW - 14);
          ctx.direction = 'rtl';
          ctx.font = `700 15px ${fontStackAr}`;
          ctx.fillText(tile.ar, tx + tileW / 2, ty + 66, tileW - 14);
          ctx.direction = 'ltr';
          ctx.fillStyle = pal.subText;
          ctx.font = `600 12px ${fontStackEn}`;
          ctx.fillText(tile.en, tx + tileW / 2, ty + 88, tileW - 14);
          ctx.restore();
        } else if (cols >= 4) {
          // 4 side-by-side crisp white status boxes with green checkmarks
          const circleR = 14;
          const cx = tx + tileW - 24;
          const cy = ty + 24;

          ctx.beginPath();
          ctx.arc(cx, cy, circleR, 0, Math.PI * 2);
          ctx.fillStyle = pal.badgeBg;
          ctx.fill();

          ctx.save();
          ctx.textAlign = 'center';
          ctx.fillStyle = pal.badgeText;
          ctx.font = `900 15px ${fontStackEn}`;
          ctx.fillText(pal.symbol, cx, cy + 5.5);

          ctx.direction = 'rtl';
          ctx.textAlign = 'right';
          ctx.fillStyle = PULLMAN_COLORS.textMuted;
          ctx.font = `700 13.5px ${fontStackAr}`;
          ctx.fillText(tile.ar, cx - circleR - 8, ty + 29, tileW - 56);

          ctx.fillStyle = pal.text;
          ctx.font = `800 17px ${fontStackAr}`;
          ctx.fillText(
            tile.valueAr || tile.ar,
            tx + tileW - 14,
            ty + 64,
            tileW - 28
          );

          ctx.direction = 'ltr';
          ctx.textAlign = 'right';
          ctx.fillStyle = pal.subText;
          ctx.font = `600 12px ${fontStackEn}`;
          ctx.fillText(tile.en, tx + tileW - 14, ty + 88, tileW - 28);
          ctx.restore();
        } else {
          // 2- or 3-column wide status tile with green checkmark circle
          const circleR = 16;
          const cx = tx + tileW - 28;
          const cy = ty + tileH / 2;

          ctx.beginPath();
          ctx.arc(cx, cy, circleR, 0, Math.PI * 2);
          ctx.fillStyle = pal.badgeBg;
          ctx.fill();

          ctx.save();
          ctx.textAlign = 'center';
          ctx.fillStyle = pal.badgeText;
          ctx.font = `900 16px ${fontStackEn}`;
          ctx.fillText(pal.symbol, cx, cy + 6);

          const textRightX = cx - circleR - 14;
          const maxTextW = tileW - circleR * 2 - 42;
          ctx.direction = 'rtl';
          ctx.textAlign = 'right';
          ctx.fillStyle = pal.text;
          ctx.font = `800 18px ${fontStackAr}`;
          ctx.fillText(tile.valueAr ? `${tile.ar}: ${tile.valueAr}` : tile.ar, textRightX, ty + 33, maxTextW);

          ctx.direction = 'ltr';
          ctx.textAlign = 'right';
          ctx.fillStyle = pal.subText;
          ctx.font = `600 13.5px ${fontStackEn}`;
          ctx.fillText(tile.en, textRightX, ty + 57, maxTextW);
          ctx.restore();
        }
      });
    } else if (sec.kind === 'rows' && ms.measuredRows) {
      let ry = bodyTop + 4;
      ms.measuredRows.forEach((mr, idx) => {
        if (idx > 0) {
          ctx.beginPath();
          ctx.moveTo(pad + 20, ry);
          ctx.lineTo(width - pad - 20, ry);
          ctx.strokeStyle = PULLMAN_COLORS.divider;
          ctx.lineWidth = 1.1;
          ctx.stroke();
        }

        let lineY = ry + 30;
        ctx.save();
        ctx.fillStyle = PULLMAN_COLORS.textPrimary;
        ctx.font = `700 19px ${fontStackAr}`;
        for (const line of mr.arLines) {
          drawBidiSafeCanvasText(
            ctx,
            line,
            width - pad - 22,
            lineY,
            innerW - 44,
            'right'
          );
          lineY += 29;
        }

        if (mr.enLines.length > 0) {
          lineY += 2;
          ctx.direction = 'ltr';
          ctx.textAlign = 'left';
          ctx.fillStyle = PULLMAN_COLORS.textMuted;
          ctx.font = `600 13.5px ${fontStackEn}`;
          for (const line of mr.enLines) {
            ctx.fillText(line, pad + 22, lineY, innerW - 44);
            lineY += 20;
          }
        }
        ctx.restore();

        ry += mr.rowH;
      });
    } else if (sec.kind === 'photo' && ms.photoRect) {
      const { drawW, drawH } = ms.photoRect;
      const imgX = pad + Math.round((innerW - drawW) / 2);
      const imgY = bodyTop + 18;

      ctx.save();
      drawRoundedRect(ctx, imgX, imgY, drawW, drawH, 10);
      ctx.clip();
      ctx.drawImage(sec.image, imgX, imgY, drawW, drawH);
      ctx.restore();

      drawRoundedRect(ctx, imgX, imgY, drawW, drawH, 10);
      ctx.strokeStyle = PULLMAN_COLORS.border;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      if (sec.captionAr) {
        ctx.save();
        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.fillStyle = PULLMAN_COLORS.textSecondary;
        ctx.font = `700 14px ${fontStackAr}`;
        ctx.fillText(sec.captionAr, pad + innerW / 2, imgY + drawH + 22, innerW - 44);
        ctx.restore();
      }
    }

    y += cardH + sectionGap;
  }

  // 4. Bottom Signatures & Approvals Section ("التوقيعات والاعتماد | Signatures & Approvals")
  //    Two distinct white cards with blue cursive signatures & timestamps
  if (blueprint.signatures.length > 0) {
    drawUnifiedSectionFrame(
      y,
      sigSectionH,
      blueprint.signaturesTitleAr || 'التوقيعات والاعتماد',
      blueprint.signaturesTitleEn || 'Signatures & Approvals'
    );

    const count = blueprint.signatures.length;
    const gap = 18;
    const areaW = innerW - 36;
    const boxW = (areaW - gap * (count - 1)) / count;
    const boxH = 158;
    const boxesTop = y + secHeaderH + 16;

    blueprint.signatures.forEach((sig, idx) => {
      // Right-to-left box ordering: index 0 = right (Reporting Officer), index 1 = left (Duty Manager / Approver)
      const bx = width - pad - 18 - (idx + 1) * boxW - idx * gap;
      const by = boxesTop;

      drawRoundedRect(ctx, bx, by, boxW, boxH, 10);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.strokeStyle = PULLMAN_COLORS.border;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      const centerX = bx + boxW / 2;

      ctx.save();
      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.fillStyle = PULLMAN_COLORS.emeraldBanner;
      ctx.font = `800 17px ${fontStackAr}`;
      ctx.fillText(sig.titleAr, centerX, by + 28, boxW - 24);

      ctx.direction = 'ltr';
      ctx.fillStyle = PULLMAN_COLORS.textMuted;
      ctx.font = `600 12.5px ${fontStackEn}`;
      ctx.fillText(sig.titleEn, centerX, by + 48, boxW - 24);

      if (sig.signatureImage) {
        const availW = boxW - 48;
        const availH = 62;
        const scale = Math.min(
          availW / Math.max(sig.signatureImage.width, 1),
          availH / Math.max(sig.signatureImage.height, 1)
        );
        const dw = sig.signatureImage.width * scale;
        const dh = sig.signatureImage.height * scale;
        ctx.drawImage(
          sig.signatureImage,
          centerX - dw / 2,
          by + 56 + (availH - dh) / 2,
          dw,
          dh
        );
      } else if (sig.textOnly && sig.signerName) {
        // Automated system text attribution (no manual cursive signature)
        ctx.direction = 'rtl';
        ctx.fillStyle = PULLMAN_COLORS.emeraldBanner;
        ctx.font = `800 18px ${fontStackAr}`;
        ctx.fillText(
          sig.signerName,
          centerX,
          sig.subtitleAr ? by + 84 : by + 95,
          boxW - 28
        );
        if (sig.subtitleAr) {
          ctx.fillStyle = '#2D6A42';
          ctx.font = `600 12.5px ${fontStackAr}`;
          ctx.fillText(sig.subtitleAr, centerX, by + 109, boxW - 28);
        }
      } else if (sig.signerName) {
        // Blue cursive calligraphic signature + graceful pen underline flourish
        ctx.direction = 'rtl';
        ctx.fillStyle = PULLMAN_COLORS.signatureBlue;
        ctx.font = `italic 700 28px ${fontSignature}`;
        ctx.fillText(sig.signerName, centerX, by + 98, boxW - 36);

        ctx.beginPath();
        ctx.moveTo(centerX - Math.min(115, boxW * 0.28), by + 110);
        ctx.quadraticCurveTo(
          centerX,
          by + 104,
          centerX + Math.min(115, boxW * 0.28),
          by + 112
        );
        ctx.strokeStyle = 'rgba(29, 78, 216, 0.45)';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      } else {
        ctx.direction = 'rtl';
        ctx.fillStyle = PULLMAN_COLORS.textMuted;
        ctx.font = `600 14px ${fontStackAr}`;
        ctx.fillText('بانتظار التوقيع والاعتماد', centerX, by + 96, boxW - 28);
      }

      // Divider line above timestamp
      ctx.beginPath();
      ctx.moveTo(bx + 24, by + 126);
      ctx.lineTo(bx + boxW - 24, by + 126);
      ctx.strokeStyle = PULLMAN_COLORS.divider;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = PULLMAN_COLORS.textSecondary;
      ctx.font = `600 12.5px "IBM Plex Mono", ${fontStackAr}, monospace`;
      drawBidiSafeCanvasText(
        ctx,
        sig.timestamp || '—',
        centerX,
        by + 146,
        boxW - 24,
        'center'
      );
      ctx.restore();
    });
  }

  // 5. Full-width Official Pullman Zamzam Makkah Deep Emerald Footer Bar (#133A2A)
  drawPullmanFooterBar(ctx, width, totalHeight, fontStackAr, fontStackEn);

  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Failed to encode Pullman PNG card'));
        },
        'image/png',
        0.95
      );
    } catch (err) {
      reject(err);
    }
  });
}

/* ============================================================================
 * MODULE 1: SHIFT ATTENDANCE ROSTER PNG CARD (ATT-...) WITH 5th "راحة / Day Off"
 * ============================================================================ */
export async function generateShiftAttendanceCardBlob(
  rec: ShiftAttendanceRecord,
  _lang: Language = 'ar',
  activeWorksCount = 0
): Promise<Blob> {
  const shiftAr = translateSystemKey(rec.shift, 'ar');
  const shiftEn = translateSystemKey(rec.shift, 'en');
  const defaultHours = getExportShiftHours(rec.shift);
  const markedEntries = (rec.entries || []).filter((e) => e.status !== 'unmarked');
  const summary = computeAttendanceSummary(markedEntries);
  const autoCount = summary.autoPresent || 0;
  const manualCount = summary.manualPresent || 0;

  const rosterRows: CardSummaryRow[] = markedEntries.slice(0, 14).map((ent, idx) => {
    const stAr = getCanonicalStatusLabel(ent.status, 'ar', ent.verificationMethod);
    const stEn = getCanonicalStatusLabel(ent.status, 'en', ent.verificationMethod);
    const onDutyFlag = isOnDutyAttendanceEntry(ent);
    const { from: fromT, to: toT } = resolveUnifiedDisplayShiftHours(
      rec.shift,
      ent.shiftFrom || defaultHours.from,
      ent.shiftTo || defaultHours.to
    );
    const checkInClock = ent.checkInTimeLabel
      ? ` · دخول \u2066${ent.checkInTimeLabel}\u2069`
      : '';
    const hoursAr = onDutyFlag
      ? ` · الدوام: \u2066${fromT} - ${toT}\u2069${checkInClock}`
      : '';
    const hoursEn = onDutyFlag
      ? ` | Hours: ${fromT}-${toT}${ent.checkInTimeLabel ? ` (${ent.checkInTimeLabel})` : ''}`
      : '';
    const reasonText = getEntryReasonText(ent, 'ar');
    const normalizedStatus = stAr.replace(/\s+/g, ' ').trim();
    const cleanedReason = cleanMessageBody(reasonText).replace(/\s+/g, ' ').trim();
    const isDuplicateLeaveReason =
      !cleanedReason ||
      cleanedReason === normalizedStatus ||
      (normalizedStatus === 'إجازة / راحة' &&
        (cleanedReason === 'إجازة / راحة' ||
          cleanedReason === 'إجازة/راحة' ||
          cleanedReason === 'راحة' ||
          cleanedReason === 'إجازة رسمية' ||
          cleanedReason === 'إجازة')) ||
      (normalizedStatus === 'إجازة مرضية' && cleanedReason === 'إجازة مرضية');
    const noteClean = isDuplicateLeaveReason ? '' : ` — ${cleanedReason}`;
    return {
      ar: `${idx + 1}. ${ent.userName} — ${stAr}${hoursAr}${noteClean}`,
      en: `Status: ${stEn}${hoursEn}`,
    };
  });

  if (markedEntries.length > 14) {
    rosterRows.push({
      ar: `+ (${markedEntries.length - 14}) موظف إضافي مسجل في الكشف`,
      en: `+ ${markedEntries.length - 14} additional staff recorded`,
    });
  }

  const resolvedSummaryNotes = resolveDynamicShiftSummaryNotes(
    rec,
    undefined,
    activeWorksCount
  );
  if (resolvedSummaryNotes.trim()) {
    rosterRows.push({
      ar: `الملخص التشغيلي للوردية:\n${cleanMessageBody(resolvedSummaryNotes)}`,
      en: 'Operational Shift Summary',
    });
  }

  const offLeaveCount = (summary.dayOff || 0) + (summary.officialLeave || 0);
  const sickLeaveCount = summary.sickLeave || 0;
  const substituteCount = summary.substitute || 0;
  const preparedByName = rec.editedByName || rec.supervisorName;

  return renderPullmanCardBlob({
    moduleTitleAr: 'كشف تحضير الشفت والورديات',
    moduleTitleEn: 'SHIFT ATTENDANCE & ROSTER REPORT',
    refId: rec.id,
    statusPillText: rec.locked
      ? 'معتمد ومختوم نهائياً | APPROVED & LOCKED'
      : 'مؤكد ومعتمد | CONFIRMED & SAVED',
    statusTone: 'ok',
    sections: [
      {
        kind: 'grid',
        titleAr: 'بيانات الوردية والتحضير',
        titleEn: 'Shift & Roster Details',
        cells: [
          {
            ar: `الوردية: ${shiftAr}`,
            en: `Shift: ${shiftEn}`,
          },
          {
            ar: `تاريخ التحضير: \u2066${rec.date}\u2069`,
            en: `Attendance Date: ${rec.date}`,
          },
          {
            ar: `معد الكشف / المشرف: ${preparedByName}`,
            en: `Prepared By: ${preparedByName}`,
          },
          {
            ar: `إجمالي المباشرين: ${summary.present + substituteCount} (حاضر ${summary.present} · بديل ${substituteCount})`,
            en: `Total On Duty: ${summary.present + substituteCount} (Present ${summary.present} · Sub ${substituteCount})`,
          },
        ],
      },
      {
        kind: 'tiles',
        titleAr: 'إحصائية الحضور والبدائل والإجازات والغياب',
        titleEn: 'Attendance, Substitute, Leave & Absence Summary',
        columns: 5,
        tiles: [
          {
            ar: 'حاضر',
            en: 'Present',
            tone: 'ok',
            badgeText: String(summary.present),
          },
          {
            ar: 'بديل',
            en: 'Substitute',
            tone: substituteCount > 0 ? 'info' : 'neutral',
            badgeText: String(substituteCount),
          },
          {
            ar: 'إجازة / راحة',
            en: 'Off / Leave',
            tone: 'neutral',
            badgeText: String(offLeaveCount),
          },
          {
            ar: 'إجازة مرضية',
            en: 'Sick Leave',
            tone: sickLeaveCount > 0 ? 'warn' : 'neutral',
            badgeText: String(sickLeaveCount),
          },
          {
            ar: 'غائب',
            en: 'Absent',
            tone: summary.absent > 0 ? 'danger' : 'neutral',
            badgeText: String(summary.absent),
          },
        ],
      },
      {
        kind: 'rows',
        titleAr: 'بيان الموظفين وحالة الدوام',
        titleEn: 'Staff Roster Breakdown',
        rows: rosterRows,
      },
    ],
    signatures: [
      {
        titleAr: 'معد الكشف / المشرف',
        titleEn: 'Prepared By / Shift Supervisor',
        signerName: preparedByName,
        timestamp: formatMakkahTimestamp(rec.updatedAt || rec.submittedAt, true),
      },
      {
        titleAr: 'مدير السلامة — محمد العصيمي',
        titleEn: 'Safety Manager — Mohammed Al-Osaimi',
        signerName: rec.managerApprovedBy || 'محمد العصيمي',
        timestamp: rec.managerApprovedAt
          ? formatMakkahTimestamp(rec.managerApprovedAt, true)
          : `مكة المكرمة · \u2066${rec.date}\u2069`,
      },
    ],
  });
}

/* ============================================================================
 * MODULE 2: DAILY MANAGER REPORT PNG CARD
 * ============================================================================ */
const DAILY_SECTION_DEFS: Array<{
  key: keyof SupervisorDailyReport['sections'];
  ar: string;
  en: string;
}> = [
  { key: 'warehouses', ar: 'المستودعات والمخازن', en: 'Warehouses & Storage' },
  { key: 'serviceFloors', ar: 'أدوار الخدمات P & M', en: 'Service Floors P & M' },
  { key: 'guestFloors', ar: 'أدوار النزلاء (01 - 33)', en: 'Guest Floors (01 - 33)' },
  { key: 'adminOffices', ar: 'المكاتب الإدارية', en: 'Admin Offices' },
  { key: 'elevators', ar: 'المصاعد وسلالم الطوارئ', en: 'Elevators & Stairwells' },
  { key: 'emergencyDoors', ar: 'أبواب ومسارات الهروب', en: 'Emergency Doors & Exits' },
  { key: 'lighting', ar: 'الإضاءة وإضاءة الطوارئ', en: 'General & Emergency Lighting' },
  { key: 'escapeSignage', ar: 'علامات الهروب الإرشادية', en: 'Escape Signage' },
];

export async function generateDailyReportCardBlob(
  report: SupervisorDailyReport,
  _lang: Language = 'ar'
): Promise<Blob> {
  const shiftAr = getShiftLabel('ar', report.shift);
  const shiftEn = getShiftLabel('en', report.shift);
  const dynamicAxes =
    report.axesSnapshot && report.axesSnapshot.length > 0
      ? report.axesSnapshot.map((a) => ({
          key: a.key,
          ar: a.titleAr,
          en: a.titleEn || a.titleAr,
        }))
      : DAILY_SECTION_DEFS;
  const total = dynamicAxes.length || 1;
  const compliant = dynamicAxes.filter(
    (s) => report.sections[s.key]?.status !== 'non_compliant'
  ).length;
  const pct = Math.round((compliant / total) * 100);
  const loadedSig = await loadCanvasImageSafe(report.signature);

  const tiles: CardStatusTile[] = dynamicAxes.map((sec) => {
    const item = report.sections[sec.key];
    const ok = item?.status !== 'non_compliant';
    return {
      ar: `${sec.ar}: ${ok ? 'سليم ومطابق' : 'ملاحظة / غير مطابق'}`,
      en: `${sec.en}: ${ok ? 'Compliant' : 'Action Needed'}`,
      tone: ok ? 'ok' : 'danger',
    };
  });

  const noteRows: CardSummaryRow[] = [];
  dynamicAxes.forEach((sec) => {
    const note = report.sections[sec.key]?.notes?.trim();
    if (note) {
      noteRows.push({
        ar: `${sec.ar}: ${cleanMessageBody(note)}`,
        en: sec.en,
      });
    }
  });
  noteRows.push({
    ar: `الملاحظات العامة للوردية: ${cleanMessageBody(report.generalNotes) || 'جميع مرافق الفندق مطابقة لمعايير السلامة.'}`,
    en: 'General Operational Summary',
  });
  if (report.supervisorReviewNotes?.trim()) {
    noteRows.push({
      ar: `تأكيد المشرف (${report.supervisorReviewedByName || 'المشرف'}): ${cleanMessageBody(report.supervisorReviewNotes)}`,
      en: 'Supervisor Review Confirmation',
    });
  }
  if (report.managerNotes?.trim()) {
    noteRows.push({
      ar: `توجيه مدير السلامة: ${cleanMessageBody(report.managerNotes)}`,
      en: 'Safety Manager Approval Notes',
    });
  }

  const isApproved =
    Boolean(report.managerApprovedAt) || report.status === 'approved';
  const isPendingManager = !isApproved && report.status === 'pending_manager';
  const isReturned = !isApproved && report.status === 'returned';

  return renderPullmanCardBlob({
    moduleTitleAr: 'التقرير اليومي لعمليات السلامة (HSE)',
    moduleTitleEn: 'DAILY HSE OPERATIONS REPORT',
    refId: report.id,
    statusPillText: isApproved
      ? `معتمد نهائياً (${pct}%) | APPROVED`
      : isPendingManager
        ? `بانتظار اعتماد مدير السلامة (${pct}%) | PENDING MANAGER`
        : isReturned
          ? `معاد للتعديل | RETURNED`
          : `بانتظار مراجعة المشرف (${pct}%) | PENDING SUPERVISOR`,
    statusTone: isReturned
      ? 'danger'
      : pct >= 85
        ? 'ok'
        : pct >= 60
          ? 'warn'
          : 'danger',
    sections: [
      {
        kind: 'grid',
        titleAr: 'بيانات التقرير اليومي والوردية',
        titleEn: 'Daily Report & Shift Details',
        cells: [
          { ar: `الوردية: ${shiftAr}`, en: `Shift: ${shiftEn}` },
          { ar: `التاريخ: ${report.date}`, en: `Report Date: ${report.date}` },
          {
            ar: `مُعد التقرير: ${report.supervisorName}`,
            en: `Prepared By: ${report.supervisorName}`,
          },
          {
            ar: `نسبة الامتثال: ${pct}% (${compliant} من ${total})`,
            en: `Compliance Score: ${pct}% (${compliant}/${total})`,
          },
        ],
      },
      {
        kind: 'tiles',
        titleAr: `حالة محاور الفحص اليومي (${total})`,
        titleEn: `${total} Safety Inspection Pillars`,
        columns: 2,
        tiles,
      },
      {
        kind: 'rows',
        titleAr: 'الملاحظات والتوصيات الميدانية',
        titleEn: 'Field Notes & Recommendations',
        rows: noteRows,
      },
    ],
    signatures: [
      {
        titleAr: `توقيع المشرف: ${report.supervisorName}`,
        titleEn: 'Shift Supervisor',
        signerName: report.supervisorName,
        signatureImage: loadedSig,
        timestamp: formatMakkahTimestamp(report.submittedAt),
      },
      {
        titleAr: `اعتماد مدير السلامة: ${report.managerApprovedBy || 'محمد العصيمي'}`,
        titleEn: 'Safety Manager Approval',
        signerName: report.managerApprovedBy || '',
        timestamp: report.managerApprovedAt
          ? formatMakkahTimestamp(report.managerApprovedAt)
          : 'بانتظار الاعتماد',
      },
    ],
  });
}

/* ============================================================================
 * MODULE 3: LEADERSHIP DIRECTIVE / FIELD TASK PNG CARD
 * ============================================================================ */
export async function generateTaskCardBlob(
  task: HseTask,
  _lang: Language = 'ar'
): Promise<Blob> {
  const floorsText =
    Array.isArray(task.floors) && task.floors.length > 0
      ? task.floors.join('، ')
      : task.floor;
  const assigneesText =
    Array.isArray(task.assignedToNames) && task.assignedToNames.length > 0
      ? task.assignedToNames.join('، ')
      : task.assignedToName;
  const shiftAr = translateSystemKey(task.shift || 'morning', 'ar');
  const shiftEn = translateSystemKey(task.shift || 'morning', 'en');
  const prioAr = getPriorityLabelOfficial(task.priority, 'ar');
  const prioEn = getPriorityLabelOfficial(task.priority, 'en');
  const isSupervisorDirectTask =
    task.status === 'approved' && !task.managerApprovedAt;
  const statusAr = getStatusLabel('ar', task.status, {
    isSupervisorDirect: isSupervisorDirectTask,
  });
  const statusEn = getStatusLabel('en', task.status, {
    isSupervisorDirect: isSupervisorDirectTask,
  });

  const statusTone: 'ok' | 'warn' | 'danger' =
    task.status === 'approved_by_supervisor'
      ? 'ok'
      : task.priority === 'high'
        ? 'danger'
        : 'warn';

  const freqLabel = getInspectionFrequencyLabel(
    inferTaskInspectionFrequency(task)
  );

  const rows: CardSummaryRow[] = [
    {
      ar: `عنوان المهمة: ${cleanMessageBody(task.title)}`,
      en: 'Directive Title',
    },
    ...(freqLabel
      ? [
          {
            ar: `دورية الفحص: ${freqLabel}`,
            en: 'Inspection Frequency',
          },
        ]
      : []),
    {
      ar: `تفاصيل وتعليمات التنفيذ: ${cleanMessageBody(task.instructions) || 'يرجى التنفيذ والتوثيق في النظام.'}`,
      en: 'Execution Instructions',
    },
  ];
  if (task.completionNotes?.trim()) {
    rows.push({
      ar: `توثيق الإنجاز الميداني: ${cleanMessageBody(task.completionNotes)}`,
      en: 'Field Completion Notes',
    });
  }
  if (task.supervisorNotes?.trim()) {
    rows.push({
      ar: `ملاحظات واعتماد المشرف: ${cleanMessageBody(task.supervisorNotes)}`,
      en: 'Supervisor Review Notes',
    });
  }

  return renderPullmanCardBlob({
    moduleTitleAr: 'توجيه ومهمة ميدانية',
    moduleTitleEn: 'LEADERSHIP DIRECTIVE & FIELD TASK',
    refId: task.id,
    statusPillText: `${statusAr} | ${statusEn.toUpperCase()}`,
    statusTone,
    sections: [
      {
        kind: 'grid',
        titleAr: 'بيانات المهمة والموقع',
        titleEn: 'Directive & Assignment Details',
        cells: [
          {
            ar: `الطابق / النطاق: ${floorsText}${task.locationZone ? ` (${localizeZoneLabel('ar', task.locationZone)})` : ''}`,
            en: `Floors / Zone: ${floorsText}`,
          },
          {
            ar: `المنطقة: ${localizeAreaLabel('ar', task.area)}`,
            en: `Area: ${localizeAreaLabel('en', task.area)}`,
          },
          {
            ar: `تاريخ الاستحقاق والوردية: ${task.dueDate} (${shiftAr})`,
            en: `Due Date & Shift: ${task.dueDate} (${shiftEn})`,
          },
          {
            ar: `المكلفون بالتنفيذ: ${assigneesText}`,
            en: `Assigned Staff: ${assigneesText}`,
          },
        ],
      },
      {
        kind: 'tiles',
        titleAr: 'مستوى الأولوية وحالة التنفيذ',
        titleEn: 'Priority & Execution Status',
        columns: 2,
        tiles: [
          {
            ar: `الأولوية: ${prioAr}`,
            en: `Priority Level: ${prioEn}`,
            tone:
              task.priority === 'high'
                ? 'danger'
                : task.priority === 'medium'
                  ? 'warn'
                  : 'ok',
          },
          {
            ar: `حالة الإنجاز: ${statusAr}`,
            en: `Workflow Status: ${statusEn}`,
            tone:
              task.status === 'approved_by_supervisor'
                ? 'ok'
                : task.status === 'pending_supervisor'
                  ? 'warn'
                  : 'info',
          },
        ],
      },
      {
        kind: 'rows',
        titleAr: 'التعليمات وتوثيق الإنجاز',
        titleEn: 'Instructions & Completion Summary',
        rows,
      },
    ],
    signatures: [
      {
        titleAr: `المكلفون: ${assigneesText}`,
        titleEn: 'Assigned Officer(s)',
        signerName: task.assignedToName,
        timestamp: formatMakkahTimestamp(task.updatedAt || task.createdAt),
      },
      {
        titleAr: `اعتماد المشرف: ${task.reviewedByName || 'إشراف السلامة'}`,
        titleEn: 'Supervisor Confirmation',
        signerName: task.reviewedByName || '',
        timestamp:
          task.status === 'approved_by_supervisor'
            ? formatMakkahTimestamp(task.updatedAt || task.createdAt)
            : 'قيد المتابعة',
      },
    ],
  });
}

/* ============================================================================
 * MODULE 4 & 5: FIRE/SAFETY REPORT & FLOOR INSPECTION TOUR PNG CARD
 * ============================================================================ */
export async function generateUnifiedReportCardBlob(
  report: HseReport,
  _lang: Language = 'ar'
): Promise<Blob> {
  const isInspection = report.category === 'inspection';
  const firstPhotoSrc =
    (Array.isArray(report.photos) &&
      report.photos.find((p) => Boolean(p && p.trim()))) ||
    (report as HseReport & { photoUrl?: string }).photoUrl ||
    '';
  const [loadedSupSig, loadedMgrSig, loadedObservationPhoto] =
    await Promise.all([
      loadCanvasImageSafe(report.supervisorSignature),
      loadCanvasImageSafe(report.managerSignature),
      firstPhotoSrc ? loadCanvasImageSafe(firstPhotoSrc) : Promise.resolve(null),
    ]);

  const resolved = resolveReportCardMetadata(report);
  const sevAr = getSeverityLabel('ar', report.severity);
  const sevEn = getSeverityLabel('en', report.severity);
  const statusAr = getStatusLabel('ar', report.status);
  const statusEn = getStatusLabel('en', report.status);
  const actionAr = report.actionStatus
    ? getActionStatusLabel(report.actionStatus, 'ar')
    : statusAr;
  const executorAr = resolved.responsibleDeptAr;
  const receiverAr = resolved.receivedViaAr;
  const isSharedPodiumFireAlarmCard =
    (report.notes || '').includes('نطاق موقع الإنذار:') ||
    (report.notes || '').includes('مناطق مشتركة أو خارج نطاق الفندق');
  const trackAr = isSharedPodiumFireAlarmCard
    ? resolved.reportTrackDisplayAr.replace(/\s*\(FACP\)\s*/gi, '').trim()
    : resolved.reportTrackDisplayAr;
  const makkahCreatedDisplay = formatMakkahDateTimeWithShift(
    report.createdAt,
    'ar'
  );

  const isRoutineDirectApproved = isDirectSupervisorApprovedRoutineReport(report);
  const isManagerFinalApproved = Boolean(report.managerApprovedAt);
  const isSupervisorConfirmed =
    isRoutineDirectApproved ||
    report.status === 'approved_by_supervisor' ||
    report.status === 'pending_manager' ||
    report.status === 'approved';
  const officerDisplay = `${report.createdByName || 'فريق السلامة'}${
    report.createdByLoginId ? ` (#${report.createdByLoginId})` : ''
  }`;
  const supervisorDisplay = report.reviewedByName
    ? `${report.reviewedByName}${
        report.reviewedByLoginId ? ` (#${report.reviewedByLoginId})` : ''
      }`
    : '';

  const tiles: CardStatusTile[] = [
    {
      ar: 'مستوى الخطورة',
      valueAr: sevAr,
      en: `Severity: ${sevEn}`,
      tone:
        report.severity === 'high' || report.severity === 'critical'
          ? 'danger'
          : report.severity === 'medium'
            ? 'warn'
            : 'ok',
    },
    {
      ar: 'حالة الإجراء',
      valueAr: isSharedPodiumFireAlarmCard
        ? report.actionStatus === 'resolved'
          ? 'مغلق'
          : report.actionStatus === 'in_progress'
            ? 'قيد المتابعة'
            : actionAr
        : actionAr,
      en: `Action: ${report.actionStatus === 'resolved' ? 'Resolved' : statusEn}`,
      tone:
        report.actionStatus === 'resolved' ||
        isRoutineDirectApproved ||
        isManagerFinalApproved ||
        isSupervisorConfirmed
          ? 'ok'
          : 'warn',
    },
    {
      ar: 'الجهة المسؤولة',
      valueAr: executorAr,
      en: 'Responsible Dept',
      tone: 'ok',
    },
    {
      ar: 'التأكيد والاعتماد',
      valueAr: isRoutineDirectApproved
        ? 'اعتماد مباشر بالمشرف (بلاغ روتيني دون تصعيد)'
        : isManagerFinalApproved
          ? 'معتمد ومختوم نهائياً من مدير السلامة'
          : isSupervisorConfirmed
            ? 'مؤكد من المشرف — بانتظار ختم المدير'
            : 'بانتظار مراجعة المشرف',
      en: isRoutineDirectApproved
        ? 'Supervisor Direct Approval'
        : isManagerFinalApproved
          ? 'Final Approved'
          : isSupervisorConfirmed
            ? 'Pending Manager Seal'
            : 'Pending Review',
      tone:
        isRoutineDirectApproved || isManagerFinalApproved
          ? 'ok'
          : 'warn',
    },
  ];

  const isSharedPodiumFireAlarm =
    (report.notes || '').includes('نطاق موقع الإنذار:') ||
    (report.notes || '').includes('مناطق مشتركة أو خارج نطاق الفندق');
  const sharedScopeMatch = (report.notes || '').match(
    /نطاق موقع الإنذار\s*:\s*([^\n]+)/
  );
  const sharedScopeAr = sharedScopeMatch ? sharedScopeMatch[1].trim() : '';

  const rows: CardSummaryRow[] = [
    {
      labelAr: isInspection ? 'نوع الجولة التفتيشية' : 'نوع البلاغ / العنوان',
      labelEn: isInspection ? 'Inspection Tour Title' : 'Report Title & Type',
      valueAr: cleanMessageBody(report.title),
      ar: `${isInspection ? 'نوع الجولة التفتيشية' : 'نوع البلاغ / العنوان'}: ${cleanMessageBody(report.title)}`,
    },
  ];

  if (resolved.isFireRelated && resolved.fireComponentDisplayAr) {
    const cleanComponentAr = isSharedPodiumFireAlarm
      ? 'لوحة إنذار الحريق'
      : resolved.fireComponentDisplayAr;
    rows.push({
      labelAr: 'نظام / مكوّن السلامة',
      labelEn: 'Safety / Fire Component',
      valueAr: cleanComponentAr,
      ar: `نظام / مكوّن السلامة: ${cleanComponentAr}`,
    });
  }

  if (isSharedPodiumFireAlarm && sharedScopeAr) {
    const sourceBadgeAr = sharedScopeAr.includes('داخل نطاق الفندق')
      ? 'داخل الفندق'
      : 'خارج الفندق';
    const rawFloor = (report.floor || '').trim();
    const isExternalFloor = rawFloor.startsWith('خارج');
    const floorDisplayAr =
      !rawFloor || isExternalFloor
        ? ''
        : /^(الدور|الطابق|الأدوار|الطوابق)/.test(rawFloor)
          ? rawFloor
          : `الدور ${rawFloor}`;
    const scopeDisplay = [floorDisplayAr, `${sourceBadgeAr} (${sharedScopeAr})`]
      .filter(Boolean)
      .join(' — ');
    rows.push({
      labelAr: 'نطاق ومصدر الإنذار',
      labelEn: 'Alarm Scope & Source',
      valueAr: scopeDisplay,
      ar: `نطاق ومصدر الإنذار: ${scopeDisplay}`,
    });
  }

  rows.push({
    labelAr: 'تفاصيل الملاحظة والإجراءات المنفذة',
    labelEn: 'Field Observations & Actions Taken',
    valueAr: cleanMessageBody(report.notes),
    ar: `تفاصيل الملاحظة والإجراءات المنفذة: ${cleanMessageBody(report.notes)}`,
  });

  if (report.supervisorNotes?.trim()) {
    rows.push({
      labelAr: `ملاحظات مشرف السلامة (${report.reviewedByName || 'المشرف'})`,
      labelEn: 'Safety Supervisor Notes',
      valueAr: cleanMessageBody(report.supervisorNotes),
      ar: `ملاحظات مشرف السلامة: ${cleanMessageBody(report.supervisorNotes)}`,
    });
  }
  if (report.managerNotes?.trim() || report.managerApprovedAt) {
    rows.push({
      labelAr: `اعتماد مدير السلامة (${report.managerApprovedBy || 'محمد العصيمي'})`,
      labelEn: 'HSE Manager Executive Approval',
      valueAr:
        cleanMessageBody(report.managerNotes) || 'تم الاعتماد النهائي للتقرير.',
      ar: `اعتماد مدير السلامة: ${cleanMessageBody(report.managerNotes) || 'تم الاعتماد النهائي للتقرير.'}`,
    });
  }

  const isApproved = isRoutineDirectApproved || isManagerFinalApproved;

  const statusPillText = isRoutineDirectApproved
    ? 'اعتماد مباشر (بلاغ روتيني — الموظف والمشرف دون تصعيد) | ROUTINE APPROVED'
    : isManagerFinalApproved
      ? 'معتمد ومختوم نهائياً من مدير السلامة | MANAGER SEALED'
      : isSupervisorConfirmed
        ? 'مؤكد من المشرف — بانتظار ختم مدير السلامة | PENDING MANAGER SEAL'
        : `${statusAr} | ${statusEn.toUpperCase()}`;

  const sections: CardSection[] = [
    {
      kind: 'grid',
      titleAr: 'بيانات البلاغ والموقع',
      titleEn: 'Report & Location Details',
      columns: 4,
      cells: [
        {
          labelAr: 'مسار البلاغ',
          labelEn: 'Report Track',
          value: trackAr,
          ar: `مسار البلاغ: ${trackAr}`,
          en: 'Report Track',
        },
        {
          labelAr: 'الطابق والموقع',
          labelEn: 'Floor & Zone',
          value: (() => {
            const rf = (report.floor || '').trim();
            const base =
              !rf
                ? '—'
                : /^(الطابق|الدور|الطوابق|الأدوار|خارج)/.test(rf)
                  ? rf
                  : `الطابق ${rf}`;
            return `${base}${report.locationZone ? ` — ${localizeZoneLabel('ar', report.locationZone)}` : ''}`;
          })(),
          ar: `الموقع: ${report.floor}`,
          en: 'Floor & Zone',
        },
        {
          labelAr: 'المنطقة / المرفق',
          labelEn: 'Area / Facility',
          value: localizeAreaLabel('ar', report.area),
          ar: `المنطقة: ${localizeAreaLabel('ar', report.area)}`,
          en: 'Area',
        },
        {
          labelAr: 'جهة التلقي / الرصد',
          labelEn: 'Received Via',
          value: receiverAr,
          ar: `جهة التلقي: ${receiverAr}`,
          en: 'Received Via',
        },
        {
          labelAr: 'التاريخ والوقت',
          labelEn: 'Date & Time',
          value: makkahCreatedDisplay,
          ar: `التاريخ: ${makkahCreatedDisplay}`,
          en: 'Date & Time',
        },
        {
          labelAr: 'الجهة المسؤولة',
          labelEn: 'Responsible Dept',
          value: executorAr,
          ar: `الجهة المسؤولة: ${executorAr}`,
          en: 'Responsible Dept',
        },
        {
          labelAr: 'مُعد البلاغ (الاسم والرقم)',
          labelEn: 'Reporting Officer & ID',
          value: officerDisplay,
          ar: `مُعد البلاغ: ${officerDisplay}`,
          en: 'Reporting Officer & ID',
        },
        {
          labelAr: isRoutineDirectApproved
            ? 'اعتماد المشرف المباشر (الاسم والرقم)'
            : 'الاعتماد والمراجعة',
          labelEn: isRoutineDirectApproved
            ? 'Supervisor Direct Approval & ID'
            : 'Reviewer / Approver',
          value: report.managerApprovedBy || supervisorDisplay || 'قيد المراجعة',
          ar: `المراجع: ${report.managerApprovedBy || supervisorDisplay || 'قيد المراجعة'}`,
          en: 'Approver',
        },
      ],
    },
    {
      kind: 'tiles',
      titleAr: 'حالة التصنيف والاستجابة الميدانية',
      titleEn: 'Severity & Response Status',
      columns: 4,
      tiles,
    },
    {
      kind: 'rows',
      titleAr: 'ملخص البلاغ والإجراءات المنفذة',
      titleEn: 'Report & Field Response Summary',
      rows,
    },
  ];

  if (loadedObservationPhoto) {
    sections.push({
      kind: 'photo',
      titleAr: 'الصورة الميدانية المرفقة',
      titleEn: 'Attached Field Photo',
      image: loadedObservationPhoto,
    });
  }

  const approverName =
    report.managerApprovedBy || supervisorDisplay || report.reviewedByName || 'مدير / مشرف السلامة';
  const approverSig = loadedMgrSig || loadedSupSig;
  const approverTimestamp = report.managerApprovedAt
    ? formatMakkahTimestamp(report.managerApprovedAt)
    : report.reviewedAt
      ? formatMakkahTimestamp(report.reviewedAt)
      : 'بانتظار الاعتماد';

  return renderPullmanCardBlob({
    moduleTitleAr: resolved.moduleTitleAr,
    moduleTitleEn: resolved.moduleTitleEn,
    refId: report.id,
    statusPillText,
    statusTone: isApproved
      ? 'ok'
      : report.severity === 'high' || report.severity === 'critical'
        ? 'danger'
        : 'warn',
    sections,
    signatures: [
      {
        titleAr: 'مُعد البلاغ (الاسم والرقم الوظيفي)',
        titleEn: 'Reporting Officer',
        signerName: officerDisplay,
        timestamp: makkahCreatedDisplay,
      },
      {
        titleAr: isRoutineDirectApproved
          ? 'اعتماد مشرف السلامة المباشر (دون تصعيد)'
          : report.managerApprovedAt
            ? 'الختم والاعتماد النهائي لمدير السلامة'
            : 'تأكيد واعتماد المشرف / المدير',
        titleEn: isRoutineDirectApproved
          ? 'Supervisor Direct Approval'
          : report.managerApprovedAt
            ? 'Safety Manager Final Seal'
            : 'Supervisor / Manager Confirmation',
        signerName: isRoutineDirectApproved
          ? supervisorDisplay || approverName
          : approverName,
        signatureImage: approverSig,
        timestamp: approverTimestamp,
      },
    ],
  });
}

/* ============================================================================
 * MODULE 6: MEDICAL & EMERGENCY CASE PNG CARD (Official Pullman #3B443B Template)
 * ============================================================================ */
export async function generateUnifiedMedicalCaseCardBlob(
  mc: MedicalCase,
  _lang: Language = 'ar'
): Promise<Blob> {
  const loadedSig = await loadCanvasImageSafe(mc.dutyManagerSignature);
  const specificCaseTypeAr = getMedicalCaseTypeLabel(
    mc.medicalCaseType,
    mc.medicalCaseTypeOther,
    'ar',
    mc.medicalCaseLabel
  );
  const caseTypeAr = mc.medicalCaseCategory?.trim()
    ? `${mc.medicalCaseCategory.trim()} — ${specificCaseTypeAr}`
    : specificCaseTypeAr;
  const caseTypeEn = getMedicalCaseTypeLabel(
    mc.medicalCaseType,
    mc.medicalCaseTypeOther,
    'en',
    mc.medicalCaseLabel
  );
  const patientTypeAr = getPatientTypeLabel(mc.patientType, 'ar');
  const actionAr = getMedicalActionLabel(mc.actionTaken, 'ar');
  const actionEn = getMedicalActionLabel(mc.actionTaken, 'en');
  const sevAr = getPriorityLabelOfficial(mc.caseClassification, 'ar');
  const sevEn = getPriorityLabelOfficial(mc.caseClassification, 'en');
  const reportingSourceAr = getMedicalReportingSourceLabel(
    mc.reportingSource,
    mc.reportingDepartment,
    mc.reportingSourceOther
  );
  const healthStatusAr = getMedicalHealthStatusLabel(mc.healthStatusAssessment);
  const hospitalAr =
    mc.actionTaken === 'transfer'
      ? getHospitalLabel(mc.transferDestination, mc.otherHospitalName, 'ar')
      : 'معالجة بالموقع (لا يوجد نقل)';
  const hospitalEn =
    mc.actionTaken === 'transfer'
      ? getHospitalLabel(mc.transferDestination, mc.otherHospitalName, 'en')
      : 'On-Site Care (No Transfer)';

  const allSubs = [
    ...(mc.subActions || []),
    ...(mc.otherSubActionNote?.trim() ? [mc.otherSubActionNote.trim()] : []),
  ];

  const rows: CardSummaryRow[] = [
    {
      labelAr: 'نوع الحالة الإسعافية',
      labelEn: `Case Type (${caseTypeEn})`,
      valueAr: caseTypeAr,
      ar: `نوع الحالة الإسعافية: ${caseTypeAr}`,
    },
    ...(mc.injuryBodySite?.trim()
      ? [
          {
            labelAr: 'موضع / مكان الإصابة في الجسم',
            labelEn: 'Injury Body Site',
            valueAr: mc.injuryBodySite.trim(),
            ar: `موضع / مكان الإصابة في الجسم: ${mc.injuryBodySite.trim()}`,
          },
        ]
      : []),
    {
      labelAr: 'تقييم الحالة الصحية',
      labelEn: 'Health Status Assessment',
      valueAr: healthStatusAr,
      ar: `تقييم الحالة الصحية: ${healthStatusAr}`,
    },
    {
      labelAr: 'الإجراء المتخذ وجهة النقل',
      labelEn: `Action & Destination: ${actionEn} — ${hospitalEn}`,
      valueAr: `${actionAr} — ${hospitalAr}`,
      ar: `الإجراء المتخذ وجهة النقل: ${actionAr} — ${hospitalAr}`,
    },
  ];
  if (allSubs.length > 0) {
    rows.push({
      labelAr: 'الخدمات والإجراءات المنفذة',
      labelEn: 'Procedures & First Aid Provided',
      valueAr: allSubs.join(' • '),
      ar: `الخدمات والإجراءات المنفذة: ${allSubs.join(' • ')}`,
    });
  }
  if (mc.details?.trim()) {
    rows.push({
      labelAr: 'الملاحظات الميدانية',
      labelEn: 'Field Observations',
      valueAr: cleanMessageBody(mc.details),
      ar: `الملاحظات الميدانية: ${cleanMessageBody(mc.details)}`,
    });
  }

  const makkahMedicalDateTime = formatMakkahDateAndTimeWithShift(
    mc.date,
    mc.time,
    mc.createdAt,
    'ar'
  );

  return renderPullmanCardBlob({
    moduleTitleAr: 'حالة إسعافية / إسعافات أولية',
    moduleTitleEn: 'MEDICAL & FIRST AID CASE REPORT',
    refId: mc.id,
    statusPillText: mc.dutyManagerConfirmed
      ? 'مؤكد ومعتمد | CONFIRMED & APPROVED'
      : 'بانتظار تأكيد المدير المناوب | PENDING CONFIRMATION',
    statusTone: mc.dutyManagerConfirmed
      ? 'ok'
      : mc.caseClassification === 'high'
        ? 'danger'
        : 'warn',
    sections: [
      {
        kind: 'grid',
        titleAr: 'بيانات الحالة والموقع',
        titleEn: 'Patient & Location Details',
        columns: 4,
        cells: [
          {
            labelAr: 'مسار البلاغ',
            labelEn: 'Report Track',
            value: 'حالة إسعافية / إسعافات أولية',
            ar: 'حالة إسعافية / إسعافات أولية',
            en: 'Report Track',
          },
          {
            labelAr: 'اسم الحالة والصفة',
            labelEn: 'Name & Role',
            value: `${mc.patientName} (${patientTypeAr})`,
            ar: `${mc.patientName} (${patientTypeAr})`,
            en: 'Name & Role',
          },
          {
            labelAr: 'الجنس',
            labelEn: 'Gender',
            value: getPatientGenderLabel(mc.patientGender, 'ar'),
            ar: getPatientGenderLabel(mc.patientGender, 'ar'),
            en: 'Gender',
          },
          {
            labelAr: 'العمر',
            labelEn: 'Age',
            value: mc.patientAge?.trim() || 'غير محدد',
            ar: mc.patientAge?.trim() || 'غير محدد',
            en: 'Age',
          },
          {
            labelAr: 'الجنسية',
            labelEn: 'Nationality',
            value: mc.patientNationality?.trim() || 'غير محدد',
            ar: mc.patientNationality?.trim() || 'غير محدد',
            en: 'Nationality',
          },
          {
            labelAr: 'موضع / مكان الإصابة',
            labelEn: 'Injury Body Site',
            value: mc.injuryBodySite?.trim() || 'غير محدد',
            ar: mc.injuryBodySite?.trim() || 'غير محدد',
            en: 'Injury Body Site',
          },
          {
            labelAr: 'جهة تلقي البلاغ',
            labelEn: 'Received Via',
            value: reportingSourceAr,
            ar: reportingSourceAr,
            en: 'Received Via',
          },
          {
            labelAr: 'التاريخ والوقت',
            labelEn: 'Date & Time',
            value: makkahMedicalDateTime,
            ar: makkahMedicalDateTime,
            en: 'Date & Time',
          },
          {
            labelAr: 'الطابق والغرفة / الموقع',
            labelEn: 'Floor & Room',
            value: `الطابق ${mc.floor}${mc.roomOrLocation ? ` — ${mc.roomOrLocation}` : ''}`,
            ar: `الطابق ${mc.floor}${mc.roomOrLocation ? ` — ${mc.roomOrLocation}` : ''}`,
            en: 'Floor & Room',
          },
          {
            labelAr: 'مُعد البلاغ (الاسم والرقم)',
            labelEn: 'Reporting Officer & ID',
            value: `${mc.employeeSignedByName || mc.createdByName || 'فريق السلامة'}${
              mc.employeeSignedById || mc.createdByLoginId
                ? ` (#${mc.employeeSignedById || mc.createdByLoginId})`
                : ''
            }`,
            ar: `${mc.employeeSignedByName || mc.createdByName || 'فريق السلامة'}${
              mc.employeeSignedById || mc.createdByLoginId
                ? ` (#${mc.employeeSignedById || mc.createdByLoginId})`
                : ''
            }`,
            en: 'Reporting Officer & ID',
          },
          {
            labelAr: 'المدير المناوب',
            labelEn: 'Duty Manager',
            value: mc.dutyManagerName || 'غير محدد',
            ar: mc.dutyManagerName || 'غير محدد',
            en: 'Duty Manager',
          },
        ],
      },
      {
        kind: 'tiles',
        titleAr: 'حالة التصنيف والاستجابة الطبية',
        titleEn: 'Severity & Response Status',
        columns: 4,
        tiles: [
          {
            ar: 'التصنيف',
            valueAr: sevAr,
            en: `Classification: ${sevEn}`,
            tone:
              mc.caseClassification === 'high'
                ? 'danger'
                : mc.caseClassification === 'medium'
                  ? 'warn'
                  : 'ok',
          },
          {
            ar: 'الهلال الأحمر 997',
            valueAr: mc.redCrescentNotified ? 'تم الإشعار (997)' : 'لم يُطلب',
            en: `Red Crescent 997: ${mc.redCrescentNotified ? 'Notified' : 'Not Requested'}`,
            tone: 'ok',
          },
          {
            ar: 'الإجراء المتخذ',
            valueAr: actionAr,
            en: `Action: ${actionEn}`,
            tone: 'ok',
          },
          {
            ar: 'تأكيد المدير المناوب',
            valueAr: getDutyManagerConfirmationLabel(
              Boolean(mc.dutyManagerConfirmed),
              'ar'
            ),
            en: `Duty Manager: ${getDutyManagerConfirmationLabel(Boolean(mc.dutyManagerConfirmed), 'en')}`,
            tone: mc.dutyManagerConfirmed ? 'ok' : 'warn',
          },
        ],
      },
      {
        kind: 'rows',
        titleAr: 'ملخص الحالة والإجراءات المنفذة',
        titleEn: 'Case & Medical Response Summary',
        rows,
      },
    ],
    signatures: (() => {
      const empId = mc.employeeSignedById || mc.createdByLoginId;
      const empDisplay = `${mc.employeeSignedByName || mc.createdByName || 'موظف السلامة'}${
        empId ? ` (#${empId})` : ''
      }`;
      // Strict Pullman Standard: Medical Cases keep Duty Manager drawn signature ONLY;
      // Reporting Officer and Safety Supervisor remain text-only auto-attribution.
      const list: CardSignatureBox[] = [
        {
          titleAr: 'الموظف مُعد الحالة (توثيق تلقائي)',
          titleEn: 'Reporting Officer (Auto-Recorded)',
          signerName: empDisplay,
          signatureImage: null,
          textOnly: true,
          subtitleAr: 'تم التوثيق تلقائياً من حساب النظام',
          timestamp: mc.employeeSignedAt
            ? formatMakkahTimestamp(mc.employeeSignedAt)
            : makkahMedicalDateTime,
        },
      ];
      if (mc.supervisorSignedByName) {
        list.push({
          titleAr: 'مشرف السلامة (توثيق تلقائي)',
          titleEn: 'Safety Supervisor (Auto-Recorded)',
          signerName: `${mc.supervisorSignedByName}${
            mc.supervisorSignedById ? ` (#${mc.supervisorSignedById})` : ''
          }`,
          signatureImage: null,
          textOnly: true,
          subtitleAr: 'تم التوثيق تلقائياً من حساب النظام',
          timestamp: mc.supervisorSignedAt
            ? formatMakkahTimestamp(mc.supervisorSignedAt)
            : makkahMedicalDateTime,
        });
      }
      list.push({
        titleAr: 'التوقيع الإلكتروني للمدير المناوب (للاستلام والإغلاق)',
        titleEn: 'Duty Manager Receipt & Closure E-Signature',
        signerName:
          mc.dutyManagerName || (mc.dutyManagerConfirmed ? 'المدير المناوب' : ''),
        signatureImage: loadedSig,
        timestamp: mc.dutyManagerApprovedAt
          ? formatMakkahTimestamp(mc.dutyManagerApprovedAt)
          : mc.dutyManagerConfirmed
            ? makkahMedicalDateTime
            : 'بانتظار التوقيع',
      });
      return list;
    })(),
  });
}

/* ============================================================================
 * MODULE 7: SHIFT & EQUIPMENT HANDOVER PNG CARD (STRICTLY TWO-PARTY — 2 SIGNATURES ONLY)
 * ============================================================================ */
export async function generateShiftHandoverCardBlob(
  rec: ShiftHandoverRecord,
  _lang: Language = 'ar'
): Promise<Blob> {
  const shiftAr = translateSystemKey(rec.shift, 'ar');
  const mobileAr = getEquipmentCustodyLabel(rec.departmentMobileStatus, 'ar');
  const mobileEn = getEquipmentCustodyLabel(rec.departmentMobileStatus, 'en');
  const radioAr = getEquipmentCustodyLabel(rec.radioDeviceStatus, 'ar');
  const radioEn = getEquipmentCustodyLabel(rec.radioDeviceStatus, 'en');

  const toneForCustody = (
    status: ShiftHandoverRecord['departmentMobileStatus']
  ): CardStatusTile['tone'] =>
    status === 'operational' ? 'ok' : status === 'issue' ? 'warn' : 'danger';

  const rows: CardSummaryRow[] = [
    {
      labelAr: 'ملخص الحالات الإسعافية',
      labelEn: `Medical Cases (${rec.medicalCasesCount})`,
      valueAr: `${rec.medicalCasesCount} — ${cleanMessageBody(rec.medicalCasesSummary) || 'لا توجد حالات إسعافية خلال الوردية.'}`,
      ar: `ملخص الحالات الإسعافية: ${rec.medicalCasesCount} — ${cleanMessageBody(rec.medicalCasesSummary) || 'لا توجد حالات إسعافية خلال الوردية.'}`,
    },
    {
      labelAr: 'الأحداث والجولات المباشرة',
      labelEn: 'Handled Events & Rounds',
      valueAr:
        cleanMessageBody(rec.handledEvents) ||
        'تمت الجولات الاعتيادية ولا توجد ملاحظات.',
      ar: `الأحداث والجولات المباشرة: ${cleanMessageBody(rec.handledEvents) || 'تمت الجولات الاعتيادية ولا توجد ملاحظات.'}`,
    },
    {
      labelAr: 'ملاحظات عامة ومتابعات الصيانة للوردية القادمة',
      labelEn: 'General Notes & Maintenance Follow-Ups',
      valueAr:
        cleanMessageBody(rec.generalNotes) ||
        'تم فحص الأجهزة وتسليم العهدة كاملة وبحالة ممتازة.',
      ar: `ملاحظات عامة: ${cleanMessageBody(rec.generalNotes) || 'تم فحص الأجهزة وتسليم العهدة كاملة وبحالة ممتازة.'}`,
    },
  ];

  const ongoingWorkText = (
    rec.hotelOngoingWorkSummary ||
    rec.p11OngoingSummary ||
    ''
  ).trim();
  if (ongoingWorkText && !(rec.generalNotes || '').includes(ongoingWorkText)) {
    rows.push({
      labelAr: 'ملخص الأعمال الجارية وأعمال الصيانة المفتوحة بالفندق',
      labelEn: 'Hotel Ongoing Work & Open Maintenance',
      valueAr: cleanMessageBody(ongoingWorkText),
      ar: `ملخص الأعمال الجارية والصيانة المفتوحة بالفندق: ${cleanMessageBody(ongoingWorkText)}`,
    });
  }

  if (Array.isArray(rec.openActiveWorks) && rec.openActiveWorks.length > 0) {
    const formattedList = rec.openActiveWorks
      .map((w, i) => `${i + 1}. ${formatActiveWorkHandoverSummaryLine(w)}`)
      .join(' • ');
    rows.push({
      labelAr: `الأعمال القائمة المسلَّمة للوردية القادمة (${rec.openActiveWorks.length})`,
      labelEn: `Open Active Works Handed Over (${rec.openActiveWorks.length})`,
      valueAr: formattedList,
      ar: `الأعمال القائمة المسلَّمة للوردية القادمة (${rec.openActiveWorks.length}): ${formattedList}`,
    });
  }

  if (rec.otherEquipmentNotes?.trim()) {
    rows.push({
      labelAr: 'عهدة وأجهزة إضافية',
      labelEn: 'Additional Equipment',
      valueAr: cleanMessageBody(rec.otherEquipmentNotes),
      ar: `عهدة وأجهزة إضافية: ${cleanMessageBody(rec.otherEquipmentNotes)}`,
    });
  }

  const isConfirmed = rec.status === 'confirmed';
  const compliancePct = rec.shiftComplianceRate ?? 0;

  const sections: CardSection[] = [
    {
      kind: 'grid',
      titleAr: 'بيانات التسليم والوردية',
      titleEn: 'Shift & Handover Details',
      columns: 4,
      cells: [
        {
          labelAr: 'الوردية',
          labelEn: 'Shift',
          value: shiftAr,
          ar: shiftAr,
          en: 'Shift',
        },
        {
          labelAr: 'تاريخ ووقت التسليم',
          labelEn: 'Date & Time',
          value: `${rec.date} — ${rec.time}`,
          ar: `${rec.date} — ${rec.time}`,
          en: 'Date & Time',
        },
        {
          labelAr: 'الموظف المُسلِّم (الاسم والرقم)',
          labelEn: 'Outgoing Officer & ID',
          value: `${rec.senderName}${rec.senderId ? ` (#${rec.senderId})` : ''}`,
          ar: `${rec.senderName}${rec.senderId ? ` (#${rec.senderId})` : ''}`,
          en: 'Outgoing Officer & ID',
        },
        {
          labelAr: 'الموظف المُستلِم (الاسم والرقم)',
          labelEn: 'Incoming Officer & ID',
          value: `${rec.receiverName}${rec.receiverId ? ` (#${rec.receiverId})` : ''}`,
          ar: `${rec.receiverName}${rec.receiverId ? ` (#${rec.receiverId})` : ''}`,
          en: 'Incoming Officer & ID',
        },
        {
          labelAr: 'الموظفون الحاضرون',
          labelEn: 'Present Staff',
          value: `${rec.presentStaffCount ?? 0} موظف`,
          ar: `${rec.presentStaffCount ?? 0}`,
          en: 'Present Staff',
        },
        {
          labelAr:
            typeof rec.netShiftTasksCount === 'number'
              ? 'صافي مهام الشفت'
              : 'الجولات التفتيشية',
          labelEn:
            typeof rec.netShiftTasksCount === 'number'
              ? 'Net Shift Tasks'
              : 'Inspections',
          value:
            typeof rec.netShiftTasksCount === 'number'
              ? typeof rec.pendingApprovalShiftTasksCount === 'number' &&
                rec.pendingApprovalShiftTasksCount > 0
                ? `${rec.netShiftTasksCount} (معتمد ${rec.approvedShiftTasksCount ?? 0} · بانتظار الاعتماد ${rec.pendingApprovalShiftTasksCount})`
                : `${rec.netShiftTasksCount} مهمة / جولة`
              : `${rec.completedInspectionsCount ?? 0} جولة`,
          ar: `${typeof rec.netShiftTasksCount === 'number' ? rec.netShiftTasksCount : (rec.completedInspectionsCount ?? 0)}`,
          en:
            typeof rec.netShiftTasksCount === 'number'
              ? 'Net Shift Tasks'
              : 'Inspections',
        },
        {
          labelAr: 'الحالات الإسعافية',
          labelEn: 'Medical Cases',
          value: `${rec.medicalCasesCount} حالة`,
          ar: `${rec.medicalCasesCount}`,
          en: 'Medical Cases',
        },
        {
          labelAr: 'امتثال الوردية',
          labelEn: 'Shift Compliance',
          value: `${compliancePct}%`,
          ar: `${compliancePct}%`,
          en: 'Shift Compliance',
        },
      ],
    },
    {
      kind: 'tiles',
      titleAr: 'حالة العهدة والأجهزة والتأكيد',
      titleEn: 'Custody & Handover Status',
      columns: 4,
      tiles: [
        {
          ar: 'جوال القسم',
          valueAr: mobileAr,
          en: `Dept Mobile: ${mobileEn}`,
          tone: toneForCustody(rec.departmentMobileStatus),
        },
        {
          ar: 'جهاز اللاسلكي',
          valueAr: radioAr,
          en: `Radio Device: ${radioEn}`,
          tone: toneForCustody(rec.radioDeviceStatus),
        },
        {
          ar: 'نسبة إنجاز الوردية',
          valueAr: `${compliancePct}%`,
          en: `Compliance: ${compliancePct}%`,
          tone: compliancePct >= 75 ? 'ok' : compliancePct >= 40 ? 'warn' : 'neutral',
        },
        {
          ar: 'تأكيد الاستلام',
          valueAr: isConfirmed ? 'مؤكد ومعتمد' : 'بانتظار التأكيد',
          en: isConfirmed ? 'Confirmed' : 'Pending',
          tone: isConfirmed ? 'ok' : 'warn',
        },
      ],
    },
    {
      kind: 'rows',
      titleAr: 'ملخص الحالات والأحداث والملاحظات المسلمة',
      titleEn: 'Shift Summary & Handover Notes',
      rows,
    },
  ];

  return renderPullmanCardBlob({
    moduleTitleAr: 'تقرير تسليم العهدة والوردية',
    moduleTitleEn: 'SHIFT & EQUIPMENT HANDOVER REPORT',
    refId: rec.id,
    statusPillText: isConfirmed
      ? 'مؤكد ومعتمد | CONFIRMED & APPROVED'
      : 'بانتظار تأكيد المستلم | PENDING RECEIVER',
    statusTone: isConfirmed ? 'ok' : 'warn',
    sections,
    signaturesTitleAr: 'توثيق تسليم واستلام العهدة (تلقائي من النظام)',
    signaturesTitleEn: 'Automated Handover & Custody Attribution',
    // Automated Two-Party Attribution ONLY (No manual signatures)
    signatures: [
      {
        titleAr: 'الموظف المُسلِّم (الاسم والرقم الوظيفي)',
        titleEn: 'Outgoing Officer',
        signerName: `${rec.senderName}${rec.senderId ? ` (#${rec.senderId})` : ''}`,
        textOnly: true,
        subtitleAr: `العهدة: جوال القسم (${mobileAr}) · اللاسلكي (${radioAr})`,
        timestamp: formatMakkahTimestamp(rec.senderSignedAt || rec.createdAt),
      },
      {
        titleAr: 'الموظف المُستلِم (الاسم والرقم الوظيفي)',
        titleEn: 'Incoming Officer',
        signerName: `${rec.receiverName}${rec.receiverId ? ` (#${rec.receiverId})` : ''}`,
        textOnly: true,
        subtitleAr: isConfirmed
          ? `تم تأكيد الاستلام — جوال القسم (${mobileAr}) · اللاسلكي (${radioAr})`
          : 'بانتظار تأكيد استلام العهدة في النظام',
        timestamp: rec.receiverConfirmedAt
          ? formatMakkahTimestamp(rec.receiverConfirmedAt)
          : 'بانتظار تأكيد المستلم',
      },
    ],
  });
}

/**
 * Generates a crisp, shareable RTL Arabic PNG summary card for an Active Work
 * ("الأعمال الجارية") strictly client-side using the Pullman HSE brand palette:
 * #47524A dark olive header, #15803D emerald status accent, #F4F6F4 / #FFFFFF body.
 */
export async function generateActiveWorkCardBlob(
  work: ActiveWorkRecord
): Promise<Blob> {
  try {
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      await document.fonts.ready;
    }
  } catch {
    // Fallback to system font
  }

  const width = 1080;
  const pad = 38;
  const innerW = width - pad * 2;
  const fontStackAr = '"Cairo", system-ui, -apple-system, sans-serif';
  const fontStackEn = '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';

  const statusMeta = ACTIVE_WORK_STATUS_META[work.status];
  const locationText = formatActiveWorkLocation(work.floor, work.zone);
  const workTitleText = `${work.workType} — ${work.workDetail}`;
  const timeline = Array.isArray(work.timeline) ? work.timeline : [];
  const timelineCount = timeline.length;
  const lastEntry =
    timelineCount > 0 ? timeline[timelineCount - 1] : undefined;
  const lastReasonText =
    lastEntry?.reason || 'بدء متابعة العمل في الموقع';
  const lastActorName = sanitizeArabicPersonName(
    lastEntry?.byName || work.lastUpdatedByName || work.createdByName
  );
  const lastUpdatedStr = formatMakkahTimestamp(
    lastEntry?.at || work.updatedAt || work.createdAt,
    true
  );
  const creatorName = sanitizeArabicPersonName(work.createdByName);
  const createdAtStr = formatMakkahTimestamp(work.createdAt, true);
  const updatesCountLabel =
    timelineCount === 1
      ? 'تحديث واحد (1)'
      : timelineCount === 2
        ? 'تحديثان (2)'
        : `${timelineCount} تحديثات`;

  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) {
    throw new Error('Canvas 2D context unavailable');
  }

  const colGap = 16;
  const halfCardW = Math.floor((innerW - colGap) / 2);

  mCtx.font = `800 24px ${fontStackAr}`;
  const locLines = wrapCanvasLines(mCtx, locationText, halfCardW - 44, 3);
  const workLines = wrapCanvasLines(mCtx, workTitleText, halfCardW - 44, 3);
  const topCardH =
    66 + Math.max(locLines.length, workLines.length) * 34 + 26;

  mCtx.font = `800 24px ${fontStackAr}`;
  const reasonLines = wrapCanvasLines(mCtx, lastReasonText, innerW - 64, 4);
  const updateBodyH = 26 + reasonLines.length * 36 + 24 + 92 + 24;
  const updateCardH = 56 + updateBodyH;

  const headerH = 176;
  const refBarH = 74;
  const footerH = 74;
  const totalHeight =
    headerH + refBarH + 24 + topCardH + 20 + updateCardH + 26 + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = totalHeight;
  const ctx = canvas.getContext('2d')!;

  // Outer canvas background (#F4F6F4)
  ctx.fillStyle = '#F4F6F4';
  ctx.fillRect(0, 0, width, totalHeight);

  // 1. Unified Pullman Dark Olive Header (#47524A) with Emerald divider (#15803D) & REF pill
  drawPullmanCardHeader(
    ctx,
    width,
    'الأعمال الجارية',
    'ACTIVE WORKS TRACKING',
    fontStackAr,
    fontStackEn,
    work.id
  );

  // 2. Reference ID & Status Badge Strip (#FFFFFF)
  const refTop = headerH;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, refTop, width, refBarH);
  ctx.fillStyle = '#CBD5CE';
  ctx.fillRect(0, refTop + refBarH - 1.5, width, 1.5);

  const badgeBg =
    work.status === 'in_progress'
      ? '#15803D'
      : work.status === 'paused'
        ? '#B45309'
        : work.status === 'cancelled'
          ? '#BE123C'
          : '#47524A';

  // Right: Status Badge Pill
  ctx.save();
  ctx.direction = 'rtl';
  ctx.font = `800 20px ${fontStackAr}`;
  const badgeText = statusMeta.labelAr;
  const badgeTextW = ctx.measureText(badgeText).width;
  const badgeW = Math.min(badgeTextW + 58, innerW * 0.52);
  const badgeH = 44;
  const badgeX = width - pad - badgeW;
  const badgeY = refTop + (refBarH - badgeH) / 2;
  drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 12);
  ctx.fillStyle = badgeBg;
  ctx.fill();

  // White status dot inside pill
  ctx.beginPath();
  ctx.arc(badgeX + badgeW - 22, badgeY + badgeH / 2, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  ctx.textAlign = 'right';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(badgeText, badgeX + badgeW - 38, badgeY + 29);
  ctx.restore();

  // Left: Reference ID Chip (LTR)
  ctx.save();
  ctx.direction = 'ltr';
  ctx.font = `800 18px ${fontStackEn}`;
  const refLabel = work.id;
  const refW = Math.max(220, ctx.measureText(refLabel).width + 36);
  const refH = 40;
  const refX = pad;
  const refY = refTop + (refBarH - refH) / 2;
  drawRoundedRect(ctx, refX, refY, refW, refH, 10);
  ctx.fillStyle = '#F4F6F4';
  ctx.fill();
  ctx.strokeStyle = '#D5DDD6';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = '#47524A';
  ctx.fillText(refLabel, refX + refW / 2, refY + 26);
  ctx.restore();

  // 3. Location & Work Detail Two-Column Cards (#FFFFFF)
  let curY = refTop + refBarH + 24;

  // Right card: Floor & Area
  const rightCardX = width - pad - halfCardW;
  drawRoundedRect(ctx, rightCardX, curY, halfCardW, topCardH, 16);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#D5DDD6';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.save();
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#525E54';
  ctx.font = `700 16px ${fontStackAr}`;
  ctx.fillText('الموقع (الطابق والمنطقة)', rightCardX + halfCardW - 22, curY + 34);
  ctx.fillStyle = '#242B25';
  ctx.font = `800 24px ${fontStackAr}`;
  locLines.forEach((ln, idx) => {
    ctx.fillText(ln, rightCardX + halfCardW - 22, curY + 72 + idx * 34);
  });
  ctx.restore();

  // Left card: Work Type & Detail
  const leftCardX = pad;
  drawRoundedRect(ctx, leftCardX, curY, halfCardW, topCardH, 16);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#D5DDD6';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.save();
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#525E54';
  ctx.font = `700 16px ${fontStackAr}`;
  ctx.fillText('نوع العمل والتفصيل', leftCardX + halfCardW - 22, curY + 34);
  ctx.fillStyle = '#15803D';
  ctx.font = `800 24px ${fontStackAr}`;
  workLines.forEach((ln, idx) => {
    ctx.fillText(ln, leftCardX + halfCardW - 22, curY + 72 + idx * 34);
  });
  ctx.restore();

  // 4. Latest Update & Audit Summary Card (#FFFFFF)
  curY += topCardH + 20;
  drawRoundedRect(ctx, pad, curY, innerW, updateCardH, 16);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = '#D5DDD6';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Card header strip
  drawTopRoundedRect(ctx, pad, curY, innerW, 56, 16);
  ctx.fillStyle = '#EDF2EE';
  ctx.fill();
  ctx.fillStyle = '#D5DDD6';
  ctx.fillRect(pad, curY + 55, innerW, 1.2);

  ctx.save();
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#242B25';
  ctx.font = `800 19px ${fontStackAr}`;
  ctx.fillText('آخر تحديث في سجل المتابعة', width - pad - 22, curY + 35);

  // Total updates count pill on the left
  ctx.font = `800 16px ${fontStackAr}`;
  const countText = `سجل المتابعة: ${updatesCountLabel}`;
  const countW = ctx.measureText(countText).width + 28;
  drawRoundedRect(ctx, pad + 18, curY + 11, countW, 34, 10);
  ctx.fillStyle = '#47524A';
  ctx.fill();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(countText, pad + 18 + countW / 2, curY + 34);
  ctx.restore();

  // Latest update reason text
  let bodyY = curY + 56 + 26;
  ctx.save();
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#242B25';
  ctx.font = `800 24px ${fontStackAr}`;
  reasonLines.forEach((ln, idx) => {
    ctx.fillText(ln, width - pad - 26, bodyY + 22 + idx * 36);
  });
  ctx.restore();

  // Metadata boxes row (Latest Actor/Time + Creator/Start Time)
  const metaTop = bodyY + reasonLines.length * 36 + 20;
  const metaGap = 16;
  const metaW = Math.floor((innerW - 48 - metaGap) / 2);
  const metaH = 88;

  // Right meta box: Latest updater & Riyadh timestamp
  const rightMetaX = width - pad - 24 - metaW;
  drawRoundedRect(ctx, rightMetaX, metaTop, metaW, metaH, 12);
  ctx.fillStyle = '#F4F6F4';
  ctx.fill();
  ctx.strokeStyle = '#DCE3DD';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.save();
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#525E54';
  ctx.font = `700 14px ${fontStackAr}`;
  ctx.fillText('آخر تحديث بواسطة', rightMetaX + metaW - 18, metaTop + 26);
  ctx.fillStyle = '#242B25';
  ctx.font = `800 19px ${fontStackAr}`;
  ctx.fillText(lastActorName, rightMetaX + metaW - 18, metaTop + 53);
  ctx.fillStyle = '#15803D';
  ctx.font = `700 15px ${fontStackEn}`;
  ctx.fillText(lastUpdatedStr, rightMetaX + metaW - 18, metaTop + 76);
  ctx.restore();

  // Left meta box: Initial creator & start timestamp
  const leftMetaX = pad + 24;
  drawRoundedRect(ctx, leftMetaX, metaTop, metaW, metaH, 12);
  ctx.fillStyle = '#F4F6F4';
  ctx.fill();
  ctx.strokeStyle = '#DCE3DD';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.save();
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#525E54';
  ctx.font = `700 14px ${fontStackAr}`;
  ctx.fillText('تسجيل البداية بواسطة', leftMetaX + metaW - 18, metaTop + 26);
  ctx.fillStyle = '#242B25';
  ctx.font = `800 19px ${fontStackAr}`;
  ctx.fillText(creatorName, leftMetaX + metaW - 18, metaTop + 53);
  ctx.fillStyle = '#47524A';
  ctx.font = `700 15px ${fontStackEn}`;
  ctx.fillText(createdAtStr, leftMetaX + metaW - 18, metaTop + 76);
  ctx.restore();

  // 5. Unified Pullman Footer Bar (#47524A + #15803D divider + Asia/Riyadh timestamp)
  drawPullmanFooterBar(
    ctx,
    width,
    totalHeight,
    fontStackAr,
    fontStackEn,
    formatMakkahTimestamp(work.updatedAt || work.createdAt, true)
  );

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error('Failed to render Active Work PNG card'));
        }
      },
      'image/png',
      1
    );
  });
}

/* ============================================================================
 * MODULE 9: RISK ASSESSMENT (HSE) OFFICIAL PULLMAN PNG CARD
 * ============================================================================ */
export async function generateRiskAssessmentCardBlob(
  ra: RiskAssessmentRecord
): Promise<Blob> {
  const typeLabels: Record<RiskAssessmentRecord['assessmentType'], { ar: string; en: string }> = {
    routine_activity: { ar: 'نشاط روتيني', en: 'Routine Activity' },
    contractor_work: { ar: 'أعمال مقاولين', en: 'Contractor Work' },
    event_season: { ar: 'موسم / فعالية', en: 'Event / Season' },
    post_incident: { ar: 'ما بعد حادث', en: 'Post-Incident' },
  };
  const levelLabels: Record<string, { ar: string; en: string; tone: 'ok' | 'warn' | 'danger' }> = {
    low: { ar: 'منخفض', en: 'Low', tone: 'ok' },
    medium: { ar: 'متوسط', en: 'Medium', tone: 'warn' },
    high: { ar: 'مرتفع', en: 'High', tone: 'danger' },
    extreme: { ar: 'شديد جداً', en: 'Extreme', tone: 'danger' },
  };
  const typeInfo = typeLabels[ra.assessmentType] || typeLabels.routine_activity;
  const initInfo = levelLabels[ra.highestInitialLevel] || levelLabels.medium;
  const resInfo = levelLabels[ra.highestResidualLevel] || levelLabels.low;

  const isManagerApproved =
    Boolean(ra.managerApprovedAt) || ra.status === 'approved_by_manager';
  const isSupervisorApproved =
    isManagerApproved ||
    Boolean(ra.supervisorApprovedAt) ||
    ra.status === 'approved_by_supervisor' ||
    ra.status === 'pending_manager';

  const statusPillText = isManagerApproved
    ? 'معتمد نهائياً | FINAL MANAGER APPROVED'
    : ra.status === 'pending_manager'
      ? 'بانتظار اعتماد المدير | PENDING MANAGER'
      : ra.status === 'approved_by_supervisor'
        ? 'معتمد من المشرف | SUPERVISOR APPROVED'
        : 'بانتظار مراجعة المشرف | PENDING SUPERVISOR';

  const statusTone: 'ok' | 'warn' | 'danger' | 'info' = isManagerApproved
    ? 'ok'
    : ra.status === 'approved_by_supervisor'
      ? 'ok'
      : 'warn';

  const hazardRowsSummary: CardSummaryRow[] = (ra.hazardRows || [])
    .slice(0, 6)
    .map((h, idx) => {
      const iLv = levelLabels[h.initialLevel]?.ar || h.initialLevel;
      const rLv = levelLabels[h.residualLevel]?.ar || h.residualLevel;
      return {
        labelAr: `الخطر ${idx + 1} (${iLv} ← ${rLv})`,
        valueAr: `${cleanMessageBody(h.hazardDescription) || '—'} — الضوابط: ${
          cleanMessageBody(h.controlMeasures) || '—'
        }`,
        labelEn: `Hazard #${idx + 1} · Owner: ${h.responsiblePerson || '—'} · Target: ${h.targetDate || '—'}`,
        ar: `${h.hazardDescription}`,
      };
    });

  if ((ra.hazardRows || []).length > 6) {
    hazardRowsSummary.push({
      labelAr: 'مخاطر إضافية',
      valueAr: `+${(ra.hazardRows || []).length - 6} بنود مخاطر إضافية موثقة في السجل الكامل`,
      ar: '',
    });
  }

  const signatures: CardSignatureBox[] = [
    {
      titleAr: 'مُعد التقييم (توثيق تلقائي)',
      titleEn: 'Risk Assessor (Auto-Recorded)',
      signerName: `${sanitizeArabicPersonName(ra.assessorName || ra.createdByName)}${
        ra.assessorId ? ` (#${ra.assessorId})` : ''
      }`,
      textOnly: true,
      subtitleAr: 'تم إعداد تقييم المخاطر وتوثيقه إلكترونياً',
      timestamp: formatMakkahTimestamp(ra.createdAt),
    },
    {
      titleAr: 'مراجعة واعتماد المشرف',
      titleEn: 'Supervisor Review',
      signerName: ra.supervisorApprovedByName
        ? `${sanitizeArabicPersonName(ra.supervisorApprovedByName)}${
            ra.supervisorApprovedById ? ` (#${ra.supervisorApprovedById})` : ''
          }`
        : 'بانتظار مراجعة المشرف',
      textOnly: true,
      subtitleAr: isSupervisorApproved
        ? 'تم التحقق والمراجعة التشغيلية ✓'
        : 'بانتظار المراجعة في النظام',
      timestamp: ra.supervisorApprovedAt
        ? formatMakkahTimestamp(ra.supervisorApprovedAt)
        : 'قيد الانتظار',
    },
  ];

  if (ra.requiresManagerApproval || isManagerApproved) {
    signatures.push({
      titleAr: 'اعتماد مدير السلامة النهائي',
      titleEn: 'Safety Manager Final Approval',
      signerName: ra.managerApprovedByName
        ? `${sanitizeArabicPersonName(ra.managerApprovedByName)}${
            ra.managerApprovedById ? ` (#${ra.managerApprovedById})` : ''
          }`
        : 'بانتظار اعتماد مدير السلامة',
      textOnly: true,
      subtitleAr: isManagerApproved
        ? 'معتمد نهائياً بختم مدير السلامة ✓'
        : 'مطلوب اعتماد مدير السلامة',
      timestamp: ra.managerApprovedAt
        ? formatMakkahTimestamp(ra.managerApprovedAt)
        : 'بانتظار الاعتماد',
    });
  }

  return renderPullmanCardBlob({
    moduleTitleAr: 'تقييم المخاطر (HSE)',
    moduleTitleEn: 'HSE RISK ASSESSMENT REPORT',
    refId: ra.id,
    statusPillText,
    statusTone,
    sections: [
      {
        kind: 'grid',
        titleAr: 'بيانات الموقع والنشاط',
        titleEn: 'Location & Activity Information',
        columns: 2,
        cells: [
          {
            ar: typeInfo.ar,
            en: typeInfo.en,
            labelAr: 'نوع التقييم',
            labelEn: 'Assessment Type',
            value: typeInfo.ar,
          },
          {
            ar: `${ra.department || '—'} — الطابق ${ra.floor || '—'}${ra.areaDetail ? ` (${ra.areaDetail})` : ''}`,
            en: 'Department / Floor',
            labelAr: 'القسم والموقع',
            labelEn: 'Department & Location',
            value: `${ra.department || '—'} — الطابق ${ra.floor || '—'}${ra.areaDetail ? ` (${ra.areaDetail})` : ''}`,
          },
          {
            ar: ra.executionDate || '—',
            en: 'Execution Date',
            labelAr: 'تاريخ التنفيذ',
            labelEn: 'Execution Date',
            value: ra.executionDate || '—',
          },
          {
            ar: ra.nextReviewDate || '—',
            en: 'Next Review Date',
            labelAr: 'تاريخ المراجعة القادمة',
            labelEn: 'Next Review Date',
            value: ra.nextReviewDate || '—',
          },
        ],
      },
      {
        kind: 'tiles',
        titleAr: 'ملخص مستويات الخطورة',
        titleEn: 'Risk Matrix Summary',
        columns: 3,
        tiles: [
          {
            ar: 'الخطر الأولي الأعلى',
            en: 'Highest Initial Risk',
            valueAr: initInfo.ar,
            tone: initInfo.tone,
          },
          {
            ar: 'الخطر المتبقي الأعلى',
            en: 'Highest Residual Risk',
            valueAr: resInfo.ar,
            tone: resInfo.tone,
          },
          {
            ar: 'عدد المخاطر المحددة',
            en: 'Identified Hazards',
            valueAr: `${(ra.hazardRows || []).length} بنود`,
            tone: 'info',
          },
        ],
      },
      {
        kind: 'rows',
        titleAr: 'وصف النشاط وتحليل المخاطر والضوابط',
        titleEn: 'Activity & Hazard Control Measures',
        rows: [
          {
            labelAr: 'وصف النشاط',
            labelEn: 'Activity Description',
            valueAr: cleanMessageBody(ra.activityDescription) || '—',
            ar: cleanMessageBody(ra.activityDescription) || '—',
          },
          ...hazardRowsSummary,
        ],
      },
    ],
    signaturesTitleAr: 'سلسلة التوثيق والاعتماد الرسمي',
    signaturesTitleEn: 'Official Assessment & Approval Chain',
    signatures,
  });
}

/* ============================================================================
 * MODULE 10: ADMINISTRATIVE VIOLATION MINUTE OFFICIAL PULLMAN PNG CARD
 * ============================================================================ */
export async function generateAdminMinuteCardBlob(
  minute: AdminViolationMinute
): Promise<Blob> {
  const shiftAr = translateSystemKey(minute.shift, 'ar');
  const isApproved =
    minute.approvalStage === 'approved' || Boolean(minute.managerApprovedAt);
  const isCancelled = minute.approvalStage === 'cancelled';

  const statusPillText = isCancelled
    ? 'محضر ملغى | CANCELLED'
    : isApproved
      ? 'معتمد نهائياً | FINAL APPROVED'
      : minute.approvalStage === 'pending_manager'
        ? 'بانتظار اعتماد المدير | PENDING MANAGER'
        : minute.approvalStage === 'pending_supervisor'
          ? 'بانتظار مراجعة المشرف | PENDING SUPERVISOR'
          : 'بانتظار توقيع الموظف | PENDING EMPLOYEE';

  const statusTone: 'ok' | 'warn' | 'danger' | 'info' = isCancelled
    ? 'danger'
    : isApproved
      ? 'ok'
      : 'warn';

  const callCenterLabels: Record<AdminViolationMinute['callCenterStatus'], string> = {
    answered: 'تم الرد على كول سنتر السلامة (13)',
    no_answer: 'لم يتم الرد على كول سنتر السلامة (13)',
  };

  const rows: CardSummaryRow[] = [
    {
      labelAr: 'نوع المخالفة الإدارية',
      labelEn: 'Violation Category',
      valueAr: minute.violationTypeLabelAr || translateSystemKey(minute.violationType, 'ar'),
      ar: minute.violationTypeLabelAr || '',
    },
    {
      labelAr: 'تفاصيل وملخص المحضر',
      labelEn: 'Incident Summary',
      valueAr: cleanMessageBody(minute.summary) || '—',
      ar: cleanMessageBody(minute.summary) || '—',
    },
    {
      labelAr: 'حالة تحويلة مركز السلامة (13)',
      labelEn: 'Safety Call Center Ext. 13',
      valueAr: `${callCenterLabels[minute.callCenterStatus] || '—'}${
        minute.callAttemptTime ? ` (${minute.callAttemptTime})` : ''
      }`,
      ar: '',
    },
  ];

  if (minute.employeeResponseNote) {
    rows.push({
      labelAr: 'إفادة الموظف',
      labelEn: 'Employee Statement',
      valueAr: cleanMessageBody(minute.employeeResponseNote),
      ar: cleanMessageBody(minute.employeeResponseNote),
    });
  }
  if (minute.supervisorVerificationNote) {
    rows.push({
      labelAr: 'ملاحظة مشرف الوردية',
      labelEn: 'Supervisor Verification Note',
      valueAr: cleanMessageBody(minute.supervisorVerificationNote),
      ar: cleanMessageBody(minute.supervisorVerificationNote),
    });
  }
  if (minute.managerDecisionNote) {
    rows.push({
      labelAr: 'قرار مدير السلامة',
      labelEn: 'Safety Manager Decision',
      valueAr: cleanMessageBody(minute.managerDecisionNote),
      ar: cleanMessageBody(minute.managerDecisionNote),
    });
  }

  return renderPullmanCardBlob({
    moduleTitleAr: 'محضر مخالفة إدارية',
    moduleTitleEn: 'ADMINISTRATIVE VIOLATION MINUTE',
    refId: minute.id,
    statusPillText,
    statusTone,
    sections: [
      {
        kind: 'grid',
        titleAr: 'بيانات الموظف والواقعة',
        titleEn: 'Employee & Incident Details',
        columns: 2,
        cells: [
          {
            ar: `${sanitizeArabicPersonName(minute.employeeName)} (#${minute.employeeLoginId})`,
            en: 'Employee Name & Badge ID',
            labelAr: 'الموظف والرقم الوظيفي',
            labelEn: 'Employee & Badge ID',
            value: `${sanitizeArabicPersonName(minute.employeeName)} (#${minute.employeeLoginId})`,
          },
          {
            ar: `${minute.violationDate}${minute.violationTime ? ` · ${minute.violationTime}` : ''}`,
            en: 'Violation Date & Time',
            labelAr: 'تاريخ ووقت الواقعة',
            labelEn: 'Date & Time',
            value: `${minute.violationDate}${minute.violationTime ? ` · ${minute.violationTime}` : ''}`,
          },
          {
            ar: shiftAr,
            en: 'Shift',
            labelAr: 'الوردية',
            labelEn: 'Operational Shift',
            value: shiftAr,
          },
          {
            ar: `${minute.location || '—'} · الخصم: ${minute.deductionPoints} نقطة`,
            en: 'Location & Deduction',
            labelAr: 'الموقع والنقاط المخصومة',
            labelEn: 'Location & Points',
            value: `${minute.location || '—'} · ${minute.deductionPoints} نقطة`,
          },
        ],
      },
      {
        kind: 'rows',
        titleAr: 'تفاصيل المحضر والإفادات',
        titleEn: 'Minute Details & Statements',
        rows,
      },
    ],
    signaturesTitleAr: 'الاعتمادات والتوثيق الثلاثي للمحضر',
    signaturesTitleEn: 'Three-Stage Official Attribution',
    signatures: [
      {
        titleAr: 'اطلاع وتوثيق الموظف',
        titleEn: 'Employee Acknowledgment',
        signerName: `${sanitizeArabicPersonName(minute.employeeName)} (#${minute.employeeLoginId})`,
        textOnly: true,
        subtitleAr: minute.employeeAcknowledgedAt
          ? 'تم الاطلاع والتوثيق الإلكتروني ✓'
          : 'بانتظار اطلاع وتوقيع الموظف',
        timestamp: minute.employeeAcknowledgedAt
          ? formatMakkahTimestamp(minute.employeeAcknowledgedAt)
          : 'قيد الانتظار',
      },
      {
        titleAr: 'تحقق مشرف السلامة',
        titleEn: 'Supervisor Verification',
        signerName: minute.supervisorReviewedByName
          ? `${sanitizeArabicPersonName(minute.supervisorReviewedByName)}${
              minute.supervisorReviewedById ? ` (#${minute.supervisorReviewedById})` : ''
            }`
          : 'بانتظار مشرف الوردية',
        textOnly: true,
        subtitleAr: minute.supervisorReviewedAt
          ? 'تم التحقق والرفع للمدير ✓'
          : 'بانتظار المراجعة',
        timestamp: minute.supervisorReviewedAt
          ? formatMakkahTimestamp(minute.supervisorReviewedAt)
          : 'قيد الانتظار',
      },
      {
        titleAr: 'اعتماد مدير السلامة',
        titleEn: 'Safety Manager Final Approval',
        signerName: minute.managerApprovedByName
          ? `${sanitizeArabicPersonName(minute.managerApprovedByName)}${
              minute.managerApprovedById ? ` (#${minute.managerApprovedById})` : ''
            }`
          : 'بانتظار مدير السلامة',
        textOnly: true,
        subtitleAr: isApproved
          ? 'معتمد نهائياً بختم مدير السلامة ✓'
          : isCancelled
            ? 'محضر ملغى إدارياً'
            : 'بانتظار الاعتماد النهائي',
        timestamp: minute.managerApprovedAt
          ? formatMakkahTimestamp(minute.managerApprovedAt)
          : 'قيد الانتظار',
      },
    ],
  });
}

/* ============================================================================
 * MODULE 11: HR MONTHLY PERFORMANCE & COMPLIANCE EVALUATION PNG CARD
 * ============================================================================ */
export async function generateEmployeeEvaluationCardBlob(
  ev: EmployeeMonthlyEvaluation,
  preparedByName?: string
): Promise<Blob> {
  const refId = `HR-${ev.evaluationMonth}-${ev.user.loginId}`;
  const empName = sanitizeArabicPersonName(ev.localizedName || ev.user.name);
  const roleAr = getRoleLabel('ar', ev.user.role);
  const totalDeductions =
    (ev.alertPenaltyPoints || 0) + (ev.adminMinutePenaltyPoints || 0);
  const gradeAr = !ev.hasAttendanceData
    ? 'لا يوجد دوام مسجل'
    : ev.finalComplianceScore >= 90
      ? 'ممتاز'
      : ev.finalComplianceScore >= 80
        ? 'جيد جداً'
        : ev.finalComplianceScore >= 70
          ? 'جيد'
          : 'يحتاج تحسين';
  const meetsThreshold = ev.hasAttendanceData && ev.finalComplianceScore >= 80;

  const statusPillText = !ev.hasAttendanceData
    ? 'لا يوجد دوام مسجل | NO ATTENDANCE'
    : meetsThreshold
      ? `مستوفٍ للامتثال (${ev.finalComplianceScore}%) | COMPLIANT`
      : `تحت الحد الأدنى (${ev.finalComplianceScore}%) | BELOW 80%`;

  const statusTone: 'ok' | 'warn' | 'danger' | 'info' = !ev.hasAttendanceData
    ? 'info'
    : ev.finalComplianceScore >= 80
      ? 'ok'
      : ev.finalComplianceScore >= 70
        ? 'warn'
        : 'danger';

  const totalReportsSubmitted =
    ev.inspectionsConducted + ev.incidentReportsSubmitted + ev.dailyReportsSubmitted;

  const summaryRows: CardSummaryRow[] = [
    {
      labelAr: 'ملخص الأداء والامتثال الشهري',
      labelEn: 'Monthly Compliance Formula',
      valueAr: ev.hasAttendanceData
        ? `الورديات الحاضرة: ${ev.presentDays} • الأساسي: ${ev.baseComplianceScore}% • الخصومات: -${totalDeductions} • النهائي: ${ev.finalComplianceScore}% (${gradeAr})`
        : 'لا توجد ورديات حضور مسجلة خلال شهر التقييم المحدد.',
      ar: '',
    },
    {
      labelAr: 'مؤشر الإنجاز الميداني والمهام',
      labelEn: 'Field Activity & Task Completion',
      valueAr: `البلاغات والتفتيشات: ${totalReportsSubmitted} • المهام المكتملة: ${ev.tasksCompleted}/${ev.tasksAssigned} • مؤشر الانضباط: ${ev.disciplineIndex}%`,
      ar: '',
    },
    {
      labelAr: 'سجل الانضباط والتنبيهات والمحاضر',
      labelEn: 'Compliance Alerts & Minutes',
      valueAr: `التنبيهات النشطة: ${ev.alertsInMonth.length} • المحاضر المعتمدة: ${ev.adminMinutesInMonth.length} • إجمالي خصم النقاط: -${totalDeductions}`,
      ar: '',
    },
  ];

  return renderPullmanCardBlob({
    moduleTitleAr: 'التقييم الشهري للأداء والامتثال (HR)',
    moduleTitleEn: 'MONTHLY PERFORMANCE & COMPLIANCE EVALUATION',
    refId,
    statusPillText,
    statusTone,
    sections: [
      {
        kind: 'grid',
        titleAr: 'بيانات الموظف وفترة التقييم',
        titleEn: 'Employee & Evaluation Period',
        columns: 2,
        cells: [
          {
            ar: `${empName} (#${ev.user.loginId})`,
            en: 'Employee & Badge ID',
            labelAr: 'اسم الموظف والرقم الوظيفي',
            labelEn: 'Employee & Badge ID',
            value: `${empName} (#${ev.user.loginId})`,
          },
          {
            ar: `${roleAr} — إدارة السلامة`,
            en: 'Role & Department',
            labelAr: 'المسمى الوظيفي والقسم',
            labelEn: 'Role & Department',
            value: `${roleAr} — إدارة السلامة`,
          },
          {
            ar: ev.evaluationMonth,
            en: 'Evaluation Period',
            labelAr: 'فترة التقييم الشهرية',
            labelEn: 'Evaluation Month',
            value: ev.evaluationMonth,
          },
          {
            ar: ev.hasAttendanceData ? `${ev.finalComplianceScore}% — ${gradeAr}` : 'لا يوجد دوام',
            en: 'Final Score & Rating',
            labelAr: 'النتيجة والتقدير العام',
            labelEn: 'Final Rating',
            value: ev.hasAttendanceData ? `${ev.finalComplianceScore}% (${gradeAr})` : 'لا يوجد دوام مسجل',
          },
        ],
      },
      {
        kind: 'tiles',
        titleAr: 'مؤشرات التقييم الرئيسية',
        titleEn: 'Key Performance Metrics',
        columns: 4,
        tiles: [
          {
            ar: 'درجة الامتثال',
            en: 'Compliance Score',
            valueAr: ev.hasAttendanceData ? `${ev.finalComplianceScore}%` : '—',
            tone: statusTone,
          },
          {
            ar: 'الورديات الحاضرة',
            en: 'Present Shifts',
            valueAr: `${ev.presentDays}`,
            tone: ev.presentDays > 0 ? 'ok' : 'neutral',
          },
          {
            ar: 'المهام المكتملة',
            en: 'Tasks Completed',
            valueAr: `${ev.tasksCompleted}/${ev.tasksAssigned}`,
            tone: ev.tasksAssigned === 0 || ev.tasksCompleted === ev.tasksAssigned ? 'ok' : 'warn',
          },
          {
            ar: 'المحاضر والخصومات',
            en: 'Deductions',
            valueAr: `-${totalDeductions}`,
            tone: totalDeductions === 0 ? 'ok' : 'danger',
          },
        ],
      },
      {
        kind: 'rows',
        titleAr: 'التفاصيل التشغيلية والتوصية للموارد البشرية',
        titleEn: 'Operational Summary for HR',
        rows: summaryRows,
      },
    ],
    signaturesTitleAr: 'اعتماد إدارة السلامة والصحة المهنية (HR)',
    signaturesTitleEn: 'HSE Department Official Certification',
    signatures: [
      {
        titleAr: 'إعداد واعتماد مدير السلامة',
        titleEn: 'Safety Manager Certification',
        signerName: sanitizeArabicPersonName(preparedByName || 'مدير السلامة والصحة المهنية'),
        textOnly: true,
        subtitleAr: 'كشف رسمي موثق ومعتمد للموارد البشرية (HR) ✓',
        timestamp: formatMakkahTimestamp(new Date().toISOString(), true),
      },
    ],
  });
}


