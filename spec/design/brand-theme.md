# Design: brand themes from seed colours

Status: accepted by Jeroen on 2026-12-21 (revision 2); version 1 implemented

Revision 1 proposed a single brand accent. Jeroen asked for a holistic
approach: a brand needs a palette, not one colour. This revision replaces
it.

## 1. Goal

An app such as OpenVWR gets a full colour theme from one or two brand
colours, in light, dark and more-contrast modes, readable by
construction. OpenVWR may serve several municipalities, each with its own
brand colour. Existing apps keep their look.

## 2. Where this fits

The app-themes work (`web/DESIGN-lit.md` section 8, branch
`jv/openvwr-skin-3eced6`) defines what a theme is: a stylesheet the app
imports after `style.css`, which sets the `--rl-*` tokens and a listed set
of `--hy-*` properties on a root class such as `:root.hy-coral`. Its
example, `demo/themes/coral.css`, sets each colour by hand and checks
contrast by hand.

This design adds a generator for the colour part of such a theme. The
output is a theme stylesheet in that same contract. Type, radii and
spacing stay hand-written. A hand-written theme keeps working; the
generator is a way to write one that is correct for any brand colour.

## 3. Terms

- A **seed** is a brand colour given as `#rrggbb`.
- A **ramp** is the set of colours with one hue and chroma at every
  lightness, in OKLCH. OKLCH is a colour space where equal steps of
  lightness look equal, so lightness can be chosen per role.
- A **role** is a token with a job, such as `--rl-color-text` or
  `--rl-color-accent`.
- A **contrast target** is the WCAG 2 contrast ratio a role must reach
  against the roles it is drawn on or under.
- A **mode** is light, dark, light with more contrast or dark with more
  contrast (`palette-slots.md` section 5).

## 4. Inputs

A theme file, one per brand, such as `spec/themes/openvwr.json`:

```json
{"name": "openvwr", "primary": "#F84F39", "neutral": "#6b7280"}
```

| Member | Required | Meaning |
|---|---|---|
| `name` | yes | The root class becomes `hy-<name>`. A lowercase letter, then up to 31 lowercase letters, digits or `-`. |
| `primary` | yes | The brand colour. |
| `neutral` | no | The colour the greys lean towards. Default: the primary hue at chroma 0.01, a faint tint. The DPIA mockup uses cool slate greys with a coral accent, so OpenVWR passes a slate. |
| `secondary` | no | A second brand colour. Unused in version 1 (section 9). |

There is no colour-harmony rule that invents a secondary colour.
Complementary and triadic schemes are aesthetic rules of thumb; a
municipality with two colours names both.

## 5. Ramps

- **Primary**: the seed's hue and chroma. Chroma drops where a lightness
  falls outside sRGB.
- **Neutral**: the neutral hue, chroma at most 0.03, tapering to 0 near
  white and black, so the page stays white and the text stays near black.
- **Soft primary**: the primary hue at chroma at most 0.035 (light) or
  0.05 (dark), for selected and active backgrounds.

## 6. Roles

Surfaces take a fixed lightness on their ramp. Text, accents and focus
take the lightness nearest to the seed (or to a starting value) that
reaches the target against every surface they appear on. In light modes
the search goes darker, in dark modes lighter. It always ends, because
black and white reach every target.

| Role | Ramp | Light | Dark | Target |
|---|---|---|---|---|
| `bg`, `bg-raised` | neutral | L 1.0 | L 0.16, 0.20 | none |
| `bg-sunken`, `--hy-page-bg`, `sidebar-bg` | neutral | L 0.985, 0.97, 0.97 | L 0.12 | none |
| `bg-hover`, `bg-active`, `sidebar-hover`, `sidebar-active` | neutral | L 0.96 to 0.91 | L 0.22 to 0.28 | none |
| `border`, `border-strong` | neutral | L 0.91, 0.86 | L 0.30, 0.36 | none (as today) |
| `bg-selected` | soft primary | L 0.955 | L 0.28 | body text 4.5:1 on it (7:1) |
| `text` | neutral | from L 0.25 (0.18) | from L 0.93 (0.97) | 7:1 on every surface (10:1) |
| `text-muted`, `text-subtle` | neutral | from L 0.50 | from L 0.75 | 4.5:1 on every surface (7:1) |
| `text-inverse` | neutral | white | `bg` | none |
| `accent` | primary | the seed, if it meets the target | the seed, if it meets the target | 4.5:1 with `text-inverse` and on `bg` (7:1) |
| `accent-hover` | primary | `accent` − 0.04 L | `accent` + 0.04 L | as `accent` |
| `--hy-accent-text` | primary | from the seed | from the seed | 4.5:1 on every surface, including `bg-selected` (7:1) |
| `focus` | primary | from the seed | from the seed | 3:1 on every surface (WCAG 1.4.11) |

