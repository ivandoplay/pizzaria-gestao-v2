# MAPA DE INTEGRAÇÕES — Pizza Flow

**Versão:** 1.0  
**Data:** 29/12/2026  
**Fase:** FASE 6 — Governança e manutenção

---

## 1. Integrações Externas

| Serviço | Uso | Configuração | Arquivo Principal | Status |
|---------|-----|--------------|-----------------|--------|
| Supabase | Banco, Auth, Edge Functions, Storage | URL, chave pública | `cloud.js`, `supabase/config.jsonc` | ✅ Ativo |
| Evolution API | WhatsApp (webhook, envio de mensagens, mídia) | URL, API key, instância | `server/integrations.js`, `cloud.js` | ✅ Ativo |
| NVIDIA API | Provedor de IA principal | API key, modelo | `server/integrations.js`, `cloud.js`, Edge Functions | ✅ Ativo |
| Gemini API | Provedor de IA alternativo | API key, modelo | `server/integrations.js`, `cloud.js` | ✅ Ativo |
| Groq API | Provedor de IA alternativo + transcrição áudio | API key, modelo | `server/integrations.js`, `cloud.js` | ✅ Ativo |

---

## 2. Fluxo de Dados por Integração

### WhatsApp (Evolution API)
```
Cliente → WhatsApp → Evolution API Webhook → server/gateway.js processEvent()
    → respond() → IA (NVIDIA/Gemini/Groq) → carrinho → confirmação → pedido
    → Evolution API envia resposta → Cliente
```

### IA (NVIDIA/Gemini/Groq)
```
Mensagem do cliente → Prompt do sistema + Contexto confiável → Provedor de IA
    → Resposta JSON (intent, actions, reply, dadosParciais) → Validação
    → Aplicação de ações no carrinho → Resposta ao cliente
```

### Supabase (Banco)
```
Frontend/Backend → Supabase Client (RPC, Edge Functions) → PostgreSQL
    → RLS (Row Level Security) → Funções privadas (role_of, require_role, stock_delta)
```

---

## 3. Variáveis de Ambiente por Integração

| Variável | Serviço | Obrigatório | Descrição |
|----------|---------|-------------|-----------|
| SUPABASE_URL | Supabase | Sim | URL do projeto Supabase |
| SUPABASE_KEY | Supabase | Sim | Chave pública (anon) |
| SUPABASE_SERVICE_ROLE_KEY | Supabase Edge Functions | Sim | Chave de serviço (não versionar) |
| NVIDIA_API_KEY | NVIDIA | Sim | Chave da API NVIDIA |
| GEMINI_API_KEY | Gemini | Não | Chave da API Gemini (fallback) |
| GROQ_API_KEY | Groq | Não | Chave da API Groq (fallback + áudio) |
| EVOLUTION_URL | Evolution API | Não | URL da instância Evolution |
| EVOLUTION_API_KEY | Evolution API | Não | Chave da API Evolution |
| EVOLUTION_INSTANCE | Evolution API | Não | Nome da instância |
| PF_OPERATOR_PASSWORD | Gateway local | Sim | Senha de operador (mínimo 16 chars) |
| PF_WEBHOOK_SECRET | Evolution Webhook | Não | Secret para validação de webhook |
| PF_PRINT_TOKEN | Agente de impressão | Não | Token para /agent/endpoints |
| PF_CONFIG_KEY | Cofre de configurações | Não | Chave de criptografia (64 hex chars) |

---

## 4. Contratos de API

### Supabase Edge Functions

| Função | Endpoint | Método | Autenticação | Descrição |
|--------|----------|--------|--------------|-----------|
| pizza-flow-whatsapp | /functions/v1/pizza-flow-whatsapp | POST | Bearer JWT | Atendimento WhatsApp + IA |
| pizza-flow-eval | /functions/v1/pizza-flow-eval | POST | Bearer JWT | Avaliação de conversas |
| pizza-flow-admin | /functions/v1/pizza-flow-admin | POST | Bearer JWT | Operações administrativas |
| pizza-flow-simulate | /functions/v1/pizza-flow-simulate | POST | Bearer JWT | Simulação de conversas |

### RPCs Supabase

| Função | Parâmetros | Retorno | Papéis |
|--------|-----------|---------|--------|
| pf_open_shift | p_initial | bigint | admin, cash |
| pf_create_table | p_name | bigint | admin, cash, waiter |
| pf_add_item | p_table, p_product, p_qty, ... | bigint | admin, cash, waiter |
| pf_send_order | p_order | bigint | admin, cash, waiter |
| pf_cancel_item | p_item, p_reason | void | admin, cash, waiter |
| pf_pay_order | p_order, p_payments | bigint | admin, cash |
| pf_cash_move | p_kind, p_amount, p_reason | bigint | admin, cash |
| pf_close_shift | p_counted | bigint | admin, cash |
| pf_print_claim | - | setof pf_print_jobs | print_agent |
| pf_print_ack | p_job, p_ok, p_detail | void | print_agent |
| pf_snapshot | - | jsonb | authenticated |
| pf_action | p_action, p_payload, p_request | jsonb | authenticated |

---

## 5. Endpoints do Gateway Local (Node.js)

| Endpoint | Método | Autenticação | Descrição |
|----------|--------|--------------|-----------|
| /webhook/evolution | POST | Bearer secret | Webhook do Evolution API |
| /agent/claim | POST | Bearer agent token | Agente de impressão reivindica job |
| /agent/ack | POST | Bearer agent token | Agente confirma impressão |
| /api/state | GET | Basic auth | Estado público do sistema |
| /api/action | POST | Basic auth + x-pf-client | Executa ação de negócio |
| /api/config | POST | Basic auth + admin | Atualiza configurações no cofre |
| /api/human-reply | POST | Basic auth + admin | Resposta humana em conversa pausada |

---

## 6. Segurança por Integração

| Integração | Medida de Segurança |
|------------|---------------------|
| Supabase | RLS em todas as tabelas, funções security definer, JWT |
| Evolution API | Validação de secret no webhook, token nos endpoints do agent |
| NVIDIA/Gemini/Groq | Chaves nunca expostas no frontend, apenas backend/Edge Functions |
| Gateway local | Senha de operador (mínimo 16 chars), timingSafeEqual para comparação |
| Cofre de config | AES-256-GCM criptografia, chave PF_CONFIG_KEY |
