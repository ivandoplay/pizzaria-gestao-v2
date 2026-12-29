# DOCUMENTAÇÃO DO PROJETO — PIZZA FLOW

## 1. Visão Geral

O **Pizza Flow** é um sistema de gestão para pizzaria/churrascaria com motor de IA autônomo para atendimento via WhatsApp. O projeto roda tanto localmente (gateway Node.js) quanto na nuvem (Supabase Edge Functions + Cloudflare Pages).

**Negócio:** Churrascaria e Pizzaria Boi na Brasa — São José do Divino Piauí  
**Branch:** `feat/ai-autonomous-tool-loop-20261228`  
**URL ao vivo:** https://pizza-flow.pizzaflow-gestao.workers.dev  
**Versão:** 0.7.16

---

## 2. Estrutura de Pastas e Arquivos

```
pizzaria-gestao-v2/
├── index.html                      # Página principal (SPA)
├── app.js                          # Lógica frontend + renderização de todas as telas
├── style.css                       # Estilos CSS (incluindo aba WhatsApp/IA lapidada)
├── core.js                         # Lógica de negócio (catalogo, pedidos, estoque)
├── package.json                    # Dependências e scripts Node.js
├── wrangle.jsonc                   # Configuração Cloudflare Pages
├── .env                            # Variáveis de ambiente (não versionado)
├── .env.example                    # Exemplo de variáveis de ambiente
├── simulador-whatsapp.html         # Simulador de conversa WhatsApp
├── create_table.mjs                # Script de criação de tabelas
├── test-conversas-reais.mjs        # Testes de conversas com NVIDIA API
├── README.md
│
├── supabase/                       # Banco de dados e Edge Functions
│   ├── config.jsonc                # Configuração local do Supabase CLI
│   ├── migrations/                 # Migrações SQL
│   │   ├── 202612250001_initial.sql          # Tabelas principais + require_role
│   │   ├── 202612250002_cloud_actions.sql    # Ações na nuvem
│   │   ├── 202612250003_scoped_snapshot_vault.sql
│   │   ├── 202612250004_whatsapp_transactions.sql
│   │   ├── 202612250005_audit_consistency.sql
│   │   ├── 202612250006_index_audit.sql
│   │   ├── 202612250007_salon_catalog_batch.sql
│   │   ├── 202612250008_business_hours.sql
│   │   ├── 202612250009_table_management.sql
│   │   ├── 202612250011_admin_profile_edit.sql
│   │   ├── 202612260016_remote_maintenance_audit.sql
│   │   ├── 202612260017_approved_menu_media.sql
│   │   ├── 202612260019_test_cart_memory.sql
│   │   ├── 202612260020_whatsapp_commercial_cart.sql
│   │   ├── 202612260022_whatsapp_queue_scheduler.sql
│   │   ├── 202612270001_gallery_welcome.sql  # Tabela pf_gallery + RPCs
│   │   ├── 20261227030600_harden_gallery_rpc_and_alert_index.sql
│   │   ├── 20261228102622_align_whatsapp_review_confirmation_policy.sql
│   │   └── ...
│   └── functions/                  # Edge Functions Deno
│       ├── pizza-flow-whatsapp/    # Edge Function principal do WhatsApp + IA
│       │   └── index.ts            # v3.0.0 - Motor de IA autônomo
│       ├── pizza-flow-eval/        # Edge Function de avaliação
│       ├── pizza-flow-admin/       # Edge Function administrativa
│       ├── pizza-flow-simulate/    # Edge Function de simulação
│       └── _shared/                # Módulos compartilhados
│           ├── agent.js            # Lógica de produtos/carrinho
│           ├── cart.js             # Turno do carrinho (determinístico + IA)
│           ├── orchestrator.js     # Orquestrador de intenções
│           ├── integrations.js     # Integrações HTTP/NVIDIA
│           ├── dialogue-eval.js    # Avaliação de diálogo isolado
│           ├── memoria/            # Arquivos JSON de memória por telefone
│           └── motor-ia/           # Motor de IA standalone
│               ├── index.js        # Motor IA com cartTurn, cartTurnAi, etc.
│               ├── test.mjs        # Testes do motor (313/313 passando)
│               ├── treinamento.md  # Dados de treinamento (skills, objeções, regras)
│               ├── prompts/system.txt  # Prompt do sistema
│               └── package.json
│
├── test/                           # Testes unitários (Node.js --test)
│   ├── cart.test.js
│   ├── username.test.js
│   ├── dialogue-eval.test.js
│   ├── conversational-workspace.test.js
│   ├── multi-pending-regressions.test.js
│   ├── fulfillment-three-modes.test.js
│   ├── natural-dialogue.test.js
│   └── ai-only-runtime.test.js
│
├── scripts/                        # Scripts de auditoria e utilitários
│   ├── audit-real-provider-smoke.mjs
│   └── audit-dialogue-trace.mjs
│
├── .github/workflows/              # CI/CD GitHub Actions
│   ├── pizza-flow-validation.yml
│   ├── mobile-smoke.yml
│   └── audit-catalog-migration.yml
│
├── docs/                           # Documentação adicional
│   └── whatsapp.md
│
├── PIZZA FLOW - Documentacao IA/   # Documentação detalhada da IA (8 pastas, 14 arquivos)
│   ├── 01 - Visao Geral/
│   ├── 02 - Cenarios de Conversa/
│   ├── 03 - Motor de IA/
│   ├── 04 - Catalogo de Produtos/
│   ├── 05 - Supabase Banco de Dados/
│   ├── 06 - Supabase Edge Functions/
│   ├── 07 - Testes e Validacao/
│   └── 08 - Material de Apoio/
│
└── .agents/                        # Skills do agente (ex: humanize-text)
```

