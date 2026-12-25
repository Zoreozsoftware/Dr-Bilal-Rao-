import {
  collection,
  deleteDoc,
  doc,
  DocumentSnapshot,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AppointmentRequest,
  AppointmentStatus,
  AuditLog,
  ClinicSettings,
  Consultation,
  DEFAULT_CLINIC_SETTINGS,
  DEFAULT_PUBLIC_CLINIC,
  Expense,
  FollowUp,
  Invoice,
  OpdToken,
  PageResult,
  Patient,
  PatientAccessToken,
  Payment,
  PrescriptionRecord,
  PublicClinicProfile,
  Remedy,
  StaffDirectoryEntry,
  StaffStatus,
  StockMovement,
  TokenSource,
  TokenStatus,
  UserProfile,
  UserRole,
} from '../types/clinic';
import { db, handleFirestoreError, OperationType } from './firebase';
import { clampStr, getTodayInTimezone, safeId, sha256Hex } from './utils';

function getMillis(ts: unknown): number {
  return (ts as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
}

export async function writeAuditLog(
  actorId: string,
  actorName: string,
  action: string,
  entity: string,
  entityId: string,
  summary: string
): Promise<void> {
  const id = safeId('aud');
  try {
    await setDoc(doc(db, 'audit_logs', id), {
      actorId: clampStr(actorId, 128),
      actorName: clampStr(actorName || 'Staff', 120),
      action: clampStr(action, 64),
      entity: clampStr(entity, 64),
      entityId: clampStr(entityId, 128),
      summary: clampStr(summary, 400),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Audit log write warning:', err);
  }
}

export async function fetchPublicClinic(): Promise<PublicClinicProfile> {
  try {
    const snap = await getDoc(doc(db, 'public_clinic', 'profile'));
    if (snap.exists()) {
      return snap.data() as PublicClinicProfile;
    }
    return DEFAULT_PUBLIC_CLINIC;
  } catch {
    return DEFAULT_PUBLIC_CLINIC;
  }
}

export async function savePublicClinic(
  profile: Omit<PublicClinicProfile, 'updatedAt' | 'updatedBy'>,
  uid: string,
  actorName: string
): Promise<void> {
  try {
    await setDoc(doc(db, 'public_clinic', 'profile'), {
      clinicName: clampStr(profile.clinicName, 120),
      tagline: clampStr(profile.tagline, 240),
      intro: clampStr(profile.intro, 1200),
      phone: clampStr(profile.phone, 40),
      whatsapp: clampStr(profile.whatsapp, 40),
      address: clampStr(profile.address, 300),
      mapUrl: clampStr(profile.mapUrl, 400),
      portalGuidance: clampStr(profile.portalGuidance, 600),
      disclaimer: clampStr(profile.disclaimer, 800),
      privacyNotice: clampStr(profile.privacyNotice, 800),
      doctors: profile.doctors.slice(0, 6),
      weeklySchedule: profile.weeklySchedule.slice(0, 7),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
    await writeAuditLog(uid, actorName, 'update', 'public_clinic', 'profile', 'Updated public clinic website profile and schedule');
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'public_clinic/profile');
  }
}

export async function fetchClinicSettings(): Promise<ClinicSettings> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'clinic'));
    if (snap.exists()) {
      return snap.data() as ClinicSettings;
    }
    return DEFAULT_CLINIC_SETTINGS;
  } catch {
    return DEFAULT_CLINIC_SETTINGS;
  }
}

export async function saveClinicSettings(
  settings: Omit<ClinicSettings, 'updatedAt' | 'updatedBy'>,
  uid: string,
  actorName: string
): Promise<void> {
  try {
    await setDoc(doc(db, 'settings', 'clinic'), {
      clinicName: clampStr(settings.clinicName, 120),
      timezone: clampStr(settings.timezone || 'Asia/Karachi', 64),
      currency: settings.currency,
      defaultConsultationFeeMinor: Math.max(0, Math.round(settings.defaultConsultationFeeMinor)),
      defaultLowStockThreshold: Math.max(0, Math.round(settings.defaultLowStockThreshold)),
      prescriptionHeader: clampStr(settings.prescriptionHeader, 300),
      prescriptionFooter: clampStr(settings.prescriptionFooter, 400),
      autoDeductStockOnPrescription: Boolean(settings.autoDeductStockOnPrescription),
      updatedAt: serverTimestamp(),
      updatedBy: uid,
    });
    await writeAuditLog(uid, actorName, 'update', 'settings', 'clinic', 'Updated clinic operational settings and defaults');
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'settings/clinic');
  }
}

// -----------------------------------------------------------------------------
// Dashboard Aggregate Counts (accurate beyond 250 docs)
// -----------------------------------------------------------------------------
export interface DashboardCounts {
  totalPatients: number;
  todayTokensCount: number;
  waitingTokensCount: number;
  lowStockCount: number;
}

export async function fetchDashboardCounts(todayDate: string): Promise<DashboardCounts> {
  try {
    const [patCount, todayTokCount, waitTokCount, remediesSnap] = await Promise.all([
      getCountFromServer(query(collection(db, 'patients'), where('status', '==', 'active'))),
      getCountFromServer(query(collection(db, 'opd_tokens'), where('clinicDate', '==', todayDate), where('status', 'in', ['waiting', 'in_consultation', 'completed', 'cancelled']))),
      getCountFromServer(query(collection(db, 'opd_tokens'), where('clinicDate', '==', todayDate), where('status', 'in', ['waiting', 'in_consultation']))),
      getDocs(query(collection(db, 'remedies'), where('active', '==', true), limit(500))),
    ]);
    const lowStockCount = remediesSnap.docs.filter((d) => {
      const r = d.data() as Remedy;
      return r.quantity <= r.lowStockThreshold;
    }).length;
    return {
      totalPatients: patCount.data().count,
      todayTokensCount: todayTokCount.data().count,
      waitingTokensCount: waitTokCount.data().count,
      lowStockCount,
    };
  } catch (err) {
    console.warn('Dashboard count warning:', err);
    return { totalPatients: 0, todayTokensCount: 0, waitingTokensCount: 0, lowStockCount: 0 };
  }
}

