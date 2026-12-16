import {
  Award,
  BadgeCheck,
  CheckCircle2,
  Clock,
  FileCheck2,
  RotateCcw,
  ShieldCheck,
  Stamp,
} from 'lucide-react';
import { getLocalizedUserName } from '../i18n';
import type {
  ApprovalStampVariant,
  Language,
  OfficialApprovalStamp,
  UserAccount,
  UserRole,
} from '../types';
import { isSafetyManagerAccount, isSupportAccount } from '../utils/permissions';
import { formatMakkahTimestamp } from '../utils/makkahTime';

export function formatStampTimestamp(input?: string | Date): string {
  const iso =
    input instanceof Date
      ? input.toISOString()
      : typeof input === 'string' && input.trim()
        ? input.trim()
        : new Date().toISOString();
  const formatted = formatMakkahTimestamp(iso, true);
  return formatted === '—' ? formatMakkahTimestamp(new Date().toISOString(), true) : formatted;
}

export function getOfficialRoleTitles(
  user?: Pick<UserAccount, 'id' | 'loginId' | 'username' | 'role'> | null,
  fallbackRole?: UserRole
): { ar: string; en: string } {
  if (user && isSupportAccount(user)) {
    return {
      ar: 'الدعم الفني',
      en: 'Technical Support',
    };
  }
  if (user && isSafetyManagerAccount(user)) {
    return {
      ar: 'مدير السلامة',
      en: 'HSE Safety Manager',
    };
  }
  const role = user?.role || fallbackRole || 'officer';
  switch (role) {
    case 'manager':
      return {
        ar: 'مدير السلامة',
        en: 'HSE Safety Manager',
      };
    case 'deputy_manager':
      return {
        ar: 'نائب مدير السلامة',
        en: 'Deputy Safety Manager',
      };
    case 'lead_supervisor':
      return {
        ar: 'أول مشرف سلامة',
        en: 'Senior Safety Supervisor',
      };
    case 'supervisor':
      return {
        ar: 'مشرف سلامة',
        en: 'Safety Supervisor',
      };
    case 'safety_monitor':
      return {
        ar: 'مراقب سلامة — غرفة التحكم',
        en: 'Safety Monitor — Control Room',
      };
    default:
      return {
        ar: 'موظف سلامة',
        en: 'Safety Officer',
      };
  }
}

export function buildOfficialStamp(
  user: Pick<
    UserAccount,
    'id' | 'loginId' | 'username' | 'name' | 'nameAr' | 'nameEn' | 'role'
  >,
  variant: ApprovalStampVariant,
  isoTimestamp?: string
): OfficialApprovalStamp {
  const iso = isoTimestamp || new Date().toISOString();
  const titles = getOfficialRoleTitles(user);
  const displayName =
    getLocalizedUserName(user as UserAccount, 'ar') || user.name;

  const statusLabels: Record<
    ApprovalStampVariant,
    { ar: string; en: string }
  > = {
    preparer: {
      ar: 'أُعدّ ووثّق بواسطة',
      en: 'Prepared & Submitted',
    },
    supervisor: {
      ar: 'تمت المراجعة والتأكيد',
      en: 'Reviewed & Confirmed',
    },
    executive: {
      ar: 'معتمد نهائياً',
      en: 'Finally Approved',
    },
  };

  return {
    variant,
    approverId: user.id,
    approverName: displayName,
    approverTitleAr: titles.ar,
    approverTitleEn: titles.en,
    statusLabelAr: statusLabels[variant].ar,
    statusLabelEn: statusLabels[variant].en,
    stampedAt: formatStampTimestamp(iso),
    isoTimestamp: iso,
  };
}

