import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

test("structured brain migration matches the deployed pf_action training branch",async()=>{
 const sql=await readFile(new URL("../supabase/migrations/20261231214500_structured_ai_brain.sql",import.meta.url),"utf8");
 assert.ok(sql.includes("when 'training' then perform private.require_role('admin'); if octet_length((p_payload->'value')::text)>12000 then raise exception 'Treinamento muito grande';end if; update private.pf_config set training=p_payload->'value' where id;"));
 assert.ok(sql.includes("Training action guard drift; migration aborted"));
 assert.ok(sql.includes("octet_length((p_payload->'value')::text)>48000"));
 assert.ok(sql.includes("('operationalSkills',40)"));
 assert.ok(sql.includes("('referenceResponses',80)"));
});
