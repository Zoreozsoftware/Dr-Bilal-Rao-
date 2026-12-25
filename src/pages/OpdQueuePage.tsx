import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Plus, Stethoscope, UserPlus } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  convertAppointmentToPatientToken,
  createPatient,
  issueOpdToken,
  listAppointments,
  listOpdTokens,
  listPatients,
  listStaffDirectory,
  updateAppointmentStatus,
  updateOpdTokenStatus,
} from '../lib/clinicApi';
import {
  AppointmentRequest,
  AppointmentStatus,
  Gender,
  OpdToken,
  Patient,
  StaffDirectoryEntry,
  TokenSource,
  TokenStatus,
} from '../types/clinic';
import { formatStatusLabel, formatTimestamp, getTodayInTimezone } from '../lib/utils';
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

export default function OpdQueuePage() {
  const { profile, settings, canAccess } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { refreshTick } = useOutletContext<{ refreshTick: number }>() || { refreshTick: 0 };

  const [tab, setTab] = useState<'queue' | 'requests'>('queue');
  const [clinicDate, setClinicDate] = useState(getTodayInTimezone(settings.timezone));
  const [tokens, setTokens] = useState<OpdToken[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [doctors, setDoctors] = useState<StaffDirectoryEntry[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRequest[]>([]);
  const [loading, setLoading] = useState(true);

  // Confirm modal for Complete / Cancel
  const [confirmAction, setConfirmAction] = useState<{ token: OpdToken; status: TokenStatus } | null>(null);
  const [convertingId, setConvertingId] = useState<string | null>(null);

  // Issue token modal
  const [modalOpen, setModalOpen] = useState(
    searchParams.get('new') === '1' || Boolean(searchParams.get('patientId'))
  );
  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [selectedPatientId, setSelectedPatientId] = useState(searchParams.get('patientId') || '');
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newAge, setNewAge] = useState('30');
  const [newGender, setNewGender] = useState<Gender>('male');
  const [source, setSource] = useState<TokenSource>('walk_in');
  const [practitionerId, setPractitionerId] = useState('');
  const [issueNote, setIssueNote] = useState('');
  const [issuing, setIssuing] = useState(false);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [tList, pList, sList, aList] = await Promise.all([
        listOpdTokens(clinicDate),
        listPatients(),
        listStaffDirectory().catch(() => []),
        listAppointments().catch(() => []),
      ]);
      setTokens(tList);
      setPatients(pList.filter((p) => p.status === 'active'));
      const activeDoctors = sList.filter(
        (s) => s.active && (s.role === 'owner_admin' || s.role === 'doctor')
      );
      setDoctors(activeDoctors);
      if (!practitionerId && activeDoctors.length > 0) {
        setPractitionerId(activeDoctors[0].uid);
      } else if (!practitionerId && profile && canAccess(['doctor'])) {
        setPractitionerId(profile.uid);
      }
      setAppointments(aList);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load OPD queue.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clinicDate, refreshTick]);

  const duplicateWarning = useMemo(() => {
    if (mode !== 'new') return null;
    const n = newName.trim().toLowerCase();
    const ph = newPhone.replace(/\D/g, '');
    if (n.length < 3 && ph.length < 6) return null;
    return patients.find(
      (p) =>
        (n.length >= 3 && p.fullName.toLowerCase() === n) ||
        (ph.length >= 6 && p.phone.replace(/\D/g, '') === ph)
    );
  }, [mode, newName, newPhone, patients]);

  const handleIssueToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setIssuing(true);
    try {
      let targetPatient: Patient | undefined;
      if (mode === 'existing') {
        targetPatient = patients.find((p) => p.id === selectedPatientId);
        if (!targetPatient) {
          notify('Please select an existing patient.', 'error');
          setIssuing(false);
          return;
        }
      } else {
        if (newName.trim().length < 2 || newPhone.trim().length < 5) {
          notify('Enter patient name and phone number.', 'error');
          setIssuing(false);
          return;
        }
        targetPatient = await createPatient(
          {
            fullName: newName.trim(),
            phone: newPhone.trim(),
            age: Number(newAge) || 0,
            dob: '',
            gender: newGender,
            address: '',
            category: 'OPD',
            guardianName: '',
            guardianPhone: '',
          },
          profile.uid,
          profile.displayName
        );
      }

      const assignedDoctor = doctors.find((s) => s.uid === practitionerId) || doctors[0];
      const created = await issueOpdToken(
        {
          clinicDate,
          patient: targetPatient,
          source,
          practitionerId: assignedDoctor?.uid || profile.uid,
          practitionerName: assignedDoctor?.displayName || profile.displayName,
          issueNote: issueNote.trim(),
        },
        profile.uid,
        profile.displayName,
        settings.timezone
      );

      notify(`Issued Token #${created.tokenNumber} for ${created.patientName}.`, 'success');
      setModalOpen(false);
      setIssueNote('');
      setNewName('');
      setNewPhone('');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not issue token.', 'error');
    } finally {
      setIssuing(false);
    }
  };

  const handleStatusChange = async (token: OpdToken, status: TokenStatus) => {
    if (!profile) return;
    try {
      await updateOpdTokenStatus(token.id, status, profile.uid, profile.displayName);
      notify(`Token #${token.tokenNumber} marked ${formatStatusLabel(status)}.`, 'success');
      setConfirmAction(null);
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update token status.', 'error');
    }
  };

  const handleAppointmentStatus = async (req: AppointmentRequest, status: AppointmentStatus) => {
    if (!profile) return;
    try {
      await updateAppointmentStatus(req.id, status, profile.uid, profile.displayName);
      notify(`Request marked ${formatStatusLabel(status)}.`, 'success');
      setAppointments((prev) => prev.map((a) => (a.id === req.id ? { ...a, status } : a)));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const handleConvertRequest = async (req: AppointmentRequest) => {
    if (!profile) return;
    setConvertingId(req.id);
    try {
      const assignedDoctor = doctors[0] || { uid: profile.uid, displayName: profile.displayName };
      const existingMatch = patients.find(
        (p) => p.phone.replace(/\D/g, '') === req.phone.replace(/\D/g, '')
      );
      const { token } = await convertAppointmentToPatientToken(
        req,
        { id: assignedDoctor.uid, name: assignedDoctor.displayName },
        profile.uid,
        profile.displayName,
        settings.timezone,
        existingMatch
      );
      notify(`Booked Token #${token.tokenNumber} for ${token.patientName}.`, 'success');
      setTab('queue');
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not convert request.', 'error');
    } finally {
      setConvertingId(null);
    }
  };

  const pendingReqCount = appointments.filter((a) => a.status === 'pending').length;
  const toneForToken = (s: TokenStatus) =>
    s === 'waiting' ? 'amber' : s === 'in_consultation' ? 'blue' : s === 'completed' ? 'green' : 'red';

  return (
    <div>
      <PageHeader
        title="OPD Token Queue"
        description="Daily sequential token numbering guaranteed via Firestore transactions"
        actions={
          <button type="button" onClick={() => setModalOpen(true)} className={btnPrimary}>
            <Plus className="w-4 h-4" />
            Issue New Token
          </button>
        }
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div className="inline-flex items-center gap-1 p-1 bg-surface border border-border-hairline rounded-lg self-start">
          <button
            type="button"
            onClick={() => setTab('queue')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${tab === 'queue' ? 'bg-soft text-deep' : 'text-muted hover:text-ink'}`}
          >
            Daily Queue ({tokens.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('requests')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${tab === 'requests' ? 'bg-soft text-deep' : 'text-muted hover:text-ink'}`}
          >
            Web Requests ({pendingReqCount} pending)
          </button>
        </div>

        {tab === 'queue' && (
          <div className="flex items-center gap-2">
            <label className="text-xs text-muted">Clinic Date</label>
            <input
              type="date"
              value={clinicDate}
              onChange={(e) => setClinicDate(e.target.value)}
              className="px-3 py-1.5 text-sm bg-surface border border-border-hairline rounded-lg text-ink tabular-nums"
            />
          </div>
        )}
      </div>

      {loading ? (
        <LoadingRows rows={5} />
      ) : tab === 'queue' ? (
        tokens.length === 0 ? (
          <EmptyState
            title={`No tokens issued for ${clinicDate}`}
            description="Issue the first daily OPD token for a walk-in or scheduled patient."
            action={
              <button type="button" onClick={() => setModalOpen(true)} className={btnPrimary}>
                <Plus className="w-4 h-4" /> Issue New Token
              </button>
            }
          />
        ) : (
          <>
            {/* Mobile Card Layout */}
            <div className="md:hidden space-y-3">
              {tokens.map((t) => {
                const terminal = t.status === 'completed' || t.status === 'cancelled';
                return (
                  <div key={t.id} className="bg-surface border border-border-hairline rounded-xl p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="font-mono text-lg font-bold text-deep bg-soft px-2.5 py-1 rounded-lg tabular-nums shrink-0">
                          #{String(t.tokenNumber).padStart(2, '0')}
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-ink truncate">{t.patientName}</p>
                          <p className="text-xs text-muted font-mono truncate">{t.patientCode} &middot; {formatStatusLabel(t.source)}</p>
                        </div>
                      </div>
                      <StatusText label={formatStatusLabel(t.status)} tone={toneForToken(t.status)} />
                    </div>
                    {t.issueNote && <p className="text-xs text-muted">{t.issueNote}</p>}
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border-hairline">
                      {t.status === 'waiting' && (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(t, 'in_consultation')}
                          className="px-3 py-1.5 text-xs font-medium rounded-lg bg-soft text-deep cursor-pointer"
                        >
                          Call
                        </button>
                      )}
                      {canAccess(['doctor']) ? (
                        <button
                          type="button"
                          onClick={() => navigate(`/app/consult?patientId=${t.patientId}&tokenId=${t.id}${t.consultationId ? `&id=${t.consultationId}` : ''}`)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-border-hairline text-ink cursor-pointer"
                        >
                          <Stethoscope className="w-3.5 h-3.5" />
                          Consult
                        </button>
                      ) : t.consultationId ? (
                        <button
                          type="button"
                          onClick={() => navigate(`/app/prescriptions?id=${t.consultationId}`)}
                          className="px-3 py-1.5 text-xs font-medium rounded-lg border border-border-hairline text-ink cursor-pointer"
                        >
                          View Rx
                        </button>
                      ) : null}
                      {!terminal && (
                        <>
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ token: t, status: 'completed' })}
                            className="px-2.5 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 cursor-pointer"
                          >
                            Complete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmAction({ token: t, status: 'cancelled' })}
                            className="px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table Layout */}
            <div className="hidden md:block bg-surface border border-border-hairline rounded-xl overflow-x-auto">
              <table className="w-full text-sm min-w-[720px]">
                <thead>
                  <tr className="border-b border-border-hairline bg-surface-subtle text-left text-xs font-semibold text-muted">
                    <th className="px-4 py-3">Token</th>
                    <th className="px-4 py-3">Patient</th>
                    <th className="px-4 py-3">Source</th>
                    <th className="px-4 py-3">Practitioner</th>
                    <th className="px-4 py-3">Issued</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline">
                  {tokens.map((t) => {
                    const terminal = t.status === 'completed' || t.status === 'cancelled';
                    return (
                      <tr key={t.id} className="hover:bg-surface-subtle/60">
                        <td className="px-4 py-3 font-mono text-base font-semibold text-deep tabular-nums">
                          #{String(t.tokenNumber).padStart(2, '0')}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-ink">{t.patientName}</p>
                          <p className="text-xs text-muted font-mono">{t.patientCode}{t.issueNote ? ` · ${t.issueNote}` : ''}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-muted">{formatStatusLabel(t.source)}</td>
                        <td className="px-4 py-3 text-muted">{t.practitionerName || '—'}</td>
                        <td className="px-4 py-3 text-xs text-muted tabular-nums">{formatTimestamp(t.createdAt)}</td>
                        <td className="px-4 py-3">
                          <StatusText label={formatStatusLabel(t.status)} tone={toneForToken(t.status)} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {t.status === 'waiting' && (
                              <button
                                type="button"
                                onClick={() => handleStatusChange(t, 'in_consultation')}
                                className="px-2.5 py-1 text-xs font-medium rounded-md bg-soft text-deep hover:bg-border-hairline/70 cursor-pointer"
                              >
                                Call
                              </button>
                            )}
                            {canAccess(['doctor']) ? (
                              <button
                                type="button"
                                onClick={() => navigate(`/app/consult?patientId=${t.patientId}&tokenId=${t.id}${t.consultationId ? `&id=${t.consultationId}` : ''}`)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-border-hairline text-ink hover:bg-soft cursor-pointer"
                              >
                                <Stethoscope className="w-3.5 h-3.5" />
                                Consult
                              </button>
                            ) : t.consultationId ? (
                              <button
                                type="button"
                                onClick={() => navigate(`/app/prescriptions?id=${t.consultationId}`)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-border-hairline text-ink hover:bg-soft cursor-pointer"
                              >
                                View Rx
                              </button>
                            ) : null}
                            {!terminal && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setConfirmAction({ token: t, status: 'completed' })}
                                  className="px-2 py-1 text-xs text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                                >
                                  Complete
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmAction({ token: t, status: 'cancelled' })}
                                  className="px-2 py-1 text-xs text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )
      ) : appointments.length === 0 ? (
        <EmptyState
          title="No web appointment requests"
          description="Requests submitted from the public clinic website contact form appear here for reception review."
        />
      ) : (
        <>
          {/* Mobile Web Request Cards */}
          <div className="md:hidden space-y-3">
            {appointments.map((a) => (
              <div key={a.id} className="bg-surface border border-border-hairline rounded-xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-ink">{a.fullName}</p>
                    <p className="text-xs text-muted tabular-nums">{a.phone} &middot; {a.preferredDay} {a.preferredTime}</p>
                  </div>
                  <StatusText
                    label={formatStatusLabel(a.status)}
                    tone={a.status === 'booked' ? 'green' : a.status === 'pending' ? 'amber' : 'neutral'}
                  />
                </div>
                {a.reason && <p className="text-xs text-muted">{a.reason}</p>}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border-hairline">
                  {!a.convertedTokenId && a.status !== 'closed' && (
                    <button
                      type="button"
                      disabled={convertingId === a.id}
                      onClick={() => handleConvertRequest(a)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-primary text-white cursor-pointer disabled:opacity-50"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      {convertingId === a.id ? 'Booking...' : 'Register & Token'}
                    </button>
                  )}
                  <select
                    value={a.status}
                    onChange={(e) => handleAppointmentStatus(a, e.target.value as AppointmentStatus)}
                    className="px-2.5 py-1.5 text-xs bg-surface border border-border-hairline rounded-lg text-ink"
                  >
                    <option value="pending">Pending</option>
                    <option value="contacted">Contacted</option>
                    <option value="booked">Booked</option>
                    <option value="closed">Closed</option>
                  </select>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Web Requests Table */}
          <div className="hidden md:block bg-surface border border-border-hairline rounded-xl overflow-x-auto">
            <table className="w-full text-sm min-w-[760px]">
              <thead>
                <tr className="border-b border-border-hairline bg-surface-subtle text-left text-xs font-semibold text-muted">
                  <th className="px-4 py-3">Visitor</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Preferred Slot</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {appointments.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-3 font-medium text-ink">{a.fullName}</td>
                    <td className="px-4 py-3 text-muted tabular-nums">{a.phone}</td>
                    <td className="px-4 py-3 text-muted">{a.preferredDay} &middot; {a.preferredTime}</td>
                    <td className="px-4 py-3 text-muted max-w-xs truncate">{a.reason || '—'}</td>
                    <td className="px-4 py-3">
                      <StatusText
                        label={formatStatusLabel(a.status)}
                        tone={a.status === 'booked' ? 'green' : a.status === 'pending' ? 'amber' : 'neutral'}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        {!a.convertedTokenId && a.status !== 'closed' && (
                          <button
                            type="button"
                            disabled={convertingId === a.id}
                            onClick={() => handleConvertRequest(a)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-soft text-deep hover:bg-border-hairline/70 cursor-pointer disabled:opacity-50"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            {convertingId === a.id ? 'Booking...' : 'Register & Token'}
                          </button>
                        )}
                        <select
                          value={a.status}
                          onChange={(e) => handleAppointmentStatus(a, e.target.value as AppointmentStatus)}
                          className="px-2 py-1 text-xs bg-surface border border-border-hairline rounded-md text-ink"
                        >
                          <option value="pending">Pending</option>
                          <option value="contacted">Contacted</option>
                          <option value="booked">Booked</option>
                          <option value="closed">Closed</option>
                        </select>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Confirm Terminal Token Action */}
      <Modal
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        title={confirmAction?.status === 'cancelled' ? 'Cancel OPD Token?' : 'Complete OPD Token?'}
        maxWidth="max-w-sm"
      >
        {confirmAction && (
          <div className="space-y-4">
            <p className="text-sm text-muted">
              Mark Token <strong className="text-ink">#{confirmAction.token.tokenNumber}</strong> for{' '}
              <strong className="text-ink">{confirmAction.token.patientName}</strong> as{' '}
              <strong className="text-ink">{formatStatusLabel(confirmAction.status)}</strong>? This locks the token state.
            </p>
            <div className="flex justify-end gap-3 pt-2 border-t border-border-hairline">
              <button type="button" onClick={() => setConfirmAction(null)} className={btnSecondary}>Back</button>
              <button
                type="button"
                onClick={() => handleStatusChange(confirmAction.token, confirmAction.status)}
                className={confirmAction.status === 'cancelled' ? 'px-4 py-2 text-sm font-medium rounded-lg bg-red-600 text-white hover:bg-red-700 cursor-pointer' : btnPrimary}
              >
                Confirm
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Issue Token Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Issue New OPD Token"
        subtitle={`Clinic date: ${clinicDate} · Numbers increment atomically`}
      >
        <form onSubmit={handleIssueToken} className="space-y-4">
          <div className="inline-flex items-center gap-1 p-1 bg-canvas border border-border-hairline rounded-lg">
            <button
              type="button"
              onClick={() => setMode('existing')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${mode === 'existing' ? 'bg-surface text-deep shadow-xs' : 'text-muted'}`}
            >
              Existing Patient
            </button>
            <button
              type="button"
              onClick={() => setMode('new')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${mode === 'new' ? 'bg-surface text-deep shadow-xs' : 'text-muted'}`}
            >
              Register &amp; Issue
            </button>
          </div>

          {mode === 'existing' ? (
            <FormField label="Select Patient" required>
              <select
                required
                value={selectedPatientId}
                onChange={(e) => setSelectedPatientId(e.target.value)}
                className={inputClass}
              >
                <option value="">Choose a registered patient...</option>
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.patientCode} — {p.fullName} ({p.phone})
                  </option>
                ))}
              </select>
            </FormField>
          ) : (
            <div className="space-y-3 p-4 rounded-lg bg-canvas border border-border-hairline">
              {duplicateWarning && (
                <div className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-lg p-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Possible duplicate: <strong>{duplicateWarning.patientCode} — {duplicateWarning.fullName}</strong> ({duplicateWarning.phone}). Consider selecting Existing Patient instead.
                  </span>
                </div>
              )}
              <div className="grid sm:grid-cols-2 gap-3">
                <FormField label="Full Name" required>
                  <input type="text" required value={newName} onChange={(e) => setNewName(e.target.value)} className={inputClass} />
                </FormField>
                <FormField label="Phone" required>
                  <input type="tel" required value={newPhone} onChange={(e) => setNewPhone(e.target.value)} className={inputClass} />
                </FormField>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <FormField label="Age">
                  <input type="number" min={0} max={140} value={newAge} onChange={(e) => setNewAge(e.target.value)} className={inputClass} />
                </FormField>
                <FormField label="Gender">
                  <select value={newGender} onChange={(e) => setNewGender(e.target.value as Gender)} className={inputClass}>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                  </select>
                </FormField>
              </div>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label="Token Source" required>
              <select value={source} onChange={(e) => setSource(e.target.value as TokenSource)} className={inputClass}>
                <option value="walk_in">Walk-In</option>
                <option value="offline">Offline / Desk</option>
                <option value="online_qr">Online / QR</option>
              </select>
            </FormField>
            <FormField label="Assigned Doctor">
              <select value={practitionerId} onChange={(e) => setPractitionerId(e.target.value)} className={inputClass}>
                {doctors.length === 0 ? (
                  <option value={profile?.uid || ''}>{profile?.displayName || 'Clinic Doctor'}</option>
                ) : (
                  doctors.map((s) => (
                    <option key={s.uid} value={s.uid}>{s.displayName}</option>
                  ))
                )}
              </select>
            </FormField>
          </div>

          <FormField label="Queue Note (Optional)">
            <input type="text" maxLength={240} value={issueNote} onChange={(e) => setIssueNote(e.target.value)} placeholder="e.g. Follow-up check, priority requested" className={inputClass} />
          </FormField>

          <div className="flex justify-end gap-3 pt-4 border-t border-border-hairline">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" disabled={issuing} className={btnPrimary}>
              {issuing ? 'Issuing...' : 'Issue Token'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
