import React, { useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { ArrowDownUp, Edit2, Plus, Search } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  createRemedy,
  listRemedies,
  listStockMovements,
  recordStockMovement,
  updateRemedy,
} from '../lib/clinicApi';
import { Remedy, RemedyForm, StockMovement, StockMovementType } from '../types/clinic';
import { formatStatusLabel, formatTimestamp } from '../lib/utils';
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

export default function PharmacyPage() {
  const { profile, settings, canAccess } = useAuth();
  const { notify } = useToast();
  const { refreshTick } = useOutletContext<{ refreshTick: number }>() || { refreshTick: 0 };

  const canManage = canAccess(['doctor', 'staff']);

  const [tab, setTab] = useState<'catalogue' | 'low' | 'movements'>('catalogue');
  const [search, setSearch] = useState('');
  const [remedies, setRemedies] = useState<Remedy[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [loading, setLoading] = useState(true);

  // Add / Edit remedy modal
  const [remedyModalOpen, setRemedyModalOpen] = useState(false);
  const [editingRemedy, setEditingRemedy] = useState<Remedy | null>(null);
  const [name, setName] = useState('');
  const [potency, setPotency] = useState('30C');
  const [form, setForm] = useState<RemedyForm>('globules');
  const [unit, setUnit] = useState('vials');
  const [quantity, setQuantity] = useState('10');
  const [threshold, setThreshold] = useState(String(settings.defaultLowStockThreshold));
  const [notes, setNotes] = useState('');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);

  // Stock movement modal
  const [movingRemedy, setMovingRemedy] = useState<Remedy | null>(null);
  const [moveType, setMoveType] = useState<StockMovementType>('in');
  const [moveQty, setMoveQty] = useState('5');
  const [moveReason, setMoveReason] = useState('');

  useEffect(() => {
    if (!editingRemedy) {
      setThreshold(String(settings.defaultLowStockThreshold));
    }
  }, [settings.defaultLowStockThreshold, editingRemedy]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [rList, mList] = await Promise.all([listRemedies(), listStockMovements()]);
      setRemedies(rList);
      setMovements(mList);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to load pharmacy data.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshTick]);

  const openAddRemedy = () => {
    setEditingRemedy(null);
    setName('');
    setPotency('30C');
    setForm('globules');
    setUnit('vials');
    setQuantity('10');
    setThreshold(String(settings.defaultLowStockThreshold));
    setNotes('');
    setActive(true);
    setRemedyModalOpen(true);
  };

  const openEditRemedy = (r: Remedy) => {
    setEditingRemedy(r);
    setName(r.name);
    setPotency(r.potency);
    setForm(r.form);
    setUnit(r.unit);
    setQuantity(String(r.quantity));
    setThreshold(String(r.lowStockThreshold));
    setNotes(r.notes);
    setActive(r.active);
    setRemedyModalOpen(true);
  };

  const handleSaveRemedy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      if (editingRemedy) {
        await updateRemedy(
          editingRemedy.id,
          {
            name: name.trim(),
            potency: potency.trim(),
            form,
            unit: unit.trim() || 'vials',
            lowStockThreshold: Number(threshold) || 0,
            active,
            notes: notes.trim(),
          },
          profile.uid,
          profile.displayName
        );
        notify('Remedy updated.', 'success');
      } else {
        await createRemedy(
          {
            name: name.trim(),
            potency: potency.trim(),
            form,
            unit: unit.trim() || 'vials',
            quantity: Number(quantity) || 0,
            lowStockThreshold: Number(threshold) || 0,
            active: true,
            notes: notes.trim(),
          },
          profile.uid,
          profile.displayName
        );
        notify('Remedy added to catalogue.', 'success');
      }
      setRemedyModalOpen(false);
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save remedy.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleMoveStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !movingRemedy) return;
    if (!moveReason.trim()) {
      notify('Enter a reason for the stock movement audit log.', 'error');
      return;
    }
    setSaving(true);
    try {
      await recordStockMovement(
        movingRemedy,
        moveType,
        Number(moveQty) || 0,
        moveReason.trim(),
        profile.uid,
        profile.displayName
      );
      setMovingRemedy(null);
      setMoveReason('');
      notify('Stock balance updated and logged.', 'success');
      await loadData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Stock movement rejected.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const lowCount = remedies.filter((r) => r.active && r.quantity <= r.lowStockThreshold).length;

  const filteredRemedies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return remedies.filter((r) => {
      if (tab === 'low' && !(r.active && r.quantity <= r.lowStockThreshold)) return false;
      if (!q) return true;
      return r.name.toLowerCase().includes(q) || r.potency.toLowerCase().includes(q);
    });
  }, [remedies, search, tab]);

  return (
    <div>
      <PageHeader
        title="Pharmacy & Stock"
        description="Homoeopathic remedy catalogue, potency balances, low-stock alerts, and audited stock movements"
        actions={
          canManage && (
            <button type="button" onClick={openAddRemedy} className={btnPrimary}>
              <Plus className="w-4 h-4" />
              Add Remedy
            </button>
          )
        }
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
        <div className="inline-flex items-center gap-1 p-1 bg-surface border border-border-hairline rounded-lg self-start flex-wrap">
          <button
            type="button"
            onClick={() => setTab('catalogue')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${tab === 'catalogue' ? 'bg-soft text-deep' : 'text-muted hover:text-ink'}`}
          >
            Catalogue ({remedies.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('low')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${tab === 'low' ? 'bg-soft text-deep' : 'text-muted hover:text-ink'}`}
          >
            Low Stock ({lowCount})
          </button>
          <button
            type="button"
            onClick={() => setTab('movements')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${tab === 'movements' ? 'bg-soft text-deep' : 'text-muted hover:text-ink'}`}
          >
            Movements ({movements.length})
          </button>
        </div>

        {tab !== 'movements' && (
          <div className="relative max-w-xs w-full">
            <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search remedy or potency..."
              className={inputClass + ' pl-9'}
            />
          </div>
        )}
      </div>

      {loading ? (
        <LoadingRows rows={6} />
      ) : tab === 'movements' ? (
        movements.length === 0 ? (
          <EmptyState title="No stock movements yet" description="Every stock-in, stock-out, and adjustment is permanently audited here." />
        ) : (
          <>
            <div className="md:hidden space-y-3">
              {movements.map((m) => (
                <div key={m.id} className="bg-surface border border-border-hairline rounded-xl p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-ink">{m.remedyName} <span className="text-muted text-xs font-mono">{m.potency}</span></p>
                      <p className="text-xs text-muted">{m.reason}</p>
                    </div>
                    <StatusText label={formatStatusLabel(m.type)} tone={m.type === 'in' ? 'green' : m.type === 'out' ? 'amber' : 'blue'} />
                  </div>
                  <div className="flex items-center justify-between text-xs text-muted pt-2 border-t border-border-hairline tabular-nums font-mono">
                    <span>{m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta} ({m.previousQty} &rarr; {m.newQty})</span>
                    <span className="font-sans">{m.actorName}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden md:block bg-surface border border-border-hairline rounded-xl overflow-x-auto">
              <table className="w-full text-sm min-w-[680px]">
                <thead>
                  <tr className="border-b border-border-hairline bg-surface-subtle text-left text-xs font-semibold text-muted">
                    <th className="px-4 py-3">Remedy</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3 text-right">Change</th>
                    <th className="px-4 py-3 text-right">Balance</th>
                    <th className="px-4 py-3">Reason</th>
                    <th className="px-4 py-3">By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline">
                  {movements.map((m) => (
                    <tr key={m.id}>
                      <td className="px-4 py-3 font-medium text-ink">{m.remedyName} <span className="text-muted text-xs">{m.potency}</span></td>
                      <td className="px-4 py-3">
                        <StatusText label={formatStatusLabel(m.type)} tone={m.type === 'in' ? 'green' : m.type === 'out' ? 'amber' : 'blue'} />
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                        {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-ink">{m.previousQty} &rarr; {m.newQty}</td>
                      <td className="px-4 py-3 text-muted text-xs">{m.reason}</td>
                      <td className="px-4 py-3 text-muted text-xs">
                        {m.actorName} &middot; {formatTimestamp(m.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )
      ) : filteredRemedies.length === 0 ? (
        <EmptyState
          title={tab === 'low' ? 'No low-stock alerts' : 'No remedies found'}
          description={tab === 'low' ? 'All active potencies are above their threshold.' : 'Add remedies and potencies to begin tracking stock.'}
          action={canManage && <button type="button" onClick={openAddRemedy} className={btnPrimary}><Plus className="w-4 h-4" /> Add Remedy</button>}
        />
      ) : (
        <>
          <div className="md:hidden space-y-3">
            {filteredRemedies.map((r) => {
              const isOut = r.quantity === 0;
              const isLow = r.quantity <= r.lowStockThreshold;
              return (
                <div key={r.id} className="bg-surface border border-border-hairline rounded-xl p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-ink">{r.name} <span className="font-mono text-xs text-deep">{r.potency}</span></p>
                      <p className="text-xs text-muted">{formatStatusLabel(r.form)} &middot; {r.quantity} {r.unit} on hand (min {r.lowStockThreshold})</p>
                    </div>
                    <StatusText
                      label={!r.active ? 'Inactive' : isOut ? 'Out' : isLow ? 'Low' : 'In Stock'}
                      tone={!r.active ? 'neutral' : isOut ? 'red' : isLow ? 'amber' : 'green'}
                    />
                  </div>
                  {canManage && (
                    <div className="flex items-center gap-2 pt-2 border-t border-border-hairline">
                      <button
                        type="button"
                        onClick={() => { setMovingRemedy(r); setMoveType('in'); setMoveQty('5'); setMoveReason(''); }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-soft text-deep cursor-pointer"
                      >
                        <ArrowDownUp className="w-3.5 h-3.5" /> Adjust Stock
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditRemedy(r)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-border-hairline text-ink cursor-pointer"
                      >
                        <Edit2 className="w-3.5 h-3.5" /> Edit
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="hidden md:block bg-surface border border-border-hairline rounded-xl overflow-x-auto">
            <table className="w-full text-sm min-w-[720px]">
              <thead>
                <tr className="border-b border-border-hairline bg-surface-subtle text-left text-xs font-semibold text-muted">
                  <th className="px-4 py-3">Remedy</th>
                  <th className="px-4 py-3">Potency</th>
                  <th className="px-4 py-3">Form</th>
                  <th className="px-4 py-3 text-right">On Hand</th>
                  <th className="px-4 py-3 text-right">Threshold</th>
                  <th className="px-4 py-3">Status</th>
                  {canManage && <th className="px-4 py-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {filteredRemedies.map((r) => {
                  const isOut = r.quantity === 0;
                  const isLow = r.quantity <= r.lowStockThreshold;
                  return (
                    <tr key={r.id} className="hover:bg-surface-subtle/60">
                      <td className="px-4 py-3">
                        <p className="font-medium text-ink">{r.name}</p>
                        {r.notes && <p className="text-xs text-muted">{r.notes}</p>}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-deep font-semibold">{r.potency}</td>
                      <td className="px-4 py-3 text-muted text-xs">{formatStatusLabel(r.form)}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-ink">
                        {r.quantity} {r.unit}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-muted">
                        {r.lowStockThreshold}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText
                          label={!r.active ? 'Inactive' : isOut ? 'Out of Stock' : isLow ? 'Low Stock' : 'In Stock'}
                          tone={!r.active ? 'neutral' : isOut ? 'red' : isLow ? 'amber' : 'green'}
                        />
                      </td>
                      {canManage && (
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditRemedy(r)}
                              title="Edit remedy"
                              className="p-1.5 rounded-md text-muted hover:text-deep hover:bg-soft cursor-pointer"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setMovingRemedy(r);
                                setMoveType('in');
                                setMoveQty('5');
                                setMoveReason('');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md bg-soft text-deep hover:bg-border-hairline/70 cursor-pointer"
                            >
                              <ArrowDownUp className="w-3.5 h-3.5" />
                              Adjust Stock
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Add / Edit Remedy Modal */}
      <Modal
        open={remedyModalOpen}
        onClose={() => setRemedyModalOpen(false)}
        title={editingRemedy ? `Edit ${editingRemedy.name} ${editingRemedy.potency}` : 'Add Remedy to Catalogue'}
      >
        <form onSubmit={handleSaveRemedy} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label="Remedy Name" required>
              <input type="text" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Arnica Montana" className={inputClass} />
            </FormField>
            <FormField label="Potency" required>
              <input type="text" required maxLength={32} value={potency} onChange={(e) => setPotency(e.target.value)} placeholder="30C, 200C, 1M, Q" className={inputClass} />
            </FormField>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label="Form">
              <select value={form} onChange={(e) => setForm(e.target.value as RemedyForm)} className={inputClass}>
                <option value="globules">Globules</option>
                <option value="dilution">Dilution</option>
                <option value="mother_tincture">Mother Tincture (Q)</option>
                <option value="trituration">Trituration</option>
                <option value="syrup">Syrup</option>
                <option value="drops">Drops</option>
              </select>
            </FormField>
            <FormField label="Unit">
              <input type="text" required maxLength={32} value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="vials, bottles, drams" className={inputClass} />
            </FormField>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            {!editingRemedy && (
              <FormField label="Opening Quantity">
                <input type="number" min={0} required value={quantity} onChange={(e) => setQuantity(e.target.value)} className={inputClass} />
              </FormField>
            )}
            <FormField label="Low-Stock Threshold">
              <input type="number" min={0} required value={threshold} onChange={(e) => setThreshold(e.target.value)} className={inputClass} />
            </FormField>
          </div>
          <FormField label="Notes (Optional)">
            <input type="text" maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
          </FormField>
          {editingRemedy && (
            <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
              <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
              Active in catalogue (uncheck to deactivate without deleting history)
            </label>
          )}
          <div className="flex justify-end gap-3 pt-3 border-t border-border-hairline">
            <button type="button" onClick={() => setRemedyModalOpen(false)} className={btnSecondary}>Cancel</button>
            <button type="submit" disabled={saving} className={btnPrimary}>{saving ? 'Saving...' : editingRemedy ? 'Save Changes' : 'Add Remedy'}</button>
          </div>
        </form>
      </Modal>

      {/* Stock Movement Modal */}
      <Modal
        open={Boolean(movingRemedy)}
        onClose={() => setMovingRemedy(null)}
        title={`Stock Movement · ${movingRemedy?.name || ''} ${movingRemedy?.potency || ''}`}
        subtitle={`Current balance: ${movingRemedy?.quantity ?? 0} ${movingRemedy?.unit ?? ''}. Negative stock is blocked.`}
      >
        <form onSubmit={handleMoveStock} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <FormField label="Movement Type">
              <select value={moveType} onChange={(e) => setMoveType(e.target.value as StockMovementType)} className={inputClass}>
                <option value="in">Stock In (Restock)</option>
                <option value="out">Stock Out (Dispensed)</option>
                <option value="adjustment">Set Exact Count</option>
              </select>
            </FormField>
            <FormField label={moveType === 'adjustment' ? 'New Count' : 'Quantity'}>
              <input type="number" min={0} required value={moveQty} onChange={(e) => setMoveQty(e.target.value)} className={inputClass} />
            </FormField>
          </div>
          <FormField label="Reason (Audit Trail)" required>
            <input type="text" required maxLength={240} value={moveReason} onChange={(e) => setMoveReason(e.target.value)} placeholder="e.g. Supplier delivery, dispensed to OPD, physical count" className={inputClass} />
          </FormField>
          <div className="flex justify-end gap-3 pt-3 border-t border-border-hairline">
            <button type="button" onClick={() => setMovingRemedy(null)} className={btnSecondary}>Cancel</button>
            <button type="submit" disabled={saving} className={btnPrimary}>{saving ? 'Updating...' : 'Record Movement'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
