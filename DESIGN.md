# DESIGN.md — Sanjeevani Design System

> Multilingual hospital bedside medication safety web app for Indian wards.
> Approved Brand Mark: **Option A — Interlock S** (`docs/brand/sanjeevani-symbol.svg`).
> Optimized for **instant muscle memory**, **static ward monitors**, **handheld tablets**, and **one-handed family phones**.

---

## 1. Visual Identity & Color System (Porcelain + Ward Navy + Cerulean Action)

Replaced low-contrast muted off-white/teal with a richer, high-separation daylight clinical palette. Every pairing verified via Python luminance math (WCAG 2.2 AA/AAA).

| Token | Hex | Role | Verified Contrast |
| --- | --- | --- | --- |
| `--color-canvas` | `#EEF2F6` | Cool porcelain background (makes white cards pop) | — |
| `--color-surface` | `#FFFFFF` | Card surfaces, forms, drawers | — |
| `--color-border` | `#CBD5E1` | Crisp 1px hairlines and dividers | — |
| `--color-ink` | `#0F172A` | Primary text, bed numbers, drug titles | `17.85:1` on White, `15.87:1` on Canvas |
| `--color-muted` | `#475569` | Secondary labels, vitals metadata | `7.58:1` on White, `6.74:1` on Canvas |
| `--color-brand` | `#0F3D6E` | Top bar chrome, login hero anchor | `10.98:1` White on Navy |
| `--color-action` | `#0B5CAD` | Primary action buttons, active controls | `6.67:1` White on Blue, `5.93:1` Blue on Canvas |
| `--color-action-soft` | `#E8F1FA` | Selected bed / active navigation highlight | — |
| `--color-accent-warm` | `#F59E0B` | Subtle 3px brand stripe on Navy chrome | Decorative accent only |

### Status Tokens (Color + Icon + Text Label — Never Hue Alone)

| Status | Text | Surface | Solid / Edge | Verified Contrast |
| --- | --- | --- | --- | --- |
| **Prescribed / Waiting** | `#92400E` | `#FEF3C7` | `#F59E0B` | `6.37:1` |
| **Dispensed / Ready** | `#0369A1` | `#E0F2FE` | `#0284C7` | `5.17:1` |
| **Given / Check passed** | `#065F46` | `#D1FAE5` | `#047857` | `6.78:1` (`5.48:1` White on `#047857`) |
| **Overdue / Allergy / Urgent** | `#991B1B` | `#FEE2E2` | `#B91C1C` | `6.80:1` (`6.47:1` White on `#B91C1C`) |

---

## 2. Muscle Memory & Spatial Consistency

Every screen locks controls into predictable, repeatable zones:
- **Top Navy Bar (`64px`):** Option A logo + `Sanjeevani` + role/station label (left); prototype notice + `Sign out` (right). Zero moving navigation.
- **Bed / Order Rows:** Square colored bed tile ALWAYS far left (`101`, `102`, …), Drug + Dose headline center-left, vitals/allergy below, primary action ALWAYS far right.
- **Action Buttons:** Fixed bottom-right on tablet cards; full-width sticky bottom thumb zone on `/b/[token]`.
- **Language Pills on `/b/[token]`:** Fixed order always: `हिन्दी` | `தமிழ்` | `English`.
- **Safety Gate:** Confirm-patient checkbox ALWAYS sits directly above the locked primary `"Mark given"` button.

---

## 3. Typography, Spacing & Touch Targets

- **Fonts:** `Noto Sans`, `Noto Sans Devanagari`, `Noto Sans Tamil` (loaded via `next/font/google`).
- **Digits:** International `0-9` for every dose, time (`08:00`, `20:00`), and duration.
- **Scale:** `12 / 14 / 16 / 18 / 20 / 24 / 32px` (body minimum `16px`).
- **Spacing:** `4 / 8 / 16 / 24 / 32 / 48 / 64px`.
- **Radius:** Cards `14px`, inputs/buttons `10px`, status/language pills `9999px`.
- **Touch targets:** Staff `52px–56px` min height; Family phone `52px–60px` pills/CTA, `84px` play circle inside full-width audio hero card.
