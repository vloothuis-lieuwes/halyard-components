# Design: a brand accent per app or tenant

Status: proposed, waiting for review by Jeroen

An app such as OpenVWR wants the look of its own brand: the coral
`#F84F39` of the DPIA mockup. OpenVWR may serve several municipalities,
and each may want its own colour. Existing apps keep their look.

This design covers the accent colour only. The rest of a brand look
(fonts, spacing, radii) is a skin class such as `hy-atlas` or
`hy-openvwr`, which the app chooses at build time.

## 1. Terms

- The **accent** is the colour of main buttons, the current step, the
  focus ring, the progress bar, links in the sidebar and other marks of
  "this is where you act". Today it is `--rl-color-accent` on the web and
  `Color.accentColor` in SwiftUI.
- A **brand colour** is the colour an app or tenant asks for, as
  `#rrggbb`.
- A **mode** is one of light, dark, light with more contrast and dark
  with more contrast, as in `palette-slots.md` section 5.

## 2. What the accent must do

The web stylesheet uses the accent in three ways:

| Use | Places | Rule |
|---|---|---|
| Text or a mark on the page, such as a badge or a link | 22 | 4.5:1 against every page background (7:1 in more contrast) |
| A fill under inverse text, such as the main button or the current step | 11 | 4.5:1 against the inverse text (7:1 in more contrast) |
| A focus ring or a line | the rest | 3:1 against the page (WCAG 1.4.11) |

In light mode the page and the inverse text are both white; in dark mode
both are near black. So one colour per mode meets all three rules when it
reaches 4.5:1 (or 7:1) against the page backgrounds and the inverse text.

The brand colour alone often does not. Coral `#F84F39` is 3.40:1 on
white, so white text on a coral button and coral text on a white page
both fail. The current Atlas accent `#6696f5` is 2.90:1 on white and
fails too (section 8).

## 3. Options

### (a) App only

The embedding app sets the accent: a skin class with fixed tokens, or a
brand colour passed to `registerComponents` (web) or a modifier (SwiftUI).
The server has no say.

- Safe: the app is trusted code; the Halyard wire stays free of colours,
  as `palette-slots.md` requires.
- Multi-tenant: one build serves many municipalities only if the app
  learns the tenant's colour at run time, from its own configuration or
  its own endpoint. The app then passes the colour to the client, which
  checks it as in option (c).
- Cache: applied once before the first page draws; pages and frames do
  not carry it.

### (b) A closed set of named accents

The client ships a fixed list, such as `coral`, `teal`, `blue`. The server
names one; an unknown name is the default.

- Safe and simple to check.
- Does not meet the need: a municipality wants its exact colour, and
  every new colour needs a client release in three clients.

### (c) A colour sent by the server, checked and derived

The server sends `#rrggbb`, for example as a page or session prop. The
client checks the format and derives per-mode colours that meet section 2.

- Meets the need without releases.
- Puts a colour on the wire, which `palette-slots.md` rules out for good
  reasons: the server would decide what the user sees per page, and a
  page carrying an accent changes the look mid-session, flashes between
  pages and ends up in cached frames.
- Needs a manifest change, a decision on where the prop lives (page,
  region, session), and work in every client.

## 4. Recommendation

Option (a), with the checked derivation of option (c) as the only way a
brand colour becomes accent colours.

1. **Derivation, one algorithm in every client.** `accentColors(hex)`
   takes a brand colour and returns, per mode, `accent`, `accentHover`
   and `accentSoft` (the background of selected rows, now a fixed blue).
   - Input must match `^#[0-9a-fA-F]{6}$`. Anything else returns
     nothing, and the default accent stays.
   - Per mode, the brand colour is kept when it meets section 2.
     Otherwise its OKLCH lightness moves in steps of 0.005 (darker in
     light modes, lighter in dark modes), with chroma lowered to fit
     sRGB, until it does. Hue is kept. This always ends: black and white
     pass.
   - `accentHover` is 0.04 further in the same direction.
   - `accentSoft` has the brand hue, chroma at most 0.035, lightness 0.965
     (light) or 0.27 (dark), and moves until the body text is 4.5:1 (7:1)
     on it.
   - Output is built from numbers and written as `#rrggbb`. No input
     string reaches CSS.
   The Go package `palette` holds the reference implementation and writes
   test vectors to `spec/accent.json`; the TypeScript and Swift ports test
   against them, as the scale colours do.

   Coral `#F84F39` gives:

   | Mode | accent | ratio | hover | soft |
   |---|---|---|---|---|
   | light | `#d52915` | 4.59 | `#c61600` | `#fff0ed` |
   | dark | `#f84f39` (kept) | 5.30 | `#fe6751` | `#36201c` |
   | light, more contrast | `#a61101` | 7.06 | `#920e01` | `#fff0ed` |
   | dark, more contrast | `#fe7b66` | 7.08 | `#ff927f` | `#36201c` |

