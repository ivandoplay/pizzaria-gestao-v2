import test from "node:test";
import assert from "node:assert/strict";
import {seed} from "../supabase/functions/_shared/core.js";
import {cartTurnLegacyForTests as cartTurn} from "../supabase/functions/_shared/cart.js";

function session(){
 const state=seed(),history=[];
 let cart=null;
 async function send(text){
  const snapshot=JSON.stringify(cart);
  const result=await cartTurn(state,cart,text,{history,provider:"gemini",agent_ops:true,test_mode:true,emoji:false,upsell:true},{},()=>{throw Error("network disabled")});
  assert.equal(JSON.stringify(cart),snapshot,"input changed: "+text);
  cart=JSON.parse(JSON.stringify(result.cart));
  assert.ok(!result.fallback,text+" → "+result.reply);
  history.push({role:"customer",text},{role:"assistant",text:result.reply});
  return result.reply;
 }
 return {send,state,get cart(){return cart},get items(){return cart.items},async run(...messages){for(const text of messages)await send(text)}};
}
const half="Boa noite, quero uma grande metade calabresa e metade portuguesa";
const first="uma pizza grande de calabresa",drink="e uma coca 2l",second="mais uma média de quatro queijos";
test("real phrasing: mixed pizza, drink, second pizza, replacement, crust, revised quote and pickup",async()=>{
 const s=session();
 await s.run(half,drink,second);
 const original=s.items;
 assert.match(await s.send("quero mexer na pizza que eu tinha falado"),/Qual das pizzas/);
 await s.run("a primeira","troca por margherita");
 assert.deepEqual(s.items,original);
 await s.send("a portuguesa");
 assert.deepEqual(s.items[0].flavors,[1,2]);
 assert.deepEqual(s.items.slice(1),original.slice(1));
 await s.run("coloca borda de catupiry","na segunda","troca a coca por guaraná");
 assert.deepEqual(s.items.map(x=>x.extras),[[],[],[11]]);
 assert.match(await s.send("quanto ficou?"),/128,00/);
 await s.run("vou retirar","Carlos Teste","pix");
 assert.equal(s.cart.quote.total,12800);
 await s.send("na segunda muda pra grande");
 assert.equal(s.cart.quote.total,13960);
 await s.send("tira o guaraná");
 assert.equal(s.cart.phase,"review");assert.equal(s.cart.quote.total,13260);
 await s.send("sim");assert.equal(s.cart.phase,"confirmed");
});
test("ordinal references count pizzas only, including explicit removal",async()=>{
 const s=session();await s.run(first,drink,"quero uma segunda pizza","a segunda grande de portuguesa");
 assert.deepEqual(s.items.map(i=>i.product),[1,10,4]);
 const initial=s.items;
 await s.run("quero alterar a primeira pizza","troca por margherita");
 assert.deepEqual(s.items.slice(1),initial.slice(1));
 assert.equal(s.items[0].product,2);
 await s.run("quero tirar a segunda pizza");
 assert.deepEqual(s.items.map(i=>i.product),[2,10]);
});
test("a temporary drink list excludes water and retains replacement intent",async()=>{
 const s=session();await s.run(first,drink,second);
 const old=s.items;
 const answer=await s.send("agora quero mudar o refri");assert.doesNotMatch(answer,/água/i);
 assert.deepEqual(s.items,old);
 await s.send("troca por guaraná");
 assert.deepEqual(s.items.map(i=>i.product),[1,7,5]);
 assert.equal(s.items[1].lineId,old[1].lineId);
});
test("pending beverage selection survives a new pizza and resumes afterward",async()=>{
 const s=session();await s.run(first,"quero uma coca");
 assert.equal(s.cart.pendingDrink,true);const previous=s.items;
 const reply=await s.send("adiciona mais uma pizza média de quatro queijos");
 assert.deepEqual(s.items[0],previous[0]);assert.equal(s.items.length,2);
 assert.equal(s.items[1].product,5);assert.equal(s.items[1].size,"M");
 assert.equal(s.cart.pendingDrink,true);assert.match(reply,/Coca-Cola/i);
 await s.send("a de 2 litros");
 assert.equal(s.cart.pendingDrink,false);assert.deepEqual(s.items.map(x=>x.product),[1,5,10]);
});
test("ordinal after drink selection uses the displayed price and product",async()=>{
 const s=session();await s.run(first,"quero um refri");
 const old=s.items;const p=s.state.products.find(p=>p.id===7);p.price++;
 await s.send("a segunda");assert.deepEqual(s.items,old);
 await s.send("a segunda");assert.equal(s.items[1].product,7);
});
test("ambiguous notes are scoped; portions and summary preserve line IDs",async()=>{
 const s=session();await s.run(first,drink,second);
 assert.match(await s.send("sem cebola"),/Qual das pizzas/);
 await s.run("a segunda","quero uma batata frita");
 assert.deepEqual(s.items.map(i=>i.note),["","","sem cebola",""]);
 const prev=s.items;
 const answer=await s.send("me mostra meu pedido");
 assert.match(answer,/Batata frita/);assert.match(answer,/sem cebola/);assert.deepEqual(s.items,prev);
});
test("a question about slices can be followed by a natural choice",async()=>{
 const s=session();await s.run("quero uma pizza","quantos pedaços tem a média?","a média então","metade calabresa metade portuguesa");
 assert.equal(s.items[0].size,"M");assert.deepEqual(s.items[0].flavors,[1,4]);
});
test("invalid size does not drop a flavor",async()=>{
 const s=session();await s.run(half,drink,second);const prev=s.items;
 await s.send("na primeira muda pra pequena");assert.deepEqual(s.items,prev);
});
test("changing one flavor preserves the other and the beverage",async()=>{
 const s=session();await s.run(half,drink,"troca a calabresa por margherita");
 assert.deepEqual(s.items[0].flavors,[2,4]);assert.equal(s.items[1].product,10);
});
test("abandoning a change retains the original pizza",async()=>{
 const s=session();await s.run(half,drink,second);const orig=s.items;
 await s.run("quero alterar uma pizza","a primeira","troca por margherita","deixa como está");
 assert.deepEqual(s.items,orig);assert.ok(!s.cart.editPizza);
});
test("new drink stock is validated for the entire cart",async()=>{
 const s=session();await s.run(first,drink,second);const old=s.items;
 s.state.products.find(p=>p.id===10).stock=1;
 await s.run("agora adiciona mais uma coca","a segunda");
 assert.deepEqual(s.items,old);
});
test("no changes on an estimate or a repeated confirmation",async()=>{
 const s=session();await s.run(first,drink,second);
 const orig=s.items;
 await s.run("quanto ficou?","quanto ficou?");assert.deepEqual(s.items,orig);
 await s.run("retirada","Ana Teste","pix","sim","sim");
 assert.equal(s.cart.phase,"confirmed");assert.deepEqual(s.items,orig);
});
test("context can switch from pizzas to a replacement drink without adding a new line",async()=>{
 const s=session();
 await s.run(first,"quero um refri","a segunda",second,"troca a primeira por margherita","coloca uma borda de catupiry na segunda","troca o guaraná por coca");
 assert.deepEqual(s.items.map(i=>i.product),[2,7,5]);
 await s.send("a segunda");
 assert.deepEqual(s.items.map(i=>i.product),[2,10,5]);assert.deepEqual(s.items[2].extras,[11]);
});
test("an unavailable crust cannot be applied after selecting the pizza",async()=>{
 const s=session();await s.run(first,drink,second,"coloca borda de catupiry");
 const old=s.items;s.state.products=s.state.products.filter(p=>p.id!==11);
 await s.send("na segunda");assert.deepEqual(s.items,old);
});
test("provider gets only the relevant edit reference and no address",async()=>{
 const {plannerCart}=await import("../supabase/functions/_shared/agent.js");
 const s=session();await s.run(half,drink,second,"quero alterar a primeira pizza","troca por margherita");
 const ctx=plannerCart({...s.cart,address:"Rua Exemplo 123"});
 assert.equal(ctx.editPizza.lineId,s.items[0].lineId);assert.equal(ctx.editPizza.replaceWith,2);
 assert.doesNotMatch(JSON.stringify(ctx),/Rua Exemplo/);
 assert.equal(plannerCart({...s.cart,editPizza:{...s.cart.editPizza,at:1}}).editPizza,null);
});
test("confirming an ingredient note never confirms the sale",async()=>{
 const s=session();await s.run(first,drink,second,"retirada","Ana Teste","pix");
 assert.equal(s.cart.phase,"review");
 const before=s.items;
 await s.send("tem como tirar a cebola da segunda?");
 assert.deepEqual(s.items,before);assert.notEqual(s.cart.phase,"review");
 await s.send("sim");assert.equal(s.items[2].note,"sem cebola");assert.equal(s.cart.phase,"review");
 assert.deepEqual(s.items.slice(0,2),before.slice(0,2));
});
test("requested crust is applied only after selecting a pizza and a crust",async()=>{
 const s=session();await s.run(first,drink,second,"quero colocar borda","na primeira");
 assert.deepEqual(s.items[0].extras,[]);
 await s.send("catupiry");
 assert.match(await s.send("meu pedido"),/Borda catupiry/);
 assert.match(await s.send("quanto ficou meu pedido?"),/129,00/);
 assert.deepEqual(s.items.map(i=>i.extras),[[11],[],[]]);
});
test("840 combinations of pizza, position, size and flavor preserve the other lines",async()=>{
 const state=seed(),flavors=state.products.filter(p=>p.category==="Pizza");
 let n=0;
 for(const a of flavors)for(const b of flavors)for(const d of flavors){
  for(const z of state.pizzaSizes)for(const [k,num] of ["primeira","segunda"].entries()){
   if(d.id===(k?b:a).id)continue;
   const s=session();
   await s.run("quero uma pizza "+z.name+" de "+a.name,drink,"mais uma média de "+b.name,"quero alterar uma pizza","a "+num,"troca por "+d.name,"me mostra meu pedido");
   assert.deepEqual(s.items.map(i=>[i.product,i.size]),[[k?a.id:d.id,z.code],[10,null],[k?d.id:b.id,"M"]]);n++;
  }
  if(new Set([a.id,b.id,d.id]).size<3)continue;
  for(const size of ["média","grande"])for(const k of [0,1]){
   const s=session();
   await s.run("quero uma pizza "+size+" metade "+a.name+" metade "+b.name,drink,"mais uma média de "+b.name,"quero alterar uma pizza","a primeira","troca por "+d.name,(k?b:a).name,"me mostra meu pedido");
   assert.deepEqual(s.items.map(i=>i.flavors||i.product),[[k?a.id:d.id,k?d.id:b.id],10,[b.id]]);n++;
  }
 }
 assert.equal(n,840);
});


