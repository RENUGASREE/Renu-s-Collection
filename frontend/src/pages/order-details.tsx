import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import Footer from '@/components/footer';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { apiRequest, API_BASE_URL, formatApiErrorMessage, getAssetUrl } from '@/lib/queryClient';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import ProductImage from '@/components/ProductImage';
import StudioDesignSummary from '@/components/StudioDesignSummary';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { SEO } from '@/components/SEO';
import OrderProgressTracker from '@/components/OrderProgressTracker';
import { getEstimatedDeliveryWindow } from '@/lib/deliveryEstimate';
import { RazorpayCheckout } from '@/components/RazorpayCheckout';
import { 
  Package, 
  Calendar, 
  Clock, 
  MapPin, 
  Phone, 
  Mail,
  ArrowLeft,
  CreditCard,
  Banknote,
  CheckCircle,
  XCircle,
  Truck,
  ShieldCheck,
  ShoppingBag,
  RotateCcw,
  Upload,
  X,
  Loader2
} from 'lucide-react';

interface OrderItem {
  productId?: string | null;
  itemType?: string;
  sku: string;
  name: string;
  imageUrl?: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
  studioDesign?: any;
  customization?: {
    selections?: Record<string, string | string[]>;
    unitConfigurations?: Array<{
      unitIndex: number;
      label: string;
      selections: Record<string, string | string[]>;
      priceModifier?: number;
      breakdown?: { field: string; option: string; modifier?: number }[];
    }>;
    previewImageUrl?: string;
    engraving?: string;
    breakdown?: { field: string; option: string; modifier?: number }[];
  };
}

interface OrderStatusHistory {
  status: string;
  note?: string;
  changedAt: string;
  changedBy?: string;
}

