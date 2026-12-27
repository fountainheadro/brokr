import React from "react";
import { CheckCircle2, Info, Loader2, Sparkles } from "lucide-react";
import type { AutomationAiSectionId } from "../../core/automation/typ_ai-assist-automation";

export interface CmpAutomationAiCardProps {
  section: AutomationAiSectionId;
  checked: boolean;
  hasAiModule: boolean;
  isLoading?: boolean;
  isSaving?: boolean;
  onToggle: (next: boolean) => void;
}

const SECTION_COPY: Record<
  AutomationAiSectionId,
  {
    title: string;
    checkboxLabel: string;
    description: string;
    moduleNote: string;
    connectedToSuperAdmin: boolean;
  }
> = {
  titlu: {
    title: "Asistență AI — Titlu",
    checkboxLabel: "Folosește AI pentru generarea titlului",
    description:
      "Activează asistența AI pentru formularea automată și optimizarea titlurilor proprietăților conform structurii agenției.",
    moduleNote:
      "Disponibil doar dacă agenția are implementat și activat modulul Asistență AI în abonament.",
    connectedToSuperAdmin: false,
  },
  descriere: {
    title: "Asistență AI — Descriere",
    checkboxLabel: "Folosește AI pentru generarea descrierii",
    description:
      "Activează asistența AI pentru redactarea automată și structurarea descrierilor proprietăților pe baza datelor din CRM.",
    moduleNote:
      "Disponibil doar dacă agenția are implementat și activat modulul Asistență AI în abonament.",
    connectedToSuperAdmin: false,
  },
  caracteristici: {
    title: "Asistență AI — Caracteristici",
    checkboxLabel: "Asistență AI",
    description:
      "Când modulul „Asistență AI” este activat pentru agenție și această opțiune este bifată, agenții care importă sau adaugă manual o proprietate cu adresă completă (cel puțin stradă și număr) vor primi un banner cu butonul „Completează cu AI” pentru popularea automată a datelor geografice din Map Editor (oraș, sector, cartier, zonă, transport public, împrejurimi și priveliște).",
    moduleNote:
      "Disponibil doar dacă agenția are implementat și activat modulul Asistență AI din panoul Super Admin.",
    connectedToSuperAdmin: true,
  },
  fotografii: {
    title: "Asistență AI — Fotografii",
    checkboxLabel: "Folosește AI pentru procesarea fotografiilor",
    description:
      "Activează asistența AI pentru îmbunătățirea automată, retușarea și optimizarea fotografiilor proprietăților.",
    moduleNote:
      "Disponibil doar dacă agenția are implementat și activat modulul Asistență AI în abonament.",
    connectedToSuperAdmin: false,
  },
};

export const CmpAutomationAiCard: React.FC<CmpAutomationAiCardProps> = ({
  section,
  checked,
  hasAiModule,
  isLoading = false,
  isSaving = false,
  onToggle,
}) => {
  const copy = SECTION_COPY[section];
  const inputId = `agency-automation-ai-${section}`;

  return (
    <section className="bg-white rounded-xl border border-gray-200/80 shadow-xs overflow-hidden">
      <div className="px-5 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3 bg-gradient-to-r from-[#051D35]/[0.03] via-white to-[#BE9662]/[0.06]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-[44px] sm:w-9 h-[44px] sm:h-9 rounded-lg bg-brand-navy text-brand-gold flex items-center justify-center shrink-0 shadow-xs">
            <Sparkles size={17} />
          </div>
          <div className="min-w-0">
            <h3 className="font-title text-[14px] sm:text-sm font-semibold text-brand-navy truncate">
              {copy.title}
            </h3>
            <p className="text-[13px] sm:text-xs text-gray-500 mt-0.5">{copy.moduleNote}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {copy.connectedToSuperAdmin && (
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[13px] sm:text-[11px] font-semibold border ${
                hasAiModule
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-amber-50 text-amber-800 border-amber-200"
              }`}
            >
              {hasAiModule ? <CheckCircle2 size={12} /> : <Info size={12} />}
              {hasAiModule ? "Modul Asistență AI activ" : "Modul Asistență AI inactiv"}
            </span>
          )}
        </div>
      </div>

      <div className="p-5 space-y-4">
        <p className="text-[13px] sm:text-xs text-gray-600 leading-relaxed">{copy.description}</p>

        <div className="flex items-center justify-between gap-4 p-3.5 rounded-lg border border-gray-200/90 bg-gray-50/70">
          <label
            htmlFor={inputId}
            className="flex items-center gap-3 cursor-pointer select-none min-w-0 flex-1"
          >
            <input
              id={inputId}
              type="checkbox"
              checked={checked}
              disabled={isLoading || isSaving}
              onChange={(e) => onToggle(e.target.checked)}
              className="w-4 h-4 rounded border-gray-300 text-brand-navy focus:ring-brand-gold cursor-pointer disabled:opacity-50"
            />
            <div className="min-w-0">
              <span className="block text-[13px] sm:text-xs font-semibold text-brand-navy">
                {copy.checkboxLabel}
              </span>
              <span className="block text-[13px] sm:text-[11px] text-gray-500 mt-0.5">
                {checked
                  ? "Opțiunea AI este activată la nivelul agenției."
                  : "Opțiunea AI este dezactivată la nivelul agenției."}
              </span>
            </div>
          </label>

          <div className="flex items-center gap-2 shrink-0">
            {isSaving && (
              <span className="inline-flex items-center gap-1 text-[13px] sm:text-[11px] text-gray-500">
                <Loader2 size={13} className="animate-spin text-brand-navy" />
                Salvare...
              </span>
            )}
            <button
              type="button"
              role="switch"
              aria-checked={checked}
              aria-label={copy.checkboxLabel}
              disabled={isLoading || isSaving}
              onClick={() => onToggle(!checked)}
              className={`relative inline-flex items-center w-10 h-5.5 shrink-0 rounded-full border transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-gold focus-visible:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed ${
                checked
                  ? "bg-brand-navy border-brand-navy"
                  : "bg-slate-200 border-slate-300"
              }`}
            >
              <span
                className={`inline-block w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                  checked ? "translate-x-[20px]" : "translate-x-[2px]"
                }`}
              />
            </button>
          </div>
        </div>

        {copy.connectedToSuperAdmin && checked && !hasAiModule && (
          <div className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-amber-50 border border-amber-200/80 text-[13px] sm:text-[11px] text-amber-800">
            <Info size={14} className="shrink-0 mt-0.5 text-amber-600" />
            <span>
              Opțiunea este bifată, însă modulul <strong>Asistență AI</strong> nu este încă activat
              pentru această agenție din panoul Super Admin (<em>Configurare module agenție</em>).
              Bannerul de completare automată va apărea agenților imediat ce modulul este activat.
            </span>
          </div>
        )}
      </div>
    </section>
  );
};
