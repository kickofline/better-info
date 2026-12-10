export interface MenuLink {
  text: string;
  href: string;
  group: string;
  prog: string;
}

export interface MenuGroup {
  name: string;
  items: MenuLink[];
}

export interface ScheduledCourse {
  seq: string;
  dept: string;
  course: string;
  code: string; // e.g. "CSCI 3103"
  title: string;
  timeSlot: string;
  days: string; // e.g. "MWF", "TTH", "T", "W", "TBA"
  time: string; // e.g. "10:00-10:50"
  room: string;
  instructor: string;
  startMin: number | null;
  endMin: number | null;
  dayCodes: DayCode[];
  credits: number;
}

export type DayCode = 'M' | 'T' | 'W' | 'R' | 'F';

export interface SemesterSchedule {
  semester: string; // e.g. "Fall 2026"
  termLabel: string; // e.g. "Fall Semester"
  dateRange: string; // e.g. "08/25/2026 - 12/17/2026 for 16 weeks"
  startDate: string | null; // YYYY-MM-DD
  endDate: string | null; // YYYY-MM-DD
  totalHours: number;
  courses: ScheduledCourse[];
}

export interface ClassSchedOffering {
  seq: string;
  dept: string;
  course: string;
  code: string;
  title: string;
  maxSeats: number;
  enrolled: number;
  openSeats: number;
  isFull: boolean;
  petitions: number;
  timeSlot: string;
  term: string;
  days: string;
  dayCodes: DayCode[];
  time: string;
  startMin: number | null;
  endMin: number | null;
  room: string;
  instructor: string;
  school: string;
  departmentName: string;
  notes: string[];
  credits: number;
}

export interface ClassSchedPage {
  semesterLabel: string;
  semesterCode: string;
  semesters: Array<{ value: string; label: string; selected: boolean }>;
  currentPage: number;
  totalPages: number;
  offerings: ClassSchedOffering[];
}

export interface DegreePlanSummary {
  smtrck: string;
  href: string;
  degree: string; // BS, BA
  type: string; // Primary, Secondary
  seq: string;
  created: string;
  declared: string;
  major: string;
  catalogYear: string;
  plannedGraduation: string;
  createdBy: string;
}

export type CourseStatus = 'completed' | 'transfer' | 'in_progress' | 'planned' | 'not_required' | 'unplaced';

export interface DegreePlanCourse {
  id: string;
  section: string;
  seq: string;
  dept: string;
  course: string;
  code: string;
  description: string;
  hours: number;
  inferredHours: number;
  grade: string;
  creditFlag: string; // 'T' for transfer
  jrSrFlag: string;
  term: string; // e.g. "Fall 2025", "Spring 2027", ""
  courseLevel: string; // Freshman, Sophomore, Junior, Senior
  status: CourseStatus;
  notes: string[];
  transferSource?: string;
  /** OBU record number (present on Undeclared plans and Edit Planned Semesters) */
  rrn?: string;
  /** Native OBU edit link (present on Undeclared plans) */
  editHref?: string;
}

export interface DegreePlanSectionMeta {
  name: string;
  addHref?: string;
  catCode?: string;
}

export interface DegreePlanDetail {
  smtrck: string;
  studentHeader: string;
  plannedGraduation: string;
  approvalGrid: string;
  nextApprovalLevel: string;
  degree: string;
  major: string;
  minor: string;
  catalogYear: string;
  advisor: string;
  dateDeclared: string;
  sections: string[];
  courses: DegreePlanCourse[];
  isDeclared?: boolean;
  canEditCourses?: boolean;
  canDelete?: boolean;
  sectionMeta?: Record<string, DegreePlanSectionMeta>;
  editSemestersParams?: Record<string, string>;
}

export interface SandboxCustomCourse {
  id: string;
  code: string;
  title: string;
  hours: number;
  term: string;
  section: string;
  courseLevel: string;
  notes?: string;
}

export interface DegreePlanSandboxState {
  /** Maps course.id -> overridden term (e.g. "Fall 2027" or "" for unplaced) */
  movedTerms: Record<string, string>;
  /** Custom or added courses from live CLASSSCHED or manual entry */
  addedCourses: SandboxCustomCourse[];
  /** Maps placeholder course.id (e.g. *Select Course*) -> chosen custom course id or 'obu' */
  filledSlots?: Record<string, string>;
  /** Selected live CLASSSCHED sections (by seq) for the timetable worksheet builder */
  worksheetTerm: string;
  worksheetOfferings: ClassSchedOffering[];
  updatedAt: number;
}

