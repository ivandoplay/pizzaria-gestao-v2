import test from "node:test";
import assert from "node:assert/strict";
import {actionFingerprint,canExecuteActions,AI_AUTONOMY_LIMITS} from "../supabase/functions/_shared/autonomy.js";

function seeded(seed=0x51f15e){
  let state=seed>>>0;
  return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/0x100000000;};
}

test("randomized autonomy budget invariants hold across 2,000 generated cases",()=>{
  const random=seeded();
  for(let i=0;i<2000;i++){
    const used=Math.floor(random()*(AI_AUTONOMY_LIMITS.maxToolActions+1));
    const requested=1+Math.floor(random()*12);
    const result=canExecuteActions(used,requested);
    assert.equal(result.remaining,Math.max(0,AI_AUTONOMY_LIMITS.maxToolActions-used));
    assert.equal(result.allowed,used+requested<=AI_AUTONOMY_LIMITS.maxToolActions);
    assert.equal(result.reason,result.allowed?null:"TOOL_ACTION_BUDGET_EXCEEDED");
  }
});

test("randomized object-key permutations always produce the same action fingerprint",()=>{
  const random=seeded(0x1badb002);
  const keys=["query","category","limit","locale","includeInactive","metadata"];
  for(let i=0;i<1000;i++){
    const args={};
    for(const key of keys) if(random()>0.35) args[key]=key==="includeInactive"?random()>0.5:key==="limit"?Math.floor(random()*100):key+"-"+Math.floor(random()*10000);
    const entries=Object.entries(args);
    const shuffled=[...entries].sort(()=>random()-0.5);
    const a={name:"catalog.search",arguments:args};
    const b={name:"catalog.search",arguments:Object.fromEntries(shuffled)};
    assert.equal(actionFingerprint(a),actionFingerprint(b));
  }
});

test("randomized distinct action payloads do not collapse into one fingerprint",()=>{
  const random=seeded(0xc0ffee);
  const fingerprints=new Set();
  for(let i=0;i<1000;i++){
    const action={name:"faq.search",arguments:{query:"query-"+Math.floor(random()*0x7fffffff)}};
    fingerprints.add(actionFingerprint(action));
  }
  assert.equal(fingerprints.size,1000);
});

test("randomized budgets never allow a request to exceed the hard side-effect cap",()=>{
  const random=seeded(0xdecafbad);
  for(let i=0;i<1000;i++){
    const used=Math.floor(random()*AI_AUTONOMY_LIMITS.maxToolActions);
    const remaining=AI_AUTONOMY_LIMITS.maxToolActions-used;
    const request=remaining+1+Math.floor(random()*20);
    assert.equal(canExecuteActions(used,request).allowed,false);
  }
});
