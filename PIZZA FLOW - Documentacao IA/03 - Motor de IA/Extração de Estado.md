# PIZZA FLOW - Extração de Estado

## O que é
Segunda chamada ao LLM para extrair dados estruturados da conversa.

## Campos extraídos

### Cliente
- nome: string
- endereco: string
- telefone: string

### Pedido
- itens: array de { produto, tamanho, sabores, borda, quantidade }
- bebidas: array de string
- modo: 'retirada' | 'entrega' | 'balcao'
- pagamento: string | null
- observacoes: string[]

### Ação
- adicionar | remover | trocar | confirmar | cancelar | consulta | saudacao

### Pronto
- booleano: se o pedido está pronto para confirmação

## Exemplo de saída JSON
```json
{
  "cliente": {},
  "pedido": {
    "itens": [
      {
        "produto": "calabresa",
        "tamanho": "G",
        "sabores": ["calabresa"],
        "borda": null,
        "quantidade": 1
      }
    ],
    "bebidas": [],
    "modo": "retirada",
    "pagamento": null,
    "observacoes": []
  },
  "acao": "adicionar",
  "pronto": false
}
```

## Como aplicar no sistema
1. Nome do cliente → salva em cliente.nome
2. Endereço → salva em cliente.endereco e pedido.enderecoEntrega
3. Produto/tamanho/sabores → adiciona ao carrinho
4. Bebida → adiciona ao carrinho
5. Pagamento → salva em pedido.pagamento
6. Modo → salva em pedido.modo (retirada/entrega/balcao)
7. Se pronto e válido → gera resumo e pede confirmação