export interface TranscriptCourse {
  flag: string; // 'T' or ''
  dept: string;
  course: string;
  code: string;
  title: string;
  attempted: number;
  earned: number;
  grade: string;
  qualityPoints: number;
}

export interface TranscriptTerm {
  semester: string;
  institution: string;
  termNote: string;
  courses: TranscriptCourse[];
  semesterHoursAttempted: number;
  semesterHoursEarned: number;
  semesterGpa: number;
  obuHoursAttempted: number;
  obuHoursEarned: number;
  obuQualityPoints: number;
  obuGpa: number;
  cumHoursAttempted: number;
  cumHoursEarned: number;
  cumQualityPoints: number;
  cumGpa: number;
  chapelCredits: number;
}

export interface GradeRow {
  seq: string;
  dept: string;
  course: string;
  code: string;
  title: string;
  midTermGrade: string;
  finalGrade: string;
  instructor: string;
  inferredHours: number;
}

export interface GradesData {
  notice: string;
  semester: string;
  rows: GradeRow[];
}

export interface AcademicStatus {
  studentName: string;
  classification: string;
  firstDegree: string;
  secondDegree: string;
  artsAttended: number;
  artsRequired: number;
  artsBreakdown: Array<{ year: string; music: string; art: string; theater: string; survey: string }>;
  honorsEvents: Array<{ semester: string; summary: string }>;
}

export interface SubstitutionItem {
  category: string;
  dept: string;
  course: string;
  code: string;
  title: string;
  substitutionInfo: string;
}

export interface CampusStatus {
  residenceHall: string;
  roomNumber: string;
  roommate: string;
  chapelSeat: string;
  chapelAbsences: number;
  chapelAbsencesAsOf: string;
  chapelCredits: number;
  poBoxNumber: string;
  poBoxCombination: string[];
  wifiName: string;
  wifiPassphrase: string;
}

export interface ProfileContact {
  role: string; // Primary / Secondary
  relation: string;
  name: string;
  address: string;
  phone: string;
  email: string;
  fields: Array<{ label: string; value: string }>;
}

export interface StudentProfile {
  fullName: string;
  preferredName: string;
  campusPhone: string;
  obuBox: string;
  mailingAddress: string;
  email: string;
  extraFields: Array<{ label: string; value: string }>;
  contacts: ProfileContact[];
  residenceHall: string;
  wifiName: string;
  wifiPassphrase: string;
}

export interface FinancialSummary {
  currentBalance: number;
  housingDeposit: number;
  statements: Array<{
    date: string;
    previousBalance: string;
    charges: string;
    credits: string;
    newBalance: string;
    paymentDue: string;
  }>;
}

export interface PreBillLine {
  code: string;
  description: string;
  amount: number;
  category: 'charge' | 'aid' | 'balance';
}

export interface PreBillData {
  statementTitle: string;
  dueLabel: string;
  balanceDue: number;
  totalCharges: number;
  totalAid: number;
  lines: PreBillLine[];
}

export interface JobPosting {
  id: string;
  endDate: string;
  title: string;
  employer: string;
  jobType: string;
  prefClass: string;
  alumConn: boolean;
  website: string;
  contactName: string;
  contactEmail: string;
}

export interface WorkStudyEntryAction {
  label: string;
  href: string;
}

export interface WorkStudyEntry {
  date: string;
  hours: number;
  studentSignoff: string;
  supervisorSignoff: string;
  dateProcessed: string;
  locked: boolean;
  actions: WorkStudyEntryAction[];
}

export interface WorkStudyFormMeta {
  action: string;
  modeValue: string; // "Add", "Change", "Delete"
  dateValue: string;
  hoursValue: string;
  hiddenInputs: Array<{ name: string; value: string }>;
}

export interface WorkStudyHoursData {
  studentId: string;
  studentName: string;
  supervisor: string;
  department: string;
  hoursPaid: number;
  amountPaid: number;
  unpaidHours: number;
  availableHoursToEarn: number;
  availableAmountToEarn: number;
  hoursLeftToWork: number;
  hourlyRate: number | null;
  summaryHref: string;
  prevPageHref: string | null;
  nextPageHref: string | null;
  activeForm: WorkStudyFormMeta | null;
  entries: WorkStudyEntry[];
}

export interface WorkStudySummaryData {
  studentName: string;
  supervisor: string;
  department: string;
  hoursPaid: number;
  amountPaid: number;
  unpaidHours: number;
  availableHoursToEarn: number;
  availableAmountToEarn: number;
  hoursLeftToWork: number;
  hourlyRate: number | null;
  backHref: string;
  rows: Array<{ label: string; hours: number }>;
}
