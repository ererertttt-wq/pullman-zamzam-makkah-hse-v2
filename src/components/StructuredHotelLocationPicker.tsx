import { MapPin, Zap } from 'lucide-react';
import {
  CUSTOM_LOCATION_AREA_VALUE,
  ELECTRICAL_ROOM_AREA,
  HOTEL_LOCATION_FLOORS,
  HOTEL_LOCATION_ZONES,
  type StructuredHotelLocationValue,
  formatStructuredHotelLocation,
  getAvailableAreasForFloor,
  getRoomNumberPlaceholder,
  isTechnicalRoomArea,
} from '../utils/hotelLocationConfig';

interface StructuredHotelLocationPickerProps {
  value: StructuredHotelLocationValue;
  onChange: (next: StructuredHotelLocationValue) => void;
  previewLabel?: string;
  previewValue?: string;
  showRoomNumber?: boolean;
  roomNumberLabel?: string;
  compact?: boolean;
}

export function StructuredHotelLocationPicker({
  value,
  onChange,
  previewLabel = 'الموقع المنسّق تلقائياً',
  previewValue,
  showRoomNumber = true,
  roomNumberLabel = 'رقم الغرفة (اختياري)',
  compact = false,
}: StructuredHotelLocationPickerProps) {
  const floorAreas = getAvailableAreasForFloor(value.floor);
  const isTechRoom = isTechnicalRoomArea(value.areaType);
  const isCustomArea = value.areaType === CUSTOM_LOCATION_AREA_VALUE;
  const formattedPreview =
    previewValue !== undefined
      ? previewValue
      : formatStructuredHotelLocation(value);

  const handleFloorChange = (nextFloor: string) => {
    const nextAreas = getAvailableAreasForFloor(nextFloor);
    const keepCurrentArea =
      value.areaType === CUSTOM_LOCATION_AREA_VALUE ||
      isTechnicalRoomArea(value.areaType) ||
      nextAreas.includes(value.areaType);
    const nextAreaType = keepCurrentArea
      ? value.areaType
      : nextAreas[0] || CUSTOM_LOCATION_AREA_VALUE;
    const nextIsTech = isTechnicalRoomArea(nextAreaType);

    onChange({
      ...value,
      floor: nextFloor,
      areaType: nextAreaType,
      customArea:
        nextAreaType === CUSTOM_LOCATION_AREA_VALUE ? value.customArea : '',
      techSubType: '',
      zone: nextIsTech ? value.zone || 'Zone 1' : value.zone,
    });
  };

  const handleAreaTypeChange = (nextAreaType: string) => {
    const nextIsTech = isTechnicalRoomArea(nextAreaType);

    onChange({
      ...value,
      areaType: nextAreaType,
      customArea:
        nextAreaType === CUSTOM_LOCATION_AREA_VALUE ? value.customArea : '',
      techSubType: '',
      zone: nextIsTech ? value.zone || 'Zone 1' : value.zone,
    });
  };

  const fieldHeight = compact ? 'h-10' : 'h-11';

  return (
    <div className="w-full max-w-full min-w-0 overflow-x-hidden space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end w-full max-w-full min-w-0">
        {/* Step 1: Floor */}
        <div className="w-full max-w-full min-w-0">
          <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5 leading-snug truncate">
            الدور *
          </label>
          <select
            value={value.floor}
            onChange={(e) => handleFloorChange(e.target.value)}
            className={`w-full max-w-full min-w-0 box-border ${fieldHeight} px-3 rounded-xl border border-[#CBD5CC] bg-white text-sm font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]`}
          >
            {HOTEL_LOCATION_FLOORS.map((fl) => (
              <option key={fl} value={fl}>
                {`الدور ${fl}`}
              </option>
            ))}
          </select>
        </div>

        {/* Step 2: Area / Location Type (filtered by selected floor) */}
        <div className="w-full max-w-full min-w-0">
          <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5 leading-snug truncate">
            المنطقة / نوع الموقع *
          </label>
          <select
            value={value.areaType}
            onChange={(e) => handleAreaTypeChange(e.target.value)}
            className={`w-full max-w-full min-w-0 box-border ${fieldHeight} px-3 rounded-xl border border-[#CBD5CC] bg-white text-sm font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]`}
          >
            {floorAreas.map((ar) => (
              <option key={ar} value={ar}>
                {ar}
              </option>
            ))}
            <option value={CUSTOM_LOCATION_AREA_VALUE}>
              أخرى (تحديد يدوي)
            </option>
          </select>
        </div>

        {/* Zone (Zone 1 / Zone 2) */}
        <div className="w-full max-w-full min-w-0">
          <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5 leading-snug truncate">
            {isTechRoom ? 'Zone (إلزامي للغرف الفنية) *' : 'Zone (اختياري)'}
          </label>
          <select
            value={value.zone}
            onChange={(e) =>
              onChange({
                ...value,
                zone: e.target.value as '' | 'Zone 1' | 'Zone 2',
              })
            }
            className={`w-full max-w-full min-w-0 box-border ${fieldHeight} px-3 rounded-xl border bg-white text-sm font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B] ${
              isTechRoom && !value.zone
                ? 'border-amber-400 bg-amber-50/40'
                : 'border-[#CBD5CC]'
            }`}
          >
            {!isTechRoom && <option value="">غير محدد</option>}
            {isTechRoom && !value.zone && (
              <option value="">اختر Zone...</option>
            )}
            {HOTEL_LOCATION_ZONES.map((z) => (
              <option key={z.value} value={z.value}>
                {z.label}
              </option>
            ))}
          </select>
        </div>

        {/* Optional Room Number / Technical Room Note */}
        {showRoomNumber && (
          <div className="w-full max-w-full min-w-0">
            <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5 leading-snug truncate">
              {isTechRoom ? 'ملاحظة / تفاصيل الغرفة (اختياري)' : roomNumberLabel}
            </label>
            <input
              type="text"
              value={value.roomNumber}
              onChange={(e) =>
                onChange({ ...value, roomNumber: e.target.value })
              }
              placeholder={
                isTechRoom
                  ? 'مثال: رقم اللوحة أو موقع الغرفة...'
                  : getRoomNumberPlaceholder(value.floor)
              }
              className={`w-full max-w-full min-w-0 box-border ${fieldHeight} px-3 rounded-xl border border-[#CBD5CC] bg-white text-sm font-bold font-mono-tabular text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]`}
            />
          </div>
        )}
      </div>

      {/* Compact FM-200 compliance hint for electrical rooms only */}
      {value.areaType === ELECTRICAL_ROOM_AREA && (
        <div className="w-full max-w-full min-w-0 inline-flex items-center gap-1.5 text-[11px] font-bold text-[#166534] bg-[#EEFBF2] border border-[#BBF7D0] px-2.5 py-1 rounded-lg">
          <Zap className="w-3.5 h-3.5 text-[#16A34A] shrink-0" />
          <span>نظام الإخماد المعتمد للغرف الكهربائية: FM-200</span>
        </div>
      )}

      {/* Manual Custom Area Input */}
      {isCustomArea && (
        <div className="w-full max-w-full min-w-0">
          <label className="block text-xs font-extrabold text-[#3B443B] mb-1.5">
            اسم المنطقة المخصصة *
          </label>
          <input
            type="text"
            value={value.customArea}
            onChange={(e) => onChange({ ...value, customArea: e.target.value })}
            placeholder="اكتب اسم المنطقة أو الموقع بدقة..."
            className={`w-full max-w-full min-w-0 ${fieldHeight} px-3.5 rounded-xl border border-[#CBD5CC] bg-white text-sm font-bold text-[#1E251E] focus:outline-none focus:ring-2 focus:ring-[#4ADE80] focus:border-[#3B443B]`}
          />
        </div>
      )}

      {/* Auto-formatted Location Preview */}
      {formattedPreview && (
        <div className="w-full max-w-full min-w-0">
          <span className="block text-[11px] font-bold text-[#5A655A] mb-1">
            {previewLabel}
          </span>
          <div className="w-full max-w-full min-w-0 min-h-10 px-3.5 py-2 rounded-xl border border-[#D8DFD8] bg-[#F4F6F4] text-xs sm:text-sm font-extrabold text-[#3B443B] flex items-center gap-2 overflow-hidden">
            <MapPin className="w-4 h-4 text-[#16A34A] shrink-0" />
            <span className="truncate">{formattedPreview}</span>
          </div>
        </div>
      )}
    </div>
  );
}
