import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import Footer from "@/components/footer";
import { SEO } from "@/components/SEO";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { getAssetUrl, formatApiErrorMessage } from "@/lib/queryClient";
import { studioApi, type StudioBaseDesign } from "@/lib/studioApi";
import { Sparkles, ArrowRight, Gem } from "lucide-react";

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
          Begin with a signature base design, then make it uniquely yours with
          carefully curated materials and finishes.
        </p>
      </section>

      {/* Gallery */}
      <section className="px-4 sm:px-6 pb-16 max-w-6xl mx-auto">
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="rounded-2xl border border-[#E6D8D0] dark:border-border bg-white dark:bg-card overflow-hidden animate-pulse"
              >
                <div className="aspect-square bg-[#F1E6DF]/60" />
                <div className="p-4 space-y-2">
                  <div className="h-4 w-2/3 bg-[#F1E6DF] rounded" />
                  <div className="h-3 w-full bg-[#F1E6DF] rounded" />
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
        ) : designs.length === 0 ? (
          <div className="text-center py-20">
            <Gem className="w-10 h-10 text-[#D8C4BC] mx-auto mb-4" />
            <h2 className="text-xl font-serif text-[#3E2F2A] dark:text-foreground mb-2">
              No designs available yet
            </h2>
            <p className="text-sm text-[#756861] dark:text-muted-foreground">
              Our studio is preparing new base designs. Please check back soon.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {designs.map((design) => {
              const img = design.previewMedia?.storageUrl;
              return (
                <Link
                  key={design.id}
                  to={`/studio/${design.id}`}
                  className="group block"
                >
                  <Card className="overflow-hidden border-[#E6D8D0] dark:border-border bg-white dark:bg-card hover:shadow-lg transition-shadow h-full">
                    <div className="aspect-square bg-[#F6EFEA] relative overflow-hidden">
                      {img ? (
                        <img
                          src={getAssetUrl(img)}
                          alt={design.designName}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Gem className="w-12 h-12 text-[#D8C4BC]" />
                        </div>
                      )}
                    </div>
                    <CardContent className="p-4">
                      <h3 className="font-serif text-lg text-[#3E2F2A] dark:text-foreground group-hover:text-[#B66F72] transition-colors">
                        {design.designName}
                      </h3>
                      {design.description && (
                        <p className="text-xs text-[#756861] dark:text-muted-foreground mt-1 line-clamp-2">
                          {design.description}
                        </p>
                      )}
                      <div className="mt-3 flex items-center justify-between">
                        <span className="text-[11px] uppercase tracking-wider text-[#B66F72] font-medium">
                          Customize
                        </span>
                        <ArrowRight className="w-4 h-4 text-[#B66F72] group-hover:translate-x-1 transition-transform" />
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <Footer />
    </div>
  );
}
