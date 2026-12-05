
import { useState } from "react";
import {
  useQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";

import { db } from "@/api/neonClient";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import {
  X,
  Plus,
  Trash2,
  FolderOpen,
} from "lucide-react";

export default function SupplierCategoryManager({
  open,
  onOpenChange,
}) {
  const [categoryName, setCategoryName] = useState("");

  const queryClient = useQueryClient();

  // FETCH CATEGORIES
  const {
    data: categories = [],
    isLoading,
    isError,
    error,
  } = useQuery({
    queryKey: ["supplierCategories"],
    queryFn: async () => {
      const data = await db.entities.SupplierCategory.list();

      if (!Array.isArray(data)) {
        throw new Error("Category API did not return an array");
      }

      return data;
    },
    enabled: open,
  });

  // CREATE CATEGORY
  const createCategory = useMutation({
    mutationFn: (data) =>
      db.entities.SupplierCategory.create(data),

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["supplierCategories"],
      });
    },
  });

  // DELETE CATEGORY
  const deleteCategory = useMutation({
    mutationFn: (id) =>
      db.entities.SupplierCategory.delete(id),

    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["supplierCategories"],
      });
    },
  });

  // ADD CATEGORY
  const handleAddCategory = async (event) => {
    event.preventDefault();

    const name = categoryName.trim();

    if (!name) {
      alert("Please enter a category name.");
      return;
    }

    const value = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "");

    if (categories.some((category) => category.value === value)) {
      alert("This category already exists.");
      return;
    }

    try {
      await createCategory.mutateAsync({
        name,
        value,
      });

      setCategoryName("");
    } catch (error) {
      alert(error.message || "Could not create category.");
    }
  };

  // DELETE CATEGORY
  const handleDeleteCategory = async (category) => {
    const confirmed = window.confirm(
      `Delete category "${category.name}"?`
    );

    if (!confirmed) return;

    try {
      await deleteCategory.mutateAsync(category.id);
    } catch (error) {
      alert(error.message || "Could not delete category.");
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-lg max-h-[85vh] overflow-y-auto">

        {/* HEADER */}
        <div className="sticky top-0 bg-white border-b px-6 py-4 flex items-center justify-between z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-purple-100 flex items-center justify-center">
              <FolderOpen className="w-5 h-5 text-purple-600" />
            </div>

            <div>
              <h2 className="text-xl font-bold text-slate-900">
                Supplier Categories
              </h2>
              <p className="text-sm text-slate-500">
                Manage your supplier categories
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="p-2 rounded-lg hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">

          {/* ADD CATEGORY */}
          <form
            onSubmit={handleAddCategory}
            className="space-y-3"
          >
            <label className="block text-sm font-medium text-slate-700">
              New Category
            </label>

            <div className="flex gap-2">
              <Input
                value={categoryName}
                onChange={(event) =>
                  setCategoryName(event.target.value)
                }
                placeholder="e.g. Clothing, Packaging, Accessories"
              />

              <Button
                type="submit"
                disabled={
                  createCategory.isPending ||
                  !categoryName.trim()
                }
              >
                <Plus className="w-4 h-4 mr-1" />
                Add
              </Button>
            </div>
          </form>

          {/* CATEGORY LIST */}
          <div>
            <h3 className="font-semibold text-slate-800 mb-3">
              Existing Categories ({categories.length})
            </h3>

            {isLoading ? (
              <p className="text-sm text-slate-500 py-4">
                Loading categories...
              </p>
            ) : isError ? (
              <p className="text-sm text-red-500 py-4">
                Failed to load categories: {error?.message}
              </p>
            ) : categories.length === 0 ? (
              <div className="text-center py-8 bg-slate-50 rounded-lg">
                <FolderOpen className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                <p className="text-sm text-slate-500">
                  No categories created yet.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {categories.map((category) => (
                  <div
                    key={category.id}
                    className="flex items-center justify-between border rounded-lg p-3 hover:bg-slate-50"
                  >
                    <div>
                      <p className="font-medium text-slate-800">
                        {category.name}
                      </p>
                      <p className="text-xs text-slate-400">
                        {category.value}
                      </p>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        handleDeleteCategory(category)
                      }
                      disabled={deleteCategory.isPending}
                    >
                      <Trash2 className="w-4 h-4 text-red-500" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* FOOTER */}
          <div className="flex justify-end border-t pt-4">
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Close
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
