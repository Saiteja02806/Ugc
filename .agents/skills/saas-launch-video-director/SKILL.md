---
name: saas-launch-video-director
description: Master motion-design and Remotion engineering skill for flagship SaaS product launch videos (modeled on Gregoirechp, mathiaschpl, shapelayer, and gohrabbas). Use whenever designing, auditing, or building a product launch video, promo, or explainer in Remotion. Enforces tactile backgrounds, inline UI-pill typography, macro-to-micro camera choreography, physical/skeuomorphic glass surfaces, and focused single-subject storytelling.
---

# SaaS Launch Video Director Skill

Use this skill whenever creating, redesigning, or auditing a SaaS product launch video in Remotion. This skill distills the exact frame-by-frame craft from four flagship launch videos (`Gregoirechp`, `mathiaschpl`, `shapelayer`, `gohrabbas`).

Read `references/launch-video-frame-analysis.md` for the full timestamp-by-timestamp deconstruction of all four reference videos.

---

## 1. Why Amateur AI/Remotion Videos Fail vs. Flagship Launch Videos

| Dimension | Amateur / Template Video (What to Avoid) | Flagship Launch Video (`Gregoirechp` / `mathiaschpl` / `shapelayer` / `gohrabbas`) |
| :--- | :--- | :--- |
| **Canvas & Background** | Flat `#121212` CSS dark mode with generic radial CSS gradients and static dots. Looks like a dark dashboard page. | **Tactile, living worlds**: open sky + rolling meadow (`Gregoirechp`), dithered LED pixel-matrix hills (`mathiaschpl`), warm sun-drenched wooden desk with moving window-blind shadows (`shapelayer`), or CRT scanline / ASCII matrix (`gohrabbas`). |
| **Visual Density** | 4–6 competing elements on screen at once (persistent top bar + AI subtitle pill + 2 cards + 4 side callouts + bottom dock). Eye doesn't know where to look. | **One focal point per frame.** Never keep a persistent header bar across the whole video. Every scene has **1 headline + 1 hero UI component** (or 1 macro cursor action). |
| **Typography** | Plain monochrome sans-serif text sitting inside rectangular dark pills with emojis (`🔥`, `🎬`, `📱`). Never use raw system emojis! | **Inline UI-Pill Typography**: sentences embed miniature live UI components directly *inside* the text line (e.g., `Your competitor just hit [Stripe $100,412 📈] in MRR.` or `Their stack: [Stripe][Next.js][Vercel] tool by tool.`) and pair **Editorial Italic Serif** (`Instrument Serif` / `Playfair`) for numbers with **Tight Geometric Sans** (`Inter` / `Geist` `-0.04em`) for claims. |
| **Product UI Presentation** | Fake dark dashboard boxes with generic progress bars or small cropped video PiPs. | **Macro-to-Micro Real Product UI**: starts with extreme macro zoom (`3.2×` scale on a single button click or prompt input in 3D perspective), then pulls back to a clean **Light-Mode / Frosted-Glass Hero Card** (`#FFFFFF` card on blurred nature/warm backdrop) where a cursor hovers one specific row and pops out **one contextual callout card** to the right. |
| **Motion & Camera** | Everything stays on a flat 2D `1920×1080` plane; elements just fade in/out or slide horizontally. | **Continuous Z-Axis & Depth-of-Field Choreography**: background blurs dynamically (`blur(0px)` -> `blur(28px)`) when a UI card enters foreground; camera tilts into 3D perspective (`rotateX(28deg) rotateZ(-12deg) scale(2.4)`) while typing a prompt, then racks focus back to 2D. |
| **Numbers & Metrics** | Static text or simple `Math.round()` counter. | **Odometer / Slot-Machine Vertical Wheel** with per-digit motion blur (`$99,---` -> `$100,412` or `$37K` -> `$299K` -> `$300K MRR` in giant italic serif with a rising bezier sparkline behind the digits). |

---

## 2. The 6 Non-Negotiable Craft Pillars

