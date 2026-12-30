# ARQUITETURA-ALVO — Pizza Flow

**Versão:** 1.0  
**Data:** 29/12/2026  
**Fase:** FASE 4 — Arquitetura-alvo (IN_PROGRESS)  
**Branch:** `feat/ai-autonomous-tool-loop-20261228`

---

## 1. Princípios de Design

| Princípio | Descrição |
|-----------|-----------|
| **Separação de camadas** | Interface (UI), Aplicação (use cases), Domínio (regras de negócio), Infraestrutura (banco, APIs externas) |
| **Um arquivo = uma responsabilidade** | Cada módulo tem uma responsabilidade bem definida |
| **Contratos explícitos** | APIs internas com tipos e validação bem definidos |
| **Sem lógica duplicada** | Regras de negócio existem em um único local |
| **Sem over-engineering** | Não criar abstrações desnecessárias para o tamanho do projeto |
| **Preservação de contratos** | APIs, banco de dados e integrações existentes são mantidos |
| **Testabilidade** | Cada módulo pode ser testado isoladamente |

---

## 2. Organização de Pastas (Alvo)

```
pizzaria-gestao-v2/
├── src/
│   ├── domain/              # Regras de negócio puras (sem UI, sem infra)
│   │   ├── catalog.js       # Produtos, categorias, preços, estoque
│   │   ├── orders.js        # Pedidos, itens, pagamentos, fluxo de venda
│   │   ├── cash.js          # Caixa, turnos, sangrias, reforços
│   │   ├── delivery.js      # Delivery, zonas, motoristas
│   │   ├── tables.js        # Mesas, comandas
│   │   ├── users.js         # Usuários, papéis, permissões
│   │   ├── print.js         # Fila de impressão
│   │   └── audit.js         # Log de auditoria
│   ├── application/         # Casos de uso (orquestração domain + infra)
│   │   ├── cart.js          # Lógica do carrinho conversacional (unificado)
│   │   ├── checkout.js      # Finalização de pedido
│   │   ├── whatsapp.js      # Atendimento WhatsApp (webhook, estado da conversa)
│   │   └── ai.js            # Integração com provedores de IA (chat, fallback)
│   ├── infrastructure/      # Adaptação para tecnologias externas
│   │   ├── supabase/        # Cliente Supabase (RPCs, Edge Functions)
│   │   ├── evolution/       # Cliente Evolution API
│   │   ├── providers/       # Adaptadores NVIDIA, OpenRouter e Kilo; Groq apenas para transcrição
│   │   └── storage/         # Estado local (arquivo JSON, localStorage)
│   ├── interface/           # Camada de apresentação (frontend)
│   │   ├── app.js           # Router principal, inicialização, estado global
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
│   │   ├── components/      # Componentes reutilizáveis (modais, tabelas, cards)
│   │   └── styles.css       # Estilos organizados por seção
│   └── config/              # Constantes e configurações
│       ├── roles.js         # Papéis e permissões
│       ├── payment.js       # Formas de pagamento
│       └── messages.js      # Mensagens padronizadas
├── supabase/
│   ├── migrations/          # SQL (mantido, 39 arquivos existentes)
│   ├── schema.sql           # NOVO: esquema consolidado (estado final)
│   ├── functions/           # Edge Functions (mantido, 4 funções)
│   │   ├── pizza-flow-whatsapp/
│   │   ├── pizza-flow-eval/
│   │   ├── pizza-flow-admin/
│   │   └── pizza-flow-simulate/
│   └── _shared/             # Módulos compartilhados (REFATORADO)
│       ├── orchestrator.js  # Apenas interpretação (model → decisão)
│       ├── cart.js          # Apenas aplicação de operações (decisão → estado)
│       ├── conversation.js  # Apenas diálogo social e políticas
│       ├── autonomy.js      # Limites de autonomia (mantido)
│       ├── integrations.js  # Clientes de API externos
│       ├── core.js          # Lógica de negócio compartilhada
│       └── common.js        # Utilitários comuns
├── tests/
│   ├── unit/                # Testes unitários por domínio
│   │   ├── catalog.test.js
│   │   ├── orders.test.js
│   │   ├── cash.test.js
│   │   ├── delivery.test.js
│   │   ├── users.test.js
│   │   ├── print.test.js
│   │   └── cart.test.js
│   ├── integration/         # Testes entre módulos
│   │   ├── whatsapp-flow.test.js
│   │   └── order-payment.test.js
│   └── e2e/                 # Testes end-to-end
│       └── full-order.e2e.test.js
├── docs/
│   ├── architecture/        # MASTER-PLAN.md, mapa-arquitetural.md, problemas-estruturais.md
│   ├── modules/             # Catálogo de módulos (7 arquivos criados)
│   ├── integrations/        # NOVO: documentação de integrações externas
│   ├── tests/               # NOVO: estratégia e inventário de testes
│   └── decisions/           # NOVO: ADRs (Architecture Decision Records)
├── index.html
├── app.js                   # Mantido durante transição, depois substituído por src/interface/app.js
├── core.js                  # Mantido durante transição, depois substituído por src/domain/
├── cloud.js                 # Mantido durante transição
├── style.css                # Mantido, organizado por seção
├── package.json
├── wrangler.jsonc
└── README.md
```

