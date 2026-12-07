
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { db } from "@/api/neonClient";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

import {
  Search,
  Plus,
  Pencil,
  Trash2,
  Truck,
} from "lucide-react";

import SupplierForm from "@/components/suppliers/SupplierForm";

export default function Suppliers() {
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [selectedType, setSelectedType] = useState("all");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState(null);

  // Fetch suppliers
  const {
    data: suppliers = [],
    isLoading: suppliersLoading,
    error: suppliersError,
  } = useQuery({
    queryKey: ["suppliers"],
    queryFn: () =>
      db.entities.Supplier.list({
        sort: "-created_date",
      }),
  });

  // Fetch supplier categories
  const { data: categories = [] } = useQuery({
    queryKey: ["supplier_categories"],
    queryFn: () => db.entities.SupplierCategory.list(),
  });

  // Close form and reset editing supplier
  const closeForm = (open) => {
    setFormOpen(open);

    if (!open) {
      setEditingSupplier(null);
    }
  };

  // Create supplier
  const createMutation = useMutation({
    mutationFn: (data) => db.entities.Supplier.create(data),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["suppliers"],
      });

      closeForm(false);
    },
  });

  // Update supplier
  const updateMutation = useMutation({
    mutationFn: ({ id, data }) =>
      db.entities.Supplier.update(id, data),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["suppliers"],
      });

      closeForm(false);
    },
  });

  // Delete supplier
  const deleteMutation = useMutation({
    mutationFn: (id) => db.entities.Supplier.delete(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["suppliers"],
      });
    },
  });

  // Save supplier
  const handleSave = async (data) => {
    if (editingSupplier?.id) {
      await updateMutation.mutateAsync({
        id: editingSupplier.id,
        data,
      });
    } else {
      await createMutation.mutateAsync(data);
    }
  };

  // Open create form
const handleCreate = () => {
  setEditingSupplier(null);
  setFormOpen(true);
  console.log("Opening supplier form");
};

  // Open edit form
  const handleEdit = (supplier) => {
    setEditingSupplier(supplier);
    setFormOpen(true);
  };

  // Delete supplier
  const handleDelete = async (supplier) => {
    const confirmed = window.confirm(
      `Are you sure you want to delete ${supplier.name}?`
    );

    if (!confirmed) return;

    try {
      await deleteMutation.mutateAsync(supplier.id);
    } catch (error) {
      alert(error.message || "Failed to delete supplier.");
    }
  };

  // Filter suppliers
  const filteredSuppliers = suppliers.filter((supplier) => {
    const searchText = search.toLowerCase();

    const matchesSearch =
      (supplier.name || "").toLowerCase().includes(searchText) ||
      (supplier.contact_name || "").toLowerCase().includes(searchText) ||
      (supplier.email || "").toLowerCase().includes(searchText);

    const matchesType =
      selectedType === "all" ||
      supplier.type === selectedType;

    const matchesCategory =
      selectedCategory === "all" ||
      supplier.category === selectedCategory;

    return matchesSearch && matchesType && matchesCategory;
  });

  const isSaving =
    createMutation.isPending || updateMutation.isPending;

  return (
    <div className="space-y-6">

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Suppliers</h1>
          <p className="text-sm text-muted-foreground">
            Manage your suppliers and vendors
          </p>
        </div>

        <Button onClick={handleCreate}>
          <Plus className="w-4 h-4 mr-2" />
          Add Supplier
        </Button>
      </div>

      {/* Search and filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />

          <Input
            placeholder="Search suppliers..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        <select
          className="h-10 rounded-md border bg-background px-3 text-sm"
          value={selectedType}
          onChange={(e) => setSelectedType(e.target.value)}
        >
          <option value="all">All Types</option>
          <option value="supplier">Supplier</option>
          <option value="vendor">Vendor</option>
        </select>

        <select
          className="h-10 rounded-md border bg-background px-3 text-sm"
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
        >
          <option value="all">All Categories</option>

          {categories.map((category) => (
            <option
              key={category.id}
              value={category.value}
            >
              {category.name}
            </option>
          ))}
        </select>
      </div>

      {/* Supplier list */}
      {suppliersLoading ? (
        <p className="text-sm text-muted-foreground">
          Loading suppliers...
        </p>
      ) : suppliersError ? (
        <p className="text-sm text-red-500">
          Failed to load suppliers: {suppliersError.message}
        </p>
      ) : filteredSuppliers.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Truck className="w-10 h-10 mx-auto mb-3 text-muted-foreground" />

            <p className="font-medium">
              No suppliers found
            </p>

            <p className="text-sm text-muted-foreground mt-1">
              Add a supplier to get started.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredSuppliers.map((supplier) => (
            <Card key={supplier.id}>
              <CardContent className="p-5 space-y-4">

                <div className="flex justify-between items-start gap-3">
                  <div>
                    <h3 className="font-semibold">
                      {supplier.name}
                    </h3>

                    <p className="text-sm text-muted-foreground">
                      {supplier.contact_name || "No contact person"}
                    </p>
                  </div>

                  <Badge variant="outline">
                    {supplier.type || "supplier"}
                  </Badge>
                </div>

                <div className="space-y-1 text-sm">
                  {supplier.email && (
                    <p>{supplier.email}</p>
                  )}

                  {supplier.phone && (
                    <p>{supplier.phone}</p>
                  )}

                  {supplier.category && (
                    <p className="text-muted-foreground">
                      Category: {supplier.category}
                    </p>
                  )}

                  {supplier.address && (
                    <p className="text-muted-foreground">
                      {supplier.address}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between pt-2 border-t">
                  <Badge
                    variant={
                      supplier.status === "active"
                        ? "default"
                        : "secondary"
                    }
                  >
                    {supplier.status || "active"}
                  </Badge>

                  <div className="flex gap-2">
                    <Button
                      size="icon"
                      variant="outline"
                      onClick={() => handleEdit(supplier)}
                    >
                      <Pencil className="w-4 h-4" />
                    </Button>

                    <Button
                      size="icon"
                      variant="destructive"
                      disabled={deleteMutation.isPending}
                      onClick={() => handleDelete(supplier)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>

              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Supplier form */}
      <SupplierForm
        open={formOpen}
        onOpenChange={closeForm}
        supplier={editingSupplier}
        categories={categories}
        onSave={handleSave}
        isSaving={isSaving}
      />

    </div>
  );
}
