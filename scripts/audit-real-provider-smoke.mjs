import {runScenario,probe} from "../supabase/functions/_shared/dialogue-eval.js";
import {mkdirSync,writeFileSync} from "node:fs";
const names=["GEMINI_API_KEY","NVIDIA_API_KEY","GEMINI_MODEL","NVIDIA_MODEL"];
const missing=names.filter(k=>!process.env[k]);
const out="real-provider-evidence";
mkdirSync(out,{recursive:true});
const report={mode:"real provider requests with synthetic catalog; no Supabase or Evolution access",runs:[],probes:[],missing,callBudget:100,calls:0};
const finish=()=>{writeFileSync(out+"/report.json",JSON.stringify(report,null,2)+"\n");console.log("PF_REAL_EVAL",JSON.stringify({status:report.status,missing:report.missing,calls:report.calls,probes:report.probes.map(({scenarioId,customerProvider,attendantProvider,passed,failed,calls})=>({scenarioId,customerProvider,attendantProvider,passed,failed,calls})),runs:report.runs.map(({scenarioId,customerProvider,attendantProvider,passed,failed,reason})=>({scenarioId,customerProvider,attendantProvider,passed,failed,reason}))}));};
if(missing.length){report.status="blocked_missing_configuration";finish();console.error("Real provider smoke blocked: required provider credentials/models are missing.");process.exitCode=1;}
else {
const cfg={settings:{provider:"gemini",model:process.env.GEMINI_MODEL},...Object.fromEntries(names.map(k=>[k,process.env[k]]))};
const allowed=new Set(["generativelanguage.googleapis.com","integrate.api.nvidia.com"]);
const fetcher=async(url,opts)=>{
 if(!allowed.has(new URL(url).hostname))throw Error("Network destination refused");
 if(report.calls>=report.callBudget)throw Error("Budget exhausted");
 report.calls++;
 return fetch(url,opts);
};
// A grounded dialogue may not call the attendant model. Probes force both actual roles.
for(const scenarioId of ["context","correction"]){
 for(const [customerProvider,attendantProvider] of [["gemini","nvidia"],["nvidia","gemini"]]){
  if(report.calls>=report.callBudget)break;
  const result=await probe({scenarioId,customerProvider,attendantProvider},cfg,fetcher);
  report.probes.push({scenarioId,customerProvider,attendantProvider,passed:!!result.grade?.passed,failed:result.grade?.failed||[],calls:result.calls,text:result.text,lines:result.lines,subtotal:result.subtotal});
 }
}
for(const scenarioId of ["checkout","context","delivery_context"]){
 for(const [customerProvider,attendantProvider] of [["gemini","nvidia"],["nvidia","gemini"]]){
  if(report.calls>=report.callBudget)break;
  const result=await runScenario({scenarioId,customerProvider,attendantProvider},cfg,fetcher);
  report.runs.push({scenarioId,customerProvider,attendantProvider,passed:!!result.grade?.passed,failed:result.grade?.failed||[],reason:result.reason,modelCovered:result.grade?.modelCovered===true,modelCoverage:result.grade?.modelCoverage,trace:result.trace||[],cart:result.cart||null,calls:result.calls});
 }
}
report.status=report.probes.length===4&&report.probes.every(x=>x.passed)&&report.runs.length===6&&report.runs.every(x=>x.passed)?"smoke_passed":"smoke_incomplete_or_failed";
finish();
if(report.status!=="smoke_passed")process.exitCode=1;
}
