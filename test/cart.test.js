import test from "node:test";
import assert from "node:assert/strict";
import {seed} from "../supabase/functions/_shared/core.js";
import {cartTurnLegacyForTests as cartTurn,cartTurnAi,safeCartContext} from "../supabase/functions/_shared/cart.js";
const s=seed(),settings={provider:"nvidia",emoji:false},env={NVIDIA_API_KEY:"fake",NVIDIA_MODEL:"nvidia/nemotron-3.5-super-vl-120b-a12b",PF_SYNTHETIC_TEST_DATA:true};
const fake=order=>async()=>({ok:true,json:async()=>({choices:[{message:{content:JSON.stringify({reply:"OK",order})}}]})});
test("carrinho persistente, cotação e confirmação idempotente",async()=>{
 let r=await cartTurn(s,null,"Quero uma pizza grande metade calabresa metade portuguesa",settings,env,()=>{throw Error("não deveria chamar IA")});assert.equal(r.cart.items.length,1);assert.deepEqual(r.cart.items[0].flavors,[1,4]);
 r=await cartTurn(s,r.cart,"Adicione Coca-Cola 2 litros, Cliente fictício, Rua Teste 123 Centro, cartão",{...settings},env,fake({intent:"update",items:[{product:1,qty:1,size:"G",flavors:[1,4],extras:[]},{product:10,qty:1}],customer:"Cliente fictício",address:"Rua Teste 123",zone:"Centro",method:"Cartão"}));assert.equal(r.cart.quote.total,7660);assert.equal(r.cart.phase,"review");
 r=await cartTurn(s,r.cart,"Pode confirmar",settings,env);assert.equal(r.cart.phase,"confirmed");
 r=await cartTurn(s,r.cart,"sim",settings,env);assert.match(r.reply,/já foi confirmada/);
});
test("refrigerantes não incluem água e falha preserva carrinho",async()=>{
 const r=await cartTurn(s,null,"Quais refrigerantes vocês têm?",settings,env);assert.match(r.reply,/Coca-Cola/);assert.doesNotMatch(r.reply,/Água/);
 const initial=await cartTurn(s,null,"Quero uma pizza grande metade calabresa metade portuguesa",settings,env);
 const fail=await cartTurnAi(s,initial.cart,"mais uma bebida",settings,env,async()=>{throw Error("offline")});assert.deepEqual(fail.cart,initial.cart);assert.equal(fail.fallback,false);assert.equal(fail.rule,"ai_provider_unavailable");
});

test("contexto enviado ao modelo omite identidade e endereço já armazenados",()=>{
 const context=safeCartContext({
  customer:"Ana Teste",
  address:"Rua das Flores 25",
  zone:"Centro",
  method:"Cartão",
  lastQuestion:"Ana, qual seu endereço para entrega?",
  items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:"sem cebola"}]
 });
 const serialized=JSON.stringify(context);
 assert.equal(context.hasCustomer,true);
 assert.equal(context.hasAddress,true);
 assert.equal(context.hasZone,true);
 assert.equal(serialized.includes("Ana Teste"),false);
 assert.equal(serialized.includes("Rua das Flores 25"),false);
 assert.equal(serialized.includes('"zone":"Centro"'),false);
 assert.equal(context.items[0].note,"sem cebola");
 assert.doesNotMatch(context.lastQuestion,/Ana|Rua das Flores/);
});
