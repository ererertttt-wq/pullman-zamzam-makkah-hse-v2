import { AlertCircle, Check } from 'lucide-react';
import { StructuredNotesKeyValueCard } from './DailyOperationalDigestCards';
import { getDeliveryChannelLabel } from './DeliveryChannelField';
import {
  getSeverityLabel,
  getStatusLabel,
  localizeAreaLabel,
  localizeZoneLabel,
} from '../i18n';
import type {
  HseReport,
  MedicalCase,
  ShiftAttendanceRecord,
  ShiftHandoverRecord,
} from '../types';
import {
  computeAttendanceSummary,
  getCanonicalStatusLabel,
  getEntryReasonText,
  isOnDutyAttendanceEntry,
} from '../utils/attendanceHelpers';
import { formatActiveWorkHandoverSummaryLine } from '../utils/activeWorksConfig';
import {
  formatMakkahDateAndTimeWithShift,
  formatMakkahDateTimeWithShift,
  formatMakkahTimestamp,
  resolveUnifiedDisplayShiftHours,
} from '../utils/makkahTime';
import { sanitizeImageDataUrl } from '../utils/security';
import { isDirectSupervisorApprovedRoutineReport } from '../utils/supervisorReview';
import {
  getActionStatusLabel,
  resolveReportCardMetadata,
} from '../utils/unifiedWorkflow';
import {
  cleanMessageBody,
  getDutyManagerConfirmationLabel,
  getEquipmentCustodyLabel,
  getExportShiftHours,
  getHospitalLabel,
  getMedicalActionLabel,
  getMedicalCaseTypeLabel,
  getMedicalHealthStatusLabel,
  getMedicalReportingSourceLabel,
  getPatientGenderLabel,
  getPatientTypeLabel,
  getPriorityLabelOfficial,
  resolveDynamicShiftSummaryNotes,
  translateSystemKey,
} from '../utils/whatsappTemplates';
import { PullmanBrandMark } from './PullmanBrand';

const CARD_BIDI_CONTROL_RE = /[\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const CARD_LTR_TOKEN_RE =
  /(\(\s*\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}\s*\)|\d{4}-\d{2}-\d{2}(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?|\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}|\d{1,2}:\d{2})/g;

