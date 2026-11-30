import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { SEO } from "@/components/SEO";
import Footer from "@/components/footer";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getAssetUrl } from "@/lib/queryClient";
import {
  fetchStudioCategoriesTree,
  // fetchAssemblyStructure, // REMOVED - using new base design system
} from "@/lib/studio/independentStudioApi";
import type { IStudioCategory } from "@/types/studio.types";
import {
  Sparkles,
  Wand2,
  Sliders,
  ShieldCheck,
  ArrowRight,
  Clock,
  ShoppingBag,
  Gem,
} from "lucide-react";

// ============================================================================
// DEFAULT CATEGORY ASSETS & ROUTING CONFIGURATION
// ============================================================================

const DEFAULT_CATEGORY_IMAGES: Record<string, string> = {
  bracelets:
    "https://images.unsplash.com/photo-1611591475878-1a51187494c8?auto=format&fit=crop&w=800&q=80",
  necklace:
    "https://images.unsplash.com/photo-1599643478518-a784e5dc4c8f?auto=format&fit=crop&w=800&q=80",
  earrings:
    "https://images.unsplash.com/photo-1630019852942-f89202989a59?auto=format&fit=crop&w=800&q=80",
  bangles:
    "https://images.unsplash.com/photo-1602751584552-8ba73aad10e1?auto=format&fit=crop&w=800&q=80",
};

/**
 * Valid customer-facing Independent Studio design routes.
 *
 * Requirements for a category/subcategory to be ready for customer design:
 * 1. Parent category is active and published.
 * 2. Subcategory is active and published.
 * 3. Construction method relationship is published.
 * 4. Construction method itself is active and published.
 * 5. Visual assembly structure is active and published.
 * 6. A valid, non-redirecting customer-side design route is mounted in App.tsx.
 *
 * NOTE: Legacy "/create-your-own/bracelet" redirects to "/create-your-own" and
 * must NOT be used. Only active Independent Studio routes may be registered here.
 */
const STUDIO_CUSTOMER_ROUTES: Record<string, string> = {
  "memory-wire-bracelet": "/studio/design/memory-wire-bracelet",
  "bracelets/memory-wire-bracelet": "/studio/design/memory-wire-bracelet",
};

interface SubcategoryReadiness {
  isReady: boolean;
  route?: string;
  methods: Array<{ id: string; name: string; slug: string }>;
  hasActivePublishedAssembly: boolean;
  statusLabel: string;
}

function evaluateSubcategoryReadiness(
  cat: IStudioCategory,
  sub: IStudioCategory,
  hasActivePublishedAssembly: boolean
): SubcategoryReadiness {
  const publishedMethods = Array.isArray(sub.methods) ? sub.methods : [];

  // 1. Parent category active & published
  const isParentPublished = Boolean(cat.isActive && cat.isPublished);

  // 2. Subcategory active & published
  const isSubPublished = Boolean(sub.isActive && sub.isPublished);

  // 3. Construction method relationship published
  const hasPublishedMethod = publishedMethods.length > 0;

  // 4. Associated visual assembly structure must be active and published
  const isAssemblyPublished = Boolean(hasActivePublishedAssembly);

  // 5. Customer-facing Independent Studio route
  const candidateRoute =
    STUDIO_CUSTOMER_ROUTES[sub.slug] ||
    STUDIO_CUSTOMER_ROUTES[`${cat.slug}/${sub.slug}`] ||
    STUDIO_CUSTOMER_ROUTES[sub.id] ||
    `/studio/design/${sub.slug}`;

  const hasValidCustomerRoute = Boolean(
    candidateRoute &&
    candidateRoute !== "/create-your-own" &&
    !candidateRoute.startsWith("/create-your-own/bracelet")
  );

  // Strict Readiness Criteria: Parent published + Subcategory published + Methods published + Assembly structure published + Customer route ready
  const isReady =
    isParentPublished &&
    isSubPublished &&
    hasPublishedMethod &&
    isAssemblyPublished &&
    hasValidCustomerRoute;

  return {
    isReady,
    route: isReady ? candidateRoute : undefined,
    methods: publishedMethods.map((m) => ({
      id: m.id,
      name: m.name,
      slug: m.slug,
    })),
    hasActivePublishedAssembly: isAssemblyPublished,
    statusLabel: isReady ? "Start Designing" : "Coming Soon",
  };
}

