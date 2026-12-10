import { strict as assert } from "node:assert";
import { test } from "node:test";
import { exportToExcel } from "../lib/excelExport.js";
import { buildMovementExportRows } from "./movementExport.js";

test("exports movement values as IDR numbers and preserves missing values", () => {
  const rows = buildMovementExportRows([
    {
      product_name: "Product & Co", variant_color: "Blue", variant_sku: "001",
      type: "inbound", unit_price: 6.8, quantity: 2, supplier_name: "Supplier",
      created_date: new Date(2026, 1, 3, 12).toISOString(),
    },
    { type: "outbound", purpose: "sale", sale_price: 0, quantity: -3, customer_name: "Customer" },
    { type: "outbound", quantity: null, created_date: "invalid" },
  ]);
  assert.deepEqual(rows[0], {
    Product: "Product & Co", Variant: "Blue", SKU: "001", Movement: "Stock In",
    Quantity: 2, "Price / unit (IDR)": 17000, "Total Spend (IDR)": 34000,
    "Total Received / Sold (IDR)": 34000, Purpose: "", "Supplier / Vendor": "Supplier",
    Customer: "", Destination: "", Reference: "", Date: "2026-02-03", Notes: "",
  });
  assert.equal(rows[1]["Price / unit (IDR)"], 0);
  assert.equal(rows[1]["Total Received / Sold (IDR)"], 0);
  assert.equal(rows[1]["Total Spend (IDR)"], null);
  assert.equal(rows[1].Movement, "Stock Out");
  assert.equal(rows[2].Quantity, "");
  assert.equal(rows[2].Date, "");
  assert.equal(rows[2]["Price / unit (IDR)"], null);
});

test("Excel download contains typed numbers and escaped movement text", async (t) => {
  let blob;
  let clicked = false;
  const link = { click: () => { clicked = true; } };
  const originalDocument = globalThis.document;
  globalThis.document = {
    createElement: () => link,
    body: { appendChild: () => {}, removeChild: () => {} },
  };
  t.mock.method(URL, "createObjectURL", (value) => { blob = value; return "blob:test"; });
  t.mock.method(URL, "revokeObjectURL", () => {});

  try {
    const rows = buildMovementExportRows([{ product_name: "=A&B", type: "inbound", purchase_price: 12500, quantity: 2 }]);
    exportToExcel([{ name: "Stock Movements", rows }], "movements.xls");
    const xml = await blob.text();
    assert.equal(link.download, "movements.xls");
    assert.equal(clicked, true);
    assert.match(xml, /ss:Type="String">=A&amp;B<\/Data>/);
    assert.match(xml, /ss:Type="Number">25000<\/Data>/);
  } finally {
    globalThis.document = originalDocument;
  }
});
