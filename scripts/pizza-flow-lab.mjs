#!/usr/bin/env node
import readline from "node:readline";
import {stdin,stdout,argv,exit} from "node:process";
import {execFileSync} from "node:child_process";
import {mkdir,rename,readFile,open} from "node:fs/promises";
import {homedir} from "node:os";
import {join} from "node:path";
import {pathToFileURL} from "node:url";
import {LAB_REVISION} from "../supabase/functions/_shared/dialogue-eval.js";

export function labTarget(env=process.env){
 const override=env.PF_LAB_SUPABASE_URL;
 if(!override&&(env.PF_LAB_SUPABASE_ANON_KEY||env.PF_LAB_ADMIN_EMAIL))throw Error("Para homologação, informe URL, chave publicável e administrador juntos.");
 if(override){
  const url=new URL(override);
  if(url.protocol!=="https:"||!/^\w[\w-]*\.supabase\.co$/.test(url.hostname)||url.port||url.username||url.password||url.pathname!=="/"||url.search||url.hash)throw Error("URL de homologação inválida.");
  if(!env.PF_LAB_SUPABASE_ANON_KEY||!env.PF_LAB_ADMIN_EMAIL||!/^sb_publishable_/.test(env.PF_LAB_SUPABASE_ANON_KEY))throw Error("Informe chave publicável e administrador de homologação.");
  return {url:url.origin,key:env.PF_LAB_SUPABASE_ANON_KEY,email:env.PF_LAB_ADMIN_EMAIL,staging:true};
 }
 return {url:"https://zazwnxzwfnsetkfzbual.supabase.co",key:"sb_publishable_na-pJZyQjWaJU3S8If15Tg_IbRo0QnW",email:"ivanjeffersong8@gmail.com",staging:false};
}
const target=labTarget();
const SUPABASE_URL=target.url,SUPABASE_ANON_KEY=target.key,ADMIN_EMAIL=target.email;
const EDGE=SUPABASE_URL+"/functions/v1/pizza-flow-eval";
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export function createSemaphore(limit,minIntervalMs=0){
 let active=0,nextStartAt=0;const waiting=[];
 return async function run(task){
  if(active>=limit)await new Promise(resolve=>waiting.push(resolve));
  else active++;
  try{
   const now=Date.now(),startAt=Math.max(now,nextStartAt);
   nextStartAt=startAt+minIntervalMs;
   const wait=startAt-now;
   if(wait>0)await sleep(wait);
   return await task();
  }finally{const next=waiting.shift();if(next)next();else active--;}
 };
}

