# A top bar for the web shell: design

Status: approved by Jeroen on 2026-12-21 (section 5).

## 1. Goal

A screen can show its menu in a sticky bar at the top of the window
instead of in a sidebar, as in the OpenVWR DPIA mockup
(`dpia-sessie.html`). The mockup tells a story; the bar follows the common
top navigation pattern instead: brand, menu, then the app's actions. Screens
that do not ask for the bar keep the sidebar, unchanged. One app can mix
both. For example, the DPIA list uses the sidebar and a DPIA session uses
the bar.

Terms used below:

- **Shell**: `<halyard-app>` from halyard core (`ts/lit`).
- **Menu page**: the page that lists where the user can go (core 10.6).
  The page of a screen may name its own menu page. Otherwise the shell's
  menu page applies. This repo's `nav@1` lens draws it.
- **App bar**: the new bar at the top of the window.
- **Screen header**: the existing sticky header of each screen, with its
  title, facts and page actions.

## 2. What exists today

- `.hy-app` is a flex row of 100vh. `.hy-main-area` is the scroll
  container. The sidebar is a fixed column beside it.
- The sidebar holds the shell title (or the lens's `menuHead`: the place
  switcher, decorations and the "+" menu), the menu page as a `<nav>`
  landmark, leading regions and the app's `footer` (the theme switch). It
  has a hide toggle and a resize handle.
- Overlay regions (`flyout@1`) are placed at `left: var(--hy-sidebar)`.
- Below 768 px the shell uses its narrow layout: a tab bar, a menu view and
  sheets.
- The `nav@1` lens draws labelled sections with headings, nested
  `group@1` up to 3 levels as indents, badges and section action menus.
- When the menu path changes on navigation, the shell keeps the old menu
  on view until the new one loads (`heldMenu`).

## 3. Options

### A. A skin only

CSS in the `hy-openvwr` skin turns `.hy-app` into a column and lays out
`nav@1` horizontally.

- CSS cannot add the disclosure buttons that sections and nested groups
  need, so deep groups are drawn flat or not at all.
- The hide toggle, the resize handle and the flyout offset keep pointing at
  a sidebar that is no longer there.
- A skin applies to the whole document, so it cannot differ per screen.
- The CSS depends on core's internal class names.
- Rejected.

### B. A layout property on `<halyard-app>` (revision 1, withdrawn)

The app sets `layout="top"`. This is heavy-handed. It fixes one layout for
the whole app, so a screen deeper in the app cannot use the other one.
Withdrawn after review.

### C. A server-declared top region

A fourth region placement in core 10.2, holding a copy of the menu.

- It is a spec change for every client.
- It draws the menu a second time without the current-entry mark, the `g`
  keys, the palette or the phone tab bar.
- Rejected.

### D. The menu page chooses its placement (recommended)

The `nav@1` lens gets a prop `placement`, either `"side"` (the default) or
`"top"`. Each screen's menu page carries it. Since a screen can name its
own menu page (core 10.6), the placement follows the screen. The shell
draws a sidebar or an app bar for each menu page.

```json
{"path": "/dpia/42/_menu", "title": "DPIA opstellen", "lens": {"type": "halyard-components.nav@1", "props": {"placement": "top"}}, ...}
```

The placement is a hint, like every lens. A client without the bar, a
narrow window and the terminal all draw the menu as they do today.

**Core changes (`ts/lit`):**

- `LensOptions` gains `placement?: (page, props) => "side" | "top"`. Before it
  draws, the shell asks the menu page's lens where it goes. With no
  answer, or in a narrow window, the menu goes in the sidebar.
- When the answer is `"top"`, `render()` draws `appBar()` above the main
  area in place of `sidebar()`.
- `Host` gains `menuPlacement`, one of `"side"`, `"top"` or `"narrow"`, so
  the lens draws the matching form. This works the same way as `menuHead`.
- While a new menu page loads, the held menu keeps its placement, so the
  layout does not flicker. The layout switches only when the new menu page
  arrives. If focus was in the old menu, it moves to the current screen.
- The app's `footer` goes to the end of row 1 when the menu is in the bar.
- Core measures the bar height into `--hy-appbar-height`. Overlay regions
  open at `left: 0` and `top: var(--hy-appbar-height)`.
- In the bar layout, leading regions show as a column before the main area,
  under the bar, only while they hold a page.
- The hide toggle and the resize handle are not drawn in the bar layout.
  Their stored state is kept for screens that use the sidebar.
- While presenting, the bar is inert.

**This repo's changes:**

- `nav@1` manifest: the `placement` prop. Vocabulary 11.1 gets a paragraph
  on the top form.
- `menu-view.ts`: the horizontal form when `menuPlacement` is `"top"`.
- `shell.css`: the bar's styles.
- Tests and gallery shots: the default layout, Atlas, and the top bar.

**The top form of `nav@1`:**

- **One row:** the brand slot (`menuHead`: the switcher, logo and "+"
  menu), then the menu, then the app's `footer`. The menu holds the
  entries of unlabelled sections as links and each labelled section as a
  dropdown button named after the section. The button carries the
  section's badge-free label and is marked when it holds the current
  entry.