// -----------------------------------------------------------------------------
// Public Appointment Requests
// -----------------------------------------------------------------------------
export async function submitAppointmentRequest(input: {
  fullName: string;
  phone: string;
  preferredDay: string;
  preferredTime: string;
  reason: string;
}): Promise<string> {
  const id = safeId('apt');
  try {
    await setDoc(doc(db, 'appointments', id), {
      fullName: clampStr(input.fullName, 100),
      phone: clampStr(input.phone, 40),
      preferredDay: clampStr(input.preferredDay, 60),
      preferredTime: clampStr(input.preferredTime, 60),
      reason: clampStr(input.reason, 400),
      status: 'pending',
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `appointments/${id}`);
  }
}

export async function listAppointments(): Promise<AppointmentRequest[]> {
  try {
    const q = query(
      collection(db, 'appointments'),
      where('status', 'in', ['pending', 'contacted', 'booked', 'closed']),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AppointmentRequest, 'id'>) }))
      .sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'appointments');
  }
}

export async function updateAppointmentStatus(
  id: string,
  status: AppointmentStatus,
  actorId: string,
  actorName: string,
  links?: { convertedPatientId?: string; convertedTokenId?: string }
): Promise<void> {
  try {
    const patch: Record<string, unknown> = { status };
    if (links?.convertedPatientId !== undefined) patch.convertedPatientId = clampStr(links.convertedPatientId, 128);
    if (links?.convertedTokenId !== undefined) patch.convertedTokenId = clampStr(links.convertedTokenId, 128);
    await updateDoc(doc(db, 'appointments', id), patch);
    await writeAuditLog(actorId, actorName, 'update_status', 'appointments', id, `Appointment request marked ${status}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `appointments/${id}`);
  }
}

export async function convertAppointmentToPatientToken(
  req: AppointmentRequest,
  practitioner: { id: string; name: string },
  actorId: string,
  actorName: string,
  timeZone = 'Asia/Karachi',
  existingPatient?: Patient | null
): Promise<{ patient: Patient; token: OpdToken }> {
  const patient =
    existingPatient ||
    (await createPatient(
      {
        fullName: req.fullName,
        age: 0,
        dob: '',
        gender: 'other',
        phone: req.phone,
        address: '',
        category: 'OPD',
        guardianName: '',
        guardianPhone: '',
      },
      actorId,
      actorName
    ));

  const token = await issueOpdToken(
    {
      clinicDate: getTodayInTimezone(timeZone),
      patient,
      source: 'online_qr',
      practitionerId: practitioner.id,
      practitionerName: practitioner.name,
      issueNote: `Web request (${req.preferredDay} ${req.preferredTime})${req.reason ? `: ${req.reason.slice(0, 120)}` : ''}`,
    },
    actorId,
    actorName,
    timeZone
  );

  await updateAppointmentStatus(req.id, 'booked', actorId, actorName, {
    convertedPatientId: patient.id,
    convertedTokenId: token.id,
  });

  return { patient, token };
}

// -----------------------------------------------------------------------------
// Users & Staff Directory
// -----------------------------------------------------------------------------
export async function listUsers(): Promise<UserProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(150)));
    return snap.docs
      .map((d) => d.data() as UserProfile)
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function listStaffDirectory(): Promise<StaffDirectoryEntry[]> {
  try {
    const q = query(collection(db, 'staff_directory'), where('active', 'in', [true, false]), limit(150));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as StaffDirectoryEntry)
      .sort((a, b) => a.displayName.localeCompare(b.displayName));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'staff_directory');
  }
}

export async function createStaffProfileDocs(
  input: { uid: string; email: string; displayName: string; role: 'doctor' | 'staff' },
  actorId: string,
  actorName: string
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', input.uid), {
      uid: input.uid,
      email: clampStr(input.email, 160),
      displayName: clampStr(input.displayName, 100),
      role: input.role,
      status: 'active',
      themeMode: 'light',
      accentTheme: 'sky',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'staff_directory', input.uid), {
      uid: input.uid,
      displayName: clampStr(input.displayName, 100),
      role: input.role,
      active: true,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    await writeAuditLog(
      actorId,
      actorName,
      'create_staff',
      'users',
      input.uid,
      `Created ${input.role} account for ${input.displayName} (${input.email})`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${input.uid}`);
  }
}

export async function updateStaffRoleAndStatus(
  target: UserProfile,
  role: UserRole,
  status: StaffStatus,
  actorId: string,
  actorName: string
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', target.uid), {
      role,
      status,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'staff_directory', target.uid), {
      uid: target.uid,
      displayName: clampStr(target.displayName, 100),
      role,
      active: status === 'active',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    await writeAuditLog(actorId, actorName, 'update_role', 'users', target.uid, `Updated ${target.email} role to ${role} (${status})`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${target.uid}`);
  }
}

// -----------------------------------------------------------------------------
// Patients (Transactional sequential code + cursor pagination)
// -----------------------------------------------------------------------------
export async function listPatientsPage(pageSize = 100, cursor?: unknown): Promise<PageResult<Patient>> {
  try {
    const constraints = [
      where('status', 'in', ['active', 'archived']),
      orderBy('patientCode', 'desc'),
      ...(cursor ? [startAfter(cursor as DocumentSnapshot)] : []),
      limit(pageSize + 1),
    ];
    const snap = await getDocs(query(collection(db, 'patients'), ...constraints));
    const hasMore = snap.docs.length > pageSize;
    const docs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    return {
      items: docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Patient, 'id'>) })),
      lastCursor: docs.length ? docs[docs.length - 1] : null,
      hasMore,
    };
  } catch {
    // Fallback if composite index not yet deployed
    const items = await listPatients();
    return { items, lastCursor: null, hasMore: false };
  }
}

export async function listPatients(): Promise<Patient[]> {
  try {
    const q = query(collection(db, 'patients'), where('status', 'in', ['active', 'archived']), limit(500));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Patient, 'id'>) }))
      .sort((a, b) => b.patientCode.localeCompare(a.patientCode));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'patients');
  }
}

export async function createPatient(
  input: Omit<Patient, 'id' | 'patientCode' | 'status' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  actorId: string,
  actorName: string
): Promise<Patient> {
  const id = safeId('pat');
  const counterRef = doc(db, 'counters', 'patient_seq');
  const patientRef = doc(db, 'patients', id);
  try {
    const patientCode = await runTransaction(db, async (tx) => {
      const counterSnap = await tx.get(counterRef);
      const nextNum = counterSnap.exists() ? (counterSnap.data().value as number) + 1 : 1001;
      const code = `HBR-${String(nextNum).padStart(4, '0')}`;
      if (counterSnap.exists()) {
        tx.update(counterRef, { value: nextNum, updatedAt: serverTimestamp() });
      } else {
        tx.set(counterRef, { value: nextNum, updatedAt: serverTimestamp() });
      }
      tx.set(patientRef, {
        patientCode: code,
        fullName: clampStr(input.fullName, 120),
        age: Math.max(0, Math.min(140, Math.round(input.age || 0))),
        dob: clampStr(input.dob, 16),
        gender: input.gender,
        phone: clampStr(input.phone, 40),
        address: clampStr(input.address, 300),
        category: input.category,
        guardianName: clampStr(input.guardianName, 120),
        guardianPhone: clampStr(input.guardianPhone, 40),
        status: 'active',
        createdBy: actorId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return code;
    });
    await writeAuditLog(actorId, actorName, 'create', 'patients', id, `Registered patient ${patientCode} (${input.fullName})`);
    return {
      id,
      patientCode,
      ...input,
      status: 'active',
      createdBy: actorId,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `patients/${id}`);
  }
}

export async function updatePatient(
  id: string,
  updates: Partial<Pick<Patient, 'fullName' | 'age' | 'dob' | 'gender' | 'phone' | 'address' | 'category' | 'guardianName' | 'guardianPhone' | 'status'>>,
  actorId: string,
  actorName: string
): Promise<void> {
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.fullName !== undefined) clean.fullName = clampStr(updates.fullName, 120);
    if (updates.age !== undefined) clean.age = Math.max(0, Math.min(140, Math.round(updates.age)));
    if (updates.dob !== undefined) clean.dob = clampStr(updates.dob, 16);
    if (updates.gender !== undefined) clean.gender = updates.gender;
    if (updates.phone !== undefined) clean.phone = clampStr(updates.phone, 40);
    if (updates.address !== undefined) clean.address = clampStr(updates.address, 300);
    if (updates.category !== undefined) clean.category = updates.category;
    if (updates.guardianName !== undefined) clean.guardianName = clampStr(updates.guardianName, 120);
    if (updates.guardianPhone !== undefined) clean.guardianPhone = clampStr(updates.guardianPhone, 40);
    if (updates.status !== undefined) clean.status = updates.status;

    await updateDoc(doc(db, 'patients', id), clean);
    await writeAuditLog(actorId, actorName, 'update', 'patients', id, `Updated patient record${updates.status ? ` (status: ${updates.status})` : ''}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `patients/${id}`);
  }
}

