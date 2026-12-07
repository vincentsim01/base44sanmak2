import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowDownLeft, ArrowUpRight, RefreshCw } from "lucide-react";
import { format } from "date-fns";
import { formatQuantity } from "./formatQuantity";

const typeConfig = {
  inbound: { icon: ArrowDownLeft, color: "bg-emerald-100 text-emerald-700", label: "In" },
  outbound: { icon: ArrowUpRight, color: "bg-blue-100 text-blue-700", label: "Out" },
  adjustment: { icon: RefreshCw, color: "bg-amber-100 text-amber-700", label: "Adj" }
};

export default function RecentMovements({ movements }) {
  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg font-semibold">Recent Stock Movements</CardTitle>
      </CardHeader>
      <CardContent>
        {movements.length === 0 ? (
          <p className="text-slate-500 text-sm">No recent movements</p>
        ) : (
          <div className="space-y-3">
            {movements.slice(0, 6).map((movement) => {
              const config = typeConfig[movement.type];
              const Icon = config.icon;
              return (
                <div key={movement.id} className="flex items-center gap-4 p-3 rounded-lg bg-slate-50 hover:bg-slate-100 transition-colors">
                  <div className={`p-2 rounded-lg ${config.color}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-slate-900 truncate">{movement.product_name}</p>
                    <p className="text-xs text-slate-500">{movement.reference || "No reference"}</p>
                  </div>
                  <div className="text-right">
                    <p className={`font-semibold ${movement.type === 'outbound' ? 'text-blue-600' : 'text-emerald-600'}`}>
                      {movement.type === 'outbound' ? '-' : '+'}{formatQuantity(Math.abs(movement.quantity))}
                    </p>
                    <p className="text-xs text-slate-500">{format(new Date(movement.created_date), "MMM d")}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}