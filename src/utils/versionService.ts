// Automated Real Estate CRM Versioning System — Option B (Weighted Semantic 3-Level)
// Format: X.Y.ZZZ / inputs (DD.MM.YYYY, HH:mm)
// - X (Major): Official product milestones (bumped via --major)
// - Y (Minor): New features / modules (bumped via --minor, auto-promoted on multi-file feature additions, or on Z rollover at 1000)
// - ZZZ (Patch / Modification Points, 000–999): Objective modification score calculated at build time from file & block diffs
// - aiInputsCount: Total AI Studio modification builds/inputs
// - builtAt: Exact build timestamp baked into version.json (no localStorage drift)

import versionManifest from "../../version.json";

export type VersionBumpType = "major" | "minor" | "patch" | "input";

export interface VersionHistoryEntry {
  version: string;
  aiInputsCount: number;
  builtAt: string;
  bumpType: VersionBumpType;
  pointsAdded: number;
  filesAdded: number;
  filesModified: number;
  filesDeleted: number;
  linesChanged: number;
  summary: string;
}

export interface VersionData {
  major: number;
  minor: number;
  patch: number;
  aiInputsCount: number;
  lastUpdated: string;
}

export interface CurrentVersionInfo {
  major: number;
  minor: number;
  patch: number;
  aiInputsCount: number;
  versionCode: string; // e.g. "0.18.001"
  builtAt: string; // ISO build timestamp
  dateFormatted: string; // e.g. "04.12.2026, 12:40"
  fullDisplay: string; // e.g. "0.18.001 / 177 04.12.2026, 12:40"
  lastChange: VersionHistoryEntry | null;
  history: VersionHistoryEntry[];
}

export const BASE_AI_INPUTS_COUNT = Number(versionManifest.aiInputsCount) || 177;

export function formatVersionTimestamp(isoString: string): string {
  const parsed = Date.parse(isoString);
  const d = Number.isNaN(parsed) ? new Date() : new Date(parsed);
  const day = String(d.getDate()).padStart(2, "0");
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, "0");
  const minutes = String(d.getMinutes()).padStart(2, "0");
  return `${day}.${month}.${year}, ${hours}:${minutes}`;
}

function normalizeHistoryEntries(raw: unknown): VersionHistoryEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => {
      const bumpRaw = String(item.bumpType || "patch");
      const bumpType: VersionBumpType =
        bumpRaw === "major" || bumpRaw === "minor" || bumpRaw === "input" ? bumpRaw : "patch";
      return {
        version: String(item.version || ""),
        aiInputsCount: Number(item.aiInputsCount) || 0,
        builtAt: String(item.builtAt || versionManifest.builtAt || ""),
        bumpType,
        pointsAdded: Number(item.pointsAdded) || 0,
        filesAdded: Number(item.filesAdded) || 0,
        filesModified: Number(item.filesModified) || 0,
        filesDeleted: Number(item.filesDeleted) || 0,
        linesChanged: Number(item.linesChanged) || 0,
        summary: String(item.summary || "Actualizare aplicație"),
      };
    });
}

export function getCurrentVersion(): CurrentVersionInfo {
  const major = Math.max(0, Number(versionManifest.major) || 0);
  const minor = Math.max(0, Number(versionManifest.minor) || 0);
  const patch = Math.max(0, Number(versionManifest.patch) || 0);
  const aiInputsCount = Math.max(1, Number(versionManifest.aiInputsCount) || BASE_AI_INPUTS_COUNT);
  const builtAt = String(versionManifest.builtAt || new Date().toISOString());

  const patchFormatted = String(patch).padStart(3, "0");
  const versionCode = `${major}.${minor}.${patchFormatted}`;
  const dateFormatted = formatVersionTimestamp(builtAt);
  const fullDisplay = `${versionCode} / ${aiInputsCount} ${dateFormatted}`;
  const history = normalizeHistoryEntries(versionManifest.history);

  return {
    major,
    minor,
    patch,
    aiInputsCount,
    versionCode,
    builtAt,
    dateFormatted,
    fullDisplay,
    lastChange: history[0] || null,
    history,
  };
}

export function getVersionHistory(): VersionHistoryEntry[] {
  return getCurrentVersion().history;
}
