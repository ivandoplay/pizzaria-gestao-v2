// ============================================================================
// src/interface/pages/whatsapp.js
// Página de WhatsApp e IA
// ============================================================================

export function render(state, actor, actions) {
  const ready = state.settings.enabled === true;
  const contacts = state.conversations || [];
  const pausedCount = contacts.filter((c) => c.paused).length;

  return `
    <section class="dashboard-head">
      <div class="dashboard-title">
        <div class="dashboard-eyebrow">ATENDIMENTO E AUTOMAÇÃO</div>
        <h1>WhatsApp e IA</h1>
        <p>Seu atendente virtual — inteligente, rápido e pronto pra vender</p>
      </div>
      <div class="dashboard-toolbar">
        <button type="button" data-action="aiSimulator" class="wa-btn-primary">▶ Simular conversa</button>
      </div>
    </section>
    <div class="wa-kpi-grid">
      <article class="wa-kpi"><div class="wa-kpi-icon">📨</div><div class="wa-kpi-body"><strong class="wa-kpi-value">${contacts.length}</strong><span class="wa-kpi-title">Contatos</span><span class="wa-kpi-sub">· total</span></div></article>
      <article class="wa-kpi${pausedCount > 0 ? " wa-kpi-accent" : ""}"><div class="wa-kpi-icon">🙋</div><div class="wa-kpi-body"><strong class="wa-kpi-value">${pausedCount}</strong><span class="wa-kpi-title">Em atendimento humano</span><span class="wa-kpi-sub">· fila</span></div></article>
      <article class="wa-kpi"><div class="wa-kpi-icon">💬</div><div class="wa-kpi-body"><strong class="wa-kpi-value">${contacts.slice(-8).length}</strong><span class="wa-kpi-title">Conversas recentes</span><span class="wa-kpi-sub">· últimas</span></div></article>
      <article class="wa-kpi"><div class="wa-kpi-icon">🤖</div><div class="wa-kpi-body"><strong class="wa-kpi-value">${state.settings.provider || "NVIDIA"}</strong><span class="wa-kpi-title">Modelo principal</span><span class="wa-kpi-sub">· provedor</span></div></article>
    </div>
    <section class="wa-card">
      <div class="wa-card-head"><div class="wa-card-title">${ready ? "🟢 IA ao vivo" : "⚪ IA pausada"}</div></div>
      <div class="wa-card-body">
        <p>${ready ? "A IA está respondendo no WhatsApp agora." : "Novas mensagens ficarão na fila até você ligar a IA."}</p>
        <div class="wa-actions">
          <button type="button" data-action="aiToggle" class="wa-btn ${ready ? "wa-btn-danger" : "wa-btn-primary"}">${ready ? "⏸ Pausar IA" : "▶ Ligar IA"}</button>
        </div>
      </div>
    </section>
  `;
}
