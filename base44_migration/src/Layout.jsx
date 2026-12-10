
import { Link, useNavigate } from "react-router-dom";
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
  LogIn,
  LogOut,
  UserPlus,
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
  {
    name: "Transactions",
    page: "CustomerTransactions",
    icon: ShoppingCart,
  },
];

const userNavItems = [
  { name: "Products", page: "Products", icon: Package },
  { name: "POS", page: "POS", icon: ShoppingCart },
];

export default function Layout({ children, currentPageName }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const { user, logout, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const isAdmin = user?.role === "admin";
  const navItems = isAdmin ? adminNavItems : userNavItems;

  const handleLogout = () => {
    logout();
    setMobileMenuOpen(false);
    navigate("/login");
  };

  const AuthButtons = ({ mobile = false }) => (
    <div className={cn("space-y-2", mobile ? "mt-3" : "mb-4")}>
      {!isAuthenticated ? (
        <>
          <Link
            to="/login"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            <LogIn className="w-5 h-5" />
            Login
          </Link>
        </>
      ) : (
        <>
          {isAdmin && (
            <Link
              to="/register"
              onClick={() => setMobileMenuOpen(false)}
              className="flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100"
            >
              <UserPlus className="w-5 h-5" />
              Register User
            </Link>
          )}

          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-red-600 hover:bg-red-50"
          >
            <LogOut className="w-5 h-5" />
            Logout
          </button>
        </>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50">

      {/* DESKTOP SIDEBAR */}
      <div className="hidden lg:fixed lg:inset-y-0 lg:flex lg:w-64 lg:flex-col">
        <div className="flex flex-col flex-grow bg-white border-r border-slate-200">

          {/* Logo */}
          <div className="flex items-center gap-3 px-6 py-5 border-b border-slate-100">
            <div className="p-2 rounded-xl bg-slate-900">
              <Warehouse className="w-5 h-5 text-white" />
            </div>
            <span className="font-semibold text-slate-900 tracking-tight">
              Inventory Hub
            </span>
          </div>

          {/* User information */}
          {isAuthenticated && (
            <div className="px-6 py-4 border-b border-slate-100">
              <p className="text-sm font-medium text-slate-900">
                {user?.name}
              </p>
              <p className="text-xs text-slate-500">
                {user?.role === "admin" ? "Administrator" : "User"}
              </p>
            </div>
          )}

          {/* Navigation */}
          <nav className="flex-1 px-4 py-6 space-y-1 overflow-y-auto">
            {isAuthenticated &&
              navItems.map((item) => {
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

          {/* Authentication buttons */}
          <div className="px-4 py-4 border-t border-slate-100">
            <AuthButtons />

            <p className="text-xs text-slate-400 mb-2">
              Currency
            </p>
            <CurrencySelector />
          </div>
        </div>
      </div>

      {/* MOBILE HEADER */}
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

        {/* Mobile Navigation */}
        {mobileMenuOpen && (
          <div className="px-4 pb-4 max-h-[80vh] overflow-y-auto">

            {isAuthenticated && (
              <div className="px-4 py-3 border-b border-slate-100 mb-3">
                <p className="text-sm font-medium text-slate-900">
                  {user?.name}
                </p>
                <p className="text-xs text-slate-500">
                  {user?.role === "admin" ? "Administrator" : "User"}
                </p>
              </div>
            )}

            <nav className="space-y-1">
              {isAuthenticated &&
                navItems.map((item) => {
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

            <div className="border-t border-slate-100 mt-4 pt-4">
              <AuthButtons mobile />

              <p className="text-xs text-slate-400 mb-2">
                Currency
              </p>
              <CurrencySelector />
            </div>
          </div>
        )}
      </div>

      {/* MAIN CONTENT */}
      <div className="lg:pl-64">
        <main className="pt-16 lg:pt-0">
          {children}
        </main>
      </div>
    </div>
  );
}
