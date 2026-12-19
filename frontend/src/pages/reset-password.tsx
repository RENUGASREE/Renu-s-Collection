import { apiRequest, formatApiErrorMessage } from "@/lib/queryClient";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import Footer from "@/components/footer";
import { useToast } from "@/hooks/use-toast";
import { SEO } from "@/components/SEO";
import { AuthNoticeDialog, type AuthNoticeState } from "@/components/AuthNoticeDialog";

export default function ResetPassword() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [notice, setNotice] = useState<AuthNoticeState | null>(null);
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") || "";
  const navigate = useNavigate();
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      setNotice({
        title: "Reset Link Expired or Missing",
        message: "This password reset link is incomplete or expired. Please request a fresh reset email.",
        secondaryLabel: "Request New Link",
        onSecondary: () => navigate("/forgot-password"),
        primaryLabel: "OK",
      });
      return;
    }
    if (password !== confirmPassword) {
      setNotice({
        title: "Passwords Don't Match",
        message: "Please make sure both password fields match before saving.",
        primaryLabel: "Fix Passwords",
      });
      return;
    }
    if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
      setNotice({
        title: "Choose a Stronger Password",
        message: "Your new password needs at least 8 characters with both a letter and a number.",
        primaryLabel: "OK",
      });
      return;
    }

    if (isLoading) return;
    setIsLoading(true);
    try {
      await apiRequest("POST", "/api/v1/auth/reset-password", { token, password });
      toast({ title: "Password reset successful", description: "You can now log in." });
      navigate("/login");
    } catch (error: unknown) {
      setNotice({
        title: "Unable to Reset Password",
        message: formatApiErrorMessage(error) || "This reset link may have expired. Please request a new one.",
        secondaryLabel: "Request New Link",
        onSecondary: () => navigate("/forgot-password"),
        primaryLabel: "OK",
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-4">
      <SEO
        title="Reset Password - Renu's Collections"
        description="Reset your Renu's Collections account password."
        url="https://renucollections.com/reset-password"
      />
      <div className="w-full max-w-md">
        <main className="flex-grow container mx-auto px-4 py-8 flex items-center justify-center">
          <div className="w-full max-w-md border p-8 rounded-lg shadow-lg">
            <h1 className="text-4xl font-bold text-center mb-6">Reset Password</h1>
            <p className="text-center text-muted-foreground mb-6">
              Enter your new password below.
            </p>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Label htmlFor="password">New Password</Label>
                <Input
                  id="password"
                  type="password"
                  placeholder="Min 8 chars, letter + number"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label htmlFor="confirmPassword">Confirm New Password</Label>
                <Input
                  id="confirmPassword"
                  type="password"
                  placeholder="********"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
              </div>
              <Button type="submit" className="w-full" disabled={!token || isLoading}>
                {isLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Resetting…
                  </>
                ) : (
                  "Reset Password"
                )}
              </Button>
            </form>
            <p className="text-center text-sm text-muted-foreground mt-4">
              <Link to="/login" className="text-primary hover:underline">
                Back to Login
              </Link>
            </p>
          </div>
        </main>
        <Footer />
      </div>
      <AuthNoticeDialog notice={notice} onClose={() => setNotice(null)} />
    </div>
  );
}
