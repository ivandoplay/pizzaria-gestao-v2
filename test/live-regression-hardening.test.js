import test from "node:test";
import assert from "node:assert/strict";
import {seed} from "../supabase/functions/_shared/core.js";
import {cartTurnLegacyForTests as cartTurn} from "../supabase/functions/_shared/cart.js";
const s=seed(),cfg={provider:"nvidia",agent_ops:true,emoji:false,test_mode:true,upsell:true};
const turn=(c,t)=>cartTurn(s,c,t,cfg,{},async()=>{throw Error("unexpected provider")});
async function run(messages,cart=null){let r={cart};for(const t of messages){r=await turn(r.cart,t);assert.ok(!r.fallback,t+": "+r.reply)}return r}
test("live checkout turn2: refuse drink and give pickup data in one turn",async()=>{
 const r=await run(["Quero uma pizza grande de calabresa","Não, obrigado. Só a pizza mesmo. Retiro no balcão, nome Ana Teste."]);
 assert.equal(r.cart.mode,"pickup");assert.equal(r.cart.customer,"Ana Teste");assert.equal(r.cart.method,"");assert.equal(r.cart.items.length,1);assert.equal(r.cart.phase,"review");assert.equal(r.cart.quote.total,4800);assert.doesNotMatch(r.reply,/Gostaria de acrescentar|Como prefere pagar/);
 assert.equal((await turn(r.cart,"Sim")).cart.phase,"confirmed");
});
test("live drink turn2: contextual volume and pickup together",async()=>{
 const a=await run(["Quero uma Coca-Cola"]);
 const b=await turn(a.cart,"Vou levar a de 350 ml. Retirada no balcão, nome Ana Teste.");
 assert.ok(!b.fallback,b.reply);assert.equal(b.cart.items.length,1);assert.equal(b.cart.items[0].product,6);assert.equal(b.cart.mode,"pickup");assert.equal(b.cart.pendingDrink,false);assert.equal(b.cart.phase,"review");assert.equal(b.cart.quote.total,800);
});
test("live correction: restrictive restatement removes only explicitly rejected complete pizza",async()=>{
 const a=await run(["Quero uma pizza grande de calabresa","Mais uma pizza grande de Margherita","e uma coca 2L","Retirada","Ana"]);
 const b=await turn(a.cart,"Só quero uma Margherita grande, não calabresa também.");
 assert.ok(!b.fallback,b.reply);assert.equal(b.cart.items.length,2);assert.deepEqual(b.cart.items.map(i=>i.product),[2,10]);assert.equal(b.cart.items[0].lineId,a.cart.items[1].lineId);assert.equal(b.cart.phase,"review");assert.equal(b.cart.awaiting,"review");
});
test("live correction: replace original only when desired pizza is absent",async()=>{
 const a=await run(["Quero uma pizza grande de calabresa","Não","Retirada","Ana"]);
 const b=await turn(a.cart,"Só quero uma Margherita grande, não calabresa também.");
 assert.ok(!b.fallback,b.reply);assert.equal(b.cart.items.length,1);assert.equal(b.cart.items[0].product,2);assert.equal(b.cart.items[0].lineId,a.cart.items[0].lineId);
});
test("live correction: reject ambiguous whole-line deletion of half-and-half pizza",async()=>{
 const a=await run(["Quero uma pizza grande de calabresa e portuguesa","Não","Retirada","Ana"]);
 const b=await turn(a.cart,"Só quero uma Margherita grande, não calabresa também.");
 assert.deepEqual(b.cart.items,a.cart.items);assert.ok(b.repair);assert.notEqual(b.cart.awaiting,"review");
});
test("live stress half-and-half price, read-only",async()=>{
 const r=await turn(null,"grande meio a meio de calabresa e portuguesa, quanto fica?");
 assert.ok(!r.fallback,r.reply);assert.match(r.reply,/57,60/);assert.equal(r.cart.items.length,0);assert.notEqual(r.cart.phase,"confirmed");
});
test("live slang total answers subtotal first and preserves items",async()=>{
 const a=await run(["Quero uma pizza grande de calabresa"]);
 const b=await turn(a.cart,"blz e ta dando quanto ate agora??");
 assert.ok(!b.fallback,b.reply);assert.match(b.reply,/^Subtotal dos itens: R\$\s*48,00/);assert.deepEqual(b.cart.items,a.cart.items);
});
test("live recommendations answer natural formulations, no invented popularity",async()=>{
 for(const t of ["qual pizza vc recomenda?","me recomenda uma pizza boa aí","o que vcs sugerem?","qual sabor mais vendido?"]){
  const r=await turn(null,t);assert.ok(!r.fallback,t+": "+r.reply);assert.match(r.reply,/Posso sugerir/);assert.match(r.reply,/Calabresa/);assert.equal(r.cart.items.length,0);
 }
});
test("live checkout multi: pizza, pickup and spontaneous Pix",async()=>{
 for(const t of ["Quero uma pizza grande de calabresa para retirada, vou pagar no Pix.","Quero uma pizza grande de calabresa. Retiro no balcão. Pago Pix na retirada."]){
  const r=await turn(null,t);assert.ok(!r.fallback,r.reply);assert.equal(r.cart.items.length,1);assert.equal(r.cart.mode,"pickup");assert.equal(r.cart.method,"Pix");assert.match(r.reply,/Qual é o seu nome/);assert.equal(r.cart.phase,"collect");
 }
});
test("live compound: choose pending Coca 350 and add pizza in same turn",async()=>{
 const a=await run(["Quero uma Coca-Cola"]);
 for(const t of ["Vou levar a de 350 ml e quero uma pizza grande de calabresa","Vou levar a de 350 ml. Mais uma pizza grande de calabresa."]){
  const b=await turn(a.cart,t);assert.ok(!b.fallback,b.reply);assert.deepEqual(b.cart.items.map(i=>i.product),[6,1]);assert.equal(b.cart.pendingDrink,false);assert.match(b.reply,/posso entregar.*retirar no balcão/);
 }
});
test("compound stale beverage list cannot add old price silently",async()=>{
 const a=await run(["Quero uma Coca-Cola"]);const changed=structuredClone(s);changed.products.find(p=>p.id===6).price+=100;
 const b=await cartTurn(changed,a.cart,"Vou levar a de 350 ml. Retirada no balcão.",cfg,{},async()=>{throw Error("no provider")});
 assert.equal(b.cart.items.length,0);assert.notEqual(b.cart.phase,"confirmed");
});