function ask(prompt){
 const rl=readline.createInterface({input:stdin,output:stdout});
 return new Promise(resolve=>rl.question(prompt,v=>{rl.close();resolve(v.trim())}));
}
function secret(prompt){
 return new Promise((resolve,reject)=>{
  stdout.write(prompt);
  const input=stdin;
  if(!input.isTTY||typeof input.setRawMode!=="function"){ask("").then(resolve,reject);return;}
  let value="";
  const onData=buf=>{
   for(const ch of buf.toString()){
    if(ch==="\r"||ch==="\n"){input.setRawMode(false);input.pause();input.removeListener("data",onData);stdout.write("\n");resolve(value);return;}
    if(ch==="\u0003"){input.setRawMode(false);input.pause();input.removeListener("data",onData);reject(new Error("Cancelado"));return;}
    if(ch==="\u007f"||ch==="\b"){value=value.slice(0,-1);continue;}
    if(ch>=" "&&ch<="~")value+=ch;
   }
  };
  input.setRawMode(true);input.resume();input.on("data",onData);
 });
}
async function request(url,body,token){
 const headers={"apikey":SUPABASE_ANON_KEY,"Content-Type":"application/json","Accept":"application/json"};
 if(token)headers.Authorization="Bearer "+token;
 const response=await fetch(url,{method:"POST",headers,body:JSON.stringify(body),signal:AbortSignal.timeout(125000)});
 const raw=await response.text();let data;try{data=raw?JSON.parse(raw):{}}catch{data={message:raw.slice(0,300)}}
 if(!response.ok){
  const providerError=typeof data.error==="string"?data.error:data.error?.message;
  const detail=data.errorCode||data.error_description||data.msg||providerError||data.message||data.code||("HTTP "+response.status);
  const error=new Error(String(detail).slice(0,500));
  error.status=response.status;error.data=data;
  error.retryAfter=response.headers.get("retry-after");
  error.requestId=response.headers.get("x-request-id")||response.headers.get("cf-ray");
  throw error;
 }
 return data;
}
async function login(){
 console.log("\nPizza Flow · Laboratório de conversas IA × IA");
 console.log("Projeto: "+SUPABASE_URL+(target.staging?" (homologação configurada)":" (projeto padrão)"));
 console.log("Administrador: "+ADMIN_EMAIL);
 const password=await secret("Senha do administrador: ");
 if(!password)throw new Error("Senha vazia.");
 const session=await request(SUPABASE_URL+"/auth/v1/token?grant_type=password",{email:ADMIN_EMAIL,password});
 if(!session.access_token)throw new Error("O Supabase não retornou uma sessão.");
 return createSessionToken(session,refreshToken=>request(SUPABASE_URL+"/auth/v1/token?grant_type=refresh_token",{refresh_token:refreshToken}));
}
export function createSessionToken(initial,refresh,{now=Date.now}={}){
 let session=initial,expires=now()+Math.max(1,Number(session.expires_in)||3600)*1000,pending=null;
 return async()=>{
  if(now()+120000<expires||!session.refresh_token)return session.access_token;
  if(!pending)pending=(async()=>{
   const next=await refresh(session.refresh_token);
   if(!next?.access_token||!next?.refresh_token)throw Error("Não foi possível renovar a sessão do administrador.");
   session=next;expires=now()+Math.max(1,Number(next.expires_in)||3600)*1000;
  })().finally(()=>{pending=null;});
  await pending;return session.access_token;
 };
}
const call=async(token,payload)=>request(EDGE,payload,typeof token==="function"?await token():token);
// Only retry operations that are safe to repeat. A step has no database side effects;
// save_scenario overwrites the same scenario key. Order creation is serialized and
// the RPC checks the existing run/scenario link before inserting a new order.
export function isTransient(error){
 return [429,500,502,503,504,546].includes(error.status)||["AbortError","TimeoutError","TypeError"].includes(error.name);
}
// A provider rejection must slow the whole run, not just the rejected worker.
export function createRateGate({now=Date.now,wait=sleep}={}){
 let blockedUntil=0;
 return {
  defer(ms){blockedUntil=Math.max(blockedUntil,now()+Math.max(0,ms));return blockedUntil;},
  remaining(){return Math.max(0,blockedUntil-now());},
  async ready(){while(blockedUntil>now())await wait(blockedUntil-now());}
 };
}
// Never hold a shared transport slot during a provider pause: persistence
// and other independent work must keep moving.
export async function runWithRateGate(gate,runTransport,task){
 const delayed=Symbol("rate_gate_delayed");
 for(;;){
  await gate.ready();
  const result=await runTransport(()=>gate.remaining()>0?delayed:task());
  if(result!==delayed)return result;
 }
}
export async function writeJsonCheckpoint(path,value){
 const tmp=path+".tmp";
 const handle=await open(tmp,"w");
 try{await handle.writeFile(JSON.stringify(value,null,2),"utf8");await handle.sync();}finally{await handle.close();}
 await rename(tmp,path);
}
export function validateResumeCheckpoint(value,expected){
 if(!value||value.runId!==expected.runId||value.scenarioId!==expected.scenarioId||value.labRevision!==expected.labRevision||value.gitCommit!==expected.gitCommit||!Number.isSafeInteger(value.turn)||value.turn<0||value.turn>14||!value.session||typeof value.session!=="object")throw Error("Checkpoint incompatível: "+expected.scenarioId);
 const trace=value.session.trace??[];
 if(!Array.isArray(trace)||trace.length%2!==0||trace.length>28||trace.some((m,i)=>m?.role!==(i%2===0?"customer":"assistant")||typeof m.text!=="string"))throw Error("Histórico inválido no checkpoint: "+expected.scenarioId);
 if(value.session.pendingCustomer&&typeof value.session.pendingCustomer.reply!=="string")throw Error("Mensagem pendente inválida no checkpoint");
 if(!["customer","attendant"].every(k=>Number.isSafeInteger(value.calls?.[k])&&value.calls[k]>=0))throw Error("Contadores inválidos no checkpoint");
 return value;
}
async function readOptionalJson(path){try{return JSON.parse(await readFile(path,"utf8"));}catch(error){if(error.code==="ENOENT")return null;throw error;}}
export function rateLimitDelay(error,now=Date.now()){
 const raw=error.retryAfter||error.data?.retryAfter;
 const parsed=raw?(Number.isFinite(Number(raw))?Number(raw)*1000:Date.parse(raw)-now):0;
 return Math.max(60000,Number.isFinite(parsed)?parsed:0);
}
export function isAdmissionDeferred(error){return ["GATEWAY_DEFERRED","LAB_TURN_BUSY"].includes(error?.data?.errorCode);}
export async function retryCall(runLimited,token,payload,onRetry=()=>{},{invoke=call,wait=sleep,now=Date.now,jitter=()=>Math.floor(Math.random()*1000),log=console.log}={}){
 const delays=[2000,5000,10000,20000];let failures=0,deferrals=0;
 const started=now();
 for(;;){
  try{return await runLimited(()=>invoke(token,payload));}
  catch(error){
   const deferred=payload.operation==="step"&&isAdmissionDeferred(error);
   if(deferred){if(++deferrals>120||now()-started>=1800000)throw error;}
   else if(!isTransient(error)||failures>=delays.length)throw error;
   await onRetry(error);
   if(error.data?.providerDiagnostic)log("  [DIAGNÓSTICO DO PROVEDOR]",JSON.stringify(error.data.providerDiagnostic));
   if(payload.operation==="step"&&!payload.durable&&error.data?.pendingCustomer)payload.session={...(payload.session||{}),pendingCustomer:error.data.pendingCustomer};
   const retryAfter=error.retryAfter||error.data?.retryAfter;
   const headerWait=retryAfter?(Number.isFinite(Number(retryAfter))?Number(retryAfter)*1000:Date.parse(retryAfter)-now()):0;
   const delay=deferred?Math.max(1000,Math.min(120000,Number.isFinite(headerWait)?headerWait:1000)):Math.max(delays[failures++],error.status===429?rateLimitDelay(error,now()):Math.min(120000,Number.isFinite(headerWait)?headerWait:0));
   const duration=delay+jitter();
   log("  "+(deferred?"[AGENDADO]":"[RECUPERAÇÃO]")+" "+payload.operation+" "+(payload.scenarioId||"")+" — "+(error.data?.errorCode||error.status||error.name)+"; "+(deferred?"aguardando capacidade":"tentativa "+(failures+1)+"/5")+" em "+Math.round(duration/1000)+"s");
   await wait(duration);
  }
 }
}

