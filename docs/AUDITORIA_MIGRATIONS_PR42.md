# Auditoria de migrations do PR #42

Data da auditoria: 2026-12-30

## Escopo e estado real

- Projeto Supabase consultado: `zazwnxzwfnsetkfzbual`.
- A lista de migrations aplicadas no banco termina em `20261228155639` (`pizza_flow_autonomous_lab_storage`).
- As migrations `202612290001` a `202612290004` existem na branch de desenvolvimento, mas não constam como aplicadas no banco consultado.
- Nenhuma migration foi aplicada em produção durante esta auditoria.
- As quatro migrations foram executadas em sequência dentro de uma única transação explícita e revertidas com `ROLLBACK`. A execução terminou sem erro e sem persistir alterações.

## Ajustes feitos nesta auditoria

### `202612290001_dashboard_order_date_and_delivery_cancel_guard.sql`

- A regra de cancelamento foi mantida restrita a pedidos presenciais representados por `channel='delivery'` com `fulfillment in ('pickup','dine_in')`. Entregas por motoboy não entram nesse caminho.
- O cancelamento agora bloqueia primeiro o pedido, depois os itens ativos em ordem de ID e, em seguida, todos os produtos afetados em ordem de ID antes de restaurar estoque.
- O loop de cancelamento também percorre os itens em ordem estável e com bloqueio de linha.
- A consulta do dashboard já exclui pedidos cancelados e pedidos sem itens ativos no frontend; o snapshot fornece status e contagem de itens para essa filtragem.

### `202612290002_kitchen_item_cancellation_notice.sql`

- A rotina de cancelamento individual já bloqueava pedido e item antes de atualizar estoque.
- O bloqueio de produtos agora inclui também `flavor_ids`, além do produto principal, segundo sabor e adicionais. Isso alinha a operação à ordem de bloqueios usada pelo cancelamento integral da comanda.

### `202612290004_ai_provider_failover.sql`

- A versão original tentava substituir um retorno antigo de `private.pf_snapshot()` que não correspondia à definição atualmente implantada. A função real já declara `models`, já projeta os modelos e já inclui esse campo no retorno e no cálculo de revisão. A versão original abortaria na verificação do bloco de retorno.
- A migration foi corrigida para substituir diretamente a projeção de modelos existente, incluindo NVIDIA, OpenRouter, Kilo e o modelo de áudio do Groq.
- O status do Groq foi preservado como configuração de transcrição de áudio; Groq não foi reintroduzido como motor de raciocínio.
- A projeção do snapshot continua expondo apenas nomes/IDs de modelos e indicadores de configuração, nunca valores de chaves API.
- A validação de provedor e fallback foi confrontada com a função `private.pf_action` atualmente implantada e a lista de chaves com `private.pf_config_set`.

## Teste transacional

As quatro migrations foram executadas na ordem `001 → 002 → 003 → 004`, usando as definições reais do banco consultado como base, dentro de uma transação que terminou em `ROLLBACK`.

Resultado: sem erro SQL. Isso comprova compatibilidade sintática e de precondições com o snapshot consultado naquele momento, mas não substitui testes funcionais com dados de homologação nem autorização para aplicação.

## Pontos ainda pendentes

- Testes funcionais isolados para cancelamento individual e integral, incluindo itens com múltiplos sabores e adicionais, restauração de estoque e impressão de cancelamento para a cozinha.
- Testes de indicadores com pedido criado em um dia e pago em outro, cancelamento, pedido sem itens ativos e modalidades pickup/dine-in/delivery.
- Revisão do diff completo do PR #42 contra o estado atual da `main`. O PR continua com 306 commits, 126 arquivos alterados e estado `dirty`; não está pronto para merge.
- Homologação dos provedores OpenRouter e Kilo com credenciais de teste, validando os filtros reais de privacidade e o comportamento de falha fechada. Nenhuma chamada real de provedor foi executada nesta etapa.
- Nenhuma migration ou Edge Function foi publicada em produção.

## Limites desta auditoria

- O teste `ROLLBACK` não cria registros persistentes nem marca migrations como aplicadas.
- Não foram alteradas configurações da Evolution API.
- Não foi feito deploy, merge ou promoção da branch.

## Configuração atual dos provedores no banco consultado

Leitura somente dos nomes de chaves (sem ler valores secretos) em 30/12/2026:

- Motor configurado: NVIDIA.
- Fallback configurado: NVIDIA também; como principal e secundário são iguais, o código novo não trata isso como um segundo motor.
- IA no banco: habilitada; modo de produção.
- Chaves/modelos cadastrados: NVIDIA e Groq (Groq permanece apenas para transcrição de áudio).
- Não existem nomes de chaves OpenRouter ou Kilo cadastrados no Vault consultado.
- A migration `004` ainda não foi aplicada, portanto o banco ativo ainda não aceita cadastrar OpenRouter/Kilo pela RPC atual.

O smoke test real de NVIDIA do GitHub Actions foi **pulado** porque o secret `NVIDIA_API_KEY` não estava disponível no workflow. Assim, não houve consumo de créditos de modelo nessa rodada. Nenhum teste real OpenRouter/Kilo foi executado.
