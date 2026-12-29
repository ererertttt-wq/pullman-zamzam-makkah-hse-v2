import { DEFAULT_DAILY_INSPECTION_AXES } from '../constants';
import type {
  DailyInspectionAxis,
  DailyShiftContribution,
  HseReport,
  MedicalCase,
  ShiftAttendanceRecord,
  ShiftHandoverRecord,
  ShiftType,
  SupervisorDailyReport,
  SupervisorSectionItem,
  UserAccount,
} from '../types';
import {
  computeAttendanceSummary,
  getDeduplicatedShiftEntries,
  isOnDutyAttendanceEntry,
} from './attendanceHelpers';
import {
  getMakkahDateParts,
  NIGHT_SHIFT_HANDOVER_CUTOFF_HOUR,
} from './makkahTime';
import {
  extractInspectionChecklistCounts,
  getMakkahShiftWindowBounds,
} from './shiftHandoverAutoStats';
import { resolveReportCardMetadata } from './unifiedWorkflow';
import {
  getEquipmentCustodyLabel,
  getHospitalLabel,
  getMedicalActionLabel,
  getMedicalCaseTypeLabel,
  getPatientTypeLabel,
} from './whatsappTemplates';

const SHIFT_ORDER: ShiftType[] = ['morning', 'evening', 'night'];

const SHIFT_AR_LABEL: Record<ShiftType, string> = {
  morning: 'الصباحية (07:00-15:00)',
  evening: 'المسائية (15:00-23:00)',
  night: 'الليلية (23:00-07:00)',
};

export interface AutoCompileDailyReportParams {
  targetDate: string; // YYYY-MM-DD (operational date, e.g. yesterday)
  reportId: string; // Sequential DLY-YYYY-XXXX
  shiftAttendances: ShiftAttendanceRecord[];
  reports: HseReport[];
  medicalCases: MedicalCase[];
  shiftHandovers: ShiftHandoverRecord[];
  users: UserAccount[];
  inspectionAxes?: DailyInspectionAxis[];
  now?: Date;
}

function normalizeDateKey(raw?: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return getMakkahDateParts(parsed).isoDate;
  }
  return trimmed.slice(0, 10);
}

function parseHourMinute(
  timeStr?: string
): { hour: number; minute: number } | null {
  if (!timeStr) return null;
  const match = /^(\d{1,2}):(\d{2})/.exec(timeStr.trim());
  if (!match) return null;
  const hour = Number.parseInt(match[1], 10);
  const minute = Number.parseInt(match[2], 10);
  if (
    !Number.isFinite(hour) ||
    !Number.isFinite(minute) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }
  return { hour, minute };
}

function isIsoInRange(
  iso: string | undefined,
  startUtcMs: number,
  endUtcMs: number
): boolean {
  if (!iso) return false;
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return false;
  return ms >= startUtcMs && ms < endUtcMs;
}

function isMedicalCaseInShiftWindow(
  mc: MedicalCase,
  shiftType: ShiftType,
  startUtcMs: number,
  endUtcMs: number,
  operationalDate: string,
  nextCalendarDate: string
): boolean {
  const hm = parseHourMinute(mc.time);
  const dateClean = normalizeDateKey(mc.date);

  if (hm && /^\d{4}-\d{2}-\d{2}$/.test(dateClean)) {
    if (shiftType === 'morning') {
      return (
        dateClean === operationalDate &&
        hm.hour >= NIGHT_SHIFT_HANDOVER_CUTOFF_HOUR &&
        hm.hour < 17
      );
    }
    if (shiftType === 'evening') {
      return dateClean === operationalDate && hm.hour >= 15 && hm.hour < 24;
    }
    if (dateClean === operationalDate && hm.hour >= 23) return true;
    if (
      dateClean === nextCalendarDate &&
      hm.hour < NIGHT_SHIFT_HANDOVER_CUTOFF_HOUR
    ) {
      return true;
    }
    if (
      dateClean === operationalDate &&
      hm.hour < NIGHT_SHIFT_HANDOVER_CUTOFF_HOUR
    ) {
      if (mc.createdAt) {
        return isIsoInRange(mc.createdAt, startUtcMs, endUtcMs);
      }
      return true;
    }
    return false;
  }

  return isIsoInRange(mc.createdAt, startUtcMs, endUtcMs);
}

