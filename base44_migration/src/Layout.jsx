import { Link } from "react-router-dom";
import { createPageUrl } from "@/utils";
import {
  LayoutDashboard,
  Package,
  ArrowRightLeft,
  Warehouse,
  Menu,
  X,
  Truck,
  Users,
  ShoppingCart,
} from "lucide-react";
import { useState } from "react";
import CurrencySelector from "./components/CurrencySelector";
import { cn } from "@/lib/utils";
import { useAuth } from "@/lib/AuthContext";

const adminNavItems = [
  { name: "Dashboard", page: "Dashboard", icon: LayoutDashboard },
  { name: "Products", page: "Products", icon: Package },
  { name: "POS", page: "POS", icon: ShoppingCart },
  { name: "Movements", page: "Movements", icon: ArrowRightLeft },
  { name: "Suppliers", page: "Suppliers", icon: Truck },
  { name: "Customers", page: "Customers", icon: Users },
  { name: "Transactions", page: "CustomerTransactions", icon: ShoppingCart },
];

const userNavItems = [
  { name: "Products", page: "Products", icon: Package },
  { name: "POS", page: "POS", icon: ShoppingCart },
];

export default function Layout({ children, currentPageName }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { user, logout } = useAuth();
  const isAdmin = user?.role === "admin";
  const navItems = isAdmin ? adminNavItems : userNavItems;

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Desktop Sidebar */}
      <div className="hidden lg:fixed lg:inset-y-0 lg:flex lg:w-64 lg:flex-col">
        <div className="flex flex-col flex-grow bg-white border-r border-slate-200">
          <div className="flex items-center gap-3 px-6 py-5 border-b border-slate-100">
            <div className="p-2 rounded-xl bg-slate-900">
              <Warehouse className="w-5 h-5 text-white" />
            </div>
            <span className="font-semibold text-slate-900 tracking-tight">
              Inventory Hub
            </span>
          </div>

          <nav className="flex-1 px-4 py-6 space-y-1">
            {navItems.map((item) => {
              const isActive = currentPageName === item.page;

              return (
                <Link
                  key={item.page}
                  to={createPageUrl(item.page)}
                  className={cn(
                    "flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all duration-200",
                    isActive
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  )}
                >
                  <item.icon className="w-5 h-5" />
                  {item.name}
                </Link>
              );
            })}
          </nav>

          <div className="px-4 py-4 border-t border-slate-100">
            <button
              onClick={logout}
              className="w-full text-left text-sm text-slate-500 hover:text-slate-900 mb-4"
            >
              Sign out
            </button>
            <p className="text-xs text-slate-400 mb-2">Currency</p>
            <CurrencySelector />
          </div>
        </div>
      </div>

      {/* Mobile Header */}
      <div className="lg:hidden fixed top-0 left-0 right-0 bg-white border-b border-slate-200 z-50">
        <div className="flex items-center justify-between px-4 py-4">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-slate-900">
              <Warehouse className="w-5 h-5 text-white" />
            </div>
            <span className="font-semibold text-slate-900">
              Inventory Hub
            </span>
          </div>

          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="p-2 rounded-lg hover:bg-slate-100"
          >
            {mobileMenuOpen ? (
              <X className="w-5 h-5" />
            ) : (
              <Menu className="w-5 h-5" />
            )}
          </button>
        </div>

        {mobileMenuOpen && (
          <nav className="px-4 pb-4 space-y-1">
            {navItems.map((item) => {
              const isActive = currentPageName === item.page;

              return (
                <Link
                  key={item.page}
                  to={createPageUrl(item.page)}
                  onClick={() => setMobileMenuOpen(false)}
                  className={cn(
                    "flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all",
                    isActive
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100"
                  )}
                >
                  <item.icon className="w-5 h-5" />
                  {item.name}
                </Link>
              );
            })}
          </nav>
        )}
      </div>

      {/* Main Content */}
      <div className="lg:pl-64">
        <main className="pt-16 lg:pt-0">
          {children}
        </main>
      </div>
    </div>
  );
}