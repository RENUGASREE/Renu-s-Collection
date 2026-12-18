import React, { useEffect, useMemo, useState } from "react";
import { adminStudioApi, StudioDesignLimitRecord } from "@/lib/studioApi";
import { formatApiErrorMessage } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import AdminNav from "@/components/AdminNav";
import StudioAdminNav from "@/components/StudioAdminNav";
import Footer from "@/components/footer";
import { SEO } from "@/components/SEO";
import { Loader2, Pencil, Trash2, SlidersHorizontal } from "lucide-react";

const inputCls =
  "w-full px-3 py-2 border border-[#E6D8D0] dark:border-border rounded-md bg-white dark:bg-background text-[#342824] dark:text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-[#B66F72]/30";
const labelCls = "text-xs font-medium text-[#756861] dark:text-muted-foreground";

const SCOPE_LABELS: Record<string, string> = {
  family: "Family (e.g. MW, EL)",
  style: "Style (e.g. MW-NOHANG)",
  design: "Design (e.g. MW-NOHANG-GOLD)",
};

interface LimitForm {
  scopeType: "family" | "style" | "design";
  scopeKey: string;
  minBeads: string;
  maxBeads: string;
  maxCharms: string;
  charmCountMode: "total_units" | "distinct_types";
  isActive: boolean;
}

const EMPTY_FORM: LimitForm = {
  scopeType: "style",
  scopeKey: "",
  minBeads: "",
  maxBeads: "",
  maxCharms: "",
  charmCountMode: "total_units",
  isActive: true,
};

