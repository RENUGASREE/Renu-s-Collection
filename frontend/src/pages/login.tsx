import { useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { useAuth } from "../contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import Footer from "@/components/footer";
import { apiRequest, formatApiErrorMessage } from "../lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { SEO } from "@/components/SEO";
import { AuthNoticeDialog, type AuthNoticeState } from "@/components/AuthNoticeDialog";

export default function Login() {
  const [identifier, setIdentifier] = useState(""); // email or username
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [notice, setNotice] = useState<AuthNoticeState | null>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { login } = useAuth();
  const { toast } = useToast();

  const fromState = (location.state as { from?: { pathname?: string; search?: string } } | null)?.from;
  const redirectTarget =
    fromState?.pathname && fromState.pathname !== "/login"
      ? `${fromState.pathname}${fromState.search || ""}`
      : "/";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setIsLoading(true);
    try {
      const response = await apiRequest('POST', '/api/v1/auth/login', { email: identifier.trim(), password });
      const data = await response.json();
      login(
        data.data.accessToken,
        {
          id: data.data.user.id,
          username: data.data.user.username,
          email: data.data.user.email,
          role: data.data.user.role,
        },
        data.data.refreshToken
      );
      toast({ title: "Login successful", description: "Welcome back!" });
      navigate(redirectTarget, { replace: true });
    } catch (error: any) {
      const raw = String(error?.message || "");
      const clean = formatApiErrorMessage(error);
      const isCredentialMismatch =
        raw.startsWith("401:") ||
        clean.toLowerCase().includes("invalid email or password") ||
        clean.toLowerCase().includes("sign in with google");
      const isRateLimited = raw.startsWith("429:") || clean.toLowerCase().includes("too many");

      if (isRateLimited) {
        setNotice({
          title: "Please Wait a Moment",
          message: "Too many login attempts in a short time. Please wait a minute and try again.",
          primaryLabel: "Got It",
        });
      } else if (isCredentialMismatch) {
        setNotice({
          title: "Let's Double-Check Your Details",
          message:
            clean.toLowerCase().includes("google")
              ? clean
              : "The email or password you entered didn't match our records. It happens—please check for any typo or Caps Lock and try again.",
          secondaryLabel: "Forgot Password?",
          onSecondary: () => navigate("/forgot-password"),
          primaryLabel: "Try Again",
          onPrimary: () => {
            setTimeout(() => passwordInputRef.current?.focus(), 50);
          },
        });
      } else {
        setNotice({
          title: "Unable to Sign In",
          message: clean || "Please check your details and try again.",
          primaryLabel: "Try Again",
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col items-center justify-center p-4">
      <SEO 
        title="Login - Renu's Collections"
        description="Login to your Renu's Collections account to access your orders, customize jewelry, and manage your profile."
        keywords="login, account access, renu's collections login, jewelry account, customer login"
        url="https://renucollections.com/login"
      />
      <div className="w-full max-w-md">
        <main className="flex-grow container mx-auto px-4 py-8 flex items-center justify-center">
          <div className="w-full max-w-md border p-8 rounded-lg shadow-lg">
            <h1 className="text-4xl font-bold text-center mb-6">Login</h1>
            <form className="space-y-4" onSubmit={handleSubmit}>
              <div>
                <Label htmlFor="identifier">Email</Label>
                <Input
                  id="identifier"
                  name="identifier"
                  type="email"
                  autoComplete="username"
                  required
                  placeholder="Enter your email"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Input
                    ref={passwordInputRef}
                    id="password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pr-12"
                  />
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      setShowPassword(!showPassword);
                    }}
                    className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-500 hover:text-gray-700 focus:outline-none cursor-pointer"
                    tabIndex={-1}
                  >
                    {showPassword ? (
                      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"></path>
                        <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c4.418 0 8.167 2.943 9.393 7a10.44 10.44 0 0 1-3.3 4.878"></path>
                        <path d="M6.61 6.61A13.892 13.892 0 0 0 2 12c1.227 4.057 4.975 7 9.393 7"></path>
                        <line x1="2" y1="2" x2="22" y2="22"></line>
                      </svg>
                    ) : (
                      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"></path>
                        <circle cx="12" cy="12" r="3"></circle>
                      </svg>
                    )}
                  </button>
                </div>
              </div>
              <Button type="submit" className="w-full" disabled={isLoading}>
                {isLoading ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Logging in…
                  </>
                ) : (
                  "Login"
                )}
              </Button>
            </form>
            <p className="text-center text-sm text-muted-foreground mt-4">
              Don't have an account?{" "}
              <Link to="/register" className="text-primary hover:underline">
                Register
              </Link>
            </p>
            <p className="text-center text-sm text-muted-foreground mt-2">
              <Link to="/forgot-password" className="text-primary hover:underline">
                Forgot Password?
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