test("before closing explicit additions preserve previous lines and require fresh confirmation",async()=>{
 for(const phrase of ["antes de fechar, acrescenta também uma pizza média de quatro queijos","antes de finalizar, acrescenta também uma média de quatro queijos","antes de confirmar o pedido, pode acrescentar uma segunda pizza média de quatro queijos","acrescenta também uma pizza média de quatro queijos"]){
  const s=session();await s.run(first,drink,"retirada","Ana Teste","pix");
  assert.equal(s.cart.phase,"review");const prev=s.items;
  await s.send(phrase);
  assert.deepEqual(s.items.slice(0,2),prev,phrase);assert.equal(s.items.length,3,phrase);
  assert.equal(s.items[2].product,5);assert.equal(s.items[2].size,"M");assert.equal(s.cart.phase,"review");assert.equal(s.cart.quote.total,12000);
  await s.send("sim");assert.equal(s.cart.phase,"confirmed");
 }
});
test("before closing a pizza without flavor remains pending rather than confirming the previous quote",async()=>{
 const s=session();await s.run(first,drink,"retirada","Ana Teste","pix");
 const prev=s.items;await s.send("antes de fechar, acrescenta também uma pizza");
 assert.deepEqual(s.items,prev);assert.equal(s.cart.pendingPizza,true);assert.equal(s.cart.phase,"collect");
 await s.send("sim");assert.notEqual(s.cart.phase,"confirmed");assert.deepEqual(s.items,prev);
});