function matchesAxisByContent(axisKey: string, report: HseReport): boolean {
  const hay = [
    report.area || '',
    report.floor || '',
    report.title || '',
    report.notes || '',
  ]
    .join(' ')
    .toLowerCase();

  switch (axisKey) {
    case 'warehouses':
      return /مستودع|مخزن|مخازن|warehouse|storage/.test(hay);
    case 'serviceFloors':
      return /\bp1[123]\b|\bm[12]\b|ميكانيك|كهربائ|الخدمات|الميزانين|mep|plant/.test(
        hay
      );
    case 'guestFloors':
      return /نزلاء|غرف|ممرات|guest|corridor|^(0[1-9]|[12]\d|3[0-3])$/.test(
        (report.floor || '').trim()
      ) || /نزلاء|غرف النزلاء|guest/.test(hay);
    case 'adminOffices':
      return /مكاتب|إدارية|البهو|الاستقبال|office|lobby|admin/.test(hay);
    case 'elevators':
      return /مصاعد|مصعد|سلالم|درج|elevator|stair/.test(hay);
    case 'emergencyDoors':
      return /أبواب الطوارئ|مخرج|مخارج|هروب|مسار|door|exit|escape/.test(hay);
    case 'lighting':
      return /إضاءة|كشاف|إنارة|lighting|light/.test(hay);
    case 'escapeSignage':
      return /لوحات|علامات|إرشادية|signage|exit sign/.test(hay);
    default:
      return false;
  }
}

/**
 * Automatically compiles a complete 24-hour Daily Unified Operations Report (`SupervisorDailyReport`)
 * for `targetDate` (`07:00` AM of `targetDate` through `06:59:59` AM of `targetDate + 1` in `Asia/Riyadh`)
 * directly from existing Firestore operational collections (Attendance, Floor Inspections,
 * Incidents & Fire Maintenance, Medical Cases, and Shift Handovers).
 *
 * Requires zero manual shift drafts — always yields a valid, pure-Arabic report routed
 * directly to Safety Manager approval (`status: 'pending_manager'`).
 */
