# ADR-001: Decisão de Arquitetura — Separação em Camadas (Domain/Application/Infrastructure/Interface)

**Status:** PROPOSTA  
**Data:** 29/12/2026  
**Autor:** Kilo (agente de reorganização)  
**Branch:** `feat/ai-autonomous-tool-loop-20261228`

---

## 1. Contexto

O Pizza Flow atualmente tem lógica de negócio espalhada por múltiplos arquivos:
- `core.js` (função `change()` com 30+ cases em um switch gigante)
- `app.js` (~500+ linhas, todas as páginas em um arquivo)
- `server/gateway.js` (lógica duplicada com core.js)
- `supabase/functions/_shared/` (12 arquivos com responsabilidades sobrepostas)

Isso dificulta a manutenção, teste e evolução do sistema.

---

## 2. Decisão

Adotar uma separação em camadas:
- **src/domain/** — Regras de negócio puras (catalog, orders, cash, delivery, users, print, tables, audit)
- **src/application/** — Casos de uso (cart, checkout, whatsapp, ai)
- **src/infrastructure/** — Clientes de tecnologia externa (supabase, evolution, providers, storage)
- **src/interface/** — Apresentação (app.js router, pages/ por página, components/)

---

## 3. Alternativas Consideradas

| Alternativa | Prós | Contras | Por que rejeitada |
|-------------|------|---------|-------------------|
| Manter estrutura atual | Nenhuma mudança necessária | Problemas de manutenção não resolvidos | Não atende ao objetivo da reorganização |
| Arquitetura hexagonal completa | Separação máxima de responsabilidades | Over-engineering para o tamanho do projeto | Muito complexo para um sistema de pizzaria |
| Microsserviços | Isolamento total | Complexidade operacional excessiva | Não justificado para o escopo do projeto |
| Separação em 4 camadas (proposta) | Equilibrado, simples, testável | Requer trabalho de migração | **Selecionada** |

---

## 4. Consequências

### Positivas
- Cada arquivo tem uma responsabilidade clara
- Lógica de negócio testável isoladamente
- Sem duplicação de código
- Fácil de localizar funcionalidades
- Desenvolvimento paralelo possível

### Negativas
- Trabalho inicial de migração
- Risco de regressão durante a extração
- Necessidade de manter compatibilidade durante transição

---

## 5. Próximos Passos

1. Criar estrutura de pastas `src/`, `tests/`
2. Extrair `src/domain/catalog.js` primeiro (menor dependência)
3. Extrair domínios restantes em ordem de dependência
4. Extrair camada de aplicação
5. Extrair camada de interface
6. Remover arquivos antigos após confirmação
