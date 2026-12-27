import React, { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Bug,
  Database,
  History,
  ListTodo,
  Search,
} from "lucide-react";
import versionData from "../../../version.json";
import { CmpPlatformLayout } from "../../ui/platform/cmp_platform-layout";

export interface PgPlatformDevelopmentHubProps {
  section: "jurnal" | "raportari" | "backlog";
}

interface VersionHistoryEntry {
  version: string;
  aiInputsCount: number;
  builtAt: string;
  bumpType?: string;
  updateType?: string;
  pointsAdded?: number;
  filesAdded?: number;
  filesModified?: number;
  filesDeleted?: number;
  linesChanged?: number;
  summary?: string;
}

const UPDATE_TYPE_LABELS: Record<string, string> = {
  all: "Toate",
  addition: "Adăugare",
  modification: "Modificare",
  upgrade: "Upgrade",
  bug: "Bug",
  removal: "Eliminare",
  mixed: "Mixt",
  documentation: "Documentație",
  query: "Întrebare",
};

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("ro-RO", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export const PgPlatformDevelopmentHub: React.FC<PgPlatformDevelopmentHubProps> = ({ section }) => {
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");

  const currentVersion = `${versionData.major}.${versionData.minor}.${String(versionData.patch).padStart(3, "0")}`;
  const history = useMemo<VersionHistoryEntry[]>(
    () => (Array.isArray(versionData.history) ? (versionData.history as VersionHistoryEntry[]) : []),
    []
  );

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return history.filter((item) => {
      if (typeFilter !== "all" && item.updateType !== typeFilter) return false;
      if (!q) return true;
      return (
        String(item.summary || "").toLowerCase().includes(q) ||
        String(item.version || "").toLowerCase().includes(q) ||
        String(item.aiInputsCount || "").includes(q)
      );
    });
  }, [history, search, typeFilter]);

  if (section === "jurnal") {
    return (
      <CmpPlatformLayout title="Jurnal Versiuni">
        <div className="space-y-4">
          {/* Header & Filters */}
          <div className="bg-white border border-gray-200 rounded-xl px-4 py-3 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3 text-[13px] sm:text-xs">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-[44px] sm:w-8 h-[44px] sm:h-8 rounded-md bg-brand-navy/5 border border-brand-navy/10 text-brand-gold flex items-center justify-center shrink-0">
                <History size={15} />
              </div>
              <div className="min-w-0">
                <div className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
                  Versiune curentă {currentVersion} · {versionData.aiInputsCount} input-uri
                </div>
                <div className="text-[13px] sm:text-[11px] text-gray-500 tabular-nums">
                  Ultimul build: {formatDateTime(versionData.builtAt)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-full sm:w-64">
                <Search
                  size={13}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Caută în jurnalul de versiuni..."
                  className="w-full h-[44px] sm:h-8 pl-8 pr-3 bg-gray-50 border border-gray-200 rounded-md text-[13px] sm:text-xs focus:outline-none focus:bg-white focus:border-brand-gold"
                />
              </div>

              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                aria-label="Filtrează după tipul actualizării"
                className="h-[44px] sm:h-8 px-2.5 bg-white border border-gray-200 rounded-md text-[13px] sm:text-xs text-gray-700 focus:outline-none focus:border-brand-gold cursor-pointer"
              >
                {Object.entries(UPDATE_TYPE_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>

              <Link
                to="/platform/migration"
                className="h-[44px] sm:h-8 px-3 bg-white hover:bg-gray-50 text-gray-700 hover:text-brand-navy border border-gray-200 rounded-md text-[13px] sm:text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                title="Instrument tehnic migrare date CRM"
              >
                <Database size={12} className="text-brand-gold" />
                <span>Migrare Date</span>
              </Link>
            </div>
          </div>

          {/* Changelog Table */}
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-[13px] sm:text-xs">
                <thead>
                  <tr className="bg-gray-50/80 border-b border-gray-200 text-[13px] sm:text-[11px] font-semibold text-gray-500">
                    <th className="py-2.5 px-4 whitespace-nowrap w-[1%]">Versiune / Input</th>
                    <th className="py-2.5 px-4 whitespace-nowrap w-[1%]">Tip</th>
                    <th className="py-2.5 px-4">Rezumat</th>
                    <th className="py-2.5 px-4 whitespace-nowrap w-[1%] text-right">Modificări</th>
                    <th className="py-2.5 px-4 whitespace-nowrap w-[1%] text-right">Data</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredHistory.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-gray-400">
                        Nicio înregistrare nu corespunde filtrelor curente.
                      </td>
                    </tr>
                  ) : (
                    filteredHistory.map((entry, idx) => (
                      <tr
                        key={`${entry.version}-${entry.aiInputsCount}-${idx}`}
                        className="hover:bg-gray-50/70 transition-colors"
                      >
                        <td className="py-2.5 px-4 whitespace-nowrap font-mono tabular-nums text-[13px] sm:text-[11px] text-brand-navy font-semibold">
                          {entry.version} <span className="text-gray-400 font-normal">/ {entry.aiInputsCount}</span>
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap text-[13px] sm:text-[11px] text-gray-600">
                          {UPDATE_TYPE_LABELS[entry.updateType || ""] || entry.updateType || "—"}
                        </td>
                        <td className="py-2.5 px-4 text-gray-800">
                          {entry.summary || "—"}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap text-right text-[13px] sm:text-[11px] text-gray-500 tabular-nums">
                          {(entry.linesChanged ?? 0) > 0
                            ? `${entry.filesModified ?? 0} mod · ${entry.filesAdded ?? 0} noi · ${entry.linesChanged} linii`
                            : "—"}
                        </td>
                        <td className="py-2.5 px-4 whitespace-nowrap text-right text-[13px] sm:text-[11px] text-gray-400 tabular-nums">
                          {formatDateTime(entry.builtAt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </CmpPlatformLayout>
    );
  }

  const isRaportari = section === "raportari";

  return (
    <CmpPlatformLayout title={isRaportari ? "Raportări Tehnice" : "Backlog Produs"}>
      <div className="max-w-3xl">
        <div className="bg-white border border-gray-200 rounded-xl overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 bg-gray-50/70 border-b border-gray-100 flex items-center gap-2.5">
            <div className="w-[40px] sm:w-7 h-[40px] sm:h-7 rounded-md bg-brand-navy/5 border border-brand-navy/10 text-brand-gold flex items-center justify-center shrink-0">
              {isRaportari ? <Bug size={14} /> : <ListTodo size={14} />}
            </div>
            <h2 className="font-title text-[13px] sm:text-xs font-semibold text-brand-navy">
              {isRaportari
                ? "Raportări Erori & Feedback Tehnic"
                : "Backlog Funcționalități & Prioritizare"}
            </h2>
          </div>

          <div className="p-6 text-[13px] sm:text-xs text-gray-600 leading-relaxed space-y-2">
            {isRaportari ? (
              <p>
                Nu există raportări tehnice deschise. Bug-urile și sesizările primite din CRM vor fi
                centralizate aici împreună cu contextul tehnic și statusul rezolvării.
              </p>
            ) : (
              <p>
                Backlog-ul este gol momentan. Aici vor fi gestionate inițiativele de produs,
                îmbunătățirile planificate și prioritățile pentru versiunile următoare.
              </p>
            )}
          </div>
        </div>
      </div>
    </CmpPlatformLayout>
  );
};
