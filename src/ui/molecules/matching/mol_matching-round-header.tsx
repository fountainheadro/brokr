import React from "react";
import type { MatchingRound } from "../../../core/matching/typ_matching";
import type { MatchingRoundStats } from "../../../hooks/useMatchingBuilderState";

export interface MolMatchingRoundHeaderProps {
  round: MatchingRound;
  stats: MatchingRoundStats;
}

const ROUND_META: Record<MatchingRound, { title: string; subtitle: string }> = {
  1: {
    title: "Runda 1",
    subtitle: "Filtru inițial de eligibilitate",
  },
  2: {
    title: "Runda 2",
    subtitle: "Structură și criterii esențiale",
  },
  3: {
    title: "Runda 3",
    subtitle: "Confort, dotări și clădire",
  },
  4: {
    title: "Runda 4",
    subtitle: "Proximități și potrivire fină",
  },
};

export const MolMatchingRoundHeader: React.FC<MolMatchingRoundHeaderProps> = React.memo(
  ({ round, stats }) => {
    const meta = ROUND_META[round];

    return (
      <div
        data-matching-round-header={round}
        className="px-3.5 py-3 bg-gray-50/95 border-b border-gray-200 flex flex-col gap-1.5 select-none"
      >
        <div className="flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="font-mono text-[12px] sm:text-[11px] font-semibold text-brand-gold tabular-nums shrink-0">
              0{round}
            </span>
            <h3 className="font-title text-[14px] sm:text-[13px] font-semibold text-brand-navy truncate">
              {meta.title}
            </h3>
          </div>
          <span className="text-[12px] sm:text-[11px] font-medium text-gray-500 tabular-nums whitespace-nowrap shrink-0">
            {stats.total} {stats.total === 1 ? "atribut" : "atribute"}
          </span>
        </div>

        <p className="text-[12px] sm:text-[11px] text-gray-500 leading-snug truncate">{meta.subtitle}</p>

        <div className="flex items-center gap-2 pt-1 text-[12px] sm:text-[11px] tabular-nums border-t border-gray-200/70">
          <span
            className={
              stats.eliminatory > 0 ? "font-semibold text-rose-700" : "font-normal text-gray-400"
            }
          >
            {stats.eliminatory} {stats.eliminatory === 1 ? "eliminatoriu" : "eliminatorii"}
          </span>
          <span aria-hidden="true" className="text-gray-300">
            ·
          </span>
          <span className="text-gray-600">
            {stats.preferential} {stats.preferential === 1 ? "preferențial" : "preferențiale"}
          </span>
        </div>
      </div>
    );
  }
);

MolMatchingRoundHeader.displayName = "MolMatchingRoundHeader";
