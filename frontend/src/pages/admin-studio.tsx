import { Link } from "react-router-dom";
import Footer from "@/components/footer";
import { SEO } from "@/components/SEO";
import { Card, CardContent } from "@/components/ui/card";
import AdminNav from "@/components/AdminNav";
import StudioAdminNav from "@/components/StudioAdminNav";
import {
  Gem,
  Layers,
  Boxes,
  Palette,
  IndianRupee,
  GitMerge,
  Image as ImageIcon,
  ShoppingBag,
  ArrowRight,
  Settings2,
  FolderTree,
} from "lucide-react";

const sections = [
  {
    href: "/admin/studio/config",
    title: "Configuration",
    desc: "Material types, measurement units and component roles used across the Studio.",
    icon: Settings2,
  },
  {
    href: "/admin/studio/materials",
    title: "Materials & Variants",
    desc: "Material library, variants, SKUs, selling rates and modifiers.",
    icon: Layers,
  },
  {
    href: "/admin/studio/inventory",
    title: "Inventory",
    desc: "On-hand, reserved and available stock with audited adjustments.",
    icon: Boxes,
  },
  {
    href: "/admin/studio/categories",
    title: "Categories",
    desc: "Category tree, construction profiles, permitted materials and publish status.",
    icon: FolderTree,
  },
  {
    href: "/admin/studio/designs",
    title: "Base Designs",
    desc: "Fixed recipes, visual assembly graphs, pricing overrides and publishing.",
    icon: Gem,
  },
  {
    href: "/admin/studio/limits",
    title: "Design Limits",
    desc: "Configurable bead and charm minimums/maximums per category, style or design.",
    icon: Palette,
  },
  {
    href: "/admin/studio/pricing",
    title: "Pricing Rules",
    desc: "Making charges, pricing rules, conditions and charge behaviours.",
    icon: IndianRupee,
  },
  {
    href: "/admin/studio/compatibility",
    title: "Compatibility Rules",
    desc: "Material compatibility constraints for design validation.",
    icon: GitMerge,
  },
  {
    href: "/admin/studio/media",
    title: "Media",
    desc: "Upload and link preview images to materials and base designs.",
    icon: ImageIcon,
  },
  {
    href: "/admin/orders?type=studio",
    title: "Studio Orders",
    desc: "Managed in the unified Orders dashboard — snapshots, assortment & fulfillment.",
    icon: ShoppingBag,
  },
];

export default function AdminStudio() {
  return (
    <div className="min-h-screen bg-[#FBF7F4] dark:bg-background">
      <SEO title="Studio Admin | Renu's Collections" />
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-24 sm:pt-28 pb-16">
        <AdminNav />
        <StudioAdminNav className="mt-3" />
        <div className="mt-6 mb-8">
          <h1 className="font-serif text-2xl sm:text-3xl text-[#3E2F2A] dark:text-foreground">
            Studio Management
          </h1>
          <p className="text-sm text-[#756861] dark:text-muted-foreground mt-1">
            Manage the Design Your Own catalogue — materials, construction,
            base designs, pricing and fulfillment.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {sections.map((s) => {
            const Icon = s.icon;
            return (
              <Link key={s.href} to={s.href} className="group">
                <Card className="h-full border-[#E6D8D0] dark:border-border bg-white dark:bg-card hover:shadow-md transition-shadow">
                  <CardContent className="p-5">
                    <div className="flex items-start justify-between">
                      <div className="w-10 h-10 rounded-xl bg-[#B66F72]/10 flex items-center justify-center">
                        <Icon className="w-5 h-5 text-[#B66F72]" />
                      </div>
                      <ArrowRight className="w-4 h-4 text-[#D8C4BC] group-hover:text-[#B66F72] group-hover:translate-x-1 transition-all" />
                    </div>
                    <h3 className="font-medium text-[#3E2F2A] dark:text-foreground mt-3">
                      {s.title}
                    </h3>
                    <p className="text-xs text-[#756861] dark:text-muted-foreground mt-1">
                      {s.desc}
                    </p>
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      </div>
      <Footer />
    </div>
  );
}
