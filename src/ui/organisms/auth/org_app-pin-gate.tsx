import React, { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, FlaskConical, Loader2, LogOut } from "lucide-react";
import { useAuth } from "../../../core/auth/ctx_auth";
import { extractRootDomainFromHost } from "../../../core/tenancy/svc_tenant-resolution";

interface OrgAppPinGateProps {
  children: React.ReactNode;
}

function isRootOrPreviewHost(): boolean {
  if (typeof window === "undefined") return true;
  const host = window.location.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".run.app") ||
    host.endsWith(".web.app") ||
    host.endsWith(".firebaseapp.com") ||
    host.endsWith(".vercel.app") ||
    host.endsWith(".netlify.app")
  ) {
    return true;
  }

  const rootDomain = extractRootDomainFromHost(host);
  if (!rootDomain) return true;
  return host === rootDomain || host === `www.${rootDomain}`;
}

/**
 * Homepage / root-domain entry screen.
 * - Before login on "/": shows only the Google login button.
 * - After login on "/": replaces it with "Mergi la aplicație" and "Test" (which leads to /signup).
 * - Non-homepage routes (e.g., /signup, /platform/*) and agency subdomains render directly.
 */
export const OrgAppPinGate: React.FC<OrgAppPinGateProps> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isLoading: isAuthLoading, loginWithGoogle, logout } = useAuth();

  const [enteredUid, setEnteredUid] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isHomepageOnRootDomain = location.pathname === "/" && isRootOrPreviewHost();
  const hasEnteredApp = Boolean(user && enteredUid && enteredUid === user.uid);

  useEffect(() => {
    if (!user) {
      setEnteredUid(null);
      setErrorMessage(null);
    } else if (enteredUid && enteredUid !== user.uid) {
      setEnteredUid(null);
      setErrorMessage(null);
    }
  }, [user, enteredUid]);

  if (!isHomepageOnRootDomain || hasEnteredApp) {
    return <>{children}</>;
  }

  const handleGoogleLogin = async () => {
    setIsSigningIn(true);
    setErrorMessage(null);
    try {
      await loginWithGoogle();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Autentificarea cu Google a eșuat.";
      setErrorMessage(msg);
    } finally {
      setIsSigningIn(false);
    }
  };

  if (isAuthLoading) {
    return (
      <div className="min-h-screen bg-[#f9fafb] flex items-center justify-center p-6 select-none">
        <Loader2 size={20} className="animate-spin text-brand-gold" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#f9fafb] flex flex-col items-center justify-center p-6 select-none">
        <button
          type="button"
          onClick={handleGoogleLogin}
          disabled={isSigningIn}
          className="h-[48px] sm:h-10 px-6 bg-brand-navy hover:bg-brand-navy-hover disabled:opacity-60 text-white transition-colors rounded-md font-semibold text-[12px] sm:text-xs flex items-center justify-center gap-3 shadow-2xs cursor-pointer"
        >
          {isSigningIn ? (
            <Loader2 size={16} className="animate-spin text-brand-gold" />
          ) : (
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
          )}
          <span>Autentificare cu Google</span>
        </button>

        {errorMessage && (
          <p className="mt-3 text-[12px] sm:text-xs text-red-600 max-w-xs text-center">{errorMessage}</p>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f9fafb] flex flex-col items-center justify-center p-6 select-none">
      <div className="flex flex-col sm:flex-row items-center gap-3">
        <button
          type="button"
          onClick={() => setEnteredUid(user.uid)}
          className="h-[48px] sm:h-10 px-6 bg-brand-navy hover:bg-brand-navy-hover text-white transition-colors rounded-md font-semibold text-[12px] sm:text-xs flex items-center justify-center gap-2 shadow-2xs cursor-pointer"
        >
          <span>Mergi la aplicație</span>
          <ArrowRight size={14} className="text-brand-gold" />
        </button>

        <button
          type="button"
          onClick={() => navigate("/signup")}
          className="h-[48px] sm:h-10 px-5 bg-white hover:bg-gray-50 text-brand-navy border border-gray-300 transition-colors rounded-md font-semibold text-[12px] sm:text-xs flex items-center justify-center gap-2 shadow-2xs cursor-pointer"
        >
          <FlaskConical size={14} className="text-brand-gold" />
          <span>Test</span>
        </button>
      </div>

      <button
        type="button"
        onClick={() => void logout()}
        className="mt-4 text-[12px] sm:text-[11px] font-medium text-gray-500 hover:text-brand-navy inline-flex items-center gap-1.5 cursor-pointer transition-colors"
      >
        <LogOut size={12} />
        <span>Deconectare ({user.email})</span>
      </button>
    </div>
  );
};
