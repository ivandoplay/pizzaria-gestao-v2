// ============================================================================
// src/domain/tables.js
// Regras de negócio para mesas e comandas.
// Extraído de core.js (casos: table, tableEdit, tableDelete)
// ============================================================================

export function validateTableName(state, name, excludeId = null) {
  const trimmed = String(name || "").trim();
  if (trimmed.length < 1 || trimmed.length > 60) {
    throw Error("Nome de mesa inválido ou duplicado");
  }
  if (state.tables.some((t) => t.id !== excludeId && t.name.trim().toLowerCase() === trimmed.toLowerCase())) {
    throw Error("Nome de mesa inválido ou duplicado");
  }
  return trimmed;
}

export function findTable(state, tableId) {
  const t = state.tables.find((t) => t.id === tableId);
  if (!t) throw Error("Mesa inválida");
  return t;
}

export function createTable(state, actor, name) {
  const normalizedName = validateTableName(state, name);
  const id = state.next++;
  state.tables.push({ id, name: normalizedName, items: [] });
  return id;
}

export function editTable(state, actor, tableId, previousName, name) {
  const t = findTable(state, tableId);
  const normalizedName = validateTableName(state, name, tableId);
  if (t.name !== previousName) throw Error("Mesa alterada; atualize a tela");
  t.name = normalizedName;
}

export function deleteTable(state, actor, tableId, previousName) {
  const t = findTable(state, tableId);
  if (t.name !== previousName) throw Error("Mesa alterada; atualize a tela");
  if (t.items.length || t.orderId) {
    throw Error("Não é possível excluir uma mesa com comanda aberta");
  }
  state.tables = state.tables.filter((x) => x.id !== tableId);
}

export function tableOccupied(t) {
  return !!(t.orderId != null || t.items.length);
}

export function filterTables(state, filter = "all") {
  if (filter === "all") return state.tables;
  if (filter === "occupied") return state.tables.filter(tableOccupied);
  if (filter === "free") return state.tables.filter((t) => !tableOccupied(t));
  return state.tables;
}

export function totalTableItems(items) {
  return items.reduce((n, x) => n + x.qty * x.price, 0);
}
