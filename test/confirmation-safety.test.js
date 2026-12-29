import test from "node:test";
import assert from "node:assert/strict";
import {reviewYes} from "../supabase/functions/_shared/cart.js";
import {dialogueOutcome} from "../supabase/functions/_shared/conversation.js";

test("confirmation accepts a standalone typo without accepting unrelated checkout details",()=>{
 assert.equal(reviewYes("Comfirmar"),true);
 assert.equal(reviewYes("quero confirmar o pedido"),true);
 assert.equal(reviewYes("Sim, pode confirmar."),true);
 assert.equal(reviewYes("Sim, está tudo certinho."),true);
 assert.equal(reviewYes("Sim, tudo certo, pode confirmar"),true);
 assert.equal(reviewYes("Sim, está certinho. Pode confirmar."),false);
 assert.equal(reviewYes("É Ana Teste. Vou pagar no Pix na retirada, tá?"),false);
 assert.equal(reviewYes("não quero confirmar o pedido"),false);
 assert.equal(reviewYes("pode confirmar depois que eu falar com minha esposa"),false);
});

test("two interpretation failures preserve the exact reviewed cart and quote",()=>{
 const quote={subtotal:4800,fee:0,total:4800};
 const previous={phase:"review",awaiting:"review",quote,items:[{product:1,qty:1,size:"G",flavors:[1]}],misses:1};
 const result=dialogueOutcome({cart:{...previous},fallback:true,reply:"Não entendi."},previous,{});
 assert.equal(result.cart.phase,"review");
 assert.equal(result.cart.awaiting,"review");
 assert.deepEqual(result.cart.quote,quote);
 assert.deepEqual(result.cart.items,previous.items);
});

test("repeated failures preserve items and request clarification without human handoff",()=>{
 const quote={subtotal:4800,fee:0,total:4800};
 const previous={phase:"review",awaiting:"review",quote,items:[{product:1,qty:1,size:"G",flavors:[1]}],misses:2};
 const result=dialogueOutcome({cart:{...previous},fallback:true,reply:"Não entendi."},previous,{});
 assert.equal(result.handoff,false);
 assert.equal(result.cart.phase,"collect");
 assert.equal(result.cart.awaiting,"");
 assert.equal(result.cart.quote,null);
 assert.deepEqual(result.cart.items,previous.items);
 assert.equal(result.cart.needsReview,true);
 assert.match(result.reply,/carrinho continua salvo/i);
});
