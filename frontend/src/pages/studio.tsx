import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import Footer from "@/components/footer";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { getAssetUrl, formatApiErrorMessage } from "@/lib/queryClient";
import { studioApi, type StudioBaseDesign, type StudioPriceQuote } from "@/lib/studioApi";
import { Sparkles, Gem, Loader2 } from "lucide-react";

// ---------------------------------------------------------------------------
// Two-card Studio selector. Subcategory + finish toggles resolve to the real
// base-design records (matched by design_code) — nothing is hardcoded to a
// database id and no duplicate designs are created.
// ---------------------------------------------------------------------------

interface Subcategory {
  key: string;
  label: string;
}

interface BraceletTypeConfig {
  key: string;
  title: string;
  description: string;
  /** design_code prefix, e.g. MW / EL */
  codePrefix: string;
  subcategories: Subcategory[];
}

const BRACELET_TYPES: BraceletTypeConfig[] = [
  {
    key: "memory-wire",
    title: "Memory Wire Bracelet",
    description:
      "A gentle coiled wire bracelet that holds its shape beautifully — finished with a lobster clasp and ready for your choice of beads and charms.",
    codePrefix: "MW",
    subcategories: [
      { key: "NOHANG", label: "No Hanging" },
      { key: "SINGLE", label: "Single Hanging" },
      { key: "DOUBLE", label: "Double Hanging" },
    ],
  },
  {
    key: "elastic",
    title: "Elastic Thread Bracelet",
    description:
      "A soft, continuous elastic thread bracelet with delicate finishing hardware — light, flexible and endlessly personalizable.",
    codePrefix: "EL",
    subcategories: [
      { key: "NOHANG", label: "No Hanging" },
      { key: "SINGLE", label: "Single Hanging" },
    ],
  },
];

const FINISHES = [
  { key: "SILVER", label: "Silver" },
  { key: "GOLD", label: "Gold" },
];

const DEFAULT_SUB = "NOHANG";
const DEFAULT_FINISH = "SILVER";

function designCodeFor(cfg: BraceletTypeConfig, sub: string, finish: string) {
  return `${cfg.codePrefix}-${sub}-${finish}`;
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

function BraceletCard({
  cfg,
  designsByCode,
}: {
  cfg: BraceletTypeConfig;
  designsByCode: Map<string, StudioBaseDesign>;
}) {
  const navigate = useNavigate();
  const [sub, setSub] = useState(DEFAULT_SUB);
  const [finish, setFinish] = useState(DEFAULT_FINISH);
  const [quote, setQuote] = useState<StudioPriceQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);

  const design = designsByCode.get(designCodeFor(cfg, sub, finish)) ?? null;

  // Base price for the resolved design (no customizations).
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

  const subOptions = cfg.subcategories.map((s) => ({
    key: s.key,
    label: s.label,
    // Disable subcategories that have no resolvable design for the current finish.
    disabled: !designsByCode.has(designCodeFor(cfg, s.key, finish)),
  }));
  const finishOptions = FINISHES.map((f) => ({
    key: f.key,
    label: f.label,
    disabled: !designsByCode.has(designCodeFor(cfg, sub, f.key)),
  }));

  const img = design?.previewMedia?.storageUrl;

  return (
    <div className="rounded-2xl border border-[#E6D8D0] dark:border-border bg-white dark:bg-card overflow-hidden flex flex-col">
      <div className="aspect-[4/3] bg-[#F6EFEA] relative overflow-hidden">
        {img ? (
          <img
            key={design!.id}
            src={getAssetUrl(img)}
            alt={design!.designName}
            className="w-full h-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <Gem className="w-14 h-14 text-[#D8C4BC]" />
          </div>
        )}
      </div>

      <div className="p-5 flex flex-col flex-1">
        <h3 className="font-serif text-xl text-[#3E2F2A] dark:text-foreground">
          {cfg.title}
        </h3>
        <p className="text-xs text-[#756861] dark:text-muted-foreground mt-1.5 leading-relaxed">
          {cfg.description}
        </p>

        <div className="mt-4 space-y-3">
          <ToggleGroup label="Style" options={subOptions} value={sub} onChange={setSub} />
          <ToggleGroup label="Finish" options={finishOptions} value={finish} onChange={setFinish} />
        </div>

        <div className="mt-auto pt-5 flex items-center justify-between gap-3">
          <div className="text-xs text-[#756861] dark:text-muted-foreground">
            {quoteLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin inline" />
            ) : quote ? (
              <>Base <span className="font-medium text-[#3E2F2A] dark:text-foreground">₹{quote.unitPrice.toLocaleString("en-IN")}</span></>
            ) : (
              "Price on customization"
            )}
          </div>
          <Button
            disabled={!design}
            onClick={() => design && navigate(`/studio/${design.id}`)}
            className="bg-[#B66F72] hover:bg-[#A05A5D] text-white"
          >
            Customize
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function StudioGallery() {
  const [designs, setDesigns] = useState<StudioBaseDesign[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    studioApi
      .listBaseDesigns()
      .then((data) => {
        if (!cancelled) setDesigns(Array.isArray(data) ? data : []);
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

  const designsByCode = useMemo(() => {
    const map = new Map<string, StudioBaseDesign>();
    for (const d of designs) {
      if (d.isActive !== false && d.designCode) map.set(d.designCode, d);
    }
    return map;
  }, [designs]);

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
          Choose your bracelet style, then make it uniquely yours with
          carefully curated materials and finishes.
        </p>
      </section>

      {/* Two bracelet cards */}
      <section className="px-4 sm:px-6 pb-16 max-w-5xl mx-auto">
        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {Array.from({ length: 2 }).map((_, i) => (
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
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {BRACELET_TYPES.map((cfg) => (
              <BraceletCard key={cfg.key} cfg={cfg} designsByCode={designsByCode} />
            ))}
          </div>
        )}
      </section>

      <Footer />
    </div>
  );
}
