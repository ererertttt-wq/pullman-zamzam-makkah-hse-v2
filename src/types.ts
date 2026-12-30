export type Language = 'ar' | 'en';

export type UserRole =
  | 'manager'
  | 'deputy_manager'
  | 'lead_supervisor'
  | 'supervisor'
  | 'safety_monitor'
  | 'officer';

export function isManagerTier(role: UserRole): boolean {
  return role === 'manager' || role === 'deputy_manager';
}

export function isSupervisorTier(role: UserRole): boolean {
  return (
    role === 'manager' ||
    role === 'deputy_manager' ||
    role === 'lead_supervisor' ||
    role === 'supervisor'
  );
}

export function isOperationsTier(role: UserRole): boolean {
  return role === 'safety_monitor' || role === 'officer';
}

export type ReportCategory = 'report' | 'incident' | 'inspection';

export type SeverityLevel = 'low' | 'medium' | 'high' | 'critical';

export type ShiftType = 'morning' | 'evening' | 'night';

export type WeekdayKey =
  | 'saturday'
  | 'sunday'
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday';

export type WorkflowStatus =
  | 'open'
  | 'completed_by_staff'
  | 'pending_supervisor'
  | 'pending_manager'
  | 'returned'
  | 'approved'
  | 'approved_by_supervisor'
  | 'cancelled';

export interface HotelAreaOption {
  value: string;
  ar: string;
  en: string;
}

export type DailyAxisIconKey =
  | 'warehouse'
  | 'building'
  | 'file'
  | 'door'
  | 'lightbulb'
  | 'signpost'
  | 'shield'
  | 'wrench';

export interface DailyInspectionAxis {
  key: string;
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
  iconKey?: DailyAxisIconKey;
  order: number;
}

export type RouteId =
  | 'dashboard'
  | 'kpi'
  | 'inspections'
  | 'tasks'
  | 'reports'
  | 'reports_archive'
  | 'medical_cases'
  | 'shift_attendance'
  | 'shift_handover'
  | 'supervisor_daily_report'
  | 'supervisor_review'
  | 'final_reports'
  | 'employee_performance'
  | 'oversight'
  | 'floors'
  | 'users'
  | 'incident_investigation'
  | 'risk_assessment'
  | 'active_works'
  | 'elevator_reports'
  | 'admin_minutes';

