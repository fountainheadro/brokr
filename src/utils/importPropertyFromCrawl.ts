import { leadsService, type Lead } from "../services/leadsService";
import {
  contactsService,
  getDefaultContactStatus,
  type Contact,
  type ContactType,
} from "../services/contactsService";
import { entityIdService } from "../services/entityIdService";
import { applyLeadTitleAndDescriptionRules } from "./applyLeadContentRules";
import { isPlaceholderText } from "./criteriaValueParsers";
import { resolveContactDisplayCode } from "./entityIdFormat";
import { auth } from "../lib/firebase";
import { getApiAuthHeaders } from "../lib/apiAuth";

export interface ImportPropertyParams {
  url?: string;
  html?: string;
  targetEntityKind?: "property" | "lead" | "cerere";
  defaultTransactionType?: "Închiriere" | "Vânzare";
  onStatus?: (status: string) => void;
}

export interface ImportPropertyResult {
  leadId: string;
  title: string;
  zone: string;
}

export class CrawlBlockedError extends Error {
  public readonly upstreamStatus?: number;
  constructor(message: string, upstreamStatus?: number) {
    super(message);
    this.name = "CrawlBlockedError";
    this.upstreamStatus = upstreamStatus;
  }
}

/**
 * Generates a CSP-safe, zero-cost bookmarklet that captures the currently viewed
 * listing's live DOM HTML and sends it to the CRM origin via window.open + postMessage handshake.
 *
 * OLX Phone Extraction Rule:
 * On OLX.ro pages the phone number is initially masked inside:
 * `<button data-cy="ad-contact-phone" data-testid="ad-contact-phone" ...><span class="n-button-text-wrapper"><span>Suna vanzatorul</span></span></button>`.
 * Before capturing the DOM HTML, the bookmarklet locates this button, clicks it if still masked,
 * waits until the initial "Suna vanzatorul" text is replaced with the actual phone number,
 * copies the newly revealed text, and then sends the updated HTML payload to the CRM.
 */
export function buildImportBookmarkletCode(origin: string): string {
  const cleanOrigin = origin.replace(/\/+$/, "");
  const code = `(function(){var o=${JSON.stringify(cleanOrigin)};var w=window.open(o+'/?importBridge=1','_blank');if(!w){alert('Permiteti ferestrele pop-up pentru a importa anuntul in CRM.');return;}var sent=false,ready=false,revealed=false;var sel='button[data-cy="ad-contact-phone"],button[data-testid="ad-contact-phone"],button[data-testid="show-phone"]';var bad={'0722123456':1,'0712345678':1,'0700000000':1,'0722000000':1,'0700123456':1};function isVis(el){if(!el)return false;var r=el.getBoundingClientRect();return el.offsetParent!==null&&r.width>0&&r.height>0;}function getVisibleBtn(){var list=document.querySelectorAll(sel);for(var i=0;i<list.length;i++){if(isVis(list[i]))return list[i];}return list[0]||null;}function isPhone(t){if(!t)return false;var n=t.normalize('NFD').replace(/[\\u0300-\\u036f]/g,'');if(/suna\\s*vanzator|arata\\s*numar|arata\\b|xxx/i.test(n))return false;var d=t.replace(/\\D/g,'');if(d.length<9)return false;var ro=d.indexOf('40')===0&&d.length===11?'0'+d.slice(2):d;return !bad[ro];}function readPhone(){var links=document.querySelectorAll('a[data-testid="contact-phone"],a[data-cy="ad-contact-phone"]');for(var i=0;i<links.length;i++){var h=(links[i].getAttribute('href')||'').replace(/^tel:/i,'').trim();if(isPhone(h))return h;var lt=(links[i].textContent||'').trim();if(isPhone(lt))return lt;}var btns=document.querySelectorAll(sel);for(var j=0;j<btns.length;j++){var b=btns[j];var s=b.querySelector('.n-button-text-wrapper span')||b.querySelector('.n-button-text-wrapper')||b;var txt=(s.textContent||'').trim();if(isPhone(txt))return txt;}return '';}function sendNow(){if(sent)return;var ph=readPhone();var p={type:'BROKR_IMPORT_PAYLOAD',url:location.href,html:document.documentElement.outerHTML,title:document.title,revealedPhone:ph};try{w.postMessage(p,o);sent=true;}catch(e){}}function trySend(){if(ready&&revealed)sendNow();}function onMsg(e){if(e.origin===o&&e.data&&e.data.type==='BROKR_IMPORT_READY'){ready=true;trySend();if(sent)window.removeEventListener('message',onMsg);}}window.addEventListener('message',onMsg);var btn=getVisibleBtn();if(btn&&!readPhone()){try{btn.scrollIntoView({block:'center'});btn.click();}catch(e){}var t0=Date.now();var iv=setInterval(function(){if(readPhone()||Date.now()-t0>=4000){clearInterval(iv);revealed=true;trySend();}},200);}else{revealed=true;}setTimeout(function(){revealed=true;sendNow();},4500);setTimeout(function(){window.removeEventListener('message',onMsg);},15000);})();`;
  return `javascript:${code}`;
}

