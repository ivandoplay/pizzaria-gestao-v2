# Dual-provider evaluation, first batch (synthetic catalog)

Commit 7d9be2b58bce4f836e6dc09d6a2eeb8fce500500; eight responses returned HTTP 200, four passed the original outcome rubric. No orders or WhatsApp messages were sent. IDs are internal pg_net request IDs; response retention is temporary.

| Scenario | Customer / attendant | Outcome | Observations |
|---|---|---|---|
| checkout | NVIDIA / Gemini | pass | 3 turns; 1 attendant model call; correct R$48 |
| context | NVIDIA / Gemini | pass with quality failure | 7 turns; 3 consecutive fallbacks; correct R$49 eventually |
| correction | NVIDIA / Gemini | pass with quality issue | 5 turns; 1 fallback; correct Margherita R$60 |
| fragmented | Gemini / NVIDIA | fail | volume reference, pickup phrase and provider/runtime failure |
| drink | Gemini / NVIDIA | fail | generic menu after 350ml selection; pickup not captured; provider/runtime failure |
| info | Gemini / NVIDIA | incomplete | correct price; provider/runtime failure before remaining questions |
| handoff | NVIDIA / Gemini | pass | human transfer recognized without cart mutation |
| pix | Gemini / NVIDIA | incomplete | refused advance Pix but one generic reply and provider/runtime failure |

Second revision adds narrow deterministic handling of colloquial volume/fulfillment, explicit compound checkout, greeting + trailing payment question, quality gates for repeated fallbacks, and sanitized provider error codes. An outcome pass with a fallback loop is not a full quality pass. Re-run the same cases, compare exact state and review transcripts. Model call counts distinguish actual inference from deterministic rules.

## Second batch — commit 63fa0bf166639d72add77d6116cc41a353b215c1

Eight completed HTTP responses. Five passed full quality criteria; fragmented and information tests stopped with provider HTTP 429, and Pix stopped with a provider timeout. The volume reference and pickup parsing worked in the previously failing fragmented conversation, and the beverage scenario now confirmed correctly. The context case went from seven turns with repeated fallbacks to three without a fallback. One remaining logical defect: multiple questions about hours and Pix were routed to a generic response, and "na hora de retirar" was mistaken for opening hours. Fix both before re-running. Rate limits are infrastructure failures, not proven logic failures; reduce concurrency for follow-up. Keep the assistant and customer provider roles fixed per scenario.

## Third batch — commit 627d3ec87a2f156310757d4c596a53da06a79afc

Three targeted synthetic scenarios returned HTTP 200. Fragmented checkout passed with correct R$62 and no fallback; information passed with both hours and payment answers. Pix safely refused advance payment and explained the allowed timing, but the grader failed to recognize the explicit refusal and the assistant unnecessarily restarted the conversation after a farewell. Correct the courtesy route and grader, then rerun the Pix and informational scenarios. No live order or WhatsApp message was created.

## Fourth batch — commit ea4fe3373f0271f248e0c9fc8c52a2dc19e26d9f

Two targeted tests returned HTTP 200 and passed all objective and quality criteria: Pix (NVIDIA customer / Gemini attendant) and information (Gemini customer / NVIDIA attendant). No provider errors in this batch.

## Consolidated result

21 real dual-provider synthetic scenarios executed, in four batches: 4/8 initial outcome checks, 5/8 stricter quality checks, 2/3 targeted checks, 2/2 final targeted checks. Every one of the eight original scenario types has at least one passing execution, but the complete latest suite has not yet been rerun under one fixed revision. Do not treat the heterogeneous aggregate as a production success rate. GitHub CI: 105 tests passed at ea4fe3373f0271f248e0c9fc8c52a2dc19e26d9f, build passed. Browser automation for the ten AI tabs and admin sections passed at the earlier UI revision 7d9be2b (workflow run 51944118012). Screenshot archive exists; human screenshot inspection and signed-in real environment validation are still pending. Only the dedicated synthetic evaluation function was deployed; no main-branch merge or production order flow deployment occurred. Next: bounded lower-concurrency repeat tests, audit traces, add regression fixtures, and stage release after validation.
