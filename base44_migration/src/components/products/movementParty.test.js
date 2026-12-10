import { strict as assert } from "node:assert";
import { test } from "node:test";
import { resolveMovementParty } from "./movementParty.js";

test("selects an existing party or leaves it blank without creating a record", async () => {
  const party = { id: "1", name: "Existing" };
  const entity = { create: () => assert.fail("Unexpected creation") };
  assert.equal(await resolveMovementParty("none", "", [party], entity, "supplier"), null);
  assert.equal(await resolveMovementParty("existing:1", "", [party], entity, "customer"), party);
  await assert.rejects(resolveMovementParty("existing:missing", "", [party], entity, "customer"), /no longer available/);
});

test("creates a named party and propagates creation failures", async () => {
  const entity = { create: async (data) => ({ id: "2", ...data }) };
  assert.deepEqual(await resolveMovementParty("new", " New supplier ", [], entity, "supplier"), { id: "2", name: "New supplier" });
  await assert.rejects(resolveMovementParty("new", "  ", [], entity, "supplier"), /enter a supplier name/);
  await assert.rejects(resolveMovementParty("new", "New customer", [], { create: async () => { throw new Error("offline"); } }, "customer"), /offline/);
});
