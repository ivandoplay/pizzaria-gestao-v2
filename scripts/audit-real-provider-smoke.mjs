import {runScenario,probe} from "../supabase/functions/_shared/dialogue-eval.js";
import {mkdirSync,writeFileSync} from "node:fs";

const providers=["nvidia","kilo","openrouter"];
const hosts={nvidia:"integrate.api.nvidia.com",kilo:"ai-gateway.kilo.ai",openrouter:"openrouter.ai"};
const configured=providers.filter(p=>process.env[p.toUpperCase()+"_API_KEY"]&&process.env[p.toUpperCase()+"_MODEL"]);
const missing=providers.filter(p=>!process.env[p.toUpperCase()+"_API_KEY"]||!process.env[p.toUpperCase()+"_MODEL"]);
const out="real-provider-evidence";
mkdirSync(out,{recursive:true});
const report={mode:"Isolated real-provider smoke using synthetic catalog and conversations only; no Supabase or Evolution access",status:"pending",providers:[],missing,callBudget:90,calls:0};
const finish=()=>{
 writeFileSync(out+"/report.json",JSON.stringify(report,null,2)+"\n");
 console.log("PF_REAL_EVAL",JSON.stringify({
  status:report.status,missing:report.missing,calls:report.calls,
  providers:report.providers.map(p=>({provider:p.provider,passed:p.passed,failed:p.failed,calls:p.calls}))
 }));
};
if(!configured.length){
 report.status="skipped_missing_configuration";
 finish();
 console.warn("Real provider smoke skipped: no provider has both API key and model configured in CI.");
}else{
 for(const provider of configured){
  const prefix=provider.toUpperCase(),model=process.env[prefix+"_MODEL"],key=process.env[prefix+"_API_KEY"];
  const cfg={settings:{provider,model},PF_SYNTHETIC_TEST_DATA:"true"};
  for(const p of providers){cfg[p.toUpperCase()+"_API_KEY"]=process.env[p.toUpperCase()+"_API_KEY"]||"";cfg[p.toUpperCase()+"_MODEL"]=process.env[p.toUpperCase()+"_MODEL"]||"";}
  const providerCalls={total:0};
  const fetcher=async(url,opts)=>{
   if(new URL(url).hostname!==hosts[provider])throw Error("Network destination refused for "+provider);
   if(report.calls>=report.callBudget)throw Error("Global smoke budget exhausted");
   report.calls++;providerCalls.total++;
   return fetch(url,opts);
  };
  const entry={provider,model,passed:true,failed:[],calls:0,probes:[],runs:[]};
  try{
   const p=await probe({scenarioId:"context",customerProvider:provider,attendantProvider:provider},cfg,fetcher);
   entry.probes.push({scenarioId:"context",passed:!!p.grade?.passed,failed:p.grade?.failed||[],calls:p.calls});
   if(!p.grade?.passed)entry.failed.push("probe:context");
   for(const scenarioId of ["checkout","delivery_context"]){
    if(report.calls>=report.callBudget)throw Error("Global smoke budget exhausted");
    const result=await runScenario({scenarioId,customerProvider:provider,attendantProvider:provider},cfg,fetcher);
    entry.runs.push({scenarioId,passed:!!result.grade?.passed,failed:result.grade?.failed||[],reason:result.reason,modelCovered:result.grade?.modelCovered===true,modelCoverage:result.grade?.modelCoverage,calls:result.calls});
    if(!result.grade?.passed)entry.failed.push("scenario:"+scenarioId);
   }
  }catch(error){entry.failed.push(String(error?.message||error).slice(0,180));}
  entry.calls=providerCalls.total;entry.passed=entry.failed.length===0;
  report.providers.push(entry);
 }
 report.status=report.providers.every(p=>p.passed)?(missing.length?"smoke_partial":"smoke_passed"):"smoke_failed";
 finish();
 if(report.status==="smoke_failed")process.exitCode=1;
}
