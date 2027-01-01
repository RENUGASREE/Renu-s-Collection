import { useState, useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { apiRequest, formatApiErrorMessage, getAssetUrl } from "@/lib/queryClient";
import { adminStudioApi, type StudioDesignPayload } from "@/lib/studioApi";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import StudioDesignSummary from "@/components/StudioDesignSummary";
import Footer from "@/components/footer";
import { SEO } from "@/components/SEO";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import AdminNav from "@/components/AdminNav";
import { 
  Package, 
  Search, 
  Filter, 
  Calendar,
  MapPin,
  Clock,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  ExternalLink,
  Truck,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Sparkles,
  PackageCheck,
  Loader2,
} from "lucide-react";

interface OrderItem {
  productId: string;
  sku: string;
  name: string;
  imageUrl?: string;
  unitPrice: number;
  quantity: number;
  subtotal: number;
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
    allocatedVariantSku?: string;
    allocatedVariantSkus?: Record<string, string>;
  };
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
  fulfillmentStatus?: 'pending' | 'completed' | 'requires_action';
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
  returnRequest?: OrderReturnRequest | null;
  createdAt: string;
  updatedAt: string;
}

export default function AdminOrders() {
  const { token } = useAuth();
  const { toast } = useToast();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchParams, setSearchParams] = useSearchParams();
  const initialType = searchParams.get("type") === "studio" ? "studio" : searchParams.get("type") === "products" ? "products" : "all";
  const [orderTypeFilter, setOrderTypeFilter] = useState<"all" | "products" | "studio">(initialType);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [updating, setUpdating] = useState(false);
  const [allocationInput, setAllocationInput] = useState<{ [key: string]: string }>({});
  const [shipModalOrderId, setShipModalOrderId] = useState<string | null>(null);
  const [trackingInput, setTrackingInput] = useState("");

  // Studio fulfillment state
  const [studioModalOrder, setStudioModalOrder] = useState<{
    order: Order;
    studioItems: Array<{ item: any; payload: StudioDesignPayload; quantity: number }>;
  } | null>(null);
  const [studioSnapshots, setStudioSnapshots] = useState<any[]>([]);
  const [studioVariantNames, setStudioVariantNames] = useState<Record<string, string>>({});
  const [assortmentChoices, setAssortmentChoices] = useState<Record<string, Record<string, string>>>({});
  const [fulfillingStudio, setFulfillingStudio] = useState(false);

  // Return request review state
  const [returnModalOrder, setReturnModalOrder] = useState<Order | null>(null);
  const [returnAdminNote, setReturnAdminNote] = useState("");
  const [reviewingReturn, setReviewingReturn] = useState(false);

  const extractStudioItems = (order: Order) =>
    (order.items ?? [])
      .map((item: any) => {
        const payload = item.studioDesign ?? item.studio_design;
        if (!payload || payload.version !== 2) return null;
        return { item, payload: payload as StudioDesignPayload, quantity: Number(item.quantity ?? 1) };
      })
      .filter((x): x is { item: any; payload: StudioDesignPayload; quantity: number } => Boolean(x));

  const assortmentKey = (orderId: string, baseDesignId: string) => `${orderId}::${baseDesignId}`;

  const openStudioModal = async (order: Order) => {
    const studioItems = extractStudioItems(order);
    setStudioModalOrder({ order, studioItems });
    setStudioSnapshots([]);
    setAssortmentChoices({});
    const orderId = order._id || (order as any).id;
    const needed = new Set<string>();
    for (const { payload } of studioItems) {
      for (const comp of payload.components ?? []) {
        for (const vid of comp.eligibleVariantIds ?? []) needed.add(vid);
      }
    }
    try {
      const [snaps, mats] = await Promise.all([
        adminStudioApi.getOrderSnapshots(orderId).catch(() => []),
        needed.size > 0 ? adminStudioApi.listMaterials({ includeVariants: true }).catch(() => []) : Promise.resolve([]),
      ]);
      setStudioSnapshots(Array.isArray(snaps) ? snaps : []);
      if (needed.size > 0) {
        const map: Record<string, string> = {};
        for (const m of mats ?? []) {
          for (const v of m.variants ?? []) {
            if (needed.has(v.id)) {
              map[v.id] = v.variantName
                ? `${v.variantName}${v.variantSku ? ` (${v.variantSku})` : ""}`
                : v.variantSku || v.id.slice(0, 8);
            }
          }
        }
        setStudioVariantNames(map);
      } else {
        setStudioVariantNames({});
      }
    } catch {
      setStudioSnapshots([]);
    }
  };

  const fulfillStudioOrder = async () => {
    if (!studioModalOrder || fulfillingStudio) return;
    const orderId = studioModalOrder.order._id || (studioModalOrder.order as any).id;
    for (const { payload } of studioModalOrder.studioItems) {
      const aKey = assortmentKey(orderId, payload.baseDesignId);
      for (let i = 0; i < (payload.components ?? []).length; i++) {
        const comp: any = payload.components[i];
        if (comp.assortment && !assortmentChoices[aKey]?.[String(i)]) {
          toast({
            title: "Assortment required",
            description: "Select a physical variant for every assortment component before fulfilling.",
            variant: "destructive",
          });
          return;
        }
      }
    }
    setFulfillingStudio(true);
    try {
      const res = await adminStudioApi.fulfillOrder({
        orderId,
        studioItems: studioModalOrder.studioItems.map(({ payload, quantity }) => ({
          payload,
          quantity,
          assortmentChoices: assortmentChoices[assortmentKey(orderId, payload.baseDesignId)] ?? {},
        })),
      });
      toast({
        title: "Studio items fulfilled",
        description: `Consumed ${res.consumed} line(s), released ${res.releasedAlternatives} assortment alternative(s).`,
      });
      setStudioModalOrder(null);
      fetchOrders();
    } catch (err: any) {
      toast({ title: "Fulfillment failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setFulfillingStudio(false);
    }
  };

  const handleAllocateVariant = async (orderId: string, itemIndex: number, materialCode: string, variantSku: string) => {
    if (!variantSku.trim()) return;
    try {
      setUpdating(true);
      const res = await apiRequest('PATCH', `/api/v1/orders/admin/${orderId}/allocate-variant`, {
        itemIndex,
        materialCode: materialCode || 'assortment',
        variantSku: variantSku.trim().toUpperCase(),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => null);
        throw new Error(err?.error || err?.message || 'Failed to allocate variant');
      }
      toast({
        title: 'Variant Allocated',
        description: `Successfully allocated SKU ${variantSku.toUpperCase()} for item #${itemIndex + 1}.`,
      });
      await fetchOrders();
    } catch (error) {
      toast({
        title: 'Allocation Failed',
        description: formatApiErrorMessage(error),
        variant: 'destructive',
      });
    } finally {
      setUpdating(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, []);

  const fetchOrders = async () => {
    try {
      const response = await apiRequest('GET', '/api/v1/orders/admin/all?limit=100');
      const data = await response.json();
      setOrders(data.data || []);
    } catch (error) {
      console.error('Error fetching orders:', error);
      toast({
        title: 'Error',
        description: formatApiErrorMessage(error),
        variant: 'destructive',
      });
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

  const filteredOrders = orders.filter(order => {
    const matchesSearch = 
      order.orderNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
      order.shippingAddress?.fullName?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      order.email?.toLowerCase().includes(searchTerm.toLowerCase());
    
    const matchesStatus = statusFilter === 'all' || order.status === statusFilter;
    const hasStudio = extractStudioItems(order).length > 0;
    const hasProducts = (order.items ?? []).some((item: any) => !item.studioDesign && !item.studio_design);
    const matchesType =
      orderTypeFilter === "all" ||
      (orderTypeFilter === "studio" && hasStudio) ||
      (orderTypeFilter === "products" && hasProducts);
    
    return matchesSearch && matchesStatus && matchesType;
  });

  const submitStatusUpdate = async (orderId: string, newStatus: string, trackingNumber?: string) => {
    setUpdating(true);
    try {
      const response = await apiRequest('PATCH', `/api/v1/orders/admin/${orderId}/status`, {
        status: newStatus,
        trackingNumber,
      });

      const data = await response.json();

      if (response.ok) {
        toast({
          title: 'Success',
          description: `Order status updated to ${newStatus}`,
        });
        fetchOrders();
        if (selectedOrder?._id === orderId) {
          setSelectedOrder({ ...selectedOrder, status: newStatus as any, trackingNumber });
        }
      } else {
        throw new Error(data.error || 'Failed to update order status');
      }
    } catch (error) {
      console.error('Error updating order status:', error);
      toast({
        title: 'Error',
        description: formatApiErrorMessage(error),
        variant: 'destructive',
      });
    } finally {
      setUpdating(false);
    }
  };

  const handleUpdateStatus = async (orderId: string, newStatus: string) => {
    if (newStatus === 'shipped') {
      setTrackingInput('');
      setShipModalOrderId(orderId);
      return;
    }
    await submitStatusUpdate(orderId, newStatus);
  };

  const confirmShipment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shipModalOrderId) return;
    const trimmed = trackingInput.trim();
    if (!trimmed) {
      toast({
        title: 'Tracking Number Required',
        description: 'Please enter a shipment tracking number before marking as shipped.',
        variant: 'destructive',
      });
      return;
    }
    const id = shipModalOrderId;
    setShipModalOrderId(null);
    await submitStatusUpdate(id, 'shipped', trimmed);
  };

  return (
    <div className="min-h-screen bg-[#FBF7F3] dark:bg-background text-[#342824] dark:text-foreground">
      <SEO title="Order Management - Renu's Collections Admin" noindex />
      <main className="container mx-auto px-4 sm:px-6 lg:px-8 py-10 pt-28 max-w-7xl">
        <AdminNav className="mb-6" />

        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-3 border-b border-[#E6D8D0] dark:border-border/60 pb-6 mb-8">
          <div>
            <span className="text-xs uppercase font-semibold text-[#B99A72] tracking-wider">Fulfillment & Operations</span>
            <h1 className="font-playfair text-3xl sm:text-4xl font-semibold tracking-tight text-[#342824] dark:text-foreground mt-0.5">
              Order Management
            </h1>
            <p className="text-xs sm:text-sm text-[#756861] dark:text-muted-foreground mt-1">
              Process customer orders, update tracking, and inspect payments.
            </p>
          </div>

          <Button 
            onClick={fetchOrders}
            variant="outline" 
            size="sm"
            className="border-[#E6D8D0] dark:border-border text-xs rounded-xl flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </Button>
        </div>

        {/* Type Tabs + Filters */}
        <div className="flex flex-wrap gap-2 mb-4">
          {[
            { key: "all", label: "All Orders" },
            { key: "products", label: "Standard Products" },
            { key: "studio", label: "Studio Custom" },
          ].map((tab) => (
            <Button
              key={tab.key}
              type="button"
              size="sm"
              variant={orderTypeFilter === tab.key ? "default" : "outline"}
              onClick={() => {
                setOrderTypeFilter(tab.key as "all" | "products" | "studio");
                if (tab.key === "all") setSearchParams({});
                else setSearchParams({ type: tab.key });
              }}
              className={
                orderTypeFilter === tab.key
                  ? "bg-[#3E2F2A] hover:bg-[#3E2F2A]/90 text-white text-xs rounded-xl"
                  : "border-[#E6D8D0] dark:border-border text-xs rounded-xl"
              }
            >
              {tab.label}
            </Button>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#756861] dark:text-muted-foreground" />
            <Input
              placeholder="Search by order #, client name, or email..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 border-[#E6D8D0] dark:border-border bg-white dark:bg-card text-xs sm:text-sm rounded-xl focus-visible:ring-[#B66F72]"
            />
          </div>

          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-full sm:w-48 border-[#E6D8D0] dark:border-border bg-white dark:bg-card rounded-xl text-xs sm:text-sm">
              <SelectValue placeholder="All Statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="processing">Processing</SelectItem>
              <SelectItem value="shipped">Shipped</SelectItem>
              <SelectItem value="out_for_delivery">Out for Delivery</SelectItem>
              <SelectItem value="delivered">Delivered</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
              <SelectItem value="refund_processing">Refund Processing</SelectItem>
              <SelectItem value="refunded">Refunded</SelectItem>
              <SelectItem value="returned">Returned</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Orders Table/Cards */}
        {loading ? (
          <div className="py-20 text-center">
            <div className="h-8 w-8 rounded-full border-2 border-[#B66F72] border-t-transparent animate-spin mx-auto mb-3" />
            <p className="text-xs text-[#756861] dark:text-muted-foreground">Loading orders...</p>
          </div>
        ) : filteredOrders.length === 0 ? (
          <Card className="border border-[#E6D8D0] dark:border-border bg-white dark:bg-card rounded-xl p-8 text-center max-w-md mx-auto">
            <ShoppingBag className="w-12 h-12 text-[#B66F72] mx-auto mb-3 opacity-60" />
            <h3 className="font-playfair text-xl font-semibold mb-1">No Orders Match Filter</h3>
            <p className="text-xs text-[#756861] dark:text-muted-foreground mb-4">Try clearing your search query or status filter.</p>
            <Button onClick={() => { setSearchTerm(''); setStatusFilter('all'); }} variant="outline" size="sm" className="text-xs">
              Clear Filters
            </Button>
          </Card>
        ) : (
          <div className="space-y-4">
            {filteredOrders.map((order) => {
              const formattedDate = new Date(order.createdAt).toLocaleDateString('en-IN', {
                day: 'numeric',
                month: 'short',
                year: 'numeric'
              });

              return (
                <Card 
                  key={order._id}
                  className="border border-[#E6D8D0] dark:border-border bg-white dark:bg-card rounded-xl overflow-hidden shadow-xs hover:shadow-sm transition-all"
                >
                  <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#E6D8D0]/60 dark:border-border/60 bg-[#FBF7F3]/40 dark:bg-muted/10">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-playfair text-lg font-bold text-[#342824] dark:text-foreground">
                          #{order.orderNumber}
                        </span>
                        <span className="text-xs text-[#756861] dark:text-muted-foreground">
                          • {formattedDate}
                        </span>
                        {order.fulfillmentStatus === 'requires_action' && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border border-rose-300">
                            <AlertCircle className="w-3 h-3" />
                            Requires Action
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#756861] dark:text-muted-foreground mt-0.5">
                        Client: <strong className="text-[#342824] dark:text-foreground">{order.shippingAddress?.fullName}</strong> ({order.email})
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border ${getOrderStatusBadge(order.status)}`}>
                        {order.status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                      </span>
                      {order.returnRequest && (
                        <span
                          className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border ${
                            order.returnRequest.status === 'pending'
                              ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                              : order.returnRequest.status === 'approved'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                              : 'bg-stone-100 text-stone-700 border-stone-200 dark:bg-stone-900 dark:text-stone-300 dark:border-stone-800'
                          }`}
                        >
                          {order.returnRequest.status === 'pending'
                            ? 'Return Pending'
                            : order.returnRequest.status === 'approved'
                            ? 'Return Approved'
                            : 'Return Declined'}
                        </span>
                      )}
                      <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-full border ${getPaymentBadge(order.paymentStatus, order.paymentMethod)}`}>
                        {order.paymentMethod === 'cod' ? 'COD' : 'Paid'}: {order.paymentStatus}
                      </span>
                      <span className="font-playfair text-lg font-bold text-[#B66F72] dark:text-primary ml-2">
                        ₹{order.total.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>

                  <CardContent className="p-4 sm:p-5">
                    {/* Item list snapshot */}
                    <div className="space-y-1.5 text-xs text-[#756861] dark:text-muted-foreground mb-4">
                      {order.items.map((i, idx) => (
                        <div key={idx} className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate">
                              {i.name} <strong className="text-[#342824] dark:text-foreground">× {i.quantity}</strong>
                            </span>
                            <span className="shrink-0">₹{(i.subtotal || i.unitPrice * i.quantity).toLocaleString('en-IN')}</span>
                          </div>
                          {(i as any).studioDesign && (
                            <StudioDesignSummary studioDesign={(i as any).studioDesign} />
                          )}
                          {i.customization && (
                            <div className="ml-2 pl-2 border-l-2 border-[#B99A72]/70 text-[11px] space-y-1 bg-[#FBF7F3]/40 dark:bg-muted/20 p-1.5 rounded">
                              {i.customization.unitConfigurations && i.customization.unitConfigurations.length > 0 ? (
                                i.customization.unitConfigurations.map((u, uIdx) => (
                                  <div key={uIdx} className="text-[#756861] dark:text-muted-foreground">
                                    <strong className="text-primary font-medium">{u.label || `Bracelet ${uIdx + 1}`}:</strong>{' '}
                                    {u.breakdown && u.breakdown.length > 0 ? (
                                      u.breakdown.map((b: any, bIdx: number) => (
                                        <span key={bIdx} className="mr-1.5">
                                          {b.field}: <em>{b.option}</em>
                                        </span>
                                      ))
                                    ) : u.selections ? (
                                      Object.entries(u.selections).map(([k, v]) => (
                                        <span key={k} className="mr-1.5">
                                          {k}: <em>{Array.isArray(v) ? v.join(', ') : String(v)}</em>
                                        </span>
                                      ))
                                    ) : null}
                                  </div>
                                ))
                              ) : i.customization.breakdown && i.customization.breakdown.length > 0 ? (
                                <div className="text-[#756861] dark:text-muted-foreground">
                                  {i.customization.breakdown.map((b: any, bIdx: number) => (
                                    <span key={bIdx} className="mr-1.5">
                                      {b.field}: <em>{b.option}</em>
                                    </span>
                                  ))}
                                </div>
                              ) : i.customization.selections ? (
                                <div className="text-[#756861] dark:text-muted-foreground">
                                  {Object.entries(i.customization.selections).map(([k, v]) => (
                                    <span key={k} className="mr-1.5">
                                      {k}: <em>{Array.isArray(v) ? v.join(', ') : String(v)}</em>
                                    </span>
                                  ))}
                                </div>
                              ) : null}
                              {i.customization.engraving && (
                                <div className="text-[#B99A72]">
                                  Engraving: "{i.customization.engraving}"
                                </div>
                              )}

                              {i.customization.allocatedVariantSku && (
                                <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium pt-1">
                                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                                  <span>Allocated Physical Variant: <strong className="font-mono">{i.customization.allocatedVariantSku}</strong></span>
                                </div>
                              )}

                              <div className="pt-1.5 flex items-center gap-1.5 flex-wrap">
                                <Input
                                  placeholder="Physical Variant SKU..."
                                  value={allocationInput[`${order._id}_${idx}`] ?? i.customization.allocatedVariantSku ?? ""}
                                  onChange={(e) => setAllocationInput({ ...allocationInput, [`${order._id}_${idx}`]: e.target.value })}
                                  className="h-6 text-[10px] w-36 font-mono px-2 py-0.5 rounded border-[#E6D8D0]"
                                />
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  disabled={updating}
                                  onClick={() => handleAllocateVariant(
                                    order._id,
                                    idx,
                                    i.sku || 'assortment',
                                    allocationInput[`${order._id}_${idx}`] || i.customization?.allocatedVariantSku || ""
                                  )}
                                  className="h-6 px-2 text-[10px] text-[#B66F72] border-[#B66F72]/40 hover:bg-[#B66F72]/10 rounded"
                                >
                                  Assign SKU
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Status updater and action controls */}
                    <div className="border-t border-[#E6D8D0]/60 dark:border-border/60 pt-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-[#756861] dark:text-muted-foreground font-medium">Update Status:</span>
                        <select
                          value={order.status}
                          disabled={updating}
                          onChange={(e) => handleUpdateStatus(order._id, e.target.value)}
                          className="px-2.5 py-1 border border-[#E6D8D0] dark:border-border rounded-lg text-xs bg-white dark:bg-card focus:outline-none focus:ring-1 focus:ring-[#B66F72]"
                        >
                          <option value="pending">Pending</option>
                          <option value="processing">Processing</option>
                          <option value="shipped">Shipped</option>
                          <option value="out_for_delivery">Out for Delivery</option>
                          <option value="delivered">Delivered</option>
                          <option value="cancelled">Cancelled</option>
                          <option value="refund_processing">Refund Processing</option>
                          <option value="refunded">Refunded</option>
                          <option value="returned">Returned</option>
                        </select>
                      </div>

                      <div className="flex items-center gap-2">
                        {order.returnRequest && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setReturnAdminNote(order.returnRequest?.adminNote || "");
                              setReturnModalOrder(order);
                            }}
                            className="text-xs border-amber-300 text-amber-800 hover:bg-amber-50 dark:border-amber-800 dark:text-amber-300 rounded-lg h-8"
                          >
                            <RotateCcw className="w-3.5 h-3.5 mr-1" />
                            <span>
                              {order.returnRequest.status === 'pending' ? 'Review Return' : 'Return Details'}
                            </span>
                          </Button>
                        )}
                        {extractStudioItems(order).length > 0 && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => openStudioModal(order)}
                            className="text-xs border-[#B66F72]/40 text-[#B66F72] hover:bg-[#B66F72]/10 rounded-lg h-8"
                          >
                            <Sparkles className="w-3.5 h-3.5 mr-1" />
                            <span>Studio Fulfillment</span>
                          </Button>
                        )}
                        <Button 
                          asChild
                          variant="outline"
                          size="sm"
                          className="text-xs border-[#E6D8D0] dark:border-border rounded-lg h-8"
                        >
                          <Link to={`/orders/${order._id || (order as any).id}`} target="_blank">
                            <span>Client Receipt</span>
                            <ExternalLink className="w-3 h-3 ml-1" />
                          </Link>
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </main>

      {/* Tracking Number Dialog for Shipped Orders */}
      <Dialog open={!!shipModalOrderId} onOpenChange={(open) => { if (!open) setShipModalOrderId(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-playfair flex items-center gap-2">
              <Truck className="w-5 h-5 text-[#B66F72]" /> Mark Order as Shipped
            </DialogTitle>
            <DialogDescription className="text-xs">
              Enter the courier tracking ID to notify the customer and mark the order shipped.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={confirmShipment} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="tracking-number" className="text-xs">Tracking Number *</Label>
              <Input
                id="tracking-number"
                value={trackingInput}
                onChange={(e) => setTrackingInput(e.target.value)}
                placeholder="e.g., BlueDart: B123456789 or DTDC: D987654"
                autoFocus
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setShipModalOrderId(null)}>
                Cancel
              </Button>
              <Button type="submit" disabled={updating} className="bg-[#B66F72] hover:bg-[#95565A] text-white">
                Confirm Shipment
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Unified Studio Design Inspection & Fulfillment Dialog */}
      <Dialog open={!!studioModalOrder} onOpenChange={(o) => { if (!o) setStudioModalOrder(null); }}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          {studioModalOrder && (
            <>
              <DialogHeader>
                <DialogTitle className="font-playfair flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-[#B66F72]" />
                  Studio Fulfillment — Order #{studioModalOrder.order.orderNumber}
                </DialogTitle>
              </DialogHeader>

              <div className="space-y-4">
                {studioModalOrder.studioItems.map(({ item, payload, quantity }, idx) => {
                  const orderId = studioModalOrder.order._id || (studioModalOrder.order as any).id;
                  const aKey = assortmentKey(orderId, payload.baseDesignId);
                  return (
                    <div key={idx} className="rounded-xl border border-[#E6D8D0] dark:border-border p-4 space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="font-medium text-[#3E2F2A] dark:text-foreground">{payload.designName || item.name}</p>
                          <p className="text-xs text-[#756861]">Qty {quantity} · ₹{Number(payload.unitPrice).toLocaleString("en-IN")} each</p>
                        </div>
                        {payload.previewImageUrl && (
                          <img src={getAssetUrl(payload.previewImageUrl)} alt="" className="w-14 h-14 rounded-lg object-cover border border-[#E6D8D0]" />
                        )}
                      </div>

                      <div className="space-y-1">
                        {(payload.components ?? []).map((comp: any, ci: number) => (
                          <div key={ci} className="flex items-center justify-between text-xs rounded-lg bg-[#FBF7F3] dark:bg-muted/30 px-3 py-2">
                            <span className="text-[#342824] dark:text-foreground">
                              {comp.materialName || "Material"}{comp.variantName ? ` — ${comp.variantName}` : ""}
                              {comp.variantSku ? ` (${comp.variantSku})` : ""}
                              <span className="text-[#756861]"> × {comp.quantity}</span>
                            </span>
                            {comp.assortment && (
                              <Badge className="text-[10px] bg-amber-100 text-amber-800 border-0">Assortment</Badge>
                            )}
                          </div>
                        ))}
                      </div>

                      {(payload.components ?? []).some((c: any) => c.assortment) && (
                        <div className="space-y-2 pt-2 border-t border-[#F1E6DF] dark:border-border">
                          <p className="text-xs font-medium text-[#756861] uppercase tracking-wide">Select actual variants (seller assortment)</p>
                          {(payload.components ?? []).map((comp: any, ci: number) => {
                            if (!comp.assortment) return null;
                            const choices = assortmentChoices[aKey] ?? {};
                            return (
                              <div key={ci} className="flex items-center gap-2">
                                <span className="text-xs text-[#342824] dark:text-foreground flex-1 min-w-0 truncate">
                                  {comp.materialName || `Component ${ci + 1}`}
                                </span>
                                <Select
                                  value={choices[String(ci)] ?? ""}
                                  onValueChange={(v) =>
                                    setAssortmentChoices((prev) => ({
                                      ...prev,
                                      [aKey]: { ...(prev[aKey] ?? {}), [String(ci)]: v },
                                    }))
                                  }
                                >
                                  <SelectTrigger className="w-56"><SelectValue placeholder="Choose variant…" /></SelectTrigger>
                                  <SelectContent>
                                    {(comp.eligibleVariantIds ?? []).map((vid: string) => (
                                      <SelectItem key={vid} value={vid}>
                                        {studioVariantNames[vid] || `Variant ${vid.slice(0, 8)}`}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}

                {studioSnapshots.length > 0 && (
                  <div>
                    <p className="text-xs font-medium text-[#756861] uppercase tracking-wide mb-2">Immutable snapshots</p>
                    <div className="space-y-1">
                      {studioSnapshots.map((s: any, i: number) => (
                        <div key={i} className="text-xs rounded-lg border border-[#F1E6DF] dark:border-border px-3 py-2 text-[#756861]">
                          Snapshot #{i + 1} · captured {s.capturedAt ? new Date(s.capturedAt).toLocaleString("en-IN") : "—"}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <DialogFooter className="pt-2">
                <Button variant="outline" onClick={() => setStudioModalOrder(null)}>Close</Button>
                <Button
                  onClick={fulfillStudioOrder}
                  disabled={fulfillingStudio || ["delivered", "cancelled", "refund_processing", "refunded", "returned"].includes(studioModalOrder.order.status)}
                  className="bg-[#B66F72] hover:bg-[#A05A5D] text-white"
                >
                  {fulfillingStudio ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <PackageCheck className="w-4 h-4 mr-2" />}
                  Fulfill Studio items
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Damaged Product Return Review Dialog */}
      <Dialog open={!!returnModalOrder} onOpenChange={(open) => { if (!open) setReturnModalOrder(null); }}>
        <DialogContent className="sm:max-w-lg bg-[#FBF7F3] dark:bg-card border border-[#E6D8D0] dark:border-border">
          {returnModalOrder?.returnRequest && (
            <>
              <DialogHeader>
                <DialogTitle className="font-playfair text-xl text-[#342824] dark:text-foreground">
                  Return Request — #{returnModalOrder.orderNumber}
                </DialogTitle>
                <DialogDescription className="text-xs text-[#756861] dark:text-muted-foreground">
                  Submitted on {new Date(returnModalOrder.returnRequest.createdAt).toLocaleString("en-IN")} &bull; Status:{" "}
                  <strong className="capitalize text-[#342824] dark:text-foreground">
                    {returnModalOrder.returnRequest.status}
                  </strong>
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div className="rounded-xl border border-[#E6D8D0] dark:border-border bg-white dark:bg-background p-3.5 space-y-1">
                  <p className="text-[11px] uppercase tracking-wider font-semibold text-[#756861] dark:text-muted-foreground">
                    Customer Damage Reason
                  </p>
                  <p className="text-sm text-[#342824] dark:text-foreground">
                    {returnModalOrder.returnRequest.reason}
                  </p>
                </div>

                <div>
                  <p className="text-[11px] uppercase tracking-wider font-semibold text-[#756861] dark:text-muted-foreground mb-2">
                    Uploaded Damage Photos ({returnModalOrder.returnRequest.imageUrls.length})
                  </p>
                  <div className="grid grid-cols-3 gap-2.5">
                    {returnModalOrder.returnRequest.imageUrls.map((url, idx) => (
                      <a
                        key={idx}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block aspect-square rounded-xl overflow-hidden border border-[#E6D8D0] dark:border-border bg-white"
                      >
                        <img src={url} alt={`Damage photo ${idx + 1}`} className="w-full h-full object-cover" />
                      </a>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="return-admin-note" className="text-xs font-medium text-[#342824] dark:text-foreground">
                    Admin Note (Optional)
                  </Label>
                  <Textarea
                    id="return-admin-note"
                    value={returnAdminNote}
                    onChange={(e) => setReturnAdminNote(e.target.value)}
                    disabled={returnModalOrder.returnRequest.status !== "pending"}
                    placeholder="Add a note for the customer (e.g., return pickup/refund instructions or reason for decline)..."
                    rows={2}
                    className="bg-white dark:bg-background border-[#E6D8D0] dark:border-border text-sm"
                  />
                </div>
              </div>

              <DialogFooter className="gap-2">
                <Button variant="outline" onClick={() => setReturnModalOrder(null)} disabled={reviewingReturn}>
                  Close
                </Button>
                {returnModalOrder.returnRequest.status === "pending" && (
                  <>
                    <Button
                      variant="outline"
                      disabled={reviewingReturn}
                      onClick={async () => {
                        setReviewingReturn(true);
                        try {
                          const res = await apiRequest("PATCH", `/api/v1/orders/admin/${returnModalOrder._id}/return-request`, {
                            decision: "rejected",
                            adminNote: returnAdminNote,
                          });
                          if (!res.ok) {
                            const err = await res.json().catch(() => ({}));
                            throw new Error(err.error || "Failed to decline return");
                          }
                          toast({ title: "Return Declined", description: `Return request for #${returnModalOrder.orderNumber} was declined.` });
                          setReturnModalOrder(null);
                          fetchOrders();
                        } catch (err: any) {
                          toast({ title: "Error", description: formatApiErrorMessage(err), variant: "destructive" });
                        } finally {
                          setReviewingReturn(false);
                        }
                      }}
                      className="border-rose-200 text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400"
                    >
                      Decline Return
                    </Button>
                    <Button
                      disabled={reviewingReturn}
                      onClick={async () => {
                        setReviewingReturn(true);
                        try {
                          const res = await apiRequest("PATCH", `/api/v1/orders/admin/${returnModalOrder._id}/return-request`, {
                            decision: "approved",
                            adminNote: returnAdminNote,
                          });
                          if (!res.ok) {
                            const err = await res.json().catch(() => ({}));
                            throw new Error(err.error || "Failed to approve return");
                          }
                          toast({ title: "Return Approved", description: `Order #${returnModalOrder.orderNumber} marked as Returned.` });
                          setReturnModalOrder(null);
                          fetchOrders();
                        } catch (err: any) {
                          toast({ title: "Error", description: formatApiErrorMessage(err), variant: "destructive" });
                        } finally {
                          setReviewingReturn(false);
                        }
                      }}
                      className="bg-[#B66F72] hover:bg-[#95565A] text-white"
                    >
                      {reviewingReturn && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />}
                      Approve Return
                    </Button>
                  </>
                )}
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
}
