import { chat, listModels, normalizeEvent, providerOrder, respond, sendWhatsAppText, testSenderAllowed } from "./integrations.js";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function inbound(overrides: Record<string, unknown> = {}) {
  return {
    event: "MESSAGES_UPSERT",
    instance: "pizzaflow",
    data: {
      key: {
        remoteJid: "5511999999999@s.whatsapp.net",
        fromMe: false,
        id: "MSG-TEST-001",
      },
      pushName: "Cliente Teste",
      message: { conversation: "Quero consultar o cardápio" },
      ...overrides,
    },
  };
}

Deno.test("modo de homologação só permite o número explicitamente autorizado", () => {
  const settings = { ai_policy: { test_numbers: ["558681638438"] } };
  assert(testSenderAllowed(settings, "558681638438@s.whatsapp.net"), "O número autorizado deve passar");
  assert(testSenderAllowed(settings, "+55 (86) 8163-8438@s.whatsapp.net"), "A comparação deve normalizar pontuação");
  assert(!testSenderAllowed(settings, "5511999999999@s.whatsapp.net"), "Outros clientes devem ser bloqueados");
  assert(!testSenderAllowed({}, "558681638438@s.whatsapp.net"), "Sem allowlist o modo de teste deve falhar fechado");
});

Deno.test("normaliza mensagem recebida da Evolution", () => {
  const event = normalizeEvent(inbound());
  assert(event, "A mensagem válida deveria ser reconhecida");
  assert(event.id === "MSG-TEST-001", "ID externo preservado");
  assert(event.jid === "5511999999999@s.whatsapp.net", "JID normalizado");
  assert(event.name === "Cliente Teste", "Nome do contato preservado");
  assert(event.text === "Quero consultar o cardápio", "Texto preservado");
  assert(event.instance === "pizzaflow", "Instância preservada");
});

Deno.test("ignora mensagens próprias e grupos", () => {
  const own = inbound({
    key: {
      remoteJid: "5511999999999@s.whatsapp.net",
      fromMe: true,
      id: "MSG-OWN-001",
    },
  });
  const group = inbound({
    key: {
      remoteJid: "120363000000000000@g.us",
      fromMe: false,
      id: "MSG-GROUP-001",
    },
  });
  assert(normalizeEvent(own) === null, "Mensagem enviada pelo próprio número deve ser ignorada");
  assert(normalizeEvent(group) === null, "Mensagem de grupo deve ser ignorada");
});

Deno.test("reconhece áudio sem inventar transcrição", () => {
  const payload = inbound({ message: { audioMessage: { mimetype: "audio/ogg" } } });
  const event = normalizeEvent(payload);
  assert(event?.audio === true, "Áudio deve seguir pelo fluxo de transcrição");
  assert(event.text === "", "Texto não pode ser inventado antes da transcrição");
});

Deno.test("envio respeita reserva e confirmação da Evolution", async () => {
  let reserved = false;
  let acknowledged = false;
  const result = await sendWhatsAppText(
    {
      EVOLUTION_URL: "https://evolution.example.com",
      EVOLUTION_API_KEY: "test-key",
      EVOLUTION_INSTANCE: "pizzaflow",
    },
    "5511999999999",
    "Olá! Como posso ajudar?",
    {
      before: async () => true,
      onSending: async () => {
        reserved = true;
        return null;
      },
      onSent: async () => {
        acknowledged = true;
      },
      fetcher: async () =>
        new Response(JSON.stringify({ key: { id: "MSG-OUT-001" } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    },
  );
  assert(result.status === "sent", "Envio deveria ser confirmado");
  assert(reserved, "A saída precisa ser reservada antes do envio");
  assert(acknowledged, "A resposta da Evolution precisa ser registrada");
});



Deno.test("prioridade de provedores usa principal e secundário sem duplicar", () => {
  assert(
    JSON.stringify(providerOrder({ provider: "nvidia", fallback: "openrouter" })) ===
      JSON.stringify(["nvidia", "openrouter"]),
    "NVIDIA deve vir antes da OpenRouter",
  );
  assert(
    JSON.stringify(providerOrder({ provider: "kilo", fallback: "kilo" })) ===
      JSON.stringify(["kilo"]),
    "O mesmo provedor não pode ser repetido",
  );
  assert(
    JSON.stringify(providerOrder({ provider: "openrouter", fallback: "none" })) ===
      JSON.stringify(["openrouter"]),
    "Fallback desativado deve usar somente o principal",
  );
});

Deno.test("fallback tenta NVIDIA primeiro e OpenRouter somente após falha", async () => {
  const calls: string[] = [];
  const result = await respond(
    { products: [], pizzaSizes: [], zones: [] },
    { draft: null, history: [{ role: "customer", text: "Tudo bem por aí?" }] },
    { provider: "nvidia", fallback: "openrouter", history: [], creativity: 0.5 },
    {
      NVIDIA_MODEL: "nvidia/test-model",
      NVIDIA_API_KEY: "nvidia-test-key",
      OPENROUTER_MODEL: "openrouter/free",
      OPENROUTER_API_KEY: "openrouter-test-key",
      PF_SYNTHETIC_TEST_DATA: true,
    },
    async (url) => {
      const target = String(url);
      calls.push(target);
      if (target.includes("integrate.api.nvidia.com")) {
        return new Response("upstream unavailable", { status: 503 });
      }
      return new Response(JSON.stringify({
        choices: [{
          finish_reason: "stop",
          message: { content: JSON.stringify({ reply: "Tudo ótimo por aqui!", order: null }) },
        }],
      }), { status: 200, headers: { "content-type": "application/json" } });
    },
  );
  assert(calls.length === 2, "Deve executar exatamente duas tentativas");
  assert(calls[0].includes("integrate.api.nvidia.com"), "NVIDIA deve ser tentada primeiro");
  assert(calls[1] === "https://openrouter.ai/api/v1/chat/completions", "OpenRouter deve ser a reserva");
  assert(result.reply === "Tudo ótimo por aqui!", "A resposta válida da reserva deve ser retornada");
});

Deno.test("OpenRouter recebe filtros de privacidade no roteador gratuito", async () => {
  let requestUrl = "";
  let requestBody: Record<string, unknown> = {};
  const result = await chat(
    "openrouter",
    "openrouter/free",
    "test-key",
    "Retorne JSON válido com reply igual a OK e order igual a null.",
    async (url, init) => {
      requestUrl = String(url);
      requestBody = JSON.parse(String(init?.body || "{}"));
      return new Response(JSON.stringify({
        model: "resolved/free-model",
        choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ reply: "OK", order: null }) } }],
      }), { status: 200, headers: { "content-type": "application/json" } });
    },
  );
  assert(requestUrl === "https://openrouter.ai/api/v1/chat/completions", "Endpoint OpenRouter correto");
  assert(result.resolvedModel === "resolved/free-model", "Deve registrar o modelo concreto escolhido pelo roteador");
  const privacy = requestBody.provider as Record<string, unknown>;
  assert(privacy?.data_collection === "deny", "OpenRouter deve bloquear provedores que coletam dados");
  assert(privacy?.zdr === true, "OpenRouter deve exigir ZDR");
  assert(privacy?.require_parameters === true, "OpenRouter deve exigir suporte aos parâmetros estruturados");
  assert(privacy?.allow_fallbacks === false, "OpenRouter não deve permitir fallback oculto");
  assert(result.reply === "OK", "Resposta deve ser interpretada");
});

