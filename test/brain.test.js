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


test("supports the Ienvia canonicalCore and Portuguese Studio field names",()=>{
 const brain=selectTrainingBrain("cliente frustrado com atraso no pedido",{
  brain_pack:{
   modoDeContexto:"completo",
   canonicalCore:{
    playbookMd:"Atenda com acolhimento.",
    canonicalRulesMd:"Não invente prazos.",
    voiceFilters:["Não repita a saudação."]
   },
   operationalSkills:[{id:"delay",quando:"atraso pedido",conteudoMd:"Consulte o estado real do pedido."}],
   humanizationSkills:[{id:"empathy",gatilho:"cliente frustrado atraso",objetivo:"Acolha sem prometer prazo."}],
   personas:[{id:"upset",nome:"Cliente frustrado",sinais:"cliente frustrado atraso",conteudoMd:"Use tom calmo."}],
   referenceResponses:[{id:"ref",quando:"atraso pedido",comportamento:"Acolha e explique o próximo passo."}]
  }
 });
 assert.equal(brain.contextMode,"full");
 assert.equal(brain.playbook,"Atenda com acolhimento.");
 assert.equal(brain.canonicalRules,"Não invente prazos.");
 assert.equal(brain.voiceFilters[0],"Não repita a saudação.");
 assert.equal(brain.operationalSkills[0].body,"Consulte o estado real do pedido.");
 assert.equal(brain.humanizationSkills[0].body,"Acolha sem prometer prazo.");
 assert.equal(brain.personas[0].name,"Cliente frustrado");
 assert.equal(brain.referenceResponses[0].behavior,"Acolha e explique o próximo passo.");
});

test("full context mode includes untriggered approved knowledge within strict limits",()=>{
 const brain=selectTrainingBrain("oi",{
  brain_pack:{
   contextMode:"full",
   operational_skills:Array.from({length:8},(_,i)=>({id:"skill-"+i,guidance:"Instrução "+i})),
   approved_messages:Array.from({length:8},(_,i)=>({id:"msg-"+i,text:"Mensagem "+i}))
  }
 });
 assert.equal(brain.contextMode,"full");
 assert.equal(brain.operationalSkills.length,4);
 assert.equal(brain.approvedMessages.length,2);
});


test("selects skills using recent dialogue and active checkout state, not only the latest words",()=>{
 const brain=selectTrainingBrain("sim",{
  brain_pack:{
   operational_skills:[{id:"checkout",when:"checkout revisão confirmação",guidance:"Peça confirmação apenas após resumo completo."}]
  }
 },{
  history:[{role:"assistant",text:"Este é o resumo completo do seu pedido. Posso confirmar?"}],
  cart:{phase:"review",awaiting:"confirmation"}
 });
 assert.equal(brain.operationalSkills[0].id,"checkout");
});