---

## 3. Edge Function WhatsApp (Motor de IA)

### Arquivo principal
`supabase/functions/pizza-flow-whatsapp/index.ts` — versão 3.0.0

### Funcionalidades
- **NEGOCIO object:** Configuração do negócio (nome, localização, tipo, tom, descrição, termos, instruções, telefone, mensagens prontas M11-M21, skills de humanização)
- **REGRAS_DE_OURO:** 15 regras de escrita para WhatsApp (uma ideia por bloco, zero corporativês, números falados, etc.)
- **TRAVAS:** Limites de segurança (não calcular preços sozinha, não confirmar sem "sim", não prometer prazo exato)
- **buscarProdutos():** Lê produtos reais da tabela `public.pf_products`
- **buscarFotosGaleria():** Lê fotos da tabela `private.pf_gallery` via `supabaseAdmin` (service_role)
- **cartTurnAi:** Tenta caminho determinístico primeiro (`agent_ops:false`), faz fallback para NVIDIA (`aiOnlyTurn`)
- **Regras de emergência:** handoff, troca de sabor ("na verdade queria marguerita"), adição de bebida ("coca"), "pode fechar" (checkout), persistência de dados do checkout (nome/endereço/zona/pagamento), aplicação de `state.pendingMethod`

### Segurança
- `SUPABASE_SERVICE_ROLE_KEY` configurado como secret da Edge Function
- Acesso direto a `private.pf_gallery` (contorna `require_role('admin')` que bloqueia service_role)

---

## 4. Banco de Dados (Supabase)

### Tabelas principais (schema `public`)
- `pf_products` — produtos (id, name, category, price, stock, min_stock, active)
- `pf_tables` — mesas do salão
- `pf_shifts` — turnos de caixa
- `pf_orders` — pedidos
- `pf_items` — itens do pedido
- `pf_payments` — pagamentos
- `pf_cash_moves` — movimentos de caixa
- `pf_stock_log` — log de estoque
- `pf_zones` — zonas de entrega
- `pf_print_jobs` — fila de impressão
- `pf_audit` — log de auditoria
- `pf_conversations` — conversas
- `pf_message_events` — eventos de mensagem
- `pf_profiles` — perfis de usuário com papel (admin, cash, waiter, driver, print_agent)

### Tabela galeria (schema `private`)
- `pf_gallery` — imagens do cardápio (mime, data base64, legend, sort, updated_at)

### Funções RPC relevantes
- `pf_gallery_list()` — lista fotos da galeria (security definer, requer admin ou service_role direto)
- `pf_gallery_add()` — adiciona foto
- `pf_gallery_remove()` / `pf_gallery_update()` — gerencia fotos
- `pf_menu_media_get()` — compatibilidade com imagem única
- `private.require_role()` — verificação de papel de usuário

### Segurança (RLS)
- Todas as tabelas públicas têm RLS habilitado
- `pf_products`: select restrito a colunas (id, name, category, price, stock, min_stock, active) para authenticated
- `pf_gallery`: revoke all para public/anon/authenticated; acesso apenas via security definer ou service_role

---

## 5. Frontend (HTML/CSS/JS)

### index.html
- Página única (SPA) com `div id="root"`
- Dialog modal, toast, tema claro/escuro
- Carrega `./app.js` e `./style.css`

