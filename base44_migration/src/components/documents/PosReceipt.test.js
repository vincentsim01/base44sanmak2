import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createServer } from "vite";

test("prints the completed sale with server prices and preserves customer visibility", async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: "custom" });
  const originalWindow = globalThis.window;
  try {
    const { printPosReceipt } = await server.ssrLoadModule("/src/components/documents/PosReceipt.jsx");
    const sale = {
      receipt_number: "POS<&",
      customer_name: "Customer<&",
      items: [{ product_name: "<Socks>", color: "Blue", sku: "S1", quantity: 2, unit_price: 15000, subtotal: 30000 }],
      subtotal: 30000,
      discount: 2000,
      total: 28000,
      payment_method: "cash",
      amount_paid: 50000,
      change_amount: 22000,
    };
    let html = "";
    let printed = 0;
    let printAgain;
    const popup = {
      document: {
        open() {},
        write(value) { html = value; },
        close() {},
        getElementById() { return { addEventListener(_event, handler) { printAgain = handler; } }; },
      },
      focus() {},
      print() { printed++; },
      close() {},
    };
    globalThis.window = { open: () => popup };
    printPosReceipt(sale, true);
    assert.match(html, /POS&lt;&amp;/);
    assert.match(html, /&lt;Socks&gt;/);
    assert.match(html, /Customer&lt;&amp;/);
    for (const amount of ["15.000", "30.000", "2.000", "28.000", "50.000", "22.000"]) {
      assert.ok(html.includes(amount), `Missing amount ${amount}`);
    }
    assert.equal(printed, 1);
    printAgain();
    assert.equal(printed, 2);

    printPosReceipt(sale, false);
    assert.doesNotMatch(html, /Customer&lt;&amp;/);
    globalThis.window.open = () => null;
    assert.throws(() => printPosReceipt(sale, true), /blocked/);
    assert.throws(() => printPosReceipt({ ...sale, items: [] }, true), /complete receipt details/);
  } finally {
    globalThis.window = originalWindow;
    await server.close();
  }
});