function renderBidiSafeText(raw?: string) {
  const clean = (raw || '').replace(CARD_BIDI_CONTROL_RE, '');
  if (!clean) return '—';
  const parts = clean.split(CARD_LTR_TOKEN_RE);
  if (parts.length === 1) return clean;
  return parts.map((part, idx) => {
    if (!part) return null;
    if (idx % 2 === 1) {
      return (
        <span
          key={idx}
          dir="ltr"
          className="inline-block [unicode-bidi:isolate] font-mono-tabular"
        >
          {part}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export type OfficialCardTone = 'ok' | 'warn' | 'danger' | 'info' | 'neutral';

export interface OfficialCardGridItem {
  labelAr: string;
  labelEn: string;
  value: string;
}

export interface OfficialCardStatusBox {
  labelAr: string;
  labelEn: string;
  value: string;
  tone: OfficialCardTone;
}

export interface OfficialCardSummaryRow {
  labelAr: string;
  labelEn?: string;
  value: string;
}

export interface OfficialCardSignature {
  roleAr: string;
  roleEn: string;
  signerName: string;
  signatureImage?: string;
  timestamp: string;
  textOnly?: boolean;
  subtitle?: string;
}

export interface OfficialPullmanCardData {
  moduleTitleAr: string;
  moduleTitleEn: string;
  refId: string;
  statusPillText: string;
  statusTone: 'ok' | 'warn' | 'danger' | 'info';
  detailsTitleAr: string;
  detailsTitleEn: string;
  detailsGrid: OfficialCardGridItem[];
  statusSectionTitleAr: string;
  statusSectionTitleEn: string;
  statusBoxes: OfficialCardStatusBox[];
  summaryTitleAr: string;
  summaryTitleEn: string;
  summaryRows: OfficialCardSummaryRow[];
  attachedPhoto?: string;
  signaturesTitleAr?: string;
  signaturesTitleEn?: string;
  signatures: OfficialCardSignature[];
}

export function buildMedicalCaseOfficialCard(
  mc: MedicalCase
): OfficialPullmanCardData {
  const specificCaseTypeAr = getMedicalCaseTypeLabel(
    mc.medicalCaseType,
    mc.medicalCaseTypeOther,
    'ar',
    mc.medicalCaseLabel
  );
  const caseTypeAr = mc.medicalCaseCategory?.trim()
    ? `${mc.medicalCaseCategory.trim()} — ${specificCaseTypeAr}`
    : specificCaseTypeAr;
  const caseTypeEn = getMedicalCaseTypeLabel(
    mc.medicalCaseType,
    mc.medicalCaseTypeOther,
    'en',
    mc.medicalCaseLabel
  );
  const patientTypeAr = getPatientTypeLabel(mc.patientType, 'ar');
  const actionAr = getMedicalActionLabel(mc.actionTaken, 'ar');
  const actionEn = getMedicalActionLabel(mc.actionTaken, 'en');
  const sevAr = getPriorityLabelOfficial(mc.caseClassification, 'ar');
  const sevEn = getPriorityLabelOfficial(mc.caseClassification, 'en');
  const reportingSourceAr = getMedicalReportingSourceLabel(
    mc.reportingSource,
    mc.reportingDepartment,
    mc.reportingSourceOther
  );
  const healthStatusAr = getMedicalHealthStatusLabel(mc.healthStatusAssessment);
  const hospitalAr =
    mc.actionTaken === 'transfer'
      ? getHospitalLabel(mc.transferDestination, mc.otherHospitalName, 'ar')
      : 'معالجة بالموقع (لا يوجد نقل)';
  const dmConfirmAr = getDutyManagerConfirmationLabel(
    Boolean(mc.dutyManagerConfirmed),
    'ar'
  );

  const allSubs = [
    ...(mc.subActions || []),
    ...(mc.otherSubActionNote?.trim() ? [mc.otherSubActionNote.trim()] : []),
  ];

  const summaryRows: OfficialCardSummaryRow[] = [
    {
      labelAr: 'نوع الحالة الإسعافية',
      labelEn: `Case Type (${caseTypeEn})`,
      value: caseTypeAr,
    },
    ...(mc.injuryBodySite?.trim()
      ? [
          {
            labelAr: 'موضع / مكان الإصابة في الجسم',
            labelEn: 'Injury Body Site',
            value: mc.injuryBodySite.trim(),
          },
        ]
      : []),
    {
      labelAr: 'تقييم الحالة الصحية',
      labelEn: 'Health Status',
      value: healthStatusAr,
    },
    {
      labelAr: 'الإجراء المتخذ وجهة النقل',
      labelEn: 'Action Taken & Destination',
      value: `${actionAr} — ${hospitalAr}`,
    },
  ];

  if (allSubs.length > 0) {
    summaryRows.push({
      labelAr: 'الخدمات والإجراءات الإسعافية المنفذة',
      labelEn: 'Procedures Provided',
      value: allSubs.join(' • '),
    });
  }

  summaryRows.push({
    labelAr: 'الملاحظات الميدانية',
    labelEn: 'Field Observations',
    value: cleanMessageBody(mc.details) || 'تمت مباشرة الحالة وتقديم الرعاية اللازمة وفق الإجراء المعتمد.',
  });

  return {
    moduleTitleAr: 'حالة إسعافية / إسعافات أولية',
    moduleTitleEn: 'MEDICAL & FIRST AID CASE REPORT',
    refId: mc.id,
    statusPillText: mc.dutyManagerConfirmed
      ? 'مؤكد ومعتمد | CONFIRMED & APPROVED'
      : 'بانتظار تأكيد المدير المناوب | PENDING CONFIRMATION',
    statusTone: mc.dutyManagerConfirmed
      ? 'ok'
      : mc.caseClassification === 'high'
        ? 'danger'
        : 'warn',
    detailsTitleAr: 'بيانات الحالة والموقع',
    detailsTitleEn: 'Patient & Location Details',
    detailsGrid: [
      {
        labelAr: 'مسار البلاغ',
        labelEn: 'Report Track',
        value: 'حالة إسعافية / إسعافات أولية',
      },
      {
        labelAr: 'اسم الحالة والصفة',
        labelEn: 'Name & Role',
        value: `${mc.patientName} (${patientTypeAr})`,
      },
      {
        labelAr: 'الجنس',
        labelEn: 'Gender',
        value: getPatientGenderLabel(mc.patientGender, 'ar'),
      },
      {
        labelAr: 'العمر',
        labelEn: 'Age',
        value: mc.patientAge?.trim() || 'غير محدد',
      },
      {
        labelAr: 'الجنسية',
        labelEn: 'Nationality',
        value: mc.patientNationality?.trim() || 'غير محدد',
      },
      {
        labelAr: 'موضع / مكان الإصابة في الجسم',
        labelEn: 'Injury Body Site',
        value: mc.injuryBodySite?.trim() || 'غير محدد',
      },
      {
        labelAr: 'جهة تلقي البلاغ',
        labelEn: 'Received Via',
        value: reportingSourceAr,
      },
      {
        labelAr: 'التاريخ والوقت',
        labelEn: 'Date & Time',
        value: formatMakkahDateAndTimeWithShift(mc.date, mc.time, mc.createdAt, 'ar'),
      },
      {
        labelAr: 'الطابق والغرفة / الموقع',
        labelEn: 'Floor & Room',
        value: `الطابق ${mc.floor}${mc.roomOrLocation ? ` — ${mc.roomOrLocation}` : ''}`,
      },
      {
        labelAr: 'مُعد البلاغ (الاسم والرقم)',
        labelEn: 'Reporting Officer & ID',
        value: `${mc.employeeSignedByName || mc.createdByName || 'فريق السلامة'}${
          mc.employeeSignedById || mc.createdByLoginId
            ? ` (#${mc.employeeSignedById || mc.createdByLoginId})`
            : ''
        }`,
      },
      {
        labelAr: 'المدير المناوب',
        labelEn: 'Duty Manager',
        value: mc.dutyManagerName || 'غير محدد',
      },
    ],
    statusSectionTitleAr: 'حالة التصنيف والاستجابة الطبية',
    statusSectionTitleEn: 'Severity & Response Status',
    statusBoxes: [
      {
        labelAr: 'التصنيف',
        labelEn: `Classification (${sevEn})`,
        value: sevAr,
        tone:
          mc.caseClassification === 'high'
            ? 'danger'
            : mc.caseClassification === 'medium'
              ? 'warn'
              : 'ok',
      },
      {
        labelAr: 'الهلال الأحمر 997',
        labelEn: 'Red Crescent 997',
        value: mc.redCrescentNotified ? 'تم الإشعار (997)' : 'لم يُطلب',
        tone: 'ok',
      },
      {
        labelAr: 'الإجراء المتخذ',
        labelEn: `Action (${actionEn})`,
        value: actionAr,
        tone: 'ok',
      },
      {
        labelAr: 'تأكيد المدير المناوب',
        labelEn: 'Duty Manager Confirmation',
        value: dmConfirmAr,
        tone: mc.dutyManagerConfirmed ? 'ok' : 'warn',
      },
    ],
    summaryTitleAr: 'ملخص الحالة والإجراءات المنفذة',
    summaryTitleEn: 'Case & Medical Response Summary',
    summaryRows,
    signatures: (() => {
      const legacyEmpSig = sanitizeImageDataUrl(mc.employeeSignature) || undefined;
      const legacySupSig = sanitizeImageDataUrl(mc.supervisorSignature) || undefined;
      const empId = mc.employeeSignedById || mc.createdByLoginId;
      const empNameDisplay = `${mc.employeeSignedByName || mc.createdByName || 'موظف السلامة'}${
        empId ? ` (#${empId})` : ''
      }`;
      const list: OfficialCardSignature[] = [
        {
          roleAr: legacyEmpSig
            ? 'الموظف (مُعد الحالة)'
            : 'الموظف مُعد الحالة (توثيق تلقائي)',
          roleEn: legacyEmpSig
            ? 'Safety Officer'
            : 'Safety Officer (Auto-Recorded)',
          signerName: empNameDisplay,
          signatureImage: legacyEmpSig,
          textOnly: !legacyEmpSig,
          subtitle: legacyEmpSig ? undefined : 'تم التوثيق تلقائياً من حساب النظام',
          timestamp: mc.employeeSignedAt
            ? formatMakkahTimestamp(mc.employeeSignedAt)
            : formatMakkahDateAndTimeWithShift(mc.date, mc.time, mc.createdAt, 'ar'),
        },
      ];

      if (mc.supervisorSignedByName || legacySupSig) {
        list.push({
          roleAr: legacySupSig
            ? 'مشرف السلامة'
            : 'مشرف السلامة (توثيق تلقائي)',
          roleEn: legacySupSig
            ? 'Safety Supervisor'
            : 'Safety Supervisor (Auto-Recorded)',
          signerName: `${mc.supervisorSignedByName || 'مشرف السلامة'}${
            mc.supervisorSignedById ? ` (#${mc.supervisorSignedById})` : ''
          }`,
          signatureImage: legacySupSig,
          textOnly: !legacySupSig,
          subtitle: legacySupSig ? undefined : 'تم التوثيق تلقائياً من حساب النظام',
          timestamp: mc.supervisorSignedAt
            ? formatMakkahTimestamp(mc.supervisorSignedAt)
            : formatMakkahDateAndTimeWithShift(mc.date, mc.time, mc.createdAt, 'ar'),
        });
      }

      list.push({
        roleAr: 'التوقيع الإلكتروني للمدير المناوب (للاستلام والإغلاق)',
        roleEn: 'Duty Manager Receipt & Closure E-Signature',
        signerName:
          mc.dutyManagerName ||
          (mc.dutyManagerConfirmed ? 'المدير المناوب' : ''),
        signatureImage: sanitizeImageDataUrl(mc.dutyManagerSignature) || undefined,
        timestamp: mc.dutyManagerApprovedAt
          ? formatMakkahTimestamp(mc.dutyManagerApprovedAt)
          : mc.dutyManagerConfirmed
            ? formatMakkahDateAndTimeWithShift(mc.date, mc.time, mc.createdAt, 'ar')
            : 'بانتظار توقيع الاستلام',
      });

      return list;
    })(),
  };
}

export function buildFieldReportOfficialCard(
  report: HseReport
): OfficialPullmanCardData {
  const isInspection = report.category === 'inspection';
  const resolved = resolveReportCardMetadata(report);
  const sevAr = getSeverityLabel('ar', report.severity);
  const sevEn = getSeverityLabel('en', report.severity);
  const statusAr = getStatusLabel('ar', report.status);
  const statusEn = getStatusLabel('en', report.status);
  const isSharedPodiumFireAlarmCard =
    (report.notes || '').includes('نطاق موقع الإنذار:') ||
    (report.notes || '').includes('مناطق مشتركة أو خارج نطاق الفندق');
  const actionAr = isSharedPodiumFireAlarmCard
    ? report.actionStatus === 'resolved'
      ? 'مغلق'
      : report.actionStatus === 'in_progress'
        ? 'قيد المتابعة'
        : report.actionStatus
          ? getActionStatusLabel(report.actionStatus, 'ar')
          : statusAr
    : report.actionStatus
      ? getActionStatusLabel(report.actionStatus, 'ar')
      : statusAr;
  const executorAr = resolved.responsibleDeptAr;
  const receiverAr = resolved.receivedViaAr;
  const trackAr = isSharedPodiumFireAlarmCard
    ? resolved.reportTrackDisplayAr.replace(/\s*\(FACP\)\s*/gi, '').trim()
    : resolved.reportTrackDisplayAr;
  const makkahCreatedDisplay = formatMakkahDateTimeWithShift(
    report.createdAt,
    'ar'
  );

  const isRoutineDirectApproved = isDirectSupervisorApprovedRoutineReport(report);
  const isManagerFinalApproved =
    !isRoutineDirectApproved &&
    (Boolean(report.managerApprovedAt) || report.status === 'approved');
  const isSupervisorConfirmed =
    (report.status === 'approved_by_supervisor' ||
      report.status === 'pending_manager') &&
    !isManagerFinalApproved &&
    !isRoutineDirectApproved;

  const isSharedPodiumFireAlarm =
    (report.notes || '').includes('نطاق موقع الإنذار:') ||
    (report.notes || '').includes('مناطق مشتركة أو خارج نطاق الفندق');
  const sharedScopeMatch = (report.notes || '').match(
    /نطاق موقع الإنذار\s*:\s*([^\n]+)/
  );
  const sharedScopeAr = sharedScopeMatch ? sharedScopeMatch[1].trim() : '';

  const summaryRows: OfficialCardSummaryRow[] = [
    {
      labelAr: isInspection ? 'عنوان الجولة التفتيشية' : 'عنوان البلاغ / التقرير',
      labelEn: isInspection ? 'Inspection Tour Title' : 'Report Title & Type',
      value: cleanMessageBody(report.title),
    },
  ];

  if (resolved.isFireRelated && resolved.fireComponentDisplayAr) {
    summaryRows.push({
      labelAr: 'نظام / مكوّن السلامة',
      labelEn: 'Safety / Fire Component',
      value: isSharedPodiumFireAlarm
        ? 'لوحة إنذار الحريق'
        : resolved.fireComponentDisplayAr,
    });
  }

  if (isSharedPodiumFireAlarm && sharedScopeAr) {
    const sourceBadgeAr = sharedScopeAr.includes('داخل نطاق الفندق')
      ? 'داخل الفندق'
      : 'خارج الفندق';
    const rawFloor = (report.floor || '').trim();
    const isExternalFloor = rawFloor.startsWith('خارج');
    const floorDisplayAr =
      !rawFloor || isExternalFloor
        ? ''
        : /^(الدور|الطابق|الأدوار|الطوابق)/.test(rawFloor)
          ? rawFloor
          : `الدور ${rawFloor}`;
    summaryRows.push({
      labelAr: 'نطاق ومصدر الإنذار',
      labelEn: 'Alarm Scope & Source',
      value: [floorDisplayAr, `${sourceBadgeAr} (${sharedScopeAr})`]
        .filter(Boolean)
        .join(' — '),
    });
  }

  summaryRows.push({
    labelAr: 'تفاصيل الملاحظة والإجراءات المنفذة',
    labelEn: 'Field Observations & Actions Taken',
    value: cleanMessageBody(report.notes) || '—',
  });

  if (report.supervisorNotes?.trim()) {
    summaryRows.push({
      labelAr: `ملاحظات وتأكيد المشرف (${report.reviewedByName || 'مشرف السلامة'})`,
      labelEn: 'Supervisor Notes',
      value: cleanMessageBody(report.supervisorNotes),
    });
  }

  if (report.managerNotes?.trim() || report.managerApprovedAt) {
    summaryRows.push({
      labelAr: `اعتماد مدير السلامة (${report.managerApprovedBy || 'محمد العصيمي'})`,
      labelEn: 'HSE Manager Approval',
      value:
        cleanMessageBody(report.managerNotes) || 'تم الاعتماد النهائي للتقرير.',
    });
  }

  const approverName =
    report.managerApprovedBy || report.reviewedByName || 'مشرف / مدير السلامة';
  const approverSig =
    sanitizeImageDataUrl(report.managerSignature) ||
    sanitizeImageDataUrl(report.supervisorSignature) ||
    undefined;
  const approverTime = report.managerApprovedAt
    ? formatMakkahTimestamp(report.managerApprovedAt)
    : report.reviewedAt
      ? formatMakkahTimestamp(report.reviewedAt)
      : 'بانتظار الاعتماد';

  const firstPhoto =
    (Array.isArray(report.photos) &&
      report.photos.find((p) => Boolean(p && p.trim()))) ||
    '';

  const officerDisplay = `${report.createdByName || 'فريق السلامة'}${
    report.createdByLoginId ? ` (#${report.createdByLoginId})` : ''
  }`;
  const supervisorDisplay = report.reviewedByName
    ? `${report.reviewedByName}${
        report.reviewedByLoginId ? ` (#${report.reviewedByLoginId})` : ''
      }`
    : '';

  return {
    moduleTitleAr: resolved.moduleTitleAr,
    moduleTitleEn: resolved.moduleTitleEn,
    refId: report.id,
    statusPillText: isRoutineDirectApproved
      ? 'اعتماد مباشر (بلاغ روتيني — الموظف والمشرف دون تصعيد) | ROUTINE APPROVED'
      : isManagerFinalApproved
        ? 'معتمد ومختوم نهائياً من مدير السلامة | MANAGER SEALED'
        : isSupervisorConfirmed
          ? 'مؤكد من المشرف — بانتظار ختم مدير السلامة | PENDING MANAGER SEAL'
          : `${statusAr} | ${statusEn.toUpperCase()}`,
    statusTone:
      isRoutineDirectApproved || isManagerFinalApproved
        ? 'ok'
        : report.severity === 'high' || report.severity === 'critical'
          ? 'danger'
          : 'warn',
    detailsTitleAr: 'بيانات البلاغ والموقع',
    detailsTitleEn: 'Report & Location Details',
    detailsGrid: [
      {
        labelAr: 'مسار البلاغ',
        labelEn: 'Report Track',
        value: trackAr,
      },
      {
        labelAr: 'الطابق والموقع',
        labelEn: 'Floor & Zone',
        value: (() => {
          const rf = (report.floor || '').trim();
          const base =
            !rf
              ? '—'
              : /^(الطابق|الدور|الطوابق|الأدوار|خارج)/.test(rf)
                ? rf
                : `الطابق ${rf}`;
          return `${base}${report.locationZone ? ` — ${localizeZoneLabel('ar', report.locationZone)}` : ''}`;
        })(),
      },
      {
        labelAr: 'المنطقة / المرفق',
        labelEn: 'Area / Facility',
        value: localizeAreaLabel('ar', report.area),
      },
      {
        labelAr: 'جهة التلقي / الرصد',
        labelEn: 'Received Via',
        value: receiverAr,
      },
      {
        labelAr: 'التاريخ والوقت',
        labelEn: 'Date & Time',
        value: makkahCreatedDisplay,
      },
      {
        labelAr: 'الجهة المسؤولة',
        labelEn: 'Responsible Dept',
        value: executorAr,
      },
      {
        labelAr: 'مُعد البلاغ (الاسم والرقم)',
        labelEn: 'Reporting Officer & ID',
        value: officerDisplay,
      },
      ...(report.deliveryChannel
        ? [
            {
              labelAr: 'قناة إرسال الملاحظات',
              labelEn: 'Dispatch Channel',
              value: getDeliveryChannelLabel(report.deliveryChannel, 'badge'),
            },
          ]
        : []),
      {
        labelAr: isRoutineDirectApproved
          ? 'اعتماد المشرف المباشر (الاسم والرقم)'
          : 'الاعتماد والمراجعة',
        labelEn: isRoutineDirectApproved
          ? 'Supervisor Direct Approval & ID'
          : 'Reviewer / Approver',
        value:
          report.managerApprovedBy || supervisorDisplay || 'قيد المراجعة',
      },
    ],
    statusSectionTitleAr: 'حالة التصنيف والاستجابة الميدانية',
    statusSectionTitleEn: 'Severity & Response Status',
    statusBoxes: [
      {
        labelAr: 'مستوى الخطورة',
        labelEn: `Severity (${sevEn})`,
        value: sevAr,
        tone:
          report.severity === 'high' || report.severity === 'critical'
            ? 'danger'
            : report.severity === 'medium'
              ? 'warn'
              : 'ok',
      },
      {
        labelAr: 'حالة الإجراء',
        labelEn: 'Action Status',
        value: actionAr,
        tone:
          report.actionStatus === 'resolved' ||
          isRoutineDirectApproved ||
          isManagerFinalApproved ||
          isSupervisorConfirmed
            ? 'ok'
            : 'warn',
      },
      {
        labelAr: 'الجهة المسؤولة',
        labelEn: 'Responsible Dept',
        value: executorAr,
        tone: 'ok',
      },
      {
        labelAr: 'التأكيد والاعتماد',
        labelEn: 'Approval Status',
        value: isRoutineDirectApproved
          ? 'اعتماد مباشر بالمشرف (بلاغ روتيني دون تصعيد)'
          : isManagerFinalApproved
            ? 'معتمد ومختوم نهائياً من مدير السلامة'
            : isSupervisorConfirmed
              ? 'مؤكد من المشرف — بانتظار ختم المدير'
              : 'بانتظار مراجعة المشرف',
        tone: isRoutineDirectApproved || isManagerFinalApproved ? 'ok' : 'warn',
      },
    ],
    summaryTitleAr: 'ملخص البلاغ والإجراءات المنفذة',
    summaryTitleEn: 'Report & Field Response Summary',
    summaryRows,
    attachedPhoto: sanitizeImageDataUrl(firstPhoto) || undefined,
    signatures: [
      {
        roleAr: 'مُعد البلاغ (الاسم والرقم الوظيفي)',
        roleEn: 'Reporting Officer',
        signerName: officerDisplay,
        timestamp: makkahCreatedDisplay,
      },
      {
        roleAr: isRoutineDirectApproved
          ? 'اعتماد مشرف السلامة المباشر (دون تصعيد)'
          : report.managerApprovedAt
            ? 'الختم والاعتماد النهائي لمدير السلامة'
            : 'تأكيد واعتماد المشرف / المدير',
        roleEn: isRoutineDirectApproved
          ? 'Supervisor Direct Approval'
          : report.managerApprovedAt
            ? 'Safety Manager Final Seal'
            : 'Supervisor / Manager Confirmation',
        signerName: isRoutineDirectApproved
          ? supervisorDisplay || approverName
          : approverName,
        signatureImage: approverSig,
        timestamp: approverTime,
      },
    ],
  };
}

export function buildShiftHandoverOfficialCard(
  rec: ShiftHandoverRecord
): OfficialPullmanCardData {
  const shiftAr = translateSystemKey(rec.shift, 'ar');
  const mobileAr = getEquipmentCustodyLabel(rec.departmentMobileStatus, 'ar');
  const radioAr = getEquipmentCustodyLabel(rec.radioDeviceStatus, 'ar');
  const isConfirmed = rec.status === 'confirmed';
  const compliancePct = rec.shiftComplianceRate ?? 0;

  const toneForCustody = (
    status: ShiftHandoverRecord['departmentMobileStatus']
  ): OfficialCardTone =>
    status === 'operational' ? 'ok' : status === 'issue' ? 'warn' : 'danger';

  const summaryRows: OfficialCardSummaryRow[] = [
    {
      labelAr: 'ملخص الحالات الإسعافية',
      labelEn: `Medical Cases (${rec.medicalCasesCount})`,
      value: `${rec.medicalCasesCount} — ${cleanMessageBody(rec.medicalCasesSummary) || 'لا توجد حالات إسعافية خلال الوردية.'}`,
    },
    {
      labelAr: 'الأحداث والجولات المباشرة',
      labelEn: 'Handled Events & Rounds',
      value:
        cleanMessageBody(rec.handledEvents) ||
        'تمت الجولات الاعتيادية ولا توجد ملاحظات.',
    },
    {
      labelAr: 'ملاحظات عامة ومتابعات الصيانة للوردية القادمة',
      labelEn: 'General Notes & Maintenance Follow-Ups',
      value:
        cleanMessageBody(rec.generalNotes) ||
        'تم فحص الأجهزة وتسليم العهدة كاملة وبحالة ممتازة.',
    },
  ];

  const ongoingWorkText = (
    rec.hotelOngoingWorkSummary ||
    rec.p11OngoingSummary ||
    ''
  ).trim();
  if (ongoingWorkText && !(rec.generalNotes || '').includes(ongoingWorkText)) {
    summaryRows.push({
      labelAr: 'ملخص الأعمال الجارية وأعمال الصيانة المفتوحة بالفندق',
      labelEn: 'Hotel Ongoing Work & Open Maintenance',
      value: cleanMessageBody(ongoingWorkText),
    });
  }

  if (Array.isArray(rec.openActiveWorks) && rec.openActiveWorks.length > 0) {
    summaryRows.push({
      labelAr: `الأعمال القائمة المسلَّمة للوردية القادمة (${rec.openActiveWorks.length})`,
      labelEn: `Open Active Works Handed Over (${rec.openActiveWorks.length})`,
      value: rec.openActiveWorks
        .map((w, i) => `${i + 1}. ${formatActiveWorkHandoverSummaryLine(w)}`)
        .join('\n'),
    });
  }

  if (rec.otherEquipmentNotes?.trim()) {
    summaryRows.push({
      labelAr: 'عهدة وأجهزة إضافية',
      labelEn: 'Additional Equipment',
      value: cleanMessageBody(rec.otherEquipmentNotes),
    });
  }

  return {
    moduleTitleAr: 'تقرير تسليم العهدة والوردية',
    moduleTitleEn: 'SHIFT & EQUIPMENT HANDOVER REPORT',
    refId: rec.id,
    statusPillText: isConfirmed
      ? 'مؤكد ومعتمد | CONFIRMED & APPROVED'
      : 'بانتظار تأكيد المستلم | PENDING RECEIVER',
    statusTone: isConfirmed ? 'ok' : 'warn',
    detailsTitleAr: 'بيانات التسليم والوردية',
    detailsTitleEn: 'Shift & Handover Details',
    detailsGrid: [
      {
        labelAr: 'الوردية',
        labelEn: 'Shift',
        value: shiftAr,
      },
      {
        labelAr: 'تاريخ ووقت التسليم',
        labelEn: 'Date & Time',
        value: `${rec.date} — ${rec.time}`,
      },
      {
        labelAr: 'الموظف المُسلِّم (الاسم والرقم)',
        labelEn: 'Outgoing Officer & ID',
        value: `${rec.senderName}${rec.senderId ? ` (#${rec.senderId})` : ''}`,
      },
      {
        labelAr: 'الموظف المُستلِم (الاسم والرقم)',
        labelEn: 'Incoming Officer & ID',
        value: `${rec.receiverName}${rec.receiverId ? ` (#${rec.receiverId})` : ''}`,
      },
      {
        labelAr: 'الموظفون الحاضرون',
        labelEn: 'Present Staff',
        value: `${rec.presentStaffCount ?? 0} موظف`,
      },
      {
        labelAr:
          typeof rec.netShiftTasksCount === 'number'
            ? 'صافي مهام الشفت'
            : 'الجولات التفتيشية',
        labelEn:
          typeof rec.netShiftTasksCount === 'number'
            ? 'Net Shift Tasks'
            : 'Inspections',
        value:
          typeof rec.netShiftTasksCount === 'number'
            ? typeof rec.pendingApprovalShiftTasksCount === 'number' &&
              rec.pendingApprovalShiftTasksCount > 0
              ? `${rec.netShiftTasksCount} (معتمد ${rec.approvedShiftTasksCount ?? 0} · بانتظار الاعتماد ${rec.pendingApprovalShiftTasksCount})`
              : `${rec.netShiftTasksCount} مهمة / جولة`
            : `${rec.completedInspectionsCount ?? 0} جولة`,
      },
      {
        labelAr: 'الحالات الإسعافية',
        labelEn: 'Medical Cases',
        value: `${rec.medicalCasesCount} حالة`,
      },
      {
        labelAr: 'امتثال الوردية',
        labelEn: 'Shift Compliance',
        value: `${compliancePct}%`,
      },
    ],
    statusSectionTitleAr: 'حالة العهدة والأجهزة والتأكيد',
    statusSectionTitleEn: 'Custody & Handover Status',
    statusBoxes: [
      {
        labelAr: 'جوال القسم',
        labelEn: 'Department Mobile',
        value: mobileAr,
        tone: toneForCustody(rec.departmentMobileStatus),
      },
      {
        labelAr: 'جهاز اللاسلكي',
        labelEn: 'Radio Device',
        value: radioAr,
        tone: toneForCustody(rec.radioDeviceStatus),
      },
      {
        labelAr: 'نسبة إنجاز الوردية',
        labelEn: 'Shift Compliance',
        value: `${compliancePct}%`,
        tone: compliancePct >= 75 ? 'ok' : compliancePct >= 40 ? 'warn' : 'neutral',
      },
      {
        labelAr: 'تأكيد الاستلام',
        labelEn: 'Receiver Confirmation',
        value: isConfirmed ? 'مؤكد ومعتمد' : 'بانتظار التأكيد',
        tone: isConfirmed ? 'ok' : 'warn',
      },
    ],
    summaryTitleAr: 'ملخص الحالات والأحداث والملاحظات المسلمة',
    summaryTitleEn: 'Shift Summary & Handover Notes',
    summaryRows,
    signaturesTitleAr: 'توثيق تسليم واستلام العهدة (تلقائي من النظام)',
    signaturesTitleEn: 'Automated Handover & Custody Attribution',
    signatures: [
      {
        roleAr: 'الموظف المُسلِّم (الاسم والرقم الوظيفي)',
        roleEn: 'Outgoing Officer',
        signerName: `${rec.senderName}${rec.senderId ? ` (#${rec.senderId})` : ''}`,
        textOnly: true,
        subtitle: `حالة العهدة: جوال القسم (${mobileAr}) · اللاسلكي (${radioAr})`,
        timestamp: formatMakkahTimestamp(rec.senderSignedAt || rec.createdAt),
      },
      {
        roleAr: 'الموظف المُستلِم (الاسم والرقم الوظيفي)',
        roleEn: 'Incoming Officer',
        signerName: `${rec.receiverName}${rec.receiverId ? ` (#${rec.receiverId})` : ''}`,
        textOnly: true,
        subtitle: isConfirmed
          ? `تم تأكيد الاستلام — جوال القسم (${mobileAr}) · اللاسلكي (${radioAr})`
          : 'بانتظار تأكيد استلام العهدة في النظام',
        timestamp: rec.receiverConfirmedAt
          ? formatMakkahTimestamp(rec.receiverConfirmedAt)
          : 'بانتظار تأكيد المستلم',
      },
    ],
  };
}

interface OfficialPullmanReportCardProps {
  data: OfficialPullmanCardData;
  printMode?: boolean;
  onPreviewPhoto?: (src: string) => void;
}

export function OfficialPullmanReportCard({
  data,
  printMode = false,
  onPreviewPhoto,
}: OfficialPullmanReportCardProps) {
  const pillClasses =
    data.statusTone === 'ok'
      ? 'bg-[#E7EFEA] text-[#1F3A31] border-[#B9CCC2]'
      : data.statusTone === 'danger'
        ? 'bg-[#FBF1F1] text-[#7F1D1D] border-[#DEC2C2]'
        : data.statusTone === 'info'
          ? 'bg-[#EEF2F0] text-[#1F3A31] border-[#C8D4CE]'
          : 'bg-[#FEF9EC] text-[#7C4A03] border-[#E7D2A3]';

  const getStatusCheckBadge = (tone: OfficialCardTone) => {
    if (tone === 'danger') {
      return (
        <span className="w-5 h-5 rounded-full bg-[#8C2323] text-white inline-flex items-center justify-center shrink-0">
          <AlertCircle className="w-3.5 h-3.5" />
        </span>
      );
    }
    if (tone === 'warn') {
      return (
        <span className="w-5 h-5 rounded-full bg-[#9A5B04] text-white inline-flex items-center justify-center shrink-0">
          <AlertCircle className="w-3.5 h-3.5" />
        </span>
      );
    }
    if (tone === 'info') {
      return (
        <span className="w-5 h-5 rounded-full bg-[#2A3B34] text-white inline-flex items-center justify-center shrink-0">
          <Check className="w-3.5 h-3.5 stroke-[3]" />
        </span>
      );
    }
    if (tone === 'neutral') {
      return (
        <span className="w-5 h-5 rounded-full bg-[#5A6B63] text-white inline-flex items-center justify-center shrink-0">
          <Check className="w-3.5 h-3.5 stroke-[3]" />
        </span>
      );
    }
    return (
      <span className="w-5 h-5 rounded-full bg-[#1F3A31] text-white inline-flex items-center justify-center shrink-0">
        <Check className="w-3.5 h-3.5 stroke-[3]" />
      </span>
    );
  };

  return (
    <div
      dir="rtl"
      className={`bg-white border border-[#CED7D2] overflow-hidden text-[#18241F] ${
        printMode ? 'rounded-none border-[#1F3A31]/35' : 'rounded-xl shadow-xs'
      }`}
    >
      {/* 1. Unified Official Pullman Zamzam Makkah Forest-Charcoal Header Banner (#1F3A31) */}
      <div className="bg-[#1F3A31] text-white px-5 py-4 sm:px-6 sm:py-5 border-b-4 border-[#5E8474] flex flex-wrap items-center justify-between gap-4 [print-color-adjust:exact] [-webkit-print-color-adjust:exact]">
        {/* Right side (RTL start): Official Pullman Zamzam Makkah Title + Report Title */}
        <div className="min-w-0 text-right">
          <p className="text-[11px] sm:text-xs font-extrabold text-[#B7D3C6]">
            فندق زمزم بولمان مكة — إدارة السلامة والصحة المهنية
          </p>
          <h2 className="text-base sm:text-xl font-extrabold text-white mt-0.5 leading-snug">
            {data.moduleTitleAr}
          </h2>
          <p
            dir="ltr"
            className="text-[10px] sm:text-[11px] font-bold tracking-[0.08em] text-[#CFDCD6] uppercase mt-0.5 text-right"
          >
            {data.moduleTitleEn}
          </p>
        </div>

        {/* Left side (RTL end): Official White Geometric "pullman" Wordmark + Pullman Emblem + Ref Code */}
        <div dir="ltr" className="flex flex-col items-start shrink-0">
          <div className="flex items-center gap-3">
            <span className="text-2xl sm:text-[32px] font-normal lowercase tracking-[0.06em] leading-none text-white font-['Plus_Jakarta_Sans','Cairo',sans-serif]">
              pullman
            </span>
            <PullmanBrandMark size={42} color="#8BB5A3" />
          </div>
          <span className="text-[9.5px] sm:text-[10.5px] font-bold tracking-[0.1em] text-[#E6EFEA] mt-1.5 inline-flex items-center gap-1.5">
            <span>ZAMZAM MAKKAH</span>
            <span className="text-[#8BB5A3] font-normal" aria-hidden="true">
              |
            </span>
            <span dir="rtl" className="tracking-normal">
              زمزم مكة
            </span>
          </span>
          <span className="mt-1.5 inline-flex items-center px-2.5 py-0.5 rounded-md bg-white/10 border border-white/25 text-[10px] sm:text-[11px] font-extrabold font-mono-tabular text-white">
            REF: {data.refId}
          </span>
        </div>
      </div>

      {/* 2. Reference & Status Badge Row on Crisp Pure White (#FFFFFF) */}
      <div className="bg-white px-5 py-3 sm:px-6 border-b border-[#E2EAE5] flex flex-wrap items-center justify-between gap-2.5">
        <span
          className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-[11px] sm:text-xs font-extrabold ${pillClasses}`}
        >
          <span
            className={`w-4 h-4 rounded-full inline-flex items-center justify-center shrink-0 ${
              data.statusTone === 'ok'
                ? 'bg-[#1F3A31] text-white'
                : data.statusTone === 'danger'
                  ? 'bg-[#8C2323] text-white'
                  : data.statusTone === 'info'
                    ? 'bg-[#2A3B34] text-white'
                    : 'bg-[#9A5B04] text-white'
            }`}
          >
            <Check className="w-3 h-3 stroke-[3]" />
          </span>
          <span>{data.statusPillText}</span>
        </span>

        {/* Left side: Reference Number */}
        <span className="text-xs sm:text-sm font-extrabold text-[#1F3A31] font-mono-tabular">
          الرقم المرجعي:{' '}
          <span dir="ltr" className="inline-block">
            {data.refId}
          </span>
        </span>
      </div>

      {/* 3. Unified Clean Card Sections (#F4F6F4 Title Bars & Crisp #FFFFFF Grid Boxes) */}
      <div className="p-4 sm:p-5 space-y-4 bg-white">
        {/* Section A: Structured 2-Row Details Grid */}
        <section className="rounded-xl border border-[#D6DFDA] overflow-hidden bg-white print-avoid-break">
          <div className="bg-[#EEF2F0] px-4 py-2.5 border-b border-[#D6DFDA] flex items-center justify-between gap-2">
            <h3 className="text-xs sm:text-sm font-extrabold text-[#1F3A31]">
              {data.detailsTitleAr}
            </h3>
            <span
              dir="ltr"
              className="text-[10.5px] sm:text-[11px] font-bold text-[#4E5E56]"
            >
              {data.detailsTitleEn}
            </span>
          </div>

          <div
            className={`p-3 grid gap-2.5 ${
              printMode ? 'grid-cols-4' : 'grid-cols-2 sm:grid-cols-4'
            }`}
          >
            {data.detailsGrid.map((cell, idx) => (
              <div
                key={`${cell.labelEn}-${idx}`}
                className="rounded-lg border border-[#DCE3DF] bg-white px-3 py-2.5"
              >
                <p className="text-[10.5px] font-bold text-[#55645C] leading-tight">
                  {cell.labelAr}
                </p>
                <p className="text-xs sm:text-[13px] font-extrabold text-[#18241F] mt-1 leading-snug break-words">
                  {renderBidiSafeText(cell.value)}
                </p>
                <p
                  dir="ltr"
                  className="text-[9.5px] font-semibold text-[#6E7D75] mt-0.5 text-right"
                >
                  {cell.labelEn}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Section B: Four Side-by-Side White Status Boxes */}
        <section className="rounded-xl border border-[#D6DFDA] overflow-hidden bg-white print-avoid-break">
          <div className="bg-[#EEF2F0] px-4 py-2.5 border-b border-[#D6DFDA] flex items-center justify-between gap-2">
            <h3 className="text-xs sm:text-sm font-extrabold text-[#1F3A31]">
              {data.statusSectionTitleAr}
            </h3>
            <span
              dir="ltr"
              className="text-[10.5px] sm:text-[11px] font-bold text-[#4E5E56]"
            >
              {data.statusSectionTitleEn}
            </span>
          </div>

          <div
            className={`p-3 grid gap-2.5 ${
              data.statusBoxes.length === 5
                ? printMode
                  ? 'grid-cols-5'
                  : 'grid-cols-2 sm:grid-cols-5'
                : printMode
                  ? 'grid-cols-4'
                  : 'grid-cols-2 sm:grid-cols-4'
            }`}
          >
            {data.statusBoxes.map((box, idx) => (
              <div
                key={`${box.labelEn}-${idx}`}
                className="rounded-lg border border-[#DCE3DF] bg-white p-3 flex flex-col justify-between"
              >
                <div className="flex items-center gap-2">
                  {getStatusCheckBadge(box.tone)}
                  <span className="text-[11px] font-bold text-[#55645C] leading-tight">
                    {box.labelAr}
                  </span>
                </div>
                <p className="text-xs sm:text-[13px] font-extrabold text-[#18241F] mt-2 leading-snug">
                  {box.value}
                </p>
                <p
                  dir="ltr"
                  className="text-[9.5px] font-semibold text-[#4E5E56] mt-0.5 text-right truncate"
                >
                  {box.labelEn}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Section C: Case & Response Summary */}
        <section className="rounded-xl border border-[#D6DFDA] overflow-hidden bg-white print-avoid-break">
          <div className="bg-[#EEF2F0] px-4 py-2.5 border-b border-[#D6DFDA] flex items-center justify-between gap-2">
            <h3 className="text-xs sm:text-sm font-extrabold text-[#1F3A31]">
              {data.summaryTitleAr}
            </h3>
            <span
              dir="ltr"
              className="text-[10.5px] sm:text-[11px] font-bold text-[#4E5E56]"
            >
              {data.summaryTitleEn}
            </span>
          </div>

          <div className="divide-y divide-[#E6ECE7] px-4">
            {data.summaryRows.map((row, idx) => {
              const hasMultiLineKeyValue =
                row.value.includes('\n') &&
                !row.value.trim().startsWith('•') &&
                row.value
                  .split('\n')
                  .map((l) => l.trim())
                  .filter(Boolean)
                  .filter((l) => {
                    const cIdx = l.indexOf(':');
                    return cIdx > 1 && cIdx < 42;
                  }).length >= 2;

              return (
                <div key={`${row.labelAr}-${idx}`} className="py-2.5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="text-[11px] font-extrabold text-[#1F3A31]">
                      {row.labelAr}
                    </span>
                    {row.labelEn && (
                      <span
                        dir="ltr"
                        className="text-[10px] font-semibold text-[#55645C]"
                      >
                        {row.labelEn}
                      </span>
                    )}
                  </div>
                  {hasMultiLineKeyValue ? (
                    <StructuredNotesKeyValueCard
                      notes={row.value}
                      printMode={printMode}
                    />
                  ) : (
                    <p className="text-xs sm:text-[13px] font-semibold text-[#18241F] leading-relaxed whitespace-pre-line">
                      {renderBidiSafeText(row.value)}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Optional Field Observation Photo */}
        {data.attachedPhoto && (
          <section className="rounded-xl border border-[#D6DFDA] overflow-hidden bg-white print-avoid-break">
            <div className="bg-[#EEF2F0] px-4 py-2 border-b border-[#D6DFDA] flex items-center justify-between gap-2">
              <h3 className="text-xs font-extrabold text-[#1F3A31]">
                الصورة الميدانية المرفقة
              </h3>
              <span dir="ltr" className="text-[10.5px] font-bold text-[#4E5E56]">
                Attached Field Photo
              </span>
            </div>
            <div className="p-3 flex justify-center bg-white">
              <img
                src={data.attachedPhoto}
                alt={`صورة مرفقة ${data.refId}`}
                onClick={
                  onPreviewPhoto
                    ? () => onPreviewPhoto(data.attachedPhoto!)
                    : undefined
                }
                className={`max-h-64 rounded-lg border border-[#D6DFDA] object-contain ${
                  onPreviewPhoto ? 'cursor-pointer' : ''
                }`}
              />
            </div>
          </section>
        )}

        {/* Section D: Signatures & Automated Attribution */}
        <section className="rounded-xl border border-[#D6DFDA] overflow-hidden bg-white print-avoid-break">
          <div className="bg-[#EEF2F0] px-4 py-2.5 border-b border-[#D6DFDA] flex items-center justify-between gap-2">
            <h3 className="text-xs sm:text-sm font-extrabold text-[#1F3A31]">
              {data.signaturesTitleAr || 'التوقيعات والاعتماد'}
            </h3>
            <span
              dir="ltr"
              className="text-[10.5px] sm:text-[11px] font-bold text-[#4E5E56]"
            >
              {data.signaturesTitleEn || 'Signatures & Approvals'}
            </span>
          </div>

          <div
            className={`p-3 grid gap-3 ${
              data.signatures.length >= 3
                ? printMode
                  ? 'grid-cols-3'
                  : 'grid-cols-1 sm:grid-cols-3'
                : printMode
                  ? 'grid-cols-2'
                  : 'grid-cols-1 sm:grid-cols-2'
            }`}
          >
            {data.signatures.map((sig, idx) => (
              <div
                key={`${sig.roleEn}-${idx}`}
                className="rounded-lg border border-[#D5DDD6] bg-white px-4 py-3 text-center flex flex-col items-center justify-between min-h-[126px]"
              >
                <div>
                  <p className="text-xs font-extrabold text-[#3B443B]">
                    {sig.roleAr}
                  </p>
                  <p
                    dir="ltr"
                    className="text-[10px] font-semibold text-[#637065] mt-0.5"
                  >
                    {sig.roleEn}
                  </p>
                </div>

                <div className="my-2 flex flex-col items-center justify-center min-h-[48px] w-full">
                  {sig.signatureImage ? (
                    <img
                      src={sig.signatureImage}
                      alt={sig.roleAr}
                      className="h-14 max-w-full object-contain"
                    />
                  ) : sig.textOnly && sig.signerName ? (
                    <div className="flex flex-col items-center gap-1 px-1">
                      <span className="text-sm sm:text-[15px] font-extrabold text-[#133A2A] leading-snug">
                        {sig.signerName}
                      </span>
                      {sig.subtitle && (
                        <span className="text-[10.5px] font-semibold text-[#2D6A42] leading-snug">
                          {sig.subtitle}
                        </span>
                      )}
                    </div>
                  ) : sig.signerName ? (
                    <div className="flex flex-col items-center">
                      <span
                        className="text-xl sm:text-2xl italic font-bold text-[#1D4ED8] leading-tight"
                        style={{
                          fontFamily:
                            "'Aref Ruqaa', 'Dancing Script', Georgia, cursive",
                        }}
                      >
                        {sig.signerName}
                      </span>
                      <svg
                        width="136"
                        height="10"
                        viewBox="0 0 136 10"
                        fill="none"
                        className="mt-0.5 opacity-60"
                        aria-hidden="true"
                      >
                        <path
                          d="M4 7C36 2.5 96 2 132 6.5"
                          stroke="#1D4ED8"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                        />
                      </svg>
                    </div>
                  ) : (
                    <span className="text-xs font-semibold text-[#7A877C]">
                      بانتظار التوقيع والاعتماد
                    </span>
                  )}
                </div>

                <div className="w-full pt-1.5 border-t border-[#E6ECE7]">
                  <p className="text-[11px] font-semibold text-[#4F5B50] font-mono-tabular">
                    {renderBidiSafeText(sig.timestamp || '—')}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* 4. Unified Official Pullman Zamzam Makkah Forest-Charcoal Footer Bar (#1F3A31) */}
      <footer className="bg-[#1F3A31] text-white border-t-[3px] border-[#5E8474] px-4 py-3 text-center space-y-1 [print-color-adjust:exact] [-webkit-print-color-adjust:exact]">
        <p className="text-[11px] sm:text-xs font-bold tracking-wide text-white">
          فندق زمزم بولمان مكة — إدارة السلامة والصحة المهنية | توقيت مكة المكرمة (Asia/Riyadh):{' '}
          <span dir="ltr" className="inline-block font-mono-tabular">
            {formatMakkahTimestamp(new Date().toISOString(), true)}
          </span>
        </p>
        <p
          dir="ltr"
          className="text-[10px] sm:text-[11px] font-bold tracking-[0.06em] text-[#B7D3C6]"
        >
          ZAMZAM PULLMAN MAKKAH — Safety &amp; Occupational Health Department
        </p>
      </footer>
    </div>
  );
}

export function buildShiftAttendanceOfficialCard(
  rec: ShiftAttendanceRecord,
  activeWorksCount = 0
): OfficialPullmanCardData {
  const shiftAr = translateSystemKey(rec.shift, 'ar');
  const shiftEn = translateSystemKey(rec.shift, 'en');
  const defaultHours = getExportShiftHours(rec.shift);
  const markedEntries = (rec.entries || []).filter((e) => e.status !== 'unmarked');
  const summary = computeAttendanceSummary(markedEntries);
  const substituteCount = summary.substitute || 0;
  const offLeaveCount = (summary.dayOff || 0) + (summary.officialLeave || 0);
  const sickLeaveCount = summary.sickLeave || 0;
  const preparedByName = rec.editedByName || rec.supervisorName;

  const summaryRows: OfficialCardSummaryRow[] = markedEntries.map((ent, idx) => {
    const stAr = getCanonicalStatusLabel(ent.status, 'ar', ent.verificationMethod);
    const stEn = getCanonicalStatusLabel(ent.status, 'en', ent.verificationMethod);
    const onDutyFlag = isOnDutyAttendanceEntry(ent);
    const { from: fromT, to: toT } = resolveUnifiedDisplayShiftHours(
      rec.shift,
      ent.shiftFrom || defaultHours.from,
      ent.shiftTo || defaultHours.to
    );
    const checkInClock = ent.checkInTimeLabel
      ? ` · دخول \u2066${ent.checkInTimeLabel}\u2069`
      : '';
    const hoursText = onDutyFlag
      ? ` — الدوام: \u2066${fromT} - ${toT}\u2069${checkInClock}`
      : '';
    const reasonText = getEntryReasonText(ent, 'ar');
    const normalizedStatus = stAr.replace(/\s+/g, ' ').trim();
    const cleanedReason = cleanMessageBody(reasonText).replace(/\s+/g, ' ').trim();
    const isDuplicateLeaveReason =
      !cleanedReason ||
      cleanedReason === normalizedStatus ||
      (normalizedStatus === 'إجازة / راحة' &&
        (cleanedReason === 'إجازة / راحة' ||
          cleanedReason === 'إجازة/راحة' ||
          cleanedReason === 'راحة' ||
          cleanedReason === 'إجازة رسمية' ||
          cleanedReason === 'إجازة')) ||
      (normalizedStatus === 'إجازة مرضية' && cleanedReason === 'إجازة مرضية');
    const reasonPart = isDuplicateLeaveReason ? '' : ` — السبب: ${cleanedReason}`;
    return {
      labelAr: `${idx + 1}. ${ent.userName}${ent.loginId ? ` (#${ent.loginId})` : ''}`,
      labelEn: stEn,
      value: `${stAr}${hoursText}${reasonPart}`,
    };
  });

  const resolvedSummaryNotes = resolveDynamicShiftSummaryNotes(
    rec,
    undefined,
    activeWorksCount
  );
  if (resolvedSummaryNotes.trim()) {
    summaryRows.push({
      labelAr: 'الملخص التشغيلي للوردية',
      labelEn: 'Operational Shift Summary',
      value: cleanMessageBody(resolvedSummaryNotes),
    });
  }

  return {
    moduleTitleAr: 'كشف تحضير الشفت والورديات',
    moduleTitleEn: 'SHIFT ATTENDANCE & ROSTER REPORT',
    refId: rec.id,
    statusPillText: rec.locked
      ? 'معتمد ومختوم نهائياً | APPROVED & LOCKED'
      : 'مؤكد ومحفوظ | CONFIRMED & SAVED',
    statusTone: 'ok',
    detailsTitleAr: 'بيانات الوردية والتحضير',
    detailsTitleEn: 'Shift & Roster Details',
    detailsGrid: [
      {
        labelAr: 'الوردية',
        labelEn: `Shift (${shiftEn})`,
        value: shiftAr,
      },
      {
        labelAr: 'تاريخ التحضير (توقيت مكة)',
        labelEn: 'Makkah Attendance Date',
        value: rec.date,
      },
      {
        labelAr: 'معد الكشف / المشرف',
        labelEn: 'Prepared By / Supervisor',
        value: preparedByName,
      },
      {
        labelAr: 'إجمالي المباشرين على رأس العمل',
        labelEn: 'Total Staff On Duty',
        value: `${summary.present + substituteCount} (حاضر ${summary.present} · بديل ${substituteCount})`,
      },
    ],
    statusSectionTitleAr: 'إحصائية الحضور والبدائل والإجازات والغياب',
    statusSectionTitleEn: 'Attendance, Substitute, Leave & Absence Summary',
    statusBoxes: [
      {
        labelAr: 'حاضر',
        labelEn: 'Present',
        value: String(summary.present),
        tone: 'ok',
      },
      {
        labelAr: 'بديل',
        labelEn: 'Substitute',
        value: String(substituteCount),
        tone: substituteCount > 0 ? 'info' : 'neutral',
      },
      {
        labelAr: 'إجازة / راحة',
        labelEn: 'Leave / Day Off',
        value: String(offLeaveCount),
        tone: 'neutral',
      },
      {
        labelAr: 'إجازة مرضية',
        labelEn: 'Sick Leave',
        value: String(sickLeaveCount),
        tone: sickLeaveCount > 0 ? 'warn' : 'neutral',
      },
      {
        labelAr: 'غائب',
        labelEn: 'Absent',
        value: String(summary.absent),
        tone: summary.absent > 0 ? 'danger' : 'neutral',
      },
    ],
    summaryTitleAr: 'بيان الموظفين وحالة الدوام',
    summaryTitleEn: 'Staff Roster Breakdown',
    summaryRows:
      summaryRows.length > 0
        ? summaryRows
        : [
            {
              labelAr: 'بيان الموظفين',
              labelEn: 'Roster Entries',
              value: 'لا توجد قيود مسجلة في هذا الكشف.',
            },
          ],
    signatures: [
      {
        roleAr: 'معد الكشف / المشرف',
        roleEn: 'Prepared By / Shift Supervisor',
        signerName: preparedByName,
        timestamp: formatMakkahTimestamp(rec.updatedAt || rec.submittedAt, true),
      },
      {
        roleAr: 'مدير السلامة — محمد العصيمي',
        roleEn: 'Safety Manager — Mohammed Al-Osaimi',
        signerName: rec.managerApprovedBy || 'محمد العصيمي',
        timestamp: rec.managerApprovedAt
          ? formatMakkahTimestamp(rec.managerApprovedAt, true)
          : `مكة المكرمة · \u2066${rec.date}\u2069`,
      },
    ],
  };
}

