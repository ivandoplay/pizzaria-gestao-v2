import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {TURN_ACTIONS,TURN_INTENTS,buildTurnContext} from "../supabase/functions/_shared/orchestrator.js";
import {dialogueOutcome} from "../supabase/functions/_shared/conversation.js";

const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const serviceMigration=read("../supabase/migrations/202612300001_autonomous_conversation_recovery.sql");
const queueMigration=read("../supabase/migrations/202612300003_queue_autonomous_recovery.sql");
const admin=read("../supabase/functions/pizza-flow-admin/index.ts");
const ui=read("../app.js");\nconst gateway=read("../server/gateway.js");\nconst core=read("../supabase/functions/_shared/core.js");

test("the public conversational contract has no human handoff intent or tool",()=>{
 assert.equal(TURN_INTENTS.includes("handoff"),false);
 assert.equal(TURN_ACTIONS.includes("human.request"),false);
 const context=buildTurnContext({products:[],pizzaSizes:[],zones:[]},null,"Quero falar com uma pessoa",{});
 assert.equal(context.policies.humanHandoffAvailable,false);
});

test("provider failure preserves an existing review and never emits handoff",()=>{
 const cart={phase:"review",awaiting:"review",quote:{total:4200},items:[{product:1,qty:1}]};
 const result=dialogueOutcome({cart,reply:"",fallback:true},cart,{});
 assert.equal(result.handoff,false);
 assert.equal(result.cart.phase,"review");
 assert.deepEqual(result.cart.quote,{total:4200});
 assert.match(result.reply,/pedido continua salvo/i);
});

test("database failure recovery keeps drafts and does not pause or alert a human",()=>{
 const fail=serviceMigration.match(/if p_operation='fail' then([\s\S]*?)elsif p_operation='finish' then/)?.[1]||"";
 assert.match(fail,/busy_event=null/);
 assert.doesNotMatch(fail,/paused=true|draft=null|pf_register_alert/);
 assert.match(serviceMigration,/Atendimento manual desativado/);
});

test("expired queue workers and manual outbound echoes cannot take over a conversation",()=>{
 assert.match(queueMigration,/ignored_manual_outbound/);
 assert.match(queueMigration,/worker_expired/);
 assert.doesNotMatch(queueMigration,/status','human/);
 assert.doesNotMatch(queueMigration,/Processamento interrompido; confira o pedido antes de retomar/);
});

test("admin and dashboard no longer expose a manual WhatsApp reply path",()=>{
 assert.doesNotMatch(admin,/human_reply|human_context|human_sent/);
 assert.doesNotMatch(ui,/human-reply|humanReply|handoffSettings|Transferência humana|Intervenção humana/);
});
\ntest("local gateway never labels paused conversations as human or pauses on technical errors",()=>{assert.doesNotMatch(gateway,/status="human"/);assert.match(gateway,/status="paused"/);assert.doesNotMatch(gateway,/if\(c\)c\.paused=true/);});\ntest("local core no longer requires a human handoff policy threshold",()=>{assert.doesNotMatch(core,/handoff_after/);assert.match(core,/Object\.keys\(v\)\.length===5/);});\n