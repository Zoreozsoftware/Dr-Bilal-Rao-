import React, { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Download, Printer } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { listConsultations, listOpdTokens, listPrescriptions } from '../lib/clinicApi';
import { Consultation, OpdToken, PrescriptionRecord } from '../types/clinic';
import { downloadCsv, formatMoney, formatReadableDate, formatStatusLabel, getTodayInTimezone } from '../lib/utils';
import { btnSecondary, EmptyState, LoadingRows, PageHeader, StatusText } from '../components/ui';

export default function RegisterPage() {
  const { settings, canAccess } = useAuth();
  const { refreshTick } = useOutletContext<{ refreshTick: number }>() || { refreshTick: 0 };

  const today = getTodayInTimezone(settings.timezone);
  const [dateFilter, setDateFilter] = useState(today);
  const [showAllDates, setShowAllDates] = useState(false);
  const [loading, setLoading] = useState(true);
  const [tokens, setTokens] = useState<OpdToken[]>([]);
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [prescriptions, setPrescriptions] = useState<PrescriptionRecord[]>([]);

  const isDoctor = canAccess(['doctor']);

  useEffect(() => {
    setLoading(true);
    const filterDate = showAllDates ? undefined : dateFilter;
    Promise.all([
      listOpdTokens(filterDate),
      isDoctor ? listConsultations(filterDate).catch(() => []) : Promise.resolve([]),
      !isDoctor ? listPrescriptions(filterDate).catch(() => []) : Promise.resolve([]),
    ])
      .then(([tList, cList, rxList]) => {
        setTokens(tList);
        setConsultations(cList);
        setPrescriptions(rxList);
      })
      .finally(() => setLoading(false));
  }, [dateFilter, showAllDates, isDoctor, refreshTick]);

  const rows = useMemo(() => {
    const conByToken = new Map<string, Consultation>();
    consultations.forEach((c) => {
      if (c.tokenId) conByToken.set(c.tokenId, c);
    });
    const rxByToken = new Map<string, PrescriptionRecord>();
    prescriptions.forEach((rx) => {
      if (rx.tokenId) rxByToken.set(rx.tokenId, rx);
    });

    const merged = tokens.map((t) => {
      const c = conByToken.get(t.id);
      const rx = rxByToken.get(t.id);
      return {
        key: `t-${t.id}`,
        date: t.clinicDate,
        token: `#${t.tokenNumber}`,
        patientCode: t.patientCode,
        patientName: t.patientName,
        practitioner: t.practitionerName || '—',
        caseSummary: c
          ? formatStatusLabel(c.caseType)
          : rx
          ? formatStatusLabel(rx.caseType)
          : formatStatusLabel(t.source),
        feeMinor: isDoctor && c ? c.feeMinor : null,
        status: t.status,
      };
    });

    const coveredConIds = new Set(tokens.map((t) => t.consultationId).filter(Boolean));
    if (isDoctor) {
      consultations.forEach((c) => {
        if (!coveredConIds.has(c.id)) {
          merged.push({
            key: `c-${c.id}`,
            date: c.visitDate,
            token: 'Direct',
            patientCode: c.patientCode,
            patientName: c.patientName,
            practitioner: c.practitionerName || '—',
            caseSummary: formatStatusLabel(c.caseType),
            feeMinor: c.feeMinor,
            status: c.status === 'finalised' ? 'completed' : 'in_consultation',
          });
        }
      });
    } else {
      prescriptions.forEach((rx) => {
        if (!coveredConIds.has(rx.consultationId)) {
          merged.push({
            key: `rx-${rx.id}`,
            date: rx.visitDate,
            token: 'Direct',
            patientCode: rx.patientCode,
            patientName: rx.patientName,
            practitioner: rx.practitionerName || '—',
            caseSummary: formatStatusLabel(rx.caseType),
            feeMinor: null,
            status: rx.status === 'finalised' ? 'completed' : 'in_consultation',
          });
        }
      });
    }

    return merged.sort((a, b) => b.date.localeCompare(a.date));
  }, [consultations, prescriptions, isDoctor, tokens]);

  const handleExport = () => {
    const headers = isDoctor
      ? ['Date', 'Token', 'Patient Code', 'Patient Name', 'Practitioner', 'Case/Source', 'Fee', 'Status']
      : ['Date', 'Token', 'Patient Code', 'Patient Name', 'Practitioner', 'Case/Source', 'Status'];
    downloadCsv(
      `dr-bilal-rao-register-${showAllDates ? 'all' : dateFilter}.csv`,
      headers,
      rows.map((r) =>
        isDoctor
          ? [r.date, r.token, r.patientCode, r.patientName, r.practitioner, r.caseSummary, r.feeMinor !== null ? (r.feeMinor / 100).toFixed(2) : '', r.status]
          : [r.date, r.token, r.patientCode, r.patientName, r.practitioner, r.caseSummary, r.status]
      )
    );
  };

  return (
    <div>
      <PageHeader
        title="OPD & Case Register"
        description="Unified daily register derived from persisted tokens and visits"
        actions={
          <>
            <button type="button" onClick={handleExport} disabled={rows.length === 0} className={btnSecondary}>
              <Download className="w-4 h-4" />
              Export CSV
            </button>
            <button type="button" onClick={() => window.print()} disabled={rows.length === 0} className={btnSecondary}>
              <Printer className="w-4 h-4" />
              Print Register
            </button>
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-3 mb-5 no-print">
        <input
          type="date"
          disabled={showAllDates}
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value)}
          className="px-3 py-1.5 text-sm bg-surface border border-border-hairline rounded-lg text-ink tabular-nums disabled:opacity-50"
        />
        <label className="inline-flex items-center gap-2 text-xs text-muted cursor-pointer">
          <input type="checkbox" checked={showAllDates} onChange={(e) => setShowAllDates(e.target.checked)} />
          Show all recent dates
        </label>
      </div>

      {loading ? (
        <LoadingRows rows={6} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No register entries for this date"
          description="Issue an OPD token or record a consultation to populate the daily register."
        />
      ) : (
        <>
          {/* Mobile Card Layout */}
          <div className="md:hidden space-y-3 no-print">
            {rows.map((r) => (
              <div key={r.key} className="bg-surface border border-border-hairline rounded-xl p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-ink">{r.patientName}</p>
                    <p className="text-xs text-muted font-mono">
                      {r.token} &middot; {r.patientCode} &middot; {formatReadableDate(r.date)}
                    </p>
                  </div>
                  <StatusText
                    label={formatStatusLabel(r.status)}
                    tone={r.status === 'completed' ? 'green' : r.status === 'cancelled' ? 'red' : 'blue'}
                  />
                </div>
                <div className="flex items-center justify-between text-xs text-muted pt-2 border-t border-border-hairline">
                  <span>{r.practitioner} &middot; {r.caseSummary}</span>
                  {isDoctor && r.feeMinor !== null && (
                    <span className="font-mono text-ink font-medium">{formatMoney(r.feeMinor, settings.currency)}</span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop & Print Table Layout */}
          <div className="hidden md:block print-area bg-surface border border-border-hairline rounded-xl overflow-x-auto">
            <table className="w-full text-sm min-w-[680px]">
              <thead>
                <tr className="border-b border-border-hairline bg-surface-subtle text-left text-xs font-semibold text-muted">
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Token</th>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Patient Name</th>
                  <th className="px-4 py-3">Practitioner</th>
                  <th className="px-4 py-3">Case / Source</th>
                  {isDoctor && <th className="px-4 py-3 text-right">Fee</th>}
                  <th className="px-4 py-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {rows.map((r) => (
                  <tr key={r.key}>
                    <td className="px-4 py-3 text-muted tabular-nums">{formatReadableDate(r.date)}</td>
                    <td className="px-4 py-3 font-mono text-xs text-deep font-semibold">{r.token}</td>
                    <td className="px-4 py-3 font-mono text-xs text-muted">{r.patientCode}</td>
                    <td className="px-4 py-3 font-medium text-ink">{r.patientName}</td>
                    <td className="px-4 py-3 text-muted">{r.practitioner}</td>
                    <td className="px-4 py-3 text-muted">{r.caseSummary}</td>
                    {isDoctor && (
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-ink">
                        {r.feeMinor !== null ? formatMoney(r.feeMinor, settings.currency) : '—'}
                      </td>
                    )}
                    <td className="px-4 py-3 text-right">
                      <StatusText
                        label={formatStatusLabel(r.status)}
                        tone={r.status === 'completed' ? 'green' : r.status === 'cancelled' ? 'red' : 'blue'}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