// -----------------------------------------------------------------------------
// OPD Tokens (Server-side clinicDate filter + atomic daily counter)
// -----------------------------------------------------------------------------
export async function listOpdTokens(clinicDate?: string): Promise<OpdToken[]> {
  try {
    const q = clinicDate
      ? query(
          collection(db, 'opd_tokens'),
          where('clinicDate', '==', clinicDate),
          where('status', 'in', ['waiting', 'in_consultation', 'completed', 'cancelled']),
          limit(300)
        )
      : query(
          collection(db, 'opd_tokens'),
          where('status', 'in', ['waiting', 'in_consultation', 'completed', 'cancelled']),
          limit(300)
        );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<OpdToken, 'id'>) }))
      .sort((a, b) =>
        a.clinicDate === b.clinicDate
          ? a.tokenNumber - b.tokenNumber
          : b.clinicDate.localeCompare(a.clinicDate)
      );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'opd_tokens');
  }
}

export async function listOpdTokensByPatient(patientId: string): Promise<OpdToken[]> {
  try {
    const q = query(
      collection(db, 'opd_tokens'),
      where('patientId', '==', patientId),
      where('status', 'in', ['waiting', 'in_consultation', 'completed', 'cancelled']),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<OpdToken, 'id'>) }))
      .sort((a, b) => b.clinicDate.localeCompare(a.clinicDate) || b.tokenNumber - a.tokenNumber);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'opd_tokens');
  }
}

