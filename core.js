// ============================================================================
// core.js — Camada de orquestração (delega para src/domain/)
// Mantido para compatibilidade com server/gateway.js e app.js
// ============================================================================

import {
  defaultSizes,
  migrateCatalog,
  total,
  catalogItem,
  quote,
  isValidMoney,
  isPositiveMoney,
  cents,
  findProduct,
  findActiveProducts,
  findLowStockProducts,
  findOutOfStockProducts,
  getStockStatus,
  validateProductInput,
  validatePizzaPrices,
  validateStockMovement,
  applyStockDelta,
  validatePizzaSizeInput,
  isPizzaCategory,
  isAdicionalCategory,
  setPizzaSizesForValidation,
} from "./src/domain/catalog.js";

import {
  createTable,
  editTable,
  deleteTable,
  tableOccupied,
  filterTables,
  totalTableItems,
} from "./src/domain/tables.js";

import {
  createOrder,
  addItemToTable,
  sendBatch,
  sendOrder,
  cancelItem,
  cancelTableOrder,
  createBill,
  payOrder,
  validatePayments,
  getOpenOrder,
} from "./src/domain/orders.js";

import {
  openShift,
  cashMove,
  closeShift,
  shiftSummary as cashShiftSummary,
} from "./src/domain/cash.js";

import {
  createDelivery,
  dispatchDelivery,
  deliverDelivery,
  remitDelivery,
  failDelivery,
} from "./src/domain/delivery.js";

import {
  createUser,
  editUser,
  toggleUser,
  ROLE_LABELS,
} from "./src/domain/users.js";

import { markPrintJobManual } from "./src/domain/print.js";

import {
  upsertZone,
  upsertPizzaSize,
  setAIPolicy,
  updateSettings,
  updateHours,
} from "./src/domain/settings.js";

import {
  createConversation,
  toggleConversationPause,
} from "./src/domain/conversations.js";

import { pushAudit, getAudit, AUDIT_LABELS } from "./src/domain/audit.js";

export {
  defaultSizes,
  migrateCatalog,
  total,
  catalogItem,
  quote,
  isValidMoney,
  isPositiveMoney,
  cents,
  findProduct,
  findActiveProducts,
  findLowStockProducts,
  findOutOfStockProducts,
  getStockStatus,
  validateProductInput,
  validatePizzaPrices,
  validateStockMovement,
  applyStockDelta,
  validatePizzaSizeInput,
  isPizzaCategory,
  isAdicionalCategory,
  setPizzaSizesForValidation,
  cashShiftSummary as shiftSummary,
  ROLE_LABELS,
  AUDIT_LABELS,
};

const isSafeIntegerAmount = (n) => Number.isSafeInteger(n) && n >= 0;

export function seed() {
  const products = [
    ["Calabresa", "Pizza", 4000, null, 2200],
    ["Margherita", "Pizza", 5000, null, 2500],
    ["Frango com catupiry", "Pizza", 5200, null, 2600],
    ["Portuguesa", "Pizza", 5600, null, 2800],
    ["Quatro queijos", "Pizza", 5800, null, 2900],
    ["Coca-Cola 350 ml", "Bebida", 800, 32, 350],
    ["Guaraná 350 ml", "Bebida", 700, 24, 300],
    ["Água mineral", "Bebida", 450, 15, 120],
    ["Batata frita", "Porção", 2400, null, 1000],
    ["Coca-Cola 2 L", "Bebida", 1400, 18, 700],
    ["Borda catupiry", "Adicional", 900, null, 300],
    ["Bacon extra", "Adicional", 600, null, 200],
  ].map(([name, category, price, stock, cost], i) => ({
    id: i + 1,
    name,
    category,
    price,
    stock,
    cost,
    min: 5,
    active: true,
  }));
  return migrateCatalog({
    version: 3,
    products,
    tables: Array.from({ length: 10 }, (_, i) => ({
      id: i + 1,
      name: "Mesa " + String(i + 1).padStart(2, "0"),
      items: [],
    })),
    users: [
      { id: 1, name: "Admin Demo", role: "admin", active: true },
      { id: 2, name: "Caixa Demo", role: "cash", active: true },
      { id: 3, name: "Garçom Demo", role: "waiter", active: true },
      { id: 4, name: "Entregador Demo", role: "driver", active: true },
    ],
    sales: [],
    stockLog: [],
    audit: [],
    jobs: [],
    shifts: [],
    shift: null,
    moves: [],
    deliveries: [],
    zones: [
      { name: "Centro", fee: 500 },
      { name: "Jardim América", fee: 800 },
      { name: "Vila Nova", fee: 1000 },
    ],
    conversations: [],
    settings: {
      hours: {},
      provider: "nvidia",
      fallback: "none",
      audio: "groq",
      ai_policy: { semantic: true, knowledge: true, recommendations: true, memory: false, handoff_after: 3, provider_attempts: 3 },
      model: "",
      instructions:
        "Atenda cordialmente, consulte o cardápio e confirme itens, endereço, taxa e pagamento.",
      enabled: false,
    },
    next: 100,
  });
}

