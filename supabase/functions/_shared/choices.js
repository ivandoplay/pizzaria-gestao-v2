export function makeChoices(){return null}
export function resolveChoice(text){
 const raw=String(text??"").trim();
 if(raw.startsWith("pf:choice:"))return {valid:false};
 return {text,valid:true};
}
export function fallbackChoices(){return ""}