test("real customer: affirmative natural review confirms only current validated quote",async()=>{
 for(const answer of ["Sim, está tudo certo.","Tá tudo certo","Sim, tudo certo, pode confirmar","Sim, está tudo certinho."]){
  const s=session();await s.run(first,drink,"retirada","Ana Teste","pix");
  assert.equal(s.cart.phase,"review");await s.send(answer);assert.equal(s.cart.phase,"confirmed",answer);
 }
});
test("natural affirmative cannot confirm incomplete cart or an explicit question",async()=>{
 const s=session();await s.run(first,"Sim, está tudo certo.");assert.notEqual(s.cart.phase,"confirmed");
 const ready=session();await ready.run(first,drink,"retirada","Ana Teste","pix");
 const response=await ready.send("Está tudo certo?");assert.notEqual(ready.cart.phase,"confirmed");
});


test("real customer: long informational farewell is not a new sales inquiry",async()=>{
 for(const closing of ["Poxa, que pena que não tem essa informação. Mas tudo bem, era só isso mesmo que eu queria saber. Obrigado pela atenção.","Como eu disse, já consegui as informações que precisava.","Como eu disse, já consegui o que queria.","Poxa, sem o horário fica difícil. Vou ver em outro lugar então, obrigado."]){
  const s=session();await s.run("Quanto custa a pizza grande de calabresa?","Aceita Pix?");
  const reply=await s.send(closing);assert.match(reply,/Por nada|estamos por aqui/i);assert.equal(s.items.length,0);assert.notEqual(s.cart.phase,"confirmed");
 }
});


