[object Object]

## 9. Modalidade no ticket da cozinha — decisão do gerente (30/12/2026)

- Todo ticket de cozinha deve identificar de forma explícita a modalidade do pedido: **ENTREGA**, **RETIRADA** ou **CONSUMO NO LOCAL**.
- A cozinha usa essa informação para decidir embalagem, preparo e apresentação. Não criar configurações por produto nem duplicar cadastro para controlar recipientes/embalagens.
- A taxa de entrega só se aplica a entrega residencial; retirada e consumo no local não recebem taxa de entrega.
- Critério de aceite: o ticket deve mostrar a modalidade correta em todos os caminhos de criação de pedido, inclusive pedido WhatsApp e pedido associado a mesa, preservando a modalidade original quando relevante.
- Implementação na branch: migration `202612300003_kitchen_ticket_fulfillment_label.sql` atualiza o ticket de novos itens do salão para incluir `CONSUMO NO LOCAL` e ajusta os rótulos dos tickets WhatsApp para `ENTREGA` e `RETIRADA`.
- Teste de contrato da migration adicionado em `test/orders-origin.test.js`; CI mais recente passou com 452 testes e zero falhas.
- Ainda pendente: validar a migration SQL funcionalmente em ambiente de homologação/transação revertida e conferir a saída em impressora física. Não aplicada em produção.
