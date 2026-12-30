// ============================================================================
// src/interface/pages/print.js
// Fila de impressão — apresentação, filtros e ações de operação.
// As mutações e a prévia continuam nos handlers centrais do app.
// ============================================================================

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);

const normalize = (value) => String(value ?? "")
  .normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLocaleLowerCase("pt-BR")
  .trim();

const STATUS = {
  pending: { label: "Pendente", tone: "warn" },
  claimed: { label: "Em processamento", tone: "warn" },
  spooled: { label: "No spooler", tone: "good" },
  uncertain: { label: "Conferir papel", tone: "bad" },
  manual: { label: "Confirmada manualmente", tone: "good" },
};

const FILTERS = [
  ["all", "Todas"],
  ["pending", "Pendente"],
  ["claimed", "Em processamento"],
  ["spooled", "No spooler"],
  ["uncertain", "Conferir papel"],
  ["manual", "Confirmada manualmente"],
];

function searchField(value) {
  return `<label class="admin-search">Buscar
    <input type="search" id="adminSearch" value="${esc(value)}" placeholder="Mesa, pedido ou tipo" />
  </label>`;
}

function filterField(value) {
  return `<label class="admin-filter">Situação
    <select id="printFilter">
      ${FILTERS.map(([key, label]) => `<option value="${key}" ${value === key ? "selected" : ""}>${label}</option>`).join("")}
    </select>
  </label>`;
}

function formatDate(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Data indisponível";
  return date.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

export function render(state, actor, actions = {}, ui = {}) {
  const jobs = Array.isArray(state.jobs) ? state.jobs : [];
  const filter = FILTERS.some(([key]) => key === ui.filter) ? ui.filter : "all";
  const query = normalize(ui.search);
  const shown = jobs.filter((job) => {
    const status = STATUS[job.status] ? job.status : "unknown";
    return (filter === "all" || status === filter) &&
      (!query || [job.title, job.id, job.kind].some((value) => normalize(value).includes(query)));
  });
  const rows = shown.slice().reverse().map((job) => {
    const status = STATUS[job.status] || { label: String(job.status || "Desconhecido"), tone: "bad" };
    const canReprint = ui.cloudMode === true && ["uncertain", "spooled", "manual"].includes(job.status);
    const id = esc(job.id);
    return `<div class="line">
      <div class="line-copy">
        <strong>#${id} · ${esc(job.title)}</strong>
        <small>${esc(job.kind)} · ${esc(formatDate(job.at ?? job.created_at))}</small>
        ${job.detail ? `<small class="print-detail">${esc(job.detail)}</small>` : ""}
      </div>
      <div class="row record-actions">
        <span class="pill ${status.tone}">${esc(status.label)}</span>
        <button type="button" class="small" data-action="print" data-id="${id}">Visualizar</button>
        ${canReprint ? `<button type="button" class="small" data-action="reprint" data-id="${id}">2ª via</button>` : ""}
      </div>
    </div>`;
  }).join("");

  const queueHint = ui.live
    ? "Fila compartilhada: o agente USB reivindica trabalhos automaticamente. Confira jobs incertos antes de solicitar uma segunda via."
    : "Impressão manual no navegador. A impressão automática exige o agente USB conectado ao ambiente de operação.";

  return `
    <section class="dashboard-head">
      <div class="dashboard-title">
        <div class="dashboard-eyebrow">OPERAÇÃO</div>
        <h1>Fila de impressão</h1>
        <p>Uma impressora USB para comandas, pré-contas e recibos.</p>
      </div>
    </section>
    <div class="hint">${queueHint}</div>
    <section class="panel section">
      <div class="admin-toolbar">
        <div><h2>Solicitações</h2><small>${shown.length} de ${jobs.length} trabalhos</small></div>
      </div>
      <div class="admin-filters">
        ${searchField(ui.search || "")}
        ${filterField(filter)}
      </div>
      ${rows || '<p class="hint">Nenhuma impressão encontrada.</p>'}
    </section>
  `;
}
