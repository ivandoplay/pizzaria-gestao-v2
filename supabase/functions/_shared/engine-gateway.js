// Gateway is server-only; no keys, prompts, or response bodies are persisted.
// The database owns leases and cooldowns. The caller owns deferred work.
const HOSTS={"integrate.api.nvidia.com":"nvidia","ai-gateway.kilo.ai":"kilo","openrouter.ai":"openrouter"};
export function retryAfterMs(raw,now=Date.now()){
 if(!raw)return 0;
 const n=Number(raw),ms=Number.isFinite(n)?n*1000:Date.parse(raw)-now;
 return Number.isFinite(ms)?Math.min(86400000,Math.max(0,Math.ceil(ms))):0;
}
// Optional operator-supplied limits are conservative budgets, not inferred
// contractual quotas. If unknown, rely on the shared adaptive rate controller.
export function providerBudget(provider,read=name=>globalThis.Deno?.env?.get?.(name)??globalThis.process?.env?.[name]){
 const readLimit=(key,max)=>{const raw=read("PF_"+provider.toUpperCase()+"_"+key);if(raw==null||raw==="")return 0;const n=Number(raw);if(!Number.isSafeInteger(n)||n<0||n>max)throw Error("GATEWAY_INVALID_LIMIT");return n;};
 return {rpm:readLimit("RPM",10000),tpm:readLimit("TPM",100000000)};
}
export function requestBudget(init){
 let payload={};
 if(typeof init?.body==="string")try{payload=JSON.parse(init.body)}catch{}
 const model=typeof payload.model==="string"&&/^[A-Za-z0-9_./:@+-]{1,200}$/.test(payload.model)?payload.model:"unknown";
 const bytes=typeof init?.body==="string"?new TextEncoder().encode(init.body).length:0;
 const output=Number(payload.max_completion_tokens??payload.max_tokens??2048);
 const estimate=Math.min(1000000,Math.max(1,Math.ceil(bytes/3)+Math.max(0,Math.min(100000,Number.isFinite(output)?Math.ceil(output):2048))));
 return {model,estimatedTokens:estimate};
}
export function remainingQuotaDelay(headers,now=Date.now()){
 const get=k=>headers?.get?.(k);
 let pause=0;
 for(const scope of ["requests","tokens"]){
  const remaining=get("x-ratelimit-remaining-"+scope),reset=get("x-ratelimit-reset-"+scope);
  if(remaining==null||remaining.trim()===""||Number(remaining)!==0||!reset)continue;
  const n=Number(reset);
  // Providers use either a duration, an epoch, or an explicit duration suffix.
  let duration=0;
  if(/^\d+(?:\.\d+)?ms$/.test(reset))duration=parseFloat(reset);
  else if(/^\d+(?:\.\d+)?s$/.test(reset))duration=parseFloat(reset)*1000;
  else if(/^\d+(?:\.\d+)?m$/.test(reset))duration=parseFloat(reset)*60000;
  else if(Number.isFinite(n))duration=n>=1e12?n-now:n>=1e9?n*1000-now:n*1000;
  else duration=Date.parse(reset)-now;
  if(Number.isFinite(duration))pause=Math.max(pause,Math.min(86400000,Math.max(0,Math.ceil(duration))));
 }
 return pause;
}
export function gatewayFetch(rpc,fetcher=fetch,{intervalMs=1000,scope="lab",now=Date.now,wait=ms=>new Promise(r=>setTimeout(r,ms)),limits=providerBudget,onEvent=()=>{}}={}){
 const interval=Math.max(500,Math.min(60000,Math.floor(intervalMs)||1000));
 return async(url,init)=>{
  const provider=HOSTS[new URL(String(url)).hostname];
  if(!provider)throw Error("GATEWAY_UNKNOWN_PROVIDER");
  const {model,estimatedTokens}=requestBudget(init),{rpm,tpm}=limits(provider);
  const args={p_provider:provider,p_interval_ms:interval,p_scope:scope,p_model:model,p_estimated_tokens:estimatedTokens,p_rpm:rpm,p_tpm:tpm};
  let acquired;
  const admissionStart=now();
  for(;;){
   if(init?.signal?.aborted)throw init.signal.reason;
   acquired=await rpc("pf_engine_provider_acquire",args);
   // A short scheduled spacing is not a provider rejection. Wait only inside
   // this bounded request; long cooldowns and busy leases must be deferred.
   if(acquired?.status==="deferred"&&acquired.reason==="spacing"&&Number(acquired.retryMs)>0&&Number(acquired.retryMs)<=10000&&now()-admissionStart+Number(acquired.retryMs)<=10000){
    await wait(Number(acquired.retryMs)+5);continue;
   }
   break;
  }
  if(acquired?.status==="rejected")throw Object.assign(Error("GATEWAY_TOKEN_BUDGET"),{status:422,labBlocked:true,gateReason:acquired.reason});
  if(acquired?.status==="deferred"){
   const cooldown=acquired.reason==="cooldown",quota=acquired.reason==="token_budget";
   const delay=cooldown||quota?Math.max(1,Number(acquired.retryMs)||1000):Math.max(1000,Math.min(5000,Number(acquired.retryMs)||1000));
   onEvent({provider,model,status:"deferred",reason:acquired.reason,retryMs:delay});
   throw Object.assign(Error(cooldown?"Provedor HTTP 429":"GATEWAY_DEFERRED"),{status:cooldown?429:503,retryAfter:String(Math.ceil(delay/1000)),labBlocked:true,gateDeferred:true,gateReason:acquired.reason});
  }
  if(acquired?.status!=="acquired"||!acquired.lease)throw Error("GATEWAY_INVALID_LEASE");
  let status=0,retryMs=0,actualTokens=null,quotaResetMs=0;
  const start=now();
  try{
   if(init?.signal?.aborted)throw init.signal.reason;
   const response=await fetcher(url,init);status=response.status;
   retryMs=retryAfterMs(response.headers?.get?.("retry-after"),now());
   quotaResetMs=remainingQuotaDelay(response.headers,now());
   // Keep the provider lease until the successful response body has arrived.
   // Only numerical token usage is retained; the body is not stored or logged.
   if(response.ok&&typeof response.clone==="function"){
    try{const usage=(await response.clone().json())?.usage,total=usage?.total_tokens;
     if(Number.isSafeInteger(total)&&total>=0&&total<=10000000)actualTokens=total;
    }catch{/* The normal model parser still validates the original response. */}
   }
   return response;
  }finally{
   try{const released=await rpc("pf_engine_provider_release",{p_provider:provider,p_lease:acquired.lease,p_status:status,p_retry_ms:retryMs,p_actual_tokens:actualTokens,p_quota_reset_ms:quotaResetMs});retryMs=Math.max(retryMs,Number(released?.cooldownMs)||0);}
   catch{onEvent({provider,model,status:"lease_release_failed"});}
   onEvent({provider,model,status,durationMs:Math.max(0,now()-start),retryMs,estimatedTokens,actualTokens});
  }
 };
}
export async function durableLabStep({rpc,actor,body,execute}){
 const key={p_run:body.runId,p_actor:actor,p_scenario:body.scenarioId,p_turn:body.turn};
 const claimed=await rpc("pf_engine_lab_claim",key);
 if(claimed?.status==="cached")return claimed.session;
 if(claimed?.status==="busy")throw Object.assign(Error("LAB_TURN_BUSY"),{status:503,retryAfter:String(Math.ceil((Number(claimed.retryMs)||1000)/1000))});
 if(claimed?.status!=="acquired"||!claimed.lease)throw Object.assign(Error("LAB_TURN_CONFLICT"),{status:409});
 const lease={...key,p_lease:claimed.lease};
 let checkpoint=claimed.session||null;
 const stage=async pendingCustomer=>{
  checkpoint={...(checkpoint||{}),pendingCustomer};
  const saved=await rpc("pf_engine_lab_stage",{...lease,p_session:checkpoint});
  if(saved?.status!=="saved")throw Error("LAB_TURN_STALE");
 };
 let result;
 try{
  result=await execute(checkpoint,stage);
 }catch(error){
  try{await rpc("pf_engine_lab_checkpoint",{...lease,p_session:checkpoint,p_complete:false,p_calls:error?.evalCalls||{}});}catch{/* Lease expires; staged state is retained. */}
  throw error;
 }
 // A failed response from checkpoint RPC may mean it committed. Never release
 // or overwrite an uncertain completion. The next claim reconciles it.
 const saved=await rpc("pf_engine_lab_checkpoint",{...lease,p_session:result,p_complete:true,p_calls:result?.calls||{}});
 if(saved?.status!=="saved")throw Error("LAB_TURN_STALE");
 return result;
}
