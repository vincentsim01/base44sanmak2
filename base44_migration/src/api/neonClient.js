
const API_URL =
  import.meta.env.VITE_API_URL || "http://localhost:3000";

console.log("StockFlow API URL:", API_URL);

// Central API request function
export async function apiRequest(path, options = {}) {
  const token = localStorage.getItem("stockflow_token");

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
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

// Database API methods
export const db = {
  entities: {
    Supplier: {
      list: () => apiRequest("/api/suppliers"),

      get: (id) =>
        apiRequest(`/api/suppliers/${id}`),

      create: (data) =>
        apiRequest("/api/suppliers", {
          method: "POST",
          body: JSON.stringify(data),
        }),

      update: (id, data) =>
        apiRequest(`/api/suppliers/${id}`, {
          method: "PATCH",
          body: JSON.stringify(data),
        }),

      delete: (id) =>
        apiRequest(`/api/suppliers/${id}`, {
          method: "DELETE",
        }),
    },

    SupplierCategory: {
      list: () =>
        apiRequest("/api/supplier_categories"),

      get: (id) =>
        apiRequest(`/api/supplier_categories/${id}`),

      create: (data) =>
        apiRequest("/api/supplier_categories", {
          method: "POST",
          body: JSON.stringify(data),
        }),

      update: (id, data) =>
        apiRequest(`/api/supplier_categories/${id}`, {
          method: "PATCH",
          body: JSON.stringify(data),
        }),

      delete: (id) =>
        apiRequest(`/api/supplier_categories/${id}`, {
          method: "DELETE",
        }),
    },
  },
};