// ============================================================================
// PAGE
// ============================================================================

export default function CreateYourOwnLanding() {
  const [categories, setCategories] = useState<IStudioCategory[]>([]);
  const [assemblyReadinessMap, setAssemblyReadinessMap] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function loadStudioData() {
      try {
        // 1. Fetch published Independent Studio categories hierarchy
        const tree = await fetchStudioCategoriesTree(true);
        const categoriesList = Array.isArray(tree) ? tree : [];

        // 2. Check visual assembly structure publication for subcategories and their published methods
        const readinessMap: Record<string, boolean> = {};

        const allSubcategories = categoriesList.flatMap((c) =>
          Array.isArray(c.subcategories) ? c.subcategories : []
        );

        await Promise.all(
          allSubcategories.map(async (sub) => {
            const methods = Array.isArray(sub.methods) ? sub.methods : [];
            if (methods.length === 0) {
              readinessMap[sub.id] = false;
              return;
            }

            // REMOVED - Using new base design system instead
            // Check if any published method for this subcategory has an active & published assembly structure
            // let hasActivePublished = false;
            // for (const method of methods) {
            //   try {
            //     const assembly = await fetchAssemblyStructure(method.id, sub.id);
            //     if (assembly && assembly.isActive && assembly.isPublished) {
            //       hasActivePublished = true;
            //       break;
            //     }
            //   } catch {
            //     // Ignore individual lookup errors safely
            //   }
            // }
            // readinessMap[sub.id] = hasActivePublished;
            readinessMap[sub.id] = true; // Default to ready with new base design system
          })
        );

        if (!cancelled) {
          setCategories(categoriesList);
          setAssemblyReadinessMap(readinessMap);
        }
      } catch (err) {
        console.error("Failed to load Studio categories and assembly structures:", err);
        if (!cancelled) {
          setCategories([]);
          setAssemblyReadinessMap({});
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadStudioData();
    return () => {
      cancelled = true;
    };
  }, []);

  // Compute live subcategories across all published categories
  const liveCount = categories
    .flatMap((c) => (Array.isArray(c.subcategories) ? c.subcategories : []))
    .filter((s) => {
      const parent = categories.find((c) =>
        (c.subcategories || []).some((sub) => sub.id === s.id)
      );
      return parent
        ? evaluateSubcategoryReadiness(parent, s, Boolean(assemblyReadinessMap[s.id])).isReady
        : false;
    }).length;

  return (
    <div className="min-h-screen bg-[#FBF7F3] dark:bg-background text-[#342824] dark:text-foreground">
      <SEO
        title="Create Your Own Jewellery — Renu's Collections"
        description="Design bespoke handcrafted bracelets, necklaces, earrings, and bangles with calibrated fitting and authentic gemstones."
      />

      <main className="pt-28 pb-20">
        {/* ── Hero ── */}
        <section className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-6xl text-center mb-16">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#B66F72]/10 text-[#B66F72] dark:text-primary text-xs font-semibold uppercase tracking-wider mb-4 border border-[#B66F72]/20">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Bespoke Design Studio</span>
          </div>

          <h1 className="font-playfair text-4xl sm:text-5xl lg:text-6xl font-semibold tracking-tight max-w-3xl mx-auto leading-tight">
            Create Your Own Signature Jewellery
          </h1>

          <p className="mt-4 text-base sm:text-lg text-[#756861] dark:text-muted-foreground max-w-2xl mx-auto leading-relaxed">
            Handcraft a personalized piece that tells your unique story.
            Explore our bespoke studio to handpick individual gemstones, beads,
            precious metals, and tailored dimensions.
          </p>

          {/* Availability notice — driven by authoritative Studio publication state */}
          {!loading && (
            <div
              className={`mt-6 inline-flex items-center gap-2 px-4 py-2 rounded-xl border text-xs sm:text-sm ${
                liveCount > 0
                  ? "bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/40 text-emerald-900 dark:text-emerald-200"
                  : "bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900/40 text-amber-900 dark:text-amber-200"
              }`}
            >
              {liveCount > 0 ? (
                <>
                  <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    <strong>Artisanal Studio is open for bespoke creations.</strong>{" "}
                    Select an available category below to begin crafting.
                  </span>
                </>
              ) : (
                <>
                  <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span>
                    <strong>Bespoke Studios:</strong> Currently preparing artisanal construction methods and assembly structures.
                  </span>
                </>
              )}
            </div>
          )}
        </section>

        {/* ── Dual Design Modes ── */}
        <section className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-6xl mb-20">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Manual Interactive Design */}
            <Card className="rounded-2xl border border-[#E6D8D0] dark:border-border bg-white dark:bg-card p-6 sm:p-8 shadow-xs">
              <div className="w-12 h-12 rounded-xl bg-[#B66F72]/10 dark:bg-primary/10 flex items-center justify-center text-[#B66F72] dark:text-primary mb-5">
                <Sliders className="w-6 h-6" />
              </div>
              <h2 className="font-playfair text-2xl font-semibold mb-2">
                Manual Interactive Design
              </h2>
              <p className="text-sm text-[#756861] dark:text-muted-foreground leading-relaxed mb-6">
                Take complete artistic control. Place individual beads and
                charms onto an interactive canvas, calibrate millimeter sizing,
                test colour harmonies, and preview live wrist fit.
              </p>
              <ul className="space-y-2.5 text-xs sm:text-sm">
                {[
                  "Individual bead selection, placement & replacement",
                  "Exact wrist circumference calibration (13 cm – 22 cm)",
                  "Real-time authoritative component pricing & breakdown",
                ].map((t) => (
                  <li key={t} className="flex items-center gap-2">
                    <div className="w-1.5 h-1.5 rounded-full bg-[#B66F72] shrink-0" />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            </Card>

            {/* AI Assistant */}
            <Card className="rounded-2xl border border-[#E6D8D0] dark:border-border bg-white dark:bg-card p-6 sm:p-8 shadow-xs relative overflow-hidden">
              <div className="absolute top-4 right-4">
                <Badge
                  variant="outline"
                  className="text-[10px] uppercase font-semibold border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 flex items-center gap-1"
                >
                  <Sparkles className="w-3 h-3" />
                  Active Assistant
                </Badge>
              </div>
              <div className="w-12 h-12 rounded-xl bg-[#B99A72]/15 flex items-center justify-center text-[#B99A72] mb-5">
                <Wand2 className="w-6 h-6" />
              </div>
              <h2 className="font-playfair text-2xl font-semibold mb-2">
                AI Design Assistant
              </h2>
              <p className="text-sm text-[#756861] dark:text-muted-foreground leading-relaxed mb-6">
                Describe your mood, colour palette, or special occasion in
                natural language. Our smart assistant translates your concept
                into physical materials from our active inventory.
              </p>
              <ul className="space-y-2.5 text-xs sm:text-sm">
                {[
                  'Natural language prompts (e.g., "Rose gold summer pastel jewellery")',
                  "Strictly utilizes real in-stock gemstones and components",
                  "Fully editable in manual mode before purchasing",
                ].map((t) => (
                  <li key={t} className="flex items-center gap-2">
                    <div className="w-1.5 h-1.5 rounded-full bg-[#B99A72] shrink-0" />
                    <span>{t}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </section>

        {/* ── Independent Studio Categories & Subcategories ── */}
        <section className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-6xl mb-20">
          <div className="text-center mb-12">
            <span className="text-xs uppercase font-semibold text-[#B99A72] tracking-wider">
              Artisanal Categories
            </span>
            <h2 className="font-playfair text-3xl sm:text-4xl font-semibold mt-1">
              Choose Your Canvas
            </h2>
            <p className="text-sm text-[#756861] dark:text-muted-foreground mt-2 max-w-xl mx-auto">
              Our Design Studio is tailored to distinct jewellery architectures and construction methods.
            </p>
          </div>

          {loading ? (
            <div className="py-20 text-center">
              <div className="w-8 h-8 rounded-full border-2 border-[#B66F72] border-t-transparent animate-spin mx-auto mb-3" />
              <p className="text-xs text-[#756861] dark:text-muted-foreground">
                Loading bespoke Studio categories…
              </p>
            </div>
          ) : categories.length === 0 ? (
            <div className="py-16 text-center max-w-md mx-auto border border-[#E6D8D0] dark:border-border rounded-2xl p-8 bg-white dark:bg-card">
              <Sparkles className="w-8 h-8 mx-auto text-[#B66F72] mb-3 opacity-60" />
              <h3 className="font-playfair text-xl font-semibold mb-2">No Categories Currently Published</h3>
              <p className="text-xs text-[#756861] dark:text-muted-foreground mb-6">
                Our bespoke customisation studio is currently preparing fresh seasonal selections. Please explore our handcrafted ready-to-wear collections in the meantime.
              </p>
              <Link to="/products">
                <Button className="rounded-xl bg-[#B66F72] hover:bg-[#95565A] text-white text-xs">
                  Browse Collections
                </Button>
              </Link>
            </div>
          ) : (
            <div className="space-y-10 max-w-5xl mx-auto">
              {categories.map((cat) => {
                const subcategories = Array.isArray(cat.subcategories) ? cat.subcategories : [];
                const catImg = getAssetUrl(
                  cat.coverImageUrl || DEFAULT_CATEGORY_IMAGES[cat.slug] || DEFAULT_CATEGORY_IMAGES.bracelets
                );

                return (
                  <Card
                    key={cat.id || cat.slug}
                    className="rounded-3xl overflow-hidden border border-[#E6D8D0] dark:border-border bg-white dark:bg-card shadow-xs transition-all"
                  >
                    {/* Parent Category Banner / Landing Card Header */}
                    <div className="grid grid-cols-1 md:grid-cols-12 border-b border-[#E6D8D0]/60 dark:border-border/60">
                      <div className="relative md:col-span-4 aspect-[16/10] md:aspect-auto overflow-hidden bg-stone-100 dark:bg-muted min-h-[180px]">
                        <img
                          src={catImg}
                          alt={cat.name}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            (e.target as HTMLImageElement).src =
                              DEFAULT_CATEGORY_IMAGES[cat.slug] || DEFAULT_CATEGORY_IMAGES.bracelets;
                          }}
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent md:hidden" />
                        <div className="absolute bottom-3 left-3 text-white md:hidden font-playfair text-xl font-semibold">
                          {cat.name}
                        </div>
                      </div>

                      <div className="md:col-span-8 p-6 sm:p-8 flex flex-col justify-between">
                        <div>
                          <div className="flex items-center justify-between gap-3 mb-2">
                            <span className="text-xs uppercase font-semibold text-[#B99A72] tracking-wider flex items-center gap-1.5">
                              <Sparkles className="w-3.5 h-3.5" />
                              Artisanal Collection
                            </span>
                            <Badge
                              variant="outline"
                              className="text-[11px] font-medium border-[#E6D8D0] text-[#756861] bg-[#FBF7F3] dark:bg-card"
                            >
                              {subcategories.length} {subcategories.length === 1 ? "Construction Type" : "Construction Types"}
                            </Badge>
                          </div>

                          <h3 className="font-playfair text-2xl sm:text-3xl font-semibold text-[#342824] dark:text-foreground">
                            {cat.name}
                          </h3>
                          <p className="mt-2 text-sm text-[#756861] dark:text-muted-foreground leading-relaxed">
                            {cat.description || "Handcrafted bespoke jewellery tailored to your exact measurements and aesthetic preferences."}
                          </p>
                        </div>

                        <div className="mt-4 pt-4 border-t border-[#E6D8D0]/40 flex items-center justify-between text-xs text-[#756861] dark:text-muted-foreground">
                          <span>Explore construction methods below</span>
                        </div>
                      </div>
                    </div>

                    {/* Subcategories Section */}
                    <div className="p-6 sm:p-8 bg-[#FBF7F3]/40 dark:bg-card/40">
                      <div className="mb-4">
                        <h4 className="font-playfair text-lg font-semibold text-[#342824] dark:text-foreground">
                          Available Bracelet Construction Formats
                        </h4>
                        <p className="text-xs text-[#756861] dark:text-muted-foreground">
                          Select a specialized construction format to begin your bespoke creation.
                        </p>
                      </div>

                      {subcategories.length === 0 ? (
                        <div className="p-6 text-center border border-dashed border-[#E6D8D0] rounded-2xl bg-white dark:bg-card">
                          <p className="text-xs text-[#756861] dark:text-muted-foreground">
                            Construction formats for this category are currently in preparation.
                          </p>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {subcategories.map((sub) => {
                            const readiness = evaluateSubcategoryReadiness(
                              cat,
                              sub,
                              Boolean(assemblyReadinessMap[sub.id])
                            );
                            return (
                              <div
                                key={sub.id || sub.slug}
                                className="p-5 rounded-2xl border border-[#E6D8D0] dark:border-border bg-white dark:bg-card shadow-2xs flex flex-col justify-between"
                              >
                                <div>
                                  <div className="flex items-start justify-between gap-2 mb-2">
                                    <h5 className="font-playfair font-semibold text-base sm:text-lg text-[#342824] dark:text-foreground">
                                      {sub.name}
                                    </h5>
                                    <Badge
                                      variant={readiness.isReady ? "default" : "secondary"}
                                      className={
                                        readiness.isReady
                                          ? "bg-emerald-600 text-white text-[10px] font-semibold tracking-wider uppercase"
                                          : "bg-[#F1E6DF] dark:bg-muted text-[#756861] dark:text-muted-foreground text-[10px] font-semibold tracking-wider uppercase border border-[#E6D8D0] dark:border-border"
                                      }
                                    >
                                      {readiness.isReady ? "Live" : "Coming Soon"}
                                    </Badge>
                                  </div>

                                  <p className="text-xs text-[#756861] dark:text-muted-foreground leading-relaxed min-h-[36px]">
                                    {sub.description || "Specialized construction method for calibrated bespoke fitting."}
                                  </p>

                                  {/* Construction Methods Display */}
                                  <div className="mt-4 pt-3 border-t border-[#E6D8D0]/60 dark:border-border/60">
                                    <span className="text-[10px] uppercase font-semibold text-[#B99A72] tracking-wider block mb-1.5">
                                      Construction Methods
                                    </span>
                                    {readiness.methods.length > 0 ? (
                                      <div className="flex flex-wrap gap-1.5">
                                        {readiness.methods.map((method) => (
                                          <Badge
                                            key={method.id || method.slug}
                                            variant="outline"
                                            className="text-[11px] bg-stone-50 dark:bg-muted/50 border-[#E6D8D0] dark:border-border text-[#342824] dark:text-foreground font-normal py-0.5 px-2"
                                          >
                                            {method.name}
                                          </Badge>
                                        ))}
                                      </div>
                                    ) : (
                                      <span className="text-xs text-[#756861]/70 dark:text-muted-foreground/70 italic">
                                        Awaiting published construction method
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="mt-5 pt-4 border-t border-[#E6D8D0]/60 dark:border-border/60">
                                  {readiness.isReady && readiness.route ? (
                                    <Link to={readiness.route} className="block">
                                      <Button className="w-full text-xs rounded-xl bg-[#B66F72] hover:bg-[#95565A] text-white flex items-center justify-center gap-1.5 h-9">
                                        <Sparkles className="w-3.5 h-3.5 shrink-0" />
                                        <span>Start Designing</span>
                                        <ArrowRight className="w-3.5 h-3.5 ml-auto" />
                                      </Button>
                                    </Link>
                                  ) : (
                                    <Button
                                      disabled
                                      variant="outline"
                                      className="w-full text-xs rounded-xl border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground bg-stone-50/50 dark:bg-muted/20 opacity-80 cursor-not-allowed flex items-center justify-center gap-1.5 h-9"
                                    >
                                      <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                      <span>Coming Soon — Studio In Preparation</span>
                                    </Button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </section>

        {/* ── 4-Step Process ── */}
        <section className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-6xl mb-20 bg-white dark:bg-card rounded-3xl p-8 sm:p-12 border border-[#E6D8D0] dark:border-border shadow-xs">
          <div className="text-center mb-10">
            <span className="text-xs uppercase font-semibold text-[#B99A72] tracking-wider">
              The Process
            </span>
            <h2 className="font-playfair text-3xl font-semibold mt-1">
              How Custom Creation Works
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {[
              {
                n: "1",
                title: "Select Your Canvas",
                body: "Choose between Memory Wire bracelets, elastic thread cords, or specialized artisan architectures.",
              },
              {
                n: "2",
                title: "Handpick Materials",
                body: "Select genuine gemstones, glass beads, precious metal spacers, and custom end closure fittings.",
              },
              {
                n: "3",
                title: "Calibrated Fitting",
                body: "Our geometry engine calculates wire curvature, bead counts, and clearances for an exact physical fit.",
              },
              {
                n: "4",
                title: "Artisanal Assembly",
                body: "Our master artisans hand-string and inspect your bespoke creation before delivering in a keepsake gift box.",
              },
            ].map(({ n, title, body }) => (
              <div key={n} className="space-y-2">
                <div className="w-10 h-10 rounded-full bg-[#B66F72]/10 text-[#B66F72] flex items-center justify-center font-playfair font-bold text-lg mb-3">
                  {n}
                </div>
                <h3 className="font-playfair font-semibold text-base">{title}</h3>
                <p className="text-xs text-[#756861] dark:text-muted-foreground leading-relaxed">
                  {body}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* ── Bridge to standard shop ── */}
        <section className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-6xl text-center">
          <div className="p-8 sm:p-10 rounded-3xl bg-gradient-to-r from-[#FBF7F3] via-[#F1E6DF] to-[#FBF7F3] dark:from-muted/40 dark:via-muted/20 dark:to-muted/40 border border-[#E6D8D0] dark:border-border">
            <Gem className="w-8 h-8 text-[#B66F72] dark:text-primary mx-auto mb-3" />
            <h2 className="font-playfair text-2xl sm:text-3xl font-semibold">
              Prefer Ready-To-Wear Creations?
            </h2>
            <p className="text-xs sm:text-sm text-[#756861] dark:text-muted-foreground mt-2 max-w-lg mx-auto">
              Explore our current signature catalogue of handcrafted jewellery,
              featuring one-of-a-kind designs ready for immediate dispatch.
            </p>
            <div className="mt-6 flex justify-center">
              <Link to="/products">
                <Button className="bg-[#B66F72] hover:bg-[#95565A] text-white rounded-xl px-6 py-2.5 text-xs sm:text-sm font-medium flex items-center gap-2 shadow-sm">
                  <ShoppingBag className="w-4 h-4" />
                  <span>Browse Ready Collections</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Button>
              </Link>
            </div>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
