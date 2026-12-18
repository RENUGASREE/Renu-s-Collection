import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Footer from "@/components/footer";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { getAssetUrl, formatApiErrorMessage } from "@/lib/queryClient";
import { studioApi, type StudioBaseDesign, type StudioCategory, type StudioPriceQuote } from "@/lib/studioApi";
import { Sparkles, Gem, Loader2 } from "lucide-react";

// ---------------------------------------------------------------------------
// DB-driven category card. Root studio_categories become cards; their
// subcategories drive the Style toggle and the design_code suffix drives the
// Finish toggle. Coming-soon categories render with a badge and disabled CTA.
// ---------------------------------------------------------------------------

const KNOWN_FINISH_LABELS: Record<string, string> = {
  SILVER: "Silver",
  GOLD: "Gold",
  ROSE_GOLD: "Rose Gold",
  ANTIQUE: "Antique",
};

/** Detects finish key from assemblyConfig.metalFinish or a known suffix (-SILVER / -GOLD). */
function finishOfDesign(d: StudioBaseDesign): string | null {
  const cfgFinish = String(d.assemblyConfig?.metalFinish ?? "").trim().toUpperCase();
  if (cfgFinish && cfgFinish !== "NONE" && cfgFinish !== "OTHER") return cfgFinish;
  const parts = (d.designCode ?? "").split("-");
  const tail = (parts[parts.length - 1] ?? "").toUpperCase();
  return KNOWN_FINISH_LABELS[tail] ? tail : null;
}