"Every surface" means the page, raised, sunken, sidebar, hover and active
backgrounds and `bg-selected`. Values in brackets are for more-contrast modes. Surfaces stay the same in
those modes; only text, accents and focus move.

For OpenVWR (`#F84F39` with a slate neutral) the generator gives:

| Mode | accent | accent text | text | muted text | selected |
|---|---|---|---|---|---|
| light | `#de3420` | `#c61600` | `#1d222a` | `#5d6371` | `#feebe8` |
| dark | `#f84f39` (the seed) | `#fc533c` | `#e6e8ec` | `#a8aeb9` | `#3e1f19` |
| light, more contrast | `#b21300` | `#920e01` | `#0f1218` | `#414855` | `#feebe8` |
| dark, more contrast | `#fe6e58` | `#fe9886` | `#f4f5f7` | `#adb3be` | `#3e1f19` |

The page background comes out as `#f4f5f7`, the mockup's own grey.
The hand-made `coral.css` uses `#d6402b` for the light fill, close to the
generated `#de3420`. With the default seed `#5564bf` the generator keeps
`#5564bf` as the light accent, the current default.

## 7. What a brand does not change

These keep their fixed colours, and their tests in `palette-slots.md`
section 6 stay as they are:

- Tones (`hyc-t-*`) and the status tokens (`danger*`, `success*`,
  `warning*`, `info*`, `status-*`). They carry meaning; danger stays red.
- Recognition slots (`hyc-s*`), which pass the colour-blindness checks.
- File-type colours, `starred`, `scrim` and the knob and chip tokens.
- `forced-colors: active`, where the system sets every colour.

Adjusting the status hues towards the brand ("harmonising", as Material
does) is possible later, but would need the tone tables regenerated and
retested per brand. Version 1 leaves them.

The workshop room surface (`room-surfaces` design, `screen@1`) is dark in
both modes. If that design adds room properties to the theme contract,
the generator fills them from the dark end of the neutral ramp.

## 8. Outputs

The Go package `palette` gets `ReadThemeSpec`, which reads and checks a
theme file of at most 4096 bytes, and `NewTheme(ThemeSpec) (Theme,
error)`, the reference implementation, tested over a grid of seeds. A new
command, `go/cmd/themegen`, reads a theme file and writes:

- **Web**: `hy-<name>.css`, a theme stylesheet in the section 2 contract,
  with the light values on `:root.hy-<name>`, the dark values on the
  selectors `tokens.css` uses for dark plus the class, and the
  more-contrast values under `@media (prefers-contrast: more)`. The app
  imports it like a hand-written theme.
- **SwiftUI**: a Swift file with an extension of `HalyardTheme` that
  holds the colours of every role in every mode. `.halyardTheme(_:)`
  picks the colours for the current colour scheme and contrast, sets the
  tint and the environment value `halyardAccent`, which the views draw
  their accent with instead of `Color.accentColor`. Without a theme,
  `halyardAccent` is `Color.accentColor`, so nothing changes. The app's
  own views read every role from `\.halyardTheme`.
- **Terminal**: nothing. The terminal's own theme sets the 16 ANSI colours
  the terminal client uses, and its background is only guessed.

### Tenants

Each tenant is a theme file and a class. The app build generates one
stylesheet per tenant and puts the tenant's class on the root element,
from its own knowledge of the tenant. The server sends nothing new. A new
tenant colour means a new app build, which is how OpenVWR adds a tenant
anyway.

If tenants later need to pick colours without a build, the same algorithm
can be ported to TypeScript and Swift, tested against vectors the Go
command writes, and applied with `style.setProperty` on the root element.
That is out of scope for version 1.