const MAX_SAFE_CRAWL_HTML_CHARS = 14 * 1024 * 1024;
const MAX_SAFE_DESCRIPTION_CHARS = 25_000;

function compactOversizedHtmlForCrawl(rawHtml: string): string {
  if (rawHtml.length <= MAX_SAFE_CRAWL_HTML_CHARS) return rawHtml;
  // Strip purely visual bloat (<style>, <svg>, <noscript>, HTML comments) while preserving
  // <script> tags (__NEXT_DATA__, window.__PRERENDERED_STATE__) and listing DOM text.
  let compacted = rawHtml
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi, "")
    .replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  if (compacted.length > MAX_SAFE_CRAWL_HTML_CHARS) {
    compacted = compacted.slice(0, MAX_SAFE_CRAWL_HTML_CHARS);
  }
  return compacted;
}

function sanitizePastedImportUrl(rawUrl?: string): string {
  let cleaned = (rawUrl || "").trim();
  if (!cleaned) return "";
  const whitespaceIdx = cleaned.search(/\s/);
  if (whitespaceIdx > 0) {
    cleaned = cleaned.slice(0, whitespaceIdx).trim();
  }
  try {
    const withScheme =
      cleaned.startsWith("http://") || cleaned.startsWith("https://")
        ? cleaned
        : `https://${cleaned}`;
    const parsed = new URL(withScheme);
    if (
      /(?:^|\.)olx\.ro$/i.test(parsed.hostname) &&
      /\/d\/oferta\/.+-ID[A-Za-z0-9]+\.html$/i.test(parsed.pathname)
    ) {
      return `${parsed.origin}${parsed.pathname}`;
    }
  } catch {
    // Keep original trimmed URL for server validation
  }
  return cleaned;
}

const GENERIC_NON_PERSON_OWNER_NAMES = new Set([
  "necunoscut",
  "anonim",
  "proprietar",
  "vanzator",
  "locator",
  "persoana fizica",
  "particular",
  "client",
  "utilizator",
  "olx",
  "storia",
  "publi24",
  "imobiliare",
]);

function extractValidCrawledOwnerName(raw: unknown): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed || isPlaceholderText(trimmed)) return "";
  const normalized = trimmed
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
  if (GENERIC_NON_PERSON_OWNER_NAMES.has(normalized)) return "";
  return trimmed;
}

function normalizePhoneDigits(raw: unknown): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.startsWith("40") && digits.length === 11) {
    return `0${digits.slice(2)}`;
  }
  return digits;
}

function extractValidCrawledOwnerPhone(raw: unknown): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed || isPlaceholderText(trimmed)) return "";
  const normalized = trimmed
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  if (/suna\s*vanzator|arata\s*numar|xxx/i.test(normalized)) return "";
  const digits = normalizePhoneDigits(trimmed);
  if (digits.length < 7) return "";
  return trimmed;
}

