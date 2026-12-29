// ============================================================================
// src/domain/conversations.js
// Regras de negócio para conversas do WhatsApp.
// Extraído de core.js (casos: conversation, pause)
// ============================================================================

export function createConversation(state, customer, message) {
  if (!customer || !message) throw Error("Informe cliente e mensagem");
  const id = state.next++;
  state.conversations.push({ id, customer, message, paused: false, at: new Date().toISOString() });
  return id;
}

export function toggleConversationPause(state, conversationId) {
  const c = state.conversations.find((x) => x.id === conversationId);
  if (!c) throw Error("Conversa inválida");
  c.paused = !c.paused;
  return c.paused;
}

export function findConversation(state, conversationId) {
  const c = state.conversations.find((x) => x.id === conversationId);
  if (!c) throw Error("Conversa inválida");
  return c;
}

export function getConversations(state) {
  return state.conversations;
}
