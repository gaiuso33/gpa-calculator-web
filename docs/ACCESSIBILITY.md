# Accessibility notes (WCAG 2.1 AA)

Last checked: 20 Dec 2026, Chromium, desktop width, keyboard only.

## Keyboard run-through

| Step | Keys | Expected |
|---|---|---|
| Skip the header | Focus the page, `Tab` to the first stop | "Skip to main content" slides in; `Enter` moves focus to the main area |
| Add and fill a course | `Ctrl+N`, then `Tab` through title, code, units, grade, (bonus) | Each field has a visible focus ring; the grade select opens with `Space` / arrows |
| Undo / redo | `Ctrl+Z`, `Ctrl+Shift+Z` (or `Ctrl+Y`) | Rows restore; buttons mirror the shortcut state |
| Save a semester | `Ctrl+S` or `Tab` to **Save Semester** and `Enter` | Dialog opens with focus in the name field |
| Inside any dialog | `Tab` / `Shift+Tab` | Focus wraps within the dialog and never reaches the page behind it |
| Close a dialog | `Escape` (or **Cancel**) | Dialog closes and focus returns to the control that opened it |
| Fix a mistake | Leave Units empty and try to save | The field gets `aria-invalid="true"`, is linked to its message with `aria-describedby`, and the message is announced (`role="alert"`) |
| History | `Tab` to search / sort / filter, then each card's View / Edit / Rename / Delete | All reachable and labelled |

## What is implemented

- **Dialogs**: every `.modal-overlay` (save, view, share card, rename, restore, scale) traps `Tab`, closes on `Escape` and restores focus to the opener. Implemented once in `A11y` in `js/app.js`, so new dialogs get it for free.
- **Errors**: field messages are `role="alert"`; invalid fields carry `aria-invalid` and `aria-describedby`. Toasts are a polite live region.
- **Focus**: a 2px `:focus-visible` ring (blue, 3:1 or better in both themes) on all controls; skip link to `#main`.
- **Motion**: `prefers-reduced-motion: reduce` shortens every animation and transition.
- **Contrast**: text and status colours meet 4.5:1 on every surface in both themes (`--text-faint`, the light-theme green, amber, red and badge colours were darkened or lightened to get there). Re-check with the ratio script in the PR description of #11 after changing a colour token.

## Known gaps

- Charts and the share image have no text alternative beyond the figures shown beside them.
- Screen-reader testing so far is by markup inspection, not NVDA/VoiceOver sessions. Worth doing before a public launch.
