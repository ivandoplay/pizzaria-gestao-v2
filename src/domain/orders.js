// ============================================================================
// src/domain/orders.js
// Regras de negócio para pedidos, itens e pagamentos.
// Extraído de core.js (casos: add, sendBatch, send, cancel, bill, pay)
// Depende de: catalog.js (catalogItem, total, applyStockDelta)
// ============================================================================

import { catalogItem, total, applyStockDelta } from "./catalog.js";

export function validateItems(items) {
  if (!Array.isArray(items) || items.length === 0 || items.length > 30) {
    throw Error("Carrinho inválido");
  }
}

export function createOrder(state, actor, tableId, channel = "salon", tableName = null) {
  const t = state.tables.find((t) => t.id === tableId);
  if (!t) throw Error("Mesa inválida");
  if (channel === "salon" && t.orderId) {
    const existing = state.orders.find((o) => o.id === t.orderId);
    if (existing && existing.status === "open") return existing;
  }
  const id = state.next++;
  const order = {
    id,
    channel,
    table_id: tableId,
    status: "open",
    created_by: actor.id,
    created_at: new Date().toISOString(),
    customer: null,
    address: null,
    zone: null,
    fee: 0,
    driver_id: null,
    received: null,
    change_amount: null,
    failure_reason: null,
  };
  state.orders.push(order);
  if (channel === "salon") t.orderId = id;
  return order;
}

export function addItemToTable(state, actor, tableId, spec) {
  const t = state.tables.find((t) => t.id === tableId);
  if (!t) throw Error("Mesa inválida");
  const x = catalogItem(state, spec);
  if (!t.items.length) t.orderName = t.name;
  for (const pid of (x.flavors.length ? x.flavors : [x.product]).concat(x.extras)) {
    applyStockDelta(state.products.find((p) => p.id === pid), -x.qty, "Reserva salão");
  }
  t.items.push({ ...x, id: state.next++, sent: false, source: "salon" });
  return state;
}

export function sendBatch(state, actor, tableId, items) {
  validateItems(items);
  const t = state.tables.find((t) => t.id === tableId);
  if (!t) throw Error("Mesa inválida");
  if (t.items.some((x) => !x.sent)) throw Error("Envie ou cancele itens pendentes primeiro");
  let next = state;
  for (const spec of items) {
    if (!Number.isSafeInteger(spec.expectedPrice)) throw Error("Preço esperado obrigatório");
    next = addItemToTable(next, actor, tableId, { ...spec, table: tableId });
  }
  return sendOrder(next, actor, tableId);
}

export function sendOrder(state, actor, tableId) {
  const t = state.tables.find((t) => t.id === tableId);
  if (!t) throw Error("Mesa inválida");
  const items = t.items.filter((x) => !x.sent);
  if (!items.length) throw Error("Nenhum item novo");
  const jobId = state.next++;
  state.jobs.push({
    id: jobId,
    kind: "kitchen",
    title: t.name,
    lines: ["CONSUMO NO LOCAL", ...items.map((x) => x.qty + "x " + x.name + (x.note ? " | " + x.note : ""))],
    status: "pending",
    at: new Date().toISOString(),
  });
  items.forEach((x) => {
    x.sent = true;
    x.printStatus = "pending";
  });
  return jobId;
}

export function cancelItem(state, actor, tableId, itemId, reason = "") {
  const t = state.tables.find((t) => t.id === tableId);
  if (!t) throw Error("Mesa inválida");
  const x = t.items.find((x) => x.id === itemId);
  if (!x) throw Error("Item inválido");
  if (x.source === "whatsapp") throw Error("Itens de pedidos confirmados pelo WhatsApp não podem ser cancelados");
  for (const pid of (x.flavors?.length ? x.flavors : [x.product, ...(x.second && x.second !== x.product ? [x.second] : [])]).concat(x.extras || [])) {
    applyStockDelta(state.products.find((p) => p.id === pid), x.qty, "Cancelamento");
  }
  if (x.sent) {
    state.jobs.push({
      id: state.next++,
      kind: "kitchen",
      title: "CANCELAMENTO · " + t.name,
      lines: [
        "CONSUMO NO LOCAL",
        "*** CANCELAR PREPARO ***",
        x.qty + "x " + x.name,
        "Motivo: " + (reason.trim() || "não informado"),
        "Cancelado por: " + (actor?.name || "Garçom"),
      ],
      status: "pending",
      at: new Date().toISOString(),
    });
  }
  t.items = t.items.filter((y) => y.id !== itemId);
  return { ...x, name: x.name, sent: x.sent };
}

