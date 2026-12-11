import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { db } from "@/api/neonClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const MAIN_WAREHOUSE_ID = "warehouse-main";

export function warehouseQuantity(variant, warehouseId) {
  const row = (variant?.warehouse_stock || []).find(
    (entry) => entry.warehouse_id === warehouseId
  );
  return Number(row?.quantity || 0);
}

export function useWarehouses(enabled = true) {
  return useQuery({
    queryKey: ["warehouses"],
    queryFn: () => db.entities.Warehouse.list(),
    enabled,
  });
}

export function AddWarehouseButton({ onCreated, label = "Add warehouse", size = "sm" }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const queryClient = useQueryClient();

  const create = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setSaving(true);
    setError("");
    try {
      const created = await db.entities.Warehouse.create({ name: trimmed });
      await queryClient.invalidateQueries({ queryKey: ["warehouses"] });
      setName("");
      setAdding(false);
      onCreated?.(created);
    } catch (err) {
      setError(err.message || "Could not create warehouse");
    } finally {
      setSaving(false);
    }
  };

  if (!adding) {
    return (
      <Button type="button" variant="outline" size={size} onClick={() => setAdding(true)}>
        {label}
      </Button>
    );
  }

  return (
    <div className="space-y-1">
      <div className="flex gap-2">
        <Input
          aria-label="New warehouse name"
          placeholder="New warehouse name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              create();
            }
          }}
          autoFocus
        />
        <Button type="button" size={size} onClick={create} disabled={saving || !name.trim()}>
          {saving ? "Saving..." : "Add"}
        </Button>
        <Button type="button" variant="ghost" size={size} onClick={() => setAdding(false)} disabled={saving}>
          Cancel
        </Button>
      </div>
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

export default function WarehouseSelect({ id, value, onChange, disabled, variant, label }) {
  const warehousesQuery = useWarehouses();
  const warehouses = (warehousesQuery.data || []).filter((w) => w.is_active !== false);

  return (
    <div className="space-y-2">
      {label && (
        <label htmlFor={id} className="text-sm font-medium leading-none">
          {label}
        </label>
      )}
      <select
        id={id}
        className="w-full h-10 rounded-md border bg-background px-3 text-sm"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled || warehousesQuery.isLoading}
      >
        {!value && <option value="" disabled>Select a warehouse</option>}
        {value && warehousesQuery.isSuccess && !warehouses.some((warehouse) => warehouse.id === value) && (
          <option value={value} disabled>Selected warehouse unavailable</option>
        )}
        {warehouses.map((warehouse) => (
          <option key={warehouse.id} value={warehouse.id}>
            {warehouse.name}
            {variant ? ` (${warehouseQuantity(variant, warehouse.id)} in stock)` : ""}
          </option>
        ))}
      </select>
      {warehousesQuery.isError && (
        <p role="alert" className="text-xs text-red-600">
          Could not load warehouses: {warehousesQuery.error.message}
        </p>
      )}
      <AddWarehouseButton onCreated={(created) => onChange(created.id)} />
    </div>
  );
}
