# MÓDULO: WhatsApp e IA (T-018)

**Versão:** 1.0  
**Data:** 29/12/2026  
**Fase:** FASE 3 — Auditoria dos módulos  
**Prioridade:** P1

---

## 1. Responsabilidade Real

Gerenciar o atendimento automatizado via WhatsApp: interpretação de mensagens dos clientes com IA (NVIDIA/Gemini/Groq), gestão de carrinho conversacional, checkout, confirmação de pedidos, handoff para atendente humano, galeria de imagens, personalidade da atendente, conexões com provedores e laboratório de testes.

---

## 2. Arquivos Envolvidos

| Arquivo | Linhas | Responsabilidade |
|---------|--------|-----------------|
| `supabase/functions/pizza-flow-whatsapp/index.ts` | v3.0.0 | Edge Function principal: NEGOCIO config, REGRAS_DE_OURO, TRAVAS, buscarProdutos(), buscarFotosGaleria(), cartTurnAi, regras de emergência |
| `supabase/functions/_shared/orchestrator.js` | 1-240 | Interpretação de turnos (interpretTurn), validação de decisões (validateTurnDecision), schema de saída, system prompt |
| `supabase/functions/_shared/cart.js` | 1-603+ | Carrinho conversacional, parse de pizza, checkout, ingredientes, características, applyOperations, plannerCart |
| `supabase/functions/_shared/agent.js` | 1-214 | Identificação de linhas (identifyLines), aplicação de operações (applyOperations), validação de evidências, patchItem |
| `supabase/functions/_shared/conversation.js` | 1-249 | Diálogo social (dialogueResponse), cortesia (courtesy), informações fundamentadas (groundedInformation), política de IA (agentPolicy), resposta segura (safeModelReply) |
| `supabase/functions/_shared/autonomy.js` | 1-45 | Limites de autonomia (AI_AUTONOMY_LIMITS), fingerprint de ação, orçamento de ações |
| `supabase/functions/_shared/integrations.js` | - | Provedores de IA (chat), normalização de webhook, preparação de pedido, transcrição de áudio |
| `supabase/functions/_shared/core.js` | - | Lógica de negócio compartilhada (catalogItem, etc.) |
| `supabase/functions/_shared/choices.js` | - | Escolhas de produtos |
| `supabase/functions/_shared/dialogue-eval.js` | - | Avaliação de diálogo isolado |
| `supabase/functions/_shared/common.js` | - | Utilitários comuns |
| `app.js` | 83-171 | `whatsappView()` — interface das 6 sub-abas (overview, conversas, galeria, personalidade, conexoes, laboratorio) |
| `server/gateway.js` | 61-129 | `processEvent()` — processamento de webhook Evolution, fluxo de conversa |
| `server/integrations.js` | 13-17 | `normalizeEvent()` — normalização de webhook Evolution |
| `server/integrations.js` | 256-331 | `respond()` — orquestração de resposta com IA e fallback |

---

## 3. Entradas e Saídas

### Entradas (Webhook WhatsApp)
| Campo | Descrição |
|-------|-----------|
| `id` | ID da mensagem (máx 160 chars) |
| `jid` | ID do contato (formato: 55XXXXXXXXXX@s.whatsapp.net) |
| `name` | Nome do push (máx 100 chars) |
| `text` | Texto da mensagem (máx 4000 chars) |
| `audio` | Booleano se é áudio |
| `raw` | Dados brutos do webhook |

### Saídas (Resposta WhatsApp)
| Campo | Descrição |
|-------|-----------|
| `reply` | Texto de resposta para o cliente |
| `order` | Pedido detectado (ou null) |
| `itensNovos` | Itens novos da mensagem |
| `dadosParciais` | Dados do cliente coletados (customer, address, zone, method) |

### Entradas (Interface Admin via whatsappView)
| Ação | Descrição |
|------|-----------|
| `aiToggle` | Ligar/desligar IA |
| `aiMode` | Alterar ambiente (produção/homologação) |
| `welcomeEdit` | Editar mensagem inicial |
| `aiPolicy` | Controles de política da IA |
| `aiTraining` | Base de conhecimento |
| `handoffSettings` | Intervenção humana |
| `aiSimulator` | Simulador de conversa |
| `aiEval` | Comparar modelos |
| `aiDiagnostics` | Diagnóstico do sistema |
| `evoManage` | Gerenciar Evolution API |
| `providerModels` | Configurar modelo de provedor |
| `providerTest` | Testar provedor de IA |

---

## 4. Regras de Negócio

| Regra | Local | Descrição |
|-------|-------|-----------|
| Máximo 8 rodadas de modelo por turno | `autonomy.js:5` | `maxModelRounds: 8` |
| Máximo 24 ações de ferramenta por turno | `autonomy.js:6` | `maxToolActions: 24` |
| Confirmação requer palavra específica | `cart.js:45-55` | `reviewYes()` intencionalmente estreito |
| Evidência literal obrigatória para alterações | `agent.js:31` | `checkEvidence()` |
| Só confirme se cliente responder afirmativamente | `orchestrator.js:188` | Intent `confirmation` + `orders.confirm` |
| Não confirme se faltar dados | `orchestrator.js:188` | Use `checkout.request_confirmation` |
| Não solicite pagamento antecipado | `conversation.js:185` | Política da IA |
| Máximo 3 tentativas de provedor antes de handoff | `conversation.js:116` | `handoff_after: 3` |
| Após 2 erros consecutivos, pedir esclarecimento | `conversation.js:229` | `misses===2` |
| Após 3 erros consecutivos, handoff humano | `conversation.js:223` | `misses>=handoff_after` |
| Razoamento high para mensagens complexas | `autonomy.js:14` | `selectReasoningEffort()` |

