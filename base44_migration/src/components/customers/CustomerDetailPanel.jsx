
import { X, Mail, Phone, Building2, MapPin, Star } from "lucide-react";

export default function CustomerDetailPanel({ customer, onClose }) {
  if (!customer) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40">
      <div className="h-full w-full max-w-lg overflow-y-auto bg-white p-6 shadow-xl">
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-xl font-bold text-slate-900">
            Customer Details
          </h2>

          <button
            onClick={onClose}
            className="rounded-lg p-2 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-6 flex items-center gap-4">
          <div className="flex h-14 w-14 items-center justify-center rounded-xl bg-slate-100 text-xl font-bold text-slate-600">
            {customer.name?.charAt(0).toUpperCase()}
          </div>

          <div>
            <h3 className="text-lg font-semibold">{customer.name}</h3>
            <p className="text-sm capitalize text-slate-500">
              {customer.customer_type}
            </p>
          </div>

          {customer.is_favourite && (
            <Star className="ml-auto h-5 w-5 fill-amber-400 text-amber-400" />
          )}
        </div>

        <div className="space-y-5">
          <div>
            <p className="mb-2 text-xs font-semibold uppercase text-slate-400">
              Customer Information
            </p>

            {customer.company && (
              <div className="flex items-center gap-3 py-2 text-sm">
                <Building2 className="h-4 w-4 text-slate-400" />
                {customer.company}
              </div>
            )}

            {customer.email && (
              <div className="flex items-center gap-3 py-2 text-sm">
                <Mail className="h-4 w-4 text-slate-400" />
                <a href={`mailto:${customer.email}`} className="hover:underline">
                  {customer.email}
                </a>
              </div>
            )}

            {customer.phone && (
              <div className="flex items-center gap-3 py-2 text-sm">
                <Phone className="h-4 w-4 text-slate-400" />
                {customer.phone}
              </div>
            )}

            {customer.address && (
              <div className="flex items-start gap-3 py-2 text-sm">
                <MapPin className="mt-0.5 h-4 w-4 text-slate-400" />
                {customer.address}
              </div>
            )}
          </div>

          <div className="border-t pt-5">
            <p className="mb-2 text-xs font-semibold uppercase text-slate-400">
              Status
            </p>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-sm capitalize">
              {customer.status || "active"}
            </span>
          </div>

          {customer.notes && (
            <div className="border-t pt-5">
              <p className="mb-2 text-xs font-semibold uppercase text-slate-400">
                Notes
              </p>
              <p className="whitespace-pre-wrap text-sm text-slate-600">
                {customer.notes}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