async function ensureCrawledOwnerContact(params: {
  ownerName: unknown;
  ownerPhone: unknown;
  propertyId: string;
  contactType: ContactType;
  sourceLabel: string;
  responsible: string;
}): Promise<{
  id: string;
  code: string;
  name: string;
  phone: string;
  email: string;
} | null> {
  const cleanName = extractValidCrawledOwnerName(params.ownerName);
  const cleanPhone = extractValidCrawledOwnerPhone(params.ownerPhone);
  if (!cleanName && !cleanPhone) return null;

  try {
    // If a valid phone number was extracted, reuse an existing contact with the same phone
    if (cleanPhone) {
      const targetDigits = normalizePhoneDigits(cleanPhone);
      const { items: existingContacts } = await contactsService.fetchContactsPage({
        pageSize: 200,
      });
      const existingMatch = existingContacts.find((c: Contact) => {
        const candidatePhone =
          c.phone ||
          c.advancedContact?.telefon ||
          c.companyDetails?.telefonCompanie ||
          "";
        const candidateDigits = normalizePhoneDigits(candidatePhone);
        return candidateDigits.length >= 7 && candidateDigits === targetDigits;
      });
      if (existingMatch?.id) {
        if (!existingMatch.propertyId && params.propertyId) {
          void contactsService
            .updateContact(existingMatch.id, { propertyId: params.propertyId })
            .catch(() => {});
        }
        const matchedName =
          existingMatch.personType === "juridica"
            ? (
                existingMatch.companyDetails?.denumireSocietate ||
                existingMatch.company ||
                existingMatch.lastName ||
                cleanName
              ).trim()
            : `${existingMatch.firstName || ""} ${existingMatch.lastName || ""}`.trim() ||
              cleanName;
        const matchedPhone =
          existingMatch.phone ||
          existingMatch.advancedContact?.telefon ||
          existingMatch.companyDetails?.telefonCompanie ||
          cleanPhone;
        return {
          id: existingMatch.id,
          code:
            resolveContactDisplayCode(existingMatch.contactId) ||
            existingMatch.contactId ||
            "",
          name: matchedName || cleanName || "Proprietar",
          phone: matchedPhone,
          email:
            existingMatch.email ||
            existingMatch.advancedContact?.email ||
            existingMatch.companyDetails?.emailCompanie ||
            "",
        };
      }
    }

    const nameParts = cleanName ? cleanName.split(/\s+/).filter(Boolean) : [];
    const firstName = nameParts[0] || "Proprietar";
    const lastName = nameParts.length > 1 ? nameParts.slice(1).join(" ") : "";

    const createdContact = await contactsService.addContact({
      personType: "fizica",
      firstName,
      lastName,
      type: params.contactType,
      phone: cleanPhone,
      email: "",
      status: getDefaultContactStatus(params.contactType),
      propertyId: params.propertyId,
      source: params.sourceLabel,
      responsible: params.responsible,
      addedDate: new Date().toISOString().split("T")[0],
    });

    const createdCode =
      resolveContactDisplayCode(createdContact.contactId) ||
      createdContact.contactId ||
      "";
    const fullName = `${firstName} ${lastName}`.trim() || cleanName || "Proprietar";

    return {
      id: createdContact.id || "",
      code: createdCode,
      name: fullName,
      phone: cleanPhone,
      email: createdContact.email || "",
    };
  } catch (err) {
    console.warn("[importPropertyFromCrawl] Failed to auto-create owner contact:", err);
    return null;
  }
}

