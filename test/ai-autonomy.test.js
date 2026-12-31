import test from "node:test";
import assert from "node:assert/strict";
import {
  AI_AUTONOMY_LIMITS,
  actionFingerprint,
  canExecuteActions,
  selectReasoningEffort
} from "../supabase/functions/_shared/autonomy.js";

test("autonomous runtime has bounded multi-step capacity", () => {
  assert.equal(AI_AUTONOMY_LIMITS.maxModelRounds, 8);
  assert.equal(AI_AUTONOMY_LIMITS.maxToolActions, 24);
});

test("action fingerprints are independent of object key order", () => {
  const first = actionFingerprint({name:"catalog.search",arguments:{query:"calabresa",category:"Pizza"}});
  const second = actionFingerprint({name:"catalog.search",arguments:{category:"Pizza",query:"calabresa"}});
  assert.equal(first, second);
});

test("different action arguments produce different fingerprints", () => {
  const first = actionFingerprint({name:"catalog.search",arguments:{query:"calabresa"}});
  const second = actionFingerprint({name:"catalog.search",arguments:{query:"marguerita"}});
  assert.notEqual(first, second);
});

test("tool action budget accepts the boundary and rejects overflow", () => {
  assert.deepEqual(canExecuteActions(20, 4), {
    allowed:true, remaining:4, reason:null
  });
  assert.deepEqual(canExecuteActions(20, 5), {
    allowed:false, remaining:4, reason:"TOOL_ACTION_BUDGET_EXCEEDED"
  });
});

test("invalid budget inputs fail closed", () => {
  assert.equal(canExecuteActions(-1, 1).allowed, false);
  assert.equal(canExecuteActions(0, 0).allowed, false);
});


test("simple checkout answers stay on low reasoning effort even with a large cart",()=>{
  const cart={phase:"collect",items:[{product:1},{product:2},{product:3}]};
  assert.equal(selectReasoningEffort({cart,text:"Pix"}),"low");
  assert.equal(selectReasoningEffort({cart,text:"Ivan"}),"low");
});

test("complex order changes still receive high reasoning effort",()=>{
  assert.equal(selectReasoningEffort({cart:{phase:"collect",items:[]},text:"Quero duas pizzas meio a meio"}),"high");
  assert.equal(selectReasoningEffort({cart:{phase:"collect",pendingPizza:true},text:"G"}),"high");
});