Deno.test("Kilo Auto Free não recebe parâmetros de privacidade específicos do OpenRouter", async () => {
  let requestUrl = "";
  let requestBody: Record<string, unknown> = {};
  const result = await chat(
    "kilo",
    "kilo-auto/free",
    "test-key",
    "Retorne JSON válido com reply igual a OK e order igual a null.",
    async (url, init) => {
      requestUrl = String(url);
      requestBody = JSON.parse(String(init?.body || "{}"));
      return new Response(JSON.stringify({
        choices: [{ finish_reason: "stop", message: { content: JSON.stringify({ reply: "OK", order: null }) } }],
      }), { status: 200, headers: { "content-type": "application/json" } });
    },
  );
  assert(requestUrl === "https://ai-gateway.kilo.ai/api/v1/chat/completions", "Endpoint Kilo correto");
  assert(requestBody.provider === undefined, "Não deve sugerir que o gateway Kilo garante ZDR via parâmetros OpenRouter");
  assert(result.reply === "OK", "Resposta deve ser interpretada");
});

Deno.test("lista modelos OpenRouter e preserva o alias gratuito", async () => {
  const result = await listModels("openrouter", "test-key", async (url) => {
    assert(String(url) === "https://openrouter.ai/api/v1/models", "Catálogo OpenRouter correto");
    return new Response(JSON.stringify({ data: [{ id: "example/model", name: "Example", supported_parameters: ["response_format"] }] }), {
      status: 200, headers: { "content-type": "application/json" },
    });
  });
  assert(result.models.some((model) => model.id === "openrouter/free"), "Alias OpenRouter Free deve estar disponível");
  assert(result.models.some((model) => model.id === "example/model"), "Modelos do catálogo devem ser retornados");
});

Deno.test("lista modelos Kilo e preserva o alias Auto Free", async () => {
  const result = await listModels("kilo", "test-key", async (url) => {
    assert(String(url) === "https://ai-gateway.kilo.ai/api/v1/models", "Catálogo Kilo correto");
    return new Response(JSON.stringify({ data: [{ id: "example/model", name: "Example", supported_parameters: ["response_format"] }] }), {
      status: 200, headers: { "content-type": "application/json" },
    });
  });
  assert(result.models.some((model) => model.id === "kilo-auto/free"), "Alias Kilo Auto Free deve estar disponível");
  assert(result.models.some((model) => model.id === "example/model"), "Modelos do catálogo devem ser retornados");
});

Deno.test("não envia quando a conversa deixa de estar liberada", async () => {
  let networkCalls = 0;
  const result = await sendWhatsAppText(
    {
      EVOLUTION_URL: "https://evolution.example.com",
      EVOLUTION_API_KEY: "test-key",
      EVOLUTION_INSTANCE: "pizzaflow",
    },
    "5511999999999",
    "Mensagem que não deve sair",
    {
      before: async () => false,
      fetcher: async () => {
        networkCalls++;
        return new Response("{}", { status: 200 });
      },
    },
  );
  assert(result.status === "stopped", "Envio deveria ser interrompido");
  assert(networkCalls === 0, "Nenhuma chamada externa deve ocorrer");
});

Deno.test("Kilo Auto Free bloqueia PII antes de chamar o gateway", async () => {
  let called = false;
  let rejected = false;
  try {
    await chat("kilo","kilo-auto/free","test-key","prompt",async()=>{called=true;return new Response("{}") },"",[],0.2,undefined,"low",{sensitive:true,flags:{}});
  } catch (error) {
    rejected = String(error).includes("PRIVACY_ROUTE_BLOCKED");
  }
  assert(rejected,"PII deve bloquear Kilo Auto Free");
  assert(!called,"O gateway não deve receber dados pessoais");
});
