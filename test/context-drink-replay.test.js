import test from "node:test";
import assert from "node:assert/strict";
import {seed} from "../supabase/functions/_shared/core.js";
import {cartTurnLegacyForTests as cartTurn} from "../supabase/functions/_shared/cart.js";
import {evalStep} from "../supabase/functions/_shared/dialogue-eval.js";
const state=seed(),cfg={provider:"nvidia",model:"fake",agent_ops:true,emoji:false,test_mode:true};
state.products.find(p=>p.id===10).price=1800;
const noFetch=async()=>{throw Error("unexpected network call")};
const turn=(cart,message)=>cartTurn(state,cart,message,cfg,{},noFetch);
const run=async messages=>{let r={cart:null};for(const message of messages){r=await turn(r.cart,message);assert.ok(!r.fallback,message+": "+r.reply);}return r};
test("replay: contextual beverage inquiry and price selection, with delivery and Pix",async()=>{
 const initial=await run(["oi","quero pedir uma pizza","quantos pedaços é a G","quero uma G","calabresa e portuguesa"]);
 const before=structuredClone(initial.cart.items);
 const options=await turn(initial.cart,"sim quais vc tem??");
 assert.ok(!options.fallback);assert.match(options.reply,/Coca-Cola 2 L/i);assert.match(options.reply,/18,00/);
 assert.deepEqual(options.cart.items,before);assert.ok(options.cart.drinkList);
 const selected=await turn(options.cart,"Coca cola de 18 reais");
 assert.ok(!selected.fallback);assert.deepEqual(selected.cart.items.map(x=>x.product),[1,10]);
 assert.deepEqual(selected.cart.items[0].flavors,[1,4]);assert.equal(selected.cart.items[0].size,"G");
 let r=selected;
 for(const message of ["entrega","jefferson","rua das flores 25","centro","pix","pode sim"]){r=await turn(r.cart,message);assert.ok(!r.fallback,message+": "+r.reply);}
 assert.equal(r.cart.phase,"confirmed");assert.equal(r.cart.quote.total,8060);assert.equal(r.cart.method,"Pix");assert.equal(r.cart.mode,"delivery");assert.ok(!r.cart.orderId);
});
test("beverage aliases and selection by displayed price or position",async()=>{
 for(const question of ["quais bebidas vc tem??","sim, quais vocês têm?","me fala quais tem","quais tem?"]){
  const a=await run(["Quero uma pizza grande de calabresa"]);
  const b=await turn(a.cart,question);
  assert.ok(!b.fallback,question);assert.match(b.reply,/Coca-Cola 2 L/i,question);assert.ok(b.cart.drinkList,question);
  for(const selection of ["a de 18","Coca cola de 18 reais","a última","quuero uma coca cola 2L"]){
   const c=await turn(b.cart,selection);
   assert.ok(!c.fallback,selection);assert.deepEqual(c.cart.items.map(x=>x.product),[1,10],selection);
  }
  const cheapest=await turn(b.cart,"a mais barata");
  assert.deepEqual(cheapest.cart.items.map(x=>x.product),[1,8]);
  const no=await turn(b.cart,"não");
  assert.equal(no.cart.items.length,1);
 }
});
test("pickup: preserve separate and compound checkout flows",async()=>{
 for(const messages of [
 ["Quero uma pizza grande de calabresa, por favor.","Não, obrigado. Só a pizza mesmo.","Retirada no balcão, por favor.","É Ana Teste.","Vou pagar no Pix na retirada.","Sim, pode confirmar."],
 ["Quero uma pizza grande de calabresa","Não, obrigado. Quero retirar no balcão, nome Ana Teste, pagar Pix na retirada.","Sim"]
 ]){
  const r=await run(messages);assert.equal(r.cart.phase,"confirmed");assert.equal(r.cart.quote.total,4800);assert.equal(r.cart.mode,"pickup");assert.equal(r.cart.customer,"Ana Teste");assert.equal(r.cart.method,"Pix");assert.ok(!r.cart.orderId);
 }
});
test("evaluation does not imply attendee model coverage when rules do all work",async()=>{
 const providers={settings:{provider:"nvidia",model:"fake"},NVIDIA_API_KEY:"fake",NVIDIA_MODEL:"fake"};
 const fake=async(url)=>{assert.match(url,/integrate\.api\.nvidia/);return {ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({reply:"Quero uma pizza grande de calabresa",order:null})}}]})}};
 const r=await evalStep({scenarioId:"checkout",customerProvider:"nvidia",attendantProvider:"nvidia"},providers,fake);
 assert.equal(r.calls.attendant,2);assert.equal(r.grade.modelCovered,false);assert.deepEqual(r.grade.modelCoverage,{customer:1,attendant:0,attendantHttp:2});
});

