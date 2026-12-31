/**
 * Bounded autonomy policy for the Pizza Flow conversational agent.
 * The configured primary/secondary providers are attempted sequentially; these limits bound one customer turn.
 */
export const AI_AUTONOMY_LIMITS = Object.freeze({
  maxModelRounds: 8,
  maxToolActions: 24
});

// Keep ordinary turns fast; spend full reasoning on confirmation, ambiguity-heavy
// edits, long compound messages, or when a tool result requires recovery.
export function selectReasoningEffort({cart=null,text="",toolResults=[]}={}) {
  const message=String(text||"");
  // A large existing cart does not make a short slot answer complex.
  // Payment, name and address answers should stay on the fast reasoning path.
  const complex=cart?.phase==="review" || cart?.pendingPizza===true || cart?.pendingDrink===true || message.length>180 || /\b(meio a meio|metade|trocar|substituir|alterar|corrigir|duas pizzas|duas bebidas|pedido completo)\b/i.test(message) || toolResults.some(result=>result?.ok===false);
  return complex?"high":"low";
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])]));
  }
  return value;
}

export function actionFingerprint(action) {
  return JSON.stringify(stable({
    name: typeof action?.name === "string" ? action.name : "",
    arguments: action?.arguments && typeof action.arguments === "object" && !Array.isArray(action.arguments)
      ? action.arguments
      : {}
  }));
}

export function canExecuteActions(used, requested) {
  const alreadyUsed = Number.isSafeInteger(used) && used >= 0 ? used : AI_AUTONOMY_LIMITS.maxToolActions;
  const nextCount = Number.isSafeInteger(requested) && requested > 0 ? requested : AI_AUTONOMY_LIMITS.maxToolActions + 1;
  const remaining = Math.max(0, AI_AUTONOMY_LIMITS.maxToolActions - alreadyUsed);
  const allowed = alreadyUsed + nextCount <= AI_AUTONOMY_LIMITS.maxToolActions;
  return {
    allowed,
    remaining,
    reason: allowed ? null : "TOOL_ACTION_BUDGET_EXCEEDED"
  };
}
