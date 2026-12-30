import test from "node:test";
import assert from "node:assert/strict";
import {chat,transcribe,containsPersonalData,privacyOptionsFor,canProviderProcessPersonalData} from "../supabase/functions/_shared/integrations.js";
import {cartTurnAi} from "../supabase/functions/_shared/cart.js";
import {seed} from "../supabase/functions/_shared/core.js";

test("personal names and delivery details are classified as sensitive",()=>{
 assert.equal(containsPersonalData("Meu nome é Ivan"),true);
 assert.equal(containsPersonalData("Rua das Flores, 25"),true);
 assert.equal(containsPersonalData("Ivan",{length:0},{awaiting:"name"}),true);
 assert.equal(privacyOptionsFor({}, "Rua das Flores, 25").sensitive,true);
});

test("each conversational provider requires its own personal-data approval",()=>{
 for(const provider of ["nvidia","kilo","openrouter"])assert.equal(canProviderProcessPersonalData(provider,{}),false);
 assert.equal(canProviderProcessPersonalData("nvidia",{NVIDIA_PII_APPROVED:true}),true);
 assert.equal(canProviderProcessPersonalData("kilo",{KILO_PII_APPROVED:true}),true);
 assert.equal(canProviderProcessPersonalData("openrouter",{OPENROUTER_PII_APPROVED:true}),true);
 assert.equal(canProviderProcessPersonalData("openrouter",{NVIDIA_PII_APPROVED:true}),false);
});

test("chat blocks sensitive data before any provider request by default",async()=>{
 let calls=0;
 const fetcher=async()=>{calls++;throw Error("must not be called")};
 for(const provider of ["nvidia","kilo","openrouter"])await assert.rejects(()=>chat(provider,"test-model","secret","Meu nome é Ivan",fetcher,"",[],0.3,undefined,"low",{sensitive:true,flags:{}}),/PRIVACY_ROUTE_BLOCKED/);
 assert.equal(calls,0);
});

test("audio transcription is blocked until Groq data handling is approved",async()=>{
 let calls=0;
 await assert.rejects(()=>transcribe({raw:{}},{GROQ_API_KEY:"secret"},async()=>{calls++;throw Error("must not be called")}),/PRIVACY_ROUTE_BLOCKED/);
 assert.equal(calls,0);
});

test("compound checkout details are captured locally without sending PII to NVIDIA",async()=>{
 const state=seed();let calls=0;
 const stored={items:[{product:1,qty:1,size:"G",flavors:[1],extras:[],note:""}],customer:"",address:"",zone:"",method:"",mode:"delivery",phase:"collect",awaiting:"name",offered:true};
 const message="Meu nome é Ana, entrega na Rua das Flores, 25, Centro, vou pagar no Pix.";
 const result=await cartTurnAi(state,stored,message,{
  provider:"nvidia",model:"test-model",history:[],storeOpen:true,upsell:false
 },{NVIDIA_API_KEY:"secret",NVIDIA_MODEL:"test-model"},async()=>{calls++;throw Error("must not be called")});
 assert.equal(calls,0);
 assert.equal(result.cart.customer,"Ana");
 assert.match(result.cart.address,/Rua das Flores, 25/i);
 assert.equal(result.cart.zone,"Centro");
 assert.equal(result.cart.method,"Pix");
 assert.equal(result.cart.items.length,1);
});
test("customer name is captured locally without sending it to NVIDIA",async()=>{
 const state=seed();
 let calls=0;
 const result=await cartTurnAi(state,{items:[],phase:"collect",awaiting:"name"},"Ivan",{
  provider:"nvidia",model:"test-model",history:[],storeOpen:true,upsell:false
 },{NVIDIA_API_KEY:"secret",NVIDIA_MODEL:"test-model"},async()=>{calls++;throw Error("must not be called")});
 assert.equal(result.cart.customer,"Ivan");
 assert.equal(result.modelUsed,false);
 assert.equal(calls,0);
});
