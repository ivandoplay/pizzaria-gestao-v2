// Chave publicável; autorização depende do JWT e das RPCs do projeto.
export const URL="https://zazwnxzwfnsetkfzbual.supabase.co";
const KEY="sb_publishable_na-pJZyQjWaJU3S8If15Tg_IbRo0QnW";

const SESSION_KEY="pf-cloud-session-v1";let session=null,refreshing=null;
try{session=JSON.parse(sessionStorage.getItem(SESSION_KEY)||"null")}catch{}
function store(s){if(s&&!s.expires_at&&s.expires_in)s.expires_at=Math.floor(Date.now()/1000)+s.expires_in;session=s;try{if(s)sessionStorage.setItem(SESSION_KEY,JSON.stringify(s));else sessionStorage.removeItem(SESSION_KEY)}catch{}}
export function hasSession(){return !!session?.access_token&&!!session?.refresh_token}
async function request(path,body,token,method="POST"){
 const headers={apikey:KEY,"Content-Type":"application/json",Accept:"application/json"};if(token)headers.Authorization="Bearer "+token;
 let r;try{r=await fetch(URL+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:"no-store",signal:AbortSignal.timeout(path==="/functions/v1/pizza-flow-eval"?95000:35000)})}catch{throw new Error("Sem conexão com o Supabase. Nenhuma operação local foi autorizada.")}
 const text=await r.text();let data;try{data=text?JSON.parse(text):null}catch{data=null}
 if(!r.ok){let e=new Error(data?.message||data?.error_description||data?.msg||data?.error||"Falha no servidor ("+r.status+")");e.status=r.status;throw e}return data;
}
const LOGIN_DOMAIN="login.pizzaflow.example.com";
export function usernameEmail(value){const login=String(value??"").trim().toLowerCase();if(!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(login)||login.endsWith(".")||login.includes(".."))throw Error("Usuário inválido: use de 3 a 32 caracteres, letras, números, ponto, hífen ou sublinhado.");return login+"@"+LOGIN_DOMAIN}
export async function login(identifier,password){const value=String(identifier??"").trim();const email=value.includes("@")?value:usernameEmail(value);const d=await request("/auth/v1/token?grant_type=password",{email,password});if(!d?.access_token||!d?.refresh_token)throw Error("Sessão inválida");store(d);return d}
async function token(){
 if(!hasSession())throw Object.assign(Error("Entre no sistema"),{status:401});
 if(session.expires_at&&session.expires_at*1000>Date.now()+60000)return session.access_token;
 if(!refreshing)refreshing=request("/auth/v1/token?grant_type=refresh_token",{refresh_token:session.refresh_token}).then(d=>{store(d);return d.access_token}).catch(e=>{if(e.status===400||e.status===401)store(null);throw e}).finally(()=>{refreshing=null});
 return refreshing
}
export async function logout(){try{if(hasSession())await request("/auth/v1/logout",{},await token())}catch{}finally{store(null)}}
export async function rpc(name,payload={}){return request("/rest/v1/rpc/"+name,payload,await token())}
export async function snapshot(){return rpc("pf_snapshot")}
export async function action(name,payload,requestId=crypto.randomUUID()){return rpc("pf_action",{p_action:name,p_payload:payload,p_request:requestId})}
export async function edge(name,payload){return request("/functions/v1/"+name,payload,await token())}
