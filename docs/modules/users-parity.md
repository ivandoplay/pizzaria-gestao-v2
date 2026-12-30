# Auditoria do módulo — Usuários e equipe

**Branch:** `feat/ai-autonomous-tool-loop-20261228`  
**Escopo:** runtime `app.js`, renderizador extraído, domínio e endpoint administrativo.

## Runtime atual

- Lista usuários com busca por nome, login e perfil.
- Filtro por perfil: todos, administrador, caixa, garçom, entregador e agente de impressão.
- Indicadores de ativos, inativos e administradores ativos.
- Edição de nome/perfil e ativação/desativação para usuários não administradores.
- Cadastro cloud cria usuário Auth com senha inicial e perfil associado; modo demo usa dados locais sem autenticação.
- Conta administrativa é protegida na interface e no domínio.

## Achados confirmados

1. O renderizador extraído era incompleto: não tinha busca, filtro, cadastro nem indicadores.
2. Nome, login e papel eram interpolados sem escaping, criando risco de injeção de HTML ao renderizar dados dinâmicos.
3. O domínio local aceitava nome contendo apenas espaços e não limitava seu tamanho, embora a interface e o backend cloud limitassem a 120 caracteres.
4. O endpoint cloud `createUser` aceita `print_agent`; o domínio local `VALID_ROLES` não aceita esse papel. O formulário demo também omite esse papel. Essa diferença é intencional no caminho demo/cloud, mas deve permanecer documentada.
5. A edição de perfil impede mudar de/para `print_agent` e impede mudar perfil de entregador com entrega em andamento.
6. A desativação de entregador com entrega em andamento não tem proteção equivalente. Isso pode impedir o acesso do responsável à entrega; regra operacional precisa de validação do gerente antes de alterar.

## Correções desta etapa

- Renderizador extraído ampliado e integrado ao router com indicadores, busca, filtro, cadastro e ações de editar/ativar/desativar.
- Conteúdo dinâmico escapado.
- IDs `adminSearch` e `userFilter` preservam os listeners existentes.
- Domínio local normaliza nome e exige de 1 a 120 caracteres.
- Testes dedicados cobrem renderização, filtros, escaping, perfil de impressão e validação de nome.

## Bloqueios antes da integração

- Testar a política de desativação de entregador com pedido em andamento.
- Integrar o renderizador ao router apenas depois de cobertura de fluxo e regressão.
- Preservar o formulário cloud, que cria credenciais no Supabase Auth; a página não deve manipular senha diretamente.
- Validar visual desktop/mobile após integração.

## Critérios de aceite

- [ ] Busca e filtro mantêm o estado ao re-renderizar.
- [ ] Administrador protegido não pode ser editado/desativado.
- [ ] Usuário atual não pode ser editado/desativado.
- [ ] Agente de impressão mantém restrições de perfil.
- [ ] Criação cloud continua usando endpoint autenticado e senha mínima de 12 caracteres.
- [ ] Dados dinâmicos são escapados.
- [x] Desativação não deixa entregas em andamento sem responsável; bloqueio no domínio local e na função SQL.
- [x] Aviso acessível explica o bloqueio e identifica as entregas em andamento.
- [ ] Regressão de autenticação, impressão, delivery e permissões aprovada.
