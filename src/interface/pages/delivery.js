// ============================================================================
// src/interface/pages/delivery.js
// Delivery, retirada e consumo local. Renderização pura; mutações permanecem
// delegadas ao router e aos handlers já existentes no aplicativo.
// ============================================================================

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
})[char]);

const money = (cents = 0) => (Number(cents || 0) / 100).toLocaleString("pt-BR", {
  style: "currency", currency: "BRL",
});

const dateTime = (value) => {
  if (!value) return "Data indisponível";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Data indisponível" : date.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
};

const statuses = [
  ["all", "Todos"],
  ["confirmed", "Confirmados"],
  ["out", "Em entrega"],
  ["delivered", "Entregues"],
  ["failed", "Falharam"],
  ["cancelled", "Cancelados"],
];

const statusLabels = {
  confirmed: "Confirmado",
  out: "Em entrega",
  delivered: "Entregue",
  failed: "Falhou",
  cancelled: "Cancelado",
};

const fulfillmentLabel = (delivery) => ({
  delivery: "Entrega",
  pickup: "Retirada no balcão",
  dine_in: "Consumo no local",
})[delivery.fulfillment || "delivery"] || "Modalidade não informada";

const button = (label, action, id = "", className = "") =>
  `<button type="button" data-action="${action}" data-id="${esc(id)}" class="${className}">${esc(label)}</button>`;

const matches = (delivery, query) => {
  const normalize = (value) => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
  const needle = normalize(query);
  if (!needle) return true;
  return [
    delivery.customer,
    delivery.address,
    delivery.zone,
    delivery.id,
    fulfillmentLabel(delivery),
    ...(delivery.items || []).map((item) => item.name),
  ].some((value) => normalize(value).includes(needle));
};

function renderRecord(delivery, actor, cloudMode) {
  const fulfillment = delivery.fulfillment || "delivery";
  const status = delivery.status === "delivered" && fulfillmentLabel(delivery) === "Retirada no balcão"
    ? "Retirado"
    : delivery.status === "delivered" && fulfillmentLabel(delivery) === "Consumo no local"
      ? "Pago no local"
      : statusLabels[delivery.status] || delivery.status || "Indefinido";
  const destination = fulfillment === "dine_in"
    ? "Consumo no local"
    : fulfillment === "pickup"
      ? "Retirada no balcão"
      : [delivery.address, delivery.zone].filter(Boolean).map(esc).join(" · ");
  const items = (delivery.items || []).map((item) =>
    `${Number(item.qty) || 0}× ${esc(item.name)}`
  ).join(", ");
  const payment = delivery.status === "failed" && delivery.reason
    ? "Motivo: " + delivery.reason
    : delivery.method
      ? (delivery.status === "delivered" ? "Pagamento recebido: " : "Pagamento previsto: ") + delivery.method
      : (["pickup", "dine_in"].includes(fulfillment) && delivery.status !== "delivered"
        ? "Pagamento no estabelecimento"
        : "");
  const change = fulfillment === "delivery" && delivery.status !== "delivered" &&
    delivery.requestedChangeFor != null
      ? delivery.requestedChangeFor
        ? "Troco para " + money(delivery.requestedChangeFor)
        : "Sem troco"
      : "";
  const source = delivery.source === "whatsapp" ? "WhatsApp" : "";
  let actions = "";

  if (actor?.role === "driver" && delivery.status === "out") {
    actions = button("Confirmar", "delivered", delivery.id, "primary small") +
      button("Falha", "failed", delivery.id, "small");
  } else if (actor?.role !== "driver" && ["confirmed", "failed"].includes(delivery.status)) {
    actions = ["pickup", "dine_in"].includes(fulfillment)
      ? delivery.status === "confirmed"
        ? button(fulfillment === "dine_in" ? "Receber no local" : "Receber retirada", "pickupPay", delivery.id, "primary small")
        : ""
      : button("Despachar", "dispatch", delivery.id, "small");
    // The database only permits cancellation for pickup and dine-in orders.
    // Courier deliveries must follow dispatch/failure/retry instead.
    if (cloudMode && delivery.source !== "whatsapp" && ["pickup", "dine_in"].includes(fulfillment)) {
      actions += button("Cancelar", "cancelDelivery", delivery.id, "danger small");
    }
  }

  return `
    <article class="admin-record">
      <div class="row between">
        <strong>#${esc(delivery.id)} · ${esc(delivery.customer)}</strong>
        <span class="pill ${delivery.status === "delivered" ? "good" : delivery.status === "failed" || delivery.status === "cancelled" ? "bad" : "warn"}">${esc(status)}</span>
      </div>
      <div class="record-meta">
        <small>${esc(fulfillmentLabel(delivery))} · ${destination || "Destino não informado"}</small>
      </div>
      <div class="record-meta"><small>${items || "Sem itens registrados"}</small></div>
      <div class="record-meta">
        <small>${esc([payment, change, source, dateTime(delivery.at)].filter(Boolean).join(" · "))}</small>
      </div>
      <div class="row between">
        <strong class="record-price">${money(delivery.amount)}</strong>
        <div class="row record-actions">${actions}</div>
      </div>
    </article>
  `;
}

