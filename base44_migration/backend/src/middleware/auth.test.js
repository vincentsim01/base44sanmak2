import { strict as assert } from "node:assert";
import { test } from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import { authenticateApiRequest, restrictUserAccess } from "./auth.js";

test("product reads are public without exposing supplier fields or other resources", async () => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-secret";
  const app = express();
  app.locals.pool = {
    query: async () => ({ rows: [{ id: "admin", role: "admin", is_active: true }] }),
  };
  app.use("/api", authenticateApiRequest, restrictUserAccess);
  app.get("/api/products", (req, res) => res.json([{ name: "Product", supplier: "Private", variants: [{ supplier: "Private" }] }]));
  app.get("/api/products/:id", (req, res) => res.json({ id: req.params.id, supplier: "Private" }));
  app.post("/api/products", (req, res) => res.sendStatus(204));
  app.get("/api/suppliers", (req, res) => res.sendStatus(204));
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;

  try {
    let response = await fetch(`${base}/products`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), [{ name: "Product", variants: [{}] }]);

    response = await fetch(`${base}/products`, { method: "HEAD" });
    assert.equal(response.status, 200);

    for (const id of ["p1", "count"]) {
      response = await fetch(`${base}/products/${id}`);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { id });
    }

    for (const [path, method] of [["/products", "POST"], ["/suppliers", "GET"], ["/products/p1/variants", "GET"]]) {
      response = await fetch(`${base}${path}`, { method });
      assert.equal(response.status, 401);
    }

    response = await fetch(`${base}/products`, { headers: { Authorization: "Bearer invalid" } });
    assert.equal(response.status, 401);

    const token = jwt.sign({ id: "admin" }, process.env.JWT_SECRET);
    response = await fetch(`${base}/products`, { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(response.status, 200);
    assert.equal((await response.json())[0].supplier, "Private");
  } finally {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});
