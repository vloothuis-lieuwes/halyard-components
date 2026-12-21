# A top bar for the web shell: design

Status: proposal, awaiting design review with Jeroen.

## 1. Goal

An app can draw its menu in a sticky bar at the top of the window instead
of in a sidebar, as in the OpenVWR DPIA mockup (`dpia-sessie.html`). That
bar holds the brand, a row of phases and the app's actions. A second row
holds the sub-steps of the current phase. Apps that do not opt in keep the
sidebar, with no change in look or behaviour.

Terms used below:

- **Shell**: `<halyard-app>` from halyard core (`ts/lit`).
- **Menu page**: the page that lists where the user can go (core 10.6).
  This repo's `nav@1` lens draws it.
- **App bar**: the new bar at the top of the window.
- **Screen header**: the existing sticky header of each screen, with its
  title, facts and page actions.

## 2. What exists today

- `.hy-app` is a flex row of 100vh. `.hy-main-area` is the scroll
  container. The sidebar is a fixed column beside it, so the sidebar never
  scrolls with the page.
- The sidebar holds the shell title (or the lens's `menuHead`: the place
  switcher, decorations and the "+" menu), the menu page as a `<nav>`
  landmark, leading regions and the app's `footer` (the theme switch). It
  has a hide toggle and a resize handle.
- Overlay regions (`flyout@1`) are placed at `left: var(--hy-sidebar)`.
- Below 768 px the shell uses its narrow layout: a tab bar, a menu view and
  sheets. The sidebar is not drawn.
- The `nav@1` lens draws labelled sections with headings, nested
  `group@1` up to 3 levels as indents, badges and section action menus.
  An unlabelled last section is the sidebar footer.
- Core 10.6 lets the page of a screen carry its own `menu`. A DPIA session
  screen can therefore have its own menu page.

## 3. Options

### A. A skin only

CSS in the `hy-openvwr` skin turns `.hy-app` into a column and lays out the
sidebar and `nav@1` horizontally.

- **Deep groups:** cannot be done. A horizontal menu needs disclosure
  buttons for sections and groups. CSS cannot add buttons, so nested
  entries would be drawn flat or not at all.
- **Overflow:** horizontal scroll works. There is nowhere to fold sections.
- **Keyboard and focus:** the DOM order is already brand, menu, main, so
  tab order works. Without disclosures every entry is a tab stop, which is
  slow with many entries.
- **Footer and theme switch:** they can be floated to the end of the bar.
- **Sticky height:** the bar is outside the scroll container, so it stays
  on view by itself.
- **Leftovers:** the hide toggle, the resize handle and `--hy-sidebar` keep
  working on a bar they no longer fit. Flyouts open at the sidebar's old
  left offset. The CSS depends on core's internal class names and breaks
  silently when core changes them.
- **Core vs this repo:** no core change. This repo adds a skin only.

### B. An app-chosen layout on `<halyard-app>` (recommended)

The app sets `layout="top"`. Core draws an app bar in place of the sidebar
and tells the menu lens it is drawn in a bar. The `nav@1` lens draws a
horizontal form.

- **Deep groups:** row 1 holds the labelled sections as tab buttons. Row 2
  holds the entries of the selected section. A labelled `group@1` in row 2
  becomes a disclosure button with a dropdown list. A third level is drawn
  indented inside that dropdown. Entries of unlabelled sections sit
  directly in row 1. A menu with no labelled sections has no row 2.
- **Overflow:** each row scrolls sideways with a thin visible scrollbar.
  After navigation the current entry is scrolled into view. Between 768
  and 1250 px the bar wraps: brand and actions stay on line 1, and the
  sections move to a line of their own, as in the mockup. Below 768 px the
  existing narrow layout takes over unchanged. A "More" menu that measures
  widths is left out of the first build: it needs layout measurement and
  extra draws, and scrolling is enough for the mockup.
- **Keyboard and focus:** the order is brand, row 1, the app's actions,
  row 2, then main. Section tabs and group disclosures are buttons with
  `aria-expanded`, not ARIA `menu` roles, to match the existing
  `details.hy-menu` controls. Escape or focus leaving a dropdown closes
  it, and Escape returns focus to its button. Entry links keep
  `aria-current="page"`. The section that holds the current entry is
  marked with `aria-current="true"` and a visual mark. The `g` keys, the
  palette (Cmd-K) and arrow keys in main work as now.
- **Footer and theme switch:** the app's `footer` is drawn at the end of
  row 1. The menu page's unlabelled last section (Settings and similar) is
  drawn just before it. In the narrow layout both stay in the menu view.
- **Sticky height:** the app bar is a fixed row above `.hy-main-area`, so it
  never scrolls. The screen header keeps sticking at the top of the main
  area, with no change to `--hy-header-height`. Core measures the bar into
  `--hy-appbar-height`, so overlay regions open below it. On short windows
  (max-height 30rem) row 2 is dropped from the bar and shown on demand, so
  the bar takes one line.