---

## 3. Padrão de Serviços

Cada domínio em `src/domain/` segue este padrão:

```javascript
// src/domain/catalog.js — exemplo de padrão

// Estado: recebe e retorna estado (não modifica in-place)
// Regras: validações puras, sem dependência de UI ou infra
// Exportações: funções nomeadas, claramente documentadas

export function validateProduct(data) { ... }
export function calculatePrice(product, size, flavors, extras) { ... }
export function reserveStock(state, productId, quantity, reason) { ... }
export function releaseStock(state, productId, quantity, reason) { ... }
```

Cada camada de aplicação em `src/application/` segue este padrão:

```javascript
// src/application/cart.js — exemplo de padrão

// Orquestração: recebe entrada, chama domain, retorna resultado
// Validação de evidência: verifica que dados vieram da mensagem atual
// Retorno: { cart, reply, actions } — nunca modifica estado in-place
```

---

## 4. Padrão de Componentes (Frontend)

Cada página em `src/interface/pages/` segue este padrão:

```javascript
// src/interface/pages/cash.js — exemplo de padrão

export function render(state, actor, actions) {
  // Recebe estado, ator e funções de ação
  // Retorna HTML string
  // Não acessa variáveis globais
  // Não chama APIs diretamente (usa actions fornecidas)
}
```

---

## 5. Comunicação entre Módulos

```
Interface (app.js)
    │
    ▼
Application (cart.js, checkout.js, whatsapp.js, ai.js)
    │
    ▼
Domain (catalog.js, orders.js, cash.js, delivery.js, users.js, print.js, tables.js)
    │
    ▼
Infrastructure (supabase/, evolution/, providers/, storage/)
    │
    ▼
Banco de dados / APIs externas
```

**Regras de comunicação:**
- Interface nunca chama Domain diretamente (sempre via Application)
- Application nunca chama Interface (usa callbacks/actions)
- Domain nunca conhece Application ou Interface (é puro)
- Infrastructure é chamada por Application (não por Domain)

---

## 6. Tratamento de Erros

### Tipos de erro padronizados

```javascript
class ValidationError extends Error { constructor(message) { super(message); this.name = 'ValidationError'; } }
class NotFoundError extends Error { constructor(message) { super(message); this.name = 'NotFoundError'; } }
class BusinessRuleError extends Error { constructor(message) { super(message); this.name = 'BusinessRuleError'; } }
class IntegrationError extends Error { constructor(message) { super(message); this.name = 'IntegrationError'; } }
```

### Padrão de retorno

Todas as funções de domínio retornam:
- Sucesso: `{ ok: true, data: ... }`
- Falha: `{ ok: false, error: Error }`

Ou lançam exceções para erros de programação (bugs), não para regras de negócio.

---

## 7. Padronização de Nomenclatura

| Elemento | Padrão | Exemplo |
|----------|--------|---------|
| Arquivos de domínio | `kebab-case` | `catalog.js`, `orders.js` |
| Funções | `camelCase` | `validateProduct()`, `calculatePrice()` |
| Constantes | `UPPER_SNAKE_CASE` | `MAX_ITEMS_PER_CART`, `PAYMENT_METHODS` |
| Classes | `PascalCase` | `ValidationError`, `NotFoundError` |
| Variáveis de estado | `camelCase` | `currentOrder`, `cartItems` |
| Tabelas banco | `pf_` prefixo | `pf_products`, `pf_orders` |
| Colunas banco | `snake_case` | `created_at`, `updated_at` |
| Funções RPC | `pf_` prefixo | `pf_open_shift`, `pf_add_item` |
| Arquivos de teste | `kebab-case.test.js` | `catalog.test.js`, `orders.test.js` |

