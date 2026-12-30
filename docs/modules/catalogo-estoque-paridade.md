# Auditoria de paridade — Cardápio e estoque

**Data:** 29/12/2026  
**Estado:** renderizadores integrados ao router em 30/12/2026; filtros, busca e ações usam os handlers existentes.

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


## Implementação da paridade — atualização

**Estado:** renderizadores extraídos ampliados; ainda não integrados ao router.

### Cardápio — implementado no módulo extraído
- Filtros por Todos, Pizza, Bebida, Porção, Bordas e Tamanhos.
- Busca por nome/categoria.
- Produtos ativos e inativos permanecem visíveis na administração, com status explícito.
- Preços por tamanho são apresentados para pizzas, incluindo tamanhos inativos cadastrados.
- Tela de tamanhos mostra limite de sabores e características conhecidas, com ação de edição.
- Ações de cadastro/edição de produto e tamanho preservadas por identificadores de ação.
- Conteúdo dinâmico escapado antes da renderização.
- Estados vazios para categorias sem resultados e ausência de tamanhos.

### Estoque — implementado no módulo extraído
- Contadores de produtos controlados, estoque baixo e esgotados.
- Filtros Todos, Estoque baixo, Esgotados e Inativos.
- Busca por nome/categoria.
- Produtos inativos continuam visíveis no filtro correspondente.
- Histórico limitado às 30 movimentações mais recentes, em ordem decrescente, com motivo, data, responsável, quantidade e saldo.
- Ações de movimentação e edição de produto preservadas.
- Conteúdo dinâmico escapado antes da renderização.
- Produtos sem controle de estoque não aparecem na lista de saldos.

### Integração e contrato de eventos\n\n- Cardápio usa `id="adminSearch"` e `data-action="catalogTab|product|pizzaSize"`, compatíveis com os listeners e handlers globais.\n- Estoque usa `id="adminSearch"`, `id="stockFilter"` e `data-action="stock|product"`.\n- A busca normaliza acentos e caixa; "agua" encontra "Água" e a categoria adicional também é pesquisável como "Borda recheada".\n- Ações de cadastro/edição/movimentação continuam no `app.js`; os módulos só renderizam.\n- O router passa `catalogTab`/`stockFilter` e a busca compartilhada `adminSearch`.\n\n### Semântica preservada
- O contador e o filtro de estoque baixo seguem a regra atual do runtime: produto ativo com saldo menor ou igual ao mínimo, incluindo saldo zero. O contador de esgotados permanece separado; por isso um produto zerado pode compor ambos os indicadores.
- O filtro **Esgotados** reproduz a semântica do runtime atual: saldo zero aparece mesmo se o produto estiver inativo; o cartão continua identificando o produto como Inativo. O filtro **Inativos** continua mostrando todos os inativos, independentemente do saldo.
- Preços permanecem em centavos no estado e são formatados em reais somente na interface.
- O domínio normaliza código e nome dos tamanhos de pizza antes de persistir, removendo espaços nas extremidades.
- Nenhuma regra de domínio ou persistência foi duplicada nos renderizadores.

### Testes adicionados
- `test/catalog-page.test.js`: categorias, busca, preços por tamanho, tamanhos ativos/inativos, produtos inativos, escaping e ação de edição.
- `test/stock-page.test.js`: contadores, filtros, busca, histórico em ordem, escaping e ações de movimentação/edição.

### Pendências antes da integração
1. Executar CI completo e corrigir eventuais regressões.
2. Definir o contrato de estado do router para `filter` e `search`, inclusive eventos de input/select sem perda de foco.
3. Confirmar no runtime que `data-action` e `data-field` encaminham para os handlers já existentes, sem criar handlers paralelos.
4. Validar desktop/mobile e os fluxos reais de cadastro, edição, preço por tamanho e movimentação.
5. Somente então considerar a integração; até lá, o runtime legado continua sendo a tela operacional.

## Contrato de integração com o router — concluído

A integração deve reutilizar o estado e os handlers existentes em `app.js`, sem criar uma segunda camada de mutação.

### Estado da interface
- Cardápio: `ui.filter = catalogTab` e `ui.search = adminSearch`.
- Estoque: `ui.filter = stockFilter` e `ui.search = adminSearch`.
- A busca administrativa permanece compartilhada, conforme o runtime atual; não criar estados paralelos sem decisão explícita.

### Ações existentes que os renderizadores emitem
- Cardápio: `catalogTab`, `product` e `pizzaSize`.
- Estoque: `stock` e `product`.
- Os identificadores enviados em `data-id` devem continuar chegando aos handlers atuais sem conversão ambígua.

### Campos e eventos
- `catalogSearch` e `stockSearch` atualizam o estado de busca compartilhado.
- `stockFilter` atualiza o filtro de estoque no evento `change`.
- O router deve aceitar os campos `data-field` dos módulos ou adaptá-los explicitamente; não presumir que os listeners atuais por `id` já os reconhecem.
- Ao re-renderizar durante a busca, preservar foco, posição do cursor e rolagem, como o runtime atual já faz para a busca administrativa.
- Trocar a categoria do Cardápio deve manter a regra atual de limpar a busca.

### Critérios para liberar a integração
1. Ligar cada módulo ao router sem alterar a tela operacional até o fim da validação.
2. Cobrir por teste os mapeamentos de estado, campos, eventos e ações.
3. Confirmar permissões administrativas no runtime e no backend.
4. Validar cadastro/edição de produto, tamanhos, preços por tamanho e movimentações de estoque em modo de demonstração.
5. Fazer regressão de mesas, pedidos, carrinho, caixa e delivery.
6. Validar desktop e mobile no build integrado.
7. Só então substituir o renderizador legado; manter plano de rollback simples.
