# DESIGN.md - Agent Foundation

## Context (from discovery)

- Artifact type: composite. Marketing landing, auth, AI chat, admin console, and Agent Studio.
- Positioning: technical | utilitarian
- Audience: assessment reviewers and org admins | Primary action: open Studio, publish a guarded agent, or chat with a live agent
- Adjectives: quiet, precise, polished, painted, operational
- Visual word translations:
  - quiet -> light gray canvas, thin rules, no decorative color
  - precise -> compact admin type, tabular figures, 10px control radius
  - polished -> every surface sits in a rounded frame, with even padding on all edges
  - painted -> the existing landscape illustration as the only imagery
  - operational -> grouped sidebar, dense tables, black primary actions
- Aesthetic essence (3 words): ink, frame, landscape
- Single-minded proposition: a calm operations tool with rounded workspaces and one painted landscape
- References: admire the provided screens for light SaaS chrome, inset rounded sidebars, white cards, selected nav pills, and clean tables. Avoid cloning product names, payment widgets, maps, upgrade plans, or unused toolbar icons. Avoid the previous dark landscape hero and blue accent.
- Mode: light | Density: airy on landing and sign-in, dense in admin
- Constraints: Next.js App Router, CSS modules + global CSS, no new UI libraries. WCAG 2.2 AA. Existing `/hero.jpg` is the landscape.

## Aesthetic

- Direction: bespoke transposition of the polished SaaS reference screens onto Agent Foundation
- Defining trait: gray canvas, inset rounded sidebar and main panel, white cards, ink type, and one painted landscape
- Signature move: the admin workspace is a rounded white panel floating on the gray canvas, plus the floating quote card on the landscape

## Typography

- Display: Outfit | source: Google Fonts | license: OFL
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

- Strategy: near-black ink on cool paper. Accent is ink, not indigo. Semantic green and red only for success and error.
- Distribution: 60 paper / 30 ink and gray / 10 landscape and semantic
- Palette (role -> OKLCH | hex):
  - bg: oklch(0.97 0.004 250) | #f4f5f7
  - surface: oklch(0.995 0.002 250) | #fcfcfd
  - fg: oklch(0.22 0.01 250) | #1c1e22
  - muted: oklch(0.5 0.012 250) | #6b6e76
  - border: oklch(0.9 0.006 250) | #e2e3e7
  - accent: oklch(0.22 0.01 250) | #1c1e22
  - accent-fg: oklch(0.99 0 0) | #fcfcfc
  - sidebar: oklch(0.955 0.005 250) | #eef0f3
  - success: oklch(0.5 0.12 155) | #2f7a4d
  - warning: oklch(0.7 0.12 75) | #b8860b
  - error: oklch(0.55 0.18 25) | #c2412d
- Dark mode: out of scope

## Spacing, radius, shadow

- Spacing base: 4px, scale: 4, 8, 12, 16, 24, 32, 48, 64
- Radius: 10px controls, 16px cards, 20px workspace shells. Pills only for small status chips. Selector rows are underline tabs.
- Shadow approach: defined edge. 1px border, no drop shadow on the same element.

## Layout and composition

- Grid: landing uses a split hero then a 3-column feature row; admin is an inset 240px sidebar + rounded main panel
- Spacing rhythm: 8px inside groups, 24-48px between sections
- Signature layout move: landscape panel with a floating quote card, then a split sign-in
- Density: airy marketing, dense admin | Scanning: F in admin, Z on landing
- Responsive: desktop-first admin; landing and sign-in stack below 52rem

## Components and states

- Button hierarchy: primary filled ink, secondary outlined, tertiary text. Hover darkens or fills gray. Disabled 50% opacity. Focus ring 2px ink offset 2px.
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

- Set: none. Text labels only. No emoji icons.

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
  --font-display: "Outfit", sans-serif;
  --font-body: "Figtree", sans-serif;
  --font-mono: "IBM Plex Mono", monospace;
  --bg: oklch(0.97 0.004 250);
  --surface: oklch(0.995 0.002 250);
  --sidebar: oklch(0.955 0.005 250);
  --fg: oklch(0.22 0.01 250);
  --muted: oklch(0.5 0.012 250);
  --border: oklch(0.9 0.006 250);
  --accent: oklch(0.22 0.01 250);
  --accent-fg: oklch(0.99 0 0);
  --success: oklch(0.5 0.12 155);
  --error: oklch(0.55 0.18 25);
  --radius-control: 10px;
  --radius-card: 16px;
  --radius-shell: 20px;
  --dot: radial-gradient(oklch(0.22 0.01 250 / 0.12) 0.7px, transparent 0.8px) 0 0 / 4px 4px;
}
```

- Adapter: plain CSS custom properties

## Cards and surfaces

- Cards/surfaces: 1px border, 16px radius, 16-24px padding | nesting: metric cards sit inside the rounded main panel, matching the reference workspace

## Slop audit

- Date: 2026-12-22 | Result: pass
- Notes: landing, sign-in, admin, Studio and chat checked in the browser. Studio stacked too early at 1100px and now stacks at 860px. Titlebar gap added so the draft badge does not collide with the title. No indigo accent, no Geist, no cloned third-party branding.

## Changelog

- 2026-12-22: initial system from the provided reference screens, transposed onto Agent Foundation.
- 2026-12-22: browser audit passed after Studio breakpoint and titlebar spacing fixes.
- 2026-12-23: admin restyle from the later reference screens. Cards, status badges, filter pills, and the Studio release steps use existing data only. Export, Ask Claude, and unused toolbar icons were left out.
- 2026-12-23: rolled back the dither pass. UI returned to the last-eval-score version.
- 2026-12-23: polished edges from the SaaS reference screens. Admin is an inset rounded workspace. Unused chrome from those screens stayed out.
- 2026-12-23: agent selectors on Studio and Releases use the same underline tabs as conversation filters.
