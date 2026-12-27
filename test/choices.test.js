import test from "node:test";
import assert from "node:assert/strict";
import {makeChoices,resolveChoice,fallbackChoices} from "../supabase/functions/_shared/choices.js";
import {interactiveReply} from "../supabase/functions/_shared/integrations.js";
const token="12345678-1234-1234-1234-123456789abc";
test("text menu choices and legacy interactive replies remain compatible",()=>{
 const cart={items:[],phase:"collect"};
 cart.choice=makeChoices("Boa noite!\n\nComo posso te ajudar?",cart,token);
 assert.equal(cart.choice.kind,"menu");
 assert.match(fallbackChoices(cart.choice),/Cardápio/);
 const id="pf:choice:"+token+":soda";
 assert.equal(interactiveReply({buttonsResponseMessage:{selectedButtonId:id}}),id);
 assert.equal(resolveChoice(id,cart).text,"Quais refrigerantes vocês têm?");
 assert.equal(resolveChoice(id,{...cart,choice:null}).valid,false);
 const review={items:[{}],phase:"review",choice:{token,kind:"review"}};
 assert.equal(resolveChoice("pf:choice:"+token+":confirm",review).text,"Pode confirmar");
 assert.equal(resolveChoice("pf:choice:"+token+":confirm",{...review,phase:"confirmed"}).valid,false);
});
