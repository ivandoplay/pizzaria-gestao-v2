// ============================================================================
// src/interface/pages/tables.js
// Interface de mesas e comandas. Estado de navegação é recebido pelo router;
// mutações continuam delegadas ao fluxo de ações já existente.
// ============================================================================

import { tableOccupied, filterTables, totalTableItems } from "../../domain/tables.js";

const money = (cents = 0) =>
  (Number(cents || 0) / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

const fulfillmentLabel = (value) => ({
  delivery: "Entrega",
  pickup: "Retirada no balcão",
  dine_in: "Consumo no local",
})[value] || "Modalidade não informada";

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[char]);

const button = (label, action, id = "", className = "") =>
  `<button type="button" class="${className}" data-action="${action}" data-id="${escapeHtml(id)}">${escapeHtml(label)}</button>`;

const printStatus = (item) => {
  if (!item.sent) return '<span class="pill warn">Pendente</span>';
  if (item.printStatus === "spooled" || item.printStatus === "manual") {
    return '<span class="pill good">Enviado à impressora</span>';
  }
  if (item.printStatus === "uncertain") {
    return '<span class="pill bad">Conferir impressão</span>';
  }
  if (item.printStatus) return '<span class="pill warn">Na fila de impressão</span>';
  return '<span class="pill warn">Enviado · impressão não informada</span>';
};

function renderMap(state, actor, filter) {
  const occupied = state.tables.filter(tableOccupied).length;
  const free = state.tables.length - occupied;
  const visible = filterTables(state, filter);
  const filters = [
    ["all", "Todas"],
    ["occupied", "Ocupadas"],
    ["free", "Livres"],
  ];

  return `
    <section class="dashboard-head">
      <div class="dashboard-title">
        <div class="dashboard-eyebrow">SALÃO</div>
        <h1>Mesas e comandas</h1>
        <p>Selecione uma mesa para consultar a comanda.</p>
      </div>
    </section>
    <section class="panel">
      <div class="table-summary">
        <span><strong>${occupied}</strong> ocupadas</span>
        <span><strong>${free}</strong> livres</span>
      </div>
      <div class="categories table-filters">
        ${filters.map(([value, label]) => button(
          label,
          "tableFilter",
          value,
          filter === value ? "primary" : ""
        )).join("")}
      </div>
      ${visible.length ? `
        <div class="tiles table-grid">
          ${visible.map((table) => `
            <button type="button"
              class="table-tile ${tableOccupied(table) ? "open" : ""}"
              data-action="tableSelect"
              data-id="${escapeHtml(table.id)}">
              <strong>${escapeHtml(table.name)}</strong>
              <span class="pill ${tableOccupied(table) ? "warn" : "good"}">${tableOccupied(table) ? "Ocupada" : "Livre"}</span>
              <small>${money(totalTableItems(table.items || []))}</small>
            </button>
          `).join("")}
        </div>
      ` : '<p class="hint">Nenhuma mesa neste filtro.</p>'}
      ${button("+ Nova mesa", "newTable", "", "primary new-table-control")}
    </section>
  `;
}

function renderDetail(state, table, actor, ui = {}) {
  const items = table.items || [];
  const pending = items.filter((item) => !item.sent).length;
  const total = totalTableItems(items);
  const canManage = ["admin", "cash", "waiter"].includes(actor?.role);

  return `
    <section class="dashboard-head">
      <div class="dashboard-title">
        <div class="dashboard-eyebrow">SALÃO · COMANDA</div>
        <h1>${escapeHtml(table.name)}</h1>
        <p>Comanda atual da mesa.${table.source === "whatsapp" ? " · Pedido WhatsApp #" + escapeHtml(table.orderId) + " integrado" + (table.originalFulfillment ? " · modalidade original: " + escapeHtml(fulfillmentLabel(table.originalFulfillment)) : "") : ""}</p>
      </div>
    </section>
    <div class="row section order-toolbar table-tools">
      ${button("← Todas as mesas", "backTables")}
      ${canManage ? button("Gerenciar", "manageTable", table.id, "small manage-table-control") : ""}
      ${canManage && (items.length || table.orderId) && !items.some((item) => item.source === "whatsapp")
        ? button("Cancelar comanda", "cancelSalonOrder", table.id, "danger small cancel-order-control")
        : ""}
    </div>
    <div class="grid">
      <article class="stat">
        <div class="label">Itens</div>
        <div class="value">${items.reduce((count, item) => count + item.qty, 0)}</div>
      </article>
      <article class="stat">
        <div class="label">Total acumulado</div>
        <div class="value">${money(total)}</div>
      </article>
    </div>
    <section class="detail-actions section">
      ${canManage && ui.allowWhatsAppAttachment !== false && !table.orderId && !items.length ? button("Vincular pedido WhatsApp", "attachWhatsAppOrder", table.id, "receive-control attach-whatsapp-order-control") : ""}
      ${canManage ? button("+ Adicionar novo pedido", "newOrder", "", "primary new-order-control") : ""}
      ${pending && canManage ? button("Enviar pendentes (" + pending + ")", "send", "", "receive-control") : ""}
      ${items.length && canManage
        ? button("Pré-conta", "bill", "", "receive-control") + button("Receber / dividir", "pay", "", "receive-control")
        : ""}
    </section>
    <div class="section">
      <div class="panel">
        <h2>Itens registrados</h2>
        <div class="list">
          ${items.length ? items.map((item) => `
            <div class="line">
              <div>
                <strong>${item.qty}× ${escapeHtml(item.name)}</strong>
                ${item.note ? `<br><small>${escapeHtml(item.note)}</small>` : ""}
                <br>${printStatus(item)}
              </div>
              <div>
                <strong>${money(item.qty * item.price)}</strong>
                ${canManage && item.source !== "whatsapp" ? button("Cancelar", "cancel", item.id, "danger small cancel-item-control") : item.source === "whatsapp" ? '<span class="pill good">Pedido WhatsApp · protegido</span>' : ""}
              </div>
            </div>
          `).join("") : '<p class="hint">Nenhum pedido nesta mesa.</p>'}
        </div>
        <div class="line">
          <span>Total da comanda</span>
          <strong class="total">${money(total)}</strong>
        </div>
      </div>
    </div>
  `;
}

export function render(state, actor, actions = {}, ui = {}) {
  const mode = ui.mode || "map";
  const filter = ["all", "occupied", "free"].includes(ui.filter) ? ui.filter : "all";

  if (mode === "detail") {
    const table = state.tables.find((entry) => entry.id === ui.tableId);
    if (!table) {
      return `
        <section class="dashboard-head">
          <div class="dashboard-title">
            <h1>Mesa indisponível</h1>
            <p>A mesa pode ter sido removida ou alterada em outro dispositivo.</p>
          </div>
        </section>
        ${button("Voltar às mesas", "backTables")}
      `;
    }
    return renderDetail(state, table, actor, ui);
  }

  // O modo de criação/edição do pedido continua pertencendo ao fluxo de
  // carrinho do aplicativo. Não renderizamos um formulário parcial aqui.
  return renderMap(state, actor, filter);
}
