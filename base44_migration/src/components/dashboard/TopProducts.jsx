import { useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { formatPrice } from "@/lib/currency";
import { useCurrency } from "@/lib/currency";
import { Trophy } from "lucide-react";
import { formatQuantity } from "./formatQuantity";

export default function TopProducts({ transactions }) {
  const currency = useCurrency();

  const topProducts = useMemo(() => {
    const map = {};
    transactions.forEach(t => {
      (t.items || []).forEach(item => {
        if (!item.product_name) return;
        if (!map[item.product_name]) map[item.product_name] = { name: item.product_name, qty: 0, revenue: 0 };
        map[item.product_name].qty += Number(item.quantity || 0);
        map[item.product_name].revenue += (item.quantity || 0) * (item.unit_price || 0);
      });
    });
    return Object.values(map).sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  }, [transactions]);

  const maxRevenue = topProducts[0]?.revenue || 1;

  return (
    <Card>
      <CardContent className="p-5">
        <h3 className="font-semibold text-slate-800 mb-4">Top Products</h3>
        {topProducts.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-6">No transaction data yet</p>
        ) : (
          <div className="space-y-3">
            {topProducts.map((p, i) => {
              const isBest = i === 0;
              return (
                <div key={p.name} className={isBest ? "bg-amber-50 border border-amber-200 rounded-xl p-3 -mx-1" : ""}>
                  <div className="flex justify-between text-sm mb-1 items-center">
                    <span className={`font-medium truncate max-w-[60%] flex items-center gap-1.5 ${isBest ? "text-amber-800" : "text-slate-700"}`}>
                      {isBest && <Trophy className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                      {p.name}
                    </span>
                    <span className={`shrink-0 text-xs ${isBest ? "text-amber-700 font-semibold" : "text-slate-500"}`}>
                      {formatPrice(p.revenue, currency.code)} · {formatQuantity(p.qty)} units
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${isBest ? "bg-amber-400" : "bg-slate-800"}`}
                      style={{ width: `${(p.revenue / maxRevenue) * 100}%` }}
                    />
                  </div>
                  {isBest && <p className="text-[10px] text-amber-600 mt-1 font-medium uppercase tracking-wide">Bestseller</p>}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}