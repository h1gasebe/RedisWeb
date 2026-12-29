---
name: redisweb
description: "Build or redesign a website around interactive 3D, scroll choreography and a distinctive visual identity. Use for RedisWeb, immersive portfolio or storefront redesigns, Awwwards-style sites, and spatial product stories. Preserve business flows. Skip the full process for isolated fixes and slide decks."
license: MIT
metadata:
  version: "1.1.0"
---

# RedisWeb

Respond in the user's language. For a build request, deliver a working site in the project's actual stack. Take creative ownership and pursue one distinctive direction. User constraints override defaults. Preserve the latest supplied logo, core purpose, working flows and explicitly protected content.

## Choose scope first

- **Discussion, plan or critique only** — stay read-only. For a plan, give a concrete opening shot, scroll transformation, action, mobile treatment and critical unknowns. For critique, cite the affected state and highest-impact fix.
- **Specific edit** — use only the relevant recipe, preserve surrounding behavior and verify the change. A replacement logo calls for [palette and lighting updates](references/direction.md). Keep approved layout and geometry intact.
- **Resume** — read status, recent evidence and the current diff first. Continue from the most recent unfinished step. Protect subsequent user edits.
- **Full build or redesign** — follow the steps below. Keep the existing site's key actions reachable throughout the experience.

Use the absolute directory containing this file for `<RW>`. Run scripts from the target project's root. For implementation or recovery, use `node "<RW>/scripts/rw.mjs" doctor` and `node "<RW>/scripts/rw.mjs" status`. [Operations](references/operations.md) covers private storage, checkpoints, preference scope and agent briefs. When useful, delegate independent research, asset creation and critique in parallel. Give each editor separate file ownership. Without delegation, do those passes yourself.

## Build one experience

1. **Establish the baseline.** Inspect the stack and original routes. Use [preservation](references/preservation.md) to identify the primary task, locked claims and working integrations. Capture the old local page at desktop and phone widths if available. Turn important visible facts and actions into [repeatable checks](references/review.md). With only a public URL, distinguish observable behavior from unverified back-end logic.
2. **Choose the scene.** Follow [art direction](references/direction.md). For each full project find close fresh examples online when permitted and use `rw.mjs refs` to select from the catalog. Review actual visuals. Derive color and light from the logo. Without one, choose a contemporary palette specific to the subject. Map start, transformation and destination to camera, object, action, sound and reverse travel. Favor visual storytelling with concise copy.
3. **Prove the hardest moment first.** Build a working slice in the actual page with the main object, headline and primary action. Inspect the first frame, transition midpoint and destination on wide and narrow screens. Fix an unreadable offer, clipped subject or inaccessible control before extending the sequence.
4. **Complete the build.** Integrate meaningful interactive 3D, unusual reversible scrolling, adaptive original music and interaction cues using [scene and sound](references/experience.md). Create or source missing authorized assets. Use [Blender](references/blender.md) for modeling or export. Use [module recipes](references/effects.md) and `scripts/kit.mjs` to copy only required code with its MIT notice. Give touch, reduced motion and unavailable WebGL their own usable paths.
5. **See and correct the result.** Follow [review](references/review.md). Open the overview images and important full-size frames. Test critical flows with safe data. Identify the weakest moment, correct it and repeat the same checks. Track remaining issues explicitly. A passing build or changing pixels alone cannot establish visual quality, working 3D or successful checkout.

After each substantial milestone, save the outcome and next step via `rw.mjs checkpoint`. If a capability is unavailable, use an equivalent host tool or report the gap. Never invent browsing, evidence or test results. Keep users informed without waiting for aesthetic approvals. Separate publication, purchases and live transactions require authorization. Deliver a runnable entry point, what changed, verified behavior and concrete limits.
