import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AlertTriangle } from "lucide-react";
import { formatQuantity } from "./formatQuantity";

export default function LowStockAlert({ products }) {
  const lowStockProducts = products.filter(p => p.quantity <= p.min_stock_level && p.status === 'active');

  if (lowStockProducts.length === 0) {
    return (
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg font-semibold flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-amber-500" />
            Low Stock Alerts
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-slate-500 text-sm">All products are well stocked!</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg font-semibold flex items-center gap-2">
          <AlertTriangle className="w-5 h-5 text-amber-500" />
          Low Stock Alerts
          <Badge variant="destructive" className="ml-2">{lowStockProducts.length}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {lowStockProducts.slice(0, 5).map((product) => (
            <div key={product.id} className="flex items-center justify-between p-3 rounded-lg bg-red-50 border border-red-100">
              <div>
                <p className="font-medium text-slate-900">{product.name}</p>
                <p className="text-xs text-slate-500">SKU: {product.sku}</p>
              </div>
              <div className="text-right">
                <p className="text-lg font-semibold text-red-600">{formatQuantity(product.quantity)}</p>
                <p className="text-xs text-slate-500">Min: {formatQuantity(product.min_stock_level)}</p>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}