- **Places and head:** `menuHead` (place switcher, logo, "+" menu) takes the
  brand slot at the start of row 1.
- **Regions:** flyouts open at `left: 0; top: var(--hy-appbar-height)`.
  Leading regions show as a column before main, under the bar, only while
  they hold a page. This vocabulary declares no leading region today.
- **Sidebar controls:** the hide toggle and the resize handle are not
  drawn. Their stored width and state are left alone for the sidebar
  layout.
- **Deck:** while presenting, the app bar is inert, as the sidebar is now.
- **Core changes:** a `layout` property (`"side"` by default, or `"top"`),
  `appBar()` in place of `sidebar()` when not narrow, a
  `host.menuPlacement` of `"side"`, `"top"` or `"narrow"` for the menu
  lens, the `--hy-appbar-height` measurement, the overlay offset, and
  tests. The generic menu in core draws its entries in one row with the
  same rules, so apps without `nav@1` also work.
- **This repo's changes:** `nav@1` draws the horizontal form when
  `menuPlacement` is `"top"`. `shell.css` styles the app bar. Gallery
  shots and tests are added. The vocabulary (11.1) gets a paragraph on the
  top form.

### C. A server-declared top region

A new region type, or `area@1`, placed at the top and declared by the
server.

- `area@1` sits in a block of the main screen's layout. It is part of
  the page, not of the shell, so it scrolls and changes per page. A top
  placement would be a fourth placement in core 10.2, which is a spec
  change for every client.
- The menu would be drawn twice: once as the menu page (current entry,
  `g` keys, the palette and the phone tab bar all read it) and once as
  region content without any of that.
- The server would choose the look. Layout is a client choice in Halyard.
  The terminal and SwiftUI clients would get a region they cannot place.
- Rejected.

## 4. Recommendation

Option B. The app chooses the layout, the server only sends the menu page,
and other apps keep the sidebar.

For the DPIA mockup:

- The DPIA session screen carries its own `menu` (core 10.6). Its menu page
  has one labelled section per phase and one entry per sub-step. Row 1
  shows the phases and row 2 shows the sub-steps of the current phase. The
  current sub-step is the current entry.
- Done marks and counts per phase come from the entries' `tone@1` and
  badges.
- The other way is a `steps@1` block with phases on the page. The
  `steps-phases` session is building that. A `steps@1` block carries
  step semantics (`aria-current="step"`, done ticks) that a menu does not
  have, but it lives in the page, under the screen header, not in the app
  bar. Question 4 below asks which one OpenVWR uses.
- Export and sync are the screen's page actions and stay in the screen
  header. The app bar holds only shell content and the app's own
  `footer`.

## 5. Threat model

The trust model of `ts/lit/DESIGN.md` section 5 holds. The server supplies
the menu page. The app alone chooses the layout. New or changed paths:

| Threat | Mitigation |
|---|---|
| Server text in the bar becomes markup or reorders text. | Section, group, entry and badge labels go through Lit text bindings inside `<bdi>`, as in the sidebar. No new sinks. |
| A server chooses or changes the app's layout. | `layout` is an app property. No page, shell or region field sets it. This is the main reason for rejecting option C. |
| A long menu pushes the app's own controls (theme switch, sign-out) off screen or under server content. | The brand slot and the app's actions are `flex: none` and never shrink. The menu rows take the remaining width with `min-width: 0` and scroll. Server content cannot reorder or cover the app's slots. Tested with 200 entries. |
| A server label or many rows make the bar fill the viewport and hide the page. | Labels do not wrap and end in an ellipsis at a maximum width. The bar has at most two menu rows plus the wrap line, each one line high. On short windows row 2 folds away. |
| A server entry mimics an app control in the bar (for example "Sign out" beside the theme switch). | Server entries stay inside the menu's `<nav>` landmark. App controls are in their own group, after a separator. The sidebar has the same residual risk today. |
| An external entry sends the user elsewhere. | Unchanged. External `nav@1` entries go through `externalTarget` (`paths.ts`), with `noopener noreferrer`. |
| A dropdown covers a task dialog or a confirm. | Dropdowns stay in the shell's stacking context below `--rl-z-shell-flyout`. Dialogs use the top layer. Opening a dialog closes open dropdowns, as `details.hy-menu` does now. |
| A dropdown traps focus. | Dropdowns are disclosures, not modal. Tab leaves them and closes them. Escape closes them. No focus trap. |
| The selected section is stored. | The selected section tab is kept in memory only. Nothing new goes into `localStorage`. |

## 6. Questions for the design review

1. Option B, with `layout="top"` on `<halyard-app>`?
2. Row 2 as tabs: a section button shows that section's entries in row 2
   without navigating. Or should a section button open a dropdown
   instead?
3. Overflow by horizontal scroll in the first build, with a "More" menu
   later if needed?
4. Should the DPIA phases be a per-screen menu page (this design) or a
   `steps@1` block in the page (the `steps-phases` session)?
5. Should the app's `footer` move to the end of row 1 in the top layout, or
   should apps get a separate `actions` slot?
