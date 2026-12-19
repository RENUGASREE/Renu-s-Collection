import { apiRequest, formatApiErrorMessage } from "@/lib/queryClient";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import Footer from "@/components/footer";
import { SEO } from "@/components/SEO";
import { AuthNoticeDialog, type AuthNoticeState } from "@/components/AuthNoticeDialog";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [notice, setNotice] = useState<AuthNoticeState | null>(null);
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setIsLoading(true);
    try {
      const trimmedEmail = email.trim();
      await apiRequest('POST', '/api/v1/auth/forgot-password', { email: trimmedEmail });
      setNotice({
        tone: "success",
        title: "Check Your Inbox",
        message: `If an account is registered with ${trimmedEmail}, we've sent a password reset link. Please also check your Spam or Promotions folder if you don't see it within a couple of minutes.`,
        secondaryLabel: "Send Again",
        onSecondary: () => {},
        primaryLabel: "Back to Login",
        onPrimary: () => navigate("/login"),
      });
    } catch (error: unknown) {
      const clean = formatApiErrorMessage(error);
      setNotice({
        title: "Couldn't Send Reset Link",
        message: clean || "We couldn't send the reset email right now. Please try again in a moment.",
        primaryLabel: "OK",
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-4">
      <SEO 
        title="Forgot Password - Renu's Collections"
        description="Reset your Renu's Collections account password. Enter your email to receive a password reset link."
        keywords="forgot password, password reset, renu's collections password, account recovery"
        url="https://renucollections.com/forgot-password"
      />
      {/* <Navbar /> */}
      <main className="flex-grow container mx-auto px-4 py-8 flex items-center justify-center">
        <div className="w-full max-w-md border p-8 rounded-lg shadow-lg">
          <h1 className="text-4xl font-bold text-center mb-6">Forgot Password</h1>
          <p className="text-center text-muted-foreground mb-6">
            Enter your email and we&apos;ll send you a link to reset your password.
          </p>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="renucollections@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <Button type="submit" className="w-full" disabled={isLoading}>
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Sending…
                </>
              ) : (
                "Send Reset Link"
              )}
            </Button>
          </form>
          <p className="text-center text-sm text-muted-foreground mt-4">
            Remember your password?{" "}
            <Link to="/login" className="text-primary hover:underline">
              Login
            </Link>
          </p>
        </div>
      </main>
      <Footer />
      <AuthNoticeDialog notice={notice} onClose={() => setNotice(null)} />
    </div>
  );
}