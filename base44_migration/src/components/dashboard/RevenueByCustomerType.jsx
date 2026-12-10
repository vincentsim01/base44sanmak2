import { useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer } from "recharts";
import { getTopOutCustomers } from "./dashboardStats";
import { formatQuantity } from "./formatQuantity";

const COLORS = ["#0f172a", "#475569", "#94a3b8", "#cbd5e1", "#e2e8f0"];

export default function RevenueByCustomerType({ movements }) {
  const data = useMemo(
    () => getTopOutCustomers(movements).map(({ name, units }) => ({ name, value: units })),
    [movements]
  );
  return (
    <Card>
      <CardContent className="p-5">
        <h3 className="font-semibold text-slate-800 mb-4">Top 5 Customers (units out)</h3>
        {data.length === 0 ? (
          <p className="text-sm text-slate-400 text-center py-6">No out movements yet</p>
        ) : (
          <ResponsiveContainer width="100%" height={200}>
            <PieChart>
              <Pie data={data} cx="50%" cy="50%" outerRadius={70} dataKey="value" label={false}>
                {data.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
              </Pie>
              <Tooltip formatter={(v) => [formatQuantity(v), "Units out"]} contentStyle={{ borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12 }} />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}