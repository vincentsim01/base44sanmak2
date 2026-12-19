import { useMemo, useState } from "react";
import { format } from "date-fns";
import { Download, FileText } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { exportToExcel } from "@/lib/excelExport";
import { exportToPdf } from "@/lib/pdfExport";
import { formatPrice, useCurrency } from "@/lib/currency";

import { getCustomMovementDateRange, getMovementDateRange, matchesMovementDate } from "./movementFilters";
import { buildReport, buildReportSheets } from "./reportData";

const periodFormats = {
  date: "yyyy-MM-dd",
  month: "yyyy-MM",
  year: "yyyy",
};

const PAGE_SIZE = 20;

function ReportTable({ title, columns, rows, empty }) {
  const [page, setPage] = useState(0);
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const visible = rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

  return (
    <Card className="overflow-hidden">
      <h2 className="p-4 font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="px-4 pb-4 text-sm text-gray-500">{empty}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left">
              <tr>
                {columns.map((column) => (
                  <th key={column.label} className="p-3">{column.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((row, index) => (
                <tr key={index} className="border-t">
                  {columns.map((column) => (
                    <td key={column.label} className="p-3">{column.render(row)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > PAGE_SIZE && (
        <div className="flex items-center justify-between border-t p-3 text-sm">
          <span className="text-gray-500">
            {current * PAGE_SIZE + 1}–{current * PAGE_SIZE + visible.length} of {rows.length}
          </span>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" disabled={current === 0} onClick={() => setPage(current - 1)}>
              Previous
            </Button>
            <span>Page {current + 1} of {pageCount}</span>
            <Button type="button" variant="outline" size="sm" disabled={current >= pageCount - 1} onClick={() => setPage(current + 1)}>
              Next
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}

export default function MovementsReport({ movements, products }) {
  const currency = useCurrency();
  const [period, setPeriod] = useState("month");
  const [value, setValue] = useState(() => format(new Date(), "yyyy-MM"));
  const [endValue, setEndValue] = useState("");
  const [error, setError] = useState("");

  const changePeriod = (next) => {
    const now = new Date();
    setPeriod(next);
    setValue(periodFormats[next] ? format(now, periodFormats[next]) : next === "custom" ? format(now, "yyyy-MM-dd") : "");
    setEndValue(next === "custom" ? format(now, "yyyy-MM-dd") : "");
  };

  const range = period === "custom"
    ? getCustomMovementDateRange(value, endValue)
    : getMovementDateRange(period, value);

  const periodLabel = period === "all"
    ? "All dates"
    : period === "ytd"
      ? "Year to date"
      : period === "custom"
        ? `${value} to ${endValue}`
        : value;

  const report = useMemo(
    () => range
      ? buildReport({
          movements: movements.filter((movement) => matchesMovementDate(movement, range)),
          products,
          periodLabel,
        })
      : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [movements, products, period, value, endValue]
  );

  const money = (amount) => formatPrice(amount, currency.code);
  const stamp = format(new Date(), "yyyy-MM-dd");

  const runExport = (kind) => {
    setError("");
    try {
      const sheets = buildReportSheets(report);
      if (kind === "excel") exportToExcel(sheets, `report-${stamp}.xls`);
      else exportToPdf(`Sales report - ${periodLabel}`, sheets, `report-${stamp}.pdf`);
    } catch (err) {
      setError(`Could not export report: ${err.message}`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-2">
            <Label htmlFor="report-period">Period</Label>
            <select
              id="report-period"
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              value={period}
              onChange={(event) => changePeriod(event.target.value)}
            >
              <option value="all">All dates</option>
              <option value="date">Day</option>
              <option value="month">Month</option>
              <option value="year">Year</option>
              <option value="ytd">Year to date</option>
              <option value="custom">Custom date range</option>
            </select>
          </div>
          {["date", "month", "year"].includes(period) && (
            <div className="space-y-2">
              <Label htmlFor="report-value">Select {period === "date" ? "day" : period}</Label>
              <Input
                id="report-value"
                type={period === "date" ? "date" : period === "month" ? "month" : "number"}
                value={value}
                onChange={(event) => setValue(event.target.value)}
              />
            </div>
          )}
          {period === "custom" && (
            <>
              <div className="space-y-2">
                <Label htmlFor="report-start">Start date</Label>
                <Input id="report-start" type="date" value={value} onChange={(event) => setValue(event.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="report-end">End date</Label>
                <Input id="report-end" type="date" value={endValue} onChange={(event) => setEndValue(event.target.value)} />
              </div>
            </>
          )}
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" disabled={!report} onClick={() => runExport("excel")}>
            <Download className="mr-2 h-4 w-4" />
            Export to Excel
          </Button>
          <Button type="button" variant="outline" disabled={!report} onClick={() => runExport("pdf")}>
            <FileText className="mr-2 h-4 w-4" />
            Export to PDF
          </Button>
        </div>
      </div>

      {!report && (
        <p role="alert" className="text-sm text-red-600">Select a valid period.</p>
      )}
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      {report && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {[
              ["Total sales", money(report.summary.sales)],
              ["Admin fees", money(report.summary.adminFees)],
              ["Profit", money(report.summary.profit)],
              ["Orders", report.summary.orders.toLocaleString()],
              ["Units sold", report.summary.units.toLocaleString()],
            ].map(([label, amount]) => (
              <Card key={label} className="p-4">
                <p className="text-sm text-gray-500">{label}</p>
                <p className="text-2xl font-semibold">{amount}</p>
              </Card>
            ))}
          </div>
          {(report.summary.noCost > 0 || report.summary.unpriced > 0) && (
            <p className="text-sm text-gray-500">
              Profit = sales minus purchase cost and any marketplace admin fee (entered per sale).
              {report.summary.noCost > 0 && ` ${report.summary.noCost} sales without a purchase cost are excluded from profit.`}
              {report.summary.unpriced > 0 && ` ${report.summary.unpriced} sales without a price are excluded.`}
            </p>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            <ReportTable
              title="Best selling products"
              empty="No sales in this period."
              rows={report.best}
              columns={[
                { label: "Product", render: (r) => r.name },
                { label: "Units", render: (r) => r.units.toLocaleString() },
                { label: "Sales", render: (r) => money(r.revenue) },
                { label: "Profit", render: (r) => money(r.profit) },
              ]}
            />
            <ReportTable
              title="Worst performing products"
              empty="No products found."
              rows={report.worst}
              columns={[
                { label: "Product", render: (r) => r.name },
                { label: "Units", render: (r) => r.units.toLocaleString() },
                { label: "Sales", render: (r) => money(r.revenue) },
                { label: "Profit", render: (r) => money(r.profit) },
              ]}
            />
            <ReportTable
              title="Best customers"
              empty="No customer sales in this period."
              rows={report.customers}
              columns={[
                { label: "Customer", render: (r) => r.name },
                { label: "Orders", render: (r) => r.orders.toLocaleString() },
                { label: "Units", render: (r) => r.units.toLocaleString() },
                { label: "Sales", render: (r) => money(r.revenue) },
              ]}
            />
            <ReportTable
              title="Most frequent suppliers"
              empty="No supplier stock-ins in this period."
              rows={report.suppliers}
              columns={[
                { label: "Supplier", render: (r) => r.name },
                { label: "Orders", render: (r) => r.orders.toLocaleString() },
                { label: "Units", render: (r) => r.units.toLocaleString() },
                { label: "Spend", render: (r) => money(r.spend) },
              ]}
            />
            <ReportTable
              title="Items that need top up"
              empty="All products are well stocked."
              rows={report.lowStock}
              columns={[
                { label: "Product", render: (r) => r.name },
                { label: "In stock", render: (r) => r.quantity.toLocaleString() },
                { label: "Minimum", render: (r) => r.min.toLocaleString() },
              ]}
            />
          </div>

          <ReportTable
            title="Items missing details"
            empty="All products have complete details."
            rows={report.missing}
            columns={[
              { label: "Product", render: (r) => r.name },
              { label: "Missing", render: (r) => r.missing.join(", ") },
            ]}
          />
          <p className="text-sm text-gray-500">
            Stock and product detail sections reflect current data, not the selected period.
          </p>
        </>
      )}
    </div>
  );
}
