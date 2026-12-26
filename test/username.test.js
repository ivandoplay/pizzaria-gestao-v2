import test from "node:test";
import assert from "node:assert/strict";
import {usernameEmail} from "../cloud.js";
import {seed,change} from "../core.js";
import {readFileSync} from "node:fs";
test("usuário normalizado, domínio reservado e validação consistente",()=>{
 assert.equal(usernameEmail(" Joao.Silva "),"joao.silva@login.pizzaflow.example.com");
 for(const x of ["ab","a b","abc@real.com","a..b","abc.","a".repeat(33)])assert.throws(()=>usernameEmail(x));
 const source=readFileSync(new URL("../supabase/functions/_shared/common.js",import.meta.url),"utf8");
 const backend=new Function("Deno",source.replace(/^export /gm,"")+"\nreturn usernameEmail;")({env:{get:()=>""}});
 assert.equal(backend(" Joao.Silva "),usernameEmail(" Joao.Silva "));
 for(const x of ["ab","a..b","abc."])assert.throws(()=>backend(x));
});
test("cadastro demonstrativo sem senha persistida, usuário único, permissão administrativa",()=>{
 let s=seed();const a=s.users[0],w=s.users[2],p={name:"Teste",username:"Joao.Silva",password:"EXEMPLO_NAO_REAL",role:"waiter"};
 s=change(s,a,"user",p);const u=s.users.at(-1);assert.equal(u.login,"joao.silva");assert.ok(!Object.hasOwn(u,"password"));
 assert.throws(()=>change(s,a,"user",{...p,username:"JOAO.SILVA"}));assert.throws(()=>change(s,w,"user",{...p,username:"outro"}));const next=change(s,a,"user",{...p,username:"outro",role:"admin"});assert.equal(next.users.at(-1).role,"admin");assert.throws(()=>change(s,w,"user",{...p,username:"outro",role:"admin"}));
});
