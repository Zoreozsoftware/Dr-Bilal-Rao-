export type UserRole =
  | 'doctor'
  | 'staff'
  | 'owner_admin'
  | 'receptionist'
  | 'pharmacy_staff'
  | 'finance_staff'
  | 'pending';

export type StaffStatus = 'active' | 'inactive' | 'pending';
export type ThemeMode = 'light' | 'dark';
export type AccentTheme = 'sky' | 'cobalt' | 'slate';
export type CurrencyCode = 'PKR' | 'USD' | 'GBP' | 'AED';
export type Gender = 'male' | 'female' | 'other';
export type PatientCategory = 'OPD' | 'Chronic';
export type PatientStatus = 'active' | 'archived';
export type TokenSource = 'walk_in' | 'offline' | 'online_qr';
export type TokenStatus = 'waiting' | 'in_consultation' | 'completed' | 'cancelled';
export type CaseType = 'acute' | 'chronic' | 'follow_up';
export type ConsultationStatus = 'draft' | 'finalised';
export type FollowUpStatus = 'upcoming' | 'due' | 'overdue' | 'completed' | 'rescheduled';
export type RemedyForm = 'globules' | 'dilution' | 'mother_tincture' | 'trituration' | 'syrup' | 'drops';
export type StockMovementType = 'in' | 'out' | 'adjustment';
export type InvoiceStatus = 'unpaid' | 'partial' | 'paid' | 'void';
export type PaymentMethod = 'cash' | 'bank_transfer' | 'card' | 'easypaisa' | 'jazzcash';
export type ExpenseCategory = 'rent' | 'utilities' | 'remedies' | 'salaries' | 'maintenance' | 'other';
export type AppointmentStatus = 'pending' | 'contacted' | 'booked' | 'closed';
export type AccessTokenScope = 'visit_summary' | 'prescription_view';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'daniscalaris@gmail.com';

export const LIMITS = {
  idMax: 128,
  nameMax: 120,
  shortTextMax: 60,
  phoneMax: 40,
  addressMax: 300,
  notesMax: 2000,
  adviceMax: 1000,
  maxDoctors: 6,
  maxScheduleDays: 7,
  maxPrescriptionItems: 25,
  maxInvoiceLineItems: 25,
} as const;

export interface DoctorPublicCard {
  name: string;
  designation: string;
  credentials: string;
  bio: string;
  availability: string;
}

export interface ScheduleDay {
  day: string;
  hours: string;
  status: 'open' | 'appointment' | 'closed';
}

export interface PublicClinicProfile {
  clinicName: string;
  tagline: string;
  intro: string;
  phone: string;
  whatsapp: string;
  address: string;
  mapUrl: string;
  portalGuidance: string;
  disclaimer: string;
  privacyNotice: string;
  doctors: DoctorPublicCard[];
  weeklySchedule: ScheduleDay[];
  updatedAt?: unknown;
  updatedBy: string;
}

