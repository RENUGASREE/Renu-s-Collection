import { useState, useEffect, lazy, Suspense } from "react";
import { BrowserRouter as Router, Route, Routes, useLocation, useNavigate, Navigate } from "react-router-dom";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { LoadingScreen } from "./components/loading-screen";
import Home from "./pages/home";
import NotFound from "./pages/not-found";
import About from "./pages/about";
import Products from "./pages/products";
import Contact from "./pages/contact";
import { FloatingParticles, PageTransition } from "@/components/visual-effects";
import { ThemeProvider } from "@/contexts/ThemeContext";
import Navbar from "./components/navbar";
import { MobileBottomNav } from "./components/mobile-bottom-nav";
import ProtectedRoute from "./components/ProtectedRoute";
import { HelmetProvider } from 'react-helmet-async';

// Code-split heavy routes — keeps the initial bundle small; each page loads
// its own chunk only when navigated to.
const ProductDetail = lazy(() => import("./pages/product-detail"));
const Cart = lazy(() => import("./pages/cart"));
const Checkout = lazy(() => import("./pages/checkout"));
const Wishlist = lazy(() => import("./pages/wishlist"));
const OrderSuccess = lazy(() => import("./pages/order-success"));
const Orders = lazy(() => import("./pages/orders"));
const OrderDetails = lazy(() => import("./pages/order-details"));
const Login = lazy(() => import("./pages/login"));
const Register = lazy(() => import("./pages/register"));
const ForgotPassword = lazy(() => import("./pages/forgot-password"));
const ResetPassword = lazy(() => import("./pages/reset-password"));
const AccountPage = lazy(() => import("./pages/account"));
const Admin = lazy(() => import("./pages/admin"));
const AdminProducts = lazy(() => import("./pages/admin-products"));
const AdminProductForm = lazy(() => import("./pages/admin-product-form"));
const AdminCategories = lazy(() => import("./pages/admin-categories"));
const AdminInventory = lazy(() => import("./pages/admin-inventory"));
const AdminCustomization = lazy(() => import("./pages/admin-customization"));
const AdminOrders = lazy(() => import("./pages/admin-orders"));
const AdminReviews = lazy(() => import("./pages/admin-reviews"));
const StudioGallery = lazy(() => import("./pages/studio"));
const StudioDesignCustomize = lazy(() => import("./pages/studio-design"));
const AdminStudio = lazy(() => import("./pages/admin-studio"));
const AdminStudioMaterials = lazy(() => import("./pages/admin-studio-materials"));
const AdminStudioConfig = lazy(() => import("./pages/admin-studio-config"));
const AdminStudioInventory = lazy(() => import("./pages/admin-studio-inventory"));
const AdminStudioConstruction = lazy(() => import("./pages/admin-studio-construction"));
const AdminStudioDesigns = lazy(() => import("./pages/admin-studio-designs"));
const AdminStudioCategories = lazy(() => import("./pages/admin-studio-categories"));
const AdminStudioLimits = lazy(() => import("./pages/admin-studio-limits"));
const AdminStudioPricing = lazy(() => import("./pages/admin-studio-pricing"));
const AdminStudioCompatibility = lazy(() => import("./pages/admin-studio-compatibility"));
const AdminStudioMedia = lazy(() => import("./pages/admin-studio-media"));
const AdminStudioOrders = lazy(() => import("./pages/admin-studio-orders"));

// Scrolls to the top on every pathname change — React Router does not reset
// scroll position, so without this a page can open mid-way or at the bottom.
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

const RouteFallback = () => (
  <div className="min-h-[60vh] flex items-center justify-center">
    <div className="w-8 h-8 rounded-full border-2 border-[#B66F72]/30 border-t-[#B66F72] animate-spin" />
  </div>
);