### Pillar 1: Tactile World Backgrounds (Never Flat `#121212`)
A great launch video places clean UI inside a **visceral physical or textured environment**:
1. **Atmospheric Horizon + Rack Focus (`Gregoirechp` style)**:
   - Use a serene, high-contrast sky/hillside or architectural backdrop with micro-telemetry in the bottom corners (`MRR • LIVE`, `+12.4% THIS MONTH` in `11px` tracked monospace).
   - **Rack-Focus Rule**: When narrative text is on screen, background is sharp (`blur(0px)`). The exact frame a product UI card springs into the foreground, rack-focus the background to `blur(24px)` over 12 frames so the crisp white/glass UI pops with zero visual noise.
2. **Dithered / LED Pixel-Matrix Shader (`mathiaschpl` style)**:
   - Overlay a `6px × 6px` square-cell grid mask (`backgroundImage: radial-gradient(...)` or SVG pattern) over a vibrant landscape or gradient so the background looks like a physical LED wall or Teenage Engineering display.
3. **Physical Device + Moving Sunlight (`shapelayer` style)**:
   - Frame the product inside a photorealistic MacBook screen on a warm wooden desk. Animate warm diagonal **Venetian-blind sunlight shadows** sweeping slowly across the desk and bezel to show time passing (`Monday 7:18 AM` -> `5:45 PM` -> `7:50 PM`) while a 3D frosted-glass pill (`Ren works 24/7`) floats in front of the bottom bezel.
4. **CRT Scanline + ASCII Halftone (`gohrabbas` style)**:
   - For high-tempo kinetic intros, use fine horizontal scanlines (`repeating-linear-gradient(0deg, rgba(0,0,0,0.06) 0 1px, transparent 1px 3px)`), character-by-character ASCII halftone fills (`@`, `#`, `+`, `.`), and motion-tracked bounding boxes (`x: 492 y: 601`) connected by dashed bezier arcs.

### Pillar 2: Inline UI-Pill Typography & Serif/Sans Contrast
Never write plain sentences when a word can be a **tactile inline pill**:
- **Pattern**: Break headline sentences so key nouns or metrics sit inside a rounded inline capsule (`borderRadius: 999`, `padding: "6px 18px"`, `boxShadow: "0 8px 24px rgba(0,0,0,0.12)"`, `border: "1.5px solid rgba(255,255,255,0.65)"`, `backdropFilter: "blur(16px)"`) aligned to `verticalAlign: "middle"`:
  - `Your competitor just hit` **`[ 🟣 $100,412 📈 ]`** `in MRR.`
  - `And you're still wondering how` **`[ miniature scrolling website preview ]`** `does it?`
  - `Their stack:` **`[ S ][ N ][ ▲ ]`** `tool by tool.`
  - `All their` **`[ 𝕏 ][ in ][ Reddit ] organic traffic`**
- **Font Pairing**:
  - **Claims & UI**: `Inter` / `Geist` / `Plus Jakarta Sans`, weights `600–800`, tight tracking (`-0.035em` to `-0.045em`).
  - **Hero Numbers & Emotional Contrasts**: `Instrument Serif` or `Playfair Display` *Italic* (`$300K MRR`) at `130px–180px` with an animated SVG bezier curve drawing behind the numerals.
- **No Raw Emojis**: Never render OS emojis (`🔥`, `🎬`, `📱`, `⏳`). Always use crisp custom SVG brand marks, vector icons, or colored status dots (`●`).

### Pillar 3: Macro-to-Micro Camera & 3D Perspective Prompts
Never show a small prompt bar sitting statically at the top of a `1920×1080` canvas:
1. **3D Angled Macro Typing (`shapelayer` / `mathiaschpl` style)**:
   - Start with the prompt bar filling `85%` of the frame at a dramatic 3D camera angle (`perspective(1100px) rotateX(24deg) rotateY(-14deg) rotateZ(-8deg) scale(1.85)`), with soft colored ambient bloom bleeding behind the input edge.
   - As characters type in (`Launch day is here...`), slowly pan the camera along the text cursor (`translate3d`), then snap-zoom out to `rotateX(0) rotateY(0) scale(1)` when submitted.
