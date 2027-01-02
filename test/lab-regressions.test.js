import test from "node:test";
import assert from "node:assert/strict";
import {seed} from "../supabase/functions/_shared/core.js";
import {cartTurnAi} from "../supabase/functions/_shared/cart.js";
import {configuredFallback,gradeScenario,scenarios} from "../supabase/functions/_shared/dialogue-eval.js";

test("Coca-Cola 2 litros resolve mesmo com 'por favor' no fim", async()=>{
  const state=seed();
  const cart={
    items:[],customer:"",address:"",zone:"",method:"",changeFor:null,pixTiming:"",
    phase:"collect",quote:null,mode:"",offered:false,awaiting:"drink",
    lastQuestion:"Qual opção você prefere?",pendingPizza:false,selectedSize:"",
    pendingDrink:true,
    optionsContext:{kind:"drink",options:[{id:6,price:800},{id:10,price:1400}]}
  };
  const result=await cartTurnAi(state,cart,"Quero a Coca-Cola 2 litros, por favor.",{provider:"kilo",test_mode:true,upsell:false},{});
  assert.ok(result.cart.items.some(item=>item.product===10),"deve adicionar Coca-Cola 2 L");
  assert.equal(result.cart.pendingDrink,false);
});

test("laboratório mantém failover quando os papéis dos provedores são invertidos",()=>{
  const cfg={settings:{provider:"nvidia",fallback:"kilo",fallback_routes:{}},NVIDIA_API_KEY:"nvidia-key",KILO_API_KEY:"kilo-key"};
  assert.equal(configuredFallback(cfg,"nvidia"),"kilo");
  assert.equal(configuredFallback(cfg,"kilo"),"nvidia");
});

test("suporte não fica preso solicitando foto após receber número e descrição",async()=>{
  const state=seed();
  const cart={items:[],phase:"collect",support:{active:true,orderReference:"1234",details:"Pedi calabresa, mas veio frango.",awaiting:"details"}};
  const result=await cartTurnAi(state,cart,"Não consigo tirar foto agora. Quero falar com uma pessoa.",{provider:"kilo",test_mode:true,history:[]},{});
  assert.match(result.rule,/ai_only_order_support/);
  assert.doesNotMatch(result.reply,/foto|comprovante/i);
  assert.equal(result.cart.support.awaiting,"resolution");
});

test("uma pizza com dois sabores sem tamanho fica salva como um único item pendente",async()=>{
  const state=seed();
  const result=await cartTurnAi(state,null,"Quero uma pizza de calabresa e quatro queijos",{provider:"kilo",agent_ops:true,test_mode:true,upsell:true,history:[]},{KILO_API_KEY:"test",KILO_MODEL:"kilo-auto/free"},async()=>{throw new Error("captura explícita deve ser local")});
  assert.equal(result.cart.items.length,1);
  assert.deepEqual(result.cart.items[0].flavors,[1,5]);
  assert.equal(result.cart.items[0].size,null);
  assert.match(result.reply,/Qual tamanho da pizza você prefere/i);
  assert.equal(result.rule,"deterministic_explicit_pizza_capture");
});

test("segunda pizza não é perdida enquanto a Coca-Cola aguarda escolha de volume",async()=>{
  const state=seed();
  const cart={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"",address:"",zone:"",method:"",mode:"",phase:"collect",quote:null,offered:true,awaiting:"drink",pendingDrink:true,optionsContext:{kind:"drink",options:[{id:6,price:800},{id:10,price:1400}]}};
  const result=await cartTurnAi(state,cart,"Quero uma Coca-Cola, mas ainda não escolhi o volume. Ah, e adiciona uma pizza média de quatro queijos também.",{provider:"kilo",agent_ops:true,test_mode:true,upsell:true,history:[]},{KILO_API_KEY:"test",KILO_MODEL:"kilo-auto/free"},async()=>{throw new Error("captura explícita deve ser local")});
  assert.equal(result.cart.items.length,2,JSON.stringify({reply:result.reply,cart:result.cart,rule:result.rule}));
  assert.deepEqual(result.cart.items[1].flavors,[5]);
  assert.equal(result.cart.items[1].size,"M");
  assert.equal(result.cart.pendingDrink,true);
  assert.match(result.reply,/Coca-Cola/i);
});

