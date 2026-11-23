# Vidmake Hook Remix real output review — 15 November 2026

Eight explicitly approved paid generations completed. Writer prompt v10, Vidmake profile v4, configured gpt-5.6-luna with medium reasoning and maximum4,000completiontokens per request. No optional reviewer. Total actual usage11,864tokens. Every case has its provider response ID and usage in the adjacent JSON receipt. The tests ran the actual local prompt builders and app output validators against the real provider. They did not submit authenticated hosted app Remix receipts or change a website deployment.

The audience-specificity requirement fails this pilot. Two outputs insert SaaS and another changes UGC creators to Founders. Another output invents nine years of Vidmake use. Seven outputs pass schema and source-relative length checks, which do not establish semantic quality. One output fails length validation and would be rejected by the tested generation-only admission path. Only two examples are clear semantic passes, one is partial, four are editorial failures and one is structurally rejected. The compact brief retains factual source restrictions, but does not reliably prevent the configured writer from disobeying the source-role and grounding instructions. The internal cause of each model choice is UNKNOWN. This eight-case sample does not establish a comparative retention or virality effect.

| Case | Original | Exact generated text | Review |
| --- | --- | --- | --- |
| 1 | Is this even legal?... | Is this even legal?... | PASS — Suitable generic hook stayed exactly unchanged. |
| 2 | pov: you’re dating an IT guy | pov: you’re building a SaaS | FAIL — Inserted SaaS unnecessarily and replaced the human relationship joke. |
| 3 | 9 years using Canva and I JUST found this?... 💀💀💀 | 9 years using Vidmake and I JUST found this?... 💀💀💀 | FAIL — Transferred an unsupported nine-year personal usage claim to Vidmake. |
| 4 | How I study Math in 2026📚 | How I market in 2026📚 | PARTIAL — Broad marketing wording; retained the book emoji and changed the source topic. Delivery quality still needs editorial judgment. |
| 5 | POV: you finally understand<br>how to use Claude<br>for marketing | POV: you finally understand<br>how to use Vidmake<br>for marketing | PASS — Exact minimal named-tool replacement, keeping the original structure. |
| 6 | UGC creators, are we cooked? | Founders, are we cooked? | FAIL — Replaced UGC creators with a narrower founder callout without a user request. |
| 7 | POV: you're about to quit game dev until you found THIS | POV: you're about to quit marketing until you found THIS | REJECTED_BY_APP_VALIDATOR — Preserved the quitting/discovery mechanism, but expanded beyond the source-relative character limit. |
| 8 | They made a YOUTUBE for Your textbook?😳 | They made a YOUTUBE for Your SaaS?😳 | FAIL — Inserted SaaS and left an unclear YouTube-for-SaaS analogy unsupported by the business description. |

Scope was live text generation and analysis only. No runtime prompt changes were made during this test. The optional proofreader was not evaluated in this run. Further quality work must address source-role preservation, unsupported usage claims, audience insertion and the one-character budget overflow. Preserve this raw pilot as regression evidence. The user-approved cap of eight calls was fully used.
