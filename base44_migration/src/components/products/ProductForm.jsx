import { useState, useEffect } from 'react';

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import ProductSupplierPricing from './ProductSupplierPricing';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

import {
  Loader2,
  Plus,
  Trash2,
  Layers,
  Upload,
  Image as ImageIcon,
  Video,
  Star,
  ChevronUp,
  ChevronDown,
  RefreshCw,
} from 'lucide-react';

import { useQuery } from '@tanstack/react-query';
import { db } from '@/api/neonClient';
import { useCurrency } from '@/lib/currency';

import {
  useWarehouses,
  warehouseQuantity,
  AddWarehouseButton,
} from './WarehouseSelect';

// --------------------------------------------------
// API CONFIGURATION
// --------------------------------------------------

const API_BASE = (
  import.meta.env.VITE_API_BASE_URL || 'https://base44sanmak2.onrender.com/api'
).replace(/\/$/, '');

// const API_BASE = (
//   import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api'
// ).replace(/\/$/, '');

const TOKEN_KEY = 'stockflow_token';

const getAuthHeaders = () => {
  const token = localStorage.getItem(TOKEN_KEY);

  return token ? { Authorization: `Bearer ${token}` } : {};
};

const apiRequest = async (path, options = {}) => {
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      ...getAuthHeaders(),
      ...(options.headers || {}),
    },
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || `Request failed (${response.status})`);
  }

  return data;
};

// --------------------------------------------------
// PRODUCT / VARIANT HELPERS
// --------------------------------------------------

const createEmptyVariant = () => ({
  id: undefined,
  color: '',
  sku: '',
  quantity: 0,
  shipping_weight_grams: '',
  shipping_length_cm: '',
  shipping_width_cm: '',
  shipping_height_cm: '',
  unit_price: 0,
  warehouse_location: '',
  supplier: '',
  image_url: '',
  status: 'active',
  warehouse_edits: {},
});

const createEmptyProduct = () => ({
  name: '',
  brand: '',
  category: 'other',
  min_stock_level: 10,
  status: 'active',
  is_favourite: false,
  variants: [createEmptyVariant()],
});

const unwrapProduct = (result) => {
  return result?.product || result?.data?.product || result?.data || result;
};

const getProductId = (result) => {
  const productResult = unwrapProduct(result);

  return (
    productResult?.id || productResult?.product_id || result?.product_id || null
  );
};

const getProductVariants = (result) => {
  const productResult = unwrapProduct(result);

  return Array.isArray(productResult?.variants) ? productResult.variants : [];
};

const getMediaType = (file) =>
  file.type.startsWith('video/') ? 'video' : 'image';

// --------------------------------------------------
// COMPONENT
// --------------------------------------------------

