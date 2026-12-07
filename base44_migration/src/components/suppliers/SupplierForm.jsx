
import { useEffect, useState } from "react";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";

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
  categories = [],
  onSave,
  isSaving = false,
}) {
  const [form, setForm] = useState({ ...initialForm });

  // Load existing supplier or reset form
  useEffect(() => {
    if (supplier) {
      setForm({
        ...initialForm,
        ...supplier,
        name: supplier.name || "",
        category: supplier.category || "",
        is_favourite: Boolean(supplier.is_favourite),
      });
    } else {
      setForm({ ...initialForm });
    }
  }, [supplier, open]);

  // Update form fields
  const handleChange = (field, value) => {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  // Submit form
  const handleSubmit = async (e) => {
    e.preventDefault();

    if (isSaving) return;

    if (!form.name.trim()) {
      alert("Supplier name is required.");
      return;
    }

    const supplierData = {
      ...form,
      name: form.name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      contact_name: form.contact_name.trim(),
      address: form.address.trim(),
      website: form.website.trim(),
      notes: form.notes.trim(),
    };

    try {
      await onSave(supplierData);
    } catch (error) {
      alert(error.message || "Failed to save supplier.");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">

        <DialogHeader>
          <DialogTitle>
            {supplier ? "Edit Supplier" : "Add Supplier"}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">

          {/* Name and type */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

            <div className="space-y-2">
              <Label>Supplier Name *</Label>
              <Input
                value={form.name}
                onChange={(e) =>
                  handleChange("name", e.target.value)
                }
                placeholder="Enter supplier name"
                required
              />
            </div>

            <div className="space-y-2">
              <Label>Type</Label>
              <select
                className="w-full h-10 rounded-md border bg-background px-3 text-sm"
                value={form.type}
                onChange={(e) =>
                  handleChange("type", e.target.value)
                }
              >
                <option value="supplier">Supplier</option>
                <option value="vendor">Vendor</option>
              </select>
            </div>

          </div>

          {/* Contact details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

            <div className="space-y-2">
              <Label>Contact Person</Label>
              <Input
                value={form.contact_name}
                onChange={(e) =>
                  handleChange("contact_name", e.target.value)
                }
                placeholder="Contact person"
              />
            </div>

            <div className="space-y-2">
              <Label>Email</Label>
              <Input
                type="email"
                value={form.email}
                onChange={(e) =>
                  handleChange("email", e.target.value)
                }
                placeholder="email@example.com"
              />
            </div>

            <div className="space-y-2">
              <Label>Phone</Label>
              <Input
                value={form.phone}
                onChange={(e) =>
                  handleChange("phone", e.target.value)
                }
                placeholder="Phone number"
              />
            </div>

            <div className="space-y-2">
              <Label>Website</Label>
              <Input
                value={form.website}
                onChange={(e) =>
                  handleChange("website", e.target.value)
                }
                placeholder="https://example.com"
              />
            </div>

          </div>

          {/* Address */}
          <div className="space-y-2">
            <Label>Address</Label>
            <Textarea
              value={form.address}
              onChange={(e) =>
                handleChange("address", e.target.value)
              }
              placeholder="Enter supplier address"
            />
          </div>

          {/* Category and payment terms */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">

            <div className="space-y-2">
              <Label>Category</Label>
              <select
                className="w-full h-10 rounded-md border bg-background px-3 text-sm"
                value={form.category}
                onChange={(e) =>
                  handleChange("category", e.target.value)
                }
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

            <div className="space-y-2">
              <Label>Payment Terms</Label>
              <select
                className="w-full h-10 rounded-md border bg-background px-3 text-sm"
                value={form.payment_terms}
                onChange={(e) =>
                  handleChange("payment_terms", e.target.value)
                }
              >
                <option value="due_on_receipt">Due on Receipt</option>
                <option value="net_7">Net 7</option>
                <option value="net_15">Net 15</option>
                <option value="net_30">Net 30</option>
                <option value="net_60">Net 60</option>
              </select>
            </div>

          </div>

          {/* Status */}
          <div className="space-y-2">
            <Label>Status</Label>
            <select
              className="w-full h-10 rounded-md border bg-background px-3 text-sm"
              value={form.status}
              onChange={(e) =>
                handleChange("status", e.target.value)
              }
            >
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>

          {/* Favourite */}
          <div className="flex items-center gap-2">
            <input
              id="is_favourite"
              type="checkbox"
              checked={form.is_favourite}
              onChange={(e) =>
                handleChange("is_favourite", e.target.checked)
              }
            />

            <Label htmlFor="is_favourite">
              Favourite supplier
            </Label>
          </div>

          {/* Notes */}
          <div className="space-y-2">
            <Label>Notes</Label>
            <Textarea
              value={form.notes}
              onChange={(e) =>
                handleChange("notes", e.target.value)
              }
              placeholder="Additional notes..."
            />
          </div>

          {/* Actions */}
          <DialogFooter>

            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isSaving}
            >
              Cancel
            </Button>

            <Button
              type="submit"
              disabled={isSaving}
            >
              {isSaving
                ? "Saving..."
                : supplier
                ? "Update Supplier"
                : "Create Supplier"}
            </Button>

          </DialogFooter>

        </form>
      </DialogContent>
    </Dialog>
  );
}
