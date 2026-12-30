# Auditoria do módulo — Usuários e equipe

**Branch:** `feat/ai-autonomous-tool-loop-20261228`  
**Escopo:** runtime, renderizador modular, domínio local, Supabase Auth, RPC administrativa e proteção de entregadores.

## Estado atual

- O renderizador modular `src/interface/pages/users.js` está integrado à rota de Usuários em `app.js` e sinaliza no cartão do entregador a quantidade de entregas `out`/`failed` pendentes.
- A tela apresenta indicadores de ativos, inativos e administradores, busca por nome/login/perfil e filtro por papel.
- O administrador pode criar acesso, editar nome/perfil e ativar/desativar usuários não administradores.
- A criação cloud usa o endpoint autenticado `pizza-flow-admin/create_user`, que cria a conta no Supabase Auth e vincula o perfil. Senha inicial mínima: 12 caracteres.
- O modo demo permanece local e não autentica nem persiste senhas.
- O perfil `print_agent` pode ser criado no cloud; sua edição fica restrita à manutenção do próprio papel. O modo demo não cria esse perfil.

## Regras de proteção

1. Administradores não podem ser editados ou desativados pelo painel.
2. O administrador não pode editar ou desativar a própria conta por essa tela.
3. Alterações de perfil usam nome e papel anteriores como precondição, evitando sobrescrever silenciosamente uma edição concorrente.
4. Não é permitido mudar de/para `print_agent`.
5. Não é permitido alterar o papel de entregador enquanto houver entrega atribuída com status `out` ou `failed`.
6. Não é permitido desativar entregador enquanto houver entrega atribuída com status `out` ou `failed`.
7. A proteção de desativação existe no domínio local, na interface e no banco. Triggers transacionais devem serializar a desativação/perda do papel de entregador com a atribuição ou reabertura de entregas; o backend continua sendo a autoridade final.

## Segurança e persistência

- `private.pf_action` exige papel `admin` para `userEdit` e `toggleUser`.
- O endpoint cloud autentica a sessão Supabase e valida papel administrativo ativo.
- A criação de usuário cloud valida nome, login, senha e papel antes de criar a conta Auth; se a vinculação do perfil falhar, tenta remover a conta recém-criada.
- O snapshot administrativo inclui login; outros papéis não recebem os logins de toda a equipe.
- A conta `print_agent` não recebe snapshot operacional e usa somente as RPCs de claim/ack da fila de impressão.

## Correções implementadas

- Renderizador modular integrado ao router.
- Busca e filtro por papel preservados pelos listeners globais.
- Conteúdo dinâmico escapado antes de renderizar HTML.
- Nome local normalizado e validado entre 1 e 120 caracteres.
- Modal de bloqueio de desativação informa o motivo, quantidade e IDs das entregas `out` ou `failed`; confirma que nenhuma alteração foi aplicada.
- Migration `202612300004_protect_pending_driver_deliveries.sql` aplicada ao projeto Supabase principal em 2026-12-30. Os triggers transacionais protegem desativação/alteração de papel e atribuição/reabertura de entrega.

## Testes

- `test/users-page.test.js`: indicadores, ações, busca/filtro, escaping, perfil de impressão e ausência de ação administrativa para papel sem permissão.
- `test/app.test.js`: integração da rota modular, preservação de busca/filtro e aviso de bloqueio.
- `test/core.test.js`: bloqueio para `out` e `failed`, bloqueio de mudança de papel com entrega `failed` e liberação após conclusão.
- Migration de proteção transacional aplicada no projeto principal; teste funcional executado dentro de transação com `ROLLBACK`, cobrindo bloqueio de desativação com `out`, bloqueio de mudança de papel com `failed` e rejeição de atribuição a perfil inativo. Nenhum dado sintético permaneceu no banco.
- CI concluído com sucesso no head `acd62803ab0a238529701f8329234714cff26756`: 64 testes unitários e 480 testes completos passaram, sem falhas. Build, validação das Edge Functions e isolamento do preview também passaram. A interface informa e bloqueia mudança de perfil enquanto houver entregas `out`/`failed`.

## Critérios de aceite

- [x] Busca e filtro mantêm estado ao re-renderizar.
- [x] Administrador protegido não pode ser editado/desativado.
- [x] Usuário atual não pode ser editado/desativado.
- [x] Agente de impressão mantém restrições de perfil.
- [x] Criação cloud continua usando endpoint autenticado e senha mínima de 12 caracteres.
- [x] Dados dinâmicos são escapados.
- [x] Domínio e interface bloqueiam desativação com entrega `out` ou `failed`; triggers do banco aplicados e validados em transação revertida.
- [x] Aviso acessível explica o bloqueio e identifica entregas pendentes.
- [x] Auditoria visual e browser mobile após o aviso de bloqueio: fluxo administrativo passou em 320×568, 390×844, 667×375 e 1280×800; sem falhas de navegação reportadas.
- [ ] Regressão real com contas Auth de cada papel em ambiente isolado; depende de contas de teste e credenciais específicas, não disponíveis nesta homologação.