export function compileDailyUnifiedReportFromRecords(
  params: AutoCompileDailyReportParams
): SupervisorDailyReport {
  const {
    targetDate,
    reportId,
    shiftAttendances,
    reports,
    medicalCases,
    shiftHandovers,
    users,
    inspectionAxes,
    now = new Date(),
  } = params;

  const nowIso = now.toISOString();
  const activeAxes =
    inspectionAxes && inspectionAxes.length > 0
      ? [...inspectionAxes].sort((a, b) => a.order - b.order)
      : DEFAULT_DAILY_INSPECTION_AXES;

  const morningBounds = getMakkahShiftWindowBounds(targetDate, 'morning');
  const eveningBounds = getMakkahShiftWindowBounds(targetDate, 'evening');
  const nightBounds = getMakkahShiftWindowBounds(targetDate, 'night');

  const cycleStartUtcMs = morningBounds?.startUtcMs ?? 0;
  const cycleEndUtcMs = nightBounds?.endUtcMs ?? Number.MAX_SAFE_INTEGER;
  const nextCalendarDate = morningBounds?.nextCalendarDate ?? targetDate;

  const shiftBoundsMap = {
    morning: morningBounds,
    evening: eveningBounds,
    night: nightBounds,
  };

  // Exclude Technical Support (0000), QA Test account (9999), and Safety Manager (3569 / manager role) from operational headcounts
  const excludedUserIds = new Set<string>([
    '0000',
    'core-sup-0000',
    'support',
    '9999',
    'core-qa-9999',
    'qa.tester',
    '3569',
    'core-mgr-3569',
  ]);
  for (const u of users) {
    const login = u.loginId?.trim();
    const uname = u.username?.trim().toLowerCase();
    if (
      login === '0000' ||
      login === '9999' ||
      login === '3569' ||
      uname === 'qa.tester' ||
      u.role === 'manager'
    ) {
      excludedUserIds.add(u.id);
    }
  }

  // 1. Shift Attendance across Morning, Evening, Night for targetDate
  //    (deduplicated per employee across legacy + canonical doc IDs, including `substitute` on-duty officers,
  //    with fallback to confirmed shift handover headcounts when a shift attendance sheet is missing)
  const shiftAttendanceBreakdown: Record<
    ShiftType,
    {
      present: number;
      autoPresent: number;
      manualPresent: number;
      substitute: number;
      absent: number;
      sickLeave: number;
      officialLeave: number;
      dayOff: number;
    }
  > = {
    morning: {
      present: 0,
      autoPresent: 0,
      manualPresent: 0,
      substitute: 0,
      absent: 0,
      sickLeave: 0,
      officialLeave: 0,
      dayOff: 0,
    },
    evening: {
      present: 0,
      autoPresent: 0,
      manualPresent: 0,
      substitute: 0,
      absent: 0,
      sickLeave: 0,
      officialLeave: 0,
      dayOff: 0,
    },
    night: {
      present: 0,
      autoPresent: 0,
      manualPresent: 0,
      substitute: 0,
      absent: 0,
      sickLeave: 0,
      officialLeave: 0,
      dayOff: 0,
    },
  };

  const presentShiftByUserId = new Map<string, ShiftType>();
  const userCrossTokens = new Map<string, string[]>();
  for (const u of users) {
    const toks = Array.from(
      new Set(
        [u.id, u.loginId, u.username]
          .map((v) => String(v || '').trim().toLowerCase())
          .filter(Boolean)
      )
    );
    for (const tok of toks) {
      userCrossTokens.set(tok, toks);
    }
  }
  const registerPresentShiftToken = (rawToken: string | undefined, sh: ShiftType) => {
    const clean = String(rawToken || '').trim();
    if (!clean) return;
    const low = clean.toLowerCase();
    presentShiftByUserId.set(clean, sh);
    presentShiftByUserId.set(low, sh);
    const related = userCrossTokens.get(low);
    if (related) {
      for (const rTok of related) {
        presentShiftByUserId.set(rTok, sh);
      }
    }
  };
  const lookupRosterShift = (
    primaryId?: string,
    secondaryId?: string
  ): ShiftType | undefined => {
    for (const candidate of [primaryId, secondaryId]) {
      const clean = String(candidate || '').trim();
      if (!clean) continue;
      const found =
        presentShiftByUserId.get(clean) ||
        presentShiftByUserId.get(clean.toLowerCase());
      if (found) return found;
    }
    return undefined;
  };

  for (const sh of SHIFT_ORDER) {
    const entries = getDeduplicatedShiftEntries(
      shiftAttendances,
      targetDate,
      sh,
      excludedUserIds
    );
    for (const ent of entries) {
      if (isOnDutyAttendanceEntry(ent)) {
        registerPresentShiftToken(ent.userId, sh);
        registerPresentShiftToken(ent.loginId, sh);
      }
    }
    const summary = computeAttendanceSummary(entries);
    const onDutyCount = (summary.present ?? 0) + (summary.substitute ?? 0);

    if (summary.total > 0) {
      shiftAttendanceBreakdown[sh] = {
        present: onDutyCount,
        autoPresent: summary.autoPresent ?? 0,
        manualPresent: summary.manualPresent ?? 0,
        substitute: summary.substitute ?? 0,
        absent: summary.absent ?? 0,
        sickLeave: summary.sickLeave ?? 0,
        officialLeave: summary.officialLeave ?? 0,
        dayOff: summary.dayOff ?? 0,
      };
    } else {
      // Fallback: if the shift attendance sheet was missing/deleted, recover the recorded headcount
      // from the confirmed (or latest) shift handover for the exact same operational date and shift.
      const matchingHandovers = (shiftHandovers || [])
        .filter(
          (h) => normalizeDateKey(h.date) === targetDate && h.shift === sh
        )
        .sort((a, b) => {
          const aConfirmed = a.status === 'confirmed' ? 1 : 0;
          const bConfirmed = b.status === 'confirmed' ? 1 : 0;
          if (aConfirmed !== bConfirmed) return bConfirmed - aConfirmed;
          return (b.updatedAt || b.createdAt || '').localeCompare(
            a.updatedAt || a.createdAt || ''
          );
        });
      const fallbackHandover = matchingHandovers.find(
        (h) => (h.presentStaffCount ?? 0) > 0
      );
      if (fallbackHandover) {
        const hPresent = Math.max(0, fallbackHandover.presentStaffCount ?? 0);
        const hAuto = Math.max(0, fallbackHandover.autoPresentStaffCount ?? 0);
        const hManual = Math.max(
          0,
          fallbackHandover.manualPresentStaffCount ?? Math.max(0, hPresent - hAuto)
        );
        shiftAttendanceBreakdown[sh] = {
          present: hPresent,
          autoPresent: hAuto,
          manualPresent: hManual,
          substitute: 0,
          absent: 0,
          sickLeave: 0,
          officialLeave: 0,
          dayOff: 0,
        };
      }
    }
  }

  const totalPresent = SHIFT_ORDER.reduce(
    (sum, sh) => sum + shiftAttendanceBreakdown[sh].present,
    0
  );
  const totalAbsent = SHIFT_ORDER.reduce(
    (sum, sh) => sum + shiftAttendanceBreakdown[sh].absent,
    0
  );
  const totalSickLeave = SHIFT_ORDER.reduce(
    (sum, sh) => sum + shiftAttendanceBreakdown[sh].sickLeave,
    0
  );
  const totalOfficialLeave = SHIFT_ORDER.reduce(
    (sum, sh) => sum + shiftAttendanceBreakdown[sh].officialLeave,
    0
  );

  // 2. Floor Inspections strictly within the 24-hour Makkah cycle
  const cycleInspections = reports.filter(
    (r) =>
      r.category === 'inspection' &&
      isIsoInRange(r.createdAt, cycleStartUtcMs, cycleEndUtcMs)
  );
  const uniqueFloorsInspected = Array.from(
    new Set(
      cycleInspections
        .map((r) => (r.floor || '').trim())
        .filter((f) => f.length > 0)
    )
  );

  let totalCompliantItems = 0;
  let totalNonCompliantItems = 0;
  for (const insp of cycleInspections) {
    const counts = extractInspectionChecklistCounts(insp);
    totalCompliantItems += counts.compliant;
    totalNonCompliantItems += Math.max(0, counts.total - counts.compliant);
  }
  const totalInspectedItems = totalCompliantItems + totalNonCompliantItems;
  const overallCompliancePct =
    totalInspectedItems > 0
      ? Math.round((totalCompliantItems / totalInspectedItems) * 100)
      : 0;

  // 3. Incidents & Fire System Maintenance strictly within the 24-hour cycle
  const cycleIncidentsAndReports = reports.filter(
    (r) =>
      (r.category === 'incident' || r.category === 'report') &&
      isIsoInRange(r.createdAt, cycleStartUtcMs, cycleEndUtcMs)
  );
  const fireMaintenanceReports = cycleIncidentsAndReports.filter(
    (r) => resolveReportCardMetadata(r).isFireRelated
  );
  const fieldIncidents = cycleIncidentsAndReports.filter(
    (r) => !resolveReportCardMetadata(r).isFireRelated
  );

  // 4. Medical & Emergency Cases across all 3 shifts of targetDate
  // Priority: Present staff shift roster (handles 10-hour / 22:00-07:00 overnight shifts) -> Makkah shift window fallback
  const seenMedicalIds = new Set<string>();
  const cycleMedicalCases: MedicalCase[] = [];
  const medicalCaseShiftMap = new Map<string, ShiftType>();
  const medicalCasesByShift: Record<ShiftType, MedicalCase[]> = {
    morning: [],
    evening: [],
    night: [],
  };
  const extendedCycleStartMs = cycleStartUtcMs - 90 * 60 * 1000;
  const extendedCycleEndMs = cycleEndUtcMs + 90 * 60 * 1000;

  for (const mc of medicalCases) {
    let matchedShift: ShiftType | null = null;
    for (const sh of SHIFT_ORDER) {
      const b = shiftBoundsMap[sh];
      if (
        b &&
        isMedicalCaseInShiftWindow(
          mc,
          sh,
          b.startUtcMs,
          b.endUtcMs,
          targetDate,
          nextCalendarDate
        )
      ) {
        matchedShift = sh;
        break;
      }
    }

    const rosterShift = lookupRosterShift(mc.createdById);

    if (matchedShift) {
      // If the officer is explicitly marked present on a specific shift on targetDate,
      // honor their rostered shift (e.g. night officer starting at 22:00 logging a case at 22:15).
      const finalShift = rosterShift || matchedShift;
      if (!seenMedicalIds.has(mc.id)) {
        seenMedicalIds.add(mc.id);
        cycleMedicalCases.push(mc);
        medicalCaseShiftMap.set(mc.id, finalShift);
        medicalCasesByShift[finalShift].push(mc);
      }
    } else if (
      rosterShift &&
      isIsoInRange(mc.createdAt, extendedCycleStartMs, extendedCycleEndMs)
    ) {
      // Overnight 10-hour shift overtime case (e.g. logged at 07:10 before night shift checkout)
      if (!seenMedicalIds.has(mc.id)) {
        seenMedicalIds.add(mc.id);
        cycleMedicalCases.push(mc);
        medicalCaseShiftMap.set(mc.id, rosterShift);
        medicalCasesByShift[rosterShift].push(mc);
      }
    }
  }
  const hospitalTransfersCount = cycleMedicalCases.filter(
    (mc) => mc.actionTaken === 'transfer'
  ).length;
  const firstAidCount = cycleMedicalCases.filter(
    (mc) => mc.actionTaken !== 'transfer'
  ).length;

  // 5. Shift & Custody Handovers for targetDate
  const cycleHandovers = shiftHandovers.filter(
    (h) =>
      normalizeDateKey(h.date) === targetDate ||
      isIsoInRange(h.createdAt, cycleStartUtcMs, cycleEndUtcMs)
  );
  const confirmedHandoversCount = cycleHandovers.filter(
    (h) => h.status === 'confirmed'
  ).length;
  const latestHandover = [...cycleHandovers].sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || '')
  )[0];

  // Build Inspection Axes Sections (mapping actual inspections & findings onto active axes)
  const sections: Record<string, SupervisorSectionItem> = {};
  for (const axis of activeAxes) {
    const axisInspections = cycleInspections.filter((r) =>
      matchesAxisByContent(axis.key, r)
    );
    const axisIncidents = cycleIncidentsAndReports.filter((r) =>
      matchesAxisByContent(axis.key, r)
    );
    const nonCompliantInspections = axisInspections.filter((r) => {
      const counts = extractInspectionChecklistCounts(r);
      return counts.total > counts.compliant || r.severity === 'high';
    });
    const highOrOpenIncidents = axisIncidents.filter(
      (r) => r.severity === 'high' || r.severity === 'medium'
    );

    if (nonCompliantInspections.length > 0 || highOrOpenIncidents.length > 0) {
      const issueDetails = [
        ...nonCompliantInspections.map(
          (r) => `ملاحظة تفتيش (طابق ${r.floor}): ${r.title}`
        ),
        ...highOrOpenIncidents.map(
          (r) => `بلاغ ميداني (طابق ${r.floor}): ${r.title}`
        ),
      ].slice(0, 3);
      sections[axis.key] = {
        status: 'non_compliant',
        notes: issueDetails.join(' | '),
      };
    } else if (axisInspections.length > 0) {
      sections[axis.key] = {
        status: 'compliant',
        notes: `تمت التغطية عبر (${axisInspections.length}) جولة تفتيشية — كافة البنود مطابقة.`,
      };
    } else {
      sections[axis.key] = {
        status: 'compliant',
        notes: 'لم تُسجل ملاحظات غير مطابقة خلال دورة 24 ساعة.',
      };
    }
  }

  // Build per-shift contributions so the 3-shift consolidation strip reflects real shift telemetry
  const shiftContributions: Partial<Record<ShiftType, DailyShiftContribution>> =
    {};
  for (const sh of SHIFT_ORDER) {
    const b = shiftBoundsMap[sh];
    const att = shiftAttendanceBreakdown[sh];
    const shInspections = cycleInspections.filter((r) => {
      const rosterSh = lookupRosterShift(r.createdById, r.createdByLoginId);
      if (rosterSh) return rosterSh === sh;
      return Boolean(b && isIsoInRange(r.createdAt, b.startUtcMs, b.endUtcMs));
    });
    const shIncidents = cycleIncidentsAndReports.filter((r) => {
      const rosterSh = lookupRosterShift(r.createdById, r.createdByLoginId);
      if (rosterSh) return rosterSh === sh;
      return Boolean(b && isIsoInRange(r.createdAt, b.startUtcMs, b.endUtcMs));
    });
    const shMed = medicalCasesByShift[sh];
    const targetShiftKey = `${targetDate}__${sh}`;
    const shHandover = [...cycleHandovers]
      .filter(
        (h) =>
          h.shiftKey === targetShiftKey ||
          (normalizeDateKey(h.date) === targetDate && h.shift === sh) ||
          h.shift === sh
      )
      .sort((a, b) => {
        const aExact =
          a.shiftKey === targetShiftKey ||
          (normalizeDateKey(a.date) === targetDate && a.shift === sh)
            ? 1
            : 0;
        const bExact =
          b.shiftKey === targetShiftKey ||
          (normalizeDateKey(b.date) === targetDate && b.shift === sh)
            ? 1
            : 0;
        if (aExact !== bExact) return bExact - aExact;
        const aConf = a.status === 'confirmed' ? 1 : 0;
        const bConf = b.status === 'confirmed' ? 1 : 0;
        if (aConf !== bConf) return bConf - aConf;
        return (b.updatedAt || b.createdAt || '').localeCompare(
          a.updatedAt || a.createdAt || ''
        );
      })[0];

    const shiftNoteParts = [
      `الحضور: ${att.present} (غياب: ${att.absent}، إجازة مرضية: ${att.sickLeave})`,
      `الجولات: ${shInspections.length}`,
      `البلاغات: ${shIncidents.length}`,
      `الإسعافية: ${shMed.length}`,
    ];
    if (shHandover) {
      shiftNoteParts.push(
        `العهدة: الجوال (${getEquipmentCustodyLabel(
          shHandover.departmentMobileStatus,
          'ar'
        )}) · اللاسلكي (${getEquipmentCustodyLabel(
          shHandover.radioDeviceStatus,
          'ar'
        )})`
      );
    }

    shiftContributions[sh] = {
      shift: sh,
      submittedById: 'system-auto-daily',
      submittedByName: 'تجميع آلي (07:00 ص)',
      submittedAt: nowIso,
      sections: { ...sections },
      notes: shiftNoteParts.join(' | '),
      photos: [],
      completed: true,
    };
  }

  // Compose structured, executive pure-Arabic 24-hour operational digest
  const attendanceLines = SHIFT_ORDER.map((sh) => {
    const a = shiftAttendanceBreakdown[sh];
    const subPart = a.substitute > 0 ? ` / بديل ${a.substitute}` : '';
    return `• ${SHIFT_AR_LABEL[sh]}: حضور ${a.present} (آلي ${a.autoPresent} / يدوي ${a.manualPresent}${subPart}) | غياب ${a.absent} | إجازة مرضية ${a.sickLeave}${
      a.officialLeave > 0 ? ` | إجازة رسمية ${a.officialLeave}` : ''
    }${a.dayOff > 0 ? ` | راحة ${a.dayOff}` : ''}`;
  });

  const inspectionSummaryLine =
    cycleInspections.length > 0
      ? `إجمالي الجولات: (${cycleInspections.length}) جولة عبر (${uniqueFloorsInspected.length}) طوابق (${uniqueFloorsInspected.slice(0, 10).join('، ')}${uniqueFloorsInspected.length > 10 ? '...' : ''}) — البنود المطابقة: ${totalCompliantItems} | غير المطابقة: ${totalNonCompliantItems} (نسبة الامتثال: ${overallCompliancePct}%).`
      : 'لم تُسجل جولات تفتيش طوابق خلال هذه الدورة (0 جولات).';

  const incidentSummaryLines =
    cycleIncidentsAndReports.length > 0
      ? [
          `إجمالي البلاغات والتقارير: (${cycleIncidentsAndReports.length}) — بلاغات وتقارير سلامة: (${fieldIncidents.length}) | أنظمة الحريق: (${fireMaintenanceReports.length}).`,
          ...cycleIncidentsAndReports.slice(0, 12).map((r, i) => {
            const resolvedMeta = resolveReportCardMetadata(r);
            return `  ${i + 1}. [${resolvedMeta.mainTrackAr}] ${r.title} — الطابق ${r.floor}`;
          }),
        ]
      : ['لا توجد بلاغات ميدانية أو أعطال صيانة أنظمة حريق مسجلة خلال الدورة (0).'];

  const SHIFT_SHORT_AR: Record<ShiftType, string> = {
    morning: 'الصباحية',
    evening: 'المسائية',
    night: 'الليلية',
  };

  const medicalSummaryLines =
    cycleMedicalCases.length > 0
      ? [
          `إجمالي الحالات الإسعافية والطبية: (${cycleMedicalCases.length}) — نقل إسعافي للمستشفى: (${hospitalTransfersCount}) | إسعافات أولية/خدمة طبية بالموقع: (${firstAidCount}).`,
          ...cycleMedicalCases.slice(0, 20).map((mc, i) => {
            const caseLabel = getMedicalCaseTypeLabel(
              mc.medicalCaseType,
              mc.medicalCaseTypeOther,
              'ar',
              mc.medicalCaseLabel
            );
            const patientTypeAr = getPatientTypeLabel(mc.patientType, 'ar');
            const actionLabel = getMedicalActionLabel(mc.actionTaken, 'ar');
            const hospital =
              mc.actionTaken === 'transfer'
                ? ` (${getHospitalLabel(
                    mc.transferDestination,
                    mc.otherHospitalName,
                    'ar'
                  )})`
                : '';
            const shiftTag = SHIFT_SHORT_AR[medicalCaseShiftMap.get(mc.id) || 'morning'];
            return `  ${i + 1}. [${shiftTag}] ${caseLabel} (${patientTypeAr}) — الطابق ${mc.floor}${
              mc.roomOrLocation ? ` (${mc.roomOrLocation})` : ''
            } — ${actionLabel}${hospital}`;
          }),
        ]
      : ['لا توجد حالات إسعافية أو طبية مسجلة خلال الدورة (0).'];

  const handoverSummaryLine =
    cycleHandovers.length > 0 && latestHandover
      ? `عدد محاضر التسليم: (${cycleHandovers.length}) [مؤكدة: ${confirmedHandoversCount}] — آخر حالة عهدة مسجلة: جوال القسم (${getEquipmentCustodyLabel(
          latestHandover.departmentMobileStatus,
          'ar'
        )}) | جهاز اللاسلكي (${getEquipmentCustodyLabel(
          latestHandover.radioDeviceStatus,
          'ar'
        )}).`
      : 'لم تُسجل محاضر تسليم عهدة ووردية خلال هذه الدورة (0).';

  const generalNotes = [
    `ملخص التجميع الآلي لدورة العمليات اليومية (${targetDate} — من 07:00 ص حتى 06:59 ص بتوقيت مكة المكرمة):`,
    '',
    `1. تحضير الورديات (إجمالي الحضور: ${totalPresent} | غياب: ${totalAbsent} | إجازة مرضية: ${totalSickLeave}${totalOfficialLeave > 0 ? ` | إجازة رسمية: ${totalOfficialLeave}` : ''}):`,
    ...attendanceLines,
    '',
    `2. جولات تفتيش الطوابق:`,
    `• ${inspectionSummaryLine}`,
    '',
    `3. البلاغات وصيانة أنظمة الحريق:`,
    ...incidentSummaryLines.map((l) => (l.startsWith('  ') ? l : `• ${l}`)),
    '',
    `4. الحالات الإسعافية والطبية:`,
    ...medicalSummaryLines.map((l) => (l.startsWith('  ') ? l : `• ${l}`)),
    '',
    `5. تسليم العهدة والوردية (جوال القسم واللاسلكي):`,
    `• ${handoverSummaryLine}`,
  ].join('\n');

  return {
    id: reportId,
    reportNumber: reportId,
    date: targetDate,
    shift: 'night',
    isConsolidatedFullDay: true,
    completedShifts: [...SHIFT_ORDER],
    shiftContributions,
    autoRoutedAt: nowIso,
    supervisorId: 'system-auto-daily',
    supervisorName: 'التجميع الآلي لعمليات السلامة (24 ساعة)',
    submittedAt: nowIso,
    updatedAt: nowIso,
    status: 'pending_manager',
    supervisorApproved: false,
    sections,
    axesSnapshot: activeAxes,
    generalNotes,
    photos: [],
  };
}
