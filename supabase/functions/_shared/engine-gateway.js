// Gateway is server-only; no keys, prompts, or response bodies are persisted.
// The database owns leases and cooldowns. The caller owns deferred work.
const HOSTS={"integrate.api.nvidia.com":"nvidia","ai-gateway.kilo.ai":"kilo","openrouter.ai":"openrouter"};
export function retryAfterMs(raw,now=Date.now()){
 if(!raw)return 0;
 const n=Number(raw),ms=Number.isFinite(n)?n*1000:Date.parse(raw)-now;
 return Number.isFinite(ms)?Math.min(86400000,Math.max(0,Math.ceil(ms))):0;
}
export function gatewayFetch(rpc,fetcher=fetch,{intervalMs=1000,scope="lab",now=Date.now,onEvent=()=>{}}={}){
 const interval=Math.max(500,Math.min(60000,Math.floor(intervalMs)||1000));
 return async(url,init)=>{
  const provider=HOSTS[new URL(String(url)).hostname];
  if(!provider)throw Error("GATEWAY_UNKNOWN_PROVIDER");
  const acquired=await rpc("pf_engine_provider_acquire",{p_provider:provider,p_interval_ms:interval,p_scope:scope});
  if(acquired?.status==="deferred"){
   const cooldown=acquired.reason==="cooldown";
   const delay=cooldown?Math.max(1,Number(acquired.retryMs)||1000):Math.max(1000,Math.min(5000,Number(acquired.retryMs)||1000));
   onEvent({provider,status:"deferred",reason:acquired.reason,retryMs:delay});
   throw Object.assign(Error(cooldown?"Provedor HTTP 429":"GATEWAY_DEFERRED"),{status:cooldown?429:503,retryAfter:String(Math.ceil(delay/1000)),labBlocked:true,gateDeferred:true,gateReason:acquired.reason});
  }
  if(acquired?.status!=="acquired"||!acquired.lease)throw Error("GATEWAY_INVALID_LEASE");
  let status=0,retryMs=0;
  const start=now();
  try{
   const response=await fetcher(url,init);status=response.status;
   retryMs=retryAfterMs(response.headers?.get?.("retry-after"),now());
   return response;
  }finally{
   try{const released=await rpc("pf_engine_provider_release",{p_provider:provider,p_lease:acquired.lease,p_status:status,p_retry_ms:retryMs});retryMs=Math.max(retryMs,Number(released?.cooldownMs)||0);}
   catch{onEvent({provider,status:"lease_release_failed"});}
   onEvent({provider,status,durationMs:Math.max(0,now()-start),retryMs});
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
  try{await rpc("pf_engine_lab_checkpoint",{...lease,p_session:checkpoint,p_complete:false});}catch{/* Lease expires; staged state is retained. */}
  throw error;
 }
 // A failed response from checkpoint RPC may mean it committed. Never release
 // or overwrite an uncertain completion. The next claim reconciles it.
 const saved=await rpc("pf_engine_lab_checkpoint",{...lease,p_session:result,p_complete:true});
 if(saved?.status!=="saved")throw Error("LAB_TURN_STALE");
 return result;
}
