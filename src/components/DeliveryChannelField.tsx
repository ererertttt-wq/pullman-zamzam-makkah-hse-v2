import { Check, Clock, Mail, MessageCircle } from 'lucide-react';
import type { NoteDeliveryChannel } from '../types';

export interface DeliveryChannelOption {
  value: NoteDeliveryChannel;
  formLabel: string;
  badgeLabel: string;
}

export const DELIVERY_CHANNEL_OPTIONS: DeliveryChannelOption[] = [
  {
    value: 'whatsapp',
    formLabel: 'تم الإرسال عبر واتساب',
    badgeLabel: 'أُرسل عبر واتساب',
  },
  {
    value: 'messagebox',
    formLabel: 'تم الإرسال عبر تطبيق MessageBox',
    badgeLabel: 'أُرسل عبر MessageBox',
  },
  {
    value: 'not_sent',
    formLabel: 'لم يُرسل بعد',
    badgeLabel: 'لم يُرسل بعد',
  },
];

export function getDeliveryChannelLabel(
  channel?: NoteDeliveryChannel,
  variant: 'badge' | 'form' = 'badge'
): string {
  const resolved: NoteDeliveryChannel = channel || 'not_sent';
  const found =
    DELIVERY_CHANNEL_OPTIONS.find((opt) => opt.value === resolved) ||
    DELIVERY_CHANNEL_OPTIONS[2];
  return variant === 'form' ? found.formLabel : found.badgeLabel;
}

interface DeliveryChannelSelectorProps {
  value: NoteDeliveryChannel | '';
  onChange: (next: NoteDeliveryChannel) => void;
  label?: string;
  required?: boolean;
}

export function DeliveryChannelSelector({
  value,
  onChange,
  label = 'قناة إرسال الملاحظات',
  required = true,
}: DeliveryChannelSelectorProps) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs font-extrabold text-[#3B443B]">
          {label}
          {required && <span className="text-rose-600 ms-1">*</span>}
        </label>
        {!value && required && (
          <span className="text-[11px] font-bold text-[#5A655A]">
            اختر قناة الإرسال المطلوبة قبل الحفظ
          </span>
        )}
      </div>

      <div
        role="radiogroup"
        aria-label={label}
        className="grid grid-cols-1 sm:grid-cols-3 gap-2"
      >
        {DELIVERY_CHANNEL_OPTIONS.map((opt) => {
          const selected = value === opt.value;
          const IconComp =
            opt.value === 'whatsapp'
              ? MessageCircle
              : opt.value === 'messagebox'
                ? Mail
                : Clock;

          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(opt.value)}
              className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border text-xs font-extrabold transition cursor-pointer ${
                selected
                  ? 'bg-[#3B443B] text-white border-[#3B443B] shadow-xs'
                  : 'bg-white text-[#3B443B] border-[#CBD5CC] hover:bg-[#F4F6F4] hover:border-[#3B443B]'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <IconComp
                  className={`w-4 h-4 shrink-0 ${
                    selected
                      ? 'text-[#4ADE80]'
                      : opt.value === 'whatsapp'
                        ? 'text-[#16A34A]'
                        : 'text-[#3B443B]'
                  }`}
                />
                <span className="truncate">{opt.formLabel}</span>
              </span>
              {selected && (
                <Check className="w-4 h-4 text-[#4ADE80] shrink-0" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface DeliveryChannelBadgeProps {
  channel?: NoteDeliveryChannel;
  className?: string;
}

export function DeliveryChannelBadge({
  channel,
  className = '',
}: DeliveryChannelBadgeProps) {
  const resolved: NoteDeliveryChannel = channel || 'not_sent';

  if (resolved === 'whatsapp') {
    return (
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#EEFBF2] text-[#166534] border border-[#BBF7D0] text-[11px] font-extrabold whitespace-nowrap shrink-0 ${className}`}
      >
        <MessageCircle className="w-3 h-3 shrink-0 text-[#16A34A]" />
        <span>أُرسل عبر واتساب</span>
      </span>
    );
  }

  if (resolved === 'messagebox') {
    return (
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#3B443B] text-white text-[11px] font-extrabold whitespace-nowrap shrink-0 ${className}`}
      >
        <Mail className="w-3 h-3 shrink-0 text-[#4ADE80]" />
        <span>أُرسل عبر MessageBox</span>
      </span>
    );
  }

  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F4F6F4] text-[#5A655A] border border-[#DCE3DC] text-[11px] font-bold whitespace-nowrap shrink-0 ${className}`}
    >
      <Clock className="w-3 h-3 shrink-0 text-[#5A655A]" />
      <span>لم يُرسل بعد</span>
    </span>
  );
}
