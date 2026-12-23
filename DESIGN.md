# DESIGN.md - Agent Foundation

## Context (from discovery)

- Artifact type: composite. Marketing landing, auth, AI chat, admin console, and Agent Studio.
- Positioning: technical | utilitarian
- Audience: assessment reviewers and org admins | Primary action: open Studio, publish a guarded agent, or chat with a live agent
- Adjectives: quiet, precise, printed, painted, operational
- Visual word translations:
  - quiet -> pale indigo canvas, thin rules, one accent
  - precise -> compact admin type, tabular figures, 10px control radius
  - printed -> Bayer 8×8 dither on canvas, card corners, and buttons
  - painted -> the existing landscape illustration as the only imagery
  - operational -> grouped sidebar, dense tables, indigo primary actions
- Aesthetic essence (3 words): indigo, dither, landscape
- Single-minded proposition: a calm operations tool with a printed dither touch and one painted landscape
- References: admire the provided screens for indigo admin chrome, dithered cards and buttons, serif headings, grouped sidebar, split landscape + form. Avoid cloning third-party logos or unused chrome such as Ask Claude.
- Mode: light | Density: airy on landing and sign-in, dense in admin
- Constraints: Next.js App Router, CSS modules + global CSS, no new UI libraries. WCAG 2.2 AA. Existing `/hero.jpg` is the landscape.

## Aesthetic

- Direction: bespoke transposition of the dither reference screens onto Agent Foundation
- Defining trait: Bayer dither on a pale indigo canvas, indigo serif headings, and one painted landscape panel
- Signature move: dithered card corners and button fills, plus the floating quote card on the landscape

## Typography

- Display: Fraunces | source: Google Fonts | license: OFL
- Body: Figtree | source: Google Fonts | license: OFL
- Mono: IBM Plex Mono | source: Google Fonts | license: OFL
- Scale: ratio 1.2 (admin stays tighter), base 16px

| step | size | line-height | use |
|------|------|-------------|-----|
| display | clamp(2.25rem, 5vw, 3.5rem) | 1.08 | landing headline |
| h1 | 1.5rem | 1.25 | admin page title |
| h2 | 1.125rem | 1.3 | section |
| body | 16px | 1.5 | text |
| small | 13px | 1.4 | meta, tables |

- Weights: 400 / 500 / 600 | Measure: 65ch on marketing copy | Tracking: -0.03em on display, -0.02em on h1

## Color

- Strategy: indigo ink on a pale dithered canvas. Accent is indigo. Semantic green and red only for success and error.
- Distribution: 60 pale canvas / 30 indigo and gray / 10 landscape and semantic
- Palette (role -> OKLCH | hex):
  - bg: oklch(0.975 0.012 275) | #f4f5fb
  - surface: oklch(0.995 0.004 275) | #fcfcfe
  - fg: oklch(0.28 0.06 275) | #2a2f4a
  - muted: oklch(0.52 0.04 275) | #6d7394
  - border: oklch(0.9 0.02 275) | #dddff0
  - accent: oklch(0.48 0.18 275) | #4f5fd6
  - accent-fg: oklch(0.99 0 0) | #fcfcfc
  - heading: oklch(0.38 0.14 275) | #2f3d9a
  - sidebar: oklch(0.985 0.008 275) | #f7f8fc
  - success: oklch(0.5 0.12 155) | #2f7a4d
  - warning: oklch(0.7 0.12 75) | #b8860b
  - error: oklch(0.55 0.18 25) | #c2412d
- Dark mode: out of scope

## Spacing, radius, shadow

- Spacing base: 4px, scale: 4, 8, 12, 16, 24, 32, 48, 64
- Radius: 10px controls, 14px cards. Pills for nav, filters, and status chips.
- Shadow approach: defined edge. 1px border, no drop shadow on the same element.

## Layout and composition

- Grid: landing uses a split hero then a 3-column feature row; admin is 232px sidebar + fluid main
- Spacing rhythm: 8px inside groups, 24-48px between sections
- Signature layout move: landscape panel with a floating quote card, then a split sign-in
- Density: airy marketing, dense admin | Scanning: F in admin, Z on landing
- Responsive: desktop-first admin; landing and sign-in stack below 52rem

## Components and states

- Button hierarchy: primary filled indigo with a dither overlay, secondary outlined, tertiary text. Hover darkens. Disabled 50% opacity. Focus ring 2px indigo offset 2px.
- Inputs: visible labels, 8px radius, 1px border, error text in `--error`
- Tables: left-align text, tabular-nums on figures, 1px row rules, 13px
- Overlays: none in this restyle
- Empty / loading / error: muted copy, thinking pulse, bordered error box
- Focus ring: 2px solid ink, 2px offset

## Motion

- Duration scale: 150ms fast, 200ms normal
- Easing: `--ease-out: cubic-bezier(0.2, 0.8, 0.2, 1)`
- What animates: color and opacity only | reduced-motion: no transitions
- Signature motion: none

## Iconography

- Set: small inline SVG marks in the admin sidebar. No icon library.

## Imagery and illustration

- Mode: one painted landscape (`/hero.jpg`) plus product UI previews
- Rules: landscape is full-bleed in its panel; quote card sits on top with paper background
- Avoid: stock people, gradient blobs, cloned third-party branding
- Text-over-image contrast: quote card is opaque paper, so type never sits on the painting

## Dark mode (if in scope)

- Out of scope. The references are light.

## Accessibility

- Contrast: AA on ink/paper and muted/paper | Focus: visible
- Keyboard: fully operable | Targets: >= 36px on primary controls
- Color independence: status also uses words | Reduced motion: yes

## Tokens (source of truth)

```css
:root {
  --font-display: "Fraunces", serif;
  --font-body: "Figtree", sans-serif;
  --font-mono: "IBM Plex Mono", monospace;
  --bg: oklch(0.975 0.012 275);
  --surface: oklch(0.995 0.004 275);
  --sidebar: oklch(0.985 0.008 275);
  --fg: oklch(0.28 0.06 275);
  --muted: oklch(0.52 0.04 275);
  --border: oklch(0.9 0.02 275);
  --accent: oklch(0.48 0.18 275);
  --accent-fg: oklch(0.99 0 0);
  --heading: oklch(0.38 0.14 275);
  --success: oklch(0.5 0.12 155);
  --error: oklch(0.55 0.18 25);
  --radius-control: 10px;
  --radius-card: 14px;
}
```

- Adapter: plain CSS custom properties

## Cards and surfaces

- Cards/surfaces: 1px border, 12px radius, 16-24px padding | nesting: avoid cards-in-cards except the landing preview window

## Slop audit

- Date: 2026-12-22 | Result: pass
- Notes: landing, sign-in, admin, Studio and chat checked in the browser. Studio stacked too early at 1100px and now stacks at 860px. Titlebar gap added so the draft badge does not collide with the title. No indigo accent, no Geist, no cloned third-party branding.

## Changelog

- 2026-12-22: initial system from the provided reference screens, transposed onto Agent Foundation.
- 2026-12-22: browser audit passed after Studio breakpoint and titlebar spacing fixes.
- 2026-12-23: admin restyle from the later reference screens. Cards, status badges, filter pills, and the Studio release steps use existing data only. Export, Ask Claude, and unused toolbar icons were left out.
- 2026-12-23: dither touch from the indigo reference screens. Bayer dither is CSS, not a new UI library. Last eval score stays on Overview. Ask Claude stays out.
