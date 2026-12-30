import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  Image as ImageIcon,
  MessageCircle,
  Share2,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Language, MedicalCase } from '../types';
import { generateMedicalCaseCardBlob } from '../utils/medicalCaseCard';
import { triggerBlobDownload } from '../utils/reportExport';
import { buildMedicalCaseWhatsAppText } from '../utils/whatsappTemplates';

async function downloadMedicalCaseHtml(
  cardBlob: Blob,
  caseId: string,
  captionText: string
): Promise<void> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to encode card'));
    reader.readAsDataURL(cardBlob);
  });
  const esc = (s: string) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>بطاقة حالة إسعافية — ${esc(caseId)}</title>
<style>
  body { margin: 0; padding: 24px; background: #F4F6F4; font-family: "Cairo", system-ui, sans-serif; color: #1F2922; }
  .sheet { max-width: 960px; margin: 0 auto; background: #FFFFFF; border: 1px solid #CBD5CE; border-radius: 16px; overflow: hidden; }
  .card-img { display: block; width: 100%; height: auto; }
  .caption { padding: 16px 20px; border-top: 1px solid #CBD5CE; background: #F4F6F4; white-space: pre-wrap; font-size: 14px; line-height: 1.7; }
</style>
</head>
<body>
  <div class="sheet">
    <img class="card-img" src="${dataUrl}" alt="حالة إسعافية ${esc(caseId)}" />
    <div class="caption">${esc(captionText)}</div>
  </div>
</body>
</html>`;
  triggerBlobDownload(
    new Blob([html], { type: 'text/html;charset=utf-8' }),
    `pullman-hse-medical-${caseId}.html`
  );
}

interface MedicalCaseWhatsAppModalProps {
  lang: Language;
  medicalCase: MedicalCase | null;
  onClose: () => void;
  onToast?: (message: string, variant: 'success' | 'info' | 'warning') => void;
}

export function MedicalCaseWhatsAppModal({
  medicalCase,
  onClose,
  onToast,
}: MedicalCaseWhatsAppModalProps) {
  const [messageText, setMessageText] = useState('');
  const [cardPreviewUrl, setCardPreviewUrl] = useState<string | null>(null);
  const [cardBlob, setCardBlob] = useState<Blob | null>(null);
  const [generating, setGenerating] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [copiedImg, setCopiedImg] = useState(false);
  const [sharingNative, setSharingNative] = useState(false);
  const waAnchorRef = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    if (!medicalCase) {
      setCardPreviewUrl(null);
      setCardBlob(null);
      return;
    }

    setMessageText(buildMedicalCaseWhatsAppText(medicalCase, 'ar'));
    setCopiedText(false);
    setCopiedImg(false);
    setGenerating(true);

    let revoked = false;
    let objectUrl: string | null = null;

    generateMedicalCaseCardBlob(medicalCase, 'ar')
      .then((blob) => {
        if (revoked) return;
        setCardBlob(blob);
        objectUrl = URL.createObjectURL(blob);
        setCardPreviewUrl(objectUrl);
      })
      .catch(() => {
        if (!revoked) {
          setCardBlob(null);
          setCardPreviewUrl(null);
        }
      })
      .finally(() => {
        if (!revoked) setGenerating(false);
      });

    return () => {
      revoked = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [medicalCase]);

  if (!medicalCase) return null;

  const waUrl = `https://wa.me/?text=${encodeURIComponent(messageText)}`;
  const fileName = `بلاغ-حالة-اسعافية-${medicalCase.id}.png`;

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(messageText);
      setCopiedText(true);
      onToast?.('تم نسخ نص البلاغ المختصر بنجاح.', 'success');
      setTimeout(() => setCopiedText(false), 2200);
    } catch {
      onToast?.('تعذر النسخ التلقائي، يمكنك النسخ يدوياً من مربع النص.', 'warning');
    }
  };

  const handleCopyCardImage = async () => {
    if (!cardBlob) return;
    try {
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/png': cardBlob }),
        ]);
        setCopiedImg(true);
        onToast?.(
          'تم نسخ صورة بطاقة البلاغ! يمكنك لصقها مباشرة في محادثة واتساب.',
          'success'
        );
        setTimeout(() => setCopiedImg(false), 2500);
        return;
      }
    } catch {
      // المتابعة إلى التنزيل التلقائي أدناه
    }
    triggerBlobDownload(cardBlob, fileName);
    onToast?.('تم تنزيل صورة بطاقة البلاغ لإرفاقها في واتساب.', 'info');
  };

  const handleShareWhatsAppWithCard = async () => {
    setSharingNative(true);
    try {
      const files: File[] = [];
      if (cardBlob) {
        files.push(
          new File([cardBlob], fileName, {
            type: 'image/png',
          })
        );
      }

      if (
        typeof navigator.share === 'function' &&
        files.length > 0 &&
        (!navigator.canShare || navigator.canShare({ files }))
      ) {
        await navigator.share({
          title: `بلاغ حالة إسعافية — ${medicalCase.id}`,
          text: messageText,
          files,
        });
        onToast?.('تمت مشاركة صورة البلاغ والنص المختصر بنجاح.', 'success');
        return;
      }

      // المسار البديل التلقائي: تنزيل صورة البطاقة + نسخ النص + فتح مشاركة واتساب
      if (cardBlob) {
        triggerBlobDownload(cardBlob, fileName);
      }
      try {
        await navigator.clipboard.writeText(messageText);
      } catch {
        // تجاهل تعذر الحافظة عند الفتح المباشر
      }
      waAnchorRef.current?.click();
      onToast?.(
        'تم تنزيل صورة البلاغ وفتح واتساب مع النص المختصر لإرفاق الصورة مباشرة.',
        'info'
      );
    } catch (err: unknown) {
      const name =
        err && typeof err === 'object' && 'name' in err
          ? String((err as { name?: unknown }).name)
          : '';
      if (name !== 'AbortError') {
        if (cardBlob) {
          triggerBlobDownload(cardBlob, fileName);
        }
        waAnchorRef.current?.click();
        onToast?.(
          'تم تنزيل صورة البلاغ وفتح واتساب مع النص المختصر.',
          'info'
        );
      }
    } finally {
      setSharingNative(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="no-print fixed inset-0 z-50 bg-[#1B241D]/70 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="bg-white rounded-2xl border border-[#CBD5CE] shadow-2xl w-full max-w-3xl max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] flex flex-col overflow-hidden">
        {/* الترويسة بألوان الهوية المعتمدة (#47524A + #15803D) */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-6 py-3.5 sm:py-4 border-b-2 border-[#15803D] bg-[#47524A] text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#15803D] flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                مشاركة البلاغ عبر واتساب (<span dir="ltr" className="inline-block">{medicalCase.id}</span>)
              </h3>
              <p className="text-[11px] text-[#DCE5DD] truncate">
                بطاقة بولمان الرسمية المصورة (PNG) + رسالة واتساب مختصرة وموحدة
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق النافذة"
            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl text-[#DCE5DD] hover:text-white hover:bg-white/15 transition cursor-pointer shrink-0 touch-manipulation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* المحتوى */}
        <div className="p-6 overflow-y-auto grid grid-cols-1 lg:grid-cols-2 gap-5 bg-[#F4F6F4]">
          {/* معاينة بطاقة البلاغ المصورة */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-[#242B25] inline-flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4 text-[#2D6A42]" />
                <span>معاينة بطاقة البلاغ المصورة</span>
              </span>
              {cardBlob && (
                <button
                  type="button"
                  onClick={() => triggerBlobDownload(cardBlob, fileName)}
                  className="text-xs font-bold text-[#2D6A42] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>حفظ الصورة</span>
                </button>
              )}
            </div>

            <div className="rounded-xl border border-[#D5DDD6] bg-white p-2.5 min-h-48 flex items-center justify-center overflow-hidden shadow-xs">
              {generating ? (
                <p className="text-xs font-bold text-slate-500 py-10">
                  جاري تجهيز بطاقة البلاغ الإسعافي والتوقيع...
                </p>
              ) : cardPreviewUrl ? (
                <img
                  src={cardPreviewUrl}
                  alt={`بطاقة بلاغ حالة إسعافية ${medicalCase.id}`}
                  className="w-full max-h-72 object-contain rounded-lg shadow-xs"
                />
              ) : (
                <p className="text-xs text-slate-500">تعذر عرض المعاينة</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  if (cardBlob) {
                    triggerBlobDownload(cardBlob, fileName);
                    onToast?.('تم حفظ صورة بطاقة البلاغ الإسعافي (PNG).', 'success');
                  }
                }}
                disabled={!cardBlob}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 touch-manipulation"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">حفظ كصورة للواتساب (PNG)</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCopyCardImage()}
                disabled={!cardBlob}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#CBD5CE] bg-white hover:bg-[#E6ECE7] text-[#242B25] text-xs font-bold cursor-pointer disabled:opacity-50 touch-manipulation"
              >
                {copiedImg ? (
                  <Check className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#15803D] shrink-0" />
                )}
                <span className="truncate">{copiedImg ? 'تم نسخ الصورة!' : 'نسخ صورة البطاقة'}</span>
              </button>

              <button
                type="button"
                disabled={!cardBlob}
                onClick={() => {
                  if (cardBlob) {
                    void downloadMedicalCaseHtml(
                      cardBlob,
                      medicalCase.id,
                      messageText
                    ).then(() => {
                      onToast?.('تم حفظ ملف التقرير الكامل بنجاح.', 'success');
                    });
                  }
                }}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#CBD5CE] bg-white hover:bg-[#E6ECE7] text-[#242B25] text-xs font-bold cursor-pointer disabled:opacity-50 touch-manipulation"
              >
                <FileDown className="w-3.5 h-3.5 text-[#47524A] shrink-0" />
                <span className="truncate">حفظ ملف التقرير</span>
              </button>
            </div>
          </div>

          {/* نص الرسالة المختصرة للواتساب */}
          <div className="space-y-3 flex flex-col">
            <div className="flex items-center justify-between">
              <label
                htmlFor="mc-wa-message-preview"
                className="text-xs font-extrabold text-[#242B25]"
              >
                رسالة البلاغ المختصرة لمجموعة واتساب
              </label>
              <button
                type="button"
                onClick={() => void handleCopyText()}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#2D6A42] hover:underline cursor-pointer"
              >
                {copiedText ? (
                  <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedText ? 'تم النسخ' : 'نسخ النص'}</span>
              </button>
            </div>

            <textarea
              id="mc-wa-message-preview"
              rows={9}
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              className="flex-1 w-full p-3.5 rounded-xl border border-[#D5DDD6] bg-white text-xs sm:text-sm text-[#242B25] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
            />

            <div className="p-3 rounded-xl bg-[#EEFBF2] border border-[#86EFAC] text-[11px] text-[#1F2922] leading-relaxed font-medium">
              للمشاركة الاحترافية: اضغط "مشاركة بطاقة التقرير" لإرسال صورة البطاقة مع النص المختصر مباشرة، أو اضغط "نسخ صورة البطاقة" ثم "فتح واتساب الآن".
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={sharingNative || generating}
                onClick={() => void handleShareWhatsAppWithCard()}
                className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs sm:text-sm font-extrabold shadow-sm cursor-pointer disabled:opacity-60 touch-manipulation"
              >
                <Share2 className="w-4 h-4 shrink-0" />
                <span>
                  {sharingNative
                    ? 'جاري تجهيز المشاركة...'
                    : 'مشاركة بطاقة التقرير'}
                </span>
              </button>

              <a
                ref={waAnchorRef}
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#47524A] hover:opacity-95 text-white text-xs sm:text-sm font-extrabold shadow-sm whitespace-nowrap touch-manipulation"
              >
                <ExternalLink className="w-4 h-4 text-[#86EFAC] shrink-0" />
                <span>فتح واتساب الآن</span>
              </a>
            </div>
          </div>
        </div>

        <div className="shrink-0 flex items-center justify-end px-4 sm:px-6 py-3 border-t border-[#CBD5CE] bg-white">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-5 py-2 rounded-xl border border-[#CBD5CE] bg-[#F4F6F4] hover:bg-[#E6ECE7] text-[#242B25] text-xs sm:text-sm font-extrabold transition cursor-pointer touch-manipulation"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
}
