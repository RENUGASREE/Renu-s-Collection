import Footer from "@/components/footer";
import { useParams, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useState, useEffect, useCallback, useMemo } from "react";
import { apiRequest, getAssetUrl } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";
import { SEO } from "@/components/SEO";
import { CustomizationPreview } from "@/components/CustomizationPreview";
import { CustomizationControls } from "@/components/CustomizationControls";
import BrandedImagePlaceholder from "@/components/BrandedImagePlaceholder";
import ProductImage from "@/components/ProductImage";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { ReviewList } from "@/components/review-list";
import { ReviewForm } from "@/components/review-form";
import { StarRating } from "@/components/star-rating";
import {
  Heart,
  Gem,
  AlertCircle,
  Sparkles,
  ShieldCheck,
  Minus,
  Plus,
  ShoppingBag,
  CreditCard,
  PackageX,
  Check,
  Palette,
  Instagram,
  Copy,
  ChevronRight,
} from "lucide-react";

interface CategoryItem {
  _id: string;
  name: string;
  slug: string;
  parentId: string | null;
}

interface Product {
  _id: string;
  name: string;
  description: string;
  shortDescription?: string;
  additionalInfo?: string;
  price: number;
  effectivePrice: number;
  salePrice: number | null;
  media: { url: string; isPrimary: boolean }[];
  categoryId: string;
  category?: string;
  categoryName?: string;
  subcategoryId: string | null;
  stock: number;
  isInStock: boolean;
  badge: string | null;
  isSignaturePiece: boolean;
  signatureCategory: string;
  materials: string[];
  colors: string[];
  careInstructions?: string;
  materialInfo?: string;
  isCustomizable: boolean;
  averageRating?: number;
  reviewCount?: number;
}

interface CustomizationField {
  key: string;
  label: string;
  type: "select" | "multiselect" | "color" | "text" | "number";
  options?: {
    value: string;
    label: string;
    priceModifier?: number;
    imageUrl?: string;
    variantSku?: string;
    stock?: number;
    inStock?: boolean;
  }[];
  required?: boolean;
  sortOrder?: number;
}

interface CustomizationConfig {
  productId: string;
  productName: string;
  basePrice: number;
  fields: CustomizationField[];
  previewLayers: { layerId: string; imageUrl: string; zIndex: number; linkedFieldKey?: string }[];
  isCustomizable: boolean;
}

export interface UnitConfiguration {
  unitIndex: number;
  label: string;
  selections: Record<string, string | string[]>;
  priceModifier?: number;
  breakdown?: { field: string; option: string; modifier: number }[];
}