export function cancelTableOrder(state, actor, tableId, reason = "") {
  const t = state.tables.find((table) => table.id === tableId);
  if (!t) throw Error("Mesa inválida");
  const reasonText = String(reason || "").trim().slice(0, 400);
  if (!reasonText) throw Error("Informe o motivo do cancelamento");
  const activeItems = t.items.filter((item) => !item.cancelledAt);
  if (activeItems.some((item) => item.source === "whatsapp")) throw Error("A comanda contém itens de pedido confirmado pelo WhatsApp. Cancele apenas itens adicionados pelo salão ou mantenha a comanda");
  const order = state.orders?.find((entry) => entry.id === t.orderId);
  if (!activeItems.length && !order) throw Error("A comanda não possui itens ativos");

  for (const item of activeItems) {
    const productIds = item.flavors?.length
      ? item.flavors
      : [item.product, ...(item.second && item.second !== item.product ? [item.second] : [])];
    for (const id of [...productIds, ...(item.extras || [])]) {
      const product = state.products.find((entry) => entry.id === id);
      if (product) applyStockDelta(product, item.qty, "Cancelamento de comanda");
    }
  }

  const sentItems = activeItems.filter((item) => item.sent);
  const itemHistory = activeItems.map((item) => ({ id: item.id, name: item.name, qty: item.qty, price: item.price, source: item.source || "salon", sent: !!item.sent, note: item.note || "" }));
  if (sentItems.length) {
    state.jobs.push({
      id: state.next++,
      kind: "kitchen",
      title: "CANCELAMENTO · " + t.name,
      lines: [
        "CONSUMO NO LOCAL",
        "*** CANCELAR TODOS OS ITENS ABAIXO ***",
        "Comanda cancelada integralmente",
        "Motivo: " + reasonText,
        "Cancelado por: " + (actor?.name || "Garçom"),
        ...sentItems.map((item) => item.qty + "x " + item.name),
      ],
      status: "pending",
      at: new Date().toISOString(),
    });
  }

  if (order && order.status === "open") {
    order.status = "cancelled";
    order.failure_reason = reasonText;
    order.cancelled_by = actor?.id ?? null;
    order.cancelled_at = new Date().toISOString();
  }
  t.items = [];
  delete t.orderId;
  delete t.orderName;
  return { table: t.name, orderId: order?.id ?? t.orderId ?? null, itemCount: activeItems.length, items: itemHistory, kitchenNotice: sentItems.length > 0, reason: reasonText };
}

export function createBill(state, actor, tableId) {
  const t = state.tables.find((t) => t.id === tableId);
  if (!t) throw Error("Mesa inválida");
  if (!t.items.length) throw Error("Comanda vazia");
  const jobId = state.next++;
  state.jobs.push({
    id: jobId,
    kind: "bill",
    title: t.name,
    lines: [...t.items.map((x) => x.qty + "x " + x.name + " · R$ " + (x.price * x.qty / 100).toFixed(2)), "TOTAL R$ " + (total(t.items) / 100).toFixed(2)],
    status: "pending",
    at: new Date().toISOString(),
  });
  return jobId;
}

export function payOrder(state, actor, tableId, payments, print = true) {
  const t = state.tables.find((t) => t.id === tableId);
  if (!t) throw Error("Mesa inválida");
  if (!t.items.length || !t.items.every((x) => x.sent)) throw Error("Envie os itens à cozinha primeiro");
  const amount = total(t.items);
  if (!state.shift) throw Error("Abra o caixa antes de receber");
  validatePayments(payments, amount);
  const saleId = state.next++;
  state.sales.push({
    id: saleId,
    shift: state.shift.id,
    items: t.items,
    amount,
    payments: payments.map((x) => ({ ...x, actor: actor.id })),
    channel: "salon",
    ref: t.orderName || t.name,
    driver: null,
    at: new Date().toISOString(),
  });
  if (print !== false) {
    state.jobs.push({
      id: state.next++,
      kind: "receipt",
      title: "Conta #" + saleId,
      lines: ["TOTAL R$ " + (amount / 100).toFixed(2), ...payments.map((x) => x.method + " R$ " + (x.value / 100).toFixed(2))],
      status: "pending",
      at: new Date().toISOString(),
    });
  }
  t.items = [];
  delete t.orderName;
  return saleId;
}

export function validatePayments(list, amount) {
  if (
    !Array.isArray(list) ||
    !list.length ||
    !list.every((x) => ["Pix", "Dinheiro", "Cartão"].includes(x.method) && Number.isSafeInteger(x.value) && x.value > 0)
  ) {
    throw Error("Pagamento inválido");
  }
  if (list.reduce((a, x) => a + x.value, 0) !== amount) throw Error("Pagamentos devem somar o total");
  return list;
}

export function getOpenOrder(state, tableId) {
  const t = state.tables.find((t) => t.id === tableId);
  if (!t || !t.orderId) return null;
  return state.orders.find((o) => o.id === t.orderId);
}
