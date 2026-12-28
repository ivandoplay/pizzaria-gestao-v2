import test from "node:test";
import assert from "node:assert/strict";
import {seed} from "../supabase/functions/_shared/core.js";
import {cartTurnLegacyForTests as cartTurn} from "../supabase/functions/_shared/cart.js";
const cfg={provider:"nvidia",agent_ops:true,emoji:false,test_mode:true,upsell:true};
const turn=(s,c,t)=>cartTurn(s,c,t,cfg,{},async()=>{throw Error("unexpected provider")});
test("replay user transcript: short portion name after greeting and catalog",async()=>{
 const s=seed();
 let r=await turn(s,null,"opa");r=await turn(s,r.cart,"cardapio");r=await turn(s,r.cart,"quero pedir uma batata");
 assert.ok(!r.fallback,r.reply);assert.equal(r.cart.items.length,1);assert.equal(r.cart.items[0].product,9);assert.equal(r.cart.items[0].qty,1);assert.match(r.reply,/Batata frita.*24,00/);
 for(const msg of ["não","retirada","Ivan","sim"])r=await turn(s,r.cart,msg);
 assert.equal(r.cart.phase,"confirmed");assert.equal(r.cart.quote.total,2400);assert.equal(r.cart.method,"");
});
test("portion variations are catalog grounded, including count",async()=>{
 const s=seed();for(const [msg,qty] of [["quero pedir uma batata",1],["duas batatas",2],["me vê uma porção de batata",1],["quero 3 porções de batata frita",3],["vou pedir batata frita",1],["quero comprar uma batata",1],["batata",1]]){
  const r=await turn(s,null,msg);assert.ok(!r.fallback,msg+": "+r.reply);assert.equal(r.cart.items[0].product,9,msg);assert.equal(r.cart.items[0].qty,qty,msg);assert.match(r.reply,/Batata frita/);
 }
});
test("new catalog item shorthand, not a hardcoded potato alias",async()=>{
 const s=seed();s.products.push({...s.products.find(p=>p.id===9),id:91,name:"Mandioca frita",price:1900});
 const r=await turn(s,null,"quero pedir duas mandiocas");assert.equal(r.cart.items[0].product,91);assert.equal(r.cart.items[0].qty,2);assert.match(r.reply,/38,00/);
});
test("ambiguous portion prompts instead of guessing; explicit choice keeps count",async()=>{
 const s=seed();s.products.push({...s.products.find(p=>p.id===9),id:91,name:"Batata rústica",price:2900});
 const a=await turn(s,null,"quero pedir duas batatas");assert.equal(a.cart.items.length,0);assert.match(a.reply,/Batata frita/);assert.match(a.reply,/Batata rústica/);
 const b=await turn(s,a.cart,"batata rústica");assert.equal(b.cart.items[0].product,91);assert.equal(b.cart.items[0].qty,2);assert.match(b.reply,/58,00/);
});
test("unavailable portion and insufficient stock are not silently substituted",async()=>{
 const s=seed();s.products.find(p=>p.id===9).stock=0;
 const a=await turn(s,null,"quero pedir uma batata");assert.equal(a.cart.items.length,0);assert.match(a.reply,/não está disponível/);
 s.products.find(p=>p.id===9).stock=1;const b=await turn(s,null,"quero duas batatas");assert.equal(b.cart.items.length,0);assert.ok(b.repair);
});
test("price inquiry for a short portion name is read-only",async()=>{
 const r=await turn(seed(),null,"quanto custa a batata?");assert.equal(r.cart.items.length,0);assert.match(r.reply,/Batata frita.*24,00/s);assert.ok(!r.fallback,r.reply);
});
test("portion added after pizza and pending drink list preserves both",async()=>{
 const s=seed();let r=await turn(s,null,"quero uma pizza grande de calabresa");r=await turn(s,r.cart,"quais bebidas vc tem??");r=await turn(s,r.cart,"quero adicionar uma batata");assert.deepEqual(r.cart.items.map(i=>i.product),[1,9]);assert.ok(r.cart.drinkList);r=await turn(s,r.cart,"a de 14 reais");assert.deepEqual(r.cart.items.map(i=>i.product),[1,9,10]);
});
test("name slot cannot be filled by bare product shorthand",async()=>{
 const s=seed();let r=await turn(s,null,"quero uma pizza grande de calabresa");r=await turn(s,r.cart,"não");r=await turn(s,r.cart,"retirada");assert.equal(r.cart.awaiting,"name");const b=await turn(s,r.cart,"Ivan");assert.equal(b.cart.items.length,1);assert.equal(b.cart.customer,"Ivan");
});

test("portion choice validates ordinal, price and expiry",async()=>{
 const s=seed();s.products.push({...s.products.find(p=>p.id===9),id:91,name:"Batata rústica",price:2900});
 const a=await turn(s,null,"quero duas batatas");
 const b=await turn(s,a.cart,"a segunda");assert.equal(b.cart.items[0].product,91);assert.equal(b.cart.items[0].qty,2);
 const stale=structuredClone(a.cart);stale.portionChoice.at=Date.now()-901000;
 const expired=await turn(s,stale,"batata rústica");assert.equal(expired.cart.items.length,0);assert.match(expired.reply,/expirou/);
 s.products.find(p=>p.id===91).price=3000;
 const changed=await turn(s,a.cart,"a segunda");assert.equal(changed.cart.items.length,0);assert.match(changed.reply,/mudaram/);
});
