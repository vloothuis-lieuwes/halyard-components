# Design: colour slots in place of colour names

Status: draft, for discussion with Jeroen

Today a server names colours: `fieldColors`, `fieldTags`, `bar@1`
`color`, flow `node` `color` and `choice-colors@1` all carry a
`fieldcolor` name such as `blue`. The server then decides what the user
sees, and no client can adapt the colours to the user. This design lets
the server say only how many colours a set needs and which one each value
takes. Each client picks the actual colours, so it can follow the user's
preferences: colour blindness, more contrast, light and dark.

## 1. Terms

- A **set** is a group of values that a server colours together, such as
  the values of one status field.
- A **slot** is the position of one value in its set: 1, 2, 3 and so on.
- A **swatch** is the colour reference on the wire: a slot and the size
  of its set.
- A **palette** is the list of colours a client draws sets with. There
  are two: standard and colour vision (section 4).

## 2. Wire shape

A new struct `swatch` replaces every colour name:

| Member | Type | Meaning |
|---|---|---|
| `slot` | integer, 0 to `of` | The value's slot. 0 is the neutral slot, such as an empty value or a zero count. |
| `of` | integer, 1 to 12 | The number of slots in the set, not counting slot 0. |
| `ordered` | boolean, default false | The slots are steps of one scale, such as low to high, not separate kinds. |
| `hue` | enum, optional | A hint: one of the eight hues of section 4.1, or `gray`. |

```json
{"field": "status", "color": {"slot": 2, "of": 4}}
{"field": "status", "color": {"slot": 3, "of": 4, "hue": "red"}}
{"field": "count", "color": {"slot": 5, "of": 7, "ordered": true}}
```

Rules:

- The swatch is inline on each use. There is no page-level list of sets,
  so a frame that replaces one block still carries all it needs. The
  client computes the colour from the swatch alone: the same swatch gives
  the same colour everywhere on the page and on every page.
- The server MUST send the same `of`, `ordered` and `hue` for a value
  wherever it colours that value. A server usually derives the slot from
  the order of the values in its schema, and SHOULD add new values at the
  end, so existing values keep their slot.
- A set is either fully hinted or not hinted. A client honours hints in
  the standard palette and ignores them in the colour vision palette.
  The client cannot see the whole set, so a partly hinted set is the
  server's error: its values may share a colour.
- Decoding is lenient, per member, and never fails the block or frame:
  - a `slot` or `of` that is not a whole number in range, or a slot above
    `of`, reads as slot 0;
  - `of` above 9 in an ordered set reads as slot 0;
  - an `ordered` that is not a boolean reads as false;
  - an unknown `hue` drops only the hint.
- Slot 0 draws as the neutral grey, so an invalid swatch looks like a
  neutral value. That is deliberate, as unknown names read as grey today.
- A missing swatch means no colour, as a missing name does today.
- Colour stays presentation only. The value text is always drawn, so a
  client may draw no colour at all.

`tone` (vocabulary 2) and the `surface@1` and `shade@1` tones are not
palette colours. They carry meaning (attention, done) and stay on the
wire as they are. Section 4.4 covers how clients draw them.

## 3. Migration

Halyard is pre-v1, so the old names go in one change. The `fieldcolor`
enum and the colour names leave the manifest.

| Prop | Today | New |
|---|---|---|
| `fieldColors` (`card@1`, `row@1`, `header@1`, `bar@1`) | `{field, color: name}` | `{field, color: swatch}` |
| `fieldTags` | `{field, label, color: name}` | `{field, label, color: swatch}` |
| `bar@1` `color` | name | swatch |
| flow `node` `color` | name | swatch |
| `choice-colors@1` `colors` | `{value, color: name}` | `{value, color: swatch}` |
| Matrix shade (vocabulary 11.3, gallery `w-dashboard-matrix`) | `gray`, then a deeper name per count | an ordered set: slot 0 for an empty cell, slots 1 to n for count bands |

Fixtures that name a colour get a swatch. A fixture that uses `amber`,
`indigo` or `violet` gets the slot those names had in its set; the hints
map `amber` to `orange`, `indigo` to `blue` and `violet` to `purple`.

The Go package `vocab` gets `Swatch{Slot, Of int; Ordered bool; Hue
string}` and a helper `SlotOf(values []string, v string) Swatch`, which
gives a value its position in a list. `ChoiceColors`, `FieldColors` and
the fixtures move to it. The web token `hyc-<name>`, the Swift
`namedColor` and the TUI `palette` map are replaced by one function per
client: swatch and preferences in, colour pair out (section 4).

