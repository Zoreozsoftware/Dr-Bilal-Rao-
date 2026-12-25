import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import {
  ArrowRight,
  Database,
  FileText,
  ListOrdered,
  Plus,
  Stethoscope,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  DashboardCounts,
  fetchDashboardCounts,
  listFollowUps,
  listOpdTokens,
  listPrescriptions,
  listRemedies,
  seedClinicDemoSamples,
} from '../lib/clinicApi';
import { FollowUp, OpdToken, PrescriptionRecord, Remedy } from '../types/clinic';
import { formatReadableDate, formatStatusLabel, getTodayInTimezone } from '../lib/utils';
import { btnPrimary, btnSecondary, LoadingRows, PageHeader, StatusText } from '../components/ui';
import { useToast } from '../components/Toast';

export default function DashboardPage() {
  const { profile, settings, isOwnerAdmin } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const { refreshTick } = useOutletContext<{ refreshTick: number }>() || { refreshTick: 0 };

  const today = getTodayInTimezone(settings.timezone);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [seeding, setSeeding] = useState(false);

  const [counts, setCounts] = useState<DashboardCounts>({
    totalPatients: 0,
    todayTokensCount: 0,
    waitingTokensCount: 0,
    lowStockCount: 0,
  });
  const [tokens, setTokens] = useState<OpdToken[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);
  const [followUps, setFollowUps] = useState<FollowUp[]>([]);
  const [remedies, setRemedies] = useState<Remedy[]>([]);

  const loadData = async () => {
    if (!profile || profile.status !== 'active') return;
    setLoading(true);
    setError(null);
    try {
      const [cRes, tRes, rxRes, fRes, rRes] = await Promise.all([
        fetchDashboardCounts(today),
        listOpdTokens(today),
        listPrescriptions(today),
        listFollowUps(),
        listRemedies(),
      ]);
      setCounts(cRes);
      setTokens(tRes);
      setPrescriptions(rxRes);
      setFollowUps(fRes);
      setRemedies(rRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load clinic overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.uid, profile?.role, today, refreshTick]);

  const waitingTokens = tokens.filter((t) => t.status === 'waiting');
  const todayVisitsCount =
    counts.todayTokensCount > 0
      ? tokens.filter((t) => t.status !== 'cancelled').length
      : prescriptions.length;
  const dueFollowUpsCount = followUps.filter((f) => f.status !== 'completed' && f.dueDate <= today).length;
  const lowStockRemedies = remedies.filter((r) => r.active && r.quantity <= r.lowStockThreshold);
  const scheduledFollowUps = followUps
    .filter((f) => f.status !== 'completed')
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 6);

  const handleSeedDemo = async () => {
    if (!profile) return;
    setSeeding(true);
    try {
      await seedClinicDemoSamples(profile.uid, profile.displayName, settings.timezone);
      notify('Sample demo records created. Clearly labelled as Demo.', 'success');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create demo records.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  const isEmptyDb =
    !loading &&
    isOwnerAdmin &&
    counts.totalPatients === 0 &&
    remedies.length === 0 &&
    tokens.length === 0;

  return (
    <div>
      <PageHeader
        title="Clinic Overview"
        description={`${formatReadableDate(today)} · ${settings.timezone}`}
        actions={
          <>
            <button type="button" onClick={() => navigate('/app/queue?new=1')} className={btnPrimary}>
              <Plus className="w-4 h-4" />
              Issue Token
            </button>
            {isOwnerAdmin ? (
              <button type="button" onClick={() => navigate('/app/consult')} className={btnSecondary}>
                <Stethoscope className="w-4 h-4" />
                New Consultation
              </button>
            ) : (
              <button type="button" onClick={() => navigate('/app/prescriptions')} className={btnSecondary}>
                <FileText className="w-4 h-4" />
                View Prescriptions
              </button>
            )}
          </>
        }
      />

      {error && (
        <div className="mb-6 bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 rounded-xl p-4 text-sm text-red-700 dark:text-red-300">
          {error}
        </div>
      )}

      {isEmptyDb && (
        <div className="mb-6 bg-surface border border-border-hairline rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Database className="w-5 h-5 text-primary shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-ink">Your Firestore workspace is ready and empty</p>
              <p className="text-xs text-muted mt-0.5">
                Start registering real records, or optionally load a small set of clearly labelled demo fixtures to test the workflow.
              </p>
            </div>
          </div>
          <button type="button" onClick={handleSeedDemo} disabled={seeding} className={btnSecondary}>
            {seeding ? 'Loading Demo...' : 'Load Demo Samples'}
          </button>
        </div>
      )}

      {loading ? (
        <LoadingRows rows={6} />
      ) : (
        <div className="space-y-6">
          {/* Operational KPI Cards (Today's Collection lives solely inside Payments module) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-surface border border-border-hairline rounded-xl p-4 sm:p-5">
              <p className="text-xs font-medium text-muted">Today Visits</p>
              <p className="font-display text-2xl sm:text-3xl font-bold text-deep mt-2 tabular-nums">
                {todayVisitsCount}
              </p>
              <p className="text-[11px] sm:text-xs text-muted mt-1">Tokens &amp; visits recorded</p>
            </div>

            <div className="bg-surface border border-border-hairline rounded-xl p-4 sm:p-5">
              <p className="text-xs font-medium text-muted">Waiting Tokens</p>
              <p className="font-display text-2xl sm:text-3xl font-bold text-deep mt-2 tabular-nums">
                {waitingTokens.length}
              </p>
              <p className="text-[11px] sm:text-xs text-muted mt-1">In OPD queue right now</p>
            </div>

            <div className="bg-surface border border-border-hairline rounded-xl p-4 sm:p-5">
              <p className="text-xs font-medium text-muted">Total Patients</p>
              <p className="font-display text-2xl sm:text-3xl font-bold text-deep mt-2 tabular-nums">
                {counts.totalPatients}
              </p>
              <p className="text-[11px] sm:text-xs text-muted mt-1">Active patient records</p>
            </div>

            <div className="bg-surface border border-border-hairline rounded-xl p-4 sm:p-5">
              <p className="text-xs font-medium text-muted">Follow-Ups Due</p>
              <p className="font-display text-2xl sm:text-3xl font-bold text-deep mt-2 tabular-nums">
                {dueFollowUpsCount}
              </p>
              <p className="text-[11px] sm:text-xs text-muted mt-1">Due today or overdue</p>
            </div>
          </div>

          {/* Operational Quick Actions */}
          <div className="bg-surface border border-border-hairline rounded-xl p-4 flex flex-wrap items-center gap-2.5 sm:gap-3">
            <span className="text-xs font-semibold text-muted mr-1 w-full sm:w-auto">Quick Actions</span>
            <Link to="/app/patients?new=1" className={btnSecondary}>
              <UserPlus className="w-4 h-4" />
              Add Patient
            </Link>
            <Link to="/app/queue" className={btnSecondary}>
              <ListOrdered className="w-4 h-4" />
              Open Queue
            </Link>
            {isOwnerAdmin ? (
              <Link to="/app/consult" className={btnSecondary}>
                <Stethoscope className="w-4 h-4" />
                Consult Patient
              </Link>
            ) : (
              <Link to="/app/prescriptions" className={btnSecondary}>
                <FileText className="w-4 h-4" />
                Patient Prescriptions
              </Link>
            )}
          </div>

          {/* 3 Operational Summary Panels */}
          <div className="grid lg:grid-cols-3 gap-5 sm:gap-6">
            <section className="bg-surface border border-border-hairline rounded-xl flex flex-col">
              <div className="px-5 py-4 border-b border-border-hairline flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink">
                  {isOwnerAdmin ? 'Today Consultations' : 'Today Prescriptions'}
                </h2>
                <Link
                  to={isOwnerAdmin ? '/app/consult' : '/app/prescriptions'}
                  className="text-xs font-medium text-primary hover:underline inline-flex items-center gap-1"
                >
                  View All <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
              <div className="p-5 flex-1">
                {prescriptions.length === 0 ? (
                  <p className="text-xs text-muted">
                    {isOwnerAdmin
                      ? 'No consultations recorded yet today.'
                      : 'No prescriptions added by the doctor today.'}
                  </p>
                ) : (
                  <ul className="divide-y divide-border-hairline text-sm">
                    {prescriptions.slice(0, 5).map((rx) => (
                      <li key={rx.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <Link
                            to={isOwnerAdmin ? `/app/consult?id=${rx.consultationId}` : `/app/prescriptions?id=${rx.id}`}
                            className="font-medium text-ink hover:text-primary truncate block"
                          >
                            {rx.patientName}
                          </Link>
                          <p className="text-xs text-muted truncate">
                            {rx.patientCode} &middot; {formatStatusLabel(rx.caseType)}
                          </p>
                        </div>
                        <StatusText
                          label={formatStatusLabel(rx.status)}
                          tone={rx.status === 'finalised' ? 'green' : 'amber'}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            <section className="bg-surface border border-border-hairline rounded-xl flex flex-col">
              <div className="px-5 py-4 border-b border-border-hairline flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink">Scheduled Follow-Ups</h2>
                <Link to="/app/follow-ups" className="text-xs font-medium text-primary hover:underline inline-flex items-center gap-1">
                  View All <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
              <div className="p-5 flex-1">
                {scheduledFollowUps.length === 0 ? (
                  <p className="text-xs text-muted">No upcoming follow-ups scheduled.</p>
                ) : (
                  <ul className="divide-y divide-border-hairline text-sm">
                    {scheduledFollowUps.map((f) => {
                      const overdue = f.dueDate < today;
                      return (
                        <li key={f.id} className="py-2.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-medium text-ink truncate">{f.patientName}</p>
                            <p className="text-xs text-muted tabular-nums">Due {formatReadableDate(f.dueDate)}</p>
                          </div>
                          <StatusText
                            label={overdue ? 'Overdue' : f.dueDate === today ? 'Due Today' : 'Upcoming'}
                            tone={overdue ? 'red' : f.dueDate === today ? 'amber' : 'blue'}
                          />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </section>

            <section className="bg-surface border border-border-hairline rounded-xl flex flex-col">
              <div className="px-5 py-4 border-b border-border-hairline flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink">Low-Stock Potencies</h2>
                <Link to="/app/pharmacy" className="text-xs font-medium text-primary hover:underline inline-flex items-center gap-1">
                  View All <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
              <div className="p-5 flex-1">
                {lowStockRemedies.length === 0 ? (
                  <p className="text-xs text-muted">All active remedies are above configured low-stock thresholds.</p>
                ) : (
                  <ul className="divide-y divide-border-hairline text-sm">
                    {lowStockRemedies.slice(0, 6).map((r) => (
                      <li key={r.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-medium text-ink truncate">{r.name} {r.potency}</p>
                          <p className="text-xs text-muted tabular-nums">Threshold: {r.lowStockThreshold} {r.unit}</p>
                        </div>
                        <StatusText
                          label={`${r.quantity} ${r.unit}`}
                          tone={r.quantity === 0 ? 'red' : 'amber'}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
