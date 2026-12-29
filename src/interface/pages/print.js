// ============================================================================
// src/interface/pages/print.js
// Página de fila de impressão
// ============================================================================

export function render(state, actor, actions) {
  const jobs = state.jobs || [];
  const pending = jobs.filter((j) => j.status === "pending").length;

  return `
    <section class="dashboard-head">
      <div class="dashboard-title">
        <div class="dashboard-eyebrow">OPERAÇÃO</div>
        <h1>Fila de impressão</h1>
        <p>Uma impressora USB para comandas, pré-contas e recibos.</p>
      </div>
    </section>
    <section class="panel section">
      <div class="admin-cards">
        ${jobs
          .slice()
          .reverse()
          .map(
            (j) => `
          <article class="admin-record">
            <div class="row between"><small>#${j.id} · ${j.kind}</small><span class="pill ${j.status === "spooled" ? "good" : j.status === "pending" ? "warn" : "bad"}">${j.status}</span></div>
            <h3>${j.title}</h3>
            <div class="record-meta"><small>${j.lines.length} linhas · ${new Date(j.created_at).toLocaleString()}</small></div>
          </article>
        `
          )
          .join("")}
      </div>
    </section>
  `;
}
