import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import {
  Archive,
  Edit2,
  Eye,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  Stethoscope,
  Ticket,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  createPatient,
  createPatientPortalToken,
  listConsultationsByPatient,
  listFollowUpsByPatient,
  listInvoices,
  listOpdTokensByPatient,
  listPatientPortalTokens,
  listPatients,
  listPrescriptionsByPatient,
  revokePatientPortalToken,
  updatePatient,
} from '../lib/clinicApi';
import {
  Consultation,
  FollowUp,
  Gender,
  Invoice,
  OpdToken,
  Patient,
  PatientAccessToken,
  PatientCategory,
  PrescriptionRecord,
} from '../types/clinic';
import { formatMoney, formatReadableDate, formatStatusLabel } from '../lib/utils';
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

type FilterTab = 'all' | 'OPD' | 'Chronic' | 'archived';

export default function PatientsPage() {
  const { profile, settings, canAccess } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { refreshTick } = useOutletContext<{ refreshTick: number }>() || { refreshTick: 0 };

  const canEdit = canAccess(['doctor', 'staff']);
  const canViewClinical = canAccess(['doctor']);
  const canViewPrescriptions = canAccess(['doctor', 'staff']);
  const canViewBilling = canAccess(['doctor']);

  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [queryText, setQueryText] = useState('');
  const [filter, setFilter] = useState<FilterTab>('all');

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(searchParams.get('new') === '1');
  const [editing, setEditing] = useState<Patient | null>(null);
  const [fullName, setFullName] = useState('');
  const [age, setAge] = useState('30');
  const [dob, setDob] = useState('');
  const [gender, setGender] = useState<Gender>('male');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [category, setCategory] = useState<PatientCategory>('OPD');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [saving, setSaving] = useState(false);

  // Profile modal
  const [selected, setSelected] = useState<Patient | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [patientHistory, setPatientHistory] = useState<{
    consultations: Consultation[];
    prescriptions: PrescriptionRecord[];
    opdTokens: OpdToken[];
    followUps: FollowUp[];
    invoices: Invoice[];
    tokens: PatientAccessToken[];
  }>({ consultations: [], prescriptions: [], opdTokens: [], followUps: [], invoices: [], tokens: [] });
  const [issuedQrCode, setIssuedQrCode] = useState<string | null>(null);

  const loadPatients = async () => {
    setLoading(true);
    try {
      const list = await listPatients();
      setPatients(list);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load patients.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPatients();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshTick]);

  const openCreate = () => {
    setEditing(null);
    setFullName('');
    setAge('30');
    setDob('');
    setGender('male');
    setPhone('');
    setAddress('');
    setCategory('OPD');
    setGuardianName('');
    setGuardianPhone('');
    setModalOpen(true);
  };

  const openEdit = (p: Patient) => {
    setEditing(p);
    setFullName(p.fullName);
    setAge(String(p.age));
    setDob(p.dob);
    setGender(p.gender);
    setPhone(p.phone);
    setAddress(p.address);
    setCategory(p.category);
    setGuardianName(p.guardianName);
    setGuardianPhone(p.guardianPhone);
    setModalOpen(true);
  };

  const duplicateWarning = useMemo(() => {
    const cleanPhone = phone.replace(/\D/g, '');
    const cleanName = fullName.trim().toLowerCase();
    if (!cleanPhone && cleanName.length < 3) return null;
    const match = patients.find((p) => {
      if (editing && p.id === editing.id) return false;
      const pPhone = p.phone.replace(/\D/g, '');
      return (cleanPhone.length >= 6 && pPhone === cleanPhone) || (cleanName.length >= 3 && p.fullName.toLowerCase() === cleanName);
    });
    return match ? `Possible duplicate: ${match.patientCode} (${match.fullName}, ${match.phone})` : null;
  }, [editing, fullName, patients, phone]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (fullName.trim().length < 2 || phone.trim().length < 5) {
      notify('Full name and phone number are required.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await updatePatient(
          editing.id,
          {
            fullName: fullName.trim(),
            age: Number(age) || 0,
            dob,
            gender,
            phone: phone.trim(),
            address: address.trim(),
            category,
            guardianName: guardianName.trim(),
            guardianPhone: guardianPhone.trim(),
          },
          profile.uid,
          profile.displayName
        );
        notify('Patient record updated.', 'success');
      } else {
        const created = await createPatient(
          {
            fullName: fullName.trim(),
            age: Number(age) || 0,
            dob,
            gender,
            phone: phone.trim(),
            address: address.trim(),
            category,
            guardianName: guardianName.trim(),
            guardianPhone: guardianPhone.trim(),
          },
          profile.uid,
          profile.displayName
        );
        notify(`Registered ${created.patientCode} (${created.fullName}).`, 'success');
      }
      setModalOpen(false);
      await loadPatients();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save patient.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleArchive = async (p: Patient) => {
    if (!profile) return;
    const nextStatus = p.status === 'active' ? 'archived' : 'active';
    try {
      await updatePatient(p.id, { status: nextStatus }, profile.uid, profile.displayName);
      notify(`Patient ${nextStatus === 'archived' ? 'archived' : 'restored'}.`, 'success');
      await loadPatients();
      if (selected?.id === p.id) setSelected({ ...p, status: nextStatus });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action failed.', 'error');
    }
  };

  const openProfile = async (p: Patient) => {
    setSelected(p);
    setIssuedQrCode(null);
    setProfileLoading(true);
    try {
      const [cons, rxs, opdToks, fus, invs, toks] = await Promise.all([
        canViewClinical ? listConsultationsByPatient(p.id).catch(() => []) : Promise.resolve([]),
        !canViewClinical && canViewPrescriptions
          ? listPrescriptionsByPatient(p.id).catch(() => [])
          : Promise.resolve([]),
        listOpdTokensByPatient(p.id).catch(() => []),
        listFollowUpsByPatient(p.id).catch(() => []),
        canViewBilling ? listInvoices().catch(() => []) : Promise.resolve([]),
        canViewClinical ? listPatientPortalTokens().catch(() => []) : Promise.resolve([]),
      ]);
      setPatientHistory({
        consultations: cons,
        prescriptions: rxs,
        opdTokens: opdToks,
        followUps: fus,
        invoices: invs.filter((i) => i.patientId === p.id),
        tokens: toks.filter((t) => t.patientId === p.id),
      });
    } finally {
      setProfileLoading(false);
    }
  };

  const handleIssuePortalToken = async () => {
    if (!selected || !profile) return;
    try {
      const res = await createPatientPortalToken(selected, 'prescription_view', 7, profile.uid, profile.displayName);
      setIssuedQrCode(res.rawCode);
      setPatientHistory((prev) => ({ ...prev, tokens: [res.record, ...prev.tokens] }));
      notify('Scoped 7-day portal reference hash stored.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not issue token.', 'error');
    }
  };

  const handleRevokeToken = async (id: string) => {
    if (!profile) return;
    try {
      await revokePatientPortalToken(id, profile.uid, profile.displayName);
      setPatientHistory((prev) => ({
        ...prev,
        tokens: prev.tokens.map((t) => (t.id === id ? { ...t, revoked: true } : t)),
      }));
      notify('Access token revoked.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not revoke token.', 'error');
    }
  };

  const filtered = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return patients.filter((p) => {
      if (filter === 'archived' && p.status !== 'archived') return false;
      if (filter !== 'archived' && p.status === 'archived') return false;
      if (filter === 'OPD' && p.category !== 'OPD') return false;
      if (filter === 'Chronic' && p.category !== 'Chronic') return false;
      if (!q) return true;
      return (
        p.fullName.toLowerCase().includes(q) ||
        p.patientCode.toLowerCase().includes(q) ||
        p.phone.toLowerCase().includes(q)
      );
    });
  }, [filter, patients, queryText]);

  return (
    <div>
      <PageHeader
        title="Patient Directory"
        description={`${patients.filter((p) => p.status === 'active').length} active records · Search by name, code, or phone`}
        actions={
          canEdit && (
            <button type="button" onClick={openCreate} className={btnPrimary}>
              <Plus className="w-4 h-4" />
              Add Patient
            </button>
          )
        }
      />

      {/* Search & Segmented Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Search name, patient code, or phone..."
            className={inputClass + ' pl-9'}
          />
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-surface border border-border-hairline rounded-lg self-start flex-wrap">
          {(['all', 'OPD', 'Chronic', 'archived'] as FilterTab[]).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                filter === tab ? 'bg-soft text-deep' : 'text-muted hover:text-ink'
              }`}
            >
              {tab === 'all' ? 'All' : tab === 'archived' ? 'Archived' : tab}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <LoadingRows rows={6} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No matching patients"
          description={
            patients.length === 0
              ? 'Register your first patient to begin issuing OPD tokens and recording consultations.'
              : 'Adjust your search query or filter tab.'
          }
          action={
            canEdit && (
              <button type="button" onClick={openCreate} className={btnPrimary}>
                <Plus className="w-4 h-4" /> Add Patient
              </button>
            )
          }
        />
      ) : (
        <>
          {/* Mobile Card Layout */}
          <div className="md:hidden space-y-3">
            {filtered.map((p) => (
              <div key={p.id} className="bg-surface border border-border-hairline rounded-xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => openProfile(p)}
                      className="font-semibold text-ink hover:text-primary text-left truncate block cursor-pointer"
                    >
                      {p.fullName}
                    </button>
                    <p className="text-xs text-muted font-mono tabular-nums">
                      {p.patientCode} &middot; {p.age}y {formatStatusLabel(p.gender)} &middot; {p.phone}
                    </p>
                  </div>
                  <StatusText label={p.status === 'archived' ? 'Archived' : p.category} tone={p.status === 'archived' ? 'neutral' : p.category === 'Chronic' ? 'blue' : 'neutral'} />
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border-hairline">
                  <button type="button" onClick={() => openProfile(p)} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-soft text-deep cursor-pointer">
                    <Eye className="w-3.5 h-3.5" /> Profile
                  </button>
                  {canEdit && (
                    <>
                      <button type="button" onClick={() => navigate(`/app/queue?patientId=${p.id}`)} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-border-hairline text-ink cursor-pointer">
                        <Ticket className="w-3.5 h-3.5" /> Token
                      </button>
                      <button type="button" onClick={() => openEdit(p)} className="p-1.5 rounded-lg text-muted hover:text-deep hover:bg-soft cursor-pointer" aria-label="Edit">
                        <Edit2 className="w-4 h-4" />
                      </button>
                    </>
                  )}
                  {canViewClinical && (
                    <button type="button" onClick={() => navigate(`/app/consult?patientId=${p.id}`)} className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-primary text-white cursor-pointer">
                      <Stethoscope className="w-3.5 h-3.5" /> Consult
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table Layout */}
          <div className="hidden md:block bg-surface border border-border-hairline rounded-xl overflow-x-auto">
            <table className="w-full text-sm min-w-[680px]">
              <thead>
                <tr className="border-b border-border-hairline bg-surface-subtle text-left text-xs font-semibold text-muted">
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Patient Name</th>
                  <th className="px-4 py-3">Age / Gender</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-surface-subtle/60 transition-colors">
                    <td className="px-4 py-3 font-mono text-xs text-deep font-medium tabular-nums">{p.patientCode}</td>
                    <td className="px-4 py-3">
                      <button type="button" onClick={() => openProfile(p)} className="font-medium text-ink hover:text-primary text-left cursor-pointer">
                        {p.fullName}
                      </button>
                      {p.status === 'archived' && <span className="ml-2 text-xs text-muted">(Archived)</span>}
                    </td>
                    <td className="px-4 py-3 text-muted tabular-nums">
                      {p.age}y &middot; {formatStatusLabel(p.gender)}
                    </td>
                    <td className="px-4 py-3 text-muted tabular-nums">{p.phone}</td>
                    <td className="px-4 py-3">
                      <StatusText label={p.category} tone={p.category === 'Chronic' ? 'blue' : 'neutral'} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => openProfile(p)} title="View Profile" className="p-1.5 rounded-md text-muted hover:text-deep hover:bg-soft cursor-pointer">
                          <Eye className="w-4 h-4" />
                        </button>
                        {canEdit && (
                          <>
                            <button type="button" onClick={() => openEdit(p)} title="Edit Patient" className="p-1.5 rounded-md text-muted hover:text-deep hover:bg-soft cursor-pointer">
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button type="button" onClick={() => navigate(`/app/queue?patientId=${p.id}`)} title="Issue Token" className="p-1.5 rounded-md text-muted hover:text-deep hover:bg-soft cursor-pointer">
                              <Ticket className="w-4 h-4" />
                            </button>
                          </>
                        )}
                        {canViewClinical && (
                          <button type="button" onClick={() => navigate(`/app/consult?patientId=${p.id}`)} title="New Consultation" className="p-1.5 rounded-md text-muted hover:text-deep hover:bg-soft cursor-pointer">
                            <Stethoscope className="w-4 h-4" />
                          </button>
                        )}
                        {canEdit && (
                          <button type="button" onClick={() => handleToggleArchive(p)} title={p.status === 'active' ? 'Archive Patient' : 'Restore Patient'} className="p-1.5 rounded-md text-muted hover:text-amber-700 hover:bg-soft cursor-pointer">
                            {p.status === 'active' ? <Archive className="w-4 h-4" /> : <RotateCcw className="w-4 h-4" />}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Patient ${editing.patientCode}` : 'Register New Patient'}
        subtitle={editing ? 'Patient code is immutable for audit consistency.' : 'A unique patient code (HBR-XXXX) is generated automatically.'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {duplicateWarning && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-300">
              {duplicateWarning}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label="Full Name" required>
              <input type="text" required maxLength={120} value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass} />
            </FormField>
            <FormField label="Phone" required>
              <input type="tel" required maxLength={40} value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />
            </FormField>
          </div>

          <div className="grid sm:grid-cols-3 gap-4">
            <FormField label="Age (Years)" required>
              <input type="number" min={0} max={140} required value={age} onChange={(e) => setAge(e.target.value)} className={inputClass} />
            </FormField>
            <FormField label="Date of Birth">
              <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} className={inputClass} />
            </FormField>
            <FormField label="Gender" required>
              <select value={gender} onChange={(e) => setGender(e.target.value as Gender)} className={inputClass}>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
            </FormField>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label="Category" required>
              <select value={category} onChange={(e) => setCategory(e.target.value as PatientCategory)} className={inputClass}>
                <option value="OPD">OPD</option>
                <option value="Chronic">Chronic</option>
              </select>
            </FormField>
            <FormField label="Address">
              <input type="text" maxLength={300} value={address} onChange={(e) => setAddress(e.target.value)} className={inputClass} />
            </FormField>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label="Guardian Name (Optional)">
              <input type="text" maxLength={120} value={guardianName} onChange={(e) => setGuardianName(e.target.value)} className={inputClass} />
            </FormField>
            <FormField label="Guardian Phone (Optional)">
              <input type="tel" maxLength={40} value={guardianPhone} onChange={(e) => setGuardianPhone(e.target.value)} className={inputClass} />
            </FormField>
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-border-hairline">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" disabled={saving} className={btnPrimary}>
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Register Patient'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Patient Profile Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.fullName}` : ''}
        subtitle={selected ? `${selected.patientCode} · ${selected.category} · ${formatStatusLabel(selected.status)}` : ''}
        maxWidth="max-w-3xl"
      >
        {selected && (
          <div className="space-y-6 text-sm">
            <div className="grid sm:grid-cols-3 gap-4 pb-5 border-b border-border-hairline">
              <div>
                <p className="text-xs text-muted">Phone</p>
                <p className="font-medium text-ink tabular-nums">{selected.phone}</p>
              </div>
              <div>
                <p className="text-xs text-muted">Age &amp; Gender</p>
                <p className="font-medium text-ink tabular-nums">{selected.age} yrs &middot; {formatStatusLabel(selected.gender)}</p>
              </div>
              <div>
                <p className="text-xs text-muted">Guardian</p>
                <p className="font-medium text-ink">{selected.guardianName || '—'}</p>
              </div>
              <div className="sm:col-span-3">
                <p className="text-xs text-muted">Address</p>
                <p className="text-ink">{selected.address || '—'}</p>
              </div>
            </div>

            {profileLoading ? (
              <LoadingRows rows={3} />
            ) : (
              <>
                {canViewPrescriptions && (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="font-semibold text-ink">
                        {canViewClinical ? 'Consultations & Prescriptions' : 'Prescriptions (Read-Only)'}
                      </h3>
                      {canViewClinical && (
                        <button type="button" onClick={() => navigate(`/app/consult?patientId=${selected.id}`)} className="text-xs font-medium text-primary hover:underline cursor-pointer">
                          + New Consultation
                        </button>
                      )}
                    </div>
                    {canViewClinical ? (
                      patientHistory.consultations.length === 0 ? (
                        <p className="text-xs text-muted">No consultations recorded yet.</p>
                      ) : (
                        <div className="divide-y divide-border-hairline border border-border-hairline rounded-lg">
                          {patientHistory.consultations.map((c) => (
                            <div key={c.id} className="px-4 py-3 flex items-center justify-between gap-4">
                              <div className="min-w-0">
                                <p className="font-medium text-ink">{formatReadableDate(c.visitDate)} &middot; {formatStatusLabel(c.caseType)}</p>
                                <p className="text-xs text-muted line-clamp-1">{c.complaints || 'No complaints entered'}</p>
                              </div>
                              <button
                                type="button"
                                onClick={() => navigate(`/app/consult?id=${c.id}`)}
                                className="text-xs font-medium text-primary hover:underline whitespace-nowrap cursor-pointer"
                              >
                                Open (v{c.version})
                              </button>
                            </div>
                          ))}
                        </div>
                      )
                    ) : patientHistory.prescriptions.length === 0 ? (
                      <p className="text-xs text-muted">No prescriptions recorded yet.</p>
                    ) : (
                      <div className="divide-y divide-border-hairline border border-border-hairline rounded-lg">
                        {patientHistory.prescriptions.map((rx) => (
                          <div key={rx.id} className="px-4 py-3 flex items-center justify-between gap-4">
                            <div className="min-w-0">
                              <p className="font-medium text-ink">{formatReadableDate(rx.visitDate)} &middot; {formatStatusLabel(rx.caseType)}</p>
                              <p className="text-xs text-muted line-clamp-1">
                                {rx.prescriptionItems.map((i) => `${i.name} ${i.potency}`).join(', ') || 'No remedies listed'}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => navigate(`/app/prescriptions?id=${rx.id}`)}
                              className="text-xs font-medium text-primary hover:underline whitespace-nowrap cursor-pointer"
                            >
                              View Rx
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* OPD Visit History */}
                <div>
                  <h3 className="font-semibold text-ink mb-2">OPD Token History</h3>
                  {patientHistory.opdTokens.length === 0 ? (
                    <p className="text-xs text-muted">No OPD tokens recorded.</p>
                  ) : (
                    <div className="divide-y divide-border-hairline border border-border-hairline rounded-lg text-xs">
                      {patientHistory.opdTokens.slice(0, 10).map((t) => (
                        <div key={t.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                          <div>
                            <span className="font-mono font-semibold text-deep">#{t.tokenNumber}</span>
                            <span className="text-muted"> &middot; {formatReadableDate(t.clinicDate)} &middot; {formatStatusLabel(t.source)}</span>
                          </div>
                          <StatusText label={formatStatusLabel(t.status)} tone={t.status === 'completed' ? 'green' : t.status === 'cancelled' ? 'red' : 'blue'} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Follow-Ups History */}
                <div>
                  <h3 className="font-semibold text-ink mb-2">Follow-Ups</h3>
                  {patientHistory.followUps.length === 0 ? (
                    <p className="text-xs text-muted">No follow-ups scheduled for this patient.</p>
                  ) : (
                    <div className="divide-y divide-border-hairline border border-border-hairline rounded-lg text-xs">
                      {patientHistory.followUps.map((f) => (
                        <div key={f.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                          <div>
                            <span className="font-medium text-ink">Due {formatReadableDate(f.dueDate)}</span>
                            {f.outcome && <span className="text-muted"> &middot; {f.outcome}</span>}
                          </div>
                          <StatusText label={formatStatusLabel(f.status)} tone={f.status === 'completed' ? 'green' : f.status === 'overdue' ? 'red' : 'amber'} />
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {canViewBilling && (
                  <div>
                    <h3 className="font-semibold text-ink mb-2">Billing Summary</h3>
                    {patientHistory.invoices.length === 0 ? (
                      <p className="text-xs text-muted">No invoices recorded.</p>
                    ) : (
                      <div className="divide-y divide-border-hairline border border-border-hairline rounded-lg">
                        {patientHistory.invoices.map((inv) => (
                          <div key={inv.id} className="px-4 py-3 flex items-center justify-between gap-4 tabular-nums">
                            <div>
                              <p className="font-medium text-ink font-mono text-xs">{inv.invoiceNumber}</p>
                              <p className="text-xs text-muted">{formatReadableDate(inv.invoiceDate)} &middot; {formatStatusLabel(inv.status)}</p>
                            </div>
                            <div className="text-right">
                              <p className="font-medium text-ink">{formatMoney(inv.totalMinor, settings.currency)}</p>
                              <p className="text-xs text-muted">Due {formatMoney(inv.dueMinor, settings.currency)}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {canViewClinical && (
                  <div className="pt-4 border-t border-border-hairline">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <h3 className="font-semibold text-ink flex items-center gap-1.5">
                        <QrCode className="w-4 h-4 text-primary" />
                        Portal Reference Hashes (Admin Storage Only)
                      </h3>
                      <button type="button" onClick={handleIssuePortalToken} className={btnSecondary}>
                        Issue 7-Day Link Code
                      </button>
                    </div>
                    <p className="text-[11px] text-muted mb-2">
                      Only SHA-256 hashes are saved in Firestore. Self-service patient verification endpoint requires separate approval before launch.
                    </p>
                    {issuedQrCode && (
                      <div className="mb-3 p-3 rounded-lg bg-soft border border-border-hairline text-xs">
                        One-time reference code:{' '}
                        <span className="font-mono font-semibold text-deep">{issuedQrCode}</span>
                      </div>
                    )}
                    {patientHistory.tokens.length === 0 ? (
                      <p className="text-xs text-muted">No portal access tokens issued for this patient.</p>
                    ) : (
                      <div className="divide-y divide-border-hairline border border-border-hairline rounded-lg text-xs">
                        {patientHistory.tokens.map((t) => (
                          <div key={t.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                            <div>
                              <span className="font-mono text-ink">{t.tokenHash.slice(0, 12)}...</span>
                              <span className="text-muted"> &middot; Expires {t.expiresAt.slice(0, 10)}</span>
                            </div>
                            {t.revoked ? (
                              <StatusText label="Revoked" tone="red" />
                            ) : (
                              <button type="button" onClick={() => handleRevokeToken(t.id)} className="text-red-600 dark:text-red-400 font-medium hover:underline cursor-pointer">
                                Revoke
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
