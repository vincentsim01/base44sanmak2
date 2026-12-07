import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from "recharts";
import { formatQuantity } from "./formatQuantity";

const COLORS = ['#0f172a', '#334155', '#64748b', '#94a3b8', '#cbd5e1', '#e2e8f0', '#f1f5f9', '#f8fafc'];

const categoryLabels = {
  electronics: "Electronics",
  clothing: "Clothing",
  home_garden: "Home & Garden",
  sports: "Sports",
  toys: "Toys",
  beauty: "Beauty",
  food: "Food",
  other: "Other"
};

export default function CategoryChart({ products }) {
  const categoryData = products.reduce((acc, product) => {
    const category = product.category || 'other';
    acc[category] = (acc[category] || 0) + Number(product.quantity || 0);
    return acc;
  }, {});

  const chartData = Object.entries(categoryData).map(([name, value]) => ({
    name: categoryLabels[name] || name,
    value
  })).filter(d => d.value > 0);

  if (chartData.length === 0) {
    return (
      <Card className="border-0 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg font-semibold">Inventory by Category</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-slate-500 text-sm">No inventory data available</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-0 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg font-semibold">Inventory by Category</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={chartData}
                cx="50%"
                cy="50%"
                innerRadius={60}
                outerRadius={80}
                paddingAngle={2}
                dataKey="value"
              >
                {chartData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                ))}
              </Pie>
              <Tooltip
                formatter={formatQuantity}
                contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)' }}
              />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}