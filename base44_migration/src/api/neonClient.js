
const API_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:3000"
).replace(/\/$/, "");

async function apiRequest(endpoint, options = {}) {
  const response = await fetch(`${API_URL}/api/${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  const text = await response.text();

  let result = null;

  try {
    result = text ? JSON.parse(text) : null;
  } catch {
    result = text;
  }

  if (!response.ok) {
    throw new Error(
      result?.message || result || `Request failed: ${response.status}`
    );
  }

  return result;
}

function createEntity(endpoint) {
  return {
    list: (params = {}) => {
      const query = new URLSearchParams();

      if (params.sort) query.set("sort", params.sort);
      if (params.limit) query.set("limit", params.limit);
      if (params.filter) query.set("filter", JSON.stringify(params.filter));

      const suffix = query.toString() ? `?${query}` : "";

      return apiRequest(`${endpoint}${suffix}`);
    },

    get: (id) => apiRequest(`${endpoint}/${id}`),

    create: (data) =>
      apiRequest(endpoint, {
        method: "POST",
        body: JSON.stringify(data),
      }),

    update: (id, data) =>
      apiRequest(`${endpoint}/${id}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),

    delete: (id) =>
      apiRequest(`${endpoint}/${id}`, {
        method: "DELETE",
      }),
  };
}

export const db = {
  entities: {
    Product: createEntity("products"),
    ProductCategory: createEntity("product_categories"),
    Supplier: createEntity("suppliers"),
    SupplierCategory: createEntity("supplier_categories"),
    ProductSupplier: createEntity("product_suppliers"),
    Customer: createEntity("customers"),
    StockMovement: {
      ...createEntity("stock_movements"),
      deleteAndReverse: (id) =>
        apiRequest(`stock_movements/${encodeURIComponent(id)}/reverse`, {
          method: "DELETE",
        }),
    },
  },
};
