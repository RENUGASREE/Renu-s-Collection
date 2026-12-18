import { useEffect, useState } from "react";
import { useSessionState } from "@/hooks/useSessionState";
import Footer from "@/components/footer";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import ImageUploadField from "@/components/ImageUploadField";
import { useToast } from "@/hooks/use-toast";
import { formatApiErrorMessage, getAssetUrl } from "@/lib/queryClient";
import { adminStudioApi, type StudioCategory, type StudioCategoryStatus, type StudioCategoryMaterial, type StudioMaterial, type StudioLookups } from "@/lib/studioApi";
import { Plus, Pencil, Trash2, Loader2, FolderTree, ChevronRight, Layers, Settings2, Package } from "lucide-react";

const EMPTY_FORM = {
  name: "",
  slug: "",
  parentId: "",
  description: "",
  coverImageUrl: "",
  displayOrder: 0,
  status: "published" as StudioCategoryStatus,
  isActive: true,
  // Construction profile (root categories only — subcategories inherit).
  componentRoleId: "",
  baseMaterialType: "",
  layoutType: "",
  closureConfig: "",
  defaultMetalFinish: "",
  allowedMetalFinishes: "",
  endLoopsInsideCoil: false,
  leftExtensionEnabled: false,
  leftExtensionLengthMm: 30,
  rightExtensionEnabled: false,
  rightExtensionLengthMm: 30,
};

interface MaterialDraft {
  materialId: string;
  requiredQuantity: number;
  unitId: string;
  isOptional: boolean;
  positionOrder: number;
  selectionPolicy: "customer_selects" | "seller_random";
}
const EMPTY_MAT: MaterialDraft = {
  materialId: "",
  requiredQuantity: 1,
  unitId: "",
  isOptional: false,
  positionOrder: 0,
  selectionPolicy: "customer_selects",
};

