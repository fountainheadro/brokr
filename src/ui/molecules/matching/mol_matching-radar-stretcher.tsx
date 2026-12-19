import React from "react";
import { Compass, RotateCcw } from "lucide-react";

export type ZoneStretchMeters = 0 | 500 | 1500 | 3000;
export type BudgetStretchPercent = 0 | 5 | 10 | 15;

export interface MolMatchingRadarStretcherProps {
  zoneStretchMeters: ZoneStretchMeters;
  budgetStretchPercent: BudgetStretchPercent;
  unlockedCount: number;
  totalCandidateNearMisses: number;
  onChangeZoneStretch: (val: ZoneStretchMeters) => void;
  onChangeBudgetStretch: (val: BudgetStretchPercent) => void;
  onReset: () => void;
}

const ZONE_STEPS: Array<{ value: ZoneStretchMeters; label: string }> = [
  { value: 0, label: "Exact" },
  { value: 500, label: "+500m" },
  { value: 1500, label: "+1.5km" },
  { value: 3000, label: "+3km" },
];

const BUDGET_STEPS: Array<{ value: BudgetStretchPercent; label: string }> = [
  { value: 0, label: "Exact" },
  { value: 5, label: "+5%" },
  { value: 10, label: "+10%" },
  { value: 15, label: "+15%" },
];

/**
 * Live "Deal-Stretcher" spatial what-if bar floating at the bottom of the Match Radar canvas.
 * Lets brokers stretch zone radius and budget flexibility in real time during client calls
 * without altering the saved Cerere or Super Admin rules.
 */
export const MolMatchingRadarStretcher: React.FC<MolMatchingRadarStretcherProps> = React.memo(
  ({
    zoneStretchMeters,
    budgetStretchPercent,
    unlockedCount,
    totalCandidateNearMisses,
    onChangeZoneStretch,
    onChangeBudgetStretch,
    onReset,
  }) => {
    const isStretched = zoneStretchMeters > 0 || budgetStretchPercent > 0;

    return (
      <div className="inline-flex flex-wrap items-center justify-center gap-2 sm:gap-3 px-3 py-1.5 rounded-xl bg-white/95 backdrop-blur-sm border border-gray-200/90 shadow-md pointer-events-auto max-w-full">
        {/* Zone Radius Lever */}
        <div className="inline-flex items-center gap-1.5">
          <span className="text-[10.5px] font-medium text-gray-500 whitespace-nowrap inline-flex items-center gap-1">
            <Compass size={11} className="text-brand-gold" />
            <span>Zonă</span>
          </span>
          <div className="inline-flex items-center p-0.5 rounded-lg bg-gray-100 border border-gray-200/70">
            {ZONE_STEPS.map((step) => {
              const active = zoneStretchMeters === step.value;
              return (
                <button
                  key={step.value}
                  type="button"
                  onClick={() => onChangeZoneStretch(step.value)}
                  className={`h-5 px-1.5 rounded-md text-[10px] font-medium tabular-nums whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? step.value === 0
                        ? "bg-brand-navy text-white"
                        : "bg-amber-600 text-white"
                      : "text-gray-600 hover:text-brand-navy"
                  }`}
                >
                  {step.label}
                </button>
              );
            })}
          </div>
        </div>

        <span className="hidden sm:inline text-gray-200" aria-hidden="true">
          |
        </span>

        {/* Budget Flexibility Lever */}
        <div className="inline-flex items-center gap-1.5">
          <span className="text-[10.5px] font-medium text-gray-500 whitespace-nowrap">
            Buget
          </span>
          <div className="inline-flex items-center p-0.5 rounded-lg bg-gray-100 border border-gray-200/70">
            {BUDGET_STEPS.map((step) => {
              const active = budgetStretchPercent === step.value;
              return (
                <button
                  key={step.value}
                  type="button"
                  onClick={() => onChangeBudgetStretch(step.value)}
                  className={`h-5 px-1.5 rounded-md text-[10px] font-medium tabular-nums whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? step.value === 0
                        ? "bg-brand-navy text-white"
                        : "bg-amber-600 text-white"
                      : "text-gray-600 hover:text-brand-navy"
                  }`}
                >
                  {step.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live Feedback + Reset */}
        {isStretched ? (
          <div className="inline-flex items-center gap-1.5 pl-1 border-l border-gray-200">
            <span className="text-[10.5px] font-semibold text-amber-800 tabular-nums whitespace-nowrap">
              +{unlockedCount} {unlockedCount === 1 ? "ofertă" : "oferte"}
            </span>
            <button
              type="button"
              onClick={onReset}
              className="h-5 px-1.5 rounded-md text-[10px] text-gray-500 hover:text-brand-navy hover:bg-gray-100 inline-flex items-center gap-0.5 cursor-pointer"
              title="Revino la criteriile exacte"
            >
              <RotateCcw size={10} />
              <span>Reset</span>
            </button>
          </div>
        ) : totalCandidateNearMisses > 0 ? (
          <span className="hidden md:inline text-[10px] text-gray-400 tabular-nums whitespace-nowrap">
            {totalCandidateNearMisses} aproape-potriviri disponibile
          </span>
        ) : null}
      </div>
    );
  }
);

MolMatchingRadarStretcher.displayName = "MolMatchingRadarStretcher";
