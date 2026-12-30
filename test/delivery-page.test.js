import test from "node:test";
import assert from "node:assert/strict";
import { render } from "../src/interface/pages/delivery.js";

const state = {
  deliveries: [
    { id: 10, customer: "Ana", address: "Rua A, 10", zone: "Centro", amount: 4500, status: "confirmed", method: "Pix", fulfillment: "delivery", items: [{ qty: 1, name: "Calabresa" }] },
    { id: 11, customer: "Bruno", address: "Rua B, 20", zone: "Vila Nova", amount: 3000, status: "out", driver: 4, fulfillment: "delivery", items: [{ qty: 2, name: "Coca-Cola" }] },
    { id: 12, customer: "Carla", address: "", zone: "", amount: 2500, status: "confirmed", method: "Pix", fulfillment: "pickup", items: [{ qty: 1, name: "Pizza" }] },
    { id: 15, customer: "Eva", address: "", zone: "", amount: 2500, status: "delivered", method: "Pix", fulfillment: "pickup", items: [{ qty: 1, name: "Pizza" }] },
    { id: 16, customer: "Fábio", address: "", zone: "", amount: 2500, status: "delivered", method: "Cartão", fulfillment: "dine_in", items: [{ qty: 1, name: "Pizza" }] },
    { id: 13, customer: "Davi", address: "", zone: "", amount: 1800, status: "failed", method: "Pix", reason: "Cliente ausente", fulfillment: "dine_in", items: [{ qty: 1, name: "Porção" }] },
    { id: 14, customer: "Eva", address: "Rua C", zone: "Centro", amount: 2000, status: "cancelled", fulfillment: "delivery", items: [] },
    { id: 17, customer: "Gabi", amount: 2500, status: "confirmed", fulfillment: "dine_in", source: "whatsapp", items: [{ qty: 1, name: "Pizza" }] },
    { id: 18, customer: "Hugo", address: "Rua D", zone: "Centro", amount: 3000, status: "confirmed", fulfillment: "delivery", source: "whatsapp", items: [{ qty: 1, name: "Pizza" }] },
  ],
  zones: [{ name: "Centro", fee: 500 }, { name: "Vila Nova", fee: 800 }],
  users: [{ id: 4, name: "Entregador", role: "driver", active: true }],
};

const compact = (html) => html.replace(/\\s+/g, " ");

test("delivery mostra indicadores, estados e modalidades do pedido", () => {
  const html = compact(render(state, { role: "admin" }));
  assert.match(html, /Confirmados/);
  assert.match(html, /Em entrega/);
  assert.match(html, /Entregues/);
  assert.match(html, /Consumo no local/);
  assert.match(html, /Retirada no balcão/);
  assert.match(html, /Pago no local|Retirado/);
});

test("delivery aplica filtro e busca sem misturar estados", () => {
  const html = compact(render(state, { role: "admin" }, {}, { filter: "failed", search: "Davi" }));
  assert.match(html, /Davi/);
  assert.doesNotMatch(html, /Ana/);
  const empty = compact(render(state, { role: "admin" }, {}, { filter: "out", search: "não existe" }));
  assert.match(empty, /Nenhum pedido encontrado/);
});

test("entregador vê somente suas entregas e recebe ações de conclusão", () => {
  const html = compact(render(state, { id: 4, role: "driver" }));
  assert.match(html, /Bruno/);
  assert.doesNotMatch(html, /Ana/);
  assert.match(html, /data-action="delivered" data-id="11"/);
  assert.match(html, /data-action="failed" data-id="11"/);
  assert.doesNotMatch(html, /Taxas por bairro/);
});

test("admin e caixa recebem ações adequadas ao tipo e estado do pedido", () => {
  const html = compact(render(state, { role: "admin" }, {}, { cloudMode: true }));
  assert.match(html, /data-action="dispatch" data-id="10"/);
  assert.match(html, /data-action="pickupPay" data-id="12"/);
  assert.match(html, /data-action="cancelDelivery" data-id="12"/);
  assert.match(html, /data-action="zoneEdit"/);
  assert.match(html, /data-action="zone"/);
});

