const URL=Deno.env.get("SUPABASE_URL")?.replace(/\/$/,"")||"";
const SERVICE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
const ANON=Deno.env.get("SUPABASE_ANON_KEY")||"";
export const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin"};
export function json(data,status=200,allowCors=false){return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",...(allowCors?cors:{})}})}
export async function parse(req,max=1024*1024){const length=Number(req.headers.get("content-length")||0);if(length>max)throw Error("Payload excede limite");const reader=req.body?.getReader();if(!reader)throw Error("Corpo obrigatório");let chunks=[],size=0;while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw Error("Payload excede limite")}chunks.push(value)}let data=new Uint8Array(size),offset=0;for(const c of chunks){data.set(c,offset);offset+=c.byteLength}return JSON.parse(new TextDecoder().decode(data))}
async function call(path,{token=SERVICE,apikey=SERVICE,method="POST",body,prefer}={}){
 if(!URL||!token||!apikey)throw Error("Configuração interna indisponível");
 const r=await fetch(URL+path,{method,headers:{Authorization:"Bearer "+token,apikey,"Content-Type":"application/json",...(prefer?{Prefer:prefer}:{})},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(25000),redirect:"error"});
 let data;try{data=await r.json()}catch{data=null}if(!r.ok){const e=new Error("Operação interna recusada");e.status=r.status;throw e}return data;
}
export const rpc=(name,body={})=>call("/rest/v1/rpc/"+name,{body});
export const select=(table,query)=>call("/rest/v1/"+table+"?"+query,{method:"GET"});
export const insert=(table,body)=>call("/rest/v1/"+table,{body,prefer:"return=minimal"});
export async function authenticate(req){const value=req.headers.get("authorization")||"";if(!value.startsWith("Bearer ")||value.length>10000)throw Object.assign(Error("Sessão inválida"),{status:401});const token=value.slice(7);const user=await call("/auth/v1/user",{token,apikey:ANON,method:"GET"});const snapshot=await call("/rest/v1/rpc/pf_snapshot",{token,apikey:ANON,body:{}});if(!user?.id||snapshot?.actor?.id!==user.id||snapshot.actor.role!=="admin"||!snapshot.actor.active)throw Object.assign(Error("Acesso administrativo necessário"),{status:403});return snapshot.actor;}
// Lab authorization needs the same active administrator check as authenticate(),
// not the entire sales, stock and order snapshot. Never trust user_metadata.
export async function authenticateLabAdmin(req,request=call){
 const value=req.headers.get("authorization")||"";
 if(!value.startsWith("Bearer ")||value.length>10000)throw Object.assign(Error("Sessão inválida"),{status:401});
 const user=await request("/auth/v1/user",{token:value.slice(7),apikey:ANON,method:"GET"});
 if(typeof user?.id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user.id))throw Object.assign(Error("Sessão inválida"),{status:401});
 const rows=await request("/rest/v1/pf_profiles?select=id,role,active&id=eq."+encodeURIComponent(user.id)+"&limit=1",{method:"GET"});
 const actor=Array.isArray(rows)&&rows.length===1?rows[0]:null;
 if(actor?.id!==user.id||actor.role!=="admin"||actor.active!==true)throw Object.assign(Error("Acesso administrativo necessário"),{status:403});
 return actor;
}
const LOGIN_DOMAIN="login.pizzaflow.example.com";
export function usernameEmail(value){const login=String(value??"").trim().toLowerCase();if(!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(login)||login.endsWith(".")||login.includes(".."))throw Error("Usuário inválido: use de 3 a 32 caracteres, letras, números, ponto, hífen ou sublinhado.");return login+"@"+LOGIN_DOMAIN}
export async function createUser(actor,data){
 const email=data.username!==undefined?usernameEmail(data.username):String(data.email||"").trim().toLowerCase(),name=String(data.name||"").trim(),password=String(data.password||""),role=String(data.role||"");
 if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||email.length>254||!name||name.length>120||password.length<12||password.length>128||!["admin","cash","waiter","driver","print_agent"].includes(role))throw Error("Dados do acesso inválidos");
 const user=await call("/auth/v1/admin/users",{body:{email,password,email_confirm:true}});
 if(!user?.id)throw Error("Falha ao criar conta");
 try{await insert("pf_profiles",{id:user.id,name,role,active:true})}catch(e){try{await call("/auth/v1/admin/users/"+encodeURIComponent(user.id),{method:"DELETE"})}catch{}throw Error("Não foi possível vincular o perfil; confira Auth antes de tentar novamente")}
 try{await insert("pf_audit",{actor:actor.id,action:"user_create",detail:{profile:user.id,role}})}catch{/* account is valid; do not retry creation */}
 return {id:user.id,name,role,login:email.endsWith("@"+LOGIN_DOMAIN)?email.split("@")[0]:email};
}
export async function configuration(){return rpc("pf_service_config")}
export async function serviceEvent(operation,data){return rpc("pf_service_event",{p_operation:operation,p_data:data})}
export async function catalog(){const [products,zones,sizes]=await Promise.all([select("pf_products","select=id,name,category,price,size_prices,ingredients,stock,min_stock,active&active=eq.true&order=id"),select("pf_zones","select=name,fee&active=eq.true&order=name"),select("pf_pizza_sizes","select=code,name,max_flavors,slices,diameter_cm,serves_min,serves_max,active&active=eq.true&order=max_flavors,code")]);return {products,zones,sizes}}
export async function equalSecret(a,b){if(typeof a!=="string"||typeof b!=="string"||b.length<32||a.length>2048)return false;const enc=new TextEncoder();const x=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(a))),y=new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(b)));let diff=0;for(let i=0;i<x.length;i++)diff|=x[i]^y[i];return diff===0}
