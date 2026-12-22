---
name: "Relaybox — Obsidian & Lime"
description: "Dark-first, high-precision operational design system for Relaybox webhook delivery infrastructure, pairing deep obsidian surfaces with restrained lime accents and tabular monospace telemetry."
---

## Overview

Relaybox is an operational webhook delivery console built for engineers who need immediate clarity on system health, fast investigation into delivery attempts, and confident action on failures. Inspired by modern developer IDEs and workflow runners, the interface uses deep obsidian surfaces, crisp 1px hairlines, and a restrained lime accent reserved for primary actions and active states.

The aesthetic is **Technical Minimalism**: zero decorative gradients, zero SaaS fluff, high-contrast tabular numbers, and clear visual separation between current system state and historical activity.

## Colors

The palette pairs cool obsidian-slate surfaces with an electric lime primary action color (`#A3E635`) and strictly semantic status colors that never appear decoratively.

- **Primary (`#A3E635`):** Reserved for primary actions (e.g., Replay, Create Endpoint), active navigation indicators, and live system pulses.
- **Surfaces (`#0B0E11` → `#262E39`):** Layered cool dark neutrals that step outward without pure `#000000` halation, separated by `outline-variant` (`#232A35`) 1px hairlines.
- **Semantic Statuses:** Every delivery state pairs color with an icon and explicit text label:
  - `status-succeeded` (Green): Completed 2xx webhook deliveries.
  - `status-pending` (Amber): Queued or awaiting retry backoff.
  - `status-processing` (Blue): Currently leased by a worker.
  - `status-dead` (Red): Exhausted retries; eligible for manual replay.
  - `status-disabled` (Neutral Slate): Paused endpoints.

```yaml
colors:
  primary: "#A3E635"
  on-primary: "#0B0E11"
  primary-container: "#1E2D0B"
  on-primary-container: "#D4FF93"
  secondary: "#94A3B8"
  on-secondary: "#0B0E11"
  secondary-container: "#1E242C"
  on-secondary-container: "#E2E8F0"
  background: "#0B0E11"
  on-background: "#F1F5F9"
  surface: "#0B0E11"
  surface-container-lowest: "#080A0D"
  surface-container-low: "#10141A"
  surface-container: "#141920"
  surface-container-high: "#1C222B"
  surface-container-highest: "#262E39"
  on-surface: "#F1F5F9"
  on-surface-variant: "#94A3B8"
  outline: "#64748B"
  outline-variant: "#232A35"
  error: "#EF4444"
  on-error: "#1C1C1C"
  error-container: "#2E1215"
  on-error-container: "#FCA5A5"
  status-succeeded: "#22C55E"
  on-status-succeeded: "#052E16"
  status-succeeded-container: "#0F291A"
  on-status-succeeded-container: "#86EFAC"
  status-pending: "#F59E0B"
  on-status-pending: "#271502"
  status-pending-container: "#2B1F0A"
  on-status-pending-container: "#FCD34D"
  status-processing: "#3B82F6"
  on-status-processing: "#1E1E1E"
  status-processing-container: "#10223D"
  on-status-processing-container: "#93C5FD"
  status-dead: "#EF4444"
  on-status-dead: "#1C1C1C"
  status-dead-container: "#2E1215"
  on-status-dead-container: "#FCA5A5"
  status-disabled: "#64748B"
  on-status-disabled: "#FFFFFF"
  status-disabled-container: "#1E242C"
  on-status-disabled-container: "#CBD5E1"
```

## Typography

Relaybox uses **Plus Jakarta Sans** across the board for page titles, section headings, UI labels, and body copy—matching the geometric clarity of the brand wordmark—paired with **Geist Mono** for event IDs, delivery IDs, HTTP status codes, timestamps, and JSON payloads. All numeric metrics and timestamps use `tabular-nums`.

```yaml
typography:
  headline-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 36px
    letterSpacing: -0.02em
  headline-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.01em
  title-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
  title-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 18px
  body-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
  body-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
  label-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
  label-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
  label-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0.04em
  mono-md:
    fontFamily: "Geist Mono"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
  mono-sm:
    fontFamily: "Geist Mono"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
```

## Layout & Spacing

Desktop-first operational layout with a fixed 240px left navigation sidebar, a 56px top context bar, and a fluid main workspace (`max-w-7xl`) built on a 12-column CSS Grid with 16px gutters and a strict 4px/8px base spacing rhythm.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 24px
  page-margin: 24px
```

## Elevation & Depth

Flat, hairline-bordered depth (`1px solid` `outline-variant`) paired with stepped dark surface tiers (`surface` → `surface-container-low` → `surface-container` → `surface-container-high`). No drop shadows on standard cards or tables; subtle elevation is reserved for floating popovers or modals.

## Shapes

Tight, technical corner radii that keep tables and inspector panels crisp without feeling harsh.

```yaml
rounded:
  sm: 4px
  DEFAULT: 6px
  md: 8px
  lg: 10px
  full: 9999px
```

## Motion & Micro-interaction

Snappy, mechanical state transitions (`100ms` ease-out) for hover rows, buttons, and filter toggles. No decorative looping animations; status indicators remain static unless actively processing.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 180ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
```

## Voice & Content Strategy

- **Tone:** Direct, calm, technical, and unambiguous. Never use marketing fluff or vague phrases.
- **Capitalization:** Sentence case for headings, table headers, and button labels. Uppercase only for status enums (`SUCCEEDED`, `PENDING`, `PROCESSING`, `DEAD`) and HTTP methods (`POST`).
- **Action Labels:** Explicit verb + noun (`Replay delivery`, `Create endpoint`, `Inspect attempt`).
- **Data Formatting:** Use ISO-8601 or unambiguous `YYYY-MM-DD HH:mm:ss` / relative timestamps with `tabular-nums`, and always distinguish current queue state from 24h historical volume.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