export default function ProductDetail() {
  const { productId } = useParams<{ productId: string }>();
  const [quantity, setQuantity] = useState(1);
  const [unitConfigurations, setUnitConfigurations] = useState<UnitConfiguration[]>([
    { unitIndex: 1, label: "Bracelet 1", selections: {}, priceModifier: 0, breakdown: [] },
  ]);
  const [activeUnitIndex, setActiveUnitIndex] = useState(0);
  const [product, setProduct] = useState<Product | null>(null);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [addingToCart, setAddingToCart] = useState(false);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [imageHasError, setImageHasError] = useState<Record<number, boolean>>({});

  const [customizationConfig, setCustomizationConfig] = useState<CustomizationConfig | null>(null);
  const currentUnit = unitConfigurations[activeUnitIndex] || unitConfigurations[0] || {
    unitIndex: 1,
    label: "Bracelet 1",
    selections: {},
    priceModifier: 0,
    breakdown: [],
  };
  const customizationSelections = currentUnit.selections || {};
  const [customizationPrice, setCustomizationPrice] = useState<{
    basePrice: number;
    priceModifier: number;
    totalPrice: number;
    breakdown?: { field: string; option: string; modifier: number }[];
  } | null>(null);
  const [hasCustomizationAvailable, setHasCustomizationAvailable] = useState(false);
  const [customizationMode, setCustomizationMode] = useState<'standard' | 'customized'>('standard');
  const [inCartQty, setInCartQty] = useState(0);
  const showCustomization = customizationMode === 'customized';
  const [isInWishlist, setIsInWishlist] = useState(false);
  const [, setWishlistIds] = useState<Set<string>>(new Set());
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [reviewRefreshKey, setReviewRefreshKey] = useState(0);
  const [showCartConfirmation, setShowCartConfirmation] = useState(false);

  const { toast } = useToast();
  const { user } = useAuth();
  const navigate = useNavigate();

  const fetchProduct = useCallback(async () => {
    if (!productId) return;
    try {
      const response = await apiRequest("GET", `/api/v1/products/${productId}`);
      if (!response.ok) {
        setError("Product not found");
        setProduct(null);
        return;
      }
      const data = await response.json();
      if (!data.data) {
        setError("Product not found");
        setProduct(null);
        return;
      }
      setProduct(data.data);

      // Select primary image index initially
      if (data.data?.media && data.data.media.length > 0) {
        const primaryIdx = data.data.media.findIndex((m: any) => m.isPrimary);
        setSelectedImageIndex(primaryIdx >= 0 ? primaryIdx : 0);
      }

      // Fetch customization config only if product is customizable
      if (data.data?.isCustomizable) {
        try {
          const customResponse = await apiRequest(
            "GET",
            `/api/v1/customization/products/${productId}/customization`
          );
          if (customResponse.ok) {
            const customData = await customResponse.json();
            if (customData.data?.fields && customData.data.fields.length > 0) {
              setCustomizationConfig(customData.data);
              setHasCustomizationAvailable(true);
            } else {
              setCustomizationConfig(null);
              setHasCustomizationAvailable(false);
            }
          } else {
            setCustomizationConfig(null);
            setHasCustomizationAvailable(false);
          }
        } catch {
          setCustomizationConfig(null);
          setHasCustomizationAvailable(false);
        }
      } else {
        setCustomizationConfig(null);
        setHasCustomizationAvailable(false);
      }
    } catch (err) {
      setError("Failed to fetch product details.");
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [productId]);

  const fetchWishlist = useCallback(async () => {
    if (user && productId) {
      try {
        const response = await apiRequest("GET", "/api/v1/users/wishlist");
        const data = await response.json();
        const ids: Set<string> = new Set((data.data?.productIds || []).map((id: any) => String(id)));
        setWishlistIds(ids);
        setIsInWishlist(ids.has(productId));
      } catch (err) {
        console.error("Failed to fetch wishlist:", err);
      }
    }
  }, [user, productId]);

  // How many units of THIS product are already in the customer's cart —
  // stock checks must account for them, not just product.stock alone.
  const fetchCartQty = useCallback(async () => {
    if (!user || !productId) {
      setInCartQty(0);
      return;
    }
    try {
      const res = await apiRequest("GET", "/api/v1/cart");
      const data = await res.json();
      const items = data.data || [];
      const qty = items
        .filter((i: any) => String(i.productId) === String(productId) && !i.savedForLater)
        .reduce((s: number, i: any) => s + Number(i.quantity || 0), 0);
      setInCartQty(qty);
    } catch {
      setInCartQty(0);
    }
  }, [user, productId]);

  useEffect(() => {
    fetchProduct();
    fetchWishlist();
    fetchCartQty();

    const fetchCategories = async () => {
      try {
        const res = await apiRequest("GET", "/api/v1/categories");
        const json = await res.json();
        setCategories(json.data || []);
      } catch (err) {
        console.error("Failed to load categories", err);
      }
    };
    fetchCategories();
  }, [fetchProduct, fetchWishlist, fetchCartQty]);

  const getProductBreadcrumbs = (): CategoryItem[] => {
    if (!product) return [];
    const path: CategoryItem[] = [];
    const targetId = product.subcategoryId || product.categoryId;
    let curr = categories.find((c) => c._id === targetId);
    const visited = new Set<string>();
    while (curr && !visited.has(curr._id)) {
      visited.add(curr._id);
      path.unshift(curr);
      if (!curr.parentId) break;
      curr = categories.find((c) => c._id === curr!.parentId);
    }
    return path;
  };

  // Units still purchasable = total stock minus what's already in the cart.
  const purchasableRemaining = product ? Math.max(0, product.stock - inCartQty) : 0;

  const handleQuantityChange = (newQty: number) => {
    const maxQty = product?.isInStock ? purchasableRemaining : 0;
    if (maxQty < 1) {
      toast({
        title: "Out of Stock",
        description: inCartQty > 0
          ? "All available pieces are already in your cart."
          : "This product is currently out of stock",
      });
      return;
    }
    if (newQty > maxQty) {
      toast({
        title: "Stock Limit Reached",
        description: `Only ${maxQty} more ${maxQty === 1 ? "piece is" : "pieces are"} available${inCartQty > 0 ? ` (${inCartQty} already in your cart)` : ""}.`,
      });
    }
    const clampedQty = Math.min(Math.max(1, newQty), maxQty);
    setQuantity(clampedQty);
    setUnitConfigurations((prev) => {
      if (clampedQty > prev.length) {
        const added: UnitConfiguration[] = [];
        for (let i = prev.length; i < clampedQty; i++) {
          added.push({
            unitIndex: i + 1,
            label: `Bracelet ${i + 1}`,
            selections: {},
            priceModifier: 0,
            breakdown: [],
          });
        }
        return [...prev, ...added];
      } else if (clampedQty < prev.length) {
        return prev.slice(0, clampedQty);
      }
      return prev;
    });
    if (activeUnitIndex >= clampedQty) {
      setActiveUnitIndex(clampedQty - 1);
    }
  };

  const handleCustomizationChange = (key: string, value: string | string[]) => {
    setUnitConfigurations((prev) => {
      const copy = [...prev];
      const targetIdx = activeUnitIndex < copy.length ? activeUnitIndex : 0;
      const unit = copy[targetIdx] || {
        unitIndex: targetIdx + 1,
        label: `Bracelet ${targetIdx + 1}`,
        selections: {},
      };
      copy[targetIdx] = {
        ...unit,
        selections: {
          ...unit.selections,
          [key]: value,
        },
      };
      return copy;
    });
  };

  const handleCopyFromFirstUnit = (targetIndex: number) => {
    if (targetIndex <= 0 || !unitConfigurations[0]) return;
    const sourceSelections = JSON.parse(JSON.stringify(unitConfigurations[0].selections || {}));
    setUnitConfigurations((prev) => {
      const copy = [...prev];
      if (copy[targetIndex]) {
        copy[targetIndex] = {
          ...copy[targetIndex],
          selections: sourceSelections,
        };
      }
      return copy;
    });
    toast({
      title: "Design Copied",
      description: `Copied selections from Bracelet 1 to Bracelet ${targetIndex + 1}.`,
    });
  };

  useEffect(() => {
    if (!product || customizationMode !== 'customized') {
      if (customizationMode === 'standard') {
        setCustomizationPrice(null);
      }
      return;
    }

    let cancelled = false;
    // Debounce + parallelize: each selection change previously fired one
    // sequential API call per bracelet unit with no delay, making the price
    // feel laggy. Units now price concurrently after a short debounce.
    const timer = setTimeout(() => {
      (async () => {
        try {
          const activeUnits = unitConfigurations.slice(0, quantity);
          const results = await Promise.all(
            activeUnits.map(async (unit) => {
              if (Object.keys(unit.selections || {}).length === 0) {
                return { unit, mod: 0, breakdown: [] as { field: string; option: string; modifier: number }[] };
              }
              try {
                const response = await apiRequest(
                  "POST",
                  `/api/v1/customization/products/${productId}/customization/calculate-price`,
                  { selections: unit.selections }
                );
                const data = await response.json();
                return {
                  unit,
                  mod: data.data?.priceModifier || 0,
                  breakdown: data.data?.breakdown || [],
                };
              } catch (err) {
                console.error("Failed to calculate unit price:", err);
                return { unit, mod: 0, breakdown: [] as { field: string; option: string; modifier: number }[] };
              }
            })
          );

          if (cancelled) return;

          let totalModifier = 0;
          const allBreakdowns: { field: string; option: string; modifier: number }[] = [];
          for (const r of results) {
            r.unit.priceModifier = r.mod;
            r.unit.breakdown = r.breakdown;
            totalModifier += r.mod;
            allBreakdowns.push(...r.breakdown);
          }

          const baseUnit =
            product.salePrice && product.salePrice < product.price
              ? product.salePrice
              : product.price;
          const baseTotal = baseUnit * quantity;

          setCustomizationPrice({
            basePrice: baseTotal,
            priceModifier: totalModifier,
            totalPrice: baseTotal + totalModifier,
            breakdown: allBreakdowns,
          });
        } catch (err) {
          console.error("Failed to calculate prices:", err);
        }
      })();
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [unitConfigurations, productId, product, customizationMode, quantity]);

  const getProductImage = (prod: Product, index = selectedImageIndex) => {
    if (!prod.media || prod.media.length === 0) return "";
    const selected = prod.media[index];
    if (selected?.url) return selected.url;
    const primaryMedia = prod.media.find((m) => m.isPrimary);
    return primaryMedia?.url || prod.media[0]?.url || "";
  };

  // Counts how many units demand each stock-tracked variant option across
  // ALL bracelet units, so we can warn before the server rejects with 409.
  // Catches bypasses the per-option UI guards miss (e.g. "Copy from
  // Bracelet 1" copies selections without re-checking stock).
  const findCustomizationStockShortages = (): string[] => {
    if (!customizationConfig?.fields?.length) return [];
    const stockBySku = new Map<string, { label: string; stock: number }>();
    for (const f of customizationConfig.fields) {
      for (const o of f.options ?? []) {
        const sku = typeof o.variantSku === "string" ? o.variantSku.trim() : "";
        if (sku && typeof o.stock === "number") {
          stockBySku.set(sku, { label: o.label, stock: o.stock });
        }
      }
    }
    if (stockBySku.size === 0) return [];

    const usage = new Map<string, number>();
    for (const unit of unitConfigurations.slice(0, quantity)) {
      for (const f of customizationConfig.fields) {
        const raw = unit.selections?.[f.key];
        const vals = Array.isArray(raw) ? raw : raw ? [raw] : [];
        for (const v of vals) {
          if (v === undefined || v === null || v === "") continue;
          const opt = (f.options ?? []).find(
            (o) => String(o.value) === String(v) || String(o.label) === String(v)
          );
          const sku = typeof opt?.variantSku === "string" ? opt.variantSku.trim() : "";
          if (sku) usage.set(sku, (usage.get(sku) ?? 0) + 1);
        }
      }
    }

    const shortages: string[] = [];
    for (const [sku, count] of usage) {
      const info = stockBySku.get(sku);
      if (info && count > info.stock) {
        shortages.push(`${info.label} (needed ${count}, only ${info.stock} left)`);
      }
    }
    return shortages;
  };

  // Server validation errors look like "For Bracelet 2: ..." — jump the
  // customer to the failing unit's tab automatically.
  const jumpToFailedUnit = (message?: string) => {
    const m = message?.match(/For Bracelet (\d+)/i);
    if (m) setActiveUnitIndex(Math.max(0, parseInt(m[1], 10) - 1));
  };

  const addToCart = async () => {
    if (!user) {
      toast({
        title: "Login Required",
        description: "Please login to add items to your cart",
        variant: "destructive",
      });
      navigate("/login");
      return;
    }

    if (!product || !product.isInStock || product.stock < inCartQty + quantity) {
      toast({
        title: "Out of Stock",
        description: inCartQty > 0 && product
          ? `Only ${Math.max(0, product.stock - inCartQty)} more ${product.stock - inCartQty === 1 ? "piece is" : "pieces are"} available — ${inCartQty} already in your cart.`
          : "This product is currently out of stock",
      });
      return;
    }

    if (product.isCustomizable && customizationMode === 'customized') {
      const shortages = findCustomizationStockShortages();
      if (shortages.length > 0) {
        toast({
          title: "Not Enough Customization Stock",
          description: `${shortages.join("; ")}. Please adjust your selections.`,
          variant: "destructive",
        });
        return;
      }
    }

    // NOTE: per-unit validation runs server-side inside POST /cart —
    // pre-validating here doubled API round-trips and made add-to-cart slow.
    // Server errors name the failing unit ("For Bracelet N: ...").

    setAddingToCart(true);
    try {
      const activeUnits = unitConfigurations.slice(0, quantity);
      const cartItem = {
        productId: product._id,
        quantity: quantity,
        customization:
          product.isCustomizable && customizationMode === 'customized'
            ? {
                selections: activeUnits[0]?.selections || {},
                unitConfigurations: activeUnits,
                previewImageUrl:
                  customizationConfig?.previewLayers[0]?.imageUrl || getProductImage(product, 0),
                priceModifier: customizationPrice?.priceModifier || 0,
                breakdown: customizationPrice?.breakdown || [],
              }
            : undefined,
      };

      const response = await apiRequest("POST", "/api/v1/cart", cartItem);

      if (response.ok) {
        setShowCartConfirmation(true);
      } else {
        const errorData = await response.json();
        jumpToFailedUnit(errorData.message);
        toast({
          title: "Error",
          description: errorData.message || "Failed to add product to cart",
          variant: "destructive",
        });
      }
    } catch (err: any) {
      console.error("Add to cart error:", err);
      const msg = String(err?.message || "").replace(/^\d+:\s*/, "");
      jumpToFailedUnit(msg);
      const isStockIssue = /stock|available in stock/i.test(msg);
      toast({
        title: isStockIssue ? "Stock Limit Reached" : "Error",
        description: msg || "Failed to add product to cart",
        variant: isStockIssue ? undefined : "destructive",
      });
    } finally {
      setAddingToCart(false);
    }
  };

  const buyNow = async () => {
    if (!user) {
      toast({
        title: "Login Required",
        description: "Please login to purchase this product",
        variant: "destructive",
      });
      navigate("/login");
      return;
    }

    if (!product || !product.isInStock || product.stock < inCartQty + quantity) {
      toast({
        title: "Out of Stock",
        description: inCartQty > 0 && product
          ? `Only ${Math.max(0, product.stock - inCartQty)} more ${product.stock - inCartQty === 1 ? "piece is" : "pieces are"} available — ${inCartQty} already in your cart.`
          : "This product is currently out of stock",
      });
      return;
    }

    if (product.isCustomizable && customizationMode === 'customized') {
      const shortages = findCustomizationStockShortages();
      if (shortages.length > 0) {
        toast({
          title: "Not Enough Customization Stock",
          description: `${shortages.join("; ")}. Please adjust your selections.`,
          variant: "destructive",
        });
        return;
      }
    }

    // NOTE: per-unit validation runs server-side inside POST /cart —
    // pre-validating here doubled API round-trips and made add-to-cart slow.
    // Server errors name the failing unit ("For Bracelet N: ...").

    setAddingToCart(true);
    try {
      const activeUnits = unitConfigurations.slice(0, quantity);
      const cartItem = {
        productId: product._id,
        quantity: quantity,
        customization:
          product.isCustomizable && customizationMode === 'customized'
            ? {
                selections: activeUnits[0]?.selections || {},
                unitConfigurations: activeUnits,
                previewImageUrl:
                  customizationConfig?.previewLayers[0]?.imageUrl || getProductImage(product, 0),
                priceModifier: customizationPrice?.priceModifier || 0,
                breakdown: customizationPrice?.breakdown || [],
              }
            : undefined,
      };

      const response = await apiRequest("POST", "/api/v1/cart", cartItem);

      if (response.ok) {
        toast({
          title: "Proceeding to Checkout",
          description: `"${product.name}" ready for purchase.`,
        });
        navigate("/checkout");
      } else {
        const errorData = await response.json();
        jumpToFailedUnit(errorData.message);
        toast({
          title: "Error",
          description: errorData.message || "Failed to proceed to checkout",
          variant: "destructive",
        });
      }
    } catch (err: any) {
      console.error("Buy Now error:", err);
      const msg = String(err?.message || "").replace(/^\d+:\s*/, "");
      jumpToFailedUnit(msg);
      const isStockIssue = /stock|available in stock/i.test(msg);
      toast({
        title: isStockIssue ? "Stock Limit Reached" : "Error",
        description: msg || "Failed to proceed to checkout",
        variant: isStockIssue ? undefined : "destructive",
      });
    } finally {
      setAddingToCart(false);
    }
  };

  const addToWishlist = async () => {
    if (!user) {
      toast({
        title: "Login Required",
        description: "Please login to save items to your wishlist",
        variant: "destructive",
      });
      navigate("/login");
      return;
    }
    try {
      const response = await apiRequest("POST", "/api/v1/users/wishlist", {
        productId: product!._id,
      });
      if (response.ok) {
        setIsInWishlist(true);
        setWishlistIds((prev) => new Set(prev).add(product!._id));
        toast({
          title: "Saved to Wishlist",
          description: `"${product?.name}" saved to your personal collection.`,
        });
      }
    } catch {
      toast({ title: "Error", description: "Failed to add to wishlist", variant: "destructive" });
    }
  };

  const removeFromWishlist = async () => {
    if (!user) {
      toast({
        title: "Login Required",
        description: "Please login to manage your wishlist",
        variant: "destructive",
      });
      navigate("/login");
      return;
    }
    try {
      const response = await apiRequest("POST", "/api/v1/users/wishlist/remove", {
        productId: product!._id,
      });
      if (response.ok) {
        setIsInWishlist(false);
        setWishlistIds((prev) => {
          const newSet = new Set(prev);
          newSet.delete(product!._id);
          return newSet;
        });
        toast({
          title: "Removed from Wishlist",
          description: `"${product?.name}" removed from your saved pieces.`,
        });
      }
    } catch {
      toast({ title: "Error", description: "Failed to remove from wishlist", variant: "destructive" });
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <SEO
          title="Loading Product — Renu's Collections"
          description="Loading handcrafted jewellery piece details..."
          image="/logo.png"
          type="product"
          keywords="jewelry, boutique, renu's collections"
          canonicalUrl={`https://renucollections.com/product/${productId}`}
        />
        <main className="flex-grow container mx-auto px-4 py-8 pt-24 flex flex-col items-center justify-center text-center">
          <div className="w-12 h-12 rounded-full border-2 border-primary/20 border-t-primary animate-spin mb-4" />
          <h1 className="text-2xl font-playfair font-bold text-foreground mb-2">Loading Piece...</h1>
          <p className="text-muted-foreground text-sm">Retrieving bespoke craftsmanship details.</p>
        </main>
        <Footer />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <SEO
          title="Piece Not Found — Renu's Collections"
          description="The requested jewellery piece could not be found."
          canonicalUrl={`https://renucollections.com/product/${productId}`}
        />
        <main className="flex-grow container mx-auto px-4 py-8 pt-24 flex flex-col items-center justify-center text-center">
          <div className="p-8 bg-card border border-border/70 rounded-2xl max-w-md w-full shadow-sm">
            <PackageX className="h-12 w-12 text-destructive mx-auto mb-3" />
            <h1 className="text-2xl font-playfair font-bold text-foreground mb-2">
              {error || "Piece Not Found"}
            </h1>
            <p className="text-muted-foreground text-sm mb-6">
              The jewellery piece you are looking for may have been archived or is temporarily unavailable.
            </p>
            <Button
              onClick={() => navigate("/products")}
              className="bg-primary hover:bg-primary/90 text-primary-foreground font-medium"
            >
              Browse Catalogue
            </Button>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  const currentMediaUrl = getProductImage(product, selectedImageIndex);
  const isSelectedImageBroken = !currentMediaUrl || !!imageHasError[selectedImageIndex];
  const placeholderUrl = getAssetUrl("/placeholders/placeholder.png");
  const mainImageSrc = isSelectedImageBroken ? placeholderUrl : getAssetUrl(currentMediaUrl);

  const hasDiscount =
    !customizationPrice &&
    product.salePrice != null &&
    product.salePrice > 0 &&
    product.salePrice !== product.price;

  const displayPrice = customizationPrice
    ? customizationPrice.totalPrice
    : hasDiscount
    ? Math.min(product.price, product.salePrice!)
    : product.price;

  const originalPrice = hasDiscount
    ? Math.max(product.price, product.salePrice!)
    : product.price;

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <SEO
        title={`${product.name} — Renu's Collections`}
        description={product.shortDescription || product.description}
        image={getProductImage(product, 0) || "/logo.png"}
        type="product"
        keywords={`${product.name}, jewelry, luxury jewelry, handcrafted jewelry, renu's collections`}
        canonicalUrl={`https://renucollections.com/product/${productId}`}
      />

      <main className="flex-grow container mx-auto px-4 py-8 pt-24">
        {/* Hierarchical Breadcrumbs */}
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-muted-foreground mb-6 overflow-x-auto py-1">
          <button
            onClick={() => navigate("/")}
            className="hover:text-primary transition-colors whitespace-nowrap"
          >
            Home
          </button>
          <ChevronRight className="h-3 w-3 text-muted-foreground/60 shrink-0" />
          <button
            onClick={() => navigate("/products")}
            className="hover:text-primary transition-colors whitespace-nowrap"
          >
            Collections
          </button>
          {getProductBreadcrumbs().map((crumb) => (
            <span key={crumb._id} className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <ChevronRight className="h-3 w-3 text-muted-foreground/60 shrink-0" />
              <button
                onClick={() => navigate(`/products?filter=${crumb.slug || crumb._id}`)}
                className="hover:text-primary transition-colors truncate max-w-[150px]"
              >
                {crumb.name}
              </button>
            </span>
          ))}
          <ChevronRight className="h-3 w-3 text-muted-foreground/60 shrink-0" />
          <span className="text-foreground font-semibold truncate max-w-[200px]">
            {product.name}
          </span>
        </nav>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-start">
          {/* Left: Product Image Gallery / Preview */}
          <div className="space-y-4">
            {showCustomization && customizationConfig ? (
              <div className="aspect-square bg-[#FAF4F1]/60 dark:bg-[#241C1A] rounded-2xl border border-border/70 shadow-sm overflow-hidden flex items-center justify-center relative">
                <CustomizationPreview
                  key={selectedImageIndex}
                  baseImage={getProductImage(product, selectedImageIndex)}
                  productName={product.name}
                  category={product.category}
                  layers={customizationConfig.previewLayers}
                  selections={customizationSelections}
                  className="w-full h-full"
                />
              </div>
            ) : (
              <div className="relative aspect-square bg-[#FAF4F1]/60 dark:bg-[#241C1A] rounded-2xl border border-border/70 shadow-sm overflow-hidden flex items-center justify-center group">
                {isSelectedImageBroken ? (
                  <BrandedImagePlaceholder
                    name={product.name}
                    category={product.category}
                    size="lg"
                    aspectRatio="aspect-square"
                    className="w-full h-full"
                  />
                ) : (
                  <img
                    src={mainImageSrc}
                    alt={product.name}
                    loading="eager"
                    onError={() => {
                      setImageHasError((prev) => ({ ...prev, [selectedImageIndex]: true }));
                    }}
                    className="w-full h-full object-contain p-4 transition-transform duration-500 ease-out group-hover:scale-105"
                  />
                )}

                {/* Badge Overlay */}
                {product.badge && (
                  <span className="absolute top-4 left-4 bg-primary text-primary-foreground text-[11px] font-semibold tracking-wider uppercase px-3 py-1 rounded-full shadow-sm z-10 pointer-events-none">
                    {product.badge}
                  </span>
                )}
              </div>
            )}

            {/* Selectable Thumbnails Gallery */}
            {product.media && product.media.length > 1 && (
              <div className="flex gap-3 overflow-x-auto pb-2 pt-1 scrollbar-thin">
                {product.media.map((med, idx) => {
                  const isThumbBroken = !med.url || !!imageHasError[idx];
                  const thumbSrc = isThumbBroken ? placeholderUrl : getAssetUrl(med.url);
                  const isSelected = idx === selectedImageIndex;

                  return (
                    <button
                      key={idx}
                      type="button"
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedImageIndex(idx)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedImageIndex(idx);
                        }
                      }}
                      aria-label={`View image ${idx + 1} of ${product.name}`}
                      className={`relative w-20 h-20 rounded-lg overflow-hidden border-2 transition-all flex-shrink-0 bg-[#FAF4F1]/60 dark:bg-[#241C1A] flex items-center justify-center ${
                        isSelected
                          ? "border-primary ring-2 ring-primary/30 scale-105"
                          : "border-border/70 hover:border-primary/50 opacity-80 hover:opacity-100"
                      }`}
                    >
                      {isThumbBroken ? (
                        <BrandedImagePlaceholder name={product.name} size="sm" className="w-full h-full" />
                      ) : (
                        <img
                          src={thumbSrc}
                          alt={`${product.name} thumbnail ${idx + 1}`}
                          onError={() => setImageHasError((prev) => ({ ...prev, [idx]: true }))}
                          className="w-full h-full object-contain p-1"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Product Details & Controls */}
          <div className="space-y-6">
            <div>
              {/* Category / Signature pill */}
              <div className="flex items-center gap-2 mb-2 flex-wrap">
                {product.isSignaturePiece && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold tracking-wider uppercase text-primary bg-primary/10 px-2.5 py-0.5 rounded-full">
                    <Sparkles className="h-3 w-3" />
                    Signature Piece
                  </span>
                )}
                <span className="text-xs text-muted-foreground uppercase tracking-widest font-medium">
                  Refined Collection
                </span>
              </div>

              {/* Heading */}
              <h1 className="text-3xl sm:text-4xl font-playfair font-bold text-foreground mb-3">
                {product.name}
              </h1>

              {/* Rating Summary */}
              {product.averageRating ? (
                <div className="flex items-center gap-2.5 mb-3">
                  <StarRating rating={product.averageRating} size={18} showValue />
                  <span className="text-xs text-muted-foreground">
                    ({product.reviewCount} {product.reviewCount === 1 ? "review" : "reviews"})
                  </span>
                </div>
              ) : null}

              {/* Price Display */}
              <div className="mt-2">
                {customizationPrice ? (
                  <div>
                    <div className="flex items-baseline gap-2">
                      <span className="text-3xl sm:text-4xl font-bold font-serif text-primary">
                        ₹{customizationPrice.totalPrice.toLocaleString("en-IN")}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      Base Piece: ₹{customizationPrice.basePrice.toLocaleString("en-IN")} + Customization: ₹
                      {customizationPrice.priceModifier.toLocaleString("en-IN")}
                    </p>
                  </div>
                ) : hasDiscount ? (
                  <div className="flex items-baseline gap-3">
                    <span className="text-3xl sm:text-4xl font-bold font-serif text-primary">
                      ₹{displayPrice.toLocaleString("en-IN")}
                    </span>
                    <span className="text-lg text-muted-foreground line-through">
                      ₹{originalPrice.toLocaleString("en-IN")}
                    </span>
                    <span className="text-xs font-semibold uppercase tracking-wider text-primary bg-primary/10 px-2 py-0.5 rounded">
                      Special Value
                    </span>
                  </div>
                ) : (
                  <span className="text-3xl sm:text-4xl font-bold font-serif text-primary">
                    ₹{displayPrice.toLocaleString("en-IN")}
                  </span>
                )}
              </div>
            </div>

            {/* Description & Additional Info */}
            <div className="text-muted-foreground space-y-4 text-sm sm:text-base leading-relaxed">
              <div className="whitespace-pre-line break-words">
                {product.description}
              </div>
              {product.shortDescription && (
                <p className="text-xs sm:text-sm text-muted-foreground/80 italic whitespace-pre-line break-words">
                  {product.shortDescription}
                </p>
              )}
              {Boolean(product.additionalInfo?.trim()) && (
                <div className="whitespace-pre-line break-words pt-1">
                  {product.additionalInfo?.trim()}
                </div>
              )}
            </div>

            {/* Customization Section */}
            {/* Customization Mode Toggle */}
            {hasCustomizationAvailable && (
              <div className="flex gap-2 mb-4">
                <button
                  className={`px-4 py-2 rounded ${customizationMode === 'standard' ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}
                  onClick={() => {
                    setCustomizationMode('standard');
                    setCustomizationPrice(null);
                  }}
                >
                  Buy as Shown
                </button>
                <button
                  className={`px-4 py-2 rounded ${customizationMode === 'customized' ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}
                  onClick={() => setCustomizationMode('customized')}
                >
                  Personalize This Piece
                </button>
              </div>
            )}

            {showCustomization && customizationConfig && (
              <Card className="border border-border/70 bg-card shadow-sm rounded-xl overflow-hidden">
                <CardContent className="p-5 sm:p-6 space-y-4">
                  <div className="border-b border-border/50 pb-3">
                    <h2 className="text-lg font-playfair font-semibold text-foreground">
                      Bespoke Personalization
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      {quantity > 1
                        ? `Customize each of your ${quantity} bracelets individually with distinct charm selections.`
                        : "Customize options to craft your signature jewellery piece."}
                    </p>
                  </div>

                  {/* Multi-quantity Unit Tabs */}
                  {quantity > 1 && (
                    <div className="space-y-3 pt-1">
                      <div className="flex items-center justify-between text-xs text-muted-foreground pb-1">
                        <span>Configuring <strong>{quantity} Bracelets</strong></span>
                        <span className="text-[11px]">Select each tab to customize independently</span>
                      </div>
                      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-thin">
                        {unitConfigurations.slice(0, quantity).map((unit, idx) => {
                          const hasSelections = Object.keys(unit.selections || {}).length > 0;
                          const isActive = activeUnitIndex === idx;
                          return (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setActiveUnitIndex(idx)}
                              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all shrink-0 flex items-center gap-1.5 border ${
                                isActive
                                  ? "bg-primary text-primary-foreground border-primary shadow-sm"
                                  : "bg-muted/50 text-foreground border-border hover:bg-muted"
                              }`}
                            >
                              <span>Bracelet {idx + 1}</span>
                              {hasSelections && (
                                <Check className={`w-3.5 h-3.5 ${isActive ? "text-primary-foreground" : "text-emerald-500"}`} />
                              )}
                              {unit.priceModifier ? (
                                <span className="text-[10px] ml-0.5 opacity-90">
                                  (+₹{unit.priceModifier})
                                </span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>

                      {/* Explicit Copy Action for Units > 0 */}
                      {activeUnitIndex > 0 && (
                        <div className="flex items-center justify-between bg-muted/40 border border-border/60 px-3 py-2 rounded-lg text-xs">
                          <span className="text-muted-foreground">
                            Configuring <strong>Bracelet {activeUnitIndex + 1}</strong>
                          </span>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs gap-1.5 border-dashed hover:border-primary"
                            onClick={() => handleCopyFromFirstUnit(activeUnitIndex)}
                          >
                            <Copy className="h-3 w-3" />
                            Copy from Bracelet 1
                          </Button>
                        </div>
                      )}
                    </div>
                  )}

                  <CustomizationControls
                    fields={customizationConfig.fields}
                    selections={customizationSelections}
                    onChange={handleCustomizationChange}
                    disabled={!product.isInStock}
                    allUnitSelections={unitConfigurations.map(u => u.selections || {})}
                    currentUnitIndex={activeUnitIndex}
                  />

                  {/* Instagram Custom Inquiry Note */}
                  <div className="pt-3 border-t border-border/50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-xs text-muted-foreground">
                    <div className="flex items-center gap-1.5">
                      <Instagram className="w-3.5 h-3.5 text-primary shrink-0" />
                      <span>Need bespoke raw materials or special charm combinations?</span>
                    </div>
                    <a
                      href="https://www.instagram.com/renus_collections05/"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline font-medium inline-flex items-center gap-1"
                    >
                      <span>DM us @renus_collections05</span>
                      <span className="text-[10px]">↗</span>
                    </a>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Out of Stock Notice */}
            {!product.isInStock && (
              <div className="bg-[#FFF8F6] dark:bg-card border border-[#B66F72]/40 text-[#3E2F2A] dark:text-foreground text-sm font-medium px-4 py-3 rounded-lg flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-[#B66F72]" />
                <span>This exclusive piece is currently out of stock.</span>
              </div>
            )}

            {/* Shopping Controls */}
            <div className="space-y-3 pt-2">
              {/* Row 1: Quantity selector & Wishlist button */}
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-1.5 border border-border rounded-lg p-1 bg-background">
                  <span className="text-xs text-muted-foreground px-2 font-medium">Qty</span>
                  <Button
                    onClick={() => handleQuantityChange(quantity - 1)}
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-foreground hover:bg-muted"
                    disabled={!product.isInStock || quantity <= 1}
                    aria-label="Decrease quantity"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </Button>
                  <span className="w-8 text-center text-sm font-semibold">{quantity}</span>
                  <Button
                    onClick={() => handleQuantityChange(quantity + 1)}
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-foreground hover:bg-muted"
                    disabled={!product.isInStock}
                    aria-label="Increase quantity"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </Button>
                </div>

                {/* Wishlist Button */}
                <Button
                  variant="outline"
                  onClick={isInWishlist ? removeFromWishlist : addToWishlist}
                  className="gap-2 border-border/80 hover:border-primary text-xs sm:text-sm h-10 px-4 rounded-lg"
                >
                  <Heart
                    className={`h-4 w-4 transition-colors ${
                      isInWishlist ? "fill-primary text-primary" : "text-muted-foreground"
                    }`}
                  />
                  <span>{isInWishlist ? "In Wishlist" : "Save Piece"}</span>
                </Button>
              </div>

              {/* Low-stock / in-cart urgency hint */}
              {product.isInStock && purchasableRemaining > 0 && purchasableRemaining <= 5 && (
                <p className="text-xs font-medium text-amber-700 dark:text-amber-400 -mt-1">
                  Only {purchasableRemaining} {purchasableRemaining === 1 ? "piece" : "pieces"} left{inCartQty > 0 ? ` (${inCartQty} in your cart)` : ""} — order soon.
                </p>
              )}
              {product.isInStock && purchasableRemaining === 0 && inCartQty > 0 && (
                <p className="text-xs font-medium text-amber-700 dark:text-amber-400 -mt-1">
                  All available pieces are already in your cart.
                </p>
              )}

              {/* Row 2: Add to Cart & Buy Now Actions (Responsive Grid) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <Button
                  onClick={addToCart}
                  disabled={!product.isInStock || addingToCart}
                  className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-medium h-11 rounded-lg gap-2 text-sm shadow-sm transition-all"
                >
                  <ShoppingBag className="h-4 w-4" />
                  <span>{addingToCart ? "Adding to Bag..." : "Add to Shopping Bag"}</span>
                </Button>

                <Button
                  onClick={buyNow}
                  disabled={!product.isInStock || addingToCart}
                  variant="secondary"
                  className="w-full bg-secondary hover:bg-secondary/80 text-secondary-foreground font-medium h-11 rounded-lg gap-2 text-sm border border-border/60 transition-all"
                >
                  <CreditCard className="h-4 w-4" />
                  <span>{addingToCart ? "Processing..." : "Buy Now"}</span>
                </Button>
              </div>
            </div>

            {/* Specifications Card */}
            <div className="pt-4 border-t border-border/60">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-foreground mb-3">
                Piece Specifications
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs sm:text-sm">
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-card/60 border border-border/40">
                  <span className="text-muted-foreground">Availability</span>
                  <span className="font-medium text-foreground">
                    {product.isInStock
                      ? `${purchasableRemaining} available${inCartQty > 0 ? ` (${inCartQty} in cart)` : ''}`
                      : "Out of stock"}
                  </span>
                </div>

                {product.materials.length > 0 && (
                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-card/60 border border-border/40">
                    <span className="text-muted-foreground">Materials</span>
                    <span className="font-medium text-foreground">{product.materials.join(", ")}</span>
                  </div>
                )}

                {product.colors.length > 0 && (
                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-card/60 border border-border/40">
                    <span className="text-muted-foreground">Tones & Finishes</span>
                    <span className="font-medium text-foreground">{product.colors.join(", ")}</span>
                  </div>
                )}

                {product.isCustomizable && (
                  <div className="flex items-center justify-between p-2.5 rounded-lg bg-card/60 border border-border/40">
                    <span className="text-muted-foreground">Customization</span>
                    <span className="font-medium text-primary inline-flex items-center gap-1">
                      <Check className="h-3.5 w-3.5" /> Bespoke Supported
                    </span>
                  </div>
                )}

                {product.careInstructions && (
                  <div className="sm:col-span-2 flex items-start justify-between p-2.5 rounded-lg bg-card/60 border border-border/40 gap-2">
                    <span className="text-muted-foreground shrink-0">Care Advice</span>
                    <span className="font-medium text-foreground text-right">
                      {product.careInstructions}
                    </span>
                  </div>
                )}
              </div>

              {/* Boutique Assurance Note */}
              <div className="mt-4 p-3 rounded-xl bg-secondary/30 border border-border/40 flex items-center gap-2.5 text-xs text-muted-foreground">
                <ShieldCheck className="h-4 w-4 text-primary shrink-0" />
                <span>
                  Every piece is individually handcrafted and verified for supreme gemstone integrity.
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Customer Reviews Section */}
        <div className="mt-16 pt-10 border-t border-border/60">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
            <div>
              <h2 className="text-2xl sm:text-3xl font-playfair font-bold text-foreground">
                Customer Reviews
              </h2>
              <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                Authentic thoughts and impressions from our patrons.
              </p>
            </div>
            {user && (
              <Button
                variant={showReviewForm ? "outline" : "default"}
                onClick={() => setShowReviewForm(!showReviewForm)}
                className="text-xs sm:text-sm rounded-lg"
              >
                {showReviewForm ? "Cancel Review" : "Write a Review"}
              </Button>
            )}
          </div>

          {showReviewForm && (
            <div className="mb-10 max-w-2xl">
              <ReviewForm
                productId={productId!}
                onSuccess={() => {
                  setShowReviewForm(false);
                  setReviewRefreshKey((prev) => prev + 1);
                  fetchProduct();
                }}
                onCancel={() => setShowReviewForm(false)}
              />
            </div>
          )}

          <ReviewList productId={productId!} refreshTrigger={reviewRefreshKey} />
        </div>
      </main>

      {/* Add to Cart Confirmation Dialog */}
      <Dialog open={showCartConfirmation} onOpenChange={setShowCartConfirmation}>
        <DialogContent className="sm:max-w-md bg-[#FBF7F3] dark:bg-card border-[#E6D8D0] dark:border-border">
          <DialogHeader className="text-center sm:text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[#B66F72]/10 dark:bg-primary/10">
              <Check className="h-6 w-6 text-[#B66F72] dark:text-primary" />
            </div>
            <DialogTitle className="font-playfair text-xl text-[#342824] dark:text-foreground">
              Added to Your Shopping Bag!
            </DialogTitle>
            <DialogDescription className="text-[#756861] dark:text-muted-foreground">
              Your selected piece has been added successfully.
            </DialogDescription>
          </DialogHeader>

          {product && (
            <div className="flex items-center gap-4 rounded-lg border border-[#E6D8D0] dark:border-border bg-white dark:bg-background p-3 my-2">
              <ProductImage
                src={getProductImage(product, 0)}
                alt={product.name}
                name={product.name}
                category={product.category}
                size="sm"
                className="h-16 w-16 rounded-md flex-shrink-0"
              />
              <div className="flex-1 min-w-0">
                <p className="font-playfair font-semibold text-sm text-[#342824] dark:text-foreground truncate">
                  {product.name}
                </p>
                <p className="text-xs text-[#756861] dark:text-muted-foreground mt-0.5">
                  Qty: {quantity}
                </p>
                <p className="text-sm font-semibold text-[#B66F72] dark:text-primary mt-0.5">
                  ₹{((product.effectivePrice + (customizationMode === 'customized' && customizationPrice ? customizationPrice.priceModifier : 0)) * quantity).toLocaleString('en-IN')}
                </p>
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3 mt-2">
            <Button
              variant="outline"
              className="flex-1 border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground hover:bg-[#F1E6DF] dark:hover:bg-muted"
              onClick={() => setShowCartConfirmation(false)}
            >
              Continue Shopping
            </Button>
            <Button
              className="flex-1 bg-[#B66F72] hover:bg-[#95565A] text-white dark:bg-primary dark:hover:bg-primary/90 dark:text-primary-foreground"
              onClick={() => {
                setShowCartConfirmation(false);
                navigate('/cart');
              }}
            >
              <ShoppingBag className="mr-2 h-4 w-4" />
              View Cart
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
}