```javascript
const API_URL =
  import.meta.env.VITE_API_URL || "https://base44sanmak2.onrender.com";

console.log("StockFlow API URL:", API_URL);

// --------------------------------------
// CENTRAL API REQUEST FUNCTION
// --------------------------------------

export async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  let data = null;

  if (response.status !== 204) {
    const text = await response.text();

    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      throw new Error(
        `Invalid API response. HTTP status: ${response.status}`
      );
    }
  }

  if (!response.ok) {
    throw new Error(
      data?.message || `API error: ${response.status}`
    );
  }

  return data;
}

// --------------------------------------
// GENERIC ENTITY API
// --------------------------------------

function createEntityApi(endpoint) {
  return {
    // GET ALL RECORDS
    getAll: () =>
      apiRequest(`/api/${endpoint}`),

    // GET RECORDS WITH FILTERS / SORT / LIMIT
    list: (options = {}) => {
      const params = new URLSearchParams();

      if (options.sort) {
        params.set("sort", options.sort);
      }

      if (options.limit) {
        params.set("limit", String(options.limit));
      }

      if (options.filter) {
        params.set("filter", JSON.stringify(options.filter));
      }

      const query = params.toString();

      return apiRequest(
        `/api/${endpoint}${query ? `?${query}` : ""}`
      );
    },

    // GET ONE RECORD
    get: (id) =>
      apiRequest(`/api/${endpoint}/${id}`),

    // CREATE RECORD
    create: (data) =>
      apiRequest(`/api/${endpoint}`, {
        method: "POST",
        body: JSON.stringify(data),
      }),

    // UPDATE RECORD
    update: (id, data) =>
      apiRequest(`/api/${endpoint}/${id}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),

    // DELETE RECORD
    delete: (id) =>
      apiRequest(`/api/${endpoint}/${id}`, {
        method: "DELETE",
      }),

    // COUNT RECORDS
    count: () =>
      apiRequest(`/api/${endpoint}/count`),
  };
}

// --------------------------------------
// DATABASE API
// --------------------------------------

export const db = {
  entities: {
    Supplier: createEntityApi("suppliers"),
    SupplierCategory: createEntityApi("supplier_categories"),
    Product: createEntityApi("products"),
    ProductCategory: createEntityApi("product_categories"),
    Customer: createEntityApi("customers"),
  },
};
```