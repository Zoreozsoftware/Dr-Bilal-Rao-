import React, { useEffect, useState } from 'react';
import { Plus, RefreshCw, Save, Trash2, UserPlus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  createStaffProfileDocs,
  listAuditLogs,
  listUsers,
  saveClinicSettings,
  savePublicClinic,
  updateStaffRoleAndStatus,
} from '../lib/clinicApi';
import { createStaffAuthAccount, FIREBASE_DATABASE_ID, FIREBASE_PROJECT_ID } from '../lib/firebase';
import {
  AccentTheme,
  AuditLog,
  BOOTSTRAPPED_ADMIN_EMAIL,
  ClinicSettings,
  CurrencyCode,
  DoctorPublicCard,
  PublicClinicProfile,
  ROLE_LABELS,
  StaffStatus,
  UserProfile,
  UserRole,
} from '../types/clinic';
import { formatTimestamp, minorToInputString, parseMoneyInputToMinor } from '../lib/utils';
import {
  btnPrimary,
  btnSecondary,
  EmptyState,
  FormField,
  inputClass,
  LoadingRows,
  Modal,
  PageHeader,
  StatusText,
} from '../components/ui';
import { useToast } from '../components/Toast';

type SettingsTab = 'profile' | 'clinic' | 'website' | 'users' | 'audit' | 'sync';

