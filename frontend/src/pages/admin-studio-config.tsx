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
import { adminStudioApi, type StudioLookups } from "@/lib/studioApi";
import { Plus, Pencil, Loader2, Settings2, Trash2, Power } from "lucide-react";

type TabKey = "types" | "units" | "roles" | "system";

const NONE = "__none__";
const UNIT_TYPES = ["count", "weight", "length", "volume", "time", "other"];

interface TypeForm {
  typeCode: string;
  typeName: string;
  description: string;
  displayOrder: string;
  isActive: boolean;
}
interface UnitForm {
  unitCode: string;
  unitName: string;
  unitType: string;
  baseUnitId: string;
  conversionFactor: string;
  decimalPrecision: string;
  isActive: boolean;
}
interface RoleForm {
  roleCode: string;
  roleName: string;
  description: string;
  defaultUnitId: string;
  isActive: boolean;
}

const EMPTY_TYPE: TypeForm = { typeCode: "", typeName: "", description: "", displayOrder: "", isActive: true };
const EMPTY_UNIT: UnitForm = { unitCode: "", unitName: "", unitType: "count", baseUnitId: NONE, conversionFactor: "", decimalPrecision: "", isActive: true };
const EMPTY_ROLE: RoleForm = { roleCode: "", roleName: "", description: "", defaultUnitId: NONE, isActive: true };