test("real customer: name and declared Pix at pickup survive a courtesy question",async()=>{
 for(const message of ["É Ana Teste. Vou pagar no Pix quando chegar aí, pode ser?","Já falei, é Ana Teste. O Pix vai ser na retirada mesmo, tá?","Meu nome é Ana Teste. Pago no Pix na retirada, pode ser?"]){
  const s=session();await s.run("Quero uma pizza média metade calabresa e metade quatro queijos","Não, obrigado. Vou retirar no local.");
  assert.equal(s.cart.awaiting,"name");
  await s.send(message);assert.equal(s.cart.customer,"Ana Teste",message);assert.equal(s.cart.method,"Pix");assert.equal(s.cart.quote.total,4900);assert.equal(s.cart.phase,"review");
  await s.send("Sim, está tudo certo.");assert.equal(s.cart.phase,"confirmed");
 }
});


test("real customer: combined pickup declaration does not store copula as part of name",async()=>{
 const s=session();await s.run("Quero uma pizza média metade calabresa e metade quatro queijos","Não, obrigado. Vou retirar no local. Nome é Ana Teste.");
 assert.equal(s.cart.customer,"Ana Teste");assert.equal(s.cart.mode,"pickup");await s.run("Pix","Sim, está tudo certo.");assert.equal(s.cart.phase,"confirmed");
});


