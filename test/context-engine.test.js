import test from "node:test";
import assert from "node:assert/strict";
import {selectConversationContext} from "../supabase/functions/_shared/context-engine.js";

test("short answers use the immediately preceding assistant question",()=>{
 const result=selectConversationContext({message:"A segunda",history:[{role:"atendente",text:"Qual dessas bebidas você prefere, a primeira ou a segunda?"}],cart:{phase:"collect",awaiting:"drinkChoice",items:[]}});
 assert.equal(result.intent,"short_contextual_reply");
 assert.equal(result.conversationState.shortReply,true);
 assert.match(result.conversationState.lastAssistantQuestion,/primeira ou a segunda/i);
 assert.ok(result.selectedSkills.some(x=>x.id==="context_short_reply"));
});

test("a side price question keeps an active cart intact",()=>{
 const result=selectConversationContext({message:"Quanto custa a Coca de 2 litros?",history:[],cart:{phase:"collect",items:[{product:1}],awaiting:"name"}});
 assert.equal(result.intent,"price_inquiry");
 assert.equal(result.conversationState.hasActiveCart,true);
 assert.ok(result.selectedSkills.some(x=>x.id==="context_cart_continuity"));
 assert.ok(result.selectedSkills.some(x=>x.id==="context_price"));
});

test("checkout context and unresolved slot are carried without exposing personal values",()=>{
 const result=selectConversationContext({message:"Centro",history:[{role:"atendente",text:"Qual é o seu bairro?"}],cart:{phase:"collect",awaiting:"zone",zone:"Centro",customer:"Ivan",address:"Rua particular 123",items:[]}});
 assert.equal(result.conversationState.awaiting,"zone");
 assert.equal(result.conversationState.lastAssistantQuestion,null);
 assert.ok(result.selectedSkills.some(x=>x.id==="context_checkout"));
 assert.doesNotMatch(JSON.stringify(result),/Rua particular 123|Ivan/);
});

test("delivery, payment and menu guidance are selected from the current intent",()=>{
 const delivery=selectConversationContext({message:"Vocês entregam no meu bairro?"});
 assert.equal(delivery.intent,"fulfillment_inquiry");
 assert.ok(delivery.selectedSkills.some(x=>x.id==="context_delivery"));
 const payment=selectConversationContext({message:"Posso pagar no Pix?"});
 assert.equal(payment.intent,"payment_inquiry");
 assert.ok(payment.selectedSkills.some(x=>x.id==="context_payment"));
 const menu=selectConversationContext({message:"Quais sabores de pizza vocês têm?"});
 assert.equal(menu.intent,"menu_inquiry");
 assert.ok(menu.selectedSkills.some(x=>x.id==="context_menu"));
});

test("recommendation requests receive consultative guidance",()=>{
 const result=selectConversationContext({message:"É minha primeira vez, qual você recomenda?"});
 assert.equal(result.intent,"recommendation");
 assert.ok(result.selectedSkills.some(x=>x.id==="context_recommendation"));
});

test("audio and photo signals select media-specific handling",()=>{
 const result=selectConversationContext({message:"",hasAudio:true,hasPhoto:true});
 assert.ok(result.selectedSkills.some(x=>x.id==="context_audio"));
 assert.ok(result.selectedSkills.some(x=>x.id==="context_photo"));
});

test("a correction is recognized without clearing existing cart context",()=>{
 const result=selectConversationContext({message:"Na verdade, troca a grande por média",cart:{phase:"collect",items:[{product:1}]}});
 assert.equal(result.intent,"order_change");
 assert.equal(result.conversationState.hasActiveCart,true);
 assert.ok(result.selectedSkills.some(x=>x.id==="context_order_change"));
 assert.ok(result.selectedSkills.some(x=>x.id==="context_correction"));
});

test("a short contextual affirmative is recognized but remains guidance, not authorization",()=>{
 const result=selectConversationContext({message:"Pode sim",history:[{role:"atendente",text:"Posso confirmar o resumo do pedido?"}],cart:{phase:"review",awaiting:"review",quote:{total:4800},items:[{product:1}]}});
 assert.equal(result.intent,"short_contextual_reply");
 assert.equal(result.conversationState.shortReply,true);
 assert.ok(result.selectedSkills.some(x=>x.id==="context_short_reply"));
});

test("sensitive data inside a stored last question is never copied into model context",()=>{
 const result=selectConversationContext({message:"Quero conferir um detalhe",cart:{phase:"collect",awaiting:"upsell",items:[{product:1}],lastQuestion:"Cliente: Pessoa Fictícia Identificável Endereço: Rua das Acácias Secretas 912"}});
 const serialized=JSON.stringify(result);
 assert.doesNotMatch(serialized,/Acácias Secretas|912|Pessoa Fictícia Identificável/);
 assert.equal(result.conversationState.lastAssistantQuestion,null);
 assert.equal(result.conversationState.shortReply,false);
});

test("a short sentence is not automatically treated as an acknowledgment",()=>{
 const result=selectConversationContext({message:"Quero conferir um detalhe",cart:{phase:"collect",awaiting:"upsell",items:[]}});
 assert.equal(result.conversationState.shortReply,false);
 assert.notEqual(result.intent,"short_contextual_reply");
});

test("price objections are handled consultatively without pressure",()=>{
 const result=selectConversationContext({message:"Achei um pouco caro"});
 assert.equal(result.intent,"objection");
 assert.ok(result.selectedSkills.some(x=>x.id==="context_objection"));
});

test("social messages do not restart the ordering flow",()=>{
 const result=selectConversationContext({message:"Valeu!",cart:{phase:"collect",items:[{product:1}],awaiting:"name"}});
 assert.equal(result.intent,"social");
 assert.ok(result.selectedSkills.some(x=>x.id==="context_social"));
 assert.ok(result.selectedSkills.some(x=>x.id==="context_cart_continuity"));
});
