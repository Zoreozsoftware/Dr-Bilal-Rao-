import React, { useEffect, useMemo, useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { Eye, Printer, RefreshCw, Search } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  backfillPrescriptionsFromConsultations,
  listPatients,
  listPrescriptionsPage,
} from '../lib/clinicApi';
import { Patient, PrescriptionRecord } from '../types/clinic';
import { formatReadableDate, formatStatusLabel } from '../lib/utils';
import {
  btnPrimary,
  btnSecondary,
  EmptyState,
  inputClass,
  LoadingRows,
  Modal,
  PageHeader,
  StatusText,
} from '../components/ui';
import { useToast } from '../components/Toast';

export default function PrescriptionsViewPage() {
  const { profile, publicClinic, settings, isOwnerAdmin } = useAuth();
  const { notify } = useToast();
  const [searchParams] = useSearchParams();
  const { refreshTick } = useOutletContext<{ refreshTick: number }>() || { refreshTick: 0 };

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [syncingLegacy, setSyncingLegacy] = useState(false);
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [cursor, setCursor] = useState<unknown>(null);
  const [hasMore, setHasMore] = useState(false);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [search, setSearch] = useState(searchParams.get('patient') || '');
  const [selected, setSelected] = useState<PrescriptionRecord | null>(null);

  const loadInitial = async () => {
    setLoading(true);
    try {
      const [rxPage, pList] = await Promise.all([listPrescriptionsPage(50), listPatients()]);
      setPrescriptions(rxPage.items);
      setCursor(rxPage.lastCursor);
      setHasMore(rxPage.hasMore);
      setPatients(pList);
      const id = searchParams.get('id');
      if (id) {
        const match = rxPage.items.find((c) => c.id === id || c.consultationId === id);
        if (match) setSelected(match);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load prescriptions.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadInitial();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshTick]);

  const handleLoadMore = async () => {
    if (!hasMore || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await listPrescriptionsPage(50, cursor);
      setPrescriptions((prev) => [...prev, ...next.items]);
      setCursor(next.lastCursor);
      setHasMore(next.hasMore);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load more prescriptions.', 'error');
    } finally {
      setLoadingMore(false);
    }
  };

  const handleBackfill = async () => {
    if (!profile) return;
    setSyncingLegacy(true);
    try {
      const count = await backfillPrescriptionsFromConsultations(profile.uid, profile.displayName);
      notify(
        count > 0
          ? `Synced ${count} legacy prescription(s) for staff access.`
          : 'All consultations are already synced.',
        'success'
      );
      await loadInitial();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Sync failed.', 'error');
    } finally {
      setSyncingLegacy(false);
    }
  };

  const patientMap = useMemo(() => {
    const map = new Map<string, Patient>();
    patients.forEach((p) => map.set(p.id, p));
    return map;
  }, [patients]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return prescriptions.filter((c) => {
      if (c.status !== 'finalised' && c.prescriptionItems.length === 0) return false;
      if (!q) return true;
      return (
        c.patientName.toLowerCase().includes(q) ||
        c.patientCode.toLowerCase().includes(q) ||
        c.practitionerName.toLowerCase().includes(q) ||
        c.prescriptionItems.some((item) => item.name.toLowerCase().includes(q))
      );
    });
  }, [prescriptions, search]);

  const selectedPatient = selected ? patientMap.get(selected.patientId) : null;

  return (
    <div>
      <PageHeader
        title="Patient Prescriptions"
        description="Read-only prescriptions without private clinical notes or billing details"
        actions={
          isOwnerAdmin ? (
            <button type="button" onClick={handleBackfill} disabled={syncingLegacy} className={btnSecondary}>
              <RefreshCw className={`w-4 h-4 ${syncingLegacy ? 'animate-spin' : ''}`} />
              {syncingLegacy ? 'Syncing...' : 'Sync Legacy Rx'}
            </button>
          ) : undefined
        }
      />

      <div className="relative max-w-md mb-5">
        <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search patient name, code, doctor, or remedy..."
          className={inputClass + ' pl-9'}
        />
      </div>

      {loading ? (
        <LoadingRows rows={6} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No prescriptions available yet"
          description="Finalised prescriptions saved by the Doctor appear here for dispensing and printing."
          action={
            isOwnerAdmin ? (
              <button type="button" onClick={handleBackfill} disabled={syncingLegacy} className={btnSecondary}>
                <RefreshCw className={`w-4 h-4 ${syncingLegacy ? 'animate-spin' : ''}`} />
                Sync Legacy Consultations
              </button>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Mobile Card Layout */}
          <div className="md:hidden space-y-3">
            {filtered.map((c) => (
              <div key={c.id} className="bg-surface border border-border-hairline rounded-xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink truncate">{c.patientName}</p>
                    <p className="text-xs text-muted font-mono">
                      {c.patientCode} &middot; {formatReadableDate(c.visitDate)}
                    </p>
                  </div>
                  <StatusText
                    label={formatStatusLabel(c.status)}
                    tone={c.status === 'finalised' ? 'green' : 'amber'}
                  />
                </div>
                <p className="text-xs text-ink/90 line-clamp-2">
                  {c.prescriptionItems.length > 0
                    ? c.prescriptionItems.map((i) => `${i.name} ${i.potency}`).join(', ')
                    : 'No remedies listed'}
                </p>
                <div className="flex items-center justify-between pt-2 border-t border-border-hairline text-xs text-muted">
                  <span>{c.practitionerName || 'Doctor'}</span>
                  <button
                    type="button"
                    onClick={() => setSelected(c)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-soft text-deep cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    View Rx
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table Layout */}
          <div className="hidden md:block bg-surface border border-border-hairline rounded-xl overflow-x-auto">
            <table className="w-full text-sm min-w-[680px]">
              <thead>
                <tr className="border-b border-border-hairline bg-surface-subtle text-left text-xs font-semibold text-muted">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Doctor</th>
                  <th className="px-4 py-3">Remedies</th>
                  <th className="px-4 py-3">Follow-Up</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-surface-subtle/60">
                    <td className="px-4 py-3 text-muted tabular-nums">{formatReadableDate(c.visitDate)}</td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-ink">{c.patientName}</p>
                      <p className="text-xs text-muted font-mono">{c.patientCode}</p>
                    </td>
                    <td className="px-4 py-3 text-muted">{c.practitionerName || 'Doctor'}</td>
                    <td className="px-4 py-3 text-ink text-xs max-w-[240px] truncate">
                      {c.prescriptionItems.length > 0
                        ? c.prescriptionItems.map((i) => `${i.name} ${i.potency}`).join(', ')
                        : 'No remedies listed'}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted tabular-nums">
                      {c.followUpDate ? formatReadableDate(c.followUpDate) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusText
                        label={formatStatusLabel(c.status)}
                        tone={c.status === 'finalised' ? 'green' : 'amber'}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelected(c)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md bg-soft text-deep hover:bg-border-hairline/70 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        View Rx
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {hasMore && (
            <div className="mt-5 flex justify-center">
              <button type="button" onClick={handleLoadMore} disabled={loadingMore} className={btnSecondary}>
                {loadingMore ? 'Loading...' : 'Load More Prescriptions'}
              </button>
            </div>
          )}
        </>
      )}

      {/* Read-only Printable Prescription Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title="Prescription Details"
        subtitle={selected ? `${selected.patientName} · ${selected.patientCode} · Read-only` : ''}
        maxWidth="max-w-3xl"
      >
        {selected && (
          <>
            <div className="print-area bg-white text-slate-900 p-5 sm:p-8 border border-slate-200 rounded-lg space-y-6">
              <div className="flex items-start justify-between border-b-2 border-[#4B9FD8] pb-4 gap-3">
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-[#1E557A]">{publicClinic.clinicName}</h2>
                  <p className="text-xs text-slate-600 mt-1">{settings.prescriptionHeader}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{publicClinic.address}</p>
                </div>
                <div className="text-right text-xs text-slate-600 shrink-0">
                  <p className="font-semibold text-slate-900">{selected.practitionerName || 'Doctor'}</p>
                  <p>Date: {formatReadableDate(selected.visitDate)}</p>
                  <p>Version: v{selected.version}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs border-b border-slate-200 pb-4">
                <div><span className="text-slate-500">Patient:</span> <span className="font-semibold">{selected.patientName}</span></div>
                <div><span className="text-slate-500">ID:</span> <span className="font-mono font-semibold">{selected.patientCode}</span></div>
                <div>
                  <span className="text-slate-500">Age/Sex:</span>{' '}
                  <span>{selectedPatient ? `${selectedPatient.age}y / ${formatStatusLabel(selectedPatient.gender)}` : '—'}</span>
                </div>
                <div><span className="text-slate-500">Case:</span> <span>{formatStatusLabel(selected.caseType)}</span></div>
              </div>

              <div>
                <p className="text-sm font-bold text-[#1E557A] mb-3">Rx — Prescribed Remedies</p>
                {selected.prescriptionItems.length === 0 ? (
                  <p className="text-xs text-slate-500 italic">No remedies recorded.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border border-slate-200">
                      <thead className="bg-[#E5F3FC] text-[#1E557A]">
                        <tr>
                          <th className="p-2 text-left">Remedy</th>
                          <th className="p-2 text-left">Potency</th>
                          <th className="p-2 text-left">Dosage</th>
                          <th className="p-2 text-left">Frequency</th>
                          <th className="p-2 text-left">Duration</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {selected.prescriptionItems.map((it, i) => (
                          <tr key={i} className="print-avoid-break">
                            <td className="p-2 font-medium">
                              {it.name}
                              {it.instructions && (
                                <div className="text-[11px] font-normal text-slate-600 mt-0.5">{it.instructions}</div>
                              )}
                            </td>
                            <td className="p-2">{it.potency}</td>
                            <td className="p-2">{it.dosage}</td>
                            <td className="p-2">{it.frequency}</td>
                            <td className="p-2">{it.duration}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {selected.dietaryAdvice && (
                <div className="text-xs">
                  <p className="font-semibold text-[#1E557A] mb-1">Dietary &amp; Lifestyle Guidance</p>
                  <p className="text-slate-700 whitespace-pre-wrap">{selected.dietaryAdvice}</p>
                </div>
              )}

              <div className="flex items-end justify-between pt-6 border-t border-slate-200 text-xs text-slate-600 gap-4">
                <div>
                  {selected.followUpDate && (
                    <p className="font-semibold text-slate-900">
                      Next Follow-Up: {formatReadableDate(selected.followUpDate)}
                    </p>
                  )}
                  <p className="mt-1 max-w-md">{settings.prescriptionFooter}</p>
                </div>
                <div className="text-right shrink-0">
                  <div className="w-36 border-b border-slate-400 mb-1" />
                  <p>Doctor Signature</p>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-3 mt-5 no-print">
              <button type="button" onClick={() => setSelected(null)} className={btnSecondary}>Close</button>
              <button type="button" onClick={() => window.print()} className={btnPrimary}>
                <Printer className="w-4 h-4" />
                Print Prescription
              </button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
