import type { Request, Response } from "express";
import { GoogleGenAI, Type } from "@google/genai";
import { AiWorkerService } from "../workers/svc_ai-worker";
import { DailyQuotaTracker } from "../monitoring/svc_daily-quota-tracker";
import { AutomationConfigRepository } from "../../src/core/automation/repo_automation-config";
import {
  normalizeTitleAutomationRule,
  type TitleAutomationRule,
} from "../../src/core/automation/typ_title-automation";
import { TenantResolutionService } from "../../src/core/tenancy/svc_tenant-resolution";
import { QuotaService } from "../../src/core/subscription/svc_quota";
import { TelemetryCollectorService } from "../../src/core/telemetry/svc_telemetry-collector";
import { AiUsageEventRepository } from "../../src/core/telemetry/repo_ai-usage-events";
import { resolveAiActorFromRequest } from "../../src/core/telemetry/typ_ai-usage-events";
import { generateStandardAdTitle } from "../../src/utils/propertyTitleGenerator";

let _geminiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI {
  if (!_geminiClient) {
    _geminiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY || "",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return _geminiClient;
}

function recordExtractionRouteError(params: {
  req: Request;
  featureId: "extract_property_basic" | "extract_property_full" | "generate_property_text";
  model: string;
  err: any;
  propertyId?: string;
}): void {
  try {
    const rawMsg = String(params.err?.message || params.err || "Eroare apel AI");
    const lower = rawMsg.toLowerCase();
    const statusNum = Number(params.err?.statusCode || params.err?.status || 0);
    const isCreditsDepleted =
      statusNum === 402 ||
      lower.includes("prepayment credits") ||
      lower.includes("credits are depleted");
    const isRateLimited =
      !isCreditsDepleted &&
      (statusNum === 429 ||
        lower.includes("resource_exhausted") ||
        lower.includes("quota") ||
        lower.includes("rate limit") ||
        lower.includes("429"));
    AiUsageEventRepository.record({
      featureId: params.featureId,
      actor: resolveAiActorFromRequest(params.req),
      model: params.model,
      promptTokens: 0,
      outputTokens: 0,
      costUsd: 0,
      status: isRateLimited ? "rate_limited" : "error",
      errorCode: isCreditsDepleted
        ? "GEMINI_CREDITS_DEPLETED"
        : typeof params.err?.code === "string" && params.err.code.trim()
          ? params.err.code.trim()
          : isRateLimited
            ? "GEMINI_QUOTA_EXCEEDED"
            : "AI_EXTRACTION_ERROR",
      errorMessage: isCreditsDepleted
        ? "Creditele preplătite Google AI Studio (Gemini) sunt epuizate (HTTP 402). Alimentați soldul în https://aistudio.google.com/billing."
        : isRateLimited
          ? "Limita de solicitări Gemini a fost atinsă temporar. Reîncercați peste câteva momente."
          : rawMsg.slice(0, 260),
      httpStatus: isCreditsDepleted ? 402 : statusNum || (isRateLimited ? 429 : 500),
      propertyId: params.propertyId,
    });
  } catch {
    // Telemetry is non-fatal
  }
}

/**
 * Resolves the active agency's Title Automation Rule from tenant context, host, or payload.
 */
export function resolveTitleAutomationRuleForReq(req: any): TitleAutomationRule {
  try {
    let tenantId = String(req?.tenantContext?.tenantId || req?.auth?.tenantId || "").trim();
    if (!tenantId) {
      const rawHost =
        (req.headers?.["x-forwarded-host"] as string) ||
        (req.headers?.host as string) ||
        req.hostname ||
        "";
      const devOverride =
        (req.headers?.["x-tenant-override"] as string) ||
        (req.query?.simulate_tenant as string) ||
        null;
      const resolved = TenantResolutionService.resolveDomain(
        rawHost,
        devOverride,
        process.env.NODE_ENV === "production"
      );
      if (resolved?.tenantId) tenantId = resolved.tenantId;
    }
    if (tenantId) {
      return AutomationConfigRepository.getByTenantId(tenantId).titleRule;
    }
    if (req.body?.titleAutomationRule && typeof req.body.titleAutomationRule === "object") {
      return normalizeTitleAutomationRule(req.body.titleAutomationRule);
    }
    return AutomationConfigRepository.getByTenantId("ten_brokr_default").titleRule;
  } catch {
    return AutomationConfigRepository.getByTenantId("ten_brokr_default").titleRule;
  }
}

/**
 * POST /api/extract-basic
 * Extracts basic property attributes using server-side Gemini inside isolated tenant quota.
 */
export async function handleExtractBasic(req: Request, res: Response) {
  let reservationId: string | null = null;
  try {
    const { content, title } = req.body;
    const cleanContent = (content || "").trim();
    const cleanTitle = (title || "").trim();
    if (!cleanContent && !cleanTitle) {
      return res.status(400).json({ error: "Content and Title parameters are required" });
    }
    const finalTitle = cleanTitle || "Proprietate imobiliară";
    const finalContent = cleanContent || finalTitle;
    const titleRule = resolveTitleAutomationRuleForReq(req);

    const tenantId = req.tenantContext!.tenantId;
    const estimatedTokens = Math.max(
      500,
      Math.min(4000, Math.ceil((finalContent.length + finalTitle.length) / 3))
    );
    reservationId = QuotaService.reserveAiQuota(tenantId, estimatedTokens);

    console.log(`[Server] Process /api/extract-basic for Title: ${finalTitle}`);
    const actor = resolveAiActorFromRequest(req);
    let actualTokens: number | null = null;
    const result = await AiWorkerService.extractBasicIsolated(
      tenantId,
      finalContent,
      finalTitle,
      titleRule,
      {
        tenantId,
        actor,
        onUsage: (usage) => {
          if (usage.totalTokens > 0) actualTokens = usage.totalTokens;
        },
      }
    );
    QuotaService.commitAiQuota(reservationId, actualTokens ?? estimatedTokens);
    return res.json(result);
  } catch (e: any) {
    if (reservationId) QuotaService.refundAiQuota(reservationId);
    recordExtractionRouteError({
      req,
      featureId: "extract_property_basic",
      model: "gemini-3.1-flash-lite",
      err: e,
    });
    console.error("[Server] /api/extract-basic error:", e);
    return res
      .status(e?.statusCode || 500)
      .json({ error: e.message || "Failed to extract basic data" });
  }
}

/**
 * POST /api/extract-data
 * Extracts full structured CRM property data using server-side Gemini.
 */
export async function handleExtractData(req: Request, res: Response) {
  let reservationId: string | null = null;
  try {
    const { content, title, imageUrls, propertyId, propertyUrl } = req.body;
    const cleanContent = (content || "").trim();
    const cleanTitle = (title || "").trim();
    if (!cleanContent && !cleanTitle) {
      return res.status(400).json({ error: "Content and Title parameters are required" });
    }
    const finalTitle = cleanTitle || "Proprietate imobiliară";
    const finalContent = cleanContent || finalTitle;
    const titleRule = resolveTitleAutomationRuleForReq(req);

    const tenantId = req.tenantContext!.tenantId;
    const estimatedTokens = Math.max(
      1200,
      Math.min(8000, Math.ceil((finalContent.length + finalTitle.length) / 2))
    );
    reservationId = QuotaService.reserveAiQuota(tenantId, estimatedTokens);

    console.log(`[Server] Process /api/extract-data for Property ID: ${propertyId || "GOL"}`);
    const actor = resolveAiActorFromRequest(req);
    let actualTokens: number | null = null;
    const result = await AiWorkerService.extractFullDataIsolated(
      tenantId,
      finalContent,
      finalTitle,
      imageUrls,
      propertyId,
      propertyUrl,
      titleRule,
      {
        tenantId,
        actor,
        propertyId,
        onUsage: (usage) => {
          if (usage.totalTokens > 0) actualTokens = usage.totalTokens;
        },
      }
    );
    QuotaService.commitAiQuota(reservationId, actualTokens ?? estimatedTokens);
    return res.json(result);
  } catch (e: any) {
    if (reservationId) QuotaService.refundAiQuota(reservationId);
    recordExtractionRouteError({
      req,
      featureId: "extract_property_full",
      model: "gemini-4-hydrogen",
      err: e,
      propertyId: req.body?.propertyId ? String(req.body.propertyId) : undefined,
    });
    console.error("[Server] /api/extract-data error:", e);
    return res
      .status(e?.statusCode || 500)
      .json({ error: e.message || "Failed to extract content data" });
  }
}

function syncDescriptionHeadingTitle(desc: string, finalTitle: string): string {
  if (!desc || !finalTitle) return desc;
  return desc.replace(/^((?:📌[^\n]*\n)?(?:🏡|🏢)\s*).+$/m, `$1${finalTitle}`);
}

function generateLocalTemplateText(body: any) {
  const {
    category,
    transactionType,
    zone,
    specs,
    dotari,
    utilitati,
    propertyId,
    forcedTitle,
    originalTitle,
    originalDescription,
  } = body;
  const catRaw = String(category || "Apartament").trim();
  const z = String(zone || "").trim();
  const idStr = propertyId ? String(propertyId).trim() : "";
  const camereRaw = String(specs?.detalii?.camere || "").trim();
  const suprafataRaw = String(specs?.suprafete?.utila || "")
    .replace(/\s*mp$/i, "")
    .trim();
  const etajRaw = String(specs?.detalii?.etaj || "").trim();
  const totalEtajeRaw = String(
    specs?.detalii?.totalEtaje || specs?.alteDetalii?.nrEtaje || ""
  ).trim();
  const compartimentareRaw = String(specs?.detalii?.compartimentare || "").trim();
  const anConstructieRaw = String(
    specs?.detalii?.anConstructie || specs?.alteDetalii?.anConstructie || ""
  ).trim();
  const anRenovareRaw = String(
    specs?.detalii?.anRenovare || specs?.alteDetalii?.anRenovare || ""
  ).trim();
  const rawSource = `${originalTitle || ""}\n${originalDescription || ""}`;
  const normSource = rawSource
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  const resolvedTitle =
    (typeof forcedTitle === "string" && forcedTitle.trim()) ||
    generateStandardAdTitle({
      transactionType,
      categoria: catRaw,
      camere: camereRaw,
      suprafataUtila: suprafataRaw,
      etaj: etajRaw,
      zona: z,
      compartimentare: compartimentareRaw,
      propertyId: idStr,
      rawTitle: originalTitle || "",
      rawText: originalDescription || "",
    }) ||
    `${catRaw}${camereRaw ? ` ${camereRaw}` : ""}${z ? ` | ${z}` : ""}`;

  const isGarsoniera =
    /garsonier|studio/i.test(catRaw) ||
    camereRaw === "1" ||
    /^1\s*camer/i.test(camereRaw) ||
    /\bgarsonier[aă]\b/i.test(rawSource);
  const isCommercial = /birou|comercial|industrial|hala|depozit/i.test(catRaw);
  const isCasa = /cas[aă]|vil[aă]/i.test(catRaw);

  const roomsNumMatch = camereRaw.match(/\d+/);
  const subjectLabel = isCommercial
    ? catRaw
    : isCasa
      ? `Casă${roomsNumMatch ? ` ${roomsNumMatch[0]} camere` : ""}`
      : isGarsoniera
        ? "Garsonieră"
        : `Apartament${roomsNumMatch ? ` ${roomsNumMatch[0]} camere` : ""}`;

  const nounPronoun = isCommercial
    ? "Spațiul"
    : isCasa
      ? "Casa"
      : isGarsoniera
        ? "Garsoniera"
        : "Apartamentul";
  const situatWord = isCasa || isGarsoniera ? "situată" : "situat";

  const s1Parts: string[] = [];
  const headChunks: string[] = [subjectLabel];
  if (compartimentareRaw && compartimentareRaw !== "-") {
    headChunks.push(compartimentareRaw.toLowerCase());
  }
  if (suprafataRaw && suprafataRaw !== "-") {
    headChunks.push(`cu o suprafață utilă de ${suprafataRaw} mp`);
  }
  s1Parts.push(headChunks.join(" "));

  if (etajRaw && etajRaw !== "-") {
    const etajLower = etajRaw.toLowerCase();
    const etajPhrase =
      etajLower === "parter" ||
      etajLower === "demisol" ||
      etajLower === "mansardă" ||
      etajLower === "mansarda"
        ? `la ${etajLower}`
        : `la etajul ${etajRaw}${totalEtajeRaw && totalEtajeRaw !== "-" ? `/${totalEtajeRaw}` : ""}`;
    s1Parts.push(etajPhrase);
  }
  if (z && z.toLowerCase() !== "nespecificat" && z.toLowerCase() !== "bucurești") {
    s1Parts.push(`${situatWord} în zona ${z}`);
  } else if (z) {
    s1Parts.push(`${situatWord} în ${z}`);
  }
  const metroMatch = rawSource.match(
    /la\s+(?:aprox\.?\s*|circa\s*)?\d+\s*(?:m|metri|min(?:ute)?)\s*(?:de\s+(?:mers(?:\s+pe\s+jos)?\s+)?)?(?:de\s+|față\s+de\s+|fata\s+de\s+)?(?:sta[țt]ia\s+de\s+)?metrou(?:\s+[A-Z0-9][A-Za-zĂÂÎȘȚăâîșț0-9\-]*(?:\s+[A-Z][A-Za-zĂÂÎȘȚăâîșț0-9\-]*){0,3})?/i
  );
  if (metroMatch) {
    s1Parts.push(metroMatch[0].replace(/\s+/g, " ").trim());
  }
  const sentence1 = `${s1Parts.join(", ")}.`;

  const s2Clauses: string[] = [];
  const mobilatVal = Array.isArray(dotari?.mobilat)
    ? dotari.mobilat[0]
    : typeof dotari?.mobilat === "string"
      ? dotari.mobilat
      : "";
  const utilareVal = String(dotari?.utilare || "").trim();
  const isMobilatComplet =
    /complet|lux|modern/i.test(mobilatVal) ||
    /\bmobilat[aă]?\s*(si|și)\s*utilat[aă]?\s*complet/i.test(rawSource);
  const isUtilatComplet =
    /complet/i.test(utilareVal) ||
    /\bmobilat[aă]?\s*(si|și)\s*utilat[aă]?\s*complet/i.test(rawSource);
  const isNemobilat = /nemobilat|f[aă]r[aă]/i.test(mobilatVal);

  if (isMobilatComplet && isUtilatComplet) {
    s2Clauses.push(
      isCasa || isGarsoniera
        ? "este mobilată și utilată complet"
        : "este mobilat și utilat complet"
    );
  } else if (isMobilatComplet) {
    s2Clauses.push(isCasa || isGarsoniera ? "este mobilată complet" : "este mobilat complet");
  } else if (/par[țt]ial/i.test(mobilatVal)) {
    s2Clauses.push(isCasa || isGarsoniera ? "este mobilată parțial" : "este mobilat parțial");
  } else if (isNemobilat) {
    s2Clauses.push(isCasa || isGarsoniera ? "se predă nemobilată" : "se predă nemobilat");
  }

  const locuriParcare = String(dotari?.numarLocuriParcare || "").trim();
  const tipParcare = String(dotari?.tipParcare || "").trim();
  const hasNegativeParking =
    /f[aă]r[aă]|nu\b/i.test(locuriParcare) || /f[aă]r[aă]|nu\b/i.test(tipParcare);
  if (!hasNegativeParking && (locuriParcare || tipParcare)) {
    const parkText = [
      locuriParcare || "loc de parcare",
      tipParcare && !/inclus/i.test(tipParcare) ? `(${tipParcare.toLowerCase()})` : "",
    ]
      .filter(Boolean)
      .join(" ");
    s2Clauses.push(`are inclus ${parkText}`);
  } else if (!hasNegativeParking && /\bloc\s+de\s+parcare\b/i.test(normSource)) {
    s2Clauses.push("dispune de loc de parcare");
  }

  const sentences: string[] = [sentence1];
  if (s2Clauses.length > 0) {
    sentences.push(`${nounPronoun} ${s2Clauses.join(" și ")}.`);
  }

  const highlights: string[] = [];
  if (anConstructieRaw && /^\d{4}$/.test(anConstructieRaw)) {
    highlights.push(`imobil construit în ${anConstructieRaw}`);
  }
  if (anRenovareRaw && /^\d{4}$/.test(anRenovareRaw)) {
    highlights.push(`renovat în ${anRenovareRaw}`);
  }
  const incalzireArr = Array.isArray(utilitati?.sistemIncalzire)
    ? utilitati.sistemIncalzire
    : utilitati?.sistemIncalzire
      ? [utilitati.sistemIncalzire]
      : [];
  const incalzireStr = incalzireArr.join(" ").toLowerCase();
  if (
    /central[aă]\s*proprie/i.test(incalzireStr) ||
    /\bcentral[aă]\s*proprie\b/i.test(normSource)
  ) {
    highlights.push("centrală proprie");
  }
  if (/\bincalzire\s+in\s+pardoseala\b/i.test(normSource)) {
    highlights.push("încălzire în pardoseală");
  }
  if (/\baer\s+conditionat\b|\bac\b/i.test(normSource)) {
    highlights.push("aer condiționat");
  }
  if (/\bteras[aă]\b/i.test(normSource)) {
    highlights.push("terasă");
  } else if (/\bbalcon\b/i.test(normSource) || Number(specs?.detalii?.balcoane) > 0) {
    highlights.push("balcon");
  }
  if (/\bprima\s+inchiriere\b/i.test(normSource)) {
    highlights.push("prima închiriere");
  }
  if (highlights.length > 0) {
    sentences.push(`Printre dotări și beneficii se numără: ${highlights.join(", ")}.`);
  }

  return { title: resolvedTitle, description: sentences.join(" ") };
}

/**
 * POST /api/generate-ai-text
 * On-demand AI generation of concise Romanian property title and description summary.
 */
export async function handleGenerateAiText(req: Request, res: Response) {
  let reservationId: string | null = null;
  try {
    const {
      category,
      transactionType,
      zone,
      price,
      specs,
      dotari,
      utilitati,
      originalTitle,
      originalDescription,
      propertyId,
      forcedTitle,
    } = req.body;
    const cleanForcedTitle = typeof forcedTitle === "string" ? forcedTitle.trim() : "";
    const tenantId = req.tenantContext!.tenantId;
    if (!process.env.GEMINI_API_KEY) {
      QuotaService.consumeQuota(tenantId, "ai_requests", 1);
      return res.json(generateLocalTemplateText(req.body));
    }
    reservationId = QuotaService.reserveAiQuota(tenantId, 1200);

    const forcedTitleInstruction = cleanForcedTitle
      ? `\n- TITLU OBLIGATORIU (din regula agenției): "${cleanForcedTitle}" — returnează EXACT acest titlu în câmpul 'title'.`
      : "";

    const prompt = `
EȘTI UN COPYWRITER IMOBILIAR DE TOP.
Sarcina ta este să generezi un TITLU și o DESCRIERE SCURTĂ, FLUENTĂ ȘI CONCISĂ sub forma unui rezumat al celor mai importante atribute ale proprietății.

DATE PROPRIETATE:
- Categorie: ${category || "Apartament"}
- Tip Tranzacție: ${transactionType || "Vânzare"}
- Zonă: ${zone || "Nespecificată"}
- Preț: ${price || "N/A"}
- ID Proprietate: ${propertyId ? String(propertyId).trim() : ""}
- Specificații tehnice: ${JSON.stringify(specs || {})}
- Dotări: ${JSON.stringify(dotari || {})}
- Utilități: ${JSON.stringify(utilitati || {})}
- Titlu original: "${String(originalTitle || "")}"
- Descriere originală (din pagina externă): "${String(originalDescription || "").substring(0, 3500)}"${forcedTitleInstruction}

REGULI STRICTE:
1. EXCLUSIV DATE REALE: Folosește STRICT informațiile reale din datele proprietății, titlul original și descrierea originală. NICIODATĂ nu inventa și nu presupune cartiere/zone, stații de metrou, distanțe, parcuri, suprafețe, locuri de parcare, an construcție, dotări sau finisaje care nu apar explicit în datele primite!
2. STILUL DESCRIERII (REZUMAT DE ATRIBUTE):
   - Scrie un text natural, clar, profesionist în limba română (2–4 propoziții fluide, un singur paragraf sau două paragrafe scurte), care rezumă cele mai importante atribute reale ale proprietății.
   - Exemplu de stil dorit: "Apartament 2 camere decomandat cu o suprafață de 45 mp, situat în zona Aviației, la 300m de stația de metrou M2 Aurel Vlaicu. Apartamentul este mobilat și utilat complet și are inclus 1 loc de parcare."
   - Îmbogățește rezumatul cu orice alte aspecte importante detectate în textul original al anunțului (de ex.: etaj / regim de înălțime, an construcție sau renovare, balcon/terasă, centrală proprie, încălzire în pardoseală, aer condiționat, prima închiriere, lift, boxă, vedere liberă, proximități reale față de transport/parcuri/centre de interes, condiții relevante).
   - FĂRĂ emoji-uri, FĂRĂ linii separatoare (━━━━━), FĂRĂ secțiuni cu titluri (ex. AVANTAJE, DOTĂRI, SUPORT), FĂRĂ texte standard de agenție (fără "consultanță dedicată", "ANAF", "contactează-ne telefonic") și FĂRĂ antet cu ID sau titlu repetat în descriere.
3. CONFIDENȚIALITATE ADRESĂ: Niciodată nu include numărul străzii, numele străzii exacte cu număr, numărul blocului, scara, apartamentul sau denumiri de complexe rezidențiale în titlu ori descriere. Folosește exclusiv zona/cartierul general.
4. FĂRĂ COMISION 0%: Elimină complet orice mențiune de "0% comision", "comision 0", "fără comision".
5. STRUCTURĂ TITLU: Tip imobil + număr camere/încăperi sau suprafață mp | Zonă | Pct. de interes | Dotări | Parcare (sub 70 de caractere, cu excepția cazului în care există un TITLU OBLIGATORIU furnizat mai sus).

Returnează un JSON strict cu următoarele chei:
{
  "title": "Titlul proprietății",
  "description": "Rezumatul concis și natural al atributelor proprietății"
}
`;

    const ai = getGeminiClient();
    const response = await AiWorkerService.runGeminiTaskIsolated(
      req.tenantContext!.tenantId,
      "gemini_generate_ai_text",
      () => {
        let timer: ReturnType<typeof setTimeout> | null = null;
        return Promise.race([
          ai.models.generateContent({
            model: "gemini-3.1-flash-lite",
            contents: [{ text: prompt }],
            config: {
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  description: { type: Type.STRING },
                },
                required: ["title", "description"],
              },
            },
          }),
          new Promise<never>((_, reject) => {
            timer = setTimeout(
              () => reject(new Error("Gemini generate-ai-text timed out after 30s")),
              30_000
            );
          }),
        ]).finally(() => {
          if (timer) clearTimeout(timer);
        });
      }
    );

    const text = response.text;
    DailyQuotaTracker.recordGeminiResponse({
      model: "gemini-3.1-flash-lite",
      response,
      fallbackPromptChars: prompt.length,
      fallbackOutputChars: text?.length || 0,
    });
    const textUsage = TelemetryCollectorService.recordGeminiResponseForTenant({
      tenantId: req.tenantContext!.tenantId,
      model: "gemini-3.1-flash-lite",
      response,
      fallbackPromptChars: prompt.length,
      fallbackOutputChars: text?.length || 0,
    });
    AiUsageEventRepository.recordFromGeminiResponse({
      featureId: "generate_property_text",
      actor: resolveAiActorFromRequest(req),
      model: "gemini-3.1-flash-lite",
      response,
      fallbackPromptChars: prompt.length,
      fallbackOutputChars: text?.length || 0,
      propertyId: propertyId ? String(propertyId) : undefined,
    });
    if (!text) throw new Error("Nu s-a primit niciun răspuns de la Gemini");
    const parsed = JSON.parse(text);
    const finalTitle = cleanForcedTitle || String(parsed.title || "").trim();
    const finalDescription = syncDescriptionHeadingTitle(
      String(parsed.description || "").trim(),
      finalTitle
    );
    if (reservationId) {
      const committedTokens =
        textUsage.totalTokens > 0
          ? textUsage.totalTokens
          : Math.max(400, Math.ceil((prompt.length + text.length) / 4));
      QuotaService.commitAiQuota(reservationId, committedTokens);
    }
    return res.json({ title: finalTitle, description: finalDescription });
  } catch (e: any) {
    if (reservationId) QuotaService.refundAiQuota(reservationId);
    recordExtractionRouteError({
      req,
      featureId: "generate_property_text",
      model: "gemini-3.1-flash-lite",
      err: e,
      propertyId: req.body?.propertyId ? String(req.body.propertyId) : undefined,
    });
    if (e?.statusCode === 429) {
      return res.status(429).json({ error: e.message || "Quota AI depășită." });
    }
    const errStr = e?.message || String(e || "");
    if (
      !errStr.includes("402") &&
      !errStr.includes("RESOURCE_EXHAUSTED") &&
      !errStr.includes("prepayment credits")
    ) {
      console.warn(
        "[Server] /api/generate-ai-text failed (using local template fallback):",
        errStr
      );
    }
    const fallback = generateLocalTemplateText(req.body);
    return res.json(fallback);
  }
}
