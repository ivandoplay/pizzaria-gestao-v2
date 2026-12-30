// ============================================================================
// src/domain/cash.js
// Regras de negócio para caixa, turnos, sangrias, reforços.
// Extraído de core.js (casos: open, move, close) + shiftSummary()
// ============================================================================

import { total } from "./catalog.js";

export function validateShiftOpen(state, initial) {
  if (state.shift) throw Error("Turno aberto ou saldo inválido");
  if (!Number.isSafeInteger(initial) || initial < 0) throw Error("Turno aberto ou saldo inválido");
}

export function openShift(state, actor, initial) {
  validateShiftOpen(state, initial);
  const id = state.next++;
  state.shift = { id, initial, at: new Date().toISOString(), actor: actor.name };
  return id;
}

export function validateCashMove(state, kind, value, reason) {
  if (!state.shift) throw Error("Caixa fechado");
  if (!Number.isSafeInteger(value) || value <= 0) throw Error("Informe valor e motivo");
  if (!["Sangria", "Reforço"].includes(kind)) throw Error("Informe valor e motivo");
  if (!String(reason ?? "").trim()) throw Error("Informe valor e motivo");
}

export function cashMove(state, actor, kind, value, reason) {
  validateCashMove(state, kind, value, reason);
  const id = state.next++;
  state.moves.push({ ...( { kind, value, reason } ), id, shift: state.shift.id, at: new Date().toISOString(), actor: actor.name });
  return id;
}

export function validateCloseShift(state, counted) {
  if (!state.shift) throw Error("Caixa fechado ou valor inválido");
  if (!Number.isSafeInteger(counted) || counted < 0) throw Error("Caixa fechado ou valor inválido");
  if (state.deliveries.some((d) => d.status === "out")) throw Error("Entregas em andamento");
  if (
    state.sales.some(
      (x) =>
        x.shift === state.shift.id &&
        x.driver &&
        x.payments.some((p) => p.method === "Dinheiro") &&
        !x.remittedAt
    )
  ) {
    throw Error("Há dinheiro de entregadores sem repasse confirmado");
  }
}

export function closeShift(state, actor, counted) {
  validateCloseShift(state, counted);
  const summary = shiftSummary(state);
  const sh = { ...state.shift, ...summary, counted, difference: counted - summary.expected, closed: new Date().toISOString() };
  state.shifts.push(sh);
  state.shift = null;
  return sh.id;
}

export function shiftSummary(s) {
  const shiftId = s.shift?.id;
  const ps = s.sales.filter((x) => x.shift === shiftId).flatMap((x) => x.payments);
  const by = Object.fromEntries(["Pix", "Dinheiro", "Cartão"].map((m) => [m, ps.filter((p) => p.method === m).reduce((n, p) => n + p.value, 0)]));
  const moves = s.moves.filter((x) => x.shift === shiftId);
  const reinforce = moves.filter((x) => x.kind === "Reforço").reduce((n, x) => n + x.value, 0);
  const withdraw = moves.filter((x) => x.kind === "Sangria").reduce((n, x) => n + x.value, 0);
  const driverCashDue = s.sales
    .filter((x) => x.shift === shiftId && x.driver && !x.remittedAt)
    .flatMap((x) => x.payments)
    .filter((x) => x.method === "Dinheiro")
    .reduce((n, x) => n + x.value, 0);
  return {
    by,
    reinforce,
    withdraw,
    expected: (s.shift?.initial || 0) + by.Dinheiro + reinforce - withdraw - driverCashDue,
  };
}