test("multiple factual questions answer both topics without adding items",async()=>{
 const q=await turn(null,"oi, queria saber quais sabores vcs tem e quantos pedaços vem na pizza grande?");
 assert.match(q.reply,/Calabresa/);assert.match(q.reply,/pedaços/);assert.equal(q.cart.items.length,0);assert.ok(!q.fallback);
 const r=await turn(null,"Tem calabresa e portuguesa. Quanto custa a grande? E quantos pedaços tem?");
 assert.match(r.reply,/Calabresa.*48,00/);assert.match(r.reply,/Portuguesa.*67,20/);assert.match(r.reply,/pedaços/);assert.equal(r.cart.items.length,0);assert.ok(!r.fallback);
 const s=await turn(null,"Grande custa quanto? E quantos pedaços tem?");
 assert.match(s.reply,/48,00/);assert.match(s.reply,/pedaços/);assert.equal(s.cart.items.length,0);assert.ok(!s.fallback);
 const available=await turn(null,"ah entendi, mas vcs tem calabresa e portuguesa? queria meio a meio");
 assert.match(available.reply,/Calabresa e Portuguesa/i);assert.match(available.reply,/combinar/i);assert.equal(available.cart.items.length,0);assert.ok(!available.fallback);
});
test("explicit beverage choice plus factual question adds one item and answers the question",async()=>{
 const a=await run(["Quero uma pizza grande de calabresa","sim quais vc tem??"]);
 for(const message of ["vou querer a coca de 18 reais então, mas ainda não me falaram quantos pedaços tem a grande?","eu quero a coca de 18 reais, mas preciso saber quantos pedaços vem na grande antes de fechar, consegue ver?"]){
  const b=await turn(a.cart,message);assert.ok(!b.fallback,b.reply);assert.match(b.reply,/pedaços/);assert.deepEqual(b.cart.items.map(i=>i.product),[1,10]);assert.equal(b.cart.items[1].qty,1);assert.match(b.reply,/posso entregar.*retirar no balcão/i);
 }
});
test("purchase plus characteristic question uses catalog without inferring missing facts",async()=>{
 const r=await turn(null,"eu quero uma pizza grande meio a meio de calabresa e portuguesa, mas antes de fechar preciso saber quantos pedaços ela tem, vcs conseguem ver isso?");
 assert.ok(!r.fallback,r.reply);assert.match(r.reply,/pedaços/);assert.equal(r.cart.items.length,1);assert.deepEqual(r.cart.items[0].flavors,[1,4]);assert.equal(r.cart.items[0].size,"G");
});

test("live lab regression: cheapest beverage qualifier is resolved with explicit volume and checkout details",async()=>{
 const a=await turn(null,"Quero uma Coca-Cola");
 assert.ok(!a.fallback);assert.match(a.reply,/350 ml/);
 const selected=await turn(a.cart,"Quero a de 350 ml, a mais barata.");
 assert.ok(!selected.fallback,selected.reply);
 assert.equal(selected.cart.items.length,1,selected.reply);
 assert.equal(state.products.find(p=>p.id===selected.cart.items[0].product)?.name,"Coca-Cola 350 ml");
 const b=await turn(selected.cart,"Retirar, nome Ana Teste.");
 assert.ok(!b.fallback,b.reply);
 assert.equal(b.cart.items.length,1,b.reply);
 assert.equal(b.cart.mode,"pickup");
 assert.equal(b.cart.customer,"Ana Teste");
 assert.equal(b.cart.quote.total,800);
 assert.notEqual(b.cart.phase,"confirmed");
 const c=await turn(b.cart,"Sim, pode confirmar.");
 assert.ok(!c.fallback,c.reply);
 assert.equal(c.cart.phase,"confirmed");
 assert.equal(c.cart.quote.total,800);
});
