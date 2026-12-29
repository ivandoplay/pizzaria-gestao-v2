// ============================================================================
// src/domain/print.js
// Regras de negócio para fila de impressão.
// Extraído de core.js (caso: print)
// ============================================================================

export function markPrintJobManual(state, actor, jobId) {
  const j = state.jobs.find((x) => x.id === jobId);
  if (!j || j.status !== "pending") throw Error("Impressão indisponível");
  j.status = "manual";
  return jobId;
}
