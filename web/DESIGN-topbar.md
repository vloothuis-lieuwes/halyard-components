# A top bar for the web shell: design

Status: proposal, revision 2, awaiting design review with Jeroen.

## 1. Goal

A screen can show its menu in a sticky bar at the top of the window
instead of in a sidebar, as in the OpenVWR DPIA mockup
(`dpia-sessie.html`). In the mockup, row 1 holds the brand, the phases and
the actions, and row 2 holds the sub-steps of the current phase. Screens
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

- `LensOptions` gains `place?: (page, props) => "side" | "top"`. Before it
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

- **Rows:** row 1 holds the brand slot (`menuHead`: the switcher, logo and
  "+" menu), then the labelled sections as tab buttons, then entries of
  unlabelled sections, then the app's `footer`. Row 2 holds the entries of
  the selected section. At first that is the section with the current
  entry. A menu without labelled sections has one row.
- **Deep groups:** a labelled `group@1` in row 2 becomes a disclosure button
  with a dropdown list. A third level is drawn indented inside it.
- **Overflow:** each row scrolls sideways with a thin visible scrollbar.
  After navigation the current entry is scrolled into view. Between 768
  and 1250 px the sections move to a line of their own under the brand, as
  in the mockup.
- **Keyboard and focus:** the order is brand, sections, the app's actions,
  row 2, then main. Tabs and disclosures are buttons with `aria-expanded`,
  not ARIA `menu` roles, to match the existing `details.hy-menu`
  controls. Escape, or focus leaving a dropdown, closes it. Escape returns
  focus to its button. Entry links keep `aria-current="page"`. The section
  with the current entry has `aria-current="true"` and a visual mark. The
  `g` keys, the palette and the arrow keys work as now.
- **Sticky height:** the bar is outside the scroll container, so it never
  scrolls. The screen header keeps sticking at the top of the main area
  with `--hy-header-height`, unchanged. On short windows (max-height 30rem)
  row 2 folds into a disclosure on the selected section's tab.

### For the DPIA mockup

- The DPIA session page names its own menu page with `placement: "top"`.
  That menu page has one labelled section per phase and one entry per
  sub-step. Done marks and counts come from `tone@1` and badges. An entry
  in an unlabelled section leads back to the DPIA list. The rest of the
  app keeps the sidebar.
- Export and sync are the screen's page actions and stay in its header.
- Another approach is a `steps@1` block with phases in the page, which the
  `steps-phases` session is building. It carries step semantics
  (`aria-current="step"`, done ticks) but sits under the screen header,
  not in the bar. The two do not conflict. Question 3 asks which one
  OpenVWR uses.

## 4. Threat model

The trust model of `ts/lit/DESIGN.md` section 5 holds. New or changed
paths:

| Threat | Mitigation |
|---|---|
| Server text in the bar becomes markup or reorders text. | Labels and badges go through Lit text bindings inside `<bdi>`, as in the sidebar. No new sinks. |
| The server now picks the menu's placement. | It picks between two layouts that the client draws. No server value reaches a class, a style or a position. The app's own controls (`footer`) and the dialogs stay where the client puts them in both layouts. An app that does not want the bar can register a `nav@1` lens without `place`. |
| The layout flips between screens to disorient the user or to hide a control. | The layout changes only when a new menu page arrives. The menu is always shown, in the bar or the sidebar (core 10.6). Back buttons and task dialogs are not affected. Focus that was in the old menu moves to the current screen, never to `body`. |
| A long menu pushes the app's controls (theme switch, sign-out) off screen or covers them. | The brand slot and the app's actions are `flex: none`. The menu rows take what remains, with `min-width: 0`, and scroll. Tested with 200 entries. |
| Long labels or many rows make the bar fill the window. | Labels do not wrap and end in an ellipsis at a maximum width. The bar has at most two menu rows plus the wrap line. On short windows row 2 folds away. |
| A server entry mimics an app control in the bar. | Server entries stay inside the menu's `<nav>` landmark. App controls are in their own group, after a separator. The sidebar has the same residual risk today. |
| An external entry sends the user elsewhere. | Unchanged. External entries go through `externalTarget` (`paths.ts`). |
| A dropdown covers a dialog or traps focus. | Dropdowns sit below `--rl-z-shell-flyout`, and dialogs use the top layer. Opening a dialog closes dropdowns. Dropdowns are not modal: Tab and Escape leave them. |
| A selected tab is stored. | It is kept in memory only. Nothing new goes into storage. |

## 5. Questions for the design review

1. Should the placement be a `placement` prop on `nav@1`, or a separate
   lens such as `bar@1` with its own shape check?
2. Row 2 as tabs: a section button shows that section's entries without
   navigating. Or should a section button open a dropdown?
3. Should the DPIA phases be a per-screen menu page in the bar (this
   design), a `steps@1` block in the page, or both?
4. Is horizontal scroll enough for overflow in the first build?
