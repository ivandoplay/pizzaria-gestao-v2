# Estado técnico da modularização — auditoria de 30/12/2026

## Resumo

A modularização está em andamento e agora já possui nove páginas integradas ao router principal: Visão Geral, Mesas e comandas, Caixa, Cardápio, Estoque, Delivery, Usuários, Impressão e Relatórios. A migração continua gradual; as páginas ainda não integradas permanecem no runtime legado para evitar perda de comportamento.

`app.js` continua concentrando roteamento, handlers de interação, modais, carrinho e parte relevante da lógica de interface. A extração de páginas não significa que o monólito foi eliminado.

## Páginas e integração

| Página | Estado | Observações |
|---|---|---|
| Visão Geral | Integrada | Renderizador modular ativo |
| Delivery | Integrada parcialmente | Lista e ações usam módulo; criação/carrinho e parte do fluxo permanecem no app |
| Usuários | Integrada | Busca, filtro, cadastro, edição, ativação e proteção de entregador |
| Impressão | Integrada | Busca, filtros, estados, prévia e segunda via; agente físico continua separado |
| Relatórios | Integrada | Período, indicadores, pagamentos, entregadores, repasses, cancelamentos e exportação |
| Mesas e comandas | Integrada parcialmente | Mapa e detalhe usam módulo; modo de pedido/carrinho permanece no runtime central |
| Caixa | Integrada | Abertura, sangria, reforço, fechamento, resumo e histórico usam módulo; handlers centrais preservados |
| Cardápio | Integrado | Filtros, busca, produtos, tamanhos e preços por tamanho usam renderizador modular |
| Estoque | Integrado | Filtros, busca, saldos, histórico e ações de movimentação/edição usam renderizador modular |
| WhatsApp e IA | Não integrado | Renderizador extraído é incompleto; manter runtime atual até paridade e decisões de produto com o gerente |

## Evidências técnicas

- `src/interface/pages/` contém dez módulos de página.
- `app.js` importa atualmente os renderizadores de dashboard, tables, cash, catalog, stock, delivery, users, print e reports.
- As ações continuam delegadas aos handlers globais do app. Os módulos de página não devem criar mutações paralelas.
- `src/domain/` contém regras extraídas para catálogo, pedidos, caixa, delivery, mesas, usuários, impressão, configurações, conversas e auditoria.
- `src/application/cart.js` contém parte da lógica de aplicação. A apresentação do catálogo/carrinho de salão e delivery foi extraída para `src/interface/pages/order-builder.js`; o estado único do carrinho, validação de estoque, montagem de pizza, idempotência e handlers continuam em `app.js`.
- A função de renderização de Impressão foi corrigida para usar o timestamp `at` do snapshot, escapar dados e preservar visualizar/segunda via.
- Relatórios foram extraídos com paridade dos indicadores e ações existentes; o histórico agora inclui cancelamento de item, comanda inteira e delivery.
- O renderizador de Delivery está ativo e compartilha o construtor de pedido/carrinho extraído em `order-builder.js`. Estado e mutações permanecem centralizados para evitar duplicação. A interface respeita a regra do banco: cancelamento só para retirada/consumo local; entrega por motoboy segue despacho/falha/nova tentativa.
- O renderizador de Caixa já está ativo; as ações de sangria/reforço usam `data-id`, conforme o contrato do listener global.
- Os módulos de Mesas, Caixa, Cardápio e Estoque já estão integrados em rotas modulares; o modo de pedido/carrinho de Mesas e parte da criação de Delivery continuam no runtime central.

## Validação atual

- CI mais recente após a implementação dos rótulos de modalidade nos tickets: **452 testes Node aprovados, 0 falhas** (Pizza Flow CI, run 1904).
- Pizza Flow validation (run 715) também concluiu com sucesso: type-check das Edge Functions, testes Deno do webhook, build e isolamento do preview.
- Auditoria visual: run 416 aprovado em 320×568, 390×844, 768×1024 e 1280×800; 33 capturas por viewport, sem overflow horizontal ou erros JS não tratados.
- Smoke mobile browser: run 648 aprovado após as alterações do ticket; fluxo de navegador móvel concluído sem falhas.
- A sequência `202612290003` + `202612300001` + `202612300002` + `202612300003` foi executada em uma única transação de validação no projeto Supabase conectado e revertida com `ROLLBACK`. A transação confirmou a proteção de origem, a associação WhatsApp, a restrição local-only, os rótulos `CONSUMO NO LOCAL`, `RETIRADA · BALCÃO`, `ENTREGA · Endereço:` e `ENTREGA` para delivery manual, além dos avisos de cancelamento de item e comanda. Nenhuma alteração persistiu.
- Durante essa validação, a migration `202612300001` foi ajustada: a proteção de item WhatsApp agora localiza o ponto de inserção sem depender de espaçamento exato na definição SQL existente. A cadeia completa foi reexecutada com sucesso após a correção.
- Nenhuma migration nova foi aplicada em produção. A impressão física ainda depende de homologação com impressora USB Windows.
- Smoke real NVIDIA/OpenRouter/Kilo não foi aprovado: os testes automatizados usam mocks; credenciais e chamadas autenticadas reais ainda não foram homologadas.