export interface UserAccount {
  id: string;
  loginId: string;
  username?: string;
  email?: string;
  pin: string;
  name: string;
  nameAr?: string;
  nameEn?: string;
  role: UserRole;
  roles?: UserRole[];
  department: string;
  assignedShift?: ShiftType;
  defaultShift?: ShiftType;
  shiftFrom?: string;
  shiftTo?: string;
  shiftHours?: { from: string; to: string };
  weeklyRestDays?: WeekdayKey[];
  isCore?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type NoteDeliveryChannel =
  | 'messagebox'
  | 'whatsapp'
  | 'messagebox_whatsapp'
  | 'not_sent';

export type ReportLocationType =
  | 'floor_corridor'
  | 'guest_room'
  | 'admin_department'
  | 'warehouse_mep';

export type UnifiedWorkflowTrack =
  | 'report_issue'
  | 'inspection_status'
  | 'fire_maintenance';

export type FireSystemComponentKey =
  | 'smoke_detector'
  | 'fire_sprinklers'
  | 'manual_call_point'
  | 'alarm_bell'
  | 'fire_extinguisher'
  | 'fire_hose_reel'
  | 'fire_door'
  | 'fire_alarm_panel'
  | 'emergency_lighting'
  | 'fire_pumps_valves'
  | 'other_component';

export type ReportReceiverKey =
  | 'al_burj'
  | 'fire_department'
  | 'maintenance'
  | 'housekeeping'
  | 'safety';

export type ExecutingPartyKey =
  | 'al_burj_company'
  | 'fire_department'
  | 'hotel_maintenance'
  | 'housekeeping'
  | 'saudi_services';

export type UnifiedActionStatus =
  | 'open'
  | 'in_progress'
  | 'resolved'
  | 'repair'
  | 'follow_up';

export interface UnifiedWorkflowPayload {
  workflowTrack: UnifiedWorkflowTrack;
  locationType?: ReportLocationType;
  fireComponent?: FireSystemComponentKey;
  fireComponentOther?: string;
  inspectionReference?: string;
  reportReceiver: ReportReceiverKey;
  executingParty: ExecutingPartyKey;
  actionStatus: UnifiedActionStatus;
  deliveryChannel?: NoteDeliveryChannel;
  automatedDispatchMessage: string;
  automatedDispatchSentAt?: string;
}

export interface CustomDailyChecklistItem {
  id: string;
  ar: string;
}

export interface CustomReportTypeOption {
  key: string;
  labelAr: string;
  workflowTrack: UnifiedWorkflowTrack;
  category: ReportCategory;
}

export interface CustomFireComponentOption {
  labelAr: string;
  key: FireSystemComponentKey;
}

export interface CustomImmediateActionOption {
  labelAr: string;
  actionStatus: UnifiedActionStatus;
}

export interface CustomResponsibleDeptOption {
  labelAr: string;
  executingParty: ExecutingPartyKey;
  receiver: ReportReceiverKey;
}

export interface CustomObservationCategoryOption {
  id: string;
  labelAr: string;
  details: string[];
}

export interface ReportBuilderConfig {
  configVersion?: number;
  dailyChecklistItems: CustomDailyChecklistItem[];
  reportTypes: CustomReportTypeOption[];
  observationCategories: CustomObservationCategoryOption[];
  safetyFollowupCategories?: CustomObservationCategoryOption[];
  firstAidComprehensiveLocations?: string[];
  observationChipsByType: Record<string, string[]>;
  fireComponentChips: CustomFireComponentOption[];
  fireFaultChips: string[];
  fireFaultsByComponent?: Record<string, string[]>;
  immediateActionChips: CustomImmediateActionOption[];
  responsibleDeptChips: CustomResponsibleDeptOption[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface StoredInspectionChecklistItem {
  id: string;
  ar: string;
  en: string;
}

export interface StoredInspectionTemplate {
  id: string;
  ar: string;
  en: string;
  descAr: string;
  descEn: string;
  defaultAreaValue: string;
  defaultTitleAr: string;
  defaultTitleEn: string;
  items: StoredInspectionChecklistItem[];
}

export interface InspectionTemplatesConfig {
  templates: StoredInspectionTemplate[];
  guestRoomsChecklistItems: StoredInspectionChecklistItem[];
  corridorsChecklistItems: StoredInspectionChecklistItem[];
  updatedAt?: string;
  updatedBy?: string;
}

export type ApprovalStampVariant = 'preparer' | 'supervisor' | 'executive';

export interface OfficialApprovalStamp {
  variant: ApprovalStampVariant;
  approverId: string;
  approverName: string;
  approverTitleAr: string;
  approverTitleEn: string;
  statusLabelAr: string;
  statusLabelEn: string;
  stampedAt: string; // YYYY-MM-DD HH:mm
  isoTimestamp?: string;
}

export interface ReportUpdateLogEntry {
  id: string;
  action: string;
  actorId: string;
  actorName: string;
  actorRoleAr: string;
  timestamp: string;
  riyadhTimestamp: string;
  note?: string;
  batchCount?: number;
}

export type ReportApprovalTrack = 'routine' | 'emergency_entrapment';

export interface HseReport {
  id: string;
  category: ReportCategory;
  approvalTrack?: ReportApprovalTrack;
  inspectionTemplate?: string;
  title: string;
  floor: string;
  locationZone?: string;
  locationType?: ReportLocationType;
  area: string;
  severity: SeverityLevel;
  riskLevel?: SeverityLevel;
  status: WorkflowStatus;
  notes: string;
  immediateAction?: string;
  responsibleDept?: string;
  photos: string[];
  createdById: string;
  createdByLoginId?: string;
  createdByName: string;
  createdAt: string;
  updatedAt?: string;
  supervisorNotes: string;
  supervisorSignature?: string;
  reviewedById?: string;
  reviewedByLoginId?: string;
  reviewedByName: string;
  reviewedAt: string;
  supervisorApprovedAt?: string;
  approvedAt?: string;
  managerNotified: boolean;
  managerNotifiedAt: string;
  managerSignature?: string;
  managerNotes?: string;
  managerApprovedBy?: string;
  managerApprovedAt?: string;
  managerReturnedAt?: string;
  managerReturnedBy?: string;
  locked?: boolean;
  unlockedById?: string;
  unlockedByName?: string;
  unlockedAt?: string;
  cancelledAt?: string;
  cancelledById?: string;
  cancelledByName?: string;
  cancellationReason?: string;
  preparerStamp?: OfficialApprovalStamp;
  supervisorStamp?: OfficialApprovalStamp;
  managerStamp?: OfficialApprovalStamp;
  deliveryChannel?: NoteDeliveryChannel;
  // Reports & Fire System Maintenance Workflow
  workflowTrack?: UnifiedWorkflowTrack;
  fireComponent?: FireSystemComponentKey;
  fireComponentOther?: string;
  inspectionReference?: string;
  reportReceiver?: ReportReceiverKey;
  executingParty?: ExecutingPartyKey;
  actionStatus?: UnifiedActionStatus;
  automatedDispatchMessage?: string;
  automatedDispatchSentAt?: string;
  updateHistory?: ReportUpdateLogEntry[];
  investigationData?: IncidentInvestigationData;
}

export type IncidentInvestigationCategory =
  | 'guest'
  | 'staff'
  | 'visitor'
  | 'property_damage';

export type IncidentPpeStatus = 'yes' | 'no' | 'not_applicable';

export type IncidentAreaManagerStatus =
  | 'present_on_site'
  | 'contacted_by_phone'
  | 'not_present';

export interface IncidentWitnessEntry {
  name: string;
  phone: string;
  role: string;
}

export interface IncidentInvestigationData {
  /** Dynamic category selector: نزيل | موظف | زائر | تلفيات منشأة */
  incidentCategory: IncidentInvestigationCategory;

  /** Section 1: معلومات عامة عن الحادثة */
  incidentDate: string; // YYYY-MM-DD (Asia/Riyadh)
  incidentTime: string; // HH:mm (Asia/Riyadh)
  incidentType?: string; // نوع الحادث
  linkedMedicalCaseId?: string; // ربط بحالة إسعافية (اختياري)
  facilityType?: string; // نوع الموقع / المرفق
  locationZone?: 'Zone 1' | 'Zone 2'; // Zone للغرف الفنية
  incidentLocation: string;
  responsibleDepartment: string;

  /** Section 2: بيانات الشخص المصاب (automatically omitted when incidentCategory === 'property_damage') */
  injuredFullName?: string;
  roomNumber?: string; // Guest only
  nationality?: string; // Guest / Visitor
  contactPhone?: string;
  dutyManagerFrontOfficeNotified?: boolean; // Guest only
  employeeId?: string; // Staff only
  employeeDepartment?: string; // Staff only
  ppeWorn?: IncidentPpeStatus; // Staff only
  hrNotified?: boolean; // Staff only
  injuryType?: string;
  firstAidOnSite?: boolean;
  externalAmbulanceCalled?: boolean;
  transferredToHospital?: boolean;
  hospitalName?: string;

  /** Property Damage specific details (shown when incidentCategory === 'property_damage') */
  propertyDamageSummary?: string;
  damagedAssetArea?: string;
  responsibleOrCausingParty?: string;

  /** Section 3: بيانات الشهود (إن وجد) — up to 3 witnesses */
  witnesses: IncidentWitnessEntry[];
  /** Section 3 (optional): أقوال مسؤول المكان */
  areaManagerStatus?: IncidentAreaManagerStatus;
  areaManagerName?: string;
  areaManagerRoleDept?: string;
  areaManagerStatement?: string;

  /** Section 4: وصف الحادث والأدلة */
  detailedDescription: string;
  cctvAvailable: boolean;
  sitePhotosAvailable: boolean;
  sitePhotosCount: number;
  otherEvidence?: string;
  warningSignsPresent: boolean;

  /** Section 5: تحليل الأسباب الجذرية */
  directCause: string;
  rootCause: string;

  /** Section 6: الإجراءات التصحيحية والوقائية */
  immediateAction: string;
  preventiveAction: string;

  /** Section 7: الاعتماد والتوقيع */
  preparerName: string;
  preparerRoleAr: string;
  preparedDateMakkah: string;
  supervisorVerifiedBy?: string;
  supervisorVerifiedAt?: string;
  supervisorSignature?: string;
  managerApprovedBy?: string;
  managerApprovedAt?: string;
  managerSignature?: string;
}

export interface TaskAssigneeConfirmation {
  name: string;
  confirmed: boolean;
  confirmedAt?: string;
  executionNote: string;
}

export type InspectionFrequencyKey = 'daily' | 'weekly' | 'monthly';

export type EscapeMapStatus = 'OK' | 'battery' | 'X';
export type RoomPhoneStatus = 'OK' | 'X';

export interface RoomMapEntry {
  map: EscapeMapStatus;
  phone: RoomPhoneStatus;
  checkedAt?: string;
  checkedAtRiyadh?: string;
  checkedById?: string;
  checkedByName?: string;
  approvedById?: string;
  approvedByName?: string;
  approvedAt?: string;
  taskId?: string;
  note?: string;
  source?: 'vacant_quick_check' | 'task' | 'supervisor';
  supervisorConfirmStatus?: 'pending_supervisor' | 'confirmed';
}

export interface FloorRoomMapDoc {
  floor: string;
  rooms: Record<string, RoomMapEntry>;
  updatedAt: string;
  updatedById?: string;
  updatedByName?: string;
}

export interface RoomMapCheckTaskMeta {
  floor: string;
  roomNumbers: string[];
  completedResults?: Record<
    string,
    { map: EscapeMapStatus; phone: RoomPhoneStatus }
  >;
}

export interface HseTask {
  id: string;
  title: string;
  inspectionFrequency?: InspectionFrequencyKey;
  floor: string;
  floors?: string[];
  locationZone?: string;
  area: string;
  priority: SeverityLevel;
  shift?: ShiftType;
  dueDate: string;
  instructions: string;
  deliveryChannel?: NoteDeliveryChannel;
  assignedToId: string;
  assignedToName: string;
  assignedToIds?: string[];
  assignedToNames?: string[];
  assigneeConfirmations?: Record<string, TaskAssigneeConfirmation>;
  status: WorkflowStatus;
  startedAt?: string;
  startedByIds?: string[];
  isAutoDistributed?: boolean;
  autoDistributionKey?: string;
  autoTaskTemplateId?: string;
  taskKind?: 'risk_assessment' | 'general';
  linkedAssessmentId?: string;
  roomMapCheckTask?: RoomMapCheckTaskMeta;
  completionNotes: string;
  photos: string[];
  supervisorNotes: string;
  reviewedById?: string;
  reviewedByLoginId?: string;
  reviewedByName: string;
  reviewedAt?: string;
  approvedAt?: string;
  managerNotes?: string;
  managerApprovedBy?: string;
  managerApprovedAt?: string;
  locked?: boolean;
  supervisorStamp?: OfficialApprovalStamp;
  managerStamp?: OfficialApprovalStamp;
  createdAt: string;
  updatedAt?: string;
}

export interface HseNotification {
  id: string;
  targetRole?: UserRole;
  targetUserId?: string;
  targetUserIds?: string[];
  recipientIds?: string[];
  isGlobalEmergency?: boolean;
  targetRoute?: RouteId;
  reportId?: string;
  medicalCaseId?: string;
  performanceAlertId?: string;
  type?: 'attendance' | 'medical' | 'performance' | 'operational';
  priority?: 'urgent' | 'normal';
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  read: boolean;
  readByUserIds?: string[];
  createdAt: string;
}

export type AttendanceStatus =
  | 'auto_present'
  | 'manual_present'
  | 'substitute'
  | 'absent'
  | 'unmarked'
  | 'present'
  | 'official_leave'
  | 'sick_leave'
  | 'day_off';

export type AttendanceVerificationMethod = 'auto_login' | 'manual';

export interface ShiftAttendanceEntry {
  userId: string;
  loginId?: string;
  userName: string;
  userRole: UserRole;
  status: AttendanceStatus;
  shiftFrom?: string;
  shiftTo?: string;
  checkInAt?: string;
  checkInTimeLabel?: string;
  verificationMethod?: AttendanceVerificationMethod;
  reason?: string;
  notes?: string;
  markedById?: string;
  markedByName?: string;
}

export interface ShiftAttendanceSummary {
  total: number;
  present: number;
  substitute?: number;
  autoPresent?: number;
  manualPresent?: number;
  absent: number;
  officialLeave: number;
  sickLeave: number;
  dayOff?: number;
}

export interface ShiftAttendanceRecord {
  id: string;
  shift: ShiftType;
  date: string;
  supervisorId: string;
  supervisorName: string;
  submittedAt: string;
  updatedAt?: string;
  updatedBy?: string;
  entries: ShiftAttendanceEntry[];
  summary: ShiftAttendanceSummary;
  notes?: string;
  editedById?: string;
  editedByName?: string;
  editedAt?: string;
  managerApprovedAt?: string;
  managerApprovedBy?: string;
  managerApprovedById?: string;
  locked?: boolean;
  unlockedById?: string;
  unlockedByName?: string;
  unlockedAt?: string;
}

export type EquipmentCustodyStatus = 'operational' | 'issue' | 'missing';

export type ShiftHandoverStatus = 'pending_receiver' | 'confirmed';

export interface ShiftHandoverRecord {
  id: string;
  date: string;
  time: string;
  shift: ShiftType;
  /** Canonical shared shift identifier (`YYYY-MM-DD__shift`) linking handover to the shift/team */
  shiftKey?: string;
  /** Normalized employee IDs / badge loginIds on the outgoing shift roster for team continuity */
  shiftRosterIds?: string[];
  /** Receiving (incoming) shift type for team-level continuity if designated receiver is absent */
  receivingShift?: ShiftType;
  /** Operational date (YYYY-MM-DD) of the receiving shift */
  receivingShiftDate?: string;
  /** Normalized employee IDs / badge loginIds on the receiving shift roster */
  receivingShiftRosterIds?: string[];
  /** Employee badge ID (`loginId`) of Outgoing Staff / Sender */
  senderId: string;
  senderUserId?: string;
  senderName: string;
  /** Employee badge ID (`loginId`) of Incoming Staff / Designated Receiver */
  receiverId: string;
  receiverUserId?: string;
  receiverName: string;
  /** Optional actual confirmer when a receiving-shift teammate confirms for continuity */
  confirmedById?: string;
  confirmedByName?: string;
  departmentMobileStatus: EquipmentCustodyStatus;
  departmentMobileNote?: string;
  radioDeviceStatus: EquipmentCustodyStatus;
  radioDeviceNote?: string;
  otherEquipmentNotes?: string;
  medicalCasesCount: number;
  medicalCasesSummary: string;
  handledEvents: string;
  generalNotes: string;
  presentStaffCount?: number;
  autoPresentStaffCount?: number;
  manualPresentStaffCount?: number;
  completedInspectionsCount?: number;
  completedTasksCount?: number;
  completedMapChecksCount?: number;
  netShiftTasksCount?: number;
  approvedShiftTasksCount?: number;
  pendingApprovalShiftTasksCount?: number;
  pendingApprovalSummary?: string;
  shiftComplianceRate?: number;
  hotelOngoingWorkSummary?: string;
  p11OngoingSummary?: string;
  /** Snapshot of open Active Works ("الأعمال الجارية") handed over to the incoming shift */
  openActiveWorks?: ActiveWorkHandoverSnapshot[];
  senderSignature?: string;
  senderSignedAt: string;
  receiverSignature?: string;
  receiverConfirmedAt?: string;
  status: ShiftHandoverStatus;
  createdAt: string;
  updatedAt?: string;
}

export interface SupervisorSectionItem {
  status: 'compliant' | 'non_compliant';
  notes: string;
}

export interface DailyShiftContribution {
  shift: ShiftType;
  submittedById: string;
  submittedByName: string;
  submittedByRole?: UserRole;
  submittedAt: string;
  sections: Record<string, SupervisorSectionItem>;
  notes: string;
  photos: string[];
  completed: boolean;
  preparerStamp?: OfficialApprovalStamp;
}

export interface SupervisorDailyReport {
  id: string;
  reportNumber?: string;
  date: string;
  shift: ShiftType;
  isConsolidatedFullDay?: boolean;
  completedShifts?: ShiftType[];
  shiftContributions?: Partial<Record<ShiftType, DailyShiftContribution>>;
  autoRoutedAt?: string;
  supervisorId: string;
  supervisorName: string;
  submittedAt: string;
  updatedAt?: string;
  status: WorkflowStatus;
  sections: Record<string, SupervisorSectionItem>;
  axesSnapshot?: DailyInspectionAxis[];
  generalNotes: string;
  photos: string[];
  signature?: string;
  preparerStamp?: OfficialApprovalStamp;
  supervisorApproved?: boolean;
  supervisorTimestamp?: string;
  supervisorReviewedById?: string;
  supervisorReviewedByName?: string;
  supervisorReviewedAt?: string;
  supervisorReviewNotes?: string;
  supervisorSignature?: string;
  supervisorStamp?: OfficialApprovalStamp;
  returnedByName?: string;
  returnedAt?: string;
  returnNotes?: string;
  managerNotes?: string;
  managerApprovedAt?: string;
  managerApprovedBy?: string;
  managerApprovedById?: string;
  managerSignature?: string;
  managerStamp?: OfficialApprovalStamp;
  locked?: boolean;
  unlockedById?: string;
  unlockedByName?: string;
  unlockedAt?: string;
  cancelledAt?: string;
  cancelledById?: string;
  cancelledByName?: string;
  cancellationReason?: string;
  updateHistory?: ReportUpdateLogEntry[];
}

export type MedicalPatientType = 'guest' | 'staff' | 'visitor';

export type MedicalReportingSourceKey =
  | 'hotel_call_center'
  | 'duty_manager'
  | 'hotel_department'
  | 'other';

export type MedicalReportingDepartmentKey =
  | 'reception'
  | 'housekeeping'
  | 'security'
  | 'maintenance'
  | 'restaurants'
  | 'other';

export type MedicalCaseTypeKey =
  | 'fainting_dizziness'
  | 'blood_sugar'
  | 'blood_pressure'
  | 'shortness_of_breath'
  | 'chest_pain'
  | 'injury_wound'
  | 'fall_fracture'
  | 'burn'
  | 'general_fatigue'
  | 'blood_sugar_pressure'
  | 'other';

export type MedicalActionType = 'transfer' | 'first_aid' | 'medical_service';

export type MedicalHealthStatusKey =
  | 'stable_no_transfer'
  | 'stable_recommend_hospital'
  | 'unstable_urgent_transfer'
  | 'critical'
  | 'refused_ambulance_personal_responsibility';

export type MedicalHospitalKey =
  | 'hospital_ajyad'
  | 'hospital_jiwar'
  | 'hospital_king_faisal'
  | 'hospital_al_noor'
  | 'hospital_al_bait'
  | 'hospital_other'
  | 'none';

export interface CustomMedicalCaseCondition {
  id: string;
  labelAr: string;
  legacyKey?: MedicalCaseTypeKey;
  requiresOtherNote?: boolean;
}

export interface CustomMedicalCaseCategory {
  id: string;
  labelAr: string;
  conditions: CustomMedicalCaseCondition[];
}

export interface MedicalCaseTypesConfig {
  schemaVersion?: number;
  categories: CustomMedicalCaseCategory[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface DropdownOptionsConfig {
  schemaVersion?: number;
  medicalCaseTypesConfig: MedicalCaseTypesConfig;
  facilityAreaTypes: string[];
  responsibleDepartments: string[];
  updatedAt?: string;
  updatedBy?: string;
}

export type MedicalPatientGender = 'male' | 'female';

export interface MedicalCase {
  id: string;
  date: string;
  time: string;
  reportingSource?: MedicalReportingSourceKey;
  reportingDepartment?: MedicalReportingDepartmentKey;
  reportingSourceOther?: string;
  patientName: string;
  patientType: MedicalPatientType;
  patientGender?: MedicalPatientGender;
  patientAge?: string;
  patientNationality?: string;
  injuryBodySite?: string;
  medicalCaseCategory?: string;
  medicalCaseLabel?: string;
  medicalCaseType?: MedicalCaseTypeKey;
  medicalCaseTypeOther?: string;
  floor: string;
  roomOrLocation: string;
  caseClassification: SeverityLevel;
  actionTaken: MedicalActionType;
  subActions: string[];
  otherSubActionNote?: string;
  healthStatusAssessment?: MedicalHealthStatusKey;
  transferDestination?: MedicalHospitalKey;
  otherHospitalName?: string;
  redCrescentNotified: boolean;
  details: string;
  photos: string[];
  createdById: string;
  createdByLoginId?: string;
  createdByName: string;
  employeeSignature?: string;
  employeeSignedByName?: string;
  employeeSignedById?: string;
  employeeSignedAt?: string;
  supervisorSignature?: string;
  supervisorSignedByName?: string;
  supervisorSignedById?: string;
  supervisorSignedAt?: string;
  dutyManagerName: string;
  dutyManagerConfirmed?: boolean;
  dutyManagerSignature?: string;
  dutyManagerApprovedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export type PerformanceAlertCategory =
  | 'task_followup'
  | 'safety_violation'
  | 'attendance_punctuality'
  | 'reporting_handover'
  | 'custom';

export type PerformanceAlertSeverity = 'first_notice' | 'formal_warning';

export type PerformanceAlertSource = 'manager_manual' | 'system_auto';

export interface PerformanceAlertMetricsSnapshot {
  roleTrack: 'officer' | 'supervisor';
  complianceScore: number;
  taskCompletionRate?: number;
  unexcusedAbsences?: number;
  lateArrivalsCount?: number;
  supervisoryComplianceRate?: number;
  overdueReportsCount?: number;
  inspectionsCount?: number;
}

export interface PerformanceAlert {
  id: string;
  targetUserId: string;
  targetLoginId?: string;
  targetUserName: string;
  targetUserRole: UserRole;
  category: PerformanceAlertCategory;
  customCategoryLabel?: string;
  severity: PerformanceAlertSeverity;
  source: PerformanceAlertSource;
  incidentDate: string; // YYYY-MM-DD
  evaluationMonth?: string; // YYYY-MM
  titleAr: string;
  titleEn: string;
  description: string;
  issuedById: string;
  issuedByName: string;
  issuedAt: string;
  updatedAt?: string;
  acknowledgedAt?: string;
  acknowledgedById?: string;
  acknowledgedByName?: string;
  complianceScoreAtIssue?: number;
  metricsSnapshot?: PerformanceAlertMetricsSnapshot;
  dispatchedVia?: Array<'in_app' | 'whatsapp' | 'email'>;
}

export type AdminViolationType =
  | 'call_center_no_response'
  | 'unexcused_absence'
  | 'duty_negligence'
  | 'uniform_ppe'
  | 'attendance_delay'
  | 'reporting_violation'
  | 'safety_procedure'
  | 'other';

export type SafetyCallCenterStatus = 'answered' | 'no_answer';

export type AdminMinuteApprovalStage =
  | 'pending_employee'
  | 'pending_supervisor'
  | 'pending_manager'
  | 'approved'
  | 'cancelled';

export interface AdminViolationMinute {
  id: string;
  employeeId: string;
  employeeLoginId: string;
  employeeName: string;
  employeeRole: UserRole;
  employeeDepartment: string;
  employeeShift?: ShiftType;
  violationDate: string; // YYYY-MM-DD
  violationTime?: string; // HH:mm
  shift: ShiftType;
  violationType: AdminViolationType;
  violationTypeLabelAr: string;
  safetyCallCenterExt: '13';
  callCenterStatus: SafetyCallCenterStatus;
  callAttemptTime?: string;
  location: string;
  summary: string;
  deductionPoints: number;
  approvalStage: AdminMinuteApprovalStage;
  status: WorkflowStatus;
  // Stage 1: Employee Acknowledgment & Electronic Signature
  employeeAcknowledgedAt?: string;
  employeeResponseNote?: string;
  employeeSignature?: string;
  // Stage 2: Supervisor Verification & Approval
  supervisorReviewedById?: string;
  supervisorReviewedByName?: string;
  supervisorReviewedAt?: string;
  supervisorVerificationNote?: string;
  supervisorSignature?: string;
  supervisorStamp?: OfficialApprovalStamp;
  // Stage 3: Manager Final Approval & Digital Stamp
  managerApprovedById?: string;
  managerApprovedByName?: string;
  managerApprovedAt?: string;
  managerDecisionNote?: string;
  managerSignature?: string;
  managerStamp?: OfficialApprovalStamp;
  locked?: boolean;
  unlockedById?: string;
  unlockedByName?: string;
  unlockedAt?: string;
  // Soft-void ("سجل ملغى") fields
  cancelledAt?: string;
  cancelledById?: string;
  cancelledByName?: string;
  cancellationReason?: string;
  // Metadata
  createdById: string;
  createdByName: string;
  createdAt: string;
  updatedAt?: string;
}

export interface HseState {
  lang: Language;
  users: UserAccount[];
  deletedUserIds?: string[];
  floors: string[];
  hotelAreas?: HotelAreaOption[];
  dailyInspectionAxes?: DailyInspectionAxis[];
  reports: HseReport[];
  adminMinutes?: AdminViolationMinute[];
  tasks: HseTask[];
  notifications: HseNotification[];
  shiftAttendances?: ShiftAttendanceRecord[];
  shiftHandovers?: ShiftHandoverRecord[];
  supervisorDailyReports?: SupervisorDailyReport[];
  medicalCases?: MedicalCase[];
  performanceAlerts?: PerformanceAlert[];
}

export interface ToastMessage {
  id: string;
  message: string;
  variant: 'success' | 'warning' | 'danger' | 'info';
}

export interface GoogleAccountSession {
  email: string;
  displayName: string;
  photoURL?: string;
  connectedAt: string;
}

export interface EmailDraft {
  to: string;
  subject: string;
  bodyText: string;
  contextLabel?: string;
}

export type CloudSyncStatus = 'synced' | 'syncing' | 'offline' | 'error' | 'quota';

export type StorageSyncMode = 'collections' | 'legacy_fallback' | 'offline';

export interface CloudSyncState {
  status: CloudSyncStatus;
  mode?: StorageSyncMode;
  lastSyncedAt?: string;
  errorMessage?: string;
}

export type RiskScoreValue = 1 | 2 | 3 | 4 | 5;

export type RiskLevel = 'low' | 'medium' | 'high' | 'extreme';

export type RiskAssessmentType =
  | 'routine_activity'
  | 'contractor_work'
  | 'event_season'
  | 'post_incident';

export type RiskControlType =
  | 'elimination'
  | 'substitution'
  | 'engineering_redesign'
  | 'engineering_isolation'
  | 'administrative'
  | 'ppe';

export type RiskExposedGroup = 'guests' | 'staff' | 'contractors' | 'visitors';

export type RiskAssessmentStatus =
  | 'pending_supervisor'
  | 'approved_by_supervisor'
  | 'pending_manager'
  | 'approved_by_manager';

export interface RiskHazardRow {
  id: string;
  categoryKey?: string;
  hazardDescription: string;
  initialLikelihood: RiskScoreValue;
  initialConsequence: RiskScoreValue;
  initialLevel: RiskLevel;
  controlTypes: RiskControlType[];
  lowerControlJustification?: string;
  controlMeasures: string;
  responsiblePerson: string;
  targetDate: string;
  residualLikelihood: RiskScoreValue;
  residualConsequence: RiskScoreValue;
  residualLevel: RiskLevel;
}

export interface RiskAssessmentRecord {
  id: string;
  assessmentType: RiskAssessmentType;
  executionDate: string;
  nextReviewDate: string;
  department: string;
  floor: string;
  areaDetail?: string;
  activityDescription: string;
  assessorId: string;
  assessorName: string;
  assessorRole?: string;
  participants?: string;
  exposedGroups: RiskExposedGroup[];
  selectedHazards: Record<string, string[]>;
  hazardDetails?: Record<string, string>;
  chemicalNameSds?: string;
  hazardRows: RiskHazardRow[];
  highestInitialLevel: RiskLevel;
  highestResidualLevel: RiskLevel;
  overallRiskLevel: RiskLevel;
  reviewControlsEffective: 'yes' | 'no';
  reviewChangesIntroduced: 'yes' | 'no';
  reviewAdditionalNeeded: 'yes' | 'no';
  reviewDetails?: string;
  status: RiskAssessmentStatus;
  requiresManagerApproval: boolean;
  supervisorApprovedById?: string;
  supervisorApprovedByName?: string;
  supervisorApprovedAt?: string;
  supervisorNote?: string;
  managerApprovedById?: string;
  managerApprovedByName?: string;
  managerApprovedAt?: string;
  managerNote?: string;
  managerStamp?: OfficialApprovalStamp;
  linkedTaskId?: string;
  createdById: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export type ActiveWorkStatus =
  | 'in_progress'
  | 'paused'
  | 'completed'
  | 'cancelled';

export interface ActiveWorkTimelineEntry {
  status: ActiveWorkStatus;
  reason: string;
  byId: string;
  byName: string;
  at: string;
}

export interface ActiveWorkRecord {
  id: string;
  floor: string;
  zone?: string;
  workType: string;
  workDetail: string;
  status: ActiveWorkStatus;
  createdById: string;
  createdByName: string;
  createdAt: string;
  lastUpdatedById: string;
  lastUpdatedByName: string;
  updatedAt: string;
  completedAt?: string;
  isCancelled?: boolean;
  cancelledAt?: string;
  cancelledById?: string;
  cancelledByName?: string;
  cancelReason?: string;
  timeline: ActiveWorkTimelineEntry[];
}

export interface ActiveWorkHandoverSnapshot {
  id: string;
  floor: string;
  zone?: string;
  workType: string;
  workDetail: string;
  status: ActiveWorkStatus;
  lastUpdatedByName: string;
  lastUpdatedAt: string;
  lastReason?: string;
}



