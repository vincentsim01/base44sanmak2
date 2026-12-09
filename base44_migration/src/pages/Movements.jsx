
import { Fragment, useState } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { db } from "@/api/neonClient";

import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import MovementEditForm from "@/components/products/MovementEditForm";

import {
  convertFromStored,
  formatPrice,
  formatPriceFromStored,
  useCurrency,
} from "@/lib/currency";

import { groupMovements } from "./movementGroups";
import {
  getMovementValue,
  summarizeMovementValues,
} from "./movementValue";

import {
  Search,
  ArrowDownLeft,
  ArrowUpRight,
  RefreshCw,
  MapPin,
  Pencil,
  Trash2,
} from "lucide-react";

import { format } from "date-fns";

// ------------------------------------
// MOVEMENT TYPE CONFIGURATION
// ------------------------------------

const typeConfig = {
  inbound: {
    icon: ArrowDownLeft,
    color: "bg-emerald-100 text-emerald-700",
    label: "Stock In",
  },

  outbound: {
    icon: ArrowUpRight,
    color: "bg-blue-100 text-blue-700",
    label: "Stock Out",
  },

  adjustment: {
    icon: RefreshCw,
    color: "bg-amber-100 text-amber-700",
    label: "Adjustment",
  },
};

// ------------------------------------
// PURPOSE LABELS
// ------------------------------------

const purposeLabels = {
  sale: "Sale",
  discard: "Discard",
  return: "Return",
  transfer: "Transfer",
  other: "Other",
};

// ------------------------------------
// PRICE VALIDATION
// ------------------------------------

const hasPrice = (value) =>
  value != null &&
  value !== "" &&
  Number.isFinite(Number(value));

// ------------------------------------
// MAIN COMPONENT
// ------------------------------------