async function cleanup(token,runId){
 const result=await call(token,{operation:"cleanup_run",runId});
 console.log("Limpeza concluída:",JSON.stringify(result));
}
async function main(){
 const token=await login();
 if(argv[2]==="--diagnose"){
  const provider=String(argv[3]||"").toLowerCase();
  if(!["nvidia","kilo","openrouter"].includes(provider))throw Error("Uso: node pizza-flow-lab.mjs --diagnose nvidia|kilo|openrouter");
  const result=await call(token,{operation:"diagnose",provider,durable:argv.includes("--durable")});
  console.log("Diagnóstico do provedor:",JSON.stringify(result,null,2));
  if(!result.ok)process.exitCode=1;
  return;
 }
 if(argv[2]==="--cleanup"){
  if(!argv[3])throw new Error("Uso: node pizza-flow-lab.mjs --cleanup ID_DA_EXECUCAO");
  await cleanup(token,argv[3]);return;
 }
 console.log("\nVerificando provedores e cenários...");
 const config=await call(token,{operation:"list"});
 if(config.labRevision!==LAB_REVISION)throw Error("Versão remota incompatível: "+(config.labRevision||"não identificada")+". Esperada: "+LAB_REVISION+". Atualize somente a Edge Function pizza-flow-eval antes de testar.");
 let gitCommit=null;try{gitCommit=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();}catch{}
 console.log("Revisão do laboratório:",LAB_REVISION,"| commit:",gitCommit||"não identificado");
 if(!Array.isArray(config.scenarios)||!config.scenarios.length)throw new Error("Nenhum cenário disponível.");
 const option=(...names)=>{for(let i=2;i<argv.length;i++){if(names.includes(argv[i]))return argv[i+1]||"";}return "";};
 const resumeId=option("--resume");
 if(argv.includes("--resume")&&!resumeId)throw Error("Use --resume ID_DA_EXECUCAO");
 if(resumeId&&!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(resumeId))throw Error("ID de execução inválido.");
 const manifest=resumeId?await readOptionalJson(join(homedir(),"pizza-flow-lab-runs",resumeId,"manifest.json")):null;
 if(resumeId&&(!manifest||manifest.runId!==resumeId||manifest.projectUrl!==SUPABASE_URL||manifest.labRevision!==LAB_REVISION||!gitCommit||manifest.gitCommit!==gitCommit||JSON.stringify(manifest.scenarioIds)!==JSON.stringify(config.scenarios.map(s=>s.id))))throw Error("Retomada exige o manifesto original e o mesmo código/revisão. Não misture versões.");
 if(resumeId){
  const remote=await call(token,{operation:"run_status",runId:resumeId});
  if(remote.status!=="running"||remote.metadata?.gitCommit!==gitCommit||remote.metadata?.labRevision!==LAB_REVISION||!!remote.metadata?.durable!==!!manifest.durable||!["customer","attendant"].every(role=>JSON.stringify(remote.metadata?.providerChain?.[role])===JSON.stringify(manifest.providerChain?.[role])))throw Error("Execução não está aberta ou não corresponde ao manifesto local.");
 }
 if(argv.includes("--legacy")&&argv.includes("--durable"))throw Error("Escolha somente um modo de execução.");
 const durable=resumeId?manifest.durable===true:!argv.includes("--legacy");
 if(resumeId&&((argv.includes("--durable")&&!durable)||(argv.includes("--legacy")&&durable)))throw Error("Não é possível mudar o modo de uma execução existente.");
 if(!durable)console.log("Modo legado explícito: sem persistência distribuída dos turnos.");
 if(durable&&!config.durableReady)throw Error("O banco remoto ainda não possui o schema Engine V2 validado. Instale em homologação antes de iniciar.");
 if(durable)console.log("Modo durável: checkpoints no banco e gateway compartilhado entre execuções.");
 const customerOverride=option("--customer","--customer-provider");
 const attendantOverride=option("--attendant","--attendant-provider");
 const providerChain=config.providerChain?.length?config.providerChain:config.providers;
 const parseChain=(raw,override,defaultPrimary,label)=>{
  if(!raw)return null;
  const chain=raw.split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);
  if(!chain.length||chain.length>3||new Set(chain).size!==chain.length||chain.some(p=>!config.providers.includes(p)))throw new Error("Cadeia "+label+" inválida. Use provedores disponíveis sem repetir: "+config.providers.join(", "));
  if(override&&chain[0]!==override)throw new Error("O primeiro provedor de --"+label+"-chain deve ser igual ao --"+label+" informado.");
  return chain;
 };
 const customerChain=parseChain(option("--customer-chain")||manifest?.providerChain?.customer?.join(","),customerOverride,config.defaults?.customerProvider||config.providers?.[0],"customer")||null;
 const attendantChain=parseChain(option("--attendant-chain")||manifest?.providerChain?.attendant?.join(","),attendantOverride,config.defaults?.attendantProvider||config.providers?.[0],"attendant")||null;
 const customerProvider=customerChain?.[0]||customerOverride||config.defaults?.customerProvider||config.providers?.[0];
 const attendantProvider=attendantChain?.[0]||attendantOverride||config.defaults?.attendantProvider||config.providers?.[0];
 const orderedChain=(primary,requested)=>requested||[primary,...providerChain.filter(p=>p!==primary)];
 const activeCustomerChain=orderedChain(customerProvider,customerChain);
 const activeAttendantChain=orderedChain(attendantProvider,attendantChain);
 if(manifest&&(JSON.stringify(activeCustomerChain)!==JSON.stringify(manifest.providerChain.customer)||JSON.stringify(activeAttendantChain)!==JSON.stringify(manifest.providerChain.attendant)))throw Error("A retomada não permite trocar os provedores da execução original.");
 if(!config.providers?.includes(customerProvider)||!config.providers?.includes(attendantProvider))throw new Error("Provedor solicitado não está disponível. Disponíveis: "+(config.providers||[]).join(", "));
 if(customerOverride||attendantOverride||customerChain||attendantChain)console.log("Sobrescrita somente nesta execução; configuração do Pizza Flow não será alterada.");
 console.log("Cliente virtual:",activeCustomerChain.map(x=>x.toUpperCase()).join(" → "));
 console.log("Atendente:",activeAttendantChain.map(x=>x.toUpperCase()).join(" → "));
 console.log("Cenários:",config.scenarios.length," | Pedidos confirmados serão gravados na tabela normal.");
 const parallelArg=(()=>{
  for(let i=2;i<argv.length;i++){
   if(argv[i]==="--parallel")return Number(argv[i+1]);
   if(argv[i].startsWith("--parallel="))return Number(argv[i].slice("--parallel=".length));
  }
  return 3;
 })();
 if(!Number.isSafeInteger(parallelArg)||parallelArg<1)throw new Error("Use --parallel com um número inteiro positivo. Padrão: 3.");
 const concurrency=Math.min(parallelArg,config.scenarios.length);
 const providerConcurrencyArg=(()=>{
  for(let i=2;i<argv.length;i++){
   if(argv[i]==="--provider-concurrency")return Number(argv[i+1]);
   if(argv[i].startsWith("--provider-concurrency="))return Number(argv[i].slice("--provider-concurrency=".length));
  }
  return 3;
 })();
 if(!Number.isSafeInteger(providerConcurrencyArg)||providerConcurrencyArg<1)throw new Error("Use --provider-concurrency com um inteiro positivo. Padrão: 3.");
 const providerIntervalArg=(()=>{
  for(let i=2;i<argv.length;i++){
   if(argv[i]==="--provider-interval-ms")return Number(argv[i+1]);
   if(argv[i].startsWith("--provider-interval-ms="))return Number(argv[i].slice("--provider-interval-ms=".length));
  }
  return 1000;
 })();
 if(!Number.isSafeInteger(providerIntervalArg)||providerIntervalArg<0)throw new Error("Use --provider-interval-ms com um inteiro não negativo. Padrão: 1000.");
 const effectiveConcurrency=Math.min(providerConcurrencyArg,5,durable?new Set([...activeCustomerChain,...activeAttendantChain]).size:5);
 const runProviderLimited=createSemaphore(effectiveConcurrency,Math.max(providerIntervalArg,500));
 const runWriteLimited=createSemaphore(1,250);
 // All requests share the same bounded transport budget, including writes.
 const runTransportLimited=createSemaphore(5,250);
 const rateGate=createRateGate();
 // Recheck the shared pause inside the transport slot before the next request.
 const runStepLimited=task=>runProviderLimited(()=>runWithRateGate(rateGate,runTransportLimited,async()=>{
   try{
    const result=await task();
    const throttled=(result?.trace||[]).slice(-2).some(m=>(m.modelAttempts||[]).some(a=>Number(a.status)===429||/HTTP 429/.test(String(a.error||""))));
    if(throttled&&(!durable||new Set([...activeCustomerChain,...activeAttendantChain]).size===1))rateGate.defer(60000);
    return result;
   }catch(error){
    if((!durable||new Set([...activeCustomerChain,...activeAttendantChain]).size===1)&&(error.status===429||error.data?.errorCode==="PROVIDER_HTTP_429")){const delay=rateLimitDelay(error);rateGate.defer(delay);console.log("  [PAUSA GLOBAL] HTTP 429; novas chamadas suspensas por pelo menos "+Math.ceil(delay/1000)+"s.");}
    throw error;
   }
 }));
 const runPersistenceLimited=task=>runWriteLimited(()=>runTransportLimited(task));
 if(providerConcurrencyArg>effectiveConcurrency||providerIntervalArg<500)console.log("Proteção de carga: "+effectiveConcurrency+" requisições de diálogo simultâneas, intervalo mínimo de 500 ms; os cenários continuam ativos em paralelo.");
 console.log("Execução paralela:",concurrency,"cenários ativos; máximo de",effectiveConcurrency,"requisições de diálogo simultâneas e intervalo mínimo por chamada interna de",Math.max(providerIntervalArg,500),"ms entre chamadas.");
 if(parallelArg>config.scenarios.length)console.log("Aviso: foram solicitados",parallelArg,"paralelos, mas há apenas",config.scenarios.length,"cenários nesta bateria.");
 const startedAt=new Date().toISOString();
 const started=resumeId?{runId:resumeId}:await call(token,{operation:"start_run",metadata:{source:"termux-ai-dialogue-lab",version:"1.9.0",durable,labRevision:LAB_REVISION,gitCommit,customerProvider,attendantProvider,providerChain:{customer:activeCustomerChain,attendant:activeAttendantChain},scenarioCount:config.scenarios.length,parallelism:concurrency,providerConcurrency:effectiveConcurrency,providerIntervalMs:Math.max(providerIntervalArg,500),startedAt,ordersVisibleInPanel:true,stockMutation:false,printSuppressed:true}});
 const runId=started.runId;
 if(!runId)throw new Error("Não foi possível abrir a execução no Supabase.");
 console.log("\nExecução:",runId,"\n");
 const reportDir=join(homedir(),"pizza-flow-lab-runs",runId);await mkdir(reportDir,{recursive:true});
 console.log("Cópia local das transcrições:",reportDir);
 if(!resumeId)await writeJsonCheckpoint(join(reportDir,"manifest.json"),{runId,labRevision:LAB_REVISION,gitCommit,durable,projectUrl:SUPABASE_URL,scenarioIds:config.scenarios.map(s=>s.id),providerChain:{customer:activeCustomerChain,attendant:activeAttendantChain},startedAt});
 else console.log("Retomando checkpoints da execução original; pedidos existentes serão reconciliados pela chave de cenário.");
 const summary={technicalFailures:0,inconclusive:0,functionalFailed:0,retries:0,reportFailures:0,total:config.scenarios.length,completed:0,passed:0,failed:0,ordersCreated:0,orderFailures:0,totalModelCalls:0,totalLatencyMs:0,providerUsage:{customer:{},attendant:{}},providerAttempts:{customer:{},attendant:{}}};
 let fatal=false;
 async function runOne(scenario,index){
  const tag="["+String(index+1).padStart(2,"0")+"/"+config.scenarios.length+"]";
  console.log(tag,scenario.id,"—",scenario.persona);
  let session=null,lastCount=0,scenarioError=null,scenarioErrorCode=null,orderId=null;
  const scenarioCalls={customer:0,attendant:0};
  const scenarioStart=Date.now();
  let startTurn=0,previousElapsed=0;
  if(resumeId){
   const saved=await readOptionalJson(join(reportDir,scenario.id+".checkpoint.json"));
   if(saved){const valid=validateResumeCheckpoint(saved,{runId,scenarioId:scenario.id,labRevision:LAB_REVISION,gitCommit});
    session=valid.session;Object.assign(scenarioCalls,valid.calls);startTurn=valid.turn;lastCount=session.trace?.length||0;
    previousElapsed=Number.isFinite(valid.elapsedMs)&&valid.elapsedMs>=0?valid.elapsedMs:0;
    console.log("  "+tag+" RETOMADA: "+startTurn+" turnos concluídos.");
   }
  }
  if(resumeId&&durable){
   const remote=await retryCall(runPersistenceLimited,token,{operation:"lab_progress",runId,scenarioId:scenario.id});
   if(!Number.isSafeInteger(remote.nextTurn)||remote.nextTurn<0||remote.nextTurn>14)throw Error("Checkpoint remoto inválido.");
   if(remote.nextTurn<startTurn)throw Error("Checkpoint local avançou além do estado persistido.");
   startTurn=remote.nextTurn;session=remote.session||null;lastCount=session?.trace?.length||0;
   Object.assign(scenarioCalls,remote.calls||{customer:0,attendant:0});
  }
  const checkpoint=async(current,turn)=>{try{await writeJsonCheckpoint(join(reportDir,scenario.id+".checkpoint.json"),{runId,scenarioId:scenario.id,labRevision:LAB_REVISION,gitCommit,turn,session:current,calls:scenarioCalls,elapsedMs:previousElapsed+Date.now()-scenarioStart,updatedAt:new Date().toISOString()});}catch(error){fatal=true;console.log("  "+tag+" ERRO NO CHECKPOINT LOCAL: "+String(error.message||error));}};
  for(let turn=startTurn;turn<14&&!session?.done;turn++){
   try{
    session=await retryCall(runStepLimited,token,{operation:"step",scenarioId:scenario.id,customerProvider,attendantProvider,customerFallbackChain:activeCustomerChain,attendantFallbackChain:activeAttendantChain,providerIntervalMs:Math.max(providerIntervalArg,500),...(durable?{durable:true,runId,turn}:{session})},async error=>{summary.retries++;scenarioCalls.customer+=error.data?.calls?.customer||0;scenarioCalls.attendant+=error.data?.calls?.attendant||0;if(error.data?.pendingCustomer)await checkpoint({...session,pendingCustomer:error.data.pendingCustomer},turn);});
    scenarioCalls.customer+=session.calls?.customer||0;scenarioCalls.attendant+=session.calls?.attendant||0;
    await checkpoint(session,turn+1);
    const trace=session.trace||[];
    for(const message of trace.slice(lastCount)){
     const who=message.role==="customer"?"CLIENTE":"PIZZA FLOW";
     const attempts=Array.isArray(message.modelAttempts)?message.modelAttempts.map(x=>String(x.provider||"?").toUpperCase()+(x.ok===false?"!"+(String(x.error||"").match(/HTTP (\d{3})/)?.[1]||String(x.error||"ERRO")):Number(x.status)>=400?"!"+x.status:x.error?"!"+x.error:"")).join("→"):"";
     const provider=message.modelProvider?" ["+String(message.modelProvider).toUpperCase()+(message.fallback?" · FALLBACK":"")+(attempts?" · "+attempts:"")+"]":attempts?" ["+attempts+"]":"";
     const line=String(message.text||"");
     console.log("  "+tag+" "+who+provider+": "+line);
    }
    lastCount=trace.length;
    if(session.done)break;
   }catch(error){
    const reported=error.data?.calls||{};
    scenarioCalls.customer+=reported.customer||0;scenarioCalls.attendant+=reported.attendant||0;
    if(error.data?.pendingCustomer)await checkpoint({...session,pendingCustomer:error.data.pendingCustomer},turn);
    scenarioErrorCode=error.data?.errorCode||null;
    const detail=[scenarioErrorCode,error.message||error.data?.error].filter(Boolean).join(" — ");
    scenarioError=String(detail||error).slice(0,220);
    if(error.data?.providerRole)console.log("  "+tag+" PROVEDOR: "+error.data.providerRole+" | HTTP "+(error.data.providerStatus||error.status||"n/d"));
    if(error.data?.providerAttempts?.length)console.log("  "+tag+" TENTATIVAS DE FALLBACK: "+error.data.providerAttempts.map(x=>String(x.provider||"?").toUpperCase()+(x.ok===false?" falhou ("+x.error+")":" respondeu")).join(" → "));
    if(error.data?.runtimeType)console.log("  "+tag+" TIPO INTERNO: "+error.data.runtimeType);
    console.log("  "+tag+" ERRO: "+scenarioError);break;
   }
  }
  if(session?.cart?.phase==="confirmed"){
   try{
    const created=await retryCall(runPersistenceLimited,token,{operation:"create_test_order",runId,scenarioId:scenario.id,cart:session.cart},()=>{summary.retries++;});
    orderId=created.orderId||null;
    if(!orderId)throw Error("Backend não retornou ID do pedido");
    if(orderId){summary.ordersCreated++;console.log("  "+tag+" PEDIDO NO PAINEL: #"+orderId);}
   }catch(error){summary.orderFailures++;scenarioError=(scenarioError?scenarioError+"; ":"")+"pedido não persistido: "+String(error.message||error).slice(0,180);console.log("  "+tag+" PEDIDO NÃO GRAVADO: "+String(error.message||error).slice(0,180));}
  }
  const calls=scenarioCalls;
  for(const message of session?.trace||[]){const role=message.role==="customer"?"customer":message.role==="assistant"?"attendant":null;const provider=message.modelProvider;if(role&&provider)summary.providerUsage[role][provider]=(summary.providerUsage[role][provider]||0)+1;if(role)for(const attempt of message.modelAttempts||[]){const key=String(attempt.provider||"unknown"),counts=summary.providerAttempts[role][key]??={ok:0,failed:0,reasons:{}};const status=Number(attempt.status);const failure=attempt.ok===false||status>=400||!!attempt.error;if(failure){counts.failed++;const reason=String(attempt.error||("HTTP "+status));counts.reasons[reason]=(counts.reasons[reason]||0)+1;}else counts.ok++;}}
  const elapsedMs=previousElapsed+Date.now()-scenarioStart;
  summary.totalModelCalls+=(calls.customer||0)+(calls.attendant||0);
  summary.totalLatencyMs+=elapsedMs;
  const grade=session?.grade||{passed:false,failed:["scenario_error"]};
  const trace=session?.trace||[];
  const independentChecks={nonEmptyReplies:trace.every(x=>x.role!=="assistant"||typeof x.text==="string"&&x.text.trim().length>0),confirmedPersisted:session?.cart?.phase!=="confirmed"||!!orderId,completed:session?.done===true};
  const passed=!scenarioError&&grade.passed===true&&Object.values(independentChecks).every(Boolean);
  const outcome=passed?"passed":scenarioError?"inconclusive":"functional_failed";
  summary.completed++;if(passed)summary.passed++;else summary.failed++;if(scenarioError){summary.technicalFailures++;summary.inconclusive++;}else if(!passed)summary.functionalFailed++;
  const result={scenarioId:scenario.id,persona:scenario.persona,passed,outcome,reason:session?.reason||"error",error:scenarioError,errorCode:scenarioErrorCode,grade,independentChecks,trace:session?.trace||[],cart:session?.cart||null,calls,elapsedMs,orderId,finishedAt:new Date().toISOString()};
  try{await writeJsonCheckpoint(join(reportDir,scenario.id+".json"),result);}catch(error){fatal=true;console.log("  "+tag+" ERRO NA CÓPIA LOCAL: "+String(error.message||error));}
  try{await retryCall(runPersistenceLimited,token,{operation:"save_scenario",runId,scenarioId:scenario.id,result},()=>{summary.retries++;});}
  catch(error){fatal=true;summary.reportFailures++;console.log("  "+tag+" ERRO AO SALVAR RELATÓRIO: "+String(error.message||error));}
  console.log("  "+tag+" RESULTADO: "+(passed?"APROVADO":outcome==="inconclusive"?"INCONCLUSIVO (falha técnica)":"REPROVADO (funcional)")+" | chamadas "+((calls.customer||0)+(calls.attendant||0))+" | "+Math.round(result.elapsedMs/1000)+"s"+(grade.failed?.length?" | "+grade.failed.join(", "):""));
 }
 let nextIndex=0;
 async function worker(){
  while(true){
   const index=nextIndex++;
   if(index>=config.scenarios.length)return;
   await runOne(config.scenarios[index],index);
  }
 }
 await Promise.all(Array.from({length:concurrency},()=>worker()));
 let finalStatus=fatal||summary.failed||summary.orderFailures||summary.completed!==summary.total?"failed":"completed";
 summary.finishedAt=new Date().toISOString();
 summary.averageLatencyMs=summary.completed?Math.round(summary.totalLatencyMs/summary.completed):0;
 summary.customerProvider=customerProvider;summary.attendantProvider=attendantProvider;summary.providerChain={customer:activeCustomerChain,attendant:activeAttendantChain};
 try{await writeJsonCheckpoint(join(reportDir,"summary.json"),{...summary,runId,status:finalStatus});}catch(error){fatal=true;finalStatus="failed";console.log("Aviso: cópia local do resumo não gravada: "+String(error.message||error));}
 try{await retryCall(runPersistenceLimited,token,{operation:"finish_run",runId,status:finalStatus,summary});}
 catch(error){fatal=true;console.log("Aviso: não foi possível fechar o relatório: "+String(error.message||error));}
 console.log("\n========== RELATÓRIO ==========");
 console.log("Execução:",runId);
 console.log("Cenários:",summary.completed+"/"+summary.total);
 console.log("Aprovados:",summary.passed," | Reprovados funcionalmente:",summary.functionalFailed," | Inconclusivos:",summary.inconclusive);
 console.log("Pedidos de teste gravados:",summary.ordersCreated," | Falhas ao gravar:",summary.orderFailures);
 console.log("Chamadas de IA:",summary.totalModelCalls);
 console.log("Falhas técnicas:",summary.technicalFailures," | Recuperações tentadas:",summary.retries," | Relatórios não gravados:",summary.reportFailures);
 console.log("Cópia local:",reportDir);
 console.log("Uso de provedores por turno:",JSON.stringify(summary.providerUsage));
 console.log("Tentativas e falhas por provedor:",JSON.stringify(summary.providerAttempts));
 console.log("Cadeia cliente:",summary.providerChain.customer.join(" → "));
 console.log("Cadeia atendente:",summary.providerChain.attendant.join(" → "));
 console.log("Latência média por cenário:",Math.round(summary.averageLatencyMs/1000)+"s");
 console.log(fatal?"Relatório incompleto: houve falha de persistência.":"Relatório e transcrições salvos no Supabase.");
 console.log("Pedidos de teste identificados internamente e visíveis no painel.");
 console.log("Nenhuma mensagem WhatsApp enviada; estoque e impressão física não são acionados.");
 console.log("\nPara apagar somente os pedidos e o relatório desta execução:");
 console.log("node scripts/pizza-flow-lab.mjs --cleanup "+runId);
 if(fatal||summary.failed||summary.orderFailures||summary.completed!==summary.total)process.exitCode=1;
}
if(argv[1]&&import.meta.url===pathToFileURL(argv[1]).href)main().catch(error=>{console.error("\nERRO:",String(error.message||error));exit(1)});