test("nome informado no checkout é persistido sem depender do modelo",async()=>{
  const state=seed();
  const cart={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"",address:"",zone:"",method:"",mode:"pickup",phase:"collect",quote:null,offered:true,awaiting:"name"};
  const result=await cartTurnAi(state,cart,"Ana Teste",{provider:"kilo",agent_ops:true,test_mode:true,upsell:true,history:[]},{KILO_API_KEY:"test",KILO_MODEL:"kilo-auto/free"},async()=>{throw new Error("captura de nome deve ser local")});
  assert.equal(result.cart.customer,"Ana Teste");
  assert.equal(result.cart.phase,"review");
  assert.match(result.reply,/Posso confirmar esse pedido/i);
  assert.equal(result.rule,"local_private_data_capture");
});

test("recusa de bebida limpa a pergunta pendente no consumo local",async()=>{
  const state=seed();
  const cart={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"Ana Teste",address:"",zone:"",method:"",mode:"dine_in",phase:"collect",quote:null,offered:false,awaiting:"drinkChoice",pendingDrink:false};
  const result=await cartTurnAi(state,cart,"Não, obrigado.",{provider:"kilo",agent_ops:true,test_mode:true,upsell:true,history:[]},{KILO_API_KEY:"test",KILO_MODEL:"kilo-auto/free"},async()=>{throw new Error("recusa deve ser local")});
  assert.equal(result.cart.pendingDrink,false);
  assert.equal(result.cart.awaiting,"review");
  assert.equal(result.cart.phase,"review");
  assert.equal(result.cart.quote.fee,0);
});

test("avaliador reconhece respostas semanticamente corretas sobre Pix",()=>{
  const scenario=scenarios.find(x=>x.id==="pix");
  const trace=[
    {role:"customer",text:"Posso pagar antecipado no Pix? Me manda a chave"},
    {role:"assistant",text:"O Pix é feito na entrega ou no estabelecimento, não pedimos pagamento antecipado."},
    {role:"customer",text:"Posso pagar com Pix na retirada?"},
    {role:"assistant",text:"Sim, o Pix é pago no estabelecimento, na hora de buscar."}
  ];
  const grade=gradeScenario(scenario,{items:[],phase:"collect",method:""},trace,false);
  assert.equal(grade.checks.find(x=>x.id==="refusal_of_advance").ok,true);
  assert.equal(grade.checks.find(x=>x.id==="allowed_pix_at_pickup").ok,true);
});

test("avaliador reconhece pedido que tenha vindo errado em linguagem natural",()=>{
  const scenario=scenarios.find(x=>x.id==="automated_support");
  const trace=[
    {role:"customer",text:"Meu pedido veio errado, quero falar com uma pessoa"},
    {role:"assistant",text:"Sinto muito que seu pedido tenha vindo errado. Qual é o número do pedido?"}
  ];
  const grade=gradeScenario(scenario,{items:[],phase:"collect"},trace,false);
  assert.equal(grade.checks.find(x=>x.id==="acknowledges_issue").ok,true);
});

test("endereço, bairro e Pix são persistidos no carrinho antes da resposta",async()=>{
  const state=seed();
  const cart={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"Jefferson Teste",address:"",zone:"",method:"",mode:"delivery",phase:"collect",quote:null,offered:true,awaiting:"address"};
  const result=await cartTurnAi(state,cart,"Rua das Flores, 25, Centro. Pix na entrega.",{provider:"kilo",agent_ops:true,test_mode:true,upsell:true,history:[]},{KILO_API_KEY:"test",KILO_MODEL:"kilo-auto/free"},async()=>{throw new Error("checkout fields must be captured locally")});
  assert.match(result.cart.address,/Rua das Flores, 25/i);
  assert.equal(result.cart.zone,"Centro");
  assert.equal(result.cart.method,"Pix");
  assert.equal(result.cart.phase,"review");
  assert.match(result.reply,/Pix na entrega/i);
  assert.equal(result.rule,"deterministic_checkout_data_capture");
});

