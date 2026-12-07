import type { BuildContractPdfOptions } from "../contracts/pdfBuilder";
import { HeavyWorkloadOrchestrator } from "./svc_heavy-workload-orchestrator";

let _pdfBuilderPromise: Promise<typeof import("../contracts/pdfBuilder")> | null = null;

function loadPdfBuilder() {
  if (!_pdfBuilderPromise) {
    _pdfBuilderPromise = import("../contracts/pdfBuilder");
  }
  return _pdfBuilderPromise;
}

/**
 * Isolated PDF & DOCX processing worker service.
 * Executes contract PDF rendering and DOCX parsing strictly inside the dedicated `pdf`
 * workload pool so heavy document generation is per-agency concurrency-capped, fair-scheduled,
 * timeout-bounded, circuit-protected, and monthly quota metered (`pdf_jobs`).
 */
export class PdfWorkerService {
  public static async buildContractPdfIsolated(
    tenantId: string | null | undefined,
    params: BuildContractPdfOptions,
    options?: { operation?: string; meterQuota?: boolean }
  ) {
    const safeTenant = String(tenantId || "platform").trim() || "platform";
    return HeavyWorkloadOrchestrator.runJob(
      {
        pool: "pdf",
        tenantId: safeTenant,
        operation: options?.operation || "build_contract_pdf",
        meterQuota: options?.meterQuota ?? safeTenant !== "platform",
      },
      async () => {
        const { buildContractPdf } = await loadPdfBuilder();
        return buildContractPdf(params);
      }
    );
  }

  public static async parseDocxAndBuildPreviewIsolated(
    tenantId: string | null | undefined,
    params: {
      buffer: Buffer;
      title: string;
      documentType?: string;
      showSignaturePlaceholders?: boolean;
    }
  ) {
    const safeTenant = String(tenantId || "platform").trim() || "platform";
    return HeavyWorkloadOrchestrator.runJob(
      {
        pool: "pdf",
        tenantId: safeTenant,
        operation: "parse_docx_and_build_preview",
        meterQuota: safeTenant !== "platform",
      },
      async () => {
        const { parseDocxBufferToBlocks, buildContractPdf } = await loadPdfBuilder();
        const blocks = await parseDocxBufferToBlocks(params.buffer);
        const pdf = await buildContractPdf({
          title: params.title,
          documentType: params.documentType,
          blocks,
          signatureFields: [],
          showSignaturePlaceholders: params.showSignaturePlaceholders ?? false,
        });
        return { blocks, pdf };
      }
    );
  }
}
