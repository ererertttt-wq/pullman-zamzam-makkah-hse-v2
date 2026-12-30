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
import type { HseReport, Language } from '../types';
import {
  buildWhatsAppReportText,
  downloadReportAsHtml,
  generateReportCardBlob,
  triggerBlobDownload,
} from '../utils/reportExport';

interface WhatsAppShareModalProps {
  lang: Language;
  report: HseReport | null;
  onClose: () => void;
  onToast?: (message: string, variant: 'success' | 'info' | 'warning') => void;
}

export function WhatsAppShareModal({
  lang,
  report,
  onClose,
  onToast,
}: WhatsAppShareModalProps) {
  const [messageText, setMessageText] = useState('');
  const [cardPreviewUrl, setCardPreviewUrl] = useState<string | null>(null);
  const [cardBlob, setCardBlob] = useState<Blob | null>(null);
  const [generating, setGenerating] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [copiedImg, setCopiedImg] = useState(false);
  const [sharingNative, setSharingNative] = useState(false);

  useEffect(() => {
    if (!report) {
      setCardPreviewUrl(null);
      setCardBlob(null);
      return;
    }

    setMessageText(buildWhatsAppReportText(report, lang));
    setCopiedText(false);
    setCopiedImg(false);
    setGenerating(true);

    let revoked = false;
    let objectUrl: string | null = null;

    generateReportCardBlob(report, lang)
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
  }, [report, lang]);

  useEffect(() => {
    if (!report) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [report, onClose]);

  if (!report) return null;

  const waUrl = `https://wa.me/?text=${encodeURIComponent(messageText)}`;

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(messageText);
      setCopiedText(true);
      onToast?.(
        lang === 'ar'
          ? 'تم نسخ نص التقرير المنسق للواتساب.'
          : 'Formatted WhatsApp report text copied.',
        'success'
      );
      setTimeout(() => setCopiedText(false), 2200);
    } catch {
      onToast?.(
        lang === 'ar'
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
          lang === 'ar'
            ? 'تم نسخ بطاقة التقرير المصورة! يمكنك لصقها مباشرة في محادثة واتساب (Ctrl+V).'
            : 'Report card image copied! Paste directly into WhatsApp chat (Ctrl+V).',
          'success'
        );
        setTimeout(() => setCopiedImg(false), 2500);
        return;
      }
    } catch {
      // Fallback to download below
    }
    triggerBlobDownload(cardBlob, `pullman-hse-${report.id}.png`);
    onToast?.(
      lang === 'ar'
        ? 'تم تنزيل بطاقة التقرير كصورة لإرفاقها في واتساب.'
        : 'Downloaded report card PNG to attach in WhatsApp.',
      'info'
    );
  };

  const handleNativeShareCard = async () => {
    setSharingNative(true);
    try {
      const files: File[] = [];
      if (cardBlob) {
        files.push(
          new File([cardBlob], `pullman-hse-${report.id}.png`, {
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
          title: `${report.id} — ${report.title}`,
          text: messageText,
          files,
        });
        onToast?.(
          lang === 'ar'
            ? 'تم فتح نافذة المشاركة مع بطاقة التقرير المصورة.'
            : 'Share sheet opened with PNG report card.',
          'success'
        );
        return;
      }

      // Desktop / iframe fallback: copy text + image cleanly and notify user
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
      <div className="bg-white rounded-2xl border border-[#CBD5CE] shadow-2xl flex flex-col w-full max-w-3xl max-h-[88vh] supports-[height:100dvh]:max-h-[88dvh] overflow-hidden">
        <div className="shrink-0 flex items-center justify-between gap-2 px-4 sm:px-6 py-3.5 sm:py-4 border-b-2 border-[#15803D] bg-[#47524A] text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#15803D] flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-white truncate">
                {lang === 'ar' ? 'مشاركة التقرير عبر واتساب' : 'Professional WhatsApp Share'}{' '}
                (<span dir="ltr" className="inline-block">{report.id}</span>)
              </h3>
              <p className="text-[11px] text-[#DCE5DD] truncate">
                {lang === 'ar'
                  ? 'بطاقة بولمان الرسمية المصورة (PNG) + نص منسق جاهز للواتساب'
                  : 'Official Pullman HSE PNG card + formatted WhatsApp summary'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'ar' ? 'إغلاق' : 'Close modal'}
            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl text-[#DCE5DD] hover:text-white hover:bg-white/15 active:bg-white/20 transition cursor-pointer shrink-0 touch-manipulation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch] p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 bg-[#F4F6F4]">
          {/* Left/First column: Visual Report Card */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-[#242B25] inline-flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4 text-[#2D6A42]" />
                <span>
                  {lang === 'ar'
                    ? 'معاينة البطاقة الرسمية المصورة (PNG)'
                    : 'Official PNG Card Preview'}
                </span>
              </span>
              {cardBlob && (
                <button
                  type="button"
                  onClick={() =>
                    triggerBlobDownload(cardBlob, `pullman-hse-${report.id}.png`)
                  }
                  className="text-xs font-bold text-[#2D6A42] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{lang === 'ar' ? 'حفظ الصورة PNG' : 'Save PNG'}</span>
                </button>
              )}
            </div>

            <div className="rounded-xl border border-[#D5DDD6] bg-white p-2.5 min-h-48 flex items-center justify-center overflow-hidden shadow-xs">
              {generating ? (
                <p className="text-xs font-bold text-slate-500 py-10">
                  {lang === 'ar'
                    ? 'جاري تجهيز بطاقة التقرير المصورة...'
                    : 'Rendering report card image...'}
                </p>
              ) : cardPreviewUrl ? (
                <img
                  src={cardPreviewUrl}
                  alt={`Report Card ${report.id}`}
                  className="w-full max-h-72 object-contain rounded-lg shadow-xs"
                />
              ) : (
                <p className="text-xs text-slate-500">
                  {lang === 'ar'
                    ? 'تعذر عرض المعاينة'
                    : 'Preview unavailable'}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  if (cardBlob) {
                    triggerBlobDownload(
                      cardBlob,
                      `pullman-hse-${report.id}.png`
                    );
                    onToast?.(
                      lang === 'ar'
                        ? 'تم حفظ بطاقة التقرير كصورة للواتساب (PNG).'
                        : 'Report card saved as WhatsApp PNG.',
                      'success'
                    );
                  }
                }}
                disabled={!cardBlob}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-extrabold cursor-pointer disabled:opacity-50 touch-manipulation"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {lang === 'ar' ? 'حفظ كصورة للواتساب (PNG)' : 'Save WhatsApp PNG'}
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
                    ? lang === 'ar'
                      ? 'تم نسخ الصورة!'
                      : 'Image Copied!'
                    : lang === 'ar'
                      ? 'نسخ صورة البطاقة'
                      : 'Copy Card Image'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  downloadReportAsHtml(report, lang);
                  onToast?.(
                    lang === 'ar'
                      ? 'تم حفظ ملف التقرير الكامل بنجاح.'
                      : 'Complete offline report HTML file downloaded.',
                    'success'
                  );
                }}
                className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#CBD5CE] bg-white hover:bg-[#E6ECE7] text-[#242B25] text-xs font-bold cursor-pointer touch-manipulation"
              >
                <FileDown className="w-3.5 h-3.5 text-[#47524A] shrink-0" />
                <span className="truncate">
                  {lang === 'ar' ? 'حفظ ملف التقرير' : 'Save Report File'}
                </span>
              </button>
            </div>
          </div>

          {/* Right/Second column: Formatted WhatsApp Text & Share Actions */}
          <div className="space-y-3 flex flex-col">
            <div className="flex items-center justify-between">
              <label
                htmlFor="wa-message-preview"
                className="text-xs font-extrabold text-[#242B25]"
              >
                {lang === 'ar'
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
                    ? lang === 'ar'
                      ? 'تم النسخ'
                      : 'Copied'
                    : lang === 'ar'
                      ? 'نسخ النص'
                      : 'Copy Text'}
                </span>
              </button>
            </div>

            <textarea
              id="wa-message-preview"
              rows={11}
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              className="flex-1 w-full p-3.5 rounded-xl border border-[#D5DDD6] bg-white text-xs sm:text-sm text-[#242B25] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
            />

            <div className="p-3 rounded-xl bg-[#EEFBF2] border border-[#4ADE80]/60 text-[11px] text-[#1B241D] leading-relaxed font-medium">
              {lang === 'ar'
                ? 'للمشاركة الاحترافية: اضغط "مشاركة بطاقة التقرير" على الجوال، أو اضغط "نسخ صورة البطاقة" ثم "فتح واتساب" والصق البطاقة مباشرة في المحادثة.'
                : 'Tip: Use "Share Report Card" on mobile/supported browsers, or click "Copy Card Image" + "Open WhatsApp" and paste the PNG card directly into your chat.'}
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
                    ? lang === 'ar'
                      ? 'جاري تجهيز المشاركة...'
                      : 'Preparing share...'
                    : lang === 'ar'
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
                <span>
                  {lang === 'ar' ? 'فتح واتساب الآن' : 'Open WhatsApp'}
                </span>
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
            {lang === 'ar' ? 'إغلاق' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
}
