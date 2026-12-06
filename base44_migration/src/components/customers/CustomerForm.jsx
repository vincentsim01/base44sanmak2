
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const initialForm = {
  name: "",
  customer_type: "retail",
  company: "",
  email: "",
  phone: "",
  address: "",
  status: "active",
  notes: "",
  is_favourite: false,
};

export default function CustomerForm({
  open,
  onOpenChange,
  customer,
  onSave,
}) {
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setForm(customer ? { ...initialForm, ...customer } : initialForm);
      setError("");
    }
  }, [open, customer]);

  if (!open) return null;

  const updateField = (field, value) => {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!form.name.trim()) {
      setError("Customer name is required.");
      return;
    }

    try {
      setSaving(true);
      setError("");

      await onSave(
        {
          ...form,
          name: form.name.trim(),
        },
        customer?.id
      );

      onOpenChange(false);
    } catch (err) {
      setError(err.message || "Could not save customer.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-xl font-bold">
            {customer ? "Edit Customer" : "Add Customer"}
          </h2>

          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="text-2xl text-slate-400 hover:text-slate-700"
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-sm font-medium">
              Customer Name *
            </label>
            <Input
              value={form.name}
              onChange={(e) => updateField("name", e.target.value)}
              placeholder="Enter customer name"
              required
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium">
                Customer Type
              </label>
              <select
                value={form.customer_type}
                onChange={(e) =>
                  updateField("customer_type", e.target.value)
                }
                className="w-full rounded-md border border-slate-200 bg-white p-2 text-sm"
              >
                <option value="retail">Retail</option>
                <option value="wholesale">Wholesale</option>
                <option value="b2b">B2B</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Status
              </label>
              <select
                value={form.status}
                onChange={(e) => updateField("status", e.target.value)}
                className="w-full rounded-md border border-slate-200 bg-white p-2 text-sm"
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">
              Company
            </label>
            <Input
              value={form.company}
              onChange={(e) => updateField("company", e.target.value)}
              placeholder="Company name"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium">
                Email
              </label>
              <Input
                type="email"
                value={form.email}
                onChange={(e) => updateField("email", e.target.value)}
                placeholder="customer@example.com"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Phone
              </label>
              <Input
                value={form.phone}
                onChange={(e) => updateField("phone", e.target.value)}
                placeholder="Phone number"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">
              Address
            </label>
            <Input
              value={form.address}
              onChange={(e) => updateField("address", e.target.value)}
              placeholder="Customer address"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium">
              Notes
            </label>
            <textarea
              value={form.notes}
              onChange={(e) => updateField("notes", e.target.value)}
              placeholder="Additional notes"
              rows={3}
              className="w-full rounded-md border border-slate-200 p-3 text-sm"
            />
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={Boolean(form.is_favourite)}
              onChange={(e) =>
                updateField("is_favourite", e.target.checked)
              }
            />
            Add to favourites
          </label>

          {error && (
            <p className="rounded-md bg-red-50 p-3 text-sm text-red-600">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>

            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : customer ? "Update Customer" : "Save Customer"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