const STATUS_META: Record<StudioCategoryStatus, { label: string; className: string }> = {
  published: { label: "Published", className: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" },
  coming_soon: { label: "Coming Soon", className: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300" },
  draft: { label: "Draft", className: "bg-muted text-muted-foreground" },
};

function slugify(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export default function AdminStudioCategories() {
  const { toast } = useToast();
  const [tree, setTree] = useState<StudioCategory[]>([]);
  const [flat, setFlat] = useState<StudioCategory[]>([]);
  const [loading, setLoading] = useState(true);

  const [dialogOpen, setDialogOpen] = useSessionState("studio-categories:dialogOpen", false);
  const [editing, setEditing] = useSessionState<StudioCategory | null>("studio-categories:editing", null);
  const [form, setForm] = useSessionState<any>("studio-categories:form", EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  // Construction profile lookups + permitted-materials editor state.
  const [lookups, setLookups] = useState<StudioLookups | null>(null);
  const [allMaterials, setAllMaterials] = useState<StudioMaterial[]>([]);
  const [matDialogCat, setMatDialogCat] = useState<StudioCategory | null>(null);
  const [catMaterials, setCatMaterials] = useState<StudioCategoryMaterial[]>([]);
  const [matDrafts, setMatDrafts] = useState<MaterialDraft[]>([]);
  const [savingMats, setSavingMats] = useState(false);
  const [matLoading, setMatLoading] = useState(false);

  const load = async () => {
    try {
      setLoading(true);
      const [t, f, l, mats] = await Promise.all([
        adminStudioApi.listCategories({ tree: true }),
        adminStudioApi.listCategories(),
        adminStudioApi.getLookups().catch(() => null),
        adminStudioApi.listMaterials().catch(() => [] as StudioMaterial[]),
      ]);
      setTree(Array.isArray(t) ? t : []);
      setFlat(Array.isArray(f) ? f : []);
      setLookups(l);
      setAllMaterials(Array.isArray(mats) ? mats : []);
    } catch (err: any) {
      toast({ title: "Failed to load categories", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openCreate = (parentId?: string) => {
    setEditing(null);
    setForm({ ...EMPTY_FORM, parentId: parentId ?? "", displayOrder: flat.length + 1 });
    setDialogOpen(true);
  };

  const openEdit = (c: StudioCategory) => {
    setEditing(c);
    const cfg = (c.assemblyConfig ?? {}) as Record<string, any>;
    const left = (cfg.leftExtension ?? {}) as Record<string, any>;
    const right = (cfg.rightExtension ?? {}) as Record<string, any>;
    setForm({
      name: c.name,
      slug: c.slug,
      parentId: c.parentId ?? "",
      description: c.description ?? "",
      coverImageUrl: c.coverImageUrl ?? "",
      displayOrder: c.displayOrder ?? 0,
      status: c.status ?? "published",
      isActive: c.isActive,
      componentRoleId: c.componentRoleId ?? "",
      baseMaterialType: c.baseMaterialType ?? "",
      layoutType: cfg.layoutType ?? "",
      closureConfig: cfg.closureConfig ?? "",
      defaultMetalFinish: cfg.defaultMetalFinish ?? "",
      allowedMetalFinishes: Array.isArray(cfg.allowedMetalFinishes) ? cfg.allowedMetalFinishes.join(", ") : "",
      endLoopsInsideCoil: Boolean(cfg.endLoopsInsideCoil),
      leftExtensionEnabled: Boolean(left.enabled),
      leftExtensionLengthMm: left.lengthMm ?? 30,
      rightExtensionEnabled: Boolean(right.enabled),
      rightExtensionLengthMm: right.lengthMm ?? 30,
    });
    setDialogOpen(true);
  };

  const openMaterials = async (c: StudioCategory) => {
    setMatDialogCat(c);
    setMatLoading(true);
    try {
      const mats = await adminStudioApi.listCategoryMaterials(c.id);
      setCatMaterials(Array.isArray(mats) ? mats : []);
      setMatDrafts(
        (Array.isArray(mats) ? mats : []).map((m, i) => ({
          materialId: m.materialId,
          requiredQuantity: m.requiredQuantity,
          unitId: m.unitId,
          isOptional: m.isOptional,
          positionOrder: m.positionOrder ?? i,
          selectionPolicy: m.selectionPolicy ?? "customer_selects",
        }))
      );
    } catch (err: any) {
      toast({ title: "Failed to load materials", description: formatApiErrorMessage(err), variant: "destructive" });
      setMatDialogCat(null);
    } finally {
      setMatLoading(false);
    }
  };

  const saveMaterials = async () => {
    if (!matDialogCat) return;
    const invalid = matDrafts.find((d) => !d.materialId || !d.unitId || !(Number(d.requiredQuantity) > 0));
    if (invalid) {
      toast({ title: "Each material needs a material, unit and positive quantity", variant: "destructive" });
      return;
    }
    setSavingMats(true);
    try {
      await adminStudioApi.replaceCategoryMaterials(
        matDialogCat.id,
        matDrafts.map((d, i) => ({
          materialId: d.materialId,
          requiredQuantity: Number(d.requiredQuantity),
          unitId: d.unitId,
          isOptional: d.isOptional,
          positionOrder: d.positionOrder ?? i,
          selectionPolicy: d.selectionPolicy,
        }))
      );
      toast({ title: "Permitted materials saved" });
      setMatDialogCat(null);
    } catch (err: any) {
      toast({ title: "Save failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSavingMats(false);
    }
  };

  const save = async () => {
    if (!form.name.trim() || !form.slug.trim()) {
      toast({ title: "Name and slug are required", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const isRoot = !form.parentId;
      const body: Record<string, any> = {
        name: form.name.trim(),
        slug: form.slug.trim().toLowerCase(),
        parentId: form.parentId || null,
        description: form.description.trim() || null,
        coverImageUrl: form.coverImageUrl || null,
        displayOrder: Number(form.displayOrder) || 0,
        status: form.status,
        isActive: form.isActive,
      };
      if (isRoot) {
        const allowedFinishes = form.allowedMetalFinishes
          .split(",")
          .map((s: string) => s.trim().toUpperCase())
          .filter(Boolean);
        body.componentRoleId = form.componentRoleId || null;
        body.baseMaterialType = form.baseMaterialType.trim() || null;
        body.assemblyConfig = {
          layoutType: form.layoutType || null,
          closureConfig: form.closureConfig || null,
          defaultMetalFinish: form.defaultMetalFinish || null,
          allowedMetalFinishes: allowedFinishes.length ? allowedFinishes : null,
          endLoopsInsideCoil: form.endLoopsInsideCoil,
          leftExtension: form.leftExtensionEnabled
            ? { enabled: true, lengthMm: Number(form.leftExtensionLengthMm) || 30 }
            : { enabled: false },
          rightExtension: form.rightExtensionEnabled
            ? { enabled: true, lengthMm: Number(form.rightExtensionLengthMm) || 30 }
            : { enabled: false },
        };
      }
      if (editing) {
        await adminStudioApi.updateCategory(editing.id, body);
        toast({ title: "Category updated" });
      } else {
        await adminStudioApi.createCategory(body);
        toast({ title: "Category created" });
      }
      setDialogOpen(false);
      load();
    } catch (err: any) {
      toast({ title: "Save failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (c: StudioCategory) => {
    if (!window.confirm(`Delete "${c.name}"? This fails if it has subcategories or linked designs.`)) return;
    try {
      await adminStudioApi.deleteCategory(c.id);
      toast({ title: "Category deleted" });
      load();
    } catch (err: any) {
      toast({ title: "Delete failed", description: formatApiErrorMessage(err), variant: "destructive" });
    }
  };

  // Candidates for the parent picker: everything except the node being edited
  // and its descendants (server also rejects cycles).
  const descendantIds = (root: StudioCategory): Set<string> => {
    const ids = new Set<string>([root.id]);
    const walk = (n: StudioCategory) => {
      for (const s of n.subcategories ?? []) {
        ids.add(s.id);
        walk(s);
      }
    };
    walk(root);
    return ids;
  };
  const excludedParentIds = editing ? descendantIds(editing) : new Set<string>();
  const parentOptions = flat.filter((c) => !excludedParentIds.has(c.id));
  const parentLabel = (c: StudioCategory) => {
    const root = c.parentId ? flat.find((p) => p.id === c.parentId) : null;
    return root ? `${root.name} → ${c.name}` : c.name;
  };

  const renderNode = (node: StudioCategory, depth = 0) => {
    const status = STATUS_META[node.status] ?? STATUS_META.published;
    return (
      <div key={node.id} className="space-y-1">
        <div className={`flex items-center justify-between gap-2 p-3 rounded-xl border border-[#E6D8D0] dark:border-border ${depth === 0 ? "bg-white dark:bg-card" : "bg-[#FBF7F3] dark:bg-card/60 ml-6"}`}>
          <div className="flex items-center gap-2.5 min-w-0">
            {node.coverImageUrl ? (
              <img src={getAssetUrl(node.coverImageUrl)} alt="" className="w-12 h-12 rounded-lg object-cover border border-[#E6D8D0] shrink-0" />
            ) : (
              <div className="w-12 h-12 rounded-lg bg-muted flex items-center justify-center shrink-0">
                {depth === 0 ? <Layers className="w-5 h-5 text-muted-foreground" /> : <ChevronRight className="w-5 h-5 text-muted-foreground" />}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-medium text-[#3E2F2A] dark:text-foreground truncate">{node.name}</span>
                <Badge className={`${status.className} text-[10px] border-0`}>{status.label}</Badge>
                {!node.isActive && <Badge variant="outline" className="text-[10px]">Inactive</Badge>}
              </div>
              <div className="text-[11px] text-muted-foreground font-mono">
                /{node.slug}{(node.designCount ?? 0) > 0 ? ` · ${node.designCount} design${node.designCount === 1 ? "" : "s"}` : ""}
                {depth === 0 && node.componentRoleId ? " · profile set" : ""}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <Button type="button" variant="ghost" size="sm" onClick={() => openCreate(node.id)} className="h-7 text-xs text-[#B66F72] hover:bg-[#B66F72]/10">
              <Plus className="w-3.5 h-3.5 mr-1" /> Subcategory
            </Button>
            {depth === 0 && (
              <>
                <Button type="button" variant="ghost" size="sm" onClick={() => openMaterials(node)} className="h-7 text-xs text-[#B66F72] hover:bg-[#B66F72]/10" title="Permitted materials">
                  <Package className="w-3.5 h-3.5 mr-1" /> Materials
                </Button>
                <Button type="button" variant="ghost" size="sm" onClick={() => openEdit(node)} className="h-7 w-7 p-0" title="Edit profile">
                  <Settings2 className="w-3.5 h-3.5" />
                </Button>
              </>
            )}
            <Button type="button" variant="ghost" size="sm" onClick={() => openEdit(node)} className="h-7 w-7 p-0" title="Edit">
              <Pencil className="w-3.5 h-3.5" />
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => remove(node)} className="h-7 w-7 p-0 text-rose-600 hover:bg-rose-50" title="Delete">
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
        {(node.subcategories ?? []).map((sub) => renderNode(sub, depth + 1))}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#FBF7F4] dark:bg-background">
      <SEO title="Studio Categories | Studio Admin" />
      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-24 sm:pt-28 pb-16">
        <AdminNav />
        <StudioAdminNav className="mt-3" />

        <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div>
            <h1 className="font-serif text-2xl text-[#3E2F2A] dark:text-foreground flex items-center gap-2">
              <FolderTree className="w-6 h-6 text-[#B66F72]" /> Studio Categories
            </h1>
            <p className="text-sm text-[#756861] dark:text-muted-foreground mt-1">
              Organize base designs into categories and subcategories. Link designs from the Designs page.
            </p>
          </div>
          <Button onClick={() => openCreate()} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white self-start">
            <Plus className="w-4 h-4 mr-2" /> New Category
          </Button>
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-6 h-6 animate-spin text-[#B66F72]" />
          </div>
        ) : tree.length === 0 ? (
          <div className="border border-dashed border-[#E6D8D0] rounded-2xl p-10 text-center bg-white dark:bg-card">
            <FolderTree className="w-10 h-10 text-muted-foreground mx-auto mb-3 opacity-60" />
            <p className="text-sm text-[#756861] dark:text-muted-foreground">No categories yet. Create your first one, then link designs to it.</p>
            <Button onClick={() => openCreate()} variant="outline" size="sm" className="mt-4">Create First Category</Button>
          </div>
        ) : (
          <div className="space-y-2">{tree.map((root) => renderNode(root, 0))}</div>
        )}
      </div>
      <Footer />

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Category" : "New Category"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Name *</Label>
                <Input
                  value={form.name}
                  onChange={(e) => {
                    const name = e.target.value;
                    setForm({ ...form, name, slug: form.slug || slugify(name) });
                  }}
                  placeholder="e.g. Memory Wire Bracelets"
                />
              </div>
              <div>
                <Label>Slug *</Label>
                <Input value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="memory-wire" className="font-mono" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Parent category</Label>
                <Select
                  value={form.parentId || "__root__"}
                  onValueChange={(v) => setForm({ ...form, parentId: v === "__root__" ? "" : v })}
                >
                  <SelectTrigger><SelectValue placeholder="Top level" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__root__">Top level (root category)</SelectItem>
                    {parentOptions.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{parentLabel(c)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground mt-1">Leave empty for a root category; pick one to make this a subcategory.</p>
              </div>
              <div>
                <Label>Display order</Label>
                <Input type="number" value={form.displayOrder} onChange={(e) => setForm({ ...form, displayOrder: e.target.value })} />
              </div>
            </div>

            <div>
              <Label>Description</Label>
              <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} placeholder="Optional" />
            </div>

            <ImageUploadField
              label="Cover image"
              profile="category"
              nameHint={form.name}
              value={form.coverImageUrl}
              onChange={(url) => setForm({ ...form, coverImageUrl: url })}
              placeholder="e.g. /assets/... or https://..."
              helpText="Category cover shown in admin and storefront listings (1:1 ratio recommended)"
            />

            <div className="grid grid-cols-2 gap-3 items-end">
              <div>
                <Label>Status</Label>
                <Select value={form.status} onValueChange={(v) => setForm({ ...form, status: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="published">Published</SelectItem>
                    <SelectItem value="coming_soon">Coming Soon</SelectItem>
                    <SelectItem value="draft">Draft (unpublished)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center gap-2 pb-1">
                <Switch checked={form.isActive} onCheckedChange={(v) => setForm({ ...form, isActive: v })} />
                <Label>Active</Label>
              </div>
            </div>

            {!form.parentId && (
              <div className="rounded-xl border border-[#E6D8D0] dark:border-border p-3 space-y-3">
                <div>
                  <p className="text-xs font-semibold text-[#3E2F2A] dark:text-foreground uppercase tracking-wide">Construction Profile</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Replaces the old Construction Method — defines how designs in this category are built. Subcategories inherit this profile.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <Label>Component role</Label>
                    <Select value={form.componentRoleId || "__none__"} onValueChange={(v) => setForm({ ...form, componentRoleId: v === "__none__" ? "" : v })}>
                      <SelectTrigger><SelectValue placeholder="None" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">None</SelectItem>
                        {(lookups?.componentRoles ?? []).map((r) => (
                          <SelectItem key={r.id} value={r.id}>{r.roleName || r.roleCode}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="min-w-0">
                    <Label>Base material type</Label>
                    <Select value={form.baseMaterialType || "__none__"} onValueChange={(v) => setForm({ ...form, baseMaterialType: v === "__none__" ? "" : v })}>
                      <SelectTrigger><SelectValue placeholder="None" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="__none__">None</SelectItem>
                        {(lookups?.materialTypes ?? []).map((t) => (
                          <SelectItem key={t.id} value={t.typeCode ?? t.id}>{t.typeName ?? t.typeCode}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <Label>Layout type</Label>
                    <Input value={form.layoutType} onChange={(e) => setForm({ ...form, layoutType: e.target.value })} placeholder="e.g. bracelet" />
                  </div>
                  <div className="min-w-0">
                    <Label>Closure config</Label>
                    <Input value={form.closureConfig} onChange={(e) => setForm({ ...form, closureConfig: e.target.value })} placeholder="e.g. clasp" />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <Label>Default metal finish</Label>
                    <Input value={form.defaultMetalFinish} onChange={(e) => setForm({ ...form, defaultMetalFinish: e.target.value })} placeholder="e.g. SILVER" />
                  </div>
                  <div className="min-w-0">
                    <Label>Allowed finishes (comma-separated)</Label>
                    <Input value={form.allowedMetalFinishes} onChange={(e) => setForm({ ...form, allowedMetalFinishes: e.target.value })} placeholder="SILVER, GOLD" />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Switch checked={form.endLoopsInsideCoil} onCheckedChange={(v) => setForm({ ...form, endLoopsInsideCoil: v })} />
                  <Label>End loops inside coil</Label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <Switch checked={form.leftExtensionEnabled} onCheckedChange={(v) => setForm({ ...form, leftExtensionEnabled: v })} />
                    <Label className="shrink-0">Left extension</Label>
                    {form.leftExtensionEnabled && (
                      <Input type="number" className="w-20 shrink-0" value={form.leftExtensionLengthMm} onChange={(e) => setForm({ ...form, leftExtensionLengthMm: e.target.value })} />
                    )}
                  </div>
                  <div className="flex items-center gap-2 min-w-0">
                    <Switch checked={form.rightExtensionEnabled} onCheckedChange={(v) => setForm({ ...form, rightExtensionEnabled: v })} />
                    <Label className="shrink-0">Right extension</Label>
                    {form.rightExtensionEnabled && (
                      <Input type="number" className="w-20 shrink-0" value={form.rightExtensionLengthMm} onChange={(e) => setForm({ ...form, rightExtensionLengthMm: e.target.value })} />
                    )}
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Permitted materials are managed via the <Package className="w-3 h-3 inline" /> Materials button on the category row.
                </p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={save} disabled={saving} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              {saving && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              {editing ? "Save changes" : "Create category"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Permitted materials dialog — replaces construction method material requirements */}
      <Dialog open={!!matDialogCat} onOpenChange={(o) => { if (!o) setMatDialogCat(null); }}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Permitted Materials — {matDialogCat?.name}</DialogTitle>
          </DialogHeader>
          {matLoading ? (
            <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-[#B66F72]" /></div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground">
                Materials customers may pick for components in this category. Empty list = all active materials allowed.
              </p>
              {matDrafts.length === 0 && (
                <p className="text-sm text-muted-foreground border border-dashed border-[#E6D8D0] rounded-lg p-4 text-center">
                  No permitted materials configured — all materials are allowed.
                </p>
              )}
              {matDrafts.map((d, i) => (
                <div key={i} className="rounded-lg border border-[#E6D8D0] dark:border-border p-3 space-y-2">
                  <div className="grid grid-cols-12 gap-2 items-end">
                    <div className="col-span-5 min-w-0">
                      <Label className="text-xs">Material</Label>
                      <Select value={d.materialId} onValueChange={(v) => setMatDrafts(matDrafts.map((x, j) => j === i ? { ...x, materialId: v } : x))}>
                        <SelectTrigger><SelectValue placeholder="Select material" /></SelectTrigger>
                        <SelectContent>
                          {allMaterials.filter((m) => m.isActive !== false).map((m) => (
                            <SelectItem key={m.id} value={m.id}>{m.materialName}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-2 min-w-0">
                      <Label className="text-xs">Qty</Label>
                      <Input type="number" min={0} step="any" value={d.requiredQuantity} onChange={(e) => setMatDrafts(matDrafts.map((x, j) => j === i ? { ...x, requiredQuantity: Number(e.target.value) } : x))} />
                    </div>
                    <div className="col-span-2 min-w-0">
                      <Label className="text-xs">Unit</Label>
                      <Select value={d.unitId} onValueChange={(v) => setMatDrafts(matDrafts.map((x, j) => j === i ? { ...x, unitId: v } : x))}>
                        <SelectTrigger><SelectValue placeholder="Unit" /></SelectTrigger>
                        <SelectContent>
                          {(lookups?.units ?? []).map((u) => (
                            <SelectItem key={u.id} value={u.id}>{u.unitName || u.unitCode}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-2 min-w-0">
                      <Label className="text-xs">Policy</Label>
                      <Select value={d.selectionPolicy} onValueChange={(v) => setMatDrafts(matDrafts.map((x, j) => j === i ? { ...x, selectionPolicy: v as MaterialDraft["selectionPolicy"] } : x))}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="customer_selects">Customer picks</SelectItem>
                          <SelectItem value="seller_random">Seller random</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="col-span-1 min-w-0 flex justify-end">
                      <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0 text-rose-600" onClick={() => setMatDrafts(matDrafts.filter((_, j) => j !== i))}>
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="flex items-center gap-2">
                      <Switch checked={d.isOptional} onCheckedChange={(v) => setMatDrafts(matDrafts.map((x, j) => j === i ? { ...x, isOptional: v } : x))} />
                      <Label className="text-xs">Optional</Label>
                    </div>
                    <div className="flex items-center gap-2">
                      <Label className="text-xs">Position</Label>
                      <Input type="number" className="w-20 h-8" value={d.positionOrder} onChange={(e) => setMatDrafts(matDrafts.map((x, j) => j === i ? { ...x, positionOrder: Number(e.target.value) } : x))} />
                    </div>
                  </div>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setMatDrafts([...matDrafts, { ...EMPTY_MAT, unitId: lookups?.units?.[0]?.id ?? "", positionOrder: matDrafts.length }])}
              >
                <Plus className="w-3.5 h-3.5 mr-1" /> Add material
              </Button>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setMatDialogCat(null)}>Cancel</Button>
            <Button onClick={saveMaterials} disabled={savingMats || matLoading} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              {savingMats && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              Save materials
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
