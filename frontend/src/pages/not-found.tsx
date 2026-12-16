import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import Footer from "@/components/footer";
import { SEO } from "@/components/SEO";
import { Compass, Home, ArrowLeft } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#FBF7F3] dark:bg-background flex flex-col">
      <SEO
        title="Page Not Found - Renu's Collections"
        description="The page you are looking for does not exist."
        url="https://renucollections.com/404"
      />
      <main className="flex-grow container mx-auto px-4 py-16 pt-28 flex items-center justify-center">
        <div className="text-center max-w-md">
          <div className="w-20 h-20 rounded-full bg-[#B66F72]/10 dark:bg-primary/10 flex items-center justify-center mx-auto mb-6">
            <Compass className="w-10 h-10 text-[#B66F72] dark:text-primary" />
          </div>
          <p className="text-xs uppercase tracking-widest font-semibold text-[#B99A72] mb-2">404 — Lost in the Studio</p>
          <h1 className="font-playfair text-3xl font-semibold text-[#342824] dark:text-foreground mb-3">
            This page doesn't exist
          </h1>
          <p className="text-sm text-[#756861] dark:text-muted-foreground mb-8 leading-relaxed">
            The link may be broken or the page may have moved. Let's get you back to something beautiful.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Button asChild className="bg-[#B66F72] hover:bg-[#95565A] text-white rounded-xl px-6">
              <Link to="/" className="flex items-center gap-2">
                <Home className="w-4 h-4" />
                <span>Back to Home</span>
              </Link>
            </Button>
            <Button asChild variant="outline" className="border-[#E6D8D0] dark:border-border rounded-xl px-6">
              <Link to="/products" className="flex items-center gap-2">
                <ArrowLeft className="w-4 h-4" />
                <span>Browse Collection</span>
              </Link>
            </Button>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
