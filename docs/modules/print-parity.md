# Auditoria do módulo — Impressão

**Branch:** `feat/ai-autonomous-tool-loop-20261228`  
**Escopo:** fila de trabalhos, tickets de cozinha, pré-conta, recibos, agente USB, confirmação e reimpressão.

## Comportamento confirmado

- A fila diferencia `pending`, `claimed`, `spooled`, `uncertain` e `manual`.
- Enviar ao spooler não é apresentado como confirmação de impressão física.
- O agente Windows usa token próprio e não precisa de `service_role`.
- O agente reivindica trabalhos, envia conteúdo RAW à impressora e confirma o resultado ao backend.
- Falha após início de envio é marcada como resultado incerto, exigindo conferência física.
- Não há reimpressão automática de um trabalho incerto.
- A segunda via exige motivo e é permitida somente para estados elegíveis no cloud.
- A fila permite busca, filtro e visualização do trabalho.
- Tickets de cozinha incluem modalidade do pedido: ENTREGA, RETIRADA ou CONSUMO NO LOCAL.

## Arquitetura

- `src/interface/pages/print.js`: fila, filtros, estados e ações.
- `src/domain/print.js`: confirmação manual local.
- `print-agent/agent.py`: agente Windows, spooler e comunicação autenticada.
- `private.pf_print_claim` e `private.pf_print_ack`: reivindicação e confirmação no banco.
- A fila é persistente em `public.pf_print_jobs`; o agente não usa credenciais administrativas do banco.

## Cobertura

- `test/print-page.test.js`: estados, datas, filtros, escaping, visualização e segunda via.
- `test/app.test.js`: integração do router e ações de impressão.
- CI anterior validou sintaxe Python e integração das funções; o head atual ainda precisa de uma nova execução automatizada.

## Pendências

1. Validar agente em Windows real com a impressora USB configurada.
2. Testar desconexão antes, durante e depois de `WritePrinter`; não duplicar impressão incerta.
3. Testar lease expirado e recuperação de trabalho reivindicado.
4. Confirmar caracteres acentuados e cortes de papel em modelos suportados.
5. Validar tickets de entrega, retirada, consumo local, cancelamento individual/integral e segunda via.
6. Executar auditoria visual no desktop e celular.

## Critérios de aceite

- [x] Estados da fila são distintos e legíveis.
- [x] Trabalho incerto não é reimpresso automaticamente.
- [x] Segunda via exige motivo.
- [x] Agente não usa chave administrativa do banco.
- [x] Modalidade aparece no ticket da cozinha.
- [ ] Teste físico em Windows/impressora USB.
- [ ] Recuperação de lease e falhas reais validada.
- [x] Auditoria visual de todas as abas em light/dark e múltiplas larguras passou no commit `76b9a5edbbbb7f1538f6d0203c4b17c23d993b95`; não houve mudança posterior na UI deste módulo.