Rela (`internal/halyardui/pages/common.go`, `Values.Color`) returns a
swatch: the slot is the value's position in the schema's enum, `of` is
the number of enum values, and `hue` is the hue of the operator's style
class when there is one. Whether rela then colours every enum value, or
only the styled ones as today, is a rela choice.

## 4. How clients choose colours

### 4.1 One palette module per client

Each client has, in one place:

1. a **base list**: eight hues (`red`, `orange`, `yellow`, `green`,
   `teal`, `blue`, `purple`, `pink`) plus the neutral grey in the
   standard palette, and the colour vision hues in the other, each as a
   background and text pair per mode;
2. a **pick order** per palette: the base colours in slot order;
3. a **ramp** for ordered sets: one hue in up to 9 steps, from low to
   high emphasis, each step with its own text colour.

The hint enum and the standard base list are the same eight hues.

A swatch maps to a colour pair as follows:

1. Slot 0 is the neutral grey.
2. An ordered set takes step `slot` of the ramp spread over `of` steps.
3. In the standard palette, a hinted swatch takes the base colour of its
   hue.
4. Otherwise the slot takes `pick[palette][slot]`. Past the end of the
   pick order, slots cycle.

The pick order is **prefix-stable**: slot 3 has the same colour in a set
of 4 and a set of 10. So a set that grows keeps its colours, and users
keep what they learned. `of` still matters: it spreads an ordered ramp,
and it tells the client when a set is larger than the palette keeps
apart (section 6). The first slots are chosen to be far apart, and the
first three avoid red-green pairs, so a small unhinted set works for
most colour blind users without any setting.

### 4.2 Palettes and modes

- **Standard.** The eight hues above, in a pick order that starts
  blue, orange, purple.
- **Colour vision.** Hues that stay apart under protanopia and
  deuteranopia, in the manner of the Okabe-Ito palette. Hints are
  ignored. Tritanopia keeps fewer apart (section 5).

Modes change the base list, not the pick order: light, dark, and more
contrast for each. In dark mode the ramp still runs from low to high
emphasis, so a high count stands out rather than fades.

### 4.3 Signals per client

| | Colour vision palette | More contrast | Light and dark | No colour |
|---|---|---|---|---|
| Web | Host option `colorVision: "standard" \| "safe"`, set by the app from its own settings. No browser signal exists. | `prefers-contrast: more` | `prefers-color-scheme` and the host's theme | `forced-colors: active`: tags draw with system colours and a border, all alike. |
| SwiftUI | An app option. `accessibilityDifferentiateWithoutColor` does not switch the palette; it adds a non-colour cue, a border on each coloured tag. | `colorSchemeContrast == .increased` (iOS and macOS) | `colorScheme`, through adaptive colours | none; the system colour filters work on top. |
| Terminal | Option `--palette safe` and a config key. In 16 colours, `safe` draws plain text. | none | Detected background: OSC 11, then `COLORFGBG`, else dark. | `NO_COLOR` set and not empty, or a monochrome terminal: plain text. In 16 colours, only the six ANSI hues, so at most 6 slots are distinct. |

The web pick runs in TypeScript and gives a token `hyc-c<n>` for base
colour `n` (or `hyc-c0` for neutral, `hyc-r<k>` for ramp step `k`).
`style.css` defines `--<token>-bg` and `--<token>-fg` per mode. Core 20.5
already reads these, so the core choice hook stays as it is. Tokens are
built from integers only.

### 4.4 Colours the client chooses itself

The same palette module serves colours that never came from a swatch, so
a colour vision setting applies to the whole client:

- Chart series and sankey nodes (`web/src/chart.ts` `PALETTE`, and the
  Swift and TUI equivalents): series `i` takes slot `i + 1` of an
  unordered set.
- Tones: `attention`, `active`, `waiting` and `done` map to fixed base
  colours of the active palette. Tones already pair colour with a symbol
  (vocabulary 2), so the meaning survives.

Out of scope: avatar hues hashed from a name (`web/src/blocks.ts`
`hue`), which mark identity, not a value; and the
`halyard-components.color` hex input, whose colour is the user's data.

## 5. Contrast and distinctness

Each client tests every reachable pair, that is every slot of each pick
order and every ramp step, in every mode. Terminal tests cover the 256
colour and true colour profiles only: in 16 colours the user's theme
sets the actual colours.

