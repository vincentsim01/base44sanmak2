import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createServer } from "vite";

test("POS prefers an active Front Shop and falls back to Main Warehouse", async () => {
  const server = await createServer({ server: { middlewareMode: true }, appType: "custom" });
  try {
    const { getDefaultPosWarehouse } = await server.ssrLoadModule("/src/pages/POS.jsx");
    const main = { id: "main", name: "Main Warehouse", is_active: true };
    const front = { id: "front", name: " Front Shop ", is_active: true };
    assert.equal(getDefaultPosWarehouse([main, front]), "front");
    assert.equal(getDefaultPosWarehouse([main]), "main");
    assert.equal(getDefaultPosWarehouse([main, { ...front, is_active: false }]), "main");
    assert.equal(getDefaultPosWarehouse([{ ...main, is_active: false }]), "");
    assert.equal(getDefaultPosWarehouse([]), "");
  } finally {
    await server.close();
  }
});
