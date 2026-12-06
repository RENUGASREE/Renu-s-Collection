import { useEffect, useState } from "react";
import { useSessionState } from "@/hooks/useSessionState";
import Footer from "@/components/footer";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { formatApiErrorMessage } from "@/lib/queryClient";
import { adminStudioApi, type StudioLookups, type StudioMaterial } from "@/lib/studioApi";
import { Plus, Pencil, Loader2, GitMerge, Trash2, Power } from "lucide-react";

const EMPTY_RULE = {
  ruleCode: "",
  ruleName: "",
  description: "",
  behaviorId: "",
  priority: 0,
  isActive: true,
};

export default function AdminStudioCompatibility() {
  const { toast } = useToast();
  const [rules, setRules] = useState<any[]>([]);
  const [lookups, setLookups] = useState<StudioLookups | null>(null);
  const [materials, setMaterials] = useState<StudioMaterial[]>([]);
  const [loading, setLoading] = useState(true);

  const [ruleDialog, setRuleDialog] = useSessionState("studio-compat:ruleDialog", false);
  const [editingRule, setEditingRule] = useSessionState<any>("studio-compat:editingRule", null);
  const [ruleForm, setRuleForm] = useSessionState<any>("studio-compat:ruleForm", EMPTY_RULE);
  const [savingRule, setSavingRule] = useState(false);

  const [matDialog, setMatDialog] = useSessionState("studio-compat:matDialog", false);
  const [matForm, setMatForm] = useSessionState("studio-compat:matForm", { compatibilityRuleId: "", materialId: "", materialGroup: "" });
  const [savingMat, setSavingMat] = useState(false);

  const load = async () => {
    try {
      setLoading(true);
      const [r, l, mats] = await Promise.all([
        adminStudioApi.listCompatibilityRules(),
        adminStudioApi.getLookups(),
        adminStudioApi.listMaterials(),
      ]);
      setRules(Array.isArray(r) ? r : []);
      setLookups(l);
      setMaterials(Array.isArray(mats) ? mats : []);
    } catch (err: any) {
      toast({ title: "Failed to load", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const behaviorName = (id: string) => {
    const b = (lookups?.compatBehaviors ?? []).find((x: any) => x.id === id);
    return b ? (b.behaviorName || b.behaviorCode || b.id.slice(0, 8)) : "—";
  };

  const materialName = (id: string) => materials.find((m) => m.id === id)?.materialName ?? id.slice(0, 8);

  const saveRule = async () => {
    setSavingRule(true);
    try {
      const body = {
        ruleCode: ruleForm.ruleCode,
        ruleName: ruleForm.ruleName,
        description: ruleForm.description || null,
        behaviorId: ruleForm.behaviorId,
        priority: Number(ruleForm.priority) || 0,
        isActive: ruleForm.isActive,
      };
      if (editingRule) {
        await adminStudioApi.updateCompatibilityRule(editingRule.id, body);
      } else {
        await adminStudioApi.createCompatibilityRule(body);
      }
      toast({ title: editingRule ? "Rule updated" : "Rule created" });
      setRuleDialog(false);
      load();
    } catch (err: any) {
      toast({ title: "Save failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSavingRule(false);
    }
  };

  const saveRuleMaterial = async () => {
    setSavingMat(true);
    try {
      await adminStudioApi.addCompatibilityRuleMaterial({
        compatibilityRuleId: matForm.compatibilityRuleId,
        materialId: matForm.materialId,
        materialGroup: matForm.materialGroup || null,
      });
      toast({ title: "Material added to rule" });
      setMatDialog(false);
      setMatForm({ compatibilityRuleId: "", materialId: "", materialGroup: "" });
      load();
    } catch (err: any) {
      toast({ title: "Failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSavingMat(false);
    }
  };

  const removeRuleMaterial = async (linkId: string) => {
    try {
      await adminStudioApi.deleteCompatibilityRuleMaterial(linkId);
      load();
    } catch (err: any) {
      toast({ title: "Delete failed", description: formatApiErrorMessage(err), variant: "destructive" });
    }
  };

  const toggleRuleActive = async (r: any) => {
    try {
      await adminStudioApi.updateCompatibilityRule(r.id, { isActive: !r.isActive });
      toast({ title: r.isActive ? "Rule deactivated" : "Rule activated" });
      load();
    } catch (err: any) {
      toast({ title: "Update failed", description: formatApiErrorMessage(err), variant: "destructive" });
    }
  };

  const deleteRule = async (r: any) => {
    if (!window.confirm(`Delete compatibility rule "${r.ruleName}"? This removes the rule and all its material links permanently.`)) return;
    try {
      await adminStudioApi.deleteCompatibilityRule(r.id);
      toast({ title: "Rule deleted" });
      load();
    } catch (err: any) {
      toast({ title: "Delete failed", description: formatApiErrorMessage(err), variant: "destructive" });
    }
  };

  return (
    <div className="min-h-screen bg-[#FBF7F4] dark:bg-background">
      <SEO title="Compatibility Rules | Studio Admin" />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-24 sm:pt-28 pb-16">
        <AdminNav />
        <StudioAdminNav className="mt-3" />
        <div className="mt-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
          <div>
            <h1 className="font-serif text-2xl text-[#3E2F2A] dark:text-foreground">Compatibility Rules</h1>
            <p className="text-sm text-[#756861] dark:text-muted-foreground mt-1">
              Material combination constraints enforced during design validation.
            </p>
          </div>
          <div className="flex gap-2 self-start">
            <Button variant="outline" onClick={() => { setMatForm({ compatibilityRuleId: rules[0]?.id ?? "", materialId: "", materialGroup: "" }); setMatDialog(true); }} disabled={rules.length === 0}>
              <Plus className="w-4 h-4 mr-2" /> Add material
            </Button>
            <Button onClick={() => { setEditingRule(null); setRuleForm(EMPTY_RULE); setRuleDialog(true); }} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              <Plus className="w-4 h-4 mr-2" /> New Rule
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-[#B66F72]" /></div>
        ) : rules.length === 0 ? (
          <Card className="border-[#E6D8D0] dark:border-border"><CardContent className="p-10 text-center text-sm text-[#756861]">No compatibility rules yet.</CardContent></Card>
        ) : (
          <div className="space-y-3">
            {rules.map((r) => {
              const links = r.materials ?? r.ruleMaterials ?? [];
              return (
                <Card key={r.id} className="border-[#E6D8D0] dark:border-border bg-white dark:bg-card">
                  <CardContent className="p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <GitMerge className="w-4 h-4 text-[#B66F72]" />
                          <span className="font-medium text-[#3E2F2A] dark:text-foreground">{r.ruleName}</span>
                          <Badge variant="secondary" className="text-[10px] bg-[#F1E6DF] text-[#756861] border-0">{r.ruleCode}</Badge>
                          {!r.isActive && <Badge className="text-[10px] bg-red-100 text-red-700 border-0">Inactive</Badge>}
                        </div>
                        <p className="text-xs text-[#756861] mt-0.5">
                          {behaviorName(r.behaviorId)} · priority {r.priority ?? 0}
                          {r.description ? ` · ${r.description}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button variant="ghost" size="sm" onClick={() => { setMatForm({ compatibilityRuleId: r.id, materialId: "", materialGroup: "" }); setMatDialog(true); }}>
                          <Plus className="w-3.5 h-3.5" />
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => { setEditingRule(r); setRuleForm({ ruleCode: r.ruleCode, ruleName: r.ruleName, description: r.description ?? "", behaviorId: r.behaviorId, priority: r.priority ?? 0, isActive: r.isActive }); setRuleDialog(true); }}>
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          title={r.isActive ? "Deactivate rule" : "Activate rule"}
                          onClick={() => toggleRuleActive(r)}
                        >
                          <Power className={`w-3.5 h-3.5 ${r.isActive ? "text-green-600" : "text-[#756861]"}`} />
                        </Button>
                        <Button variant="ghost" size="sm" title="Delete rule permanently" onClick={() => deleteRule(r)}>
                          <Trash2 className="w-3.5 h-3.5 text-red-500" />
                        </Button>
                      </div>
                    </div>
                    {links.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-[#F1E6DF] dark:border-border flex flex-wrap gap-1.5">
                        {links.map((l: any) => (
                          <Badge key={l.id} variant="secondary" className="text-xs bg-[#F6EFEA] text-[#756861] border border-[#E6D8D0] gap-1">
                            {materialName(l.materialId)}{l.materialGroup ? ` (${l.materialGroup})` : ""}
                            <button onClick={() => removeRuleMaterial(l.id)} className="text-red-400 hover:text-red-600">
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </Badge>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Rule dialog */}
      <Dialog open={ruleDialog} onOpenChange={setRuleDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{editingRule ? "Edit Compatibility Rule" : "New Compatibility Rule"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Rule code *</Label><Input value={ruleForm.ruleCode} onChange={(e) => setRuleForm({ ...ruleForm, ruleCode: e.target.value })} /></div>
              <div><Label>Rule name *</Label><Input value={ruleForm.ruleName} onChange={(e) => setRuleForm({ ...ruleForm, ruleName: e.target.value })} /></div>
            </div>
            <div>
              <Label>Behavior *</Label>
              <Select value={ruleForm.behaviorId} onValueChange={(v) => setRuleForm({ ...ruleForm, behaviorId: v })}>
                <SelectTrigger><SelectValue placeholder="Select behavior" /></SelectTrigger>
                <SelectContent>
                  {(lookups?.compatBehaviors ?? []).map((b: any) => (
                    <SelectItem key={b.id} value={b.id}>{b.behaviorName || b.behaviorCode || b.id.slice(0, 8)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div><Label>Priority</Label><Input type="number" value={ruleForm.priority} onChange={(e) => setRuleForm({ ...ruleForm, priority: e.target.value })} /></div>
            <div><Label>Description</Label><Textarea value={ruleForm.description} onChange={(e) => setRuleForm({ ...ruleForm, description: e.target.value })} rows={2} /></div>
            <div className="flex items-center gap-2"><Switch checked={ruleForm.isActive} onCheckedChange={(v) => setRuleForm({ ...ruleForm, isActive: v })} /><Label>Active</Label></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRuleDialog(false)}>Cancel</Button>
            <Button onClick={saveRule} disabled={savingRule || !ruleForm.ruleCode || !ruleForm.ruleName || !ruleForm.behaviorId} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              {savingRule && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              {editingRule ? "Save changes" : "Create rule"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rule material dialog */}
      <Dialog open={matDialog} onOpenChange={setMatDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Add material to rule</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Rule *</Label>
              <Select value={matForm.compatibilityRuleId} onValueChange={(v) => setMatForm({ ...matForm, compatibilityRuleId: v })}>
                <SelectTrigger><SelectValue placeholder="Select rule" /></SelectTrigger>
                <SelectContent>
                  {rules.map((r) => <SelectItem key={r.id} value={r.id}>{r.ruleName}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Material *</Label>
              <Select value={matForm.materialId} onValueChange={(v) => setMatForm({ ...matForm, materialId: v })}>
                <SelectTrigger><SelectValue placeholder="Select material" /></SelectTrigger>
                <SelectContent>
                  {materials.map((m) => <SelectItem key={m.id} value={m.id}>{m.materialName}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div><Label>Material group (optional)</Label><Input value={matForm.materialGroup} onChange={(e) => setMatForm({ ...matForm, materialGroup: e.target.value })} placeholder="e.g. gold-alloys" /></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMatDialog(false)}>Cancel</Button>
            <Button onClick={saveRuleMaterial} disabled={savingMat || !matForm.compatibilityRuleId || !matForm.materialId} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              {savingMat && <Loader2 className="w-4 h-4 animate-spin mr-2" />}Add
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
}
