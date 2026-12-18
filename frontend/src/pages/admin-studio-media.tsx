import { useEffect, useRef, useState } from "react";
import Footer from "@/components/footer";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import AdminNav from "@/components/AdminNav";
import StudioAdminNav from "@/components/StudioAdminNav";
import { useToast } from "@/hooks/use-toast";
import { formatApiErrorMessage, getAssetUrl } from "@/lib/queryClient";
import {
  adminStudioApi,
  uploadStudioMedia,
  type StudioMedia,
  type StudioLookups,
  type StudioMaterial,
  type StudioBaseDesign,
  type StudioVariantRecord,
} from "@/lib/studioApi";
import { optimizeImageFile, type OptimizedImage } from "@/lib/imageOptimizer";
import ImageOptimizationReview from "@/components/admin/ImageOptimizationReview";
import { Plus, Loader2, Image as ImageIcon, Trash2, Link2, Star } from "lucide-react";

export default function AdminStudioMedia() {
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [media, setMedia] = useState<StudioMedia[]>([]);
  const [lookups, setLookups] = useState<StudioLookups | null>(null);
  const [materials, setMaterials] = useState<StudioMaterial[]>([]);
  const [designs, setDesigns] = useState<StudioBaseDesign[]>([]);
  const [materialVariants, setMaterialVariants] = useState<Record<string, StudioVariantRecord[]>>({});
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [linkDialog, setLinkDialog] = useState(false);
  const [linkTarget, setLinkTarget] = useState<StudioMedia | null>(null);
  const [linkForm, setLinkForm] = useState({ type: "design" as "design" | "material", targetId: "", variantId: "" as string, displayOrder: 0 });
  const [savingLink, setSavingLink] = useState(false);
  const [filterType, setFilterType] = useState<string>("all");
  const [reviewItems, setReviewItems] = useState<OptimizedImage[]>([]);
  const [reviewOpen, setReviewOpen] = useState(false);

  const load = async () => {
    try {
      setLoading(true);
      const [m, l, mats, d] = await Promise.all([
        adminStudioApi.listMedia(),
        adminStudioApi.getLookups(),
        adminStudioApi.listMaterials(),
        adminStudioApi.listBaseDesigns(),
      ]);
      setMedia(Array.isArray(m) ? m : []);
      setLookups(l);
      setMaterials(Array.isArray(mats) ? mats : []);
      setDesigns(Array.isArray(d) ? d : []);
    } catch (err: any) {
      toast({ title: "Failed to load media", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Optimize in-browser with the design profile, then review before upload.
    const optimized = await optimizeImageFile(file, "studio_design");
    setReviewItems([optimized]);
    setReviewOpen(true);
    if (fileRef.current) fileRef.current.value = "";
  };

  const confirmUpload = async (filesToUpload: File[]) => {
    if (filesToUpload.length === 0) {
      setReviewOpen(false);
      return;
    }
    setReviewOpen(false);
    setUploading(true);
    try {
      await uploadStudioMedia(filesToUpload[0], {});
      toast({ title: "Image uploaded" });
      load();
    } catch (err: any) {
      toast({ title: "Upload failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setUploading(false);
    }
  };

  const togglePrimary = async (m: StudioMedia) => {
    try {
      await adminStudioApi.updateMedia(m.id, { isPrimary: !m.isPrimary });
      load();
    } catch (err: any) {
      toast({ title: "Update failed", description: formatApiErrorMessage(err), variant: "destructive" });
    }
  };

  const saveLink = async () => {
    if (!linkTarget || !linkForm.targetId) return;
    setSavingLink(true);
    try {
      if (linkForm.type === "design") {
        await adminStudioApi.linkMediaToDesign(linkTarget.id, linkForm.targetId, linkForm.displayOrder);
      } else {
        await adminStudioApi.linkMediaToMaterial(
          linkTarget.id,
          linkForm.targetId,
          linkForm.displayOrder,
          linkForm.variantId || undefined
        );
      }
      toast({ title: "Media linked" });
      setLinkDialog(false);
      setLinkTarget(null);
    } catch (err: any) {
      toast({ title: "Link failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSavingLink(false);
    }
  };

  // Load variants for a material when selected for linking
  const loadMaterialVariants = async (materialId: string) => {
    if (materialVariants[materialId]) return;
    try {
      const detail = await adminStudioApi.getMaterial(materialId);
      setMaterialVariants((prev) => ({ ...prev, [materialId]: detail.variants ?? [] }));
    } catch {
      setMaterialVariants((prev) => ({ ...prev, [materialId]: [] }));
    }
  };

  const deleteMedia = async (m: StudioMedia) => {
    try {
      await adminStudioApi.deleteMedia(m.id);
      toast({ title: "Media deleted" });
      load();
    } catch (err: any) {
      toast({ title: "Delete failed", description: formatApiErrorMessage(err), variant: "destructive" });
    }
  };

  // Helper to show link status in the media card
  const linkStatus = (m: StudioMedia) => {
    // The list endpoint doesn't include links — would need a detail endpoint.
    // For now, we just show that the item can be linked. Future: show existing links.
    return null;
  };

  const [cleaningUp, setCleaningUp] = useState(false);
  const cleanupMissing = async () => {
    setCleaningUp(true);
    try {
      const res: any = await adminStudioApi.cleanupMissingMedia();
      const removed = res?.removed ?? 0;
      toast({
        title: removed > 0 ? `Removed ${removed} broken media item${removed === 1 ? "" : "s"}` : "All media files are intact",
        description: removed > 0 ? "Entries whose files were missing from storage were deleted." : undefined,
      });
      load();
    } catch (err: any) {
      toast({ title: "Cleanup failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setCleaningUp(false);
    }
  };

  // Link dialog — load variants when material type is selected
  useEffect(() => {
    if (linkForm.type === "material" && linkForm.targetId) {
      loadMaterialVariants(linkForm.targetId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkForm.type, linkForm.targetId]);

  const mediaTypeName = (id: string) =>
    lookups?.mediaTypes.find((t: any) => t.id === id)?.typeName ??
    lookups?.mediaTypes.find((t: any) => t.id === id)?.typeCode ??
    "—";

  const filtered = filterType === "all" ? media : media.filter((m) => m.mediaTypeId === filterType);

  return (
    <div className="min-h-screen bg-[#FBF7F4] dark:bg-background">
      <SEO title="Studio Media | Admin" />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-24 sm:pt-28 pb-16">
        <AdminNav />
        <StudioAdminNav className="mt-3" />
        <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div>
            <h1 className="font-serif text-2xl text-[#3E2F2A] dark:text-foreground">Studio Media</h1>
            <p className="text-sm text-[#756861] dark:text-muted-foreground mt-1">
              Preview images for base designs and materials. Upload, link, and mark primary.
            </p>
          </div>
          <div className="flex items-center gap-2 self-start">
            <Select value={filterType} onValueChange={setFilterType}>
              <SelectTrigger className="w-36"><SelectValue placeholder="All types" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                {(lookups?.mediaTypes ?? []).map((t: any) => (
                  <SelectItem key={t.id} value={t.id}>{t.typeName || t.typeCode}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" onClick={cleanupMissing} disabled={cleaningUp} className="border-[#E6D8D0] dark:border-border">
              {cleaningUp ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Trash2 className="w-4 h-4 mr-2" />}
              Clean up missing
            </Button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleUpload} />
            <Button onClick={() => fileRef.current?.click()} disabled={uploading} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              {uploading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Plus className="w-4 h-4 mr-2" />}
              Upload image
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-[#B66F72]" /></div>
        ) : filtered.length === 0 ? (
          <Card className="border-[#E6D8D0] dark:border-border"><CardContent className="p-10 text-center text-sm text-[#756861]">No media uploaded yet.</CardContent></Card>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {filtered.map((m) => (
              <Card key={m.id} className="border-[#E6D8D0] dark:border-border bg-white dark:bg-card overflow-hidden">
                <div className="aspect-square bg-[#F6EFEA] dark:bg-muted relative">
                  <div className="w-full h-full flex items-center justify-center"><ImageIcon className="w-8 h-8 text-[#D8C4BC]" /></div>
                  {m.storageUrl && (
                    <img
                      src={getAssetUrl(m.storageUrl)}
                      alt={m.altText ?? ""}
                      className="absolute inset-0 w-full h-full object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = "none";
                      }}
                    />
                  )}
                  {m.isPrimary && (
                    <Badge className="absolute top-2 left-2 text-[10px] bg-[#B66F72] text-white border-0">
                      <Star className="w-3 h-3 mr-1" /> Primary
                    </Badge>
                  )}
                </div>
                <CardContent className="p-3">
                  <p className="text-xs text-[#756861] truncate">{m.altText || "Untitled"}</p>
                  <p className="text-[10px] text-[#756861]/70 mt-0.5">{mediaTypeName(m.mediaTypeId)}</p>
                  <div className="flex items-center justify-between mt-2">
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => togglePrimary(m)} title={m.isPrimary ? "Unset primary" : "Set primary"}>
                        <Star className={`w-3.5 h-3.5 ${m.isPrimary ? "text-[#B66F72] fill-[#B66F72]" : "text-[#D8C4BC]"}`} />
                      </Button>
                      <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => { setLinkTarget(m); setLinkForm({ type: "design", targetId: "", variantId: "", displayOrder: 0 }); setLinkDialog(true); }} title="Link to design/material">
                        <Link2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                    <Button variant="ghost" size="sm" className="h-7 px-2" onClick={() => deleteMedia(m)}>
                      <Trash2 className="w-3.5 h-3.5 text-red-500" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      {/* Link dialog */}
      <Dialog open={linkDialog} onOpenChange={setLinkDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Link media</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Link to</Label>
              <Select value={linkForm.type} onValueChange={(v) => setLinkForm({ ...linkForm, type: v as any, targetId: "", variantId: "" })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="design">Base design</SelectItem>
                  <SelectItem value="material">Material (or variant)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>{linkForm.type === "design" ? "Base design" : "Material"} *</Label>
              <Select value={linkForm.targetId} onValueChange={(v) => setLinkForm({ ...linkForm, targetId: v, variantId: "" })}>
                <SelectTrigger><SelectValue placeholder="Select…" /></SelectTrigger>
                <SelectContent>
                  {(linkForm.type === "design" ? designs : materials).map((x: any) => (
                    <SelectItem key={x.id} value={x.id}>{x.designName || x.materialName || x.designCode || x.materialCode}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {linkForm.type === "material" && linkForm.targetId && (
              <div>
                <Label>Variant (optional — link to this specific variant only)</Label>
                <Select
                  value={linkForm.variantId || "__all__"}
                  onValueChange={(v) => setLinkForm({ ...linkForm, variantId: v === "__all__" ? "" : v })}
                >
                  <SelectTrigger><SelectValue placeholder="Any variant (material-level link)" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">Material-level (all variants)</SelectItem>
                    {(materialVariants[linkForm.targetId] ?? []).map((v: any) => (
                      <SelectItem key={v.id} value={v.id}>{v.variantName || v.variantSku || "Variant"}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[10px] text-[#756861]/80 mt-1">
                  Leave empty to link to the material (all variants see this image). Select a variant to associate this image with that specific variant only.
                </p>
              </div>
            )}
            <div><Label>Display order</Label><Input type="number" min={0} value={linkForm.displayOrder} onChange={(e) => setLinkForm({ ...linkForm, displayOrder: Number(e.target.value) })} /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLinkDialog(false)}>Cancel</Button>
            <Button onClick={saveLink} disabled={savingLink || !linkForm.targetId} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              {savingLink && <Loader2 className="w-4 h-4 animate-spin mr-2" />}Link
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ImageOptimizationReview
        open={reviewOpen}
        items={reviewItems}
        uploading={uploading}
        onConfirm={confirmUpload}
        onCancel={() => setReviewOpen(false)}
      />

      <Footer />
    </div>
  );
}