## Próximos passos

1. Manter a regressão visual/mobile como gate para alterações futuras.
2. Finalizar a paridade de Delivery, incluindo criação/carrinho, estados de fulfillment e a decisão de aviso à cozinha no cancelamento, sem duplicar handlers.
3. Completar extração do carrinho de Mesas sem duplicar o estado/handler; auditar regressões entre Mesas e Caixa, pois compartilham pedido, recebimento e impressão.
4. Homologar cadastro/edição de produtos, tamanhos, preços e movimentações em ambiente isolado; as páginas já estão integradas.
5. Manter WhatsApp e IA por último; decisões sobre autonomia, fallback, privacidade e intervenção devem ser validadas com o gerente.
6. Revisar o PR #42 inteiro antes de retirar o estado draft; não fazer merge ou deploy sem autorização.

## Segurança e produção

- Alterações desta etapa estão na branch `feat/ai-autonomous-tool-loop-20261228`.
- PR #42 foi fechado sem merge em 30/12/2026; branch de desenvolvimento preservada.
- Comparação mais recente: branch `feat/ai-autonomous-tool-loop-20261228` está 551 commits à frente e 4 atrás de `main`. Os quatro commits exclusivos de `main` foram uma sequência de inclusão/remoção de `docs/modules/users-parity.md` e `test/users-page.test.js`; ambos não existem no estado final de `main` e já existem na branch feature. Não foi identificado conteúdo funcional novo a incorporar desses quatro commits, mas a divergência histórica permanece e não deve ser resolvida por merge automático.
- Nenhuma migration nova foi aplicada em produção.
- Nenhuma Edge Function nova foi publicada.
- A configuração da Evolution não foi alterada.
- A troca da função ativa, migrations em produção e merge exigem autorização explícita do gerente.


## Pedidos WhatsApp integrados a Mesas — 30/12/2026

- Adicionada ação para vincular um pedido WhatsApp confirmado a uma mesa livre pelo código original.
- A associação reutiliza o mesmo ID de pedido, preserva a origem WhatsApp, modalidade original, itens e impressão já criada; não duplica pedido nem estoque.
- Itens existentes mantêm origem WhatsApp; itens adicionados posteriormente pelo salão recebem origem salão.
- Cancelamento individual de item WhatsApp e cancelamento integral da comanda com itens WhatsApp ativos são bloqueados no domínio e no banco.
- O pf_action recebe os casos attachWhatsAppOrder e cancelSalonOrder; o snapshot retorna origem da comanda e dos itens.
- A migration passou por execução transacional de validação com rollback no schema Supabase conectado. Nenhuma alteração persistiu no banco.
- A interface e os testes estão na branch feature. CI atual passou: 452 testes Node, 0 falhas; type-check Deno, testes do webhook, build e isolamento do preview aprovados. Teste SQL funcional transacional passou para associação, retry idempotente, origem dos itens, bloqueios de cancelamento, snapshot e cálculo sem taxa de entrega. Auditoria visual e smoke mobile aprovados para o código de interface; migration e deploy continuam fora de produção.

- Regra inicial posteriormente refinada: a associação à mesa foi restringida a pedidos originalmente de retirada ou consumo no local. Delivery residencial não pode ser vinculado à mesa; a migration `202612300002_restrict_whatsapp_table_attachment_to_local_fulfillment.sql` substitui a regra anterior de conversão.


## Continuidade após o encerramento do PR — 30/12/2026

- O PR #42 está fechado e não foi integrado. O fechamento não significa que a homologação ou a publicação estejam concluídas.
- Comparação consultada entre `main` e `feat/ai-autonomous-tool-loop-20261228`: branch divergente, mais de 550 commits à frente e 4 atrás (consulta de 30/12/2026). Não executar merge automático; reconciliar e revisar o histórico antes de propor integração.
- Os workflows `Pizza Flow CI` (run 1886) e `Pizza Flow validation` (run 697), no commit de código `8e753a9e763d7519011ea4a42f8bba525cba3c40`, concluíram com sucesso. Eles validaram sintaxe, testes, build, type-check Deno, testes do webhook e isolamento do preview.
- Após essa validação, o commit `9d052d7e33b55e625a3498752b63cb700e7e9ac6` acrescentou cinco testes de unidade da Visão Geral (limite do dia de São Paulo, alertas de estoque, divisão de recebimentos, valores em aberto e restrição por perfil). Os workflows 1891 (`Pizza Flow CI`) e 702 (`Pizza Flow validation`), executados na sequência de commits da branch, concluíram com sucesso. O log da suíte completa registrou 450 testes aprovados, 0 falhas; type-check Deno, testes do webhook, isolamento do preview e build também passaram.
- A auditoria visual passou; a execução anterior do navegador móvel não foi confirmada como concluída. A homologação real NVIDIA/OpenRouter/Kilo também permanece pendente.
- Nenhuma migration foi aplicada em produção e nenhuma Edge Function foi publicada nesta continuidade. O head documental consultado é `a403faeb462dd0556338993cda484e0471a18051`.


