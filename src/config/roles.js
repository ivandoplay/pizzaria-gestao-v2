// ============================================================================
// src/config/roles.js
// Papéis e permissões do sistema
// ============================================================================

export const ROLES = {
  admin: "Administrador",
  cash: "Caixa",
  waiter: "Garçom",
  driver: "Entregador",
  print_agent: "Agente de impressão",
};

export const ROLE_PERMISSIONS = {
  admin: ["table", "tableEdit", "tableDelete", "add", "sendBatch", "send", "cancel", "bill", "pay", "open", "move", "close", "pizzaSize", "product", "stock", "user", "userEdit", "toggleUser", "zone", "delivery", "dispatch", "remit", "conversation", "pause", "hours", "aiPolicy", "settings", "print"],
  cash: ["table", "tableEdit", "tableDelete", "add", "sendBatch", "send", "cancel", "bill", "pay", "open", "move", "close", "product", "stock", "zone", "delivery", "dispatch", "print"],
  waiter: ["table", "tableEdit", "tableDelete", "add", "sendBatch", "send", "cancel", "bill", "pay"],
  driver: ["delivery", "dispatch", "delivered", "failed"],
  print_agent: [],
};

export function hasPermission(role, action) {
  return ROLE_PERMISSIONS[role]?.includes(action) ?? false;
}

export function getRoleLabel(role) {
  return ROLES[role] ?? role;
}
