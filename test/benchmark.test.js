import test from "node:test";
import assert from "node:assert/strict";
import {compare} from "../benchmark.js";
const options={client:"openrouter",agent:"nvidia",cases:["checkout"],notify:()=>{},stopped:()=>false,wait:async()=>{}};
const next=({session})=>({trace:[...(session?.trace||[]),{role:"customer",text:"Teste"}],calls:{customer:1,attendant:0},elapsedMs:10,done:!!session,grade:{passed:true,failed:[]}});
test("independent sessions both ways with exact incremental call counts",async()=>{
 const inputs=[];
 const rows=await compare({...options,step:async p=>{inputs.push(p);return next(p)}});
 assert.deepEqual(inputs.map(p=>[p.customerProvider,p.attendantProvider,!!p.session]),[["openrouter","nvidia",false],["openrouter","nvidia",true],["nvidia","openrouter",false],["nvidia","openrouter",true]]);
 assert.deepEqual(rows.map(x=>[x.turns,x.calls.customer,x.calls.attendant,x.elapsedMs]),[[2,2,0,20],[2,2,0,20]]);
});
test("technical errors stay distinct from grading and only auth aborts the run",async()=>{
 const rows=await compare({...options,step:async p=>{if(p.customerProvider==="openrouter")throw Error("429");return next(p)}});
 assert.equal(rows[0].error,"429");assert.equal(rows[0].passed,undefined);assert.equal(rows[1].passed,true);
 await assert.rejects(()=>compare({...options,step:async()=>{throw Object.assign(Error("Login"),{status:403})}}),/Login/);
});
test("stop prevents additional calls and identical providers are rejected",async()=>{
 let n=0;
 const rows=await compare({...options,stopped:()=>n>0,step:async p=>{n++;return next(p)}});
 assert.equal(n,1);assert.deepEqual(rows,[]);
 await assert.rejects(()=>compare({...options,agent:options.client}),/diferentes/);
});
test("direct comparison sends exactly two probes and isolates service errors",async()=>{
 const pairs=[];
 const rows=await compare({...options,direct:true,step:async p=>{
  pairs.push(p);
  const passed=p.attendantProvider==="openrouter";
  return {text:"Olá",grade:{passed,failed:passed?[]:["attendant_503","plan"]},calls:{customer:1,attendant:1},elapsedMs:50,ms:{customer:30,attendant:20},subtotal:passed?4800:null};
 }});
 assert.deepEqual(pairs.map(p=>[p.operation,p.attendantProvider]),[["probe","nvidia"],["probe","openrouter"]]);
 assert.match(rows[0].error,/503/);assert.equal(rows[1].passed,true);
});
