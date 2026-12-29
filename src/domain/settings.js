// ============================================================================
// src/domain/settings.js
// Regras de negócio para configurações, zonas, tamanhos de pizza, horários, IA.
// Extraído de core.js (casos: hours, aiPolicy, settings, zone, pizzaSize)
// ============================================================================

export function validateZoneInput(p) {
  if (!p.name) throw Error("Bairro inválido");
  if (!Number.isSafeInteger(p.fee) || p.fee < 0) throw Error("Bairro inválido");
}

export function upsertZone(state, p) {
  validateZoneInput(p);
  const z = state.zones.find((z) => z.name.toLowerCase() === p.name.toLowerCase());
  if (z) {
    z.fee = p.fee;
  } else {
    state.zones.push({ name: p.name, fee: p.fee });
  }
}

export function validatePizzaSizeInput(p) {
  const code = String(p.code || "").trim().toUpperCase();
  if (
    !/^[A-Z0-9_-]{1,16}$/.test(code) ||
    !String(p.name || "").trim() ||
    !Number.isInteger(p.maxFlavors) ||
    p.maxFlavors < 1 ||
    p.maxFlavors > 8
  ) {
    throw Error("Tamanho inválido");
  }
  const z = { code, name: p.name, maxFlavors: p.maxFlavors, active: p.active !== false };
  for (const k of ["slices", "diameterCm", "servesMin", "servesMax"]) {
    if (Object.hasOwn(p, k)) z[k] = p[k];
  }
  const meta = { ...z };
  const bounded = (x, max, integer = true) =>
    x == null || (typeof x === "number" && Number.isFinite(x) && x >= 1 && x <= max && (!integer || Number.isInteger(x)));
  if (
    !bounded(meta.slices, 64) ||
    !bounded(meta.diameterCm, 200, false) ||
    !bounded(meta.servesMin, 100) ||
    !bounded(meta.servesMax, 100) ||
    (meta.servesMin == null && meta.servesMax == null ||
      (meta.servesMin != null && meta.servesMax != null && meta.servesMin <= meta.servesMax) === false)
  ) {
    throw Error("Características do tamanho inválidas");
  }
  return meta;
}

export function upsertPizzaSize(state, p) {
  const meta = validatePizzaSizeInput(p);
  const old = state.pizzaSizes.find((x) => x.code === meta.code);
  if (old) Object.assign(old, meta);
  else state.pizzaSizes.push(meta);
}

export function validateAIPolicyInput(p,state) {
  if (!p.version) throw Error("Política inválida ou desatualizada");
  if (p.version !== (state.settings.ai_policy_version || 1)) throw Error("Política inválida ou desatualizada");
  if (!p.value || Object.keys(p.value).length !== 6) throw Error("Política inválida ou desatualizada");
  if (!["semantic", "knowledge", "recommendations", "memory"].every((k) => typeof p.value[k] === "boolean")) {
    throw Error("Política inválida ou desatualizada");
  }
  if (![1, 2, 3].includes(p.value.handoff_after) || ![1, 2, 3].includes(p.value.provider_attempts)) {
    throw Error("Política inválida ou desatualizada");
  }
}

export function setAIPolicy(state, p) {
  validateAIPolicyInput(p,state);
  const v = p.value;
  state.settings.ai_policy = structuredClone(v);
  state.settings.ai_policy_version = p.version + 1;
}

export function updateSettings(state, p) {
  state.settings = { ...state.settings, ...p, enabled: false };
}

export function updateHours(state, p) {
  state.settings.hours = p.hours;
}

export function defaultAIInstructions() {
  return "Atenda cordialmente, consulte o cardápio e confirme itens, endereço, taxa e pagamento.";
}
