import { useState, useEffect } from "react";
import { db } from "@/api/neonClient";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { formatPrice, useCurrency, convertFromStored, formatPriceFromStored } from "@/lib/currency";
import InvoiceDocument from "../documents/InvoiceDocument";
import GoodsReceiptDocument from "../documents/GoodsReceiptDocument";

export default function StockMovementForm({ open, onOpenChange, product, type, onSave }) {
  const [quantity, setQuantity] = useState(1);
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [saving, setSaving] = useState(false);
  const [unitPrice, setUnitPrice] = useState(0);
  const [purpose, setPurpose] = useState("sale");
  const [destination, setDestination] = useState("");
  const [salePrice, setSalePrice] = useState(0);
  const [purchasePrice, setPurchasePrice] = useState(0);
  const [vendorId, setVendorId] = useState("");
  const [docData, setDocData] = useState(null);

  const isInbound = type === "inbound";
  const currency = useCurrency();

  const { data: suppliers = [], isLoading: suppliersLoading, isError: suppliersError, error: supplierError, refetch: refetchSuppliers } = useQuery({
    queryKey: ["suppliers"],
    queryFn: () => db.entities.Supplier.list(),
    enabled: open
  });

  const { data: productSuppliers = [], isLoading: pricesLoading, isError: pricesError, error: priceError, refetch: refetchPrices } = useQuery({
    queryKey: ["product_suppliers", product?.id],
    queryFn: () => db.entities.ProductSupplier.list({ filter: { product_id: product.id } }),
    enabled: open && !!product?.id
  });

  const { data: customers = [], isLoading: customersLoading, isError: customersError, error: customerError, refetch: refetchCustomers } = useQuery({
    queryKey: ["customers"],
    queryFn: () => db.entities.Customer.list(),
    enabled: open && !isInbound
  });
  const activeCustomers = customers.filter(c => c.status === "active");
  const activeVendors = suppliers.filter(s => s.type === "vendor" && s.status === "active");

  useEffect(() => {
    if (open) {
      setQuantity(1);
      setReference("");
      setNotes("");
      setSupplierId("");
      setCustomerId("");
      setUnitPrice(0);
      setPurpose("sale");
      setDestination("");
      setSalePrice(convertFromStored(product?.unit_price || 0, "IDR"));
      setPurchasePrice(convertFromStored(product?.unit_price || 0, "IDR"));
      setVendorId("");
    }
  }, [open, product]);

  const handleVendorChange = (id) => {
    setVendorId(id);
    const ps = productSuppliers.find(ps => ps.supplier_id === id);
    setPurchasePrice(convertFromStored(ps?.unit_price ?? product?.unit_price ?? 0, "IDR"));
  };

  const handleSupplierChange = (id) => {
    setSupplierId(id);
    const ps = productSuppliers.find(ps => ps.supplier_id === id);
    if (ps?.unit_price) {
      setUnitPrice(ps.unit_price);
    }
  };


const handleSubmit = async (e) => {
  e.preventDefault();

  if (!product?.id) {
    alert("Product not found");
    return;
  }

  if (quantity <= 0) {
    alert("Quantity must be greater than zero");
    return;
  }

  if (!isInbound && quantity > product.quantity) {
    alert("Insufficient stock");
    return;
  }

  setSaving(true);

  try {
    const selectedSupplier = suppliers.find(
      s => s.id === supplierId
    );

    const selectedCustomer = customers.find(
      c => c.id === customerId
    );

    const selectedVendor = suppliers.find(
      s => s.id === vendorId
    );

    const profit =
      !isInbound && purpose === "sale"
        ? (salePrice - purchasePrice) * quantity
        : undefined;

    await onSave({
      product_id: product.id,
      product_name: product.name,
      type,
      quantity: isInbound ? quantity : -quantity,
      reference,
      notes,

      ...(isInbound && supplierId
        ? {
            supplier_id: supplierId,
            supplier_name: selectedSupplier?.name,
            unit_price: unitPrice || undefined,
          }
        : {}),

      ...(!isInbound && purpose === "sale" && vendorId
        ? {
            supplier_id: vendorId,
            supplier_name: selectedVendor?.name,
          }
        : {}),

      ...(!isInbound && customerId
        ? {
            customer_id: customerId,
            customer_name: selectedCustomer?.name,
          }
        : {}),

      ...(!isInbound
        ? {
            purpose,
            destination,
            ...(purpose === "sale"
              ? {
                  sale_price: salePrice,
                  purchase_price: purchasePrice,
                  profit,
                }
              : {}),
          }
        : {}),
    });

    setDocData({
      product,
      quantity,
      reference,
      notes,
      date: new Date(),
      supplier: selectedSupplier,
      customer: selectedCustomer,
    });

    onOpenChange(false);

  } catch (error) {
    console.error("Stock movement failed:", error);

    alert(
      error.message || "Failed to save stock movement"
    );

  } finally {
    setSaving(false);
  }
};


  if (docData) {
    return isInbound ? (
      <GoodsReceiptDocument data={docData} onClose={() => setDocData(null)} />
    ) : (
      <InvoiceDocument data={docData} onClose={() => setDocData(null)} />
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {isInbound ? (
              <><ArrowDownLeft className="w-5 h-5 text-emerald-600" />Stock In</>
            ) : (
              <><ArrowUpRight className="w-5 h-5 text-blue-600" />Stock Out</>
            )}
          </DialogTitle>
          <DialogDescription>
            {product?.name} (Current: {product?.quantity})
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 mt-4">
          <div>
            <Label>Quantity *</Label>
            <Input
              type="number"
              min="1"
              max={!isInbound ? product?.quantity : undefined}
              value={quantity}
              onChange={(e) => setQuantity(parseInt(e.target.value) || 1)}
              required
            />
            {!isInbound && quantity > product?.quantity && (
              <p className="text-sm text-red-500 mt-1">Cannot exceed current stock</p>
            )}
          </div>

          {isInbound ? (
            <div>
              <Label>Supplier</Label>
              <Select value={supplierId} onValueChange={handleSupplierChange}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a supplier..." />
                </SelectTrigger>
                <SelectContent>
                  {suppliers.filter(s => s.status === "active").map(s => {
                    const ps = productSuppliers.find(ps => ps.supplier_id === s.id);
                    return (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}{ps ? ` — ${formatPriceFromStored(ps.unit_price, currency.code)}` : ""}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
              {supplierId && unitPrice > 0 && (
                <p className="text-xs text-slate-500 mt-1">Unit price: <span className="font-medium text-slate-700">{formatPriceFromStored(unitPrice, currency.code)}</span> · Total: <span className="font-medium text-slate-700">{formatPriceFromStored(unitPrice * quantity, currency.code)}</span></p>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <Label>Purpose</Label>
                <Select value={purpose} onValueChange={(value) => {
                  setPurpose(value);
                  if (value !== "sale") {
                    setCustomerId("");
                    setVendorId("");
                    setPurchasePrice(convertFromStored(product?.unit_price || 0, "IDR"));
                  }
                }}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sale">Sale</SelectItem>
                    <SelectItem value="discard">Discard</SelectItem>
                    <SelectItem value="return">Return</SelectItem>
                    <SelectItem value="transfer">Transfer</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {purpose === "sale" && (
                <div className="space-y-4">
                  <div>
                    <Label htmlFor="stock-out-vendor">Vendor (for purchase price)</Label>
                    <Select value={vendorId} onValueChange={handleVendorChange} disabled={suppliersLoading || pricesLoading || suppliersError || pricesError || activeVendors.length === 0}>
                      <SelectTrigger id="stock-out-vendor">
                        <SelectValue placeholder={suppliersLoading || pricesLoading ? "Loading vendors..." : "Select a vendor..."} />
                      </SelectTrigger>
                      <SelectContent>
                        {activeVendors.map(s => {
                          const ps = productSuppliers.find(ps => ps.supplier_id === s.id);
                          return (
                            <SelectItem key={s.id} value={s.id}>
                              {s.name}{ps?.unit_price != null ? ` — ${formatPriceFromStored(ps.unit_price, currency.code)}` : ""}
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>
                    {suppliersError || pricesError ? (
                      <div role="alert" className="text-sm text-red-600 mt-1">
                        {suppliersError && <p>Could not load vendors: {supplierError.message}</p>}
                        {pricesError && <p>Could not load vendor prices: {priceError.message}</p>}
                        <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => {
                          if (suppliersError) refetchSuppliers();
                          if (pricesError) refetchPrices();
                        }}>
                          Retry
                        </Button>
                      </div>
                    ) : !suppliersLoading && !pricesLoading && activeVendors.length === 0 ? (
                      <p className="text-sm text-slate-500 mt-1">No active vendors found.</p>
                    ) : null}
                  </div>

                  <div>
                    <Label htmlFor="stock-out-customer">Customer</Label>
                    <Select value={customerId} onValueChange={setCustomerId} disabled={customersLoading || customersError || activeCustomers.length === 0}>
                      <SelectTrigger id="stock-out-customer">
                        <SelectValue placeholder={customersLoading ? "Loading customers..." : "Select a customer..."} />
                      </SelectTrigger>
                      <SelectContent>
                        {activeCustomers.map(c => (
                          <SelectItem key={c.id} value={c.id}>{c.name}{c.company ? ` — ${c.company}` : ""}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {customersError ? (
                      <div role="alert" className="text-sm text-red-600 mt-1">
                        <p>Could not load customers: {customerError.message}</p>
                        <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => refetchCustomers()}>
                          Retry
                        </Button>
                      </div>
                    ) : !customersLoading && activeCustomers.length === 0 ? (
                      <p className="text-sm text-slate-500 mt-1">No active customers found.</p>
                    ) : null}
                  </div>
                </div>
              )}

              <div>
                <Label>Destination</Label>
                <Input
                  value={destination}
                  onChange={(e) => setDestination(e.target.value)}
                  placeholder={purpose === "discard" ? "Disposal site / reason..." : "Delivery address or location..."}
                />
              </div>

              {purpose === "sale" && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Purchase Price (per unit)</Label>
                    <Input
                      type="number"
                      min="0"
                      step="any"
                      value={purchasePrice}
                      onChange={(e) => setPurchasePrice(parseFloat(e.target.value) || 0)}
                    />
                  </div>
                  <div>
                    <Label>Sale Price (per unit)</Label>
                    <Input
                      type="number"
                      min="0"
                      step="any"
                      value={salePrice}
                      onChange={(e) => setSalePrice(parseFloat(e.target.value) || 0)}
                    />
                  </div>
                  <p className="text-xs text-slate-500 col-span-2">
                    Profit: <span className={`font-medium ${(salePrice - purchasePrice) >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                      {formatPrice((salePrice - purchasePrice) * quantity, currency.code)}
                    </span>
                  </p>
                </div>
              )}

            </div>
          )}

          <div>
            <Label>Reference</Label>
            <Input
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder={isInbound ? "PO number..." : "Order number..."}
            />
          </div>

          <div>
            <Label>Notes</Label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Additional notes..."
              rows={2}
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button
              type="submit"
              disabled={saving || (!isInbound && quantity > product?.quantity)}
              className={isInbound ? "bg-emerald-600 hover:bg-emerald-700" : "bg-blue-600 hover:bg-blue-700"}
            >
              {saving && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Confirm {isInbound ? "Stock In" : "Stock Out"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}