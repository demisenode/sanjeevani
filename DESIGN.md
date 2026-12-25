# DESIGN.md — Sanjeevani Design System

> Multilingual hospital bedside medication safety web app for Indian wards (renamed from SyncCare).
> Approved Brand Mark: **Option A — Interlock S** (`docs/brand/sanjeevani-symbol.svg`).
> Optimized for **static ward monitors/kiosks**, **handheld staff tablets**, and **one-handed family phones**.

---

## 1. Design Direction & Principles

- **Design Read:** Trust-first clinical tool for Indian hospital wards — calm, high-contrast, glare-resistant, and legible from arm's length on static displays or held in one hand with gloves.
- **Anti-Default Discipline:**
  - Sentence case everywhere (no tracked-out ALL-CAPS eyebrows above headings).
  - Plain spacing instead of middle-dot metadata strings.
  - Boldness spent in one place per screen: bed identifiers, overdue edge cues, and the bedside audio button.
  - Flat crisp surfaces, hairline borders, zero decorative gradients, zero marketing fluff.
- **Ergonomics (Static + Handheld):**
  - Staff touch controls: `52px–56px` height, clear spacing (`12px+` gap between destructive/adjacent buttons).
  - Family phone controls: `56px–60px` height in bottom thumb zone; `156px` circular audio hero.
  - Static-display glanceability: 4px semantic left-edge status bar on ward bed cards so overdue/urgent states read from 2 meters away.
- **Mandatory Prototype Element:** Subtle pill badge `"Prototype, not for clinical use"` on every screen. Invented Indian patients only.
- **Strict Family Privacy:** `/b/[token]` shows **no diagnosis**, **no patient full name**, **no UHID**. Header displays only `"Bed 101"`.

---

## 2. Color Tokens (Verified WCAG 2.2 AA Contrast)

| Token | Hex | Role | Contrast Verified |
| --- | --- | --- | --- |
| `--color-canvas` | `#F7F9F8` | Page background (off-white cool tint) | — |
| `--color-surface` | `#FFFFFF` | Card surfaces, inputs, drawers | — |
| `--color-border` | `#DCE5E4` | 1px hairlines, dividers, card borders | — |
| `--color-ink` | `#102A2E` | Primary text, headings, values | `15.08:1` on White, `14.26:1` on Canvas |
| `--color-muted` | `#4A6467` | Labels, metadata, secondary text | `6.34:1` on White, `6.00:1` on Canvas |
| `--color-action` | `#0F6E6E` | Primary buttons, active nav, mic CTA | `6.04:1` White on Teal, `5.71:1` Teal on Canvas |
| `--color-action-soft` | `#E6F2F2` | Selected sidebar bed / active tab fill | — |

### Status Tokens (Always Color + Icon + Text Label)

| Status | Text Hex | Surface Hex | Border / Accent | Contrast |
| --- | --- | --- | --- | --- |
| **Prescribed / Needs review** | `#92400E` | `#FEF3C7` | `#F59E0B` | `6.37:1` |
| **Dispensed** | `#1E40AF` | `#DBEAFE` | `#2563EB` | `7.15:1` (`8.72:1` white on `#1E40AF` button) |
| **Given / Check passed** | `#166534` | `#DCFCE7` | `#16A34A` | `6.49:1` |
| **Overdue / Allergy / Urgent** | `#991B1B` | `#FEE2E2` | `#DC2626` | `6.80:1` (`8.31:1` white on `#991B1B` button) |

---

## 3. Typography & Spacing

- **Font stack:** `"Noto Sans", "Noto Sans Devanagari", "Noto Sans Tamil", system-ui, -apple-system, sans-serif`
- **Digits:** International digits (`0-9`) only for every dose, time, and duration.
- **Scale:** `12 / 14 / 16 / 18 / 20 / 24 / 32px` (body minimum `16px`; line-height `1.5`).
- **Spacing scale:** `4 / 8 / 16 / 24 / 32 / 48 / 64px`.
- **Locked corner radius:** Cards `12px`, controls/inputs `10px`, status/language pills `9999px`.
- **Focus rings:** Visible `2px solid #0F6E6E` with `2px` offset.

---

## 4. Brand Assets (Option A — Interlock S)

- Master symbol: `docs/brand/sanjeevani-symbol.svg`
- Horizontal lockup: `docs/brand/sanjeevani-horizontal.svg`
- Stacked lockup: `docs/brand/sanjeevani-stacked.svg`
- Reversed white: `docs/brand/sanjeevani-symbol-white.svg`
- Web & PWA icons: `docs/brand/kit/` (`favicon.svg`, `favicon.ico`, `apple-touch-icon.png` 180×180 solid `#0F6E6E`, `icon-192.png`, `icon-512.png`, `site.webmanifest`)

---

## 5. Screen Inventory

| File | Route | Device Target |
| --- | --- | --- |
| `docs/mockups/01-login.png` | `/login` | Tablet 4:3 (`1280×960`) / Kiosk |
| `docs/mockups/02-doctor.png` | `/doctor` | Tablet 4:3 (`1280×960`) |
| `docs/mockups/03-dispensary.png` | `/dispensary` | Tablet 4:3 / Static counter screen |
| `docs/mockups/04-nurse.png` | `/nurse` | Static wall screen / Tablet 4:3 |
| `docs/mockups/05-family-bedside.png` | `/b/[token]` | Handheld phone 9:16 (`432×768` @2x) |
| `docs/mockups/device-showcase-3d.html` | Showcase | Interactive 3D tablet + phone HTML preview |