export default function Movements() {
  const [searchTerm, setSearchTerm] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");

  const [editingMovement, setEditingMovement] = useState(null);

  const [expandedReferences, setExpandedReferences] =
    useState(() => new Set());

  const [deleteError, setDeleteError] = useState("");

  const currency = useCurrency();
  const queryClient = useQueryClient();

  // ------------------------------------
  // UPDATE MOVEMENT
  // ------------------------------------

  const updateMovement = useMutation({
    mutationFn: ({ id, data }) =>
      db.entities.StockMovement.update(id, data),

    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["movements"],
        }),

        queryClient.invalidateQueries({
          queryKey: ["products"],
        }),
      ]);

      setEditingMovement(null);
    },
  });

  // ------------------------------------
  // DELETE AND REVERSE MOVEMENT
  // ------------------------------------

  const deleteMovement = useMutation({
    mutationFn: (id) =>
      db.entities.StockMovement.deleteAndReverse(id),

    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["movements"],
        }),

        queryClient.invalidateQueries({
          queryKey: ["products"],
        }),
      ]);
    },

    onError: (error) => {
      setDeleteError(
        `Could not delete movement: ${error.message}`
      );
    },
  });

  // ------------------------------------
  // DELETE CONFIRMATION
  // ------------------------------------

  const handleDelete = (movement) => {
    const variantDescription = movement.variant_color
      ? ` (${movement.variant_color})`
      : "";

    if (
      !window.confirm(
        `Delete the movement for ${
          movement.product_name || "this product"
        }${variantDescription}? Its stock change will be reversed.`
      )
    ) {
      return;
    }

    setDeleteError("");
    deleteMovement.mutate(movement.id);
  };

  // ------------------------------------
  // LOAD MOVEMENTS
  // ------------------------------------

  const {
    data: movements = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ["movements"],

    queryFn: () =>
      db.entities.StockMovement.list({
        sort: "-created_date",
      }),
  });

  // ------------------------------------
  // SEARCH AND FILTER
  // ------------------------------------

  const filteredMovements = movements.filter(
    (movement) => {
      const search = searchTerm.toLowerCase().trim();

      const matchesSearch =
        (movement.product_name || "")
          .toLowerCase()
          .includes(search) ||

        (movement.variant_color || "")
          .toLowerCase()
          .includes(search) ||

        (movement.variant_sku || "")
          .toLowerCase()
          .includes(search) ||

        (movement.reference || "")
          .toLowerCase()
          .includes(search) ||

        (movement.notes || "")
          .toLowerCase()
          .includes(search) ||

        (movement.supplier_name || "")
          .toLowerCase()
          .includes(search) ||

        (movement.customer_name || "")
          .toLowerCase()
          .includes(search);

      const matchesType =
        typeFilter === "all" ||
        movement.type === typeFilter;

      return matchesSearch && matchesType;
    }
  );

  // ------------------------------------
  // GROUP MOVEMENTS BY REFERENCE
  // ------------------------------------

  const filteredSet = new Set(filteredMovements);

  const movementGroups = groupMovements(
    movements
  ).flatMap((group) => {
    if (group.kind === "movement") {
      return filteredSet.has(group.movement)
        ? [group]
        : [];
    }

    const matchingMovements = group.movements.filter(
      (movement) => filteredSet.has(movement)
    );

    return matchingMovements.length
      ? [
          {
            ...group,
            movements: matchingMovements,
          },
        ]
      : [];
  });

  // ------------------------------------
  // EXPAND / COLLAPSE REFERENCE
  // ------------------------------------

  const toggleReference = (reference) => {
    setExpandedReferences((previous) => {
      const next = new Set(previous);

      if (next.has(reference)) {
        next.delete(reference);
      } else {
        next.add(reference);
      }

      return next;
    });
  };

  // ------------------------------------
  // TOTAL SPEND
  // ------------------------------------

  const totalSpend = filteredMovements.reduce(
    (total, movement) => {
      const unitCost =
        movement.type === "inbound"
          ? movement.unit_price
          : movement.purchase_price;

      if (!hasPrice(unitCost)) {
        return total;
      }

      const movementSpend =
        Math.abs(Number(movement.quantity) || 0) *
        Number(unitCost);

      return (
        total +
        (movement.type === "inbound"
          ? convertFromStored(movementSpend, "IDR")
          : movementSpend)
      );
    },
    0
  );

  // ------------------------------------
  // LOADING
  // ------------------------------------

  if (isLoading) {
    return (
      <div className="p-6">
        <p>Loading stock movements...</p>
      </div>
    );
  }

  // ------------------------------------
  // ERROR
  // ------------------------------------

  if (error) {
    return (
      <div className="p-6 text-red-600">
        Failed to load stock movements: {error.message}
      </div>
    );
  }

  // ------------------------------------
  // RENDER
  // ------------------------------------

  return (
    <div className="space-y-6 p-6">

      {/* PAGE HEADER */}

      <div>
        <h1 className="text-2xl font-bold">
          Stock Movements
        </h1>

        <p className="text-gray-500">
          Track all incoming, outgoing, and adjusted stock.
        </p>
      </div>

      {/* SEARCH AND FILTER */}

      <div className="flex flex-col gap-3 md:flex-row">

        <div className="relative flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-gray-400" />

          <Input
            placeholder="Search product, color, SKU, reference, or notes..."
            value={searchTerm}
            onChange={(e) =>
              setSearchTerm(e.target.value)
            }
            className="pl-9"
          />
        </div>

        <Select
          value={typeFilter}
          onValueChange={setTypeFilter}
        >
          <SelectTrigger className="w-full md:w-48">
            <SelectValue placeholder="Filter movement" />
          </SelectTrigger>

          <SelectContent>
            <SelectItem value="all">
              All Movements
            </SelectItem>

            <SelectItem value="inbound">
              Stock In
            </SelectItem>

            <SelectItem value="outbound">
              Stock Out
            </SelectItem>

            <SelectItem value="adjustment">
              Adjustment
            </SelectItem>
          </SelectContent>
        </Select>

      </div>

      {/* DELETE ERROR */}

      {deleteError && (
        <p
          role="alert"
          className="text-sm text-red-600"
        >
          {deleteError}
        </p>
      )}

      {/* MOVEMENT TABLE */}

      <Card className="overflow-hidden">
        <div className="overflow-x-auto">

          <table className="w-full text-sm">

            <thead className="bg-gray-50 text-left">
              <tr>
                <th className="p-4">Product</th>
                <th className="p-4">Variant</th>
                <th className="p-4">Movement</th>
                <th className="p-4">Quantity</th>
                <th className="p-4">Price / unit</th>
                <th className="p-4">Total Spend</th>
                <th className="p-4">Total Received / Sold</th>
                <th className="p-4">Purpose</th>
                <th className="p-4">Supplier / Vendor</th>
                <th className="p-4">Customer</th>
                <th className="p-4">Destination</th>
                <th className="p-4">Reference</th>
                <th className="p-4">Date</th>
                <th className="p-4">Actions</th>
              </tr>
            </thead>

            <tbody>

              {movementGroups.map((group) => (

                <Fragment
                  key={
                    group.kind === "reference"
                      ? `reference-${group.reference}`
                      : `movement-${group.movement.id}`
                  }
                >

                  {/* REFERENCE GROUP HEADER */}

                  {group.kind === "reference" && (
                    <tr className="border-t bg-slate-50">

                      <td
                        colSpan={6}
                        className="p-4"
                      >
                        <button
                          type="button"
                          className="font-medium text-slate-900 hover:underline"
                          aria-expanded={expandedReferences.has(
                            group.reference
                          )}
                          onClick={() =>
                            toggleReference(group.reference)
                          }
                        >
                          {expandedReferences.has(group.reference)
                            ? "Hide"
                            : "Show"}{" "}
                          reference {group.reference} (
                          {group.movements.length}{" "}
                          {searchTerm || typeFilter !== "all"
                            ? "matching "
                            : ""}
                          {group.movements.length === 1
                            ? "item"
                            : "items"}
                          )
                        </button>
                      </td>

                      <td className="p-4">
                        {Object.entries(
                          summarizeMovementValues(
                            group.movements
                          )
                        ).map(([kind, total]) => (
                          <div key={kind}>
                            {kind === "received"
                              ? "Received"
                              : "Sold"}
                            :{" "}
                            {total.priced
                              ? formatPrice(
                                  total.amount,
                                  currency.code
                                )
                              : "-"}
                            {total.missing > 0 &&
                              ` (${total.missing} unavailable)`}
                          </div>
                        ))}
                      </td>

                      <td colSpan={7} />

                    </tr>
                  )}

                  {/* MOVEMENT ROWS */}

                  {(group.kind === "movement"
                    ? [group.movement]
                    : expandedReferences.has(group.reference)
                      ? group.movements
                      : []
                  ).map((movement) => {

                    const config =
                      typeConfig[movement.type] ||
                      typeConfig.adjustment;

                    const Icon = config.icon;

                    // Variant information
                    const variantColor =
                      movement.variant_color ||
                      movement.color ||
                      null;

                    const variantSku =
                      movement.variant_sku ||
                      null;

                    // Price
                    const priceField = hasPrice(
                      movement.sale_price
                    )
                      ? "sale_price"
                      : hasPrice(
                            movement.purchase_price
                          )
                        ? "purchase_price"
                        : hasPrice(
                              movement.unit_price
                            )
                          ? "unit_price"
                          : null;

                    const price = priceField
                      ? Number(movement[priceField])
                      : NaN;

                    // Spend
                    const spendField =
                      movement.type === "inbound"
                        ? "unit_price"
                        : "purchase_price";

                    const unitCost =
                      movement[spendField];

                    const spend = hasPrice(unitCost)
                      ? Math.abs(
                          Number(movement.quantity) || 0
                        ) * Number(unitCost)
                      : null;

                    // Received / sold value
                    const value =
                      getMovementValue(movement);

                    return (
                      <tr
                        key={movement.id}
                        className="border-t"
                      >

                        {/* PRODUCT */}

                        <td className="p-4">
                          <p className="font-medium">
                            {movement.product_name ||
                              "Unknown product"}
                          </p>
                        </td>

                        {/* VARIANT */}

                        <td className="p-4">
                          {variantColor ? (
                            <div className="space-y-1">
                              <Badge
                                variant="outline"
                                className="bg-slate-50"
                              >
                                {variantColor}
                              </Badge>

                              {variantSku && (
                                <p className="text-xs text-gray-500">
                                  SKU: {variantSku}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-gray-400">
                              Legacy / Default
                            </span>
                          )}
                        </td>

                        {/* MOVEMENT TYPE */}

                        <td className="p-4">
                          <Badge className={config.color}>
                            <Icon className="mr-1 h-3 w-3" />
                            {config.label}
                          </Badge>
                        </td>

                        {/* QUANTITY */}

                        <td className="p-4 font-semibold">
                          {movement.quantity ?? 0}
                        </td>

                        {/* PRICE PER UNIT */}

                        <td className="p-4">
                          {Number.isFinite(price)
                            ? priceField === "unit_price"
                              ? formatPriceFromStored(
                                  price,
                                  currency.code
                                )
                              : formatPrice(
                                  price,
                                  currency.code
                                )
                            : "-"}
                        </td>

                        {/* TOTAL SPEND */}

                        <td className="p-4">
                          {spend == null
                            ? "-"
                            : movement.type === "inbound"
                              ? formatPriceFromStored(
                                  spend,
                                  currency.code
                                )
                              : formatPrice(
                                  spend,
                                  currency.code
                                )}
                        </td>

                        {/* TOTAL RECEIVED / SOLD */}

                        <td className="p-4">
                          {value?.amount != null
                            ? formatPrice(
                                value.amount,
                                currency.code
                              )
                            : "-"}
                        </td>

                        {/* PURPOSE */}

                        <td className="p-4">
                          {purposeLabels[movement.purpose] ||
                            movement.purpose ||
                            "-"}
                        </td>

                        {/* SUPPLIER */}

                        <td className="p-4">
                          {movement.supplier_name || "-"}
                        </td>

                        {/* CUSTOMER */}

                        <td className="p-4">
                          {movement.customer_name || "-"}
                        </td>

                        {/* DESTINATION */}

                        <td className="p-4">
                          {movement.destination ? (
                            <span className="flex items-center gap-1">
                              <MapPin className="h-3 w-3" />
                              {movement.destination}
                            </span>
                          ) : (
                            "-"
                          )}
                        </td>

                        {/* REFERENCE */}

                        <td className="p-4">
                          {movement.reference || "-"}
                        </td>

                        {/* DATE */}

                        <td className="p-4">
                          {movement.created_date &&
                          !Number.isNaN(
                            new Date(
                              movement.created_date
                            ).getTime()
                          )
                            ? format(
                                new Date(
                                  movement.created_date
                                ),
                                "dd MMM yyyy"
                              )
                            : "-"}
                        </td>

                        {/* ACTIONS */}

                        <td className="p-4">
                          <div className="flex gap-2">

                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={
                                deleteMovement.isPending
                              }
                              onClick={() =>
                                setEditingMovement(movement)
                              }
                              aria-label={`Edit movement for ${
                                movement.product_name || "product"
                              }`}
                            >
                              <Pencil className="h-4 w-4 mr-1" />
                              Edit
                            </Button>

                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              disabled={
                                deleteMovement.isPending
                              }
                              onClick={() =>
                                handleDelete(movement)
                              }
                              aria-label={`Delete movement for ${
                                movement.product_name || "product"
                              }`}
                            >
                              <Trash2 className="h-4 w-4 mr-1" />
                              Delete
                            </Button>

                          </div>
                        </td>

                      </tr>
                    );
                  })}

                </Fragment>
              ))}

              {/* EMPTY STATE */}

              {filteredMovements.length === 0 && (
                <tr>
                  <td
                    colSpan={14}
                    className="p-8 text-center text-gray-500"
                  >
                    No stock movements found.
                  </td>
                </tr>
              )}

            </tbody>
          </table>

        </div>
      </Card>

      {/* SUMMARY */}

      <p className="text-sm text-gray-500">
        Showing {filteredMovements.length} stock movements
        {" · "}
        Total spend for priced movements:{" "}
        {formatPrice(totalSpend, currency.code)}
      </p>

      <p className="text-sm text-gray-500">
        Received values use supplier prices; sold values use
        sale prices before discounts. Missing prices are
        unavailable.
      </p>

      {/* EDIT MOVEMENT */}

      {editingMovement && (
        <MovementEditForm
          key={editingMovement.id}
          movement={editingMovement}
          onClose={() => setEditingMovement(null)}
          onSave={(data) =>
            updateMovement.mutateAsync({
              id: editingMovement.id,
              data,
            })
          }
          isSaving={updateMovement.isPending}
        />
      )}

    </div>
  );
}
