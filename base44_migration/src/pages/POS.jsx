import { useEffect, useMemo, useState } from 'react';

import {
  Search,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  Receipt,
  RefreshCw,
  Package,
  X,
  Palette,
} from 'lucide-react';

import { apiRequest } from '@/api/neonClient';
import { useAuth } from '@/lib/AuthContext';
import { applyAdminFee, getMarketplace, parseAdminFeePercent } from '@/lib/marketplaces';
import {
  formatRupiah,
  printPosReceipt,
  validateReceipt,
} from '@/components/documents/PosReceipt';
import WarehouseSelect, {
  useWarehouses,
  warehouseQuantity,
} from '@/components/products/WarehouseSelect';

export function getDefaultPosWarehouse(warehouses) {
  const active = warehouses.filter(
    (warehouse) => warehouse.is_active !== false
  );

  const findByName = (name) =>
    active.find((warehouse) => warehouse.name?.trim().toLowerCase() === name);

  return findByName('front shop')?.id || findByName('main warehouse')?.id || '';
}

function getProductList(response) {
  if (Array.isArray(response)) return response;
  if (Array.isArray(response?.data)) return response.data;
  if (Array.isArray(response?.products)) return response.products;
  if (Array.isArray(response?.rows)) return response.rows;
  return [];
}

function getSellableProducts(products, warehouseId) {
  return products.flatMap((product) => {
    const variants = Array.isArray(product.variants)
      ? product.variants.filter(
          (variant) =>
            variant.archived_at == null && variant.status !== 'deleted'
        )
      : [];

    if (variants.length > 0) {
      return variants.map((variant) => ({
        cart_key: `variant-${variant.id}`,

        product_id: String(product.id),
        variant_id: String(variant.id),

        name: product.name || 'Unnamed Product',
        color: variant.color || 'Default',

        sku: variant.sku || product.sku || '',

        unit_price: Number(variant.unit_price ?? product.unit_price) || 0,

        quantity: Number(warehouseQuantity(variant, warehouseId)) || 0,

        image_url: variant.image_url || product.image_url || '',

        category: product.category || '',
        brand: product.brand || '',

        status: variant.status || product.status || 'active',
      }));
    }

    return [
      {
        cart_key: `product-${product.id}`,

        product_id: String(product.id),
        variant_id: null,

        name: product.name || 'Unnamed Product',
        color: 'Default',

        sku: product.sku || '',

        unit_price: Number(product.unit_price) || 0,

        quantity: Number(product.quantity) || 0,

        image_url: product.image_url || '',

        category: product.category || '',
        brand: product.brand || '',

        status: product.status || 'active',
      },
    ];
  });
}

