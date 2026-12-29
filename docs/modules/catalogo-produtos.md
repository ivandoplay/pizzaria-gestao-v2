# MÓDULO: Catálogo e Produtos (T-014)

**Versão:** 1.0  
**Data:** 29/12/2026  
**Fase:** FASE 3 — Auditoria dos módulos  
**Prioridade:** P2

---

## 1. Responsabilidade Real

Gerenciar o catálogo de produtos da pizzaria: cadastro, edição, ativação/inativação, preços por tamanho (pizza), estoque, categorias (Pizza, Bebida, Porção, Adicional), tamanhos de pizza e ingredientes.

---

## 2. Arquivos Envolvidos

| Arquivo | Funções/Elementos | Responsabilidade |
|---------|------------------|-----------------|
| `core.js` | `seed()` (linha 4), `migrateCatalog()` (linha 3), `catalogItem()` (linha 11), `quote()` (linha 27), `change()` cases `product` (linha 45), `stock` (linha 46), `pizzaSize` (linha 44) | Regras de negócio de produtos, preços, estoque, tamanhos |
| `supabase/migrations/202612250001_initial.sql` | Tabela `pf_products` (linhas 12-18), políticas RLS (linhas 110-113), função `private.stock_delta()` (linhas 89-98) | Esquema do banco, controle de acesso, ajuste de estoque atômico |
| `supabase/migrations/202612260027_catalog_attributes.sql` | Atributos de catálogo | Extensões de catálogo |
| `supabase/migrations/202612260017_approved_menu_media.sql` | Mídia do cardápio aprovada | Imagens do cardápio |
| `supabase/migrations/202612270001_gallery_welcome.sql` | Tabela `pf_gallery` | Galeria de imagens |
| `supabase/functions/_shared/agent.js` | `product()` (linha 20), `validateItem()` (linha 21), `nameEvidence()` (linha 61), `patchItem()` (linha 79) | Validação de produtos para IA, evidências de nome |
| `supabase/functions/_shared/cart.js` | `catalogBrowse()` (linha 118), `catalogPrices()` (linha 155), `drinkMenu()` (linha 222), `fullMenu()` (linha 223), `catalogFacts()` (linha 452), `characteristicQuery()` (linha 494) | Consulta de catálogo para WhatsApp/IA |
| `app.js` | `adminCatalog()` (linha 66), `adminMetric()` (linha 77) | Interface de administração do catálogo |
| `server/gateway.js` | `publicState()` (linha 27) | Exposição de modelos e provedores |

---

## 3. Entradas e Saídas

### Entradas (via `change()` em core.js)
| Ação | Parâmetros | Papel necessário |
|------|-----------|-----------------|
| `product` | id, name, category, price, min, prices, control, ingredients, active | admin |
| `stock` | product, qty, reason, expectedStock, price | admin |
| `pizzaSize` | code, name, maxFlavors, active, slices, diameterCm, servesMin, servesMax | admin |

### Saídas (via consultas)
- Lista de produtos ativos com preços
- Estoque por produto
- Tamanhos de pizza disponíveis
- Preços por tamanho para pizzas

---

## 4. Regras de Negócio

| Regra | Local | Descrição |
|-------|-------|-----------|
| Categoria deve ser: Pizza, Bebida, Porção ou Adicional | `core.js:45` | Validação no cadastro |
| Preço deve ser > 0 | `core.js:45` | Validação monetária |
| Estoque não pode ser negativo | `core.js:46`, `private.stock_delta()` | Bloqueio com FOR UPDATE |
| Pizza precisa de pelo menos um sabor e tamanho | `core.js:11-26` | Validação de item |
| Máximo de sabores por tamanho respeita maxFlavors | `core.js:19-20` | Validação de combinação |
| Uma borda por pizza | `core.js:14` | Limite de extras |
| Preço esperado deve bater com preço atual | `core.js:24` | Prevenção de preço desatualizado |
| RLS: apenas admin/cash/waiter podem ler produtos | Migration linha 113 | Controle de acesso |
| Custo não é exposto (apenas colunas específicas) | Migration linhas 110-111 | Privacidade de dados |

---

## 5. Dependências

| Depende de | Por quê |
|------------|---------|
| `core.js seed()` | Estado inicial de produtos |
| `supabase/migrations/202612250001_initial.sql` | Tabela `pf_products` |
| `supabase/migrations/202612260027_catalog_attributes.sql` | Atributos estendidos |

---

## 6. Persistência

| Camada | Tabela | Operações |
|--------|--------|-----------|
| Supabase PostgreSQL | `public.pf_products` | INSERT, SELECT, UPDATE (via RPC `pf_products_read` policy) |
| Supabase PostgreSQL | `public.pf_stock_log` | Log de ajustes de estoque |
| Local (demo) | Memória (seed state) | Apenas leitura/escrita em memória |

---

## 7. Segurança

| Aspecto | Implementação |
|---------|---------------|
| RLS | Habilitado em `pf_products` |
| Políticas de leitura | admin, cash, waiter podem ler |
| Colunas expostas | id, name, category, price, stock, min_stock, active (custo oculto) |
| Ajuste de estoque | Via `private.stock_delta()` com FOR UPDATE e security definer |
| Validação de entrada | `money()` para preços, checagem de categoria |

---

## 8. Testabilidade

| Teste | Arquivo | Cobertura |
|-------|---------|-----------|
| `test/cart.test.js` | `test/` | Testa carrinho com produtos do catálogo |
| `test/core.test.js` | `test/` | Testa `change()` incluindo cases `product` e `stock` |
| Nenhum teste isolado de catálogo | — | **GAP** — não há teste dedicado apenas para catálogo/produtos |

---

## 9. Pontos de Acoplamento

| Ponto | Descrição |
|-------|-----------|
| `core.js catalogItem()` | Usado por `change("add")`, `change("delivery")`, `server/integrations.js prepareOrder()`, `server/integrations.js normalizarItemIA()` |
| `core.js stock()` | Usado por `change("add")`, `change("cancel")`, `change("delivery")` |
| `app.js adminCatalog()` | Interface de admin que chama `change()` via `api()`/`commit()` |

---

## 10. Código Morto / Abandonado

Nenhum identificado neste módulo.

---

## 11. Critérios de Conclusão da Auditoria

- [x] Responsabilidade documentada
- [x] Arquivos envolvidos mapeados
- [x] Entradas e saídas identificadas
- [x] Regras de negócio listadas com evidências
- [x] Dependências registradas
- [x] Persistência documentada
- [x] Segurança analisada
- [x] Testabilidade avaliada (GAP identificado)
- [x] Pontos de acoplamento mapeados

---

## 12. Recomendações para FASE 4/5

1. Extrair lógica de catálogo de `core.js` para `src/domain/catalog.js`
2. Criar teste isolado para catálogo/produtos (atualmente não existe)
3. Unificar `catalogBrowse()`/`catalogPrices()` em `cart.js` com lógica de `core.js`
4. Documentar contrato de API para consultas de catálogo
