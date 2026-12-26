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
