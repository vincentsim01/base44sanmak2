
import { useState, useEffect } from "react";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import ProductSupplierPricing from "./ProductSupplierPricing";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import {
  Loader2,
  Plus,
  Trash2,
  Layers,
} from "lucide-react";

import { readProductPhoto } from "./readProductPhoto";
import { useQuery } from "@tanstack/react-query";
import { db } from "@/api/neonClient";
import { useCurrency } from "@/lib/currency";

import {
  useWarehouses,
  warehouseQuantity,
  AddWarehouseButton,
} from "./WarehouseSelect";

// ------------------------------------
// DEFAULT VARIANT
// ------------------------------------

const createEmptyVariant = () => ({
  id: undefined,
  color: "",
  sku: "",
  quantity: 0,
  unit_price: 0,
  warehouse_location: "",
  supplier: "",
  image_url: "",
  status: "active",
  warehouse_edits: {},
});

// ------------------------------------
// EMPTY PRODUCT
// ------------------------------------

const createEmptyProduct = () => ({
  name: "",
  brand: "",
  category: "other",
  min_stock_level: 10,
  status: "active",
  is_favourite: false,
  variants: [createEmptyVariant()],
});

export default function ProductForm({
  open,
  onOpenChange,
  product,
  onSave,
}) {
  const currency = useCurrency();

  const [formData, setFormData] = useState(
    createEmptyProduct()
  );

  const [saving, setSaving] = useState(false);
  const [photoError, setPhotoError] = useState("");

  // Load warehouses for new and existing products.
  const warehousesQuery = useWarehouses(open);

  // ------------------------------------
  // LOAD CATEGORIES
  // ------------------------------------

  const { data: categories = [] } = useQuery({
    queryKey: ["productCategories"],
    queryFn: () => db.entities.ProductCategory.list(),
  });

  const uniqueCategories = [
    ...new Map(
      categories
        .filter((category) => category?.value)
        .map((category) => [
          String(category.value).trim().toLowerCase(),
          category,
        ])
    ).values(),
  ];

  // ------------------------------------
  // LOAD PRODUCT INTO FORM
  // ------------------------------------

  useEffect(() => {
    if (!open) return;

    if (product) {
      let variants = Array.isArray(product.variants)
        ? product.variants
        : [];

      if (variants.length === 0) {
        variants = [
          {
            id: undefined,
            color: "Default",
            sku: product.sku || "",
            quantity: product.quantity || 0,
            unit_price: product.unit_price || 0,
            warehouse_location: product.warehouse_location || "",
            supplier: product.supplier || "",
            image_url: product.image_url || "",
            status: product.status || "active",
          },
        ];
      }

      setFormData({
        name: product.name || "",
        brand: product.brand || "",
        category: product.category || "other",
        min_stock_level: product.min_stock_level ?? 10,
        status: product.status || "active",
        is_favourite: product.is_favourite || false,

        variants: variants.map((variant) => ({
          id: variant.id,
          color: variant.color || "",
          sku: variant.sku || "",
          quantity: Number(variant.quantity) || 0,
          unit_price: Number(variant.unit_price) || 0,
          warehouse_location: variant.warehouse_location || "",
          supplier: variant.supplier || "",
          image_url: variant.image_url || "",
          status: variant.status || "active",
          warehouse_stock: variant.warehouse_stock,
          warehouse_edits: {},
        })),
      });
    } else {
      setFormData(createEmptyProduct());
    }
  }, [product, open]);

  // ------------------------------------
  // UPDATE PRODUCT FIELD
  // ------------------------------------

  const updateField = (field, value) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  // ------------------------------------
  // UPDATE VARIANT
  // ------------------------------------

  const updateVariant = (index, field, value) => {
    setFormData((prev) => ({
      ...prev,

      variants: prev.variants.map((variant, i) =>
        i === index
          ? { ...variant, [field]: value }
          : variant
      ),
    }));
  };

  // ------------------------------------
  // UPDATE WAREHOUSE QUANTITY
  // ------------------------------------

  const updateWarehouseQuantity = (
    index,
    warehouseId,
    value
  ) => {
    setFormData((prev) => ({
      ...prev,

      variants: prev.variants.map((variant, i) =>
        i === index
          ? {
              ...variant,
              warehouse_edits: {
                ...variant.warehouse_edits,
                [warehouseId]: value,
              },
            }
          : variant
      ),
    }));
  };

  // ------------------------------------
  // GET VARIANT TOTAL
  // ------------------------------------

  const getVariantTotal = (variant) => {
    if (!variant.id) {
      return Object.values(
        variant.warehouse_edits || {}
      ).reduce(
        (sum, value) => sum + (Number(value) || 0),
        0
      );
    }

    const adjustment = Object.entries(
      variant.warehouse_edits || {}
    ).reduce(
      (sum, [warehouseId, value]) =>
        sum +
        (Number(value) || 0) -
        warehouseQuantity(variant, warehouseId),
      0
    );

    return (Number(variant.quantity) || 0) + adjustment;
  };

  // ------------------------------------
  // ADD VARIANT
  // ------------------------------------

  const addVariant = () => {
    setFormData((prev) => ({
      ...prev,
      variants: [
        ...prev.variants,
        createEmptyVariant(),
      ],
    }));
  };

  // ------------------------------------
  // REMOVE VARIANT
  // ------------------------------------

  const removeVariant = (index) => {
    if (formData.variants.length <= 1) {
      alert("A product must have at least one variant.");
      return;
    }

    setFormData((prev) => ({
      ...prev,
      variants: prev.variants.filter(
        (_, i) => i !== index
      ),
    }));
  };

  // ------------------------------------
  // TOTAL STOCK
  // ------------------------------------

  const totalQuantity = formData.variants.reduce(
    (total, variant) =>
      total + getVariantTotal(variant),
    0
  );

  // ------------------------------------
  // SAVE PRODUCT
  // ------------------------------------

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (formData.variants.length === 0) {
      alert("Please add at least one product variant.");
      return;
    }

    if (warehousesQuery.isLoading) {
      alert("Please wait until warehouses finish loading.");
      return;
    }

    if (warehousesQuery.isError) {
      alert("Could not load warehouses. Please retry.");
      return;
    }

    const activeWarehouses = (
      warehousesQuery.data || []
    ).filter((warehouse) => warehouse.is_active !== false);

    if (activeWarehouses.length === 0) {
      alert("Please create an active warehouse first.");
      return;
    }

    for (let i = 0; i < formData.variants.length; i++) {
      const variant = formData.variants[i];

      if (!variant.color.trim()) {
        alert(`Please enter a color for variant ${i + 1}.`);
        return;
      }

      if (!variant.sku.trim()) {
        alert(`Please enter a SKU for variant ${i + 1}.`);
        return;
      }

      const quantities = activeWarehouses.map((warehouse) => {
        const value = variant.warehouse_edits?.[warehouse.id];

        return value === undefined
          ? variant.id
            ? warehouseQuantity(variant, warehouse.id)
            : 0
          : value;
      });

      for (const value of quantities) {
        const quantity = Number(value);

        if (
          value === "" ||
          !Number.isInteger(quantity) ||
          quantity < 0 ||
          quantity > 2147483647
        ) {
          alert(
            `Enter a valid non-negative whole number for variant ${i + 1}.`
          );
          return;
        }
      }
    }

    const skus = formData.variants.map((variant) =>
      variant.sku.trim().toLowerCase()
    );

    if (new Set(skus).size !== skus.length) {
      alert("Each variant must have a unique SKU.");
      return;
    }

    const colors = formData.variants.map((variant) =>
      variant.color.trim().toLowerCase()
    );

    if (new Set(colors).size !== colors.length) {
      alert("Each color must only appear once per product.");
      return;
    }

    setSaving(true);

    try {
      const payload = {
        name: formData.name.trim(),
        brand: formData.brand,
        category: formData.category,
        min_stock_level: Number(formData.min_stock_level) || 0,
        status: formData.status,
        is_favourite: formData.is_favourite,

        sku: formData.variants[0].sku,

        quantity: totalQuantity,

        unit_price:
          Number(formData.variants[0].unit_price) || 0,

        warehouse_location:
          formData.variants[0].warehouse_location,

        supplier: formData.variants[0].supplier,
        image_url: formData.variants[0].image_url,

        ...(product ? {
          removed_variant_ids: (product.variants || [])
            .filter((variant) => !formData.variants.some((current) => current.id === variant.id))
            .map((variant) => variant.id),
        } : {}),

        variants: formData.variants.map((variant) => {
          const warehouseChanges = activeWarehouses
            .map((warehouse) => {
              const previousQuantity = variant.id
                ? warehouseQuantity(variant, warehouse.id)
                : 0;

              const value =
                variant.warehouse_edits?.[warehouse.id] ??
                previousQuantity;

              return {
                warehouse_id: warehouse.id,
                quantity: Number(value),
                previous_quantity: previousQuantity,
              };
            })
            .filter(
              (change) =>
                change.quantity !== change.previous_quantity
            );

          return {
            ...(variant.id ? { id: variant.id } : {}),

            color: variant.color.trim(),
            sku: variant.sku.trim(),

            ...(!variant.id
              ? { quantity: getVariantTotal(variant) }
              : {}),

            warehouse_changes: warehouseChanges,

            unit_price:
              Number(variant.unit_price) || 0,

            warehouse_location: variant.warehouse_location,
            supplier: variant.supplier,
            image_url: variant.image_url,
            status: variant.status,
          };
        }),
      };

      await onSave(payload, product?.id);

      onOpenChange(false);
    } catch (error) {
      console.error("Failed to save product:", error);

      alert(error.message || "Failed to save product.");
    } finally {
      setSaving(false);
    }
  };

  // ------------------------------------
  // UI
  // ------------------------------------

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
    >
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto w-[calc(100%-1.5rem)] sm:w-auto rounded-lg">

        <DialogHeader>
          <DialogTitle>
            {product ? "Edit Product" : "Add New Product"}
          </DialogTitle>
        </DialogHeader>

        <form
          onSubmit={handleSubmit}
          className="space-y-6 mt-4"
        >

          {/* PRODUCT INFORMATION */}

          <div className="space-y-4">

            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-slate-600" />

              <h3 className="font-semibold text-slate-900">
                Product Information
              </h3>
            </div>

            <div>
              <Label htmlFor="name">Product Name *</Label>

              <Input
                id="name"
                value={formData.name}
                onChange={(e) =>
                  updateField("name", e.target.value)
                }
                placeholder="e.g. Kaos Kaki Betis"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

              <div>
                <Label htmlFor="brand">Brand</Label>

                <Input
                  id="brand"
                  value={formData.brand}
                  onChange={(e) =>
                    updateField("brand", e.target.value)
                  }
                  placeholder="e.g. Santosa Makmur"
                />
              </div>

              <div>
                <Label>Category</Label>

                <Select
                  value={formData.category}
                  onValueChange={(value) =>
                    updateField("category", value)
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>

                  <SelectContent>
                    {uniqueCategories.map((category) => (
                      <SelectItem
                        key={category.value}
                        value={category.value}
                      >
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="min_stock_level">
                  Minimum Stock Level
                </Label>

                <Input
                  id="min_stock_level"
                  type="number"
                  min="0"
                  value={formData.min_stock_level}
                  onChange={(e) =>
                    updateField(
                      "min_stock_level",
                      Number(e.target.value)
                    )
                  }
                />
              </div>

              <div>
                <Label>Product Status</Label>

                <Select
                  value={formData.status}
                  onValueChange={(value) =>
                    updateField("status", value)
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>

                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="discontinued">Discontinued</SelectItem>
                    <SelectItem value="out_of_stock">Out of Stock</SelectItem>
                  </SelectContent>
                </Select>
              </div>

            </div>
          </div>

          {/* PRODUCT VARIANTS */}

          <div className="border-t pt-5 space-y-4">

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">

              <div>
                <h3 className="font-semibold text-slate-900">
                  Product Variants
                </h3>

                <p className="text-sm text-slate-500">
                  Add a separate SKU and warehouse stock for each color.
                </p>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addVariant}
              >
                <Plus className="w-4 h-4 mr-2" />
                Add Variant
              </Button>

            </div>

            {formData.variants.map((variant, index) => (

              <div
                key={variant.id || `new-${index}`}
                className="border rounded-lg p-4 space-y-4 bg-slate-50"
              >

                <div className="flex items-center justify-between">

                  <h4 className="font-semibold text-sm">
                    Variant {index + 1}
                  </h4>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-red-600 hover:text-red-700"
                    onClick={() => removeVariant(index)}
                    disabled={formData.variants.length === 1}
                  >
                    <Trash2 className="w-4 h-4 mr-1" />
                    Remove
                  </Button>

                </div>

                {/* COLOR AND SKU */}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

                  <div>
                    <Label>Color *</Label>

                    <Input
                      value={variant.color}
                      onChange={(e) =>
                        updateVariant(index, "color", e.target.value)
                      }
                      placeholder="Black, White, Cream"
                      required
                    />
                  </div>

                  <div>
                    <Label>Variant SKU *</Label>

                    <Input
                      value={variant.sku}
                      onChange={(e) =>
                        updateVariant(index, "sku", e.target.value)
                      }
                      placeholder="e.g. KKB-BLK"
                      required
                    />
                  </div>

                  {/* WAREHOUSE QUANTITIES */}


                  <div className="sm:col-span-2 border rounded-lg p-3 bg-white space-y-3">

                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">

                      <div>
                        <Label className="font-semibold">
                          Warehouse Stock
                        </Label>

                        <p className="text-xs text-slate-500 mt-1">
                          Enter the quantity stored in each warehouse.
                        </p>
                      </div>

                      <AddWarehouseButton />

                    </div>

                    {warehousesQuery.isLoading ? (
                      <p className="text-sm text-slate-500">
                        Loading warehouses...
                      </p>
                    ) : warehousesQuery.isError ? (
                      <div className="text-sm text-red-600">
                        Could not load warehouses: {warehousesQuery.error.message}

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="ml-2"
                          onClick={() => warehousesQuery.refetch()}
                        >
                          Retry
                        </Button>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-[1fr_120px] gap-3 text-xs font-medium text-slate-500">
                          <span>WAREHOUSE</span>
                          <span>QUANTITY</span>
                        </div>

                        {(warehousesQuery.data || [])
                          .filter((warehouse) => warehouse.is_active !== false)
                          .map((warehouse) => {
                            const currentQuantity = variant.id
                              ? warehouseQuantity(variant, warehouse.id)
                              : 0;

                            const quantity =
                              variant.warehouse_edits?.[warehouse.id] ??
                              currentQuantity;

                            return (
                              <div
                                key={warehouse.id}
                                className="grid grid-cols-[1fr_120px] gap-3 items-center"
                              >
                                <span className="text-sm font-medium">
                                  {warehouse.name}
                                </span>

                                <Input
                                  type="number"
                                  min="0"
                                  max="2147483647"
                                  step="1"
                                  value={quantity}
                                  onChange={(e) =>
                                    updateWarehouseQuantity(
                                      index,
                                      warehouse.id,
                                      e.target.value
                                    )
                                  }
                                  placeholder="0"
                                />
                              </div>
                            );
                          })}

                        {(warehousesQuery.data || []).filter(
                          (warehouse) => warehouse.is_active !== false
                        ).length === 0 && (
                          <p className="text-sm text-slate-500">
                            No active warehouses. Create one first.
                          </p>
                        )}
                      </>
                    )}

                    <div className="flex justify-between items-center border-t pt-3">
                      <span className="text-sm font-medium">
                        Total Variant Quantity
                      </span>

                      <span className="text-lg font-bold text-blue-700">
                        {getVariantTotal(variant)}
                      </span>
                    </div>

                  </div>

                  {/* UNIT PRICE */}

                  <div>
                    <Label>Unit Price ({currency.symbol})</Label>

                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={variant.unit_price}
                      onChange={(e) =>
                        updateVariant(
                          index,
                          "unit_price",
                          Number(e.target.value)
                        )
                      }
                    />
                  </div>

                  {/* WAREHOUSE LOCATION */}

                  <div>
                    <Label>Warehouse Location</Label>

                    <Input
                      value={variant.warehouse_location}
                      onChange={(e) =>
                        updateVariant(
                          index,
                          "warehouse_location",
                          e.target.value
                        )
                      }
                      placeholder="e.g. A1-B2"
                    />
                  </div>

                  {/* SUPPLIER */}

                  <div>
                    <Label>Supplier</Label>

                    <Input
                      value={variant.supplier}
                      onChange={(e) =>
                        updateVariant(
                          index,
                          "supplier",
                          e.target.value
                        )
                      }
                      placeholder="Supplier name"
                    />
                  </div>

                  {/* IMAGE */}

                  <div className="sm:col-span-2">
                    <Label>Product Photo (optional)</Label>

                    <div className="flex items-center gap-3 mb-2">

                      {variant.image_url && (
                        <img
                          src={variant.image_url}
                          alt="Product preview"
                          className="w-16 h-16 rounded-md border object-cover"
                        />
                      )}

                      <Input
                        type="file"
                        accept="image/*"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          e.target.value = "";

                          if (!file) return;

                          setPhotoError("");

                          try {
                            updateVariant(
                              index,
                              "image_url",
                              await readProductPhoto(file)
                            );
                          } catch (error) {
                            setPhotoError(error.message);
                          }
                        }}
                      />

                      {variant.image_url && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            updateVariant(index, "image_url", "")
                          }
                        >
                          Remove
                        </Button>
                      )}

                    </div>

                    {photoError && (
                      <p className="text-sm text-red-600 mb-2" role="alert">
                        {photoError}
                      </p>
                    )}

                    <Input
                      value={
                        variant.image_url?.startsWith("data:")
                          ? ""
                          : variant.image_url
                      }
                      onChange={(e) =>
                        updateVariant(
                          index,
                          "image_url",
                          e.target.value
                        )
                      }
                      placeholder="Or paste an image URL (https://...)"
                    />
                  </div>

                  {/* VARIANT STATUS */}

                  <div>
                    <Label>Variant Status</Label>

                    <Select
                      value={variant.status}
                      onValueChange={(value) =>
                        updateVariant(index, "status", value)
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>

                      <SelectContent>
                        <SelectItem value="active">Active</SelectItem>
                        <SelectItem value="discontinued">Discontinued</SelectItem>
                        <SelectItem value="out_of_stock">Out of Stock</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                </div>
              </div>
            ))}

            {/* TOTAL PRODUCT STOCK */}

            <div className="bg-blue-50 border border-blue-100 rounded-lg p-4 flex justify-between items-center">

              <div>
                <p className="font-medium text-blue-900">
                  Total Product Stock
                </p>

                <p className="text-xs text-blue-700">
                  Combined quantity of all variants
                </p>
              </div>

              <p className="text-2xl font-bold text-blue-900">
                {totalQuantity}
              </p>

            </div>

          </div>

          {/* SUPPLIER PRICING */}

          {product && (
            <div className="border-t pt-5">
              <ProductSupplierPricing product={product} />
            </div>
          )}

          {/* ACTION BUTTONS */}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-4 border-t">

            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="w-full sm:w-auto"
              disabled={saving}
            >
              Cancel
            </Button>

            <Button
              type="submit"
              disabled={saving}
              className="w-full sm:w-auto"
            >
              {saving && (
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              )}

              {product ? "Update Product" : "Create Product"}
            </Button>

          </div>

        </form>
      </DialogContent>
    </Dialog>
  );
}