export async function issueOpdToken(
  input: {
    clinicDate?: string;
    patient: Patient;
    source: TokenSource;
    practitionerId: string;
    practitionerName: string;
    issueNote: string;
  },
  actorId: string,
  actorName: string,
  timeZone = 'Asia/Karachi'
): Promise<OpdToken> {
  const clinicDate = input.clinicDate || getTodayInTimezone(timeZone);
  const counterId = `token_${clinicDate.replace(/-/g, '_')}`;
  const counterRef = doc(db, 'counters', counterId);
  const tokenId = safeId('tok');
  const tokenRef = doc(db, 'opd_tokens', tokenId);

  try {
    const tokenNumber = await runTransaction(db, async (tx) => {
      const counterSnap = await tx.get(counterRef);
      const nextNum = counterSnap.exists() ? (counterSnap.data().value as number) + 1 : 1;
      if (counterSnap.exists()) {
        tx.update(counterRef, { value: nextNum, updatedAt: serverTimestamp() });
      } else {
        tx.set(counterRef, { value: nextNum, updatedAt: serverTimestamp() });
      }
      tx.set(tokenRef, {
        clinicDate,
        tokenNumber: nextNum,
        patientId: input.patient.id,
        patientCode: input.patient.patientCode,
        patientName: clampStr(input.patient.fullName, 120),
        source: input.source,
        status: 'waiting',
        practitionerId: clampStr(input.practitionerId, 128),
        practitionerName: clampStr(input.practitionerName, 120),
        issueNote: clampStr(input.issueNote, 240),
        consultationId: '',
        createdBy: actorId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return nextNum;
    });
    await writeAuditLog(actorId, actorName, 'issue_token', 'opd_tokens', tokenId, `Issued Token #${tokenNumber} on ${clinicDate} for ${input.patient.fullName}`);
    return {
      id: tokenId,
      clinicDate,
      tokenNumber,
      patientId: input.patient.id,
      patientCode: input.patient.patientCode,
      patientName: input.patient.fullName,
      source: input.source,
      status: 'waiting',
      practitionerId: input.practitionerId,
      practitionerName: input.practitionerName,
      issueNote: input.issueNote,
      consultationId: '',
      createdBy: actorId,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `opd_tokens/${tokenId}`);
  }
}

export async function updateOpdTokenStatus(
  tokenId: string,
  status: TokenStatus,
  actorId: string,
  actorName: string,
  consultationId?: string
): Promise<void> {
  try {
    const patch: Record<string, unknown> = { status, updatedAt: serverTimestamp() };
    if (consultationId !== undefined) patch.consultationId = consultationId;
    await updateDoc(doc(db, 'opd_tokens', tokenId), patch);
    await writeAuditLog(actorId, actorName, 'update_status', 'opd_tokens', tokenId, `OPD token updated to ${status}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `opd_tokens/${tokenId}`);
  }
}

// -----------------------------------------------------------------------------
// Private Consultations (Doctor ONLY) + Safe Staff-Readable Prescriptions
// -----------------------------------------------------------------------------
export async function listConsultations(visitDate?: string): Promise<Consultation[]> {
  try {
    const q = visitDate
      ? query(
          collection(db, 'consultations'),
          where('visitDate', '==', visitDate),
          where('status', 'in', ['draft', 'finalised']),
          limit(250)
        )
      : query(
          collection(db, 'consultations'),
          where('status', 'in', ['draft', 'finalised']),
          limit(300)
        );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Consultation, 'id'>) }))
      .sort((a, b) => b.visitDate.localeCompare(a.visitDate));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'consultations');
  }
}

export async function listConsultationsByPatient(patientId: string): Promise<Consultation[]> {
  try {
    const q = query(
      collection(db, 'consultations'),
      where('patientId', '==', patientId),
      where('status', 'in', ['draft', 'finalised']),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Consultation, 'id'>) }))
      .sort((a, b) => b.visitDate.localeCompare(a.visitDate));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'consultations');
  }
}

export async function listPrescriptions(visitDate?: string): Promise<PrescriptionRecord[]> {
  try {
    const q = visitDate
      ? query(
          collection(db, 'prescriptions'),
          where('visitDate', '==', visitDate),
          where('status', 'in', ['draft', 'finalised']),
          limit(250)
        )
      : query(
          collection(db, 'prescriptions'),
          where('status', 'in', ['draft', 'finalised']),
          limit(300)
        );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PrescriptionRecord, 'id'>) }))
      .sort((a, b) => b.visitDate.localeCompare(a.visitDate));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'prescriptions');
  }
}

export async function listPrescriptionsPage(pageSize = 50, cursor?: unknown): Promise<PageResult<PrescriptionRecord>> {
  try {
    const constraints = [
      where('status', 'in', ['draft', 'finalised']),
      orderBy('visitDate', 'desc'),
      ...(cursor ? [startAfter(cursor as DocumentSnapshot)] : []),
      limit(pageSize + 1),
    ];
    const snap = await getDocs(query(collection(db, 'prescriptions'), ...constraints));
    const hasMore = snap.docs.length > pageSize;
    const docs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    return {
      items: docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PrescriptionRecord, 'id'>) })),
      lastCursor: docs.length ? docs[docs.length - 1] : null,
      hasMore,
    };
  } catch {
    const items = await listPrescriptions();
    return { items, lastCursor: null, hasMore: false };
  }
}

export async function listPrescriptionsByPatient(patientId: string): Promise<PrescriptionRecord[]> {
  try {
    const q = query(
      collection(db, 'prescriptions'),
      where('patientId', '==', patientId),
      where('status', 'in', ['draft', 'finalised']),
      limit(150)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<PrescriptionRecord, 'id'>) }))
      .sort((a, b) => b.visitDate.localeCompare(a.visitDate));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'prescriptions');
  }
}

/**
 * Doctor-only helper to copy legacy /consultations into the Staff-safe /prescriptions collection
 * without touching private clinicalNotes, complaints, vitals, or fees.
 */
export async function backfillPrescriptionsFromConsultations(
  actorId: string,
  actorName: string
): Promise<number> {
  const consultations = await listConsultations();
  let synced = 0;
  for (const c of consultations) {
    const rxRef = doc(db, 'prescriptions', c.id);
    const existing = await getDoc(rxRef);
    if (!existing.exists()) {
      await setDoc(rxRef, {
        consultationId: c.id,
        patientId: c.patientId,
        patientCode: clampStr(c.patientCode, 32),
        patientName: clampStr(c.patientName, 120),
        tokenId: clampStr(c.tokenId, 128),
        practitionerId: clampStr(c.practitionerId, 128),
        practitionerName: clampStr(c.practitionerName, 120),
        visitDate: c.visitDate,
        caseType: c.caseType,
        status: c.status,
        dietaryAdvice: clampStr(c.dietaryAdvice, 1000),
        followUpDate: clampStr(c.followUpDate, 16),
        version: c.version || 1,
        prescriptionItems: (c.prescriptionItems || []).slice(0, 25),
        createdBy: actorId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      synced += 1;
    }
  }
  if (synced > 0) {
    await writeAuditLog(actorId, actorName, 'sync', 'prescriptions', 'backfill', `Synced ${synced} legacy consultations to staff-safe prescriptions`);
  }
  return synced;
}

export async function saveConsultation(
  existingId: string | null,
  input: Omit<Consultation, 'id' | 'dueMinor' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  actorId: string,
  actorName: string,
  previousStatus?: 'draft' | 'finalised',
  correctionReason?: string,
  options?: { autoDeductStock?: boolean }
): Promise<{ id: string; stockWarnings: string[] }> {
  // Never permit downgrading a finalised consultation back to draft
  if (existingId && previousStatus === 'finalised' && input.status === 'draft') {
    throw new Error('A finalised prescription cannot be reverted to draft. Save a new version instead.');
  }

  const id = existingId || safeId('con');
  const dueMinor = Math.max(0, input.feeMinor - input.paidMinor);
  const nextVersion = existingId && previousStatus === 'finalised' ? input.version + 1 : input.version;
  const stockWarnings: string[] = [];

  const payload = {
    patientId: input.patientId,
    patientCode: clampStr(input.patientCode, 32),
    patientName: clampStr(input.patientName, 120),
    tokenId: clampStr(input.tokenId, 128),
    practitionerId: clampStr(input.practitionerId, 128),
    practitionerName: clampStr(input.practitionerName, 120),
    visitDate: input.visitDate,
    caseType: input.caseType,
    templateName: clampStr(input.templateName, 100),
    bp: clampStr(input.bp, 24),
    pulse: clampStr(input.pulse, 24),
    temperature: clampStr(input.temperature, 24),
    weight: clampStr(input.weight, 24),
    complaints: clampStr(input.complaints, 2000),
    clinicalProgress: clampStr(input.clinicalProgress, 1000),
    status: input.status,
    clinicalNotes: clampStr(input.clinicalNotes, 2000),
    dietaryAdvice: clampStr(input.dietaryAdvice, 1000),
    followUpDate: clampStr(input.followUpDate, 16),
    feeMinor: Math.max(0, Math.round(input.feeMinor)),
    paidMinor: Math.max(0, Math.round(input.paidMinor)),
    dueMinor,
    version: nextVersion,
    prescriptionItems: input.prescriptionItems.slice(0, 25),
    ...(input.invoiceId !== undefined ? { invoiceId: clampStr(input.invoiceId, 128) } : {}),
    updatedAt: serverTimestamp(),
  };

  // Safe subset strictly for /prescriptions (NO complaints, notes, vitals, or fees)
  const rxSafePayload = {
    consultationId: id,
    patientId: input.patientId,
    patientCode: clampStr(input.patientCode, 32),
    patientName: clampStr(input.patientName, 120),
    tokenId: clampStr(input.tokenId, 128),
    practitionerId: clampStr(input.practitionerId, 128),
    practitionerName: clampStr(input.practitionerName, 120),
    visitDate: input.visitDate,
    caseType: input.caseType,
    status: input.status,
    dietaryAdvice: clampStr(input.dietaryAdvice, 1000),
    followUpDate: clampStr(input.followUpDate, 16),
    version: nextVersion,
    prescriptionItems: input.prescriptionItems.slice(0, 25),
    updatedAt: serverTimestamp(),
  };

  try {
    if (!existingId) {
      await setDoc(doc(db, 'consultations', id), {
        ...payload,
        createdBy: actorId,
        createdAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'prescriptions', id), {
        ...rxSafePayload,
        createdBy: actorId,
        createdAt: serverTimestamp(),
      });
      await writeAuditLog(actorId, actorName, 'create', 'consultations', id, `Created ${input.status} consultation for ${input.patientName}`);
    } else {
      await updateDoc(doc(db, 'consultations', id), payload);
      const rxRef = doc(db, 'prescriptions', id);
      const rxSnap = await getDoc(rxRef);
      if (rxSnap.exists()) {
        await updateDoc(rxRef, rxSafePayload);
      } else {
        await setDoc(rxRef, {
          ...rxSafePayload,
          createdBy: actorId,
          createdAt: serverTimestamp(),
        });
      }
      await writeAuditLog(actorId, actorName, 'update', 'consultations', id, `Updated consultation (${input.status}, v${nextVersion}) for ${input.patientName}`);
    }

    if (input.status === 'finalised') {
      const verId = safeId(`v${nextVersion}`);
      await setDoc(doc(db, 'consultations', id, 'versions', verId), {
        version: nextVersion,
        reason: clampStr(
          existingId ? correctionReason || 'Updated finalised prescription' : 'Initial finalised prescription',
          300
        ),
        prescriptionItems: input.prescriptionItems.slice(0, 25),
        dietaryAdvice: clampStr(input.dietaryAdvice, 1000),
        clinicalNotes: clampStr(input.clinicalNotes, 2000),
        editorId: actorId,
        editorName: clampStr(actorName, 120),
        createdAt: serverTimestamp(),
      });
    }

    // Update linked OPD token status
    if (input.tokenId) {
      await updateOpdTokenStatus(
        input.tokenId,
        input.status === 'finalised' ? 'completed' : 'in_consultation',
        actorId,
        actorName,
        id
      ).catch(() => undefined);
    }

    // Deduplicated follow-up upsert per consultationId
    if (input.followUpDate) {
      const existingFuSnap = await getDocs(
        query(collection(db, 'follow_ups'), where('consultationId', '==', id), limit(1))
      );
      if (!existingFuSnap.empty) {
        const fuDoc = existingFuSnap.docs[0];
        await updateDoc(fuDoc.ref, {
          dueDate: input.followUpDate,
          assignedUserId: clampStr(input.practitionerId, 128),
          assignedUserName: clampStr(input.practitionerName, 120),
          updatedAt: serverTimestamp(),
        });
      } else {
        const fuId = safeId('fu');
        await setDoc(doc(db, 'follow_ups', fuId), {
          patientId: input.patientId,
          patientCode: clampStr(input.patientCode, 32),
          patientName: clampStr(input.patientName, 120),
          consultationId: id,
          lastVisitDate: input.visitDate,
          dueDate: input.followUpDate,
          status: 'upcoming',
          outcome: '',
          assignedUserId: clampStr(input.practitionerId, 128),
          assignedUserName: clampStr(input.practitionerName, 120),
          createdBy: actorId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    // Optional automatic stock deduction on initial finalisation when remedyId is linked
    if (
      options?.autoDeductStock &&
      input.status === 'finalised' &&
      previousStatus !== 'finalised'
    ) {
      for (const item of input.prescriptionItems) {
        if (!item.remedyId) continue;
        try {
          const remRef = doc(db, 'remedies', item.remedyId);
          const movRef = doc(db, 'stock_movements', safeId('mov'));
          await runTransaction(db, async (tx) => {
            const snap = await tx.get(remRef);
            if (!snap.exists()) return;
            const rem = snap.data() as Remedy;
            if (rem.quantity <= 0) {
              stockWarnings.push(`${rem.name} ${rem.potency} is out of stock (0 remaining).`);
              return;
            }
            const newQty = rem.quantity - 1;
            tx.update(remRef, { quantity: newQty, updatedAt: serverTimestamp() });
            tx.set(movRef, {
              remedyId: item.remedyId,
              remedyName: rem.name,
              potency: rem.potency,
              type: 'out',
              quantityDelta: -1,
              previousQty: rem.quantity,
              newQty,
              reason: `Prescription ${id} for ${input.patientName}`,
              actorId,
              actorName: clampStr(actorName, 120),
              createdAt: serverTimestamp(),
            });
          });
        } catch {
          stockWarnings.push(`Could not auto-deduct stock for ${item.name} ${item.potency}.`);
        }
      }
    }

    return { id, stockWarnings };
  } catch (err) {
    if (err instanceof Error && err.message.includes('cannot be reverted')) {
      throw err;
    }
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `consultations/${id}`);
  }
}

/**
 * Links or creates a Finance invoice for a consultation (single source of truth in Finance).
 */
export async function createOrLinkConsultationInvoice(
  consultation: {
    id: string;
    patient: Patient;
    visitDate: string;
    feeMinor: number;
    paidMinor: number;
    caseType: string;
  },
  actorId: string,
  actorName: string
): Promise<Invoice> {
  const fee = Math.max(0, Math.round(consultation.feeMinor));
  const paid = Math.min(fee, Math.max(0, Math.round(consultation.paidMinor)));
  const inv = await createInvoice(
    {
      patient: consultation.patient,
      invoiceDate: consultation.visitDate,
      lineItems: [
        {
          description: `Consultation (${consultation.caseType.replace('_', ' ')}) — Ref ${consultation.id}`,
          quantity: 1,
          unitPriceMinor: fee,
          lineTotalMinor: fee,
        },
      ],
      discountMinor: 0,
      taxMinor: 0,
      initialPaidMinor: paid,
      paymentMethod: 'cash',
      notes: `Generated from consultation ${consultation.id}`,
    },
    actorId,
    actorName
  );
  await updateDoc(doc(db, 'consultations', consultation.id), {
    invoiceId: inv.id,
    updatedAt: serverTimestamp(),
  });
  return inv;
}

// -----------------------------------------------------------------------------
// Follow-Ups
// -----------------------------------------------------------------------------
export async function listFollowUps(): Promise<FollowUp[]> {
  try {
    const q = query(
      collection(db, 'follow_ups'),
      where('status', 'in', ['upcoming', 'due', 'overdue', 'completed', 'rescheduled']),
      limit(300)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<FollowUp, 'id'>) }))
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'follow_ups');
  }
}

export async function listFollowUpsByPatient(patientId: string): Promise<FollowUp[]> {
  try {
    const q = query(
      collection(db, 'follow_ups'),
      where('patientId', '==', patientId),
      where('status', 'in', ['upcoming', 'due', 'overdue', 'completed', 'rescheduled']),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<FollowUp, 'id'>) }))
      .sort((a, b) => b.dueDate.localeCompare(a.dueDate));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'follow_ups');
  }
}

export async function createFollowUp(
  input: Omit<FollowUp, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  actorId: string,
  actorName: string
): Promise<string> {
  const id = safeId('fu');
  try {
    await setDoc(doc(db, 'follow_ups', id), {
      ...input,
      patientCode: clampStr(input.patientCode, 32),
      patientName: clampStr(input.patientName, 120),
      outcome: clampStr(input.outcome, 600),
      createdBy: actorId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(actorId, actorName, 'create', 'follow_ups', id, `Scheduled follow-up for ${input.patientName} on ${input.dueDate}`);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `follow_ups/${id}`);
  }
}

export async function updateFollowUp(
  id: string,
  updates: Partial<Pick<FollowUp, 'dueDate' | 'status' | 'outcome' | 'assignedUserId' | 'assignedUserName'>>,
  actorId: string,
  actorName: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'follow_ups', id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(actorId, actorName, 'update', 'follow_ups', id, `Updated follow-up (${updates.status || 'rescheduled'})`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `follow_ups/${id}`);
  }
}

// -----------------------------------------------------------------------------
// Pharmacy & Stock Movements
// -----------------------------------------------------------------------------
export async function listRemedies(): Promise<Remedy[]> {
  try {
    const q = query(collection(db, 'remedies'), where('active', 'in', [true, false]), limit(400));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Remedy, 'id'>) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'remedies');
  }
}

export async function listStockMovements(): Promise<StockMovement[]> {
  try {
    const q = query(collection(db, 'stock_movements'), where('type', 'in', ['in', 'out', 'adjustment']), limit(250));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<StockMovement, 'id'>) }))
      .sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'stock_movements');
  }
}

export async function createRemedy(
  input: Omit<Remedy, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>,
  actorId: string,
  actorName: string
): Promise<string> {
  const id = safeId('rem');
  try {
    await setDoc(doc(db, 'remedies', id), {
      name: clampStr(input.name, 120),
      potency: clampStr(input.potency, 32),
      form: input.form,
      unit: clampStr(input.unit, 32),
      quantity: Math.max(0, Math.round(input.quantity)),
      lowStockThreshold: Math.max(0, Math.round(input.lowStockThreshold)),
      active: Boolean(input.active),
      notes: clampStr(input.notes, 300),
      createdBy: actorId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(actorId, actorName, 'create', 'remedies', id, `Added remedy ${input.name} ${input.potency} (qty: ${input.quantity})`);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `remedies/${id}`);
  }
}

export async function updateRemedy(
  id: string,
  updates: Partial<Pick<Remedy, 'name' | 'potency' | 'form' | 'unit' | 'lowStockThreshold' | 'active' | 'notes'>>,
  actorId: string,
  actorName: string
): Promise<void> {
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.name !== undefined) clean.name = clampStr(updates.name, 120);
    if (updates.potency !== undefined) clean.potency = clampStr(updates.potency, 32);
    if (updates.form !== undefined) clean.form = updates.form;
    if (updates.unit !== undefined) clean.unit = clampStr(updates.unit, 32);
    if (updates.lowStockThreshold !== undefined) clean.lowStockThreshold = Math.max(0, Math.round(updates.lowStockThreshold));
    if (updates.active !== undefined) clean.active = Boolean(updates.active);
    if (updates.notes !== undefined) clean.notes = clampStr(updates.notes, 300);
    await updateDoc(doc(db, 'remedies', id), clean);
    await writeAuditLog(actorId, actorName, 'update', 'remedies', id, `Updated remedy metadata${updates.active === false ? ' (deactivated)' : ''}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `remedies/${id}`);
  }
}

export async function recordStockMovement(
  remedy: Remedy,
  type: 'in' | 'out' | 'adjustment',
  qtyInput: number,
  reason: string,
  actorId: string,
  actorName: string
): Promise<void> {
  const qty = Math.max(0, Math.round(qtyInput));
  const movementId = safeId('mov');
  const remedyRef = doc(db, 'remedies', remedy.id);
  const movRef = doc(db, 'stock_movements', movementId);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(remedyRef);
      if (!snap.exists()) throw new Error('Remedy record not found.');
      const currentQty = snap.data().quantity as number;
      let newQty = currentQty;
      let delta = 0;

      if (type === 'in') {
        newQty = currentQty + qty;
        delta = qty;
      } else if (type === 'out') {
        if (currentQty - qty < 0) {
          throw new Error(`Insufficient stock. Current balance is ${currentQty} ${remedy.unit}.`);
        }
        newQty = currentQty - qty;
        delta = -qty;
      } else {
        newQty = qty;
        delta = qty - currentQty;
      }

      tx.update(remedyRef, { quantity: newQty, updatedAt: serverTimestamp() });
      tx.set(movRef, {
        remedyId: remedy.id,
        remedyName: remedy.name,
        potency: remedy.potency,
        type,
        quantityDelta: delta,
        previousQty: currentQty,
        newQty,
        reason: clampStr(reason, 240),
        actorId,
        actorName: clampStr(actorName, 120),
        createdAt: serverTimestamp(),
      });
    });
    await writeAuditLog(actorId, actorName, `stock_${type}`, 'remedies', remedy.id, `${type.toUpperCase()} ${qty} ${remedy.unit} for ${remedy.name} ${remedy.potency}: ${reason}`);
  } catch (err) {
    if (err instanceof Error && (err.message.includes('Insufficient stock') || err.message.includes('not found'))) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `remedies/${remedy.id}`);
  }
}

