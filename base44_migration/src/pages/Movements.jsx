
import { Fragment, useMemo, useState } from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { db } from "@/api/neonClient";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import MovementsReport from "./MovementsReport";

import MovementEditForm from "@/components/products/MovementEditForm";
import { buildProductImageLookup, getMovementImage } from "@/components/products/productImages";
import { printMovementDocument } from "@/components/documents/MovementPrintDocument";
import { exportToExcel } from "@/lib/excelExport";

import {
  formatPrice,
  useCurrency,
} from "@/lib/currency";

import { getReferenceGroupDetails, groupMovements } from "./movementGroups";
import {
  getMovementValue,
  getMovementSpend,
  getMovementUnitPrice,
  summarizeMovementValues,
  summarizeSoldItems,
} from "./movementValue";
import {
  buildMovementExportRows,
  movementPurposeLabels,
  movementTypeLabels,
} from "./movementExport";
import {
  getAmountFilterError,
  getCustomMovementDateRange,
  getMovementDateRange,
  getMovementPartyNames,
  matchesMovementAmount,
  matchesMovementDate,
  matchesMovementParty,
} from "./movementFilters";

import {
  Search,
  ArrowDownLeft,
  ArrowUpRight,
  RefreshCw,
  Pencil,
  Trash2,
  Download,
  Printer,
} from "lucide-react";

import { format } from "date-fns";

// ------------------------------------
// MOVEMENT TYPE CONFIGURATION
// ------------------------------------

const typeConfig = {
  inbound: {
    icon: ArrowDownLeft,
    color: "bg-emerald-100 text-emerald-700",
    label: movementTypeLabels.inbound,
  },

  outbound: {
    icon: ArrowUpRight,
    color: "bg-blue-100 text-blue-700",
    label: movementTypeLabels.outbound,
  },

  adjustment: {
    icon: RefreshCw,
    color: "bg-amber-100 text-amber-700",
    label: movementTypeLabels.adjustment,
  },
};

function ReferenceGroupDetails({ movements }) {
  const { dates, suppliers, customers } = getReferenceGroupDetails(movements);
  return (
    <div className="mt-2 space-y-1 text-sm text-slate-600">
      {dates.length > 0 && <p>Date: {dates.join(", ")}</p>}
      {suppliers.length > 0 && <p>Supplier / Vendor: {suppliers.join(", ")}</p>}
      {customers.length > 0 && <p>Customer: {customers.join(", ")}</p>}
    </div>
  );
}

// ------------------------------------
// MAIN COMPONENT
// ------------------------------------