2. **Web.** `ComponentOptions.accent?: string`, and an exported
   `applyAccent(hex, host)` for apps that learn the tenant later. It sets
   the derived colours as custom properties on the host element through
   `style.setProperty`, with names from a closed list
   (`--hy-brand-<mode>-<part>`), and sets `data-hy-brand`. `style.css`
   maps them to `--rl-color-accent`, `--rl-color-accent-hover`,
   `--rl-color-focus` and `--rl-color-bg-selected` per mode, with the same
   selectors as `paletteCSS` (theme class, `prefers-color-scheme`,
   `prefers-contrast: more`) and a selector strong enough to win over a
   skin. `forced-colors: active` ignores them, as it does every colour.
   `applyAccent(undefined)` removes them. `setProperty` is not blocked by
   a strict `style-src`, so no CSP change is needed.
3. **SwiftUI.** `HalyardAccent(hex:)` returns an adaptive `Color` per
   colour scheme and contrast, and `.halyardAccent(_:)` sets it as the
   tint. Views that use `Color.accentColor` keep doing so. An app that
   sets its own tint keeps working.
4. **Terminal.** No brand accent. The terminal's own theme sets the
   colours of the 16-colour styles in `go/tuilens/style.go`. A brand
   colour as a true-colour foreground would have to meet the same rules
   against an unknown background, which `palette-slots.md` section 5
   only guesses; the gain is small.
5. **No wire change.** The Halyard manifest, frames and fixtures do not
   change. If a later need requires the server to choose, option (c) can
   be added on top of the same derivation.

## 5. Threat model

The web trust model holds (`web/DESIGN-lit.md` section 5): the server
supplies content but may not run script or send CSS.

| Threat | Mitigation |
|---|---|
| CSS injection through the brand colour, such as `red; background: url(...)` or `var(--x)`. | The input must match `^#[0-9a-fA-F]{6}$` or is ignored. Output is rebuilt from numbers. Property names come from a closed list. Values go through `style.setProperty`, never through stylesheet text or a `style` attribute string. Tested with hostile inputs. |
| Unreadable contrast: a tenant picks yellow, a light grey or the page colour. | The derivation always reaches 4.5:1 (7:1 in more contrast) against the page backgrounds and the inverse text, and 4.5:1 (7:1) for body text on the soft colour. Every mode is tested over a grid of hues and lightness values. |
| A tenant spoofs another tenant's look, or page content sets the accent. | The accent comes from the app, not from page content or the Halyard wire. Colour is not identity: nothing in Halyard uses the accent as a trust signal. The tenant's name and logo are the app's business. Residual risk: in an app that loads the colour per tenant, a tenant admin can choose any colour, including another tenant's. That is a branding question, not a security one. |
| The accent looks like danger. Coral is close to the danger red. | Danger actions keep their own style (outline, red text) and label, so colour is not the only cue (WCAG 1.4.1). The Go check warns when the accent is within CIEDE2000 10 of the danger colour; it does not refuse. |
| The brand colour leaks or is tracked. | It is not personal data and is not stored by the client. |
| Stale or mixed colours from caches. | The accent is applied once by the app before the first page draws. Pages and frames do not carry it, so cached pages cannot show another tenant's colour. |
| Script in the brand colour on SwiftUI. | `HalyardAccent` parses six hex digits into numbers. Nothing else is read. |

## 6. Questions for the review

1. App only, with the checked derivation (section 4), and no wire change?
2. When the brand colour fails contrast, shift its lightness (coral
   becomes `#d52915` on light buttons), or keep the colour and switch the
   button text to black (coral with black text is 6.17:1)? Shifting keeps
   white button text, as in the mockup, and also fixes coral text on the
   page. Keeping the colour needs a second token for accent-as-text, which
   touches 22 rules.
3. Also derive `--rl-color-bg-selected` (the soft colour), so selected
   rows match the brand instead of staying blue?
4. No brand accent in the terminal client?

## 7. Tests

- Go: the derivation over a grid of 36 hues by 10 lightness values by 3
  chroma values meets section 2 in every mode; hostile strings return
  nothing; `spec/accent.json` vectors are stable.
- TypeScript: the vectors; `applyAccent` sets only the listed properties;
  hostile inputs leave the host untouched; `paletteCSS`-style rules map
  the tokens in each mode (happy-dom).
- Swift: the vectors; light and dark resolution of the adaptive colour.

## 8. Found on the way

`hy-atlas` sets `--rl-color-accent: #6696f5`, which is 2.90:1 against
white button text. It fails WCAG 1.4.3. Passing `#6696f5` through the
derivation gives `#3f6cc7` (4.56:1). This is a separate fix.
