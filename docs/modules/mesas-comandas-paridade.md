# Auditoria de paridade — Mesas e comandas

**Data:** 29/12/2026  
**Branch:** `feat/ai-autonomous-tool-loop-20261228`  
**Estado:** diagnóstico concluído; migração para o módulo novo ainda não autorizada tecnicamente por falta de paridade.

## Implementação em uso

A tela atual permanece dentro de `app.js`. Ela possui dois contextos:

1. Mapa de mesas, com filtro Todas/Ocupadas/Livres.
2. Detalhe da mesa/comanda, com itens, total, envio de pendentes, pré-conta, recebimento/divisão, novo pedido e cancelamentos.

O fluxo de pedido também usa `tableMode`, `cart`, `cartOrderId`, `batchUncertain`, `pendingSalon` e operações assíncronas. Essas variáveis protegem contra troca de mesa durante uma operação, repetição de envio e perda de carrinho.

## Módulo extraído

`src/interface/pages/tables.js` atualmente renderiza apenas um mapa simplificado:
- totais de mesas ocupadas e livres;
- botões de filtro;
- cartões que disparam `tableSelect`.

O módulo não implementa o detalhe da comanda nem consome o argumento `actions`. Também não reflete o filtro selecionado na lista: chama `filterTables(state, "all")` independentemente do filtro clicado.

## Matriz de paridade

| Recurso | Runtime atual | Módulo extraído |
|---|---|---|
| Mapa de mesas | Sim | Parcial |
| Filtro Todas/Ocupadas/Livres | Sim | Botões presentes, filtro não aplicado |
| Seleção de mesa | Sim | Ação presente |
| Detalhe da comanda | Sim | Ausente |
| Novo pedido | Sim | Ausente |
| Enviar itens pendentes | Sim | Ausente |
| Pré-conta | Sim | Ausente |
| Receber/dividir pagamento | Sim | Ausente |
| Cancelar item individual | Sim | Ausente |
| Cancelar comanda inteira com motivo | Sim | Ausente |
| Aviso de cancelamento para cozinha | Sim, pelo fluxo de domínio/backend | Ausente no módulo de interface |
| Gerenciamento de mesa (criar/editar/excluir) | Sim | Ausente |
| Proteção de operação incerta e carrinho | Sim | Ausente |

## Decisão técnica

**Não substituir o bloco atual por `tables.js` ainda.** Isso removeria fluxos operacionais essenciais da pizzaria.

A migração deve aguardar:
1. Contrato explícito de estado de interface (mesa selecionada, modo mapa/detalhe/pedido, carrinho e operação pendente).
2. Renderização equivalente do mapa e detalhe.
3. Delegação de ações sem duplicar listeners nem lógica de domínio.
4. Testes de paridade para todos os recursos da matriz.
5. Testes de regressão de estoque, caixa, impressão e cancelamento na cozinha.

## Regra de aceite

A migração só pode ser considerada concluída quando a versão modular passar pelos mesmos cenários da tela atual, inclusive os caminhos de falha e operação incerta. A simples presença do arquivo ou a renderização do mapa não é aceite suficiente.