export default function Movements() {
  const [tab, setTab] = useState("movements");
  const [searchTerm, setSearchTerm] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [customerFilter, setCustomerFilter] = useState("");
  const [supplierFilter, setSupplierFilter] = useState("");
  const [datePeriod, setDatePeriod] = useState("all");
  const [dateValue, setDateValue] = useState("");
  const [dateEndValue, setDateEndValue] = useState("");
  const [amountMetric, setAmountMetric] = useState("all");
  const [minAmount, setMinAmount] = useState("");
  const [maxAmount, setMaxAmount] = useState("");

  const [editingMovement, setEditingMovement] = useState(null);

  const [expandedReferences, setExpandedReferences] =
    useState(() => new Set());

  const [deleteError, setDeleteError] = useState("");
  const [exportError, setExportError] = useState("");
  const [printError, setPrintError] = useState("");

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

  const { data: products = [] } = useQuery({
    queryKey: ["products"],
    queryFn: () => db.entities.Product.list(),
  });
  const imageLookup = useMemo(() => buildProductImageLookup(products), [products]);
  const customers = useMemo(() => getMovementPartyNames(movements, "customer_name"), [movements]);
  const suppliers = useMemo(() => getMovementPartyNames(movements, "supplier_name"), [movements]);

  const dateRange = datePeriod === "custom"
    ? getCustomMovementDateRange(dateValue, dateEndValue)
    : getMovementDateRange(datePeriod, dateValue);
  const amountError = amountMetric === "all" ? "" : getAmountFilterError(minAmount, maxAmount);
  const hasFilters = !!searchTerm || typeFilter !== "all" ||
    !!customerFilter || !!supplierFilter || datePeriod !== "all" || amountMetric !== "all";

  const changeDatePeriod = (period) => {
    const now = new Date();
    const formats = {
      date: "yyyy-MM-dd",
      custom: "yyyy-MM-dd",
      week: "RRRR-'W'II",
      month: "yyyy-MM",
      year: "yyyy",
    };
    setDatePeriod(period);
    setDateValue(formats[period] ? format(now, formats[period]) : "");
    setDateEndValue(period === "custom" ? format(now, "yyyy-MM-dd") : "");
  };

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

      return matchesSearch && matchesType &&
        matchesMovementParty(movement, "customer_name", customerFilter) &&
        matchesMovementParty(movement, "supplier_name", supplierFilter) &&
        matchesMovementDate(movement, dateRange) &&
        matchesMovementAmount(movement, amountMetric, minAmount, maxAmount);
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
            allMovements: group.movements,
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
    (total, movement) => total + (getMovementSpend(movement) ?? 0),
    0
  );
  const soldItems = summarizeSoldItems(filteredMovements);
  const movementValues = summarizeMovementValues(filteredMovements);

  const handleExport = () => {
    setExportError("");
    try {
      exportToExcel(
        [{ name: "Stock Movements", rows: buildMovementExportRows(filteredMovements) }],
        `stock-movements-${format(new Date(), "yyyy-MM-dd")}.xls`
      );
    } catch (error) {
      setExportError(`Could not export movements: ${error.message}`);
    }
  };

  const handlePrint = (selectedMovements, reference) => {
    setPrintError("");
    try {
      printMovementDocument(
        selectedMovements.map((movement) => ({
          ...movement,
          image_url: getMovementImage(movement, imageLookup),
        })),
        reference,
        currency.code
      );
    } catch (error) {
      setPrintError(`Could not print movements: ${error.message}`);
    }
  };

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

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">
            Stock Movements
          </h1>

          <p className="text-gray-500">
            Track all incoming, outgoing, and adjusted stock.
          </p>
        </div>
        {tab === "movements" && (
          <Button type="button" variant="outline" onClick={handleExport} disabled={filteredMovements.length === 0}>
            <Download className="mr-2 h-4 w-4" />
            Export to Excel
          </Button>
        )}
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="movements">Movements</TabsTrigger>
          <TabsTrigger value="report">Report</TabsTrigger>
        </TabsList>
      </Tabs>

      {tab === "report" && <MovementsReport movements={movements} products={products} />}

      {tab === "movements" && (
      <>
      <div className="grid gap-3 sm:grid-cols-3">
        <Card className="p-4">
          <p className="text-sm text-gray-500">Items sold</p>
          <p className="text-2xl font-semibold">
            {soldItems.missing && !soldItems.counted ? "Unavailable" : soldItems.quantity.toLocaleString()}
          </p>
          {soldItems.missing > 0 && (
            <p className="text-sm text-gray-500">{soldItems.missing} movements with unavailable quantities</p>
          )}
        </Card>
        {[
          ["sold", "Sales value"],
          ["received", "Received stock value"],
        ].map(([kind, label]) => {
          const total = movementValues[kind];
          return (
            <Card key={kind} className="p-4">
              <p className="text-sm text-gray-500">{label}</p>
              <p className="text-2xl font-semibold">
                {total?.missing && !total.priced ? "Unavailable" : formatPrice(total?.amount ?? 0, currency.code)}
              </p>
              {total?.missing > 0 && (
                <p className="text-sm text-gray-500">{total.missing} movements with unavailable values</p>
              )}
            </Card>
          );
        })}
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
          <SelectTrigger aria-label="Movement type" className="w-full md:w-48">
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

      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-2">
          <Label htmlFor="movement-customer">Customer</Label>
          <select
            id="movement-customer"
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
            value={customerFilter}
            onChange={(event) => setCustomerFilter(event.target.value)}
          >
            <option value="">All customers</option>
            {customers.map((customer) => (
              <option key={customer} value={customer}>{customer}</option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="movement-supplier">Supplier / Vendor</Label>
          <select
            id="movement-supplier"
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
            value={supplierFilter}
            onChange={(event) => setSupplierFilter(event.target.value)}
          >
            <option value="">All suppliers</option>
            {suppliers.map((supplier) => (
              <option key={supplier} value={supplier}>{supplier}</option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="movement-date-period">Date period</Label>
          <select
            id="movement-date-period"
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
            value={datePeriod}
            onChange={(event) => changeDatePeriod(event.target.value)}
          >
            <option value="all">All dates</option>
            <option value="date">Date</option>
            <option value="custom">Custom date range</option>
            <option value="week">Week (Monday–Sunday)</option>
            <option value="month">Month</option>
            <option value="ytd">Year to date</option>
            <option value="year">Year</option>
          </select>
        </div>

        {["date", "week", "month", "year"].includes(datePeriod) && (
          <div className="space-y-2">
            <Label htmlFor="movement-date-value">Select {datePeriod}</Label>
            <Input
              id="movement-date-value"
              type={datePeriod === "date" ? "date" : datePeriod === "week" ? "week" : datePeriod === "month" ? "month" : "number"}
              min={datePeriod === "year" ? "1" : undefined}
              max={datePeriod === "year" ? "9999" : undefined}
              step={datePeriod === "year" ? "1" : undefined}
              placeholder={datePeriod === "week" ? "YYYY-Www" : undefined}
              value={dateValue}
              onChange={(event) => setDateValue(event.target.value)}
            />
          </div>
        )}

        {datePeriod === "custom" && (
          <>
            <div className="space-y-2">
              <Label htmlFor="movement-start-date">Start date</Label>
              <Input
                id="movement-start-date"
                type="date"
                value={dateValue}
                onChange={(event) => setDateValue(event.target.value)}
                aria-invalid={!dateRange}
                aria-describedby={!dateRange ? "movement-date-error" : undefined}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="movement-end-date">End date</Label>
              <Input
                id="movement-end-date"
                type="date"
                value={dateEndValue}
                onChange={(event) => setDateEndValue(event.target.value)}
                aria-invalid={!dateRange}
                aria-describedby={!dateRange ? "movement-date-error" : undefined}
              />
            </div>
          </>
        )}

        <div className="space-y-2">
          <Label htmlFor="movement-amount-metric">Amount filter</Label>
          <select
            id="movement-amount-metric"
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
            value={amountMetric}
            onChange={(event) => setAmountMetric(event.target.value)}
          >
            <option value="all">All amounts</option>
            <option value="received">Total received / sold</option>
            <option value="spend">Total spend</option>
          </select>
        </div>

        {amountMetric !== "all" && (
          <>
            <div className="space-y-2">
              <Label htmlFor="movement-min-amount">Minimum (IDR)</Label>
              <Input id="movement-min-amount" type="number" min="0" step="any" value={minAmount} onChange={(event) => setMinAmount(event.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="movement-max-amount">Maximum (IDR)</Label>
              <Input id="movement-max-amount" type="number" min="0" step="any" value={maxAmount} onChange={(event) => setMaxAmount(event.target.value)} />
            </div>
          </>
        )}
        {hasFilters && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setSearchTerm("");
              setTypeFilter("all");
              setCustomerFilter("");
              setSupplierFilter("");
              setDatePeriod("all");
              setDateValue("");
              setDateEndValue("");
              setAmountMetric("all");
              setMinAmount("");
              setMaxAmount("");
            }}
          >
            Clear filters
          </Button>
        )}
      </div>
      {datePeriod !== "all" && !dateRange && (
        <p id="movement-date-error" role="alert" className="text-sm text-red-600">
          {datePeriod === "custom"
            ? "Select valid start and end dates. The end date must not be before the start date."
            : `Select a valid ${datePeriod}.`}
        </p>
      )}
      {amountError && <p role="alert" className="text-sm text-red-600">{amountError}</p>}
      {exportError && <p role="alert" className="text-sm text-red-600">{exportError}</p>}
      {printError && <p role="alert" className="text-sm text-red-600">{printError}</p>}
      {amountMetric !== "all" && (
        <p className="text-sm text-gray-500">Amounts are in IDR, per movement. Movements without a value are excluded.</p>
      )}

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
                          {hasFilters
                            ? "matching "
                            : ""}
                          {group.movements.length === 1
                            ? "item"
                            : "items"}
                          )
                        </button>
                        <ReferenceGroupDetails movements={group.movements} />
                      </td>

                      <td className="p-4">
                        {Object.entries(
                          summarizeMovementValues(
                            group.movements
                          )
                        ).filter(([, total]) => total.priced).map(([kind, total]) => (
                          <div key={kind}>
                            {kind === "received"
                              ? "Received"
                              : "Sold"}
                            :{" "}
                            {formatPrice(total.amount, currency.code)}
                            {total.missing > 0 &&
                              ` (${total.missing} unavailable)`}
                          </div>
                        ))}
                      </td>

                      <td colSpan={6} />
                      <td className="p-4">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handlePrint(group.allMovements, group.reference)}
                          aria-label={`Print all movements for reference ${group.reference}`}
                        >
                          <Printer className="mr-1 h-4 w-4" />
                          Print reference
                        </Button>
                      </td>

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
                    const price = getMovementUnitPrice(movement);

                    // Spend
                    const spend = getMovementSpend(movement);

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
                          <div className="flex items-center gap-3">
                            {getMovementImage(movement, imageLookup) && (
                              <img
                                src={getMovementImage(movement, imageLookup)}
                                alt=""
                                className="w-10 h-10 rounded border object-cover shrink-0"
                              />
                            )}
                            <p className="font-medium">
                              {movement.product_name ||
                                "Unknown product"}
                            </p>
                          </div>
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
                          {price != null
                            ? formatPrice(price, currency.code)
                            : ""}
                        </td>

                        {/* TOTAL SPEND */}

                        <td className="p-4">
                          {spend == null
                            ? ""
                            : formatPrice(spend, currency.code)}
                        </td>

                        {/* TOTAL RECEIVED / SOLD */}

                        <td className="p-4">
                          {value?.amount != null
                            ? formatPrice(
                                value.amount,
                                currency.code
                              )
                            : ""}
                        </td>

                        {/* PURPOSE */}

                        <td className="p-4">
                          {movementPurposeLabels[movement.purpose] ||
                            movement.purpose ||
                            "-"}
                        </td>

                        {/* SUPPLIER */}

                        <td className="p-4">
                          {movement.supplier_name || "-"}
                        </td>

                        {/* CUSTOMER */}

                        <td className="p-4">
                          {movement.customer_name || ""}
                        </td>

                        {/* DESTINATION */}

                        <td className="p-4">
                          {movement.destination || ""}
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
                              onClick={() => handlePrint([movement], movement.reference)}
                              aria-label={`Print movement for ${movement.product_name || "product"}`}
                            >
                              <Printer className="mr-1 h-4 w-4" />
                              Print
                            </Button>

                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={
                                deleteMovement.isPending || !!movement.deleted_variant_id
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
                                deleteMovement.isPending || !!movement.deleted_variant_id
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
                          {movement.deleted_variant_id && (
                            <p className="mt-1 text-xs text-slate-500">
                              Read-only: variant deleted.
                            </p>
                          )}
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

      </>
      )}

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
