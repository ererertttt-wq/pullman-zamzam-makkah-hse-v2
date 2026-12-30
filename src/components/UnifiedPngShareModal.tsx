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
import { useEffect, useState } from 'react';
import type { Language } from '../types';
import { triggerBlobDownload } from '../utils/reportExport';

async function downloadCardAsOfflineHtml(
  cardBlob: Blob,
  refId: string,
  titleAr: string,
  captionText: string,
  filenamePrefix: string
): Promise<void> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to encode card'));
    reader.readAsDataURL(cardBlob);
  });
  const escapeHtml = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(titleAr)} — ${escapeHtml(refId)}</title>
<style>
  body { margin: 0; padding: 24px; background: #F4F6F4; font-family: "Cairo", system-ui, sans-serif; color: #1F2922; }
  .sheet { max-width: 960px; margin: 0 auto; background: #FFFFFF; border: 1px solid #CBD5CE; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 20px rgba(0,0,0,.06); }
  .card-img { display: block; width: 100%; height: auto; }
  .caption { padding: 16px 20px; border-top: 1px solid #CBD5CE; background: #F4F6F4; white-space: pre-wrap; font-size: 14px; line-height: 1.7; }
</style>
</head>
<body>
  <div class="sheet">
    <img class="card-img" src="${dataUrl}" alt="${escapeHtml(titleAr)} ${escapeHtml(refId)}" />
    <div class="caption">${escapeHtml(captionText)}</div>
  </div>
</body>
</html>`;
  const htmlBlob = new Blob([html], { type: 'text/html;charset=utf-8' });
  triggerBlobDownload(htmlBlob, `${filenamePrefix}-${refId}.html`);
}

interface UnifiedPngShareModalProps {
  open: boolean;
  lang: Language;
  refId: string;
  titleAr: string;
  titleEn: string;
  subtitleAr?: string;
  subtitleEn?: string;
  filenamePrefix?: string;
  initialText: string;
  generateCardBlob: () => Promise<Blob>;
  onDownloadHtml?: () => void;
  onClose: () => void;
  onToast?: (message: string, variant: 'success' | 'info' | 'warning') => void;
}

export function UnifiedPngShareModal({
  open,
  lang,
  refId,
  titleAr,
  titleEn,
  subtitleAr,
  subtitleEn,
  filenamePrefix = 'pullman-hse',
  initialText,
  generateCardBlob,
  onDownloadHtml,
  onClose,
  onToast,
}: UnifiedPngShareModalProps) {
  const isAr = lang === 'ar';
  const [messageText, setMessageText] = useState(initialText);
  const [cardPreviewUrl, setCardPreviewUrl] = useState<string | null>(null);
  const [cardBlob, setCardBlob] = useState<Blob | null>(null);
  const [generating, setGenerating] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [copiedImg, setCopiedImg] = useState(false);
  const [sharingNative, setSharingNative] = useState(false);

  useEffect(() => {
    if (!open) {
      setCardPreviewUrl(null);
      setCardBlob(null);
      return;
    }

    setMessageText(initialText);
    setCopiedText(false);
    setCopiedImg(false);
    setGenerating(true);

    let cancelled = false;
    let objectUrl: string | null = null;

    generateCardBlob()
      .then((blob) => {
        if (cancelled) return;
        setCardBlob(blob);
        objectUrl = URL.createObjectURL(blob);
        setCardPreviewUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) {
          setCardBlob(null);
          setCardPreviewUrl(null);
        }
      })
      .finally(() => {
        if (!cancelled) setGenerating(false);
      });

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, refId, initialText, generateCardBlob]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const waUrl = `https://wa.me/?text=${encodeURIComponent(messageText)}`;
  const fileName = `${filenamePrefix}-${refId}.png`;

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(messageText);
      setCopiedText(true);
      onToast?.(
        isAr
          ? 'تم نسخ نص الرسالة المنسق للواتساب.'
          : 'Formatted WhatsApp message copied.',
        'success'
      );
      setTimeout(() => setCopiedText(false), 2200);
    } catch {
      onToast?.(
        isAr
          ? 'تعذر النسخ التلقائي، يمكنك النسخ يدوياً من مربع النص.'
          : 'Auto-copy unavailable; copy manually from the text box.',
        'warning'
      );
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
          isAr
            ? 'تم نسخ بطاقة التقرير المصورة! الصقها مباشرة في واتساب (Ctrl+V).'
            : 'PNG card copied! Paste directly into WhatsApp chat (Ctrl+V).',
          'success'
        );
        setTimeout(() => setCopiedImg(false), 2500);
        return;
      }
    } catch {
      // Fallback to download below
    }
    triggerBlobDownload(cardBlob, fileName);
    onToast?.(
      isAr
        ? 'تم حفظ بطاقة التقرير PNG لإرفاقها في واتساب.'
        : 'Downloaded PNG card to attach in WhatsApp.',
      'info'
    );
  };

  const handleNativeShareCard = async () => {
    setSharingNative(true);
    try {
      const files: File[] = [];
      if (cardBlob) {
        files.push(new File([cardBlob], fileName, { type: 'image/png' }));
      }
      if (
        typeof navigator.share === 'function' &&
        files.length > 0 &&
        (!navigator.canShare || navigator.canShare({ files }))
      ) {
        await navigator.share({
          title: `${refId} — Pullman Zamzam Makkah HSE`,
          text: messageText,
          files,
        });
        onToast?.(
          isAr
            ? 'تم فتح نافذة المشاركة مع البطاقة المصورة.'
            : 'Share sheet opened with official PNG card.',
          'success'
        );
        return;
      }

      await handleCopyText();
      if (cardBlob) {
        await handleCopyCardImage();
      }
    } catch (err: unknown) {
      const name =
        err && typeof err === 'object' && 'name' in err
          ? String((err as { name?: unknown }).name)
          : '';
      if (name !== 'AbortError') {
        await handleCopyText();
      }
    } finally {
      setSharingNative(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="no-print fixed inset-0 z-[100] bg-[#1B241D]/70 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      <div className="bg-white rounded-2xl border border-[#D5DDD6] shadow-2xl flex flex-col w-full max-w-3xl max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] overflow-hidden">
        {/* Approved Pullman Dark Olive Header (#47524A + #15803D) */}
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-6 py-3.5 sm:py-4 border-b-2 border-[#15803D] bg-[#47524A] text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#15803D] flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                {isAr ? titleAr : titleEn} (<span dir="ltr" className="inline-block">{refId}</span>)
              </h3>
              <p className="text-[11px] text-[#DCE5DD] truncate">
                {isAr
                  ? subtitleAr ||
                    'بطاقة بولمان الرسمية المصورة (PNG) + رسالة واتساب مختصرة وموحدة'
                  : subtitleEn ||
                    'Official Pullman HSE PNG Card + Concise Standardized WhatsApp Summary'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close modal'}
            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl text-[#DCE5DD] hover:text-white hover:bg-white/15 active:bg-white/20 transition cursor-pointer shrink-0 touch-manipulation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch] p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 bg-[#F4F6F4]">
          {/* Visual PNG Card Preview */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-[#242B25] inline-flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4 text-[#2D6A42]" />
                <span>
                  {isAr
                    ? 'معاينة البطاقة الرسمية المصورة (PNG)'
                    : 'Official PNG Card Preview'}
                </span>
              </span>
              {cardBlob && (
                <button
                  type="button"
                  onClick={() => triggerBlobDownload(cardBlob, fileName)}
                  className="text-xs font-bold text-[#2D6A42] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isAr ? 'حفظ الصورة PNG' : 'Save PNG'}</span>
                </button>
              )}
            </div>

            <div className="rounded-xl border border-[#D5DDD6] bg-white p-2.5 min-h-48 flex items-center justify-center overflow-hidden shadow-xs">
              {generating ? (
                <p className="text-xs font-bold text-[#5A665C] py-10">
                  {isAr
                    ? 'جاري تصميم بطاقة بولمان الرسمية المصورة...'
                    : 'Rendering official Pullman PNG card...'}
                </p>
              ) : cardPreviewUrl ? (
                <img
                  src={cardPreviewUrl}
                  alt={`Pullman HSE Card ${refId}`}
                  className="w-full max-h-80 object-contain rounded-lg"
                />
              ) : (
                <p className="text-xs text-[#5A665C]">
                  {isAr ? 'تعذر عرض المعاينة' : 'Preview unavailable'}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  if (cardBlob) {
                    triggerBlobDownload(cardBlob, fileName);
                    onToast?.(
                      isAr
                        ? 'تم حفظ بطاقة بولمان المصورة بنجاح (PNG).'
                        : 'Official Pullman PNG card downloaded.',
                      'success'
                    );
                  }
                }}
                disabled={!cardBlob}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 touch-manipulation"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {isAr ? 'حفظ كصورة للواتساب (PNG)' : 'Save WhatsApp PNG'}
                </span>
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
                <span className="truncate">
                  {copiedImg
                    ? isAr
                      ? 'تم نسخ الصورة!'
                      : 'Image Copied!'
                    : isAr
                      ? 'نسخ صورة البطاقة'
                      : 'Copy Card Image'}
                </span>
              </button>

              <button
                type="button"
                disabled={!onDownloadHtml && !cardBlob}
                onClick={() => {
                  if (onDownloadHtml) {
                    onDownloadHtml();
                    onToast?.(
                      isAr
                        ? 'تم حفظ ملف التقرير الكامل بنجاح.'
                        : 'Complete offline report file downloaded.',
                      'success'
                    );
                  } else if (cardBlob) {
                    void downloadCardAsOfflineHtml(
                      cardBlob,
                      refId,
                      titleAr,
                      messageText,
                      filenamePrefix
                    ).then(() => {
                      onToast?.(
                        isAr
                          ? 'تم حفظ ملف التقرير الكامل بنجاح.'
                          : 'Complete offline report file downloaded.',
                        'success'
                      );
                    });
                  }
                }}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#CBD5CE] bg-white hover:bg-[#E6ECE7] text-[#242B25] text-xs font-bold cursor-pointer disabled:opacity-50 touch-manipulation"
              >
                <FileDown className="w-3.5 h-3.5 text-[#47524A] shrink-0" />
                <span className="truncate">
                  {isAr ? 'حفظ ملف التقرير' : 'Save Report File'}
                </span>
              </button>
            </div>
          </div>

          {/* Editable WhatsApp Message + Share Controls */}
          <div className="space-y-3 flex flex-col">
            <div className="flex items-center justify-between">
              <label
                htmlFor="unified-wa-message"
                className="text-xs font-extrabold text-[#242B25]"
              >
                {isAr
                  ? 'رسالة الواتساب المنسقة (قابلة للتعديل)'
                  : 'Formatted WhatsApp Message (Editable)'}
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
                <span>
                  {copiedText
                    ? isAr
                      ? 'تم النسخ'
                      : 'Copied'
                    : isAr
                      ? 'نسخ النص'
                      : 'Copy Text'}
                </span>
              </button>
            </div>

            <textarea
              id="unified-wa-message"
              rows={11}
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              className="flex-1 w-full p-3.5 rounded-xl border border-[#D5DDD6] bg-white text-xs sm:text-sm text-[#242B25] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
            />

            <div className="p-3 rounded-xl bg-[#EEFBF2] border border-[#86EFAC] text-[11px] text-[#1F2922] leading-relaxed font-medium">
              {isAr
                ? 'للمشاركة الاحترافية: اضغط "مشاركة بطاقة التقرير" على الجوال، أو اضغط "نسخ صورة البطاقة" ثم "فتح واتساب الآن" والصق البطاقة مباشرة في المحادثة.'
                : 'Tip: Tap "Share Report Card" on mobile/supported browsers, or click "Copy Card Image" + "Open WhatsApp" and paste the PNG card directly into chat.'}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                disabled={sharingNative || generating}
                onClick={() => void handleNativeShareCard()}
                className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs sm:text-sm font-extrabold shadow-sm cursor-pointer disabled:opacity-60 touch-manipulation"
              >
                <Share2 className="w-4 h-4 shrink-0" />
                <span>
                  {sharingNative
                    ? isAr
                      ? 'جاري تجهيز المشاركة...'
                      : 'Preparing...'
                    : isAr
                      ? 'مشاركة بطاقة التقرير'
                      : 'Share Report Card'}
                </span>
              </button>

              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#47524A] hover:opacity-95 text-white text-xs sm:text-sm font-extrabold shadow-sm whitespace-nowrap touch-manipulation"
              >
                <ExternalLink className="w-4 h-4 text-[#86EFAC] shrink-0" />
                <span>{isAr ? 'فتح واتساب الآن' : 'Open WhatsApp'}</span>
              </a>
            </div>
          </div>
        </div>

        <div className="shrink-0 flex items-center justify-end px-4 sm:px-6 py-3 border-t border-[#D5DDD6] bg-white">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-5 py-2 rounded-xl border border-[#CBD5CC] bg-[#F4F6F4] hover:bg-[#E6ECE7] text-[#242B25] text-xs sm:text-sm font-extrabold transition cursor-pointer touch-manipulation"
          >
            {isAr ? 'إغلاق' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
}
