// ============================================================================
// src/interface/pages/dashboard.js
// Visão geral: pedidos por data de criação, recebimentos por data de pagamento.
// ============================================================================

import { total } from "../../domain/catalog.js";

const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const br = n => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format((n ?? 0) / 100);
const dayKey = value => {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
};

export function render(state, actor, actions = {}) {
  if (actor.role !== "admin") {
    return `
      <section class="dashboard-head">
        <div class="dashboard-title">
          <div class="dashboard-eyebrow">ACESSO RESTRITO</div>
          <h1>Painel de Gestão</h1>
          <p>Esta área é exclusiva para administradores.</p>
        </div>
      </section>
    `;
  }

  const today = dayKey(new Date());
  const orders = Array.isArray(state.ordersToday) ? state.ordersToday : [];
  // Pedido cancelado ou sem itens ativos não entra nos indicadores comerciais.
  const todayOrders = orders.filter(order =>
    dayKey(order.createdAt) === today &&
    order.status !== "cancelled" &&
    Number(order.itemCount) > 0
  );
  const todayAmount = todayOrders.reduce((sum, order) => sum + (Number(order.amount) || 0), 0);
  const averageTicket = todayOrders.length ? Math.round(todayAmount / todayOrders.length) : 0;

  const fulfillmentOf = order => order.fulfillment || (order.channel === "salon" ? "dine_in" : "delivery");
  const deliveryOrders = todayOrders.filter(order => fulfillmentOf(order) === "delivery");
  const pickupOrders = todayOrders.filter(order => fulfillmentOf(order) === "pickup");
  const dineInOrders = todayOrders.filter(order => fulfillmentOf(order) === "dine_in");

  // Recebimentos continuam usando a data efetiva do pagamento, não a criação do pedido.
  const receiptsToday = (state.sales || []).filter(sale => dayKey(sale.at) === today);
  const receiptsAmount = receiptsToday.reduce((sum, sale) => sum + (Number(sale.amount) || 0), 0);
  const paymentMethods = ["Pix", "Dinheiro", "Cartão"].map(method => ({
    method,
    value: receiptsToday.flatMap(sale => sale.payments || [])
      .filter(payment => payment.method === method)
      .reduce((sum, payment) => sum + (Number(payment.value) || 0), 0),
  }));

  const openTables = (state.tables || []).filter(table => table.orderId != null || (table.items || []).length).length;
  const freeTables = Math.max(0, (state.tables || []).length - openTables);
  const lowStock = (state.products || []).filter(product =>
    product.active && product.stock !== null && product.stock > 0 && product.stock <= product.min
  );
  const outOfStock = (state.products || []).filter(product =>
    product.active && product.stock !== null && product.stock === 0
  );

  const openAmount = (state.tables || []).reduce((sum, table) => sum + total(table.items || []), 0);
  const deliveryOpenAmount = (state.deliveries || [])
    .filter(delivery => ["confirmed", "out"].includes(delivery.status))
    .reduce((sum, delivery) => sum + (Number(delivery.amount) || 0), 0);
  const totalToReceive = openAmount + deliveryOpenAmount;

  const recentOps = (state.audit || [])
    .slice()
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .slice(0, 8);

  const dateLabel = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "long",
  }).format(new Date());

  return `
    <section class="dashboard-head">
      <div class="dashboard-title">
        <div class="dashboard-eyebrow">PAINEL DE GESTÃO</div>
        <h1>Visão geral</h1>
        <p>Resumo comercial, financeiro e operacional da pizzaria.</p>
      </div>
      <div class="dashboard-toolbar">
        <span class="dashboard-period" aria-label="Data dos indicadores">${esc(dateLabel)}</span>
      </div>
    </section>

    <div class="dashboard-section-title"><h2>Desempenho de hoje</h2><span>Por data do pedido</span></div>
    <div class="admin-kpis grid">
      <article class="stat dashboard-metric sales">
        <div class="metric-top"><span class="metric-label">Faturamento do dia</span><span class="metric-icon">↗</span></div>
        <strong class="value">${br(todayAmount)}</strong>
        <small>Pedidos realizados hoje, exceto cancelados</small>
      </article>
      <article class="stat dashboard-metric">
        <div class="metric-top"><span class="metric-label">Pedidos do dia</span><span class="metric-icon">▤</span></div>
        <strong class="value">${todayOrders.length}</strong>
        <small>Pedidos registrados hoje</small>
      </article>
      <article class="stat dashboard-metric">
        <div class="metric-top"><span class="metric-label">Ticket médio</span><span class="metric-icon">◈</span></div>
        <strong class="value">${br(averageTicket)}</strong>
        <small>Faturamento dividido pelos pedidos</small>
      </article>
    </div>

    <div class="dashboard-section-title operation-title"><h2>Pedidos por modalidade</h2><span>Realizados hoje</span></div>
    <div class="admin-kpis grid operation-kpis">
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Delivery</span><span class="metric-icon">↗</span></div><strong class="value">${deliveryOrders.length}</strong><small>${br(deliveryOrders.reduce((sum, order) => sum + (Number(order.amount) || 0), 0))} em pedidos</small></article>
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Retiradas</span><span class="metric-icon">⌂</span></div><strong class="value">${pickupOrders.length}</strong><small>${br(pickupOrders.reduce((sum, order) => sum + (Number(order.amount) || 0), 0))} em pedidos</small></article>
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Consumo no local</span><span class="metric-icon">▦</span></div><strong class="value">${dineInOrders.length}</strong><small>${br(dineInOrders.reduce((sum, order) => sum + (Number(order.amount) || 0), 0))} em pedidos</small></article>
    </div>

    <div class="dashboard-section-title operation-title"><h2>Operação agora</h2><span>Estado atual</span></div>
    <div class="admin-kpis grid operation-kpis">
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Mesas ocupadas</span><span class="metric-icon">▦</span></div><strong class="value">${openTables} / ${(state.tables || []).length}</strong><small>${freeTables} livres</small></article>
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Valor em aberto</span><span class="metric-icon">▤</span></div><strong class="value">${br(totalToReceive)}</strong><small>Salão + pedidos em andamento</small></article>
    </div>

    <div class="dashboard-section-title operation-title"><h2>Estoque</h2><span>Produtos controlados</span></div>
    <div class="admin-kpis grid stock-kpis">
      <article class="stat dashboard-metric${lowStock.length ? ' wa-kpi-accent' : ''}"><div class="metric-top"><span class="metric-label">Estoque baixo</span><span class="metric-icon">!</span></div><strong class="value">${lowStock.length}</strong><small>${lowStock.length ? "Atenção ao estoque" : "Tudo em ordem"}</small></article>
      <article class="stat dashboard-metric${outOfStock.length ? ' wa-kpi-accent' : ''}"><div class="metric-top"><span class="metric-label">Esgotados</span><span class="metric-icon">⊘</span></div><strong class="value">${outOfStock.length}</strong><small>${outOfStock.length ? "Sem unidades disponíveis" : "Sem ruptura"}</small></article>
    </div>
    ${lowStock.length || outOfStock.length ? `
      <section class="panel section">
        <div class="dashboard-section-title"><h2>Produtos que precisam de atenção</h2><span>${lowStock.length + outOfStock.length} alertas</span></div>
        <div class="list">
          ${[...outOfStock.map(product => ({ ...product, stockLabel: "Esgotado" })), ...lowStock.map(product => ({ ...product, stockLabel: "Estoque baixo" }))]
            .slice(0, 8)
            .map(product => `<div class="line"><div><strong>${esc(product.name)}</strong><br><small>${esc(product.stockLabel)} · mínimo ${product.min}</small></div><strong>${product.stock}</strong></div>`).join("")}
        </div>
        <div class="row"><button type="button" class="dashboard-tables" data-action="nav" data-id="stock">Abrir estoque →</button></div>
      </section>
    ` : ""}

    <section class="panel section">
      <div class="dashboard-section-title"><h2>Atalhos</h2><span>Acesso rápido</span></div>
      <div class="admin-shortcuts">
        <button type="button" class="dashboard-tables" data-action="nav" data-id="tables"><strong>＋ Novo pedido / comanda</strong><small>Iniciar atendimento no salão</small></button>
        <button type="button" class="dashboard-tables" data-action="nav" data-id="delivery"><strong>↗ Pedidos em andamento</strong><small>Entregas, retiradas e consumo local</small></button>
        <button type="button" class="dashboard-tables" data-action="nav" data-id="cash"><strong>▤ Financeiro</strong><small>Acessar caixa e recebimentos</small></button>
      </div>
    </section>

    <section class="panel section">
      <div class="dashboard-section-title"><h2>Recebimentos de hoje</h2><span>Por data do pagamento</span></div>
      <div class="line"><strong>Total recebido</strong><strong class="total">${br(receiptsAmount)}</strong></div>
      <div class="payment-breakdown">
        ${paymentMethods.map(({ method, value }) => {
          const pct = receiptsAmount ? Math.round((value / receiptsAmount) * 100) : 0;
          return `
            <article class="payment-item">
              <div class="payment-row"><span class="payment-label">${method}</span><span class="payment-value">${br(value)}</span></div>
              <div class="payment-bar"><span class="payment-fill" style="width:${pct}%"></span></div>
              <span class="payment-pct">${pct}%</span>
            </article>
          `;
        }).join("")}
      </div>
    </section>

    <section class="panel section">
      <div class="dashboard-section-title"><h2>Últimas operações</h2><span>Atividade recente</span></div>
      <div class="audit-timeline">
        ${recentOps.length ? recentOps.map(operation => `
          <article class="audit-event">
            <div class="audit-row">
              <span class="audit-time">${new Date(operation.at).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}</span>
              <span class="audit-actor">${esc(operation.actor || "Sistema")}</span>
            </div>
            <div class="audit-body">
              <strong>${esc(["cancel","cancel_item"].includes(operation.action) ? `Item cancelado: ${operation.detail?.name || "—"}` : (["cancelSalonOrder","cancel_salon_order"].includes(operation.action) ? `Comanda cancelada: ${operation.detail?.table || "—"}` : (operation.action === "pay" ? "Conta recebida" : operation.action === "open" ? "Turno aberto" : operation.action === "close" ? "Turno fechado" : operation.action === "delivery" ? "Novo pedido" : operation.action === "delivered" ? "Entrega confirmada" : operation.action === "dispatch" ? "Entrega despachada" : operation.action === "failed" ? "Entrega com falha" : operation.action === "stock" ? "Estoque movimentado" : operation.action)))}</strong>
            </div>
          </article>
        `).join("") : '<div class="empty">Nenhuma operação registrada ainda.</div>'}
      </div>
    </section>
  `;
}
