# Auditoria do módulo — Cardápio

**Branch:** `feat/ai-autonomous-tool-loop-20261228`  
**Escopo:** produtos, categorias, tamanhos de pizza, preços por tamanho, ingredientes e validação de catálogo.

## Comportamento confirmado

- Categorias disponíveis: Pizza, Bebida, Porção e Adicional (bordas).
- Produtos podem ser ativados/desativados e editados sem apagar histórico de pedidos.
- Pizzas usam preços separados por tamanho ativo; bebidas, porções e adicionais usam preço unitário.
- Tamanhos configuram código, nome, máximo de sabores e atributos opcionais (pedaços, diâmetro e intervalo de pessoas).
- Ingredientes são opcionais, limitados a 40 itens de até 120 caracteres cada. O sistema não deve inferir ingredientes ou prometer ausência de alergênicos.
- Valores são armazenados em centavos inteiros.
- Produtos com estoque controlado mantêm saldo e mínimo; produtos sem controle usam `stock = null`.
- A montagem de pizza valida tamanho ativo, quantidade de sabores, disponibilidade e preço do tamanho.
- O catálogo não deve introduzir opções de embalagem/preparo por produto. A modalidade do pedido é impressa no ticket e orienta a cozinha.

## Arquitetura

- `src/interface/pages/catalog.js`: renderização de produtos, preços, categorias e tamanhos.
- `src/domain/catalog.js`: validação de itens, tamanhos, preços, categorias, dinheiro e estoque.
- `core.js`: orquestra mutações locais e validação de produto/tamanho.
- `private.pf_action`: persistência cloud e validação de operações administrativas.
- `private.pf_snapshot`: fornece produtos, preços, ingredientes e tamanhos conforme o papel autenticado.

## Cobertura existente

- `test/catalog-page.test.js`: categorias, preços por tamanho, tamanhos ativos/inativos, busca, escaping e estados vazios.
- `tests/unit/catalog.test.js`: criação de produto, estoque, tamanhos, preços, montagem de pizza e buscas.
- Migration `202612260027_catalog_attributes.sql`: adiciona atributos opcionais de tamanho e ingredientes sem preencher dados desconhecidos.

## Pontos a validar

1. Conferir paridade cloud/local para criar e editar produtos, tamanhos e preços.
2. Testar tentativa de salvar preço para tamanho inexistente/inativo e preço inválido.
3. Testar desativação de tamanho já usado em itens históricos: pedidos existentes devem preservar nome, tamanho e preço gravados.
4. Testar alteração de ingredientes e limites, mantendo a advertência de que composição não substitui controle de alergênicos.
5. Verificar concorrência de edição de preço com carrinho aberto; o backend deve rejeitar preço antigo e pedir revisão.
6. Validar responsividade com nomes longos, muitos tamanhos e produtos sem preço por algum tamanho.
7. Confirmar no banco isolado as constraints e a migration de atributos.

## Critérios de aceite

- [x] Categorias e preços são exibidos corretamente.
- [x] Busca ignora acentos e encontra a categoria de bordas.
- [x] Tamanhos podem ser ativados/desativados e guardam atributos opcionais.
- [x] Preços são centavos inteiros e validados por tamanho.
- [x] Ingredientes são opcionais e não são inventados.
- [x] Histórico de itens mantém nome/preço gravados.
- [ ] Fluxos cloud de CRUD validados com conta Auth dedicada; não criar banco/branch adicional para este teste.
- [x] Auditoria visual de todas as abas em light/dark e múltiplas larguras passou no commit `76b9a5edbbbb7f1538f6d0203c4b17c23d993b95`; não houve mudança posterior na UI deste módulo.


## Validação SQL adicional — 2026-12-30

- A RPC administrativa de catálogo foi exercitada em transação revertida: criação de produto sintético e edição de nome, preço e status ativo/inativo.
- O teste foi revertido; nenhum produto sintético permaneceu no catálogo.
- O teste cloud ponta a ponta com sessão Auth dedicada continua pendente.
