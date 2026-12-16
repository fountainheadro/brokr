import { auth } from "../lib/firebase";
import { crmApiClient, emitCrmCollectionUpdated } from "../core/crm/svc_crm-client";
import { entityIdService } from "./entityIdService";
import { printPdfBytesReliably } from "../utils/pdfPrintHelper";
import type {
  ContractBlock,
  ContractCreatorAudit,
  ContractPersonType,
  ContractSignatureField,
  ContractSigner,
  ContractTemplate,
  GeneratedContract,
  GeneratedContractStatus,
  RequestedSignerField,
} from "../types/contracts";

async function buildAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  const currentUser = auth.currentUser;
  if (currentUser) {
    const idToken = await currentUser.getIdToken();
    headers.Authorization = `Bearer ${idToken}`;
  }
  if (typeof localStorage !== "undefined") {
    const previewToken = localStorage.getItem("brokr_preview_token");
    if (previewToken) {
      headers["x-preview-token"] = previewToken;
    }
  }
  return headers;
}

function cleanPdfBase64(pdfBase64: string): string {
  const cleaned = String(pdfBase64 || "")
    .replace(/^data:[^;]+;base64,/i, "")
    .replace(/\s+/g, "");
  if (!cleaned) {
    throw new Error("Documentul PDF este gol.");
  }
  return cleaned;
}

