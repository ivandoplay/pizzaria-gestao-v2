// ============================================================================
// src/config/payment.js
// Formas de pagamento e regras
// ============================================================================

export const PAYMENT_METHODS = ["Pix", "Dinheiro", "Cartão"];

export const PAYMENT_RULES = {
  Pix: "Na entrega ou no estabelecimento",
  Dinheiro: "Na entrega ou no estabelecimento",
  Cartão: "Na entrega ou no estabelecimento",
};

export function validatePaymentMethod(method) {
  if (!PAYMENT_METHODS.includes(method)) throw Error("Forma de pagamento inválida: " + method);
  return method;
}

export function isAdvancePaymentAllowed(method) {
  return false; // Nunca permite pagamento antecipado
}