export function change(state, actor, action, p = {}) {
  const s = migrateCatalog(JSON.parse(JSON.stringify(state)));
  let auditDetail = p;
  const now = new Date().toISOString();
  const id = () => s.next++;
  const require = (x, m) => {
    if (!x) throw Error(m);
  };
  const role = actor.role;
  const allow = (...roles) => require(roles.includes(role), "Acesso não permitido");
  const table = () => {
    const t = s.tables.find((t) => t.id === p.table);
    require(t, "Mesa inválida");
    return t;
  };
  const product = (i) => {
    const x = s.products.find((x) => x.id === i && x.active);
    require(x, "Produto indisponível");
    return x;
  };
  const stock = (i, n, why) => {
    const x = s.products.find((x) => x.id === i);
    if (x.stock === null) return;
    require(Number.isSafeInteger(n) && x.stock + n >= 0, "Estoque insuficiente: " + x.name);
    x.stock += n;
    s.stockLog.push({ id: id(), product: x.name, qty: n, balance: x.stock, why, at: now, actor: actor.name });
  };
  const job = (kind, title, lines) =>
    s.jobs.push({ id: id(), kind, title, lines, status: "pending", at: now });
  const payments = (list, amount) => {
    require(
      Array.isArray(list) &&
        list.length &&
        list.every(
          (x) =>
            ["Pix", "Dinheiro", "Cartão"].includes(x.method) && isSafeIntegerAmount(x.value) && x.value > 0
        ),
      "Pagamento inválido"
    );
    require(list.reduce((a, x) => a + x.value, 0) === amount, "Pagamentos devem somar o total");
    return list;
  };
  const finish = (items, amount, ps, channel, ref, driver) => {
    require(s.shift, "Abra o caixa antes de receber");
    s.sales.push({
      id: id(),
      shift: s.shift.id,
      items,
      amount,
      payments: payments(ps, amount).map((x) => ({ ...x, actor: actor.id })),
      channel,
      ref,
      driver,
      at: now,
    });
  };

  switch (action) {
    case "table":
      allow("admin", "cash", "waiter");
      createTable(s, actor, p.name);
      break;
    case "tableEdit":
      allow("admin", "cash", "waiter");
      editTable(s, actor, table().id, p.previousName, p.name);
      break;
    case "tableDelete":
      allow("admin", "cash", "waiter");
      deleteTable(s, actor, table().id, p.previousName);
      break;
    case "add":
      allow("admin", "cash", "waiter");
      addItemToTable(s, actor, p.table, p);
      break;
    case "sendBatch":
      sendBatch(s, actor, p.table, p.items);
      break;
    case "send":
      sendOrder(s, actor, p.table);
      break;
    case "cancel":
      allow("admin", "cash", "waiter");
      auditDetail = { ...p, ...cancelItem(s, actor, p.table, p.item, p.reason) };
      break;
    case "cancelSalonOrder":
      allow("admin", "cash", "waiter");
      auditDetail = { ...p, ...cancelTableOrder(s, actor, p.table, p.reason) };
      break;
    case "bill":
      allow("admin", "cash", "waiter");
      createBill(s, actor, p.table);
      break;
    case "pay":
      allow("admin", "cash", "waiter");
      payOrder(s, actor, p.table, p.payments, p.print);
      break;
    case "open":
      allow("admin", "cash");
      openShift(s, actor, p.initial);
      break;
    case "move":
      allow("admin", "cash");
      cashMove(s, actor, p.kind, p.value, p.reason);
      break;
    case "close":
      allow("admin", "cash");
      closeShift(s, actor, p.counted);
      break;
    case "pizzaSize":
      allow("admin");
      upsertPizzaSize(s, p);
      break;
    case "product":
      allow("admin");
      upsertProduct(s, p);
      break;
    case "stock":
      allow("admin");
      applyStockMovement(s, p);
      break;
    case "user":
      allow("admin");
      createUser(s, actor, p);
      break;
    case "userEdit":
      allow("admin");
      editUser(s, actor, p);
      break;
    case "toggleUser":
      allow("admin");
      toggleUser(s, actor, p.id);
      break;
    case "zone":
      allow("admin");
      upsertZone(s, p);
      break;
    case "delivery":
      allow("admin", "cash");
      return createDelivery(s, actor, p);
    case "dispatch":
      allow("admin", "cash");
      dispatchDelivery(s, actor, p.id, p.driver);
      break;
    case "delivered":
      allow("driver");
      deliverDelivery(s, actor, p.id, p.method, p.received);
      break;
    case "remit":
      allow("admin");
      remitDelivery(s, actor, p.id);
      break;
    case "failed":
      allow("driver");
      failDelivery(s, actor, p.id, p.reason);
      break;
    case "conversation":
      allow("admin");
      createConversation(s, p.customer, p.message);
      break;
    case "pause":
      allow("admin");
      toggleConversationPause(s, p.id);
      break;
    case "hours":
      allow("admin");
      updateHours(s, p);
      break;
    case "aiPolicy":
      allow("admin");
      setAIPolicy(s, p);
      break;
    case "settings":
      allow("admin");
      updateSettings(s, p);
      break;
    case "print":
      allow("admin", "cash");
      markPrintJobManual(s, actor, p.id);
      break;
    default:
      throw Error("Operação desconhecida");
  }

  pushAudit(s, actor.name, action, ["cancel", "cancelSalonOrder"].includes(action) ? auditDetail : undefined);
  return s;
}

