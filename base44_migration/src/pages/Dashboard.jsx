import { db } from '@/api/neonClient';
import { useQuery } from '@tanstack/react-query';
import { Package, TrendingUp, AlertTriangle, DollarSign } from 'lucide-react';
import MonthlySalesTrend from '../components/dashboard/MonthlySalesTrend';
import TopProducts from '../components/dashboard/TopProducts';
import RevenueByCustomerType from '../components/dashboard/RevenueByCustomerType';
import StatsCard from '../components/dashboard/StatsCard';
import LowStockAlert from '../components/dashboard/LowStockAlert';
import RecentMovements from '../components/dashboard/RecentMovements';
import CategoryChart from '../components/dashboard/CategoryChart';
import ExportButton from '../components/dashboard/ExportButton';
import ImportButton from '../components/dashboard/ImportButton';
import { formatTotalItems } from '../components/dashboard/formatQuantity';

export default function Dashboard() {
  const { data: products = [], isLoading: loadingProducts } = useQuery({
    queryKey: ['products'],
    queryFn: () => db.entities.Product.list(),
  });

  const { data: movements = [], isLoading: loadingMovements } = useQuery({
    queryKey: ['movements'],
    queryFn: () => db.entities.StockMovement.list('-created_date', 20),
  });

  const { data: allMovements = [] } = useQuery({
    queryKey: ['movements', 'all'],
    queryFn: () => db.entities.StockMovement.list('-created_date'),
  });

  const { data: transactions = [] } = useQuery({
    queryKey: ['customer_transactions'],
    queryFn: () => db.entities.CustomerTransaction.list('-date'),
  });

  const { data: customers = [] } = useQuery({
    queryKey: ['customers'],
    queryFn: () => db.entities.Customer.list(),
  });

  const { data: suppliers = [] } = useQuery({
    queryKey: ['suppliers'],
    queryFn: () => db.entities.Supplier.list(),
  });

  const totalItems = products.reduce(
    (sum, p) => sum + Number(p.quantity || 0),
    0
  );
  const totalValue = products.reduce(
    (sum, p) => sum + (p.quantity || 0) * (p.unit_price || 0),
    0
  );
  const lowStockCount = products.filter(
    (p) => p.quantity <= p.min_stock_level && p.status === 'active'
  ).length;
  const activeProducts = products.filter((p) => p.status === 'active').length;

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold text-slate-900 tracking-tight">
              Dashboard
            </h1>
            <p className="text-slate-500 mt-1">Warehouse inventory overview</p>
          </div>
          <div className="flex flex-col gap-3 sm:items-end">
            <div className="flex flex-wrap gap-2">
              <ExportButton
                label="Export Products"
                sheetName="Products"
                fileName={`products-${new Date().toISOString().slice(0, 10)}.xls`}
                rows={products.map((p) => ({
                  Name: p.name,
                  SKU: p.sku,
                  Category: p.category,
                  Quantity: p.quantity,
                  Min_Stock_Level: p.min_stock_level,
                  Warehouse_Location: p.warehouse_location,
                  Unit_Price: p.unit_price,
                  Stock_Value: (p.quantity || 0) * (p.unit_price || 0),
                  Supplier: p.supplier,
                  Status: p.status,
                }))}
                disabled={loadingProducts}
              />
              <ExportButton
                label="Export Suppliers"
                sheetName="Suppliers"
                fileName={`suppliers-${new Date().toISOString().slice(0, 10)}.xls`}
                rows={suppliers.map((s) => ({
                  Name: s.name,
                  Type: s.type,
                  Contact_Name: s.contact_name,
                  Email: s.email,
                  Phone: s.phone,
                  Address: s.address,
                  Website: s.website,
                  Payment_Terms: s.payment_terms,
                  Status: s.status,
                }))}
              />
              <ExportButton
                label="Export Customers"
                sheetName="Customers"
                fileName={`customers-${new Date().toISOString().slice(0, 10)}.xls`}
                rows={customers.map((c) => ({
                  Name: c.name,
                  Email: c.email,
                  Phone: c.phone,
                  Company: c.company,
                  Address: c.address,
                  Customer_Type: c.customer_type,
                  Status: c.status,
                }))}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <ImportButton
                label="Import Products"
                entityName="Product"
                queryKey={['products']}
                schema={{
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    sku: { type: 'string' },
                    category: { type: 'string' },
                    quantity: { type: 'number' },
                    min_stock_level: { type: 'number' },
                    warehouse_location: { type: 'string' },
                    unit_price: { type: 'number' },
                    supplier: { type: 'string' },
                    status: { type: 'string' },
                  },
                  required: ['name', 'sku'],
                }}
                mapRow={(r) => ({
                  name: r.name,
                  sku: r.sku,
                  category: r.category || 'other',
                  quantity: Number(r.quantity) || 0,
                  min_stock_level: Number(r.min_stock_level) || 10,
                  warehouse_location: r.warehouse_location,
                  unit_price: Number(r.unit_price) || 0,
                  supplier: r.supplier,
                  status: r.status || 'active',
                })}
              />
              <ImportButton
                label="Import Suppliers"
                entityName="Supplier"
                queryKey={['suppliers']}
                schema={{
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    type: { type: 'string' },
                    contact_name: { type: 'string' },
                    email: { type: 'string' },
                    phone: { type: 'string' },
                    address: { type: 'string' },
                    website: { type: 'string' },
                    payment_terms: { type: 'string' },
                    status: { type: 'string' },
                    notes: { type: 'string' },
                  },
                  required: ['name'],
                }}
                mapRow={(r) => ({
                  name: r.name,
                  type: r.type || 'supplier',
                  contact_name: r.contact_name,
                  email: r.email,
                  phone: r.phone,
                  address: r.address,
                  website: r.website,
                  payment_terms: r.payment_terms,
                  status: r.status || 'active',
                  notes: r.notes,
                })}
              />
              <ImportButton
                label="Import Customers"
                entityName="Customer"
                queryKey={['customers']}
                schema={{
                  type: 'object',
                  properties: {
                    name: { type: 'string' },
                    email: { type: 'string' },
                    phone: { type: 'string' },
                    company: { type: 'string' },
                    address: { type: 'string' },
                    customer_type: { type: 'string' },
                    status: { type: 'string' },
                    notes: { type: 'string' },
                  },
                  required: ['name'],
                }}
                mapRow={(r) => ({
                  name: r.name,
                  email: r.email,
                  phone: r.phone,
                  company: r.company,
                  address: r.address,
                  customer_type: r.customer_type || 'retail',
                  status: r.status || 'active',
                  notes: r.notes,
                })}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
          <StatsCard
            title="Total Products"
            value={activeProducts}
            subtitle={`${products.length} total SKUs`}
            icon={Package}
          />
          <StatsCard
            title="Total Items"
            value={formatTotalItems(totalItems)}
            subtitle="Units in stock"
            icon={TrendingUp}
          />
          <StatsCard
            title="Inventory Value"
            value={`$${totalValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            subtitle="Total value"
            icon={DollarSign}
          />
          <StatsCard
            title="Low Stock Items"
            value={lowStockCount}
            subtitle="Need attention"
            icon={AlertTriangle}
            className={lowStockCount > 0 ? 'ring-2 ring-amber-200' : ''}
          />
        </div>

        {/* Analytics Section */}
        <div className="mb-6">
          <h2 className="text-lg font-semibold text-slate-800 mb-4">
            Sales Analytics
          </h2>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2">
              <MonthlySalesTrend movements={allMovements} />
            </div>
            <div>
              <RevenueByCustomerType movements={allMovements} />
            </div>
          </div>
          <div className="mt-6">
            <TopProducts movements={allMovements} />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <RecentMovements movements={movements} />
          </div>
          <div className="space-y-6">
            <LowStockAlert products={products} />
            <CategoryChart products={products} />
          </div>
        </div>
      </div>
    </div>
  );
}