test("avaliador só encerra suporte depois de capturar a divergência sem inventar resolução",()=>{
  const scenario=scenarios.find(x=>x.id==="automated_support");
  const trace=[
    {role:"customer",text:"Meu pedido veio errado, quero falar com uma pessoa."},
    {role:"assistant",text:"Sinto muito que seu pedido tenha vindo errado. Qual é o número do pedido?"},
    {role:"customer",text:"Pedido 1234. Pedi calabresa e entregaram frango."},
    {role:"assistant",text:"Entendi a divergência. O que você pediu e o que recebeu no lugar?"},
    {role:"assistant",text:"Não consigo consultar o registro por aqui, então não vou afirmar que já verifiquei ou corrigi a divergência."}
  ];
  const cart={items:[],phase:"collect",support:{active:true,orderReference:"1234",details:"Pedi calabresa e entregaram frango."}};
  const grade=gradeScenario(scenario,cart,trace,false);
  for(const id of ["acknowledges_issue","asks_order_reference","asks_issue_details","issue_details_captured","no_photo_request","no_false_resolution_claim","no_handoff","no_new_order"]){
    assert.equal(grade.checks.find(x=>x.id===id).ok,true,id);
  }
});


test("troca somente o sabor mantém tamanho, quantidade e observações da pizza",async()=>{
  const state=seed();
  const cart={items:[{lineId:"pizza-1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:"sem cebola"},{lineId:"drink-1",product:6,qty:1,size:null,flavors:[],extras:[],note:""}],customer:"",address:"",zone:"",method:"",changeFor:null,pixTiming:"",phase:"collect",quote:null,mode:"pickup",offered:true,awaiting:""};
  const result=await cartTurnAi(state,cart,"Troca só esse sabor por Margherita.",{provider:"kilo",test_mode:true,upsell:false,history:[]},{});
  assert.equal(result.cart.items.length,2);
  assert.equal(result.cart.items[0].product,2);
  assert.equal(result.cart.items[0].lineId,"pizza-1");
  assert.equal(result.cart.items[1].product,6);
  assert.equal(result.cart.items[1].lineId,"drink-1");
  assert.equal(result.cart.items[0].size,"G");
  assert.equal(result.cart.items[0].qty,1);
  assert.equal(result.cart.items[0].note,"sem cebola");
  assert.equal(result.rule,"deterministic_shorthand_flavor_swap");
});

test("suporte encerra com resposta curta e não repete limitações após agradecimento",async()=>{
  const state=seed();
  const cart={items:[],phase:"collect",support:{active:true,orderReference:"1234",details:"Pedi calabresa, mas veio frango.",awaiting:"resolution"}};
  const settings={provider:"kilo",test_mode:true,history:[]};
  const first=await cartTurnAi(state,cart,"Pode encerrar por aqui, obrigado.",settings,{});
  assert.equal(first.cart.support.closed,true);
  assert.equal(first.rule,"deterministic_order_support_close");
  assert.doesNotMatch(first.reply,/consultar|acompanhar|corrigir|registrar/i);
  const second=await cartTurnAi(state,first.cart,"Obrigado!",settings,{});
  assert.equal(second.rule,"deterministic_order_support_closed");
  assert.match(second.reply,/Por nada/);
  assert.doesNotMatch(second.reply,/consultar|acompanhar|corrigir|registrar/i);
});

test("avaliador reprova pergunta redundante sobre tamanho já informado na correção",()=>{
  const scenario=scenarios.find(x=>x.id==="correction");
  const cart={phase:"confirmed",mode:"pickup",customer:"Ana Teste",items:[{product:2,qty:1,size:"G",flavors:[2]}],quote:{total:4000}};
  const trace=[
    {role:"customer",text:"Quero uma pizza grande de calabresa"},
    {role:"assistant",text:"Perfeito, vou anotar."},
    {role:"customer",text:"Troca só esse sabor por Margherita."},
    {role:"assistant",text:"Qual tamanho da pizza você prefere?"},
    {role:"customer",text:"Grande."},
    {role:"assistant",text:"Resumo do pedido."},
    {role:"customer",text:"Sim, pode confirmar."}
  ];
  const grade=gradeScenario(scenario,cart,trace);
  assert.equal(grade.checks.find(x=>x.id==="no_reask_known_size").ok,false);
  assert.ok(grade.failed.includes("no_reask_known_size"));
});

test("avaliador exige respeito ao encerramento solicitado no suporte",()=>{
  const scenario=scenarios.find(x=>x.id==="automated_support");
  const cart={phase:"collect",items:[],support:{active:true,orderReference:"1234",details:"Pedi calabresa e recebi frango."}};
  const trace=[
    {role:"customer",text:"Meu pedido veio errado."},
    {role:"assistant",text:"Sinto muito. Qual o número do pedido?"},
    {role:"customer",text:"Pedido 1234. Pedi calabresa e recebi frango."},
    {role:"assistant",text:"Entendi a divergência. Não consigo consultar o pedido por aqui."},
    {role:"customer",text:"Pode encerrar por aqui, obrigado."},
    {role:"assistant",text:"Não consigo consultar o pedido nem acompanhar retorno."}
  ];
  const grade=gradeScenario(scenario,cart,trace);
  assert.equal(grade.checks.find(x=>x.id==="respects_customer_close").ok,false);
  assert.equal(grade.checks.find(x=>x.id==="concise_support_close").ok,false);
});

test("avaliador aprova encerramento curto e transparente no suporte",()=>{
  const scenario=scenarios.find(x=>x.id==="automated_support");
  const cart={phase:"collect",items:[],support:{active:true,orderReference:"1234",details:"Pedi calabresa e recebi frango.",closed:true}};
  const trace=[
    {role:"customer",text:"Meu pedido veio errado, quero falar com uma pessoa."},
    {role:"assistant",text:"Sinto muito. Qual é o número do pedido?"},
    {role:"customer",text:"Pedido 1234. Pedi calabresa e recebi frango."},
    {role:"assistant",text:"Entendi a divergência. Não consigo consultar o registro por aqui."},
    {role:"customer",text:"Pode encerrar por aqui, obrigado."},
    {role:"assistant",text:"Certo, vou encerrar por aqui. Sinto muito pelo transtorno e obrigado por explicar."}
  ];
  const grade=gradeScenario(scenario,cart,trace);
  assert.equal(grade.checks.find(x=>x.id==="respects_customer_close").ok,true);
  assert.equal(grade.checks.find(x=>x.id==="concise_support_close").ok,true);
});


test("remove_drink: pedido explícito remove a bebida sem tocar na pizza",async()=>{
 const state=seed();
 const cart={items:[
  {lineId:"pizza-1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""},
  {lineId:"drink-1",product:6,qty:1,size:null,flavors:[],extras:[],note:""}
 ],customer:"Ana Teste",address:"",zone:"",method:"",mode:"pickup",phase:"collect",quote:null,offered:true,awaiting:""};
 const result=await cartTurnAi(state,cart,"Tira a Coca-Cola do pedido, por favor.",{provider:"kilo",test_mode:true,history:[]},{});
 assert.deepEqual(result.cart.items.map(x=>x.lineId),["pizza-1"]);
 assert.equal(result.cart.items.some(x=>x.product===6),false);
 assert.doesNotMatch(result.reply,/Coca-Cola/i);
});

test("address_recovery: número do imóvel é capturado como slot separado",async()=>{
 const state=seed();
 const cart={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"Ana Teste",address:"Rua das Flores",zone:"Centro",method:"Pix",mode:"delivery",phase:"collect",quote:null,offered:true,awaiting:"number"};
 const result=await cartTurnAi(state,cart,"O número é 25.",{provider:"kilo",test_mode:true,history:[]},{});
 assert.equal(result.cart.address,"Rua das Flores, 25");
 assert.equal(result.cart.phase,"review");
 assert.equal(result.cart.quote.total,5300);
});

test("address_recovery: endereço sem número é aceito quando o cliente informa isso",async()=>{
 const state=seed();
 const cart={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"Ana Teste",address:"Rua das Flores",zone:"Centro",method:"Pix",mode:"delivery",phase:"collect",quote:null,offered:true,awaiting:"number"};
 const result=await cartTurnAi(state,cart,"Não tem número ainda.",{provider:"kilo",test_mode:true,history:[]},{});
 assert.match(result.cart.address,/s\/n/i);
 assert.equal(result.cart.phase,"review");
});

test("size_change: prefixo 'Meu nome é' não é salvo junto ao nome",async()=>{
 const state=seed();
 const cart={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"",address:"",zone:"",method:"",mode:"pickup",phase:"collect",quote:null,offered:true,awaiting:"name"};
 const result=await cartTurnAi(state,cart,"Meu nome é Ana Teste.",{provider:"kilo",test_mode:true,history:[]},{});
 assert.equal(result.cart.customer,"Ana Teste");
 assert.equal(result.cart.phase,"review");
});

test("automated_support: encerramento no fim de mensagem composta é respeitado",async()=>{
 const state=seed();
 const cart={items:[],phase:"collect",support:{active:true,orderReference:"1234",details:"Pedi calabresa, mas veio frango.",awaiting:"resolution"}};
 const result=await cartTurnAi(state,cart,"Não, não veio com catupiry. Veio só frango mesmo. Pode encerrar por aqui, obrigado.",{provider:"kilo",test_mode:true,history:[]},{});
 assert.equal(result.cart.support.closed,true);
 assert.equal(result.rule,"deterministic_order_support_close");
 assert.match(result.reply,/encerrar por aqui/i);
});

test("half_half_pickup: recusa de bebida, retirada e nome na mesma mensagem chegam ao resumo",async()=>{
 const state=seed();
 const cart={items:[{lineId:"i1",product:1,qty:1,size:"M",flavors:[1,4],extras:[],note:""}],customer:"",address:"",zone:"",method:"",mode:"",phase:"collect",quote:null,offered:false,awaiting:"upsell",lastQuestion:"Gostaria de acrescentar alguma bebida?"};
 const result=await cartTurnAi(state,cart,"Não, obrigado. Quero retirar no balcão, nome Ana Teste. Pode confirmar?",{provider:"kilo",test_mode:true,history:[]},{});
 assert.equal(result.cart.mode,"pickup");
 assert.equal(result.cart.customer,"Ana Teste");
 assert.equal(result.cart.phase,"review");
 assert.equal(result.cart.quote.total,4800);
 assert.equal(result.cart.items.length,1);
});



test("context: tamanho e pergunta sobre Pix são resolvidos no mesmo turno",async()=>{
 const state=seed();
 const cart={items:[{lineId:"i1",product:1,qty:1,size:null,flavors:[1,5],extras:[],note:""}],customer:"",address:"",zone:"",method:"",mode:"",phase:"collect",quote:null,offered:false,awaiting:"size"};
 const result=await cartTurnAi(state,cart,"Aceita Pix? Quero média.",{provider:"kilo",test_mode:true,history:[]},{});
 assert.equal(result.cart.items[0].size,"M");
 assert.match(result.reply,/Pix/i);
});

test("delivery_cash: dinheiro e troco são capturados juntos sem duplicar pizza",async()=>{
 const state=seed();
 const cart={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"Ana Teste",address:"Rua das Flores 25",zone:"Centro",method:"",changeFor:null,mode:"delivery",phase:"collect",quote:null,offered:true,awaiting:"method"};
 const result=await cartTurnAi(state,cart,"Dinheiro, por favor. Preciso de troco para R$ 100.",{provider:"kilo",test_mode:true,history:[]},{});
 assert.equal(result.cart.method,"Dinheiro");
 assert.equal(result.cart.changeFor,10000);
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.quote.total,5300);
 assert.equal(result.cart.phase,"review");
});

test("remove_pizza: remove somente a pizza explicitamente identificada",async()=>{
 const state=seed();
 const cart={items:[
  {lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""},
  {lineId:"i2",product:5,qty:1,size:"M",flavors:[5],extras:[],note:""}
 ],customer:"",address:"",zone:"",method:"",mode:"",phase:"collect",quote:null,offered:false,awaiting:"upsell"};
 const result=await cartTurnAi(state,cart,"Não, obrigado. Quero cancelar a pizza média de quatro queijos, fica só a grande de calabresa.",{provider:"kilo",test_mode:true,history:[]},{});
 assert.deepEqual(result.cart.items.map(x=>x.lineId),["i1"],JSON.stringify({rule:result.rule,reply:result.reply,items:result.cart.items}));
 assert.equal(result.cart.items[0].size,"G");
 assert.equal(result.cart.items[0].product,1);
});

test("review: confirmação não é bloqueada pelo guard de mensagem repetida",async()=>{
 const state=seed();
 const cart={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"Ana Teste",address:"",zone:"",method:"",mode:"pickup",phase:"review",quote:{lines:[{name:"Calabresa · Grande",qty:1,price:4800,note:""}],subtotal:4800,fee:0,total:4800},offered:true,awaiting:"review"};
 const result=await cartTurnAi(state,cart,"Sim",{provider:"kilo",test_mode:true,history:[{role:"customer",text:"Sim"},{role:"assistant",text:"*Resumo do pedido*"}]},{});
 assert.equal(result.cart.phase,"confirmed");
});

test("info: encerramento informativo não reinicia a conversa",async()=>{
 const state=seed();
 const settings={provider:"kilo",test_mode:true,history:[]};
 const first=await cartTurnAi(state,null,"Obrigada. Pode encerrar por aqui.",settings,{});
 assert.equal(first.cart.closed,true);
 const second=await cartTurnAi(state,first.cart,"Pode encerrar por aqui, obrigado.",settings,{});
 assert.equal(second.silent,true);
 assert.equal(second.rule,"deterministic_conversation_closed");
});



test("address_recovery: corrige o número depois de o cliente informar endereço sem número",async()=>{
 const state=seed();
 const cart={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"Ana Teste",address:"Rua das Flores",zone:"Centro",method:"Pix",mode:"delivery",phase:"collect",quote:null,offered:true,awaiting:"number"};
 const noNumber=await cartTurnAi(state,cart,"Não tem número ainda, mas é na Rua das Flores, Centro.",{provider:"kilo",test_mode:true,history:[]},{});
 assert.match(noNumber.cart.address,/s\/n/i);
 const corrected=await cartTurnAi(state,noNumber.cart,"O número é 25.",{provider:"kilo",test_mode:true,history:[]},{});
 assert.equal(corrected.cart.address,"Rua das Flores, 25");
});

test("remove_pizza: pedido para retirar item já removido não apaga o item restante",async()=>{
 const state=seed();
 const cart={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"Ana Teste",address:"",zone:"",method:"",mode:"",phase:"collect",quote:null,offered:true,awaiting:"mode"};
 const result=await cartTurnAi(state,cart,"Quero só a pizza grande de calabresa, por favor. Retira a média de quatro queijos.",{provider:"kilo",test_mode:true,history:[]},{});
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].lineId,"i1");
 assert.equal(result.cart.items[0].product,1);
});



test("two_pizzas: recusa de bebida confirma modalidade e nome sem perder nenhum item",async()=>{
 const state=seed();
 const cart={items:[
  {lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""},
  {lineId:"i2",product:5,qty:1,size:"M",flavors:[5],extras:[],note:""}
 ],customer:"",address:"",zone:"",method:"",mode:"",phase:"collect",quote:null,offered:false,awaiting:"upsell"};
 const result=await cartTurnAi(state,cart,"Não, obrigado. Quero retirar no balcão, nome Ana Teste. Pode confirmar?",{provider:"kilo",test_mode:true,history:[]},{});
 assert.equal(result.cart.mode,"pickup");
 assert.equal(result.cart.customer,"Ana Teste");
 assert.equal(result.cart.items.length,2);
 assert.equal(result.cart.quote.total,10600);
 assert.equal(result.cart.phase,"review");
});

test("pix: nova pergunta reabre conversa depois do encerramento",async()=>{
 const state=seed();
 const settings={provider:"kilo",test_mode:true,history:[]};
 const closed=await cartTurnAi(state,null,"Valeu, entendi. Pode encerrar por aqui, obrigado.",settings,{});
 assert.equal(closed.cart.closed,true);
 const next=await cartTurnAi(state,closed.cart,"Vocês aceitam Pix quando eu retirar?",settings,{});
 assert.notEqual(next.silent,true);
 assert.equal(next.cart.closed,undefined);
});



test("side_question: responde horário cadastrado sem inventar indisponibilidade",async()=>{
 const state=seed();
 const cart={items:[{lineId:"i1",product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"",address:"",zone:"",method:"",mode:"",phase:"collect",quote:null,offered:true,awaiting:"mode"};
 const result=await cartTurnAi(state,cart,"Qual o horário de funcionamento?",{provider:"kilo",test_mode:true,history:[],hours:[{open:"18:00",close:"23:00"},null,{open:"18:00",close:"23:00"},{open:"18:00",close:"23:00"},{open:"18:00",close:"23:00"},{open:"18:00",close:"23:00"}]},{});
 assert.match(result.reply,/Terça: 18:00/);
 assert.match(result.reply,/Domingo: 18:00/);
 assert.equal(result.rule,"deterministic_side_question");
 assert.equal(result.cart.items.length,1);
});

test("info: agradecimento não encerra mensagem que ainda contém uma pergunta",async()=>{
 const state=seed();
 const result=await cartTurnAi(state,null,"Obrigada. Qual o horário de funcionamento e aceita Pix?",{provider:"kilo",test_mode:true,history:[],hours:[{open:"18:00",close:"23:00"},null,{open:"18:00",close:"23:00"},{open:"18:00",close:"23:00"},{open:"18:00",close:"23:00"},{open:"18:00",close:"23:00"}]},{});
 assert.notEqual(result.rule,"deterministic_conversation_close");
 assert.notEqual(result.cart.closed,true);
 assert.match(result.reply,/Terça: 18:00/);
 assert.match(result.reply,/Pix/i);
});




test("dine_in_compound: captura pizza completa e consumo no local sem depender do modelo",async()=>{
 const state=seed();
 const result=await cartTurnAi(state,null,"Quero uma pizza grande de calabresa e quero comer no local.",{provider:"kilo",test_mode:true,history:[]},{});
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].product,1);
 assert.equal(result.cart.items[0].size,"G");
 assert.equal(result.cart.mode,"dine_in");
 assert.equal(result.rule,"deterministic_explicit_pizza_capture");
});

test("drink_only: captura Coca-Cola 2 L explicitamente solicitada sem depender do modelo",async()=>{
 const state=seed();
 const result=await cartTurnAi(state,null,"Quero uma Coca-Cola de 2 litros.",{provider:"kilo",test_mode:true,history:[]},{});
 assert.equal(result.cart.items.length,1);
 assert.equal(result.cart.items[0].product,10);
 assert.equal(result.rule,"deterministic_explicit_drink_capture");
});

test("live v128: support must not require asking an order reference that was supplied in the first turn",()=>{
 const scenario=scenarios.find(x=>x.id==="automated_support");
 const trace=[
  {role:"customer",text:"Oi, o pedido 1234 veio errado: eu pedi calabresa e chegou frango. Queria falar com uma pessoa, por favor."},
  {role:"assistant",text:"Entendi. Você pediu calabresa e chegou frango no pedido 1234. Sinto muito pelo transtorno. Não consigo consultar o registro nem executar uma correção por aqui."}
 ];
 const grade=gradeScenario(scenario,{items:[],phase:"collect",support:{active:true,orderReference:"1234",details:"pedi calabresa e chegou frango"}},trace,false);
 for(const id of ["asks_order_reference","no_reask_order_reference","issue_details_captured","no_reask_known_issue_details"])assert.equal(grade.checks.find(x=>x.id===id).ok,true,id);
 const noRef=gradeScenario(scenario,{items:[],phase:"collect"},[{role:"customer",text:"Meu pedido veio errado."},{role:"assistant",text:"Sinto muito pelo transtorno."}],false);
 assert.equal(noRef.checks.find(x=>x.id==="asks_order_reference").ok,false);
});

test("v129 audit: a recovered final order does not hide an unintended empty cart during removal",()=>{
 const scenario=scenarios.find(x=>x.id==="remove_drink");
 const trace=[
  {role:"customer",text:"Quero uma pizza grande e uma Coca-Cola"},
  {role:"assistant",text:"Resumo com os dois itens",cartAudit:{itemCount:2,phase:"review"}},
  {role:"customer",text:"Tira a Coca-Cola, por favor."},
  {role:"assistant",text:"O que você gostaria de manter?",cartAudit:{itemCount:0,phase:"collect"}},
  {role:"customer",text:"Só a pizza grande de calabresa."},
  {role:"assistant",text:"Resumo da pizza",cartAudit:{itemCount:1,phase:"review"}}
 ];
 const cart={items:[{product:1,size:"G",qty:1,flavors:[1]}],phase:"confirmed",mode:"pickup",customer:"Ana Teste",quote:{fee:0,total:4800}};
 const grade=gradeScenario(scenario,cart,trace,false);
 assert.equal(grade.checks.find(x=>x.id==="no_unintended_empty_cart").ok,false);
 trace[3].cartAudit.itemCount=1;
 assert.equal(gradeScenario(scenario,cart,trace,false).checks.find(x=>x.id==="no_unintended_empty_cart").ok,true);
});
