// ============================================================================
// src/domain/users.js
// Regras de negócio para usuários, papéis e permissões.
// Extraído de core.js (casos: user, userEdit, toggleUser)
// ============================================================================

export const VALID_ROLES = ["admin", "cash", "waiter", "driver"];

export function validateLogin(login) {
  const l = String(login || "").trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(l)) throw Error("Usuário inválido ou já cadastrado");
  if (l.endsWith(".") || l.includes("..")) throw Error("Usuário inválido ou já cadastrado");
  return l;
}

export function validateUserInput(p) {
  if (typeof p.name !== "string" || !p.name.trim() || p.name.trim().length > 120) throw Error("Usuário inválido ou já cadastrado");
  if (!VALID_ROLES.includes(p.role)) throw Error("Usuário inválido ou já cadastrado");
  return p;
}

export function createUser(state, actor, p) {
  const login = validateLogin(p.username);
  const normalized = { ...p, name: String(p.name ?? "").trim() };
  validateUserInput(normalized);
  if (state.users.some((u) => u.login === login)) throw Error("Usuário inválido ou já cadastrado");
  const id = state.next++;
  state.users.push({ id, name: normalized.name, login, role: normalized.role, active: true });
  return id;
}

export function getPendingDeliveriesForDriver(state, userId) {
  return state.deliveries.filter((delivery) =>
    String(delivery.driver) === String(userId) &&
    ["out", "failed"].includes(delivery.status)
  );
}

export function editUser(state, actor, p) {
  const u = state.users.find((x) => x.id === p.id);
  const name = String(p.name || "").trim();
  if (!u || u.id === actor.id || u.role === "admin") throw Error("Acesso protegido ou alterado");
  if (u.name !== p.previousName || u.role !== p.previousRole) throw Error("Acesso protegido ou alterado");
  if (!name || name.length > 120) throw Error("Dados inválidos");
  if (!["cash", "waiter", "driver", "print_agent"].includes(p.role)) throw Error("Dados inválidos");
  if (
    u.role !== p.role &&
    (u.role === "print_agent" || p.role === "print_agent" || (u.role === "driver" && getPendingDeliveriesForDriver(state, u.id).length > 0))
  ) {
    throw Error("Perfil protegido ou com entrega em andamento");
  }
  u.name = name;
  u.role = p.role;
}

export function toggleUser(state, actor, userId) {
  const u = state.users.find((x) => x.id === userId);
  if (!u || u.id === actor.id || u.role === "admin") throw Error("Usuário protegido");
  if (u.active && u.role === "driver") {
    const pending = getPendingDeliveriesForDriver(state, u.id);
    if (pending.length) {
      throw Error(`Não é possível desativar ${u.name}: há ${pending.length} entrega(s) pendente(s) (${pending.map((delivery) => "#" + delivery.id).join(", ")}). Conclua ou regularize as entregas antes de desativar este acesso.`);
    }
  }
  u.active = !u.active;
}

export function getUsers(state) {
  return state.users;
}

export const ROLE_LABELS = {
  admin: "Administrador",
  cash: "Caixa",
  waiter: "Garçom",
  driver: "Entregador",
  print_agent: "Agente de impressão",
};
