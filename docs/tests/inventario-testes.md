# INVENTÁRIO DE TESTES — Pizza Flow

**Versão:** 1.0  
**Data:** 29/12/2026  
**Fase:** FASE 6 — Governança e manutenção

---

## 1. Estrutura de Testes

```
tests/
├── unit/                # Testes unitários por domínio
│   ├── catalog.test.js  # Catálogo, preços, estoque, tamanhos
│   ├── orders.test.js   # Pedidos, itens, pagamentos
│   ├── cash.test.js     # Caixa, turnos, sangrias, reforços
│   ├── delivery.test.js # Delivery, zonas, motoristas
│   ├── users.test.js    # Usuários, papéis, permissões
│   └── ...
├── integration/         # Testes entre módulos (pendente)
│   └── ...
└── e2e/                 # Testes end-to-end (pendente)
    └── ...
```

---

## 2. Testes Existentes por Domínio

| Domínio | Arquivo de Teste | Status | Testes |
|---------|-----------------|--------|--------|
| Catálogo | tests/unit/catalog.test.js | ✅ Criado | defaultSizes, migrateCatalog, catalogItem, validateStockDelta, findActiveProducts, findLowStockProducts |
| Pedidos | tests/unit/orders.test.js | ✅ Criado | add item, cancel item, pay order validation, pay order success, create delivery |
| Caixa | tests/unit/cash.test.js | ✅ Criado | open shift, close shift difference, cash move |
| Delivery | tests/unit/delivery.test.js | ✅ Criado | create delivery with zone fee, dispatch assigns driver, delivered records payment |
| Usuários | tests/unit/users.test.js | ✅ Criado | create user, reject duplicate login, toggle user, cannot deactivate admin |
| WhatsApp/IA | test/dialogue-eval.test.js | ✅ Existente | Avaliação de diálogo |
| WhatsApp/IA | test/ai-autonomy.test.js | ✅ Existente | Autonomia da IA |
| WhatsApp/IA | test/nvidia-reasoning-policy.test.js | ✅ Existente | Política de raciocínio NVIDIA |
| Carrinho | test/cart.test.js | ✅ Existente | Lógica do carrinho (tem erro de sintaxe pré-existente) |
| Core | test/core.test.js | ✅ Existente | meio a meio, estoque/cancelamento/envio/pagamento/turno, delivery/troco/acesso |

---

## 3. Testes Faltando (Backlog)

| Domínio | Arquivo | Prioridade | Descrição |
|---------|---------|------------|-----------|
| Impressão | tests/unit/print.test.js | P2 | Testar markPrintJobManual, jobs incertos |
| Configurações | tests/unit/settings.test.js | P2 | Testar upsertZone, upsertPizzaSize, setAIPolicy |
| Conversas | tests/unit/conversations.test.js | P2 | Testar createConversation, toggleConversationPause |
| Auditoria | tests/unit/audit.test.js | P2 | Testar pushAudit, getAudit |
| Integração WhatsApp | tests/integration/whatsapp-flow.test.js | P1 | Fluxo completo: mensagem → IA → carrinho → confirmação → pedido |
| Integração Pedido-Pagamento | tests/integration/order-payment.test.js | P1 | Fluxo completo: cardápio → carrinho → checkout → confirmação |
| E2E Completo | tests/e2e/full-order.e2e.test.js | P1 | Teste end-to-end do fluxo de venda |

---

## 4. Cobertura de Testes por Tipo

| Tipo | Quantidade | Cobertura |
|------|------------|-----------|
| Unitários | 6 arquivos | Domínio: catalog, orders, cash, delivery, users |
| Integração | 0 arquivos | Pendente |
| E2E | 0 arquivos | Pendente |
| Existentes (não organizados) | 35+ arquivos | test/ raiz |

---

## 5. Como Executar Testes

```bash
# Todos os testes
npm test

# Apenas testes de domínio criados
node --test tests/unit/

# Teste específico
node --test tests/unit/catalog.test.js

# Verificar sintaxe de todos os arquivos JS
node --check *.js src/**/*.js tests/**/*.js
```

---

## 6. Critérios de Qualidade

| Critério | Meta |
|----------|------|
| Testes unitários passando | 100% |
| Cobertura de domínios críticos | 100% (catalog, orders, cash, delivery, users) |
| Testes de integração | Pendente (criar) |
| Testes E2E | Pendente (criar) |
| Tempo de execução dos testes | < 30 segundos |

---

## 7. Próximos Passos

1. Criar testes de integração para fluxo WhatsApp (IA → carrinho → pedido)
2. Criar testes de integração para fluxo de pedido-pagamento
3. Criar testes E2E para fluxo completo de venda
4. Corrigir erro de sintaxe em test/cart.test.js (pré-existente)
5. Mover testes existentes de test/ para tests/unit/ conforme aplicável
