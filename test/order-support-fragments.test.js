import test from "node:test";
import assert from "node:assert/strict";
import {seed} from "../supabase/functions/_shared/core.js";
import {cartTurnLegacyForTests as cartTurn} from "../supabase/functions/_shared/cart.js";

const settings={provider:"nvidia",agent_ops:true,test_mode:true,upsell:true,history:[],hours:{},instructions:"Somente simulação."};
const env={};
const noNetwork=async()=>{throw new Error("network disabled in deterministic support test")};

async function beginSupport(){
 let result=await cartTurn(seed(),null,"Meu pedido veio errado, quero falar com uma pessoa",settings,env,noNetwork);
 assert.match(result.reply,/número do pedido/i);
 result=await cartTurn(seed(),result.cart,"Pedido 1234.",settings,env,noNetwork);
 assert.match(result.reply,/O que você pediu e o que recebeu/i);
 return result;
}

test("support accumulates an order mismatch split across customer messages",async()=>{
 let result=await beginSupport();
 result=await cartTurn(seed(),result.cart,"Pedi calabresa.",settings,env,noNetwork);
 assert.match(result.reply,/o que chegou no lugar/i);
 assert.equal(result.cart.support.details,undefined);
 result=await cartTurn(seed(),result.cart,"Mas veio frango.",settings,env,noNetwork);
 assert.match(result.cart.support.details,/Pedi calabresa.*veio frango/i);
 assert.equal(result.cart.support.orderReference,"1234");
 assert.equal(result.cart.support.awaiting,"resolution");
 assert.doesNotMatch(result.reply,/O que você pediu e o que recebeu no lugar/i);
});

test("support accumulates fragments even when the received item is mentioned first",async()=>{
 let result=await beginSupport();
 result=await cartTurn(seed(),result.cart,"Veio frango.",settings,env,noNetwork);
 assert.match(result.reply,/o que você havia pedido/i);
 result=await cartTurn(seed(),result.cart,"Eu pedi calabresa.",settings,env,noNetwork);
 assert.match(result.cart.support.details,/Veio frango.*pedi calabresa/i);
 assert.equal(result.cart.support.orderReference,"1234");
 assert.equal(result.cart.support.awaiting,"resolution");
});

test("support does not lose a previously captured complete mismatch",async()=>{
 let result=await beginSupport();
 result=await cartTurn(seed(),result.cart,"Pedi calabresa, mas veio frango.",settings,env,noNetwork);
 const details=result.cart.support.details;
 result=await cartTurn(seed(),result.cart,"Obrigado.",settings,env,noNetwork);
 assert.equal(result.cart.support.details,details);
});
