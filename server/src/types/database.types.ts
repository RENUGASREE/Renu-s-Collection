/**
 * ============================================================================
 * Database Abstraction Types for Supabase PostgreSQL & Supabase Storage (Phase 1.1)
 * ============================================================================
 *
 * Identifier Strategy:
 * - EntityId: string representing either a 24-character hexadecimal MongoDB ObjectId
 *   (e.g., '6ae44c64900e0da3e5b0adf9') or a standard 36-character canonical UUID
 *   (e.g., 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11').
 * - Columns in PostgreSQL use VARCHAR(36) to seamlessly accommodate both formats.
 */

export type EntityId = string;

export interface IQueryResult<T = any> {
  rows: T[];
  rowCount: number;
}

export interface IDbClient {
  query<T = any>(sql: string, params?: any[]): Promise<IQueryResult<T>>;
}

export interface IDbPool {
  query<T = any>(sql: string, params?: any[]): Promise<IQueryResult<T>>;
  connect(): Promise<IDbPoolClient>;
  end(): Promise<void>;
}

export interface IDbPoolClient extends IDbClient {
  release(): void;
}

export interface ISupabaseStorageUploadResult {
  path: string;
  publicUrl: string;
  md5Hash?: string;
  bytesUploaded: number;
}

export interface ISupabaseStorageClient {
  uploadStream(
    bucket: string,
    path: string,
    stream: NodeJS.ReadableStream,
    contentType: string,
    expectedMd5?: string
  ): Promise<ISupabaseStorageUploadResult>;
  getPublicUrl(bucket: string, path: string): string;
  fileExists(bucket: string, path: string): Promise<boolean>;
  deleteFile?(bucket: string, path: string): Promise<boolean>;
  downloadFile?(bucket: string, path: string): Promise<Buffer>;
}

export interface IImageMappingRecord {
  mongodb_id: string; // 24-char hex MongoDB ObjectId (or 36-char UUID)
  filename: string;
  content_type: string;
  file_size_bytes: number;
  supabase_bucket: string;
  supabase_path: string;
  public_url: string;
  md5_hash?: string;
  is_referenced: boolean;
  migrated_at: Date;
  created_at: Date;
}