## Auditoria visual e mobile — retomada de 30/12/2026

- A workflow `Pizza Flow Visual Audit` (run 414) concluiu com sucesso. Foram capturadas 33 telas por viewport em 320×568, 390×844, 768×1024 e 1280×800: sem overflow horizontal e sem erros JavaScript não tratados.
- A workflow `Pizza Flow Mobile Browser` (run 643) concluiu com sucesso no head de interface `ed16e5cc0ed5a0c5704f9d566fe04835751b4a44`; a etapa `test/mobile_browser.py` passou. As alterações posteriores até o head atual não modificaram `app.js` nem `src/**`, apenas documentação, migrations, testes e workflows. O run 646 citado em um registro anterior não teve seu resultado final recuperado; não usar esse run como evidência.
- Os gatilhos da auditoria visual foram ampliados para incluir `src/**` e `tests/unit/**`; os gatilhos do smoke mobile passaram a incluir `tests/unit/**`, evitando que mudanças modulares relevantes deixem de disparar essas verificações.


## Regra de modalidade refinada — 30/12/2026

- O gerente esclareceu a diferença operacional entre delivery, retirada e consumo no local: somente entrega residencial cobra taxa de entrega; retirada e consumo no salão não cobram essa taxa.
- Decisão final do gerente: não criar configuração de embalagem/apresentação por produto. O ticket identifica a modalidade e a cozinha interpreta a forma adequada de preparar, embalar ou servir.
- A associação de pedido WhatsApp a mesa foi restringida na migration `202612300002_restrict_whatsapp_table_attachment_to_local_fulfillment.sql`: somente `pickup` e `dine_in` são elegíveis. Pedido `delivery` não pode ser convertido silenciosamente em comanda de mesa.
- Teste de contrato da migration adicionado em `test/orders-origin.test.js`.
- CI após essa alteração: 451 testes Node aprovados, 0 falhas; Pizza Flow validation também passou em type-check Deno, testes do webhook, build e isolamento do preview.
- A auditoria visual da branch passou nas quatro resoluções (33 capturas por resolução). O smoke mobile também passou no run 643 para o mesmo código de interface; não houve alteração posterior em `app.js` ou `src/**`.
- Decisão final do gerente: não haverá configuração de embalagem/apresentação por produto. A modalidade deve estar explícita no ticket e a cozinha interpreta como preparar, embalar ou servir.

## Ticket da cozinha — implementação na branch (30/12/2026)

- Migration `202612300003_kitchen_ticket_fulfillment_label.sql` criada na branch de desenvolvimento.
- Tickets de novos lotes do salão passam a incluir `CONSUMO NO LOCAL`; avisos de cancelamento individual e integral também identificam a modalidade e preservam itens/motivo.
- Tickets de pedidos WhatsApp passam a usar `ENTREGA · Endereço:` ou `RETIRADA · BALCÃO`.
- Tickets de delivery criado manualmente pelo painel passam a incluir `ENTREGA`; o modo de demonstração também foi atualizado.
- Teste de contrato incluído em `test/orders-origin.test.js`.
- CI `Pizza Flow CI` (run 1904) e `Pizza Flow validation` (run 715) concluíram com sucesso; 452 testes Node passaram, 0 falhas. Type-check Deno, testes do webhook, isolamento do preview e build também passaram.
- A migration foi validada em transação SQL revertida com ROLLBACK; não foi aplicada em produção. A impressão física ainda depende de homologação com impressora USB Windows.


## Decisão do gerente — modalidade exibida no ticket (30/12/2026)

- Não implementar instruções de embalagem/apresentação por produto. A modalidade no ticket é suficiente para orientar a cozinha.
- Todo ticket deve exibir explicitamente **ENTREGA**, **RETIRADA** ou **CONSUMO NO LOCAL**.
- A cozinha interpreta a modalidade e escolhe como preparar, embalar ou servir. Taxa de entrega somente para entrega residencial.
- Próxima verificação técnica: auditar todos os pontos que geram jobs `kind='kitchen'` (salão, delivery, WhatsApp, associação à mesa) e cobrir a modalidade correta em testes de contrato/integração.