function sanitizePdfFileName(fileName: string): string {
  const raw = String(fileName || "document.pdf")
    .trim()
    .replace(/[<>:"/\\|?*\u0000-\u001F]+/g, "_")
    .replace(/\s+/g, " ")
    .replace(/^\.+/, "")
    .slice(0, 140);
  const base = raw || "document";
  return base.toLowerCase().endsWith(".pdf") ? base : `${base}.pdf`;
}

export function base64ToPdfBytes(pdfBase64: string): Uint8Array {
  const cleaned = cleanPdfBase64(pdfBase64);
  const binary = atob(cleaned);
  if (!binary.length) {
    throw new Error("Documentul PDF este gol.");
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function base64ToPdfBlob(pdfBase64: string): Blob {
  const bytes = base64ToPdfBytes(pdfBase64);
  return new Blob([bytes], { type: "application/pdf" });
}

export function downloadPdfFromBase64(pdfBase64: string, fileName: string): void {
  const blob = base64ToPdfBlob(pdfBase64);
  const safeName = sanitizePdfFileName(fileName);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = safeName;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    try {
      document.body.removeChild(a);
    } catch {
      // Already removed
    }
  }, 150);
  setTimeout(() => URL.revokeObjectURL(url), 15_000);
}

/**
 * Reliably prints a PDF from base64 across Chrome, Safari, Firefox, and sandboxed preview iframes.
 * Uses direct main-window `@media print` first (avoiding hidden child iframe blocking) and
 * automatically falls back to an unsandboxed print tab / print preview dialog when the host frame
 * suppresses `window.print()`.
 */
export async function printPdfFromBase64(
  pdfBase64: string,
  documentTitle = "Document"
): Promise<void> {
  const bytes = base64ToPdfBytes(pdfBase64);
  await printPdfBytesReliably(bytes, documentTitle);
}

export function getPublicSigningUrl(token: string): string {
  if (typeof window === "undefined") return `/semnare/${token}`;
  return `${window.location.origin}/semnare/${token}`;
}

export interface ParsedDocxResponse {
  fileName: string;
  blocks: ContractBlock[];
  detectedVariables: string[];
  pageCount: number;
  pdfBase64: string;
}

export interface RenderedPdfResponse {
  pageCount: number;
  contentPageCount: number;
  sha256: string;
  shortHash: string;
  pdfBase64: string;
}

export interface PublicSigningLoadResponse {
  contractCode: string;
  templateName: string;
  documentType: string;
  agencyName: string;
  agencyLogoUrl?: string;
  agencyPrimaryColor?: string;
  agencyAccentColor?: string;
  agentName: string;
  agentPhone: string;
  signerIndex: 1 | 2 | 3 | 4 | 5;
  signerLabel: string;
  signerName: string;
  signerPersonType?: ContractPersonType;
  status: "pending" | "signed";
  signedAt: string | null;
  signedAtUtc: string | null;
  documentHash: string | null;
  shortHash: string | null;
  signatureFields: ContractSignatureField[];
  requestedFields: RequestedSignerField[];
  prefilledFieldValues: Record<string, string>;
  pageCount: number;
  totalPdfPages: number;
  pdfBase64: string;
}

export interface PublicSigningSubmitResponse {
  status: "signed";
  contractStatus: GeneratedContractStatus;
  contractCode: string;
  templateName: string;
  signerName: string;
  signerLabel: string;
  signedAt: string;
  signedAtUtc: string;
  ipAddress: string;
  documentHash: string;
  shortHash: string;
  agentPhone: string;
  agentName: string;
  pdfBase64: string;
}

export const contractsService = {
  // --- Templates ---
  subscribeTemplates(
    callback: (templates: ContractTemplate[]) => void,
    options?: {
      limit?: number;
      onPageMeta?: (meta: {
        tailCursor: unknown | null;
        hasMore: boolean;
        fromCache: boolean;
        isSlimProjection: boolean;
      }) => void;
    }
  ): () => void {
    return crmApiClient.subscribe<ContractTemplate>("contract_templates", callback, {
      limit: options?.limit,
      onPageMeta: options?.onPageMeta,
    });
  },

  async fetchTemplatesPage(options?: {
    pageSize?: number;
    cursor?: unknown;
  }): Promise<{
    items: ContractTemplate[];
    nextCursor: unknown | null;
    hasMore: boolean;
    fromCache: boolean;
  }> {
    return crmApiClient.listPage<ContractTemplate>("contract_templates", {
      pageSize: options?.pageSize ?? 9,
      cursor: options?.cursor,
      orderByField: "updatedAt",
      orderDirection: "desc",
    });
  },

  async listTemplates(): Promise<ContractTemplate[]> {
    return crmApiClient.list<ContractTemplate>("contract_templates", { limit: 50 });
  },

  async getTemplateById(id: string): Promise<ContractTemplate | null> {
    if (!id) return null;
    return crmApiClient.getById<ContractTemplate>("contract_templates", id);
  },

  async createTemplate(
    data: Omit<ContractTemplate, "id" | "templateCode" | "createdAt" | "updatedAt"> & {
      templateCode?: string;
    }
  ): Promise<ContractTemplate> {
    const templateCode = data.templateCode || (await entityIdService.getNextId("contract_template"));
    return crmApiClient.create<ContractTemplate>("contract_templates", {
      ...data,
      templateCode,
    });
  },

  async updateTemplate(id: string, patch: Partial<ContractTemplate>): Promise<ContractTemplate> {
    return crmApiClient.update<ContractTemplate>("contract_templates", id, patch);
  },

  async deleteTemplate(id: string): Promise<void> {
    await crmApiClient.remove("contract_templates", id);
  },

  // --- Generated Contracts ---
  subscribeGeneratedContracts(
    callback: (contracts: GeneratedContract[]) => void,
    options?: {
      limit?: number;
      onPageMeta?: (meta: {
        tailCursor: unknown | null;
        hasMore: boolean;
        fromCache: boolean;
        isSlimProjection: boolean;
      }) => void;
    }
  ): () => void {
    return crmApiClient.subscribe<GeneratedContract>("generated_contracts", callback, {
      limit: options?.limit,
      onPageMeta: options?.onPageMeta,
    });
  },

  async fetchGeneratedContractsPage(options?: {
    pageSize?: number;
    cursor?: unknown;
  }): Promise<{
    items: GeneratedContract[];
    nextCursor: unknown | null;
    hasMore: boolean;
    fromCache: boolean;
  }> {
    return crmApiClient.listPage<GeneratedContract>("generated_contracts", {
      pageSize: options?.pageSize ?? 9,
      cursor: options?.cursor,
      orderByField: "updatedAt",
      orderDirection: "desc",
    });
  },

  async listGeneratedContracts(): Promise<GeneratedContract[]> {
    return crmApiClient.list<GeneratedContract>("generated_contracts", { limit: 50 });
  },

  async getGeneratedContractById(id: string): Promise<GeneratedContract | null> {
    if (!id) return null;
    return crmApiClient.getById<GeneratedContract>("generated_contracts", id);
  },

  async createGeneratedContract(
    data: Omit<GeneratedContract, "id" | "contractCode" | "createdAt" | "updatedAt"> & {
      contractCode?: string;
    }
  ): Promise<GeneratedContract> {
    const contractCode = data.contractCode || (await entityIdService.getNextId("generated_contract"));
    return crmApiClient.create<GeneratedContract>("generated_contracts", {
      ...data,
      contractCode,
    });
  },

  async updateGeneratedContract(
    id: string,
    patch: Partial<GeneratedContract>
  ): Promise<GeneratedContract> {
    return crmApiClient.update<GeneratedContract>("generated_contracts", id, patch);
  },

  async deleteGeneratedContract(id: string): Promise<void> {
    await crmApiClient.remove("generated_contracts", id);
  },

  // --- DOCX Parsing & PDF Rendering ---
  async parseDocxFile(file: File, meta?: { title?: string; documentType?: string }): Promise<ParsedDocxResponse> {
    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    let binary = "";
    const chunkSize = 0x8000;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    const fileBase64 = btoa(binary);

    const headers = await buildAuthHeaders();
    const res = await fetch("/api/contracts/parse-docx", {
      method: "POST",
      headers,
      body: JSON.stringify({
        fileName: file.name,
        fileBase64,
        title: meta?.title || file.name.replace(/\.docx$/i, ""),
        documentType: meta?.documentType || "",
      }),
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(json?.error?.message || json?.message || "Eroare la încărcarea fișierului .docx.");
    }
    return json.data as ParsedDocxResponse;
  },

  async renderPdf(params: {
    title: string;
    documentType?: string;
    documentCode?: string;
    agencyName?: string;
    blocks: ContractBlock[];
    signatureFields: ContractSignatureField[];
    showSignaturePlaceholders?: boolean;
    signers?: ContractSigner[];
    includeAuditAnnex?: boolean;
    documentHash?: string;
    shortHash?: string;
    creatorAudit?: ContractCreatorAudit;
  }): Promise<RenderedPdfResponse> {
    const headers = await buildAuthHeaders();
    const res = await fetch("/api/contracts/render-pdf", {
      method: "POST",
      headers,
      body: JSON.stringify(params),
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(json?.error?.message || "Nu s-a putut genera documentul PDF.");
    }
    return json.data as RenderedPdfResponse;
  },

  async registerSigningSessions(params: {
    contractId: string;
    contractCode: string;
    templateCode?: string;
    templateName: string;
    documentType: string;
    renderedBlocks: ContractBlock[];
    signatureFields: ContractSignatureField[];
    optionalVariables?: string[];
    pageCount: number;
    agentDisplayId?: string;
    agentName?: string;
    agentPhone?: string;
    agencyName?: string;
    signers: ContractSigner[];
  }): Promise<{ signers: ContractSigner[]; creatorAudit?: ContractCreatorAudit }> {
    const headers = await buildAuthHeaders();
    const res = await fetch("/api/contracts/register-sessions", {
      method: "POST",
      headers,
      body: JSON.stringify(params),
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(json?.error?.message || "Nu s-au putut genera link-urile de semnare.");
    }
    return {
      signers: json.data.signers as ContractSigner[],
      creatorAudit: json.data.creatorAudit as ContractCreatorAudit | undefined,
    };
  },

  async getLiveSignatureVersion(): Promise<number> {
    const headers = await buildAuthHeaders();
    const res = await fetch("/api/contracts/live-version", {
      method: "GET",
      headers,
      cache: "no-store",
    });
    if (!res.ok) return 0;
    const json = await res.json();
    if (!json?.success) return 0;
    return Number(json.data?.version || 0);
  },

  async syncSigningStatuses(): Promise<{
    syncedCount: number;
    updatedIds: string[];
    newlySignedEvents?: Array<{
      contractId: string;
      contractCode: string;
      templateName: string;
      signerIndex: number;
      signerName: string;
      signerLabel: string;
      overallStatus: string;
      serverNotified: boolean;
    }>;
    version?: number;
  }> {
    const headers = await buildAuthHeaders();
    const res = await fetch("/api/contracts/sync-statuses", {
      method: "POST",
      headers,
      body: JSON.stringify({}),
      cache: "no-store",
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      return { syncedCount: 0, updatedIds: [], newlySignedEvents: [] };
    }
    const data = json.data as {
      syncedCount: number;
      updatedIds: string[];
      newlySignedEvents?: Array<{
        contractId: string;
        contractCode: string;
        templateName: string;
        signerIndex: number;
        signerName: string;
        signerLabel: string;
        overallStatus: string;
        serverNotified: boolean;
      }>;
      version?: number;
    };
    if (data.syncedCount > 0) {
      emitCrmCollectionUpdated("generated_contracts");
    }
    return data;
  },

  // --- Public Unauthenticated Signing API ---
  async fetchPublicSigningSession(token: string): Promise<PublicSigningLoadResponse> {
    const res = await fetch(`/api/public/contracts/sign/${encodeURIComponent(token)}`, {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(json?.error?.message || "Link-ul de semnare nu este valid sau a expirat.");
    }
    return json.data as PublicSigningLoadResponse;
  },

  async previewPublicSigningPdf(
    token: string,
    fieldValues: Record<string, string>
  ): Promise<{ pageCount: number; totalPdfPages: number; pdfBase64: string }> {
    const res = await fetch(`/api/public/contracts/sign/${encodeURIComponent(token)}/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fieldValues }),
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(json?.error?.message || "Nu s-a putut actualiza previzualizarea PDF.");
    }
    return json.data;
  },

  async submitPublicSignature(
    token: string,
    payload: {
      acceptedTerms: boolean;
      signatureDataUrl: string;
      fieldValues?: Record<string, string>;
    }
  ): Promise<PublicSigningSubmitResponse> {
    const res = await fetch(`/api/public/contracts/sign/${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok || !json?.success) {
      throw new Error(json?.error?.message || "Nu s-a putut finaliza semnarea contractului.");
    }
    return json.data as PublicSigningSubmitResponse;
  },
};
