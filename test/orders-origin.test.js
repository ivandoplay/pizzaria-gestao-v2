import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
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


test("somente retirada e consumo local podem ser vinculados a uma mesa", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const migration = readFileSync(resolve(here, "../supabase/migrations/202612300002_restrict_whatsapp_table_attachment_to_local_fulfillment.sql"), "utf8");
  assert.match(migration, /and fulfillment in \(''pickup'',''dine_in''\)/);
  assert.doesNotMatch(migration, /replacement text := 'and fulfillment in \(''delivery''/);
});


test("tickets de cozinha identificam explicitamente a modalidade do pedido", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const migration = readFileSync(resolve(here, "../supabase/migrations/202612300003_kitchen_ticket_fulfillment_label.sql"), "utf8");
  assert.match(migration, /CONSUMO NO LOCAL/);
  assert.match(migration, /RETIRADA · BALCÃO/);
  assert.match(migration, /ENTREGA · Endereço:/);
  assert.match(migration, /pf_action\(text,jsonb,uuid\)/);
  assert.match(migration, /jsonb_build_array\(\x27\x27ENTREGA\x27\x27\)\|\|lines_v/);
  assert.match(migration, /private\.pf_send_order/);
  assert.match(migration, /private\.pf_service_event\(text,jsonb\)/);
});


test("migration marca também os avisos de cancelamento do salão", () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const migration = readFileSync(resolve(here, "../supabase/migrations/202612300003_kitchen_ticket_fulfillment_label.sql"), "utf8");
  assert.match(migration, /private[.]pf_cancel_item/);
  assert.match(migration, /private[.]pf_cancel_salon_order/);
  assert.match(migration, /CONSUMO NO LOCAL/);
});
