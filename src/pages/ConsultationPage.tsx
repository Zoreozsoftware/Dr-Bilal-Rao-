import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  FileText,
  History,
  Plus,
  Printer,
  Receipt,
  Save,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { collection, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import {
  createOrLinkConsultationInvoice,
  createPatient,
  listConsultations,
  listPatients,
  listRemedies,
  saveConsultation,
} from '../lib/clinicApi';
import { db } from '../lib/firebase';
import {
  CONSULTATION_TEMPLATES,
  CaseType,
  Consultation,
  ConsultationStatus,
  Gender,
  Patient,
  PrescriptionItem,
  PrescriptionVersion,
  Remedy,
} from '../types/clinic';
import {
  formatMoney,
  formatReadableDate,
  formatStatusLabel,
  formatTimestamp,
  getTodayInTimezone,
  minorToInputString,
  parseMoneyInputToMinor,
} from '../lib/utils';
import {
  btnPrimary,
  btnSecondary,
  FormField,
  inputClass,
  LoadingRows,
  Modal,
  PageHeader,
  StatusText,
} from '../components/ui';
import { useToast } from '../components/Toast';

const EMPTY_REMEDY: PrescriptionItem = {
  name: '',
  potency: '30C',
  dosage: '4 globules',
  duration: '7 days',
  frequency: 'TID',
  instructions: '',
};

export default function ConsultationPage() {
  const { profile, settings, publicClinic } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { refreshTick } = useOutletContext<{ refreshTick: number }>() || { refreshTick: 0 };

  const [loading, setLoading] = useState(true);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [consultations, setConsultations] = useState<Consultation[]>([]);
  const [remedies, setRemedies] = useState<Remedy[]>([]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [previousStatus, setPreviousStatus] = useState<ConsultationStatus | undefined>(undefined);
  const [practitionerName, setPractitionerName] = useState('');
  const [invoiceId, setInvoiceId] = useState<string | undefined>(undefined);
  const [version, setVersion] = useState(1);

  // Form state
  const [patientId, setPatientId] = useState(searchParams.get('patientId') || '');
  const [tokenId, setTokenId] = useState(searchParams.get('tokenId') || '');
  const [visitDate, setVisitDate] = useState(getTodayInTimezone(settings.timezone));
  const [caseType, setCaseType] = useState<CaseType>(
    (searchParams.get('caseType') as CaseType) || 'acute'
  );
  const [templateName, setTemplateName] = useState('');
  const [bp, setBp] = useState('');
  const [pulse, setPulse] = useState('');
  const [temperature, setTemperature] = useState('');
  const [weight, setWeight] = useState('');
  const [complaints, setComplaints] = useState('');
  const [clinicalProgress, setClinicalProgress] = useState('');
  const [clinicalNotes, setClinicalNotes] = useState('');
  const [dietaryAdvice, setDietaryAdvice] = useState('');
  const [followUpDate, setFollowUpDate] = useState('');
  const [feeInput, setFeeInput] = useState(minorToInputString(settings.defaultConsultationFeeMinor));
  const [paidInput, setPaidInput] = useState(minorToInputString(settings.defaultConsultationFeeMinor));
  const [items, setItems] = useState<PrescriptionItem[]>([{ ...EMPTY_REMEDY }]);
  const [correctionReason, setCorrectionReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [invoicing, setInvoicing] = useState(false);

  // Inline create patient modal (preserves consultation draft!)
  const [newPatientOpen, setNewPatientOpen] = useState(false);
  const [npName, setNpName] = useState('');
  const [npPhone, setNpPhone] = useState('');
  const [npAge, setNpAge] = useState('30');
  const [npGender, setNpGender] = useState<Gender>('male');

  // Print preview & version history modals
  const [previewOpen, setPreviewOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [versions, setVersions] = useState<PrescriptionVersion[]>([]);

  // Sync async settings fee when creating a brand-new draft
  useEffect(() => {
    if (!editingId) {
      setFeeInput(minorToInputString(settings.defaultConsultationFeeMinor));
      setPaidInput(minorToInputString(settings.defaultConsultationFeeMinor));
    }
  }, [settings.defaultConsultationFeeMinor, editingId]);

  const loadIntoForm = (c: Consultation) => {
    setEditingId(c.id);
    setPreviousStatus(c.status);
    setPractitionerName(c.practitionerName || profile?.displayName || '');
    setInvoiceId(c.invoiceId);
    setVersion(c.version);
    setPatientId(c.patientId);
    setTokenId(c.tokenId);
    setVisitDate(c.visitDate);
    setCaseType(c.caseType);
    setTemplateName(c.templateName);
    setBp(c.bp);
    setPulse(c.pulse);
    setTemperature(c.temperature);
    setWeight(c.weight);
    setComplaints(c.complaints);
    setClinicalProgress(c.clinicalProgress);
    setClinicalNotes(c.clinicalNotes);
    setDietaryAdvice(c.dietaryAdvice);
    setFollowUpDate(c.followUpDate);
    setFeeInput(minorToInputString(c.feeMinor));
    setPaidInput(minorToInputString(c.paidMinor));
    setItems(c.prescriptionItems.length > 0 ? c.prescriptionItems : [{ ...EMPTY_REMEDY }]);
    setCorrectionReason('');
  };

  const resetForm = () => {
    setEditingId(null);
    setPreviousStatus(undefined);
    setPractitionerName(profile?.displayName || '');
    setInvoiceId(undefined);
    setVersion(1);
    setPatientId('');
    setTokenId('');
    setVisitDate(getTodayInTimezone(settings.timezone));
    setCaseType('acute');
    setTemplateName('');
    setBp('');
    setPulse('');
    setTemperature('');
    setWeight('');
    setComplaints('');
    setClinicalProgress('');
    setClinicalNotes('');
    setDietaryAdvice('');
    setFollowUpDate('');
    setFeeInput(minorToInputString(settings.defaultConsultationFeeMinor));
    setPaidInput(minorToInputString(settings.defaultConsultationFeeMinor));
    setItems([{ ...EMPTY_REMEDY }]);
    setCorrectionReason('');
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [pList, cList, rList] = await Promise.all([
        listPatients(),
        listConsultations(),
        listRemedies().catch(() => []),
      ]);
      setPatients(pList.filter((p) => p.status === 'active'));
      setConsultations(cList);
      setRemedies(rList.filter((r) => r.active));

      const idFromUrl = searchParams.get('id');
      if (idFromUrl) {
        const match = cList.find((c) => c.id === idFromUrl);
        if (match) loadIntoForm(match);
      } else {
        const patFromUrl = searchParams.get('patientId');
        const tokFromUrl = searchParams.get('tokenId');
        const ctFromUrl = searchParams.get('caseType') as CaseType | null;
        if (patFromUrl) setPatientId(patFromUrl);
        if (tokFromUrl) setTokenId(tokFromUrl);
        if (ctFromUrl && ['acute', 'chronic', 'follow_up'].includes(ctFromUrl)) {
          setCaseType(ctFromUrl);
        }
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load consultations.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshTick, searchParams.get('id'), searchParams.get('patientId'), searchParams.get('tokenId'), searchParams.get('caseType')]);

  const applyTemplate = (name: string) => {
    const tpl = CONSULTATION_TEMPLATES.find((t) => t.name === name);
    setTemplateName(name);
    if (!tpl) return;
    setCaseType(tpl.caseType);
    if (!complaints) setComplaints(tpl.complaints);
    if (!dietaryAdvice) setDietaryAdvice(tpl.dietaryAdvice);
    if (tpl.items.length > 0) setItems(tpl.items.map((item) => ({ ...item })));
  };

  const feeMinor = parseMoneyInputToMinor(feeInput);
  const paidMinor = parseMoneyInputToMinor(paidInput);
  const dueMinor = Math.max(0, feeMinor - paidMinor);

  const selectedPatient = patients.find((p) => p.id === patientId) || null;

  const npDuplicate = useMemo(() => {
    const n = npName.trim().toLowerCase();
    const ph = npPhone.replace(/\D/g, '');
    if (n.length < 3 && ph.length < 6) return null;
    return patients.find(
      (p) =>
        (n.length >= 3 && p.fullName.toLowerCase() === n) ||
        (ph.length >= 6 && p.phone.replace(/\D/g, '') === ph)
    );
  }, [npName, npPhone, patients]);

  const updateItem = (idx: number, patch: Partial<PrescriptionItem>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const handleRemedyNameChange = (idx: number, value: string) => {
    const match = remedies.find(
      (r) => r.name.toLowerCase() === value.trim().toLowerCase()
    );
    updateItem(idx, {
      name: value,
      remedyId: match?.id,
      ...(match ? { potency: match.potency } : {}),
    });
  };

  const handleSave = async (status: ConsultationStatus) => {
    if (!profile) return;
    if (!selectedPatient) {
      notify('Please select or register a patient first.', 'error');
      return;
    }
    if (editingId && previousStatus === 'finalised' && status === 'finalised' && !correctionReason.trim()) {
      notify('Enter a correction reason to preserve the finalised version history.', 'error');
      return;
    }

    const cleanItems = items.filter((it) => it.name.trim().length > 0).slice(0, 25);
    setSaving(true);
    try {
      const { id: savedId, stockWarnings } = await saveConsultation(
        editingId,
        {
          patientId: selectedPatient.id,
          patientCode: selectedPatient.patientCode,
          patientName: selectedPatient.fullName,
          tokenId,
          practitionerId: profile.uid,
          practitionerName: practitionerName || profile.displayName,
          visitDate,
          caseType,
          templateName,
          bp,
          pulse,
          temperature,
          weight,
          complaints,
          clinicalProgress,
          status,
          clinicalNotes,
          dietaryAdvice,
          followUpDate,
          feeMinor,
          paidMinor,
          version,
          prescriptionItems: cleanItems,
          invoiceId,
        },
        profile.uid,
        profile.displayName,
        previousStatus,
        correctionReason,
        { autoDeductStock: settings.autoDeductStockOnPrescription }
      );

      setEditingId(savedId);
      setPreviousStatus(status);
      if (editingId && previousStatus === 'finalised' && status === 'finalised') {
        setVersion((v) => v + 1);
      }
      setCorrectionReason('');
      notify(
        status === 'finalised'
          ? 'Consultation & prescription finalised (synced to Staff Rx view).'
          : 'Consultation draft saved.',
        'success'
      );
      if (stockWarnings.length > 0) {
        notify(stockWarnings[0], 'info');
      }
      const updatedList = await listConsultations();
      setConsultations(updatedList);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to save consultation.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateInvoice = async () => {
    if (!profile || !editingId || !selectedPatient) {
      notify('Save the consultation first before generating an invoice.', 'info');
      return;
    }
    setInvoicing(true);
    try {
      const inv = await createOrLinkConsultationInvoice(
        {
          id: editingId,
          patient: selectedPatient,
          visitDate,
          feeMinor,
          paidMinor,
          caseType,
        },
        profile.uid,
        profile.displayName
      );
      setInvoiceId(inv.id);
      notify(`Invoice ${inv.invoiceNumber} created in Payments.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create invoice.', 'error');
    } finally {
      setInvoicing(false);
    }
  };

  const handleCreateInlinePatient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    try {
      const created = await createPatient(
        {
          fullName: npName.trim(),
          phone: npPhone.trim(),
          age: Number(npAge) || 0,
          dob: '',
          gender: npGender,
          address: '',
          category: 'OPD',
          guardianName: '',
          guardianPhone: '',
        },
        profile.uid,
        profile.displayName
      );
      setPatients((prev) => [created, ...prev]);
      setPatientId(created.id);
      setNewPatientOpen(false);
      setNpName('');
      setNpPhone('');
      notify(`Created ${created.patientCode} and linked to draft.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not create patient.', 'error');
    }
  };

  const openVersionHistory = async () => {
    if (!editingId) return;
    setHistoryOpen(true);
    setHistoryError(null);
    try {
      const snap = await getDocs(
        query(
          collection(db, 'consultations', editingId, 'versions'),
          where('version', '>=', 1),
          orderBy('version', 'desc'),
          limit(20)
        )
      );
      setVersions(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PrescriptionVersion, 'id'>) })));
    } catch (err) {
      setVersions([]);
      setHistoryError(err instanceof Error ? err.message : 'Could not load version history.');
    }
  };

  const isLockedFinal = Boolean(editingId && previousStatus === 'finalised');

  return (
    <div>
      <PageHeader
        title="Consultation & Prescription"
        description={
          editingId
            ? `Editing record (Version ${version} · ${previousStatus ? formatStatusLabel(previousStatus) : 'New'})`
            : 'Structured case-taking, vitals, remedies, dietary advice, and printable prescription'
        }
        actions={
          <>
            <button type="button" onClick={resetForm} className={btnSecondary}>
              New Blank Form
            </button>
            {editingId && (
              <button type="button" onClick={openVersionHistory} className={btnSecondary}>
                <History className="w-4 h-4" />
                History
              </button>
            )}
            <button type="button" onClick={() => setPreviewOpen(true)} className={btnSecondary}>
              <Printer className="w-4 h-4" />
              Pre-Print / PDF
            </button>
          </>
        }
      />

      {loading ? (
        <LoadingRows rows={6} />
      ) : (
        <div className="grid xl:grid-cols-12 gap-6 items-start">
          {/* Main Form */}
          <div className="xl:col-span-8 space-y-5 sm:space-y-6 no-print">
            {/* Patient & Case Meta */}
            <section className="bg-surface border border-border-hairline rounded-xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-ink">1. Patient &amp; Case Details</h2>
                <button type="button" onClick={() => setNewPatientOpen(true)} className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline cursor-pointer">
                  <UserPlus className="w-3.5 h-3.5" />
                  New Patient (Keep Draft)
                </button>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <FormField label="Patient" required>
                  <select value={patientId} onChange={(e) => setPatientId(e.target.value)} className={inputClass}>
                    <option value="">Select patient...</option>
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.patientCode} — {p.fullName} ({p.age}y, {p.phone})
                      </option>
                    ))}
                  </select>
                </FormField>
                <FormField label="Visit Date" required>
                  <input type="date" value={visitDate} onChange={(e) => setVisitDate(e.target.value)} className={inputClass} />
                </FormField>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <FormField label="Case Type">
                  <select value={caseType} onChange={(e) => setCaseType(e.target.value as CaseType)} className={inputClass}>
                    <option value="acute">Acute</option>
                    <option value="chronic">Chronic</option>
                    <option value="follow_up">Follow-Up</option>
                  </select>
                </FormField>
                <FormField label="Optional Template">
                  <select value={templateName} onChange={(e) => applyTemplate(e.target.value)} className={inputClass}>
                    <option value="">None (blank)</option>
                    {CONSULTATION_TEMPLATES.map((t) => (
                      <option key={t.name} value={t.name}>{t.name}</option>
                    ))}
                  </select>
                </FormField>
              </div>
            </section>

            {/* Vitals */}
            <section className="bg-surface border border-border-hairline rounded-xl p-5 sm:p-6 space-y-4">
              <h2 className="text-sm font-semibold text-ink">2. Vital Observations</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <FormField label="BP (mmHg)">
                  <input type="text" maxLength={24} placeholder="120/80" value={bp} onChange={(e) => setBp(e.target.value)} className={inputClass + ' font-mono tabular-nums'} />
                </FormField>
                <FormField label="Pulse (bpm)">
                  <input type="text" maxLength={24} placeholder="72" value={pulse} onChange={(e) => setPulse(e.target.value)} className={inputClass + ' font-mono tabular-nums'} />
                </FormField>
                <FormField label="Temp (°F)">
                  <input type="text" maxLength={24} placeholder="98.6" value={temperature} onChange={(e) => setTemperature(e.target.value)} className={inputClass + ' font-mono tabular-nums'} />
                </FormField>
                <FormField label="Weight (kg)">
                  <input type="text" maxLength={24} placeholder="68" value={weight} onChange={(e) => setWeight(e.target.value)} className={inputClass + ' font-mono tabular-nums'} />
                </FormField>
              </div>
            </section>

            {/* Clinical Findings */}
            <section className="bg-surface border border-border-hairline rounded-xl p-5 sm:p-6 space-y-4">
              <h2 className="text-sm font-semibold text-ink">3. Complaints &amp; Clinical Notes (Doctor Private)</h2>
              <FormField label="Presenting Complaints & Symptoms">
                <textarea rows={3} maxLength={2000} value={complaints} onChange={(e) => setComplaints(e.target.value)} placeholder="Chief complaints, duration, modalities, aggravation/amelioration..." className={inputClass} />
              </FormField>
              <div className="grid sm:grid-cols-2 gap-4">
                <FormField label="Clinical Progress">
                  <textarea rows={2} maxLength={1000} value={clinicalProgress} onChange={(e) => setClinicalProgress(e.target.value)} placeholder="Response to prior remedy or baseline assessment" className={inputClass} />
                </FormField>
                <FormField label="Private Clinical Notes">
                  <textarea rows={2} maxLength={2000} value={clinicalNotes} onChange={(e) => setClinicalNotes(e.target.value)} placeholder="Internal practitioner notes (excluded from Staff view & print)" className={inputClass} />
                </FormField>
              </div>
            </section>

            {/* Prescription Items */}
            <section className="bg-surface border border-border-hairline rounded-xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink">4. Remedies &amp; Prescription</h2>
                <button
                  type="button"
                  disabled={items.length >= 25}
                  onClick={() => setItems((prev) => [...prev, { ...EMPTY_REMEDY }])}
                  className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline cursor-pointer disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Remedy
                </button>
              </div>

              <div className="space-y-4">
                {items.map((item, idx) => (
                  <div key={idx} className="pb-4 border-b border-border-hairline last:border-b-0 last:pb-0 space-y-3">
                    <div className="grid sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-5">
                        <FormField label={`Remedy #${idx + 1}`}>
                          <input
                            type="text"
                            list="remedy-suggestions"
                            maxLength={120}
                            value={item.name}
                            onChange={(e) => handleRemedyNameChange(idx, e.target.value)}
                            placeholder="e.g. Arsenicum Album"
                            className={inputClass}
                          />
                        </FormField>
                      </div>
                      <div className="sm:col-span-2">
                        <FormField label="Potency">
                          <input type="text" maxLength={32} value={item.potency} onChange={(e) => updateItem(idx, { potency: e.target.value })} placeholder="30C" className={inputClass} />
                        </FormField>
                      </div>
                      <div className="sm:col-span-2">
                        <FormField label="Dosage">
                          <input type="text" maxLength={60} value={item.dosage} onChange={(e) => updateItem(idx, { dosage: e.target.value })} placeholder="4 globules" className={inputClass} />
                        </FormField>
                      </div>
                      <div className="sm:col-span-2">
                        <FormField label="Frequency">
                          <input type="text" maxLength={40} value={item.frequency} onChange={(e) => updateItem(idx, { frequency: e.target.value })} placeholder="TID" className={inputClass} />
                        </FormField>
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        {items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                            aria-label="Remove remedy"
                            className="p-2 rounded-lg text-muted hover:text-red-600 hover:bg-soft cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-3">
                      <input type="text" maxLength={40} value={item.duration} onChange={(e) => updateItem(idx, { duration: e.target.value })} placeholder="Duration (e.g. 7 days)" className={inputClass} />
                      <input type="text" maxLength={200} value={item.instructions} onChange={(e) => updateItem(idx, { instructions: e.target.value })} placeholder="Instructions (e.g. 30 min before meals)" className={inputClass} />
                    </div>
                  </div>
                ))}
              </div>
              <datalist id="remedy-suggestions">
                {remedies.map((r) => (
                  <option key={r.id} value={r.name}>{`${r.name} ${r.potency}`}</option>
                ))}
              </datalist>

              <div className="grid sm:grid-cols-2 gap-4 pt-2">
                <FormField label="Dietary & Lifestyle Advice">
                  <textarea rows={2} maxLength={1000} value={dietaryAdvice} onChange={(e) => setDietaryAdvice(e.target.value)} placeholder="Food precautions, hydration, rest..." className={inputClass} />
                </FormField>
                <FormField label="Next Follow-Up Date" hint="Updates existing follow-up for this visit (no duplicates).">
                  <input type="date" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} className={inputClass} />
                </FormField>
              </div>
            </section>

            {/* Billing & Actions */}
            <section className="bg-surface border border-border-hairline rounded-xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-ink">5. Consultation Fee Summary</h2>
                {invoiceId ? (
                  <button
                    type="button"
                    onClick={() => navigate('/app/finance')}
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    Linked to Invoice in Payments
                  </button>
                ) : editingId ? (
                  <button
                    type="button"
                    disabled={invoicing}
                    onClick={handleGenerateInvoice}
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline cursor-pointer disabled:opacity-50"
                  >
                    <Receipt className="w-3.5 h-3.5" />
                    {invoicing ? 'Generating...' : 'Generate Invoice in Payments'}
                  </button>
                ) : null}
              </div>

              <div className="grid sm:grid-cols-3 gap-4">
                <FormField label={`Fee (${settings.currency})`}>
                  <input type="text" inputMode="decimal" value={feeInput} onChange={(e) => setFeeInput(e.target.value)} className={inputClass + ' font-mono tabular-nums'} />
                </FormField>
                <FormField label={`Paid (${settings.currency})`}>
                  <input type="text" inputMode="decimal" value={paidInput} onChange={(e) => setPaidInput(e.target.value)} className={inputClass + ' font-mono tabular-nums'} />
                </FormField>
                <div className="flex flex-col justify-end">
                  <p className="text-xs text-muted">Outstanding Due</p>
                  <p className="text-lg font-bold text-deep font-mono tabular-nums py-1.5">
                    {formatMoney(dueMinor, settings.currency)}
                  </p>
                </div>
              </div>

              {isLockedFinal && (
                <FormField label="Correction Reason (Required to update finalised prescription)" required>
                  <input type="text" maxLength={300} value={correctionReason} onChange={(e) => setCorrectionReason(e.target.value)} placeholder="Reason for amending prescription (saved in immutable version history)" className={inputClass} />
                </FormField>
              )}

              <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-border-hairline">
                {!isLockedFinal && (
                  <button type="button" disabled={saving} onClick={() => handleSave('draft')} className={btnSecondary}>
                    <Save className="w-4 h-4" />
                    Save Draft
                  </button>
                )}
                <button type="button" disabled={saving} onClick={() => handleSave('finalised')} className={btnPrimary}>
                  <FileText className="w-4 h-4" />
                  {saving ? 'Saving...' : isLockedFinal ? 'Save New Version' : 'Finalise Prescription'}
                </button>
              </div>
            </section>
          </div>

          {/* Recent Consultations Sidebar */}
          <aside className="xl:col-span-4 bg-surface border border-border-hairline rounded-xl no-print">
            <div className="px-5 py-4 border-b border-border-hairline">
              <h2 className="text-sm font-semibold text-ink">Recent Consultations</h2>
            </div>
            <div className="divide-y divide-border-hairline max-h-[600px] overflow-y-auto">
              {consultations.length === 0 ? (
                <p className="p-5 text-xs text-muted">Saved consultations will appear here.</p>
              ) : (
                consultations.slice(0, 20).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => loadIntoForm(c)}
                    className={`w-full text-left px-5 py-3.5 hover:bg-surface-subtle transition-colors cursor-pointer ${editingId === c.id ? 'bg-soft/70' : ''}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-sm text-ink truncate">{c.patientName}</span>
                      <StatusText label={formatStatusLabel(c.status)} tone={c.status === 'finalised' ? 'green' : 'amber'} />
                    </div>
                    <p className="text-xs text-muted mt-0.5 tabular-nums">
                      {c.patientCode} &middot; {formatReadableDate(c.visitDate)} &middot; v{c.version}
                    </p>
                  </button>
                ))
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Printable Prescription Preview Modal */}
      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title="Prescription Preview"
        subtitle="Verify layout before printing or saving as PDF"
        maxWidth="max-w-3xl"
      >
        <div className="print-area bg-white text-slate-900 p-5 sm:p-8 border border-slate-200 rounded-lg space-y-6">
          <div className="flex items-start justify-between border-b-2 border-[#4B9FD8] pb-4 gap-3">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-[#1E557A]">{publicClinic.clinicName}</h2>
              <p className="text-xs text-slate-600 mt-1">{settings.prescriptionHeader}</p>
              <p className="text-xs text-slate-500 mt-0.5">{publicClinic.address}</p>
            </div>
            <div className="text-right text-xs text-slate-600 shrink-0">
              <p className="font-semibold text-slate-900">{practitionerName || profile?.displayName}</p>
              <p>Date: {formatReadableDate(visitDate)}</p>
              <p>Version: v{version}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs border-b border-slate-200 pb-4">
            <div><span className="text-slate-500">Patient:</span> <span className="font-semibold">{selectedPatient?.fullName || '—'}</span></div>
            <div><span className="text-slate-500">ID:</span> <span className="font-mono font-semibold">{selectedPatient?.patientCode || '—'}</span></div>
            <div><span className="text-slate-500">Age/Sex:</span> <span>{selectedPatient ? `${selectedPatient.age}y / ${formatStatusLabel(selectedPatient.gender)}` : '—'}</span></div>
            <div><span className="text-slate-500">Case:</span> <span>{formatStatusLabel(caseType)}</span></div>
            {bp && <div><span className="text-slate-500">BP:</span> <span className="font-mono">{bp}</span></div>}
            {pulse && <div><span className="text-slate-500">Pulse:</span> <span className="font-mono">{pulse}</span></div>}
            {temperature && <div><span className="text-slate-500">Temp:</span> <span className="font-mono">{temperature}</span></div>}
            {weight && <div><span className="text-slate-500">Weight:</span> <span className="font-mono">{weight} kg</span></div>}
          </div>

          {complaints && (
            <div className="text-sm">
              <p className="text-xs font-semibold text-[#1E557A] uppercase tracking-wide mb-1">Presenting Complaints</p>
              <p className="text-slate-800 whitespace-pre-wrap">{complaints}</p>
            </div>
          )}

          <div>
            <p className="text-sm font-bold text-[#1E557A] mb-3">Rx — Prescribed Remedies</p>
            {items.filter((i) => i.name.trim()).length === 0 ? (
              <p className="text-xs text-slate-500 italic">No remedies listed.</p>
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
                    {items.filter((i) => i.name.trim()).map((it, i) => (
                      <tr key={i} className="print-avoid-break">
                        <td className="p-2 font-medium">
                          {it.name}
                          {it.instructions && <div className="text-[11px] font-normal text-slate-600 mt-0.5">{it.instructions}</div>}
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

          {dietaryAdvice && (
            <div className="text-xs">
              <p className="font-semibold text-[#1E557A] mb-1">Dietary &amp; Lifestyle Guidance</p>
              <p className="text-slate-700 whitespace-pre-wrap">{dietaryAdvice}</p>
            </div>
          )}

          <div className="flex items-end justify-between pt-6 border-t border-slate-200 text-xs text-slate-600 gap-4">
            <div>
              {followUpDate && <p className="font-semibold text-slate-900">Next Follow-Up: {formatReadableDate(followUpDate)}</p>}
              <p className="mt-1 max-w-md">{settings.prescriptionFooter}</p>
            </div>
            <div className="text-right shrink-0">
              <div className="w-36 border-b border-slate-400 mb-1" />
              <p>Practitioner Signature</p>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-3 mt-5 no-print">
          <button type="button" onClick={() => setPreviewOpen(false)} className={btnSecondary}>Close</button>
          <button type="button" onClick={() => window.print()} className={btnPrimary}>
            <Printer className="w-4 h-4" />
            Print / Save PDF
          </button>
        </div>
      </Modal>

      {/* Inline New Patient Modal */}
      <Modal open={newPatientOpen} onClose={() => setNewPatientOpen(false)} title="Create Patient & Link to Draft" subtitle="Your current consultation draft will be preserved.">
        <form onSubmit={handleCreateInlinePatient} className="space-y-4">
          {npDuplicate && (
            <div className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 rounded-lg p-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Possible duplicate: <strong>{npDuplicate.patientCode} — {npDuplicate.fullName}</strong> ({npDuplicate.phone}).</span>
            </div>
          )}
          <FormField label="Full Name" required>
            <input type="text" required value={npName} onChange={(e) => setNpName(e.target.value)} className={inputClass} />
          </FormField>
          <FormField label="Phone" required>
            <input type="tel" required value={npPhone} onChange={(e) => setNpPhone(e.target.value)} className={inputClass} />
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Age">
              <input type="number" min={0} max={140} value={npAge} onChange={(e) => setNpAge(e.target.value)} className={inputClass} />
            </FormField>
            <FormField label="Gender">
              <select value={npGender} onChange={(e) => setNpGender(e.target.value as Gender)} className={inputClass}>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
              </select>
            </FormField>
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-border-hairline">
            <button type="button" onClick={() => setNewPatientOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" className={btnPrimary}>Create &amp; Select</button>
          </div>
        </form>
      </Modal>

      {/* Version History Modal */}
      <Modal open={historyOpen} onClose={() => setHistoryOpen(false)} title="Prescription Version History" subtitle="Immutable audit trail of finalised prescriptions">
        {historyError ? (
          <p className="text-sm text-red-600 dark:text-red-400">{historyError}</p>
        ) : versions.length === 0 ? (
          <p className="text-sm text-muted">No finalised version snapshots saved yet.</p>
        ) : (
          <div className="space-y-4">
            {versions.map((v) => (
              <div key={v.id} className="border border-border-hairline rounded-lg p-4 text-sm space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-deep">Version {v.version}</span>
                  <span className="text-xs text-muted tabular-nums">{formatTimestamp(v.createdAt)}</span>
                </div>
                <p className="text-xs text-muted">Editor: {v.editorName} &middot; Reason: {v.reason}</p>
                <ul className="text-xs space-y-1 pt-2 border-t border-border-hairline">
                  {v.prescriptionItems.map((it, idx) => (
                    <li key={idx}>{it.name} {it.potency} — {it.dosage} ({it.frequency}, {it.duration})</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