// -----------------------------------------------------------------------------
// Finance: Invoices, Payments & Expenses (Atomic + Overpayment Guard)
// -----------------------------------------------------------------------------
export async function listInvoices(): Promise<Invoice[]> {
  try {
    const q = query(collection(db, 'invoices'), where('status', 'in', ['unpaid', 'partial', 'paid', 'void']), limit(350));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Invoice, 'id'>) }))
      .sort((a, b) => b.invoiceDate.localeCompare(a.invoiceDate));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'invoices');
  }
}

export async function listPayments(): Promise<Payment[]> {
  try {
    const q = query(collection(db, 'payments'), where('amountMinor', '>=', 1), limit(350));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Payment, 'id'>) }))
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate) || getMillis(b.createdAt) - getMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'payments');
  }
}

export async function listExpenses(): Promise<Expense[]> {
  try {
    const q = query(collection(db, 'expenses'), where('amountMinor', '>=', 1), limit(350));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Expense, 'id'>) }))
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'expenses');
  }
}

export async function createInvoice(
  input: {
    patient: Patient;
    invoiceDate: string;
    lineItems: Invoice['lineItems'];
    discountMinor: number;
    taxMinor: number;
    initialPaidMinor: number;
    paymentMethod: Payment['method'];
    notes: string;
  },
  actorId: string,
  actorName: string
): Promise<Invoice> {
  const id = safeId('inv');
  const payId = safeId('pay');
  const counterRef = doc(db, 'counters', 'invoice_seq');
  const invRef = doc(db, 'invoices', id);
  const payRef = doc(db, 'payments', payId);

  const subtotalMinor = input.lineItems.reduce((sum, item) => sum + Math.max(0, Math.round(item.lineTotalMinor)), 0);
  const discountMinor = Math.max(0, Math.round(input.discountMinor));
  const taxMinor = Math.max(0, Math.round(input.taxMinor));
  const totalMinor = Math.max(0, subtotalMinor - discountMinor + taxMinor);
  const paidMinor = Math.min(totalMinor, Math.max(0, Math.round(input.initialPaidMinor)));
  const dueMinor = Math.max(0, totalMinor - paidMinor);
  const status: Invoice['status'] = totalMinor === 0 || dueMinor === 0 ? 'paid' : paidMinor > 0 ? 'partial' : 'unpaid';

  try {
    // Atomic transaction writes counter + invoice + initial payment together
    const invoiceNumber = await runTransaction(db, async (tx) => {
      const counterSnap = await tx.get(counterRef);
      const nextNum = counterSnap.exists() ? (counterSnap.data().value as number) + 1 : 2001;
      const code = `INV-${String(nextNum).padStart(4, '0')}`;
      if (counterSnap.exists()) {
        tx.update(counterRef, { value: nextNum, updatedAt: serverTimestamp() });
      } else {
        tx.set(counterRef, { value: nextNum, updatedAt: serverTimestamp() });
      }
      tx.set(invRef, {
        invoiceNumber: code,
        patientId: input.patient.id,
        patientCode: input.patient.patientCode,
        patientName: clampStr(input.patient.fullName, 120),
        invoiceDate: input.invoiceDate,
        lineItems: input.lineItems.slice(0, 25),
        subtotalMinor,
        discountMinor,
        taxMinor,
        totalMinor,
        paidMinor,
        dueMinor,
        status,
        notes: clampStr(input.notes, 400),
        createdBy: actorId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (paidMinor > 0) {
        tx.set(payRef, {
          invoiceId: id,
          invoiceNumber: code,
          patientId: input.patient.id,
          patientName: clampStr(input.patient.fullName, 120),
          amountMinor: paidMinor,
          method: input.paymentMethod,
          reference: 'Initial invoice payment',
          paymentDate: input.invoiceDate,
          recordedBy: actorId,
          recordedByName: clampStr(actorName, 120),
          createdAt: serverTimestamp(),
        });
      }
      return code;
    });

    await writeAuditLog(actorId, actorName, 'create', 'invoices', id, `Created invoice ${invoiceNumber} for ${input.patient.fullName}`);
    return {
      id,
      invoiceNumber,
      patientId: input.patient.id,
      patientCode: input.patient.patientCode,
      patientName: input.patient.fullName,
      invoiceDate: input.invoiceDate,
      lineItems: input.lineItems,
      subtotalMinor,
      discountMinor,
      taxMinor,
      totalMinor,
      paidMinor,
      dueMinor,
      status,
      notes: input.notes,
      createdBy: actorId,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `invoices/${id}`);
  }
}

export async function recordInvoicePayment(
  invoice: Invoice,
  amountMinor: number,
  method: Payment['method'],
  reference: string,
  paymentDate: string,
  actorId: string,
  actorName: string
): Promise<void> {
  const safeAmt = Math.max(1, Math.round(amountMinor));
  const payId = safeId('pay');
  const invRef = doc(db, 'invoices', invoice.id);
  const payRef = doc(db, 'payments', payId);

  try {
    await runTransaction(db, async (tx) => {
      const invSnap = await tx.get(invRef);
      if (!invSnap.exists()) throw new Error('Invoice not found.');
      const cur = invSnap.data() as Invoice;
      if (cur.status === 'void') throw new Error('Cannot record payment on a void invoice.');
      if (safeAmt > cur.dueMinor) {
        throw new Error(`Payment exceeds pending balance (${(cur.dueMinor / 100).toFixed(2)}).`);
      }
      const nextPaid = cur.paidMinor + safeAmt;
      const nextDue = cur.totalMinor - nextPaid;
      const nextStatus: Invoice['status'] = nextDue === 0 ? 'paid' : 'partial';

      tx.update(invRef, {
        paidMinor: nextPaid,
        dueMinor: nextDue,
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      tx.set(payRef, {
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        patientId: invoice.patientId,
        patientName: clampStr(invoice.patientName, 120),
        amountMinor: safeAmt,
        method,
        reference: clampStr(reference, 100),
        paymentDate,
        recordedBy: actorId,
        recordedByName: clampStr(actorName, 120),
        createdAt: serverTimestamp(),
      });
    });
    await writeAuditLog(actorId, actorName, 'payment', 'invoices', invoice.id, `Recorded payment on ${invoice.invoiceNumber} (${method})`);
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('not found') || err.message.includes('void') || err.message.includes('exceeds'))
    ) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `payments/${payId}`);
  }
}

export async function voidInvoice(
  invoice: Invoice,
  reason: string,
  actorId: string,
  actorName: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'invoices', invoice.id), {
      status: 'void',
      notes: clampStr(`${invoice.notes ? invoice.notes + ' | ' : ''}VOID: ${reason}`, 400),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog(actorId, actorName, 'void', 'invoices', invoice.id, `Voided invoice ${invoice.invoiceNumber}: ${reason}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `invoices/${invoice.id}`);
  }
}

export async function createExpense(
  input: Omit<Expense, 'id' | 'recordedBy' | 'recordedByName' | 'createdAt'>,
  actorId: string,
  actorName: string
): Promise<string> {
  const id = safeId('exp');
  try {
    await setDoc(doc(db, 'expenses', id), {
      category: input.category,
      amountMinor: Math.max(1, Math.round(input.amountMinor)),
      expenseDate: input.expenseDate,
      description: clampStr(input.description, 400),
      paymentMethod: input.paymentMethod,
      recordedBy: actorId,
      recordedByName: clampStr(actorName, 120),
      createdAt: serverTimestamp(),
    });
    await writeAuditLog(actorId, actorName, 'create', 'expenses', id, `Recorded ${input.category} expense: ${input.description}`);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `expenses/${id}`);
  }
}

export async function updateExpense(
  id: string,
  updates: Pick<Expense, 'category' | 'amountMinor' | 'expenseDate' | 'description' | 'paymentMethod'>,
  actorId: string,
  actorName: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'expenses', id), {
      category: updates.category,
      amountMinor: Math.max(1, Math.round(updates.amountMinor)),
      expenseDate: updates.expenseDate,
      description: clampStr(updates.description, 400),
      paymentMethod: updates.paymentMethod,
    });
    await writeAuditLog(actorId, actorName, 'update', 'expenses', id, `Updated ${updates.category} expense: ${updates.description}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `expenses/${id}`);
  }
}

