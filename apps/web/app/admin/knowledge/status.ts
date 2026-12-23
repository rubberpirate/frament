export const DOCUMENT_STATUS_LABEL = {
  pending: "Waiting",
  processing: "Processing",
  ready: "Ready",
  failed: "Failed",
} as const;

export function documentStatusLabel(status: string) {
  return DOCUMENT_STATUS_LABEL[status as keyof typeof DOCUMENT_STATUS_LABEL] ?? status;
}

export function documentStatusTone(status: string) {
  if (status === "ready") return "ok";
  if (status === "failed") return "error";
  return "warn";
}

export function isDocumentBusy(status: string) {
  return status === "pending" || status === "processing";
}
