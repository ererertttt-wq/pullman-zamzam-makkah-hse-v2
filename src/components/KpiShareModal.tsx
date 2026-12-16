import { useEffect, useState } from 'react';
import {
  BarChart3,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileDown,
  FileSpreadsheet,
  Image as ImageIcon,
  Share2,
  X,
} from 'lucide-react';
import type { Language } from '../types';
import type { KpiSummary } from '../utils/kpiMetrics';
import {
  buildKpiShareText,
  downloadKpiCsv,
  downloadKpiHtmlReport,
  generateKpiCardBlob,
} from '../utils/kpiExport';
import { triggerBlobDownload } from '../utils/reportExport';

interface KpiShareModalProps {
  lang: Language;
  summary: KpiSummary | null;
  onClose: () => void;
  onToast?: (message: string, variant: 'success' | 'info' | 'warning') => void;
}

export function KpiShareModal({
  lang,
  summary,
  onClose,
  onToast,
}: KpiShareModalProps) {
  const isAr = lang === 'ar';
  const [messageText, setMessageText] = useState('');
  const [cardPreviewUrl, setCardPreviewUrl] = useState<string | null>(null);
  const [cardBlob, setCardBlob] = useState<Blob | null>(null);
  const [generating, setGenerating] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [copiedImg, setCopiedImg] = useState(false);
  const [sharingNative, setSharingNative] = useState(false);

  useEffect(() => {
    if (!summary) {
      setCardPreviewUrl(null);
      setCardBlob(null);
      return;
    }

    setMessageText(buildKpiShareText(summary, lang));
    setCopiedText(false);
    setCopiedImg(false);
    setGenerating(true);

    let revoked = false;
    let objectUrl: string | null = null;

    generateKpiCardBlob(summary, lang)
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
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [summary, lang]);

  if (!summary) return null;

  const waUrl = `https://wa.me/?text=${encodeURIComponent(messageText)}`;
  const dateSlug = summary.generatedAt.slice(0, 10);

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(messageText);
      setCopiedText(true);
      onToast?.(
        isAr
          ? 'تم نسخ ملخص مؤشر الأداء المنسق بنجاح.'
          : 'Formatted KPI executive summary copied.',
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
            ? 'تم نسخ بطاقة الرسومات والمؤشرات! يمكنك لصقها مباشرة في واتساب أو البريد.'
            : 'KPI infographic image copied! Paste directly into WhatsApp or email.',
          'success'
        );
        setTimeout(() => setCopiedImg(false), 2400);
        return;
      }
    } catch {
      // fallback to download
    }
    triggerBlobDownload(cardBlob, `pullman-zamzam-hse-kpi-${dateSlug}.png`);
    onToast?.(
      isAr
        ? 'تم تنزيل بطاقة مؤشر الأداء كصورة PNG للمشاركة.'
        : 'KPI infographic card PNG downloaded for sharing.',
      'info'
    );
  };

  const handleNativeShare = async () => {
    setSharingNative(true);
    try {
      const files: File[] = [];
      if (cardBlob) {
        files.push(
          new File([cardBlob], `pullman-zamzam-hse-kpi-${dateSlug}.png`, {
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
          title: isAr
            ? 'تقرير مؤشر الأداء والامتثال — فندق بولمان زمزم مكة'
            : 'Pullman Zamzam Makkah — HSE Performance KPI Card',
          text: messageText,
          files,
        });
        onToast?.(
          isAr
            ? 'تمت مشاركة بطاقة مؤشر الأداء بالرسومات البيانية.'
            : 'Shared executive KPI infographic card.',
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
    <div className="no-print fixed inset-0 z-50 bg-[#1B241D]/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-[#D5DDD6] shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b-2 border-[#4ADE80] navy-surface text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#4ADE80] flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5 text-[#1B241D]" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-white truncate">
                {isAr
                  ? 'مشاركة وتصدير تقرير مؤشر الأداء الاحترافي'
                  : 'Share & Export Executive KPI Report'}
              </h3>
              <p className="text-[11px] text-[#DCE5DD] truncate">
                {isAr
                  ? 'بطاقة بولمان الرسمية عالية الدقة + ملخص نصي منسق + ملف HTML و CSV'
                  : 'High-res Pullman KPI infographic card + executive summary + HTML & CSV exports'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-xl text-[#DCE5DD] hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto grid grid-cols-1 lg:grid-cols-2 gap-5 bg-[#F4F6F4]">
          {/* Left column: KPI Infographic Preview & Downloads */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-[#242B25] inline-flex items-center gap-1.5">
                <ImageIcon className="w-4 h-4 text-[#2D6A42]" />
                <span>
                  {isAr
                    ? 'معاينة بطاقة الرسومات ومؤشر الأداء'
                    : 'Executive KPI Infographic Preview'}
                </span>
              </span>
              {cardBlob && (
                <button
                  type="button"
                  onClick={() =>
                    triggerBlobDownload(
                      cardBlob,
                      `pullman-zamzam-hse-kpi-${dateSlug}.png`
                    )
                  }
                  className="text-xs font-bold text-[#2D6A42] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isAr ? 'تنزيل PNG' : 'Download PNG'}</span>
                </button>
              )}
            </div>

            <div className="rounded-xl border border-[#D5DDD6] bg-white p-2.5 min-h-52 flex items-center justify-center overflow-hidden shadow-xs">
              {generating ? (
                <p className="text-xs font-bold text-slate-500 py-12">
                  {isAr
                    ? 'جاري رسم بطاقة المؤشرات والبيانات...'
                    : 'Rendering executive KPI infographic...'}
                </p>
              ) : cardPreviewUrl ? (
                <img
                  src={cardPreviewUrl}
                  alt="KPI Executive Summary Card"
                  className="w-full max-h-80 object-contain rounded-lg shadow-xs"
                />
              ) : (
                <p className="text-xs text-slate-500">
                  {isAr ? 'تعذر إنشاء المعاينة' : 'Preview unavailable'}
                </p>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => void handleCopyCardImage()}
                disabled={!cardBlob}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {copiedImg ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#3B443B]" />
                )}
                <span>
                  {copiedImg
                    ? isAr
                      ? 'تم النسخ!'
                      : 'Copied!'
                    : isAr
                      ? 'نسخ البطاقة'
                      : 'Copy PNG'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  downloadKpiHtmlReport(summary, lang);
                  onToast?.(
                    isAr
                      ? 'تم حفظ ملف التقرير البياني الكامل (HTML).'
                      : 'Complete offline KPI HTML report saved.',
                    'success'
                  );
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#D5DDD6] bg-white hover:bg-[#E6ECE7] text-[#242B25] text-xs font-bold cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5 text-[#2D6A42]" />
                <span>{isAr ? 'حفظ HTML' : 'Save HTML'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  downloadKpiCsv(summary, lang);
                  onToast?.(
                    isAr
                      ? 'تم تصدير جدول البيانات بصيغة CSV.'
                      : 'KPI spreadsheet CSV exported.',
                    'success'
                  );
                }}
                className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-[#D5DDD6] bg-white hover:bg-[#E6ECE7] text-[#242B25] text-xs font-bold cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#16A34A]" />
                <span>{isAr ? 'ملف CSV' : 'Save CSV'}</span>
              </button>
            </div>
          </div>

          {/* Right column: Formatted Executive Summary & Share Channels */}
          <div className="space-y-3 flex flex-col">
            <div className="flex items-center justify-between">
              <label
                htmlFor="kpi-share-message"
                className="text-xs font-extrabold text-[#242B25]"
              >
                {isAr
                  ? 'الملخص النصي المنسق للمشاركة (قابل للتعديل)'
                  : 'Formatted Executive Share Text (Editable)'}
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
              id="kpi-share-message"
              rows={7}
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              className="flex-1 w-full p-3.5 rounded-xl border border-[#D5DDD6] bg-white text-xs sm:text-sm text-[#242B25] leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#4ADE80]"
            />

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                disabled={sharingNative || generating}
                onClick={() => void handleNativeShare()}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#4ADE80] hover:bg-[#34D374] text-[#1B241D] text-xs sm:text-sm font-extrabold shadow-sm cursor-pointer disabled:opacity-60"
              >
                <Share2 className="w-4 h-4" />
                <span>
                  {sharingNative
                    ? isAr
                      ? 'جاري تجهيز المشاركة...'
                      : 'Preparing share...'
                    : isAr
                      ? 'مشاركة مباشرة مع البطاقة'
                      : 'Share Directly + Card'}
                </span>
              </button>

              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl navy-surface hover:opacity-95 text-white text-xs sm:text-sm font-extrabold shadow-sm whitespace-nowrap"
              >
                <ExternalLink className="w-4 h-4 text-[#4ADE80]" />
                <span>{isAr ? 'فتح واتساب' : 'Open WhatsApp'}</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