test("owner transcript: accept beverage offer, repeated yes, select Coca volume at current price",async()=>{
 const s=session();s.state.products.find(p=>p.id===10).price=1800;
 await s.run("Oi","Me manda o cardápio","Eu quero uma pizza m","Portuguesa e quatro queijos");
 const original=structuredClone(s.items);
 const list=await s.send("Quero adicionar alguma bebida");assert.match(list,/Guaraná/);assert.match(list,/Água mineral/);assert.match(list,/Coca-Cola 2 L.*18,00/);
 assert.equal(s.cart.awaiting,"drinkChoice");assert.equal(s.cart.offered,true);assert.deepEqual(s.items,original);
 const a=await s.send("Sim"),b=await s.send("Sim");assert.notEqual(a,b);assert.doesNotMatch(a+b,/Gostaria de acrescentar alguma bebida/);assert.deepEqual(s.items,original);
 const coke=await s.send("Uma coca cola");assert.match(coke,/350 ml/);assert.match(coke,/2 L/);assert.doesNotMatch(coke,/Guaraná/);assert.deepEqual(s.items,original);
 await s.send("2L");assert.deepEqual(s.items[0],original[0]);assert.equal(s.items.length,2);assert.equal(s.items[1].product,10);assert.equal(s.cart.awaiting,"mode");
 await s.run("vou retirar","Ana Teste","Pix");assert.equal(s.cart.quote.total,7500);await s.send("Sim");assert.equal(s.cart.phase,"confirmed");
});
test("upsell acceptance variants open real catalog options and never select implicitly",async()=>{
 for(const phrase of ["Sim","Sim, por favor","Quero sim","Pode sim","Quero adicionar alguma bebida","Gostaria de acrescentar uma bebida","Mais uma bebida","Quero incluir um refrigerante"]){
  const s=session();await s.run(first);const original=structuredClone(s.items);
  const r=await s.send(phrase);assert.match(r,/Coca-Cola/,phrase);assert.deepEqual(s.items,original,phrase);assert.equal(s.cart.awaiting,"drinkChoice");assert.ok(s.cart.drinkList.options.length);
  if(phrase.includes("refrigerante"))assert.doesNotMatch(r,/Água/);
  await s.send("Guaraná");assert.equal(s.items[1].product,7);assert.equal(s.cart.awaiting,"mode");
 }
});
test("beverage choice: ambiguous volume, decline, and stale price do not create an item",async()=>{
 const s=session();await s.run(first,"Sim");const original=structuredClone(s.items);
 await s.send("350 ml");assert.deepEqual(s.items,original);
 await s.send("não quero mais bebida");assert.deepEqual(s.items,original);assert.equal(s.cart.awaiting,"mode");
 const q=session();await q.run(first,"Sim","Uma coca cola");q.state.products.find(p=>p.id===10).price=1800;
 const r=await q.send("2L");assert.match(r,/atualizadas/);assert.equal(q.items.length,1);
});


test("open checkout questions interpret yes/no as missing information instead of restarting the request",async()=>{
 const base=[first,"Não, obrigado"],delivery=[...base,"Entrega"],address=[...delivery,"Ana Teste"],number=[...address,"Rua das Flores"],zone=[...address,"Rua das Flores 123"],method=[...zone,"Centro"];
 const setups=[["menuSize",["Quero uma pizza"]],["flavor",["Quero uma pizza M"]],["mode",base],["name",delivery],["address",address],["number",number],["zone",zone],["method",method]];
 for(const [slot,setup] of setups)for(const answer of ["Sim","Não","Pode ser","ok"]){
  const s=session();await s.run(...setup);assert.equal(s.cart.awaiting,slot);const prev=structuredClone(s.items);
  await s.send(answer);assert.equal(s.cart.awaiting,slot,slot+" / "+answer);assert.equal(s.cart.phase,"collect");assert.deepEqual(s.items,prev);
 }
});
test("side total query retains Coke volume selection and does not advance to delivery",async()=>{
 const s=session();await s.run(first,"Sim","Uma coca cola");const prev=structuredClone(s.items);
 const r=await s.send("quanto fica?");assert.match(r,/Qual bebida você prefere/);assert.doesNotMatch(r,/Vai ser para entrega/);assert.equal(s.cart.awaiting,"drinkChoice");assert.deepEqual(s.items,prev);
 await s.send("2L");assert.equal(s.items.length,2);assert.equal(s.items[1].product,10);assert.equal(s.cart.awaiting,"mode");
});
test("explicit addition after review updates total and demands a new confirmation",async()=>{
 const s=session();await s.run(first,"Não, obrigado","retirada","Ana Teste","Pix");const prev=structuredClone(s.items);assert.equal(s.cart.phase,"review");
 await s.send("acrescenta uma Coca 2L");assert.deepEqual(s.items[0],prev[0]);assert.equal(s.items[1].product,10);assert.equal(s.cart.quote.total,6200);assert.equal(s.cart.phase,"review");
 await s.send("Sim");assert.equal(s.cart.phase,"confirmed");
});
test("cash delivery: yes requests amount, no means exact change, insufficient cash stays pending",async()=>{
 const setup=[first,"Não, obrigado","Entrega","Ana Teste","Rua das Flores 123","Centro","Dinheiro"];
 const s=session();await s.run(...setup);assert.equal(s.cart.awaiting,"change");
 assert.match(await s.send("Sim"),/Para qual valor/);assert.equal(s.cart.awaiting,"change");assert.equal(s.cart.changeFor,null);
 await s.send("R$ 10");assert.equal(s.cart.awaiting,"change");assert.equal(s.cart.changeFor,null);
 await s.send("R$ 100");assert.equal(s.cart.phase,"review");assert.equal(s.cart.changeFor,10000);assert.equal(s.cart.quote.total,5300);
 const q=session();await q.run(...setup,"Não");assert.equal(q.cart.changeFor,0);assert.equal(q.cart.phase,"review");
});
test("ambiguous 350ml lists only matching volumes and unavailable beverage upsell is skipped",async()=>{
 const s=session();await s.run(first,"Sim");const prev=structuredClone(s.items);
 const r=await s.send("350 ml");assert.match(r,/Coca-Cola 350 ml/);assert.match(r,/Guaraná 350 ml/);assert.doesNotMatch(r,/Água mineral|Coca-Cola 2 L/);assert.deepEqual(s.items,prev);
 await s.send("Guaraná");assert.equal(s.items[1].product,7);
 const q=session();q.state.products.filter(p=>p.category==="Bebida").forEach(p=>{p.active=false});await q.run(first);assert.equal(q.cart.awaiting,"mode");
});