- Text on its tag background: at least 4.5:1. In more contrast mode, at
  least 7:1.
- Where a client draws the colour as text on the page background (the
  SwiftUI tinted value, a terminal foreground), that text meets the same
  ratios against the page background.
- In more contrast mode, a tag also gets a border or a background with at
  least 3:1 against the page, so its edge shows (WCAG 1.4.11).
- Distinctness is tested on the colour that tells values apart: the
  background of a tag, or the text colour of a tinted value. In the
  colour vision palette, each pair of the first slots differs by a
  CIEDE2000 distance of at least 10 under simulated protanopia and
  deuteranopia (Machado 2009, severity 1.0) for 8 slots, and under
  tritanopia for 6. The exact counts are fixed once the tables are
  measured; the doc states what is reached.
- A ramp is tested for steady lightness steps: each neighbour pair
  differs by at least a fixed ΔL*.

## 6. Limits

- At most 12 slots in a set, 9 in an ordered set. People cannot tell
  more colours apart reliably; the text carries the rest.
- The colour vision palette keeps 8 slots apart (6 under tritanopia); a
  16-colour terminal 6. Larger sets cycle, so two values can share a
  colour.
- Two users can see different colours for the same value. "The orange
  one" is no longer a shared reference across users. This is the point
  of the change, not a defect.
- Sets are not told apart: slot 2 is the same colour in the status set
  and in the priority set. They sit in different fields, so this is
  rarely a problem.
- The client does not see the whole set, so it cannot repair a server
  that sends colliding hues or a wrong `of`.
- A server that reorders its values recolours them.

## 7. Threat model

The swatch is presentation only and carries no data to the server. The
risks are in what it lets a server draw and what it reveals.

| Threat | Mitigation |
|---|---|
| A server conveys meaning by colour alone, which colour blind users miss. | The value text is always drawn (section 2); colour is redundant by rule. |
| A crafted swatch injects into a class name or a CSS variable. | Tokens are built from validated integers (section 4.3); anything else reads as slot 0. |
| A malformed swatch (a float, a string, a huge number) fails decoding of a whole frame, which blanks the page. | Lenient decoding per member (section 2); a bad member degrades to slot 0 or no hint. Decoder tests cover each case. |
| A huge `of` or slot costs memory or time. | `of` is capped at 12 and pick orders are fixed arrays; lookup is constant time. Entry caps (vocabulary 13) are unchanged. |
| A server makes a value look like a client warning, or hints every value `red` to cause alarm. | Tags sit inside content, not in client chrome, and the value text says what it is. The colour vision palette ignores hints. Residual risk, accepted: in the standard palette a `red` hint looks alarming, as a `red` name can today. |
| The server learns that a user is colour blind or uses more contrast. | Preferences stay on the client. They are not in the caps, and the server's swatch is the same for every user. |

## 8. Open questions for Jeroen

1. Is `hue` worth keeping? Without it, a rela operator's "Blocked is
   red" style is lost. With it, the standard palette's colours are
   chosen by the server again for hinted sets.
2. Prefix-stable picks keep colours when a set grows, but slot 2 of 2
   is not the colour farthest from slot 1, only a good one. The
   alternative is a best table per size, which recolours a set each time
   it grows. This design picks stability. Agreed?
3. Should the colour vision palette on the web be a host option only, or
   also a control in the client's own settings?
4. Does rela colour every enum value by slot, or only styled ones?

## 9. Design review

A fresh reviewer read the first draft. Changes made:

- Pick orders are prefix-stable, so a growing set keeps its colours; the
  trade-off is open question 2.
- The hint enum and the standard base list are one list of eight hues;
  the dropped names `amber`, `indigo` and `violet` are mapped.
- Added section 4.4: chart series and tones use the palette module;
  avatars and the colour input are out of scope.
- A set is fully hinted or not; the red-green claim holds only for
  unhinted sets.
- Lenient decoding per member, with a threat row for frame failure.
- Terminal: tests only at 256 colours and above, 16-colour behaviour,
  background detection order, `NO_COLOR` only when not empty.
- SwiftUI: `accessibilityDifferentiateWithoutColor` adds a border cue
  rather than switching the palette.
- Distinctness is tested on the colour that carries it, with severity
  stated and a lower bar for tritanopia; ramps are tested on lightness.
- Ramps run from low to high emphasis in each mode.
- Dropped the moot "server picks poor contrast" threat; added the
  all-red alarm case.
