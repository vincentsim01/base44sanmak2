import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatPrice } from '@/lib/currency';
import { useCurrency } from '@/lib/currency';
import {
  Package,
  MapPin,
  Edit,
  ArrowUpRight,
  ArrowDownLeft,
  Trash2,
  Star,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/AuthContext';
import { format, isValid } from 'date-fns';

const statusColors = {
  active: 'bg-emerald-100 text-emerald-700',
  discontinued: 'bg-slate-100 text-slate-600',
  out_of_stock: 'bg-red-100 text-red-700',
};

const categoryLabels = {
  electronics: 'Electronics',
  clothing: 'Clothing',
  home_garden: 'Home & Garden',
  sports: 'Sports',
  toys: 'Toys',
  beauty: 'Beauty',
  food: 'Food',
  other: 'Other',
};

export default function ProductCard({
  product,
  onEdit,
  onStockIn,
  onStockOut,
  onDelete,
  onToggleFavourite,
  selectionMode,
  selected,
  onToggleSelect,
}) {
  const currency = useCurrency();
  const { user } = useAuth();
  const thumbnail =
    product.general_image_url ||
    product.generalImageUrl ||
    product.image ||
    product.image_url ||
    product.product_media?.find(
      (media) => media.variant_id == null && media.media_type === 'image'
    )?.media_url ||
    product.media?.find(
      (media) => media.variant_id == null && media.media_type === 'image'
    )?.media_url ||
    null;

  console.log('PRODUCT NAME:', product.name);
  console.log('IMAGE URL:', product.image_url);
  console.log('GENERAL IMAGE URL:', product.general_image_url);
  console.log('FINAL THUMBNAIL:', thumbnail);
  const isAdmin = user?.role === 'admin';
  const isLowStock =
    product.quantity <= product.min_stock_level && product.status === 'active';
  const updatedDate = product.updated_date
    ? new Date(product.updated_date)
    : null;

  return (
    <Card
      onClick={selectionMode ? () => onToggleSelect(product.id) : undefined}
      className={cn(
        'min-w-0 p-5 border-0 shadow-sm hover:shadow-md transition-all duration-300 group',
        isLowStock && !selected && 'ring-2 ring-red-200',
        selectionMode && 'cursor-pointer',
        selected && 'ring-2 ring-slate-900 bg-slate-50'
      )}
    >
      <div className="flex gap-4 relative">
        {selectionMode && (
          <div
            className={cn(
              'absolute -top-1 -left-1 w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all',
              selected
                ? 'bg-slate-900 border-slate-900'
                : 'bg-white border-slate-300'
            )}
          >
            {selected && (
              <span className="text-white text-xs font-bold">✓</span>
            )}
          </div>
        )}
        <div className="w-16 h-16 rounded-xl bg-slate-100 flex items-center justify-center overflow-hidden flex-shrink-0">
          {thumbnail ? (
            <img
              src={thumbnail}
              alt={product.name}
              className="w-full h-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          ) : (
            <Package className="w-8 h-8 text-slate-400" />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h3
                className="font-semibold text-slate-900 truncate"
                title={product.name}
              >
                {product.name}
              </h3>
              <p
                className="text-sm text-slate-500 truncate"
                title={product.sku}
              >
                SKU: {product.sku}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {isAdmin && (
                <button
                  onClick={() => onToggleFavourite(product)}
                  className="p-1 rounded hover:bg-slate-100 transition-colors"
                >
                  <Star
                    className={`w-4 h-4 ${product.is_favourite ? 'fill-amber-400 text-amber-400' : 'text-slate-300 hover:text-amber-400'}`}
                  />
                </button>
              )}
              <Badge className={statusColors[product.status]}>
                {product.status?.replace('_', ' ')}
              </Badge>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {product.category && (
              <Badge variant="outline" className="text-xs">
                {categoryLabels[product.category] || product.category}
              </Badge>
            )}
            {isAdmin && product.warehouse_location && (
              <Badge
                variant="outline"
                className="text-xs flex items-center gap-1"
              >
                <MapPin className="w-3 h-3" />
                {product.warehouse_location}
              </Badge>
            )}
            {isAdmin && product.supplier && (
              <Badge variant="outline" className="text-xs text-slate-500">
                {product.supplier}
              </Badge>
            )}
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {Object.values(
              (product.variants || [])
                .flatMap((v) => v.warehouse_stock || [])
                .reduce((acc, row) => {
                  acc[row.warehouse_id] ??= {
                    name: row.warehouse_name,
                    quantity: 0,
                  };
                  acc[row.warehouse_id].quantity += Number(row.quantity || 0);
                  return acc;
                }, {})
            ).map((row) => (
              <Badge key={row.name} variant="outline" className="text-xs">
                {row.name}: {row.quantity}
              </Badge>
            ))}
          </div>

          <div className="mt-4 flex items-center justify-between">
            <div>
              <p
                className={cn(
                  'text-2xl font-bold',
                  isLowStock ? 'text-red-600' : 'text-slate-900'
                )}
              >
                {product.quantity}
              </p>
              <p className="text-xs text-slate-500">
                in stock{isAdmin && ` (min: ${product.min_stock_level})`}
              </p>
              {product.unit_price > 0 && (
                <p className="text-sm font-medium text-slate-700 mt-0.5">
                  {formatPrice(product.unit_price, currency.code)} / unit
                </p>
              )}
              <p className="text-xs text-slate-400 mt-0.5">
                1 unit = 1/2 dozen (6 pcs)
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Last updated:{' '}
                {updatedDate && isValid(updatedDate) ? (
                  <time dateTime={updatedDate.toISOString()}>
                    {format(updatedDate, 'dd MMM yyyy, HH:mm')}
                  </time>
                ) : (
                  'Unavailable'
                )}
              </p>
            </div>

            <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
              <Button
                size="sm"
                variant="outline"
                onClick={() => onStockIn(product)}
              >
                <ArrowDownLeft className="w-4 h-4 mr-1" />
                In
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => onStockOut(product)}
              >
                <ArrowUpRight className="w-4 h-4 mr-1" />
                Out
              </Button>
              {isAdmin && (
                <>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onEdit(product)}
                  >
                    <Edit className="w-4 h-4" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-red-400 hover:text-red-600"
                    onClick={() => onDelete(product)}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </Card>
  );
}