test("delivery escapa conteúdo dinâmico e preserva identificadores de ação", () => {
  const unsafe = {
    deliveries: [{ id: 99, customer: '<img src=x onerror="alert(1)">', address: "<script>", zone: "Centro", amount: 100, status: "confirmed", items: [{ qty: 1, name: "<svg>" }] }],
    zones: [],
  };
  const html = render(unsafe, { role: "admin" });
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;img src=x/);
  assert.match(html, /&lt;script&gt;/);
  assert.match(html, /data-action="dispatch" data-id="99"/);
});

test("pedido cancelado permanece consultável sem ações de despacho", () => {
  const html = compact(render(state, { role: "admin" }, {}, { filter: "cancelled" }));
  assert.match(html, /Eva/);
  assert.match(html, /Cancelado/);
  assert.doesNotMatch(html, /data-action="dispatch" data-id="14"/);
});

test("delivery mantém os IDs dos listeners legados para busca e filtro", () => {
  const html = render(state, { role: "admin" }, {}, { filter: "all", search: "Ana" });
  assert.match(html, /id="adminSearch"/);
  assert.match(html, /id="deliveryFilter"/);
  assert.match(html, /value="Ana"/);
});

test("caixa pode iniciar pedido, mas não administra taxas por bairro", () => {
  const html = render(state, { role: "cash" }, {}, { cloudMode: true });
  assert.match(html, /data-action="delivery"/);
  assert.doesNotMatch(html, /Taxas por bairro/);
});

test("entregador sem pedidos atribuídos recebe estado vazio sem dados de outros motoristas", () => {
  const html = render(state, { id: 999, role: "driver" });
  assert.match(html, /Nenhum pedido encontrado/);
  assert.doesNotMatch(html, /Ana|Bruno|Carla/);
});

test("busca ignora diferenças de acentuação e caixa", () => {
  const html = render(state, { role: "admin" }, {}, { search: "fabio" });
  assert.match(html, /Fábio/);
  assert.doesNotMatch(html, /Ana/);
});

test("cancelamento no cloud aparece somente para retirada e consumo local", () => {
  const html = compact(render(state, { role: "admin" }, {}, { cloudMode: true }));
  assert.doesNotMatch(html, /data-action="cancelDelivery" data-id="10"/);
  assert.match(html, /data-action="cancelDelivery" data-id="12"/);
  assert.match(html, /data-action="cancelDelivery" data-id="13"/);
  assert.doesNotMatch(html, /data-action="cancelDelivery" data-id="11"/);
  assert.doesNotMatch(html, /data-action="cancelDelivery" data-id="14"/);
  assert.doesNotMatch(html, /data-action="cancelDelivery" data-id="17"/);
  assert.doesNotMatch(html, /data-action="cancelDelivery" data-id="18"/);
});

test("retirada com status failed não oferece recebimento incompatível com o backend", () => {
  const failedPickup = {
    deliveries: [{ id: 91, customer: "Cliente", amount: 2000, status: "failed", fulfillment: "pickup", items: [] }],
    zones: [],
  };
  const html = render(failedPickup, { role: "admin" }, {}, { cloudMode: true });
  assert.doesNotMatch(html, /data-action="pickupPay" data-id="91"/);
  assert.match(html, /data-action="cancelDelivery" data-id="91"/);
});

test("gateway ativo mostra novo pedido, não pedido demo", () => {
  const html = render(state, { role: "admin" }, {}, { live: true, cloudMode: false });
  assert.match(html, /\+ Novo pedido/);
  assert.doesNotMatch(html, /Pedido demo/);
});

test("pedido confirmado distingue pagamento previsto de pagamento recebido", () => {
  const html = compact(render(state, { role: "admin" }));
  assert.match(html, /Pagamento previsto: Pix/);
  assert.match(html, /Motivo: Cliente ausente/);
  assert.doesNotMatch(html, /Pagamento recebido: Pix.*Davi/);
});