### Version 1 in this repository

- `go/palette/theme.go`: `ReadThemeSpec`, `NewTheme`, the roles.
- `go/cmd/themegen`: writes the stylesheet and the Swift file;
  `go generate ./palette` regenerates the OpenVWR example.
- `spec/themes/openvwr.json`: the OpenVWR theme file.
- `web/demo/themes/openvwr.css`: its stylesheet, for the demo theme
  picker of the app-themes work. Type and shape stay in the app's own
  theme.
- `swift/Tests/HalyardComponentsTests/OpenVWRTheme.gen.swift`: its Swift
  file, used by the tests. An app generates its own into its target.
- `swift/Sources/HalyardComponents/Theme.swift`: `HalyardTheme` and
  `.halyardTheme(_:)`.

## 9. Threat model

The web trust model holds (`web/DESIGN-lit.md` sections 5 and 8): the
server supplies content but may not run script, send CSS or choose a
theme.

| Threat | Mitigation |
|---|---|
| CSS or Swift injection through a theme file, such as `red; background: url(...)` as a colour, `x} body{` as a name, or a line separator. | A theme file is at most 4096 bytes and one JSON object with no unknown members. Colours must match `^#[0-9a-fA-F]{6}$`; the name must match `^[a-z][a-z0-9-]{0,31}$`. Output colours are rebuilt from numbers and role names come from a fixed list. The only input text in the output is the checked name and the checked seeds, in comments and the class; the file name is not written. In Swift the member name is in backticks, so a name such as `default` stays an identifier. `ReadThemeSpec` is tested with hostile names and colours, U+2028, U+0085, wrong types and oversize files; the outputs are tested line by line for several names and seeds. Theme files are the app's code, in its repository. |
| Unreadable contrast: a tenant picks yellow, a pale grey or near-white. | Every text, accent and focus role is searched until it meets its target in every mode, and a seed cannot prevent that. The Go tests check every role of every mode over 36 hues × 10 lightness values × 3 chroma values, plus the theme files in the repository. |
| A brand colour looks like danger. Coral is close to the danger red. | Danger keeps its own style (outline, red text) and its label, so colour is not the only cue (WCAG 1.4.1). `themegen` warns when the accent is within CIEDE2000 10 of the danger colour; it does not refuse. |
| A server or page content changes the theme, for example to imitate another tenant or hide a warning. | Nothing on the wire reaches a theme. The app chooses the class. Colour is not identity: nothing in Halyard uses colour as a trust signal. Residual risk: a tenant admin who chooses colours can choose another tenant's. That is branding, not security. |
| Cached pages show another tenant's colours. | Pages and frames carry no colours. The class is set by the app before the first page draws. |
| The theme choice is personal data. | It is not stored by the client. The light and dark choice stays as in section 5. |

## 10. Tests

- Go: the grid and the repository's theme files meet every target in
  section 6; hostile theme files fail with an error; the default seed
  reproduces today's accent; output is stable (golden files).
- Go (`cmd/themegen`): the generated files match their theme files; every
  line of the stylesheet is a theme selector, a media query or a role
  property with a `#rrggbb` value.
- Web: the app-themes test checks that the stylesheet sets only
  properties of the contract, and gallery shots in light, dark and more
  contrast run with `HALYARD_THEME=openvwr`, once that work is merged.
- Swift: the generated file compiles; each mode resolves to its colours;
  without a theme the accent is `Color.accentColor`.

## 11. Design review

Reviewed with Jeroen on 2026-12-21. He approved every proposal:

| Question | Decision |
|---|---|
| Generated themes in the app-themes contract, one theme file and class per tenant, built at app build time, no runtime port in version 1? | Yes. |
| Tones, status tokens and slots stay fixed in version 1? | Yes. |
| `neutral` as an optional seed? | Yes. |
| `secondary` reserved but unused? | Yes. |
| No brand theme in the terminal client? | Yes. |

## 12. Found on the way

`hy-atlas` sets `--rl-color-accent: #6696f5`, which is 2.90:1 against
white button text and fails WCAG 1.4.3. Generated from that seed, the
light accent is `#4572ce` (4.61:1). This is a separate fix.
