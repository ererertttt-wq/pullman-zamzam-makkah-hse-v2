import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Pencil,
  Save,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AttendanceStatus,
  EquipmentCustodyStatus,
  HseReport,
  HseTask,
  Language,
  MedicalActionType,
  MedicalCase,
  MedicalCaseTypeKey,
  MedicalHospitalKey,
  MedicalPatientType,
  SeverityLevel,
  ShiftAttendanceRecord,
  ShiftHandoverRecord,
  ShiftHandoverStatus,
  ShiftType,
  SupervisorDailyReport,
  WorkflowStatus,
} from '../types';
import {
  computeAttendanceSummary,
  resolveCanonicalAttendanceStatus,
} from '../utils/attendanceHelpers';

export type SuperAdminRecordTarget =
  | { kind: 'report'; record: HseReport }
  | { kind: 'task'; record: HseTask }
  | { kind: 'medical_case'; record: MedicalCase }
  | { kind: 'shift_handover'; record: ShiftHandoverRecord }
  | { kind: 'shift_attendance'; record: ShiftAttendanceRecord }
  | { kind: 'daily_report'; record: SupervisorDailyReport };

function getTargetSummary(target: SuperAdminRecordTarget, isAr: boolean): {
  typeLabel: string;
  title: string;
  id: string;
} {
  switch (target.kind) {
    case 'report':
      return {
        typeLabel:
          target.record.category === 'inspection'
            ? isAr
              ? 'جولة تفتيش ميدانية'
              : 'Field Inspection'
            : isAr
              ? 'بلاغ / حادثة سلامة'
              : 'Safety / Fire Report',
        title: target.record.title || target.record.id,
        id: target.record.id,
      };
    case 'task':
      return {
        typeLabel: isAr ? 'مهمة / توجيه قيادي' : 'Leadership Task',
        title: target.record.title || target.record.id,
        id: target.record.id,
      };
    case 'medical_case':
      return {
        typeLabel: isAr ? 'حالة إسعافية / طبية' : 'Medical / Emergency Case',
        title: `${target.record.patientName} — ${target.record.floor}`,
        id: target.record.id,
      };
    case 'shift_handover':
      return {
        typeLabel: isAr ? 'محضر تسليم العهدة والوردية' : 'Shift Handover Record',
        title: `${target.record.senderName} → ${target.record.receiverName} (${target.record.date})`,
        id: target.record.id,
      };
    case 'shift_attendance':
      return {
        typeLabel: isAr ? 'كشف تحضير الشفت والوردية' : 'Shift Attendance Sheet',
        title: `${target.record.date} — ${target.record.supervisorName}`,
        id: target.record.id,
      };
    case 'daily_report':
      return {
        typeLabel: isAr ? 'تقرير يومي / تعميم مرفوع للمدير' : 'Daily Manager Report',
        title: `${target.record.date} — ${target.record.supervisorName}`,
        id: target.record.id,
      };
  }
}

export interface SuperAdminDeleteConfirmModalProps {
  target: SuperAdminRecordTarget | null;
  lang: Language;
  isBusy: boolean;
  errorMsg?: string | null;
  onCancel: () => void;
  onConfirm: (target: SuperAdminRecordTarget) => Promise<void>;
}

export const SuperAdminDeleteConfirmModal: React.FC<
  SuperAdminDeleteConfirmModalProps