export function render(state, actor, actions = {}, ui = {}) {
  const all = Array.isArray(state.deliveries) ? state.deliveries : [];
  const isDriver = actor?.role === "driver";
  const deliveries = isDriver ? all.filter((delivery) => delivery.driver === actor.id) : all;
  const filter = statuses.some(([value]) => value === ui.filter) ? ui.filter : "all";
  const search = ui.search || "";
  const shown = deliveries.filter((delivery) =>
    (filter === "all" || delivery.status === filter) && matches(delivery, search)
  );
  const count = (status) => deliveries.filter((delivery) => delivery.status === status).length;
  const zones = Array.isArray(state.zones) ? state.zones : [];
  const canManage = ["admin", "cash"].includes(actor?.role);

  return `
    <section class="dashboard-head">
      <div class="dashboard-title">
        <div class="dashboard-eyebrow">OPERAÇÃO</div>
        <h1>Delivery</h1>
        <p>${isDriver ? "Confirme a entrega e o pagamento efetivamente recebido." : "Gerencie entregas, retiradas e consumo no local."}</p>
      </div>
    </section>
    <div class="admin-kpis">
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Confirmados</span></div><strong class="value">${count("confirmed")}</strong></article>
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Em entrega</span></div><strong class="value">${count("out")}</strong></article>
      <article class="stat dashboard-metric"><div class="metric-top"><span class="metric-label">Entregues</span></div><strong class="value">${count("delivered")}</strong></article>
    </div>
    <section class="panel section">
      <div class="admin-toolbar">
        <div><h2>Pedidos</h2><small>${shown.length} de ${deliveries.length} registros</small></div>
      </div>
      <div class="admin-filters">
        <label class="search-field">Cliente, bairro, pedido ou item
          <input id="adminSearch" type="search" data-field="deliverySearch" value="${esc(search)}" placeholder="Digite para filtrar" />
        </label>
        <label>Situação
          <select id="deliveryFilter" data-field="deliveryFilter">
            ${statuses.map(([value, label]) => `<option value="${value}" ${filter === value ? "selected" : ""}>${label}</option>`).join("")}
          </select>
        </label>
      </div>
      <div class="admin-cards">
        ${shown.length ? [...shown].reverse().map((delivery) => renderRecord(delivery, actor, !!ui.cloudMode)).join("") : '<p class="hint">Nenhum pedido encontrado.</p>'}
      </div>
      ${canManage ? button(ui.cloudMode || ui.live ? "+ Novo pedido" : "+ Pedido demo", "delivery", "", "primary") : ""}
    </section>
    ${actor?.role === "admin" ? `
      <section class="panel section">
        <div class="admin-toolbar"><div><h2>Taxas por bairro</h2><small>${zones.length} bairros cadastrados</small></div></div>
        <div class="admin-cards">
          ${zones.length ? zones.map((zone, index) => `
            <article class="admin-record">
              <div class="row between"><strong>${esc(zone.name)}</strong><strong>${money(zone.fee)}</strong></div>
              ${button("Editar taxa", "zoneEdit", index, "small")}
            </article>
          `).join("") : '<p class="hint">Nenhum bairro cadastrado.</p>'}
        </div>
        ${button("+ Bairro / taxa", "zone", "", "primary")}
      </section>
    ` : ""}
  `;
}
