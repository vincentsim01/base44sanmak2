
import { useState } from "react";
import { db } from "@/api/neonClient";
import {
  useQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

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
  Truck,
  Mail,
  Phone,
  Globe,
  Edit,
  Trash2,
  Users,
  Settings2,
  Star,
} from "lucide-react";

import SupplierForm from "../components/suppliers/SupplierForm";
import SupplierCategoryManager from "../components/suppliers/SupplierCategoryManager";

const paymentLabels = {
  net_15: "Net 15",
  net_30: "Net 30",
  net_60: "Net 60",
  net_90: "Net 90",
  prepaid: "Prepaid",
  cod: "COD",
};

export default function Suppliers() {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false);
  const [showFavourites, setShowFavourites] = useState(false);

  const queryClient = useQueryClient();

  // Fetch supplier categories from Render API
  const {
    data: supplierCategories = [],
    isLoading: categoriesLoading,
  } = useQuery({
    queryKey: ["supplierCategories"],
    queryFn: async () => {
      const data = await db.entities.SupplierCategory.list();

      if (!Array.isArray(data)) {
        throw new Error("Supplier categories API did not return an array");
      }

      return data;
    },
  });

  // Fetch suppliers from Render API
  const {
    data: suppliers = [],
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["suppliers"],
    queryFn: async () => {
      const data = await db.entities.Supplier.list();

      if (!Array.isArray(data)) {
        throw new Error("Supplier API did not return an array");
      }

      return data;
    },
  });

  // Create supplier
  const createSupplier = useMutation({
    mutationFn: (data) => db.entities.Supplier.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["suppliers"],
      });
    },
  });

  // Update supplier
  const updateSupplier = useMutation({
    mutationFn: ({ id, data }) =>
      db.entities.Supplier.update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["suppliers"],
      });
    },
  });

  // Delete supplier
  const deleteSupplier = useMutation({
    mutationFn: (id) => db.entities.Supplier.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["suppliers"],
      });
    },
  });

  // Save supplier
  const handleSave = async (data, id) => {
    try {
      if (id) {
        await updateSupplier.mutateAsync({ id, data });
      } else {
        await createSupplier.mutateAsync(data);
      }

      setFormOpen(false);
      setEditing(null);
    } catch (error) {
      alert(error.message || "Could not save supplier");
    }
  };

  // Toggle favourite
  const toggleFavourite = (supplier) => {
    updateSupplier.mutate({
      id: supplier.id,
      data: {
        is_favourite: !supplier.is_favourite,
      },
    });
  };

  // Delete supplier
  const handleDelete = (id) => {
    const confirmed = window.confirm(
      "Are you sure you want to delete this supplier?"
    );

    if (confirmed) {
      deleteSupplier.mutate(id);
    }
  };

  // Filter suppliers
  const filtered = suppliers.filter((supplier) => {
    const searchText = search.toLowerCase();

    const matchesSearch =
      supplier.name?.toLowerCase().includes(searchText) ||
      supplier.contact_name?.toLowerCase().includes(searchText);

    const matchesType =
      typeFilter === "all" || supplier.type === typeFilter;

    const matchesCategory =
      categoryFilter === "all" ||
      supplier.category === categoryFilter;

    const matchesFavourite =
      !showFavourites || supplier.is_favourite;

    return (
      matchesSearch &&
      matchesType &&
      matchesCategory &&
      matchesFavourite
    );
  });

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">

        {/* HEADER */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-bold text-slate-900 tracking-tight">
              Suppliers & Vendors
            </h1>

            <p className="text-slate-500 mt-1">
              {suppliers.length} contacts
            </p>
          </div>

          <div className="flex gap-2 flex-wrap">
            <Button
              variant={showFavourites ? "default" : "outline"}
              onClick={() => setShowFavourites((value) => !value)}
            >
              <Star
                className={`w-4 h-4 mr-2 ${
                  showFavourites ? "fill-white" : ""
                }`}
              />
              Favourites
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
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus className="w-4 h-4 mr-2" />
              Add Supplier
            </Button>
          </div>
        </div>

        {/* SEARCH AND FILTERS */}
        <div className="flex flex-col sm:flex-row gap-4 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />

            <Input
              placeholder="Search by name or contact..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-10"
            />
          </div>

          <Select
            value={typeFilter}
            onValueChange={setTypeFilter}
          >
            <SelectTrigger className="w-full sm:w-44">
              <SelectValue />
            </SelectTrigger>

            <SelectContent>
              <SelectItem value="all">All Types</SelectItem>
              <SelectItem value="supplier">Suppliers</SelectItem>
              <SelectItem value="vendor">Vendors</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={categoryFilter}
            onValueChange={setCategoryFilter}
          >
            <SelectTrigger className="w-full sm:w-44">
              <SelectValue placeholder="All Categories" />
            </SelectTrigger>

            <SelectContent>
              <SelectItem value="all">All Categories</SelectItem>

              {supplierCategories.map((category) => (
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

        {/* LOADING */}
        {isLoading ? (
          <div className="flex items-center justify-center py-16">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-slate-900" />

            <span className="ml-3 text-slate-500">
              Loading suppliers from API...
            </span>
          </div>
        ) : isError ? (
          /* ERROR */
          <div className="text-center py-16">
            <p className="text-red-500 mb-3">
              Failed to fetch suppliers: {error?.message}
            </p>

            <Button
              variant="outline"
              onClick={() => refetch()}
            >
              Try Again
            </Button>
          </div>
        ) : filtered.length === 0 ? (
          /* EMPTY */
          <div className="text-center py-16">
            <Users className="w-12 h-12 text-slate-300 mx-auto mb-4" />

            <p className="text-slate-500">
              No suppliers or vendors found
            </p>

            <Button
              variant="outline"
              className="mt-4"
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              Add your first supplier
            </Button>
          </div>
        ) : (
          /* SUPPLIER CARDS */
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filtered.map((supplier) => (
              <Card
                key={supplier.id}
                className="p-5 border-0 shadow-sm hover:shadow-md transition-all group"
              >
                {/* SUPPLIER HEADER */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center flex-shrink-0">
                      <Truck className="w-6 h-6 text-slate-500" />
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-semibold text-slate-900">
                          {supplier.name}
                        </h3>

                        <Badge
                          className={
                            supplier.type === "vendor"
                              ? "bg-purple-100 text-purple-700"
                              : "bg-blue-100 text-blue-700"
                          }
                        >
                          {supplier.type}
                        </Badge>

                        <Badge
                          className={
                            supplier.status === "active"
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-slate-100 text-slate-600"
                          }
                        >
                          {supplier.status}
                        </Badge>

                        {supplier.category && (
                          <Badge variant="outline" className="text-xs">
                            {supplierCategories.find(
                              (category) =>
                                category.value === supplier.category
                            )?.name || supplier.category}
                          </Badge>
                        )}
                      </div>

                      {supplier.contact_name && (
                        <p className="text-sm text-slate-500 mt-0.5">
                          {supplier.contact_name}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* ACTION BUTTONS */}
                  <div className="flex gap-1 items-center">
                    <button
                      onClick={() => toggleFavourite(supplier)}
                      className="p-1 rounded hover:bg-slate-100 transition-colors"
                      title="Toggle favourite"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          supplier.is_favourite
                            ? "fill-amber-400 text-amber-400"
                            : "text-slate-300 hover:text-amber-400"
                        }`}
                      />
                    </button>

                    <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditing(supplier);
                          setFormOpen(true);
                        }}
                      >
                        <Edit className="w-4 h-4" />
                      </Button>

                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDelete(supplier.id)}
                      >
                        <Trash2 className="w-4 h-4 text-red-400" />
                      </Button>
                    </div>
                  </div>
                </div>

                {/* SUPPLIER DETAILS */}
                <div className="mt-4 grid grid-cols-2 gap-2 text-sm text-slate-600">
                  {supplier.email && (
                    <a
                      href={`mailto:${supplier.email}`}
                      className="flex items-center gap-2 hover:text-slate-900 truncate"
                    >
                      <Mail className="w-4 h-4 flex-shrink-0 text-slate-400" />
                      <span className="truncate">{supplier.email}</span>
                    </a>
                  )}

                  {supplier.phone && (
                    <div className="flex items-center gap-2 truncate">
                      <Phone className="w-4 h-4 flex-shrink-0 text-slate-400" />
                      <span className="truncate">{supplier.phone}</span>
                    </div>
                  )}

                  {supplier.website && (
                    <a
                      href={
                        supplier.website.startsWith("http")
                          ? supplier.website
                          : `https://${supplier.website}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 hover:text-slate-900 truncate"
                    >
                      <Globe className="w-4 h-4 flex-shrink-0 text-slate-400" />
                      <span className="truncate">
                        {supplier.website.replace(/^https?:\/\//, "")}
                      </span>
                    </a>
                  )}

                  {supplier.payment_terms && (
                    <div className="flex items-center gap-2">
                      <span className="text-slate-400">Terms:</span>
                      <span>
                        {paymentLabels[supplier.payment_terms] ||
                          supplier.payment_terms}
                      </span>
                    </div>
                  )}
                </div>

                {/* NOTES */}
                {supplier.notes && (
                  <p className="mt-3 text-sm text-slate-500 bg-slate-50 rounded-lg px-3 py-2">
                    {supplier.notes}
                  </p>
                )}
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* CATEGORY MANAGER */}
      <SupplierCategoryManager
        open={categoryManagerOpen}
        onOpenChange={setCategoryManagerOpen}
      />

      {/* SUPPLIER FORM */}
      <SupplierForm
        open={formOpen}
        onOpenChange={setFormOpen}
        supplier={editing}
        onSave={handleSave}
      />
    </div>
  );
}