> = ({ target, lang, isBusy, errorMsg, onCancel, onConfirm }) => {
  if (!target) return null;
  const isAr = lang === 'ar';
  const summary = getTargetSummary(target, isAr);

  return (
    <div
      className="fixed inset-0 z-[90] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => {
        if (!isBusy) onCancel();
      }}
    >
      <div
        className="bg-white rounded-2xl border border-rose-200 shadow-2xl w-full max-w-md overflow-hidden"
        dir={isAr ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-rose-600 text-white px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
              <AlertTriangle className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="font-extrabold text-base">
                {isAr ? 'تأكيد الحذف النهائي للسجل' : 'Confirm Permanent Deletion'}
              </h3>
              <p className="text-[11px] text-rose-100">
                {isAr
                  ? 'صلاحية مدير السلامة / الدعم الفني فقط'
                  : 'Safety Manager & Technical Support only'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            className="p-1.5 rounded-lg hover:bg-white/15 text-white transition disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 space-y-1.5">
            <div className="text-[11px] font-bold text-rose-700">
              {summary.typeLabel}
            </div>
            <div className="text-sm font-extrabold text-slate-900 break-words">
              {summary.title}
            </div>
            <div className="text-[11px] font-mono text-slate-500">
              ID: {summary.id}
            </div>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            {isAr
              ? 'سيتم حذف هذا المستند فقط بشكل نهائي من Cloud Firestore وسيختفي فوراً لدى جميع الأجهزة. لا يمكن التراجع عن هذا الإجراء.'
              : 'Only this specific document will be permanently deleted from Cloud Firestore and removed across all devices immediately. This action cannot be undone.'}
          </p>

          {errorMsg && (
            <div className="rounded-xl bg-rose-50 border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-800 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={isBusy}
              onClick={onCancel}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold transition disabled:opacity-50"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onConfirm(target)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm transition disabled:opacity-60 cursor-pointer"
            >
              {isBusy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
              <span>
                {isBusy
                  ? isAr
                    ? 'جاري الحذف من السحابة...'
                    : 'Deleting from Firestore...'
                  : isAr
                    ? 'تأكيد الحذف النهائي'
                    : 'Confirm Permanent Delete'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export interface SuperAdminEditModalProps {
  target: SuperAdminRecordTarget | null;
  lang: Language;
  floors: string[];
  isBusy: boolean;
  errorMsg?: string | null;
  onCancel: () => void;
  onSave: (updatedTarget: SuperAdminRecordTarget) => Promise<void>;
}

const DAILY_REPORT_SECTION_KEYS: Array<{
  key: keyof SupervisorDailyReport['sections'];
  labelAr: string;
  labelEn: string;
}> = [
  { key: 'warehouses', labelAr: 'المستودعات والمخازن', labelEn: 'Warehouses' },
  { key: 'serviceFloors', labelAr: 'طوابق الخدمات', labelEn: 'Service Floors' },
  { key: 'guestFloors', labelAr: 'طوابق النزلاء', labelEn: 'Guest Floors' },
  { key: 'adminOffices', labelAr: 'المكاتب الإدارية', labelEn: 'Admin Offices' },
  { key: 'elevators', labelAr: 'المصاعد', labelEn: 'Elevators' },
  { key: 'emergencyDoors', labelAr: 'أبواب الطوارئ', labelEn: 'Emergency Doors' },
  { key: 'lighting', labelAr: 'الإنارة والطوارئ', labelEn: 'Lighting' },
  { key: 'escapeSignage', labelAr: 'لوحات الهروب', labelEn: 'Escape Signage' },
];

export const SuperAdminEditModal: React.FC<SuperAdminEditModalProps> = ({
  target,
  lang,
  floors,
  isBusy,
  errorMsg,
  onCancel,
  onSave,
}) => {
  const [draft, setDraft] = useState<SuperAdminRecordTarget | null>(target);

  useEffect(() => {
    if (target) {
      setDraft(JSON.parse(JSON.stringify(target)) as SuperAdminRecordTarget);
    } else {
      setDraft(null);
    }
  }, [target]);

  if (!target || !draft) return null;

  const isAr = lang === 'ar';
  const summary = getTargetSummary(draft, isAr);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || isBusy) return;
    await onSave(draft);
  };

  const inputCls =
    'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#3B443B] focus:ring-2 focus:ring-[#4ADE80]/30 outline-none';
  const labelCls = 'block text-[11px] font-bold text-slate-700 mb-1';

  return (
    <div
      className="fixed inset-0 z-[90] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => {
        if (!isBusy) onCancel();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden"
        dir={isAr ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#3B443B] text-white px-5 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#4ADE80]/20 border border-[#4ADE80]/40 flex items-center justify-center shrink-0">
              <Pencil className="w-4 h-4 text-[#4ADE80]" />
            </div>
            <div className="min-w-0">
              <h3 className="font-extrabold text-sm sm:text-base truncate">
                {isAr ? `تعديل ${summary.typeLabel}` : `Edit ${summary.typeLabel}`}
              </h3>
              <p className="text-[11px] text-emerald-200/90 font-mono truncate">
                ID: {summary.id}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onCancel}
            className="p-1.5 rounded-lg hover:bg-white/15 text-white transition disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {draft.kind === 'report' && (
            <>
              <div>
                <label className={labelCls}>
                  {isAr ? 'عنوان التقرير / الجولة' : 'Report / Inspection Title'}
                </label>
                <input
                  type="text"
                  required
                  value={draft.record.title}
                  onChange={(e) =>
                    setDraft({
                      kind: 'report',
                      record: { ...draft.record, title: e.target.value },
                    })
                  }
                  className={inputCls}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={labelCls}>{isAr ? 'الطابق' : 'Floor'}</label>
                  <select
                    value={draft.record.floor}
                    onChange={(e) =>
                      setDraft({
                        kind: 'report',
                        record: { ...draft.record, floor: e.target.value },
                      })
                    }
                    className={inputCls}
                  >
                    {Array.from(new Set([draft.record.floor, ...floors])).map(
                      (fl) => (
                        <option key={fl} value={fl}>
                          {fl}
                        </option>
                      )
                    )}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>
                    {isAr ? 'درجة الخطورة' : 'Severity'}
                  </label>
                  <select
                    value={draft.record.severity}
                    onChange={(e) =>
                      setDraft({
                        kind: 'report',
                        record: {
                          ...draft.record,
                          severity: e.target.value as SeverityLevel,
                        },
                      })
                    }
                    className={inputCls}
                  >
                    <option value="low">{isAr ? 'منخفضة' : 'Low'}</option>
                    <option value="medium">{isAr ? 'متوسطة' : 'Medium'}</option>
                    <option value="high">{isAr ? 'عالية / حرجة' : 'High'}</option>
                  </select>
                </div>

                <div>
                  <label className={labelCls}>
                    {isAr ? 'حالة الاعتماد' : 'Workflow Status'}
                  </label>
                  <select
                    value={draft.record.status}
                    onChange={(e) =>
                      setDraft({
                        kind: 'report',
                        record: {
                          ...draft.record,
                          status: e.target.value as WorkflowStatus,
                        },
                      })
                    }
                    className={inputCls}
                  >
                    <option value="open">{isAr ? 'مفتوح' : 'Open'}</option>
                    <option value="pending_supervisor">
                      {isAr ? 'بانتظار الاعتماد' : 'Pending Approval'}
                    </option>
                    <option value="approved_by_supervisor">
                      {isAr ? 'معتمد' : 'Approved'}
                    </option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>
                    {isAr ? 'الموقع / المنطقة' : 'Area / Room'}
                  </label>
                  <input
                    type="text"
                    value={draft.record.area}
                    onChange={(e) =>
                      setDraft({
                        kind: 'report',
                        record: { ...draft.record, area: e.target.value },
                      })
                    }
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>
                    {isAr ? 'النطاق المكاني' : 'Location Zone'}
                  </label>
                  <input
                    type="text"
                    value={draft.record.locationZone || ''}
                    onChange={(e) =>
                      setDraft({
                        kind: 'report',
                        record: {
                          ...draft.record,
                          locationZone: e.target.value || undefined,
                        },
                      })
                    }
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>
                  {isAr ? 'التفاصيل والملاحظات الميدانية' : 'Details & Field Notes'}
                </label>
                <textarea
                  rows={4}
                  value={draft.record.notes}
                  onChange={(e) =>
                    setDraft({
                      kind: 'report',
                      record: { ...draft.record, notes: e.target.value },
                    })
                  }
                  className={inputCls}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>
                    {isAr ? 'ملاحظات المشرف' : 'Supervisor Notes'}
                  </label>
                  <textarea
                    rows={2}
                    value={draft.record.supervisorNotes || ''}
                    onChange={(e) =>
                      setDraft({
                        kind: 'report',
                        record: {
                          ...draft.record,
                          supervisorNotes: e.target.value,
                        },
                      })
                    }
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>
                    {isAr ? 'توجيه مدير السلامة' : 'Safety Manager Notes'}
                  </label>
                  <textarea
                    rows={2}
                    value={draft.record.managerNotes || ''}
                    onChange={(e) =>
                      setDraft({
                        kind: 'report',
                        record: {
                          ...draft.record,
                          managerNotes: e.target.value || undefined,
                        },
                      })
                    }
                    className={inputCls}
                  />
                </div>
              </div>
            </>
          )}

          {draft.kind === 'task' && (
            <>
              <div>
                <label className={labelCls}>
                  {isAr ? 'عنوان المهمة / التوجيه' : 'Task Title'}
                </label>
                <input
                  type="text"
                  required
                  value={draft.record.title}
                  onChange={(e) =>
                    setDraft({
                      kind: 'task',
                      record: { ...draft.record, title: e.target.value },
                    })
                  }
                  className={inputCls}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className={labelCls}>{isAr ? 'الطابق' : 'Floor'}</label>
                  <select
                    value={draft.record.floor}
                    onChange={(e) =>
                      setDraft({
                        kind: 'task',
                        record: { ...draft.record, floor: e.target.value },
                      })
                    }
                    className={inputCls}
                  >
                    {Array.from(new Set([draft.record.floor, ...floors])).map(
                      (fl) => (
                        <option key={fl} value={fl}>
                          {fl}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>
                    {isAr ? 'الأولوية' : 'Priority'}
                  </label>
                  <select
                    value={draft.record.priority}
                    onChange={(e) =>
                      setDraft({
                        kind: 'task',
                        record: {
                          ...draft.record,
                          priority: e.target.value as SeverityLevel,
                        },
                      })
                    }
                    className={inputCls}
                  >
                    <option value="low">{isAr ? 'منخفضة' : 'Low'}</option>
                    <option value="medium">{isAr ? 'متوسطة' : 'Medium'}</option>
                    <option value="high">{isAr ? 'عالية' : 'High'}</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>
                    {isAr ? 'الوردية' : 'Shift'}
                  </label>
                  <select
                    value={draft.record.shift || 'morning'}
                    onChange={(e) =>
                      setDraft({
                        kind: 'task',
                        record: {
                          ...draft.record,
                          shift: e.target.value as ShiftType,
                        },
                      })
                    }
                    className={inputCls}
                  >
                    <option value="morning">{isAr ? 'صباحي' : 'Morning'}</option>
                    <option value="evening">{isAr ? 'مسائي' : 'Evening'}</option>
                    <option value="night">{isAr ? 'ليلي' : 'Night'}</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>
                    {isAr ? 'الحالة' : 'Status'}
                  </label>
                  <select
                    value={draft.record.status}
                    onChange={(e) =>
                      setDraft({
                        kind: 'task',
                        record: {
                          ...draft.record,
                          status: e.target.value as WorkflowStatus,
                        },
                      })
                    }
                    className={inputCls}
                  >
                    <option value="open">{isAr ? 'مفتوحة' : 'Open'}</option>
                    <option value="pending_supervisor">
                      {isAr ? 'بانتظار الاعتماد' : 'Pending Review'}
                    </option>
                    <option value="approved_by_supervisor">
                      {isAr ? 'معتمدة ومنجزة' : 'Approved'}
                    </option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>
                    {isAr ? 'الموقع / النطاق' : 'Area'}
                  </label>
                  <input
                    type="text"
                    value={draft.record.area}
                    onChange={(e) =>
                      setDraft({
                        kind: 'task',
                        record: { ...draft.record, area: e.target.value },
                      })
                    }
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>
                    {isAr ? 'تاريخ الاستحقاق' : 'Due Date'}
                  </label>
                  <input
                    type="date"
                    value={draft.record.dueDate}
                    onChange={(e) =>
                      setDraft({
                        kind: 'task',
                        record: { ...draft.record, dueDate: e.target.value },
                      })
                    }
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>
                  {isAr ? 'التعليمات والتوجيهات' : 'Instructions'}
                </label>
                <textarea
                  rows={3}
                  value={draft.record.instructions}
                  onChange={(e) =>
                    setDraft({
                      kind: 'task',
                      record: { ...draft.record, instructions: e.target.value },
                    })
                  }
                  className={inputCls}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>
                    {isAr ? 'ملاحظات التنفيذ' : 'Completion Notes'}
                  </label>
                  <textarea
                    rows={2}
                    value={draft.record.completionNotes || ''}
                    onChange={(e) =>
                      setDraft({
                        kind: 'task',
                        record: {
                          ...draft.record,
                          completionNotes: e.target.value,
                        },
                      })
                    }
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>
                    {isAr ? 'ملاحظات المشرف / المدير' : 'Supervisor Notes'}
                  </label>
                  <textarea
                    rows={2}
                    value={draft.record.supervisorNotes || ''}
                    onChange={(e) =>
                      setDraft({
                        kind: 'task',
                        record: {
                          ...draft.record,
                          supervisorNotes: e.target.value,
                        },
                      })
                    }
                    className={inputCls}
                  />
                </div>
              </div>
            </>
          )}

          {draft.kind === 'medical_case' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={labelCls}>
                    {isAr ? 'اسم المصاب / المريض' : 'Patient Name'}
                  </label>
                  <input
                    type="text"
                    required
                    value={draft.record.patientName}
                    onChange={(e) =>
                      setDraft({
                        kind: 'medical_case',
                        record: { ...draft.record, patientName: e.target.value },
                      })
                    }
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>{isAr ? 'التاريخ' : 'Date'}</label>
                  <input
                    type="date"
                    value={draft.record.date}
                    onChange={(e) =>
                      setDraft({
                        kind: 'medical_case',
                        record: { ...draft.record, date: e.target.value },
                      })
                    }
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>{isAr ? 'الوقت' : 'Time'}</label>
                  <input
                    type="time"
                    value={draft.record.time}
                    onChange={(e) =>
                      setDraft({
                        kind: 'medical_case',
                        record: { ...draft.record, time: e.target.value },
                      })
                    }
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>{isAr ? 'العمر' : 'Age'}</label>
                  <input
                    type="text"
                    value={draft.record.patientAge || ''}
                    onChange={(e) =>
                      setDraft({
                        kind: 'medical_case',
                        record: {
                          ...draft.record,
                          patientAge: e.target.value || undefined,
                        },
                      })
                    }
                    placeholder="مثال: 7 سنوات أو 45 سنة"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>{isAr ? 'الجنسية' : 'Nationality'}</label>
                  <input
                    type="text"
                    value={draft.record.patientNationality || ''}
                    onChange={(e) =>
                      setDraft({
                        kind: 'medical_case',
                        record: {
                          ...draft.record,
                          patientNationality: e.target.value || undefined,
                        },
                      })
                    }
                    placeholder="مثال: سعودي"
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={labelCls}>
                    {isAr ? 'صفة المصاب' : 'Patient Type'}
                  </label>
                  <select
                    value={draft.record.patientType}
                    onChange={(e) =>
                      setDraft({
                        kind: 'medical_case',
                        record: {
                          ...draft.record,
                          patientType: e.target.value as MedicalPatientType,
                        },
                      })
                    }
                    className={inputCls}
                  >
                    <option value="guest">{isAr ? 'نزيل / معتمر' : 'Guest'}</option>
                    <option value="staff">{isAr ? 'موظف' : 'Staff'}</option>
                    <option value="visitor">{isAr ? 'زائر' : 'Visitor'}</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>
                    {isAr ? 'نوع الحالة الطبية' : 'Medical Case Type'}
                  </label>
                  <select
                    value={draft.record.medicalCaseType || 'general_fatigue'}
                    onChange={(e) =>
                      setDraft({
                        kind: 'medical_case',
                        record: {
                          ...draft.record,
                          medicalCaseType: e.target.value as MedicalCaseTypeKey,
                        },
                      })
                    }
                    className={inputCls}
                  >
                    <option value="fainting_dizziness">حالة إغماء / دوخة</option>
                    <option value="blood_sugar">هبوط أو ارتفاع مستوى السكر</option>
                    <option value="blood_pressure">ارتفاع أو انخفاض ضغط الدم</option>
                    <option value="shortness_of_breath">ضيق في التنفس / أزمة ربو</option>
                    <option value="chest_pain">ألم في الصدر / اشتباه حالة قلبية</option>
                    <option value="injury_wound">جرح سطحي أو عميق / نزيف</option>
                    <option value="fall_fracture">سقوط / اشتباه كسر أو التواء</option>
                    <option value="burn">حرق بسيط / إجهاد حراري</option>
                    <option value="general_fatigue">وعكة صحية عامة / طلب مساعدة طبية</option>
                    <option value="other">حالة طارئة أخرى</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>
                    {isAr ? 'درجة الخطورة' : 'Severity'}
                  </label>
                  <select
                    value={draft.record.caseClassification}
                    onChange={(e) =>
                      setDraft({
                        kind: 'medical_case',
                        record: {
                          ...draft.record,
                          caseClassification: e.target.value as SeverityLevel,
                        },
                      })
                    }
                    className={inputCls}
                  >
                    <option value="low">{isAr ? 'بسيطة' : 'Low'}</option>
                    <option value="medium">{isAr ? 'متوسطة' : 'Medium'}</option>
                    <option value="high">{isAr ? 'طارئة / حرجة' : 'High'}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={labelCls}>{isAr ? 'الطابق' : 'Floor'}</label>
                  <select
                    value={draft.record.floor}
                    onChange={(e) =>
                      setDraft({
                        kind: 'medical_case',
                        record: { ...draft.record, floor: e.target.value },
                      })
                    }
                    className={inputCls}
                  >
                    {Array.from(new Set([draft.record.floor, ...floors])).map(
                      (fl) => (
                        <option key={fl} value={fl}>
                          {fl}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div>
                  <label className={labelCls}>
                    {isAr ? 'رقم الغرفة / الموقع' : 'Room / Location'}
                  </label>
                  <input
                    type="text"
                    value={draft.record.roomOrLocation}
                    onChange={(e) =>
                      setDraft({
                        kind: 'medical_case',
                        record: {
                          ...draft.record,
                          roomOrLocation: e.target.value,
                        },
                      })
                    }
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>
                    {isAr ? 'الإجراء المتخذ' : 'Action Taken'}
                  </label>
                  <select
                    value={draft.record.actionTaken}
                    onChange={(e) =>
                      setDraft({
                        kind: 'medical_case',
                        record: {
                          ...draft.record,
                          actionTaken: e.target.value as MedicalActionType,
                        },
                      })
                    }
                    className={inputCls}
                  >
                    <option value="first_aid">
                      {isAr ? 'إسعاف أولي بالموقع' : 'On-site First Aid'}
                    </option>
                    <option value="transfer">
                      {isAr ? 'نقل للمستشفى' : 'Hospital Transfer'}
                    </option>
                    <option value="medical_service">
                      {isAr ? 'استدعاء طبيب / خدمة طبية' : 'Medical Service'}
                    </option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>
                    {isAr ? 'المستشفى المحول إليه' : 'Hospital Destination'}
                  </label>
                  <select
                    value={draft.record.transferDestination || 'none'}
                    onChange={(e) =>
                      setDraft({
                        kind: 'medical_case',
                        record: {
                          ...draft.record,
                          transferDestination: e.target.value as MedicalHospitalKey,
                        },
                      })
                    }
                    className={inputCls}
                  >
                    <option value="none">{isAr ? 'لا يوجد' : 'None'}</option>
                    <option value="hospital_ajyad">
                      {isAr ? 'مستشفى أجياد للطوارئ' : 'Ajyad Emergency Hospital'}
                    </option>
                    <option value="hospital_jiwar">
                      {isAr ? 'مركز جوار الطبي' : 'Jiwar Medical Center'}
                    </option>
                    <option value="hospital_king_faisal">
                      {isAr ? 'مستشفى الملك فيصل' : 'King Faisal Hospital'}
                    </option>
                    <option value="hospital_al_noor">
                      {isAr ? 'مستشفى النور التخصصي' : 'Al-Noor Specialist Hospital'}
                    </option>
                    <option value="hospital_al_bait">
                      {isAr ? 'مستشفى البيت الطبي' : 'Al Bait Medical Hospital'}
                    </option>
                    <option value="hospital_other">
                      {isAr ? 'مستشفى آخر' : 'Other Hospital'}
                    </option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>
                    {isAr ? 'اسم المدير المناوب' : 'Duty Manager Name'}
                  </label>
                  <input
                    type="text"
                    value={draft.record.dutyManagerName || ''}
                    onChange={(e) =>
                      setDraft({
                        kind: 'medical_case',
                        record: {
                          ...draft.record,
                          dutyManagerName: e.target.value,
                        },
                      })
                    }
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.record.redCrescentNotified}
                    onChange={(e) =>
                      setDraft({
                        kind: 'medical_case',
                        record: {
                          ...draft.record,
                          redCrescentNotified: e.target.checked,
                        },
                      })
                    }
                    className="rounded border-slate-300 text-[#3B443B]"
                  />
                  <span>
                    {isAr ? 'تم إبلاغ الهلال الأحمر (997)' : 'Red Crescent 997 Notified'}
                  </span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(draft.record.dutyManagerConfirmed)}
                    onChange={(e) =>
                      setDraft({
                        kind: 'medical_case',
                        record: {
                          ...draft.record,
                          dutyManagerConfirmed: e.target.checked,
                        },
                      })
                    }
                    className="rounded border-slate-300 text-[#3B443B]"
                  />
                  <span>
                    {isAr
                      ? 'تم تأكيد واعتماد المدير المناوب'
                      : 'Duty Manager Confirmed'}
                  </span>
                </label>
              </div>

              <div>
                <label className={labelCls}>
                  {isAr ? 'تفاصيل الحالة والإجراءات' : 'Case Details'}
                </label>
                <textarea
                  rows={3}
                  value={draft.record.details}
                  onChange={(e) =>
                    setDraft({
                      kind: 'medical_case',
                      record: { ...draft.record, details: e.target.value },
                    })
                  }
                  className={inputCls}
                />
              </div>
            </>
          )}

          {draft.kind === 'shift_handover' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className={labelCls}>{isAr ? 'التاريخ' : 'Date'}</label>
                  <input
                    type="date"
                    value={draft.record.date}
                    onChange={(e) =>
                      setDraft({
                        kind: 'shift_handover',
                        record: { ...draft.record, date: e.target.value },
                      })
                    }
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>{isAr ? 'الوقت' : 'Time'}</label>
                  <input
                    type="time"
                    value={draft.record.time}
                    onChange={(e) =>
                      setDraft({
                        kind: 'shift_handover',
                        record: { ...draft.record, time: e.target.value },
                      })
                    }
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>{isAr ? 'الوردية' : 'Shift'}</label>
                  <select
                    value={draft.record.shift}
                    onChange={(e) =>
                      setDraft({
                        kind: 'shift_handover',
                        record: {
                          ...draft.record,
                          shift: e.target.value as ShiftType,
                        },
                      })
                    }
                    className={inputCls}
                  >
                    <option value="morning">{isAr ? 'صباحي' : 'Morning'}</option>
                    <option value="evening">{isAr ? 'مسائي' : 'Evening'}</option>
                    <option value="night">{isAr ? 'ليلي' : 'Night'}</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>{isAr ? 'الحالة' : 'Status'}</label>
                  <select
                    value={draft.record.status}
                    onChange={(e) =>
                      setDraft({
                        kind: 'shift_handover',
                        record: {
                          ...draft.record,
                          status: e.target.value as ShiftHandoverStatus,
                        },
                      })
                    }
                    className={inputCls}
                  >
                    <option value="pending_receiver">
                      {isAr ? 'بانتظار المستلم' : 'Pending Receiver'}
                    </option>
                    <option value="confirmed">
                      {isAr ? 'مؤكد ومعتمد' : 'Confirmed'}
                    </option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>
                    {isAr ? 'حالة جوال القسم' : 'Department Mobile Status'}
                  </label>
                  <select
                    value={draft.record.departmentMobileStatus}
                    onChange={(e) =>
                      setDraft({
                        kind: 'shift_handover',
                        record: {
                          ...draft.record,
                          departmentMobileStatus: e.target
                            .value as EquipmentCustodyStatus,
                        },
                      })
                    }
                    className={inputCls}
                  >
                    <option value="operational">{isAr ? 'سليم' : 'Operational'}</option>
                    <option value="issue">{isAr ? 'ملاحظة / عطل' : 'Issue'}</option>
                    <option value="missing">{isAr ? 'مفقود' : 'Missing'}</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>
                    {isAr ? 'حالة جهاز اللاسلكي' : 'Radio Device Status'}
                  </label>
                  <select
                    value={draft.record.radioDeviceStatus}
                    onChange={(e) =>
                      setDraft({
                        kind: 'shift_handover',
                        record: {
                          ...draft.record,
                          radioDeviceStatus: e.target
                            .value as EquipmentCustodyStatus,
                        },
                      })
                    }
                    className={inputCls}
                  >
                    <option value="operational">{isAr ? 'سليم' : 'Operational'}</option>
                    <option value="issue">{isAr ? 'ملاحظة / عطل' : 'Issue'}</option>
                    <option value="missing">{isAr ? 'مفقود' : 'Missing'}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={labelCls}>
                    {isAr ? 'عدد الحالات الطبية' : 'Medical Cases Count'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={draft.record.medicalCasesCount}
                    onChange={(e) =>
                      setDraft({
                        kind: 'shift_handover',
                        record: {
                          ...draft.record,
                          medicalCasesCount: Math.max(0, Number(e.target.value) || 0),
                        },
                      })
                    }
                    className={inputCls}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelCls}>
                    {isAr ? 'ملخص الحالات الطبية' : 'Medical Cases Summary'}
                  </label>
                  <input
                    type="text"
                    value={draft.record.medicalCasesSummary}
                    onChange={(e) =>
                      setDraft({
                        kind: 'shift_handover',
                        record: {
                          ...draft.record,
                          medicalCasesSummary: e.target.value,
                        },
                      })
                    }
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>
                  {isAr ? 'الأحداث التي تمت مباشرتها' : 'Handled Events'}
                </label>
                <textarea
                  rows={2}
                  value={draft.record.handledEvents}
                  onChange={(e) =>
                    setDraft({
                      kind: 'shift_handover',
                      record: { ...draft.record, handledEvents: e.target.value },
                    })
                  }
                  className={inputCls}
                />
              </div>

              <div>
                <label className={labelCls}>
                  {isAr ? 'ملاحظات عامة' : 'General Notes'}
                </label>
                <textarea
                  rows={2}
                  value={draft.record.generalNotes}
                  onChange={(e) =>
                    setDraft({
                      kind: 'shift_handover',
                      record: { ...draft.record, generalNotes: e.target.value },
                    })
                  }
                  className={inputCls}
                />
              </div>
            </>
          )}

          {draft.kind === 'shift_attendance' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>{isAr ? 'التاريخ' : 'Date'}</label>
                  <input
                    type="date"
                    value={draft.record.date}
                    onChange={(e) =>
                      setDraft({
                        kind: 'shift_attendance',
                        record: { ...draft.record, date: e.target.value },
                      })
                    }
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>{isAr ? 'الوردية' : 'Shift'}</label>
                  <select
                    value={draft.record.shift}
                    onChange={(e) =>
                      setDraft({
                        kind: 'shift_attendance',
                        record: {
                          ...draft.record,
                          shift: e.target.value as ShiftType,
                        },
                      })
                    }
                    className={inputCls}
                  >
                    <option value="morning">{isAr ? 'صباحي' : 'Morning'}</option>
                    <option value="evening">{isAr ? 'مسائي' : 'Evening'}</option>
                    <option value="night">{isAr ? 'ليلي' : 'Night'}</option>
                  </select>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-bold text-slate-700">
                  {isAr ? 'حالات الموظفين في الكشف' : 'Employee Attendance Entries'}
                </div>
                <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {draft.record.entries.map((entry, idx) => (
                    <div
                      key={`${entry.userId}-${idx}`}
                      className="p-2.5 flex flex-wrap items-center justify-between gap-2 bg-white"
                    >
                      <span className="text-xs font-bold text-slate-800">
                        {entry.userName}
                      </span>
                      <select
                        value={resolveCanonicalAttendanceStatus(entry)}
                        onChange={(e) => {
                          const nextStatus = e.target.value as AttendanceStatus;
                          const nextEntries = draft.record.entries.map((it, i) =>
                            i === idx
                              ? {
                                  ...it,
                                  status: nextStatus,
                                  verificationMethod:
                                    nextStatus === 'auto_present'
                                      ? ('auto_login' as const)
                                      : ('manual' as const),
                                }
                              : it
                          );
                          setDraft({
                            kind: 'shift_attendance',
                            record: {
                              ...draft.record,
                              entries: nextEntries,
                              summary: computeAttendanceSummary(nextEntries),
                            },
                          });
                        }}
                        className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-800"
                      >
                        <option value="auto_present">
                          {isAr ? 'حاضر آلي (Auto Present)' : 'Auto Present'}
                        </option>
                        <option value="manual_present">
                          {isAr ? 'حاضر يدوي (Manual Present)' : 'Manual Present'}
                        </option>
                        <option value="absent">
                          {isAr ? 'غائب (Absent)' : 'Absent'}
                        </option>
                        <option value="day_off">
                          {isAr ? 'راحة أسبوعية (Weekly Off)' : 'Weekly Off'}
                        </option>
                        <option value="official_leave">
                          {isAr ? 'إجازة رسمية (Official Leave)' : 'Official Leave'}
                        </option>
                        <option value="sick_leave">
                          {isAr ? 'إجازة مرضية (Sick Leave)' : 'Sick Leave'}
                        </option>
                      </select>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <label className={labelCls}>
                  {isAr ? 'ملاحظات الوردية' : 'Shift Notes'}
                </label>
                <textarea
                  rows={2}
                  value={draft.record.notes || ''}
                  onChange={(e) =>
                    setDraft({
                      kind: 'shift_attendance',
                      record: {
                        ...draft.record,
                        notes: e.target.value || undefined,
                      },
                    })
                  }
                  className={inputCls}
                />
              </div>
            </>
          )}

          {draft.kind === 'daily_report' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={labelCls}>{isAr ? 'التاريخ' : 'Date'}</label>
                  <input
                    type="date"
                    value={draft.record.date}
                    onChange={(e) =>
                      setDraft({
                        kind: 'daily_report',
                        record: { ...draft.record, date: e.target.value },
                      })
                    }
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>{isAr ? 'الوردية' : 'Shift'}</label>
                  <select
                    value={draft.record.shift}
                    onChange={(e) =>
                      setDraft({
                        kind: 'daily_report',
                        record: {
                          ...draft.record,
                          shift: e.target.value as ShiftType,
                        },
                      })
                    }
                    className={inputCls}
                  >
                    <option value="morning">{isAr ? 'صباحي' : 'Morning'}</option>
                    <option value="evening">{isAr ? 'مسائي' : 'Evening'}</option>
                    <option value="night">{isAr ? 'ليلي' : 'Night'}</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>{isAr ? 'الحالة' : 'Status'}</label>
                  <select
                    value={draft.record.status}
                    onChange={(e) =>
                      setDraft({
                        kind: 'daily_report',
                        record: {
                          ...draft.record,
                          status: e.target.value as WorkflowStatus,
                        },
                      })
                    }
                    className={inputCls}
                  >
                    <option value="pending_supervisor">
                      {isAr ? 'بانتظار الاعتماد' : 'Pending Approval'}
                    </option>
                    <option value="approved_by_supervisor">
                      {isAr ? 'معتمد' : 'Approved'}
                    </option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {DAILY_REPORT_SECTION_KEYS.map(({ key, labelAr, labelEn }) => {
                  const sec = draft.record.sections?.[key] || {
                    status: 'compliant' as const,
                    notes: '',
                  };
                  return (
                    <div
                      key={key}
                      className="rounded-xl border border-slate-200 p-2.5 space-y-1.5 bg-slate-50/60"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-slate-800">
                          {isAr ? labelAr : labelEn}
                        </span>
                        <select
                          value={sec.status}
                          onChange={(e) =>
                            setDraft({
                              kind: 'daily_report',
                              record: {
                                ...draft.record,
                                sections: {
                                  ...draft.record.sections,
                                  [key]: {
                                    ...sec,
                                    status: e.target.value as
                                      | 'compliant'
                                      | 'non_compliant',
                                  },
                                },
                              },
                            })
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-bold"
                        >
                          <option value="compliant">
                            {isAr ? 'مطابق' : 'Compliant'}
                          </option>
                          <option value="non_compliant">
                            {isAr ? 'ملاحظة' : 'Non-Compliant'}
                          </option>
                        </select>
                      </div>
                      <input
                        type="text"
                        placeholder={isAr ? 'ملاحظة القسم...' : 'Section note...'}
                        value={sec.notes || ''}
                        onChange={(e) =>
                          setDraft({
                            kind: 'daily_report',
                            record: {
                              ...draft.record,
                              sections: {
                                ...draft.record.sections,
                                [key]: { ...sec, notes: e.target.value },
                              },
                            },
                          })
                        }
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px]"
                      />
                    </div>
                  );
                })}
              </div>

              <div>
                <label className={labelCls}>
                  {isAr ? 'الملخص والملاحظات العامة' : 'General Notes'}
                </label>
                <textarea
                  rows={3}
                  value={draft.record.generalNotes}
                  onChange={(e) =>
                    setDraft({
                      kind: 'daily_report',
                      record: { ...draft.record, generalNotes: e.target.value },
                    })
                  }
                  className={inputCls}
                />
              </div>

              <div>
                <label className={labelCls}>
                  {isAr ? 'توجيهات مدير السلامة' : 'Safety Manager Notes'}
                </label>
                <textarea
                  rows={2}
                  value={draft.record.managerNotes || ''}
                  onChange={(e) =>
                    setDraft({
                      kind: 'daily_report',
                      record: {
                        ...draft.record,
                        managerNotes: e.target.value || undefined,
                      },
                    })
                  }
                  className={inputCls}
                />
              </div>
            </>
          )}

          {errorMsg && (
            <div className="rounded-xl bg-rose-50 border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-800 flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {isAr
              ? 'سيتم تحديث المستند مباشرة في Cloud Firestore'
              : 'Updates Cloud Firestore directly'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={onCancel}
              className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 text-xs font-bold transition disabled:opacity-50"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={isBusy}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#3B443B] hover:bg-[#2E362E] text-white text-xs font-bold shadow-sm border border-[#4ADE80]/40 transition disabled:opacity-60 cursor-pointer"
            >
              {isBusy ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#4ADE80]" />
              ) : (
                <Save className="w-4 h-4 text-[#4ADE80]" />
              )}
              <span>
                {isBusy
                  ? isAr
                    ? 'جاري الحفظ...'
                    : 'Saving...'
                  : isAr
                    ? 'حفظ التعديلات'
                    : 'Save Changes'}
              </span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
