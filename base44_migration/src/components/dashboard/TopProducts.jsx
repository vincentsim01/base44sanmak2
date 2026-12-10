import { useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Trophy } from "lucide-react";
import { formatQuantity } from "./formatQuantity";
import { getTopOutProducts } from "./dashboardStats";

export default function TopProducts({ movements }) {
  const topProducts = useMemo(() => getTopOutProducts(movements), [movements]);

  const maxUnits = topProducts[0]?.units || 1;
  return (
    <Card>
      <CardContent className="p-5">
        <h3 className="font-semibold text-slate-800 mb-4">Top Products (units out this year)</h3>
        {topProducts.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-6">No out movements this year</p>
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
                      {formatQuantity(p.units)} units
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${isBest ? "bg-amber-400" : "bg-slate-800"}`}
                      style={{ width: `${(p.units / maxUnits) * 100}%` }}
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