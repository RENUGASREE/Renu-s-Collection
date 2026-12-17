import React from "react";
import { Link, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Settings2,
  Layers,
  Boxes,
  Wrench,
  FolderTree,
  Gem,
  IndianRupee,
  GitMerge,
  SlidersHorizontal,
  Image as ImageIcon,
  ShoppingBag,
} from "lucide-react";

const links = [
  { href: "/admin/studio", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/admin/studio/config", label: "Config", icon: Settings2 },
  { href: "/admin/studio/materials", label: "Materials", icon: Layers },
  { href: "/admin/studio/inventory", label: "Inventory", icon: Boxes },
  { href: "/admin/studio/construction", label: "Construction", icon: Wrench },
  { href: "/admin/studio/designs", label: "Designs", icon: Gem },
  { href: "/admin/studio/categories", label: "Categories", icon: FolderTree },
  { href: "/admin/studio/limits", label: "Design Limits", icon: SlidersHorizontal },
  { href: "/admin/studio/pricing", label: "Pricing", icon: IndianRupee },
  { href: "/admin/studio/compatibility", label: "Compatibility", icon: GitMerge },
  { href: "/admin/studio/media", label: "Media", icon: ImageIcon },
  { href: "/admin/studio/orders", label: "Orders", icon: ShoppingBag },
];

/**
 * Secondary navigation shown on every Studio admin page so admins can switch
 * tools without returning to the Studio overview first.
 */
export const StudioAdminNav: React.FC<{ className?: string }> = ({ className = "" }) => {
  const { pathname } = useLocation();

  return (
    <nav className={`flex items-center gap-1.5 overflow-x-auto pb-2 scrollbar-none ${className}`}>
      {links.map((link) => {
        const Icon = link.icon;
        const active = link.exact
          ? pathname === link.href || pathname === `${link.href}/`
          : pathname.startsWith(link.href);
        return (
          <Link
            key={link.href}
            to={link.href}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-medium whitespace-nowrap transition-all border shrink-0 ${
              active
                ? "bg-[#3E2F2A] text-white border-[#3E2F2A]"
                : "bg-white/70 dark:bg-card/70 text-[#756861] dark:text-muted-foreground border-[#E6D8D0] dark:border-border hover:bg-[#F1E6DF]/60 dark:hover:bg-muted"
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span>{link.label}</span>
          </Link>
        );
      })}
    </nav>
  );
};

export default StudioAdminNav;
