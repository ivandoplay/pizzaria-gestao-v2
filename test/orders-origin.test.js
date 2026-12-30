import test from "node:test";
import assert from "node:assert/strict";
import { addItemToTable, cancelItem, cancelTableOrder } from "../src/domain/orders.js";

const fixture = () => ({
  tables: [{
    id: 1,
    name: "Mesa 01",
    orderId: 90,
    items: [
      { id: 901, name: "Pizza WhatsApp", qty: 1, price: 5000, source: "whatsapp", sent: true },
      { id: 902, name: "Refrigerante do salão", product: 6, qty: 1, price: 800, source: "salon", sent: true },
    ],
  }],
  orders: [{ id: 90, status: "open" }],
  products: [{ id: 6, name: "Refrigerante", category: "Bebida", price: 800, active: true, stock: 10 }],
  jobs: [],
  next: 100,
});

test("bloqueia cancelamento individual de item originado no WhatsApp", () => {
  const state = fixture();
  assert.throws(
    () => cancelItem(state, { id: 2, name: "Garçom" }, 1, 901, "teste"),
    /pedidos confirmados pelo WhatsApp não podem ser cancelados/
  );
  assert.equal(state.tables[0].items.length, 2);
});

test("bloqueia cancelamento integral enquanto houver item WhatsApp ativo", () => {
  const state = fixture();
  assert.throws(
    () => cancelTableOrder(state, { id: 2, name: "Garçom" }, 1, "teste"),
    /comanda contém itens de pedido confirmado pelo WhatsApp/
  );
  assert.equal(state.orders[0].status, "open");
  assert.equal(state.tables[0].items.length, 2);
});

test("permite cancelar item adicionado pelo salão sem afetar item WhatsApp", () => {
  const state = fixture();
  const cancelled = cancelItem(state, { id: 2, name: "Garçom" }, 1, 902, "cliente desistiu");
  assert.equal(cancelled.id, 902);
  assert.deepEqual(state.tables[0].items.map((item) => item.id), [901]);
});

test("itens criados pelo garçom recebem origem salão", () => {
  const state = fixture();
  addItemToTable(state, { id: 2, name: "Garçom" }, 1, { product: 6, qty: 1 });
  assert.equal(state.tables[0].items.at(-1).source, "salon");
});
