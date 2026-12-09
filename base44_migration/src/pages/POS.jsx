
import { useEffect, useMemo, useState } from "react";

import {
  Search,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  Receipt,
  RefreshCw,
  Package,
} from "lucide-react";

const API_URL =
  import.meta.env.VITE_API_URL ||
  "https://base44sanmak2.onrender.com";

const formatRupiah = (value) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);

// ------------------------------------
// NORMALIZE PRODUCT API RESPONSE
// ------------------------------------

function getProductList(response) {
  if (Array.isArray(response)) return response;
  if (Array.isArray(response.data)) return response.data;
  if (Array.isArray(response.products)) return response.products;
  if (Array.isArray(response.rows)) return response.rows;
  return [];
}

// ------------------------------------
// CONVERT PRODUCTS INTO SELLABLE ITEMS
// ------------------------------------

function getSellableVariants(products) {
  return products.flatMap((product) => {
    const variants = Array.isArray(product.variants)
      ? product.variants
      : [];

    // New variant-based products
    if (variants.length > 0) {
      return variants.map((variant) => ({
        cart_key: variant.id
          ? `variant-${variant.id}`
          : `legacy-${product.id}`,

        product_id: product.id,
        variant_id: variant.id || null,

        name: product.name,
        color: variant.color || "Default",

        sku: variant.sku || product.sku || "",
        unit_price:
          Number(variant.unit_price ?? product.unit_price) || 0,

        quantity: Number(variant.quantity) || 0,

        image_url:
          variant.image_url || product.image_url || "",

        category: product.category || "",
        brand: product.brand || "",

        status: variant.status || product.status || "active",
      }));
    }

    // Backward compatibility for old products
    return [
      {
        cart_key: `legacy-${product.id}`,

        product_id: product.id,
        variant_id: null,

        name: product.name,
        color: "Default",

        sku: product.sku || "",
        unit_price: Number(product.unit_price) || 0,

        quantity: Number(product.quantity) || 0,

        image_url: product.image_url || "",

        category: product.category || "",
        brand: product.brand || "",

        status: product.status || "active",
      },
    ];
  });
}

