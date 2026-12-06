
import { useState } from "react";
import { db } from "@/api/neonClient";

import {
  useQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import {
  Search,
  Plus,
  Edit,
  Trash2,
  Truck,
  Star,
} from "lucide-react";

import SupplierForm from "@/components/suppliers/SupplierForm";
import SupplierCategoryManager from "@/components/suppliers/SupplierCategoryManager";

export default function Suppliers() {
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [selectedType, setSelectedType] = useState("all");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [showForm, setShowForm] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [showCategories, setShowCategories] = useState(false);

  // --------------------------------------
  // FETCH SUPPLIERS
  // --------------------------------------

  const {
    data: suppliers = [],
    isLoading,
    error,
  } = useQuery({
    queryKey: ["suppliers"],
    queryFn: () => db.entities.Supplier.list({
      sort: "-created_date",
    }),
  });

  // --------------------------------------
  // FETCH SUPPLIER CATEGORIES
  // --------------------------------------

  const {
    data: categories = [],
  } = useQuery({
    queryKey: ["supplier_categories"],
    queryFn: () => db.entities.SupplierCategory.list(),
  });

  // --------------------------------------
  // CREATE SUPPLIER
  // --------------------------------------

  const createMutation = useMutation({
    mutationFn: (data) =>
      db.entities.Supplier.create(data),

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["suppliers"],
      });

      setShowForm(false);
      setEditingSupplier(null);
    },
  });

  // --------------------------------------
  // UPDATE SUPPLIER
  // --------------------------------------

  const updateMutation = useMutation({
    mutationFn: ({ id, data }) =>
      db.entities.Supplier.update(id, data),

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["suppliers"],
      });

      setShowForm(false);
      setEditingSupplier(null);
    },
  });

  // --------------------------------------
  // DELETE SUPPLIER
  // --------------------------------------

  const deleteMutation = useMutation({
    mutationFn: (id) =>
      db.entities.Supplier.delete(id),

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["suppliers"],
      });
    },
  });

  // --------------------------------------
  // SAVE SUPPLIER
  // --------------------------------------

  const handleSave = (data) => {
    if (editingSupplier) {
      updateMutation.mutate({
        id: editingSupplier.id,
        data,
      });
    } else {
      createMutation.mutate(data);
    }
  };

  // --------------------------------------
  // DELETE CONFIRMATION
  // --------------------------------------

  const handleDelete = (id) => {
    if (window.confirm("Are you sure you want to delete this supplier?")) {
      deleteMutation.mutate(id);
    }
  };

  // --------------------------------------
  // FILTER SUPPLIERS
  // --------------------------------------

  const filteredSuppliers = suppliers.filter((supplier) => {
    const matchesSearch =
      supplier.name?.toLowerCase().includes(search.toLowerCase()) ||
      supplier.contact_name?.toLowerCase().includes(search.toLowerCase()) ||
      supplier.email?.toLowerCase().includes(search.toLowerCase());

    const matchesType =
      selectedType === "all" ||
      supplier.type === selectedType;

    const matchesCategory =
      selectedCategory === "all" ||
      String(supplier.category_id) === String(selectedCategory);

    return matchesSearch && matchesType && matchesCategory;
  });

  // --------------------------------------
  // LOADING AND ERROR
  // --------------------------------------

  if (isLoading) {
    return (
      <div className="p-6">
        Loading suppliers...
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 text-red-500">
        Error loading suppliers: {error.message}
      </div>
    );
  }

  // --------------------------------------
  // MAIN PAGE
  // --------------------------------------

  return (
    <div className="p-6 space-y-6">

      {/* HEADER */}

      <div className="flex flex-col md:flex-row justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">
            Suppliers
          </h1>

          <p className="text-gray-500">
            Manage your suppliers and supplier information.
          </p>
        </div>

        <div className="flex gap-2">
          <Button
            variant="outline"
            onClick={() => setShowCategories(true)}
          >
            Manage Categories
          </Button>

          <Button
            onClick={() => {
              setEditingSupplier(null);
              setShowForm(true);
            }}
          >
            <Plus className="w-4 h-4 mr-2" />
            Add Supplier
          </Button>
        </div>
      </div>

      {/* SEARCH AND FILTERS */}

      <div className="flex flex-col md:flex-row gap-3">

        <div className="relative flex-1">
          <Search className="absolute left-3 top-3 w-4 h-4 text-gray-400" />

          <Input
            placeholder="Search suppliers..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10"
          />
        </div>

        <select
          value={selectedType}
          onChange={(e) => setSelectedType(e.target.value)}
          className="border rounded-md px-3 py-2"
        >
          <option value="all">All Types</option>
          <option value="supplier">Supplier</option>
          <option value="manufacturer">Manufacturer</option>
          <option value="distributor">Distributor</option>
        </select>

        <select
          value={selectedCategory}
          onChange={(e) => setSelectedCategory(e.target.value)}
          className="border rounded-md px-3 py-2"
        >
          <option value="all">All Categories</option>

          {categories.map((category) => (
            <option
              key={category.id}
              value={category.id}
            >
              {category.name}
            </option>
          ))}
        </select>

      </div>

      {/* SUPPLIER LIST */}

      <div className="bg-white border rounded-lg overflow-hidden">

        {filteredSuppliers.length === 0 ? (
          <div className="p-10 text-center text-gray-500">
            <Truck className="w-10 h-10 mx-auto mb-3 opacity-40" />

            <p>No suppliers found.</p>
          </div>
        ) : (
          <div className="divide-y">

            {filteredSuppliers.map((supplier) => (

              <div
                key={supplier.id}
                className="p-4 flex flex-col md:flex-row justify-between gap-4"
              >

                <div className="flex-1">

                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold">
                      {supplier.name}
                    </h3>

                    {supplier.is_favourite && (
                      <Star className="w-4 h-4 text-yellow-500 fill-yellow-500" />
                    )}
                  </div>

                  <p className="text-sm text-gray-500">
                    {supplier.contact_name || "No contact person"}
                  </p>

                  <div className="text-sm text-gray-500 mt-2 space-y-1">
                    <p>{supplier.email || "No email"}</p>
                    <p>{supplier.phone || "No phone"}</p>
                    <p>{supplier.company || ""}</p>
                  </div>

                </div>

                <div className="flex items-center gap-2">

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setEditingSupplier(supplier);
                      setShowForm(true);
                    }}
                  >
                    <Edit className="w-4 h-4 mr-1" />
                    Edit
                  </Button>

                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => handleDelete(supplier.id)}
                  >
                    <Trash2 className="w-4 h-4 mr-1" />
                    Delete
                  </Button>

                </div>

              </div>

            ))}

          </div>
        )}

      </div>

      {/* SUPPLIER FORM */}

      {showForm && (
        <SupplierForm
          supplier={editingSupplier}
          categories={categories}
          onSave={handleSave}
          onClose={() => {
            setShowForm(false);
            setEditingSupplier(null);
          }}
          isSaving={
            createMutation.isPending ||
            updateMutation.isPending
          }
        />
      )}

      {/* CATEGORY MANAGER */}

      {showCategories && (
        <SupplierCategoryManager
          categories={categories}
          onClose={() => setShowCategories(false)}
        />
      )}

    </div>
  );
}