export interface ClinicSettings {
  clinicName: string;
  timezone: string;
  currency: CurrencyCode;
  defaultConsultationFeeMinor: number;
  defaultLowStockThreshold: number;
  prescriptionHeader: string;
  prescriptionFooter: string;
  autoDeductStockOnPrescription: boolean;
  updatedAt?: unknown;
  updatedBy: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: StaffStatus;
  themeMode: ThemeMode;
  accentTheme: AccentTheme;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StaffDirectoryEntry {
  uid: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  updatedAt?: unknown;
}

export interface AppointmentRequest {
  id: string;
  fullName: string;
  phone: string;
  preferredDay: string;
  preferredTime: string;
  reason: string;
  status: AppointmentStatus;
  convertedPatientId?: string;
  convertedTokenId?: string;
  createdAt?: unknown;
}

export interface Patient {
  id: string;
  patientCode: string;
  fullName: string;
  age: number;
  dob: string;
  gender: Gender;
  phone: string;
  address: string;
  category: PatientCategory;
  guardianName: string;
  guardianPhone: string;
  status: PatientStatus;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OpdToken {
  id: string;
  clinicDate: string;
  tokenNumber: number;
  patientId: string;
  patientCode: string;
  patientName: string;
  source: TokenSource;
  status: TokenStatus;
  practitionerId: string;
  practitionerName: string;
  issueNote: string;
  consultationId: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PrescriptionItem {
  remedyId?: string;
  name: string;
  potency: string;
  dosage: string;
  duration: string;
  frequency: string;
  instructions: string;
}

export interface Consultation {
  id: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  tokenId: string;
  practitionerId: string;
  practitionerName: string;
  visitDate: string;
  caseType: CaseType;
  templateName: string;
  bp: string;
  pulse: string;
  temperature: string;
  weight: string;
  complaints: string;
  clinicalProgress: string;
  status: ConsultationStatus;
  clinicalNotes: string;
  dietaryAdvice: string;
  followUpDate: string;
  feeMinor: number;
  paidMinor: number;
  dueMinor: number;
  version: number;
  prescriptionItems: PrescriptionItem[];
  invoiceId?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

/**
 * Staff-readable prescription document stored separately from /consultations
 * so private clinicalNotes, complaints, vitals, and fees stay strictly Doctor-only.
 */
export interface PrescriptionRecord {
  id: string;
  consultationId: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  tokenId: string;
  practitionerId: string;
  practitionerName: string;
  visitDate: string;
  caseType: CaseType;
  status: ConsultationStatus;
  dietaryAdvice: string;
  followUpDate: string;
  version: number;
  prescriptionItems: PrescriptionItem[];
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PageResult<T> {
  items: T[];
  lastCursor: unknown;
  hasMore: boolean;
}

export interface PrescriptionVersion {
  id: string;
  version: number;
  reason: string;
  prescriptionItems: PrescriptionItem[];
  dietaryAdvice: string;
  clinicalNotes: string;
  editorId: string;
  editorName: string;
  createdAt?: unknown;
}

export interface FollowUp {
  id: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  consultationId: string;
  lastVisitDate: string;
  dueDate: string;
  status: FollowUpStatus;
  outcome: string;
  assignedUserId: string;
  assignedUserName: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Remedy {
  id: string;
  name: string;
  potency: string;
  form: RemedyForm;
  unit: string;
  quantity: number;
  lowStockThreshold: number;
  active: boolean;
  notes: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StockMovement {
  id: string;
  remedyId: string;
  remedyName: string;
  potency: string;
  type: StockMovementType;
  quantityDelta: number;
  previousQty: number;
  newQty: number;
  reason: string;
  actorId: string;
  actorName: string;
  createdAt?: unknown;
}

export interface InvoiceLineItem {
  description: string;
  quantity: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
}

export interface Invoice {
  id: string;
  invoiceNumber: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  invoiceDate: string;
  lineItems: InvoiceLineItem[];
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  paidMinor: number;
  dueMinor: number;
  status: InvoiceStatus;
  notes: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Payment {
  id: string;
  invoiceId: string;
  invoiceNumber: string;
  patientId: string;
  patientName: string;
  amountMinor: number;
  method: PaymentMethod;
  reference: string;
  paymentDate: string;
  recordedBy: string;
  recordedByName: string;
  createdAt?: unknown;
}

export interface Expense {
  id: string;
  category: ExpenseCategory;
  amountMinor: number;
  expenseDate: string;
  description: string;
  paymentMethod: PaymentMethod;
  recordedBy: string;
  recordedByName: string;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  action: string;
  entity: string;
  entityId: string;
  summary: string;
  createdAt?: unknown;
}

export interface PatientAccessToken {
  id: string;
  patientId: string;
  patientCode: string;
  tokenHash: string;
  scope: AccessTokenScope;
  expiresAt: string;
  revoked: boolean;
  createdBy: string;
  createdAt?: unknown;
}

export const ROLE_LABELS: Record<UserRole, string> = {
  owner_admin: 'Doctor',
  doctor: 'Doctor',
  staff: 'Staff',
  receptionist: 'Staff',
  pharmacy_staff: 'Staff',
  finance_staff: 'Staff',
  pending: 'Pending Approval',
};

export const DEFAULT_PUBLIC_CLINIC: PublicClinicProfile = {
  clinicName: 'DR. Bilal Rao',
  tagline: 'Classical homoeopathic care with structured clinical records.',
  intro:
    'DR. Bilal Rao provides individualised homoeopathic consultation and follow-up care in a calm, record-driven clinical environment. Official doctor credentials, clinic address, and contact details are managed directly by the clinic administrator in Settings.',
  phone: 'TBD — Configure in Settings',
  whatsapp: '',
  address: 'Clinic street address to be confirmed in Settings',
  mapUrl: '',
  portalGuidance:
    'Private patient records are never exposed on public or guessable URLs. If your clinician issues a time-limited, revocable QR or portal link, open it directly from your printed summary card. For copies of records or follow-up dates, contact the clinic reception.',
  disclaimer:
    'Information on this website is for clinic orientation and scheduling only. It does not constitute automated diagnosis or emergency medical advice. Please seek urgent emergency care for acute life-threatening symptoms.',
  privacyNotice:
    'Patient information submitted through appointment requests is used solely to coordinate scheduling. Clinical records, prescriptions, and billing entries are stored behind role-based access controls.',
  doctors: [
    {
      name: 'Dr. Bilal Rao (Details TBD)',
      designation: 'Lead Practitioner — To Be Confirmed',
      credentials: 'Verified qualifications configurable in Settings',
      bio: 'Replace this placeholder biography with the approved doctor profile, registration details, and areas of homoeopathic practice in Settings.',
      availability: 'Schedule configurable in Settings',
    },
  ],
  weeklySchedule: [
    { day: 'Monday', hours: 'Hours TBD', status: 'open' },
    { day: 'Tuesday', hours: 'Hours TBD', status: 'open' },
    { day: 'Wednesday', hours: 'Hours TBD', status: 'open' },
    { day: 'Thursday', hours: 'Hours TBD', status: 'open' },
    { day: 'Friday', hours: 'Hours TBD', status: 'appointment' },
    { day: 'Saturday', hours: 'Hours TBD', status: 'open' },
    { day: 'Sunday', hours: 'Closed', status: 'closed' },
  ],
  updatedBy: 'system-default',
};

export const DEFAULT_CLINIC_SETTINGS: ClinicSettings = {
  clinicName: 'DR. Bilal Rao',
  timezone: 'Asia/Karachi',
  currency: 'PKR',
  defaultConsultationFeeMinor: 100000, // PKR 1,000.00
  defaultLowStockThreshold: 10,
  prescriptionHeader: 'DR. Bilal Rao — Homoeopathic Clinic',
  prescriptionFooter: 'Keep remedies away from strong odours and direct sunlight. Follow dosage instructions carefully.',
  autoDeductStockOnPrescription: false,
  updatedBy: 'system-default',
};

export const CONSULTATION_TEMPLATES: {
  name: string;
  caseType: CaseType;
  complaints: string;
  dietaryAdvice: string;
  items: PrescriptionItem[];
}[] = [
  {
    name: 'Seasonal Respiratory Care',
    caseType: 'acute',
    complaints: 'Coryza, sneezing, throat irritation — verify exact modalities with patient.',
    dietaryAdvice: 'Warm liquids, avoid chilled beverages and strong aromatic spices during remedy dosing.',
    items: [
      {
        name: 'Arsenicum Album',
        potency: '30C',
        dosage: '4 globules',
        duration: '5 days',
        frequency: 'TID',
        instructions: 'Dissolve under tongue 30 minutes before meals.',
      },
    ],
  },
  {
    name: 'Digestive Discomfort',
    caseType: 'acute',
    complaints: 'Bloating, acidity, irregular appetite — record onset and aggravations.',
    dietaryAdvice: 'Light freshly cooked meals, avoid late heavy dinners, limit caffeine.',
    items: [
      {
        name: 'Nux Vomica',
        potency: '200C',
        dosage: '4 globules',
        duration: '3 days',
        frequency: 'OD (Night)',
        instructions: 'Take at bedtime on a clean palate.',
      },
    ],
  },
  {
    name: 'Constitutional Follow-Up',
    caseType: 'follow_up',
    complaints: 'Review prior symptom trajectory, energy, sleep, and mental-emotional response.',
    dietaryAdvice: 'Maintain regular sleep and hydration; avoid coffee/mint 20 min before and after dosing.',
    items: [],
  },
];
