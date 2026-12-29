// ============================================================================
// src/domain/audit.js
// Regras de negócio para log de auditoria.
// Extraído de core.js (linha final: s.audit.push(...))
// ============================================================================

export function pushAudit(state, actorName, action, detail) {
  const id = state.next++;
  state.audit.push({ id, action, actor: actorName, at: new Date().toISOString(), detail: ["cancel","cancelSalonOrder"].includes(action) ? detail : undefined });
  return id;
}

export function getAudit(state, limit = 50) {
  return state.audit.slice().sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, limit);
}

export const AUDIT_LABELS = {
  table: "Mesa criada",
  tableEdit: "Mesa editada",
  tableDelete: "Mesa removida",
  sendBatch: "Pedido enviado",
  pay: "Conta recebida",
  product: "Produto atualizado",
  stock: "Estoque movimentado",
  cancel: "Item cancelado",
  cancelSalonOrder: "Comanda cancelada",
  open: "Turno aberto",
  close: "Turno fechado",
  user_create: "Acesso criado",
  userEdit: "Acesso editado",
  toggleUser: "Acesso atualizado",
  config_update: "Credenciais atualizadas",
  ai_toggle: "Atendimento automático atualizado",
  aiPolicy: "Política da IA atualizada",
  aiMode: "Ambiente de atendimento alterado",
  aiEdit: "Alteração revisada com IA",
  settings: "Atendente configurada",
  menu_media: "Imagem do cardápio atualizada",
  delivery: "Pedido delivery",
  dispatch: "Entrega despachada",
  delivered: "Entrega confirmada",
  hours: "Horários atualizados",
  zone: "Taxa cadastrada",
  zoneEdit: "Taxa atualizada",
  reprint: "Reimpressão solicitada",
  print: "Impressão confirmada",
  remit: "Repasse confirmado",
  pizzaSize: "Tamanho atualizado",
  bill: "Pré-conta emitida",
  move: "Movimentação de caixa",
};
