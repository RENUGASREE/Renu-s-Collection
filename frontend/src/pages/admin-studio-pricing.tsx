import { useEffect, useState } from "react";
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
import { Plus, Pencil, Loader2, IndianRupee, Link2, Filter } from "lucide-react";

const EMPTY_RULE = {
  ruleCode: "",
  ruleName: "",
  description: "",
  behaviorId: "",
  scopeTypeId: "",
  priority: 0,
  isActive: true,
};

const EMPTY_CHARGE = {
  chargeCode: "",
  chargeName: "",
  description: "",
  behaviorId: "",
  chargeValue: 0,
  isTaxable: false,
  isActive: true,
};

const EMPTY_CONDITION = {
  pricingRuleId: "",
  materialId: "",
  conditionType: "",
  conditionValue: "",
};

export default function AdminStudioPricing() {
  const { toast } = useToast();
  const [rules, setRules] = useState<any[]>([]);
  const [charges, setCharges] = useState<any[]>([]);
  const [lookups, setLookups] = useState<StudioLookups | null>(null);
  const [materials, setMaterials] = useState<StudioMaterial[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"rules" | "charges">("rules");

  const [ruleDialog, setRuleDialog] = useState(false);
  const [editingRule, setEditingRule] = useState<any>(null);
  const [ruleForm, setRuleForm] = useState<any>(EMPTY_RULE);
  const [savingRule, setSavingRule] = useState(false);

  const [chargeDialog, setChargeDialog] = useState(false);
  const [editingCharge, setEditingCharge] = useState<any>(null);
  const [chargeForm, setChargeForm] = useState<any>(EMPTY_CHARGE);
  const [savingCharge, setSavingCharge] = useState(false);

  const [linkDialog, setLinkDialog] = useState(false);
  const [linkForm, setLinkForm] = useState({ pricingRuleId: "", chargeId: "" });
  const [savingLink, setSavingLink] = useState(false);

  const [condDialog, setCondDialog] = useState(false);
  const [condForm, setCondForm] = useState<any>(EMPTY_CONDITION);
  const [savingCond, setSavingCond] = useState(false);

  const load = async () => {
    try {
      setLoading(true);
      const [r, c, l, mats] = await Promise.all([
        adminStudioApi.listPricingRules(),
        adminStudioApi.listPricingCharges(),
        adminStudioApi.getLookups(),
        adminStudioApi.listMaterials(),
      ]);
      setRules(Array.isArray(r) ? r : []);
      setCharges(Array.isArray(c) ? c : []);
      setLookups(l);
      setMaterials(Array.isArray(mats) ? mats : []);
    } catch (err: any) {
      toast({ title: "Failed to load pricing", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const nameOf = (list: any[], id: string, keys: string[]) => {
    const item = list.find((x) => x.id === id);
    if (!item) return "—";
    for (const k of keys) if (item[k]) return item[k];
    return id.slice(0, 8);
  };

  const saveRule = async () => {
    setSavingRule(true);
    try {
      const body = {
        ruleCode: ruleForm.ruleCode,
        ruleName: ruleForm.ruleName,
        description: ruleForm.description || null,
        behaviorId: ruleForm.behaviorId,
        scopeTypeId: ruleForm.scopeTypeId,
        priority: Number(ruleForm.priority) || 0,
        isActive: ruleForm.isActive,
      };
      if (editingRule) {
        await adminStudioApi.updatePricingRule(editingRule.id, body);
      } else {
        await adminStudioApi.createPricingRule(body);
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

  const saveCharge = async () => {
    setSavingCharge(true);
    try {
      const body = {
        chargeCode: chargeForm.chargeCode,
        chargeName: chargeForm.chargeName,
        description: chargeForm.description || null,
        behaviorId: chargeForm.behaviorId,
        chargeValue: Number(chargeForm.chargeValue) || 0,
        isTaxable: chargeForm.isTaxable,
        isActive: chargeForm.isActive,
      };
      if (editingCharge) {
        await adminStudioApi.updatePricingCharge(editingCharge.id, body);
      } else {
        await adminStudioApi.createPricingCharge(body);
      }
      toast({ title: editingCharge ? "Charge updated" : "Charge created" });
      setChargeDialog(false);
      load();
    } catch (err: any) {
      toast({ title: "Save failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSavingCharge(false);
    }
  };

  const saveLink = async () => {
    setSavingLink(true);
    try {
      await adminStudioApi.linkRuleCharge(linkForm);
      toast({ title: "Charge linked to rule" });
      setLinkDialog(false);
      setLinkForm({ pricingRuleId: "", chargeId: "" });
    } catch (err: any) {
      toast({ title: "Link failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSavingLink(false);
    }
  };

  const saveCondition = async () => {
    setSavingCond(true);
    try {
      let value: any = condForm.conditionValue;
      if (typeof value === "string" && value.trim() !== "") {
        try { value = JSON.parse(value); } catch { /* keep as string */ }
      } else if (value === "") {
        value = null;
      }
      await adminStudioApi.addRuleCondition({
        pricingRuleId: condForm.pricingRuleId,
        materialId: condForm.materialId || null,
        conditionType: condForm.conditionType,
        conditionValue: value,
      });
      toast({ title: "Condition added" });
      setCondDialog(false);
      setCondForm(EMPTY_CONDITION);
    } catch (err: any) {
      toast({ title: "Failed", description: formatApiErrorMessage(err), variant: "destructive" });
    } finally {
      setSavingCond(false);
    }
  };

  const behaviorName = (id: string) => nameOf(lookups?.ruleBehaviors ?? [], id, ["behaviorName", "behaviorCode"]);
  const chargeBehaviorName = (id: string) => nameOf(lookups?.chargeBehaviors ?? [], id, ["behaviorName", "behaviorCode"]);
  const scopeName = (id: string) => nameOf(lookups?.scopeTypes ?? [], id, ["scopeName", "scopeType", "scopeCode"]);

  return (
    <div className="min-h-screen bg-[#FBF7F4] dark:bg-background">
      <SEO title="Pricing Rules | Studio Admin" />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-24 sm:pt-28 pb-16">
        <AdminNav />
        <StudioAdminNav className="mt-3" />
        <div className="mt-6 mb-6">
          <h1 className="font-serif text-2xl text-[#3E2F2A] dark:text-foreground">Pricing Rules & Charges</h1>
          <p className="text-sm text-[#756861] dark:text-muted-foreground mt-1">
            Making charges and pricing rules applied during server-side price calculation.
          </p>
        </div>

        <div className="flex gap-2 mb-4">
          <Button variant={tab === "rules" ? "default" : "outline"} size="sm" onClick={() => setTab("rules")} className={tab === "rules" ? "bg-[#B66F72] hover:bg-[#A05A5D] text-white" : ""}>
            Pricing Rules ({rules.length})
          </Button>
          <Button variant={tab === "charges" ? "default" : "outline"} size="sm" onClick={() => setTab("charges")} className={tab === "charges" ? "bg-[#B66F72] hover:bg-[#A05A5D] text-white" : ""}>
            Charges ({charges.length})
          </Button>
          <div className="flex-1" />
          {tab === "rules" ? (
            <>
              <Button variant="outline" size="sm" onClick={() => { setLinkForm({ pricingRuleId: "", chargeId: "" }); setLinkDialog(true); }} disabled={rules.length === 0 || charges.length === 0}>
                <Link2 className="w-3.5 h-3.5 mr-1" /> Link charge
              </Button>
              <Button variant="outline" size="sm" onClick={() => { setCondForm(EMPTY_CONDITION); setCondDialog(true); }} disabled={rules.length === 0}>
                <Filter className="w-3.5 h-3.5 mr-1" /> Add condition
              </Button>
              <Button size="sm" onClick={() => { setEditingRule(null); setRuleForm(EMPTY_RULE); setRuleDialog(true); }} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
                <Plus className="w-3.5 h-3.5 mr-1" /> New rule
              </Button>
            </>
          ) : (
            <Button size="sm" onClick={() => { setEditingCharge(null); setChargeForm(EMPTY_CHARGE); setChargeDialog(true); }} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              <Plus className="w-3.5 h-3.5 mr-1" /> New charge
            </Button>
          )}
        </div>

        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-[#B66F72]" /></div>
        ) : tab === "rules" ? (
          rules.length === 0 ? (
            <Card className="border-[#E6D8D0] dark:border-border"><CardContent className="p-10 text-center text-sm text-[#756861]">No pricing rules yet.</CardContent></Card>
          ) : (
            <div className="space-y-2">
              {rules.map((r) => (
                <Card key={r.id} className="border-[#E6D8D0] dark:border-border bg-white dark:bg-card">
                  <CardContent className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-[#3E2F2A] dark:text-foreground">{r.ruleName}</span>
                        <Badge variant="secondary" className="text-[10px] bg-[#F1E6DF] text-[#756861] border-0">{r.ruleCode}</Badge>
                        {!r.isActive && <Badge className="text-[10px] bg-red-100 text-red-700 border-0">Inactive</Badge>}
                      </div>
                      <p className="text-xs text-[#756861] mt-0.5">
                        {behaviorName(r.behaviorId)} · {scopeName(r.scopeTypeId)} · priority {r.priority ?? 0}
                        {r.description ? ` · ${r.description}` : ""}
                      </p>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => { setEditingRule(r); setRuleForm({ ruleCode: r.ruleCode, ruleName: r.ruleName, description: r.description ?? "", behaviorId: r.behaviorId, scopeTypeId: r.scopeTypeId, priority: r.priority ?? 0, isActive: r.isActive }); setRuleDialog(true); }}>
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          )
        ) : charges.length === 0 ? (
          <Card className="border-[#E6D8D0] dark:border-border"><CardContent className="p-10 text-center text-sm text-[#756861]">No pricing charges yet.</CardContent></Card>
        ) : (
          <div className="space-y-2">
            {charges.map((c) => (
              <Card key={c.id} className="border-[#E6D8D0] dark:border-border bg-white dark:bg-card">
                <CardContent className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-medium text-[#3E2F2A] dark:text-foreground">{c.chargeName}</span>
                      <Badge variant="secondary" className="text-[10px] bg-[#F1E6DF] text-[#756861] border-0">{c.chargeCode}</Badge>
                      {c.isTaxable && <Badge className="text-[10px] bg-[#B66F72]/10 text-[#B66F72] border-0">Taxable</Badge>}
                      {!c.isActive && <Badge className="text-[10px] bg-red-100 text-red-700 border-0">Inactive</Badge>}
                    </div>
                    <p className="text-xs text-[#756861] mt-0.5">
                      {chargeBehaviorName(c.behaviorId)} · ₹{Number(c.chargeValue).toLocaleString("en-IN")}
                      {c.description ? ` · ${c.description}` : ""}
                    </p>
                  </div>
                  <Button variant="outline" size="sm" onClick={() => { setEditingCharge(c); setChargeForm({ chargeCode: c.chargeCode, chargeName: c.chargeName, description: c.description ?? "", behaviorId: c.behaviorId, chargeValue: c.chargeValue, isTaxable: c.isTaxable ?? false, isActive: c.isActive }); setChargeDialog(true); }}>
                    <Pencil className="w-3.5 h-3.5" />
                  </Button>
                </CardContent>
              </Card>
              ))}
            </div>
          )
        }
      </div>

      {/* Rule dialog */}
      <Dialog open={ruleDialog} onOpenChange={setRuleDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{editingRule ? "Edit Pricing Rule" : "New Pricing Rule"}</DialogTitle></DialogHeader>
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
                  {(lookups?.ruleBehaviors ?? []).map((b: any) => (
                    <SelectItem key={b.id} value={b.id}>{b.behaviorName || b.behaviorCode}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Scope *</Label>
                <Select value={ruleForm.scopeTypeId} onValueChange={(v) => setRuleForm({ ...ruleForm, scopeTypeId: v })}>
                  <SelectTrigger><SelectValue placeholder="Select scope" /></SelectTrigger>
                  <SelectContent>
                    {(lookups?.scopeTypes ?? []).map((s: any) => (
                      <SelectItem key={s.id} value={s.id}>{s.scopeName || s.scopeType || s.scopeCode}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div><Label>Priority</Label><Input type="number" value={ruleForm.priority} onChange={(e) => setRuleForm({ ...ruleForm, priority: e.target.value })} /></div>
            </div>
            <div><Label>Description</Label><Textarea value={ruleForm.description} onChange={(e) => setRuleForm({ ...ruleForm, description: e.target.value })} rows={2} /></div>
            <div className="flex items-center gap-2"><Switch checked={ruleForm.isActive} onCheckedChange={(v) => setRuleForm({ ...ruleForm, isActive: v })} /><Label>Active</Label></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRuleDialog(false)}>Cancel</Button>
            <Button onClick={saveRule} disabled={savingRule || !ruleForm.ruleCode || !ruleForm.ruleName || !ruleForm.behaviorId || !ruleForm.scopeTypeId} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              {savingRule && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              {editingRule ? "Save changes" : "Create rule"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Charge dialog */}
      <Dialog open={chargeDialog} onOpenChange={setChargeDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{editingCharge ? "Edit Charge" : "New Charge"}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Charge code *</Label><Input value={chargeForm.chargeCode} onChange={(e) => setChargeForm({ ...chargeForm, chargeCode: e.target.value })} /></div>
              <div><Label>Charge name *</Label><Input value={chargeForm.chargeName} onChange={(e) => setChargeForm({ ...chargeForm, chargeName: e.target.value })} /></div>
            </div>
            <div>
              <Label>Behavior *</Label>
              <Select value={chargeForm.behaviorId} onValueChange={(v) => setChargeForm({ ...chargeForm, behaviorId: v })}>
                <SelectTrigger><SelectValue placeholder="Select behavior" /></SelectTrigger>
                <SelectContent>
                  {(lookups?.chargeBehaviors ?? []).map((b: any) => (
                    <SelectItem key={b.id} value={b.id}>{b.behaviorName || b.behaviorCode}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Charge value (₹) *</Label><Input type="number" value={chargeForm.chargeValue} onChange={(e) => setChargeForm({ ...chargeForm, chargeValue: e.target.value })} /></div>
              <div className="flex items-end pb-2"><div className="flex items-center gap-2"><Switch checked={chargeForm.isTaxable} onCheckedChange={(v) => setChargeForm({ ...chargeForm, isTaxable: v })} /><Label>Taxable</Label></div></div>
            </div>
            <div><Label>Description</Label><Textarea value={chargeForm.description} onChange={(e) => setChargeForm({ ...chargeForm, description: e.target.value })} rows={2} /></div>
            <div className="flex items-center gap-2"><Switch checked={chargeForm.isActive} onCheckedChange={(v) => setChargeForm({ ...chargeForm, isActive: v })} /><Label>Active</Label></div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setChargeDialog(false)}>Cancel</Button>
            <Button onClick={saveCharge} disabled={savingCharge || !chargeForm.chargeCode || !chargeForm.chargeName || !chargeForm.behaviorId} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              {savingCharge && <Loader2 className="w-4 h-4 animate-spin mr-2" />}
              {editingCharge ? "Save changes" : "Create charge"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Link dialog */}
      <Dialog open={linkDialog} onOpenChange={setLinkDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Link charge to rule</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Pricing rule *</Label>
              <Select value={linkForm.pricingRuleId} onValueChange={(v) => setLinkForm({ ...linkForm, pricingRuleId: v })}>
                <SelectTrigger><SelectValue placeholder="Select rule" /></SelectTrigger>
                <SelectContent>
                  {rules.map((r) => <SelectItem key={r.id} value={r.id}>{r.ruleName}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Charge *</Label>
              <Select value={linkForm.chargeId} onValueChange={(v) => setLinkForm({ ...linkForm, chargeId: v })}>
                <SelectTrigger><SelectValue placeholder="Select charge" /></SelectTrigger>
                <SelectContent>
                  {charges.map((c) => <SelectItem key={c.id} value={c.id}>{c.chargeName} (₹{Number(c.chargeValue).toLocaleString("en-IN")})</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLinkDialog(false)}>Cancel</Button>
            <Button onClick={saveLink} disabled={savingLink || !linkForm.pricingRuleId || !linkForm.chargeId} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              {savingLink && <Loader2 className="w-4 h-4 animate-spin mr-2" />}Link
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Condition dialog */}
      <Dialog open={condDialog} onOpenChange={setCondDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Add rule condition</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Pricing rule *</Label>
              <Select value={condForm.pricingRuleId} onValueChange={(v) => setCondForm({ ...condForm, pricingRuleId: v })}>
                <SelectTrigger><SelectValue placeholder="Select rule" /></SelectTrigger>
                <SelectContent>
                  {rules.map((r) => <SelectItem key={r.id} value={r.id}>{r.ruleName}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Material (optional)</Label>
              <Select value={condForm.materialId} onValueChange={(v) => setCondForm({ ...condForm, materialId: v })}>
                <SelectTrigger><SelectValue placeholder="Any material" /></SelectTrigger>
                <SelectContent>
                  {materials.map((m) => <SelectItem key={m.id} value={m.id}>{m.materialName}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Condition type *</Label>
              <Select value={condForm.conditionType} onValueChange={(v) => setCondForm({ ...condForm, conditionType: v })}>
                <SelectTrigger><SelectValue placeholder="Select condition type" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="always">Always applies</SelectItem>
                  <SelectItem value="material">Material selected</SelectItem>
                  <SelectItem value="min_quantity">Minimum quantity</SelectItem>
                  <SelectItem value="variant_attribute">Variant attribute match</SelectItem>
                  <SelectItem value="design_category">Design category (e.g. MW, EL)</SelectItem>
                  <SelectItem value="design_subcategory">Design subcategory (e.g. NOHANG, SINGLE, DOUBLE)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Condition value{condForm.conditionType === "design_category" || condForm.conditionType === "design_subcategory" ? ` (${condForm.conditionType === "design_category" ? "category code" : "subcategory code"})` : condForm.conditionType ? " (JSON, optional)" : ""}</Label>
              <Input
                value={condForm.conditionValue}
                onChange={(e) => setCondForm({ ...condForm, conditionValue: e.target.value })}
                placeholder={
                  condForm.conditionType === "design_category" ? '"MW" or "EL"'
                  : condForm.conditionType === "design_subcategory" ? '"NOHANG", "SINGLE" or "DOUBLE"'
                  : condForm.conditionType === "min_quantity" ? '{"min": 2}'
                  : condForm.conditionType === "variant_attribute" ? '{"key":"color","value":"Gold"}'
                  : '{"type":"gold"}'
                }
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCondDialog(false)}>Cancel</Button>
            <Button onClick={saveCondition} disabled={savingCond || !condForm.pricingRuleId || !condForm.conditionType} className="bg-[#B66F72] hover:bg-[#A05A5D] text-white">
              {savingCond && <Loader2 className="w-4 h-4 animate-spin mr-2" />}Add condition
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
}