test("owner transcript: menu transposition, contextual Coca volume plus price, informal confirmation",async()=>{
 const s=session();s.state.products.find(p=>p.id===10).price=1800;
 await s.send("oi");assert.match(await s.send("quero o cardapaio"),/Cardápio/);
 await s.run("cardapio completo","quero uma pizza G quatro queijos e portuguesa","uma coca cola","a de 2l de 18 reais","retirada","ivan","dinheiro");
 assert.deepEqual(s.items.map(i=>i.product),[5,10]);assert.equal(s.cart.quote.total,8640);assert.equal(s.cart.phase,"review");
 await s.send("siim");assert.equal(s.cart.phase,"confirmed");
});
test("beverage reference uses price AND volume AND brand in both option contexts",async()=>{
 for(const legacy of [true,false])for(const [phrase,id] of [["quero a de 18 reais a coca cola",10],["a de 2 l por R$ 18,00",10],["a de 18 reais e 2 litros",10],["a de 350 ml de 8 reais",6],["a de R$ 18,00",10],["a de 350 ml de 18 reais",null],["2l de 20 reais",null],["quero a de 18 reais a guaraná",null],["a de 18,50 reais",null]]){
  const s=session();s.state.products.find(p=>p.id===10).price=1800;await s.run(first,...(legacy?["uma coca cola"]:["Sim","uma coca cola"]));const previous=structuredClone(s.items);
  await s.send(phrase);assert.deepEqual(s.items.slice(0,1),previous,phrase);
  if(id!==null){assert.equal(s.items.length,2,phrase);assert.equal(s.items[1].product,id,phrase)}
  else{assert.equal(s.items.length,1,phrase);assert.ok(s.cart.pendingDrink||s.cart.drinkList,phrase)}
 }
});
test("elongated yes is never a name, selection without choice, or question authorizing sale",async()=>{
 const s=session();await s.run(first,"Não","Retirada","siim");assert.equal(s.cart.customer,"");assert.equal(s.cart.awaiting,"name");assert.notEqual(s.cart.phase,"confirmed");
 await s.run("Ivan","Dinheiro");assert.equal(s.cart.phase,"review");await s.send("simm");assert.equal(s.cart.phase,"confirmed");
 const q=session();await q.run(first,"siim");assert.equal(q.cart.items.length,1);assert.equal(q.cart.awaiting,"drinkChoice");
});
test("stale price does not silently resolve a contextual drink",async()=>{
 const s=session();await s.run(first,"uma coca cola");s.state.products.find(p=>p.id===10).price=1800;
 assert.match(await s.send("a de 2l de 14 reais"),/atualizadas/);assert.equal(s.items.length,1);
 await s.send("a de 2l de 18 reais");assert.equal(s.items[1].product,10);
});
