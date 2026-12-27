import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, LifeBuoy, Megaphone } from "lucide-react";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";

export interface PgPlatformComunicareHubProps {
  section: "anunturi" | "suport";
}

export const PgPlatformComunicareHub: React.FC<PgPlatformComunicareHubProps> = ({ section }) => {
  const isAnunturi = section === "anunturi";

  return (
    <CmpPlatformLayout title={isAnunturi ? "Anunțuri Platformă" : "Suport Agenții"}>
      <div className="max-w-3xl">
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 bg-gray-50/70 border-b border-gray-100 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md bg-brand-navy/5 border border-brand-navy/10 text-brand-gold flex items-center justify-center shrink-0">
                {isAnunturi ? <Megaphone size={14} /> : <LifeBuoy size={14} />}
              </div>
              <h2 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy truncate">
                {isAnunturi
                  ? "Anunțuri & Informări Globale către Agenții"
                  : "Tichete & Solicitări de Suport"}
              </h2>
            </div>
          </div>

          <div className="p-6 space-y-4 text-[13px] sm:text-xs text-gray-600">
            {isAnunturi ? (
              <>
                <p className="leading-relaxed">
                  Aici vei putea publica bannere informative, alerte de mentenanță programată și
                  notificări directe afișate în panoul agențiilor partenere.
                </p>
                <div className="pt-2 flex flex-wrap items-center gap-3">
                  <Link
                    to="/platform/news"
                    className="h-[44px] sm:h-8 px-3.5 bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md font-semibold text-[13px] sm:text-xs inline-flex items-center gap-1.5 transition-colors shadow-xs"
                  >
                    <span>Deschide Știri Platformă</span>
                    <ArrowRight size={13} className="text-brand-gold" />
                  </Link>
                </div>
              </>
            ) : (
              <>
                <p className="leading-relaxed">
                  Nu există tichete de suport active în acest moment. Solicitările trimise de
                  administratori și agenți vor apărea aici pentru preluare și urmărire.
                </p>
                <div className="pt-2 flex flex-wrap items-center gap-3">
                  <Link
                    to="/platform/agencies"
                    className="h-[44px] sm:h-8 px-3.5 bg-brand-navy hover:bg-brand-navy-hover text-white rounded-md font-semibold text-[13px] sm:text-xs inline-flex items-center gap-1.5 transition-colors shadow-xs"
                  >
                    <span>Vezi Lista Agențiilor</span>
                    <ArrowRight size={13} className="text-brand-gold" />
                  </Link>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </CmpPlatformLayout>
  );
};
