# Auditoria de paridade — Cardápio e estoque

**Data:** 29/12/2026  
**Estado:** diagnóstico inicial; módulos extraídos não estão prontos para substituir o runtime atual.

## Runtime atual

O bloco `adminCatalog(isStock)` em `app.js` concentra a tela de Cardápio e a tela de Estoque, com comportamentos distintos.

### Cardápio
- Filtros por Todos, Pizza, Bebida, Porção, Adicional e Tamanhos.
- Busca por nome/categoria.
- Cadastro de produto por ação administrativa.
- Edição de produto.
- Para pizzas, exibe preços por tamanho configurado, incluindo tamanhos inativos e aviso quando não há preço.
- Tela própria de tamanhos, com código, status, limite de sabores, pedaços, diâmetro e faixa de pessoas.
- Ações para criar/editar tamanho e produto.
- Resumo da quantidade de registros filtrados.

### Estoque
- Lista produtos com estoque controlado, incluindo produtos inativos.
- Filtros Todos, Estoque baixo, Esgotados e Inativos.
- Busca por nome/categoria.
- Contadores de produtos controlados, estoque baixo e esgotados.
- Exibe mínimo, status e quantidade atual.
- Ações de movimentação e edição de produto.
- Histórico das últimas 30 movimentações, com motivo, data, responsável, quantidade e saldo.

## Módulos extraídos

### `src/interface/pages/catalog.js`
- Lista apenas produtos ativos.
- Gera categorias automaticamente, mas não contempla a aba de tamanhos.
- Não implementa busca nem filtro selecionado.
- Não apresenta preços por tamanho para pizzas.
- Não oferece ações de cadastro ou edição.
- Insere categoria e nome do produto no HTML sem escape.
- Contém fechamento estrutural incorreto: abre `<div class="admin-tabs">` e fecha `</section>`.

### `src/interface/pages/stock.js`
- Calcula contadores simples.
- Lista produtos controlados e inclui inativos.
- Não oferece busca ou filtros de situação.
- Não apresenta histórico de movimentações.
- Não oferece movimentação nem edição.
- Insere categoria e nome do produto no HTML sem escape.
- Considera todo produto com saldo menor ou igual ao mínimo como estoque baixo, inclusive saldo zero; o runtime atual também faz isso no contador, mas separa a lista de esgotados no resumo visual.

## Decisão

**Não integrar nenhum dos dois módulos ao router ainda.** A migração eliminaria operações administrativas essenciais e, no caso do Cardápio, perderia configuração de tamanhos e preços específicos de pizza.

## Plano de paridade

1. Separar contrato de filtros e busca da renderização.
2. Preservar formulários e ações existentes, sem duplicar regras de domínio.
3. Completar cadastro/edição e preços por tamanho.
4. Completar tela de tamanhos.
5. Completar movimentação, filtros e histórico de estoque.
6. Corrigir escaping de todo conteúdo dinâmico.
7. Corrigir a estrutura HTML inválida do módulo de Cardápio.
8. Criar testes de renderização para estados vazios, categorias, preços, filtros, produtos inativos, estoque zero e histórico.
9. Fazer integração controlada apenas após paridade e regressões.

## Regra de aceite

Nenhum módulo pode substituir a tela atual enquanto não preservar as ações e informações usadas na operação diária. A existência de `render()` e a importação estática não comprovam paridade.
