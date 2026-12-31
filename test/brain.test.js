import test from "node:test";
import assert from "node:assert/strict";
import {selectTrainingBrain} from "../supabase/functions/_shared/brain.js";
import {buildTurnContext} from "../supabase/functions/_shared/orchestrator.js";

test("selects operational and humanization skills relevant to the current message",()=>{
 const brain=selectTrainingBrain("O cliente está frustrado com o atraso do pedido, pode verificar?",{
  brain_pack:{
   operational_skills:[{id:"delay",when:"atraso demora pedido",guidance:"Explique somente prazos cadastrados e consulte o estado do pedido."},{id:"refund",when:"reembolso",guidance:"Oriente sobre reembolso."}],
   humanization_skills:[{id:"empathy",trigger:"cliente frustrado atraso",goal:"Acolha a frustração sem prometer prazo."}]
  }
 });
 assert.deepEqual(brain.operationalSkills.map(x=>x.id),["delay"]);
 assert.deepEqual(brain.humanizationSkills.map(x=>x.id),["empathy"]);
 assert.equal(brain.selectedCount,2);
});

test("selects objection handling, good/bad examples and references without importing unrelated entries",()=>{
 const brain=selectTrainingBrain("Está muito caro, vou pensar.",{
  brain_pack:{
   objections:[{id:"price",pattern:"muito caro preço",strategy:"Acolha e ofereça alternativa do catálogo."}],
   good_bad_pairs:[{id:"pair-price",context:"cliente acha caro",do_not_use:"Não pressione.",better_response:"Posso mostrar uma opção mais econômica."}],
   reference_responses:[{id:"ref-price",when:"preço caro",response:"Temos opções em outras faixas de preço."}],
   approved_messages:[{id:"msg-price",category:"preço caro",text:"Posso te mostrar outra opção."}]
  }
 });
 assert.equal(brain.objections.length,1);
 assert.equal(brain.goodBadPairs.length,1);
 assert.equal(brain.referenceResponses.length,1);
 assert.equal(brain.approvedMessages.length,1);
 assert.equal(brain.approvedMessages[0].text,"Posso te mostrar outra opção.");
});

test("keeps the structured brain bounded and ignores disabled or empty entries",()=>{
 const brain=selectTrainingBrain("quero uma pizza",{
  brain_pack:{
   playbook:"Atendimento consultivo.",
   canonical_rules:"Nunca invente preço.",
   operational_skills:[
    {id:"off",when:"pizza",guidance:"Não deve entrar.",enabled:false},
    {id:"empty",when:"pizza",guidance:""},
    ...Array.from({length:30},(_,i)=>({id:"s"+i,when:"pizza",guidance:"Skill "+i}))
   ]
  }
 });
 assert.equal(brain.playbook,"Atendimento consultivo.");
 assert.equal(brain.canonicalRules,"Nunca invente preço.");
 assert.equal(brain.operationalSkills.length,4);
 assert.equal(brain.selectedCount,4);
});

test("injects the selected brain into the model turn context",()=>{
 const context=buildTurnContext({products:[],pizzaSizes:[],zones:[]},{items:[],phase:"collect"},"cliente está frustrado com atraso",{
  training:{brain_pack:{humanization_skills:[{id:"empathy",trigger:"cliente frustrado atraso",body:"Acolha sem prometer prazo."}]}}
 });
 assert.equal(context.trainingBrain.humanizationSkills[0].id,"empathy");
 assert.equal(context.trainingBrain.selectedCount,1);
});

test("accepts legacy camelCase Ienvia brain-pack fields",()=>{
 const brain=selectTrainingBrain("pedido com reclamação",{
  brainPack:{playbookCentral:"Converse com calma.",regrasCanonicas:"Não invente.",humanizationSkills:[{id:"care",gatilho:"reclamação pedido",conteudoMd:"Acolha o cliente."}]}
 });
 assert.equal(brain.playbook,"Converse com calma.");
 assert.equal(brain.canonicalRules,"Não invente.");
 assert.equal(brain.humanizationSkills[0].body,"Acolha o cliente.");
});
