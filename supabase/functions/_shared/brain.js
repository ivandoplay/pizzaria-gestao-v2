/**
 * Ienvia-inspired structured brain for Pizza Flow.
 *
 * Training remains administrator-owned JSON under pf_config.training. The runtime
 * selects a small, relevant subset for each turn instead of flooding every prompt
 * with the complete training library. Catalog, prices, cart and order state remain
 * authoritative deterministic data; this module only supplies conversational guidance.
 */
const norm=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9\s]/g," ").replace(/\s+/g," ").trim();
const clean=(value,max=1200)=>typeof value==="string"?value.replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim().slice(0,max):"";
const list=value=>Array.isArray(value)?value:[];
const object=value=>value&&typeof value==="object"&&!Array.isArray(value)?value:{};
const tokens=value=>new Set(norm(value).split(" ").filter(x=>x.length>=3));
function relevance(query,trigger,threshold=1){
 const q=tokens(query),t=tokens(trigger);
 if(!q.size||!t.size)return false;
 let shared=0;for(const word of t)if(q.has(word))shared++;
 return shared>=threshold&&(shared/Math.min(q.size,t.size)>=0.34||shared>=2);
}
function enabled(item){return item?.enabled!==false&&item?.active!==false;}
function normalizeSkill(item,index,kind){
 const d=object(item);
 const trigger=clean(d.when??d.trigger??d.gatilho??d.padraoDeEntrada,500);
 const body=clean(d.guidance??d.body??d.content??d.conteudoMd??d.bodyMd??d.body_md??d.objetivo??d.goal??d.strategy??d.estrategiaDeResposta??d.response_strategy??d.example_response??d.exemploDeResposta,1800);
 if(!enabled(d)||!body)return null;
 return {id:clean(d.id,60)||kind+"-"+(index+1),name:clean(d.name??d.nome??d.title,100),trigger,body,avoid:clean(d.avoid??d.evitar,800),kind};
}
function selectSkills(query,items,kind,limit){
 return list(items).slice(0,100).map((item,i)=>normalizeSkill(item,i,kind)).filter(Boolean)
  .filter(item=>!item.trigger||relevance(query,item.trigger))
  .slice(0,limit);
}
function selectReferences(query,items,limit){
 return list(items).slice(0,100).map((raw,i)=>{
  const d=object(raw),trigger=clean(d.when??d.quando??d.example_input??d.exemploEntrada,400);
  const response=clean(d.response??d.text??d.texto??d.example_response??d.melhorResposta??d.behavior??d.comportamento,900);
  if(!enabled(d)||!response||!trigger||!relevance(query,trigger))return null;
  return {id:clean(d.id,60)||"reference-"+(i+1),title:clean(d.title??d.titulo,100),trigger,response,care:clean(d.care??d.cuidado??d.caution,300),skillId:clean(d.skillId??d.skill_id,60),behavior:clean(d.behavior??d.comportamento,100)};
 }).filter(Boolean).slice(0,limit);
}
function selectPairs(query,items,limit){
 return list(items).slice(0,60).map((raw,i)=>{
  const d=object(raw),trigger=clean(d.context??d.contexto??d.title??d.titulo,400);
  const better=clean(d.better_response??d.melhorResposta??d.better,700);
  if(!enabled(d)||!better||!trigger||!relevance(query,trigger))return null;
  return {id:clean(d.id,60)||"pair-"+(i+1),context:trigger,avoid:clean(d.do_not_use??d.naoUsar,500),better,lesson:clean(d.lesson??d.licao,300)};
 }).filter(Boolean).slice(0,limit);
}
function selectPersona(query,items){
 return list(items).slice(0,20).map((raw,i)=>{
  const d=object(raw),name=clean(d.name??d.nome,100),signals=clean(d.signals??d.sinais,500),body=clean(d.body??d.body_md??d.conteudoMd,1000);
  if(!enabled(d)||!name||!body||!signals||!relevance(query,signals))return null;
  return {id:clean(d.id,60)||"persona-"+(i+1),name,body};
 }).filter(Boolean).slice(0,1);
}
/**
 * Supported training shape:
 * training.brain_pack = { playbook, canonical_rules, business_facts, personas,
 * operational_skills, humanization_skills, objections, good_bad_pairs,
 * reference_responses, approved_messages }.
 * Legacy camelCase names are accepted for painless import from Ienvia.
 */
export function selectTrainingBrain(message="",training={}){
 const root=object(training),pack=object(root.brain_pack??root.brainPack??root.cerebroCompleto),core=object(pack.canonicalCore??pack.canonical_core);
 const query=clean(message,1200);
 const operational=selectSkills(query,pack.operational_skills??pack.operationalSkills??root.operational_skills,"operational",4);
 const humanization=selectSkills(query,pack.humanization_skills??pack.humanizationSkills??root.humanization_skills,"humanization",3);
 const objections=selectSkills(query,pack.objections??root.objections,"objection",2);
 const references=selectReferences(query,pack.reference_responses??pack.referenceResponses,2);
 const pairs=selectPairs(query,pack.good_bad_pairs??pack.goodBadPairs,2);
 const personas=selectPersona(query,pack.personas??pack.interlocutorPersonas??pack.interlocutor_profiles);
 const approved=list(pack.approved_messages??pack.approvedMessages).slice(0,100).map((raw,i)=>{
  const d=object(raw),trigger=clean(d.trigger??d.when??d.category??d.categoria,300),response=clean(d.text??d.texto,700);
  return enabled(d)&&response&&trigger&&relevance(query,trigger)?{id:clean(d.id,60)||"approved-"+(i+1),text:response}:null;
 }).filter(Boolean).slice(0,2);
 const businessFacts=object(pack.business_facts??pack.businessFacts??pack.fatosDoNegocio);\n const safeFacts=Object.fromEntries(Object.entries(businessFacts).slice(0,30).map(([key,value])=>[clean(key,80),clean(typeof value==="string"?value:JSON.stringify(value),500)]).filter(([key,value])=>key&&value));\n const voiceFilters=list(pack.voiceFilters??pack.voice_filters??core.voiceFilters).slice(0,20).map(x=>clean(x,300)).filter(Boolean);
 const selected=operational.length+humanization.length+objections.length+references.length+pairs.length+personas.length+approved.length;
 return {
  version:clean(pack.version??pack.versao,40)||"1",
  playbook:clean(pack.playbook??pack.playbook_central??pack.playbookCentral,2500),
  canonicalRules:clean(pack.canonical_rules??pack.canonicalRules??pack.regrasCanonicas,3000),
  businessFacts:Object.keys(businessFacts).length?businessFacts:{},
  operationalSkills:operational,
  humanizationSkills:humanization,
  objections,
  referenceResponses:references,
  goodBadPairs:pairs,
  personas,
  approvedMessages:approved,
  selectedCount:selected
 };
}
