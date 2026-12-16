import { localizeAreaLabel } from '../i18n';
import type { EmailDraft, HseReport, Language } from '../types';
import { formatMakkahDateTimeWithShift } from '../utils/makkahTime';
import { STRICT_EMAIL_RE } from '../utils/security';

function toBase64Utf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function toBase64UrlUtf8(input: string): string {
  return toBase64Utf8(input)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function encodeMimeSubject(subject: string): string {
  // Encode with UTF-8 MIME encoded-word so Arabic subjects render properly across all email clients
  return `=?UTF-8?B?${toBase64Utf8(subject)}?=`;
}

export function buildReportEmailDraft(
  report: HseReport,
  lang: Language,
  defaultRecipient = ''
): EmailDraft {
  const areaLabel = localizeAreaLabel(lang, report.area);
  if (lang === 'ar') {
    const lines = [
      `فندق بولمان زمزم مكة — إدارة السلامة والصحة المهنية (HSE)`,
      `====================================================`,
      `رقم التقرير: ${report.id}`,
      `العنوان: ${report.title}`,
      `الطابق: ${report.floor} | المنطقة: ${areaLabel}`,
      `الخطورة: ${report.severity} | الحالة: ${report.status}`,
      `المُعد: ${report.createdByName}`,
      `التاريخ: ${formatMakkahDateTimeWithShift(report.createdAt, 'ar')}`,
      ``,
      `التفاصيل والملاحظات الميدانية:`,
      report.notes,
    ];
    if (report.supervisorNotes) {
      lines.push(
        ``,
        `ملاحظة وتأكيد المشرف (${report.reviewedByName || 'المشرف'}):`,
        report.supervisorNotes
      );
    }
    if (report.managerApprovedAt || report.managerNotes) {
      lines.push(
        ``,
        `الاعتماد النهائي لمدير السلامة (${report.managerApprovedBy || 'المدير'}):`,
        report.managerNotes || 'تم الاعتماد النهائي للتقرير.'
      );
    }

    return {
      to: defaultRecipient,
      subject: `[HSE بولمان زمزم مكة] ${report.id} — ${report.title}`,
      bodyText: lines.join('\n'),
      contextLabel: `تقرير ${report.id}`,
    };
  }

  const linesEn = [
    `Pullman Zamzam Makkah — Health, Safety & Environment (HSE)`,
    `===========================================================`,
    `Report ID: ${report.id}`,
    `Title: ${report.title}`,
    `Floor: ${report.floor} | Area: ${areaLabel}`,
    `Severity: ${report.severity} | Status: ${report.status}`,
    `Prepared By: ${report.createdByName}`,
    `Timestamp: ${formatMakkahDateTimeWithShift(report.createdAt, 'en')}`,
    ``,
    `Findings & Field Notes:`,
    report.notes,
  ];
  if (report.supervisorNotes) {
    linesEn.push(
      ``,
      `Supervisor Confirmation (${report.reviewedByName || 'Supervisor'}):`,
      report.supervisorNotes
    );
  }
  if (report.managerApprovedAt || report.managerNotes) {
    linesEn.push(
      ``,
      `Safety Manager Final Approval (${report.managerApprovedBy || 'Manager'}):`,
      report.managerNotes || 'Final approval stamped.'
    );
  }

  return {
    to: defaultRecipient,
    subject: `[Pullman Zamzam HSE] ${report.id} — ${report.title}`,
    bodyText: linesEn.join('\n'),
    contextLabel: `Report ${report.id}`,
  };
}

export class GmailAuthExpiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GmailAuthExpiredError';
  }
}

export function parseRecipientEmails(rawTo: string): {
  valid: string[];
  invalid: string[];
} {
  const tokens = String(rawTo || '')
    .replace(/[\r\n]+/g, ',')
    .split(/[,;،]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  const valid: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();

  for (const token of tokens) {
    if (STRICT_EMAIL_RE.test(token)) {
      const key = token.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        valid.push(token);
      }
    } else {
      invalid.push(token);
    }
  }

  return { valid, invalid };
}

export function buildGmailWebComposeUrl(
  to: string,
  subject: string,
  body: string
): string {
  const { valid } = parseRecipientEmails(to);
  const formattedTo = valid.length > 0 ? valid.join(',') : to.trim();
  const params = new URLSearchParams({
    view: 'cm',
    fs: '1',
    to: formattedTo,
    su: subject.trim(),
    body: body.trim(),
  });
  return `https://mail.google.com/mail/?${params.toString()}`;
}

export function buildMailtoUrl(
  to: string,
  subject: string,
  body: string
): string {
  const { valid } = parseRecipientEmails(to);
  const formattedTo = valid.length > 0 ? valid.join(',') : to.trim();
  const params = new URLSearchParams({
    subject: subject.trim(),
    body: body.trim(),
  });
  return `mailto:${encodeURIComponent(formattedTo)}?${params.toString()}`;
}

export async function sendGmailMessage(
  accessToken: string,
  draft: EmailDraft,
  lang: Language
): Promise<{ id: string; recipientCount: number }> {
  const { valid, invalid } = parseRecipientEmails(draft.to);
  const cleanSubject = draft.subject.replace(/[\r\n]+/g, ' ').trim();
  const cleanBody = draft.bodyText.trim();

  if (valid.length === 0 || invalid.length > 0) {
    throw new Error(
      invalid.length > 0
        ? lang === 'ar'
          ? `بريد إلكتروني غير صحيح في قائمة المستلمين: ${invalid.join('، ')}`
          : `Invalid email address(es) in recipients: ${invalid.join(', ')}`
        : lang === 'ar'
          ? 'يرجى إدخال بريد إلكتروني صحيح للمستلم.'
          : 'Please enter a valid recipient email address.'
    );
  }
  if (!cleanSubject || !cleanBody) {
    throw new Error(
      lang === 'ar'
        ? 'يرجى تعبئة عنوان الرسالة ومحتواها قبل الإرسال.'
        : 'Subject and message body are required.'
    );
  }

  const cleanToHeader = valid.join(', ');

  const rawMime = [
    `To: ${cleanToHeader}`,
    `Subject: ${encodeMimeSubject(cleanSubject)}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    toBase64Utf8(cleanBody),
  ].join('\r\n');

  const raw = toBase64UrlUtf8(rawMime);

  const response = await fetch(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw }),
    }
  );

  if (response.status === 401 || response.status === 403) {
    throw new GmailAuthExpiredError(
      lang === 'ar'
        ? 'انتهت صلاحية جلسة Gmail أو ينقصها إذن الإرسال. يرجى إعادة ربط حساب Gmail ثم المحاولة.'
        : 'Gmail session expired or lacks send permission. Please reconnect Gmail and try again.'
    );
  }

  if (!response.ok) {
    let apiErrorMsg = '';
    try {
      const errJson = (await response.json()) as {
        error?: { message?: string };
      };
      apiErrorMsg = errJson.error?.message || '';
    } catch {
      apiErrorMsg = '';
    }
    throw new Error(
      lang === 'ar'
        ? `تعذر إرسال البريد الإلكتروني عبر Gmail (${response.status})${apiErrorMsg ? `: ${apiErrorMsg}` : ''}`
        : `Failed to send email via Gmail (${response.status})${apiErrorMsg ? `: ${apiErrorMsg}` : ''}`
    );
  }

  const data = (await response.json()) as { id?: string };
  return { id: data.id || 'sent', recipientCount: valid.length };
}
