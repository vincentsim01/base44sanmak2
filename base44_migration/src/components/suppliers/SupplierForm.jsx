
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { db } from "@/api/neonClient";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import {
  X,
  Save,
  Truck,
} from "lucide-react";

const initialForm = {
  name: "",
  type: "supplier",
  contact_name: "",
  email: "",
  phone: "",
  address: "",
  website: "",
  category: "",
  payment_terms: "net_30",
  status: "active",
  notes: "",
  is_favourite: false,
};

export default function SupplierForm({
  open,
  onOpenChange,
  supplier,
  onSave,
}) {
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);

  // Fetch categories
  const {
    data: categories = [],
  } = useQuery({
    queryKey: ["supplierCategories"],
    queryFn: () => db.entities.SupplierCategory.list(),
    enabled: open,
  });

  // Load existing supplier when editing
  useEffect(() => {
    if (open) {
      if (supplier) {
        setForm({
          ...initialForm,
          ...supplier,
        });
      } else {
        setForm(initialForm);
      }
    }
  }, [open, supplier]);

  const handleChange = (event) => {
    const { name, value, type, checked } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!form.name.trim()) {
      alert("Please enter a supplier name.");
      return;
    }

    try {
      setSaving(true);

      await onSave(
        {
          ...form,
          name: form.name.trim(),
        },
        supplier?.id
      );
    } catch (error) {
      alert(error.message || "Could not save supplier.");
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">

        {/* HEADER */}
        <div className="sticky top-0 bg-white border-b px-6 py-4 flex items-center justify-between z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center">
              <Truck className="w-5 h-5 text-blue-600" />
            </div>

            <div>
              <h2 className="text-xl font-bold text-slate-900">
                {supplier ? "Edit Supplier" : "Add Supplier"}
              </h2>

              <p className="text-sm text-slate-500">
                Enter supplier or vendor information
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

        {/* FORM */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5">

          {/* BASIC INFORMATION */}
          <div>
            <h3 className="font-semibold text-slate-800 mb-3">
              Basic Information
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

              <div>
                <label className="block text-sm font-medium mb-1">
                  Supplier Name *
                </label>

                <Input
                  name="name"
                  value={form.name}
                  onChange={handleChange}
                  placeholder="Enter supplier name"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Type
                </label>

                <select
                  name="type"
                  value={form.type}
                  onChange={handleChange}
                  className="w-full border rounded-md h-10 px-3 bg-white"
                >
                  <option value="supplier">Supplier</option>
                  <option value="vendor">Vendor</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Contact Person
                </label>

                <Input
                  name="contact_name"
                  value={form.contact_name || ""}
                  onChange={handleChange}
                  placeholder="Contact person"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Category
                </label>

                <select
                  name="category"
                  value={form.category || ""}
                  onChange={handleChange}
                  className="w-full border rounded-md h-10 px-3 bg-white"
                >
                  <option value="">Select category</option>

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

            </div>
          </div>

          {/* CONTACT INFORMATION */}
          <div>
            <h3 className="font-semibold text-slate-800 mb-3">
              Contact Information
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

              <div>
                <label className="block text-sm font-medium mb-1">
                  Email
                </label>

                <Input
                  name="email"
                  type="email"
                  value={form.email || ""}
                  onChange={handleChange}
                  placeholder="supplier@example.com"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Phone
                </label>

                <Input
                  name="phone"
                  value={form.phone || ""}
                  onChange={handleChange}
                  placeholder="Phone number"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Website
                </label>

                <Input
                  name="website"
                  value={form.website || ""}
                  onChange={handleChange}
                  placeholder="https://example.com"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Address
                </label>

                <Input
                  name="address"
                  value={form.address || ""}
                  onChange={handleChange}
                  placeholder="Supplier address"
                />
              </div>

            </div>
          </div>

          {/* PAYMENT AND STATUS */}
          <div>
            <h3 className="font-semibold text-slate-800 mb-3">
              Payment and Status
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

              <div>
                <label className="block text-sm font-medium mb-1">
                  Payment Terms
                </label>

                <select
                  name="payment_terms"
                  value={form.payment_terms || "net_30"}
                  onChange={handleChange}
                  className="w-full border rounded-md h-10 px-3 bg-white"
                >
                  <option value="net_15">Net 15</option>
                  <option value="net_30">Net 30</option>
                  <option value="net_60">Net 60</option>
                  <option value="net_90">Net 90</option>
                  <option value="prepaid">Prepaid</option>
                  <option value="cod">COD</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Status
                </label>

                <select
                  name="status"
                  value={form.status || "active"}
                  onChange={handleChange}
                  className="w-full border rounded-md h-10 px-3 bg-white"
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>

            </div>
          </div>

          {/* NOTES */}
          <div>
            <label className="block text-sm font-medium mb-1">
              Notes
            </label>

            <textarea
              name="notes"
              value={form.notes || ""}
              onChange={handleChange}
              rows={3}
              placeholder="Additional information..."
              className="w-full border rounded-md p-3 text-sm"
            />
          </div>

          {/* FAVOURITE */}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="is_favourite"
              checked={Boolean(form.is_favourite)}
              onChange={handleChange}
              className="w-4 h-4"
            />

            Mark as favourite
          </label>

          {/* BUTTONS */}
          <div className="flex justify-end gap-3 pt-4 border-t">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancel
            </Button>

            <Button type="submit" disabled={saving}>
              <Save className="w-4 h-4 mr-2" />

              {saving
                ? "Saving..."
                : supplier
                  ? "Update Supplier"
                  : "Create Supplier"}
            </Button>
          </div>

        </form>
      </div>
    </div>
  );
}