export default function ProductForm({ open, onOpenChange, product, onSave }) {
  const currency = useCurrency();

  const [formData, setFormData] = useState(createEmptyProduct());

  const [saving, setSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState('');
  const [formError, setFormError] = useState('');
  const [mediaError, setMediaError] = useState('');

  // Keep the newly created product ID if a media upload fails.
  // This prevents creating a duplicate product on retry.
  const [savedProductId, setSavedProductId] = useState(null);

  // Existing media from Neon.
  const [productMedia, setProductMedia] = useState([]);

  // New general product media (variant_id = null).
  const [pendingGeneralMedia, setPendingGeneralMedia] = useState([]);

  // New variant media, grouped by variant index.
  const [pendingMedia, setPendingMedia] = useState({});
  const warehousesQuery = useWarehouses(open);

  // --------------------------------------------------
  // LOAD CATEGORIES
  // --------------------------------------------------

  const { data: categories = [] } = useQuery({
    queryKey: ['productCategories'],
    queryFn: () => db.entities.ProductCategory.list(),
  });

  const uniqueCategories = [
    ...new Map(
      categories
        .filter((category) => category?.value)
        .map((category) => [
          String(category.value).trim().toLowerCase(),
          category,
        ])
    ).values(),
  ];

  // --------------------------------------------------
  // LOAD PRODUCT INTO FORM
  // --------------------------------------------------

  useEffect(() => {
    if (!open) return;

    setSavedProductId(product?.id || null);
    setProductMedia([]);
    setPendingGeneralMedia([]);
    setPendingMedia({});
    setMediaError('');
    setFormError('');

    if (product) {
      let variants = Array.isArray(product.variants) ? product.variants : [];

      if (variants.length === 0) {
        variants = [
          {
            id: undefined,
            color: 'Default',
            sku: product.sku || '',
            quantity: product.quantity || 0,
            shipping_weight_grams: product.shipping_weight_grams ?? '',
            shipping_length_cm: product.shipping_length_cm ?? '',
            shipping_width_cm: product.shipping_width_cm ?? '',
            shipping_height_cm: product.shipping_height_cm ?? '',
            unit_price: product.unit_price || 0,
            warehouse_location: product.warehouse_location || '',
            supplier: product.supplier || '',
            image_url: product.image_url || '',
            status: product.status || 'active',
          },
        ];
      }

      setFormData({
        name: product.name || '',
        brand: product.brand || '',
        category: product.category || 'other',
        min_stock_level: product.min_stock_level ?? 10,
        status: product.status || 'active',
        is_favourite: product.is_favourite || false,

        variants: variants.map((variant) => ({
          id: variant.id,
          color: variant.color || '',
          sku: variant.sku || '',
          quantity: Number(variant.quantity) || 0,
          shipping_weight_grams: variant.shipping_weight_grams ?? '',
          shipping_length_cm: variant.shipping_length_cm ?? '',
          shipping_width_cm: variant.shipping_width_cm ?? '',
          shipping_height_cm: variant.shipping_height_cm ?? '',
          unit_price: Number(variant.unit_price) || 0,
          warehouse_location: variant.warehouse_location || '',
          supplier: variant.supplier || '',
          image_url: variant.image_url || '',
          status: variant.status || 'active',
          warehouse_stock: variant.warehouse_stock,
          warehouse_edits: {},
        })),
      });
    } else {
      setFormData(createEmptyProduct());
    }
  }, [product, open]);

  // --------------------------------------------------
  // LOAD EXISTING CLOUDINARY MEDIA
  // --------------------------------------------------

  const loadProductMedia = async (productId) => {
    if (!productId) return;

    const result = await apiRequest(
      `/product-media/product/${encodeURIComponent(productId)}`
    );

    setProductMedia(
      Array.isArray(result) ? result : result.media || result.rows || []
    );
  };

  useEffect(() => {
    if (!open || !product?.id) return;

    loadProductMedia(product.id).catch((error) => {
      console.error('Failed to load product media:', error);
      setMediaError(error.message);
    });
  }, [open, product?.id]);

  // --------------------------------------------------
  // FORM FIELD UPDATES
  // --------------------------------------------------

  const updateField = (field, value) => {
    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const updateVariant = (index, field, value) => {
    setFormData((prev) => ({
      ...prev,
      variants: prev.variants.map((variant, i) =>
        i === index ? { ...variant, [field]: value } : variant
      ),
    }));
  };

  // --------------------------------------------------
  // WAREHOUSE QUANTITIES
  // --------------------------------------------------

  const updateWarehouseQuantity = (index, warehouseId, value) => {
    setFormData((prev) => ({
      ...prev,

      variants: prev.variants.map((variant, i) =>
        i === index
          ? {
              ...variant,
              warehouse_edits: {
                ...variant.warehouse_edits,
                [warehouseId]: value,
              },
            }
          : variant
      ),
    }));
  };

  const getVariantTotal = (variant) => {
    if (!variant.id) {
      return Object.values(variant.warehouse_edits || {}).reduce(
        (sum, value) => sum + (Number(value) || 0),
        0
      );
    }

    const adjustment = Object.entries(variant.warehouse_edits || {}).reduce(
      (sum, [warehouseId, value]) =>
        sum + (Number(value) || 0) - warehouseQuantity(variant, warehouseId),
      0
    );

    return (Number(variant.quantity) || 0) + adjustment;
  };

  // --------------------------------------------------
  // VARIANT MANAGEMENT
  // --------------------------------------------------

  const addVariant = () => {
    setFormData((prev) => ({
      ...prev,
      variants: [...prev.variants, createEmptyVariant()],
    }));
  };

  const removeVariant = (index) => {
    if (formData.variants.length <= 1) {
      alert('A product must have at least one variant.');
      return;
    }

    setFormData((prev) => ({
      ...prev,
      variants: prev.variants.filter((_, i) => i !== index),
    }));

    setPendingMedia((prev) => {
      const next = {};

      Object.entries(prev).forEach(([key, value]) => {
        const oldIndex = Number(key);

        if (oldIndex < index) {
          next[oldIndex] = value;
        } else if (oldIndex > index) {
          next[oldIndex - 1] = value;
        }
      });

      return next;
    });
  };

  const totalQuantity = formData.variants.reduce(
    (total, variant) => total + getVariantTotal(variant),
    0
  );

  // --------------------------------------------------
  // SELECT FILES FOR A VARIANT
  // --------------------------------------------------

  const addPendingFiles = (index, files) => {
    const selectedFiles = Array.from(files || []);

    if (!selectedFiles.length) return;

    const invalidFile = selectedFiles.find(
      (file) =>
        !file.type.startsWith('image/') && !file.type.startsWith('video/')
    );

    if (invalidFile) {
      setMediaError('Only image and video files are supported.');
      return;
    }

    setMediaError('');

    setPendingMedia((prev) => ({
      ...prev,
      [index]: [...(prev[index] || []), ...selectedFiles],
    }));
  };

  const removePendingFile = (index, fileIndex) => {
    setPendingMedia((prev) => ({
      ...prev,
      [index]: (prev[index] || []).filter((_, i) => i !== fileIndex),
    }));
  };

  // --------------------------------------------------
  // SELECT FILES FOR GENERAL PRODUCT GALLERY
  // --------------------------------------------------

  const addGeneralPendingFiles = (files) => {
    const selectedFiles = Array.from(files || []);

    if (!selectedFiles.length) return;

    const invalidFile = selectedFiles.find(
      (file) =>
        !file.type.startsWith('image/') && !file.type.startsWith('video/')
    );

    if (invalidFile) {
      setMediaError('Only image and video files are supported.');
      return;
    }

    setMediaError('');

    setPendingGeneralMedia((prev) => [...prev, ...selectedFiles]);
  };

  const removeGeneralPendingFile = (fileIndex) => {
    setPendingGeneralMedia((prev) =>
      prev.filter((_, index) => index !== fileIndex)
    );
  };

  // --------------------------------------------------
  // CLOUDINARY UPLOAD
  // --------------------------------------------------

  const uploadFileToCloudinary = async (
    file,
    productId,
    variantId,
    sortOrder,
    isPrimary
  ) => {
    const mediaType = getMediaType(file);

    // 1. Request a signed upload from our backend.
    const signature = await apiRequest('/product-media/signature', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        media_type: mediaType,
      }),
    });

    const resourceType =
      signature.resource_type || (mediaType === 'video' ? 'video' : 'image');

    // 2. Upload the original file directly to Cloudinary.
    const uploadUrl =
      signature.upload_url && !signature.upload_url.includes('...')
        ? signature.upload_url
        : `https://api.cloudinary.com/v1_1/${signature.cloud_name}/${resourceType}/upload`;

    const uploadForm = new FormData();

    uploadForm.append('file', file);
    uploadForm.append('api_key', signature.api_key);
    uploadForm.append('timestamp', String(signature.timestamp));
    uploadForm.append('signature', signature.signature);
    uploadForm.append('folder', signature.folder);

    const cloudinaryResponse = await fetch(uploadUrl, {
      method: 'POST',
      body: uploadForm,
    });

    const cloudinaryData = await cloudinaryResponse.json().catch(() => ({}));

    if (!cloudinaryResponse.ok) {
      throw new Error(
        cloudinaryData.error?.message || 'Cloudinary upload failed.'
      );
    }

    // 3. Save media metadata in Neon through our backend.
    const savedMedia = await apiRequest('/product-media', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        product_id: productId,
        variant_id: variantId || null,
        media_type: mediaType,
        public_id: cloudinaryData.public_id,
        resource_type: cloudinaryData.resource_type,
        alt_text: file.name,
        is_primary: isPrimary,
        sort_order: sortOrder,
      }),
    });

    return savedMedia;
  };

  // --------------------------------------------------
  // RESOLVE VARIANT IDS AFTER PRODUCT SAVE
  // --------------------------------------------------

  const resolveSavedProduct = async (saveResult, productId) => {
    let savedVariants = getProductVariants(saveResult);

    // Fetch the product if the create/update response
    // does not include its variants.
    if (!savedVariants.length || savedVariants.some((variant) => !variant.id)) {
      try {
        const fetched = await apiRequest(
          `/products/${encodeURIComponent(productId)}`
        );

        const fetchedProduct = unwrapProduct(fetched);

        if (Array.isArray(fetchedProduct?.variants)) {
          savedVariants = fetchedProduct.variants;
        }
      } catch (error) {
        console.warn('Could not retrieve saved variant IDs:', error);
      }
    }

    return savedVariants;
  };

  // --------------------------------------------------
  // UPLOAD ALL PENDING MEDIA
  // --------------------------------------------------

  // --------------------------------------------------
  // UPLOAD ALL PENDING GENERAL + VARIANT MEDIA
  // --------------------------------------------------

  const uploadPendingMedia = async (productId, saveResult) => {
    const hasGeneralMedia = pendingGeneralMedia.length > 0;

    const pendingIndexes = Object.keys(pendingMedia).filter(
      (key) => pendingMedia[key]?.length
    );

    if (!hasGeneralMedia && !pendingIndexes.length) return;

    const uploaded = [];

    // 1. UPLOAD GENERAL PRODUCT MEDIA
    if (hasGeneralMedia) {
      const existingGeneralMedia = productMedia.filter(
        (item) => item.variant_id == null
      );

      let sortOrder = existingGeneralMedia.length;

      for (const file of pendingGeneralMedia) {
        setUploadProgress(`Uploading general product media: ${file.name}...`);

        const isPrimary = existingGeneralMedia.length === 0 && sortOrder === 0;

        const result = await uploadFileToCloudinary(
          file,
          productId,
          null,
          sortOrder,
          isPrimary
        );

        uploaded.push({
          result,
          variantId: null,
        });

        sortOrder += 1;
      }
    }

    // 2. RESOLVE SAVED VARIANT DATABASE IDS
    if (pendingIndexes.length) {
      const savedVariants = await resolveSavedProduct(saveResult, productId);

      // 3. UPLOAD EACH VARIANT'S MEDIA
      for (const indexString of pendingIndexes) {
        const index = Number(indexString);
        const variant = formData.variants[index];
        const files = pendingMedia[index] || [];

        if (!variant || !files.length) continue;

        const savedVariant =
          savedVariants.find((item) => item.id === variant.id) ||
          savedVariants.find(
            (item) =>
              String(item.sku || '').toLowerCase() ===
              String(variant.sku || '').toLowerCase()
          );

        const variantId = variant.id || savedVariant?.id;

        if (!variantId) {
          throw new Error(
            `Could not find the database ID for variant "${variant.color}". The product was saved, but its media was not uploaded. Please retry.`
          );
        }

        const existingVariantMedia = productMedia.filter(
          (item) => item.variant_id === variantId
        );

        let sortOrder = existingVariantMedia.length;

        for (const file of files) {
          setUploadProgress(`Uploading ${variant.color}: ${file.name}...`);

          const isPrimary =
            existingVariantMedia.length === 0 && sortOrder === 0;

          const result = await uploadFileToCloudinary(
            file,
            productId,
            variantId,
            sortOrder,
            isPrimary
          );

          uploaded.push({
            result,
            variantId,
          });

          sortOrder += 1;
        }
      }
    }

    // Clear queues only after every upload succeeds.
    setPendingGeneralMedia([]);
    setPendingMedia({});

    await loadProductMedia(productId);

    return uploaded;
  };
  // --------------------------------------------------
  // MEDIA MANAGEMENT
  // --------------------------------------------------

  const updateMediaRecord = async (mediaId, changes) => {
    const result = await apiRequest(
      `/product-media/${encodeURIComponent(mediaId)}`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(changes),
      }
    );

    await loadProductMedia(savedProductId || product?.id);

    return result;
  };

  const setPrimaryMedia = async (media) => {
    try {
      setMediaError('');

      await updateMediaRecord(media.id, {
        is_primary: true,
      });
    } catch (error) {
      setMediaError(error.message);
    }
  };

  const deleteMedia = async (media) => {
    const confirmed = window.confirm('Delete this image or video permanently?');

    if (!confirmed) return;

    try {
      setMediaError('');

      await apiRequest(`/product-media/${encodeURIComponent(media.id)}`, {
        method: 'DELETE',
      });

      setProductMedia((prev) => prev.filter((item) => item.id !== media.id));
    } catch (error) {
      setMediaError(error.message);
    }
  };

  const moveMedia = async (media, direction) => {
    const sameVariant = productMedia
      .filter((item) =>
        media.variant_id == null
          ? item.variant_id == null
          : item.variant_id === media.variant_id
      )
      .sort((a, b) => Number(a.sort_order) - Number(b.sort_order));

    const currentIndex = sameVariant.findIndex((item) => item.id === media.id);

    const targetIndex = currentIndex + direction;

    if (
      currentIndex < 0 ||
      targetIndex < 0 ||
      targetIndex >= sameVariant.length
    ) {
      return;
    }

    const currentItem = sameVariant[currentIndex];
    const targetItem = sameVariant[targetIndex];

    try {
      setMediaError('');

      await apiRequest(`/product-media/${encodeURIComponent(currentItem.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sort_order: Number(targetItem.sort_order),
        }),
      });

      await apiRequest(`/product-media/${encodeURIComponent(targetItem.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          sort_order: Number(currentItem.sort_order),
        }),
      });

      await loadProductMedia(savedProductId || product?.id);
    } catch (error) {
      setMediaError(error.message);
    }
  };

  // --------------------------------------------------
  // VALIDATE FORM
  // --------------------------------------------------

  const validateForm = (activeWarehouses) => {
    if (!formData.name.trim()) {
      alert('Please enter a product name.');
      return false;
    }

    if (formData.variants.length === 0) {
      alert('Please add at least one product variant.');
      return false;
    }

    for (let i = 0; i < formData.variants.length; i++) {
      const variant = formData.variants[i];

      if (!variant.color.trim()) {
        alert(`Please enter a color for variant ${i + 1}.`);
        return false;
      }

      if (!variant.sku.trim()) {
        alert(`Please enter a SKU for variant ${i + 1}.`);
        return false;
      }

      const quantities = activeWarehouses.map((warehouse) => {
        const value = variant.warehouse_edits?.[warehouse.id];

        return value === undefined
          ? variant.id
            ? warehouseQuantity(variant, warehouse.id)
            : 0
          : value;
      });

      for (const value of quantities) {
        const quantity = Number(value);

        if (
          value === '' ||
          !Number.isInteger(quantity) ||
          quantity < 0 ||
          quantity > 2147483647
        ) {
          alert(
            `Enter a valid non-negative whole number for variant ${i + 1}.`
          );
          return false;
        }
      }
    }

    const skus = formData.variants.map((variant) =>
      variant.sku.trim().toLowerCase()
    );

    if (new Set(skus).size !== skus.length) {
      alert('Each variant must have a unique SKU.');
      return false;
    }

    const colors = formData.variants.map((variant) =>
      variant.color.trim().toLowerCase()
    );

    if (new Set(colors).size !== colors.length) {
      alert('Each color must only appear once per product.');
      return false;
    }

    return true;
  };

  // --------------------------------------------------
  // BUILD PRODUCT PAYLOAD
  // --------------------------------------------------

  const buildPayload = (activeWarehouses) => {
    const payload = {
      name: formData.name.trim(),
      brand: formData.brand,
      category: formData.category,
      min_stock_level: Number(formData.min_stock_level) || 0,
      status: formData.status,
      is_favourite: formData.is_favourite,

      sku: formData.variants[0].sku,

      quantity: totalQuantity,

      unit_price: Number(formData.variants[0].unit_price) || 0,

      warehouse_location: formData.variants[0].warehouse_location,

      supplier: formData.variants[0].supplier,
      image_url: formData.variants[0].image_url,

      ...(product
        ? {
            removed_variant_ids: (product.variants || [])
              .filter(
                (variant) =>
                  !formData.variants.some(
                    (current) => current.id === variant.id
                  )
              )
              .map((variant) => variant.id),
          }
        : {}),

      variants: formData.variants.map((variant) => {
        const warehouseChanges = activeWarehouses
          .map((warehouse) => {
            const previousQuantity = variant.id
              ? warehouseQuantity(variant, warehouse.id)
              : 0;

            const value =
              variant.warehouse_edits?.[warehouse.id] ?? previousQuantity;

            return {
              warehouse_id: warehouse.id,
              quantity: Number(value),
              previous_quantity: previousQuantity,
            };
          })
          .filter((change) => change.quantity !== change.previous_quantity);

        return {
          ...(variant.id ? { id: variant.id } : {}),

          color: variant.color.trim(),
          sku: variant.sku.trim(),

          ...(!variant.id
            ? {
                quantity: getVariantTotal(variant),
              }
            : {}),

          warehouse_changes: warehouseChanges,

          shipping_weight_grams:
            variant.shipping_weight_grams === ''
              ? null
              : Number(variant.shipping_weight_grams),
          shipping_length_cm:
            variant.shipping_length_cm === ''
              ? null
              : Number(variant.shipping_length_cm),
          shipping_width_cm:
            variant.shipping_width_cm === ''
              ? null
              : Number(variant.shipping_width_cm),
          shipping_height_cm:
            variant.shipping_height_cm === ''
              ? null
              : Number(variant.shipping_height_cm),

          unit_price: Number(variant.unit_price) || 0,

          warehouse_location: variant.warehouse_location,

          supplier: variant.supplier,
          image_url: variant.image_url,
          status: variant.status,
        };
      }),
    };

    return payload;
  };

  // --------------------------------------------------
  // SAVE PRODUCT AND MEDIA
  // --------------------------------------------------

  const handleSubmit = async (e) => {
    e.preventDefault();

    setFormError('');
    setMediaError('');

    if (warehousesQuery.isLoading) {
      alert('Please wait until warehouses finish loading.');
      return;
    }

    if (warehousesQuery.isError) {
      alert('Could not load warehouses. Please retry.');
      return;
    }

    const activeWarehouses = (warehousesQuery.data || []).filter(
      (warehouse) => warehouse.is_active !== false
    );

    if (!activeWarehouses.length) {
      alert('Please create an active warehouse first.');
      return;
    }

    if (!validateForm(activeWarehouses)) return;

    setSaving(true);

    try {
      const payload = buildPayload(activeWarehouses);

      // If a previous attempt already created this product,
      // use its ID to update instead of creating another.
      const currentProductId = product?.id || savedProductId;

      const saveResult = await onSave(payload, currentProductId || undefined);

      const productId = currentProductId || getProductId(saveResult);

      if (!productId) {
        throw new Error(
          'The product was saved, but no product ID was returned. Please update handleSaveProduct so it returns the saved product.'
        );
      }

      setSavedProductId(productId);

      // Upload pending images and videos after the product
      // and its variant records have been saved.
      await uploadPendingMedia(productId, saveResult);

      setUploadProgress('');
      onOpenChange(false);
    } catch (error) {
      console.error('Failed to save product or media:', error);

      setFormError(error.message || 'Failed to save product.');
    } finally {
      setSaving(false);
      setUploadProgress('');
    }
  };

  // --------------------------------------------------
  // MEDIA GALLERY FOR EACH VARIANT
  // --------------------------------------------------

  const renderVariantMedia = (variant, index) => {
    const variantMedia = productMedia
      .filter((item) => item.variant_id === variant.id)
      .sort((a, b) => Number(a.sort_order) - Number(b.sort_order));

    const queuedFiles = pendingMedia[index] || [];

    return (
      <div className="sm:col-span-2 border rounded-lg p-3 bg-white space-y-3">
        <div className="flex items-center gap-2">
          <ImageIcon className="w-4 h-4 text-slate-600" />
          <Label className="font-semibold">Product Images & Videos</Label>
        </div>

        <p className="text-xs text-slate-500">
          Upload multiple images and videos for this color variant. The first
          uploaded media item becomes primary if this variant has no existing
          media.
        </p>

        {variantMedia.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {variantMedia.map((media, mediaIndex) => (
              <div
                key={media.id}
                className="border rounded-lg overflow-hidden bg-slate-50"
              >
                <div className="relative aspect-square bg-slate-200">
                  {media.media_type === 'video' ? (
                    <video
                      src={media.media_url}
                      poster={media.thumbnail_url || undefined}
                      controls
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <img
                      src={media.media_url}
                      alt={media.alt_text || variant.color}
                      className="w-full h-full object-cover"
                    />
                  )}

                  {media.is_primary && (
                    <span className="absolute top-2 left-2 bg-yellow-400 text-yellow-950 text-xs font-semibold px-2 py-1 rounded flex items-center gap-1">
                      <Star className="w-3 h-3" />
                      Primary
                    </span>
                  )}
                </div>

                <div className="p-2 space-y-2">
                  <p className="text-xs truncate text-slate-600">
                    {media.alt_text || media.media_type}
                  </p>

                  <div className="flex flex-wrap items-center gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 px-2"
                      title="Move up"
                      disabled={mediaIndex === 0}
                      onClick={() => moveMedia(media, -1)}
                    >
                      <ChevronUp className="w-3 h-3" />
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 px-2"
                      title="Move down"
                      disabled={mediaIndex === variantMedia.length - 1}
                      onClick={() => moveMedia(media, 1)}
                    >
                      <ChevronDown className="w-3 h-3" />
                    </Button>

                    {!media.is_primary && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 px-2"
                        title="Set as primary"
                        onClick={() => setPrimaryMedia(media)}
                      >
                        <Star className="w-3 h-3" />
                      </Button>
                    )}

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 px-2 text-red-600"
                      title="Delete media"
                      onClick={() => deleteMedia(media)}
                    >
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {queuedFiles.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-600">
              Waiting to upload
            </p>

            {queuedFiles.map((file, fileIndex) => (
              <div
                key={`${file.name}-${fileIndex}`}
                className="flex items-center justify-between gap-2 border rounded-md p-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {getMediaType(file) === 'video' ? (
                    <Video className="w-4 h-4 shrink-0" />
                  ) : (
                    <ImageIcon className="w-4 h-4 shrink-0" />
                  )}

                  <span className="text-xs truncate">{file.name}</span>
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-red-600"
                  disabled={saving}
                  onClick={() => removePendingFile(index, fileIndex)}
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
            ))}
          </div>
        )}

        <label className="flex items-center justify-center gap-2 border-2 border-dashed rounded-lg p-4 cursor-pointer hover:bg-slate-50 transition">
          <Upload className="w-5 h-5 text-slate-500" />

          <span className="text-sm font-medium text-slate-700">
            Select images or videos
          </span>

          <input
            type="file"
            accept="image/*,video/*"
            multiple
            className="hidden"
            disabled={saving}
            onChange={(e) => {
              addPendingFiles(index, e.target.files);
              e.target.value = '';
            }}
          />
        </label>

        {variantMedia.length === 0 && queuedFiles.length === 0 && (
          <p className="text-xs text-slate-400 text-center">
            No media uploaded for this variant yet.
          </p>
        )}
      </div>
    );
  };

  // --------------------------------------------------
  // UI
  // --------------------------------------------------

  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!saving) onOpenChange(value);
      }}
    >
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto w-[calc(100%-1.5rem)] sm:w-auto rounded-lg">
        <DialogHeader>
          <DialogTitle>
            {product || savedProductId ? 'Edit Product' : 'Add New Product'}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6 mt-4">
          {/* PRODUCT INFORMATION */}

          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <Layers className="w-5 h-5 text-slate-600" />

              <h3 className="font-semibold text-slate-900">
                Product Information
              </h3>
            </div>

            <div>
              <Label htmlFor="name">Product Name *</Label>

              <Input
                id="name"
                value={formData.name}
                onChange={(e) => updateField('name', e.target.value)}
                placeholder="e.g. Kaos Kaki Betis"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="brand">Brand</Label>

                <Input
                  id="brand"
                  value={formData.brand}
                  onChange={(e) => updateField('brand', e.target.value)}
                  placeholder="e.g. Santosa Makmur"
                />
              </div>

              <div>
                <Label>Category</Label>

                <Select
                  value={formData.category}
                  onValueChange={(value) => updateField('category', value)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select category" />
                  </SelectTrigger>

                  <SelectContent>
                    {uniqueCategories.map((category) => (
                      <SelectItem key={category.value} value={category.value}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="min_stock_level">Minimum Stock Level</Label>

                <Input
                  id="min_stock_level"
                  type="number"
                  min="0"
                  value={formData.min_stock_level}
                  onChange={(e) =>
                    updateField('min_stock_level', Number(e.target.value))
                  }
                />
              </div>

              <div>
                <Label>Product Status</Label>

                <Select
                  value={formData.status}
                  onValueChange={(value) => updateField('status', value)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>

                  <SelectContent>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="discontinued">Discontinued</SelectItem>
                    <SelectItem value="out_of_stock">Out of Stock</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* GENERAL PRODUCT MEDIA */}

          <div className="border-t pt-5 space-y-4">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-5 h-5 text-slate-600" />

              <h3 className="font-semibold text-slate-900">
                General Product Images & Videos
              </h3>
            </div>

            <p className="text-sm text-slate-500">
              Upload images and videos that represent the entire product. These
              are separate from individual color variant galleries.
            </p>

            {/* EXISTING GENERAL MEDIA */}

            {productMedia.filter((item) => item.variant_id == null).length >
              0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {productMedia
                  .filter((item) => item.variant_id == null)
                  .sort((a, b) => Number(a.sort_order) - Number(b.sort_order))
                  .map((media, mediaIndex, gallery) => (
                    <div
                      key={media.id}
                      className="border rounded-lg overflow-hidden bg-slate-50"
                    >
                      <div className="relative aspect-square bg-slate-200">
                        {media.media_type === 'video' ? (
                          <video
                            src={media.media_url}
                            poster={media.thumbnail_url || undefined}
                            controls
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <img
                            src={media.media_url}
                            alt={media.alt_text || formData.name}
                            className="w-full h-full object-cover"
                          />
                        )}

                        {media.is_primary && (
                          <span className="absolute top-2 left-2 bg-yellow-400 text-yellow-950 text-xs font-semibold px-2 py-1 rounded flex items-center gap-1">
                            <Star className="w-3 h-3" />
                            Primary
                          </span>
                        )}
                      </div>

                      <div className="p-2 space-y-2">
                        <p className="text-xs truncate text-slate-600">
                          {media.alt_text || media.media_type}
                        </p>

                        <div className="flex flex-wrap items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2"
                            disabled={mediaIndex === 0}
                            title="Move up"
                            onClick={() => moveMedia(media, -1)}
                          >
                            <ChevronUp className="w-3 h-3" />
                          </Button>

                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2"
                            disabled={mediaIndex === gallery.length - 1}
                            title="Move down"
                            onClick={() => moveMedia(media, 1)}
                          >
                            <ChevronDown className="w-3 h-3" />
                          </Button>

                          {!media.is_primary && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 px-2"
                              title="Set as primary"
                              onClick={() => setPrimaryMedia(media)}
                            >
                              <Star className="w-3 h-3" />
                            </Button>
                          )}

                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-red-600"
                            title="Delete media"
                            onClick={() => deleteMedia(media)}
                          >
                            <Trash2 className="w-3 h-3" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            )}

            {/* GENERAL MEDIA WAITING TO UPLOAD */}

            {pendingGeneralMedia.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-600">
                  Waiting to upload
                </p>

                {pendingGeneralMedia.map((file, index) => (
                  <div
                    key={`${file.name}-${index}`}
                    className="flex items-center justify-between gap-2 border rounded-md p-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {getMediaType(file) === 'video' ? (
                        <Video className="w-4 h-4 shrink-0" />
                      ) : (
                        <ImageIcon className="w-4 h-4 shrink-0" />
                      )}

                      <span className="text-xs truncate">{file.name}</span>
                    </div>

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-red-600"
                      disabled={saving}
                      onClick={() => removeGeneralPendingFile(index)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                ))}
              </div>
            )}

            {/* GENERAL MEDIA UPLOAD BUTTON */}

            <label className="flex items-center justify-center gap-2 border-2 border-dashed rounded-lg p-5 cursor-pointer hover:bg-slate-50 transition">
              <Upload className="w-5 h-5 text-slate-500" />

              <span className="text-sm font-medium text-slate-700">
                Upload General Product Images or Videos
              </span>

              <input
                type="file"
                accept="image/*,video/*"
                multiple
                className="hidden"
                disabled={saving}
                onChange={(e) => {
                  addGeneralPendingFiles(e.target.files);
                  e.target.value = '';
                }}
              />
            </label>

            {productMedia.filter((item) => item.variant_id == null).length ===
              0 &&
              pendingGeneralMedia.length === 0 && (
                <p className="text-xs text-slate-400 text-center">
                  No general product media uploaded yet.
                </p>
              )}
          </div>

          {/* PRODUCT VARIANTS */}

          <div className="border-t pt-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h3 className="font-semibold text-slate-900">
                  Product Variants
                </h3>

                <p className="text-sm text-slate-500">
                  Add a separate SKU and warehouse stock for each color.
                </p>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addVariant}
                disabled={saving}
              >
                <Plus className="w-4 h-4 mr-2" />
                Add Variant
              </Button>
            </div>

            {formData.variants.map((variant, index) => (
              <div
                key={variant.id || `new-${index}`}
                className="border rounded-lg p-4 space-y-4 bg-slate-50"
              >
                <div className="flex items-center justify-between">
                  <h4 className="font-semibold text-sm">Variant {index + 1}</h4>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-red-600 hover:text-red-700"
                    onClick={() => removeVariant(index)}
                    disabled={saving || formData.variants.length === 1}
                  >
                    <Trash2 className="w-4 h-4 mr-1" />
                    Remove
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* COLOR */}

                  <div>
                    <Label>Color *</Label>

                    <Input
                      value={variant.color}
                      onChange={(e) =>
                        updateVariant(index, 'color', e.target.value)
                      }
                      placeholder="Black, White, Cream"
                      required
                    />
                  </div>

                  {/* SKU */}

                  <div>
                    <Label>Variant SKU *</Label>

                    <Input
                      value={variant.sku}
                      onChange={(e) =>
                        updateVariant(index, 'sku', e.target.value)
                      }
                      placeholder="e.g. KKB-BLK"
                      required
                    />
                  </div>

                  {/* SHIPPING DIMENSIONS */}

                  <div className="sm:col-span-2 rounded-lg border bg-white p-3 space-y-3">
                    <div>
                      <Label className="font-semibold">
                        Shipping Dimensions
                      </Label>
                      <p className="mt-1 text-xs text-slate-500">
                        Enter the packed product measurements used for courier
                        shipping calculations.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <Label>Weight (grams)</Label>
                        <Input
                          type="number"
                          min="0"
                          step="1"
                          value={variant.shipping_weight_grams ?? ''}
                          disabled={saving}
                          onChange={(e) =>
                            updateVariant(
                              index,
                              'shipping_weight_grams',
                              e.target.value
                            )
                          }
                          placeholder="e.g. 250"
                        />
                      </div>

                      <div>
                        <Label>Length (cm)</Label>
                        <Input
                          type="number"
                          min="0"
                          step="0.1"
                          value={variant.shipping_length_cm ?? ''}
                          disabled={saving}
                          onChange={(e) =>
                            updateVariant(
                              index,
                              'shipping_length_cm',
                              e.target.value
                            )
                          }
                          placeholder="e.g. 20"
                        />
                      </div>

                      <div>
                        <Label>Width (cm)</Label>
                        <Input
                          type="number"
                          min="0"
                          step="0.1"
                          value={variant.shipping_width_cm ?? ''}
                          disabled={saving}
                          onChange={(e) =>
                            updateVariant(
                              index,
                              'shipping_width_cm',
                              e.target.value
                            )
                          }
                          placeholder="e.g. 15"
                        />
                      </div>

                      <div>
                        <Label>Height / Size (cm)</Label>
                        <Input
                          type="number"
                          min="0"
                          step="0.1"
                          value={variant.shipping_height_cm ?? ''}
                          disabled={saving}
                          onChange={(e) =>
                            updateVariant(
                              index,
                              'shipping_height_cm',
                              e.target.value
                            )
                          }
                          placeholder="e.g. 5"
                        />
                      </div>
                    </div>
                  </div>

                  {/* WAREHOUSE STOCK */}

                  <div className="sm:col-span-2 border rounded-lg p-3 bg-white space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div>
                        <Label className="font-semibold">Warehouse Stock</Label>

                        <p className="text-xs text-slate-500 mt-1">
                          Enter the quantity stored in each warehouse.
                        </p>
                      </div>

                      <AddWarehouseButton />
                    </div>

                    {warehousesQuery.isLoading ? (
                      <p className="text-sm text-slate-500">
                        Loading warehouses...
                      </p>
                    ) : warehousesQuery.isError ? (
                      <div className="text-sm text-red-600">
                        Could not load warehouses:{' '}
                        {warehousesQuery.error.message}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="ml-2"
                          onClick={() => warehousesQuery.refetch()}
                        >
                          Retry
                        </Button>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-[1fr_120px] gap-3 text-xs font-medium text-slate-500">
                          <span>WAREHOUSE</span>
                          <span>QUANTITY</span>
                        </div>

                        {(warehousesQuery.data || [])
                          .filter((warehouse) => warehouse.is_active !== false)
                          .map((warehouse) => {
                            const currentQuantity = variant.id
                              ? warehouseQuantity(variant, warehouse.id)
                              : 0;

                            const quantity =
                              variant.warehouse_edits?.[warehouse.id] ??
                              currentQuantity;

                            return (
                              <div
                                key={warehouse.id}
                                className="grid grid-cols-[1fr_120px] gap-3 items-center"
                              >
                                <span className="text-sm font-medium">
                                  {warehouse.name}
                                </span>

                                <Input
                                  type="number"
                                  min="0"
                                  max="2147483647"
                                  step="1"
                                  value={quantity}
                                  disabled={saving}
                                  onChange={(e) =>
                                    updateWarehouseQuantity(
                                      index,
                                      warehouse.id,
                                      e.target.value
                                    )
                                  }
                                  placeholder="0"
                                />
                              </div>
                            );
                          })}

                        {(warehousesQuery.data || []).filter(
                          (warehouse) => warehouse.is_active !== false
                        ).length === 0 && (
                          <p className="text-sm text-slate-500">
                            No active warehouses. Create one first.
                          </p>
                        )}
                      </>
                    )}

                    <div className="flex justify-between items-center border-t pt-3">
                      <span className="text-sm font-medium">
                        Total Variant Quantity
                      </span>

                      <span className="text-lg font-bold text-blue-700">
                        {getVariantTotal(variant)}
                      </span>
                    </div>
                  </div>

                  {/* UNIT PRICE */}

                  <div>
                    <Label>Unit Price ({currency.symbol})</Label>

                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={variant.unit_price}
                      disabled={saving}
                      onChange={(e) =>
                        updateVariant(
                          index,
                          'unit_price',
                          Number(e.target.value)
                        )
                      }
                    />
                  </div>

                  {/* WAREHOUSE LOCATION */}

                  <div>
                    <Label>Warehouse Location</Label>

                    <Input
                      value={variant.warehouse_location}
                      disabled={saving}
                      onChange={(e) =>
                        updateVariant(
                          index,
                          'warehouse_location',
                          e.target.value
                        )
                      }
                      placeholder="e.g. A1-B2"
                    />
                  </div>

                  {/* SUPPLIER */}

                  <div>
                    <Label>Supplier</Label>

                    <Input
                      value={variant.supplier}
                      disabled={saving}
                      onChange={(e) =>
                        updateVariant(index, 'supplier', e.target.value)
                      }
                      placeholder="Supplier name"
                    />
                  </div>

                  {/* CLOUDINARY MEDIA */}

                  {renderVariantMedia(variant, index)}

                  {/* VARIANT STATUS */}

                  <div>
                    <Label>Variant Status</Label>

                    <Select
                      value={variant.status}
                      onValueChange={(value) =>
                        updateVariant(index, 'status', value)
                      }
                      disabled={saving}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>

                      <SelectContent>
                        <SelectItem value="active">Active</SelectItem>
                        <SelectItem value="discontinued">
                          Discontinued
                        </SelectItem>
                        <SelectItem value="out_of_stock">
                          Out of Stock
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            ))}

            {/* TOTAL STOCK */}

            <div className="bg-blue-50 border border-blue-100 rounded-lg p-4 flex justify-between items-center">
              <div>
                <p className="font-medium text-blue-900">Total Product Stock</p>

                <p className="text-xs text-blue-700">
                  Combined quantity of all variants
                </p>
              </div>

              <p className="text-2xl font-bold text-blue-900">
                {totalQuantity}
              </p>
            </div>
          </div>

          {/* SUPPLIER PRICING */}

          {product && (
            <div className="border-t pt-5">
              <ProductSupplierPricing product={product} />
            </div>
          )}

          {/* ERRORS */}

          {(formError || mediaError) && (
            <div
              className="border border-red-200 bg-red-50 text-red-700 rounded-lg p-3 text-sm space-y-1"
              role="alert"
            >
              {formError && <p>{formError}</p>}
              {mediaError && <p>{mediaError}</p>}
            </div>
          )}

          {/* UPLOAD STATUS */}

          {uploadProgress && (
            <div className="flex items-center gap-2 text-sm text-blue-700">
              <Loader2 className="w-4 h-4 animate-spin" />
              {uploadProgress}
            </div>
          )}

          {/* ACTION BUTTONS */}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3 pt-4 border-t">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="w-full sm:w-auto"
              disabled={saving}
            >
              Cancel
            </Button>

            <Button
              type="submit"
              disabled={saving}
              className="w-full sm:w-auto"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4 mr-2" />
                  {product || savedProductId
                    ? 'Update Product'
                    : 'Create Product'}
                </>
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