---

## 8. Estratégia de Testes

### Pirâmide de testes

```
        /\
       /E2E\     (poucos, fluxos críticos completos)
      /------\
     / Integ \  (médios, entre módulos)
    /----------\
   /  Unit    \ (muitos, por domínio, rápidos)
  /------------\
```

### Cobertura mínima por domínio

| Domínio | Testes unitários | Testes de integração | Testes E2E |
|---------|-----------------|---------------------|------------|
| Catálogo | ✅ | ❌ | ❌ |
| Pedidos | ✅ | ❌ | ❌ |
| Caixa | ✅ | ❌ | ❌ |
| Delivery | ✅ | ❌ | ❌ |
| Usuários | ✅ | ❌ | ❌ |
| Impressão | ✅ | ❌ | ❌ |
| WhatsApp/IA | ✅ | ✅ (fluxo completo) | ✅ (E2E crítico) |

---

## 9. Plano de Migração (Fases de Execução)

### Etapa 1: Preparação (sem quebrar nada)
- Criar estrutura de pastas `src/`, `tests/`
- Criar `src/config/` com constantes
- Criar documentação de ADRs em `docs/decisions/`

### Etapa 2: Extrair Domínio (sem alterar comportamento)
- Mover regras de `core.js` para `src/domain/` um por um
- Manter `core.js` como wrapper que delega para `src/domain/`
- Testar após cada extração

### Etapa 3: Extrair Aplicação
- Criar `src/application/cart.js` unificando `cart.js` + `agent.js`
- Criar `src/application/checkout.js`
- Criar `src/application/whatsapp.js`
- Criar `src/application/ai.js`

### Etapa 4: Extrair Interface
- Dividir `app.js` em `src/interface/pages/` (um por página)
- Criar `src/interface/components/` para componentes reutilizáveis
- Manter `app.js` como router que delega para as páginas

### Etapa 5: Extrair Infraestrutura
- Criar `src/infrastructure/supabase/`
- Criar `src/infrastructure/evolution/`
- Criar `src/infrastructure/providers/`
- Unificar clientes de API duplicados

### Etapa 6: Limpeza
- Remover `core.js` antigo (após confirmação de que `src/domain/` cobre tudo)
- Remover `app.js` antigo (após confirmação de que `src/interface/` cobre tudo)
- Remover código morto identificado na FASE 2
- Remover duplicações entre frontend e backend

### Etapa 7: Testes
- Mover testes existentes para `tests/unit/`
- Criar testes de integração em `tests/integration/`
- Criar testes E2E em `tests/e2e/`

---

## 10. Critérios de Sucesso

| Critério | Medição |
|----------|---------|
| Nenhuma funcionalidade removida | Todos os casos de `change()` ainda funcionam |
| Testes unitários passam | `npm test` → 100% verde |
| Não há lógica duplicada | Busca por strings duplicadas retorna zero |
| Cada arquivo tem < 200 linhas | Medido por `wc -l` |
| Documentação atualizada | `docs/` reflete a estrutura final |
| Build passa | `npm run build` → sucesso |
| Deploy passa | `wrangler pages deploy` → sucesso |

---

## 11. Riscos e Mitigações

| Risco | Probabilidade | Impacto | Mitigação |
|-------|--------------|---------|-----------|
| Regressão ao extrair `core.js` | Alta | Alto | Testar após cada extração, manter `core.js` como fallback até confirmação |
| Quebrar contratos de Edge Function | Média | Alto | Não alterar assinaturas de funções RPC, apenas organizar código interno |
| Perder lógica não documentada | Média | Médio | Ler todo o código antes de extrair, documentar comportamentos descobertos |
| Over-engineering | Baixa | Médio | Seguir princípios de simplicidade, não criar abstrações desnecessárias |
| Tempo insuficiente | Alta | Alto | Executar em etapas pequenas, entregar valor a cada etapa |

---

## 12. Próximos Passos Imediatos

1. Criar `docs/decisions/` com o primeiro ADR (decisão de arquitetura)
2. Criar estrutura de pastas `src/`, `tests/`
3. Iniciar FASE 5 — Execução controlada (extrair `src/domain/catalog.js` primeiro)
4. Atualizar `MASTER-PLAN.md` com status de cada task

---

*Documento gerado como parte da FASE 4 da missão de reorganização estrutural do Pizza Flow.*
