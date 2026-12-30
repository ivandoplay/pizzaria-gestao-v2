import {runScenario,probe} from "../supabase/functions/_shared/dialogue-eval.js";
import {mkdirSync,writeFileSync} from "node:fs";

const names=["NVIDIA_API_KEY","NVIDIA_MODEL"];
const missing=names.filter(k=>!process.env[k]);
const out="real-provider-evidence";
mkdirSync(out,{recursive:true});
const report={mode:"NVIDIA-only real provider requests with synthetic catalog; no Supabase or Evolution access",runs:[],probes:[],missing,callBudget:100,calls:0};
const finish=()=>{
 writeFileSync(out+"/report.json",JSON.stringify(report,null,2)+"\n");
 console.log("PF_REAL_EVAL",JSON.stringify({
  status:report.status,
  missing:report.missing,
  calls:report.calls,
  probes:report.probes.map(({scenarioId,provider,passed,failed,calls})=>({scenarioId,provider,passed,failed,calls})),
  runs:report.runs.map(({scenarioId,provider,passed,failed,reason})=>({scenarioId,provider,passed,failed,reason}))
 }));
};
if(missing.length){
 report.status="skipped_missing_configuration";
 finish();
 console.warn("NVIDIA-only real provider smoke skipped: NVIDIA_API_KEY or NVIDIA_MODEL is not configured in this CI environment.");
}else{
 const cfg={
  settings:{provider:"nvidia",model:process.env.NVIDIA_MODEL},
  NVIDIA_API_KEY:process.env.NVIDIA_API_KEY,
  NVIDIA_MODEL:process.env.NVIDIA_MODEL,
  PF_SYNTHETIC_TEST_DATA:"true"
 };
 const allowed=new Set(["integrate.api.nvidia.com"]);
 const fetcher=async(url,opts)=>{
  if(!allowed.has(new URL(url).hostname))throw Error("Network destination refused");
  if(report.calls>=report.callBudget)throw Error("Budget exhausted");
  report.calls++;
  return fetch(url,opts);
 };
 // Both simulated customer and attendant roles use NVIDIA; no Gemini calls or credentials.
 for(const scenarioId of ["context","correction"]){
  if(report.calls>=report.callBudget)break;
  const result=await probe({scenarioId,customerProvider:"nvidia",attendantProvider:"nvidia"},cfg,fetcher);
  report.probes.push({scenarioId,provider:"nvidia",passed:!!result.grade?.passed,failed:result.grade?.failed||[],calls:result.calls,text:result.text,lines:result.lines,subtotal:result.subtotal});
 }
 for(const scenarioId of ["checkout","context","delivery_context"]){
  if(report.calls>=report.callBudget)break;
  const result=await runScenario({scenarioId,customerProvider:"nvidia",attendantProvider:"nvidia"},cfg,fetcher);
  report.runs.push({scenarioId,provider:"nvidia",passed:!!result.grade?.passed,failed:result.grade?.failed||[],reason:result.reason,modelCovered:result.grade?.modelCovered===true,modelCoverage:result.grade?.modelCoverage,trace:result.trace||[],cart:result.cart||null,calls:result.calls});
 }
 report.status=report.probes.length===2&&report.probes.every(x=>x.passed)&&report.runs.length===3&&report.runs.every(x=>x.passed)?"smoke_passed":"smoke_incomplete_or_failed";
 finish();
 if(report.status!=="smoke_passed")process.exitCode=1;
}