- **Dropdowns:** a section's dropdown lists its entries as in the sidebar:
  icon, label and badges. A labelled `group@1` is a sub-heading in the
  dropdown, and nested groups are indented, up to the 3 levels of 11.1.
  The section's actions are at the foot of its dropdown.
- **Overflow:** when the menu does not fit in the room the bar leaves it,
  it collapses into one menu button (a hamburger with the name "Menu").
  The button opens a dropdown with the whole menu in its side form. The
  lens measures the width the expanded menu needs and expands again when
  the room grows back to it. It measures in Lit's `updated`, before the
  browser paints, so the switch does not flicker. Below 768 px the
  shell's narrow layout takes over, as now.
- **Keyboard and focus:** the order is brand, menu, app actions, then main.
  Dropdown buttons have `aria-expanded` and `aria-controls`; they are
  disclosures, not ARIA `menu` roles, to match the existing
  `details.hy-menu` controls. Escape, a click outside, or focus leaving a
  dropdown closes it; Escape returns focus to its button. Choosing an
  entry closes it. Entry links keep `aria-current="page"`. A section
  button holding the current entry has `aria-current="true"` and a visual
  mark. The `g` keys, the palette and the arrow keys work as now.
- **Sticky height:** the bar is outside the scroll container, so it never
  scrolls. The screen header keeps sticking at the top of the main area
  with `--hy-header-height`, unchanged. The bar is one line high.

## 4. Threat model

The trust model of `ts/lit/DESIGN.md` section 5 holds. New or changed
paths:

| Threat | Mitigation |
|---|---|
| Server text in the bar becomes markup or reorders text. | Labels go through Lit text bindings, never HTML. Section and entry labels are `<bdi>` elements, in the bar and the sidebar. Tested with 200 entries whose labels hold markup, Markdown, U+2028, U+0085, a bidi override and 10,000 characters: no element comes from a label, and the output is one link per entry. Badge values and the `title` tooltip are not isolated (residual risk, as in the sidebar). |
| The server now picks the menu's placement. | It picks between two layouts that the client draws. No server string is written into a class or a style. The app's own controls (`footer`) and the dialogs stay where the client puts them in both layouts. Core maps any answer other than `top` to the sidebar. An app that does not want the bar can register its own `nav@1` lens after `registerComponents`, without `placement`. |
| The layout flips between screens to disorient the user or to hide a control. | The layout changes only when a menu page or a new version of it arrives, or when the window crosses the narrow width. The menu is always shown, in the bar or the sidebar (core 10.6). Back buttons and task dialogs are not affected. Focus that was in the old menu moves to the current screen. Tested in core. |
| A long menu pushes the app's controls (theme switch, sign-out) off screen or covers them. | The brand slot and the app's actions are `flex: none`. The menu takes what remains, with `min-width: 0`, and collapses into one Menu dropdown when its items need more than that room. Tested: with 200 entries the app's controls stay last in the bar, and a row that does not fit collapses and expands again. |
| Long labels or many entries make the bar fill the window. | The bar is one line: nothing in the row wraps. A section label ends in an ellipsis at 24 characters wide; entries in a dropdown end in one at the dropdown's width. A row that does not fit, such as one with a very long loose entry, collapses into one Menu button. A dropdown is at most the window height less the bar, and scrolls. These limits are CSS; the tests cover the collapse, not the rendered sizes. |
| A server entry mimics an app control in the bar. | Server entries stay inside the menu's `<nav>` landmark. App controls are in their own group, after a separator. The sidebar has the same residual risk today. |
| An external entry sends the user elsewhere. | Unchanged. External entries go through `externalTarget` (`paths.ts`). |
| A dropdown covers a dialog or traps focus. | Dialogs use the top layer, so a dropdown cannot cover one. Dropdowns are not modal: Escape and focus leaving close them. Tested. |
| Menu state is stored. | Open dropdowns and the collapsed state are kept in memory only. Nothing new goes into storage. |

## 5. Design review

Reviewed with Jeroen on 2026-12-21.

| Question | Decision |
|---|---|
| An app-level `layout` property? | No: too heavy-handed, and it blocks a different layout deeper in the app. The menu page chooses (option D). |
| A `placement` prop on `nav@1` or a separate lens? | A prop. Clients without a bar, such as SwiftUI and the terminal, ignore it. |
| Labelled sections: tabs with a second row, or dropdowns? | Dropdowns, the common pattern. One row. |
| Model the DPIA mockup's phases and sub-steps? | No. The mockup holds story-telling extras; the bar follows common UI patterns. |
| Overflow? | Collapse the menu into one menu button. |

## 6. Outcome

- Core (`ts/lit`, branch `jv/topbar-shell` in halyard): `LensOptions.placement`,
  `Host.menuPlacement()`, the app bar in `<halyard-app>`, `--hy-appbar-height`,
  the overlay offset, and tests.
- This repo: the `placement` prop of `nav@1` (manifest, generated Go, TypeScript
  and Swift), the top form in `menu-view.ts` with `<hyc-menubar>`, the bar's
  styles in `shell.css`, vocabulary 11.1, tests, and the gallery story
  `w-nav-topbar`.
- The collapse measures the sum of the row's items, not the row's own width,
  so the row never clips its dropdowns.
- Until core's branch is merged, `web/package.json` still pins the earlier
  core commit. The pin moves with the core merge.