function ToggleGroup({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { key: string; label: string; disabled?: boolean }[];
  value: string;
  onChange: (key: string) => void;
}) {
  return (
    <div>
      <p className="text-[11px] font-medium uppercase tracking-wider text-[#756861] dark:text-muted-foreground mb-1.5">
        {label}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button
            key={o.key}
            type="button"
            disabled={o.disabled}
            onClick={() => onChange(o.key)}
            className={`px-3 py-1.5 rounded-lg text-xs border transition-all ${
              value === o.key
                ? "border-[#B66F72] bg-[#B66F72]/10 text-[#B66F72] font-medium"
                : "border-[#E6D8D0] dark:border-border text-[#756861] dark:text-muted-foreground hover:border-[#D8C4BC]"
            } ${o.disabled ? "opacity-40 cursor-not-allowed" : ""}`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// DB-driven category card. Root studio_categories become cards; their
// subcategories drive the Style toggle and the design_code suffix drives the
// Finish toggle. Coming-soon categories render with a badge and disabled CTA.
// ---------------------------------------------------------------------------

function CategoryCard({
  category,
  designs,
}: {
  category: StudioCategory;
  designs: StudioBaseDesign[];
}) {
  const navigate = useNavigate();
  const activeDesigns = designs.filter((d) => d.isActive !== false);
  const subs = category.subcategories ?? [];

  // Designs that belong directly to this root (no subcategory) — used when the
  // category has no subcategories at all.
  const rootDesigns = activeDesigns.filter((d) => d.categoryId === category.id && !d.subcategoryId);
  const hasSubs = subs.length > 0;

  // Subcategories that actually have at least one active design.
  const subsWithDesigns = subs.filter((s) =>
    activeDesigns.some((d) => d.subcategoryId === s.id)
  );

  const [subId, setSubId] = useState("");
  const [finish, setFinish] = useState("");
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [quote, setQuote] = useState<StudioPriceQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);

  // Effective style selection: first subcategory with designs, else "" (root).
  const effectiveSub =
    subId && subsWithDesigns.some((s) => s.id === subId)
      ? subId
      : subsWithDesigns[0]?.id ?? "";

  const designsInStyle = hasSubs
    ? activeDesigns.filter((d) => d.subcategoryId === effectiveSub)
    : rootDesigns;

  const detectedFinishes = Array.from(
    new Set(
      designsInStyle
        .map((d) => finishOfDesign(d))
        .filter((f): f is string => Boolean(f))
    )
  );
  const effectiveFinish =
    finish && detectedFinishes.includes(finish)
      ? finish
      : detectedFinishes[0] ?? "";

  const design =
    detectedFinishes.length > 0
      ? designsInStyle.find((d) => finishOfDesign(d) === effectiveFinish) ?? designsInStyle[0] ?? null
      : designsInStyle.find((d) => d.id === selectedVariantId) ?? designsInStyle[0] ?? null;

  useEffect(() => {
    if (!design) {
      setQuote(null);
      return;
    }
    let cancelled = false;
    setQuoteLoading(true);
    studioApi
      .priceQuote({ baseDesignId: design.id })
      .then((q) => {
        if (!cancelled) setQuote(q);
      })
      .catch(() => {
        if (!cancelled) setQuote(null);
      })
      .finally(() => {
        if (!cancelled) setQuoteLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [design]);

  const comingSoon = category.status === "coming_soon";
  const coverImg = category.coverImageUrl || design?.previewMedia?.storageUrl || null;

  const subOptions = subsWithDesigns.map((s) => ({
    key: s.id,
    label: s.name,
    disabled: false,
  }));
  const finishOptions = detectedFinishes.map((key) => ({
    key,
    label: KNOWN_FINISH_LABELS[key] ?? key.charAt(0) + key.slice(1).toLowerCase(),
    disabled: false,
  }));
  const variantOptions =
    detectedFinishes.length === 0 && designsInStyle.length > 1
      ? designsInStyle.map((d) => ({
          key: d.id,
          label: d.designName || d.designCode,
          disabled: false,
        }))
      : [];

  return (
    <div className="rounded-2xl border border-[#E6D8D0] dark:border-border bg-white dark:bg-card overflow-hidden flex flex-col">
      <div className="aspect-square bg-[#F6EFEA] relative overflow-hidden">
        {coverImg ? (
          <img
            key={design?.id ?? category.id}
            src={getAssetUrl(coverImg)}
            alt={category.name}
            className="w-full h-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Gem className="w-14 h-14 text-[#D8C4BC]" />
          </div>
        )}
        {comingSoon && (
          <div className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-[#3E2F2A]/85 text-white text-[11px] font-medium tracking-wide uppercase">
            Coming Soon
          </div>
        )}
      </div>

      <div className="p-5 flex flex-col flex-1">
        <h3 className="font-serif text-xl text-[#3E2F2A] dark:text-foreground">
          {category.name}
        </h3>
        {category.description && (
          <p className="text-xs text-[#756861] dark:text-muted-foreground mt-1.5 leading-relaxed">
            {category.description}
          </p>
        )}

        {((hasSubs && subsWithDesigns.length > 0) || finishOptions.length > 0 || variantOptions.length > 0) && (
          <div className="mt-4 space-y-3">
            {hasSubs && subsWithDesigns.length > 0 && (
              <ToggleGroup
                label="Style"
                options={subOptions}
                value={effectiveSub}
                onChange={setSubId}
              />
            )}
            {finishOptions.length > 0 && (
              <ToggleGroup label="Finish" options={finishOptions} value={effectiveFinish} onChange={setFinish} />
            )}
            {variantOptions.length > 0 && (
              <ToggleGroup
                label="Design"
                options={variantOptions}
                value={design?.id ?? ""}
                onChange={setSelectedVariantId}
              />
            )}
          </div>
        )}

        <div className="mt-auto pt-5 flex items-center justify-between gap-3">
          <div className="text-xs text-[#756861] dark:text-muted-foreground">
            {comingSoon ? (
              "Launching soon"
            ) : quoteLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin inline" />
            ) : quote ? (
              <>Base <span className="font-medium text-[#3E2F2A] dark:text-foreground">₹{quote.unitPrice.toLocaleString("en-IN")}</span></>
            ) : (
              "Price on customization"
            )}
          </div>
          <Button
            disabled={!design || comingSoon}
            onClick={() => design && navigate(`/studio/${design.id}`)}
            className="bg-[#B66F72] hover:bg-[#A05A5D] text-white"
          >
            {comingSoon ? "Coming Soon" : "Customize"}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function StudioGallery() {
  const [designs, setDesigns] = useState<StudioBaseDesign[]>([]);
  const [categories, setCategories] = useState<StudioCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      studioApi.listBaseDesigns(),
      studioApi.listCategories().catch(() => [] as StudioCategory[]),
    ])
      .then(([designData, catData]) => {
        if (cancelled) return;
        setDesigns(Array.isArray(designData) ? designData : []);
        setCategories(Array.isArray(catData) ? catData : []);
      })
      .catch((err) => {
        if (!cancelled) setError(formatApiErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#FBF7F4] dark:bg-background">
      <SEO
        title="Design Your Own | Renu's Collections Studio"
        description="Create your own custom jewellery design with Renu's Collections Studio."
      />

      {/* Hero */}
      <section className="px-4 sm:px-6 pt-24 sm:pt-28 pb-10 text-center max-w-3xl mx-auto">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#B66F72]/10 text-[#B66F72] text-xs font-medium tracking-wide uppercase mb-4">
          <Sparkles className="w-3.5 h-3.5" />
          Studio
        </div>
        <h1 className="text-3xl sm:text-4xl font-serif text-[#3E2F2A] dark:text-foreground mb-3">
          Design Your Own
        </h1>
        <p className="text-[#756861] dark:text-muted-foreground text-sm sm:text-base">
          Choose your piece and style, then make it uniquely yours with
          carefully curated materials and finishes.
        </p>
      </section>

      {/* Category / bracelet-type cards */}
      <section className="px-4 sm:px-6 pb-16 max-w-5xl mx-auto">
        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {Array.from({ length: categories.length || 2 }).map((_, i) => (
              <div
                key={i}
                className="rounded-2xl border border-[#E6D8D0] dark:border-border bg-white dark:bg-card overflow-hidden animate-pulse"
              >
                <div className="aspect-[4/3] bg-[#F1E6DF]/60" />
                <div className="p-5 space-y-3">
                  <div className="h-5 w-1/2 bg-[#F1E6DF] rounded" />
                  <div className="h-3 w-full bg-[#F1E6DF] rounded" />
                  <div className="h-8 w-full bg-[#F1E6DF] rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="text-center py-16">
            <p className="text-[#B66F72] mb-4">{error}</p>
            <Button variant="outline" onClick={() => window.location.reload()}>
              Try again
            </Button>
          </div>
        ) : categories.length > 0 ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {categories.map((cat) => (
              <CategoryCard key={cat.id} category={cat} designs={designs} />
            ))}
          </div>
        ) : (
          <div className="text-center py-16 text-sm text-[#756861] dark:text-muted-foreground">
            No categories configured yet. Check back soon.
          </div>
        )}
      </section>

      <Footer />
    </div>
  );
}
