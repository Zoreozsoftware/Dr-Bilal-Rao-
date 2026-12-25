import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { Calendar, FileText, Plus, Stethoscope } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { createFollowUp, listFollowUps, listPatients, updateFollowUp } from '../lib/clinicApi';
import { FollowUp, FollowUpStatus, Patient } from '../types/clinic';
import { formatReadableDate, formatStatusLabel, getTodayInTimezone } from '../lib/utils';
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

type Tab = 'attention' | 'upcoming' | 'completed' | 'all';

export default function FollowUpsPage() {
  const { profile, settings, canAccess } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const { refreshTick } = useOutletContext<{ refreshTick: number }>() || { refreshTick: 0 };

  const today = getTodayInTimezone(settings.timezone);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('attention');

  const [createOpen, setCreateOpen] = useState(false);
  const [newPatientId, setNewPatientId] = useState('');
  const [newDueDate, setNewDueDate] = useState(today);

  const [editing, setEditing] = useState<FollowUp | null>(null);
  const [editStatus, setEditStatus] = useState<FollowUpStatus>('completed');
  const [editDate, setEditDate] = useState('');
  const [editOutcome, setEditOutcome] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [fList, pList] = await Promise.all([listFollowUps(), listPatients()]);
      setFollowUps(fList);
      setPatients(pList.filter((p) => p.status === 'active'));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load follow-ups.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshTick]);

  const enriched = useMemo(() => {
    return followUps.map((f) => {
      let computedStatus: FollowUpStatus = f.status;
      if (f.status !== 'completed') {
        if (f.dueDate < today) computedStatus = 'overdue';
        else if (f.dueDate === today) computedStatus = 'due';
      }
      return { ...f, displayStatus: computedStatus };
    });
  }, [followUps, today]);

  const filtered = useMemo(() => {
    return enriched.filter((f) => {
      if (tab === 'attention') return f.status !== 'completed' && f.dueDate <= today;
      if (tab === 'upcoming') return f.status !== 'completed' && f.dueDate > today;
      if (tab === 'completed') return f.status === 'completed';
      return true;
    });
  }, [enriched, tab, today]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const p = patients.find((x) => x.id === newPatientId);
    if (!p) {
      notify('Select a patient.', 'error');
      return;
    }
    try {
      await createFollowUp(
        {
          patientId: p.id,
          patientCode: p.patientCode,
          patientName: p.fullName,
          consultationId: '',
          lastVisitDate: today,
          dueDate: newDueDate,
          status: newDueDate < today ? 'overdue' : newDueDate === today ? 'due' : 'upcoming',
          outcome: '',
          assignedUserId: profile.uid,
          assignedUserName: profile.displayName,
        },
        profile.uid,
        profile.displayName
      );
      setCreateOpen(false);
      notify('Follow-up scheduled.', 'success');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to schedule follow-up.', 'error');
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !profile) return;
    try {
      await updateFollowUp(
        editing.id,
        {
          status: editStatus,
          dueDate: editDate,
          outcome: editOutcome.trim(),
        },
        profile.uid,
        profile.displayName
      );
      setEditing(null);
      notify('Follow-up updated.', 'success');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed.', 'error');
    }
  };

  const toneFor = (s: FollowUpStatus) =>
    s === 'overdue' ? 'red' : s === 'due' ? 'amber' : s === 'completed' ? 'green' : 'blue';

  const openEdit = (f: FollowUp) => {
    setEditing(f);
    setEditStatus(f.status);
    setEditDate(f.dueDate);
    setEditOutcome(f.outcome);
  };

  return (
    <div>
      <PageHeader
        title="Follow-Ups"
        description="Track due, overdue, upcoming, and completed patient reviews"
        actions={
          <button type="button" onClick={() => setCreateOpen(true)} className={btnPrimary}>
            <Plus className="w-4 h-4" />
            Schedule Follow-Up
          </button>
        }
      />

      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-surface border border-border-hairline rounded-lg mb-5">
        {([
          { id: 'attention', label: 'Due & Overdue' },
          { id: 'upcoming', label: 'Upcoming' },
          { id: 'completed', label: 'Completed' },
          { id: 'all', label: 'All' },
        ] as { id: Tab; label: string }[]).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${tab === t.id ? 'bg-soft text-deep' : 'text-muted hover:text-ink'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <LoadingRows rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No follow-ups in this view"
          description="Follow-ups created manually or from consultations appear here automatically."
          action={
            <button type="button" onClick={() => setCreateOpen(true)} className={btnPrimary}>
              <Plus className="w-4 h-4" /> Schedule Follow-Up
            </button>
          }
        />
      ) : (
        <>
          {/* Mobile Card Layout */}
          <div className="md:hidden space-y-3">
            {filtered.map((f) => (
              <div key={f.id} className="bg-surface border border-border-hairline rounded-xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink truncate">{f.patientName}</p>
                    <p className="text-xs text-muted font-mono">
                      {f.patientCode} &middot; Due {formatReadableDate(f.dueDate)}
                    </p>
                  </div>
                  <StatusText label={formatStatusLabel(f.displayStatus)} tone={toneFor(f.displayStatus)} />
                </div>
                {f.outcome && <p className="text-xs text-muted">{f.outcome}</p>}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border-hairline">
                  <button
                    type="button"
                    onClick={() => openEdit(f)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-soft text-deep cursor-pointer"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    Update
                  </button>
                  {canAccess(['doctor']) && (
                    <button
                      type="button"
                      onClick={() => navigate(`/app/consult?patientId=${f.patientId}&caseType=follow_up`)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-border-hairline text-ink cursor-pointer"
                    >
                      <Stethoscope className="w-3.5 h-3.5" />
                      New Follow-Up
                    </button>
                  )}
                  {f.consultationId && (
                    <button
                      type="button"
                      onClick={() => navigate(`/app/prescriptions?id=${f.consultationId}`)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-border-hairline text-muted cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      Last Rx
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table Layout */}
          <div className="hidden md:block bg-surface border border-border-hairline rounded-xl overflow-x-auto">
            <table className="w-full text-sm min-w-[700px]">
              <thead>
                <tr className="border-b border-border-hairline bg-surface-subtle text-left text-xs font-semibold text-muted">
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Last Visit</th>
                  <th className="px-4 py-3">Due Date</th>
                  <th className="px-4 py-3">Assigned To</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {filtered.map((f) => (
                  <tr key={f.id} className="hover:bg-surface-subtle/60">
                    <td className="px-4 py-3">
                      <p className="font-medium text-ink">{f.patientName}</p>
                      <p className="text-xs text-muted font-mono">{f.patientCode}{f.outcome ? ` · ${f.outcome}` : ''}</p>
                    </td>
                    <td className="px-4 py-3 text-muted tabular-nums">{formatReadableDate(f.lastVisitDate)}</td>
                    <td className="px-4 py-3 text-ink font-medium tabular-nums">{formatReadableDate(f.dueDate)}</td>
                    <td className="px-4 py-3 text-muted">{f.assignedUserName || '—'}</td>
                    <td className="px-4 py-3">
                      <StatusText label={formatStatusLabel(f.displayStatus)} tone={toneFor(f.displayStatus)} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(f)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-soft text-deep hover:bg-border-hairline/70 cursor-pointer"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          Update
                        </button>
                        {canAccess(['doctor']) && (
                          <button
                            type="button"
                            onClick={() => navigate(`/app/consult?patientId=${f.patientId}&caseType=follow_up`)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-border-hairline text-ink hover:bg-soft cursor-pointer"
                          >
                            <Stethoscope className="w-3.5 h-3.5" />
                            Consult
                          </button>
                        )}
                        {f.consultationId && (
                          <button
                            type="button"
                            onClick={() => navigate(`/app/prescriptions?id=${f.consultationId}`)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md border border-border-hairline text-muted hover:text-ink hover:bg-soft cursor-pointer"
                          >
                            Last Rx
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

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Schedule Follow-Up">
        <form onSubmit={handleCreate} className="space-y-4">
          <FormField label="Patient" required>
            <select required value={newPatientId} onChange={(e) => setNewPatientId(e.target.value)} className={inputClass}>
              <option value="">Choose patient...</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>{p.patientCode} — {p.fullName}</option>
              ))}
            </select>
          </FormField>
          <FormField label="Follow-Up Due Date" required>
            <input type="date" required value={newDueDate} onChange={(e) => setNewDueDate(e.target.value)} className={inputClass} />
          </FormField>
          <div className="flex justify-end gap-3 pt-3 border-t border-border-hairline">
            <button type="button" onClick={() => setCreateOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Save Schedule</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={`Update Follow-Up · ${editing?.patientName || ''}`}>
        <form onSubmit={handleUpdate} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label="Status">
              <select value={editStatus} onChange={(e) => setEditStatus(e.target.value as FollowUpStatus)} className={inputClass}>
                <option value="upcoming">Upcoming</option>
                <option value="due">Due</option>
                <option value="rescheduled">Rescheduled</option>
                <option value="completed">Completed</option>
                <option value="overdue">Overdue</option>
              </select>
            </FormField>
            <FormField label="Due Date">
              <input type="date" required value={editDate} onChange={(e) => setEditDate(e.target.value)} className={inputClass} />
            </FormField>
          </div>
          <FormField label="Outcome / Notes">
            <textarea rows={3} maxLength={600} value={editOutcome} onChange={(e) => setEditOutcome(e.target.value)} placeholder="Patient attended, rescheduled, or symptom update..." className={inputClass} />
          </FormField>
          <div className="flex justify-end gap-3 pt-3 border-t border-border-hairline">
            <button type="button" onClick={() => setEditing(null)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Save Update</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
