// ============================================================================
// tests/unit/catalog.test.js
// Testes unitários para o domínio de catálogo
// ============================================================================

import test from "node:test";
import assert from "node:assert/strict";
import {seed,change} from "../../core.js";
import {
  defaultSizes,
  migrateCatalog,
  catalogItem,
  quote,
  validateProductInput,
  validateStockMovement,
  applyStockDelta,
  findActiveProducts,
  findLowStockProducts,
  findOutOfStockProducts,
  validatePizzaSizeInput,
} from "../../src/domain/catalog.js";

test("core creates a stock-controlled catalog product with a generated id",()=>{
  const state=seed(),admin=state.users.find(user=>user.role==="admin");
  const next=change(state,admin,"product",{name:"Suco teste",category:"Bebida",price:950,prices:{},ingredients:[],min:5,control:true,active:true});
  const created=next.products.find(product=>product.name==="Suco teste");
  assert.ok(created);
  assert.equal(created.id,state.next);
  assert.equal(created.price,950);
  assert.equal(created.stock,0);
});

test("core stock movement accepts integer-cent price updates",()=>{
  const state=seed(),admin=state.users.find(user=>user.role==="admin");
  const product=state.products.find(item=>item.category==="Bebida"&&item.stock!==null);
  const next=change(state,admin,"stock",{product:product.id,qty:1,reason:"Teste unitário",price:1000,expectedStock:product.stock});
  const updated=next.products.find(item=>item.id===product.id);
  assert.equal(updated.stock,product.stock+1);
  assert.equal(updated.price,1000);
});

test("validatePizzaSizeInput normalizes code and trims the size name", () => {
  const size = validatePizzaSizeInput({ code: " m ", name: "  Média família  ", maxFlavors: 3, active: true });
  assert.equal(size.code, "M");
  assert.equal(size.name, "Média família");
});

test("validatePizzaSizeInput accepts both optional serving limits as blank", () => {
  const size = validatePizzaSizeInput({ code: "P", name: "Pequena", maxFlavors: 1 });
  assert.equal(size.servesMin, undefined);
  assert.equal(size.servesMax, undefined);
});

test("validatePizzaSizeInput requires a complete and ordered serving range", () => {
  assert.throws(() => validatePizzaSizeInput({ code: "P", name: "Pequena", maxFlavors: 1, servesMin: 2 }));
  assert.throws(() => validatePizzaSizeInput({ code: "P", name: "Pequena", maxFlavors: 1, servesMin: 5, servesMax: 2 }));
});

test("defaultSizes returns 3 sizes", () => {
  const sizes = defaultSizes();
  assert.equal(sizes.length, 3);
  assert.equal(sizes[0].code, "P");
  assert.equal(sizes[1].code, "M");
  assert.equal(sizes[2].code, "G");
});

test("migrateCatalog adds prices to products without prices", () => {
  const state = {
    pizzaSizes: defaultSizes(),
    products: [{ id: 1, name: "Teste", category: "Pizza", price: 1000, stock: 10, min: 5, active: true }],
  };
  const migrated = migrateCatalog(state);
  assert.equal(migrated.products[0].prices.P, 800);
  assert.equal(migrated.products[0].prices.M, 1000);
  assert.equal(migrated.products[0].prices.G, 1200);
});

test("catalogItem validates pizza item", () => {
  const state = migrateCatalog({
    products: [
      { id: 1, name: "Calabresa", category: "Pizza", price: 4000, stock: 10, min: 5, active: true, prices: { P: 3200, M: 4000, G: 4800 } },
    ],
    pizzaSizes: defaultSizes(),
  });
  const item = catalogItem(state, { product: 1, qty: 1, size: "M", flavors: [1], extras: [], note: "" });
  assert.equal(item.price, 4000);
  assert.equal(item.name, "Calabresa · Média");
});

test("catalogItem rejects invalid quantity", () => {
  const state = migrateCatalog({
    products: [{ id: 1, name: "Calabresa", category: "Pizza", price: 4000, stock: 10, min: 5, active: true, prices: { M: 4000 } }],
    pizzaSizes: defaultSizes(),
  });
  assert.throws(() => catalogItem(state, { product: 1, qty: 0, size: "M", flavors: [1], extras: [], note: "" }));
  assert.throws(() => catalogItem(state, { product: 1, qty: 100, size: "M", flavors: [1], extras: [], note: "" }));
});

test("validateStockDelta rejects negative balance", () => {
  const product = { id: 1, name: "Teste", category: "Bebida", price: 1000, stock: 5, min: 5, active: true };
  assert.throws(() => applyStockDelta(product, -10, "Saída"));
});

test("findActiveProducts returns only active", () => {
  const state = {
    products: [
      { id: 1, name: "Ativo", category: "Pizza", price: 1000, stock: 10, min: 5, active: true },
      { id: 2, name: "Inativo", category: "Pizza", price: 1000, stock: 10, min: 5, active: false },
    ],
  };
  const active = findActiveProducts(state);
  assert.equal(active.length, 1);
  assert.equal(active[0].name, "Ativo");
});

test("findLowStockProducts identifies low stock", () => {
  const state = {
    products: [
      { id: 1, name: "Baixo", category: "Bebida", price: 1000, stock: 2, min: 5, active: true },
      { id: 2, name: "OK", category: "Bebida", price: 1000, stock: 10, min: 5, active: true },
    ],
  };
  const low = findLowStockProducts(state);
  assert.equal(low.length, 1);
  assert.equal(low[0].name, "Baixo");
});

test("stock movement rejects stale balance and zero quantity", () => {
  const state = seed();
  const admin = state.users.find((user) => user.role === "admin");
  const product = state.products.find((item) => item.stock !== null);
  assert.throws(
    () => change(state, admin, "stock", {
      product: product.id,
      qty: 1,
      reason: "Teste",
      expectedStock: product.stock + 1,
    }),
    /Saldo alterado/
  );
  assert.throws(
    () => change(state, admin, "stock", {
      product: product.id,
      qty: 0,
      reason: "Teste",
      expectedStock: product.stock,
    }),
    /Movimentação inválida/
  );
});

test("stock movement cannot change a pizza price outside size pricing", () => {
  const state = seed();
  const admin = state.users.find((user) => user.role === "admin");
  const pizza = state.products.find((item) => item.category === "Pizza" && item.stock !== null);
  assert.throws(
    () => change(state, admin, "stock", {
      product: pizza.id,
      qty: 1,
      reason: "Teste",
      price: pizza.price + 100,
      expectedStock: pizza.stock,
    }),
    /preços de pizza por tamanho/
  );
});

test("products without stock control reject stock movements", () => {
  const state = seed();
  const admin = state.users.find((user) => user.role === "admin");
  const product = state.products.find((item) => item.stock === null);
  assert.throws(
    () => change(state, admin, "stock", {
      product: product.id,
      qty: 1,
      reason: "Teste",
    }),
    /Movimentação inválida/
  );
});
