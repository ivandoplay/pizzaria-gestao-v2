// ============================================================================
// src/domain/delivery.js
// Regras de negócio para delivery, zonas, motoristas.
// Extraído de core.js (casos: delivery, dispatch, delivered, remit, failed)
// Depende de: catalog.js (catalogItem, applyStockDelta, total)
// ============================================================================

import { catalogItem, applyStockDelta, total } from "./catalog.js";

export function validateZone(state, zoneName) {
  const z = state.zones.find((x) => x.name.toLowerCase() === zoneName.toLowerCase());
  if (!z) throw Error("Qual é o bairro? Atendemos: " + state.zones.map((z) => z.name).join(", "));
  return z;
}

export function validateDeliveryItems(specs) {
  if (!Array.isArray(specs) || specs.length === 0 || specs.length > 30) throw Error("Pedido inválido");
}

export function createDelivery(state, actor, payload) {
  const z = validateZone(state, payload.zone);
  if (typeof payload.customer !== "string" || !payload.customer.trim()) throw Error("Informe cliente, endereço e bairro");
  if (typeof payload.address !== "string" || !payload.address.trim()) throw Error("Informe cliente, endereço e bairro");
  const specs = payload.items || [{ product: payload.product, qty: payload.qty }];
  validateDeliveryItems(specs);
  const items = [];
  for (const spec of specs) {
    const x = catalogItem(state, spec);
    for (const pid of (x.flavors.length ? x.flavors : [x.product]).concat(x.extras)) {
      applyStockDelta(state.products.find((p) => p.id === pid), -x.qty, "Reserva delivery");
    }
    items.push({ ...x, id: state.next++ });
  }
  const amount = total(items) + z.fee;
  const id = state.next++;
  const d = {
    id,
    customer: payload.customer.trim(),
    address: payload.address.trim(),
    zone: z.name,
    fee: z.fee,
    items,
    amount,
    status: "confirmed",
    driver: null,
    requestedMethod: payload.method || null,
    at: new Date().toISOString(),
  };
  state.deliveries.push(d);
  const jobId = state.next++;
  state.jobs.push({
    id: jobId,
    kind: "kitchen",
    title: "Delivery #" + d.id,
    lines: ["ENTREGA", ...items.map((x) => x.qty + "x " + x.name + (x.note ? " | " + x.note : ""))],
    status: "pending",
    at: new Date().toISOString(),
  });
  return state;
}

export function dispatchDelivery(state, actor, deliveryId, driverId) {
  if (!state.shift) throw Error("Entrega ou entregador inválido, ou caixa fechado");
  const d = state.deliveries.find((x) => x.id === deliveryId);
  const u = state.users.find((x) => x.id === driverId && x.active && x.role === "driver");
  if (!d || !["confirmed", "failed"].includes(d.status) || !u) throw Error("Entrega ou entregador inválido, ou caixa fechado");
  d.driver = u.id;
  d.status = "out";
}

export function deliverDelivery(state, actor, deliveryId, method, received) {
  const d = state.deliveries.find((x) => x.id === deliveryId);
  if (!d || d.status !== "out" || d.driver !== actor.id) throw Error("Entrega indisponível");
  if (!["Pix", "Dinheiro", "Cartão"].includes(method)) throw Error("Pagamento inválido");
  const receivedAmount = method === "Dinheiro" ? received : d.amount;
  if (!Number.isSafeInteger(receivedAmount) || receivedAmount < d.amount) throw Error("Valor recebido insuficiente");
  const amount = d.amount;
  const saleId = state.next++;
  state.sales.push({
    id: saleId,
    shift: state.shift.id,
    items: d.items,
    amount,
    payments: [{ method, value: d.amount }].map((x) => ({ ...x, actor: actor.id })),
    channel: "delivery",
    ref: "#" + d.id,
    driver: actor.id,
    at: new Date().toISOString(),
  });
  Object.assign(d, { status: "delivered", method, received: receivedAmount, change: receivedAmount - d.amount, closed: new Date().toISOString() });
  return saleId;
}

export function remitDelivery(state, actor, saleId) {
  const sale = state.sales.find(
    (x) =>
      x.id === saleId &&
      x.driver &&
      x.shift === state.shift?.id &&
      x.payments.some((x) => x.method === "Dinheiro") &&
      !x.remittedAt
  );
  if (!sale) throw Error("Repasse inválido ou já registrado");
  sale.remittedAt = new Date().toISOString();
  sale.remittedBy = actor.name;
}

export function failDelivery(state, actor, deliveryId, reason) {
  const d = state.deliveries.find((x) => x.id === deliveryId);
  if (!d || d.status !== "out" || d.driver !== actor.id) throw Error("Entrega indisponível");
  if (!reason) throw Error("Informe o motivo");
  d.status = "failed";
  d.reason = reason;
}
