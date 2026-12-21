// const API_URL = 'http://localhost:3000';
//   import.meta.env.VITE_API_URL || 'https://base44sanmak2.onrender.com';

const API_URL = 'http://localhost:3000';

// --------------------------------------
// AUTHENTICATION HEADERS
// --------------------------------------

function getHeaders(customHeaders = {}) {
  const token = localStorage.getItem('stockflow_token');

  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...customHeaders,
  };
}

// --------------------------------------
// API REQUEST HELPER
// --------------------------------------

export async function apiRequest(endpoint, options = {}) {
  let response;

  try {
    response = await fetch(`${API_URL}${endpoint}`, {
      ...options,
      headers: getHeaders(options.headers),
    });
  } catch (error) {
    console.error('NETWORK ERROR:', endpoint, error);
    throw error;
  }

  const text = await response.text();

  let data = null;

  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    console.error('API ERROR:', {
      endpoint,
      status: response.status,
      response: data,
    });

    // Remove expired or invalid login session
    if (response.status === 401 && endpoint !== '/api/auth/login') {
      localStorage.removeItem('stockflow_token');

      window.dispatchEvent(new Event('stockflow:unauthorized'));
    }

    throw new Error(
      data?.message || data?.error || `API request failed (${response.status})`
    );
  }

  return data;
}

// --------------------------------------
// GENERIC ENTITY FUNCTIONS
// --------------------------------------

function createEntity(table) {
  return {
    // GET ALL RECORDS
    list: async (sort = '-created_date', limit) => {
      const params = new URLSearchParams();

      if (sort) params.set('sort', sort);
      if (limit) params.set('limit', limit);

      const query = params.toString();

      return apiRequest(`/api/${table}${query ? `?${query}` : ''}`);
    },

    // GET FILTERED RECORDS
    filter: async (filters = {}, sort, limit) => {
      const params = new URLSearchParams();

      params.set('filter', JSON.stringify(filters));

      if (sort) params.set('sort', sort);
      if (limit) params.set('limit', limit);

      return apiRequest(`/api/${table}?${params.toString()}`);
    },

    // GET ONE RECORD
    get: async (id) => {
      return apiRequest(`/api/${table}/${encodeURIComponent(id)}`);
    },

    // CREATE RECORD
    create: async (data) => {
      return apiRequest(`/api/${table}`, {
        method: 'POST',
        body: JSON.stringify(data),
      });
    },

    // UPDATE RECORD
    update: async (id, data) => {
      return apiRequest(`/api/${table}/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      });
    },

    // DELETE RECORD
    delete: async (id) => {
      return apiRequest(`/api/${table}/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
    },

    // COUNT RECORDS
    count: async () => {
      return apiRequest(`/api/${table}/count`);
    },
  };
}

// --------------------------------------
// PRODUCT ENTITY
// --------------------------------------

const Product = {
  ...createEntity('products'),

  // CREATE PARENT PRODUCT WITH VARIANTS
  create: async (data) => {
    return apiRequest('/api/products', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  // GET PARENT PRODUCT + VARIANTS
  get: async (id) => {
    return apiRequest(`/api/products/${encodeURIComponent(id)}`);
  },

  // UPDATE PARENT PRODUCT + VARIANTS
  update: async (id, data) => {
    return apiRequest(`/api/products/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },
};

// --------------------------------------
// PRODUCT VARIANT ENTITY
// --------------------------------------

const ProductVariant = {
  ...createEntity('product_variants'),

  // ADD VARIANT TO EXISTING PRODUCT
  create: async (productId, data) => {
    return apiRequest(
      `/api/products/${encodeURIComponent(productId)}/variants`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    );
  },

  // UPDATE VARIANT
  update: async (id, data) => {
    return apiRequest(`/api/product-variants/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  // DELETE VARIANT
  delete: async (id) => {
    return apiRequest(`/api/product-variants/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },
};

// --------------------------------------
// STOCK MOVEMENT ENTITY
// --------------------------------------

const StockMovement = {
  ...createEntity('stock_movements'),

  // CREATE MOVEMENT
  create: async (data) => {
    return apiRequest('/api/stock_movements', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  // UPDATE MOVEMENT
  update: async (id, data) => {
    return apiRequest(`/api/stock_movements/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  },

  // DELETE AND REVERSE MOVEMENT
  delete: async (id) => {
    return apiRequest(
      `/api/stock_movements/${encodeURIComponent(id)}/reverse`,
      {
        method: 'DELETE',
      }
    );
  },
};

// --------------------------------------
// DATABASE ENTITIES
// --------------------------------------

export const db = {
  entities: {
    Product,
    ProductVariant,
    StockMovement,

    Supplier: createEntity('suppliers'),
    Warehouse: createEntity('warehouses'),
    Customer: createEntity('customers'),

    SupplierCategory: createEntity('supplier_categories'),
    ProductCategory: createEntity('product_categories'),

    ProductSupplier: createEntity('product_suppliers'),
    ContactMessage: {
      // Submit a message (public)
      create: async (data) => {
        return apiRequest('/api/contact', {
          method: 'POST',
          body: JSON.stringify(data),
        });
      },

      // Retrieve all messages (admin)
      list: async () => {
        return apiRequest('/api/contact');
      },

      // Retrieve one message (admin)
      get: async (id) => {
        return apiRequest(`/api/contact/${encodeURIComponent(id)}`);
      },

      // Update status or admin notes (admin)
      update: async (id, data) => {
        return apiRequest(`/api/contact/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify(data),
        });
      },

      // Delete message (admin)
      delete: async (id) => {
        return apiRequest(`/api/contact/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        });
      },
    },
  },
};

// --------------------------------------
// EXPORT API URL
// --------------------------------------

export { API_URL };