export interface IProductTypeDbRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  display_order: number;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface IProductTypeRecord {
  id: string;
  _id: string;
  name: string;
  slug: string;
  description: string | null;
  displayOrder: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ICreateProductTypeData {
  id?: string;
  name: string;
  slug?: string;
  description?: string | null;
  displayOrder?: number;
  isActive?: boolean;
}

export interface IUpdateProductTypeData {
  name?: string;
  slug?: string;
  description?: string | null;
  displayOrder?: number;
  isActive?: boolean;
}

export interface ICategoryDbRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  parent_id: string | null;
  product_type: string;
  image_url: string | null;
  is_active: boolean;
  show_in_menu: boolean;
  sort_order: number;
  customization_fields: any;
  seo_title: string | null;
  seo_description: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface ICategoryRecord {
  id: string;
  _id: string;
  name: string;
  slug: string;
  description: string | null;
  parentId: string | null;
  productType: string;
  imageUrl: string | null;
  isActive: boolean;
  showInMenu: boolean;
  sortOrder: number;
  customizationFields: any[];
  seoTitle: string | null;
  seoDescription: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ICreateCategoryData {
  id?: string;
  name: string;
  slug: string;
  description?: string | null;
  parentId?: string | null;
  productType: string;
  imageUrl?: string | null;
  isActive?: boolean;
  showInMenu?: boolean;
  sortOrder?: number;
  customizationFields?: any[];
  seoTitle?: string | null;
  seoDescription?: string | null;
}

export interface IUpdateCategoryData {
  name?: string;
  slug?: string;
  description?: string | null;
  parentId?: string | null;
  productType?: string;
  imageUrl?: string | null;
  isActive?: boolean;
  showInMenu?: boolean;
  sortOrder?: number;
  customizationFields?: any[];
  seoTitle?: string | null;
  seoDescription?: string | null;
}

export interface IProductMedia {
  url: string;
  alt?: string;
  type: "image" | "video";
  isPrimary?: boolean;
  sortOrder?: number;
}

export interface IProductDbRow {
  id: string;
  name: string;
  slug: string;
  description: string;
  short_description: string | null;
  category_id: string;
  subcategory_id: string | null;
  price: string | number;
  sale_price: string | number | null;
  currency: string;
  sku: string;
  stock: number;
  low_stock_threshold: number;
  weight_grams: string | number | null;
  material_info: string | null;
  care_instructions: string | null;
  additional_info: string | null;
  media: any;
  colors: string[];
  materials: string[];
  tags: string[];
  badge: string | null;
  is_signature_piece: boolean;
  signature_category: string;
  is_active: boolean;
  is_customizable: boolean;
  average_rating: string | number;
  review_count: number;
  bracelet_structure?: any;
  created_at: Date | string;
  updated_at: Date | string;
}

export type StructureComponentRole =
  | "bracelet_base"
  | "elastic_cord"
  | "memory_wire"
  | "lobster_clasp"
  | "jump_ring"
  | "end_cap"
  | "extension_chain"
  | "extension_end_charm"
  | "decorative_charm"
  | "bead"
  | "custom";

export interface IStructureNode {
  id: string; // Stable UUID within this product structure
  role: StructureComponentRole;
  displayName: string;
  materialId?: string | null;
  variantSku?: string | null;
  customAssetUrl?: string | null;
  
  // Placement coordinates (normalized to 0-480 SVG space)
  x: number;
  y: number;
  width: number;
  height: number;
  rotationDeg: number;
  zIndex: number;
  mirrorX?: boolean;
  mirrorY?: boolean;
  visible: boolean;

  // Extension chain parameters (if role === "extension_chain")
  chainConfig?: {
    lengthMm: number;        // e.g. 50mm
    curvature: number;       // drape curvature (positive = hangs downward)
    linkSpacingPx?: number;  // px between links (default 6)
    linkWidthPx?: number;    // width of each link (default 5)
    linkHeightPx?: number;   // height of each link (default 9)
    color?: string;          // e.g. "#D4BF90" / "#B76E79"
  };

  // Decorative charm or bead parameters
  beadConfig?: {
    diameterMm?: number;
    color?: string;
    finish?: string;
  };
}

export interface IComponentConnection {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  connectionType?: "endpoint" | "jump_ring" | "chain_link" | "charm_drop";
}

export interface IAttachmentPoint {
  id: string;
  label: string;
  parentNodeId?: string | null;
  x: number;
  y: number;
  hangDirectionDeg: number;
  isCustomerSelectable: boolean;
  linkedFieldKey?: string | null;
  allowedMaterialIds?: string[];
  allowedVariantSkus?: string[];
  required?: boolean;
  allowMultiple?: boolean;
  defaultMaterialId?: string | null;
  defaultVariantSku?: string | null;
}

export interface IBraceletStructure {
  version: number;
  updatedAt: string;
  canvas: {
    width: number;
    height: number;
    viewBox: string;
  };
  baseType: "circular_bead" | "memory_wire" | "chain_link" | "open_cuff" | "custom";
  baseConfig?: {
    cordDiameterMm?: number;
    openGapAngleDeg?: number;
    rotationDeg?: number;
  };
  nodes: IStructureNode[];
  connections: IComponentConnection[];
  attachmentPoints: IAttachmentPoint[];
}

export interface IProductRecord {
  id: string;
  _id: string;
  name: string;
  slug: string;
  description: string;
  shortDescription: string | null;
  categoryId: string;
  subcategoryId: string | null;
  price: number;
  salePrice: number | null;
  effectivePrice: number;
  currency: string;
  sku: string;
  stock: number;
  isInStock: boolean;
  lowStockThreshold: number;
  weightGrams: number | null;
  materialInfo: string | null;
  careInstructions: string | null;
  additionalInfo: string | null;
  media: IProductMedia[];
  colors: string[];
  materials: string[];
  tags: string[];
  badge: string | null;
  isSignaturePiece: boolean;
  signatureCategory: string;
  isActive: boolean;
  isCustomizable: boolean;
  braceletStructure?: IBraceletStructure | null;
  averageRating: number;
  reviewCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface ICreateProductData {
  id?: string;
  name: string;
  slug: string;
  description: string;
  shortDescription?: string | null;
  categoryId: string;
  subcategoryId?: string | null;
  price: number;
  salePrice?: number | null;
  currency?: string;
  sku: string;
  stock?: number;
  lowStockThreshold?: number;
  weightGrams?: number | null;
  materialInfo?: string | null;
  careInstructions?: string | null;
  additionalInfo?: string | null;
  media?: IProductMedia[];
  colors?: string[];
  materials?: string[];
  tags?: string[];
  badge?: string | null;
  isSignaturePiece?: boolean;
  signatureCategory?: "fashion" | "trending" | "latest" | "none" | string;
  isActive?: boolean;
  isCustomizable?: boolean;
  braceletStructure?: IBraceletStructure | null;
  averageRating?: number;
  reviewCount?: number;
}

export interface IUpdateProductData {
  name?: string;
  slug?: string;
  description?: string;
  shortDescription?: string | null;
  categoryId?: string;
  subcategoryId?: string | null;
  price?: number;
  salePrice?: number | null;
  currency?: string;
  sku?: string;
  stock?: number;
  lowStockThreshold?: number;
  weightGrams?: number | null;
  materialInfo?: string | null;
  careInstructions?: string | null;
  additionalInfo?: string | null;
  media?: IProductMedia[];
  colors?: string[];
  materials?: string[];
  tags?: string[];
  badge?: string | null;
  isSignaturePiece?: boolean;
  signatureCategory?: "fashion" | "trending" | "latest" | "none" | string;
  isActive?: boolean;
  isCustomizable?: boolean;
  braceletStructure?: IBraceletStructure | null;
  averageRating?: number;
  reviewCount?: number;
}

export interface IInventoryLogDbRow {
  id: string;
  product_id: string;
  sku: string;
  action: string;
  quantity_change: number;
  previous_stock: number;
  new_stock: number;
  reason: string | null;
  order_id: string | null;
  performed_by: string | null;
  created_at: Date | string;
}

export interface IInventoryLogRecord {
  id: string;
  _id: string;
  productId: string;
  sku: string;
  action: "add" | "deduct" | "adjust" | "reserve" | "release" | "confirm";
  quantityChange: number;
  previousStock: number;
  newStock: number;
  reason: string | null;
  orderId: string | null;
  performedBy: string | null;
  createdAt: Date;
}

export interface ICreateInventoryLogData {
  id?: string;
  productId: string;
  sku: string;
  action: "add" | "deduct" | "adjust" | "reserve" | "release" | "confirm";
  quantityChange: number;
  previousStock: number;
  newStock: number;
  reason?: string | null;
  orderId?: string | null;
  performedBy?: string | null;
}

export interface IInventoryLogFilterOptions {
  productId?: string;
  sku?: string;
  action?: "add" | "deduct" | "adjust" | "reserve" | "release" | "confirm";
  orderId?: string;
  performedBy?: string;
  startDate?: Date | string;
  endDate?: Date | string;
}

export interface IInventorySummaryRecord {
  totalProducts: number;
  totalStockQuantity: number;
  outOfStockCount: number;
  lowStockCount: number;
  recentMovementsCount: number;
}

export interface IUserDbRow {
  id: string;
  email: string;
  username: string;
  password_hash: string | null;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  role: "customer" | "admin";
  google_id: string | null;
  avatar_url: string | null;
  is_email_verified: boolean;
  refresh_token_hash: string | null;
  previous_refresh_token_hash: string | null;
  previous_refresh_token_expires_at: Date | string | null;
  password_reset_token: string | null;
  password_reset_expires: Date | string | null;
  last_login_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IUserRecord {
  id: string;
  _id: string;
  email: string;
  username: string;
  passwordHash?: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  role: "customer" | "admin";
  googleId?: string;
  avatarUrl?: string;
  isEmailVerified: boolean;
  refreshTokenHash?: string;
  previousRefreshTokenHash?: string;
  previousRefreshTokenExpiresAt?: Date;
  passwordResetToken?: string;
  passwordResetExpires?: Date;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface ICreateUserData {
  id?: string;
  email: string;
  username: string;
  passwordHash?: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  role?: "customer" | "admin";
  googleId?: string;
  avatarUrl?: string;
  isEmailVerified?: boolean;
}

export interface IUpdateUserData {
  username?: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  role?: "customer" | "admin";
  googleId?: string;
  avatarUrl?: string;
  isEmailVerified?: boolean;
  passwordHash?: string;
  refreshTokenHash?: string | null;
  previousRefreshTokenHash?: string | null;
  previousRefreshTokenExpiresAt?: Date | null;
  passwordResetToken?: string | null;
  passwordResetExpires?: Date | null;
  lastLoginAt?: Date | null;
}

export interface IUserAddressDbRow {
  id: string;
  user_id: string;
  label: string | null;
  full_name: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  postal_code: string;
  country: string;
  phone: string;
  is_default: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IUserAddressRecord {
  id: string;
  _id: string;
  userId: string;
  label?: string;
  fullName: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  phone: string;
  isDefault: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ICreateAddressData {
  id?: string;
  userId: string;
  label?: string;
  fullName: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postalCode: string;
  country?: string;
  phone: string;
  isDefault?: boolean;
}

export interface IUpdateAddressData {
  label?: string;
  fullName?: string;
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
  phone?: string;
  isDefault?: boolean;
}

// ============================================================================
// Shopping Carts & Items (Phase 3E)
// ============================================================================

export interface ICartDbRow {
  id: string;
  user_id: string | null;
  session_id: string | null;
  coupon_code: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface ICartItemDbRow {
  id: string;
  cart_id: string;
  item_type: "product" | "custom_design";
  product_id: string | null;
  sku: string;
  name: string;
  image_url: string | null;
  unit_price: number | string;
  quantity: number;
  customization: any | null;
  studio_design: any | null;
  saved_for_later: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface ICartRecord {
  id: string;
  _id: string;
  userId: string | null;
  sessionId: string | null;
  couponCode?: string | null;
  items: ICartItemRecord[];
  createdAt: Date;
  updatedAt: Date;
}

export interface ICartItemRecord {
  id: string;
  _id: string;
  cartId: string;
  itemType: "product" | "custom_design";
  productId?: string | null;
  sku: string;
  name: string;
  imageUrl?: string | null;
  unitPrice: number;
  quantity: number;
  customization?: any;
  studioDesign?: any;
  savedForLater: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ICreateCartData {
  id?: string;
  userId?: string | null;
  sessionId?: string | null;
  couponCode?: string | null;
}

export interface ICreateCartItemData {
  id?: string;
  cartId: string;
  itemType?: "product" | "custom_design";
  productId?: string | null;
  sku: string;
  name: string;
  imageUrl?: string | null;
  unitPrice: number;
  quantity?: number;
  customization?: any;
  studioDesign?: any;
  savedForLater?: boolean;
}

export interface IUpdateCartItemData {
  quantity?: number;
  unitPrice?: number;
  customization?: any;
  studioDesign?: any;
  savedForLater?: boolean;
}

// ============================================================================
// Wishlist Items (Phase 3E)
// ============================================================================

export interface IWishlistItemDbRow {
  id: string;
  user_id: string;
  product_id: string;
  created_at: Date | string;
  updated_at: Date | string;
  product_name?: string | null;
  product_sku?: string | null;
  product_price?: number | string | null;
  product_sale_price?: number | string | null;
  product_media?: any | null;
  product_stock?: number | null;
  product_is_active?: boolean | null;
}

export interface IWishlistItemRecord {
  id: string;
  _id: string;
  userId: string;
  productId: string;
  createdAt: Date;
  updatedAt: Date;
  product?: {
    id: string;
    _id: string;
    name: string;
    sku: string;
    price: number;
    salePrice?: number | null;
    media: any[];
    stock: number;
    isActive: boolean;
  };
}

// ============================================================================
// Orders & Order Items (Phase 3F)
// ============================================================================

export interface IOrderDbRow {
  id: string;
  order_number: string;
  user_id: string | null;
  status: string;
  payment_status: string;
  subtotal: number | string;
  discount: number | string;
  tax: number | string;
  shipping: number | string;
  total: number | string;
  currency: string;
  coupon_code: string | null;
  shipping_address: any;
  billing_address: any | null;
  email: string;
  phone: string;
  notes: string | null;
  payment_method: string;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  razorpay_signature: string | null;
  tracking_number: string | null;
  invoice_url: string | null;
  status_history: any;
  fulfillment_status: string;
  fulfillment_errors: string[] | null;
  deducted_item_ids: string[] | null;
  coupon_processed: boolean;
  cart_cleared: boolean;
  idempotency_key: string | null;
  checkout_fingerprint: string | null;
  studio_reservation_id: string | null;
  studio_reservation_status: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IOrderItemDbRow {
  id: string;
  order_id: string;
  item_type: string;
  product_id: string | null;
  sku: string;
  name: string;
  image_url: string | null;
  unit_price: number | string;
  quantity: number;
  subtotal: number | string;
  customization: any | null;
  studio_design: any | null;
  created_at: Date | string;
}

export interface IOrderItemRecord {
  id: string;
  _id: string;
  orderId: string;
  itemType: "product" | "custom_design";
  productId: string | null;
  sku: string;
  name: string;
  imageUrl: string | null;
  unitPrice: number;
  quantity: number;
  subtotal: number;
  customization: any | null;
  studioDesign: any | null;
  createdAt: Date;
}

export interface IOrderReturnRequestRecord {
  id: string;
  orderId: string;
  userId: string;
  reason: string;
  imageUrls: string[];
  status: "pending" | "approved" | "rejected";
  adminNote: string | null;
  reviewedBy: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface IOrderRecord {
  id: string;
  _id: string;
  orderNumber: string;
  userId: string | null;
  status:
    | "pending"
    | "processing"
    | "shipped"
    | "out_for_delivery"
    | "delivered"
    | "cancelled"
    | "refund_processing"
    | "refunded"
    | "returned";
  paymentStatus: "pending" | "paid" | "failed" | "refunded";
  subtotal: number;
  discount: number;
  tax: number;
  shipping: number;
  total: number;
  currency: string;
  couponCode: string | null;
  shippingAddress: any;
  billingAddress: any | null;
  email: string;
  phone: string;
  notes: string | null;
  paymentMethod: string;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  razorpaySignature: string | null;
  trackingNumber: string | null;
  invoiceUrl: string | null;
  statusHistory: Array<{
    status: string;
    note?: string;
    changedAt: Date | string;
    changedBy?: string;
  }>;
  fulfillmentStatus: "pending" | "completed" | "requires_action";
  fulfillmentErrors: string[];
  deductedItemIds: string[];
  couponProcessed: boolean;
  cartCleared: boolean;
  idempotencyKey: string | null;
  checkoutFingerprint: string | null;
  studioReservationId: string | null;
  studioReservationStatus: string | null;
  createdAt: Date;
  updatedAt: Date;
  items: IOrderItemRecord[];
  returnRequest?: IOrderReturnRequestRecord | null;
}

export interface ICreateOrderData {
  id?: string;
  orderNumber: string;
  userId: string | null;
  status?: string;
  paymentStatus?: string;
  subtotal: number;
  discount?: number;
  tax?: number;
  shipping?: number;
  total: number;
  currency?: string;
  couponCode?: string | null;
  shippingAddress: any;
  billingAddress?: any | null;
  email: string;
  phone: string;
  notes?: string | null;
  paymentMethod?: string;
  razorpayOrderId?: string | null;
  razorpayPaymentId?: string | null;
  razorpaySignature?: string | null;
  trackingNumber?: string | null;
  invoiceUrl?: string | null;
  statusHistory?: any[];
  fulfillmentStatus?: string;
  fulfillmentErrors?: string[];
  deductedItemIds?: string[];
  couponProcessed?: boolean;
  cartCleared?: boolean;
  idempotencyKey?: string | null;
  checkoutFingerprint?: string | null;
  studioReservationId?: string | null;
  studioReservationStatus?: string | null;
}

export interface ICreateOrderItemData {
  id?: string;
  orderId?: string;
  itemType?: "product" | "custom_design";
  productId?: string | null;
  sku: string;
  name: string;
  imageUrl?: string | null;
  unitPrice: number;
  quantity: number;
  subtotal: number;
  customization?: any | null;
  studioDesign?: any | null;
}

export interface IUpdateOrderData {
  status?: string;
  paymentStatus?: string;
  razorpayOrderId?: string | null;
  razorpayPaymentId?: string | null;
  razorpaySignature?: string | null;
  trackingNumber?: string | null;
  invoiceUrl?: string | null;
  notes?: string | null;
  statusHistory?: any[];
  fulfillmentStatus?: string;
  fulfillmentErrors?: string[];
  deductedItemIds?: string[];
  couponProcessed?: boolean;
  cartCleared?: boolean;
  studioReservationId?: string | null;
  studioReservationStatus?: string | null;
}

/**
 * ============================================================================
 * Coupon Domain Types (Phase 3G)
 * ============================================================================
 */

export interface ICouponDbRow {
  id: string;
  code: string;
  description: string | null;
  type: string;
  value: number | string;
  min_order_amount: number | string;
  max_discount: number | string | null;
  usage_limit: number | null;
  used_count: number;
  is_active: boolean;
  starts_at: string | Date | null;
  expires_at: string | Date | null;
  created_at: string | Date;
  updated_at: string | Date;
}

export interface ICouponRecord {
  id: string;
  code: string;
  description?: string;
  type: "percentage" | "fixed";
  value: number;
  minOrderAmount: number;
  maxDiscount?: number;
  usageLimit?: number;
  usedCount: number;
  isActive: boolean;
  startsAt?: Date | string;
  expiresAt?: Date | string;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface ICreateCouponData {
  id?: string;
  code: string;
  description?: string;
  type: "percentage" | "fixed";
  value: number;
  minOrderAmount?: number;
  maxDiscount?: number;
  usageLimit?: number;
  usedCount?: number;
  isActive?: boolean;
  startsAt?: Date | string;
  expiresAt?: Date | string;
}

export interface IUpdateCouponData {
  code?: string;
  description?: string;
  type?: "percentage" | "fixed";
  value?: number;
  minOrderAmount?: number;
  maxDiscount?: number;
  usageLimit?: number;
  usedCount?: number;
  isActive?: boolean;
  startsAt?: Date | string | null;
  expiresAt?: Date | string | null;
}

export interface ICouponValidationResult {
  isValid: boolean;
  discount: number;
  coupon: ICouponRecord | null;
  error?: string;
}

/**
 * ============================================================================
 * Review Domain Types (Phase 3G)
 * ============================================================================
 */

export interface IReviewDbRow {
  id: string;
  user_id: string;
  product_id: string;
  order_id: string | null;
  rating: number;
  title: string;
  body: string;
  images: string[] | string;
  is_verified_purchase: boolean;
  is_approved: boolean;
  helpful_count: number;
  created_at: string | Date;
  updated_at: string | Date;
  user_username?: string | null;
  user_email?: string | null;
  product_name?: string | null;
}

export interface IReviewRecord {
  id: string;
  userId: string;
  productId: string;
  orderId?: string | null;
  rating: number;
  title: string;
  body: string;
  images: string[];
  isVerifiedPurchase: boolean;
  isApproved: boolean;
  helpfulCount: number;
  createdAt: Date | string;
  updatedAt: Date | string;
  user?: {
    username?: string;
    email?: string;
  };
  product?: {
    name?: string;
  };
}

export interface ICreateReviewData {
  id?: string;
  userId: string;
  productId: string;
  orderId?: string | null;
  rating: number;
  title: string;
  body: string;
  images?: string[];
  isVerifiedPurchase?: boolean;
  isApproved?: boolean;
  helpfulCount?: number;
}

export interface IUpdateReviewData {
  rating?: number;
  title?: string;
  body?: string;
  images?: string[];
  isApproved?: boolean;
  helpfulCount?: number;
}

export interface IProductRatingSummary {
  averageRating: number;
  reviewCount: number;
}

/**
 * ============================================================================
 * Studio Domain Types (Phase 3H)
 * ============================================================================
 */

export interface IComponentTypeRecord {
  id: string;
  _id?: string;
  typeId: string;
  displayName: string;
  description?: string | null;
  displayOrder: number;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface ICreateComponentTypeData {
  id?: string;
  typeId: string;
  displayName: string;
  description?: string | null;
  displayOrder?: number;
  isActive?: boolean;
}

export interface IUpdateComponentTypeData {
  displayName?: string;
  description?: string | null;
  displayOrder?: number;
  isActive?: boolean;
}

export interface IJewelleryTypeRecord {
  id: string;
  _id?: string;
  slug: string;
  displayName: string;
  description?: string | null;
  imageUrl?: string | null;
  displayOrder: number;
  isEnabled: boolean;
  isPublished: boolean;
  isArchived: boolean;
  archivedAt?: Date | string | null;
  designerStatus: "available" | "coming_soon" | "maintenance";
  supportedConstructionTypes: string[];
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface ICreateJewelleryTypeData {
  id?: string;
  slug: string;
  displayName: string;
  description?: string | null;
  imageUrl?: string | null;
  displayOrder?: number;
  isEnabled?: boolean;
  isPublished?: boolean;
  isArchived?: boolean;
  archivedAt?: Date | string | null;
  designerStatus?: "available" | "coming_soon" | "maintenance";
  supportedConstructionTypes?: string[];
}

export interface IUpdateJewelleryTypeData {
  displayName?: string;
  description?: string | null;
  imageUrl?: string | null;
  displayOrder?: number;
  isEnabled?: boolean;
  isPublished?: boolean;
  isArchived?: boolean;
  archivedAt?: Date | string | null;
  designerStatus?: "available" | "coming_soon" | "maintenance";
  supportedConstructionTypes?: string[];
}

export interface IStudioMaterialVariantRecord {
  id: string;
  _id?: string;
  materialId: string;
  sku: string;
  color?: string | null;
  finish?: string | null;
  sizeLabel: string;
  lengthMm?: number | null;
  widthMm?: number | null;
  heightMm?: number | null;
  diameterMm?: number | null;
  holeDiameterMm?: number | null;
  attachmentSizeMm?: number | null;
  sellingUnit: "piece" | "pair" | "cm" | "unit";
  purchaseCost: number;
  sellingRate: number;
  stock: number;
  lowStockThreshold: number;
  isActive: boolean;
  imageUrl?: string | null;
  renderAssetUrl?: string | null;
  dimensionsMm?: {
    length?: number;
    width?: number;
    height?: number;
    diameter?: number;
    holeDiameter?: number;
    attachmentSize?: number;
  };
  minCount?: number | null;
  maxCount?: number | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface ICreateStudioMaterialVariantData {
  id?: string;
  materialId?: string;
  sku: string;
  color?: string | null;
  finish?: string | null;
  sizeLabel: string;
  lengthMm?: number | null;
  widthMm?: number | null;
  heightMm?: number | null;
  diameterMm?: number | null;
  holeDiameterMm?: number | null;
  attachmentSizeMm?: number | null;
  sellingUnit?: "piece" | "pair" | "cm" | "unit";
  purchaseCost?: number;
  sellingRate: number;
  stock?: number;
  lowStockThreshold?: number;
  isActive?: boolean;
  imageUrl?: string | null;
  renderAssetUrl?: string | null;
  dimensionsMm?: {
    length?: number;
    width?: number;
    height?: number;
    diameter?: number;
    holeDiameter?: number;
    attachmentSize?: number;
  };
  minCount?: number | null;
  maxCount?: number | null;
}

export interface IUpdateStudioMaterialVariantData {
  sku?: string;
  color?: string | null;
  finish?: string | null;
  sizeLabel?: string;
  lengthMm?: number | null;
  widthMm?: number | null;
  heightMm?: number | null;
  diameterMm?: number | null;
  holeDiameterMm?: number | null;
  attachmentSizeMm?: number | null;
  sellingUnit?: "piece" | "pair" | "cm" | "unit";
  purchaseCost?: number;
  sellingRate?: number;
  stock?: number;
  lowStockThreshold?: number;
  isActive?: boolean;
  imageUrl?: string | null;
  renderAssetUrl?: string | null;
  dimensionsMm?: {
    length?: number;
    width?: number;
    height?: number;
    diameter?: number;
    holeDiameter?: number;
    attachmentSize?: number;
  };
  minCount?: number | null;
  maxCount?: number | null;
}

export interface IStudioMaterialRecord {
  id: string;
  _id?: string;
  name: string;
  code: string;
  description?: string | null;
  materialType: string;
  imageUrl?: string | null;
  renderAssetUrl?: string | null;
  additionalImages: string[];
  allowedJewelleryTypes: string[];
  supportedConstructionTypes: string[];
  visibilityScopes: string[];
  isActive: boolean;
  sortOrder: number;
  selectionPolicy?: 'customer_selects_variant' | 'seller_random_variant';
  assortmentNotes?: string | null;
  eligibleAssortmentSkus?: string[];
  variants: IStudioMaterialVariantRecord[];
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface ICreateStudioMaterialData {
  id?: string;
  name: string;
  code: string;
  description?: string | null;
  materialType: string;
  imageUrl?: string | null;
  renderAssetUrl?: string | null;
  additionalImages?: string[];
  allowedJewelleryTypes?: string[];
  supportedConstructionTypes?: string[];
  visibilityScopes?: string[];
  isActive?: boolean;
  sortOrder?: number;
  selectionPolicy?: 'customer_selects_variant' | 'seller_random_variant';
  assortmentNotes?: string | null;
  eligibleAssortmentSkus?: string[];
  variants?: ICreateStudioMaterialVariantData[];
}

export interface IUpdateStudioMaterialData {
  name?: string;
  code?: string;
  description?: string | null;
  materialType?: string;
  imageUrl?: string | null;
  renderAssetUrl?: string | null;
  additionalImages?: string[];
  allowedJewelleryTypes?: string[];
  supportedConstructionTypes?: string[];
  visibilityScopes?: string[];
  isActive?: boolean;
  sortOrder?: number;
  syncVariantSkus?: boolean;
  selectionPolicy?: 'customer_selects_variant' | 'seller_random_variant';
  assortmentNotes?: string | null;
  eligibleAssortmentSkus?: string[];
}

export interface ICustomizationConfigRecord {
  id: string;
  _id?: string;
  name: string;
  productType: string;
  categoryId?: string | null;
  fields: any[];
  basePriceModifier: number;
  previewLayers: any[];
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface ICreateCustomizationConfigData {
  id?: string;
  name: string;
  productType: string;
  categoryId?: string | null;
  fields?: any[];
  basePriceModifier?: number;
  previewLayers?: any[];
  isActive?: boolean;
}

export interface IUpdateCustomizationConfigData {
  name?: string;
  productType?: string;
  categoryId?: string | null;
  fields?: any[];
  basePriceModifier?: number;
  previewLayers?: any[];
  isActive?: boolean;
}

export interface IMakingChargeRecord {
  id: string;
  _id?: string;
  jewelleryType: string;
  constructionType: string;
  baseFee: number;
  serviceCharges: Array<{
    name: string;
    fee: number;
    isOptional?: boolean;
    description?: string;
  }>;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface IUpsertMakingChargeData {
  id?: string;
  jewelleryType: string;
  constructionType: string;
  baseFee: number;
  serviceCharges?: Array<{
    name: string;
    fee: number;
    isOptional?: boolean;
    description?: string;
  }>;
  isActive?: boolean;
}

export interface IDesignRuleRecord {
  id: string;
  _id?: string;
  jewelleryType: string;
  constructionType: string;
  minWristMm: number;
  maxWristMm: number;
  minComponents: number;
  maxComponents: number;
  permittedBeadSizesMm: number[];
  allowedMaterialTypes: string[];
  maxCharms: number;
  fitAllowanceMm: number;
  charmCountMode?: 'total_units' | 'distinct_types' | string;
  requiresReviewThresholds?: any;
  isActive: boolean;
  version: number;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface IUpsertDesignRuleData {
  id?: string;
  jewelleryType: string;
  constructionType: string;
  minWristMm?: number;
  maxWristMm?: number;
  minComponents?: number;
  maxComponents?: number;
  permittedBeadSizesMm?: number[];
  allowedMaterialTypes?: string[];
  maxCharms?: number;
  fitAllowanceMm?: number;
  requiresReviewThresholds?: any;
  isActive?: boolean;
  version?: number;
}

export interface IDesignTemplateRecord {
  id: string;
  _id?: string;
  slug: string;
  name: string;
  description?: string | null;
  thumbnailUrl?: string | null;
  jewelleryType: string;
  constructionType: string;
  wristMm: number;
  beadSequence: any[];
  charms: any[];
  isPublished: boolean;
  sortOrder: number;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface ICreateDesignTemplateData {
  id?: string;
  slug: string;
  name: string;
  description?: string | null;
  thumbnailUrl?: string | null;
  jewelleryType?: string;
  constructionType?: string;
  wristMm?: number;
  beadSequence?: any[];
  charms?: any[];
  isPublished?: boolean;
  sortOrder?: number;
}

export interface IUpdateDesignTemplateData {
  name?: string;
  description?: string | null;
  thumbnailUrl?: string | null;
  jewelleryType?: string;
  constructionType?: string;
  wristMm?: number;
  beadSequence?: any[];
  charms?: any[];
  isPublished?: boolean;
  sortOrder?: number;
}

export interface ISavedDesignRecord {
  id: string;
  _id?: string;
  userId: string;
  name: string;
  jewelleryType: string;
  constructionType: string;
  wristMm: number;
  dimensionLabel?: string | null;
  beadSequence: any[];
  charms: any[];
  estimatedTotal: number;
  lastValidatedAt: Date | string;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface ICreateSavedDesignData {
  id?: string;
  userId: string;
  name: string;
  jewelleryType?: string;
  constructionType?: string;
  wristMm?: number;
  dimensionLabel?: string | null;
  beadSequence?: any[];
  charms?: any[];
  estimatedTotal?: number;
}

export interface IUpdateSavedDesignData {
  name?: string;
  jewelleryType?: string;
  constructionType?: string;
  wristMm?: number;
  dimensionLabel?: string | null;
  beadSequence?: any[];
  charms?: any[];
  estimatedTotal?: number;
}

export interface IStudioReservationItemRecord {
  id: string;
  _id?: string;
  reservationId: string;
  materialId?: string | null;
  materialName: string;
  sku: string;
  quantity: number;
}

export type StudioReservationStatusType =
  | "reserved"
  | "committed"
  | "released"
  | "restocked"
  | "reconciliation_required";

export interface IStudioReservationRecord {
  id: string;
  _id?: string;
  orderId: string;
  orderNumber: string;
  userId: string;
  status: StudioReservationStatusType;
  reservedAt: Date | string;
  expiresAt: Date | string;
  committedAt?: Date | string | null;
  releasedAt?: Date | string | null;
  restockedAt?: Date | string | null;
  releaseReason?: string | null;
  reconciliationNotes?: string | null;
  items: IStudioReservationItemRecord[];
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface ICreateStudioReservationData {
  id?: string;
  orderId: string;
  orderNumber: string;
  userId: string;
  status?: StudioReservationStatusType;
  reservedAt?: Date | string;
  expiresAt: Date | string;
  committedAt?: Date | string | null;
  items: Array<{
    materialId?: string | null;
    materialName: string;
    sku: string;
    quantity: number;
  }>;
}

// ----------------------------------------------------------------------------
// Contact Message Records & Interfaces (Phase 3I)
// ----------------------------------------------------------------------------

export type ContactMessageStatusType = "new" | "read" | "replied" | "archived";
export type EmailNotificationStatusType = "sent" | "failed" | "not_configured";

export interface IContactMessageRecord {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: ContactMessageStatusType;
  email_notification_status: EmailNotificationStatusType;
  email_notification_attempted_at?: Date | string | null;
  email_notification_error?: string | null;
  ip_address?: string | null;
  user_agent?: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface ICreateContactMessageData {
  id?: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status?: ContactMessageStatusType;
  email_notification_status?: EmailNotificationStatusType;
  email_notification_attempted_at?: Date | string | null;
  email_notification_error?: string | null;
  ip_address?: string | null;
  user_agent?: string | null;
}

// ============================================================================
// New Studio Architecture Types (Migrations 010-020) - V2
// ============================================================================

// ----------------------------------------------------------------------------
// Configuration Tables (Migration 010)
// ----------------------------------------------------------------------------

export interface IStudioV2MaterialTypeDbRow {
  id: string;
  type_code: string;
  type_name: string;
  description: string | null;
  is_active: boolean;
  display_order: number;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2MaterialTypeRecord {
  id: string;
  _id: string;
  typeCode: string;
  typeName: string;
  description: string | null;
  isActive: boolean;
  displayOrder: number;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface IStudioV2MeasurementUnitDbRow {
  id: string;
  unit_code: string;
  unit_name: string;
  unit_type: string;
  base_unit_id: string | null;
  conversion_factor: number | string;
  decimal_precision: number;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2MeasurementUnitRecord {
  id: string;
  _id: string;
  unitCode: string;
  unitName: string;
  unitType: string;
  baseUnitId: string | null;
  conversionFactor: number;
  decimalPrecision: number;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface IStudioV2ComponentRoleDbRow {
  id: string;
  role_code: string;
  role_name: string;
  description: string | null;
  default_unit_id: string | null;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2ComponentRoleRecord {
  id: string;
  _id: string;
  roleCode: string;
  roleName: string;
  description: string | null;
  defaultUnitId: string | null;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface IStudioV2PricingChargeBehaviorDbRow {
  id: string;
  behavior_code: string;
  behavior_name: string;
  description: string | null;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2PricingChargeBehaviorRecord {
  id: string;
  _id: string;
  behaviorCode: string;
  behaviorName: string;
  description: string | null;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface IStudioV2PricingRuleBehaviorDbRow {
  id: string;
  behavior_code: string;
  behavior_name: string;
  description: string | null;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2PricingRuleBehaviorRecord {
  id: string;
  _id: string;
  behaviorCode: string;
  behaviorName: string;
  description: string | null;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface IStudioV2PricingScopeTypeDbRow {
  id: string;
  scope_type: string;
  scope_name: string;
  description: string | null;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2PricingScopeTypeRecord {
  id: string;
  _id: string;
  scopeType: string;
  scopeName: string;
  description: string | null;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface IStudioV2CompatibilityRuleBehaviorDbRow {
  id: string;
  behavior_code: string;
  behavior_name: string;
  description: string | null;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2CompatibilityRuleBehaviorRecord {
  id: string;
  _id: string;
  behaviorCode: string;
  behaviorName: string;
  description: string | null;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface IStudioV2UiBehaviorDbRow {
  id: string;
  behavior_code: string;
  behavior_name: string;
  component_name: string;
  description: string | null;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2UiBehaviorRecord {
  id: string;
  _id: string;
  behaviorCode: string;
  behaviorName: string;
  componentName: string;
  description: string | null;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface IStudioV2MediaTypeDbRow {
  id: string;
  media_type: string;
  type_name: string;
  description: string | null;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2MediaTypeRecord {
  id: string;
  _id: string;
  mediaType: string;
  typeName: string;
  description: string | null;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

// ----------------------------------------------------------------------------
// Material Library Tables (Migration 011)
// ----------------------------------------------------------------------------

export interface IStudioV2MaterialDbRow {
  id: string;
  material_type_id: string;
  material_code: string;
  material_name: string;
  description: string | null;
  base_selling_rate: number | string;
  base_unit_id: string;
  purchase_cost: number | string | null;
  purchase_cost_modifier: number | string | null;
  internal_labour_cost: number | string | null;
  finish: string | null;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2MaterialRecord {
  id: string;
  _id: string;
  materialTypeId: string;
  materialCode: string;
  materialName: string;
  description: string | null;
  baseSellingRate: number;
  baseUnitId: string;
  purchaseCost: number | null;
  purchaseCostModifier: number | null;
  internalLabourCost: number | null;
  finish: string | null;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface IStudioV2MaterialVariantDbRow {
  id: string;
  material_id: string;
  variant_sku: string | null;
  variant_name: string | null;
  variant_attributes: any;
  selling_rate_modifier: number | string;
  low_stock_threshold: number | string | null;
  is_active: boolean;
  min_count: number | string | null;
  max_count: number | string | null;
  link_to_customization: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2MaterialVariantRecord {
  id: string;
  _id: string;
  materialId: string;
  variantSku: string | null;
  variantName: string | null;
  variantAttributes: any;
  sellingRateModifier: number;
  lowStockThreshold: number | null;
  isActive: boolean;
  minCount?: number | null;
  maxCount?: number | null;
  linkToCustomization?: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface IStudioV2VariantInventoryDbRow {
  id: string;
  variant_id: string;
  unit_id: string;
  on_hand_quantity: number | string;
  reserved_quantity: number | string;
  last_restocked_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2VariantInventoryRecord {
  id: string;
  _id: string;
  variantId: string;
  unitId: string;
  onHandQuantity: number;
  reservedQuantity: number;
  lastRestockedAt: Date | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

// ----------------------------------------------------------------------------
// Construction Methods Tables (Migration 012)
// ----------------------------------------------------------------------------

export interface IStudioV2ConstructionMethodDbRow {
  id: string;
  method_code: string;
  method_name: string;
  description: string | null;
  component_role_id: string;
  internal_labour_cost: number | string;
  assembly_config: Record<string, any> | null;
  layout_type?: string | null;
  closure_config?: string | null;
  default_metal_finish?: string | null;
  end_loops_inside_coil?: boolean | null;
  allowed_metal_finishes?: string[] | null;
  left_extension_enabled?: boolean | null;
  left_extension_length_mm?: number | string | null;
  right_extension_enabled?: boolean | null;
  right_extension_length_mm?: number | string | null;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2ConstructionMethodRecord {
  id: string;
  _id: string;
  methodCode: string;
  methodName: string;
  description: string | null;
  componentRoleId: string;
  internalLabourCost: number;
  assemblyConfig?: Record<string, any> | null;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface IStudioV2ConstructionMaterialDbRow {
  id: string;
  construction_method_id: string;
  material_id: string;
  required_quantity: number | string;
  unit_id: string;
  is_optional: boolean;
  position_order: number | string;
  selection_policy: string;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2ConstructionMaterialRecord {
  id: string;
  _id: string;
  constructionMethodId: string;
  materialId: string;
  requiredQuantity: number;
  unitId: string;
  isOptional: boolean;
  positionOrder: number;
  selectionPolicy: "customer_selects" | "seller_random";
  createdAt: Date | string;
  updatedAt: Date | string;
}

// ----------------------------------------------------------------------------
// Base Designs Tables (Migration 013)
// ----------------------------------------------------------------------------

export interface IStudioV2BaseDesignDbRow {
  id: string;
  design_code: string;
  design_name: string;
  description: string | null;
  category_id?: string | null;
  subcategory_id?: string | null;
  additional_base_charge: number | string;
  base_price_override: number | string | null;
  base_charge: number | string | null;
  assembly_config: Record<string, any> | null;
  layout_type?: string | null;
  metal_finish?: string | null;
  closure_config?: string | null;
  assembly_structure?: Record<string, any> | null;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2BaseDesignRecord {
  id: string;
  _id: string;
  designCode: string;
  designName: string;
  description: string | null;
  /** Root studio category (studio_categories.id, VARCHAR). */
  categoryId?: string | null;
  /** Child studio category (studio_categories.id, VARCHAR). */
  subcategoryId?: string | null;
  additionalBaseCharge: number;
  basePriceOverride: number | null;
  baseCharge: number | null;
  assemblyConfig?: Record<string, any> | null;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface IStudioV2BaseDesignComponentDbRow {
  id: string;
  base_design_id: string;
  /** Migration 037: repointed from construction_method_id. */
  category_id?: string | null;
  /** Deprecated — kept for transition; mirrors category_id. */
  construction_method_id?: string | null;
  variant_id: string;
  required_quantity: number | string;
  unit_id: string;
  is_primary_method: boolean;
  position_order: number | string;
  created_at: Date | string;
  updated_at: Date | string;
  /** Joined from studio_material_variants when the query LEFT JOINs it. */
  material_id?: string | null;
}

export interface IStudioV2BaseDesignComponentRecord {
  id: string;
  _id: string;
  baseDesignId: string;
  /** Studio category that supplies the construction profile (role, permitted
   *  materials, assembly config) for this recipe component. */
  categoryId: string;
  /** @deprecated Use categoryId. Kept so legacy scripts keep compiling. */
  constructionMethodId?: string;
  variantId: string;
  /** Parent material of `variantId` (joined; null when unresolved). */
  materialId?: string | null;
  requiredQuantity: number;
  unitId: string;
  isPrimaryMethod: boolean;
  positionOrder: number;
  createdAt: Date | string;
  updatedAt: Date | string;
}

// ----------------------------------------------------------------------------
// Studio Categories (Migration 036)
// ----------------------------------------------------------------------------

export type StudioCategoryStatus = "draft" | "coming_soon" | "published";

export interface IStudioV2CategoryDbRow {
  id: string;
  name: string;
  slug: string;
  parent_id: string | null;
  description: string | null;
  cover_image_url: string | null;
  display_order: number | string;
  is_active: boolean;
  is_published: boolean;
  status: string;
  component_role_id?: string | null;
  assembly_config?: Record<string, any> | null;
  base_material_type?: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2CategoryRecord {
  id: string;
  _id: string;
  name: string;
  slug: string;
  parentId: string | null;
  description: string | null;
  coverImageUrl: string | null;
  displayOrder: number;
  isActive: boolean;
  isPublished: boolean;
  status: StudioCategoryStatus;
  /** Construction profile (was construction method): role + canvas config. */
  componentRoleId?: string | null;
  assemblyConfig?: Record<string, any> | null;
  baseMaterialType?: string | null;
  /** Populated by tree queries only. */
  subcategories?: IStudioV2CategoryRecord[];
  /** Populated by tree queries only — count of linked base designs. */
  designCount?: number;
  createdAt: Date | string;
  updatedAt: Date | string;
}

// Permitted materials per category (was studio_construction_materials).
export interface IStudioV2CategoryMaterialDbRow {
  id: string;
  category_id: string | null;
  material_id: string;
  required_quantity: number | string;
  unit_id: string;
  is_optional: boolean;
  position_order: number | string;
  selection_policy: string;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2CategoryMaterialRecord {
  id: string;
  _id: string;
  categoryId: string;
  materialId: string;
  requiredQuantity: number;
  unitId: string;
  isOptional: boolean;
  positionOrder: number;
  selectionPolicy: "customer_selects" | "seller_random";
  createdAt: Date | string;
  updatedAt: Date | string;
}

// ----------------------------------------------------------------------------
// Pricing Rules Tables (Migration 014)
// ----------------------------------------------------------------------------

export interface IStudioV2PricingRuleDbRow {
  id: string;
  rule_code: string;
  rule_name: string;
  description: string | null;
  behavior_id: string;
  scope_type_id: string;
  priority: number | string;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2PricingRuleRecord {
  id: string;
  _id: string;
  ruleCode: string;
  ruleName: string;
  description: string | null;
  behaviorId: string;
  scopeTypeId: string;
  priority: number;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface IStudioV2PricingRuleConditionDbRow {
  id: string;
  pricing_rule_id: string;
  material_id: string | null;
  condition_type: string;
  condition_value: any;
  condition_min?: number | string | null;
  condition_key?: string | null;
  condition_operand?: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2PricingRuleConditionRecord {
  id: string;
  _id: string;
  pricingRuleId: string;
  materialId: string | null;
  conditionType: string;
  conditionValue: any;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface IStudioV2PricingChargeDbRow {
  id: string;
  charge_code: string;
  charge_name: string;
  description: string | null;
  behavior_id: string;
  charge_value: number | string;
  is_taxable: boolean;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2PricingChargeRecord {
  id: string;
  _id: string;
  chargeCode: string;
  chargeName: string;
  description: string | null;
  behaviorId: string;
  chargeValue: number;
  isTaxable: boolean;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface IStudioV2PricingRuleChargeDbRow {
  id: string;
  pricing_rule_id: string;
  charge_id: string;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2PricingRuleChargeRecord {
  id: string;
  _id: string;
  pricingRuleId: string;
  chargeId: string;
  createdAt: Date | string;
  updatedAt: Date | string;
}

// ----------------------------------------------------------------------------
// Compatibility Rules Tables (Migration 015)
// ----------------------------------------------------------------------------

export interface IStudioV2CompatibilityRuleDbRow {
  id: string;
  rule_code: string;
  rule_name: string;
  description: string | null;
  behavior_id: string;
  priority: number;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2CompatibilityRuleRecord {
  id: string;
  _id: string;
  ruleCode: string;
  ruleName: string;
  description: string | null;
  behaviorId: string;
  priority: number;
  isActive: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface IStudioV2CompatibilityRuleMaterialDbRow {
  id: string;
  compatibility_rule_id: string;
  material_id: string;
  material_group: string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2CompatibilityRuleMaterialRecord {
  id: string;
  _id: string;
  compatibilityRuleId: string;
  materialId: string;
  materialGroup: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

// ----------------------------------------------------------------------------
// Reservations Tables (Migration 017)
// ----------------------------------------------------------------------------

export type StudioV2ReservationType = "checkout" | "order";
export type StudioV2ReservationStatusType = "reserved" | "allocated" | "released" | "consumed" | "expired";
export type StudioV2ReservationItemStatusType = "reserved" | "allocated" | "released" | "consumed";

export interface IStudioV2ReservationDbRow {
  id: string;
  user_id: string;
  customer_design_id: string;
  order_id: string | null;
  reservation_type: StudioV2ReservationType;
  reservation_status: StudioV2ReservationStatusType;
  expires_at: Date | string | null;
  payment_processing_started_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2ReservationRecord {
  id: string;
  _id: string;
  userId: string;
  customerDesignId: string;
  orderId: string | null;
  reservationType: StudioV2ReservationType;
  reservationStatus: StudioV2ReservationStatusType;
  expiresAt: Date | string | null;
  paymentProcessingStartedAt: Date | string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface IStudioV2ReservationItemDbRow {
  id: string;
  reservation_id: string;
  variant_id: string;
  unit_id: string;
  quantity: number | string;
  item_status: StudioV2ReservationItemStatusType;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2ReservationItemRecord {
  id: string;
  _id: string;
  reservationId: string;
  variantId: string;
  unitId: string;
  quantity: number;
  itemStatus: StudioV2ReservationItemStatusType;
  createdAt: Date | string;
  updatedAt: Date | string;
}

// ----------------------------------------------------------------------------
// Media Tables (Migration 018)
// ----------------------------------------------------------------------------

export interface IStudioV2MediaDbRow {
  id: string;
  media_type_id: string;
  storage_path: string;
  storage_url: string | null;
  alt_text: string | null;
  file_size_bytes: number | null;
  width: number | null;
  height: number | null;
  is_primary: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2MediaRecord {
  id: string;
  _id: string;
  mediaTypeId: string;
  storagePath: string;
  storageUrl: string | null;
  altText: string | null;
  fileSizeBytes: number | null;
  width: number | null;
  height: number | null;
  isPrimary: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface IStudioV2MaterialMediaDbRow {
  id: string;
  media_id: string;
  material_id: string;
  variant_id: string | null;
  display_order: number;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2MaterialMediaRecord {
  id: string;
  _id: string;
  mediaId: string;
  materialId: string;
  variantId: string | null;
  displayOrder: number;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface IStudioV2DesignMediaDbRow {
  id: string;
  media_id: string;
  base_design_id: string | null;
  customer_design_id: string | null;
  display_order: number;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2DesignMediaRecord {
  id: string;
  _id: string;
  mediaId: string;
  baseDesignId: string | null;
  customerDesignId: string | null;
  displayOrder: number;
  createdAt: Date | string;
  updatedAt: Date | string;
}

// ----------------------------------------------------------------------------
// Inventory Movements Table (Migration 019)
// ----------------------------------------------------------------------------

export type StudioV2MovementType = "restock" | "reserve" | "release" | "consume" | "adjustment" | "return";
export type StudioV2MovementBalanceType = "on_hand" | "reserved";

export interface IStudioV2InventoryMovementDbRow {
  id: string;
  operation_id: string;
  sequence_number: number;
  movement_key: string;
  variant_id: string;
  unit_id: string;
  reservation_item_id: string | null;
  movement_type: StudioV2MovementType;
  balance_type: StudioV2MovementBalanceType;
  quantity_change: number | string;
  balance_before: number | string;
  balance_after: number | string;
  reference_type: string | null;
  reference_id: string | null;
  notes: string | null;
  created_at: Date | string;
}

export interface IStudioV2InventoryMovementRecord {
  id: string;
  _id: string;
  operationId: string;
  sequenceNumber: number;
  movementKey: string;
  variantId: string;
  unitId: string;
  reservationItemId: string | null;
  movementType: StudioV2MovementType;
  balanceType: StudioV2MovementBalanceType;
  quantityChange: number;
  balanceBefore: number;
  balanceAfter: number;
  referenceType: string | null;
  referenceId: string | null;
  notes: string | null;
  createdAt: Date;
}

// ----------------------------------------------------------------------------
// Order Snapshots Tables (Migration 020)
// ----------------------------------------------------------------------------

export interface IStudioV2OrderSnapshotDbRow {
  id: string;
  order_id: string;
  customer_design_id: string | null;
  design_name: string;
  design_description: string | null;
  calculated_price: number | string;
  design_payload: any;
  created_at: Date | string;
}

export interface IStudioV2OrderSnapshotRecord {
  id: string;
  _id: string;
  orderId: string;
  customerDesignId: string | null;
  designName: string;
  designDescription: string | null;
  calculatedPrice: number;
  /** Immutable full design payload (components + beadSequence + pricing). */
  designPayload: any;
  createdAt: Date;
}

export interface IStudioV2OrderSnapshotMaterialDbRow {
  id: string;
  order_snapshot_id: string;
  category_id?: string | null;
  /** Deprecated — pre-037 snapshots. */
  construction_method_id?: string | null;
  variant_id: string | null;
  variant_snapshot: any;
  quantity: number | string;
  unit_id: string | null;
  unit_price: number | string;
  position_order: number;
  created_at: Date | string;
}

export interface IStudioV2OrderSnapshotMaterialRecord {
  id: string;
  _id: string;
  orderSnapshotId: string;
  categoryId: string | null;
  /** @deprecated Use categoryId. */
  constructionMethodId?: string | null;
  variantId: string | null;
  variantSnapshot: any;
  quantity: number;
  unitId: string | null;
  unitPrice: number;
  positionOrder: number;
  createdAt: Date;
}

// ----------------------------------------------------------------------------
// Customer Designs Tables (Migration 016 - transient checkout designs)
// ----------------------------------------------------------------------------

export interface IStudioV2CustomerDesignDbRow {
  id: string;
  user_id: string;
  base_design_id: string | null;
  design_name: string;
  description: string | null;
  calculated_price: number | string;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2CustomerDesignRecord {
  id: string;
  _id: string;
  userId: string;
  baseDesignId: string | null;
  designName: string;
  description: string | null;
  calculatedPrice: number;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export interface IStudioV2CustomerDesignMaterialDbRow {
  id: string;
  customer_design_id: string;
  category_id?: string | null;
  /** Deprecated — pre-037 rows. */
  construction_method_id?: string | null;
  variant_id: string;
  quantity: number | string;
  position_order: number;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface IStudioV2CustomerDesignMaterialRecord {
  id: string;
  _id: string;
  customerDesignId: string;
  categoryId: string;
  /** @deprecated Use categoryId. */
  constructionMethodId?: string;
  variantId: string;
  quantity: number;
  positionOrder: number;
  createdAt: Date | string;
  updatedAt: Date | string;
}






