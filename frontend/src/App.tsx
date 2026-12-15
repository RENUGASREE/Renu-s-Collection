import { useState, useEffect } from "react";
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
import ProductDetail from "./pages/product-detail";
import Cart from "./pages/cart";
import Checkout from "./pages/checkout";
import Wishlist from "./pages/wishlist";
import OrderSuccess from "./pages/order-success";
import Orders from "./pages/orders";
import OrderDetails from "./pages/order-details";
import Login from "./pages/login";
import Register from "./pages/register";
import ForgotPassword from "./pages/forgot-password";
import ResetPassword from "./pages/reset-password";
import AccountPage from "./pages/account";
import Contact from "./pages/contact";
import Admin from "./pages/admin";
import AdminProducts from "./pages/admin-products";
import AdminProductForm from "./pages/admin-product-form";
import AdminCategories from "./pages/admin-categories";
import AdminInventory from "./pages/admin-inventory";
import AdminCustomization from "./pages/admin-customization";
import AdminOrders from "./pages/admin-orders";
import AdminReviews from "./pages/admin-reviews";
import StudioGallery from "./pages/studio";
import StudioDesignCustomize from "./pages/studio-design";
import AdminStudio from "./pages/admin-studio";
import AdminStudioMaterials from "./pages/admin-studio-materials";
import AdminStudioConfig from "./pages/admin-studio-config";
import AdminStudioInventory from "./pages/admin-studio-inventory";
import AdminStudioConstruction from "./pages/admin-studio-construction";
import AdminStudioDesigns from "./pages/admin-studio-designs";
import AdminStudioLimits from "./pages/admin-studio-limits";
import AdminStudioPricing from "./pages/admin-studio-pricing";
import AdminStudioCompatibility from "./pages/admin-studio-compatibility";
import AdminStudioMedia from "./pages/admin-studio-media";
import AdminStudioOrders from "./pages/admin-studio-orders";
import { FloatingParticles, PageTransition } from "@/components/visual-effects";
import { ThemeProvider } from "@/contexts/ThemeContext";
import Navbar from "./components/navbar";
import { MobileBottomNav } from "./components/mobile-bottom-nav";
import ProtectedRoute from "./components/ProtectedRoute";
import { HelmetProvider } from 'react-helmet-async';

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
            {loading && <LoadingScreen onFinishLoading={handleFinishLoading} />}
            {!loading && <Navbar />}
            {!loading && <MobileBottomNav />}
            <FloatingParticles />
            <PageTransition>
              <div className="pb-16 md:pb-0">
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
