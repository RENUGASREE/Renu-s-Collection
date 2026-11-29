import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { SEO } from "@/components/SEO";
import Navbar from "@/components/navbar";
import Footer from "@/components/footer";
import { Button } from "@/components/ui/button";
import { CustomerStudioView } from "@/components/studio/customer/CustomerStudioView";
import {
  fetchStudioCategoriesTree,
  fetchConstructionMethods,
} from "@/lib/studio/independentStudioApi";
import { fetchCustomerStudioMaterials } from "@/lib/studio/customerMaterials";
import type { PublicMaterial } from "@/lib/studio/studioApi";
import type { IStudioCategory, IStudioConstructionMethod } from "@/types/studio.types";
import { Sparkles, ArrowLeft, Clock } from "lucide-react";

export default function CustomerStudioDesigner() {
  const { subcatSlug } = useParams<{ subcatSlug: string }>();
  const [categoriesTree, setCategoriesTree] = useState<IStudioCategory[]>([]);
  const [methods, setMethods] = useState<IStudioConstructionMethod[]>([]);
  const [materials, setMaterials] = useState<PublicMaterial[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      try {
        const [treeData, methodsData, materialsData] = await Promise.all([
          fetchStudioCategoriesTree(true),
          fetchConstructionMethods(true),
          fetchCustomerStudioMaterials({ categorySlug: subcatSlug }).catch((e) => {
            console.warn("Public materials fetch warning:", e);
            return [];
          }),
        ]);

        if (!cancelled) {
          setCategoriesTree(Array.isArray(treeData) ? treeData : []);
          setMethods(Array.isArray(methodsData) ? methodsData : []);
          setMaterials(Array.isArray(materialsData) ? materialsData : []);
        }
      } catch (err) {
        console.error("Failed to load customer studio designer data:", err);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadData();
    return () => {
      cancelled = true;
    };
  }, [subcatSlug]);

  // Resolve subcategory from tree
  let matchedParent: IStudioCategory | null = null;
  let matchedSubcat: IStudioCategory | null = null;

  for (const parent of categoriesTree) {
    const sub = (parent.subcategories || []).find(
      (s) => s.slug === subcatSlug || s.id === subcatSlug
    );
    if (sub) {
      matchedParent = parent;
      matchedSubcat = sub;
      break;
    }
  }

  // Fallback: if not found by subcatSlug, find first subcategory with memory wire
  if (!matchedSubcat && categoriesTree.length > 0) {
    for (const parent of categoriesTree) {
      const sub = (parent.subcategories || []).find((s) =>
        s.slug.includes("memory-wire")
      );
      if (sub) {
        matchedParent = parent;
        matchedSubcat = sub;
        break;
      }
    }
  }

  const selectedMethodId =
    matchedSubcat?.methods?.[0]?.id ||
    methods.find((m) => m.slug === "memory-wire" || m.slug === matchedSubcat?.slug)?.id ||
    methods[0]?.id;

  return (
    <div className="min-h-screen bg-[#FBF7F3] dark:bg-background text-[#342824] dark:text-foreground flex flex-col justify-between">
      <SEO
        title={`${matchedSubcat?.name || "Bespoke Jewellery"} Designer — Renu's Collections`}
        description="Design bespoke handcrafted jewellery with our interactive manual assembly canvas, calibrated sizing, and authentic materials."
      />

      <Navbar />

      <main className="pt-24 pb-16 flex-1">
        <div className="container mx-auto px-4 sm:px-6 lg:px-8 max-w-7xl">
          {loading ? (
            <div className="py-24 text-center">
              <div className="w-8 h-8 rounded-full border-2 border-[#B66F72] border-t-transparent animate-spin mx-auto mb-3" />
              <p className="text-xs text-[#756861] dark:text-muted-foreground">
                Loading artisanal canvas & active gemstone materials…
              </p>
            </div>
          ) : !matchedSubcat ? (
            <div className="py-16 text-center max-w-md mx-auto border border-[#E6D8D0] dark:border-border rounded-2xl p-8 bg-white dark:bg-card">
              <Clock className="w-8 h-8 mx-auto text-[#B66F72] mb-3 opacity-60" />
              <h3 className="font-playfair text-xl font-semibold mb-2">
                Designer In Preparation
              </h3>
              <p className="text-xs text-[#756861] dark:text-muted-foreground mb-6">
                The requested jewellery architecture is currently undergoing workshop calibration.
              </p>
              <Link to="/create-your-own">
                <Button className="rounded-xl bg-[#B66F72] hover:bg-[#95565A] text-white text-xs gap-1.5">
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Return to Studio Landing</span>
                </Button>
              </Link>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Dedicated Customer Studio Jewellery Customizer (Phase B) */}
              <CustomerStudioView
                subcatSlug={subcatSlug}
                categories={categoriesTree}
                methods={methods}
                materials={materials}
                selectedCategoryId={matchedParent?.id}
                selectedSubcategoryId={matchedSubcat.id}
                selectedMethodId={selectedMethodId}
              />
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
