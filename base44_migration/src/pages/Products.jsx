
import { useState } from "react";
import { db } from "@/api/neonClient";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import {
  Plus,
  Search,
  Package,
  Settings2,
  Star,
  Layers,
  ScanLine,
} from "lucide-react";

import ProductCard from "../components/products/ProductCard";
import ProductForm from "../components/products/ProductForm";
import StockMovementForm from "../components/products/StockMovementForm";
import { AddWarehouseButton, useWarehouses } from "../components/products/WarehouseSelect";

function WarehouseBar() {
  const { data: warehouses = [] } = useWarehouses();
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-slate-600">
      <span className="font-medium">Warehouses:</span>
      {warehouses.map((w) => (
        <span key={w.id} className="rounded-full border px-2 py-0.5 text-xs">{w.name}</span>
      ))}
      <AddWarehouseButton />
    </div>
  );
}
import CategoryManager from "../components/products/CategoryManager";
import BulkEditBar from "../components/products/BulkEditBar";
import BarcodeScannerModal from "../components/products/BarcodeScannerModal";

import { useAuth } from "@/lib/AuthContext";

export default function Products() {
  const { user } = useAuth();

  const isAdmin =
    user?.role === "admin" ||
    user?.role === "superadmin";

  // ------------------------------------
  // STATE
  // ------------------------------------

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");

  const [productFormOpen, setProductFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);

  const [stockFormOpen, setStockFormOpen] = useState(false);
  const [stockProduct, setStockProduct] = useState(null);
  const [stockType, setStockType] = useState("inbound");

  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [showFavourites, setShowFavourites] = useState(false);

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);

  const [isBulkSaving, setIsBulkSaving] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  const queryClient = useQueryClient();

  // ------------------------------------
  // LOAD PRODUCT CATEGORIES
  // ------------------------------------

  const {
    data: productCategories = [],
  } = useQuery({
    queryKey: ["productCategories"],
    queryFn: () => db.entities.ProductCategory.list(),
  });

  // ------------------------------------
  // LOAD PRODUCTS AND VARIANTS
  // ------------------------------------

  const {
    data: products = [],
    isLoading,
  } = useQuery({
    queryKey: ["products"],
    queryFn: () => db.entities.Product.list(),
  });

  // ------------------------------------
  // CREATE PRODUCT
  // ------------------------------------

  const createProduct = useMutation({
    mutationFn: (data) =>
      db.entities.Product.create(data),

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["products"],
      });
    },
  });

  // ------------------------------------
  // UPDATE PRODUCT
  // ------------------------------------

  const updateProduct = useMutation({
    mutationFn: ({ id, data }) =>
      db.entities.Product.update(id, data),

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["products"],
      });
    },
  });

  // ------------------------------------
  // DELETE PRODUCT
  // ------------------------------------

  const deleteProduct = useMutation({
    mutationFn: (id) =>
      db.entities.Product.delete(id),

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["products"],
      });
    },
  });

  // ------------------------------------
  // CREATE STOCK MOVEMENT
  // ------------------------------------

  const createMovement = useMutation({
    mutationFn: (movementData) =>
      db.entities.StockMovement.create(movementData),

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["products"],
      });

      queryClient.invalidateQueries({
        queryKey: ["movements"],
      });
    },
  });

  const handleSaveMovement = async (data) => {
    await createMovement.mutateAsync(data);
  };

  // ------------------------------------
  // SAVE PRODUCT
  // ------------------------------------

  const handleSaveProduct = async (data, id) => {
    if (id) {
      await updateProduct.mutateAsync({
        id,
        data,
      });
    } else {
      await createProduct.mutateAsync(data);
    }

    setProductFormOpen(false);
    setEditingProduct(null);
  };

  // ------------------------------------
  // STOCK IN
  // ------------------------------------

  const handleStockIn = (product) => {
    setStockProduct(product);
    setStockType("inbound");
    setStockFormOpen(true);
  };

  // ------------------------------------
  // STOCK OUT
  // ------------------------------------

  const handleStockOut = (product) => {
    setStockProduct(product);
    setStockType("outbound");
    setStockFormOpen(true);
  };

  // ------------------------------------
  // FAVOURITES
  // ------------------------------------

  const toggleFavourite = (product) => {
    updateProduct.mutate({
      id: product.id,
      data: {
        is_favourite: !product.is_favourite,
      },
    });
  };

  // ------------------------------------
  // BULK SELECTION
  // ------------------------------------

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : [...prev, id]
    );
  };

  const enterSelectionMode = () => {
    setSelectionMode(true);
    setSelectedIds([]);
  };

  const exitSelectionMode = () => {
    setSelectionMode(false);
    setSelectedIds([]);
  };

  // ------------------------------------
  // BULK EDIT
  // ------------------------------------

  const handleBulkApply = async (data) => {
    setIsBulkSaving(true);

    try {
      await Promise.all(
        selectedIds.map((id) =>
          db.entities.Product.update(id, data)
        )
      );

      await queryClient.invalidateQueries({
        queryKey: ["products"],
      });

      exitSelectionMode();
    } catch (error) {
      console.error("Bulk update failed:", error);
      alert(error.message || "Failed to update products.");
    } finally {
      setIsBulkSaving(false);
    }
  };

  // ------------------------------------
  // PRODUCT SEARCH AND FILTERING
  // ------------------------------------

  const filteredProducts = products.filter((product) => {
    const searchTerm = search.toLowerCase().trim();

    const variants = Array.isArray(product.variants)
      ? product.variants
      : [];

    // Search parent product name and SKU
    const matchesParent =
      product.name?.toLowerCase().includes(searchTerm) ||
      product.sku?.toLowerCase().includes(searchTerm);

    // Search variant colors and SKUs
    const matchesVariant = variants.some((variant) =>
      variant.color?.toLowerCase().includes(searchTerm) ||
      variant.sku?.toLowerCase().includes(searchTerm)
    );

    const matchesSearch =
      !searchTerm || matchesParent || matchesVariant;

    const matchesCategory =
      category === "all" ||
      product.category === category;

    const matchesFav =
      !showFavourites || product.is_favourite;

    return (
      matchesSearch &&
      matchesCategory &&
      matchesFav
    );
  });

  // ------------------------------------
  // TOTAL INVENTORY SUMMARY
  // ------------------------------------

  const totalVariantCount = products.reduce(
    (total, product) =>
      total +
      (Array.isArray(product.variants)
        ? product.variants.length
        : 0),
    0
  );

  // ------------------------------------
  // RENDER
  // ------------------------------------

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* HEADER */}

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-bold text-slate-900 tracking-tight">
              Products
            </h1>

            <p className="text-slate-500 mt-1">
              {products.length} products
              {" · "}
              {totalVariantCount} variants in inventory
            </p>
          </div>

          {isAdmin && (
            <div className="flex gap-2 flex-wrap justify-end">

              <Button
                variant={showFavourites ? "default" : "outline"}
                onClick={() =>
                  setShowFavourites((value) => !value)
                }
              >
                <Star
                  className={`w-4 h-4 mr-2 ${
                    showFavourites ? "fill-white" : ""
                  }`}
                />
                Favourites
              </Button>

              <Button
                variant={selectionMode ? "default" : "outline"}
                onClick={
                  selectionMode
                    ? exitSelectionMode
                    : enterSelectionMode
                }
              >
                <Layers className="w-4 h-4 mr-2" />

                {selectionMode
                  ? `${selectedIds.length} selected`
                  : "Bulk Edit"}
              </Button>

              <Button
                variant="outline"
                onClick={() => setCategoryManagerOpen(true)}
              >
                <Settings2 className="w-4 h-4 mr-2" />
                Categories
              </Button>

              <Button
                onClick={() => {
                  setEditingProduct(null);
                  setProductFormOpen(true);
                }}
              >
                <Plus className="w-4 h-4 mr-2" />
                Add Product
              </Button>

            </div>
          )}
        </div>

        {/* WAREHOUSES */}

        <WarehouseBar />

        {/* SEARCH AND FILTER */}

        <div className="flex flex-col sm:flex-row gap-4 mb-6">

          <div className="relative flex-1 flex gap-2">
            <div className="relative flex-1">

              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />

              <Input
                placeholder="Search product, SKU, color or variant SKU..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-10"
              />

            </div>

            <Button
              variant="outline"
              size="icon"
              title="Scan barcode"
              onClick={() => setScannerOpen(true)}
            >
              <ScanLine className="w-4 h-4" />
            </Button>
          </div>

          <Select
            value={category}
            onValueChange={setCategory}
          >
            <SelectTrigger className="w-full sm:w-48">
              <SelectValue />
            </SelectTrigger>

            <SelectContent>
              <SelectItem value="all">
                All Categories
              </SelectItem>

              {productCategories
                .filter((c, i, all) => all.findIndex((x) => x.value === c.value) === i)
                .map((c) => (
                <SelectItem
                  key={c.value}
                  value={c.value}
                >
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

        </div>

        {/* PRODUCT LIST */}

        {isLoading ? (
          <div className="flex items-center justify-center py-16">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-slate-900" />
          </div>

        ) : filteredProducts.length === 0 ? (

          <div className="text-center py-16">
            <Package className="w-12 h-12 text-slate-300 mx-auto mb-4" />

            <p className="text-slate-500">
              No products found
            </p>

            {isAdmin && (
              <Button
                variant="outline"
                className="mt-4"
                onClick={() => {
                  setEditingProduct(null);
                  setProductFormOpen(true);
                }}
              >
                Add your first product
              </Button>
            )}
          </div>

        ) : (

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">

            {filteredProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                onEdit={(p) => {
                  setEditingProduct(p);
                  setProductFormOpen(true);
                }}
                onStockIn={handleStockIn}
                onStockOut={handleStockOut}
                onDelete={(p) => {
                  if (
                    confirm(`Delete "${p.name}"?`)
                  ) {
                    deleteProduct.mutate(p.id);
                  }
                }}
                onToggleFavourite={toggleFavourite}
                selectionMode={selectionMode}
                selected={selectedIds.includes(product.id)}
                onToggleSelect={toggleSelect}
              />
            ))}

          </div>
        )}

        {/* PRODUCT FORM */}

        <ProductForm
          open={productFormOpen}
          onOpenChange={setProductFormOpen}
          product={editingProduct}
          onSave={handleSaveProduct}
        />

        {/* CATEGORY MANAGER */}

        <CategoryManager
          open={categoryManagerOpen}
          onOpenChange={setCategoryManagerOpen}
        />

        {/* STOCK MOVEMENT FORM */}

        <StockMovementForm
          open={stockFormOpen}
          onOpenChange={setStockFormOpen}
          product={stockProduct}
          type={stockType}
          onSave={handleSaveMovement}
        />

        {/* BARCODE SCANNER */}

        <BarcodeScannerModal
          open={scannerOpen}
          onOpenChange={setScannerOpen}
          onScanned={(code) => setSearch(code)}
        />

        {/* BULK EDIT */}

        {selectionMode && (
          <BulkEditBar
            selectedIds={selectedIds}
            allProducts={products}
            productCategories={productCategories}
            onApply={handleBulkApply}
            onCancel={exitSelectionMode}
            isSaving={isBulkSaving}
          />
        )}

      </div>
    </div>
  );
}
