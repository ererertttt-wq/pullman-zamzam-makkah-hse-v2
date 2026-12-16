import {
  CheckCircle2,
  Download,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { Language } from '../types';
import { PullmanBrandMark } from './PullmanBrand';

interface PWAInstallButtonProps {
  lang: Language;
  variant?: 'sidebar' | 'topbar' | 'login';
  onActionComplete?: () => void;
}

export function PWAInstallButton({
  lang,
  variant = 'sidebar',
  onActionComplete,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [guideOpen, setGuideOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'ios' | 'android'>(
    isIOS ? 'ios' : 'android'
  );
  const [installing, setInstalling] = useState(false);

  // Hide completely once already installed and running in standalone mode
  if (isInstalled) {
    return null;
  }

  const isAr = lang === 'ar';
  const label = isAr ? 'تثبيت التطبيق على الجوال' : 'Install Mobile App';
  const compactLabel = isAr ? 'تثبيت التطبيق' : 'Install App';

  const handleClick = async () => {
    onActionComplete?.();
    if (isInstallable) {
      setInstalling(true);
      try {
        const result = await install();
        if (result === 'unavailable') {
          setActiveTab(isIOS ? 'ios' : 'android');
          setGuideOpen(true);
        }
      } finally {
        setInstalling(false);
      }
      return;
    }

    setActiveTab(isIOS ? 'ios' : 'android');
    setGuideOpen(true);
  };

  const modal =
    guideOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="no-print fixed inset-0 z-[100] bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label={label}
            onClick={() => setGuideOpen(false)}
          >
            <div
              dir={isAr ? 'rtl' : 'ltr'}
              className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div className="bg-[#2D3A33] px-5 py-4 text-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="w-12 h-12 rounded-xl bg-[#2D3A33] border border-[#4ADE80]/50 shadow-md shrink-0 flex items-center justify-center ring-1 ring-white/10"
                    aria-hidden="true"
                  >
                    <PullmanBrandMark size={34} />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-base font-extrabold text-white truncate">
                      Pullman HSE
                    </h2>
                    <p className="text-xs text-[#4ADE80] font-semibold truncate">
                      {isAr
                        ? 'تثبيت التطبيق المستقل بملء الشاشة'
                        : 'Install Full-Screen Standalone App'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setGuideOpen(false)}
                  aria-label={isAr ? 'إغلاق' : 'Close'}
                  className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Platform Switcher */}
              <div className="px-5 pt-4">
                <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#F4F6F4] border border-[#D5DDD6]">
                  <button
                    type="button"
                    onClick={() => setActiveTab('ios')}
                    className={`py-2 px-3 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                      activeTab === 'ios'
                        ? 'bg-[#3B443B] text-[#4ADE80] shadow-sm'
                        : 'text-[#5A665C] hover:text-[#242B25]'
                    }`}
                  >
                    {isAr ? 'آيفون (iPhone Safari)' : 'iPhone (Safari)'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('android')}
                    className={`py-2 px-3 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                      activeTab === 'android'
                        ? 'bg-[#3B443B] text-[#4ADE80] shadow-sm'
                        : 'text-[#5A665C] hover:text-[#242B25]'
                    }`}
                  >
                    {isAr ? 'أندرويد (Android Chrome)' : 'Android (Chrome)'}
                  </button>
                </div>
              </div>

              {/* Step-by-step instructions */}
              <div className="p-5 space-y-3">
                {activeTab === 'ios' ? (
                  <>
                    <div className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="w-8 h-8 rounded-lg bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                        <Share className="w-4 h-4" />
                      </div>
                      <div className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                        <span className="font-extrabold text-slate-900">
                          {isAr ? '1. اضغط على زر المشاركة: ' : '1. Tap Share: '}
                        </span>
                        {isAr
                          ? 'اضغط على أيقونة المشاركة (Share) في الشريط السفلي لمتصفح Safari.'
                          : 'Tap the Share icon at the bottom bar of Safari.'}
                      </div>
                    </div>

                    <div className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="w-8 h-8 rounded-lg bg-[#EEF2EE] text-[#3B443B] flex items-center justify-center shrink-0">
                        <PlusSquare className="w-4 h-4" />
                      </div>
                      <div className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                        <span className="font-extrabold text-slate-900">
                          {isAr
                            ? '2. إضافة إلى الشاشة الرئيسية: '
                            : '2. Add to Home Screen: '}
                        </span>
                        {isAr
                          ? 'مرّر القائمة للأسفل واختر «إضافة إلى الشاشة الرئيسية» (Add to Home Screen).'
                          : 'Scroll down and select "Add to Home Screen".'}
                      </div>
                    </div>

                    <div className="flex items-start gap-3 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                      <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-4 h-4" />
                      </div>
                      <div className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                        <span className="font-extrabold text-slate-900">
                          {isAr ? '3. اضغط «إضافة»: ' : '3. Tap "Add": '}
                        </span>
                        {isAr
                          ? 'سيظهر تطبيق Pullman HSE بأيقونته المستقلة على الشاشة الرئيسية ويفتح بملء الشاشة.'
                          : 'Pullman HSE will appear on your home screen and launch full-screen.'}
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-500 pt-1 leading-relaxed">
                      {isAr
                        ? 'ملاحظة: على أجهزة iPhone و iPad يُرجى فتح الرابط عبر متصفح Safari لإظهار خيار الإضافة إلى الشاشة الرئيسية.'
                        : 'Note: On iPhone and iPad, open this link in Safari to install to your Home Screen.'}
                    </p>
                  </>
                ) : (
                  <>
                    {isInstallable && (
                      <button
                        type="button"
                        onClick={async () => {
                          setGuideOpen(false);
                          await install();
                        }}
                        className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-extrabold flex items-center justify-center gap-2 transition cursor-pointer shadow-sm"
                      >
                        <Download className="w-4 h-4" />
                        <span>
                          {isAr
                            ? 'تثبيت مباشر الآن على الأندرويد'
                            : 'Install Directly Now'}
                        </span>
                      </button>
                    )}

                    <div className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="w-8 h-8 rounded-lg bg-slate-200 text-slate-800 flex items-center justify-center shrink-0">
                        <MoreVertical className="w-4 h-4" />
                      </div>
                      <div className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                        <span className="font-extrabold text-slate-900">
                          {isAr ? '1. افتح قائمة المتصفح: ' : '1. Open Browser Menu: '}
                        </span>
                        {isAr
                          ? 'اضغط على أيقونة النقاط الثلاث (⋮) في الزاوية العلوية لمتصفح Chrome.'
                          : 'Tap the three-dots menu (⋮) in the top corner of Chrome.'}
                      </div>
                    </div>

                    <div className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="w-8 h-8 rounded-lg bg-[#EEF2EE] text-[#3B443B] flex items-center justify-center shrink-0">
                        <Download className="w-4 h-4" />
                      </div>
                      <div className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                        <span className="font-extrabold text-slate-900">
                          {isAr ? '2. اختر «تثبيت التطبيق»: ' : '2. Select "Install app": '}
                        </span>
                        {isAr
                          ? 'اضغط على «تثبيت التطبيق» (Install App) أو «إضافة إلى الشاشة الرئيسية».'
                          : 'Tap "Install app" or "Add to Home screen".'}
                      </div>
                    </div>

                    <div className="flex items-start gap-3 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                      <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-4 h-4" />
                      </div>
                      <div className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                        <span className="font-extrabold text-slate-900">
                          {isAr ? '3. أكّد التثبيت: ' : '3. Confirm Install: '}
                        </span>
                        {isAr
                          ? 'اضغط «تثبيت» ليُضاف تطبيق Pullman HSE إلى قائمة تطبيقات هاتفك ويعمل بملء الشاشة.'
                          : 'Tap "Install" to add Pullman HSE as a full-screen app on your device.'}
                      </div>
                    </div>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setGuideOpen(false)}
                  className="w-full mt-2 py-2.5 px-4 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs sm:text-sm font-extrabold transition cursor-pointer"
                >
                  {isAr ? 'حسناً، فهمت' : 'Got it'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  if (variant === 'login') {
    return (
      <>
        <button
          type="button"
          onClick={handleClick}
          disabled={installing}
          title={label}
          className="px-3.5 py-2 rounded-xl bg-[#4ADE80]/15 hover:bg-[#4ADE80]/25 text-[#DCFCE7] border border-[#4ADE80]/40 text-xs sm:text-sm font-bold transition flex items-center gap-2 cursor-pointer whitespace-nowrap"
        >
          {isInstallable ? (
            <Download className="w-4 h-4 text-[#4ADE80] shrink-0" />
          ) : (
            <Smartphone className="w-4 h-4 text-[#4ADE80] shrink-0" />
          )}
          <span className="hidden sm:inline">{label}</span>
          <span className="sm:hidden">{compactLabel}</span>
        </button>
        {modal}
      </>
    );
  }

  if (variant === 'topbar') {
    return (
      <>
        <button
          type="button"
          onClick={handleClick}
          disabled={installing}
          title={label}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#4ADE80]/60 bg-[#EEFBF2] hover:bg-[#DCFCE7] text-[#1F4D2F] text-xs font-extrabold transition cursor-pointer whitespace-nowrap shadow-xs"
        >
          <Smartphone className="w-4 h-4 text-[#16A34A] shrink-0" />
          <span className="hidden xl:inline">{label}</span>
          <span className="hidden sm:inline xl:hidden">{compactLabel}</span>
        </button>
        {modal}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        disabled={installing}
        className="w-full py-2.5 px-3.5 rounded-xl bg-[#4ADE80]/15 hover:bg-[#4ADE80]/25 text-[#DCFCE7] border border-[#4ADE80]/40 text-xs font-extrabold flex items-center justify-center gap-2 transition cursor-pointer shadow-sm"
      >
        {isInstallable ? (
          <Download className="w-4 h-4 text-[#4ADE80] shrink-0" />
        ) : (
          <Smartphone className="w-4 h-4 text-[#4ADE80] shrink-0" />
        )}
        <span className="truncate">{label}</span>
      </button>
      {modal}
    </>
  );
}
