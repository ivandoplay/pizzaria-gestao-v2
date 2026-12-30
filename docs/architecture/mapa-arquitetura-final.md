# MAPA DA ARQUITETURA FINAL — Pizza Flow

**Versão:** 1.0  
**Data:** 29/12/2026  
**Fase:** FASE 6 — Governança e manutenção

---

## 1. Visão Geral da Arquitetura Final

```
┌─────────────────────────────────────────────────────────────────────────┐
│                         CLIENTE (navegador)                             │
│                    index.html + app.js + style.css                      │
│                    (SPA, renderização no cliente)                       │
└────────────────┬────────────────────────────────────────────────────────┘
                 │ modo cloud (produção)    │ modo laboratório (Node.js)
                 ▼                          ▼
┌─────────────────────────┐   ┌─────────────────────────────────────────┐
│     SUPABASE (produção) │   │   NODE.JS GATEWAY (laboratório)        │
│                         │   │                                         │
│  • Auth (usuários)      │   │   server/gateway.js                     │
│  • PostgreSQL (banco)   │   │   server/integrations.js                │
│  • Edge Functions (Deno)│   │   server/static.js                      │
│  • Storage (imagens)    │   │   src/domain/ (regras de negócio)       │
│  • Regras RLS           │   │   src/application/ (casos de uso)       │
└─────────────────────────┘   └─────────────────────────────────────────┘
                 │                          │
                 ▼                          ▼
┌─────────────────────────┐   ┌─────────────────────────────────────────┐
│  Integrações externas   │   │  Integrações externas                   │
│  • Evolution API (WhatsApp)│ │  • Evolution API (WhatsApp)           │
│  • NVIDIA (motor IA)    │   │  • NVIDIA (motor IA)                    │
│  • OpenRouter (motor IA)│   │  • OpenRouter (motor IA)                │
│  • Kilo (motor IA)      │   │  • Kilo (motor IA)                      │
└─────────────────────────┘   └─────────────────────────────────────────┘
```

---

## 2. Organização de Pastas

```
pizzaria-gestao-v2/
├── src/
│   ├── domain/              # Regras de negócio puras
│   │   ├── catalog.js       # Produtos, categorias, preços, estoque
│   │   ├── orders.js        # Pedidos, itens, pagamentos
│   │   ├── cash.js          # Caixa, turnos, sangrias, reforços
│   │   ├── delivery.js      # Delivery, zonas, motoristas
│   │   ├── tables.js        # Mesas, comandas
│   │   ├── users.js         # Usuários, papéis, permissões
│   │   ├── print.js         # Fila de impressão
│   │   ├── settings.js      # Configurações, zonas, tamanhos, IA
│   │   ├── conversations.js # Conversas WhatsApp
│   │   └── audit.js         # Log de auditoria
│   ├── application/         # Casos de uso
│   │   └── cart.js          # Carrinho conversacional (unificado)
│   ├── infrastructure/      # Adaptação para tecnologias externas
│   ├── interface/           # Camada de apresentação
│   │   ├── app.js           # Router principal
│   │   ├── pages/           # Um arquivo por página
│   │   │   ├── dashboard.js
│   │   │   ├── tables.js
│   │   │   ├── cash.js
│   │   │   ├── catalog.js
│   │   │   ├── stock.js
│   │   │   ├── delivery.js
│   │   │   ├── whatsapp.js
│   │   │   ├── users.js
│   │   │   ├── print.js
│   │   │   └── reports.js
│   │   └── components/      # Componentes reutilizáveis
│   └── config/              # Constantes e configurações
│       ├── roles.js         # Papéis e permissões
│       ├── payment.js       # Formas de pagamento
│       └── messages.js      # Mensagens padronizadas
├── supabase/
│   ├── migrations/          # SQL (39 arquivos existentes)
│   ├── schema.sql           # Esquema consolidado (pendente)
│   ├── functions/           # Edge Functions (4 funções)
│   └── _shared/             # Módulos compartilhados (a refatorar)
├── tests/
│   ├── unit/                # Testes por domínio
│   │   ├── catalog.test.js
│   │   ├── orders.test.js
│   │   ├── cash.test.js
│   │   ├── delivery.test.js
│   │   └── users.test.js
│   ├── integration/         # (pendente)
│   └── e2e/                 # (pendente)
├── docs/
│   ├── architecture/        # MASTER-PLAN, mapa, problemas, arquitetura-alvo
│   ├── modules/             # Catálogo de módulos (7 arquivos)
│   ├── integrations/        # (pendente)
│   ├── tests/               # (pendente)
│   └── decisions/           # ADRs (ADR-001)
├── index.html
├── app.js                   # Mantido durante transição
├── core.js                  # Camada de orquestração (refatorado)
├── cloud.js                 # Mantido durante transição
├── style.css                # Mantido
├── package.json
├── wrangler.jsonc
└── README.md
```

---

## 3. Fluxo de Dados

```
Interface (app.js)
    │
    ▼
Application (cart.js)
    │
    ▼
Domain (catalog.js, orders.js, cash.js, delivery.js, users.js, ...)
    │
    ▼
Infrastructure (Supabase, Evolution API, NVIDIA/Gemini/Groq)
    │
    ▼
Banco de dados / APIs externas
```

**Regra:** Interface nunca chama Domain diretamente. Sempre via Application. Domain não conhece Application nem Interface.

---

## 4. Contratos de API Interna

| Módulo | Função | Entrada | Saída |
|--------|--------|---------|-------|
| catalog.js | catalogItem(state, spec) | estado + especificação | item validado |
| catalog.js | quote(state, cart) | estado + carrinho | orçamento |
| orders.js | addItemToTable(state, actor, tableId, spec) | estado + ator + mesa + item | estado atualizado |
| orders.js | payOrder(state, actor, tableId, payments) | estado + ator + mesa + pagamentos | estado atualizado |
| cash.js | openShift(state, actor, initial) | estado + ator + valor | estado atualizado |
| cash.js | closeShift(state, actor, counted) | estado + ator + valor contado | estado atualizado |
| delivery.js | createDelivery(state, actor, payload) | estado + ator + payload | estado atualizado |
| users.js | createUser(state, actor, p) | estado + ator + dados | estado atualizado |
| users.js | toggleUser(state, actor, userId) | estado + ator + id | estado atualizado |

---

## 5. Regras de Segurança

| Camada | Implementação |
|--------|---------------|
| Frontend | Validação de entrada, sanitização (esc), escape de HTML |
| Domain | Validação de regras de negócio, checagem de permissões |
| Core.js | Verificação de papel (allow), validação de estado |
| Supabase | RLS em todas as tabelas públicas, funções security definer |
| Edge Functions | Verificação de JWT, secrets de API |

---

## 6. Próximos Passos da Governança

- [ ] Consolidar supabase/migrations em schema.sql único
- [ ] Criar docs/integrations/mapa-integracoes.md
- [ ] Criar docs/tests/inventario-testes.md
- [ ] Criar docs/architecture/fluxos-criticos.md
- [ ] Criar ADRs adicionais para decisões futuras
