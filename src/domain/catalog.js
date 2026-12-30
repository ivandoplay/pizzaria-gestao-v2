// ============================================================================
// src/domain/catalog.js
// Regras de negócio pura para catálogo de produtos, preços, estoque e tamanhos.
// Nenhuma dependência de UI, infraestrutura ou camada de aplicação.
// ============================================================================

export const PAYMENT_METHODS = ["Pix", "Dinheiro", "Cartão"];
export const PRODUCT_CATEGORIES = ["Pizza", "Bebida", "Porção", "Adicional"];
export const MAX_ITEMS_PER_CART = 30;
export const MAX_FLAVORS_PER_PIZZA = 8;
export const MAX_INGREDIENTS = 40;
export const MAX_INGREDIENT_LENGTH = 120;
export const MAX_NOTE_LENGTH = 200;
export const DEFAULT_MIN_STOCK = 5;

export function defaultSizes() {
  return [
    { code: "P", name: "Pequena", maxFlavors: 1, active: true },
    { code: "M", name: "Média", maxFlavors: 2, active: true },
    { code: "G", name: "Grande", maxFlavors: 3, active: true },
  ];
}

export function isValidMoney(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

export function isPositiveMoney(value) {
  return isValidMoney(value) && value > 0;
}

export function cents(value) {
  const a = String(value).trim().replace(",", ".");
  if (!/^\d+(?:\.\d{1,2})?$/.test(a)) {
    throw Error("Informe um valor monetário válido");
  }
  return Math.round(Number(a) * 100);
}

export function migrateCatalog(state) {
  if (!Array.isArray(state.pizzaSizes)) {
    state.pizzaSizes = defaultSizes();
  }
  for (const p of state.products) {
    if (!p.prices) {
      p.prices =
        p.category === "Pizza"
          ? { P: Math.round(p.price * 0.8), M: p.price, G: Math.round(p.price * 1.2) }
          : {};
    }
  }
  return state;
}

export function total(items) {
  return items.reduce((n, x) => n + x.price * x.qty, 0);
}

export function catalogItem(state, spec) {
  const product = (id) => state.products.find((x) => x.id === id && x.active);
  const x = product(spec.product);
  const qty = Number(spec.qty);
  const note = String(spec.note || "");

  if (!x || x.category === "Adicional" || !Number.isSafeInteger(qty) || qty < 1 || qty > 99 || note.length > MAX_NOTE_LENGTH) {
    throw Error("Item inválido");
  }

  const extras = spec.extras || [];
  if (!Array.isArray(extras) || extras.length > 1) {
    throw Error("Selecione somente uma borda");
  }

  let price = x.price;
  let name = x.name;
  let flavors = [];
  let size = null;

  if (x.category === "Pizza") {
    size = state.pizzaSizes.find((z) => z.code === (spec.size || "M") && z.active);
    if (!size) {
      throw Error("Tamanho indisponível");
    }
    flavors = spec.flavors || [x.id, ...(spec.second ? [spec.second] : [])];
    if (
      !Array.isArray(flavors) ||
      flavors.length < 1 ||
      flavors.length > size.maxFlavors ||
      flavors[0] !== x.id ||
      new Set(flavors).size !== flavors.length
    ) {
      throw Error("Quantidade ou combinação de sabores inválida");
    }
    const fs = flavors.map(product);
    if (
      fs.some(
        (f) =>
          !f ||
          f.category !== "Pizza" ||
          !Number.isSafeInteger(f.prices?.[size.code]) ||
          f.prices[size.code] <= 0
      )
    ) {
      throw Error("Sabor indisponível neste tamanho");
    }
    price = Math.round(fs.reduce((sum, f) => sum + f.prices[size.code], 0) / fs.length);
    name = fs.map((f) => f.name).join(" + ") + " · " + size.name;
    for (const e of extras) {
      const b = product(e);
      if (!b || b.category !== "Adicional") {
        throw Error("Borda indisponível");
      }
      price += b.price;
      name += " · " + b.name;
    }
  } else if (spec.flavors || spec.second || extras.length) {
    throw Error("Sabores e bordas somente para pizzas");
  }

  if (spec.expectedPrice !== undefined && spec.expectedPrice !== price) {
    throw Error("Preço atualizado; confira novamente o carrinho");
  }

  return {
    product: x.id,
    second: flavors[1] || null,
    flavors,
    extras: [...extras],
    size: size?.code || null,
    qty,
    note,
    price,
    name,
  };
}

export function quote(p, q, size, extras = []) {
  const st = migrateCatalog({
    products: [p, ...(q ? [q] : []), ...extras].map((x) => ({ ...x })),
    pizzaSizes: defaultSizes(),
  });
  return catalogItem(st, { product: p.id, second: q?.id, size, qty: 1, extras: extras.map((x) => x.id) }).price;
}

export function validateProductInput(p) {
  if (!p.name || !PRODUCT_CATEGORIES.includes(p.category) || !isPositiveMoney(p.price) || !isValidMoney(p.min)) {
    throw Error("Produto inválido");
  }
  if (p.category === "Pizza" && p.prices) {
    const prices = p.prices;
    const validSizes = statePizzaSizes || [];
    // Note: pizzaSizes validation needs state context; caller must provide
    if (
      Object.entries(prices).some(
        ([k, v]) =>
          !Number.isSafeInteger(v) || v <= 0 || v >= 100000000
      )
    ) {
      throw Error("Tabela de preços inválida");
    }
  }
}

// statePizzaSizes is set by the caller when validating pizza prices
let statePizzaSizes = [];
export function setPizzaSizesForValidation(sizes) {
  statePizzaSizes = sizes;
}

export function validatePizzaPrices(prices, availableSizes) {
  if (
    Object.entries(prices).some(
      ([k, v]) =>
        !availableSizes.some((z) => z.code === k) ||
        !Number.isSafeInteger(v) ||
        v <= 0 ||
        v >= 100000000
    )
  ) {
    throw Error("Tabela de preços inválida");
  }
}

export function validateStockMovement(product, qty, reason, expectedStock) {
  if (!product || product.stock === null) {
    throw Error("Produto não controlado por estoque");
  }
  if (!Number.isSafeInteger(qty) || qty === 0) {
    throw Error("Quantidade inválida");
  }
  if (!reason) {
    throw Error("Motivo obrigatório");
  }
  if (expectedStock !== undefined && expectedStock !== product.stock) {
    throw Error("Saldo alterado; atualize antes de ajustar");
  }
  if (product.category === "Pizza" && arguments.length > 4 && arguments[4] != null) {
    throw Error("Altere preços de pizza por tamanho");
  }
}

export function applyStockDelta(product, qty, reason) {
  if (product.stock === null) {
    return;
  }
  const newStock = product.stock + qty;
  if (newStock < 0) {
    throw Error("Estoque insuficiente: " + product.name);
  }
  product.stock = newStock;
  return newStock;
}

export function validatePizzaSizeInput(p) {
  const code = String(p.code || "").trim().toUpperCase();
  if (
    !/^[A-Z0-9_-]{1,16}$/.test(code) ||
    !String(p.name || "").trim() ||
    !Number.isInteger(p.maxFlavors) ||
    p.maxFlavors < 1 ||
    p.maxFlavors > MAX_FLAVORS_PER_PIZZA
  ) {
    throw Error("Tamanho inválido");
  }
  const bounded = (x, max, integer = true) =>
    x == null ||
    (typeof x === "number" &&
      Number.isFinite(x) &&
      x >= 1 &&
      x <= max &&
      (!integer || Number.isInteger(x)));
  const meta = { ...p, code, name: String(p.name).trim(), maxFlavors: p.maxFlavors, active: p.active !== false };
  const hasServesMin = meta.servesMin != null;
  const hasServesMax = meta.servesMax != null;
  const invalidServesRange =
    hasServesMin !== hasServesMax ||
    (hasServesMin && hasServesMax && meta.servesMin > meta.servesMax);
  if (
    !bounded(meta.slices, 64) ||
    !bounded(meta.diameterCm, 200, false) ||
    !bounded(meta.servesMin, 100) ||
    !bounded(meta.servesMax, 100) ||
    invalidServesRange
  ) {
    throw Error("Características do tamanho inválidas");
  }
  return meta;
}

export function isPizzaCategory(category) {
  return category === "Pizza";
}

export function isAdicionalCategory(category) {
  return category === "Adicional";
}

export function findProduct(state, id, allowInactive = false) {
  return state.products.find((x) => x.id === id && (allowInactive || x.active));
}

export function findActiveProducts(state, category = null) {
  return state.products.filter((p) => p.active && (!category || p.category === category));
}

export function findLowStockProducts(state) {
  return state.products.filter((p) => p.active && p.stock !== null && p.stock <= p.min);
}

export function findOutOfStockProducts(state) {
  return state.products.filter((p) => p.active && p.stock === 0);
}

export function getStockStatus(state) {
  const controlled = state.products.filter((p) => p.stock !== null);
  return {
    controlled: controlled.length,
    low: controlled.filter((p) => p.active && p.stock <= p.min).length,
    out: controlled.filter((p) => p.active && p.stock === 0).length,
  };
}
