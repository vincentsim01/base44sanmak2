import { useState } from "react";
import { db } from "@/api/neonClient";
import { formatPrice, useCurrency, formatPriceFromStored } from "@/lib/currency";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Plus, Trash2, Pencil } from "lucide-react";

export default function ProductSupplierPricing({ product }) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(null); // null or record
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ supplier_id: "", unit_price: 0, lead_time_days: "", min_order_qty: 1, notes: "" });
  const [saving, setSaving] = useState(false);

  const currency = useCurrency();
  const { data: records = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ["product_suppliers", product.id],
    queryFn: () => db.entities.ProductSupplier.list({ filter: { product_id: product.id } }),
    enabled: !!product.id
  });

  const { data: suppliers = [] } = useQuery({
    queryKey: ["suppliers"],
    queryFn: () => db.entities.Supplier.list()
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => db.entities.ProductSupplier.delete(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["product_suppliers", product.id] }),
    onError: (error) => alert(error.message || "Failed to delete supplier price.")
  });

  const openAdd = () => {
    setEditing(null);
    setForm({ supplier_id: "", unit_price: 0, lead_time_days: "", min_order_qty: 1, notes: "" });
    setShowForm(true);
  };

  const openEdit = (record) => {
    setEditing(record);
    setForm({
      supplier_id: record.supplier_id,
      unit_price: record.unit_price || 0,
      lead_time_days: record.lead_time_days || "",
      min_order_qty: record.min_order_qty || 1,
      notes: record.notes || ""
    });
    setShowForm(true);
  };

  const handleSave = async () => {
    if (!form.supplier_id) return;
    setSaving(true);
    const supplier = suppliers.find(s => s.id === form.supplier_id);
    const data = {
      product_id: product.id,
      product_name: product.name,
      supplier_id: form.supplier_id,
      supplier_name: supplier?.name || "",
      unit_price: parseFloat(form.unit_price) || 0,
      lead_time_days: form.lead_time_days !== "" ? parseInt(form.lead_time_days) : undefined,
      min_order_qty: parseInt(form.min_order_qty) || 1,
      notes: form.notes
    };
    try {
      if (editing) {
        await db.entities.ProductSupplier.update(editing.id, data);
      } else {
        await db.entities.ProductSupplier.create(data);
      }
      await queryClient.invalidateQueries({ queryKey: ["product_suppliers", product.id] });
      setShowForm(false);
    } catch (error) {
      alert(error.message || "Failed to save supplier price.");
    } finally {
      setSaving(false);
    }
  };

  if (isLoading) return <div className="text-sm text-slate-400 py-2">Loading supplier prices...</div>;

  if (isError) return (
    <div role="alert" className="text-sm text-red-600 py-2">
      <p>Could not load supplier prices: {error.message}</p>
      <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => refetch()}>Retry</Button>
    </div>
  );

  return (
    <div className="mt-6 border-t pt-5">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-slate-700">Supplier Pricing</h3>
        <Button type="button" size="sm" variant="outline" onClick={openAdd}>
          <Plus className="w-3.5 h-3.5 mr-1" /> Add Supplier
        </Button>
      </div>

      {records.length === 0 && !showForm && (
        <p className="text-sm text-slate-400">No supplier prices yet.</p>
      )}

      {records.length > 0 && (
        <div className="space-y-2 mb-3">
          {records.map(r => (
            <div key={r.id} className="flex items-center justify-between bg-slate-50 rounded-lg px-3 py-2 text-sm">
              <div>
                <span className="font-medium text-slate-800">{r.supplier_name}</span>
                <span className="text-slate-500 ml-3">{formatPriceFromStored(r.unit_price || 0, currency.code)} / unit</span>
                {r.lead_time_days && <span className="text-slate-400 ml-2">· {r.lead_time_days}d lead</span>}
                {r.min_order_qty && <span className="text-slate-400 ml-2">· MOQ {r.min_order_qty}</span>}
              </div>
              <div className="flex gap-1">
                <Button type="button" size="icon" variant="ghost" className="h-7 w-7" onClick={() => openEdit(r)}>
                  <Pencil className="w-3.5 h-3.5" />
                </Button>
                <Button type="button" size="icon" variant="ghost" className="h-7 w-7 text-red-500" onClick={() => deleteMutation.mutate(r.id)}>
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <div className="bg-slate-50 rounded-lg p-4 space-y-3 border border-slate-200">
          <div>
            <Label className="text-xs">Supplier *</Label>
            <Select value={form.supplier_id} onValueChange={(v) => setForm({ ...form, supplier_id: v })}>
              <SelectTrigger className="h-8 text-sm">
                <SelectValue placeholder="Select supplier..." />
              </SelectTrigger>
              <SelectContent>
                {suppliers
                  .filter(s =>
                    s.status === "active" &&
                    (!records.some(r => r.supplier_id === s.id) ||
                      s.id === editing?.supplier_id)
                  )
                  .map(s => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <Label className="text-xs">Unit Price ({currency.symbol})</Label>
              <Input className="h-8 text-sm" type="number" step="0.01" value={form.unit_price}
                onChange={(e) => setForm({ ...form, unit_price: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">Lead Time (days)</Label>
              <Input className="h-8 text-sm" type="number" value={form.lead_time_days} placeholder="—"
                onChange={(e) => setForm({ ...form, lead_time_days: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">Min Order Qty</Label>
              <Input className="h-8 text-sm" type="number" value={form.min_order_qty}
                onChange={(e) => setForm({ ...form, min_order_qty: e.target.value })} />
            </div>
          </div>
          <div>
            <Label className="text-xs">Notes</Label>
            <Input className="h-8 text-sm" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </div>
          <div className="flex gap-2 justify-end">
            <Button type="button" size="sm" variant="outline" onClick={() => setShowForm(false)}>Cancel</Button>
            <Button type="button" size="sm" onClick={handleSave} disabled={saving || !form.supplier_id}>
              {saving && <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />}
              {editing ? "Update" : "Add"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}