interface OrderReturnRequest {
  id: string;
  orderId: string;
  reason: string;
  imageUrls: string[];
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

interface Order {
  _id: string;
  orderNumber: string;
  status: 'pending' | 'processing' | 'shipped' | 'out_for_delivery' | 'delivered' | 'cancelled' | 'refund_processing' | 'refunded' | 'returned';
  paymentStatus: 'pending' | 'paid' | 'failed' | 'refunded';
  items: OrderItem[];
  subtotal: number;
  discount: number;
  tax: number;
  shipping: number;
  total: number;
  currency: string;
  shippingAddress: {
    fullName: string;
    line1: string;
    line2?: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
    phone: string;
  };
  billingAddress: {
    fullName: string;
    line1: string;
    line2?: string;
    city: string;
    state: string;
    postalCode: string;
    country: string;
    phone: string;
  };
  email: string;
  phone: string;
  notes?: string;
  paymentMethod: string;
  razorpayPaymentId?: string;
  trackingNumber?: string;
  statusHistory: OrderStatusHistory[];
  returnRequest?: OrderReturnRequest | null;
  createdAt: string;
  updatedAt: string;
}

export default function OrderDetails() {
  const { orderId } = useParams<{ orderId: string }>();
  const { user, token } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [returnDialogOpen, setReturnDialogOpen] = useState(false);
  const [returnReason, setReturnReason] = useState('');
  const [returnFiles, setReturnFiles] = useState<File[]>([]);
  const [returnSubmitting, setReturnSubmitting] = useState(false);
  const [returnNotice, setReturnNotice] = useState<string | null>(null);
  const [showPayOnlineDialog, setShowPayOnlineDialog] = useState(false);

  useEffect(() => {
    if (user && orderId) {
      fetchOrder();
    }
  }, [user, orderId]);

  const fetchOrder = async () => {
    try {
      setLoading(true);
      const response = await apiRequest('GET', `/api/v1/orders/${orderId}`);
      const data = await response.json();
      setOrder(data.data);
    } catch (error) {
      console.error('Error fetching order:', error);
      toast({
        title: 'Error',
        description: 'Failed to load order details',
        variant: 'destructive',
      });
      navigate('/orders');
    } finally {
      setLoading(false);
    }
  };

  const getOrderStatusBadge = (status: string) => {
    switch (status) {
      case 'delivered':
        return 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
      case 'out_for_delivery':
        return 'bg-sky-50 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300 border-sky-200 dark:border-sky-800';
      case 'shipped':
        return 'bg-purple-50 text-purple-800 dark:bg-purple-950/60 dark:text-purple-300 border-purple-200 dark:border-purple-800';
      case 'processing':
        return 'bg-[#F1E6DF] text-[#95565A] dark:bg-muted dark:text-foreground border-[#E6D8D0] dark:border-border';
      case 'cancelled':
        return 'bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800';
      case 'refund_processing':
        return 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800';
      case 'refunded':
      case 'returned':
        return 'bg-stone-100 text-stone-800 dark:bg-stone-900 dark:text-stone-300 border-stone-200 dark:border-stone-800';
      default:
        return 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    }
  };

  const getPaymentBadge = (status: string, method?: string) => {
    if (method === 'cod') {
      return 'bg-stone-100 text-[#756861] dark:bg-muted dark:text-muted-foreground border-stone-200 dark:border-border';
    }
    switch (status) {
      case 'paid':
        return 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800';
      case 'failed':
        return 'bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200 dark:border-rose-800';
      default:
        return 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200 dark:border-amber-800';
    }
  };

  const handleCancelOrder = async (orderIdToCancel: string, paymentStatus?: string) => {
    const confirmMsg =
      paymentStatus === 'paid'
        ? 'Are you sure you wish to cancel this order? Your refund will be processed within 24 hours.'
        : 'Are you sure you wish to cancel this order?';
    if (!confirm(confirmMsg)) return;

    try {
      const response = await apiRequest('POST', `/api/v1/orders/${orderIdToCancel}/cancel`);
      const data = await response.json();
      
      if (data.success) {
        toast({
          title: 'Order Cancelled',
          description:
            paymentStatus === 'paid'
              ? 'Your order has been cancelled. Your refund will be processed within 24 hours.'
              : 'Your order has been cancelled successfully.',
        });
        fetchOrder();
      } else {
        toast({
          title: 'Cannot Cancel',
          description: data.message || 'This order can no longer be cancelled.',
          variant: 'destructive',
        });
      }
    } catch (error) {
      console.error('Error cancelling order:', error);
      toast({
        title: 'Error',
        description: 'Failed to cancel order',
        variant: 'destructive',
      });
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FBF7F3] dark:bg-background flex flex-col">
        <main className="flex-grow container mx-auto px-4 py-16 pt-28 text-center max-w-lg">
          <div className="h-10 w-10 rounded-full border-2 border-[#B66F72] border-t-transparent animate-spin mx-auto mb-4" />
          <h1 className="font-playfair text-2xl text-[#342824] dark:text-foreground">Loading Order Details...</h1>
          <p className="text-sm text-[#756861] dark:text-muted-foreground mt-2">Retrieving your order invoice and status timeline.</p>
        </main>
        <Footer />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="min-h-screen bg-[#FBF7F3] dark:bg-background flex flex-col">
        <main className="flex-grow container mx-auto px-4 py-16 pt-28 text-center max-w-md">
          <div className="w-16 h-16 rounded-full bg-[#B66F72]/10 dark:bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <Package className="w-8 h-8 text-[#B66F72] dark:text-primary" />
          </div>
          <h1 className="font-playfair text-2xl font-semibold text-[#342824] dark:text-foreground mb-2">Order Not Found</h1>
          <p className="text-xs sm:text-sm text-[#756861] dark:text-muted-foreground mb-6">We could not locate this order in your account.</p>
          <Button asChild className="bg-[#B66F72] hover:bg-[#95565A] text-white rounded-xl">
            <Link to={user?.role === 'admin' ? '/admin/orders' : '/orders'}>
              {user?.role === 'admin' ? 'Return to Admin Orders' : 'Return to Orders'}
            </Link>
          </Button>
        </main>
        <Footer />
      </div>
    );
  }

  const formattedDate = new Date(order.createdAt).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });

  return (
    <div className="min-h-screen bg-[#FBF7F3] dark:bg-background text-[#342824] dark:text-foreground">
      <SEO 
        title={`Order #${order.orderNumber} - Renu's Collections`}
        description={`View detailed receipt, timeline and address info for order #${order.orderNumber}.`}
        keywords={`order ${order.orderNumber}, order details, renu's collections jewelry`}
        url={`https://renucollections.com/orders/${order._id}`}
      />
      <main className="container mx-auto px-4 sm:px-6 lg:px-8 py-10 pt-28 max-w-6xl">
        {/* Navigation Breadcrumb */}
        <div className="mb-6">
          <Link 
            to={user?.role === 'admin' ? '/admin/orders' : '/orders'} 
            className="inline-flex items-center text-xs font-medium text-[#756861] dark:text-muted-foreground hover:text-[#B66F72] dark:hover:text-primary transition-colors mb-3"
          >
            <ArrowLeft className="w-3.5 h-3.5 mr-1" /> {user?.role === 'admin' ? 'Back to Admin Orders' : 'Back to My Orders'}
          </Link>
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-3 border-b border-[#E6D8D0] dark:border-border/60 pb-4">
            <div>
              <span className="text-xs uppercase font-semibold text-[#B99A72] tracking-wider">Purchase Receipt</span>
              <h1 className="font-playfair text-2xl sm:text-3xl font-semibold text-[#342824] dark:text-foreground mt-0.5">
                Order #{order.orderNumber}
              </h1>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`text-xs font-semibold px-3 py-1 rounded-full border ${getOrderStatusBadge(order.status)}`}>
                {order.status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
              </span>
              <span className={`text-xs font-semibold px-3 py-1 rounded-full border ${getPaymentBadge(order.paymentStatus, order.paymentMethod)}`}>
                {order.paymentMethod === 'cod' ? 'Cash on Delivery' : 'Online'}: {order.paymentStatus.charAt(0).toUpperCase() + order.paymentStatus.slice(1)}
              </span>
            </div>
          </div>
        </div>

        {/* Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Main Column (8 cols) */}
          <div className="lg:col-span-8 space-y-6">
            
            {/* Items Card */}
            <Card className="border border-[#E6D8D0] dark:border-border bg-white dark:bg-card shadow-xs rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E6D8D0]/60 dark:border-border/60 bg-[#FBF7F3]/60 dark:bg-muted/20 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Package className="w-4 h-4 text-[#B66F72]" />
                  <h2 className="font-playfair text-base font-semibold text-[#342824] dark:text-foreground">
                    Purchased Jewelry ({order.items.length})
                  </h2>
                </div>
              </div>

              <CardContent className="p-5 space-y-4">
                {order.items.map((item, idx) => {
                  return (
                    <div 
                      key={`${order._id}-${idx}`}
                      className="flex items-start gap-4 py-3 border-b border-[#E6D8D0]/40 dark:border-border/40 last:border-b-0"
                    >
                      <ProductImage
                        src={item.imageUrl || item.studioDesign?.previewImageUrl}
                        alt={item.name}
                        name={item.name}
                        size="sm"
                        className="w-16 h-16 sm:w-20 sm:h-20 rounded-lg border border-[#E6D8D0]/80 dark:border-border shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        {item.itemType === 'custom_design' || !item.productId ? (
                          item.studioDesign?.baseDesignId ? (
                            <Link
                              to={`/studio/${item.studioDesign.baseDesignId}`}
                              className="font-playfair font-semibold text-sm sm:text-base text-[#342824] dark:text-foreground hover:text-[#B66F72] transition-colors line-clamp-1"
                            >
                              {item.name}
                            </Link>
                          ) : (
                            <p className="font-playfair font-semibold text-sm sm:text-base text-[#342824] dark:text-foreground line-clamp-1">
                              {item.name}
                            </p>
                          )
                        ) : (
                          <Link 
                            to={`/product/${item.productId}`}
                            className="font-playfair font-semibold text-sm sm:text-base text-[#342824] dark:text-foreground hover:text-[#B66F72] transition-colors line-clamp-1"
                          >
                            {item.name}
                          </Link>
                        )}
                        <p className="text-xs text-[#756861] dark:text-muted-foreground mt-0.5">
                          SKU: {item.sku} • Qty: {item.quantity} × ₹{item.unitPrice.toLocaleString('en-IN')}
                        </p>

                        {item.studioDesign && (
                          <StudioDesignSummary studioDesign={item.studioDesign} />
                        )}

                        {/* Customization Details */}
                        {item.customization && (
                          <div className="mt-2 p-2.5 rounded-lg bg-[#FBF7F3]/80 dark:bg-muted/40 border border-[#E6D8D0]/60 dark:border-border/40 text-xs space-y-1">
                            <span className="font-semibold text-[10px] text-[#B99A72] uppercase tracking-wider">Customization Spec</span>
                            {item.customization.unitConfigurations && item.customization.unitConfigurations.length > 0 ? (
                              <div className="space-y-2 pt-0.5">
                                {item.customization.unitConfigurations.map((unit, uIdx) => (
                                  <div key={uIdx} className="border-l-2 border-[#B99A72] pl-2 py-0.5">
                                    <div className="flex items-center justify-between font-semibold text-[11px] text-[#B99A72]">
                                      <span>{unit.label || `Bracelet ${uIdx + 1}`}</span>
                                      {unit.priceModifier ? (
                                        <span className="text-[#B66F72] font-normal">
                                          +₹{unit.priceModifier.toLocaleString('en-IN')}
                                        </span>
                                      ) : null}
                                    </div>
                                    <div className="text-xs text-[#756861] dark:text-muted-foreground">
                                      {unit.breakdown && unit.breakdown.length > 0 ? (
                                        unit.breakdown.map((b, bIdx) => (
                                          <span key={bIdx} className="inline-block mr-2 text-xs">
                                            {b.field}: <strong className="text-[#342824] dark:text-foreground font-medium">{b.option}</strong>{b.modifier ? ` (+₹${b.modifier})` : ''}
                                          </span>
                                        ))
                                      ) : unit.selections && Object.keys(unit.selections).length > 0 ? (
                                        Object.entries(unit.selections).map(([k, v]) => (
                                          <span key={k} className="inline-block mr-2 text-xs">
                                            <span className="capitalize">{k.replace(/_/g, ' ')}</span>: <strong className="text-[#342824] dark:text-foreground font-medium">{Array.isArray(v) ? v.join(', ') : String(v)}</strong>
                                          </span>
                                        ))
                                      ) : null}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ) : item.customization.breakdown && item.customization.breakdown.length > 0 ? (
                              <div className="space-y-0.5 pt-0.5">
                                {item.customization.breakdown.map((b, bIdx) => (
                                  <div key={bIdx} className="flex justify-between text-xs text-[#756861] dark:text-muted-foreground">
                                    <span>{b.field}: <strong className="text-[#342824] dark:text-foreground font-medium">{b.option}</strong></span>
                                    {b.modifier ? <span className="text-[#B66F72] font-medium">+₹{b.modifier}</span> : null}
                                  </div>
                                ))}
                              </div>
                            ) : item.customization.selections ? (
                              <div className="space-y-0.5 pt-0.5">
                                {Object.entries(item.customization.selections).map(([key, val]) => (
                                  <div key={key} className="text-xs text-[#756861] dark:text-muted-foreground">
                                    <span className="capitalize">{key.replace(/_/g, ' ')}:</span> <strong className="text-[#342824] dark:text-foreground font-medium">{Array.isArray(val) ? val.join(', ') : String(val)}</strong>
                                  </div>
                                ))}
                              </div>
                            ) : null}
                            {item.customization.engraving && (
                              <p className="text-xs text-[#B99A72] pt-1">
                                Engraving: "{item.customization.engraving}"
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                      <span className="font-semibold text-sm sm:text-base text-[#342824] dark:text-foreground shrink-0">
                        ₹{item.subtotal.toLocaleString('en-IN')}
                      </span>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            {/* Order Progress Tracker */}
            <Card className="border border-[#E6D8D0] dark:border-border bg-white dark:bg-card shadow-xs rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E6D8D0]/60 dark:border-border/60 bg-[#FBF7F3]/60 dark:bg-muted/20 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Truck className="w-4 h-4 text-[#B66F72]" />
                  <h2 className="font-playfair text-base font-semibold text-[#342824] dark:text-foreground">
                    Order Progress
                  </h2>
                </div>
                {/* Delivery estimate inline badge */}
                {(() => {
                  const estimate = getEstimatedDeliveryWindow(order.createdAt);
                  if (!estimate || order.status === 'delivered' || order.status === 'cancelled' || order.status === 'refund_processing' || order.status === 'refunded' || order.status === 'returned') return null;
                  return (
                    <span className="text-[11px] font-medium text-[#B99A72] dark:text-[#B99A72] bg-[#F1E6DF]/60 dark:bg-muted/40 px-2.5 py-1 rounded-full border border-[#E6D8D0]/80 dark:border-border hidden sm:inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      Est. {estimate.formattedShort}
                    </span>
                  );
                })()}
              </div>

              <CardContent className="p-5">
                <OrderProgressTracker
                  status={order.status}
                  statusHistory={order.statusHistory}
                  createdAt={order.createdAt}
                />

                {/* Delivery Estimate Card (visible for active orders) */}
                {(() => {
                  if (order.status === 'cancelled' || order.status === 'refund_processing' || order.status === 'refunded' || order.status === 'returned') return null;
                  if (order.status === 'delivered') {
                    const deliveredEntry = order.statusHistory.find(h => h.status === 'delivered');
                    if (deliveredEntry) {
                      return (
                        <div className="mt-4 p-3 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-900 flex items-center gap-2.5 text-xs">
                          <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <div>
                            <span className="font-medium text-emerald-800 dark:text-emerald-300">Delivered on </span>
                            <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                              {new Date(deliveredEntry.changedAt).toLocaleDateString('en-IN', {
                                timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric'
                              })}
                            </span>
                          </div>
                        </div>
                      );
                    }
                    return null;
                  }
                  const estimate = getEstimatedDeliveryWindow(order.createdAt);
                  if (!estimate) return null;
                  return (
                    <div className="mt-4 p-3 rounded-lg bg-[#F1E6DF]/50 dark:bg-muted/40 border border-[#E6D8D0]/80 dark:border-border flex items-center gap-2.5 text-xs">
                      <Calendar className="w-4 h-4 text-[#B99A72] shrink-0" />
                      <div>
                        <span className="font-medium text-[#342824] dark:text-foreground">Estimated Delivery: </span>
                        <span className="font-semibold text-[#B66F72] dark:text-primary">{estimate.formatted}</span>
                        <p className="text-[11px] text-[#756861]/70 dark:text-muted-foreground/70 mt-0.5">
                          5–7 business days (excludes weekends)
                        </p>
                      </div>
                    </div>
                  );
                })()}

                {/* Tracking Number */}
                {order.trackingNumber && (
                  <div className="mt-4 p-3 rounded-lg bg-[#F1E6DF]/50 dark:bg-muted/40 border border-[#E6D8D0]/80 dark:border-border flex items-center gap-2.5 text-xs">
                    <Truck className="w-4 h-4 text-[#B99A72] shrink-0" />
                    <div>
                      <span className="font-medium text-[#342824] dark:text-foreground">Courier Tracking Number:</span>{' '}
                      <span className="font-mono text-[#B66F72] dark:text-primary font-semibold">{order.trackingNumber}</span>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Status History Timeline */}

            {/* Addresses Card */}
            <Card className="border border-[#E6D8D0] dark:border-border bg-white dark:bg-card shadow-xs rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E6D8D0]/60 dark:border-border/60 bg-[#FBF7F3]/60 dark:bg-muted/20 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#B99A72]" />
                <h2 className="font-playfair text-base font-semibold text-[#342824] dark:text-foreground">
                  Fulfillment & Address Information
                </h2>
              </div>

              <CardContent className="p-5 grid grid-cols-1 md:grid-cols-2 gap-6 text-xs sm:text-sm">
                <div>
                  <h3 className="font-semibold text-xs text-[#756861] dark:text-muted-foreground uppercase tracking-wider mb-2">
                    Shipping Address (Tamil Nadu)
                  </h3>
                  <div className="space-y-0.5 text-[#342824] dark:text-foreground">
                    <p className="font-semibold">{order.shippingAddress.fullName}</p>
                    <p>{order.shippingAddress.line1}</p>
                    {order.shippingAddress.line2 && <p>{order.shippingAddress.line2}</p>}
                    <p>{order.shippingAddress.city}, {order.shippingAddress.state} - {order.shippingAddress.postalCode}</p>
                    <p>{order.shippingAddress.country}</p>
                    {order.shippingAddress.phone && (
                      <p className="pt-1 text-[#756861] dark:text-muted-foreground">Phone: {order.shippingAddress.phone}</p>
                    )}
                  </div>
                </div>

                <div>
                  <h3 className="font-semibold text-xs text-[#756861] dark:text-muted-foreground uppercase tracking-wider mb-2">
                    Contact & Billing Information
                  </h3>
                  <div className="space-y-0.5 text-[#342824] dark:text-foreground">
                    <p className="font-semibold">{order.billingAddress?.fullName || order.shippingAddress.fullName}</p>
                    <p>{order.email}</p>
                    <p>{order.phone || order.shippingAddress.phone}</p>
                    {order.paymentMethod && (
                      <p className="pt-1 text-[#756861] dark:text-muted-foreground capitalize">
                        Method: {order.paymentMethod === 'cod' ? 'Cash on Delivery' : 'Online Payment (Razorpay)'}
                      </p>
                    )}
                    {order.razorpayPaymentId && (
                      <p className="font-mono text-[11px] text-[#756861] dark:text-muted-foreground">
                        Ref: {order.razorpayPaymentId}
                      </p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Sidebar Column (4 cols - sticky) */}
          <div className="lg:col-span-4 lg:sticky lg:top-28 space-y-4">
            <Card className="border border-[#E6D8D0] dark:border-border bg-white dark:bg-card shadow-sm rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-[#E6D8D0]/60 dark:border-border/60 bg-[#FBF7F3]/60 dark:bg-muted/20">
                <h2 className="font-playfair text-base font-semibold text-[#342824] dark:text-foreground">
                  Persisted Payment Summary
                </h2>
              </div>

              <CardContent className="p-5 space-y-3.5 text-xs sm:text-sm">
                <div className="flex justify-between text-[#756861] dark:text-muted-foreground">
                  <span>Merchandise Subtotal</span>
                  <span className="font-medium text-[#342824] dark:text-foreground">₹{order.subtotal.toLocaleString('en-IN')}</span>
                </div>

                {order.discount > 0 && (
                  <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                    <span>Applied Discount</span>
                    <span className="font-medium">-₹{order.discount.toLocaleString('en-IN')}</span>
                  </div>
                )}

                <div className="flex justify-between text-[#756861] dark:text-muted-foreground">
                  <span>Shipping & Packaging</span>
                  <span className="font-medium text-[#342824] dark:text-foreground">
                    {order.shipping === 0 ? 'Free' : `₹${order.shipping}`}
                  </span>
                </div>

                {/* Display historical tax only if recorded in the persisted order */}
                {order.tax > 0 && (
                  <div className="flex justify-between text-[#756861] dark:text-muted-foreground">
                    <span>Recorded Tax</span>
                    <span className="font-medium text-[#342824] dark:text-foreground">₹{order.tax.toLocaleString('en-IN')}</span>
                  </div>
                )}

                <div className="border-t border-[#E6D8D0] dark:border-border pt-3 flex justify-between items-baseline">
                  <div>
                    <span className="font-playfair text-base font-semibold text-[#342824] dark:text-foreground">Total Amount</span>
                    <p className="text-[10px] text-[#756861] dark:text-muted-foreground">Persisted order total</p>
                  </div>
                  <span className="font-playfair text-xl sm:text-2xl font-bold text-[#B66F72] dark:text-primary">
                    ₹{order.total.toLocaleString('en-IN')}
                  </span>
                </div>

                <div className="pt-3 border-t border-[#E6D8D0]/60 dark:border-border/60 space-y-2">
                  <div className="flex items-center gap-2 text-xs text-[#756861] dark:text-muted-foreground">
                    <Calendar className="w-3.5 h-3.5 text-[#B99A72]" />
                    <span>Placed on {formattedDate}</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-[#756861] dark:text-muted-foreground">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#B99A72]" />
                    <span>Authentic boutique craftsmanship</span>
                  </div>
                </div>

                {order.status === 'cancelled' && order.paymentStatus === 'paid' && (
                  <p className="text-[11px] text-center text-[#756861] dark:text-muted-foreground mt-2">
                    Your refund will be processed within 24 hours.
                  </p>
                )}

                {/* Pay Online Now for unpaid pre-delivery orders (including COD orders) */}
                {order.paymentStatus !== 'paid' &&
                  !['cancelled', 'refund_processing', 'refunded', 'returned', 'delivered'].includes(order.status) && (
                    <div className="space-y-1.5 mt-2">
                      <Button
                        type="button"
                        onClick={() => setShowPayOnlineDialog(true)}
                        className="w-full bg-[#342824] hover:bg-[#4a3a35] text-white rounded-xl text-xs"
                      >
                        <CreditCard className="w-3.5 h-3.5 mr-1.5" />
                        <span>Pay Online Now (₹{order.total.toLocaleString('en-IN')})</span>
                      </Button>
                      <p className="text-[11px] text-center text-[#756861] dark:text-muted-foreground">
                        {order.paymentMethod === 'cod'
                          ? 'Prefer to pay before delivery? Complete payment securely online via Razorpay.'
                          : 'Complete your pending online payment securely via Razorpay.'}
                      </p>
                    </div>
                  )}

                {/* Cancellation action if permitted (within 24 hours of placement) */}
                {(order.status === 'pending' || order.status === 'processing') && (() => {
                  const createdMs = new Date(order.createdAt).getTime();
                  const canCancel = Number.isFinite(createdMs) && Date.now() - createdMs <= 24 * 60 * 60 * 1000;
                  return canCancel ? (
                    <div className="space-y-1.5 mt-2">
                      <Button 
                        variant="outline"
                        onClick={() => handleCancelOrder(order._id, order.paymentStatus)}
                        className="w-full border-rose-200 text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/40 text-xs rounded-xl"
                      >
                        Cancel Order
                      </Button>
                      <p className="text-[11px] text-center text-[#756861] dark:text-muted-foreground">
                        Orders can be cancelled within 24 hours of placement.
                      </p>
                    </div>
                  ) : (
                    <p className="text-[11px] text-center text-[#756861] dark:text-muted-foreground mt-2 italic">
                      The 24-hour cancellation window for this order has expired.
                    </p>
                  );
                })()}

                {/* Return Request Status or Damaged Product Return Trigger */}
                {order.returnRequest ? (
                  <div className="rounded-xl border border-[#E6D8D0] dark:border-border bg-[#FBF7F3]/70 dark:bg-muted/20 p-3.5 space-y-2 mt-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#342824] dark:text-foreground flex items-center gap-1.5">
                        <RotateCcw className="w-3.5 h-3.5 text-[#B66F72]" />
                        Return Request
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border capitalize ${
                          order.returnRequest.status === 'approved'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                            : order.returnRequest.status === 'rejected'
                            ? 'bg-stone-100 text-stone-700 border-stone-200 dark:bg-stone-900 dark:text-stone-300 dark:border-stone-800'
                            : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                        }`}
                      >
                        {order.returnRequest.status === 'pending'
                          ? 'Pending Review'
                          : order.returnRequest.status === 'approved'
                          ? 'Approved'
                          : 'Declined'}
                      </span>
                    </div>
                    <p className="text-xs text-[#756861] dark:text-muted-foreground">
                      <span className="font-medium text-[#342824] dark:text-foreground">Reason:</span> {order.returnRequest.reason}
                    </p>
                    {order.returnRequest.imageUrls?.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {order.returnRequest.imageUrls.map((url, idx) => (
                          <a key={idx} href={url} target="_blank" rel="noopener noreferrer" className="block w-12 h-12 rounded-lg overflow-hidden border border-[#E6D8D0] dark:border-border">
                            <img src={url} alt={`Damage proof ${idx + 1}`} className="w-full h-full object-cover" />
                          </a>
                        ))}
                      </div>
                    )}
                    {order.returnRequest.adminNote && (
                      <p className="text-[11px] text-[#756861] dark:text-muted-foreground border-t border-[#E6D8D0]/60 dark:border-border/60 pt-2">
                        <span className="font-medium text-[#342824] dark:text-foreground">Store Note:</span> {order.returnRequest.adminNote}
                      </p>
                    )}
                  </div>
                ) : order.status === 'delivered' ? (
                  <div className="space-y-1.5 mt-2">
                    <Button
                      variant="outline"
                      onClick={() => {
                        setReturnNotice(null);
                        setReturnDialogOpen(true);
                      }}
                      className="w-full border-[#B66F72]/50 text-[#95565A] hover:bg-[#F1E6DF]/60 dark:border-border dark:text-foreground text-xs rounded-xl"
                    >
                      <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                      Request Return (Damaged Item)
                    </Button>
                    <p className="text-[11px] text-center text-[#756861] dark:text-muted-foreground">
                      Returns are accepted only for damaged products with photo proof.
                    </p>
                  </div>
                ) : null}

                <Button asChild className="w-full bg-[#B66F72] hover:bg-[#95565A] text-white rounded-xl text-xs py-5 mt-2">
                  <Link to="/products" className="flex items-center justify-center gap-1.5">
                    <ShoppingBag className="w-3.5 h-3.5" />
                    <span>Continue Shopping</span>
                  </Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </main>

      <Dialog open={returnDialogOpen} onOpenChange={setReturnDialogOpen}>
        <DialogContent className="sm:max-w-md bg-[#FBF7F3] dark:bg-card border border-[#E6D8D0] dark:border-border">
          <DialogHeader>
            <DialogTitle className="font-playfair text-xl text-[#342824] dark:text-foreground">
              Request Return (Damaged Product)
            </DialogTitle>
            <DialogDescription className="text-xs text-[#756861] dark:text-muted-foreground">
              Returns are available only for damaged products. Please describe the damage and upload clear photo proof for admin review.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {returnNotice && (
              <div className="rounded-xl border border-[#E6D8D0] bg-[#F1E6DF]/70 dark:bg-muted/40 px-3.5 py-2.5 text-xs text-[#342824] dark:text-foreground">
                {returnNotice}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="return-reason" className="text-xs font-medium text-[#342824] dark:text-foreground">
                Damage Reason *
              </Label>
              <Textarea
                id="return-reason"
                value={returnReason}
                onChange={(e) => setReturnReason(e.target.value)}
                placeholder="Describe the damage (e.g., clasp broken on arrival, cracked bead)..."
                rows={3}
                className="bg-white dark:bg-background border-[#E6D8D0] dark:border-border text-sm"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-medium text-[#342824] dark:text-foreground">
                Upload Damage Photos * (1–5 images)
              </Label>
              <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-[#B66F72]/50 bg-white/80 dark:bg-background/60 px-4 py-4 cursor-pointer hover:bg-[#F1E6DF]/40 transition-colors">
                <Upload className="w-5 h-5 text-[#B66F72]" />
                <span className="text-xs font-medium text-[#342824] dark:text-foreground">
                  Choose JPEG, PNG, or WebP photos
                </span>
                <span className="text-[11px] text-[#756861] dark:text-muted-foreground">
                  {returnFiles.length}/5 selected
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const picked = Array.from(e.target.files || []);
                    if (picked.length === 0) return;
                    const combined = [...returnFiles, ...picked].slice(0, 5);
                    setReturnFiles(combined);
                    setReturnNotice(null);
                    e.target.value = '';
                  }}
                />
              </label>

              {returnFiles.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {returnFiles.map((file, idx) => (
                    <div key={`${file.name}-${idx}`} className="relative flex items-center gap-1.5 rounded-lg border border-[#E6D8D0] bg-white dark:bg-background px-2.5 py-1.5 text-xs">
                      <span className="max-w-[140px] truncate text-[#342824] dark:text-foreground">{file.name}</span>
                      <button
                        type="button"
                        onClick={() => setReturnFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-[#756861] hover:text-[#B66F72]"
                        aria-label="Remove image"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setReturnDialogOpen(false)}
              disabled={returnSubmitting}
              className="border-[#E6D8D0] text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={returnSubmitting}
              onClick={async () => {
                if (returnReason.trim().length < 5) {
                  setReturnNotice('Please describe the damage (at least 5 characters).');
                  return;
                }
                if (returnFiles.length === 0) {
                  setReturnNotice('Please upload at least one photo showing the damaged product.');
                  return;
                }
                setReturnSubmitting(true);
                setReturnNotice(null);
                try {
                  const fd = new FormData();
                  fd.append('reason', returnReason.trim());
                  for (const f of returnFiles) {
                    fd.append('images', f);
                  }
                  const res = await fetch(`${API_BASE_URL}/api/v1/orders/${order._id}/return-request`, {
                    method: 'POST',
                    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
                    credentials: 'include',
                    body: fd,
                  });
                  const json = await res.json().catch(() => ({}));
                  if (!res.ok) {
                    throw new Error(json.error || json.message || 'Failed to submit return request.');
                  }
                  toast({
                    title: 'Return Request Submitted',
                    description: 'Our team will review your damage photos and update you shortly.',
                  });
                  setReturnDialogOpen(false);
                  setReturnReason('');
                  setReturnFiles([]);
                  await fetchOrder();
                } catch (err: any) {
                  setReturnNotice(formatApiErrorMessage(err));
                } finally {
                  setReturnSubmitting(false);
                }
              }}
              className="bg-[#B66F72] hover:bg-[#95565A] text-white text-xs"
            >
              {returnSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
              Submit Return Request
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showPayOnlineDialog} onOpenChange={setShowPayOnlineDialog}>
        <DialogContent className="sm:max-w-md bg-[#FBF7F3] dark:bg-card border border-[#E6D8D0] dark:border-border">
          <DialogHeader>
            <DialogTitle className="font-playfair text-xl text-[#342824] dark:text-foreground">
              Pay Online for Order #{order.orderNumber}
            </DialogTitle>
            <DialogDescription className="text-xs text-[#756861] dark:text-muted-foreground">
              Complete your payment securely via Razorpay. Your order payment status will be updated immediately across your account and admin records.
            </DialogDescription>
          </DialogHeader>
          <RazorpayCheckout
            orderId={order._id}
            amount={order.total}
            onSuccess={() => {
              setShowPayOnlineDialog(false);
              void fetchOrder();
            }}
          />
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
}
