// ============================================================================
// src/interface/pages/dashboard.js
// Página de dashboard - Visão geral (Administrador)
// ============================================================================

import { total } from "../../domain/catalog.js";

const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const br = n => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format((n ?? 0) / 100);

export function render(state, actor, actions) {
  // Apenas admin vê esta tela
  if (actor.role !== "admin") {
    return `
      <section class="dashboard-head">
        <div class="dashboard-title">
          <div class="dashboard-eyebrow">ACESSO RESTRETO</div>
          <h1>Painel de Gestão</h1>
          <p>Esta área é exclusiva para administradores.</p>
        </div>
      </section>
    `;
  }

  const sales = state.sales || [];
  const amount = sales.reduce((n, x) => n + x.amount, 0);
  const todaySales = sales.filter(x => {
    const d = new Date(x.at);
    const today = new Date();
    return d.toDateString() === today.toDateString();
  });
  const todayAmount = todaySales.reduce((n, x) => n + x.amount, 0);
  const openTables = state.tables.filter((t) => t.orderId != null || t.items.length).length;
  const freeTables = state.tables.length - openTables;

  // Produtos com estoque baixo
  const controlled = state.products.filter((p) => p.stock !== null);
  const lowStock = controlled.filter((p) => p.active && p.stock <= p.min && p.stock > 0);
  const outOfStock = controlled.filter((p) => p.active && p.stock === 0);

  // Valor total a receber (salão + delivery em andamento)
  const openAmount = state.tables.reduce((n, t) => n + total(t.items), 0);
  const deliveryOpenAmount = state.deliveries
    .filter((d) => ["confirmed", "out"].includes(d.status))
    .reduce((n, d) => n + d.amount, 0);
  const totalToReceive = openAmount + deliveryOpenAmount;

  // Breakdown por forma de pagamento
  const by = Object.fromEntries(
    ["Pix", "Dinheiro", "Cartão"].map((m) => [
      m,
      sales.flatMap((x) => x.payments).filter((p) => p.method === m).reduce((n, p) => n + p.value, 0),
    ])
  );

  // Últimas operações (audit)
  const recentOps = state.audit
    .slice()
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .slice(0, 8);

  return `
    <section class="dashboard-head">
      <div class="dashboard-title">
        <div class="dashboard-eyebrow">PAINEL DE GESTÃO</div>
        <h1>Visão geral</h1>
        <p>Resumo operacional e financeiro da pizzaria.</p>
      </div>
      <div class="dashboard-toolbar">
        <label class="dashboard-period">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 10h18"/></svg>
          <span class="sr-only">Período das vendas</span>
          <select id="reportPeriod">
            <option value="today">Hoje</option>
            <option value="7">Últimos 7 dias</option>
            <option value="30">Últimos 30 dias</option>
            <option value="all">Todo o histórico</option>
          </select>
        </label>
      </div>
    </section>

    <div class="dashboard-section-title"><h2>Recebimentos</h2><span>Hoje</span></div>
    <div class="admin-kpis grid finance-kpis">
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Vendas</span><span class="metric-icon">↗</span></div><strong class="value">${br(amount)}</strong><small>${sales.length} pedidos pagos</small></article>
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Vendas hoje</span><span class="metric-icon">☀</span></div><strong class="value">${br(todayAmount)}</strong><small>${todaySales.length} pedidos hoje</small></article>
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Ticket médio</span><span class="metric-icon">◈</span></div><strong class="value">${br(sales.length ? Math.round(amount / sales.length) : 0)}</strong><small>Por pedido pago</small></article>
    </div>

    <div class="dashboard-section-title operation-title"><h2>Operação</h2><span>Agora</span></div>
    <div class="admin-kpis grid operation-kpis">
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Mesas ocupadas</span><span class="metric-icon">▦</span></div><strong class="value">${openTables} / ${state.tables.length}</strong><small>${freeTables} livres</small></article>
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Valor a receber</span><span class="metric-icon">▤</span></div><strong class="value">${br(totalToReceive)}</strong><small>Salão + Delivery em andamento</small></article>
    </div>

    <div class="dashboard-section-title"><h2>Estoque</h2><span>Controle de unidades</span></div>
    <div class="admin-kpis grid stock-kpis">
      <article class="stat dashboard-metric${lowStock.length ? ' wa-kpi-accent' : ''}"><div class="metric-top"><span class="metric-label">Estoque baixo</span><span class="metric-icon">!</span></div><strong class="value">${lowStock.length}</strong><small>${lowStock.length > 0 ? 'Atenção ao estoque' : 'Tudo ok'}</small></article>
      <article class="stat dashboard-metric${outOfStock.length ? ' wa-kpi-accent' : ''}"><div class="metric-top"><span class="metric-label">Esgotados</span><span class="metric-icon">⊘</span></div><strong class="value">${outOfStock.length}</strong><small>${outOfStock.length > 0 ? 'Sem unidades' : 'Sem ruptura'}</small></article>
    </div>

    <section class="panel section">
      <div class="dashboard-section-title"><h2>Formas de pagamento</h2><span>Distribuição no período</span></div>
      <div class="payment-breakdown">
        ${Object.entries(by).map(([method, value]) => {
          const pct = amount ? Math.round((value / amount) * 100) : 0;
          return `
            <article class="payment-item">
              <div class="payment-row">
                <span class="payment-label">${method}</span>
                <span class="payment-value">${br(value)}</span>
              </div>
              <div class="payment-bar">
                <span class="payment-fill" style="width:${pct}%"></span>
              </div>
              <span class="payment-pct">${pct}%</span>
            </article>
          `;
        }).join('')}
      </div>
    </section>

    <section class="panel section">
      <div class="dashboard-section-title"><h2>Últimas operações</h2><span>Atividade recente</span></div>
      <div class="audit-timeline">
        ${recentOps.length ? recentOps.map((x) => `
          <article class="audit-event">
            <div class="audit-row">
              <span class="audit-time">${new Date(x.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
              <span class="audit-actor">${esc(x.actor || 'Sistema')}</span>
            </div>
            <div class="audit-body">
              <strong>${esc(x.action === 'cancel' ? `Item cancelado: ${x.detail?.name || '—'}` : (x.action === 'pay' ? 'Conta recebida' : x.action === 'open' ? 'Turno aberto' : x.action === 'close' ? 'Turno fechado' : x.action === 'delivery' ? 'Novo delivery' : x.action === 'delivered' ? 'Entrega confirmada' : x.action === 'dispatch' ? 'Entrega despachada' : x.action === 'failed' ? 'Entrega falhada' : x.action === 'stock' ? 'Estoque movimentado' : x.action === 'stock' ? 'Estoque movido' : x.action))}</strong>
            </div>
          </article>
        `).join('') : '<div class="empty">Nenhuma operação registrada ainda.</div>'}
      </div>
    </section>
  `;
}
