// ============================================================================
// src/application/cart.js
// Lógica unificada do carrinho conversacional (WhatsApp/IA).
// Unifica supabase/functions/_shared/cart.js e supabase/functions/_shared/agent.js
// ============================================================================

import { catalogItem, total } from "../domain/catalog.js";

export function emptyCart() {
  return {
    items: [],
    customer: "",
    address: "",
    zone: "",
    method: "",
    changeFor: null,
    pixTiming: "",
    phase: "collect",
    quote: null,
    mode: "",
    offered: false,
    awaiting: "",
    lastQuestion: "",
    pendingPizza: false,
    selectedSize: "",
    pendingDrink: false,
  };
}

export function identifyLines(cart) {
  const c = { ...cart };
  let next = Number.isSafeInteger(c.nextLine) && c.nextLine > 0 ? c.nextLine : 1;
  const used = new Set();
  for (const x of c.items) {
    if (typeof x.lineId === "string" && /^i[1-9]\d{0,8}$/.test(x.lineId) && !used.has(x.lineId)) {
      used.add(x.lineId);
      next = Math.max(next, Number(x.lineId.slice(1)) + 1);
    } else delete x.lineId;
  }
  for (const x of c.items) {
    if (!x.lineId) {
      while (used.has("i" + next)) next++;
      x.lineId = "i" + next++;
      used.add(x.lineId);
    }
  }
  c.nextLine = next;
  return c;
}

export function isConfirmation(text, code) {
  return typeof code === "string" && text.trim().toUpperCase() === "CONFIRMAR " + code;
}

export function reviewYes(text) {
  const n = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[!?.,;:]+/g, " ").replace(/\s+/g, " ").trim();
  if (!n) return false;
  const yesWords = ["sim", "pode sim", "sim pode", "confirmo", "confirmar", "confirmado", "pode confirmar", "quero confirmar", "isso mesmo", "correto", "tudo certo", "ta certo", "esta certo", "fechado", "pode fechar", "combinado"];
  if (yesWords.includes(n)) return true;
  if (n.split(" ").length !== 1) return false;
  return ["confirmar", "confirmo", "confirmado"].some((word) => levenshtein(n, word) <= 1);
}

function levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (m === 0) return n; if (n === 0) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + c);
    }
  return dp[m][n];
}

export function quote(state, cart) {
  const lines = cart.items.map((x) => catalogItem(state, x));
  const stock = new Map();
  for (const x of lines) for (const id of [...(x.flavors.length ? x.flavors : [x.product]), ...x.extras]) stock.set(id, (stock.get(id) || 0) + x.qty);
  for (const [id, n] of stock) {
    const p = state.products.find((x) => x.id === id);
    if (p?.stock !== null && p.stock < n) throw Error("Estoque insuficiente: " + p.name);
  }
  const subtotal = lines.reduce((n, x) => n + x.qty * x.price, 0);
  return { lines: lines.map((x) => ({ name: x.name, qty: x.qty, price: x.price, note: x.note })), subtotal, total: subtotal };
}

export function renderQuote(quote, cart) {
  const lines = quote.lines.map((x) => x.qty + "× " + x.name + " — " + (x.qty * x.price).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
  return [
    "*Resumo do pedido*",
    "",
    ...lines,
    "",
    "Subtotal: " + quote.subtotal.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }),
    "*Total: " + quote.total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) + "*",
    "",
    "Cliente: " + cart.customer,
    "Pagamento: " + cart.method,
    "",
    "Posso confirmar esse pedido?",
  ].join("\n");
}

export function missingFields(state, cart) {
  if (cart.pendingPizza) return "Qual sabor você deseja colocar no lugar do sabor incorreto?";
  const pizzaWithoutSize = cart.items.find((x) => state.products.find((p) => p.id === x.product)?.category === "Pizza" && !x.size);
  if (pizzaWithoutSize) return "Qual tamanho da pizza você prefere?";
  if (!cart.items.length) return "O que você gostaria de pedir?";
  if (!cart.mode) return "Como você prefere receber seu pedido: entrega, retirada ou consumo no local?";
  if (!cart.customer) return "Qual é o seu nome?";
  if (cart.mode !== "pickup" && cart.mode !== "dine_in") {
    if (!cart.address) return "Me informe a rua e o número da entrega.";
    if (!state.zones.some((z) => z.name.toLowerCase() === cart.zone.toLowerCase())) return "Qual é o bairro da entrega?";
  }
  if (!cart.method && cart.mode === "delivery") return "Como prefere pagar: Pix, dinheiro ou cartão?";
  return null;
}

export function plannerCart(cart) {
  const c = cart || {};
  return {
    items: (c.items || []).map((i) => ({
      lineId: i.lineId,
      product: i.product,
      qty: i.qty,
      size: i.size,
      flavors: i.flavors,
      extras: i.extras,
      note: i.note,
    })),
    phase: c.phase,
    awaiting: c.awaiting,
    mode: c.mode,
    method: c.method,
    zone: c.zone,
    hasCustomer: !!c.customer,
    hasAddress: !!c.address,
    hasChange: c.changeFor != null,
    pendingPizza: !!c.pendingPizza,
    pendingDrink: !!c.pendingDrink,
    selectedSize: c.selectedSize,
    offered: !!c.offered,
  };
}
