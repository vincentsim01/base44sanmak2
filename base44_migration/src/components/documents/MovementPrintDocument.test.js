import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createServer } from "vite";

test("print document includes the logo and safely rendered movement data", async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: "custom" });
  const originalWindow = globalThis.window;
  try {
    const { printMovementDocument } = await server.ssrLoadModule("/src/components/documents/MovementPrintDocument.jsx");
    let html = "";
    let printed = 0;
    let printHandler;
    const logoError = { hidden: true };
    const image = { complete: true, naturalWidth: 640 };
    const printButton = { disabled: true, addEventListener(_event, handler) { printHandler = handler; } };
    const popup = {
      document: {
        open() {},
        write(value) { html = value; },
        close() {},
        getElementById(id) {
          return id === "print-movement"
            ? printButton
            : logoError;
        },
        querySelector() { return image; },
      },
      focus() {},
      print() { printed++; },
      close() {},
    };
    globalThis.window = { open: () => popup, location: { href: "http://localhost:5173/Movements" } };
    printMovementDocument([
      { type: "inbound", product_name: "<Socks>", quantity: 2, purchase_price: 15000 },
      { type: "outbound", product_name: "Other", quantity: -1, sale_price: 10000 },
    ], "REF<&", "IDR");
    assert.match(html, /movement-print-logo\.png/);
    assert.match(html, /&lt;Socks&gt;/);
    assert.match(html, /REF&lt;&amp;/);
    assert.match(html, /Stock In/);
    assert.match(html, /Stock Out/);
    assert.match(html, /30,000/);
    assert.equal(printed, 1);
    assert.equal(printButton.disabled, false);
    printHandler();
    assert.equal(printed, 2);

    image.naturalWidth = 0;
    printButton.disabled = true;
    printMovementDocument([{ type: "inbound", quantity: 1 }], null, "IDR");
    assert.equal(logoError.hidden, false);
    assert.equal(printButton.disabled, true);
    assert.equal(printed, 2);
    globalThis.window.open = () => null;
    assert.throws(() => printMovementDocument([], null, "IDR"), /blocked/);
  } finally {
    globalThis.window = originalWindow;
    await server.close();
  }
});