export default function AdminStudioLimits() {
  const { toast } = useToast();
  const [limits, setLimits] = useState<StudioDesignLimitRecord[]>([]);
  const [designCodes, setDesignCodes] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<LimitForm>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);

  const fetchAll = async () => {
    try {
      const [limitsRes, designsRes] = await Promise.all([
        adminStudioApi.listDesignLimits(),
        adminStudioApi.listBaseDesigns({ activeOnly: true }).catch(() => [] as any[]),
      ]);
      setLimits(limitsRes ?? []);
      setDesignCodes(
        (designsRes ?? [])
          .map((d: any) => d.designCode)
          .filter((c: any): c is string => typeof c === "string" && !!c)
          .sort()
      );
    } catch (err) {
      toast({ title: "Load failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Design-code tree: family -> style -> [design codes], derived from the
  // active base designs so admins can browse instead of typing scope keys.
  const scopeTree = useMemo(() => {
    const tree = new Map<string, Map<string, string[]>>();
    for (const code of designCodes) {
      const parts = code.split("-").filter(Boolean);
      const family = parts[0] || code;
      const style = parts.length >= 2 ? `${parts[0]}-${parts[1]}` : code;
      if (!tree.has(family)) tree.set(family, new Map());
      const styles = tree.get(family)!;
      if (!styles.has(style)) styles.set(style, []);
      styles.get(style)!.push(code);
    }
    return tree;
  }, [designCodes]);

  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const toggleExpand = (key: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const pickScopeKey = (key: string) => setForm((f) => ({ ...f, scopeKey: key }));

  const startEdit = (l: StudioDesignLimitRecord) => {
    setEditingId(l.id);
    setForm({
      scopeType: l.scopeType,
      scopeKey: l.scopeKey,
      minBeads: l.minBeads != null ? String(l.minBeads) : "",
      maxBeads: l.maxBeads != null ? String(l.maxBeads) : "",
      maxCharms: l.maxCharms != null ? String(l.maxCharms) : "",
      charmCountMode: l.charmCountMode ?? "total_units",
      isActive: l.isActive,
    });
  };

  const save = async () => {
    if (!form.scopeKey.trim()) {
      toast({ title: "Scope required", description: "Pick or type a scope key.", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const body = {
        scopeType: form.scopeType,
        scopeKey: form.scopeKey.trim().toUpperCase(),
        minBeads: form.minBeads === "" ? null : Number(form.minBeads),
        maxBeads: form.maxBeads === "" ? null : Number(form.maxBeads),
        maxCharms: form.maxCharms === "" ? null : Number(form.maxCharms),
        charmCountMode: form.charmCountMode,
        isActive: form.isActive,
      };
      if (editingId) {
        const { scopeType, scopeKey, ...rest } = body;
        await adminStudioApi.updateDesignLimit(editingId, rest);
      } else {
        await adminStudioApi.createDesignLimit(body);
      }
      toast({ title: "Saved", description: `Limits saved for ${body.scopeType} ${body.scopeKey}.` });
      setForm(EMPTY_FORM);
      setEditingId(null);
      await fetchAll();
    } catch (err) {
      toast({ title: "Save failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await adminStudioApi.deleteDesignLimit(id);
      toast({ title: "Deleted" });
      await fetchAll();
    } catch (err) {
      toast({ title: "Delete failed", description: formatApiErrorMessage(err), variant: "destructive" });
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FBF7F3] dark:bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#B66F72]" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FBF7F3] dark:bg-background text-[#342824] dark:text-foreground">
      <SEO title="Design Limits — Studio Admin" noindex />
      <main className="container mx-auto px-4 py-8 pt-24 sm:pt-28 max-w-6xl">
        <AdminNav />
        <StudioAdminNav className="mt-3 mb-6" />

        <div className="flex items-center gap-3 mb-6">
          <div className="p-2.5 rounded-xl bg-[#B66F72]/10 dark:bg-primary/10">
            <SlidersHorizontal className="h-5 w-5 text-[#B66F72] dark:text-primary" />
          </div>
          <div>
            <h1 className="font-playfair text-2xl font-semibold">Design Limits</h1>
            <p className="text-sm text-[#756861] dark:text-muted-foreground">
              Bead and charm caps per design scope. Specific scopes override broader ones —
              e.g. a style rule beats its family, a design rule beats both. Empty fields fall
              back to the broader scope, then to defaults (18–30 beads, 3 charms).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          {/* Form */}
          <Card className="lg:col-span-2 bg-white dark:bg-card border-[#E6D8D0] dark:border-border rounded-2xl h-fit">
            <CardHeader className="pb-3">
              <CardTitle className="font-playfair text-base">
                {editingId ? "Edit limit rule" : "New limit rule"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label className={labelCls}>Scope level</Label>
                <select
                  value={form.scopeType}
                  onChange={(e) => setForm({ ...form, scopeType: e.target.value as LimitForm["scopeType"], scopeKey: "" })}
                  className={inputCls}
                >
                  {Object.entries(SCOPE_LABELS).map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label className={labelCls}>Scope key</Label>
                <Input
                  value={form.scopeKey}
                  onChange={(e) => setForm({ ...form, scopeKey: e.target.value.toUpperCase() })}
                  placeholder={form.scopeType === "family" ? "MW" : form.scopeType === "style" ? "MW-NOHANG" : "MW-NOHANG-GOLD"}
                  className={inputCls}
                />
                {scopeTree.size > 0 && (
                  <div className="rounded-lg border border-[#E6D8D0] dark:border-border max-h-56 overflow-y-auto bg-[#FBF7F3] dark:bg-muted/30">
                    {[...scopeTree.entries()].map(([family, styles]) => {
                      const famKey = `f:${family}`;
                      const famOpen = expanded.has(famKey);
                      // Family scope: the family itself is the selectable key.
                      if (form.scopeType === "family") {
                        return (
                          <button
                            key={family}
                            type="button"
                            onClick={() => pickScopeKey(family)}
                            className={`w-full text-left px-3 py-2 text-xs font-semibold font-mono transition-colors ${
                              form.scopeKey === family
                                ? "bg-[#B66F72]/15 text-[#B66F72]"
                                : "text-[#3E2F2A] dark:text-foreground hover:bg-[#F1E6DF]/60 dark:hover:bg-muted"
                            }`}
                          >
                            {family}
                          </button>
                        );
                      }
                      return (
                        <div key={family}>
                          <button
                            type="button"
                            onClick={() => toggleExpand(famKey)}
                            className="w-full flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#756861] dark:text-muted-foreground hover:bg-[#F1E6DF]/60 dark:hover:bg-muted"
                          >
                            <span className="w-3 text-center">{famOpen ? "▾" : "▸"}</span>
                            <span className="font-mono">{family}</span>
                            <span className="ml-auto text-[10px] font-normal">
                              {styles.size} style{styles.size === 1 ? "" : "s"}
                            </span>
                          </button>
                          {famOpen &&
                            [...styles.entries()].map(([style, designs]) => {
                              const styleKey = `s:${style}`;
                              const styleOpen = expanded.has(styleKey);
                              // Style scope: the style key is selectable; designs are just a count hint.
                              if (form.scopeType === "style") {
                                return (
                                  <button
                                    key={style}
                                    type="button"
                                    onClick={() => pickScopeKey(style)}
                                    className={`w-full text-left pl-8 pr-3 py-1.5 text-xs font-mono transition-colors ${
                                      form.scopeKey === style
                                        ? "bg-[#B66F72]/15 text-[#B66F72] font-semibold"
                                        : "text-[#3E2F2A] dark:text-foreground hover:bg-[#F1E6DF]/60 dark:hover:bg-muted"
                                    }`}
                                  >
                                    {style}
                                    <span className="ml-2 text-[10px] text-[#756861] font-normal">{designs.length} design{designs.length === 1 ? "" : "s"}</span>
                                  </button>
                                );
                              }
                              // Design scope: expand style to reveal each design code.
                              return (
                                <div key={style}>
                                  <button
                                    type="button"
                                    onClick={() => toggleExpand(styleKey)}
                                    className="w-full flex items-center gap-1.5 pl-6 pr-3 py-1.5 text-xs font-mono text-[#756861] dark:text-muted-foreground hover:bg-[#F1E6DF]/60 dark:hover:bg-muted"
                                  >
                                    <span className="w-3 text-center">{styleOpen ? "▾" : "▸"}</span>
                                    {style}
                                    <span className="ml-auto text-[10px]">{designs.length}</span>
                                  </button>
                                  {styleOpen &&
                                    designs.map((design) => (
                                      <button
                                        key={design}
                                        type="button"
                                        onClick={() => pickScopeKey(design)}
                                        className={`w-full text-left pl-12 pr-3 py-1.5 text-xs font-mono transition-colors ${
                                          form.scopeKey === design
                                            ? "bg-[#B66F72]/15 text-[#B66F72] font-semibold"
                                            : "text-[#3E2F2A] dark:text-foreground hover:bg-[#F1E6DF]/60 dark:hover:bg-muted"
                                        }`}
                                      >
                                        {design}
                                      </button>
                                    ))}
                                </div>
                              );
                            })}
                        </div>
                      );
                    })}
                  </div>
                )}
                <p className="text-[11px] text-[#756861] dark:text-muted-foreground">
                  Pick a scope from the tree or type a key manually for designs not yet created.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className={labelCls}>Min beads</Label>
                  <Input type="number" min={1} value={form.minBeads} onChange={(e) => setForm({ ...form, minBeads: e.target.value })} placeholder="18" className={inputCls} />
                </div>
                <div className="space-y-1.5">
                  <Label className={labelCls}>Max beads</Label>
                  <Input type="number" min={1} value={form.maxBeads} onChange={(e) => setForm({ ...form, maxBeads: e.target.value })} placeholder="30" className={inputCls} />
                </div>
                <div className="space-y-1.5">
                  <Label className={labelCls}>Max charms</Label>
                  <Input type="number" min={1} value={form.maxCharms} onChange={(e) => setForm({ ...form, maxCharms: e.target.value })} placeholder="3" className={inputCls} />
                </div>
                <div className="space-y-1.5">
                  <Label className={labelCls}>Charm count mode</Label>
                  <select value={form.charmCountMode} onChange={(e) => setForm({ ...form, charmCountMode: e.target.value as LimitForm["charmCountMode"] })} className={inputCls}>
                    <option value="total_units">Total picks</option>
                    <option value="distinct_types">Distinct types</option>
                  </select>
                </div>
              </div>
              <p className="text-[11px] text-[#756861] dark:text-muted-foreground">
                Leave a field empty to inherit from the broader scope (or the default).
              </p>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} className="w-4 h-4 rounded accent-[#B66F72]" />
                <span className="text-sm font-medium">Active</span>
              </label>
              <div className="flex gap-2 pt-1">
                <Button onClick={save} disabled={saving} className="bg-[#3E2F2A] hover:bg-[#3E2F2A]/90 text-white">
                  {saving && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}
                  {editingId ? "Update" : "Create"}
                </Button>
                {editingId && (
                  <Button variant="outline" onClick={() => { setEditingId(null); setForm(EMPTY_FORM); }}>
                    Cancel
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {/* List */}
          <Card className="lg:col-span-3 bg-white dark:bg-card border-[#E6D8D0] dark:border-border rounded-2xl">
            <CardHeader className="pb-3">
              <CardTitle className="font-playfair text-base flex items-center justify-between">
                Limit rules
                <Badge variant="secondary" className="text-xs">{limits.length}</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {limits.length === 0 ? (
                <p className="text-sm text-[#756861] dark:text-muted-foreground py-6 text-center">
                  No rules yet — every design uses the defaults (18–30 beads, 3 charms).
                </p>
              ) : (
                <div className="space-y-2">
                  {limits.map((l) => (
                    <div key={l.id} className="flex items-center justify-between rounded-xl border border-[#F1E6DF] dark:border-border px-4 py-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Badge className="text-[10px] bg-[#B66F72]/10 text-[#B66F72] border-0 uppercase">{l.scopeType}</Badge>
                          <span className="font-mono text-sm font-semibold text-[#3E2F2A] dark:text-foreground">{l.scopeKey}</span>
                          {!l.isActive && <Badge className="text-[10px] bg-red-100 text-red-700 border-0">Inactive</Badge>}
                        </div>
                        <p className="text-xs text-[#756861] dark:text-muted-foreground mt-1">
                          Beads {l.minBeads ?? "—"}–{l.maxBeads ?? "—"} · Charms ≤ {l.maxCharms ?? "—"} ({l.charmCountMode ?? "inherit"})
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button variant="ghost" size="sm" className="h-8 px-2" onClick={() => startEdit(l)}>
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                        <Button variant="ghost" size="sm" className="h-8 px-2 text-red-500" onClick={() => remove(l.id)}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </main>
      <Footer />
    </div>
  );
}
