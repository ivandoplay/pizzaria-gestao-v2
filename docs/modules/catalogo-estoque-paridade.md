# Cardápio e Estoque — paridade e integração

**Atualização:** 30/12/2026  
**Branch:** `feat/ai-autonomous-tool-loop-20261228`

## Estado

Os renderizadores de Cardápio e Estoque estão integrados ao router em `app.js`. Cadastro, edição, configuração de tamanhos, preços, movimentações e persistência continuam nos handlers e regras de domínio existentes; os módulos são responsáveis pela apresentação.

## Cardápio

Arquivo: `src/interface/pages/catalog.js`

- Filtros Todos, Pizza, Bebida, Porção, Adicional/Bordas e Tamanhos.
- Busca por nome e categoria, sem diferenciar acentos.
- Produtos ativos e inativos visíveis na administração, com status explícito.
- Pizzas exibem preços por tamanho configurado, inclusive tamanhos inativos.
- A aba Tamanhos mostra código, status, limite de sabores e características conhecidas.
- Ações de criar/editar produto e tamanho preservadas.
- Conteúdo dinâmico escapado.
- Estados vazios para categoria sem resultados e ausência de tamanhos.

## Estoque

Arquivo: `src/interface/pages/stock.js`

- Lista somente produtos com controle de estoque, incluindo inativos.
- Filtros Todos, Estoque baixo, Esgotados e Inativos.
- Busca por nome/categoria, sem diferenciar acentos.
- Contadores de produtos controlados, estoque baixo e esgotados.
- Exibe mínimo, status e quantidade atual.
- Ações de movimentar e editar produto.
- Histórico das últimas 30 movimentações, em ordem decrescente, com motivo, data, responsável, quantidade e saldo.
- Conteúdo dinâmico escapado.

## Contrato de estado e eventos

- Cardápio recebe `ui.filter = catalogTab` e `ui.search = adminSearch`.
- Estoque recebe `ui.filter = stockFilter` e `ui.search = adminSearch`.
- Os campos de busca usam `id="adminSearch"`, compatível com o listener global de input.
- O filtro de estoque usa `id="stockFilter"`, compatível com o listener global de change.
- Cardápio emite `catalogTab`, `product` e `pizzaSize`.
- Estoque emite `stock` e `product`.
- O tipo de categoria adicional também é pesquisável por “Borda recheada”.
- Alterar a aba do Cardápio mantém a regra do runtime: limpa a busca.
- Não há handlers de mutação duplicados nos módulos.

## Semântica preservada

- Estoque baixo: produto ativo com saldo menor ou igual ao mínimo, incluindo saldo zero.
- Esgotados: saldo zero; o filtro também inclui produto inativo zerado, como no runtime anterior.
- O contador de esgotados considera apenas produtos ativos. Por isso, o total do filtro pode ser maior que o contador.
- Valores de preço permanecem em centavos no estado e são formatados em reais na interface.
- Preços de pizza continuam associados aos códigos de tamanho; não substituir por preço único.

## Testes

- `test/catalog-page.test.js`: categorias, busca, preços por tamanho, tamanhos ativos/inativos, produtos inativos, escaping, ações e busca sem acentos.
- `test/stock-page.test.js`: contadores, filtros, busca, histórico, escaping, ações e busca sem acentos.
- `test/app.test.js`: integração das rotas de Cardápio e Estoque.

## Pendências

- Concluir CI, auditoria visual e navegador mobile no head atual.
- Validar cadastro/edição de produto, tamanhos, preços e movimentações em ambiente isolado.
- Remover o renderizador legado `adminCatalog(isStock)` somente depois de confirmar que não existem referências e que a regressão completa permanece verde.