export default function POS() {
  // ------------------------------------
  // STATE
  // ------------------------------------

  const [products, setProducts] = useState([]);
  const [cart, setCart] = useState([]);

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");

  const [loadingProducts, setLoadingProducts] = useState(true);
  const [checkingOut, setCheckingOut] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [customerName, setCustomerName] =
    useState("Walk-in Customer");

  const [paymentMethod, setPaymentMethod] =
    useState("cash");

  const [amountPaid, setAmountPaid] = useState("");
  const [discount, setDiscount] = useState("0");

  // ------------------------------------
  // LOAD PRODUCTS
  // ------------------------------------

  const loadProducts = async () => {
    setLoadingProducts(true);
    setError("");

    try {
      const response = await fetch(
        `${API_URL}/api/products`
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.message || "Unable to load products."
        );
      }

      setProducts(getProductList(result));
    } catch (err) {
      setError(
        err.message || "Unable to connect to the server."
      );
    } finally {
      setLoadingProducts(false);
    }
  };

  useEffect(() => {
    loadProducts();
  }, []);

  // ------------------------------------
  // FLATTEN PRODUCT VARIANTS
  // ------------------------------------

  const sellableItems = useMemo(
    () => getSellableVariants(products),
    [products]
  );

  // ------------------------------------
  // CATEGORIES
  // ------------------------------------

  const categories = useMemo(() => {
    const values = sellableItems
      .map((item) => item.category)
      .filter(Boolean);

    return ["All", ...new Set(values)];
  }, [sellableItems]);

  // ------------------------------------
  // SEARCH AND FILTER
  // ------------------------------------

  const filteredItems = useMemo(() => {
    return sellableItems.filter((item) => {
      const searchText = search.toLowerCase().trim();

      const matchesSearch =
        item.name.toLowerCase().includes(searchText) ||
        item.sku.toLowerCase().includes(searchText) ||
        item.color.toLowerCase().includes(searchText) ||
        item.brand.toLowerCase().includes(searchText);

      const matchesCategory =
        category === "All" ||
        item.category === category;

      const isActive = item.status === "active";

      return (
        matchesSearch &&
        matchesCategory &&
        isActive
      );
    });
  }, [sellableItems, search, category]);

  // ------------------------------------
  // CART TOTALS
  // ------------------------------------

  const subtotal = cart.reduce(
    (total, item) =>
      total + item.unit_price * item.quantity,
    0
  );

  const discountValue = Math.max(
    0,
    Number(discount) || 0
  );

  const total = Math.max(
    0,
    subtotal - discountValue
  );

  const paid = Math.max(
    0,
    Number(amountPaid) || 0
  );

  const change = Math.max(0, paid - total);

  // ------------------------------------
  // ADD ITEM TO CART
  // ------------------------------------

  const addToCart = (item) => {
    setError("");
    setSuccess("");

    if (item.quantity <= 0) {
      setError(
        `${item.name} (${item.color}) is out of stock.`
      );
      return;
    }

    setCart((currentCart) => {
      const existing = currentCart.find(
        (cartItem) =>
          cartItem.cart_key === item.cart_key
      );

      if (existing) {
        if (existing.quantity >= item.quantity) {
          setError(
            `Not enough stock for ${item.name} (${item.color}).`
          );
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

          product_id: item.product_id,
          variant_id: item.variant_id,

          name: item.name,
          color: item.color,
          sku: item.sku,

          unit_price: item.unit_price,
          quantity: 1,
          available_stock: item.quantity,
        },
      ];
    });
  };

  // ------------------------------------
  // UPDATE CART QUANTITY
  // ------------------------------------

  const updateQuantity = (cartKey, amount) => {
    setError("");

    setCart((currentCart) =>
      currentCart
        .map((item) => {
          if (item.cart_key !== cartKey) {
            return item;
          }

          const nextQuantity =
            item.quantity + amount;

          if (nextQuantity <= 0) {
            return null;
          }

          if (nextQuantity > item.available_stock) {
            setError(
              `Not enough stock for ${item.name} (${item.color}).`
            );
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

  // ------------------------------------
  // REMOVE ITEM FROM CART
  // ------------------------------------

  const removeFromCart = (cartKey) => {
    setCart((currentCart) =>
      currentCart.filter(
        (item) => item.cart_key !== cartKey
      )
    );
  };

  // ------------------------------------
  // CHECKOUT
  // ------------------------------------

  const handleCheckout = async () => {
    setError("");
    setSuccess("");

    if (cart.length === 0) {
      setError(
        "Please add at least one product to the cart."
      );
      return;
    }

    if (discountValue > subtotal) {
      setError(
        "Discount cannot be greater than the subtotal."
      );
      return;
    }

    if (paid < total) {
      setError(
        paymentMethod === "cash"
          ? "Cash received must be equal to or greater than the total."
          : "Amount paid must cover the total."
      );
      return;
    }

    setCheckingOut(true);

    try {
      const response = await fetch(
        `${API_URL}/api/pos/checkout`,
        {
          method: "POST",

          headers: {
            "Content-Type": "application/json",
          },

          body: JSON.stringify({
            customer_name:
              customerName.trim() || "Walk-in Customer",

            payment_method: paymentMethod,
            amount_paid: paid,
            discount: discountValue,

            // Each cart item represents one variant.
            items: cart.map((item) => ({
              product_id: item.product_id,
              variant_id: item.variant_id,
              quantity: item.quantity,
            })),

            notes: "POS transaction",
          }),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.message || "Checkout failed."
        );
      }

      const receiptNumber =
        result.receipt_number ||
        result.sale?.receipt_number ||
        result.data?.receipt_number ||
        "Sale completed";

      setSuccess(
        `Payment successful! Receipt: ${receiptNumber}`
      );

      setCart([]);
      setAmountPaid("");
      setDiscount("0");
      setCustomerName("Walk-in Customer");

      await loadProducts();
    } catch (err) {
      setError(
        err.message || "Checkout failed. Please try again."
      );
    } finally {
      setCheckingOut(false);
    }
  };

  // ------------------------------------
  // UI
  // ------------------------------------

  return (
    <div className="min-h-screen bg-slate-100 p-4 md:p-6">
      <div className="mx-auto max-w-[1500px]">

        {/* HEADER */}

        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Point of Sale
            </h1>

            <p className="mt-1 text-sm text-slate-500">
              Select product colors and process customer payments.
            </p>
          </div>

          <button
            onClick={loadProducts}
            disabled={loadingProducts}
            className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw
              size={16}
              className={
                loadingProducts ? "animate-spin" : ""
              }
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

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_420px]">

          {/* -------------------------------- */}
          {/* PRODUCT SECTION */}
          {/* -------------------------------- */}

          <section className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:p-5">

            <div className="mb-4 flex items-center gap-2">
              <Search
                size={20}
                className="text-slate-500"
              />

              <h2 className="text-lg font-semibold text-slate-900">
                Products
              </h2>

              <span className="ml-auto text-sm text-slate-500">
                {filteredItems.length} variants
              </span>
            </div>

            {/* SEARCH */}

            <input
              type="text"
              value={search}
              onChange={(event) =>
                setSearch(event.target.value)
              }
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
                      ? "bg-blue-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>

            {/* PRODUCTS */}

            {loadingProducts ? (
              <div className="py-16 text-center text-sm text-slate-500">
                Loading products...
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="py-16 text-center text-sm text-slate-500">
                No products found.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">

                {filteredItems.map((item) => {
                  const stock = item.quantity;
                  const outOfStock = stock <= 0;

                  return (
                    <button
                      key={item.cart_key}
                      onClick={() => addToCart(item)}
                      disabled={outOfStock}
                      className="overflow-hidden rounded-xl border border-slate-200 bg-white text-left transition hover:border-blue-400 hover:shadow-md disabled:cursor-not-allowed disabled:opacity-50"
                    >

                      {/* PRODUCT IMAGE */}

                      <div className="flex h-28 items-center justify-center bg-slate-100">
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt={`${item.name} ${item.color}`}
                            className="h-full w-full object-contain"
                          />
                        ) : (
                          <Package
                            size={32}
                            className="text-slate-300"
                          />
                        )}
                      </div>

                      {/* PRODUCT DETAILS */}

                      <div className="p-3">

                        <p className="line-clamp-2 min-h-10 text-sm font-semibold text-slate-800">
                          {item.name}
                        </p>

                        <span className="mt-1 inline-block rounded-full bg-blue-50 px-2 py-1 text-xs font-medium text-blue-700">
                          {item.color}
                        </span>

                        <p className="mt-2 text-xs text-slate-400">
                          SKU: {item.sku || "-"}
                        </p>

                        <p className="mt-2 font-bold text-blue-700">
                          {formatRupiah(item.unit_price)}
                        </p>

                        <p
                          className={`mt-2 text-xs ${
                            outOfStock
                              ? "text-red-600"
                              : stock <= 5
                                ? "text-orange-600"
                                : "text-green-600"
                          }`}
                        >
                          Stock: {stock}
                        </p>

                      </div>
                    </button>
                  );
                })}

              </div>
            )}
          </section>

          {/* -------------------------------- */}
          {/* CART SECTION */}
          {/* -------------------------------- */}

          <aside className="h-fit rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:p-5">

            <div className="mb-5 flex items-center gap-2">
              <ShoppingCart
                size={20}
                className="text-slate-600"
              />

              <h2 className="text-lg font-semibold text-slate-900">
                Current Sale
              </h2>

              <span className="ml-auto rounded-full bg-blue-100 px-3 py-1 text-xs font-semibold text-blue-700">
                {cart.reduce(
                  (sum, item) => sum + item.quantity,
                  0
                )} items
              </span>
            </div>

            {/* CUSTOMER */}

            <label className="mb-2 block text-sm font-medium text-slate-700">
              Customer name
            </label>

            <input
              value={customerName}
              onChange={(event) =>
                setCustomerName(event.target.value)
              }
              className="mb-4 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
              placeholder="Walk-in Customer"
            />

            {/* CART ITEMS */}

            <div className="mb-4 max-h-[340px] space-y-3 overflow-y-auto">

              {cart.length === 0 ? (
                <div className="rounded-lg bg-slate-50 py-10 text-center">
                  <ShoppingCart
                    size={32}
                    className="mx-auto mb-2 text-slate-300"
                  />

                  <p className="text-sm text-slate-500">
                    Your cart is empty.
                  </p>

                  <p className="mt-1 text-xs text-slate-400">
                    Select a product color to get started.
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
                          {formatRupiah(item.unit_price)} each
                        </p>
                      </div>

                      <button
                        onClick={() =>
                          removeFromCart(item.cart_key)
                        }
                        className="h-fit rounded p-1 text-red-500 hover:bg-red-50"
                        aria-label={`Remove ${item.name} ${item.color}`}
                      >
                        <Trash2 size={16} />
                      </button>

                    </div>

                    {/* QUANTITY */}

                    <div className="mt-3 flex items-center justify-between">

                      <div className="flex items-center gap-3">

                        <button
                          onClick={() =>
                            updateQuantity(item.cart_key, -1)
                          }
                          className="rounded-md border border-slate-300 p-1.5 hover:bg-slate-100"
                          aria-label="Decrease quantity"
                        >
                          <Minus size={14} />
                        </button>

                        <span className="min-w-5 text-center text-sm font-semibold">
                          {item.quantity}
                        </span>

                        <button
                          onClick={() =>
                            updateQuantity(item.cart_key, 1)
                          }
                          className="rounded-md border border-slate-300 p-1.5 hover:bg-slate-100"
                          aria-label="Increase quantity"
                        >
                          <Plus size={14} />
                        </button>

                      </div>

                      <p className="text-sm font-semibold text-slate-800">
                        {formatRupiah(
                          item.unit_price * item.quantity
                        )}
                      </p>

                    </div>
                  </div>
                ))
              )}
            </div>

            {/* -------------------------------- */}
            {/* PAYMENT DETAILS */}
            {/* -------------------------------- */}

            <div className="space-y-3 border-t border-slate-200 pt-4">

              <div className="flex justify-between text-sm">
                <span className="text-slate-500">
                  Subtotal
                </span>

                <span className="font-medium">
                  {formatRupiah(subtotal)}
                </span>
              </div>

              {/* DISCOUNT */}

              <div>
                <label className="mb-1 block text-sm text-slate-500">
                  Discount (Rp)
                </label>

                <input
                  type="number"
                  min="0"
                  value={discount}
                  onChange={(event) =>
                    setDiscount(event.target.value)
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                />
              </div>

              {/* TOTAL */}

              <div className="flex justify-between border-t border-slate-200 pt-3">
                <span className="font-semibold text-slate-900">
                  Total
                </span>

                <span className="text-xl font-bold text-blue-700">
                  {formatRupiah(total)}
                </span>
              </div>

              {/* PAYMENT METHOD */}

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Payment method
                </label>

                <select
                  value={paymentMethod}
                  onChange={(event) =>
                    setPaymentMethod(event.target.value)
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                >
                  <option value="cash">Cash</option>
                  <option value="qris">QRIS</option>
                  <option value="transfer">Bank Transfer</option>
                  <option value="card">Card</option>
                </select>
              </div>

              {/* AMOUNT PAID */}

              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">
                  Amount received (Rp)
                </label>

                <input
                  type="number"
                  min="0"
                  value={amountPaid}
                  onChange={(event) =>
                    setAmountPaid(event.target.value)
                  }
                  placeholder={
                    paymentMethod === "cash"
                      ? "Enter cash received"
                      : "Enter amount paid"
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
                />
              </div>

              {/* CHANGE */}

              <div className="flex justify-between rounded-lg bg-slate-50 p-3">
                <span className="text-sm font-medium text-slate-600">
                  Change
                </span>

                <span className="font-bold text-green-700">
                  {formatRupiah(change)}
                </span>
              </div>

              {/* CHECKOUT */}

              <button
                onClick={handleCheckout}
                disabled={
                  checkingOut || cart.length === 0
                }
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 py-3.5 font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                {checkingOut ? (
                  <>
                    <RefreshCw
                      size={18}
                      className="animate-spin"
                    />
                    Processing...
                  </>
                ) : (
                  <>
                    <Receipt size={18} />
                    Complete Sale
                  </>
                )}
              </button>

              {/* CLEAR CART */}

              <button
                onClick={() => {
                  setCart([]);
                  setError("");
                  setSuccess("");
                  setDiscount("0");
                  setAmountPaid("");
                }}
                disabled={
                  cart.length === 0 || checkingOut
                }
                className="w-full rounded-lg border border-slate-300 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-40"
              >
                Clear cart
              </button>

            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
