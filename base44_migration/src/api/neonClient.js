
const API_URL =
  import.meta.env.VITE_API_URL || "http://localhost:3000";

console.log("StockFlow API URL:", API_URL);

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
      throw new Error(`Invalid API response. HTTP status: ${response.status}`);
    }
  }

  if (!response.ok) {
    throw new Error(data?.message || `API error: ${response.status}`);
  }

  return data;
}

function createEntityApi(endpoint) {
  return {
    list: () => apiRequest(`/api/${endpoint}`),
    get: (id) => apiRequest(`/api/${endpoint}/${id}`),
    create: (data) =>
      apiRequest(`/api/${endpoint}`, {
        method: "POST",
        body: JSON.stringify(data),
      }),
    update: (id, data) =>
      apiRequest(`/api/${endpoint}/${id}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      }),
    delete: (id) =>
      apiRequest(`/api/${endpoint}/${id}`, {
        method: "DELETE",
      }),
  };
}

export const db = {
  entities: {
    Supplier: createEntityApi("suppliers"),
    SupplierCategory: createEntityApi("supplier_categories"),
    Customer: createEntityApi("customers"),
  },
};
