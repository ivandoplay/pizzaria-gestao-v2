import test from "node:test";
import assert from "node:assert/strict";
import {isConversationalTurn,isSafeConversationalReply} from "../supabase/functions/_shared/integrations.js";

test("natural dialogue only receives social turns",()=>{
 assert.equal(isConversationalTurn("Estou com muita fome hoje"),true);
 assert.equal(isConversationalTurn("É minha primeira vez por aqui"),true);
 assert.equal(isConversationalTurn("Quanto custa a pizza?"),false);
 assert.equal(isConversationalTurn("Quero pedir uma pizza"),false);
 assert.equal(isConversationalTurn("Qual é o horário de vocês?"),false);
 assert.equal(isConversationalTurn(""),false);
});

test("social reply guard rejects invented commercial claims and catalog details",()=>{
 const state={products:[{name:"Calabresa"}]};
 assert.equal(isSafeConversationalReply("Que bom ter você por aqui! Como está seu dia?",state),true);
 assert.equal(isSafeConversationalReply("Temos Calabresa fresquinha hoje!",state),false);
 assert.equal(isSafeConversationalReply("Chega em 20 minutos!",state),false);
 assert.equal(isSafeConversationalReply("Aceitamos Pix sim.",state),false);
 assert.equal(isSafeConversationalReply("Vou confirmar para você.",state),false);
 assert.equal(isSafeConversationalReply("Tudo certo!\nComo posso ajudar?",state),false);
});
