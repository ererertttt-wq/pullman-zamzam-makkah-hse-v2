import {
  Check,
  Copy,
  Download,
  ExternalLink,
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
      <div className="bg-white rounded-2xl border border-[#D5DDD6] shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* الترويسة بألوان الهوية المعتمدة */}
        <div className="flex items-center justify-between px-6 py-4 border-b-2 border-[#4ADE80] bg-[#3B443B] text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#4ADE80] flex items-center justify-center shrink-0">
              <MessageCircle className="w-5 h-5 text-[#1B241D]" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-white truncate">
                مشاركة البلاغ في واتساب ({medicalCase.id})
              </h3>
              <p className="text-[11px] text-[#DCE5DD] truncate">
                بطاقة بلاغ حالة إسعافية مصورة بكامل التفاصيل + نص مشاركة مختصر
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق النافذة"
            className="p-2 rounded-xl text-[#DCE5DD] hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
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

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  if (cardBlob) {
                    triggerBlobDownload(cardBlob, fileName);
                    onToast?.('تم حفظ صورة بطاقة البلاغ الإسعافي.', 'success');
                  }
                }}
                disabled={!cardBlob}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>حفظ كصورة للواتساب (PNG)</span>
              </button>

              <button
                type="button"
                onClick={() => void handleCopyCardImage()}
                disabled={!cardBlob}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#D5DDD6] bg-white hover:bg-[#E6ECE7] text-[#242B25] text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {copiedImg ? (
                  <Check className="w-3.5 h-3.5 text-[#16A34A]" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#2D6A42]" />
                )}
                <span>{copiedImg ? 'تم نسخ الصورة!' : 'نسخ صورة البطاقة'}</span>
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

            <div className="p-3 rounded-xl bg-[#EEFBF2] border border-[#4ADE80]/60 text-[11px] text-[#1B241D] leading-relaxed font-medium">
              اضغط «مشاركة البلاغ في واتساب» لإرسال صورة البطاقة مع النص المختصر مباشرة، وفي حال عدم دعم المشاركة المباشرة سيتم تنزيل الصورة وفتح واتساب تلقائياً.
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                disabled={sharingNative || generating}
                onClick={() => void handleShareWhatsAppWithCard()}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1B241D] text-xs sm:text-sm font-extrabold shadow-sm cursor-pointer disabled:opacity-60"
              >
                <Share2 className="w-4 h-4" />
                <span>
                  {sharingNative
                    ? 'جاري تجهيز المشاركة...'
                    : 'مشاركة البلاغ في واتساب'}
                </span>
              </button>

              <a
                ref={waAnchorRef}
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#3B443B] hover:opacity-95 text-white text-xs sm:text-sm font-extrabold shadow-sm whitespace-nowrap"
              >
                <ExternalLink className="w-4 h-4 text-[#4ADE80]" />
                <span>فتح واتساب بالنص</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
