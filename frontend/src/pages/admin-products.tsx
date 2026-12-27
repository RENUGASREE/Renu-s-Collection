import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { apiRequest, formatApiErrorMessage } from "@/lib/queryClient";
import { saveAdminRouteScroll, useRestoreAdminScroll } from "@/lib/adminScroll";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import Footer from "@/components/footer";
import { SEO } from "@/components/SEO";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import AdminNav from "@/components/AdminNav";
import { 
  Package, 
  Search, 
  Plus, 
  Edit3, 
  Trash2, 
  Power, 
  CheckCircle2, 
  XCircle,
  ExternalLink,
  Layers
} from "lucide-react";

interface Product {
  _id: string;
  id?: string;
  name: string;
  sku: string;
  price: number;
  effectivePrice: number;
  salePrice: number | null;
  stock: number;
  isInStock: boolean;
  categoryId: string;
  subcategoryId: string | null;
  isActive: boolean;
  isSignaturePiece: boolean;
  badge: string | null;
}

interface Category {
  _id: string;
  name: string;
  slug: string;
}

export default function AdminProducts() {
  const { token } = useAuth();
  const { toast } = useToast();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"active" | "inactive" | "all">("active");

  useRestoreAdminScroll("/admin/products", !loading);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [productsRes, categoriesRes] = await Promise.all([
          apiRequest('GET', '/api/v1/products?isActive=all&limit=100'),
          apiRequest('GET', '/api/v1/categories')
        ]);
        const productsData = await productsRes.json();
        const categoriesData = await categoriesRes.json();
        setProducts(productsData.data || []);
        setCategories(categoriesData.data || []);
      } catch (error) {
        console.error('Failed to fetch products:', error);
        toast({
          title: "Failed to Load Products",
          description: formatApiErrorMessage(error),
          variant: "destructive",
        });
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  const activeCount = products.filter((p) => p.isActive).length;
  const inactiveCount = products.filter((p) => !p.isActive).length;
  const totalCount = products.length;

  const filteredProducts = products.filter(p => {
    const matchesSearch = p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          p.sku.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = filterCategory === "all" || p.categoryId === filterCategory;
    const matchesStatus =
      statusFilter === "all" ? true : statusFilter === "active" ? p.isActive : !p.isActive;
    return matchesSearch && matchesCategory && matchesStatus;
  });

  const getCategoryName = (categoryId: string) => {
    const cat = categories.find(c => c._id === categoryId);
    return cat?.name || 'Uncategorized';
  };

  const toggleActive = async (productId: string, currentStatus: boolean) => {
    try {
      const response = await apiRequest('PATCH', `/api/v1/products/${productId}`, {
        isActive: !currentStatus
      });
      if (response.ok) {
        setProducts(products.map(p =>
          p._id === productId ? { ...p, isActive: !currentStatus } : p
        ));
        toast({
          title: !currentStatus ? "Product Published" : "Product Moved to Drafts",
          description: !currentStatus
            ? "Product is now active and visible in the store."
            : "Product is now saved as a draft and hidden from the store.",
        });
      } else {
        const errorData = await response.json();
        const msg = errorData.message || errorData.error || 'Failed to update product';
        toast({
          title: "Failed to Update Product",
          description: formatApiErrorMessage(msg),
          variant: "destructive",
        });
      }
    } catch (error) {
      console.error('Failed to update product status:', error);
      toast({
        title: "Failed to Update Product",
        description: formatApiErrorMessage(error),
        variant: "destructive",
      });
    }
  };

  const deleteProduct = async (productId: string) => {
    if (!confirm('Are you sure you want to delete this jewelry piece? This action is permanent.')) return;
    try {
      const response = await apiRequest('DELETE', `/api/v1/products/${productId}`);
      if (response.ok) {
        setProducts(products.filter(p => p._id !== productId));
        toast({
          title: "Product Deleted",
          description: "Jewelry piece was removed from the catalog.",
        });
      }
    } catch (error) {
      console.error('Failed to delete product:', error);
      toast({
        title: "Failed to Delete Product",
        description: formatApiErrorMessage(error),
        variant: "destructive",
      });
    }
  };

  if (!token) {
    return <div className="text-center py-20">Please login to access admin panel</div>;
  }

  return (
    <div className="min-h-screen bg-[#FBF7F3] dark:bg-background text-[#342824] dark:text-foreground">
      <SEO title="Product Catalog - Renu's Collections Admin" noindex />
      <main className="container mx-auto px-4 sm:px-6 lg:px-8 py-10 pt-28 max-w-7xl">
        <AdminNav className="mb-6" />

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-3 border-b border-[#E6D8D0] dark:border-border/60 pb-6 mb-8">
          <div>
            <span className="text-xs uppercase font-semibold text-[#B99A72] tracking-wider">Catalog & Inventory</span>
            <h1 className="font-playfair text-3xl sm:text-4xl font-semibold tracking-tight text-[#342824] dark:text-foreground mt-0.5">
              Product Management
            </h1>
            <p className="text-xs sm:text-sm text-[#756861] dark:text-muted-foreground mt-1">
              Manage jewelry pricing, stock availability, and catalog visibility.
            </p>
          </div>

          <Button 
            asChild 
            className="bg-[#B66F72] hover:bg-[#95565A] text-white rounded-xl shadow-xs text-xs px-4"
          >
            <Link to="/admin/products/new" onClick={() => saveAdminRouteScroll("/admin/products")}>
              <Plus className="w-3.5 h-3.5 mr-1.5" />
              <span>Add New Product</span>
            </Link>
          </Button>
        </div>

        {/* Status Filter Tabs */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-1.5 p-1 bg-[#F1E8E0] dark:bg-muted/60 rounded-xl">
            <button
              type="button"
              onClick={() => setStatusFilter("active")}
              className={`px-3 py-1.5 rounded-lg text-xs transition-all ${
                statusFilter === "active"
                  ? "bg-white dark:bg-card text-[#342824] dark:text-foreground shadow-xs font-semibold"
                  : "text-[#756861] dark:text-muted-foreground hover:text-[#342824]"
              }`}
            >
              Active Products ({activeCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("inactive")}
              className={`px-3 py-1.5 rounded-lg text-xs transition-all ${
                statusFilter === "inactive"
                  ? "bg-white dark:bg-card text-[#342824] dark:text-foreground shadow-xs font-semibold"
                  : "text-[#756861] dark:text-muted-foreground hover:text-[#342824]"
              }`}
            >
              Drafts & Archived ({inactiveCount})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className={`px-3 py-1.5 rounded-lg text-xs transition-all ${
                statusFilter === "all"
                  ? "bg-white dark:bg-card text-[#342824] dark:text-foreground shadow-xs font-semibold"
                  : "text-[#756861] dark:text-muted-foreground hover:text-[#342824]"
              }`}
            >
              All Products ({totalCount})
            </button>
          </div>

          <span className="text-[11px] text-[#756861] dark:text-muted-foreground">
            Showing {filteredProducts.length} {statusFilter === "active" ? "active" : statusFilter === "inactive" ? "draft / archived" : ""} item{filteredProducts.length === 1 ? "" : "s"}
          </span>
        </div>

        {statusFilter === "inactive" && (
          <div className="p-3 mb-4 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <span className="font-semibold">Drafts & Archived View:</span>
            <span>These products are hidden from the public storefront and kept as drafts or archives. Click "Publish" when ready to show them in the store.</span>
          </div>
        )}

        {/* Search & Filters */}
        <div className="flex flex-col sm:flex-row gap-3 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#756861] dark:text-muted-foreground" />
            <Input
              placeholder="Search by product name or SKU..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 border-[#E6D8D0] dark:border-border bg-white dark:bg-card text-xs sm:text-sm rounded-xl focus-visible:ring-[#B66F72]"
            />
          </div>

          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="px-3.5 py-2 border border-[#E6D8D0] dark:border-border bg-white dark:bg-card rounded-xl text-xs sm:text-sm text-[#342824] dark:text-foreground focus:outline-none focus:ring-1 focus:ring-[#B66F72]"
          >
            <option value="all">All Categories</option>
            {categories.map((cat, idx) => (
              <option key={cat._id || `cat-${idx}`} value={cat._id}>{cat.name}</option>
            ))}
          </select>
        </div>

        {/* Products Grid */}
        {loading ? (
          <div className="py-20 text-center">
            <div className="h-8 w-8 rounded-full border-2 border-[#B66F72] border-t-transparent animate-spin mx-auto mb-3" />
            <p className="text-xs text-[#756861] dark:text-muted-foreground">Loading catalog...</p>
          </div>
        ) : filteredProducts.length === 0 ? (
          <Card className="border border-[#E6D8D0] dark:border-border bg-white dark:bg-card rounded-xl p-8 text-center max-w-md mx-auto">
            <Package className="w-12 h-12 text-[#B66F72] mx-auto mb-3 opacity-60" />
            <h3 className="font-playfair text-xl font-semibold mb-1">No Products Found</h3>
            <p className="text-xs text-[#756861] dark:text-muted-foreground mb-4">No jewelry pieces match your current filter query.</p>
            <Button onClick={() => { setSearchTerm(''); setFilterCategory('all'); }} variant="outline" size="sm" className="text-xs">
              Clear Filters
            </Button>
          </Card>
        ) : (
          <div className="space-y-3">
            {filteredProducts.map((product, idx) => (
              <Card 
                key={product._id || `product-${idx}`}
                className="border border-[#E6D8D0] dark:border-border bg-white dark:bg-card rounded-xl overflow-hidden shadow-xs hover:shadow-sm transition-all"
              >
                <div className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Link 
                        to={`/admin/products/${product._id || product.id}/edit`}
                        onClick={() => saveAdminRouteScroll("/admin/products")}
                        className="font-playfair font-semibold text-base sm:text-lg text-[#342824] dark:text-foreground hover:text-[#B66F72] transition-colors"
                        title="Edit product"
                      >
                        {product.name}
                      </Link>
                      <a 
                        href={`/product/${product._id || product.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center text-[#756861] hover:text-[#B66F72] p-1 rounded transition-colors"
                        title="View on storefront (opens in new tab)"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <span className="font-mono text-xs text-[#756861] dark:text-muted-foreground bg-muted/40 px-2 py-0.5 rounded border border-border/40">
                        {product.sku}
                      </span>
                      {product.badge && (
                        <span className="text-[10px] bg-[#B99A72]/15 text-[#95565A] dark:text-[#B99A72] font-semibold px-2 py-0.5 rounded-full">
                          {product.badge}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-4 mt-2 text-xs text-[#756861] dark:text-muted-foreground">
                      <div>
                        Price:{" "}
                        {(() => {
                          const hasDiscount =
                            product.salePrice != null &&
                            product.salePrice > 0 &&
                            product.salePrice !== product.price;
                          const displayPrice = hasDiscount
                            ? Math.min(product.price, product.salePrice)
                            : product.price;
                          const originalPrice = hasDiscount
                            ? Math.max(product.price, product.salePrice)
                            : null;

                          return hasDiscount ? (
                            <span>
                              <strong className="text-[#342824] dark:text-foreground">₹{displayPrice}</strong>{" "}
                              <span className="line-through text-muted-foreground text-[11px]">₹{originalPrice}</span>
                            </span>
                          ) : (
                            <strong className="text-[#342824] dark:text-foreground">₹{displayPrice}</strong>
                          );
                        })()}
                      </div>
                      <div>
                        Stock: <strong className={product.stock > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}>{product.stock}</strong>
                      </div>
                      <div>
                        Category: <strong className="text-[#342824] dark:text-foreground">{getCategoryName(product.categoryId)}</strong>
                      </div>
                      <div>
                        Status: <strong className={product.isActive ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}>{product.isActive ? "Active" : "Draft"}</strong>
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => toggleActive(product._id, product.isActive)}
                      className="border-[#E6D8D0] dark:border-border text-xs rounded-lg h-8"
                    >
                      {product.isActive ? 'Move to Draft' : 'Publish'}
                    </Button>
                    <Button 
                      asChild 
                      variant="outline" 
                      size="sm"
                      className="border-[#E6D8D0] dark:border-border text-xs rounded-lg h-8"
                    >
                      <Link
                        to={`/admin/products/${product._id}/edit`}
                        onClick={() => saveAdminRouteScroll("/admin/products")}
                      >
                        <Edit3 className="w-3.5 h-3.5 mr-1" />
                        <span>Edit</span>
                      </Link>
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => deleteProduct(product._id)}
                      className="text-xs rounded-lg h-8"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
