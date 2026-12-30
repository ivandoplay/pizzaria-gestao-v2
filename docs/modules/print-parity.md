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
- CI no head `1ce06feea70e6b8ef04b32c737266238cf5ab676` passou: 64 testes unitários, 480 testes completos, build e validação Python do agente.
- Teste SQL transacional no Supabase principal cobriu claim, lease expirado → `uncertain`, ack de falha → `uncertain`, ack de sucesso → `spooled`; todos os dados foram revertidos.

## Pendências

1. Validar agente em Windows real com a impressora USB configurada.
2. Testar desconexão antes, durante e depois de `WritePrinter`; não duplicar impressão incerta.
3. Testar lease expirado e recuperação de trabalho reivindicado em cenário físico integrado.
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
- [x] Lógica SQL de lease expirado e ack de sucesso/falha validada em transação revertida; falha física real continua pendente.
- [x] Auditoria visual e browser mobile passaram no commit `b790d63c89b6d4d3d98bc2117ad48d885b3f356b`; a UI de impressão não mudou depois desse commit.

## Observação operacional no banco principal — 2026-12-30

- Há 11 trabalhos em `pending` (10 de cozinha e 1 pré-conta), criados entre 25 e 28/12/2026. Não foram reivindicados, editados ou removidos.
- Não existe atualmente perfil `print_agent` em `pf_profiles`; por isso não há identidade de agente registrada que possa usar `pf_print_claim`/`pf_print_ack`.
- Não criar perfil nem alterar a fila sem credenciais, impressora e janela de homologação autorizadas pelo coordenador.
