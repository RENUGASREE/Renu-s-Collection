import { z } from "zod";

const mediaUrlSchema = z.string().min(1).max(2 * 1024 * 1024, "Media URL exceeds maximum length").refine(
  (val) => {
    const trimmed = val.trim();
    // Disallow dangerous URI schemes like javascript:, vbscript:, etc.
    if (/^(javascript|vbscript):/i.test(trimmed)) return false;
    // Explicitly reject SVG data URLs due to script injection risks
    if (/^data:image\/svg(\+xml)?/i.test(trimmed)) return false;
    // Allow standard web URLs
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return true;
    // Allow safe relative paths
    if (trimmed.startsWith('/')) return true;
    // Allow only safe raster image data URLs (jpeg, png, webp, gif)
    if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,/i.test(trimmed)) return true;

    return false;
  },
  { message: "Must be a valid web URL, relative path (/assets/...), or safe raster data:image URI (jpeg, png, webp, gif)" }
);

const mediaSchema = z.object({
  url: mediaUrlSchema,
  alt: z.string().optional(),
  type: z.enum(["image", "video"]).default("image"),
  isPrimary: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});

const customizationOptionSchema = z.object({
  value: z.string(),
  label: z.string(),
  priceModifier: z.number().optional().default(0),
  imageUrl: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string().optional()
  ),
  materialId: z.string().optional().nullable(),
  materialName: z.string().optional().nullable(),
  materialImageUrl: z.preprocess(
    (val) => (val === "" || val === null || val === undefined ? undefined : val),
    z.string().optional()
  ),
  variantSku: z.string().optional().nullable(),
});

const customizationFieldValidationSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  type: z.enum(["select", "multiselect", "color", "text", "number"]),
  options: z.array(customizationOptionSchema).optional(),
  required: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
  max: z.number().int().positive().nullable().optional(),
  countMode: z.enum(["total_units", "distinct_types"]).nullable().optional(),
});

const optionalMediaUrlSchema = z.preprocess(
  (val) => (val === "" || val === null || val === undefined ? undefined : val),
  mediaUrlSchema.optional()
);

export const createProductTypeSchema = z.object({
  name: z.string().min(1, "Name is required").max(100),
  slug: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[a-z0-9-_]+$/, "Slug can only contain lowercase alphanumeric characters, dashes, and underscores")
    .optional(),
  description: z.string().max(2000).optional().nullable(),
  displayOrder: z.number().int().optional(),
  isActive: z.boolean().optional(),
});

export const updateProductTypeSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  slug: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[a-z0-9-_]+$/, "Slug can only contain lowercase alphanumeric characters, dashes, and underscores")
    .optional(),
  description: z.string().max(2000).optional().nullable(),
  displayOrder: z.number().int().optional(),
  isActive: z.boolean().optional(),
});

export const createCategorySchema = z.object({
  name: z.string().min(1).max(120),
  slug: z.string().min(1).max(120).optional(),
  description: z.string().max(2000).optional(),
  parentId: z.string().optional().nullable(),
  productType: z.string().min(1).max(50),
  imageUrl: optionalMediaUrlSchema,
  isActive: z.boolean().optional(),
  showInMenu: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
  seoTitle: z.string().max(160).optional(),
  seoDescription: z.string().max(320).optional(),
  customizationFields: z.array(customizationFieldValidationSchema).optional(),
});

export const updateCategorySchema = createCategorySchema.partial();

export const categoryQuerySchema = z.object({
  active: z.enum(["true", "false"]).optional(),
  menu: z.enum(["true", "false"]).optional(),
  productType: z.string().min(1).max(50).optional(),
  parentId: z.string().optional(),
});

export const createProductSchema = z.object({
  name: z.string().min(1).max(200),
  slug: z.string().min(1).max(200).optional(),
  description: z.string().min(1),
  shortDescription: z.string().max(500).optional().nullable(),
  categoryId: z.string().min(1),
  subcategoryId: z.string().optional().nullable(),
  price: z.number().min(0),
  salePrice: z.number().min(0).nullable().optional(),
  sku: z.string().min(1).max(64).optional(),
  stock: z.number().int().min(0).optional(),
  lowStockThreshold: z.number().int().min(0).optional(),
  weightGrams: z.number().min(0).optional().nullable(),
  materialInfo: z.string().optional().nullable(),
  careInstructions: z.string().optional().nullable(),
  additionalInfo: z.string().optional().nullable(),
  media: z.array(mediaSchema).optional(),
  imageUrl: optionalMediaUrlSchema.nullable().optional(),
  colors: z.array(z.string()).optional(),
  materials: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  badge: z.string().optional().nullable(),
  isSignaturePiece: z.boolean().optional(),
  signatureCategory: z.enum(["fashion", "trending", "latest", "none"]).optional(),
  isActive: z.boolean().optional(),
  isCustomizable: z.boolean().optional(),
  braceletStructure: z.any().optional().nullable(),
});

export const updateProductSchema = createProductSchema.partial();

export const productQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().optional(),
  categoryId: z.string().optional(),
  subcategoryId: z.string().optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  material: z.string().optional(),
  color: z.string().optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  inStock: z.enum(["true", "false"]).optional(),
  isSignaturePiece: z.enum(["true", "false"]).optional(),
  isActive: z.enum(["true", "false", "all"]).optional(),
  sort: z.enum(["price_asc", "price_desc", "newest", "rating", "name"]).optional(),
});

export const idParamSchema = z.object({
  id: z.string().min(1),
});

export const slugParamSchema = z.object({
  slug: z.string().min(1),
});
