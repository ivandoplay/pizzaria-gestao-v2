# CATÁLOGO DE MÓDULOS — Pizza Flow

**Versão:** 1.0  
**Data:** 29/12/2026  
**Fase:** FASE 6 — Governança e manutenção

---

## 1. Domínio (src/domain/)

| Módulo | Arquivo | Responsabilidade | Dependências |
|--------|---------|-----------------|--------------|
| Catálogo | catalog.js | Produtos, categorias, preços, estoque, tamanhos | Nenhuma (puro) |
| Mesas | tables.js | Criação, edição, exclusão, ocupação de mesas | Nenhuma (puro) |
| Pedidos | orders.js | Criação de pedidos, itens, carrinho, pagamento | catalog.js |
| Caixa | cash.js | Abertura/fechamento de turno, sangria, reforço | catalog.js |
| Delivery | delivery.js | Criação, despacho, entrega, falha, repasse | catalog.js |
| Usuários | users.js | Cadastro, edição, ativação/desativação, papéis | Nenhuma (puro) |
| Impressão | print.js | Marcar job como impresso manualmente | Nenhuma (puro) |
| Configurações | settings.js | Horários, política IA, zonas, tamanhos | Nenhuma (puro) |
| Conversas | conversations.js | Criação e pausa de conversas WhatsApp | Nenhuma (puro) |
| Auditoria | audit.js | Push de eventos de auditoria | Nenhuma (puro) |

---

## 2. Aplicação (src/application/)

| Módulo | Arquivo | Responsabilidade | Dependências |
|--------|---------|-----------------|--------------|
| Carrinho | cart.js | Carrinho conversacional WhatsApp/IA, cotação, renderização | domain/catalog.js |

---

## 3. Interface (src/interface/)

| Módulo | Arquivo | Responsabilidade | Dependências |
|--------|---------|-----------------|--------------|
| Dashboard | pages/dashboard.js | Métricas de vendas e operação | domain/catalog.js |
| Mesas | pages/tables.js | Mapa de mesas, comandas | domain/tables.js |
| Caixa | pages/cash.js | Turno, recebimentos, sangria, reforço | domain/cash.js |
| Catálogo | pages/catalog.js | Lista de produtos, preços | Nenhuma |
| Estoque | pages/stock.js | Controle de unidades, saldos | Nenhuma |
| Delivery | pages/delivery.js | Pedidos de entrega, status | Nenhuma |
| Usuários | pages/users.js | Equipe, acessos, permissões | domain/users.js |
| Impressão | pages/print.js | Fila de impressão, jobs | Nenhuma |
| Relatórios | pages/reports.js | Vendas, formas de pagamento | domain/catalog.js |
| WhatsApp/IA | pages/whatsapp.js | Status da IA, simulação | Nenhuma |

---

## 4. Configuração (src/config/)

| Módulo | Arquivo | Responsabilidade |
|--------|---------|-----------------|
| Papéis | roles.js | Papéis, permissões, rótulos |
| Pagamento | payment.js | Formas de pagamento, regras |
| Mensagens | messages.js | Mensagens padronizadas, prompt do sistema |

---

## 5. Módulos Compartilhados do Supabase (supabase/functions/_shared/)

| Módulo | Arquivo | Responsabilidade | Status |
|--------|---------|-----------------|--------|
| Orquestrador | orchestrator.js | Interpretação de turnos conversacionais | Ativo |
| Carrinho | cart.js | Carrinho conversacional (duplicado com application/cart.js) | A refatorar |
| Agente | agent.js | Aplicação de operações (duplicado com application/cart.js) | A refatorar |
| Conversação | conversation.js | Diálogo social, políticas, informações | Ativo |
| Autonomia | autonomy.js | Limites de autonomia IA | Ativo |
| Integrações | integrations.js | Provedores de IA, webhook, preparação de pedido | Ativo |
| Core | core.js | Lógica de negócio compartilhada (duplicado com src/domain/) | A refatorar |
| Dialogue Eval | dialogue-eval.js | Avaliação de diálogo isolado | Ativo |
| Escolhas | choices.js | Escolhas de produtos | Ativo |
| Comum | common.js | Utilitários comuns | Ativo |

---

## 6. Status de Refatoração

| Módulo | Status | Observações |
|--------|--------|-------------|
| src/domain/catalog.js | ✅ Concluído | Extraído de core.js |
| src/domain/tables.js | ✅ Concluído | Extraído de core.js |
| src/domain/orders.js | ✅ Concluído | Extraído de core.js |
| src/domain/cash.js | ✅ Concluído | Extraído de core.js |
| src/domain/delivery.js | ✅ Concluído | Extraído de core.js |
| src/domain/users.js | ✅ Concluído | Extraído de core.js |
| src/domain/print.js | ✅ Concluído | Extraído de core.js |
| src/domain/settings.js | ✅ Concluído | Extraído de core.js |
| src/domain/conversations.js | ✅ Concluído | Extraído de core.js |
| src/domain/audit.js | ✅ Concluído | Extraído de core.js |
| src/application/cart.js | ✅ Concluído | Unificação parcial |
| core.js | ✅ Refatorado | Delegates para domain modules |
| src/application/checkout.js | ⏳ Pendente | Não iniciado |
| src/application/whatsapp.js | ⏳ Pendente | Não iniciado |
| src/application/ai.js | ⏳ Pendente | Não iniciado |
| supabase/functions/_shared/ | ⏳ Pendente | Duplicações a eliminar |
