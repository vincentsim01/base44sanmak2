import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { db } from "@/api/neonClient";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { format } from "date-fns";
import { getMarketplace } from "@/lib/marketplaces";

const selectClass = "w-full h-10 rounded-md border bg-background px-3 text-sm";
const unlinked = "__unlinked__";

export default function MovementEditForm({ movement, onClose, onSave, isSaving }) {
  const [initialForm] = useState({
    product_id: movement.product_id || "",
    type: movement.type,
    quantity: movement.type === "adjustment"
      ? String(movement.quantity)
      : String(movement.quantity).replace(/^[+-]/, ""),
    purpose: movement.purpose || "",
    supplier_id: movement.supplier_id || (movement.supplier_name ? unlinked : ""),
    customer_id: movement.customer_id || (movement.customer_name ? unlinked : ""),
    destination: movement.destination || "",
    reference: movement.reference || "",
    notes: movement.notes || "",
    unit_price: movement.unit_price ?? "",
    sale_price: movement.sale_price ?? "",
    purchase_price: movement.purchase_price ?? "",
    admin_fee_percent: movement.admin_fee_percent ?? "",
  });
  const [form, setForm] = useState(initialForm);
  const [saveError, setSaveError] = useState("");

  const productsQuery = useQuery({ queryKey: ["products"], queryFn: () => db.entities.Product.list() });
  const suppliersQuery = useQuery({ queryKey: ["suppliers"], queryFn: () => db.entities.Supplier.list() });
  const customersQuery = useQuery({ queryKey: ["customers"], queryFn: () => db.entities.Customer.list() });
  const capabilitiesQuery = useQuery({
    queryKey: ["stock-movement-edit-capabilities"],
    queryFn: () => db.entities.StockMovement.get("edit-capabilities"),
    retry: false,
  });
  const canEdit = capabilitiesQuery.data?.atomicStockMovementEdit === true;
  const products = productsQuery.data || [];
  const suppliers = suppliersQuery.data || [];
  const customers = customersQuery.data || [];

  const change = (field, value) => setForm(previous => ({ ...previous, [field]: value }));
  const changeType = (type) => {
    setForm(previous => {
      let quantity = previous.quantity;
      if (type === "adjustment" && previous.type === "outbound" && !quantity.startsWith("-")) {
        quantity = `-${quantity}`;
      } else if (type !== "adjustment") {
        quantity = quantity.replace(/^[+-]/, "");
      }
      return { ...previous, type, quantity };
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!form.product_id) {
      setSaveError("Select a product.");
      return;
    }
    const quantity = Number(form.quantity);
    if (!Number.isFinite(quantity) || quantity === 0 || (form.type !== "adjustment" && quantity < 0)) {
      setSaveError("Enter a valid non-zero quantity. Stock In and Stock Out quantities must be positive.");
      return;
    }

    const data = Object.fromEntries(
      Object.entries(form).filter(([field, value]) => value !== initialForm[field])
    );
    for (const [field, records] of [["supplier", suppliers], ["customer", customers]]) {
      const key = `${field}_id`;
      const original = movement[key] || (movement[`${field}_name`] ? unlinked : "");
      if (form[key] !== original) {
        const selected = records.find(record => record.id === form[key]);
        data[key] = selected?.id || null;
        data[`${field}_name`] = selected?.name || null;
      }
    }
    setSaveError("");
    if (Object.keys(data).length === 0) {
      setSaveError("No changes to save.");
      return;
    }
    try {
      await onSave(data);
    } catch (error) {
      setSaveError(error.message === "No valid fields provided"
        ? "No valid fields provided. The backend may be outdated; update and redeploy it before editing movements."
        : error.message || "Failed to update movement.");
    }
  };

  const date = new Date(movement.created_date);
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !isSaving) onClose(); }}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit Stock Movement</DialogTitle>
          <DialogDescription>Changes to product, type or quantity update inventory when saved.</DialogDescription>
        </DialogHeader>
        {capabilitiesQuery.isLoading && <p className="text-sm text-slate-500">Checking movement editing support...</p>}
        {!capabilitiesQuery.isLoading && !canEdit && (
          <div role="alert" className="text-sm text-red-600">
            <p>Movement editing requires the latest backend. Update or redeploy the backend, then retry.</p>
            {capabilitiesQuery.isError && <p>{capabilitiesQuery.error.message}</p>}
            <Button type="button" variant="outline" size="sm" onClick={() => capabilitiesQuery.refetch()}>Retry</Button>
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="edit-movement-product">Product Name *</Label>
              <select id="edit-movement-product" className={selectClass} value={form.product_id} onChange={event => change("product_id", event.target.value)} disabled={productsQuery.isLoading || productsQuery.isError} required>
                <option value="">Select a product</option>
                {form.product_id && !products.some(product => product.id === form.product_id) && <option value={form.product_id}>{movement.product_name || "Unavailable product"}</option>}
                {products.map(product => <option key={product.id} value={product.id}>{product.name} ({product.sku})</option>)}
              </select>
              {productsQuery.isError && <p role="alert" className="text-sm text-red-600">Could not load products: {productsQuery.error.message} <Button type="button" variant="outline" size="sm" onClick={() => productsQuery.refetch()}>Retry</Button></p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-movement-type">Movement</Label>
              <select id="edit-movement-type" className={selectClass} value={form.type} onChange={event => changeType(event.target.value)}>
                <option value="inbound">Stock In</option>
                <option value="outbound">Stock Out</option>
                <option value="adjustment">Adjustment</option>
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-movement-quantity">Quantity *</Label>
              <Input id="edit-movement-quantity" type="number" step="any" min={form.type === "adjustment" ? undefined : "0"} value={form.quantity} onChange={event => change("quantity", event.target.value)} required />
              {form.type === "adjustment" && <p className="text-xs text-slate-500">Positive adds stock; negative removes stock.</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-movement-purpose">Purpose</Label>
              <select id="edit-movement-purpose" className={selectClass} value={form.purpose} onChange={event => change("purpose", event.target.value)}>
                <option value="">None</option>
                <option value="sale">Sale</option>
                <option value="discard">Discard</option>
                <option value="return">Return</option>
                <option value="transfer">Transfer</option>
                <option value="other">Other</option>
              </select>
            </div>
            {[
              { field: "supplier", label: "Supplier / Vendor", records: suppliers, query: suppliersQuery },
              { field: "customer", label: "Customer", records: customers, query: customersQuery },
            ].map(({ field, label, records, query }) => {
              const key = `${field}_id`;
              const selectedMissing = form[key] && !records.some(record => record.id === form[key]);
              return (
                <div className="space-y-2" key={field}>
                  <Label htmlFor={`edit-movement-${field}`}>{label}</Label>
                  <select id={`edit-movement-${field}`} className={selectClass} value={form[key]} onChange={event => change(key, event.target.value)} disabled={query.isLoading || query.isError}>
                    <option value="">None</option>
                    {selectedMissing && <option value={form[key]}>{movement[`${field}_name`] || "Unavailable"}</option>}
                    {records.map(record => <option key={record.id} value={record.id}>{record.name}{record.status === "inactive" ? " (inactive)" : ""}</option>)}
                  </select>
                  {query.isError && <p role="alert" className="text-sm text-red-600">Could not load {label.toLowerCase()}: {query.error.message} <Button type="button" variant="outline" size="sm" onClick={() => query.refetch()}>Retry</Button></p>}
                </div>
              );
            })}
            <div className="space-y-2">
              <Label htmlFor="edit-movement-destination">Destination</Label>
              <Input id="edit-movement-destination" value={form.destination} onChange={event => change("destination", event.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-movement-reference">Reference</Label>
              <Input id="edit-movement-reference" value={form.reference} onChange={event => change("reference", event.target.value)} />
            </div>
            {[
              ["unit_price", "Unit Price"],
              ["purchase_price", "Purchase Price"],
              ["sale_price", "Sale Price"],
            ].map(([field, label]) => (
              <div className="space-y-2" key={field}>
                <Label htmlFor={`edit-movement-${field}`}>{label}</Label>
                <Input id={`edit-movement-${field}`} type="number" min="0" step="any" value={form[field]} onChange={event => change(field, event.target.value)} />
              </div>
            ))}
            {getMarketplace(customers.find(record => record.id === form.customer_id)?.name || movement.customer_name) && form.type === "outbound" && (
              <div className="space-y-2">
                <Label htmlFor="edit-movement-admin-fee">Marketplace admin fee (%)</Label>
                <Input id="edit-movement-admin-fee" type="number" min="0" max="99.99" step="any" value={form.admin_fee_percent} onChange={event => change("admin_fee_percent", event.target.value)} />
              </div>
            )}
            <div className="space-y-2">
              <Label>Recorded Date</Label>
              <p className="text-sm">{movement.created_date && !Number.isNaN(date.getTime()) ? format(date, "dd MMM yyyy, HH:mm") : "-"}</p>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="edit-movement-notes">Notes</Label>
            <Textarea id="edit-movement-notes" value={form.notes} onChange={event => change("notes", event.target.value)} />
          </div>
          {saveError && <p role="alert" className="text-sm text-red-600">{saveError}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={isSaving}>Cancel</Button>
            <Button type="submit" disabled={isSaving || !canEdit}>{isSaving ? "Saving..." : "Save Changes"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
