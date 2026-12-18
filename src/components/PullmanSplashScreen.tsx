import { useEffect, useState } from 'react';
import { PullmanBrandMark } from './PullmanBrand';

interface PullmanSplashScreenProps {
  onFinish: () => void;
}

/**
 * 100% Client-Side Stately 4.0-Second Animated Splash Screen (4000ms + 500ms dissolve)
 * Official Pullman Zamzam Makkah Deep Slate Olive-Green (#3B443B),
 * Vibrant Mint/Emerald Green (#4ADE80) circular emblem, and Pure White (#FFFFFF) typography.
 * Zero Firebase/cloud calls.
 */
export function PullmanSplashScreen({ onFinish }: PullmanSplashScreenProps) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const startExitTimer = window.setTimeout(() => {
      setExiting(true);
    }, 4000);

    const finishTimer = window.setTimeout(() => {
      onFinish();
    }, 4500);

    return () => {
      window.clearTimeout(startExitTimer);
      window.clearTimeout(finishTimer);
    };
  }, [onFinish]);

  return (
    <div
      role="status"
      aria-label="Pullman Zamzam Makkah HSE"
      className={`fixed inset-0 z-50 bg-[#3B443B] flex flex-col items-center justify-center overflow-hidden select-none transition-opacity duration-500 ease-out px-6 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      {/* الخلفية الهندسية: الدائرة والمعين الأخضر */}
      <div
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-center pointer-events-none overflow-hidden animate-frame-last"
      >
        {/* الدائرة الخارجية */}
        <div className="w-[340px] h-[340px] sm:w-[460px] sm:h-[460px] rounded-full border border-[#65d46e]/20 animate-pulse" />

        {/* المعين الداخلي (مربع مائل 45 درجة) */}
        <div className="absolute w-[240px] h-[240px] sm:w-[325px] sm:h-[325px] border border-[#65d46e]/25 rotate-45 transition-transform duration-1000" />
      </div>

      {/* Centerpiece Sequential Reveal (4.0s pacing, clean centered layout without progress bar) */}
      <div className="relative z-10 flex flex-col items-center text-center max-w-xl">
        {/* 0.0s – 0.9s: Crisp white "pullman" wordmark + 0.7s – 1.6s: Vibrant Mint circular emblem */}
        <div
          dir="ltr"
          className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-5"
        >
          <span className="animate-pullman-wordmark font-normal lowercase text-white text-[52px] sm:text-[64px] leading-none tracking-[0.065em] font-['Plus_Jakarta_Sans','Cairo',sans-serif]">
            pullman
          </span>

          <div className="animate-pullman-emblem flex items-center justify-center">
            <PullmanBrandMark size={76} color="#4ADE80" />
          </div>
        </div>

        {/* Thin Vibrant Mint Divider */}
        <div className="animate-pullman-divider my-6 w-40 h-[1.5px] bg-gradient-to-r from-transparent via-[#4ADE80] to-transparent" />

        {/* 1.3s – 2.2s: Pure White Bilingual Subtitle & Department Title (Arabic strictly RIGHT, English strictly LEFT) */}
        <div className="animate-pullman-dept space-y-3">
          <div
            dir="rtl"
            className="flex flex-row items-center justify-center gap-2.5 sm:gap-3 text-sm sm:text-base font-extrabold text-white"
          >
            <span dir="rtl" className="tracking-normal">
              زمزم مكة
            </span>
            <span aria-hidden="true" className="text-[#4ADE80] font-normal">
              |
            </span>
            <span dir="ltr" className="uppercase tracking-[0.2em]">
              ZAMZAM MAKKAH
            </span>
          </div>

          <div
            dir="rtl"
            className="flex flex-row flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-xs sm:text-sm font-bold text-white"
          >
            <span dir="rtl" className="tracking-normal">
              إدارة السلامة والصحة المهنية
            </span>
            <span aria-hidden="true" className="text-[#4ADE80] font-normal">
              |
            </span>
            <span dir="ltr" className="uppercase tracking-[0.14em]">
              HSE MANAGEMENT
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
