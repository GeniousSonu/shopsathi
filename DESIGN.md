# DESIGN: Temporary Visual Direction

**Status: TEMPORARY.** This file may be replaced or overridden by the product owner at any time (planned at M14). Until then, follow it exactly. Never hardcode design values in components; always use the tokens below so a redesign means editing this file's tokens only.

Direction: **industrial, minimal, premium.** Calm neutral surfaces, strong ink-dark text, one accent, sharp hierarchy. Looks like a precise tool, not a toy.

---

## 1. Principles

1. Clarity over decoration. Every element earns its place.
2. One primary action per screen.
3. Numbers are the hero: amounts and totals are large and aligned.
4. Flat surfaces, thin borders, small radii. No gradients, glass, glow, heavy shadows.
5. Color means something: accent for action, green/amber/red for state only.
6. Same component, same look, everywhere.

## 2. Color tokens

```css
:root {
  /* Neutrals */
  --color-canvas: #f3f3f0; /* app background */
  --color-surface: #ffffff; /* cards, sheets */
  --color-surface-2: #edede9; /* subtle fills, rows hover */
  --color-border: #d9d9d3;
  --color-border-strong: #b9b9b1;
  --color-ink: #14171c; /* primary text, primary buttons */
  --color-ink-2: #4a4f58; /* secondary text */
  --color-ink-3: #7a7f88; /* hints, disabled text */

  /* Accent (links, focus, selected state) */
  --color-accent: #1d4ed8;
  --color-accent-soft: #e6ecfb;

  /* State */
  --color-success: #1b7a43;
  --color-success-soft: #e3f2e9;
  --color-warning: #a15c07;
  --color-warning-soft: #fbf0dc;
  --color-danger: #b42318;
  --color-danger-soft: #fbe7e4;

  /* On-color text */
  --color-on-ink: #ffffff;
  --color-on-accent: #ffffff;
}
```

Rules: primary button = ink background, white text. Accent only for links, focus ring, selected tabs, active filters. Contrast AA minimum on all text.

## 3. Typography

- **Latin and Devanagari:** IBM Plex Sans (Regular 400, Medium 500, SemiBold 600) and IBM Plex Sans Devanagari.
- **Bengali:** Noto Sans Bengali. **Odia:** Noto Sans Oriya.
- Self-host subsets; `font-display: swap`; precache.
- Font stack token: `--font-sans: "IBM Plex Sans", "IBM Plex Sans Devanagari", "Noto Sans Bengali", "Noto Sans Oriya", system-ui, sans-serif;`
- Amounts and quantities: `font-variant-numeric: tabular-nums`.

| Token            | Size / line | Weight | Use                         |
| ---------------- | ----------- | ------ | --------------------------- |
| `--text-display` | 32 / 40     | 600    | Bill total                  |
| `--text-title`   | 22 / 28     | 600    | Screen titles               |
| `--text-heading` | 18 / 24     | 600    | Section headers             |
| `--text-body`    | 16 / 24     | 400    | Default text                |
| `--text-label`   | 14 / 20     | 500    | Field labels, buttons small |
| `--text-caption` | 12 / 16     | 400    | Hints, meta                 |

Body minimum 16px. Indic scripts get +2px line height automatically (`--lh-indic-bonus: 2px`).

## 4. Spacing, shape, elevation

- 4px base grid: `--space-1: 4px` … `2: 8`, `3: 12`, `4: 16`, `5: 24`, `6: 32`, `7: 48`.
- Radius: `--radius-sm: 4px`, `--radius-md: 8px` (default), `--radius-lg: 12px` (sheets). No pill buttons.
- Borders: 1px `--color-border`. Focus ring: 2px `--color-accent`, 2px offset.
- Elevation: none by default. Only dialogs and bottom sheets use `0 8px 24px rgba(20,23,28,0.16)`.
- Screen padding: 16px. Max content width 560px, centered on larger screens.

## 5. Layout

- Mobile portrait, 360px minimum.
- Top app bar: 56px, title left, business switcher and sync status right.
- Bottom navigation: 64px, max 4 items (Bill, Items, Customers, More). Icon above label, both always visible.
- Primary action bar pinned to bottom on flow screens, 48px+ button, safe-area aware.
- Lists: full-width rows, 56px minimum, divider lines instead of cards.

## 6. Components

**Button**

- Heights: 48px (default), 56px (primary flow action). Radius 8px.
- Primary: ink fill, white text. Secondary: white fill, 1px border, ink text. Danger: danger fill, white text. Text button: accent text, no border.
- Disabled: surface-2 fill, ink-3 text. Loading: spinner replaces nothing but the icon; label stays.

**Input**

- 48px height, 1px border, label above (never placeholder-only), error text below in danger color. Focus ring accent.
- Numeric fields use numeric keyboard and right-aligned text.

**Cart line**

- Name (medium), size/colour caption, qty stepper (48px targets), line total right-aligned tabular. MRP struck through in ink-3 when discounted.

**Total bar**

- Pinned above the primary action. Label "Total" caption + amount in `--text-display`. Discount and coin lines shown as small rows above it.

**Badge / status chip**

- Height 24px, radius 4px, soft background with matching dark text (success, warning, danger, neutral). Text always present, never color alone.

**Sync indicator**

- Small text + dot in app bar: Synced (success), Syncing (accent), Offline (warning) with pending count.

**Dialog and bottom sheet**

- White surface, radius-lg top corners, one primary and one secondary action. Backdrop ink at 40%.

**Toast**

- Bottom, above nav, ink background, white text, 3 seconds, one line. Errors stay until dismissed.

**Empty state**

- One short sentence and one action. No illustrations.

**Scanner screen**

- Full-bleed camera, thin white viewfinder corners, torch and manual-entry buttons at the bottom. No animations beyond a brief success flash.

## 7. Iconography

- Lucide icons (ISC license), 24px, 1.75px stroke, ink or ink-2. Always paired with a text label for important actions.
- No emoji as icons. No filled multi-color icons.

## 8. Motion

- 120-160ms ease-out for opening sheets and state changes. Nothing else animates. Respect `prefers-reduced-motion`.

## 9. Content tone

- Short, direct, plain. "Bill saved." "No internet. Saved on this phone." Sentence case. No exclamation marks, no jokes, no marketing language.

## 10. Do not

- No gradients, glassmorphism, neon, glow, blur backgrounds.
- No illustrations, mascots, confetti, decorative shapes.
- No more than one accent color.
- No drop shadows on cards.
- No custom scrollbars, parallax, or decorative animation.
- No placeholder-only labels.
- No generic template look: do not use stock UI-kit defaults without applying these tokens.

## 11. Tailwind mapping

Map tokens in `tailwind.config` via CSS variables (`colors.canvas = "var(--color-canvas)"`, etc.). Components use semantic names (`bg-surface`, `text-ink-2`, `border-border`), never raw hex values.
