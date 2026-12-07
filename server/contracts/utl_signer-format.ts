import type { ContractSigner } from "../../src/types/contracts";

/**
 * Pure signer display formatter kept separate from `pdfBuilder.ts` so `rtr_contracts.ts`
 * does NOT eagerly load `pdf-lib`, `@pdf-lib/fontkit`, or `mammoth` at server boot.
 */
export function formatSignerNameWithId(
  signer?: Partial<ContractSigner> & { agentDisplayId?: string; contactDisplayId?: string },
  fallbackLabel?: string,
  options?: { includeLabel?: boolean }
): string {
  const includeLabel = options?.includeLabel !== false;
  const rawLabel = String(
    signer?.label || fallbackLabel || (signer?.isCurrentAgent ? "Agent" : "")
  ).trim();
  const rawName = String(signer?.fullName || "").trim();
  const baseName = rawName || rawLabel || "Semnatar";
  // Agents must strictly show their staff ID (S...), while clients show their contact ID (C...)
  const displayId = signer?.isCurrentAgent
    ? String(signer?.agentDisplayId || "").trim()
    : String(signer?.contactDisplayId || "").trim();
  const nameWithId =
    displayId && !baseName.includes(`(${displayId})`)
      ? `${baseName} (${displayId})`
      : baseName;

  if (!includeLabel || !rawLabel || !rawName) {
    return nameWithId;
  }
  if (
    rawName.toLowerCase() === rawLabel.toLowerCase() ||
    rawName.toLowerCase().startsWith(`${rawLabel.toLowerCase()}:`)
  ) {
    return nameWithId;
  }
  return `${rawLabel}: ${nameWithId}`;
}