2. **Extreme Macro Action Cut (`Gregoirechp` style)**:
   - When the user clicks a key button (e.g., browser extension icon, `Generate`, or `Publish`), cut to a **`3.5×` macro close-up** of just that corner of the UI. Show the cursor clicking with tactile compression (`scale(0.92)` -> `scale(1.04)`), then zoom out smoothly (`scale(3.5)` -> `scale(1)`) as the result panel unfolds.

### Pillar 4: Focused Single-Card Feature Choreography
During product demonstration scenes, obey the **3-Element Maximum Rule**:
1. **Top Center (`y: 88px`)**: One single-line conversational headline with an inline badge (`[NEW] Their traffic and time on site` or `Recreate any viral hook [in 1 click]`).
2. **Center Stage (`w: 520–680px`)**: One clean, high-contrast **Product Card** (`#FFFFFF` or translucent frosted glass `#F8FAFC` with `1px solid rgba(0,0,0,0.08)` and `0 30px 80px rgba(0,0,0,0.18)` shadow).
3. **Right Pop-Out Callout (`x: cardRight + 24px`)**: As the cursor hovers or clicks a specific item inside the center card (with a soft coral/blue radial click ring), **one single callout pill** springs out to the right (`● 40.6M visits • 9m 3s` or `● Exact head & glasses motion locked`).
- **Card-to-Card Transition**: When moving to the next feature, the old card scales down (`0.88`) and blurs (`12px`) into the background while the new card springs up from `translateY(40px)` into sharp focus.

### Pillar 5: Narrative Arc & Pacing Blueprint (30s–45s)
Every flagship launch video follows a **5-Act Emotional & Visual Arc**:

| Act | Timing | Purpose | Visual Signature |
| :--- | :--- | :--- | :--- |
| **Act I: Visceral Hook & Pain** | `0.0s – 6.5s` | Make the viewer feel the gap between winners and their manual workflow. | Odometer counter (`$300K MRR` / `3.4M views`) -> inline-pill question -> cascade of 12 messy browser tabs or failed manual attempts. |
| **Act II: The Pivot & Reveal** | `6.5s – 11.5s` | Collapse the complexity into one magical product primitive. | Everything sucks into a single slot-machine / 3D icon (`What if it all fit in [One Studio]?`) -> tactile 3D logo/mascot reveal with dither or glass refraction. |
| **Act III: Macro Trigger -> Core Workflows** | `11.5s – 27.0s` | Prove the product works through 3 crisp, single-focus workflow beats. | Macro 3D prompt/click -> **Beat 1** (Viral Hook Recreation) -> **Beat 2** (Synced Talking Head Creator) -> **Beat 3** (1-Click Auto-Schedule / Distribution). Each beat = 1 top headline + 1 center hero showcase + 1 cursor-triggered side callout. |
| **Act IV: Synthesis / "All In One Click"** | `27.0s – 32.0s` | Show the complete system working together effortlessly. | Radial node graph (`mathiaschpl` style: `[Product]` in center connected by curved bezier lines to 4–6 live output nodes) or time-lapse autopilot pill (`Works 24/7`). |
| **Act V: Calm, Iconic Finale** | `32.0s – 36.0s+` | Leave a lasting brand impression and clear CTA. | Return to the calm hero landscape/world; 3-line stacked value summary (`Catches the trends / Clones the winners / Publishes it all`) -> Brand Logo + tactile CTA pill (`Try Vidmake free`) clicked by cursor. |

### Pillar 6: Pre-Render Visual Audit Checklist
Before declaring any launch video render complete, render 1080p stills at every act and verify:
- [ ] **Zero persistent HUD clutter**: Is the top prompt bar removed during scenes where it isn't actively being typed or clicked?
- [ ] **Zero raw emojis**: Are all `🔥`, `🎬`, `📱`, `⏳` replaced with custom SVGs or clean status dots?
- [ ] **One focal point per frame**: Can a viewer understand the frame in `0.4 seconds` without reading 4 separate boxes?
- [ ] **Rack-focus depth**: Does the background blur (`16px–28px`) whenever a detailed UI card or video comparison is in the foreground?
- [ ] **Typography hierarchy**: Are inline UI pills, tight geometric sans (`-0.04em`), and editorial serif numerals used instead of uniform plain text?
