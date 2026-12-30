# GUIA DE ORGANIZAÇÃO E PADRÕES — Pizza Flow

**Versão:** 1.0  
**Data:** 29/12/2026  
**Fase:** FASE 6 — Governança e manutenção

---

## 1. Princípios de Design

| Princípio | Descrição |
|-----------|-----------|
| Separação de camadas | Interface (UI), Aplicação (use cases), Domínio (regras de negócio), Infraestrutura (banco, APIs externas) |
| Um arquivo = uma responsabilidade | Cada módulo tem uma responsabilidade bem definida |
| Contratos explícitos | APIs internas com tipos e validação bem definidos |
| Sem lógica duplicada | Regras de negócio existem em um único local |
| Sem over-engineering | Não criar abstrações desnecessárias para o tamanho do projeto |
| Preservação de contratos | APIs, banco de dados e integrações existentes são mantidos |
| Testabilidade | Cada módulo pode ser testado isoladamente |

---

## 2. Nomenclatura

| Elemento | Padrão | Exemplo |
|----------|--------|---------|
| Arquivos de domínio | kebab-case | `catalog.js`, `orders.js` |
| Funções | camelCase | `validateProduct()`, `calculatePrice()` |
| Constantes | UPPER_SNAKE_CASE | `MAX_ITEMS_PER_CART`, `PAYMENT_METHODS` |
| Classes | PascalCase | `ValidationError`, `NotFoundError` |
| Variáveis de estado | camelCase | `currentOrder`, `cartItems` |
| Tabelas banco | `pf_` prefixo | `pf_products`, `pf_orders` |
| Colunas banco | snake_case | `created_at`, `updated_at` |
| Funções RPC | `pf_` prefixo | `pf_open_shift`, `pf_add_item` |
| Arquivos de teste | kebab-case.test.js | `catalog.test.js`, `orders.test.js` |

---

## 3. Estrutura de um Módulo de Domínio

```javascript
// ============================================================================
// src/domain/meu-modulo.js
// Descrição do módulo
// ============================================================================

// Exportar funções puras
export function minhaFuncao(estado, parametros) {
  // Validação pura, sem dependência de UI ou infra
  // Não modifica estado in-place (retorna novo estado ou modifica cópia)
  // Throw Error para regras de negócio violadas
}

// Exportar constantes
export const MINHA_CONSTANTE = "valor";

// Exportar tipos/rótulos
export const ROTULOS = { admin: "Administrador" };
```

---

## 4. Estrutura de uma Página de Interface

```javascript
// ============================================================================
// src/interface/pages/minha-pagina.js
// Descrição da página
// ============================================================================

export function render(state, actor, actions) {
  // Recebe estado, ator e funções de ação
  // Retorna HTML string
  // Não acessa variáveis globais
  // Não chama APIs diretamente (usa actions fornecidas)
  return `...`;
}
```

---

## 5. Estrutura de um Teste Unitário

```javascript
// ============================================================================
// tests/unit/meu-modulo.test.js
// Testes unitários para o domínio de X
// ============================================================================

import test from "node:test";
import assert from "node:assert/strict";
import { minhaFuncao } from "../../src/domain/meu-modulo.js";

test("nome do teste", () => {
  const resultado = minhaFuncao(...);
  assert.equal(resultado, esperado);
});
```

---

## 6. Regras de Commit

| Regra | Descrição |
|-------|-----------|
| Uma responsabilidade por commit | Não misture mudanças não relacionadas |
| Mensagem no formato convencional | `feat:`, `fix:`, `refactor:`, `docs:`, `test:`, `chore:` |
| Referenciar task do MASTER-PLAN | Exemplo: `(FASE 5 T-029)` |
| Testes devem passar | Execute `npm test` antes de commitar |
| Não commitar secrets | Nunca comite chaves de API, tokens, senhas |

---

## 7. Regras de Pull Request

| Regra | Descrição |
|-------|-----------|
| Branch de desenvolvimento | Trabalhar em `feat/ai-autonomous-tool-loop-20261228`; manter PR #42 em draft até auditoria e validação completas |
| Não promover sem autorização | Não fazer merge, publicar nem aplicar migrations de produção sem validação e autorização explícita |
| Testes devem passar | `npm test` deve passar com 100% |
| Sintaxe válida | `node --check` em todos os arquivos .js |
| Documentação atualizada | Atualizar docs/ se houver mudança de arquitetura |

---

## 8. Fluxo de Desenvolvimento

1. Identificar arquivos envolvidos (usar docs/modules/catalogo-modulos.md)
2. Registrar comportamento anterior (antes de modificar)
3. Implementar a mudança
4. Executar testes (`npm test`)
5. Comparar resultados (antes vs depois)
6. Verificar regressões
7. Atualizar documentação
8. Marcar task como concluída no MASTER-PLAN.md
9. Commit com mensagem descritiva
10. Push para branch `feat/ai-autonomous-tool-loop-20261228`

---

## 9. Proibido

- ❌ Remover funcionalidades simplesmente porque parecem desnecessárias
- ❌ Alterar regras de negócio sem identificar e documentar o comportamento atual
- ❌ Substituir integrações existentes sem justificativa técnica
- ❌ Criar abstrações desnecessárias
- ❌ Transformar arquitetura funcional em excessivamente complexa
- ❌ Espalhar mesma responsabilidade por vários módulos
- ❌ Duplicar serviços, funções ou regras que já existem
- ❌ Alterar contratos de APIs, banco de dados e integrações
- ❌ Fazer alterações massivas sem dividir em etapas
- ❌ Considerar funcionalidade preservada apenas porque a interface continua aparecendo
- ❌ Inventar informações sobre o sistema sem investigar o código real