export default function SettingsPage() {
  const {
    profile,
    settings,
    publicClinic,
    isOwnerAdmin,
    themeMode,
    accentTheme,
    connectionOk,
    connectionDetail,
    lastSyncAt,
    setThemeMode,
    setAccentTheme,
    updateOwnDisplayName,
    refreshClinicConfig,
  } = useAuth();
  const { notify } = useToast();

  const [tab, setTab] = useState<SettingsTab>('profile');
  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [saving, setSaving] = useState(false);

  // Operational clinic settings
  const [clinicForm, setClinicForm] = useState<Omit<ClinicSettings, 'updatedAt' | 'updatedBy'>>({
    clinicName: settings.clinicName,
    timezone: settings.timezone,
    currency: settings.currency,
    defaultConsultationFeeMinor: settings.defaultConsultationFeeMinor,
    defaultLowStockThreshold: settings.defaultLowStockThreshold,
    prescriptionHeader: settings.prescriptionHeader,
    prescriptionFooter: settings.prescriptionFooter,
    autoDeductStockOnPrescription: settings.autoDeductStockOnPrescription,
  });
  const [feeInput, setFeeInput] = useState(minorToInputString(settings.defaultConsultationFeeMinor));

  // Public website form
  const [pubForm, setPubForm] = useState<Omit<PublicClinicProfile, 'updatedAt' | 'updatedBy'>>({
    clinicName: publicClinic.clinicName,
    tagline: publicClinic.tagline,
    intro: publicClinic.intro,
    phone: publicClinic.phone,
    whatsapp: publicClinic.whatsapp,
    address: publicClinic.address,
    mapUrl: publicClinic.mapUrl,
    portalGuidance: publicClinic.portalGuidance,
    disclaimer: publicClinic.disclaimer,
    privacyNotice: publicClinic.privacyNotice,
    doctors: publicClinic.doctors,
    weeklySchedule: publicClinic.weeklySchedule,
  });

  // Users & audit
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);

  // Create Staff Account modal (Spark plan secondary Firebase App)
  const [createStaffOpen, setCreateStaffOpen] = useState(false);
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffEmail, setNewStaffEmail] = useState('');
  const [newStaffPassword, setNewStaffPassword] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<'staff' | 'doctor'>('staff');
  const [creatingStaff, setCreatingStaff] = useState(false);

  // Hydrate forms when async profile / config finishes loading
  useEffect(() => {
    if (profile?.displayName) {
      setDisplayName(profile.displayName);
    }
  }, [profile?.displayName]);

  useEffect(() => {
    setClinicForm({
      clinicName: settings.clinicName,
      timezone: settings.timezone,
      currency: settings.currency,
      defaultConsultationFeeMinor: settings.defaultConsultationFeeMinor,
      defaultLowStockThreshold: settings.defaultLowStockThreshold,
      prescriptionHeader: settings.prescriptionHeader,
      prescriptionFooter: settings.prescriptionFooter,
      autoDeductStockOnPrescription: settings.autoDeductStockOnPrescription,
    });
    setFeeInput(minorToInputString(settings.defaultConsultationFeeMinor));
  }, [settings]);

  useEffect(() => {
    setPubForm({
      clinicName: publicClinic.clinicName,
      tagline: publicClinic.tagline,
      intro: publicClinic.intro,
      phone: publicClinic.phone,
      whatsapp: publicClinic.whatsapp,
      address: publicClinic.address,
      mapUrl: publicClinic.mapUrl,
      portalGuidance: publicClinic.portalGuidance,
      disclaimer: publicClinic.disclaimer,
      privacyNotice: publicClinic.privacyNotice,
      doctors: publicClinic.doctors,
      weeklySchedule: publicClinic.weeklySchedule,
    });
  }, [publicClinic]);

  const loadUsers = async () => {
    setUsersLoading(true);
    try {
      const data = await listUsers();
      setUsers(data);
    } catch {
      notify('Unable to load users.', 'error');
    } finally {
      setUsersLoading(false);
    }
  };

  const loadAudit = async () => {
    setAuditLoading(true);
    try {
      const data = await listAuditLogs();
      setAuditLogs(data);
    } catch {
      notify('Unable to load audit logs.', 'error');
    } finally {
      setAuditLoading(false);
    }
  };

  useEffect(() => {
    if (isOwnerAdmin && tab === 'users') {
      loadUsers();
    }
    if (isOwnerAdmin && tab === 'audit') {
      loadAudit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOwnerAdmin, tab]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateOwnDisplayName(displayName);
      notify('Profile updated.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveClinic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      await saveClinicSettings(
        {
          ...clinicForm,
          defaultConsultationFeeMinor: parseMoneyInputToMinor(feeInput),
        },
        profile.uid,
        profile.displayName
      );
      await refreshClinicConfig();
      notify('Clinic defaults saved.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveWebsite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      await savePublicClinic(pubForm, profile.uid, profile.displayName);
      await refreshClinicConfig();
      notify('Public website updated.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save website content.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateUser = async (target: UserProfile, role: UserRole, status: StaffStatus) => {
    if (!profile) return;
    if (target.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
      notify('The primary Owner Doctor account cannot be demoted or deactivated.', 'error');
      return;
    }
    try {
      await updateStaffRoleAndStatus(target, role, status, profile.uid, profile.displayName);
      setUsers((prev) => prev.map((u) => (u.uid === target.uid ? { ...u, role, status } : u)));
      notify(`Updated ${target.displayName} (${ROLE_LABELS[role]}).`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update role.', 'error');
    }
  };

  const handleCreateStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const cleanName = newStaffName.trim();
    const cleanEmail = newStaffEmail.trim().toLowerCase();
    if (!cleanName || !cleanEmail) {
      notify('Enter full name and email address.', 'error');
      return;
    }
    if (newStaffPassword.length < 8) {
      notify('Temporary password must be at least 8 characters.', 'error');
      return;
    }
    setCreatingStaff(true);
    try {
      const created = await createStaffAuthAccount(cleanEmail, newStaffPassword, cleanName);
      await createStaffProfileDocs(
        {
          uid: created.uid,
          email: created.email,
          displayName: cleanName,
          role: newStaffRole,
        },
        profile.uid,
        profile.displayName
      );
      setCreateStaffOpen(false);
      setNewStaffName('');
      setNewStaffEmail('');
      setNewStaffPassword('');
      setNewStaffRole('staff');
      notify(`Created ${ROLE_LABELS[newStaffRole]} account and sent verification email.`, 'success');
      await loadUsers();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not create account.';
      notify(
        message.includes('operation-not-allowed')
          ? 'Email/Password sign-in is disabled in Firebase Console. Enable it under Authentication → Sign-in method.'
          : message,
        'error'
      );
    } finally {
      setCreatingStaff(false);
    }
  };

  const normalizeRoleValue = (role: UserRole): 'doctor' | 'staff' | 'pending' => {
    if (role === 'owner_admin' || role === 'doctor') return 'doctor';
    if (role === 'pending') return 'pending';
    return 'staff';
  };

  const isPrimaryOwner = (u: UserProfile) =>
    u.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  const tabs: { id: SettingsTab; label: string; adminOnly?: boolean }[] = [
    { id: 'profile', label: 'Profile & Theme' },
    { id: 'clinic', label: 'Clinic Defaults', adminOnly: true },
    { id: 'website', label: 'Public Website', adminOnly: true },
    { id: 'users', label: 'Users & Roles', adminOnly: true },
    { id: 'audit', label: 'Audit Trail', adminOnly: true },
    { id: 'sync', label: 'Sync & Database' },
  ];

  const updateDoctor = (idx: number, patch: Partial<DoctorPublicCard>) => {
    setPubForm((prev) => ({
      ...prev,
      doctors: prev.doctors.map((d, i) => (i === idx ? { ...d, ...patch } : d)),
    }));
  };

  return (
    <div>
      <PageHeader
        title="Settings"
        description="Manage personal appearance, clinic configuration, public website copy, roles, and audit logs"
      />

      <div className="flex gap-1 p-1 bg-surface border border-border-hairline rounded-lg mb-6 overflow-x-auto max-w-full w-fit">
        {tabs
          .filter((t) => !t.adminOnly || isOwnerAdmin)
          .map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                tab === t.id ? 'bg-soft text-deep' : 'text-muted hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
      </div>

      {tab === 'profile' && (
        <div className="max-w-xl bg-surface border border-border-hairline rounded-xl p-5 sm:p-6 space-y-6">
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <h2 className="text-sm font-semibold text-ink">Account Profile</h2>
            <FormField label="Display Name" required>
              <input
                type="text"
                required
                maxLength={100}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className={inputClass}
              />
            </FormField>
            <div className="text-xs text-muted space-y-1">
              <p>
                Email: <span className="text-ink">{profile?.email}</span>
              </p>
              <p>
                Role: <span className="text-primary font-medium">{profile ? ROLE_LABELS[profile.role] : ''}</span>
              </p>
            </div>
            <button type="submit" disabled={saving} className={btnPrimary}>
              <Save className="w-4 h-4" /> Save Name
            </button>
          </form>

          <div className="pt-5 border-t border-border-hairline space-y-4">
            <h2 className="text-sm font-semibold text-ink">Appearance</h2>
            <div className="flex flex-wrap gap-2">
              {(['light', 'dark'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setThemeMode(m)}
                  className={`px-4 py-2 text-xs font-medium rounded-lg border cursor-pointer capitalize ${
                    themeMode === m ? 'border-primary bg-soft text-deep' : 'border-border-hairline text-muted'
                  }`}
                >
                  {m} Mode
                </button>
              ))}
            </div>
            <div className="flex flex-wrap gap-2">
              {(['sky', 'cobalt', 'slate'] as AccentTheme[]).map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => setAccentTheme(a)}
                  className={`px-4 py-2 text-xs font-medium rounded-lg border cursor-pointer capitalize ${
                    accentTheme === a ? 'border-primary bg-soft text-deep' : 'border-border-hairline text-muted'
                  }`}
                >
                  {a} Blue
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'clinic' && isOwnerAdmin && (
        <form onSubmit={handleSaveClinic} className="max-w-2xl bg-surface border border-border-hairline rounded-xl p-5 sm:p-6 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label="Clinic Name" required>
              <input
                type="text"
                required
                value={clinicForm.clinicName}
                onChange={(e) => setClinicForm({ ...clinicForm, clinicName: e.target.value })}
                className={inputClass}
              />
            </FormField>
            <FormField label="Time Zone" required>
              <input
                type="text"
                required
                value={clinicForm.timezone}
                onChange={(e) => setClinicForm({ ...clinicForm, timezone: e.target.value })}
                className={inputClass}
              />
            </FormField>
          </div>
          <div className="grid sm:grid-cols-3 gap-4">
            <FormField label="Currency">
              <select
                value={clinicForm.currency}
                onChange={(e) => setClinicForm({ ...clinicForm, currency: e.target.value as CurrencyCode })}
                className={inputClass}
              >
                <option value="PKR">PKR</option>
                <option value="USD">USD</option>
                <option value="GBP">GBP</option>
                <option value="AED">AED</option>
              </select>
            </FormField>
            <FormField label="Default Consultation Fee">
              <input
                type="text"
                inputMode="decimal"
                value={feeInput}
                onChange={(e) => setFeeInput(e.target.value)}
                className={inputClass + ' font-mono tabular-nums'}
              />
            </FormField>
            <FormField label="Default Low-Stock Alert">
              <input
                type="number"
                min={0}
                value={clinicForm.defaultLowStockThreshold}
                onChange={(e) =>
                  setClinicForm({ ...clinicForm, defaultLowStockThreshold: Number(e.target.value) || 0 })
                }
                className={inputClass}
              />
            </FormField>
          </div>
          <FormField label="Prescription Header Subtitle">
            <input
              type="text"
              maxLength={300}
              value={clinicForm.prescriptionHeader}
              onChange={(e) => setClinicForm({ ...clinicForm, prescriptionHeader: e.target.value })}
              className={inputClass}
            />
          </FormField>
          <FormField label="Prescription Footer Advice">
            <textarea
              rows={2}
              maxLength={400}
              value={clinicForm.prescriptionFooter}
              onChange={(e) => setClinicForm({ ...clinicForm, prescriptionFooter: e.target.value })}
              className={inputClass}
            />
          </FormField>
          <label className="flex items-center gap-2 text-xs text-muted cursor-pointer">
            <input
              type="checkbox"
              checked={clinicForm.autoDeductStockOnPrescription}
              onChange={(e) =>
                setClinicForm({ ...clinicForm, autoDeductStockOnPrescription: e.target.checked })
              }
            />
            Auto-deduct matching pharmacy stock when finalising a prescription
          </label>
          <div className="pt-3 border-t border-border-hairline flex justify-end">
            <button type="submit" disabled={saving} className={btnPrimary}>
              <Save className="w-4 h-4" /> Save Defaults
            </button>
          </div>
        </form>
      )}

      {tab === 'website' && isOwnerAdmin && (
        <form onSubmit={handleSaveWebsite} className="max-w-3xl bg-surface border border-border-hairline rounded-xl p-5 sm:p-6 space-y-5">
          <p className="text-xs text-muted">Only approved public information should be saved here. Never enter patient data.</p>
          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label="Public Clinic Name" required>
              <input
                type="text"
                required
                value={pubForm.clinicName}
                onChange={(e) => setPubForm({ ...pubForm, clinicName: e.target.value })}
                className={inputClass}
              />
            </FormField>
            <FormField label="Phone">
              <input
                type="text"
                maxLength={40}
                value={pubForm.phone}
                onChange={(e) => setPubForm({ ...pubForm, phone: e.target.value })}
                className={inputClass}
              />
            </FormField>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label="WhatsApp Digits (optional)">
              <input
                type="text"
                maxLength={40}
                placeholder="e.g. 923001234567"
                value={pubForm.whatsapp}
                onChange={(e) => setPubForm({ ...pubForm, whatsapp: e.target.value })}
                className={inputClass}
              />
            </FormField>
            <FormField label="Google Maps URL (https)">
              <input
                type="url"
                maxLength={400}
                value={pubForm.mapUrl}
                onChange={(e) => setPubForm({ ...pubForm, mapUrl: e.target.value })}
                className={inputClass}
              />
            </FormField>
          </div>
          <FormField label="Address">
            <input
              type="text"
              maxLength={300}
              value={pubForm.address}
              onChange={(e) => setPubForm({ ...pubForm, address: e.target.value })}
              className={inputClass}
            />
          </FormField>
          <FormField label="Hero Tagline">
            <input
              type="text"
              maxLength={240}
              value={pubForm.tagline}
              onChange={(e) => setPubForm({ ...pubForm, tagline: e.target.value })}
              className={inputClass}
            />
          </FormField>
          <FormField label="Clinic Introduction">
            <textarea
              rows={3}
              maxLength={1200}
              value={pubForm.intro}
              onChange={(e) => setPubForm({ ...pubForm, intro: e.target.value })}
              className={inputClass}
            />
          </FormField>

          <div className="pt-4 border-t border-border-hairline space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-ink">Doctor Profiles (up to 6)</h3>
              <button
                type="button"
                disabled={pubForm.doctors.length >= 6}
                onClick={() =>
                  setPubForm((prev) => ({
                    ...prev,
                    doctors: [
                      ...prev.doctors,
                      { name: '', designation: '', credentials: '', bio: '', availability: '' },
                    ],
                  }))
                }
                className="text-xs text-primary font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" /> Add Doctor
              </button>
            </div>
            {pubForm.doctors.map((d, i) => (
              <div key={i} className="p-4 rounded-lg bg-canvas border border-border-hairline space-y-3">
                <div className="flex justify-between items-center">
                  <span className="text-xs font-medium text-muted">Doctor #{i + 1}</span>
                  {pubForm.doctors.length > 1 && (
                    <button
                      type="button"
                      onClick={() =>
                        setPubForm((prev) => ({
                          ...prev,
                          doctors: prev.doctors.filter((_, idx) => idx !== i),
                        }))
                      }
                      className="text-muted hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <input
                    placeholder="Full name"
                    value={d.name}
                    onChange={(e) => updateDoctor(i, { name: e.target.value })}
                    className={inputClass}
                  />
                  <input
                    placeholder="Designation"
                    value={d.designation}
                    onChange={(e) => updateDoctor(i, { designation: e.target.value })}
                    className={inputClass}
                  />
                  <input
                    placeholder="Credentials"
                    value={d.credentials}
                    onChange={(e) => updateDoctor(i, { credentials: e.target.value })}
                    className={inputClass}
                  />
                  <input
                    placeholder="Availability"
                    value={d.availability}
                    onChange={(e) => updateDoctor(i, { availability: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <textarea
                  rows={2}
                  placeholder="Approved biography"
                  value={d.bio}
                  onChange={(e) => updateDoctor(i, { bio: e.target.value })}
                  className={inputClass}
                />
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-border-hairline space-y-2">
            <h3 className="text-sm font-semibold text-ink">Weekly Schedule</h3>
            {pubForm.weeklySchedule.map((row, i) => (
              <div key={row.day} className="grid grid-cols-12 gap-2 items-center text-sm">
                <span className="col-span-3 font-medium text-ink text-xs sm:text-sm">{row.day}</span>
                <input
                  value={row.hours}
                  onChange={(e) =>
                    setPubForm((prev) => ({
                      ...prev,
                      weeklySchedule: prev.weeklySchedule.map((x, idx) =>
                        idx === i ? { ...x, hours: e.target.value } : x
                      ),
                    }))
                  }
                  className={inputClass + ' col-span-5'}
                />
                <select
                  value={row.status}
                  onChange={(e) =>
                    setPubForm((prev) => ({
                      ...prev,
                      weeklySchedule: prev.weeklySchedule.map((x, idx) =>
                        idx === i
                          ? { ...x, status: e.target.value as 'open' | 'appointment' | 'closed' }
                          : x
                      ),
                    }))
                  }
                  className={inputClass + ' col-span-4'}
                >
                  <option value="open">Open</option>
                  <option value="appointment">By Appointment</option>
                  <option value="closed">Closed</option>
                </select>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-border-hairline flex justify-end">
            <button type="submit" disabled={saving} className={btnPrimary}>
              <Save className="w-4 h-4" /> Publish Public Info
            </button>
          </div>
        </form>
      )}

      {tab === 'users' && isOwnerAdmin && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface border border-border-hairline rounded-xl p-4">
            <div className="text-xs text-muted">
              <p className="font-semibold text-ink text-sm">Team Accounts</p>
              <p className="mt-0.5">
                Create Email/Password accounts for Staff or Doctors without signing yourself out. No public self-registration is enabled.
              </p>
            </div>
            <button type="button" onClick={() => setCreateStaffOpen(true)} className={btnPrimary + ' shrink-0'}>
              <UserPlus className="w-4 h-4" /> Add Staff Account
            </button>
          </div>

          {usersLoading ? (
            <LoadingRows rows={4} />
          ) : users.length === 0 ? (
            <EmptyState
              title="No user records found"
              description="Create a staff account or refresh after signing in."
              action={
                <button type="button" onClick={() => setCreateStaffOpen(true)} className={btnPrimary}>
                  <UserPlus className="w-4 h-4" /> Add Staff Account
                </button>
              }
            />
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block bg-surface border border-border-hairline rounded-xl overflow-x-auto">
                <table className="w-full text-sm min-w-[680px]">
                  <thead>
                    <tr className="border-b border-border-hairline bg-surface-subtle text-left text-xs font-semibold text-muted">
                      <th className="px-4 py-3">Staff Member</th>
                      <th className="px-4 py-3">Email</th>
                      <th className="px-4 py-3">Role</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline">
                    {users.map((u) => {
                      const locked = isPrimaryOwner(u);
                      return (
                        <tr key={u.uid}>
                          <td className="px-4 py-3 font-medium text-ink">
                            {u.displayName}
                            {locked && (
                              <span className="ml-2 text-[11px] font-medium text-deep bg-soft px-2 py-0.5 rounded">
                                Primary Owner
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-muted text-xs">{u.email}</td>
                          <td className="px-4 py-3">
                            <select
                              disabled={locked}
                              value={normalizeRoleValue(u.role)}
                              onChange={(e) => handleUpdateUser(u, e.target.value as UserRole, u.status)}
                              className="px-2 py-1 text-xs bg-surface border border-border-hairline rounded-md text-ink disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                              <option value="doctor">Doctor</option>
                              <option value="staff">Staff</option>
                              <option value="pending">Pending Approval</option>
                            </select>
                          </td>
                          <td className="px-4 py-3">
                            <select
                              disabled={locked}
                              value={u.status}
                              onChange={(e) => handleUpdateUser(u, u.role, e.target.value as StaffStatus)}
                              className="px-2 py-1 text-xs bg-surface border border-border-hairline rounded-md text-ink disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                              <option value="active">Active</option>
                              <option value="pending">Pending</option>
                              <option value="inactive">Inactive</option>
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden space-y-3">
                {users.map((u) => {
                  const locked = isPrimaryOwner(u);
                  return (
                    <div key={u.uid} className="bg-surface border border-border-hairline rounded-xl p-4 space-y-3">
                      <div>
                        <p className="font-medium text-ink">
                          {u.displayName}
                          {locked && (
                            <span className="ml-2 text-[11px] font-medium text-deep bg-soft px-2 py-0.5 rounded">
                              Owner
                            </span>
                          )}
                        </p>
                        <p className="text-xs text-muted mt-0.5 break-all">{u.email}</p>
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border-hairline">
                        <div>
                          <label className="text-[11px] text-muted block mb-1">Role</label>
                          <select
                            disabled={locked}
                            value={normalizeRoleValue(u.role)}
                            onChange={(e) => handleUpdateUser(u, e.target.value as UserRole, u.status)}
                            className="w-full px-2 py-1.5 text-xs bg-surface border border-border-hairline rounded-md text-ink disabled:opacity-60"
                          >
                            <option value="doctor">Doctor</option>
                            <option value="staff">Staff</option>
                            <option value="pending">Pending</option>
                          </select>
                        </div>
                        <div>
                          <label className="text-[11px] text-muted block mb-1">Status</label>
                          <select
                            disabled={locked}
                            value={u.status}
                            onChange={(e) => handleUpdateUser(u, u.role, e.target.value as StaffStatus)}
                            className="w-full px-2 py-1.5 text-xs bg-surface border border-border-hairline rounded-md text-ink disabled:opacity-60"
                          >
                            <option value="active">Active</option>
                            <option value="pending">Pending</option>
                            <option value="inactive">Inactive</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'audit' && isOwnerAdmin && (
        auditLoading ? (
          <LoadingRows rows={6} />
        ) : auditLogs.length === 0 ? (
          <EmptyState
            title="No audit events yet"
            description="Key administrative, clinical, prescription, stock, and finance actions are logged here."
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block bg-surface border border-border-hairline rounded-xl overflow-x-auto">
              <table className="w-full text-sm min-w-[680px]">
                <thead>
                  <tr className="border-b border-border-hairline bg-surface-subtle text-left text-xs font-semibold text-muted">
                    <th className="px-4 py-3">Time</th>
                    <th className="px-4 py-3">Actor</th>
                    <th className="px-4 py-3">Action</th>
                    <th className="px-4 py-3">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-4 py-3 text-xs text-muted tabular-nums whitespace-nowrap">
                        {formatTimestamp(log.createdAt)}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-ink">{log.actorName}</td>
                      <td className="px-4 py-3 font-mono text-xs text-deep">
                        {log.entity}.{log.action}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted">{log.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {auditLogs.map((log) => (
                <div key={log.id} className="bg-surface border border-border-hairline rounded-xl p-4 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-xs text-deep font-semibold">
                      {log.entity}.{log.action}
                    </span>
                    <span className="text-[11px] text-muted tabular-nums">{formatTimestamp(log.createdAt)}</span>
                  </div>
                  <p className="text-xs text-ink">{log.summary}</p>
                  <p className="text-[11px] text-muted">By {log.actorName}</p>
                </div>
              ))}
            </div>
          </>
        )
      )}

      {tab === 'sync' && (
        <div className="max-w-xl bg-surface border border-border-hairline rounded-xl p-5 sm:p-6 space-y-4 text-sm">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold text-ink">Firestore Connection</h2>
            <StatusText label={connectionOk ? 'Connected' : 'Offline / Check Config'} tone={connectionOk ? 'green' : 'red'} />
          </div>
          <div className="space-y-2 text-xs text-muted border-t border-border-hairline pt-4">
            <p>
              Project ID: <span className="font-mono text-ink">{FIREBASE_PROJECT_ID}</span>
            </p>
            <p>
              Database ID: <span className="font-mono text-ink break-all">{FIREBASE_DATABASE_ID}</span>
            </p>
            <p>
              Last Sync:{' '}
              <span className="text-ink tabular-nums">
                {lastSyncAt ? lastSyncAt.toLocaleString() : 'Not synced yet'}
              </span>
            </p>
            {connectionDetail && (
              <p className="text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-lg p-2.5 mt-2">
                {connectionDetail}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() =>
              refreshClinicConfig()
                .then(() => notify('Configuration refreshed.', 'success'))
                .catch((err) =>
                  notify(err instanceof Error ? err.message : 'Unable to refresh configuration.', 'error')
                )
            }
            className={btnSecondary}
          >
            <RefreshCw className="w-4 h-4" />
            Refresh Configuration Now
          </button>
        </div>
      )}

      {/* Create Staff Account Modal */}
      <Modal
        open={createStaffOpen}
        onClose={() => setCreateStaffOpen(false)}
        title="Add Team Member Account"
        subtitle="Creates a Firebase Auth Email/Password login via an isolated session and sends a verification email."
      >
        <form onSubmit={handleCreateStaff} className="space-y-4">
          <FormField label="Full Name" required>
            <input
              type="text"
              required
              maxLength={100}
              value={newStaffName}
              onChange={(e) => setNewStaffName(e.target.value)}
              placeholder="e.g. Ayesha Khan"
              className={inputClass}
            />
          </FormField>
          <FormField label="Email Address" required>
            <input
              type="email"
              required
              maxLength={160}
              value={newStaffEmail}
              onChange={(e) => setNewStaffEmail(e.target.value)}
              placeholder="staff@drbilalrao.clinic"
              className={inputClass}
            />
          </FormField>
          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label="Temporary Password (min 8 chars)" required>
              <input
                type="password"
                required
                minLength={8}
                maxLength={64}
                value={newStaffPassword}
                onChange={(e) => setNewStaffPassword(e.target.value)}
                placeholder="Share securely & change later"
                className={inputClass}
              />
            </FormField>
            <FormField label="Role" required>
              <select
                value={newStaffRole}
                onChange={(e) => setNewStaffRole(e.target.value as 'staff' | 'doctor')}
                className={inputClass}
              >
                <option value="staff">Staff (Operations Only)</option>
                <option value="doctor">Doctor (Clinical & Finance)</option>
              </select>
            </FormField>
          </div>
          <p className="text-[11px] text-muted bg-canvas border border-border-hairline rounded-lg p-3">
            Note: Ensure <strong>Email/Password</strong> is enabled under Firebase Console → Authentication → Sign-in method.
            Staff members can use &ldquo;Forgot password?&rdquo; on the Staff Login page anytime to set their own password.
          </p>
          <div className="flex justify-end gap-3 pt-3 border-t border-border-hairline">
            <button type="button" onClick={() => setCreateStaffOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" disabled={creatingStaff} className={btnPrimary}>
              {creatingStaff ? 'Creating...' : 'Create Account'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