function upsertProduct(state, p) {
  requireCategory(p.category);
  if (!p.name) throw Error("Produto inválido");
  if (!isSafeIntegerAmount(p.price) || p.price <= 0) throw Error("Produto inválido");
  if (!isSafeIntegerAmount(p.min)) throw Error("Produto inválido");
  const prices = p.category === "Pizza" ? (p.prices || undefined || {}) : {};
  validatePizzaPrices(prices, state.pizzaSizes);
  const old = state.products.find((x) => x.id === p.id);
  const fields = {
    name: p.name,
    category: p.category,
    price: p.price,
    prices,
    min: p.min,
    active: p.active !== false,
  };
  if (Object.hasOwn(p, "ingredients")) {
    if (
      p.ingredients !== null &&
      (!Array.isArray(p.ingredients) ||
        p.ingredients.length > 40 ||
        !p.ingredients.every((i) => typeof i === "string" && i.trim().length >= 1 && i.trim().length <= 120))
    ) {
      throw Error("Ingredientes inválidos");
    }
    fields.ingredients = p.ingredients?.length ? p.ingredients.map((i) => i.trim()) : null;
  }
  if (old) {
    if ((old.stock === null) !== (!p.control)) throw Error("Não altere o tipo de controle de produto existente");
    Object.assign(old, fields);
  } else {
    state.products.push({ id: state.next++, ...fields, stock: p.control ? 0 : null });
  }
}

function applyStockMovement(state, p) {
  const x = state.products.find((x) => x.id === p.product);
  if (!x || x.stock === null) throw Error("Movimentação inválida");
  if (!Number.isSafeInteger(p.qty) || p.qty === 0) throw Error("Movimentação inválida");
  if (!p.reason) throw Error("Movimentação inválida");
  if (p.expectedStock !== undefined && p.expectedStock !== x.stock) throw Error("Saldo alterado; atualize antes de ajustar");
  if (x.category === "Pizza" && p.price != null) throw Error("Altere preços de pizza por tamanho");
  applyStockDelta(x, p.qty, p.reason);
  if (p.price != null) {
    if (!isSafeIntegerAmount(p.price) || p.price <= 0) throw Error("Preço inválido");
    x.price = p.price;
  }
}

function requireCategory(category) {
  if (!["Pizza", "Bebida", "Porção", "Adicional"].includes(category)) throw Error("Produto inválido");
}


