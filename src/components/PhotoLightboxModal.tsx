import { X } from 'lucide-react';

interface PhotoLightboxModalProps {
  src: string | null;
  onClose: () => void;
}

export function PhotoLightboxModal({ src, onClose }: PhotoLightboxModalProps) {
  if (!src) return null;

  return (
    <div
      onClick={onClose}
      className="no-print fixed inset-0 z-50 bg-slate-950/85 flex items-center justify-center p-4"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close image preview"
        className="absolute top-4 end-4 p-2 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer"
      >
        <X className="w-6 h-6" />
      </button>
      <img
        src={src}
        alt="Enlarged attachment"
        onClick={(e) => e.stopPropagation()}
        className="max-w-full max-h-[88vh] rounded-2xl shadow-2xl border border-white/15 object-contain"
      />
    </div>
  );
}
