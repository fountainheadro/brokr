import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Building2, Check, ChevronDown, LayoutGrid, ShieldCheck } from "lucide-react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "../../../lib/firebase";
import { getApiAuthHeaders } from "../../../lib/apiAuth";
import { useTenantContext } from "../../../core/tenancy/ctx_tenant";
import { canAccessAnyAgencyAdminPage } from "../../../core/tenancy/svc_rbac";

export type WorkspaceAreaKey = "operational" | "administrativ" | "sistem";

interface WorkspaceAreaOption {
  id: WorkspaceAreaKey;
  label: string;
  path: string;
  icon: React.ReactNode;
}

// Module-level session cache keyed by Firebase UID so switching views never re-fetches /api/platform/me
const superAdminCache = new Map<string, boolean>();
const superAdminInflight = new Map<string, Promise<boolean>>();

async function resolveIsPlatformSuperAdmin(uid: string): Promise<boolean> {
  if (superAdminCache.has(uid)) {
    return Boolean(superAdminCache.get(uid));
  }
  const existing = superAdminInflight.get(uid);
  if (existing) return existing;

  const promise = (async () => {
    try {
      const headers = await getApiAuthHeaders();
      const res = await fetch("/api/platform/me", { headers });
      const ok = res.ok;
      superAdminCache.set(uid, ok);
      return ok;
    } catch {
      return false;
    } finally {
      superAdminInflight.delete(uid);
    }
  })();

  superAdminInflight.set(uid, promise);
  return promise;
}

export interface MolWorkspaceAreaSwitcherProps {
  currentArea: WorkspaceAreaKey;
  onNavigate?: () => void;
  className?: string;
}

/**
 * Pill-shaped workspace area switcher placed in the main menu header, immediately left
 * of the collapse/close button. Switches between Operațional, Administrativ, and (for
 * verified Platform Super Admins only) Sistem.
 */
export const MolWorkspaceAreaSwitcher: React.FC<MolWorkspaceAreaSwitcherProps> = React.memo(({
  currentArea,
  onNavigate,
  className = "",
}) => {
  const navigate = useNavigate();
  const { tenantContext, isPlatformAdminHost } = useTenantContext();
  const [authUid, setAuthUid] = useState<string | null>(() => auth.currentUser?.uid || null);
  const [isPlatformSuperAdmin, setIsPlatformSuperAdmin] = useState<boolean>(() =>
    auth.currentUser?.uid ? Boolean(superAdminCache.get(auth.currentUser.uid)) : false
  );
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setAuthUid(u?.uid || null);
      if (!u?.uid) {
        setIsPlatformSuperAdmin(false);
      } else if (superAdminCache.has(u.uid)) {
        setIsPlatformSuperAdmin(Boolean(superAdminCache.get(u.uid)));
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    let active = true;
    if (!authUid) {
      setIsPlatformSuperAdmin(false);
      return;
    }
    void resolveIsPlatformSuperAdmin(authUid).then((ok) => {
      if (active) setIsPlatformSuperAdmin(ok);
    });
    return () => {
      active = false;
    };
  }, [authUid]);

  useEffect(() => {
    if (!isOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const canSeeAdministrativ =
    canAccessAnyAgencyAdminPage(tenantContext?.role) ||
    isPlatformSuperAdmin ||
    currentArea === "administrativ";
  const canSeeSistem = isPlatformSuperAdmin || currentArea === "sistem";

  const options: WorkspaceAreaOption[] = [
    {
      id: "operational",
      label: "Operațional",
      path: "/",
      icon: <LayoutGrid size={13} className="shrink-0" />,
    },
    ...(canSeeAdministrativ
      ? [
          {
            id: "administrativ" as const,
            label: "Administrativ",
            path: "/agency/admin",
            icon: <Building2 size={13} className="shrink-0" />,
          },
        ]
      : []),
    ...(canSeeSistem
      ? [
          {
            id: "sistem" as const,
            label: "Sistem",
            path: "/platform/dashboard",
            icon: <ShieldCheck size={13} className="shrink-0" />,
          },
        ]
      : []),
  ];

  // Hide switcher completely for standard agents/call center who only have access to Operațional
  if (options.length <= 1) {
    return null;
  }

  const activeOption = options.find((opt) => opt.id === currentArea) || options[0];

  const handleSelectOption = (option: WorkspaceAreaOption) => {
    setIsOpen(false);
    onNavigate?.();

    if (option.id === currentArea) return;

    if (
      option.id === "operational" &&
      isPlatformAdminHost &&
      typeof window !== "undefined"
    ) {
      const host = window.location.hostname.toLowerCase();
      const rootDomain = host.startsWith("admin.") ? host.slice("admin.".length) : "highline.ro";
      window.location.href = `${window.location.protocol}//agency.${rootDomain}/`;
      return;
    }

    navigate(option.path);
  };

  return (
    <div ref={containerRef} className={`relative shrink-0 ${className}`}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={`Zonă activă: ${activeOption.label}. Schimbă zona de lucru`}
        title="Schimbă zona de lucru"
        className={`h-[40px] sm:h-7 px-2 rounded-full border text-[13px] sm:text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold/60 ${
          isOpen
            ? "bg-brand-navy text-white border-brand-navy"
            : "bg-gray-100/90 hover:bg-gray-200/80 text-brand-navy border-gray-200"
        }`}
      >
        <span className="truncate max-w-[92px]">{activeOption.label}</span>
        <ChevronDown
          size={11}
          className={`shrink-0 transition-transform duration-150 ${
            isOpen ? "rotate-180 text-brand-gold" : "text-gray-500"
          }`}
        />
      </button>

      {isOpen && (
        <div
          role="menu"
          aria-label="Zone de lucru"
          className="absolute right-0 top-full mt-1.5 w-44 rounded-xl bg-white border border-gray-200 shadow-lg py-1 z-[400] overflow-hidden"
        >
          {options.map((opt) => {
            const isActive = opt.id === currentArea;
            return (
              <button
                key={opt.id}
                type="button"
                role="menuitemradio"
                aria-checked={isActive}
                onClick={() => handleSelectOption(opt)}
                className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-[14px] sm:text-[12px] transition-colors cursor-pointer focus:outline-none ${
                  isActive
                    ? "bg-gray-100/90 text-brand-navy font-semibold"
                    : "text-gray-700 hover:bg-gray-50 hover:text-brand-navy font-medium"
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className={isActive ? "text-brand-gold" : "text-gray-400"}>
                    {opt.icon}
                  </span>
                  <span className="truncate">{opt.label}</span>
                </span>
                {isActive && <Check size={13} className="text-brand-gold shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
});

MolWorkspaceAreaSwitcher.displayName = "MolWorkspaceAreaSwitcher";
