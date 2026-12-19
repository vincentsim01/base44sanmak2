import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { db } from '@/api/neonClient';
import { formatPrice, useCurrency } from '@/lib/currency';
import { resolveMovementParty } from './movementParty';
import { useAuth } from '@/lib/AuthContext';
import { applyAdminFee, getMarketplace, parseAdminFeePercent } from '@/lib/marketplaces';
import WarehouseSelect, {
  MAIN_WAREHOUSE_ID,
  warehouseQuantity,
} from './WarehouseSelect';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

import { ArrowDownLeft, ArrowUpRight, Loader2, Package } from 'lucide-react';

export default function StockMovementForm({
  open,
  onOpenChange,
  product,
  type = 'inbound',
  onSave,
}) {
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [notes, setNotes] = useState('');
  const [price, setPrice] = useState('');
  const [purpose, setPurpose] = useState('');
  const [partySelection, setPartySelection] = useState('none');
  const [newPartyName, setNewPartyName] = useState('');
  const [destination, setDestination] = useState('');
  const [adminFeePercent, setAdminFeePercent] = useState('');
  const [warehouseId, setWarehouseId] = useState(MAIN_WAREHOUSE_ID);
  const [saving, setSaving] = useState(false);

  const queryClient = useQueryClient();
  const currency = useCurrency();
  const isInbound = type === 'inbound';

  const { user } = useAuth();
  const showParty = user?.role === 'admin';

  const partyLabel = isInbound ? 'supplier' : 'customer';
  const partyKey = isInbound ? 'suppliers' : 'customers';

  const partyEntity = isInbound ? db.entities.Supplier : db.entities.Customer;

  const partiesQuery = useQuery({
    queryKey: [partyKey],
    queryFn: () => partyEntity.list(),
    enabled: open && !!product && showParty,
  });

  const parties = partiesQuery.data || [];

  const selectedPartyName = partySelection === 'new'
    ? newPartyName
    : parties.find((party) => `existing:${party.id}` === partySelection)?.name;
  const showAdminFee = !isInbound && showParty && !!getMarketplace(selectedPartyName);

  // ------------------------------------
  // GET PRODUCT VARIANTS
  // ------------------------------------

  const variants = useMemo(() => {
    if (!product) return [];

    if (Array.isArray(product.variants) && product.variants.length > 0) {
      return product.variants.filter(
        (variant) => variant.archived_at == null && variant.status !== 'deleted'
      );
    }

    // Legacy product without variants.
    return [
      {
        id: null,
        color: 'Default',
        sku: product.sku || '',
        quantity: Number(product.quantity) || 0,
        unit_price: product.unit_price,
      },
    ];
  }, [product]);

  const productHasVariants =
    Array.isArray(product?.variants) &&
    product.variants.some(
      (variant) => variant.archived_at == null && variant.status !== 'deleted'
    );

  // ------------------------------------
  // RESET FORM WHEN OPENED
  // ------------------------------------

  useEffect(() => {
    if (!open || !product) return;

    setSelectedVariantId(
      variants[0]?.id ? String(variants[0].id) : 'legacy-default'
    );

    setQuantity(1);
    setNotes('');
    setPrice('');
    setPurpose('');
    setPartySelection('none');
    setNewPartyName('');
    setDestination('');
    setAdminFeePercent('');
    setWarehouseId(MAIN_WAREHOUSE_ID);
  }, [open, product, variants]);

  // ------------------------------------
  // SELECTED VARIANT
  // ------------------------------------

  const selectedVariant = variants.find((variant) => {
    const variantId = variant.id ? String(variant.id) : 'legacy-default';

    return variantId === selectedVariantId;
  });

  const currentStock = selectedVariant?.id
    ? Number(warehouseQuantity(selectedVariant, warehouseId)) || 0
    : Number(selectedVariant?.quantity || 0);

  const totalStock = Number(selectedVariant?.quantity || 0);

  const productPrice = selectedVariant?.unit_price;

  const finalPrice =
    showAdminFee && price !== '' && Number.isFinite(Number(price))
      ? Math.round(applyAdminFee(Number(price), adminFeePercent))
      : null;

  const hasProductPrice =
    productPrice != null &&
    String(productPrice).trim() !== '' &&
    Number.isFinite(Number(productPrice));

  // ------------------------------------
  // FORM VALIDATION
  // ------------------------------------

  const maxOutbound = currentStock;

  const isInvalidQuantity =
    !Number.isInteger(Number(quantity)) ||
    Number(quantity) <= 0 ||
    (!isInbound && Number(quantity) > maxOutbound);

  const isInvalidPrice =
    price !== '' && (!Number.isFinite(Number(price)) || Number(price) < 0);

  const canSave =
    !!selectedVariant &&
    (!productHasVariants || !!selectedVariant.id) &&
    (!selectedVariant?.id || !!warehouseId) &&
    !isInvalidQuantity &&
    !isInvalidPrice &&
    (partySelection !== 'new' || !!newPartyName.trim()) &&
    !saving;

  // ------------------------------------
  // SAVE MOVEMENT
  // ------------------------------------

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!product?.id) {
      alert('Product information is missing. Please reopen the form.');
      return;
    }

    if (!selectedVariant) {
      alert('Please select a product variant.');
      return;
    }

    // A product with variants must always have a real variant ID.
    if (productHasVariants && !selectedVariant.id) {
      alert('This product has variants. Please select a valid color variant.');
      return;
    }

    // Confirm that the selected variant belongs to this product.
    if (
      productHasVariants &&
      !product.variants.some(
        (variant) =>
          String(variant.id) === String(selectedVariant.id) &&
          variant.archived_at == null &&
          variant.status !== 'deleted'
      )
    ) {
      alert('Invalid product variant. Please close and reopen this form.');
      return;
    }

    if (selectedVariant.id && !warehouseId) {
      alert('Please select a warehouse.');
      return;
    }

    if (isInvalidQuantity) {
      alert(
        isInbound
          ? 'Please enter a valid quantity.'
          : `You only have ${currentStock} units available in this warehouse.`
      );
      return;
    }

    if (isInvalidPrice) {
      alert('Please enter a valid non-negative price.');
      return;
    }

    if (partySelection === 'new' && !newPartyName.trim()) {
      alert(`Please enter a ${partyLabel} name.`);
      return;
    }

    if (showAdminFee && adminFeePercent !== '' && parseAdminFeePercent(adminFeePercent) === null) {
      alert('Admin fee must be at least 0 and below 100 percent.');
      return;
    }

    setSaving(true);

    let createdParty = null;

    try {
      const party = showParty
        ? await resolveMovementParty(
            partySelection,
            newPartyName,
            parties,
            partyEntity,
            partyLabel
          )
        : null;

      if (showParty && partySelection === 'new') {
        createdParty = party;

        queryClient.setQueryData([partyKey], (previous = []) => [
          ...previous,
          party,
        ]);

        setPartySelection(`existing:${party.id}`);

        queryClient.invalidateQueries({
          queryKey: [partyKey],
        });
      }

      const movementData = {
        product_id: String(product.id),
        product_name: product.name,

        // Always send the actual variant ID when a variant exists.
        variant_id: selectedVariant.id ? String(selectedVariant.id) : null,

        variant_color: selectedVariant.color || 'Default',
        variant_sku: selectedVariant.sku || null,

        type,

        quantity: Number(quantity),

        notes: notes.trim(),

        ...(price !== '' && {
          [isInbound ? 'purchase_price' : 'sale_price']:
            finalPrice ?? Number(price),
        }),

        purpose: purpose || null,

        ...(isInbound
          ? {
              supplier_id: party?.id || null,
              supplier_name: party?.name || null,
            }
          : {
              customer_id: party?.id || null,
              customer_name: party?.name || null,
            }),

        destination: destination.trim() || null,

        ...(showAdminFee && { admin_fee_percent: parseAdminFeePercent(adminFeePercent) }),
        // Warehouse is mandatory for variant-level movements.
        ...(selectedVariant.id && {
          warehouse_id: String(warehouseId),
        }),
      };

      console.log('Stock movement data:', movementData);

      await onSave(movementData);

      onOpenChange(false);
    } catch (error) {
      console.error('Stock movement failed:', error);

      alert(
        createdParty
          ? `${partyLabel} "${createdParty.name}" was created, but the movement was not saved. ${error.message || 'Please retry.'}`
          : error.message || 'Failed to save stock movement.'
      );
    } finally {
      setSaving(false);
    }
  };

  if (!product) return null;

  // ------------------------------------
  // UI
  // ------------------------------------

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!saving) onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto w-[calc(100%-1.5rem)] sm:w-auto rounded-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {isInbound ? (
              <ArrowDownLeft className="w-5 h-5 text-green-600" />
            ) : (
              <ArrowUpRight className="w-5 h-5 text-red-600" />
            )}

            {isInbound ? 'Stock In' : 'Stock Out'}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5 mt-4">
          {/* PRODUCT INFORMATION */}

          <div className="rounded-lg border bg-slate-50 p-4">
            <div className="flex items-center gap-3">
              <div className="bg-white border rounded-lg p-2">
                <Package className="w-6 h-6 text-slate-600" />
              </div>

              <div>
                <p className="font-semibold text-slate-900">{product.name}</p>

                <p className="text-sm text-slate-500">
                  {product.brand || 'No brand'}
                </p>
              </div>
            </div>
          </div>

          {/* SELECT VARIANT */}

          <div className="space-y-2">
            <Label>Product Variant / Color *</Label>

            <Select
              value={selectedVariantId}
              onValueChange={setSelectedVariantId}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select product color" />
              </SelectTrigger>

              <SelectContent>
                {variants.map((variant, index) => {
                  const variantId = variant.id
                    ? String(variant.id)
                    : 'legacy-default';

                  return (
                    <SelectItem
                      key={variant.id || `variant-${index}`}
                      value={variantId}
                    >
                      {variant.color || 'Default'}
                      {' — '}
                      {variant.sku || 'No SKU'}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>

          {/* WAREHOUSE */}

          {selectedVariant?.id && (
            <WarehouseSelect
              id="movement-warehouse"
              label={isInbound ? 'Receiving warehouse' : 'Source warehouse'}
              value={warehouseId}
              onChange={setWarehouseId}
              variant={selectedVariant}
              disabled={saving}
            />
          )}

          {/* CURRENT STOCK */}

          {selectedVariant && (
            <div className="rounded-lg border p-4">
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-sm text-slate-500">Selected Variant</p>

                  <p className="font-semibold">
                    {selectedVariant.color || 'Default'}
                  </p>
                </div>

                <div className="text-right">
                  <p className="text-sm text-slate-500">
                    {selectedVariant.id
                      ? 'Stock in Warehouse'
                      : 'Available Stock'}
                  </p>

                  <p className="text-xl font-bold">{currentStock} units</p>

                  {selectedVariant.id && (
                    <p className="text-xs text-slate-500">
                      Total across warehouses: {totalStock}
                    </p>
                  )}
                </div>
              </div>

              <p className="mt-3 text-sm text-slate-500">
                Product unit price (reference):{' '}
                {hasProductPrice
                  ? formatPrice(productPrice, currency.code)
                  : 'Not available'}
              </p>
            </div>
          )}

          {/* QUANTITY */}

          <div className="space-y-2">
            <Label htmlFor="movement-quantity">Quantity *</Label>

            <Input
              id="movement-quantity"
              type="number"
              min="1"
              step="1"
              max={isInbound ? undefined : maxOutbound}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              required
            />

            {!isInbound && (
              <p className="text-xs text-slate-500">
                Maximum available quantity: {currentStock}
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {/* PRICE */}

            <div className="space-y-2">
              <Label htmlFor="movement-price">
                {isInbound
                  ? 'Supplier price per unit (IDR)'
                  : 'Sale price per unit (IDR)'}
              </Label>

              <Input
                id="movement-price"
                type="number"
                min="0"
                step="any"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
              />

              {showAdminFee && finalPrice != null && (
                <div className="rounded-md bg-slate-50 p-2 text-sm">
                  <p>
                    Price after admin fee:{' '}
                    <span className="font-semibold">
                      {formatPrice(finalPrice, currency.code)}
                    </span>{' '}
                    per unit
                  </p>
                  {Number(quantity) > 0 && (
                    <p>
                      Total cost for {Number(quantity)}:{' '}
                      <span className="font-semibold">
                        {formatPrice(finalPrice * Number(quantity), currency.code)}
                      </span>
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* PURPOSE */}

            {!isInbound && (
              <div className="space-y-2">
                <Label htmlFor="movement-purpose">Purpose</Label>

                <select
                  id="movement-purpose"
                  className="w-full h-10 rounded-md border bg-background px-3 text-sm"
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                >
                  <option value="">None</option>
                  <option value="sale">Sale</option>
                  <option value="discard">Discard</option>
                  <option value="return">Return</option>
                  <option value="transfer">Transfer</option>
                  <option value="other">Other</option>
                </select>

                <p className="text-xs text-slate-500">
                  Sold totals are calculated for sales only.
                </p>
              </div>
            )}

            {/* SUPPLIER / CUSTOMER */}

            {showParty && (
              <div className="space-y-2">
                <Label htmlFor="movement-party">
                  {isInbound ? 'Supplier' : 'Customer'}
                </Label>

                <select
                  id="movement-party"
                  className="w-full h-10 rounded-md border bg-background px-3 text-sm"
                  value={partySelection}
                  onChange={(e) => setPartySelection(e.target.value)}
                  disabled={
                    partiesQuery.isLoading || partiesQuery.isError || saving
                  }
                >
                  <option value="none">None</option>
                  <option value="new">Add new {partyLabel}</option>

                  {parties.map((party) => (
                    <option key={party.id} value={`existing:${party.id}`}>
                      {party.name}
                      {party.status === 'inactive' ? ' (inactive)' : ''}
                    </option>
                  ))}
                </select>

                {partiesQuery.isLoading && (
                  <p className="text-xs text-slate-500">
                    Loading {partyKey}...
                  </p>
                )}

                {partiesQuery.isError && (
                  <div role="alert" className="text-sm text-red-600">
                    Could not load {partyKey}: {partiesQuery.error.message}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => partiesQuery.refetch()}
                    >
                      Retry
                    </Button>
                  </div>
                )}

                {partySelection === 'new' && (
                  <Input
                    aria-label={`New ${partyLabel} name`}
                    placeholder={`Enter new ${partyLabel} name`}
                    value={newPartyName}
                    onChange={(e) => setNewPartyName(e.target.value)}
                    required
                  />
                )}
              </div>
            )}

            {showAdminFee && (
              <div className="space-y-2">
                <Label htmlFor="movement-admin-fee">Marketplace admin fee (%)</Label>
                <Input
                  id="movement-admin-fee"
                  type="number"
                  min="0"
                  max="99.99"
                  step="any"
                  placeholder="0"
                  value={adminFeePercent}
                  onChange={(e) => setAdminFeePercent(e.target.value)}
                />
                <p className="text-xs text-slate-500">
                  Sale price is raised to price ÷ (1 − fee), so you keep the entered price after the fee.
                </p>
              </div>
            )}

            {/* DESTINATION */}

            <div className="space-y-2">
              <Label htmlFor="movement-destination">Destination</Label>

              <Input
                id="movement-destination"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
              />
            </div>
          </div>

          {/* MOVEMENT PREVIEW */}

          {selectedVariant && Number(quantity) > 0 && (
            <div
              className={`rounded-lg p-4 border ${
                isInbound
                  ? 'bg-green-50 border-green-100'
                  : 'bg-red-50 border-red-100'
              }`}
            >
              <div className="flex justify-between text-sm">
                <span>Current Stock</span>
                <span>{currentStock}</span>
              </div>

              <div className="flex justify-between text-sm mt-2">
                <span>{isInbound ? 'Stock Added' : 'Stock Removed'}</span>

                <span className="font-semibold">
                  {isInbound ? '+' : '-'}
                  {Number(quantity)}
                </span>
              </div>

              <div className="border-t mt-3 pt-3 flex justify-between font-semibold">
                <span>New Stock</span>

                <span>
                  {isInbound
                    ? currentStock + Number(quantity)
                    : currentStock - Number(quantity)}
                </span>
              </div>
            </div>
          )}

          {/* NOTES */}

          <div className="space-y-2">
            <Label htmlFor="movement-notes">Notes</Label>

            <Input
              id="movement-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={
                isInbound
                  ? 'e.g. New supplier delivery'
                  : 'e.g. Customer purchase'
              }
            />
          </div>

          {/* ACTION BUTTONS */}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
              className="w-full sm:w-auto"
            >
              Cancel
            </Button>

            <Button
              type="submit"
              disabled={!canSave}
              className={`w-full sm:w-auto ${
                isInbound
                  ? 'bg-green-600 hover:bg-green-700'
                  : 'bg-red-600 hover:bg-red-700'
              }`}
            >
              {saving ? (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              ) : isInbound ? (
                <ArrowDownLeft className="w-4 h-4 mr-2" />
              ) : (
                <ArrowUpRight className="w-4 h-4 mr-2" />
              )}

              {saving
                ? 'Saving...'
                : isInbound
                  ? 'Confirm Stock In'
                  : 'Confirm Stock Out'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
