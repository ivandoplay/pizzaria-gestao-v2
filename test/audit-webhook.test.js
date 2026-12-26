import test from "node:test";
import assert from "node:assert/strict";
// All network and Deno entrypoints are replaced before importing the real handler.
let handler,seen=[],finished=[],cfg,mode="queue",threadCart=null;
const secret="synthetic-test-secret-only-32-characters";
globalThis.Deno={env:{get:k=>({SUPABASE_URL:"https://supabase.invalid",SUPABASE_SERVICE_ROLE_KEY:"synthetic-service",SUPABASE_ANON_KEY:"synthetic-anon"})[k]},serve:fn=>{handler=fn}};
const json=x=>new Response(JSON.stringify(x),{headers:{"Content-Type":"application/json"}});
let claimed=false,payload=null;
globalThis.fetch=async(url,opts={})=>{
 const u=String(url),body=typeof opts.body==="string"?JSON.parse(opts.body):{};
 if(u.endsWith("/rpc/pf_service_config"))return json(cfg);
 if(u.endsWith("/rpc/pf_webhook_observe"))return json({});
 if(u.endsWith("/rpc/pf_queue")){
  const d=body.p_data||{};
  if(body.p_op==="enqueue"){const duplicate=seen.some(x=>x.id===d.id);if(!duplicate)seen.push(d);return json({status:duplicate?"duplicate":"queued"});}
  if(body.p_op==="outbound")return json({status:"recorded"});
  if(body.p_op==="claim"){if(mode==="process"&&!claimed){claimed=true;return json({status:"ready",entries:[payload],batch:"test-batch"})}return json({status:"empty"});}
  if(body.p_op==="alert_claim")return json({status:"empty"});
  if(body.p_op==="reserve")return json({id:"reservation"});
  return json({status:"ok"});
 }
 if(u.endsWith("/rpc/pf_service_event")){
  if(body.p_operation==="begin")return json({status:"ready",id:"test-thread",cart:threadCart,history:[]});
  if(body.p_operation==="check")return json({status:"ready"});
  if(body.p_operation==="finish"){finished.push(body.p_data);threadCart=body.p_data.cart||threadCart;return json({status:"ready"})}
  throw Error("Unexpected operation "+body.p_operation);
 }
 if(u.includes("/rest/v1/pf_products?"))return json([]);
 if(u.includes("/rest/v1/pf_zones?"))return json([{name:"Centro",fee:500}]);
 if(u.includes("/rest/v1/pf_pizza_sizes?"))return json([]);
 if(u.includes("evolution.invalid/message/sendText/"))return json({key:{id:"synthetic-send"}});
 if(u.includes("evolution.invalid/chat/getBase64FromMediaMessage/"))return json({base64:"YWJj",mimetype:"audio/ogg"});
 if(u.includes("api.groq.com/openai/v1/audio/transcriptions"))return json({text:"Meu pedido veio errado, quero falar com alguém"});
 throw Error("Unexpected request "+u);
};
await import("../supabase/functions/pizza-flow-whatsapp/index.ts");
const event=(id,text="oi",audio=false)=>({key:{id,remoteJid:"00000000000@s.whatsapp.net",fromMe:false},message:audio?{audioMessage:{mimetype:"audio/ogg"}}:{conversation:text}});
const request=data=>handler(new Request("https://test.invalid",{method:"POST",headers:{Authorization:"Bearer "+secret,"Content-Type":"application/json"},body:JSON.stringify({instance:"pizzaflow",event:"messages.upsert",data})}));
const config=()=>({WEBHOOK_SECRET:secret,EVOLUTION_INSTANCE:"pizzaflow",EVOLUTION_URL:"https://evolution.invalid",EVOLUTION_API_KEY:"synthetic",GROQ_API_KEY:"synthetic",settings:{enabled:true,test_mode:false,hours:{}}});
test("audit 10: real webhook handler enqueues full batch, including more than ten events",async()=>{
 mode="queue";cfg=config();
 for(const n of [1,10,11,25]){
  seen=[];const data=Array.from({length:n},(_,i)=>event("msg-"+i)).reverse();
  const res=await request([...data,event("msg-0"),{key:{id:"ignored",remoteJid:"123@g.us"},message:{conversation:"ignored"}}]);
  assert.equal(res.status,200);assert.equal(seen.length,n);assert.deepEqual(new Set(seen.map(x=>x.id)),new Set(data.map(x=>x.key.id)));
 }
});
test("audit 17: closed store still records a human-support request, by text and audio",async()=>{
 mode="process";cfg=config();cfg.settings.hours=Object.fromEntries(Array.from({length:7},(_,i)=>[i,{open:"00:00",close:"00:00"}]));
 for(const audio of [false,true]){
  seen=[];finished=[];claimed=false;
  payload={id:"support",jid:"00000000000@s.whatsapp.net",name:"Synthetic",text:audio?"":"Meu pedido veio errado, quero falar com alguém",audio,raw:{key:{id:"support"}},instance:"pizzaflow"};
  const res=await request(event("support",payload.text,audio));assert.equal(res.status,200);
  assert.equal(finished.length,1);assert.match(finished[0].handoff,/humano|problema/i);assert.doesNotMatch(finished[0].reply,/imediatamente|agora mesmo/i);
 }
});

test("audit 14: valid repeated replies never count as comprehension failures",async()=>{
 mode="process";cfg=config();cfg.settings.test_mode=true;cfg.settings.hours={1:{open:"18:00",close:"23:00"}};
 threadCart=null;finished=[];
 for(const [i,text] of ["Horários?","Horários?","Horários?","Horários?","Qual a taxa de entrega no Centro?","Qual a taxa de entrega no Centro?","Qual a taxa de entrega no Centro?","Qual a taxa de entrega no Centro?","Oi","Oi","Oi","Oi","Boa noite"].entries()){
  claimed=false;payload={id:"repeat-"+i,jid:"00000000000@s.whatsapp.net",name:"Synthetic",text,audio:false,instance:"pizzaflow"};
  const res=await handler(new Request("https://test.invalid",{method:"POST",headers:{Authorization:"Bearer "+secret,"Content-Type":"application/json"},body:JSON.stringify({instance:"pizzaflow",event:"pf.queue.drain"})}));
  assert.equal(res.status,200);assert.equal(threadCart.misses,0,text);assert.ok(!finished.at(-1).handoff,text);
 }
});