export async function deleteExpense(id: string, label: string, actorId: string, actorName: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'expenses', id));
    await writeAuditLog(actorId, actorName, 'delete', 'expenses', id, `Deleted expense: ${label}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `expenses/${id}`);
  }
}

// -----------------------------------------------------------------------------
// Audit Logs & Scoped Patient Access Tokens
// -----------------------------------------------------------------------------
export async function listAuditLogs(): Promise<AuditLog[]> {
  try {
    const q = query(collection(db, 'audit_logs'), where('actorId', '!=', ''), limit(150));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) }))
      .sort((a, b) => getMillis(b.createdAt) - getMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'audit_logs');
  }
}

export async function createPatientPortalToken(
  patient: Patient,
  scope: PatientAccessToken['scope'],
  daysValid: number,
  actorId: string,
  actorName: string
): Promise<{ rawCode: string; record: PatientAccessToken }> {
  const id = safeId('patok');
  const rawCode = `HBR-QR-${safeId().toUpperCase().slice(0, 12)}`;
  const tokenHash = await sha256Hex(rawCode);
  const expiresAt = new Date(Date.now() + Math.max(1, daysValid) * 86400000).toISOString();
  try {
    await setDoc(doc(db, 'patient_access_tokens', id), {
      patientId: patient.id,
      patientCode: patient.patientCode,
      tokenHash,
      scope,
      expiresAt,
      revoked: false,
      createdBy: actorId,
      createdAt: serverTimestamp(),
    });
    await writeAuditLog(actorId, actorName, 'create', 'patient_access_tokens', id, `Issued scoped portal link hash for ${patient.patientCode}`);
    return {
      rawCode,
      record: { id, patientId: patient.id, patientCode: patient.patientCode, tokenHash, scope, expiresAt, revoked: false, createdBy: actorId },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `patient_access_tokens/${id}`);
  }
}

export async function listPatientPortalTokens(): Promise<PatientAccessToken[]> {
  try {
    const q = query(collection(db, 'patient_access_tokens'), where('revoked', 'in', [true, false]), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PatientAccessToken, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'patient_access_tokens');
  }
}

export async function revokePatientPortalToken(id: string, actorId: string, actorName: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'patient_access_tokens', id), { revoked: true });
    await writeAuditLog(actorId, actorName, 'revoke', 'patient_access_tokens', id, 'Revoked scoped patient portal token');
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `patient_access_tokens/${id}`);
  }
}

// Explicit Demo Data Seeder (user-triggered only, <= 10 docs total)
export async function seedClinicDemoSamples(actorId: string, actorName: string, timeZone = 'Asia/Karachi'): Promise<void> {
  const today = getTodayInTimezone(timeZone);
  const p1 = await createPatient(
    {
      fullName: 'Demo Patient A',
      age: 34,
      dob: '1992-05-12',
      gender: 'male',
      phone: '0300-0000001',
      address: 'Demo Address — Replace with real records',
      category: 'OPD',
      guardianName: '',
      guardianPhone: '',
    },
    actorId,
    actorName
  );
  const p2 = await createPatient(
    {
      fullName: 'Demo Patient B',
      age: 46,
      dob: '1980-09-20',
      gender: 'female',
      phone: '0300-0000002',
      address: 'Demo Address — Chronic Care',
      category: 'Chronic',
      guardianName: '',
      guardianPhone: '',
    },
    actorId,
    actorName
  );
  await issueOpdToken(
    {
      clinicDate: today,
      patient: p1,
      source: 'walk_in',
      practitionerId: actorId,
      practitionerName: actorName,
      issueNote: 'Demo queue entry',
    },
    actorId,
    actorName,
    timeZone
  );
  await createRemedy(
    {
      name: 'Arsenicum Album',
      potency: '30C',
      form: 'globules',
      unit: 'vials',
      quantity: 24,
      lowStockThreshold: 10,
      active: true,
      notes: 'Demo catalogue item',
    },
    actorId,
    actorName
  );
  await createRemedy(
    {
      name: 'Nux Vomica',
      potency: '200C',
      form: 'dilution',
      unit: 'bottles',
      quantity: 4,
      lowStockThreshold: 8,
      active: true,
      notes: 'Demo low-stock alert item',
    },
    actorId,
    actorName
  );
  await createFollowUp(
    {
      patientId: p2.id,
      patientCode: p2.patientCode,
      patientName: p2.fullName,
      consultationId: '',
      lastVisitDate: today,
      dueDate: today,
      status: 'due',
      outcome: '',
      assignedUserId: actorId,
      assignedUserName: actorName,
    },
    actorId,
    actorName
  );
  await createInvoice(
    {
      patient: p1,
      invoiceDate: today,
      lineItems: [{ description: 'Initial Consultation (Demo)', quantity: 1, unitPriceMinor: 100000, lineTotalMinor: 100000 }],
      discountMinor: 0,
      taxMinor: 0,
      initialPaidMinor: 60000,
      paymentMethod: 'cash',
      notes: 'Demo partial payment invoice',
    },
    actorId,
    actorName
  );
  await createExpense(
    {
      category: 'remedies',
      amountMinor: 250000,
      expenseDate: today,
      description: 'Demo pharmacy replenishment',
      paymentMethod: 'cash',
    },
    actorId,
    actorName
  );
}