export function synthesizeLegacyStamp(params: {
  variant: ApprovalStampVariant;
  name?: string;
  role?: UserRole;
  titleAr?: string;
  titleEn?: string;
  timestamp?: string;
}): OfficialApprovalStamp | null {
  const cleanName = (params.name || '').trim();
  if (!cleanName) return null;
  const fallbackTitles = getOfficialRoleTitles(null, params.role);
  const defaultTitles =
    params.variant === 'executive'
      ? {
          ar: params.titleAr || 'مدير السلامة والصحة المهنية',
          en: params.titleEn || 'HSE Safety Manager',
        }
      : params.variant === 'supervisor'
        ? {
            ar: params.titleAr || 'مشرف سلامة',
            en: params.titleEn || 'Safety Supervisor',
          }
        : {
            ar: params.titleAr || fallbackTitles.ar,
            en: params.titleEn || fallbackTitles.en,
          };

  const statusLabels: Record<
    ApprovalStampVariant,
    { ar: string; en: string }
  > = {
    preparer: { ar: 'أُعدّ ووثّق بواسطة', en: 'Prepared & Submitted' },
    supervisor: { ar: 'تمت المراجعة والتأكيد', en: 'Reviewed & Confirmed' },
    executive: { ar: 'معتمد نهائياً', en: 'Finally Approved' },
  };

  return {
    variant: params.variant,
    approverId: '',
    approverName: cleanName,
    approverTitleAr: defaultTitles.ar,
    approverTitleEn: defaultTitles.en,
    statusLabelAr: statusLabels[params.variant].ar,
    statusLabelEn: statusLabels[params.variant].en,
    stampedAt: params.timestamp ? formatStampTimestamp(params.timestamp) : '—',
    isoTimestamp: params.timestamp,
  };
}

interface OfficialDigitalStampCardProps {
  stamp: OfficialApprovalStamp;
  lang: Language;
  compact?: boolean;
  printMode?: boolean;
}

