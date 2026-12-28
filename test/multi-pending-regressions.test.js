import test from "node:test";
import assert from "node:assert/strict";
import {seed} from "../supabase/functions/_shared/core.js";
import {cartTurnLegacyForTests as cartTurn} from "../supabase/functions/_shared/cart.js";

const state=seed();
const settings={provider:"gemini",agent_ops:false,emoji:false,test_mode:false,history:[]};
const env={};
const noFetch=async()=>{throw Error("unexpected provider")};
const turn=(cart,text)=>cartTurn(state,cart,text,settings,env,noFetch);

test("one message resolves both pending pizza size and Coca-Cola volume without losing either item",async()=>{
 const pizza=await turn(null,"Quero uma pizza calabresa");
 assert.equal(pizza.cart.items.length,1);
 assert.equal(pizza.cart.items[0].size,null);

 const drink=await turn(pizza.cart,"Quero uma Coca-Cola");
 assert.equal(drink.cart.items.length,1);
 assert.equal(drink.cart.pendingDrink,true);

 const resolved=await turn(drink.cart,"Grande e a de 2 litros");
 assert.equal(resolved.cart.items.length,2);
 assert.equal(resolved.cart.items.find(x=>state.products.find(p=>p.id===x.product)?.category==="Pizza")?.size,"G");
 assert.ok(resolved.cart.items.some(x=>x.product===10),"the 2-liter Coca-Cola must be added");
 assert.equal(resolved.cart.pendingDrink,false);
 assert.equal(resolved.cart.phase,"collect");
});

test("resolving the drink first keeps the pizza size pending for the next turn",async()=>{
 const pizza=await turn(null,"Quero uma pizza calabresa");
 const drink=await turn(pizza.cart,"Quero uma Coca-Cola");
 const resolved=await turn(drink.cart,"A de 2 litros");
 assert.equal(resolved.cart.items.length,2);
 assert.equal(resolved.cart.pendingDrink,false);
 assert.equal(resolved.cart.items.find(x=>state.products.find(p=>p.id===x.product)?.category==="Pizza")?.size,null);
 const sized=await turn(resolved.cart,"Grande");
 assert.equal(sized.cart.items.find(x=>state.products.find(p=>p.id===x.product)?.category==="Pizza")?.size,"G");
 assert.equal(sized.cart.items.some(x=>x.product===10),true);
});