export default function AdminStudioConfig() {
  const { toast } = useToast();
  const [tab, setTab] = useSessionState<TabKey>("studio-config:tab", "types");
  const [lookups, setLookups] = useState<StudioLookups | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [dialogOpen, setDialogOpen] = useSessionState("studio-config:dialogOpen", false);
  const [editingId, setEditingId] = useSessionState<string | null>("studio-config:editingId", null);
  const [typeForm, setTypeForm] = useSessionState<TypeForm>("studio-config:typeForm", EMPTY_TYPE);
  const [unitForm, setUnitForm] = useSessionState<UnitForm>("studio-config:unitForm", EMPTY_UNIT);
  const [roleForm, setRoleForm] = useSessionState<RoleForm>("studio-config:roleForm", EMPTY_ROLE);

  const load = async () => {
    try {
      setLoading(true);
      // Fetch all values including inactive so Admin can reactivate them.
      const l = await adminStudioApi.getLookups();
      setLookups(l);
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

  const fail = (err: any) =>
    toast({ title: "Save failed", description: formatApiErrorMessage(err), variant: "destructive" });

  // Activate/deactivate keeps the record for existing references; hard
  // delete only succeeds when nothing uses it (API returns 409 otherwise).
  const toggleActive = async (row: any) => {
    const active = row.isActive !== false;
    try {
      if (tab === "types") await adminStudioApi.updateMaterialType(row.id, { isActive: !active });
      else if (tab === "units") await adminStudioApi.updateMeasurementUnit(row.id, { isActive: !active });
      else await adminStudioApi.updateComponentRole(row.id, { isActive: !active });
      toast({ title: active ? "Deactivated" : "Activated" });
      await load();
    } catch (err: any) {
      fail(err);
    }
  };

  const deleteRow = async (row: any) => {
    const label = row.typeName ?? row.unitName ?? row.roleName ?? row.typeCode ?? row.unitCode ?? row.roleCode ?? "entry";
    if (!window.confirm(`Permanently delete "${label}"? Only works if nothing references it. To hide it instead, deactivate it.`)) return;
    try {
      if (tab === "types") await adminStudioApi.deleteMaterialType(row.id);
      else if (tab === "units") await adminStudioApi.deleteMeasurementUnit(row.id);
      else await adminStudioApi.deleteComponentRole(row.id);
      toast({ title: "Deleted" });
      await load();
    } catch (err: any) {
      fail(err);
    }
  };

  const openCreate = () => {
    setEditingId(null);
    if (tab === "types") setTypeForm(EMPTY_TYPE);
    if (tab === "units") setUnitForm(EMPTY_UNIT);
    if (tab === "roles") setRoleForm(EMPTY_ROLE);
    setDialogOpen(true);
  };

  const openEdit = (row: any) => {
    setEditingId(row.id);
    if (tab === "types") {
      setTypeForm({
        typeCode: row.typeCode ?? "",
        typeName: row.typeName ?? "",
        description: row.description ?? "",
        displayOrder: row.displayOrder != null ? String(row.displayOrder) : "",
        isActive: row.isActive !== false,
      });
    } else if (tab === "units") {
      setUnitForm({
        unitCode: row.unitCode ?? "",
        unitName: row.unitName ?? "",
        unitType: row.unitType ?? "count",
        baseUnitId: row.baseUnitId ?? NONE,
        conversionFactor: row.conversionFactor != null ? String(row.conversionFactor) : "",
        decimalPrecision: row.decimalPrecision != null ? String(row.decimalPrecision) : "",
        isActive: row.isActive !== false,
      });
    } else {
      setRoleForm({
        roleCode: row.roleCode ?? "",
        roleName: row.roleName ?? "",
        description: row.description ?? "",
        defaultUnitId: row.defaultUnitId ?? NONE,
        isActive: row.isActive !== false,
      });
    }
    setDialogOpen(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      if (tab === "types") {
        const body: any = {
          typeCode: typeForm.typeCode.trim(),
          typeName: typeForm.typeName.trim(),
          description: typeForm.description.trim() || null,
          isActive: typeForm.isActive,
        };
        if (typeForm.displayOrder.trim() !== "") body.displayOrder = parseInt(typeForm.displayOrder, 10);
        if (editingId) await adminStudioApi.updateMaterialType(editingId, body);
        else await adminStudioApi.createMaterialType(body);
      } else if (tab === "units") {
        const body: any = {
          unitCode: unitForm.unitCode.trim(),
          unitName: unitForm.unitName.trim(),
          unitType: unitForm.unitType.trim(),
          isActive: unitForm.isActive,
          baseUnitId: unitForm.baseUnitId === NONE ? null : unitForm.baseUnitId,
        };
        if (unitForm.conversionFactor.trim() !== "") body.conversionFactor = parseFloat(unitForm.conversionFactor);
        if (unitForm.decimalPrecision.trim() !== "") body.decimalPrecision = parseInt(unitForm.decimalPrecision, 10);
        if (editingId) await adminStudioApi.updateMeasurementUnit(editingId, body);
        else await adminStudioApi.createMeasurementUnit(body);
      } else {
        const body: any = {
          roleCode: roleForm.roleCode.trim(),
          roleName: roleForm.roleName.trim(),
          description: roleForm.description.trim() || null,
          isActive: roleForm.isActive,
          defaultUnitId: roleForm.defaultUnitId === NONE ? null : roleForm.defaultUnitId,
        };
        if (editingId) await adminStudioApi.updateComponentRole(editingId, body);
        else await adminStudioApi.createComponentRole(body);
      }
      toast({ title: editingId ? "Updated" : "Created" });
      setDialogOpen(false);
      await load();
    } catch (err: any) {
      fail(err);
    } finally {
      setSaving(false);
    }
  };

  const statusBadge = (active: boolean) =>
    active ? (
      <Badge className="bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300">Active</Badge>
    ) : (
      <Badge variant="secondary">Inactive</Badge>
    );

  const renderRows = (rows: any[], cols: { key: string; label: string }[], codeKey: string, nameKey: string) => (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-[#E6D8D0] dark:border-border text-left text-xs text-[#756861] dark:text-muted-foreground">
            {cols.map((c) => (
              <th key={c.key} className="py-2 pr-4 font-medium">{c.label}</th>
            ))}
            <th className="py-2 pr-4 font-medium">Status</th>
            <th className="py-2 font-medium text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b border-[#F0E6E0] dark:border-border/50">
              {cols.map((c) => (
                <td key={c.key} className="py-2 pr-4 text-[#3E2F2A] dark:text-foreground">
                  {c.key === codeKey || c.key === nameKey ? (
                    <span className={c.key === codeKey ? "font-mono text-xs" : ""}>{String(r[c.key] ?? "—")}</span>
                  ) : (
                    String(r[c.key] ?? "—")
                  )}
                </td>
              ))}
              <td className="py-2 pr-4">{statusBadge(r.isActive !== false)}</td>
              <td className="py-2 text-right">
                <Button variant="ghost" size="sm" onClick={() => openEdit(r)}>
                  <Pencil className="w-4 h-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  title={r.isActive !== false ? "Deactivate" : "Activate"}
                  onClick={() => toggleActive(r)}
                >
                  <Power className={`w-4 h-4 ${r.isActive !== false ? "text-green-600" : "text-[#756861]"}`} />
                </Button>
                <Button variant="ghost" size="sm" title="Delete permanently" onClick={() => deleteRow(r)}>
                  <Trash2 className="w-4 h-4 text-red-500" />
                </Button>
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={cols.length + 2} className="py-6 text-center text-[#756861] dark:text-muted-foreground">
                No entries found.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );

  const unitName = (id?: string | null) =>
    (lookups?.units ?? []).find((u: any) => u.id === id)?.unitName ?? "—";

  const tabs: { key: TabKey; label: string }[] = [
    { key: "types", label: "Material Types" },
    { key: "units", label: "Measurement Units" },
    { key: "roles", label: "Component Roles" },
    { key: "system", label: "System Behaviours" },
  ];

  const systemGroups: { title: string; rows: any[]; nameKey: string; codeKey: string }[] = lookups
    ? [
        { title: "Pricing Scope Types", rows: lookups.scopeTypes, nameKey: "scopeType", codeKey: "scopeType" },
        { title: "Pricing Charge Behaviors", rows: lookups.chargeBehaviors, nameKey: "behaviorName", codeKey: "behaviorCode" },
        { title: "Pricing Rule Behaviors", rows: lookups.ruleBehaviors, nameKey: "behaviorName", codeKey: "behaviorCode" },
        { title: "Compatibility Behaviors", rows: lookups.compatBehaviors, nameKey: "behaviorName", codeKey: "behaviorCode" },
        { title: "UI Behaviors", rows: lookups.uiBehaviors, nameKey: "behaviorName", codeKey: "behaviorCode" },
        { title: "Media Types", rows: lookups.mediaTypes, nameKey: "typeName", codeKey: "typeCode" },
      ]
    : [];

  return (
    <div className="min-h-screen bg-[#FBF7F4] dark:bg-background">
      <SEO title="Studio Configuration | Renu's Collections" />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-24 sm:pt-28 pb-16">
        <AdminNav />
        <StudioAdminNav className="mt-3" />
        <div className="mt-6 mb-6">
          <h1 className="font-serif text-2xl sm:text-3xl text-[#3E2F2A] dark:text-foreground flex items-center gap-2">
            <Settings2 className="w-6 h-6 text-[#B66F72]" /> Studio Configuration
          </h1>
          <p className="text-sm text-[#756861] dark:text-muted-foreground mt-1">
            Manage dropdown values used across the Studio — material types, units and component roles.
            Changes appear in every Studio Admin page immediately. Behaviour codes are system-managed and read-only.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 mb-4">
          {tabs.map((t) => (
            <Button
              key={t.key}
              variant={tab === t.key ? "default" : "outline"}
              size="sm"
              onClick={() => setTab(t.key)}
            >
              {t.label}
            </Button>
          ))}
        </div>

        <Card className="border-[#E6D8D0] dark:border-border bg-white dark:bg-card">
          <CardContent className="p-5">
            {loading ? (
              <div className="flex items-center justify-center py-12 text-[#756861]">
                <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading…
              </div>
            ) : tab === "types" ? (
              <>
                <div className="flex justify-end mb-3">
                  <Button size="sm" onClick={openCreate}><Plus className="w-4 h-4 mr-1" /> Add Material Type</Button>
                </div>
                {renderRows(
                  [...(lookups?.materialTypes ?? [])].sort((a: any, b: any) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999) || String(a.typeName).localeCompare(String(b.typeName))),
                  [
                    { key: "typeCode", label: "Code" },
                    { key: "typeName", label: "Name" },
                    { key: "description", label: "Description" },
                    { key: "displayOrder", label: "Order" },
                  ],
                  "typeCode",
                  "typeName"
                )}
              </>
            ) : tab === "units" ? (
              <>
                <div className="flex justify-end mb-3">
                  <Button size="sm" onClick={openCreate}><Plus className="w-4 h-4 mr-1" /> Add Unit</Button>
                </div>
                <UnitsTable
                  units={lookups?.units ?? []}
                  unitName={unitName}
                  statusBadge={statusBadge}
                  onEdit={openEdit}
                  onToggle={toggleActive}
                  onDelete={deleteRow}
                />
              </>
            ) : tab === "roles" ? (
              <>
                <div className="flex justify-end mb-3">
                  <Button size="sm" onClick={openCreate}><Plus className="w-4 h-4 mr-1" /> Add Component Role</Button>
                </div>
                <RolesTable
                  roles={lookups?.componentRoles ?? []}
                  unitName={unitName}
                  statusBadge={statusBadge}
                  onEdit={openEdit}
                  onToggle={toggleActive}
                  onDelete={deleteRow}
                />
              </>
            ) : (
              <div className="space-y-6">
                <p className="text-xs text-[#756861] dark:text-muted-foreground bg-[#FBF7F4] dark:bg-muted/40 rounded-lg p-3">
                  These behaviour codes are executed by the pricing, compatibility and rendering engines.
                  They are system-managed: the Admin cannot create arbitrary codes the application cannot run.
                  They are shown here for reference.
                </p>
                {systemGroups.map((g) => (
                  <div key={g.title}>
                    <h3 className="text-sm font-medium text-[#3E2F2A] dark:text-foreground mb-2">{g.title}</h3>
                    <div className="flex flex-wrap gap-2">
                      {(g.rows ?? []).map((r: any) => (
                        <Badge key={r.id} variant="outline" className="font-mono text-xs">
                          {g.codeKey === g.nameKey ? String(r[g.codeKey] ?? r.id) : `${r[g.codeKey] ?? "?"}`}
                          {r[g.nameKey] && r[g.nameKey] !== r[g.codeKey] ? ` — ${r[g.nameKey]}` : ""}
                        </Badge>
                      ))}
                      {(g.rows ?? []).length === 0 && (
                        <span className="text-xs text-[#756861]">None configured.</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Create / edit dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingId ? "Edit" : "Add"}{" "}
              {tab === "types" ? "Material Type" : tab === "units" ? "Measurement Unit" : "Component Role"}
            </DialogTitle>
          </DialogHeader>

          {tab === "types" && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Code *</Label>
                  <Input value={typeForm.typeCode} onChange={(e) => setTypeForm({ ...typeForm, typeCode: e.target.value })} placeholder="e.g. seed_bead" />
                </div>
                <div>
                  <Label>Name *</Label>
                  <Input value={typeForm.typeName} onChange={(e) => setTypeForm({ ...typeForm, typeName: e.target.value })} placeholder="e.g. Seed Bead" />
                </div>
              </div>
              <div>
                <Label>Description</Label>
                <Textarea value={typeForm.description} onChange={(e) => setTypeForm({ ...typeForm, description: e.target.value })} rows={2} />
              </div>
              <div className="grid grid-cols-2 gap-3 items-end">
                <div>
                  <Label>Display Order</Label>
                  <Input type="number" value={typeForm.displayOrder} onChange={(e) => setTypeForm({ ...typeForm, displayOrder: e.target.value })} placeholder="Optional" />
                </div>
                <div className="flex items-center gap-2 pb-2">
                  <Switch checked={typeForm.isActive} onCheckedChange={(v) => setTypeForm({ ...typeForm, isActive: v })} />
                  <Label>Active</Label>
                </div>
              </div>
            </div>
          )}

          {tab === "units" && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Code *</Label>
                  <Input value={unitForm.unitCode} onChange={(e) => setUnitForm({ ...unitForm, unitCode: e.target.value })} placeholder="e.g. gram" />
                </div>
                <div>
                  <Label>Name *</Label>
                  <Input value={unitForm.unitName} onChange={(e) => setUnitForm({ ...unitForm, unitName: e.target.value })} placeholder="e.g. Gram" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Unit Type *</Label>
                  <Input list="unit-types" value={unitForm.unitType} onChange={(e) => setUnitForm({ ...unitForm, unitType: e.target.value })} placeholder="count" />
                  <datalist id="unit-types">
                    {UNIT_TYPES.map((t) => <option key={t} value={t} />)}
                  </datalist>
                </div>
                <div>
                  <Label>Base Unit</Label>
                  <Select value={unitForm.baseUnitId} onValueChange={(v) => setUnitForm({ ...unitForm, baseUnitId: v })}>
                    <SelectTrigger><SelectValue placeholder="None (base unit)" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>None (base unit)</SelectItem>
                      {(lookups?.units ?? []).filter((u: any) => u.id !== editingId).map((u: any) => (
                        <SelectItem key={u.id} value={u.id}>{u.unitName}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Conversion Factor</Label>
                  <Input type="number" step="any" value={unitForm.conversionFactor} onChange={(e) => setUnitForm({ ...unitForm, conversionFactor: e.target.value })} placeholder="e.g. 12 for dozen" />
                </div>
                <div>
                  <Label>Decimal Precision</Label>
                  <Input type="number" min={0} max={10} value={unitForm.decimalPrecision} onChange={(e) => setUnitForm({ ...unitForm, decimalPrecision: e.target.value })} placeholder="0" />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Switch checked={unitForm.isActive} onCheckedChange={(v) => setUnitForm({ ...unitForm, isActive: v })} />
                <Label>Active</Label>
              </div>
            </div>
          )}

          {tab === "roles" && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label>Code *</Label>
                  <Input value={roleForm.roleCode} onChange={(e) => setRoleForm({ ...roleForm, roleCode: e.target.value })} placeholder="e.g. connector" />
                </div>
                <div>
                  <Label>Name *</Label>
                  <Input value={roleForm.roleName} onChange={(e) => setRoleForm({ ...roleForm, roleName: e.target.value })} placeholder="e.g. Connector" />
                </div>
              </div>
              <div>
                <Label>Description</Label>
                <Textarea value={roleForm.description} onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })} rows={2} />
              </div>
              <div>
                <Label>Default Unit</Label>
                <Select value={roleForm.defaultUnitId} onValueChange={(v) => setRoleForm({ ...roleForm, defaultUnitId: v })}>
                  <SelectTrigger><SelectValue placeholder="None" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>None</SelectItem>
                    {(lookups?.units ?? []).map((u: any) => (
                      <SelectItem key={u.id} value={u.id}>{u.unitName}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center gap-2">
                <Switch checked={roleForm.isActive} onCheckedChange={(v) => setRoleForm({ ...roleForm, isActive: v })} />
                <Label>Active</Label>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
            <Button onClick={save} disabled={saving}>
              {saving && <Loader2 className="w-4 h-4 animate-spin mr-1" />}
              {editingId ? "Save Changes" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
}

// Dedicated tables for units/roles so base/default unit names resolve to labels.
function UnitsTable({ units, unitName, statusBadge, onEdit, onToggle, onDelete }: any) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-[#E6D8D0] dark:border-border text-left text-xs text-[#756861] dark:text-muted-foreground">
            <th className="py-2 pr-4 font-medium">Code</th>
            <th className="py-2 pr-4 font-medium">Name</th>
            <th className="py-2 pr-4 font-medium">Type</th>
            <th className="py-2 pr-4 font-medium">Base Unit</th>
            <th className="py-2 pr-4 font-medium">Factor</th>
            <th className="py-2 pr-4 font-medium">Status</th>
            <th className="py-2 font-medium text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {[...units]
            .sort((a: any, b: any) => String(a.unitName).localeCompare(String(b.unitName)))
            .map((u: any) => (
              <tr key={u.id} className="border-b border-[#F0E6E0] dark:border-border/50">
                <td className="py-2 pr-4 font-mono text-xs text-[#3E2F2A] dark:text-foreground">{u.unitCode}</td>
                <td className="py-2 pr-4 text-[#3E2F2A] dark:text-foreground">{u.unitName}</td>
                <td className="py-2 pr-4 text-[#3E2F2A] dark:text-foreground">{u.unitType}</td>
                <td className="py-2 pr-4 text-[#3E2F2A] dark:text-foreground">{u.baseUnitId ? unitName(u.baseUnitId) : "—"}</td>
                <td className="py-2 pr-4 text-[#3E2F2A] dark:text-foreground">{u.conversionFactor ?? "—"}</td>
                <td className="py-2 pr-4">{statusBadge(u.isActive !== false)}</td>
                <td className="py-2 text-right">
                  <Button variant="ghost" size="sm" onClick={() => onEdit(u)}><Pencil className="w-4 h-4" /></Button>
                  <Button variant="ghost" size="sm" title={u.isActive !== false ? "Deactivate" : "Activate"} onClick={() => onToggle(u)}>
                    <Power className={`w-4 h-4 ${u.isActive !== false ? "text-green-600" : "text-[#756861]"}`} />
                  </Button>
                  <Button variant="ghost" size="sm" title="Delete permanently" onClick={() => onDelete(u)}><Trash2 className="w-4 h-4 text-red-500" /></Button>
                </td>
              </tr>
            ))}
          {units.length === 0 && (
            <tr><td colSpan={7} className="py-6 text-center text-[#756861] dark:text-muted-foreground">No units found.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function RolesTable({ roles, unitName, statusBadge, onEdit, onToggle, onDelete }: any) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-[#E6D8D0] dark:border-border text-left text-xs text-[#756861] dark:text-muted-foreground">
            <th className="py-2 pr-4 font-medium">Code</th>
            <th className="py-2 pr-4 font-medium">Name</th>
            <th className="py-2 pr-4 font-medium">Description</th>
            <th className="py-2 pr-4 font-medium">Default Unit</th>
            <th className="py-2 pr-4 font-medium">Status</th>
            <th className="py-2 font-medium text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          {[...roles]
            .sort((a: any, b: any) => String(a.roleName).localeCompare(String(b.roleName)))
            .map((r: any) => (
              <tr key={r.id} className="border-b border-[#F0E6E0] dark:border-border/50">
                <td className="py-2 pr-4 font-mono text-xs text-[#3E2F2A] dark:text-foreground">{r.roleCode}</td>
                <td className="py-2 pr-4 text-[#3E2F2A] dark:text-foreground">{r.roleName}</td>
                <td className="py-2 pr-4 text-[#3E2F2A] dark:text-foreground">{r.description ?? "—"}</td>
                <td className="py-2 pr-4 text-[#3E2F2A] dark:text-foreground">{r.defaultUnitId ? unitName(r.defaultUnitId) : "—"}</td>
                <td className="py-2 pr-4">{statusBadge(r.isActive !== false)}</td>
                <td className="py-2 text-right">
                  <Button variant="ghost" size="sm" onClick={() => onEdit(r)}><Pencil className="w-4 h-4" /></Button>
                  <Button variant="ghost" size="sm" title={r.isActive !== false ? "Deactivate" : "Activate"} onClick={() => onToggle(r)}>
                    <Power className={`w-4 h-4 ${r.isActive !== false ? "text-green-600" : "text-[#756861]"}`} />
                  </Button>
                  <Button variant="ghost" size="sm" title="Delete permanently" onClick={() => onDelete(r)}><Trash2 className="w-4 h-4 text-red-500" /></Button>
                </td>
              </tr>
            ))}
          {roles.length === 0 && (
            <tr><td colSpan={6} className="py-6 text-center text-[#756861] dark:text-muted-foreground">No roles found.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
