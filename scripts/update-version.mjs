#!/usr/bin/env node
/**
 * Automated 3-Level Weighted Semantic Versioning Script (Option B)
 * Format: X.Y.ZZZ / inputs (DD.MM.YYYY, HH:mm)
 *
 * Levels:
 * - X (Major): Official product milestones (bumped via --major).
 * - Y (Minor): New features / modules (bumped via --minor, or auto-detected when >= 3 new files & >= 40 pts, or when Z overflows 999).
 * - ZZZ (Patch / Modification Points, 000-999): Objective modification score calculated from actual file & 10-line block diffs against .version-snapshot.json.
 * - aiInputsCount: Total user prompts/inputs since project start; increments by +1 on EVERY user input (automatically on code-change builds, or via --input on non-code turns; never double-counts on clean rebuilds).
 *
 * Update types (--type):
 *   query | bug | upgrade | modification | addition | removal | documentation | mixed
 *
 * Usage:
 *   node scripts/update-version.mjs --type modification --note "Ajustat formular lead-uri"
 *   node scripts/update-version.mjs --minor --type addition --note "Adăugat modul nou"
 *   node scripts/update-version.mjs --major --type upgrade --note "Lansare v1.0"
 *   node scripts/update-version.mjs --input --type query --note "Răspuns întrebare utilizator"
 *   node scripts/update-version.mjs --set-inputs 180
 *   node scripts/update-version.mjs --init-snapshot
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

const VERSION_FILE = path.join(ROOT_DIR, "version.json");
const SNAPSHOT_FILE = path.join(ROOT_DIR, ".version-snapshot.json");
const MAX_HISTORY_ENTRIES = 30;
const VALID_UPDATE_TYPES = new Set([
  "query",
  "bug",
  "upgrade",
  "modification",
  "addition",
  "removal",
  "documentation",
  "mixed",
]);

const TRACKED_DIRS = ["src", "server", "config", "shared", "ai", "lib", "design"];
const TRACKED_ROOT_FILES = ["server.ts", "index.html", "vite.config.ts", "firestore.rules"];
const TRACKED_EXTENSIONS = new Set([
  ".ts",
  ".tsx",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".css",
  ".html",
  ".json",
  ".rules",
]);
const IGNORED_DIRS = new Set([
  "node_modules",
  "dist",
  ".git",
  ".aistudio",
  "public",
  "tests",
]);
const IGNORED_FILES = new Set([
  "version.json",
  ".version-snapshot.json",
  "package-lock.json",
]);

function sha1(content) {
  return crypto.createHash("sha1").update(content).digest("hex");
}

function buildFileFingerprint(absPath) {
  const raw = fs.readFileSync(absPath, "utf8");
  const normalized = raw.replace(/\r\n/g, "\n");
  const linesArr = normalized.split("\n");
  const chunkSize = 10;
  const blockHashes = [];
  for (let i = 0; i < linesArr.length; i += chunkSize) {
    const chunk = linesArr.slice(i, i + chunkSize).join("\n");
    blockHashes.push(sha1(chunk).slice(0, 8));
  }
  return {
    hash: sha1(normalized).slice(0, 16),
    lines: linesArr.length,
    blockHashes,
  };
}

function walkTrackedFiles(dirAbs, out) {
  if (!fs.existsSync(dirAbs)) return;
  const entries = fs.readdirSync(dirAbs, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith(".") && entry.name !== ".env.example") continue;
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      walkTrackedFiles(path.join(dirAbs, entry.name), out);
    } else if (entry.isFile()) {
      if (IGNORED_FILES.has(entry.name)) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!TRACKED_EXTENSIONS.has(ext)) continue;
      const absPath = path.join(dirAbs, entry.name);
      const relPath = path.relative(ROOT_DIR, absPath).split(path.sep).join("/");
      out[relPath] = buildFileFingerprint(absPath);
    }
  }
}

function collectCurrentSnapshot() {
  const snapshot = {};
  for (const dir of TRACKED_DIRS) {
    walkTrackedFiles(path.join(ROOT_DIR, dir), snapshot);
  }
  for (const file of TRACKED_ROOT_FILES) {
    const absPath = path.join(ROOT_DIR, file);
    if (fs.existsSync(absPath) && fs.statSync(absPath).isFile()) {
      snapshot[file] = buildFileFingerprint(absPath);
    }
  }
  return snapshot;
}

function countChangedBlocks(prevBlocks = [], nextBlocks = []) {
  const maxLen = Math.max(prevBlocks.length, nextBlocks.length);
  let diff = 0;
  for (let i = 0; i < maxLen; i++) {
    if (prevBlocks[i] !== nextBlocks[i]) diff++;
  }
  return diff;
}

function computeDiffMetrics(prevSnapshot, nextSnapshot) {
  let filesAdded = 0;
  let filesModified = 0;
  let filesDeleted = 0;
  let linesChanged = 0;
  let rawPoints = 0;

  const allPaths = new Set([
    ...Object.keys(prevSnapshot || {}),
    ...Object.keys(nextSnapshot || {}),
  ]);

  for (const relPath of allPaths) {
    const prev = prevSnapshot?.[relPath];
    const next = nextSnapshot?.[relPath];

    if (!prev && next) {
      filesAdded++;
      linesChanged += next.lines;
      const filePts = Math.min(25, 3 + Math.floor(next.lines / 25));
      rawPoints += filePts;
    } else if (prev && !next) {
      filesDeleted++;
      linesChanged += prev.lines;
      rawPoints += 2;
    } else if (prev && next && prev.hash !== next.hash) {
      filesModified++;
      const netLineDelta = Math.abs(next.lines - prev.lines);
      const changedBlocks = countChangedBlocks(prev.blockHashes, next.blockHashes);
      const approxLines = Math.max(netLineDelta, changedBlocks * 8, 1);
      linesChanged += approxLines;
      const filePts = Math.min(20, 1 + Math.floor(approxLines / 20));
      rawPoints += filePts;
    }
  }

  const hasChanges = filesAdded > 0 || filesModified > 0 || filesDeleted > 0;
  const pointsAdded = hasChanges ? Math.min(250, Math.max(1, rawPoints)) : 0;

  return {
    hasChanges,
    filesAdded,
    filesModified,
    filesDeleted,
    linesChanged,
    pointsAdded,
  };
}

function formatVersionCode(major, minor, patch) {
  return `${major}.${minor}.${String(patch).padStart(3, "0")}`;
}

function buildAutoSummary(metrics) {
  const parts = [];
  if (metrics.filesAdded > 0) {
    parts.push(`${metrics.filesAdded} ${metrics.filesAdded === 1 ? "fișier nou" : "fișiere noi"}`);
  }
  if (metrics.filesModified > 0) {
    parts.push(`${metrics.filesModified} ${metrics.filesModified === 1 ? "fișier modificat" : "fișiere modificate"}`);
  }
  if (metrics.filesDeleted > 0) {
    parts.push(`${metrics.filesDeleted} ${metrics.filesDeleted === 1 ? "fișier șters" : "fișiere șterse"}`);
  }
  if (metrics.linesChanged > 0) {
    parts.push(`~${metrics.linesChanged} linii`);
  }
  return parts.length > 0 ? parts.join(", ") : "Actualizare versiune";
}

function resolveUpdateType(explicitType, bumpType, metrics, summary) {
  const normalized = String(explicitType || "").trim().toLowerCase();
  if (VALID_UPDATE_TYPES.has(normalized)) {
    return normalized;
  }

  const s = String(summary || "").toLowerCase();
  if (bumpType === "input") {
    if (s.includes("doc") || s.includes("agents.md") || s.includes("reguli")) {
      return "documentation";
    }
    return "query";
  }
  if (s.includes("remediere") || s.includes("corectare") || s.includes("eroare") || s.includes("bug") || s.includes("fix")) {
    return "bug";
  }
  if (s.includes("doc") || s.includes("agents.md") || s.includes("readme")) {
    return "documentation";
  }
  if (metrics.filesAdded > 0 && metrics.filesModified === 0 && metrics.filesDeleted === 0) {
    return "addition";
  }
  if (metrics.filesDeleted > 0 && metrics.filesAdded === 0 && metrics.filesModified === 0) {
    return "removal";
  }
  if (bumpType === "major" || bumpType === "minor") {
    return metrics.filesModified > 0 ? "upgrade" : "addition";
  }
  if ((metrics.filesAdded > 0 && metrics.filesModified > 0) || (metrics.filesAdded > 0 && metrics.filesDeleted > 0)) {
    return "mixed";
  }
  return "modification";
}

function parseArgs(argv) {
  const args = {
    major: false,
    minor: false,
    input: false,
    setInputs: null,
    initSnapshot: false,
    note: process.env.VERSION_NOTE || "",
    type: process.env.VERSION_TYPE || "",
  };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === "--major") args.major = true;
    else if (token === "--minor") args.minor = true;
    else if (token === "--input") args.input = true;
    else if (token === "--init-snapshot") args.initSnapshot = true;
    else if (token === "--set-inputs" && argv[i + 1]) {
      const parsed = Number.parseInt(argv[i + 1], 10);
      if (Number.isFinite(parsed) && parsed >= 0) args.setInputs = parsed;
      i++;
    } else if (token.startsWith("--set-inputs=")) {
      const parsed = Number.parseInt(token.slice("--set-inputs=".length), 10);
      if (Number.isFinite(parsed) && parsed >= 0) args.setInputs = parsed;
    } else if (token === "--type" && argv[i + 1]) {
      args.type = argv[i + 1];
      i++;
    } else if (token.startsWith("--type=")) {
      args.type = token.slice("--type=".length);
    } else if (token === "--note" && argv[i + 1]) {
      args.note = argv[i + 1];
      i++;
    }
  }
  return args;
}

function readJsonSafe(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const nowIso = new Date().toISOString();

  const currentManifest = readJsonSafe(VERSION_FILE) || {
    scheme: "option-b-weighted-semantic-3level",
    major: 0,
    minor: 18,
    patch: 1,
    aiInputsCount: 176,
    builtAt: nowIso,
    history: [],
  };

  // Explicit override of historical prompt/input counter
  if (args.setInputs !== null) {
    const updatedManifest = {
      ...currentManifest,
      aiInputsCount: args.setInputs,
      builtAt: nowIso,
    };
    if (Array.isArray(updatedManifest.history) && updatedManifest.history.length > 0) {
      updatedManifest.history[0] = {
        ...updatedManifest.history[0],
        aiInputsCount: args.setInputs,
      };
    }
    fs.writeFileSync(VERSION_FILE, JSON.stringify(updatedManifest, null, 2) + "\n", "utf8");
    console.log(
      `[version] Contor inputs sincronizat -> ${formatVersionCode(
        updatedManifest.major,
        updatedManifest.minor,
        updatedManifest.patch
      )} / ${updatedManifest.aiInputsCount}`
    );
    return;
  }

  const nextSnapshot = collectCurrentSnapshot();
  const prevSnapshot = readJsonSafe(SNAPSHOT_FILE);

  // Initialize baseline snapshot cleanly without inflating version on first setup
  if (!prevSnapshot || args.initSnapshot) {
    fs.writeFileSync(
      SNAPSHOT_FILE,
      JSON.stringify({ updatedAt: nowIso, files: nextSnapshot }, null, 2) + "\n",
      "utf8"
    );
    const updatedManifest = {
      ...currentManifest,
      builtAt: nowIso,
    };
    if (Array.isArray(updatedManifest.history) && updatedManifest.history.length > 0 && args.initSnapshot) {
      updatedManifest.history[0] = {
        ...updatedManifest.history[0],
        builtAt: nowIso,
      };
    }
    fs.writeFileSync(VERSION_FILE, JSON.stringify(updatedManifest, null, 2) + "\n", "utf8");
    console.log(
      `[version] Snapshot inițializat (${Object.keys(nextSnapshot).length} fișiere) -> ${formatVersionCode(
        updatedManifest.major,
        updatedManifest.minor,
        updatedManifest.patch
      )} / ${updatedManifest.aiInputsCount}`
    );
    return;
  }

  const metrics = computeDiffMetrics(prevSnapshot.files || {}, nextSnapshot);

  // Skip version bump on clean rebuilds unless --major, --minor, or --input was explicitly requested
  if (!metrics.hasChanges && !args.major && !args.minor && !args.input) {
    console.log(
      `[version] Nicio modificare detectată -> rămâne ${formatVersionCode(
        currentManifest.major,
        currentManifest.minor,
        currentManifest.patch
      )} / ${currentManifest.aiInputsCount}`
    );
    return;
  }

  let major = Number(currentManifest.major) || 0;
  let minor = Number(currentManifest.minor) || 0;
  let patch = Number(currentManifest.patch) || 0;
  let aiInputsCount = (Number(currentManifest.aiInputsCount) || 0) + 1;
  let bumpType = "patch";

  const autoMinorFeature = metrics.filesAdded >= 3 && metrics.pointsAdded >= 40;

  if (args.major) {
    major += 1;
    minor = 0;
    patch = 0;
    bumpType = "major";
  } else if (args.minor || autoMinorFeature) {
    minor += 1;
    patch = Math.min(999, Math.max(metrics.hasChanges ? 1 : 0, metrics.pointsAdded));
    bumpType = "minor";
  } else if (!metrics.hasChanges && args.input) {
    bumpType = "input";
  } else {
    patch += metrics.pointsAdded;
    if (patch >= 1000) {
      minor += Math.floor(patch / 1000);
      patch = patch % 1000;
    }
  }

  const versionCode = formatVersionCode(major, minor, patch);
  const defaultSummary =
    bumpType === "input" ? "Întrebare utilizator (fără modificări de cod)" : buildAutoSummary(metrics);
  const summary = (args.note || "").trim() || defaultSummary;
  const updateType = resolveUpdateType(args.type, bumpType, metrics, summary);

  const entry = {
    version: versionCode,
    aiInputsCount,
    builtAt: nowIso,
    bumpType,
    updateType,
    pointsAdded: metrics.pointsAdded,
    filesAdded: metrics.filesAdded,
    filesModified: metrics.filesModified,
    filesDeleted: metrics.filesDeleted,
    linesChanged: metrics.linesChanged,
    summary,
  };

  const prevHistory = Array.isArray(currentManifest.history) ? currentManifest.history : [];
  const nextManifest = {
    scheme: "option-b-weighted-semantic-3level",
    major,
    minor,
    patch,
    aiInputsCount,
    builtAt: nowIso,
    history: [entry, ...prevHistory].slice(0, MAX_HISTORY_ENTRIES),
  };

  fs.writeFileSync(VERSION_FILE, JSON.stringify(nextManifest, null, 2) + "\n", "utf8");
  fs.writeFileSync(
    SNAPSHOT_FILE,
    JSON.stringify({ updatedAt: nowIso, files: nextSnapshot }, null, 2) + "\n",
    "utf8"
  );

  console.log(
    `[version] ${updateType.toUpperCase()} (${bumpType}) -> ${versionCode} / ${aiInputsCount} (+${metrics.pointsAdded} pct | ${summary})`
  );
}

main();