// Component to check for malicious URLs and normalize legacy malformed URLs
function UrlSanitizer() {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const rawPath = location.pathname + location.search;

    // Gracefully handle malformed admin/customization URLs (e.g. /admin/customization/?/&/~and~/...)
    if (location.pathname.startsWith('/admin/customization') && (rawPath.includes('~and~') || rawPath.includes('?/') || location.pathname.endsWith('/'))) {
      navigate('/admin/customization', { replace: true });
      return;
    }

    const suspiciousPatterns = [
      /~and~/i,
      /\/\.\.\/|\/\.\.\\/,
      /<script|javascript:|onerror=/i,
      /union.*select|select.*from|insert.*into|delete.*from|drop.*table/i,
      /eval\(|exec\(|system\(/i,
      /\.\./,
      /%2e%2e/i,
    ];

    for (const pattern of suspiciousPatterns) {
      if (pattern.test(rawPath)) {
        console.warn('Blocked malicious URL:', rawPath);
        navigate('/', { replace: true });
        return;
      }
    }
  }, [location, navigate]);

  return null;
}

function App() {
  const [loading, setLoading] = useState(() => {
    if (typeof window !== "undefined") {
      // If user has already entered during this session, do not intercept
      if (sessionStorage.getItem("renu_entered_world") === "true") {
        return false;
      }
      // If redirected from a reload or visiting any non-root path, bypass splash screen
      if (sessionStorage.getItem("spa_fallback_redirect")) {
        return false;
      }
      if (window.location.pathname !== "/" && window.location.pathname !== "") {
        return false;
      }
    }
    return true;
  });

  const handleFinishLoading = () => {
    if (typeof window !== "undefined") {
      sessionStorage.setItem("renu_entered_world", "true");
    }
    setLoading(false);
  };

  return (
    <QueryClientProvider client={queryClient}>
      <HelmetProvider>
        <ThemeProvider>
        <TooltipProvider>
          <Toaster />
          <Router>
            <UrlSanitizer />
            <ScrollToTop />
            {loading && <LoadingScreen onFinishLoading={handleFinishLoading} />}
            {!loading && <Navbar />}
            {!loading && <MobileBottomNav />}
            <FloatingParticles />
            <PageTransition>
              <div className="pb-16 md:pb-0">
                <Suspense fallback={<RouteFallback />}>
                <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/about" element={<About />} />
                <Route path="/contact" element={<Contact />} />
                <Route path="/products" element={<Products />} />
                <Route path="/product/:productId" element={<ProductDetail />} />
                <Route path="/studio" element={<StudioGallery />} />
                <Route path="/studio/:designId" element={<StudioDesignCustomize />} />
                <Route
                  path="/cart"
                  element={
                    <ProtectedRoute>
                      <Cart />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/checkout"
                  element={
                    <ProtectedRoute>
                      <Checkout />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/wishlist"
                  element={
                    <ProtectedRoute>
                      <Wishlist />
                    </ProtectedRoute>
                  }
                />
                <Route path="/order-success" element={<OrderSuccess />} />
                <Route path="/login" element={<Login />} />
                <Route path="/register" element={<Register />} />
                <Route path="/forgot-password" element={<ForgotPassword />} />
                <Route path="/reset-password" element={<ResetPassword />} />
                <Route
                  path="/account"
                  element={
                    <ProtectedRoute>
                      <AccountPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/orders"
                  element={
                    <ProtectedRoute>
                      <Orders />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/orders/:orderId"
                  element={
                    <ProtectedRoute>
                      <OrderDetails />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin"
                  element={
                    <ProtectedRoute adminOnly>
                      <Admin />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/"
                  element={
                    <ProtectedRoute adminOnly>
                      <Admin />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/products"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminProducts />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/products/"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminProducts />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/products/new"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminProductForm />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/products/:productId/edit"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminProductForm />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/categories"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminCategories />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/categories/"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminCategories />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/inventory"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminInventory />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/inventory/"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminInventory />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/customization"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminCustomization />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/customization/"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminCustomization />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/orders"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminOrders />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/orders/"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminOrders />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/studio"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminStudio />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/studio/"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminStudio />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/studio/config"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminStudioConfig />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/studio/materials"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminStudioMaterials />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/studio/materials/"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminStudioMaterials />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/studio/inventory"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminStudioInventory />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/studio/inventory/"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminStudioInventory />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/studio/construction"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminStudioConstruction />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/studio/construction/"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminStudioConstruction />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/studio/designs"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminStudioDesigns />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/studio/designs/"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminStudioDesigns />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/studio/categories"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminStudioCategories />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/studio/categories/"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminStudioCategories />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/studio/limits"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminStudioLimits />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/studio/pricing"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminStudioPricing />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/studio/pricing/"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminStudioPricing />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/studio/compatibility"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminStudioCompatibility />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/studio/compatibility/"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminStudioCompatibility />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/studio/media"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminStudioMedia />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/studio/media/"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminStudioMedia />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/studio/orders"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminStudioOrders />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/studio/orders/"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminStudioOrders />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/reviews"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminReviews />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/reviews/"
                  element={
                    <ProtectedRoute adminOnly>
                      <AdminReviews />
                    </ProtectedRoute>
                  }
                />
                <Route path="*" element={<NotFound />} />
                </Routes>
                </Suspense>
              </div>
            </PageTransition>
          </Router>
        </TooltipProvider>
        </ThemeProvider>
      </HelmetProvider>
    </QueryClientProvider>
  );
}

export default App;
