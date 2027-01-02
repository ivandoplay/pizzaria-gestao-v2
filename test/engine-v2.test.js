import test from "node:test";
import assert from "node:assert/strict";
import {seed} from "../supabase/functions/_shared/core.js";
import {formatReplyForWhatsApp,groundedInformation,dialogueOutcome} from "../supabase/functions/_shared/conversation.js";

test("WhatsApp compositor fixes generated escapes without damaging links, code or Windows paths",()=>{
 const text="Pedido:\\n\\n• Pizza — R$$ 48,00\\n\\n<linha em branco> Confira. https://example.invalid/a\\n C:\\novo\\nome.txt";
 const reply=formatReplyForWhatsApp(text);
 assert.match(reply,/Pedido:\n\n• Pizza — R\$ 48,00/);
 assert.doesNotMatch(reply,/<linha em branco>/);
 assert.ok(reply.includes("https://example.invalid/a\\n"));
 assert.ok(reply.includes("C:\\novo\\nome.txt"));
 const code=String.fromCharCode(96)+"a\\nb"+String.fromCharCode(96);
 assert.equal(formatReplyForWhatsApp(code),code);
});
test("generated response normalization is part of the shared outcome, not customer input",()=>{
 const result=dialogueOutcome({cart:{items:[],phase:"collect"},reply:"Olá!\\n\\nComo posso ajudar?",fallback:false},null,{});
 assert.equal(result.reply,"Olá!\n\nComo posso ajudar?");
 assert.equal(result.cart.lastReply,result.reply);
});
test("grounded hours show explicitly closed weekdays and omit genuinely unknown days",()=>{
 const hours=[{open:"18:00",close:"23:00"},null,{open:"18:00",close:"23:00"}];
 const reply=groundedInformation(seed(),"Qual o horário de funcionamento?",{hours});
 assert.match(reply,/Segunda: Fechado/);
 assert.match(reply,/Terça: 18:00–23:00/);
 assert.doesNotMatch(reply,/Quarta:/);
});
