import React, { useState } from "react";
import { Download, Share, X } from "lucide-react";
import { usePWAInstall } from "../../../hooks/usePWAInstall";

/**
 * Header-integrated PWA install trigger button.
 * - Automatically hides when already running in standalone installed mode.
 * - Fires the native browser install dialog on Chromium/Android/Desktop.
 * - Displays a compact iOS Safari "Add to Home Screen" guide on iPhone/iPad.
 */
export const MolPwaInstallButton: React.FC = React.memo(() => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="h-full aspect-square md:aspect-auto md:px-3 flex items-center justify-center md:gap-2 border-l border-gray-200 hover:bg-gray-50 text-brand-navy transition-colors cursor-pointer select-none shrink-0 focus:outline-none"
        title="Instalează aplicația brokr."
        aria-label="Instalează aplicația"
      >
        <Download size={16} className="text-brand-gold shrink-0 block" />
        <span className="hidden md:inline text-[13px] font-semibold leading-none whitespace-nowrap">
          Instalează
        </span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="h-full aspect-square md:aspect-auto md:px-3 flex items-center justify-center md:gap-2 border-l border-gray-200 hover:bg-gray-50 text-brand-navy transition-colors cursor-pointer select-none shrink-0 focus:outline-none"
          title="Instalează pe iPhone / iPad"
          aria-label="Instalează pe iPhone sau iPad"
        >
          <Download size={16} className="text-brand-gold shrink-0 block" />
          <span className="hidden md:inline text-[13px] font-semibold leading-none whitespace-nowrap">
            Instalează
          </span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-ios-install-title"
          >
            <div className="w-full max-w-sm rounded-xl bg-white border border-gray-200 p-5 shadow-xl">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3
                  id="pwa-ios-install-title"
                  className="font-title text-[16px] font-bold text-brand-navy"
                >
                  Instalează brokr. pe iOS
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="w-8 h-8 rounded-md flex items-center justify-center text-gray-500 hover:bg-gray-100 hover:text-brand-navy cursor-pointer"
                  aria-label="Închide"
                >
                  <X size={16} />
                </button>
              </div>
              <ol className="space-y-2.5 text-[14px] text-gray-700 leading-relaxed">
                <li className="flex items-start gap-2">
                  <span className="font-semibold text-brand-navy shrink-0">1.</span>
                  <span>
                    Apasă butonul{" "}
                    <strong className="inline-flex items-center gap-1 text-brand-navy">
                      <Share size={13} className="text-brand-gold" /> Share
                    </strong>{" "}
                    din bara Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-semibold text-brand-navy shrink-0">2.</span>
                  <span>
                    Derulează în jos și selectează{" "}
                    <strong className="text-brand-navy">Add to Home Screen</strong>.
                  </span>
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full h-10 rounded-lg bg-brand-navy hover:bg-brand-navy-hover text-white text-[13px] font-semibold transition-colors cursor-pointer"
              >
                Am înțeles
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
});

MolPwaInstallButton.displayName = "MolPwaInstallButton";
