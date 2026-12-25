import React, { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Ban, Download, Pencil, Plus, Printer, Trash2 } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '../contexts/AuthContext';
import {
  createExpense,
  createInvoice,
  deleteExpense,
  listExpenses,
  listInvoices,
  listPatients,
  listPayments,
  recordInvoicePayment,
  updateExpense,
  voidInvoice,
} from '../lib/clinicApi';
import {
  Expense,
  ExpenseCategory,
  Invoice,
  InvoiceLineItem,
  Patient,
  Payment,
  PaymentMethod,
} from '../types/clinic';
import {
  downloadCsv,
  formatMoney,
  formatReadableDate,
  formatStatusLabel,
  getMonthPrefix,
  getTodayInTimezone,
  minorToInputString,
  parseMoneyInputToMinor,
} from '../lib/utils';
import {
  btnDanger,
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

type Tab = 'invoices' | 'payments' | 'expenses' | 'reports';
type Period = 'today' | 'month' | 'all';

export default function FinancePage() {
  const { profile, settings, publicClinic, canAccess } = useAuth();
  const { notify } = useToast();
  const { refreshTick } = useOutletContext<{ refreshTick: number }>() || { refreshTick: 0 };

  const canWrite = canAccess(['doctor']);
  const today = getTodayInTimezone(settings.timezone);
  const currentMonth = getMonthPrefix(today);

  const [tab, setTab] = useState<Tab>('invoices');
  const [period, setPeriod] = useState<Period>('month');
  const [loading, setLoading] = useState(true);

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);

  // New invoice modal
  const [invOpen, setInvOpen] = useState(false);
  const [invPatientId, setInvPatientId] = useState('');
  const [invDate, setInvDate] = useState(today);
  const [lineItems, setLineItems] = useState<{ description: string; qty: string; unitPrice: string }[]>([
    { description: 'Homoeopathic Consultation', qty: '1', unitPrice: minorToInputString(settings.defaultConsultationFeeMinor) },
  ]);
  const [discountInput, setDiscountInput] = useState('0');
  const [taxInput, setTaxInput] = useState('0');
  const [paidInput, setPaidInput] = useState(minorToInputString(settings.defaultConsultationFeeMinor));
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [invNotes, setInvNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Record payment modal
  const [payTarget, setPayTarget] = useState<Invoice | null>(null);
  const [payAmtInput, setPayAmtInput] = useState('');
  const [payRef, setPayRef] = useState('');

  // Void invoice modal
  const [voidTarget, setVoidTarget] = useState<Invoice | null>(null);
  const [voidReason, setVoidReason] = useState('');

  // Print invoice modal
  const [printInvoice, setPrintInvoice] = useState<Invoice | null>(null);

  // Expense create / edit / delete modal
  const [expOpen, setExpOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [expCat, setExpCat] = useState<ExpenseCategory>('remedies');
  const [expAmt, setExpAmt] = useState('');
  const [expDate, setExpDate] = useState(today);
  const [expDesc, setExpDesc] = useState('');
  const [expMethod, setExpMethod] = useState<PaymentMethod>('cash');
  const [deleteExpTarget, setDeleteExpTarget] = useState<Expense | null>(null);

  // Sync async default fee when modal is not actively edited
  useEffect(() => {
    if (!invOpen) {
      const def = minorToInputString(settings.defaultConsultationFeeMinor);
      setLineItems([{ description: 'Homoeopathic Consultation', qty: '1', unitPrice: def }]);
      setPaidInput(def);
      setInvDate(today);
    }
  }, [invOpen, settings.defaultConsultationFeeMinor, today]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [iList, payList, eList, pList] = await Promise.all([
        listInvoices(),
        listPayments(),
        canWrite ? listExpenses() : Promise.resolve([]),
        listPatients().catch(() => []),
      ]);
      setInvoices(iList);
      setPayments(payList);
      setExpenses(eList);
      setPatients(pList.filter((p) => p.status === 'active'));
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load finance records.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshTick]);

  const inPeriod = (d: string) => {
    if (period === 'today') return d === today;
    if (period === 'month') return d.startsWith(currentMonth);
    return true;
  };

  const filteredInvoices = useMemo(
    () => invoices.filter((i) => inPeriod(i.invoiceDate)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [invoices, period, today, currentMonth]
  );
  const filteredPayments = useMemo(
    () => payments.filter((p) => inPeriod(p.paymentDate)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [payments, period, today, currentMonth]
  );
  const filteredExpenses = useMemo(
    () => expenses.filter((e) => inPeriod(e.expenseDate)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [expenses, period, today, currentMonth]
  );

  // Accounting definition (cash-basis):
  // Total Revenue = Cash received (payments recorded in period)
  // Pending Dues = Sum of unpaid due balances on non-void invoices
  const todayCollectionMinor = payments
    .filter((p) => p.paymentDate === today)
    .reduce((s, p) => s + p.amountMinor, 0);
  const totalRevenueMinor = filteredPayments.reduce((s, p) => s + p.amountMinor, 0);
  const totalExpensesMinor = filteredExpenses.reduce((s, e) => s + e.amountMinor, 0);
  const netBalanceMinor = totalRevenueMinor - totalExpensesMinor;
  const pendingDuesMinor = filteredInvoices
    .filter((i) => i.status !== 'void')
    .reduce((s, i) => s + i.dueMinor, 0);
  const totalBilledMinor = filteredInvoices
    .filter((i) => i.status !== 'void')
    .reduce((s, i) => s + i.totalMinor, 0);

  const cashSummaryData = useMemo(
    () => [
      { name: 'Cash Collected', amount: Math.round(totalRevenueMinor / 100) },
      { name: 'Expenses', amount: Math.round(totalExpensesMinor / 100) },
      { name: 'Pending Dues', amount: Math.round(pendingDuesMinor / 100) },
    ],
    [pendingDuesMinor, totalExpensesMinor, totalRevenueMinor]
  );

  const expenseCategoryData = useMemo(() => {
    const byCat = new Map<string, number>();
    filteredExpenses.forEach((e) => {
      byCat.set(e.category, (byCat.get(e.category) || 0) + e.amountMinor);
    });
    return Array.from(byCat.entries())
      .map(([k, v]) => ({
        category: k,
        name: formatStatusLabel(k),
        amountMinor: v,
        amount: Math.round(v / 100),
      }))
      .sort((a, b) => b.amountMinor - a.amountMinor);
  }, [filteredExpenses]);

  const draftItems: InvoiceLineItem[] = lineItems
    .filter((li) => li.description.trim())
    .map((li) => {
      const qty = Math.max(1, Math.round(Number(li.qty) || 1));
      const unitPriceMinor = parseMoneyInputToMinor(li.unitPrice);
      return {
        description: li.description.trim(),
        quantity: qty,
        unitPriceMinor,
        lineTotalMinor: qty * unitPriceMinor,
      };
    });

  const draftSubtotal = draftItems.reduce((s, li) => s + li.lineTotalMinor, 0);
  const draftDiscount = parseMoneyInputToMinor(discountInput);
  const draftTax = parseMoneyInputToMinor(taxInput);
  const draftTotal = Math.max(0, draftSubtotal - draftDiscount + draftTax);

  const openNewInvoiceModal = () => {
    const def = minorToInputString(settings.defaultConsultationFeeMinor);
    setInvPatientId('');
    setInvDate(today);
    setLineItems([{ description: 'Homoeopathic Consultation', qty: '1', unitPrice: def }]);
    setDiscountInput('0');
    setTaxInput('0');
    setPaidInput(def);
    setPayMethod('cash');
    setInvNotes('');
    setInvOpen(true);
  };

  const openNewExpenseModal = () => {
    setEditingExpense(null);
    setExpCat('remedies');
    setExpAmt('');
    setExpDate(today);
    setExpDesc('');
    setExpMethod('cash');
    setExpOpen(true);
  };

  const openEditExpenseModal = (expense: Expense) => {
    setEditingExpense(expense);
    setExpCat(expense.category);
    setExpAmt(minorToInputString(expense.amountMinor));
    setExpDate(expense.expenseDate);
    setExpDesc(expense.description);
    setExpMethod(expense.paymentMethod);
    setExpOpen(true);
  };

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const p = patients.find((x) => x.id === invPatientId);
    if (!p || draftItems.length === 0) {
      notify('Select a patient and add at least one line item.', 'error');
      return;
    }
    const initialPaid = parseMoneyInputToMinor(paidInput);
    if (initialPaid > draftTotal) {
      notify('Initial paid amount cannot exceed the invoice total.', 'error');
      return;
    }
    setSaving(true);
    try {
      const inv = await createInvoice(
        {
          patient: p,
          invoiceDate: invDate,
          lineItems: draftItems,
          discountMinor: draftDiscount,
          taxMinor: draftTax,
          initialPaidMinor: initialPaid,
          paymentMethod: payMethod,
          notes: invNotes.trim(),
        },
        profile.uid,
        profile.displayName
      );
      setInvOpen(false);
      notify(`Created invoice ${inv.invoiceNumber}.`, 'success');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to create invoice.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !payTarget) return;
    const amt = parseMoneyInputToMinor(payAmtInput);
    if (amt <= 0) {
      notify('Enter a positive payment amount.', 'error');
      return;
    }
    if (amt > payTarget.dueMinor) {
      notify(`Amount exceeds remaining due (${formatMoney(payTarget.dueMinor, settings.currency)}).`, 'error');
      return;
    }
    setSaving(true);
    try {
      await recordInvoicePayment(payTarget, amt, payMethod, payRef.trim(), today, profile.uid, profile.displayName);
      setPayTarget(null);
      setPayRef('');
      notify('Payment recorded.', 'success');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not record payment.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleVoidInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !voidTarget) return;
    const reason = voidReason.trim();
    if (!reason) {
      notify('Please enter a reason for voiding this invoice.', 'error');
      return;
    }
    setSaving(true);
    try {
      await voidInvoice(voidTarget, reason, profile.uid, profile.displayName);
      setVoidTarget(null);
      setVoidReason('');
      notify(`Voided invoice ${voidTarget.invoiceNumber}.`, 'success');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not void invoice.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const amt = parseMoneyInputToMinor(expAmt);
    if (amt <= 0 || !expDesc.trim()) {
      notify('Enter expense description and positive amount.', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingExpense) {
        await updateExpense(
          editingExpense.id,
          {
            category: expCat,
            amountMinor: amt,
            expenseDate: expDate,
            description: expDesc.trim(),
            paymentMethod: expMethod,
          },
          profile.uid,
          profile.displayName
        );
        notify('Expense updated.', 'success');
      } else {
        await createExpense(
          {
            category: expCat,
            amountMinor: amt,
            expenseDate: expDate,
            description: expDesc.trim(),
            paymentMethod: expMethod,
          },
          profile.uid,
          profile.displayName
        );
        notify('Expense recorded.', 'success');
      }
      setExpOpen(false);
      setEditingExpense(null);
      setExpAmt('');
      setExpDesc('');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save expense.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeleteExpense = async () => {
    if (!profile || !deleteExpTarget) return;
    setSaving(true);
    try {
      await deleteExpense(
        deleteExpTarget.id,
        `${formatStatusLabel(deleteExpTarget.category)}: ${deleteExpTarget.description}`,
        profile.uid,
        profile.displayName
      );
      setDeleteExpTarget(null);
      notify('Expense deleted.', 'success');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not delete expense.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const exportFinanceCsv = () => {
    if (tab === 'payments') {
      downloadCsv(
        `dr-bilal-rao-payments-${period}.csv`,
        ['Date', 'Invoice #', 'Patient', 'Method', 'Reference', 'Recorded By', `Amount (${settings.currency})`],
        filteredPayments.map((p) => [
          p.paymentDate,
          p.invoiceNumber,
          p.patientName,
          formatStatusLabel(p.method),
          p.reference || '',
          p.recordedByName,
          (p.amountMinor / 100).toFixed(2),
        ])
      );
    } else if (tab === 'expenses') {
      downloadCsv(
        `dr-bilal-rao-expenses-${period}.csv`,
        ['Date', 'Category', 'Description', 'Method', 'Recorded By', `Amount (${settings.currency})`],
        filteredExpenses.map((e) => [
          e.expenseDate,
          formatStatusLabel(e.category),
          e.description,
          formatStatusLabel(e.paymentMethod),
          e.recordedByName,
          (e.amountMinor / 100).toFixed(2),
        ])
      );
    } else if (tab === 'reports') {
      downloadCsv(
        `dr-bilal-rao-finance-summary-${period}.csv`,
        ['Metric / Category', `Amount (${settings.currency})`],
        [
          ['Period Billed (Non-Void Invoices)', (totalBilledMinor / 100).toFixed(2)],
          ['Cash Collected (Payments)', (totalRevenueMinor / 100).toFixed(2)],
          ['Total Expenses', (totalExpensesMinor / 100).toFixed(2)],
          ['Net Cash Balance', (netBalanceMinor / 100).toFixed(2)],
          ['Pending Dues (Non-Void Invoices)', (pendingDuesMinor / 100).toFixed(2)],
          ...expenseCategoryData.map((row) => [
            `Expense - ${row.name}`,
            (row.amountMinor / 100).toFixed(2),
          ]),
        ]
      );
    } else {
      downloadCsv(
        `dr-bilal-rao-invoices-${period}.csv`,
        ['Invoice #', 'Date', 'Patient Code', 'Patient Name', 'Total', 'Paid', 'Due', 'Status'],
        filteredInvoices.map((i) => [
          i.invoiceNumber,
          i.invoiceDate,
          i.patientCode,
          i.patientName,
          (i.totalMinor / 100).toFixed(2),
          (i.paidMinor / 100).toFixed(2),
          (i.dueMinor / 100).toFixed(2),
          i.status,
        ])
      );
    }
  };

  const invoiceStatusTone = (status: Invoice['status']) =>
    status === 'paid' ? 'green' : status === 'partial' ? 'amber' : status === 'void' ? 'neutral' : 'red';

  return (
    <div>
      <PageHeader
        title="Payments & Finance"
        description={`Doctor-only payments module · Cash-basis tracking in integer ${settings.currency} minor units`}
        actions={
          <>
            <button type="button" onClick={exportFinanceCsv} className={btnSecondary}>
              <Download className="w-4 h-4" />
              Export CSV
            </button>
            {canWrite && (
              <>
                <button type="button" onClick={openNewExpenseModal} className={btnSecondary}>
                  + Expense
                </button>
                <button type="button" onClick={openNewInvoiceModal} className={btnPrimary}>
                  <Plus className="w-4 h-4" />
                  New Invoice
                </button>
              </>
            )}
          </>
        }
      />

      {/* Tabs + Date Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div className="inline-flex items-center gap-1 p-1 bg-surface border border-border-hairline rounded-lg self-start overflow-x-auto max-w-full">
          {(['invoices', 'payments', 'expenses', 'reports'] as Tab[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer capitalize whitespace-nowrap ${
                tab === t ? 'bg-soft text-deep' : 'text-muted hover:text-ink'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-surface border border-border-hairline rounded-lg self-start">
          {([
            { id: 'today', label: 'Today' },
            { id: 'month', label: 'This Month' },
            { id: 'all', label: 'All Time' },
          ] as { id: Period; label: string }[]).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                period === p.id ? 'bg-soft text-deep' : 'text-muted hover:text-ink'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* Summary KPIs including Today's Collection */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4 mb-6">
        <div className="bg-soft/60 border border-primary/30 rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-deep">Today&apos;s Collection</p>
          <p className="font-display text-lg sm:text-2xl font-bold text-deep mt-2 tabular-nums">
            {formatMoney(todayCollectionMinor, settings.currency)}
          </p>
          <p className="text-[11px] text-muted mt-1">{formatReadableDate(today)}</p>
        </div>
        <div className="bg-surface border border-border-hairline rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-muted">Period Revenue</p>
          <p className="font-display text-lg sm:text-2xl font-bold text-deep mt-2 tabular-nums">
            {formatMoney(totalRevenueMinor, settings.currency)}
          </p>
        </div>
        <div className="bg-surface border border-border-hairline rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-muted">Total Expenses</p>
          <p className="font-display text-lg sm:text-2xl font-bold text-deep mt-2 tabular-nums">
            {canWrite ? formatMoney(totalExpensesMinor, settings.currency) : '—'}
          </p>
        </div>
        <div className="bg-surface border border-border-hairline rounded-xl p-4 sm:p-5">
          <p className="text-xs font-medium text-muted">Net Balance</p>
          <p
            className={`font-display text-lg sm:text-2xl font-bold mt-2 tabular-nums ${
              netBalanceMinor < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {canWrite ? formatMoney(netBalanceMinor, settings.currency) : '—'}
          </p>
        </div>
        <div className="bg-surface border border-border-hairline rounded-xl p-4 sm:p-5 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-muted">Pending Dues</p>
          <p className="font-display text-lg sm:text-2xl font-bold text-amber-700 dark:text-amber-400 mt-2 tabular-nums">
            {formatMoney(pendingDuesMinor, settings.currency)}
          </p>
        </div>
      </div>

      {loading ? (
        <LoadingRows rows={6} />
      ) : tab === 'invoices' ? (
        filteredInvoices.length === 0 ? (
          <EmptyState
            title="No invoices for this period"
            description="Create a billing invoice to record consultation fees, remedies, and partial or full payments."
            action={
              canWrite && (
                <button type="button" onClick={openNewInvoiceModal} className={btnPrimary}>
                  <Plus className="w-4 h-4" /> New Invoice
                </button>
              )
            }
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block bg-surface border border-border-hairline rounded-xl overflow-x-auto">
              <table className="w-full text-sm min-w-[760px]">
                <thead>
                  <tr className="border-b border-border-hairline bg-surface-subtle text-left text-xs font-semibold text-muted">
                    <th className="px-4 py-3">Invoice</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Patient</th>
                    <th className="px-4 py-3 text-right">Total</th>
                    <th className="px-4 py-3 text-right">Paid</th>
                    <th className="px-4 py-3 text-right">Due</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline">
                  {filteredInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-surface-subtle/60">
                      <td className="px-4 py-3 font-mono text-xs text-deep font-semibold">{inv.invoiceNumber}</td>
                      <td className="px-4 py-3 text-muted tabular-nums">{formatReadableDate(inv.invoiceDate)}</td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-ink">{inv.patientName}</p>
                        <p className="text-xs text-muted font-mono">{inv.patientCode}</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {formatMoney(inv.totalMinor, settings.currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatMoney(inv.paidMinor, settings.currency)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-amber-700 dark:text-amber-400">
                        {formatMoney(inv.dueMinor, settings.currency)}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText label={formatStatusLabel(inv.status)} tone={invoiceStatusTone(inv.status)} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canWrite && inv.dueMinor > 0 && inv.status !== 'void' && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayTarget(inv);
                                setPayAmtInput(minorToInputString(inv.dueMinor));
                                setPayRef('');
                              }}
                              className="px-2.5 py-1 text-xs font-medium rounded-md bg-soft text-deep hover:bg-border-hairline/70 cursor-pointer"
                            >
                              Pay
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setPrintInvoice(inv)}
                            className="p-1.5 rounded-md text-muted hover:text-ink hover:bg-soft cursor-pointer"
                            title="Print Receipt"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                          {canWrite && inv.status !== 'void' && (
                            <button
                              type="button"
                              onClick={() => {
                                setVoidTarget(inv);
                                setVoidReason('');
                              }}
                              className="p-1.5 rounded-md text-muted hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                              title="Void Invoice"
                            >
                              <Ban className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {filteredInvoices.map((inv) => (
                <div key={inv.id} className="bg-surface border border-border-hairline rounded-xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs font-semibold text-deep">{inv.invoiceNumber}</p>
                      <p className="font-medium text-ink mt-0.5">{inv.patientName}</p>
                      <p className="text-xs text-muted">
                        <span className="font-mono">{inv.patientCode}</span> &middot; {formatReadableDate(inv.invoiceDate)}
                      </p>
                    </div>
                    <StatusText label={formatStatusLabel(inv.status)} tone={invoiceStatusTone(inv.status)} />
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-border-hairline text-xs">
                    <div>
                      <p className="text-muted">Total</p>
                      <p className="font-mono font-semibold text-ink tabular-nums">
                        {formatMoney(inv.totalMinor, settings.currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted">Paid</p>
                      <p className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                        {formatMoney(inv.paidMinor, settings.currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted">Due</p>
                      <p className="font-mono font-semibold text-amber-700 dark:text-amber-400 tabular-nums">
                        {formatMoney(inv.dueMinor, settings.currency)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-2 border-t border-border-hairline">
                    {canWrite && inv.dueMinor > 0 && inv.status !== 'void' && (
                      <button
                        type="button"
                        onClick={() => {
                          setPayTarget(inv);
                          setPayAmtInput(minorToInputString(inv.dueMinor));
                          setPayRef('');
                        }}
                        className="flex-1 py-2 text-xs font-medium rounded-lg bg-soft text-deep cursor-pointer"
                      >
                        Record Payment
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPrintInvoice(inv)}
                      className="px-3 py-2 text-xs font-medium rounded-lg border border-border-hairline text-ink inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" /> Receipt
                    </button>
                    {canWrite && inv.status !== 'void' && (
                      <button
                        type="button"
                        onClick={() => {
                          setVoidTarget(inv);
                          setVoidReason('');
                        }}
                        className="p-2 rounded-lg border border-border-hairline text-muted hover:text-red-600 cursor-pointer"
                        title="Void Invoice"
                      >
                        <Ban className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </>
        )
      ) : tab === 'payments' ? (
        filteredPayments.length === 0 ? (
          <EmptyState
            title="No payments recorded for this period"
            description="Payments appear here whenever an invoice is created with an initial payment or paid later."
          />
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block bg-surface border border-border-hairline rounded-xl overflow-x-auto">
              <table className="w-full text-sm min-w-[700px]">
                <thead>
                  <tr className="border-b border-border-hairline bg-surface-subtle text-left text-xs font-semibold text-muted">
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Invoice</th>
                    <th className="px-4 py-3">Patient</th>
                    <th className="px-4 py-3">Method</th>
                    <th className="px-4 py-3">Reference</th>
                    <th className="px-4 py-3">Recorded By</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline">
                  {filteredPayments.map((pay) => (
                    <tr key={pay.id} className="hover:bg-surface-subtle/60">
                      <td className="px-4 py-3 text-muted tabular-nums whitespace-nowrap">
                        {formatReadableDate(pay.paymentDate)}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-deep">{pay.invoiceNumber}</td>
                      <td className="px-4 py-3 font-medium text-ink">{pay.patientName}</td>
                      <td className="px-4 py-3 text-xs text-muted">{formatStatusLabel(pay.method)}</td>
                      <td className="px-4 py-3 font-mono text-xs text-muted">{pay.reference || '—'}</td>
                      <td className="px-4 py-3 text-xs text-muted">{pay.recordedByName}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatMoney(pay.amountMinor, settings.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {filteredPayments.map((pay) => (
                <div key={pay.id} className="bg-surface border border-border-hairline rounded-xl p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-ink">{pay.patientName}</p>
                      <p className="text-xs text-muted">
                        <span className="font-mono text-deep">{pay.invoiceNumber}</span> &middot;{' '}
                        {formatReadableDate(pay.paymentDate)}
                      </p>
                    </div>
                    <p className="font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {formatMoney(pay.amountMinor, settings.currency)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted pt-2 border-t border-border-hairline">
                    <span>Method: {formatStatusLabel(pay.method)}</span>
                    {pay.reference && <span className="font-mono">Ref: {pay.reference}</span>}
                    <span>By: {pay.recordedByName}</span>
                  </div>
                </div>
              ))}
            </div>
          </>
        )
      ) : tab === 'expenses' ? (
        !canWrite ? (
          <EmptyState title="Restricted" description="Payments and expenses are restricted to the Doctor role." />
        ) : filteredExpenses.length === 0 ? (
          <EmptyState
            title="No expenses recorded in this period"
            description="Log clinic rent, utilities, remedies, salaries, or maintenance expenses."
            action={
              <button type="button" onClick={openNewExpenseModal} className={btnPrimary}>
                <Plus className="w-4 h-4" /> Record Expense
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
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Description</th>
                    <th className="px-4 py-3">Method</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline">
                  {filteredExpenses.map((e) => (
                    <tr key={e.id} className="hover:bg-surface-subtle/60">
                      <td className="px-4 py-3 text-muted tabular-nums whitespace-nowrap">
                        {formatReadableDate(e.expenseDate)}
                      </td>
                      <td className="px-4 py-3 font-medium text-ink">{formatStatusLabel(e.category)}</td>
                      <td className="px-4 py-3 text-muted">{e.description}</td>
                      <td className="px-4 py-3 text-xs text-muted">{formatStatusLabel(e.paymentMethod)}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums font-medium text-ink">
                        {formatMoney(e.amountMinor, settings.currency)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditExpenseModal(e)}
                            className="p-1.5 rounded-md text-muted hover:text-ink hover:bg-soft cursor-pointer"
                            title="Edit Expense"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteExpTarget(e)}
                            className="p-1.5 rounded-md text-muted hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer"
                            title="Delete Expense"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden space-y-3">
              {filteredExpenses.map((e) => (
                <div key={e.id} className="bg-surface border border-border-hairline rounded-xl p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-ink">{formatStatusLabel(e.category)}</p>
                      <p className="text-xs text-muted mt-0.5">{e.description}</p>
                    </div>
                    <p className="font-mono text-sm font-bold text-ink tabular-nums">
                      {formatMoney(e.amountMinor, settings.currency)}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-border-hairline text-xs text-muted">
                    <span>
                      {formatReadableDate(e.expenseDate)} &middot; {formatStatusLabel(e.paymentMethod)}
                    </span>
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditExpenseModal(e)}
                        className="p-1.5 rounded-md hover:bg-soft text-muted hover:text-ink cursor-pointer"
                        title="Edit"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteExpTarget(e)}
                        className="p-1.5 rounded-md hover:bg-red-50 text-muted hover:text-red-600 cursor-pointer"
                        title="Delete"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )
      ) : (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-surface border border-border-hairline rounded-xl p-5 sm:p-6">
              <h2 className="text-sm font-semibold text-ink mb-4">Cash Summary ({settings.currency})</h2>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={cashSummaryData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--clinic-border)" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 12, fill: 'var(--clinic-muted)' }} />
                    <YAxis tick={{ fontSize: 12, fill: 'var(--clinic-muted)' }} />
                    <Tooltip />
                    <Bar dataKey="amount" fill="var(--clinic-primary)" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-surface border border-border-hairline rounded-xl p-5 sm:p-6">
              <h2 className="text-sm font-semibold text-ink mb-4">Expenses by Category ({settings.currency})</h2>
              {expenseCategoryData.length === 0 ? (
                <div className="h-64 flex items-center justify-center text-xs text-muted">
                  No expenses recorded for this period.
                </div>
              ) : (
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={expenseCategoryData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--clinic-border)" vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 12, fill: 'var(--clinic-muted)' }} />
                      <YAxis tick={{ fontSize: 12, fill: 'var(--clinic-muted)' }} />
                      <Tooltip />
                      <Bar dataKey="amount" fill="#1E557A" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          <div className="bg-surface border border-border-hairline rounded-xl p-5 sm:p-6">
            <h2 className="text-sm font-semibold text-ink mb-3">Period Reconciliation</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-canvas border border-border-hairline">
                <p className="text-muted">Billed (Non-Void)</p>
                <p className="font-mono font-semibold text-ink text-sm mt-1 tabular-nums">
                  {formatMoney(totalBilledMinor, settings.currency)}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-canvas border border-border-hairline">
                <p className="text-muted">Cash Collected</p>
                <p className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 text-sm mt-1 tabular-nums">
                  {formatMoney(totalRevenueMinor, settings.currency)}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-canvas border border-border-hairline">
                <p className="text-muted">Expenses</p>
                <p className="font-mono font-semibold text-ink text-sm mt-1 tabular-nums">
                  {formatMoney(totalExpensesMinor, settings.currency)}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-canvas border border-border-hairline">
                <p className="text-muted">Net Cash Balance</p>
                <p className="font-mono font-semibold text-deep text-sm mt-1 tabular-nums">
                  {formatMoney(netBalanceMinor, settings.currency)}
                </p>
              </div>
              <div className="p-3 rounded-lg bg-canvas border border-border-hairline">
                <p className="text-muted">Pending Dues</p>
                <p className="font-mono font-semibold text-amber-700 dark:text-amber-400 text-sm mt-1 tabular-nums">
                  {formatMoney(pendingDuesMinor, settings.currency)}
                </p>
              </div>
            </div>
          </div>

          <div className="bg-surface border border-border-hairline rounded-xl p-5 sm:p-6 text-xs text-muted space-y-1.5">
            <p className="font-semibold text-ink text-sm mb-2">Accounting Basis Notes</p>
            <p>&middot; <strong>Cash Collected (Total Revenue)</strong> sums payments recorded during the selected period.</p>
            <p>&middot; <strong>Net Cash Balance</strong> equals Cash Collected minus recorded Expenses for the same period.</p>
            <p>&middot; <strong>Pending Dues</strong> equals Invoice Total minus Recorded Payments for non-void invoices.</p>
            <p>&middot; <strong>Expenses by Category</strong> breaks down only recorded expenses to avoid double-counting against totals.</p>
          </div>
        </div>
      )}

      {/* New Invoice Modal */}
      <Modal open={invOpen} onClose={() => setInvOpen(false)} title="Create New Invoice" maxWidth="max-w-2xl">
        <form onSubmit={handleCreateInvoice} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label="Patient" required>
              <select required value={invPatientId} onChange={(e) => setInvPatientId(e.target.value)} className={inputClass}>
                <option value="">Choose patient...</option>
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.patientCode} — {p.fullName}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Invoice Date" required>
              <input type="date" required value={invDate} onChange={(e) => setInvDate(e.target.value)} className={inputClass} />
            </FormField>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">Line Items</span>
              <button
                type="button"
                onClick={() => setLineItems((prev) => [...prev, { description: '', qty: '1', unitPrice: '0' }])}
                className="text-xs text-primary font-medium hover:underline cursor-pointer"
              >
                + Add Item
              </button>
            </div>
            {lineItems.map((li, i) => (
              <div key={i} className="grid grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  placeholder="Description"
                  value={li.description}
                  onChange={(e) =>
                    setLineItems((prev) => prev.map((x, idx) => (idx === i ? { ...x, description: e.target.value } : x)))
                  }
                  className={inputClass + ' col-span-6'}
                />
                <input
                  type="number"
                  min={1}
                  value={li.qty}
                  onChange={(e) =>
                    setLineItems((prev) => prev.map((x, idx) => (idx === i ? { ...x, qty: e.target.value } : x)))
                  }
                  className={inputClass + ' col-span-2 font-mono tabular-nums'}
                />
                <input
                  type="text"
                  inputMode="decimal"
                  value={li.unitPrice}
                  onChange={(e) =>
                    setLineItems((prev) => prev.map((x, idx) => (idx === i ? { ...x, unitPrice: e.target.value } : x)))
                  }
                  className={inputClass + ' col-span-3 font-mono tabular-nums'}
                />
                <div className="col-span-1 flex justify-end">
                  {lineItems.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setLineItems((prev) => prev.filter((_, idx) => idx !== i))}
                      className="text-muted hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="grid sm:grid-cols-3 gap-4 pt-2">
            <FormField label={`Discount (${settings.currency})`}>
              <input
                type="text"
                inputMode="decimal"
                value={discountInput}
                onChange={(e) => setDiscountInput(e.target.value)}
                className={inputClass + ' font-mono tabular-nums'}
              />
            </FormField>
            <FormField label={`Tax (${settings.currency})`}>
              <input
                type="text"
                inputMode="decimal"
                value={taxInput}
                onChange={(e) => setTaxInput(e.target.value)}
                className={inputClass + ' font-mono tabular-nums'}
              />
            </FormField>
            <div className="flex flex-col justify-end">
              <span className="text-xs text-muted">Calculated Total</span>
              <span className="font-mono font-bold text-deep text-lg tabular-nums py-1">
                {formatMoney(draftTotal, settings.currency)}
              </span>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label={`Initial Paid (${settings.currency})`}>
              <input
                type="text"
                inputMode="decimal"
                value={paidInput}
                onChange={(e) => setPaidInput(e.target.value)}
                className={inputClass + ' font-mono tabular-nums'}
              />
            </FormField>
            <FormField label="Payment Method">
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)} className={inputClass}>
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="card">Card</option>
                <option value="easypaisa">Easypaisa</option>
                <option value="jazzcash">JazzCash</option>
              </select>
            </FormField>
          </div>

          <FormField label="Notes (Optional)">
            <input type="text" maxLength={400} value={invNotes} onChange={(e) => setInvNotes(e.target.value)} className={inputClass} />
          </FormField>

          <div className="flex justify-end gap-3 pt-3 border-t border-border-hairline">
            <button type="button" onClick={() => setInvOpen(false)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimary}>
              {saving ? 'Creating...' : 'Create Invoice'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title={`Record Payment · ${payTarget?.invoiceNumber || ''}`}
        subtitle={`Remaining due: ${formatMoney(payTarget?.dueMinor || 0, settings.currency)}`}
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label={`Amount (${settings.currency})`} required>
              <input
                type="text"
                inputMode="decimal"
                required
                value={payAmtInput}
                onChange={(e) => setPayAmtInput(e.target.value)}
                className={inputClass + ' font-mono tabular-nums'}
              />
            </FormField>
            <FormField label="Method">
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)} className={inputClass}>
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="card">Card</option>
                <option value="easypaisa">Easypaisa</option>
                <option value="jazzcash">JazzCash</option>
              </select>
            </FormField>
          </div>
          <FormField label="Reference (Optional)">
            <input
              type="text"
              maxLength={100}
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="Receipt # or bank transaction ID"
              className={inputClass}
            />
          </FormField>
          <div className="flex justify-end gap-3 pt-3 border-t border-border-hairline">
            <button type="button" onClick={() => setPayTarget(null)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimary}>
              {saving ? 'Saving...' : 'Record Payment'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Void Invoice Modal */}
      <Modal
        open={Boolean(voidTarget)}
        onClose={() => setVoidTarget(null)}
        title={`Void Invoice · ${voidTarget?.invoiceNumber || ''}`}
        subtitle="Voiding marks this invoice inactive and excludes it from pending dues. Previously recorded payments remain in the ledger for auditability."
      >
        <form onSubmit={handleVoidInvoice} className="space-y-4">
          <FormField label="Reason for Voiding" required>
            <input
              type="text"
              required
              maxLength={200}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="e.g. Duplicate invoice or entered in error"
              className={inputClass}
            />
          </FormField>
          <div className="flex justify-end gap-3 pt-3 border-t border-border-hairline">
            <button type="button" onClick={() => setVoidTarget(null)} className={btnSecondary}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnDanger}>
              {saving ? 'Voiding...' : 'Confirm Void'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Create / Edit Expense Modal */}
      <Modal
        open={expOpen}
        onClose={() => {
          setExpOpen(false);
          setEditingExpense(null);
        }}
        title={editingExpense ? 'Edit Clinic Expense' : 'Record Clinic Expense'}
      >
        <form onSubmit={handleSaveExpense} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label="Category">
              <select value={expCat} onChange={(e) => setExpCat(e.target.value as ExpenseCategory)} className={inputClass}>
                <option value="remedies">Remedies / Pharmacy</option>
                <option value="rent">Rent</option>
                <option value="utilities">Utilities</option>
                <option value="salaries">Salaries</option>
                <option value="maintenance">Maintenance</option>
                <option value="other">Other</option>
              </select>
            </FormField>
            <FormField label="Date" required>
              <input type="date" required value={expDate} onChange={(e) => setExpDate(e.target.value)} className={inputClass} />
            </FormField>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label={`Amount (${settings.currency})`} required>
              <input
                type="text"
                inputMode="decimal"
                required
                value={expAmt}
                onChange={(e) => setExpAmt(e.target.value)}
                className={inputClass + ' font-mono tabular-nums'}
              />
            </FormField>
            <FormField label="Payment Method">
              <select value={expMethod} onChange={(e) => setExpMethod(e.target.value as PaymentMethod)} className={inputClass}>
                <option value="cash">Cash</option>
                <option value="bank_transfer">Bank Transfer</option>
                <option value="card">Card</option>
                <option value="easypaisa">Easypaisa</option>
                <option value="jazzcash">JazzCash</option>
              </select>
            </FormField>
          </div>
          <FormField label="Description" required>
            <input type="text" required maxLength={400} value={expDesc} onChange={(e) => setExpDesc(e.target.value)} className={inputClass} />
          </FormField>
          <div className="flex justify-end gap-3 pt-3 border-t border-border-hairline">
            <button
              type="button"
              onClick={() => {
                setExpOpen(false);
                setEditingExpense(null);
              }}
              className={btnSecondary}
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className={btnPrimary}>
              {saving ? 'Saving...' : editingExpense ? 'Update Expense' : 'Save Expense'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Expense Confirm Modal */}
      <Modal
        open={Boolean(deleteExpTarget)}
        onClose={() => setDeleteExpTarget(null)}
        title="Delete Expense Record"
        subtitle="This action removes the expense permanently and records an audit trail entry."
      >
        {deleteExpTarget && (
          <div className="space-y-4 text-sm">
            <p className="text-muted">
              Delete <strong className="text-ink">{formatStatusLabel(deleteExpTarget.category)}</strong> —{' '}
              {deleteExpTarget.description} (
              <span className="font-mono">{formatMoney(deleteExpTarget.amountMinor, settings.currency)}</span>)?
            </p>
            <div className="flex justify-end gap-3 pt-3 border-t border-border-hairline">
              <button type="button" onClick={() => setDeleteExpTarget(null)} className={btnSecondary}>
                Cancel
              </button>
              <button type="button" disabled={saving} onClick={handleConfirmDeleteExpense} className={btnDanger}>
                {saving ? 'Deleting...' : 'Delete Expense'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Print Receipt Modal */}
      <Modal open={Boolean(printInvoice)} onClose={() => setPrintInvoice(null)} title="Invoice Receipt" maxWidth="max-w-xl">
        {printInvoice && (
          <div className="print-area bg-white text-slate-900 p-6 border border-slate-200 rounded-lg space-y-4 text-sm">
            <div className="flex justify-between border-b border-slate-200 pb-3">
              <div>
                <h2 className="font-bold text-lg text-[#1E557A]">{publicClinic.clinicName}</h2>
                <p className="text-xs text-slate-500">{publicClinic.address}</p>
              </div>
              <div className="text-right text-xs">
                <p className="font-mono font-semibold text-slate-900">{printInvoice.invoiceNumber}</p>
                <p>{formatReadableDate(printInvoice.invoiceDate)}</p>
                {printInvoice.status === 'void' && (
                  <p className="font-bold text-red-600 mt-1">VOID</p>
                )}
              </div>
            </div>
            <div className="text-xs">
              <p>
                Patient: <span className="font-semibold">{printInvoice.patientName}</span> ({printInvoice.patientCode})
              </p>
            </div>
            <table className="w-full text-xs border border-slate-200">
              <thead className="bg-[#E5F3FC] text-[#1E557A]">
                <tr>
                  <th className="p-2 text-left">Item</th>
                  <th className="p-2 text-right">Qty</th>
                  <th className="p-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {printInvoice.lineItems.map((li, idx) => (
                  <tr key={idx}>
                    <td className="p-2">{li.description}</td>
                    <td className="p-2 text-right tabular-nums">{li.quantity}</td>
                    <td className="p-2 text-right font-mono tabular-nums">{formatMoney(li.lineTotalMinor, settings.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="text-right text-xs space-y-1 font-mono tabular-nums">
              <p>Subtotal: {formatMoney(printInvoice.subtotalMinor, settings.currency)}</p>
              {printInvoice.discountMinor > 0 && <p>Discount: -{formatMoney(printInvoice.discountMinor, settings.currency)}</p>}
              {printInvoice.taxMinor > 0 && <p>Tax: +{formatMoney(printInvoice.taxMinor, settings.currency)}</p>}
              <p className="font-bold text-sm text-[#1E557A]">Total: {formatMoney(printInvoice.totalMinor, settings.currency)}</p>
              <p>Paid: {formatMoney(printInvoice.paidMinor, settings.currency)}</p>
              <p>Due: {formatMoney(printInvoice.dueMinor, settings.currency)}</p>
            </div>
          </div>
        )}
        <div className="flex justify-end gap-3 mt-4 no-print">
          <button type="button" onClick={() => setPrintInvoice(null)} className={btnSecondary}>
            Close
          </button>
          <button type="button" onClick={() => window.print()} className={btnPrimary}>
            <Printer className="w-4 h-4" /> Print Receipt
          </button>
        </div>
      </Modal>
    </div>
  );
}