export default function POS() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [products, setProducts] = useState([]);
  const [cart, setCart] = useState([]);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');

  const [loadingProducts, setLoadingProducts] = useState(true);
  const [checkingOut, setCheckingOut] = useState(false);

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [lastReceipt, setLastReceipt] = useState(null);
  const [receiptError, setReceiptError] = useState('');

  const [customerName, setCustomerName] = useState('Walk-in Customer');
  const [adminFeePercent, setAdminFeePercent] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cash');

  const [amountPaid, setAmountPaid] = useState('');
  const [discount, setDiscount] = useState('0');

  const [selectedProduct, setSelectedProduct] = useState(null);

  const [warehouseId, setWarehouseId] = useState('');

  const warehousesQuery = useWarehouses();

  const warehouseReady =
    warehousesQuery.isSuccess &&
    (warehousesQuery.data || []).some(
      (warehouse) =>
        String(warehouse.id) === String(warehouseId) &&
        warehouse.is_active !== false
    );

  useEffect(() => {
    if (warehousesQuery.isSuccess) {
      const defaultId = getDefaultPosWarehouse(warehousesQuery.data || []);

      setWarehouseId((current) => current || defaultId);
    }
  }, [warehousesQuery.data, warehousesQuery.isSuccess]);

  const changeWarehouse = (nextId) => {
    if (String(nextId) === String(warehouseId)) return;

    setWarehouseId(nextId);
    setCart([]);
    setSelectedProduct(null);
    setError('');
  };

  // LOAD PRODUCTS
  const loadProducts = async () => {
    setLoadingProducts(true);
    setError('');

    try {
      const result = await apiRequest('/api/products');
      setProducts(getProductList(result));
    } catch (err) {
      setError(err.message || 'Unable to connect to server.');
    } finally {
      setLoadingProducts(false);
    }
  };

  useEffect(() => {
    loadProducts();
  }, []);

  // SELLABLE PRODUCTS AND VARIANTS
  const sellableItems = useMemo(
    () => getSellableProducts(products, warehouseId),
    [products, warehouseId]
  );

  // CATEGORIES
  const categories = useMemo(() => {
    const values = sellableItems.map((item) => item.category).filter(Boolean);

    return ['All', ...new Set(values)];
  }, [sellableItems]);

  // SEARCH
  const filteredItems = useMemo(() => {
    return sellableItems.filter((item) => {
      const searchText = search.toLowerCase().trim();

      const matchesSearch =
        item.name.toLowerCase().includes(searchText) ||
        item.sku.toLowerCase().includes(searchText) ||
        item.color.toLowerCase().includes(searchText) ||
        item.brand.toLowerCase().includes(searchText);

      const matchesCategory = category === 'All' || item.category === category;

      return matchesSearch && matchesCategory && item.status === 'active';
    });
  }, [sellableItems, search, category]);

  // CART TOTALS
  const marketplaceFee = getMarketplace(customerName)
    ? parseAdminFeePercent(adminFeePercent)
    : null;
  const cartPrice = (item) =>
    Math.round(applyAdminFee(item.unit_price, marketplaceFee));

  const subtotal = cart.reduce(
    (sum, item) => sum + cartPrice(item) * item.quantity,
    0
  );

  const discountValue = Math.max(0, Number(discount) || 0);
  const total = Math.max(0, subtotal - discountValue);
  const paid = Math.max(0, Number(amountPaid) || 0);
  const change = Math.max(0, paid - total);

  // ADD TO CART
  const addToCart = (item) => {
    setError('');
    setSuccess('');

    if (!warehouseReady) {
      setError('Select an available warehouse before adding products.');
      return;
    }

    const parent = products.find(
      (product) => String(product.id) === String(item.product_id)
    );

    if (!parent) {
      setError('Product not found. Please refresh products.');
      return;
    }

    const parentVariants = Array.isArray(parent.variants)
      ? parent.variants.filter(
          (variant) =>
            variant.archived_at == null && variant.status !== 'deleted'
        )
      : [];

    if (parentVariants.length > 0) {
      const validVariant = parentVariants.find(
        (variant) => String(variant.id) === String(item.variant_id)
      );

      if (!item.variant_id || !validVariant) {
        setError('Invalid product variant. Please select the color again.');
        return;
      }
    } else if (item.variant_id) {
      setError(
        'This product no longer has that variant. Please refresh products.'
      );
      return;
    }

    if (item.quantity <= 0) {
      setError(`${item.name} (${item.color}) is out of stock.`);
      return;
    }

    setCart((currentCart) => {
      const existing = currentCart.find(
        (cartItem) => cartItem.cart_key === item.cart_key
      );

      if (existing) {
        if (existing.quantity >= item.quantity) {
          setError(`Not enough stock for ${item.name} (${item.color}).`);
          return currentCart;
        }

        return currentCart.map((cartItem) =>
          cartItem.cart_key === item.cart_key
            ? {
                ...cartItem,
                quantity: cartItem.quantity + 1,
              }
            : cartItem
        );
      }

      return [
        ...currentCart,
        {
          cart_key: item.cart_key,
          product_id: String(item.product_id),
          variant_id: item.variant_id ? String(item.variant_id) : null,

          name: item.name,
          color: item.color,
          sku: item.sku,

          unit_price: item.unit_price,
          quantity: 1,
          available_stock: item.quantity,
        },
      ];
    });

    setSelectedProduct(null);
  };

  // UPDATE CART QUANTITY
  const updateQuantity = (cartKey, amount) => {
    setError('');

    setCart((currentCart) =>
      currentCart
        .map((item) => {
          if (item.cart_key !== cartKey) return item;

          const nextQuantity = item.quantity + amount;

          if (nextQuantity <= 0) return null;

          if (nextQuantity > item.available_stock) {
            setError(`Not enough stock for ${item.name} (${item.color}).`);
            return item;
          }

          return {
            ...item,
            quantity: nextQuantity,
          };
        })
        .filter(Boolean)
    );
  };

  // REMOVE ITEM
  const removeFromCart = (cartKey) => {
    setCart((currentCart) =>
      currentCart.filter((item) => item.cart_key !== cartKey)
    );
  };

  // CHECKOUT
  const handleCheckout = async () => {
    setError('');
    setSuccess('');

    if (!warehouseReady) {
      setError('Select an available warehouse before completing the sale.');
      return;
    }

    if (cart.length === 0) {
      setError('Please add at least one product.');
      return;
    }

    if (discountValue > subtotal) {
      setError('Discount cannot exceed subtotal.');
      return;
    }

    if (paid < total) {
      setError('Amount received must cover the total.');
      return;
    }

    if (discountValue < 0 || !Number.isFinite(discountValue)) {
      setError('Invalid discount amount.');
      return;
    }

    // Validate product and variant IDs against current product data.
    for (const item of cart) {
      const parent = products.find(
        (product) => String(product.id) === String(item.product_id)
      );

      if (!parent) {
        setError(`${item.name} could not be found. Please refresh products.`);
        return;
      }

      const variants = Array.isArray(parent.variants)
        ? parent.variants.filter(
            (variant) =>
              variant.archived_at == null && variant.status !== 'deleted'
          )
        : [];

      if (variants.length > 0) {
        const validVariant = variants.find(
          (variant) => String(variant.id) === String(item.variant_id)
        );

        if (!item.variant_id || !validVariant) {
          setError(
            `${item.name} has an invalid variant. Remove it and add it again.`
          );
          return;
        }

        if (validVariant.status !== 'active') {
          setError(`${item.name} (${item.color}) is not available for sale.`);
          return;
        }
      } else if (item.variant_id) {
        setError(
          `${item.name} no longer has this variant. Please refresh products.`
        );
        return;
      }

      if (
        !Number.isInteger(Number(item.quantity)) ||
        Number(item.quantity) <= 0
      ) {
        setError(`Invalid quantity for ${item.name}.`);
        return;
      }
    }

    setCheckingOut(true);

    const feeRate = getMarketplace(customerName)
      ? parseAdminFeePercent(adminFeePercent)
      : null;

    if (getMarketplace(customerName) && adminFeePercent !== '' && feeRate === null) {
      setCheckingOut(false);
      setError('Admin fee must be at least 0 and below 100 percent.');
      return;
    }

    try {
      const checkoutData = {
        customer_name: customerName.trim() || 'Walk-in Customer',
        admin_fee_percent: feeRate,

        payment_method: paymentMethod,
        amount_paid: paid,
        discount: discountValue,
        warehouse_id: warehouseId,

        items: cart.map((item) => ({
          product_id: String(item.product_id),
          variant_id: item.variant_id ? String(item.variant_id) : null,
          quantity: Number(item.quantity),
        })),

        notes: 'POS transaction',
      };

      console.log('POS checkout data:', checkoutData);

      const result = await apiRequest('/api/pos/checkout', {
        method: 'POST',
        body: JSON.stringify(checkoutData),
      });

      setReceiptError('');

      try {
        validateReceipt(result.sale);
        setLastReceipt(result.sale);
      } catch (receiptIssue) {
        setLastReceipt(null);

        const message =
          receiptIssue instanceof Error
            ? receiptIssue.message
            : 'Unknown receipt error.';

        setReceiptError(
          `Payment succeeded, but the receipt is unavailable: ${message}`
        );
      }

      const receiptNumber =
        result.receipt_number ||
        result.sale?.receipt_number ||
        result.data?.receipt_number ||
        'Sale completed';

      setSuccess(`Payment successful! Receipt: ${receiptNumber}`);

      setCart([]);
      setAmountPaid('');
      setDiscount('0');
      setCustomerName('Walk-in Customer');
      setAdminFeePercent('');

      await loadProducts();
    } catch (err) {
      setError(err.message || 'Checkout failed.');
    } finally {
      setCheckingOut(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 p-4 md:p-6">
      <div className="mx-auto max-w-[1500px]">
        {/* HEADER */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Point of Sale</h1>
            <p className="mt-1 text-sm text-slate-500">
              Select products, choose colors and process payments.
            </p>
          </div>

          <button
            onClick={loadProducts}
            disabled={loadingProducts}
            className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw
              size={16}
              className={loadingProducts ? 'animate-spin' : ''}
            />
            Refresh products
          </button>
        </div>

        {/* NOTIFICATIONS */}
        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {success && (
          <div className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
            {success}
          </div>
        )}

        {receiptError && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {receiptError}
          </div>
        )}

        {lastReceipt && (
          <div className="mb-4">
            <button
              type="button"
              onClick={() => {
                try {
                  printPosReceipt(lastReceipt, isAdmin);
                  setReceiptError('');
                } catch (err) {
                  setReceiptError(
                    err instanceof Error
                      ? err.message
                      : 'Could not open the receipt.'
                  );
                }
              }}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium hover:bg-slate-50"
            >
              Print last receipt ({lastReceipt.receipt_number})
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_420px]">
          {/* PRODUCTS */}
          <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:p-5">
            <div className="mb-4 flex items-center gap-2">
              <Search size={20} className="text-slate-500" />
              <h2 className="text-lg font-semibold text-slate-900">Products</h2>
              <span className="ml-auto text-sm text-slate-500">
                {filteredItems.length} color variants
              </span>
            </div>

            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search product, color or SKU..."
              className="mb-4 w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />

            {/* CATEGORY FILTER */}
            <div className="mb-5 flex gap-2 overflow-x-auto pb-2">
              {categories.map((item) => (
                <button
                  key={item}
                  onClick={() => setCategory(item)}
                  className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium ${
                    category === item
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>

            {/* PRODUCT GRID */}
            {loadingProducts ? (
              <div className="py-16 text-center text-sm text-slate-500">
                Loading products...
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="py-16 text-center text-sm text-slate-500">
                No products or color variants found.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
                {filteredItems.map((item) => {
                  const outOfStock = item.quantity <= 0;

                  return (
                    <button
                      key={item.cart_key}
                      onClick={() => setSelectedProduct(item)}
                      disabled={outOfStock || !warehouseReady}
                      className="overflow-hidden rounded-xl border border-slate-200 bg-white text-left transition hover:border-blue-400 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <div className="flex h-28 items-center justify-center bg-slate-100">
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt={item.name}
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <Package size={32} className="text-slate-300" />
                        )}
                      </div>

                      <div className="p-3">
                        <p className="line-clamp-2 min-h-10 text-sm font-semibold text-slate-800">
                          {item.name}
                        </p>

                        <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700">
                          <Palette size={12} />
                          {item.color}
                        </span>

                        <p className="mt-2 text-xs text-slate-400">
                          SKU: {item.sku || '-'}
                        </p>

                        <p className="mt-2 font-bold text-blue-700">
                          {formatRupiah(item.unit_price)}
                        </p>

                        <p
                          className={`mt-2 text-xs ${
                            outOfStock
                              ? 'text-red-600'
                              : item.quantity <= 5
                                ? 'text-orange-600'
                                : 'text-green-600'
                          }`}
                        >
                          Stock: {item.quantity}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* CART */}
          <aside className="h-fit rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:p-5">
            <div className="mb-5 flex items-center gap-2">
              <ShoppingCart size={20} className="text-slate-600" />
              <h2 className="text-lg font-semibold text-slate-900">
                Current Sale
              </h2>

              <span className="ml-auto rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-700">
                {cart.reduce((sum, item) => sum + item.quantity, 0)} items
              </span>
            </div>

            {/* WAREHOUSE */}
            <div className="mb-4">
              <WarehouseSelect
                id="pos-warehouse"
                label="Warehouse"
                value={warehouseId}
                onChange={changeWarehouse}
                disabled={checkingOut}
              />

              {warehousesQuery.isSuccess && !warehouseReady && (
                <p role="alert" className="mt-2 text-sm text-red-600">
                  Select an available warehouse before starting a sale.
                </p>
              )}
            </div>

            {/* CUSTOMER */}
            {isAdmin && (
              <>
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Customer name
                </label>

                <input
                  value={customerName}
                  onChange={(event) => setCustomerName(event.target.value)}
                  className="mb-4 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                  placeholder="Walk-in Customer"
                />

                {getMarketplace(customerName) && (
                  <div className="mb-4">
                    <label className="mb-2 block text-sm font-medium text-slate-700">
                      Marketplace admin fee (%)
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="99.99"
                      step="any"
                      value={adminFeePercent}
                      onChange={(event) => setAdminFeePercent(event.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                      placeholder="0"
                    />
                    <p className="mt-1 text-xs text-slate-500">
                      Prices are raised to price ÷ (1 − fee), so you keep the original price after the fee.
                    </p>
                  </div>
                )}
              </>
            )}

            {/* CART ITEMS */}
            <div className="mb-4 max-h-[340px] space-y-3 overflow-y-auto">
              {cart.length === 0 ? (
                <div className="rounded-lg bg-slate-50 py-10 text-center">
                  <ShoppingCart
                    size={32}
                    className="mx-auto mb-2 text-slate-300"
                  />
                  <p className="text-sm text-slate-500">Your cart is empty.</p>
                  <p className="mt-1 text-xs text-slate-400">
                    Select a product and color to get started.
                  </p>
                </div>
              ) : (
                cart.map((item) => (
                  <div
                    key={item.cart_key}
                    className="border-b border-slate-100 pb-3"
                  >
                    <div className="flex justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-800">
                          {item.name}
                        </p>

                        <p className="mt-1 text-xs text-blue-600">
                          Color: {item.color}
                        </p>

                        <p className="mt-1 text-xs text-slate-500">
                          SKU: {item.sku}
                        </p>

                        <p className="mt-1 text-xs text-slate-500">
                          {formatRupiah(cartPrice(item))} each
                        </p>
                      </div>

                      <button
                        onClick={() => removeFromCart(item.cart_key)}
                        className="h-fit rounded p-1 text-red-500 hover:bg-red-50"
                        aria-label={`Remove ${item.name}`}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>

                    <div className="mt-3 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => updateQuantity(item.cart_key, -1)}
                          className="rounded-md border border-slate-300 p-1.5 hover:bg-slate-100"
                        >
                          <Minus size={14} />
                        </button>

                        <span className="min-w-5 text-center text-sm font-semibold">
                          {item.quantity}
                        </span>

                        <button
                          onClick={() => updateQuantity(item.cart_key, 1)}
                          className="rounded-md border border-slate-300 p-1.5 hover:bg-slate-100"
                        >
                          <Plus size={14} />
                        </button>
                      </div>

                      <p className="text-sm font-semibold text-slate-800">
                        {formatRupiah(cartPrice(item) * item.quantity)}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* PAYMENT */}
            <div className="space-y-3 border-t border-slate-200 pt-4">
              <div className="flex justify-between text-sm">
                <span className="text-slate-500">Subtotal</span>
                <span className="font-medium">{formatRupiah(subtotal)}</span>
              </div>

              <div>
                <label className="mb-1 block text-sm text-slate-500">
                  Discount (Rp)
                </label>

                <input
                  type="number"
                  min="0"
                  step="1"
                  value={discount}
                  onChange={(event) => setDiscount(event.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                />
              </div>

              <div className="flex justify-between border-t border-slate-200 pt-3">
                <span className="font-semibold text-slate-900">Total</span>

                <span className="text-xl font-bold text-blue-700">
                  {formatRupiah(total)}
                </span>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Payment method
                </label>

                <select
                  value={paymentMethod}
                  onChange={(event) => setPaymentMethod(event.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                >
                  <option value="cash">Cash</option>
                  <option value="qris">QRIS</option>
                  <option value="transfer">Bank Transfer</option>
                  <option value="card">Card</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Amount received (Rp)
                </label>

                <input
                  type="number"
                  min="0"
                  step="1"
                  value={amountPaid}
                  onChange={(event) => setAmountPaid(event.target.value)}
                  placeholder="Enter amount, e.g. 100000"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                />

                <p className="mt-1 text-xs text-slate-400">
                  Enter numbers without thousand separators.
                </p>
              </div>

              <div className="flex justify-between rounded-lg bg-slate-50 p-3">
                <span className="text-sm font-medium text-slate-600">
                  Change
                </span>

                <span className="font-bold text-green-700">
                  {formatRupiah(change)}
                </span>
              </div>

              <button
                onClick={handleCheckout}
                disabled={checkingOut || !warehouseReady || cart.length === 0}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 py-3.5 font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {checkingOut ? (
                  <>
                    <RefreshCw size={18} className="animate-spin" />
                    Processing...
                  </>
                ) : (
                  <>
                    <Receipt size={18} />
                    Complete Sale
                  </>
                )}
              </button>

              <button
                onClick={() => {
                  setCart([]);
                  setError('');
                  setSuccess('');
                  setDiscount('0');
                  setAmountPaid('');
                }}
                disabled={cart.length === 0 || checkingOut}
                className="w-full rounded-lg border border-slate-300 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              >
                Clear cart
              </button>
            </div>
          </aside>
        </div>

        {/* COLOR SELECTION MODAL */}
        {selectedProduct && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-900">
                  Add to Sale
                </h2>

                <button
                  onClick={() => setSelectedProduct(null)}
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
                >
                  <X size={20} />
                </button>
              </div>

              <p className="text-base font-semibold text-slate-800">
                {selectedProduct.name}
              </p>

              <div className="mt-4 rounded-xl border border-blue-100 bg-blue-50 p-4">
                <p className="text-sm font-medium text-blue-800">
                  Selected color
                </p>

                <p className="mt-1 text-lg font-bold text-blue-900">
                  {selectedProduct.color}
                </p>
              </div>

              <div className="mt-4 space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">SKU</span>
                  <span className="font-medium">
                    {selectedProduct.sku || '-'}
                  </span>
                </div>

                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Available stock</span>
                  <span className="font-medium">
                    {selectedProduct.quantity}
                  </span>
                </div>

                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Price</span>
                  <span className="font-bold text-blue-700">
                    {formatRupiah(selectedProduct.unit_price)}
                  </span>
                </div>
              </div>

              <button
                onClick={() => addToCart(selectedProduct)}
                className="mt-6 w-full rounded-lg bg-blue-600 py-3 font-semibold text-white hover:bg-blue-700"
              >
                Add {selectedProduct.color} to Cart
              </button>

              <button
                onClick={() => setSelectedProduct(null)}
                className="mt-2 w-full rounded-lg border border-slate-300 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
