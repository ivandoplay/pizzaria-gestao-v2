// Pure commercial state contract. A review identifies the complete business
// snapshot, not just the amount. Transport and model metadata are excluded.
function stable(value){
 if(Array.isArray(value))return value.map(stable);
 if(value&&typeof value==="object")return Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])]));
 return value;
}
export function reviewedOrder(cart){
 if(!cart||!Array.isArray(cart.items)||!cart.quote)return null;
 return stable({
  items:cart.items.map(i=>({product:i.product,qty:i.qty,size:i.size??null,flavors:i.flavors||[],extras:i.extras||[],note:i.note||""})),
  quote:cart.quote,customer:cart.customer||"",mode:cart.mode||"",address:cart.address||"",zone:cart.zone||"",
  method:cart.method||"",pixTiming:cart.pixTiming||"",changeFor:cart.changeFor??null
 });
}
export async function reviewFingerprint(cart){
 const snapshot=reviewedOrder(cart);
 if(!snapshot)return null;
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(snapshot)));
 return Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,"0")).join("");
}
export function normalizeReviewCart(cart){
 if(!cart)return cart;
 const next={...cart},expected={delivery:"delivery",pickup:"pickup",dine_in:"establishment"}[next.mode];
 if(next.method==="Pix"&&expected&&["","delivery","pickup","establishment",null,undefined].includes(next.pixTiming))next.pixTiming=expected;
 if(next.method!=="Pix")next.pixTiming="";
 return next;
}
export function reviewReady(cart){
 if(!cart||!["delivery","pickup","dine_in"].includes(cart.mode)||!String(cart.customer||"").trim())return false;
 if(cart.mode==="delivery"&&(!String(cart.address||"").trim()||!String(cart.zone||"").trim()||!["Pix","Dinheiro","Cartão"].includes(cart.method)))return false;
 if(cart.mode!=="delivery"&&!["","Pix","Dinheiro","Cartão",null,undefined].includes(cart.method))return false;
 if(cart.method==="Pix"&&cart.pixTiming!=={delivery:"delivery",pickup:"pickup",dine_in:"establishment"}[cart.mode])return false;
 return cart?.phase==="review"&&cart.awaiting==="review"&&Array.isArray(cart.items)&&cart.items.length>0&&!!cart.quote&&Number.isSafeInteger(cart.quote.total)&&cart.quote.total>0&&!cart.pendingPizza&&!cart.pendingDrink&&!cart.correction&&!cart.editPizza&&!cart.needsReview;
}
// Match only the standalone approvals that the existing SQL commit accepts.
// Never transform a richer statement into a synthetic approval for the database.
export function commitApproval(text){
 const n=String(text||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim().replace(/[.! ]+$/,"");
 return /^(?:(?:sim|si{2,4}m{1,3}|sim{2,4}|pode sim|sim pode|sim, pode|sim pode confirmar|sim, pode confirmar|confirmo|confirmar|comfirmar|quero confirmar|quero confirmar o pedido|confirmar pedido|pode confirmar|pode fechar|pode finalizar|pode seguir|isso mesmo|correto|fechado|confirmado|pode fazer|pode mandar|pode ser)|(?:(?:sim[, ]+)?(?:esta tudo certo|ta tudo certo|tudo certo|esta correto|ta correto|esta tudo correto|tudo correto|esta tudo certinho|ta tudo certinho|tudo certinho)(?:[, ]+(?:pode confirmar|pode fechar))?))$/.test(n);
}
export async function canCommitReviewedOrder(previous,next,text){
 if(!reviewReady(previous)||!previous.reviewFingerprint||!commitApproval(text)||next?.phase!=="confirmed")return false;
 const before=await reviewFingerprint(previous),after=await reviewFingerprint(next);
 return !!before&&before===previous.reviewFingerprint&&before===after;
}