export async function importPropertyFromCrawl({
  url = "",
  html,
  targetEntityKind = "property",
  defaultTransactionType = "Vânzare",
  onStatus,
}: ImportPropertyParams): Promise<ImportPropertyResult> {
  const trimmedUrl = sanitizePastedImportUrl(url);
  const rawTrimmedHtml = typeof html === "string" ? html.trim() : "";
  const trimmedHtml = rawTrimmedHtml ? compactOversizedHtmlForCrawl(rawTrimmedHtml) : "";

  if (!trimmedUrl && !trimmedHtml) {
    throw new Error("Introduceți un link sau lipiți codul sursă HTML al paginii.");
  }

  onStatus?.(trimmedHtml ? "Procesare pagină capturată..." : "Accesare URL...");

  const isTransientGatewayStatus = (status: number) =>
    status === 502 || status === 503 || status === 504;

  const executeCrawlRequest = async (): Promise<Response> => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 90000);
    try {
      const authHeaders = await getApiAuthHeaders({ "Content-Type": "application/json" });
      return await fetch("/api/crawl", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          url: trimmedUrl,
          ...(trimmedHtml ? { html: trimmedHtml } : {}),
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeoutId);
    }
  };

  let crawlRes = await executeCrawlRequest();
  if (!crawlRes.ok && isTransientGatewayStatus(crawlRes.status)) {
    onStatus?.("Server ocupat temporar — reîncercare automată...");
    await new Promise((r) => setTimeout(r, 1500));
    crawlRes = await executeCrawlRequest();
  }

  if (!crawlRes.ok) {
    const errorText = await crawlRes.text();
    let parsed: any = null;
    try {
      parsed = JSON.parse(errorText);
    } catch {}
    const parsedMsg =
      parsed?.error?.message ||
      (typeof parsed?.error === "string" ? parsed.error : "") ||
      (isTransientGatewayStatus(crawlRes.status)
        ? `Serverul a răspuns cu eroare temporară (${crawlRes.status}). Vă rugăm să reîncercați importul.`
        : `Crawl failed with status ${crawlRes.status}`);
    if (
      parsed?.code === "UPSTREAM_ACCESS_BLOCKED" ||
      parsed?.upstreamStatus === 403 ||
      parsed?.upstreamStatus === 429 ||
      parsedMsg.includes("403") ||
      parsedMsg.toLowerCase().includes("anti-bot")
    ) {
      throw new CrawlBlockedError(parsedMsg, parsed?.upstreamStatus || 403);
    }
    throw new Error(parsedMsg);
  }

  const contentTypeHeader = crawlRes.headers.get("content-type");
  if (!contentTypeHeader || !contentTypeHeader.includes("application/json")) {
    const textStr = await crawlRes.text();
    console.warn("Expected JSON but got:", textStr.substring(0, 100));
    throw new Error("Server returned an invalid response (HTML instead of JSON)");
  }

  const crawlData = await crawlRes.json();
  const {
    title,
    price,
    zone,
    ownerName,
    ownerPhone,
    transactionType: crawledTrans,
    categoria: crawledCat,
    crmData,
    coverImage,
  } = crawlData;

  onStatus?.("Salvare...");
  const currentUser = auth.currentUser;
  const creatorName =
    currentUser?.displayName ||
    (currentUser?.email ? currentUser.email.split("@")[0] : "Consilier Imobiliar");
  const creatorEmail = currentUser?.email || "";

  const originalTitle = String(
    crawlData.originalTitle || title || crmData?.descriere?.titlu || ""
  ).trim();
  const finalTitle = originalTitle || "Anunț imobiliar";

  const rawOriginalDescription = String(
    crawlData.description || crmData?.descriere?.continut || ""
  ).trim();
  const originalDescription =
    rawOriginalDescription.length > MAX_SAFE_DESCRIPTION_CHARS
      ? rawOriginalDescription.slice(0, MAX_SAFE_DESCRIPTION_CHARS).trim()
      : rawOriginalDescription;

  if (crmData?.descriere) {
    crmData.descriere.titlu = finalTitle;
    crmData.descriere.continut = originalDescription;
  }

  let resolvedPrice = price || "N/A";
  if (
    resolvedPrice !== "N/A" &&
    (resolvedPrice.toLowerCase().includes("ron") || resolvedPrice.toLowerCase().includes("lei"))
  ) {
    const digits = parseFloat(resolvedPrice.replace(/[^0-9.,]/g, "").replace(",", "."));
    if (!isNaN(digits) && digits > 0) {
      const inEur = Math.round(digits / 4.97);
      const isRentTrans = (crawledTrans || "").toLowerCase().includes("inchir");
      resolvedPrice = `${inEur.toLocaleString("ro-RO")} €${isRentTrans ? " / lună" : ""}`;
    }
  }

  const toCleanUrl = (u: string | undefined | null) => {
    if (!u || typeof u !== "string") return "";
    const trimmed = u.trim();
    if (!trimmed || trimmed.toLowerCase().startsWith("data:")) return "";
    const normalized = trimmed.startsWith("//") ? "https:" + trimmed : trimmed;
    if (normalized.startsWith("http") && !normalized.includes("/api/proxy-image")) {
      return `/api/proxy-image?url=${encodeURIComponent(normalized)}`;
    }
    return normalized;
  };

  const cleanCover = coverImage ? toCleanUrl(coverImage) || null : null;
  const rawImages =
    Array.isArray(crawlData.images) && crawlData.images.length > 0
      ? crawlData.images
      : coverImage
      ? [coverImage]
      : [];
  const cleanImages = rawImages.map((u: string) => toCleanUrl(u)).filter(Boolean);

  if (crmData?.imagini) {
    const categories = ["living", "camera", "bucatarie", "baie", "alteSpatii"] as const;
    categories.forEach((cat) => {
      if (Array.isArray(crmData.imagini[cat])) {
        crmData.imagini[cat] = crmData.imagini[cat]
          .map((item: any) => {
            if (typeof item === "string") return toCleanUrl(item);
            if (item && item.original) {
              const cleaned = toCleanUrl(item.original);
              return cleaned ? { ...item, original: cleaned } : null;
            }
            return item;
          })
          .filter(Boolean);
      }
    });
  }

  const effectiveTransactionType: "Închiriere" | "Vânzare" = crawledTrans
    ? String(crawledTrans)
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .includes("inchir")
      ? "Închiriere"
      : "Vânzare"
    : defaultTransactionType;

  const isRentProperty = effectiveTransactionType === "Închiriere";
  const nextEntityIdType =
    targetEntityKind === "lead"
      ? isRentProperty
        ? "lead_rent"
        : "lead_buy"
      : targetEntityKind === "cerere"
        ? isRentProperty
          ? "cerere_rent"
          : "cerere_buy"
        : isRentProperty
          ? "property_rent"
          : "property_sale";
  const propertyId = await entityIdService.getNextId(nextEntityIdType);

  const draftExtractedData = crmData
    ? {
        crmData: crmData,
        presentationSections: crawlData.presentationSections || null,
        automationSource: crawlData.automationSource || null,
        originalTitle: finalTitle,
        markdownMarketing: originalDescription,
        summary:
          crawlData.presentationSections?.introducere?.summary ||
          [
            crawledCat || "Proprietate",
            crmData.caracteristici?.detalii?.camere
              ? `${crmData.caracteristici.detalii.camere} camere`
              : "",
            zone ? `în ${zone}` : "",
            price && price !== "N/A" ? price : "",
          ]
            .filter(Boolean)
            .join(", "),
        originalDescription: originalDescription,
        ...(crawlData.originalImageSources &&
        typeof crawlData.originalImageSources === "object" &&
        Object.keys(crawlData.originalImageSources).length > 0
          ? { originalImageSources: crawlData.originalImageSources }
          : {}),
        ...(crawlData.publishedAt || crawlData.publishedAtLabel || crawlData.sellerType
          ? {
              olxMeta: {
                originalTitle: finalTitle,
                publishedAt: crawlData.publishedAt || null,
                publishedAtLabel: crawlData.publishedAtLabel || "",
                sellerType: crawlData.sellerType || "",
              },
            }
          : {}),
      }
    : null;

  const resolvedSourceUrl =
    trimmedUrl ||
    (typeof crawlData.sourceUrl === "string" ? crawlData.sourceUrl.trim() : "");

  const processed = await applyLeadTitleAndDescriptionRules({
    lead: {
      url: resolvedSourceUrl,
      title: finalTitle,
      zone: zone || "Nespecificat",
      price: resolvedPrice,
      transactionType: effectiveTransactionType,
      categoria: crawledCat || "Apartament",
      notes: "",
      extractedData: draftExtractedData as any,
    },
    targetKind: "property",
    propertyId,
  });

  const resolvedTitle = processed.formattedTitle || finalTitle;

  const resolvedStatus = targetEntityKind === "property" ? "Disponibile" : "Nou";
  const cleanOwnerName = extractValidCrawledOwnerName(ownerName);
  const cleanOwnerPhone = extractValidCrawledOwnerPhone(ownerPhone);

  const linkedContactItem = await ensureCrawledOwnerContact({
    ownerName: cleanOwnerName,
    ownerPhone: cleanOwnerPhone,
    propertyId,
    contactType: isRentProperty ? "Landlord" : "Seller",
    sourceLabel: resolvedSourceUrl ? "Import URL" : "Import HTML",
    responsible: creatorName,
  });

  const createdLead = await leadsService.addLead({
    propertyId,
    entityKind: targetEntityKind,
    origin: "agency_url_import",
    isDetached: true,
    url: resolvedSourceUrl,
    title: resolvedTitle,
    description: processed.formattedDescription || originalDescription,
    zone: zone || "Nespecificat",
    price: resolvedPrice,
    ownerName: linkedContactItem?.name || cleanOwnerName || "Nespecificat",
    ownerPhone: linkedContactItem?.phone || cleanOwnerPhone || "Nespecificat",
    ...(linkedContactItem
      ? {
          contactId: linkedContactItem.code || linkedContactItem.id,
          contactIds: [linkedContactItem.code || linkedContactItem.id].filter(Boolean),
          criteriiFormular: {
            selectedContacts: [linkedContactItem],
          } as unknown as Lead["criteriiFormular"],
        }
      : {}),
    transactionType: effectiveTransactionType,
    categoria: crawledCat || "Apartament",
    status: resolvedStatus,
    leadType: "Proprietar",
    coverImage: cleanCover,
    images: cleanImages,
    notes: "",
    createdByName: creatorName,
    createdByEmail: creatorEmail,
    author: creatorName,
    agent: creatorName,
    extractedData: (processed.updatedExtractedData || draftExtractedData) as any,
  });

  return {
    leadId: createdLead?.id || "",
    title: resolvedTitle,
    zone: zone || "Nespecificat",
  };
}