### app.js
- Lógica completa de renderização: dashboard, mesas, caixa, catálogo, estoque, delivery, WhatsApp/IA, impressão, usuários, relatórios
- Função `whatsappView()` — renderiza a aba WhatsApp e IA com:
  - Sub-abas: Visão geral, Conversas, Galeria, Personalidade, Conexões, Laboratório
  - Hero com status da IA (ao vivo/pausado) + pulso animado
  - KPI cards (contatos, fila humano, conversas recentes, modelo principal)
  - Lista de conversas com avatar, status IA/humano, ações (pausar/retomar)
  - Galeria de produtos com chips visuais
  - Perfil da atendente (nome, tom, mensagem inicial, instruções)
  - Conexões (Evolution API, provedores de IA: NVIDIA/Gemini/Groq)
  - Laboratório (simulador, comparar modelos, diagnóstico)
- Modo cloud (Supabase) vs modo demo local
- Autenticação via Supabase Auth

### style.css
- Design system com variáveis CSS (--bg, --card, --ink, --muted, --border, --accent, --soft, --green, --red)
- Responsivo: desktop sidebar fixa, mobile com drawer off-canvas
- Classes `.wa-*` para a aba WhatsApp/IA (tabs, KPI cards, hero, cards de conversa, galeria, provedores, laboratório)
- Tema escuro suportado

---

## 6. Deploy

### Cloudflare Pages
- Projeto: `pizza-flow`
- URL: https://pizza-flow.pizzaflow-gestao.workers.dev
- Comando: `wrangler pages deploy ./ --project-name pizza-flow`
- Versão atual: `9d62d0a5-4c58-48dd-9b3c-c5b0b5438a06`

### Supabase Edge Functions
- Projeto: `zazwnxzwfnsetkfzbual` (Pizzaria)
- Função deployada: `pizza-flow-whatsapp` (v3.0.0)
- Outras funções: `pizza-flow-eval`, `pizza-flow-admin`, `pizza-flow-simulate`
- Secret configurado: `SUPABASE_SERVICE_ROLE_KEY` (valor no .env local, não versionado)
- Login: `npx supabase login --token [TOKEN_CONFIGURADO_NO_ENV]`

---

## 7. Variáveis de Ambiente (.env)

| Variável | Valor | Uso |
|----------|-------|-----|
| `NVIDIA_API_KEY` | `[CONFIGURADO_NO_ENV]` | Motor de IA NVIDIA |
| `SUPABASE_KEY` | `[CONFIGURADO_NO_ENV]` | Chave anon do Supabase |
| `PORT` | `3000` | Porta local |
| `GITHUB_TOKEN` | `[CONFIGURADO_NO_ENV]` | GitHub |
| `CLOUDFLARE_API_KEY` | `[CONFIGURADO_NO_ENV]` | Cloudflare |
| `EVOLUTION_URL` / `EVOLUTION_API_KEY` | Configuração WhatsApp | Evolution API |

---

## 8. Testes

### Unitários
- `npm test` — 12/12 aprovados (motor-ia)
- Arquivo: `supabase/functions/_shared/motor-ia/test.mjs`

### Conversas reais (NVIDIA API)
- 20/20 cenários passaram localmente
- Limitação: rate limit/timeout da NVIDIA API (`reasoning_effort: high` excede 35s) — infraestrutura, não bug de código

---

## 9. Referência de Design (forno-gestao.pages.dev)

O usuário apresentou um site de referência em `https://forno-gestao.pages.dev/` com título "Pizza Flow • Gestão inteligente". Características observadas:
- Status HTTP 200
- Mesma identidade visual (Pizza Flow)
- Pode servir como referência visual para futuras iterações de design

---

## 10. Controle de Versão

- Branch ativa: `feat/ai-autonomous-tool-loop-20261228`
- Último commit: `f878825` (fix: adicionar função section faltante na whatsappView)
- Push para GitHub: `ivandoplay/pizzaria-gestao-v2`
- **NÃO** fazer merge em `main`
- **NÃO** tocar no PR #42

---

## 11. Próximos Passos Recomendados

1. **Resolver rate limit da NVIDIA API** — considerar modelo com `reasoning_effort: low` ou cache de respostas
2. **Criar bucket `catalogo` no Supabase Storage** — para hospedar imagens públicas (atualmente bucket não existe, retorna 403 RLS)
3. **Testar E2E na produção** — acessar https://pizza-flow.pizzaflow-gestao.workers.dev e validar WhatsApp/IA
4. **Documentar API da Edge Function** — endpoint, payload de entrada (telefone, mensagem), resposta
5. **Adicionar mais testes de integração** — para o fluxo completo de pedido (cardápio → carrinho → checkout → confirmação)

---

## 12. Contatos e Credenciais (para uso interno)

- Supabase Auth: credenciais no .env local (não versionado)
- Supabase CLI token: no .env local (não versionado)
- NVIDIA API Key: no .env local (não versionado)
- GitHub token: no .env local (não versionado)
- Cloudflare API Key: no .env local (não versionado)

---

*Documentação gerada em 29/12/2026 — Pizza Flow v0.7.16*
