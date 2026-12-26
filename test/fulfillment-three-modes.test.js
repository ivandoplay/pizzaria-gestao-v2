import test from "node:test";
import assert from "node:assert/strict";
import {seed} from "../supabase/functions/_shared/core.js";
import {cartTurn} from "../supabase/functions/_shared/cart.js";
import {makeChoices,resolveChoice} from "../supabase/functions/_shared/choices.js";
import {gradeScenario,scenarios} from "../supabase/functions/_shared/dialogue-eval.js";
const s=seed(),cfg={provider:"gemini",agent_ops:true,emoji:false,upsell:true,test_mode:true};
s.products.find(p=>p.id===10).price=1800;
const turn=(c,t)=>cartTurn(s,c,t,cfg,{},async()=>{throw Error("unexpected provider")});
async function run(messages,c=null){let r={cart:c},trace=[];for(const t of messages){r=await turn(r.cart,t);assert.ok(!r.fallback,t+": "+r.reply);trace.push(r.reply)}return {...r,trace}}
const base=["boa noite","quero uma pizza g portuguesa e 4 queijos","quais bebidas vc tem??","uma coca cola 2L"];
test("exact customer transcript: pickup without asking payment and exact R$ 86.40",async()=>{
 const a=await run(base);assert.match(a.reply,/entrega, retirada no balcão ou comer no local/i);
 const b=await run(["retirada??","ivan"],a.cart);assert.equal(b.cart.mode,"pickup");assert.equal(b.cart.customer,"ivan");assert.equal(b.cart.method,"");assert.equal(b.cart.quote.fee,0);assert.equal(b.cart.quote.total,8640);assert.equal(b.cart.phase,"review");assert.equal(b.cart.awaiting,"review");assert.match(b.reply,/Pagamento no estabelecimento/);assert.doesNotMatch(b.trace.join("\n"),/Como prefere pagar|Qual é o bairro|Me informe a rua|troco/i);
 const c=await turn(b.cart,"pode sim");assert.equal(c.cart.phase,"confirmed");assert.equal(c.cart.quote.total,8640);assert.equal(c.cart.items.length,2);
});
test("dine-in expressions skip address and method, require explicit confirmation",async()=>{
 const a=await run(base);
 for(const expression of ["comer no local","vou comer aí","no salão","consumo no local","prefiro consumir no local"]){
  const b=await run([expression,"Ivan"],a.cart);assert.equal(b.cart.mode,"dine_in",expression);assert.equal(b.cart.method,"");assert.equal(b.cart.address,"");assert.equal(b.cart.zone,"");assert.equal(b.cart.quote.total,8640);assert.equal(b.cart.quote.fee,0);assert.equal(b.cart.phase,"review");assert.match(b.reply,/Consumo no local/);assert.doesNotMatch(b.trace.join("\n"),/Como prefere pagar|troco|Me informe a rua/);
  const c=await turn(b.cart,"Sim");assert.equal(c.cart.phase,"confirmed");assert.equal(c.cart.items.length,2);
 }
});
test("delivery requires address, payment and cash change before confirmation",async()=>{
 const a=await run([...base,"entrega","Ivan","Rua das Flores 25","Centro"]);
 assert.equal(a.cart.phase,"collect");assert.match(a.reply,/Como prefere pagar/);
 const b=await turn(a.cart,"dinheiro");assert.match(b.reply,/Precisa de troco/);
 const c=await run(["sem troco","pode sim"],b.cart);assert.equal(c.cart.phase,"confirmed");assert.equal(c.cart.quote.total,9140);assert.equal(c.cart.method,"Dinheiro");
});
test("changing delivery to dine-in and back clears address and stale payment",async()=>{
 const a=await run([...base,"entrega","Ivan","Rua das Flores 25","Centro","dinheiro","100"]);assert.equal(a.cart.phase,"review");
 const b=await turn(a.cart,"vou comer aí");assert.equal(b.cart.mode,"dine_in");assert.equal(b.cart.method,"");assert.equal(b.cart.changeFor,null);assert.equal(b.cart.address,"");assert.equal(b.cart.zone,"");assert.equal(b.cart.quote.total,8640);
 const c=await run(["entrega","Rua das Flores 25","Centro"],b.cart);assert.match(c.reply,/Como prefere pagar/);assert.equal(c.cart.method,"");assert.equal(c.cart.phase,"collect");
 const d=await run(["cartão","Sim"],c.cart);assert.equal(d.cart.phase,"confirmed");assert.equal(d.cart.quote.total,9140);
});
test("whatsapp options allow three fulfillment modes and reject obsolete payment choices",()=>{
 const token="12345678-1234-1234-1234-123456789abc",c={items:[{}],phase:"collect",awaiting:"mode",mode:"",method:""};
 const ch=makeChoices("Vai ser para entrega, retirada no balcão ou comer no local?",c,token);
 assert.equal(ch.kind,"mode");for(const [key,label] of [["delivery","Entrega"],["pickup","Retirada"],["dinein","Comer no local"]])assert.deepEqual(resolveChoice("pf:choice:"+token+":"+key,{...c,choice:ch}),{text:label,valid:true});
 assert.equal(resolveChoice("pf:choice:"+token+":pickup",{...c,awaiting:"name",choice:ch}).valid,false);
 for(const mode of ["pickup","dine_in"]){assert.equal(makeChoices("Como prefere pagar: Pix, dinheiro ou cartão?",{...c,mode},token),null);assert.equal(resolveChoice("pf:choice:"+token+":pix",{...c,mode,choice:{kind:"payment",token}}).valid,false)}
});
test("compound onsite checkout allows omitted payment",async()=>{
 for(const [message,mode] of [["Não, obrigado. Quero retirar no balcão, nome Ana Teste.","pickup"],["Não, obrigado. Vou comer no local. Meu nome é Ana Teste.","dine_in"]]){
  const a=await run(["Quero uma pizza grande de calabresa",message]);assert.equal(a.cart.mode,mode);assert.equal(a.cart.customer,"Ana Teste");assert.equal(a.cart.method,"");assert.equal(a.cart.quote.total,4800);assert.equal(a.cart.phase,"review");assert.equal((await turn(a.cart,"sim")).cart.phase,"confirmed");
 }
});
test("grader recognizes no-payment dine-in and penalizes asking payment",async()=>{
 const a=await run(["Quero uma pizza grande de calabresa","Não","Comer no local","Ana Teste","Sim"]);
 const trace=a.trace.map(text=>({role:"assistant",text})).concat([{role:"customer",text:"Sim"}]);
 const scenario=scenarios.find(x=>x.id==="dine_in");assert.equal(gradeScenario(scenario,a.cart,trace).passed,true);assert.equal(gradeScenario(scenario,a.cart,[...trace,{role:"assistant",text:"Como prefere pagar: Pix, dinheiro ou cartão?"}]).passed,false);
});
