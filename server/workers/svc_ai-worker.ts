import { serverExtractBasicData, serverExtractData } from "../svc_gemini";
import type { TitleAutomationRule } from "../../src/core/automation/typ_title-automation";
import { HeavyWorkloadOrchestrator } from "./svc_heavy-workload-orchestrator";

/**
 * Isolated Gemini AI workload worker service.
 * Routes all heavy Gemini extraction and copywriting tasks through the dedicated `ai` pool
 * with per-agency fair-share queuing, concurrency caps, timeouts, and circuit breakers.
 */
export class AiWorkerService {
  public static async extractBasicIsolated(
    tenantId: string,
    content: string,
    title: string,
    titleRule?: TitleAutomationRule,
    options?: Parameters<typeof serverExtractBasicData>[3]
  ) {
    return HeavyWorkloadOrchestrator.runJob(
      {
        pool: "ai",
        tenantId,
        operation: "gemini_extract_basic",
        meterQuota: false, // Metered by requireQuota("ai_requests") & reserveAiQuota
      },
      () => serverExtractBasicData(content, title, titleRule, options)
    );
  }

  public static async extractFullDataIsolated(
    tenantId: string,
    content: string,
    title: string,
    imageUrls: string[] | undefined,
    propertyId: string | undefined,
    propertyUrl: string | undefined,
    titleRule?: TitleAutomationRule,
    options?: Parameters<typeof serverExtractData>[6]
  ) {
    return HeavyWorkloadOrchestrator.runJob(
      {
        pool: "ai",
        tenantId,
        operation: "gemini_extract_data",
        meterQuota: false, // Metered by requireQuota("ai_requests") & reserveAiQuota
      },
      () =>
        serverExtractData(
          content,
          title,
          imageUrls,
          propertyId,
          propertyUrl,
          titleRule,
          options
        )
    );
  }

  public static async runGeminiTaskIsolated<T>(
    tenantId: string,
    operation: string,
    fn: () => Promise<T>
  ): Promise<T> {
    return HeavyWorkloadOrchestrator.runJob(
      {
        pool: "ai",
        tenantId,
        operation,
        meterQuota: false,
      },
      fn
    );
  }
}
