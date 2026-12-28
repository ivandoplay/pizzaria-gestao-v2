import http from "node:http";
import {readFileSync,writeFileSync,renameSync,mkdirSync,existsSync} from "node:fs";
import {dirname,resolve} from "node:path";
import {randomInt,timingSafeEqual,randomBytes,createCipheriv,createDecipheriv} from "node:crypto";
import {seed,change} from "../core.js";
import {normalizeEvent,prepareOrder,summary,isConfirmation,respond,evolution,transcribe,mesclarItens,context} from "./integrations.js";
const env={...process.env},port=Number(env.PORT||3000),host=env.PF_HOST||"127.0.0.1";
const statePath=resolve(env.PF_STATE_FILE||".runtime/state.json");
const password=env.PF_OPERATOR_PASSWORD,hook=env.PF_WEBHOOK_SECRET,agent=env.PF_PRINT_TOKEN;
if(!password||password.length<16)throw Error("Configure PF_OPERATOR_PASSWORD com pelo menos 16 caracteres.");
let db=existsSync(statePath)?JSON.parse(readFileSync(statePath,"utf8")):{revision:0,state:seed(),threads:{},events:{}}; 
const configFields=["GEMINI_API_KEY","GEMINI_MODEL","NVIDIA_API_KEY","NVIDIA_MODEL","GROQ_API_KEY","GROQ_MODEL","GROQ_AUDIO_MODEL","EVOLUTION_URL","EVOLUTION_API_KEY","EVOLUTION_INSTANCE"];
const configKey=/^[a-f0-9]{64}$/i.test(env.PF_CONFIG_KEY||"")?Buffer.from(env.PF_CONFIG_KEY,"hex"):null;
function openVault(v){if(!v)return {};if(!configKey)throw Error("Configure a chave PF_CONFIG_KEY original para ler o cofre");const decipher=createDecipheriv("aes-256-gcm",configKey,Buffer.from(v.iv,"hex"));decipher.setAuthTag(Buffer.from(v.tag,"hex"));return JSON.parse(Buffer.concat([decipher.update(Buffer.from(v.data,"hex")),decipher.final()]).toString())}
function sealVault(v){const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",configKey,iv),data=Buffer.concat([cipher.update(JSON.stringify(v),"utf8"),cipher.final()]);return {iv:iv.toString("hex"),tag:cipher.getAuthTag().toString("hex"),data:data.toString("hex")}}
Object.assign(env,openVault(db.vault));
function persist(next){mkdirSync(dirname(statePath),{recursive:true,mode:0o700});writeFileSync(statePath+".tmp",JSON.stringify(next),{mode:0o600});renameSync(statePath+".tmp",statePath);db=next}
function mutate(fn){const draft=structuredClone(db);const result=fn(draft);draft.revision++;persist(draft);return result}
function same(a,b){const x=Buffer.from(String(a||"")),y=Buffer.from(String(b||""));return y.length>=16&&x.length===y.length&&timingSafeEqual(x,y)}
function auth(req){let value=req.headers.authorization||"";return value.startsWith("Basic ")&&same(Buffer.from(value.slice(6),"base64").toString("utf8"),"operator:"+password)}
function secret(req,value){return same(req.headers.authorization?.replace(/^Bearer /,""),value)}
function json(res,status,data){res.writeHead(status,{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"});res.end(JSON.stringify(data))}
async function body(req){let chunks=[],n=0;for await(const c of req){n+=c.length;if(n>1024*1024)throw Error("Payload excede limite");chunks.push(c)}return JSON.parse(Buffer.concat(chunks).toString()||"{}")}
const assets={"/":"index.html","/index.html":"index.html","/app.js":"app.js","/benchmark.js":"benchmark.js","/cloud.js":"cloud.js","/core.js":"core.js","/style.css":"style.css","/icon.svg":"icon.svg","/manifest.webmanifest":"manifest.webmanifest","/sw.js":"sw.js"};
const mime={html:"text/html; charset=utf-8",js:"text/javascript; charset=utf-8",css:"text/css; charset=utf-8",svg:"image/svg+xml",webmanifest:"application/manifest+json"};
let webhookChain=Promise.resolve();
function publicState(){return {revision:db.revision,state:db.state,live:true,aiEnabled:env.PF_ENABLE_WHATSAPP==="1",vaultAvailable:!!configKey,models:{gemini:env.GEMINI_MODEL||"",nvidia:env.NVIDIA_MODEL||"",groq:env.GROQ_MODEL||"",audio:env.GROQ_AUDIO_MODEL||""},providers:{gemini:!!env.GEMINI_API_KEY,nvidia:!!env.NVIDIA_API_KEY,groq:!!env.GROQ_API_KEY,evolution:!!env.EVOLUTION_API_KEY}}}

/**
 * Monta o payload de pedido a partir do carrinho acumulado (draft.itens) +
 * dados do cliente que a IA coletou (answer.order).
 */
function montarPedidoDoCarrinho(state,draft,dadosCliente){
  const itens=draft.itens.map(it=>{
    const p=state.products.find(x=>x.id===it.product);
    if(!p)throw Error("Produto "+it.name+" não encontrado no cardápio.");
    if(p.category==="Pizza"&&!it.size)throw Error("Informe o tamanho da pizza "+p.name+".");
    return {
      product:it.product,
      ...(it.flavors&&it.flavors.length?{flavors:it.flavors.map(f=>f.id)}:{}),
      ...(it.second?{second:it.second}:null),
      qty:it.qty,
      size:it.size?it.size.code:"M",
      extras:it.extras?it.extras.map(e=>e.id):[],
      note:it.note||""
    };
  });
  const clean=v=>typeof v==="string"?v.trim().slice(0,200):"";
  const zone=state.zones.find(z=>z.name.toLowerCase()===(dadosCliente.zone||"").toLowerCase());
  if(!zone)throw Error("Qual é o bairro? Atendemos: "+state.zones.map(z=>z.name).join(", ")+".");
  const customer=clean(dadosCliente.customer||""),address=clean(dadosCliente.address||"");
  if(!customer||!address)throw Error("Informe seu nome e endereço completo.");
  if(!methods.includes(dadosCliente.method||""))throw Error("Informe a forma de pagamento (Pix, Dinheiro ou Cartão).");
  const payload={customer,address,zone:zone.name,method:dadosCliente.method,items};
  const actor={id:0,name:"WhatsApp IA",role:"cash"};
  const preview=change(state,actor,"delivery",payload).deliveries.at(-1);
  return {payload,amount:preview.amount,lines:preview.items.map(x=>x.qty+"× "+x.name+" — "+br(x.qty*x.price)),fee:preview.fee};
}
const br=n=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(n/100);

async function processEvent(ev){
  if(Object.hasOwn(db.events,ev.id))return;
  mutate(d=>{d.events[ev.id]={status:"processing",at:new Date().toISOString()};if(!Object.hasOwn(d.threads,ev.jid))d.threads[ev.jid]={history:[],draft:{itens:[]}};});
  let text=ev.text,reply="";
  try{if(ev.audio)text=await transcribe(ev,env);if(!text.trim())return mutate(d=>{d.events[ev.id].status="ignored"});
  mutate(d=>{let t=d.threads[ev.jid];t.history.push({role:"customer",text});t.history=t.history.slice(-20);let c=d.state.conversations.find(x=>x.jid===ev.jid);if(!c){c={id:d.state.next++,jid:ev.jid,customer:ev.name,paused:false,message:text,at:new Date().toISOString()};d.state.conversations.push(c)}else{c.message=text;c.at=new Date().toISOString()}});
  if(db.state.conversations.find(c=>c.jid===ev.jid)?.paused)return mutate(d=>{d.events[ev.id].status="human"});
  const t=db.threads[ev.jid];

  // --- Confirmação de pedido pendente (CONFIRMAR <código>) ---
  if(t.draft&&t.draft.code&&isConfirmation(text,t.draft.code)){
    try{
      const order=prepareOrder(db.state,t.draft.payload);
      if(order.amount!==t.draft.amount||JSON.stringify(order.lines)!==JSON.stringify(t.draft.lines)||order.fee!==t.draft.fee){
        mutate(d=>{d.threads[ev.jid].draft={...order,code:String(randomInt(100000,1000000))}});
        reply="O valor mudou um pouco. Confira:\n"+summary(db.threads[ev.jid].draft,db.threads[ev.jid].draft.code);
      }else{
        mutate(d=>{if(d.state.conversations.find(c=>c.jid===ev.jid)?.paused)throw Error("Atendimento humano");d.state=change(d.state,{id:0,name:"WhatsApp IA",role:"cash"},"delivery",order.payload);d.threads[ev.jid].draft=null;d.events[ev.id].orderId=d.state.deliveries.at(-1).id});
        reply="Confirmado, pedido #"+db.events[ev.id].orderId+" enviado para a cozinha. Pagamento na entrega.";
      }
    }catch{mutate(d=>{d.threads[ev.jid].draft=null});reply="Um item ficou indisponível. Manda seu pedido de novo que a gente confere."}
  }else{
    // --- Nova mensagem: IA responde com memória de carrinho acumulado ---
    const answer=await respond(db.state,t,db.state.settings,env);
    if(db.state.conversations.find(c=>c.jid===ev.jid)?.paused)return mutate(d=>{d.events[ev.id].status="human"});

    // Mescla itens novos detectados pela IA no carrinho da conversa
    if(answer.itensNovos&&answer.itensNovos.length){
      t.draft.itens=mesclarItens(t.draft.itens||[],answer.itensNovos);
    }

    // Se a IA retornou um pedido completo (tem dados do cliente), monta com o carrinho acumulado
    if(answer.order){
      try{
        const dadosCliente={
          customer:answer.order.customer||t.draft.customer,
          address:answer.order.address||t.draft.address,
          zone:answer.order.zone||t.draft.zone,
          method:answer.order.method||t.draft.method
        };
        const order=montarPedidoDoCarrinho(db.state,t.draft,dadosCliente);
        const code=String(randomInt(100000,1000000));
        mutate(d=>{d.threads[ev.jid].draft={...order,code,customer:dadosCliente.customer,address:dadosCliente.address,zone:dadosCliente.zone,method:dadosCliente.method}});
        reply=summary(order,code);
      }catch(e){
        reply=e.message;
        // não zera o draft: o cliente pode corrigir e tentar de novo
      }
    }else{
      // Ainda faltam dados: responde perguntando o que falta, mas mantém o carrinho
      reply=answer.reply||"Manda seu pedido e o bairro que você é, por favor.";
      // Garante que o draft esteja salvo mesmo sem order completo
      if(!t.draft)t.draft={itens:[]};
      // Salva dados parciais do cliente (nome, endereço, bairro, pagamento) entre turnos
      if(answer.dadosParciais){
        const dp=answer.dadosParciais;
        if(dp.customer)t.draft.customer=dp.customer;
        if(dp.address)t.draft.address=dp.address;
        if(dp.zone)t.draft.zone=dp.zone;
        if(dp.method)t.draft.method=dp.method;
      }
    }
  }

  if(db.state.conversations.find(c=>c.jid===ev.jid)?.paused)return mutate(d=>{d.events[ev.id].status="human"});
  await evolution(env,"message/sendText",{number:ev.jid.split("@")[0],text:reply});
  mutate(d=>{d.threads[ev.jid].history.push({role:"assistant",text:reply});d.events[ev.id].status="done"});
  }catch{mutate(d=>{d.events[ev.id].status="uncertain";const c=d.state.conversations.find(c=>c.jid===ev.jid);if(c)c.paused=true});}
}

const server=http.createServer(async(req,res)=>{
  try{
  const path=new URL(req.url,"http://localhost").pathname;
  if(path==="/webhook/evolution"&&req.method==="POST"){if(!secret(req,hook))return json(res,401,{error:"Não autorizado"});if(env.PF_ENABLE_WHATSAPP!=="1")return json(res,503,{error:"WhatsApp desativado"});const ev=normalizeEvent(await body(req));if(!ev||ev.instance!==env.EVOLUTION_INSTANCE)return json(res,200,{ignored:true});const work=webhookChain.then(()=>processEvent(ev));webhookChain=work.catch(()=>{});await work;return json(res,200,{received:true})}
  if(path.startsWith("/agent/")){if(!secret(req,agent)||req.method!=="POST")return json(res,401,{error:"Não autorizado"});const b=await body(req);
   if(path==="/agent/claim"){let selected=null;if(!db.state.jobs.some(j=>j.status==="pending"||(j.status==="claimed"&&Date.now()-Date.parse(j.claimedAt)>300000)))return json(res,200,[]);mutate(d=>{for(const j of d.state.jobs)if(j.status==="claimed"&&Date.now()-Date.parse(j.claimedAt)>300000)j.status="uncertain";const j=d.state.jobs.find(j=>j.status==="pending");if(j){j.status="claimed";j.claimedAt=new Date().toISOString();selected=structuredClone(j)}});return json(res,200,selected?[selected]:[])}
   if(path==="/agent/ack"){mutate(d=>{const j=d.state.jobs.find(j=>j.id===b.id&&j.status==="claimed");if(!j)throw Error("Job inválido");j.status=b.ok===true?"spooled":"uncertain";j.detail=String(b.detail||"").slice(0,300)});return json(res,200,{ok:true})}
   return json(res,404,{error:"Não encontrado"});
  }
  if(!auth(req)){res.writeHead(401,{"WWW-Authenticate":'Basic realm="Pizza Flow laboratório"',"Cache-Control":"no-store"});return res.end("Acesso ao laboratório")}
  if(path==="/api/state"&&req.method==="GET")return json(res,200,publicState());
  if(path==="/api/action"&&req.method==="POST"){if(req.headers["x-pf-client"]!=="pizza-flow")return json(res,403,{error:"Origem inválida"});const b=await body(req);if(b.revision!==db.revision)return json(res,409,{error:"Dados atualizados. Tente novamente.",...publicState()});mutate(d=>{const u=d.state.users.find(x=>x.id===b.actor&&x.active);if(!u)throw Error("Perfil inativo");d.state=change(d.state,u,b.action,b.payload)});return json(res,200,publicState())}
  if(path==="/api/config"&&req.method==="POST"){if(req.headers["x-pf-client"]!=="pizza-flow")return json(res,403,{error:"Origem inválida"});const b=await body(req),u=db.state.users.find(x=>x.id===b.actor&&x.active&&x.role==="admin");if(!u||!configKey)throw Error("Cofre indisponível ou acesso negado");const next=openVault(db.vault);for(const k of configFields){const v=b.values?.[k];if(v===undefined||v==="")continue;if(typeof v!=="string"||v.length>2048)throw Error("Configuração inválida");if(k==="EVOLUTION_URL"){const url=new URL(v);if(url.protocol!=="https:"&&!(env.PF_ALLOW_HTTP_EVOLUTION==="1"&&url.protocol==="http:"))throw Error("Evolution exige HTTPS");if(url.username||url.password||url.search||url.hash)throw Error("URL inválida")}next[k]=v.trim()}mutate(d=>{d.vault=sealVault(next);d.state.audit.push({id:d.state.next++,action:"config_update",actor:u.name,at:new Date().toISOString()})});Object.assign(env,next);return json(res,200,publicState())}
  if(path==="/api/human-reply"&&req.method==="POST"){if(req.headers["x-pf-client"]!=="pizza-flow")return json(res,403,{error:"Origem inválida"});const b=await body(req),u=db.state.users.find(x=>x.id===b.actor&&x.active&&x.role==="admin"),c=db.state.conversations.find(x=>x.id===b.id&&x.paused&&x.jid);if(!u||!c||typeof b.text!=="string"||!b.text.trim()||b.text.length>1500)throw Error("Conversa ou mensagem inválida");await evolution(env,"message/sendText",{number:c.jid.split("@")[0],text:b.text});mutate(d=>{d.threads[c.jid].history.push({role:"human",text:b.text});d.state.conversations.find(x=>x.id===c.id).message=b.text});return json(res,200,publicState())}
  if(req.method==="GET"&&Object.hasOwn(assets,path)){const file=assets[path];let data=readFileSync(new URL("../"+file,import.meta.url));if(file==="index.html")data=data.toString().replace("<head>","<head><meta name=\"pf-runtime\" content=\"gateway\">");res.writeHead(200,{"Content-Type":mime[file.split(".").at(-1)],"Cache-Control":"no-store","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"});return res.end(data)}
  return json(res,404,{error:"Não encontrado"});
  }catch(e){return json(res,400,{error:e.message?.slice(0,250)||"Falha na operação"})}
});
server.listen(port,host,()=>console.log("Pizza Flow laboratório em http://"+host+":"+port));