export function OfficialDigitalStampCard({
  stamp,
  lang,
  compact = false,
  printMode = false,
}: OfficialDigitalStampCardProps) {
  const isAr = lang === 'ar';
  const stripEnglishSuffix = (value: string) =>
    value.replace(/\s*\|\s*[A-Za-z][^|]*$/g, '').trim();
  const displayApproverName = isAr
    ? stripEnglishSuffix(stamp.approverName)
    : stamp.approverName;
  const titleText = isAr
    ? stripEnglishSuffix(stamp.approverTitleAr)
    : stamp.approverTitleEn;
  const statusText = isAr ? stamp.statusLabelAr : stamp.statusLabelEn;

  if (stamp.variant === 'executive') {
    return (
      <div
        className={`relative rounded-xl border-2 border-[#4ADE80] bg-[#3B443B] text-white overflow-hidden shadow-xs ${
          compact ? 'p-3' : 'p-3.5 sm:p-4'
        }`}
        style={
          printMode
            ? {
                WebkitPrintColorAdjust: 'exact',
                printColorAdjust: 'exact',
              }
            : undefined
        }
      >
        <div className="border border-[#4ADE80]/40 rounded-lg p-2.5 sm:p-3 space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-extrabold tracking-wide text-[#4ADE80] leading-tight">
                {isAr
                  ? 'الاعتماد النهائي — إدارة السلامة والصحة المهنية'
                  : 'EXECUTIVE FINAL APPROVAL — HSE DEPT.'}
              </p>
              <p className="text-[9px] font-bold text-[#DCE5DD] tracking-wider uppercase mt-0.5">
                {isAr ? 'فندق بولمان زمزم مكة' : 'Pullman Zamzam Makkah'}
              </p>
            </div>
            <div className="w-7 h-7 rounded-full bg-[#4ADE80]/20 border border-[#4ADE80]/60 flex items-center justify-center shrink-0">
              <Award className="w-4 h-4 text-[#4ADE80]" />
            </div>
          </div>

          <div className="pt-1.5 border-t border-[#4ADE80]/30 space-y-0.5">
            <p className="text-xs sm:text-sm font-extrabold text-white leading-snug">
              {displayApproverName}
            </p>
            <p className="text-[11px] font-bold text-[#4ADE80]">{titleText}</p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-[#4ADE80]/25">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#4ADE80] text-[#1A241A] text-[10px] font-extrabold">
              <BadgeCheck className="w-3 h-3 shrink-0" />
              <span>{statusText}</span>
            </span>
            <span
              dir="ltr"
              className="inline-flex items-center gap-1 text-[10px] font-mono-tabular font-bold text-white/90"
            >
              <Clock className="w-3 h-3 text-[#4ADE80] shrink-0" />
              <span>{stamp.stampedAt}</span>
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (stamp.variant === 'supervisor') {
    return (
      <div
        className={`relative rounded-xl border-2 border-emerald-700/75 bg-emerald-50/75 text-emerald-950 overflow-hidden ${
          compact ? 'p-3' : 'p-3.5 sm:p-4'
        }`}
        style={
          printMode
            ? {
                WebkitPrintColorAdjust: 'exact',
                printColorAdjust: 'exact',
              }
            : undefined
        }
      >
        <div className="border border-emerald-600/30 rounded-lg p-2.5 sm:p-3 space-y-1.5 bg-white/80">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-extrabold text-emerald-800 leading-tight">
                {isAr
                  ? 'مراجعة واعتماد المشرف'
                  : 'SUPERVISOR REVIEW & CONFIRMATION'}
              </p>
              <p className="text-[9px] font-bold text-emerald-700/75 mt-0.5">
                {isAr ? 'الختم الإلكتروني الرسمي' : 'Official Digital Stamp'}
              </p>
            </div>
            <div className="w-7 h-7 rounded-full bg-emerald-100 border border-emerald-300 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
            </div>
          </div>

          <div className="pt-1.5 border-t border-emerald-200/80 space-y-0.5">
            <p className="text-xs sm:text-sm font-extrabold text-slate-900 leading-snug">
              {displayApproverName}
            </p>
            <p className="text-[11px] font-bold text-emerald-800">{titleText}</p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-emerald-200/60">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 border border-emerald-300 text-emerald-900 text-[10px] font-extrabold">
              <CheckCircle2 className="w-3 h-3 shrink-0" />
              <span>{statusText}</span>
            </span>
            <span
              dir="ltr"
              className="inline-flex items-center gap-1 text-[10px] font-mono-tabular font-bold text-slate-600"
            >
              <Clock className="w-3 h-3 text-emerald-700 shrink-0" />
              <span>{stamp.stampedAt}</span>
            </span>
          </div>
        </div>
      </div>
    );
  }

  // Preparer Stamp (`أُعدّ بواسطة`)
  return (
    <div
      className={`relative rounded-xl border-2 border-slate-300 bg-slate-50/90 text-slate-900 overflow-hidden ${
        compact ? 'p-3' : 'p-3.5 sm:p-4'
      }`}
      style={
        printMode
          ? {
              WebkitPrintColorAdjust: 'exact',
              printColorAdjust: 'exact',
            }
          : undefined
      }
    >
      <div className="border border-slate-200 rounded-lg p-2.5 sm:p-3 space-y-1.5 bg-white">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold text-slate-600 leading-tight">
              {isAr ? 'أُعدّ بواسطة' : 'PREPARED BY'}
            </p>
            <p className="text-[9px] font-bold text-slate-400 mt-0.5">
              {isAr ? 'توثيق إلكتروني رسمي' : 'Official Preparer Stamp'}
            </p>
          </div>
          <div className="w-7 h-7 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
            <FileCheck2 className="w-4 h-4 text-[#3B443B]" />
          </div>
        </div>

        <div className="pt-1.5 border-t border-slate-200 space-y-0.5">
          <p className="text-xs sm:text-sm font-extrabold text-slate-900 leading-snug">
            {displayApproverName}
          </p>
          <p className="text-[11px] font-bold text-slate-600">{titleText}</p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-slate-100">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-slate-700 text-[10px] font-extrabold">
            <Stamp className="w-3 h-3 shrink-0" />
            <span>{statusText}</span>
          </span>
          <span
            dir="ltr"
            className="inline-flex items-center gap-1 text-[10px] font-mono-tabular font-bold text-slate-500"
          >
            <Clock className="w-3 h-3 text-slate-500 shrink-0" />
            <span>{stamp.stampedAt}</span>
          </span>
        </div>
      </div>
    </div>
  );
}

interface OfficialApprovalStampsRowProps {
  preparerStamp?: OfficialApprovalStamp | null;
  supervisorStamp?: OfficialApprovalStamp | null;
  executiveStamp?: OfficialApprovalStamp | null;
  lang: Language;
  compact?: boolean;
  printMode?: boolean;
}

export function OfficialApprovalStampsRow({
  preparerStamp,
  supervisorStamp,
  executiveStamp,
  lang,
  compact = false,
  printMode = false,
}: OfficialApprovalStampsRowProps) {
  const stamps = [preparerStamp, supervisorStamp, executiveStamp].filter(
    (s): s is OfficialApprovalStamp => Boolean(s)
  );
  if (stamps.length === 0) return null;

  const gridCols =
    stamps.length === 1
      ? 'grid-cols-1 max-w-sm'
      : stamps.length === 2
        ? printMode
          ? 'grid-cols-2'
          : 'grid-cols-1 sm:grid-cols-2'
        : printMode
          ? 'grid-cols-3'
          : 'grid-cols-1 md:grid-cols-3';

  return (
    <div className={`grid ${gridCols} gap-3 print-avoid-break`}>
      {stamps.map((st, idx) => (
        <OfficialDigitalStampCard
          key={`${st.variant}-${st.approverId || idx}`}
          stamp={st}
          lang={lang}
          compact={compact}
          printMode={printMode}
        />
      ))}
    </div>
  );
}

interface OfficialDigitalStampControlProps {
  user?: UserAccount | null;
  variant: ApprovalStampVariant;
  value: OfficialApprovalStamp | null;
  onChange: (stamp: OfficialApprovalStamp | null) => void;
  lang: Language;
  label?: string;
}

export function OfficialDigitalStampControl({
  user,
  variant,
  value,
  onChange,
  lang,
  label,
}: OfficialDigitalStampControlProps) {
  const isAr = lang === 'ar';

  const defaultLabel =
    variant === 'executive'
      ? isAr
        ? 'الختم الإلكتروني الرسمي للاعتماد النهائي'
        : 'Official Executive Approval Digital Stamp'
      : variant === 'supervisor'
        ? isAr
          ? 'الختم الإلكتروني الرسمي لمراجعة المشرف'
          : 'Official Supervisor Review Digital Stamp'
        : isAr
          ? 'الختم الإلكتروني الرسمي لمُعدّ التقرير'
          : 'Official Preparer Digital Stamp';

  const handleApplyStamp = () => {
    if (!user) return;
    onChange(buildOfficialStamp(user, variant));
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-extrabold text-slate-700 flex items-center gap-1.5">
          <Stamp className="w-3.5 h-3.5 text-[#3B443B]" />
          <span>{label || defaultLabel}</span>
        </span>
        {value && (
          <button
            type="button"
            onClick={() => onChange(null)}
            className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-rose-700 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{isAr ? 'إزالة الختم' : 'Clear Stamp'}</span>
          </button>
        )}
      </div>

      {value ? (
        <OfficialDigitalStampCard stamp={value} lang={lang} compact />
      ) : (
        <button
          type="button"
          onClick={handleApplyStamp}
          disabled={!user}
          className={`w-full flex flex-col sm:flex-row items-center justify-between gap-2.5 px-4 py-3.5 rounded-xl border-2 border-dashed transition cursor-pointer disabled:opacity-50 ${
            variant === 'executive'
              ? 'border-[#3B443B] bg-[#F4F6F4] hover:bg-[#EEF2EE] text-[#1E251E]'
              : variant === 'supervisor'
                ? 'border-emerald-400 bg-emerald-50/70 hover:bg-emerald-50 text-emerald-950'
                : 'border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800'
          }`}
        >
          <div className="flex items-center gap-2.5 text-start">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                variant === 'executive'
                  ? 'bg-[#3B443B] text-[#4ADE80]'
                  : variant === 'supervisor'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-700 text-white'
              }`}
            >
              <Stamp className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs sm:text-sm font-extrabold">
                {isAr
                  ? 'اضغط لتطبيق الختم الإلكتروني الرسمي بضغطة واحدة'
                  : 'Click to Apply Official Digital Name & Title Stamp'}
              </p>
              {user && (() => {
                const nameStr = getLocalizedUserName(user, lang);
                const roleStr = isAr
                  ? getOfficialRoleTitles(user).ar
                  : getOfficialRoleTitles(user).en;
                return (
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    {nameStr === roleStr ? nameStr : `${nameStr} · ${roleStr}`}
                  </p>
                );
              })()}
            </div>
          </div>
          <span
            className={`px-3 py-1.5 rounded-lg text-[11px] font-extrabold whitespace-nowrap ${
              variant === 'executive'
                ? 'bg-[#4ADE80] text-[#1A241A]'
                : variant === 'supervisor'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-800 text-white'
            }`}
          >
            {isAr ? 'تطبيق الختم الآن' : 'Apply Official Stamp'}
          </span>
        </button>
      )}
    </div>
  );
}
