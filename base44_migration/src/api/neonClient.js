
const API_URL = (
  import.meta.env.VITE_API_URL ||
  "http://localhost:3000" || "https://base44sanmak2.onrender.com/api/suppliers"
).replace(/\/+$/, "");

// ========================================
// API REQUEST
// ========================================

export async function apiRequest(path, options = {}) {
  // const token = localStorage.getItem("stockflow_token");

  const headers = {
    Accept: "application/json",
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...options.headers,
  };

  // if (token) {
  //   headers.Authorization = `Bearer ${token}`;
  // }

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });

  const text = await response.text();

  let payload = null;

  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = { message: text };
  }

  if (!response.ok) {
    throw new Error(
      payload?.message ||
      payload?.error ||
      `Request failed (${response.status})`
    );
  }

  return payload;
}

// ========================================
// DATABASE TABLES
// ========================================

const ENTITY_TABLES = {
  Product: "products",
  ProductCategory: "product_categories",

  Supplier: "suppliers",
  SupplierCategory: "supplier_categories",

  ProductSupplier: "product_suppliers",

  Customer: "customers",
  StockMovement: "stock_movements",
  CustomerTransaction: "customer_transactions",
  WarehouseZone: "warehouse_zones",
};

const entityPath = (name) => {
  return `/api/${ENTITY_TABLES[name]}`;
};

const clean = (obj = {}) => {
  return Object.fromEntries(
    Object.entries(obj).filter(([, value]) => value !== undefined)
  );
};

// ========================================
// GENERIC ENTITY FUNCTIONS
// ========================================

function createEntity(name) {
  const path = entityPath(name);

  return {
    async list(sort, limit) {
      const opts =
        typeof sort === "object" && sort
          ? sort
          : { sort, limit };

      const params = new URLSearchParams();

      if (opts.sort) params.set("sort", opts.sort);
      if (opts.limit) params.set("limit", opts.limit);

      const query = params.toString();

      return apiRequest(
        query ? `${path}?${query}` : path
      );
    },

    async filter(query = {}, sort, limit) {
      const opts =
        typeof sort === "object" && sort
          ? sort
          : { sort, limit };

      const params = new URLSearchParams();

      params.set("filter", JSON.stringify(clean(query)));

      if (opts.sort) params.set("sort", opts.sort);
      if (opts.limit) params.set("limit", opts.limit);

      return apiRequest(`${path}?${params.toString()}`);
    },

    async get(id) {
      return apiRequest(
        `${path}/${encodeURIComponent(id)}`
      );
    },

    async count(query = {}) {
      const params = new URLSearchParams();

      params.set("filter", JSON.stringify(clean(query)));

      const result = await apiRequest(
        `${path}/count?${params.toString()}`
      );

      return result.count;
    },

    async create(values) {
      return apiRequest(path, {
        method: "POST",
        body: JSON.stringify(clean(values)),
      });
    },

    async bulkCreate(rows) {
      return apiRequest(`${path}/bulk`, {
        method: "POST",
        body: JSON.stringify((rows || []).map(clean)),
      });
    },

    async update(id, values) {
      return apiRequest(
        `${path}/${encodeURIComponent(id)}`,
        {
          method: "PATCH",
          body: JSON.stringify(clean(values)),
        }
      );
    },

    async updateMany(query, values) {
      return apiRequest(`${path}/bulk`, {
        method: "PATCH",
        body: JSON.stringify({
          filter: clean(query),
          data: clean(values?.$set || values),
        }),
      });
    },

    async delete(id) {
      return apiRequest(
        `${path}/${encodeURIComponent(id)}`,
        {
          method: "DELETE",
        }
      );
    },

    async deleteMany(query = {}) {
      return apiRequest(`${path}/bulk`, {
        method: "DELETE",
        body: JSON.stringify({
          filter: clean(query),
        }),
      });
    },
  };
}

// ========================================
// EXPORT DATABASE
// ========================================

export const db = {
  entities: Object.fromEntries(
    Object.keys(ENTITY_TABLES).map((name) => [
      name,
      createEntity(name),
    ])
  ),
};