---

## 5. Dependências

| Depende de | Por quê |
|------------|---------|
| `supabase.pf_products` | Catálogo de produtos para IA |
| `supabase.pf_zones` | Zonas de entrega |
| `supabase.pf_pizza_sizes` | Tamanhos de pizza |
| `supabase.pf_conversations` | Conversas armazenadas |
| `supabase.pf_message_events` | Eventos de mensagem |
| NVIDIA/Gemini/Groq API | Provedores de IA |
| Evolution API | WhatsApp (webhook e envio) |
| Groq API (Whisper) | Transcrição de áudio |

---

## 6. Persistência

| Camada | Tabela/Arquivo | Operações |
|--------|----------------|-----------|
| Supabase PostgreSQL | `public.pf_conversations` | INSERT, UPDATE (paused, message), SELECT |
| Supabase PostgreSQL | `public.pf_message_events` | INSERT, UPDATE (status), SELECT |
| Supabase PostgreSQL | `private.pf_gallery` | SELECT (imagens do cardápio) |
| Memória (gateway local) | `db.threads[jid]` | Estado temporário da conversa (draft, history) |
| Arquivos JSON | `supabase/functions/_shared/memoria/*.json` | Memória por telefone (backup/local) |

---

## 7. Segurança

| Aspecto | Implementação |
|---------|---------------|
| RLS em pf_conversations | Apenas admin |
| RLS em pf_message_events | Apenas admin |
| Acesso à galeria | Via service_role (SUPABASE_SERVICE_ROLE_KEY) |
| Webhook Evolution | Validação de secret (`PF_WEBHOOK_SECRET`) |
| Agente de impressão | Validação de token (`PF_PRINT_TOKEN`) |
| Chaves de IA | Nunca expostas no frontend (apenas no backend/Edge Functions) |

---

## 8. Testabilidade

| Teste | Arquivo | Cobertura |
|-------|---------|-----------|
| `test/ai-autonomy.test.js` | `test/` | Testa autonomia da IA |
| `test/nvidia-reasoning-policy.test.js` | `test/` | Testa política de raciocínio NVIDIA |
| `test/dialogue-eval.test.js` | `test/` | Testa avaliação de diálogo |
| `test/conversation.test.js` | `test/` | Testa conversa |
| `test/conversational-workspace.test.js` | `test/` | Testa workspace conversacional |
| `test/conversational-recovery.test.js` | `test/` | Testa recuperação de conversa |
| `test/dialogue-regressions.test.js` | `test/` | Testa regressões de diálogo |
| `test/context-drink-replay.test.js` | `test/` | Testa replay de contexto/bebida |
| `test/natural-dialogue.test.js` | `test/` | Testa diálogo natural |
| `test/natural-dialogue-engine.test.js` | `test/` | Testa engine de diálogo natural |
| `test/ai-only-runtime.test.js` | `test/` | Testa runtime apenas IA |
| `test/ai-policy.test.js` | `test/` | Testa política de IA |
| GAP: Nenhum teste de integração E2E para WhatsApp real | — | **GAP** |
| GAP: Nenhum teste de webhook Evolution simulado | — | **GAP** |

---

## 9. Pontos de Acoplamento

| Ponto | Descrição |
|-------|-----------|
| `orchestrator.js interpretTurn()` | Chama provedores de IA (NVIDIA/Gemini/Groq) com fallback |
| `cart.js operationPlan()` | Planeja operações de carrinho baseado na mensagem |
| `cart.js applyOperations()` | Aplica operações no carrinho (add, edit, remove, set, defer_drink) |
| `agent.js applyOperations()` | **Duplicação** com `cart.js applyOperations()` |
| `server/gateway.js processEvent()` | Fluxo completo: webhook → IA → carrinho → confirmação → pedido |
| `server/integrations.js respond()` | Orquestração com fallback entre provedores |

---

## 10. Código Morto / Abandonado

| Arquivo | Motivo suspeito |
|---------|----------------|
| `simulador-whatsapp.html` | Simulador autônomo, não integrado ao fluxo principal |
| `supabase/functions/_shared/memoria/*.json` | 25 arquivos de memória por telefone, possivelmente backup/local |

---

## 11. Critérios de Conclusão da Auditoria

- [x] Responsabilidade documentada
- [x] Arquivos envolvidos mapeados
- [x] Entradas e saídas identificadas
- [x] Regras de negócio listadas com evidências
- [x] Dependências registradas
- [x] Persistência documentada
- [x] Segurança analisada
- [x] Testabilidade avaliada (GAPs identificados)
- [x] Pontos de acoplamento mapeados (incluindo duplicação)
- [x] Código morto identificado

---

## 12. Recomendações para FASE 4/5

1. Extrair lógica de WhatsApp/IA para `src/application/whatsapp.js` e `src/application/ai.js`
2. Unificar `cart.js applyOperations()` e `agent.js applyOperations()` (duplicação crítica)
3. Criar teste de integração E2E para fluxo WhatsApp (mensagem → IA → carrinho → confirmação → pedido)
4. Simular webhook Evolution em testes automatizados
5. Documentar contrato da Edge Function `pizza-flow-whatsapp`
