# Conversation quality review — phase 1

Base: c70e46df66f2b61f2765f1bed6588809018eae51. Only Pizza Flow. Ienvia was consulted as reference, never modified.

## Decisions

- A deterministic commercial state machine remains authoritative. The model proposes evidence-bearing operations; ambiguous changes do not mutate multiple lines.
- Mode-tagged history isolates live from simulation. Legacy untagged entries remain available for audit but are excluded from model context. Apply migration 026 before deploying the functions.
- A side question never confirms a stale quote; interrupted saved-address suggestions require explicit new address details. No advance Pix.
- New memory page documents the actual lifecycle; no fake metrics or customer data shown.
- Browser smoke captures every administrative page and nine AI tabs in light/dark at four viewports, with synthetic demo state. Screenshots are review artifacts, not automatic proof of visual quality.

## Validation gates

1. CI: Node tests, build, and regression scenarios.
2. Mobile browser: overflow, runtime errors, active navigation, screenshot artifacts; review screenshots manually before release.
3. On staging only: apply SQL migration, verify mode isolation and service role, replay fragmented messages, audio handoff, stale option and interrupted checkout; confirm no production writes in test mode.
4. Live WhatsApp: use dedicated authorized test contact, verify delivery status, retries, handoff and actual order only after explicit confirmation. Do not claim completed until evidence exists.

## References

- https://www.anthropic.com/research/building-effective-agents
- https://www.anthropic.com/research/demystifying-evals-for-ai-agents
- https://www.anthropic.com/research/effective-context-engineering-for-ai-agents
- https://developers.facebook.com/documentation/business-messaging/whatsapp/overview
- https://playwright.dev/docs/test-snapshots
- https://playwright.dev/docs/best-practices

## Dual-provider laboratory

Run synthetic scenarios with two distinct configured providers; the customer sees a private persona and goal, the attendant uses the actual cart engine with other provider credentials excluded, and deterministic grading validates items, fulfillment, totals, payment and confirmation. Each run is bounded to ten turns. The browser supports individual steps, stopping between calls and all scenarios; internal authenticated requests support a bounded whole scenario. No serviceEvent, Evolution, live catalog or order write is invoked. Synthetic outcomes do not replace human review.

Research: https://github.com/sierra-research/tau2-bench/ ; https://developers.openai.com/api/docs/guides/agent-evals ; https://www.anthropic.com/research/demystifying-evals-for-ai-agents .
