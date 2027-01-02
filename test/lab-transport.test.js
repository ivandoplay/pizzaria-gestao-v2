import test from "node:test";
import assert from "node:assert/strict";
import {createSemaphore,isTransient,createRateGate,rateLimitDelay} from "../scripts/pizza-flow-lab.mjs";

test("lab transport: 25 simultaneous workers never exceed five in-flight requests",async()=>{
 const run=createSemaphore(5);let active=0,peak=0;
 const results=await Promise.all(Array.from({length:25},(_,i)=>run(async()=>{
  active++;peak=Math.max(peak,active);
  try{await new Promise(resolve=>setImmediate(resolve));return i;}
  finally{active--;}
 })));
 assert.equal(peak,5);
 assert.equal(active,0);
 assert.deepEqual(results,Array.from({length:25},(_,i)=>i));
});
test("lab transport: serialized writes release their slot even when a write fails",async()=>{
 const run=createSemaphore(1);let active=0,peak=0;
 const results=await Promise.allSettled(Array.from({length:25},(_,i)=>run(async()=>{
  active++;peak=Math.max(peak,active);
  try{await new Promise(resolve=>setImmediate(resolve));if(i===8)throw Error("write failed");return i;}
  finally{active--;}
 })));
 assert.equal(peak,1);
 assert.equal(results.filter(x=>x.status==="fulfilled").length,24);
 assert.equal(results[8].status,"rejected");
 assert.equal(active,0);
});
test("lab transport: transient transport failures are retryable but authentication and validation errors are not",()=>{
 for(const status of [429,500,502,503,504,546])assert.equal(isTransient({status}),true);
 for(const status of [400,401,403,404,409,422])assert.equal(isTransient({status}),false);
 assert.equal(isTransient({name:"TimeoutError"}),true);
 assert.equal(isTransient({name:"TypeError"}),true);
});

test("lab rate gate: all waiting workers respect the same cooldown and extensions",async()=>{
 let now=1000;const waits=[];
 const gate=createRateGate({now:()=>now,wait:async ms=>{waits.push(ms);now+=ms;}});
 gate.defer(60000);
 gate.defer(2000);
 await Promise.all(Array.from({length:25},()=>gate.ready()));
 assert.equal(now,61000);
 assert.deepEqual(waits,[60000]);
 gate.defer(90000);await gate.ready();assert.equal(now,151000);
});
test("lab rate gate: respects Retry-After and enforces a sixty second minimum",()=>{
 assert.equal(rateLimitDelay({retryAfter:"120"},0),120000);
 assert.equal(rateLimitDelay({retryAfter:"3"},0),60000);
 assert.equal(rateLimitDelay({data:{retryAfter:"180"}},0),180000);
 assert.equal(rateLimitDelay({},0),60000);
});
