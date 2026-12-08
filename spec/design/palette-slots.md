# Design: recognition colours and meaningful colours

Status: accepted by Jeroen on 2026-12-08

Today a server names colours: `fieldColors`, `fieldTags`, `bar@1`
`color`, flow `node` `color`, `choice-colors@1` and the calendar's
`choiceColors` action prop all carry a name such as `blue`. The server
decides what the user sees, and no client can adapt the colours to the
user's needs: colour blindness, more contrast, light and dark.

Colour does two different jobs, and this design keeps them apart:

1. **Recognition.** A colour, and perhaps a shape, that marks a value so
   people spot it again, such as a tag or a status. It has no meaning and
   no order. A user may pick it, as a slot of the client's palette,
   never as a colour name.
2. **Meaning.** The colour tells the user something: a warning, an
   error, success, or how much of something there is. The meaning is
   fixed, so the server sends a tone or a scale and the client chooses
   colour and icon.

## 1. Terms

- A **set** is a group of values coloured together, such as the values
  of one tag field.
- A **slot** is the position of one value in its set: 1, 2, 3 and so on.
- A **swatch** is a recognition reference on the wire: a slot and the
  size of its set. It names no colour and no icon.
- A **tone** names a state, such as `warning` (section 3.1).
- A **scale** places a value between two tones, such as low to high
  risk (section 3.2).
- A **palette** is the list of colours a client draws slots with.

## 2. Recognition: the swatch

### 2.1 Wire shape

The struct `swatch`:

| Member | Type | Meaning |
|---|---|---|
| `slot` | integer, default 0 | The value's slot, 1 to 12, from the order of the set or picked by a user. 0 means no recognition colour: the neutral grey. |
| `of` | integer, default 0 | The number of slots in the set, 1 to 12, not counting slot 0. |

```json
{"field": "labels", "label": "Backend", "color": {"slot": 2, "of": 5}}
```

Rules:

- No order and no meaning. A client MUST NOT draw a swatch as a tone:
  no tone icon, no emphasis by slot number.
- The wire never names a colour or an icon. The colour depends on the
  slot only. The client maps it to an entry of its own palette, in the
  variant for the current mode (2.3).
- The swatch is inline on each use. A frame that replaces one block
  still carries all it needs, and the same slot gives the same colour
  everywhere.
- The server MUST send the same swatch for a value wherever it shows it.
  It derives the slot from the order of the values in its schema, from 1,
  and SHOULD add new values at the end so existing values keep their
  slot. A value past the 12th gets slot 0.
- A user may pick a slot for a value, such as a tag colour. The server
  offers the pick as a `choice` input with the values `1` to `12`, and a
  `choice-colors@1` that gives each choice its own slot, so the client
  shows its own palette. The server checks the answer as any choice. A
  set with picked slots sends `of: 12`. Picked slots and slots from the
  set order can collide in one set; the client cannot see the whole set,
  so it cannot prevent that. Where picks are stored and whose picks a
  user sees is the server's business.
- Decoding follows the manifest rules (manifest 4): a member of the wrong
  type takes its default. A client then reads a `slot` outside 0 to 12,
  an `of` outside 1 to 12, or a slot with `of` 0, as slot 0. Nothing in a
  swatch fails the block.
- A missing swatch means no colour. The value text is always drawn, so a
  client may draw no colour at all.

### 2.2 Slot order and `of`

The slot order is prefix-stable: slot 3 has the same colour in a set of 4
and a set of 10, so a growing set keeps its colours and users keep what
they learned. The colour never depends on `of`. `of` only tells the
client whether the set is larger than its palette keeps apart, which is
one of the cases where it adds shapes (2.4).

### 2.3 Palettes and modes

Each client has one palette module, the only place that turns a slot,
tone or scale into a colour. It holds:

- twelve slot colours: eight hues (blue, orange, purple, teal, pink,
  yellow, green, red, in that slot order, so the first three avoid
  red-green pairs), then four deeper shades of the first four for slots
  9 to 12, and the neutral grey for slot 0;
- per slot, a background and text pair for each mode: light and dark,
  each normal or more contrast;
- a colour vision variant of each slot, in the manner of the Okabe-Ito
  palette, that stays apart under protanopia and deuteranopia. A slot is
  always the same palette entry, drawn in the variant for the mode;
- the tone table and scale anchors of section 3.

### 2.4 Shapes

A client SHOULD pair each slot with a shape of its own, such as a small
circle, square or triangle before the value text, when the platform or
the user's preferences call for it: a colour vision setting,
Differentiate Without Color, a display with few colours, such as a
16-colour or monochrome terminal, or a set larger than the palette keeps
apart. It SHOULD NOT draw shapes otherwise. This is not a hard
requirement. The shape is the client's choice, like the colour, and a
slot has the same shape everywhere in one client.

Slot shapes never use the icons of tones (3.1), so a slot cannot pass
for a message from the system.

## 3. Meaning: tones and scales

### 3.1 Tones

A tone says what state something is in, such as a warning or done.

Today there are two lists of tones. Blocks and markup use `neutral`,
`attention`, `active`, `waiting`, `done`; `surface@1` and `shade@1` use
`neutral`, `info`, `success`, `warning`, `danger`. One list replaces
both, everywhere a tone appears: `card@1`, `row@1`, `header@1`, `bar@1`,
`metric@1`, `log@1`, `message@1`, `menuitem@1`, the markup kinds
`lane@1`, `group@1` and `tile@1`, the structs `marker`, `node` and
`series`, and the decorations `surface@1` and `shade@1`.

| Tone | Meaning | Icon | Hue |
|---|---|---|---|
| `neutral` | nothing to say (the default) | none | grey |
| `info` | worth knowing | info (i) | blue |
| `active` | in progress | half-filled circle | blue-violet |
| `waiting` | held up, waiting on something | clock | amber |
| `success` | done, or went well | tick | green |
| `warning` | needs attention soon, such as due or overdue | triangle with ! | orange |
| `danger` | failed, blocked, or will do harm | cross in a circle | red |

All clients use this one table. An unknown tone reads as `neutral`.

The old `attention` (drawn red) does not map to one new tone. Each use is
reclassified by what it means: errors, failures and blocks become
`danger`; due, overdue and needs-a-look become `warning`. `done` becomes
`success`. Section 4 lists each fixture.

Where the icon goes:

- on a block, a markup kind, a node or a marker: beside the label or as
  its status mark;
- on a field value with a tone: before the value text;
- chart series: in the legend, beside the series name;
- `surface@1` and `shade@1` colour a background and draw no icon. Their
  content says what the state is.

A field value can have a tone, such as an overdue date. `fieldColors`
becomes `fieldLooks`, whose entries carry a swatch, a tone or a scale:

| Member | Type | Meaning |
|---|---|---|
| `field` | string, core | The field key. |
| `color` | `swatch`, optional | A recognition colour. |
| `tone` | enum, default `neutral` | A state. |
| `scale` | `scale`, optional | A place on a scale (3.2). |

```json
{"field": "due", "tone": "warning"}
{"field": "status", "color": {"slot": 2, "of": 4}}
```

A tone other than `neutral` wins over a scale, and a scale wins over a
swatch. The first entry for a field counts, and a client reads at most
50 entries. `fieldTags` on the same field win over `fieldLooks`. A
field link keeps the look, and the tone icon, of its field.

`choice-colors@1` takes a swatch only, no tone: the core 20.5 hook
returns a colour, and a tone needs its icon.

Chart series keep `tone`. A series with tone `neutral` takes slot `i + 1`
by its place in the list; a series with another tone takes the tone's
colour and shows its icon in the legend.

### 3.2 Scales

A scale says where a value sits between two states, such as the cells of
a 5x5 risk matrix from low risk to high risk, or a count from none to
many. The server names the ends with tones and says which step a value
takes. The client picks the colours.

The struct `scale`:

| Member | Type | Meaning |
|---|---|---|
| `step` | integer, default 0 | The value's step, 1 to `of`. 0 means no colour, such as an empty cell. |
| `of` | integer, default 0 | The number of steps, 2 to 9. |
| `from` | tone, default `neutral` | The low end: step 1. |
| `via` | tone, default `neutral` | An optional middle point; `neutral` means none. |
| `to` | tone, default `neutral` | The high end: step `of`. |

```json
{"field": "c3", "scale": {"step": 4, "of": 5, "from": "success", "via": "warning", "to": "danger"}}
{"field": "n", "scale": {"step": 2, "of": 4, "from": "neutral", "to": "info"}}
```

Rules:

- The scale is inline on each value, so a frame that replaces some cells
  still carries all it needs. The server MUST send the same `of`, `from`,
  `via` and `to` for every value of one field across one view, such as
  every cell of one matrix tile.
- Step 1 is `from` and step `of` is `to`. With `via`, the middle sits at
  position `(of - 1) / 2` counted from step 1, which falls between two
  steps when `of` is even. The client spaces the steps evenly between
  these anchors.
- The anchors are not the tone colours of 3.1. Each client has its own
  scale anchors per tone and mode, chosen so that lightness changes in
  one direction from `from` to `to`, also through `via`. Then the order
  still reads in greyscale, in more contrast mode and for any colour
  blindness. In dark mode the high end still stands out rather than
  fades.
- When `from` and `to` are the same tone, the scale is that tone's hue
  from faint to strong.
- The client mixes anchors in OKLab. It may compute the colours when it
  draws, or keep them in a table.
- In the colour vision palette, the client keeps the direction but uses
  safe anchors: the good tones (`success`, `info`, `active`) blue, the bad
  tones (`warning`, `danger`, `waiting`) orange to vermilion, and
  `neutral` a pale grey.
- Each step has its own text colour, black or white, that meets the
  contrast rules (5). In more contrast mode, steps skip the middle band
  of lightness where neither black nor white reaches 7:1.
- A scale has no icon. Its meaning, such as "high risk", MUST be in the
  value or the label, so a screen reader and a colour blind user get it
  from the text.
- A client reads a `step` outside 0 to `of`, or an `of` outside 2 to 9,
  as step 0. A server with more than 9 values, such as 25 risk scores,
  groups them into bands first.

### 3.3 Tones and slots apart

Tone and scale colours come from the same palette module and modes as
slots, but are not slots. A `danger` red and slot 8 (red) may look alike;
the tone's icon tells them apart.

## 4. Migration

Halyard is pre-v1, so the old names go in one change. The `fieldcolor`
struct and the colour names leave the manifest. The released snapshot
(`spec/manifest.released.json`) predates these props, so `halyard diff`
finds nothing to break and the snapshot stays as it is.

| Prop | Today | New |
|---|---|---|
| `fieldColors` (`card@1`, `row@1`, `header@1`, `bar@1`) | `{field, color: name}` | `fieldLooks`: `{field, color?, tone, scale?}` |
| `fieldTags` | `{field, label, color: name}` | `{field, label, color: swatch}` |
| `bar@1` `color` | name | swatch |
| flow `node` `color` | name | swatch |
| `choice-colors@1` `colors` | `{value, color: name}` | `{value, color: swatch}` |
| calendar `choiceColors` action prop | value to name | value to swatch |
| Matrix shade (vocabulary 11.3) | `gray`, then a deeper name per count | `fieldLooks` `{field, scale}`, or `{field, tone}` for a cell coloured by state |
| every `tone` | two lists | the list of 3.1 |

Tones in fixtures and the demo, reclassified:

| Where | Old | New |
|---|---|---|
| `fixtures/widgets/dashboard-validation.json` "Errors", "Warnings" | `attention`, `waiting` | `danger`, `warning` |
| `fixtures/widgets/item-command-output.json` error output | `attention` | `danger` |
| `fixtures/thread.json` "blocking release" | `attention` | `danger` |
| `go/demo/store.go` status `blocked` | `attention` | `danger` |
| other uses of `attention` | `attention` | `warning` when it means due or needs a look, else `danger` |
| every `done` | `done` | `success` |

Client code that maps tones today moves into the palette module: the web
`--hy-tone-*` and `--hy-surface-*` variables and `chart.ts` `TONE_COLOR`
and `PALETTE`, the Swift `toneColor` (which swaps `active` and `waiting`
against the web today), and the terminal `toneColor` in `go/tuilens` and
`go/tui/view.go`. Colours drawn from a tone, such as diff hunks and
steps, use the tone table too.

The Go package `vocab` gets `SlotOf(values []string, v string) Swatch`
(slot 0 past the 12th value) and builders for looks and scales.
`ChoiceColors`, the fixtures, `go/demo`, `gallery/widgets.go` and
`gallery/INVENTORY.md` move to swatches and tones.

Rela (`internal/halyardui/pages/common.go`, `Values.Color`) returns a
swatch: the value's position in the schema's enum, and the number of
enum values. Rela's config styles that name colours (`badge-red`,
`kit-blue-500`) are wrong under this design and go: a colour choice in
rela becomes a slot choice, and a value whose colour means something gets
a tone. That is rela work, apart from this repo.

## 5. User preferences per client

| | Colour vision | More contrast | Light and dark | No colour |
|---|---|---|---|---|
| Web | Host option `colorVision: "standard" \| "safe"`, set by the app, written as `data-hyc-vision` on the host element. Browsers do not report it. | `prefers-contrast: more` | `prefers-color-scheme` and the host theme | `forced-colors: active`: system colours with a border; slot shapes and tone icons stay. |
| SwiftUI | An app option. `accessibilityDifferentiateWithoutColor` adds slot shapes (2.4); tone icons always show. | `colorSchemeContrast == .increased` | `colorScheme`, through adaptive colours | system colour filters work on top. |
| Terminal | `--palette safe` and a config key; in 16 colours, `safe` draws plain text with slot shapes. | none | Detected background: OSC 11, then `COLORFGBG`, else dark. | `NO_COLOR` set and not empty, or a monochrome terminal: text, slot shapes and tone icons only. In 16 colours, six ANSI hues. |

On the web the palette module gives a token per slot (`hyc-s<slot>`,
`hyc-s0` for neutral) and per tone (`hyc-t-<tone>`). `style.css` defines
`--<token>-bg` and `--<token>-fg` for each mode, keyed on the media
queries and `data-hyc-vision`. Scale colours are computed and set as
inline custom properties. The core 20.5 choice hook reads
`--<token>-bg` and `--<token>-fg` and stays as it is. Tokens are built
from integers and closed enums only.

Avatar hues hashed from a name and the `halyard-components.color` input
are out of scope.

## 6. Contrast and distinctness

Each client tests every slot and tone colour, and every step of every
scale (each pair of ends, with and without each `via`, and each `of`
from 2 to 9), in every mode. Contrast uses the WCAG 2 formula. Colour
blindness is simulated with the Machado 2009 matrices at severity 1.0,
applied in linear RGB.

- Text on its background: at least 4.5:1; in more contrast mode, 7:1.
- Colour drawn as text on the page (the SwiftUI tinted value, a terminal
  foreground) meets the same ratios against the page. Terminal tests
  assume a black page in dark mode and a white page in light mode, and
  cover the 256 colour and true colour profiles only: in 16 colours the
  user's theme sets the colours.
- In more contrast mode, a tag has an edge in its text colour, which is
  at least 7:1 against the page (WCAG 1.4.11 asks 3:1).
- In the colour vision palette, the first 6 slots differ pairwise by a
  CIEDE2000 distance of at least 8 under simulated protanopia and
  deuteranopia, measured on the strong colour of each slot, the colour of
  its dot, bar or line.
- Along every scale, CIE L* changes in one direction, and neighbouring
  steps differ by at least 5. In the colour vision palette, under
  simulated protanopia and deuteranopia, they still change in one
  direction by at least 3: protanopia darkens the orange end, and 5 is
  not reachable with 9 steps.

`spec/palette.json` holds the reference colours, and the Go package
`palette` tests every rule above against it.

## 7. Limits

| Limit | Value |
|---|---|
| Slots in a set | 12 |
| Slots kept apart | about 8; 6 in the colour vision palette and a 16-colour terminal |
| Steps on a scale | 2 to 9 |
| `fieldLooks` entries read per block | 50 |

- Past what the palette keeps apart, colours repeat.
- Two users can see different colours for the same value, picked or not.
  "The orange one" is no longer a shared reference. This is the point of
  the change.
- Sets are not told apart: slot 2 is the same colour in two fields.
- A server that reorders its values recolours the values without a
  picked slot.
- The colour vision scale anchors work for protanopia and deuteranopia,
  less well for tritanopia; the lightness change still shows the order.
- A scale's ends are tones, so a scale cannot ask for colours outside the
  tone list, such as purple to teal.

## 8. Threat model

Swatches, tones and scales are presentation only and carry no data to
the server, except a picked slot.

| Threat | Mitigation |
|---|---|
| A server conveys meaning by colour alone. | Value text is always drawn; tones always have an icon where a value or block carries them (3.1); a scale's meaning must be in the text (3.2). |
| A recognition mark passes for a tone, such as a red tag that looks like an error. | Swatches never draw as tones (2.1); slot shapes never use tone icons (2.4); tones carry their own icon. Residual risk, accepted: a red tag still looks alarming to some. |
| A crafted swatch or scale injects into a class name or a CSS variable. | Tokens are built from validated integers and closed enums; scale colours are numbers the client computes. |
| A malformed swatch or scale fails decoding and blanks the block. | Every member is optional with a default (2.1, 3.2); out of range reads as slot or step 0. Decoder tests per case. |
| Huge lists or values cost time or memory. | At most 50 `fieldLooks` per block; `of` at most 12 or 9; a scale colour is a bounded computation per value. |
| Inconsistent scales across cells mislead, such as a higher risk drawn lighter. | Each value is coloured from its own scale members only; servers MUST send one scale per field and view (3.2), and the Go builders take the scale once per field. Residual risk: a server that breaks the rule misleads. |
| A picked slot is new user input. | It is a `choice` input; the server checks it as any choice (core 6). |
| The server learns that a user is colour blind or uses more contrast. | Preferences stay on the client and are not in the caps. |
| A user's picked slot leaks to other users. | Out of scope for the protocol: the server decides whose picks it sends to whom. |

## 9. Decisions

Decided with Jeroen:

- Colour does two jobs: recognition (slots) and meaning (tones and
  scales).
- The wire never names a colour or an icon. A user's pick is a slot.
  Rela's colour-naming styles are wrong and go.
- One list of tones replaces the two lists of today.
- Clients add slot shapes when the platform or the user's preferences
  call for it, not always; it is not a hard requirement.
- Matrix shading carries meaning: a scale between two tones, inline per
  cell, or a tone.

Open, for rela: colour every enum value by slot, or only values someone
picked a slot for.

## 10. Design reviews

A fresh reviewer read the first draft (slots only). Still in: a
prefix-stable slot order, chart series through the palette module,
manifest decoding, terminal profiles and background detection, the
SwiftUI preference, and distinctness tested on the colour that carries
it.

A second fresh reviewer read the third draft. Changes made:

- `fieldLooks`: only a tone other than `neutral` wins, because the Go
  encoder writes every default; precedence tone, scale, swatch.
- `attention` is reclassified per use, with a table for the fixtures,
  instead of renamed.
- Series keep their tone; a neutral series takes a slot.
- `choice-colors@1` takes a swatch only, since the core hook cannot draw
  an icon.
- The released manifest is bundled anew.
- The migration names every tone use, the second terminal tone map, the
  demo, the gallery, and one tone table for all clients.
- A scale is the same across one field and view, not one block.
- The colour depends on the slot only; `of` only decides about shapes.
- Picked slots use a `choice` input with `of: 12`; `SlotOf` gives slot 0
  past 12 values.
- Precedence with `fieldTags` and field links, scale geometry, tone icon
  placement, per-slot web tokens, separate scale anchors, fixed test
  thresholds, the terminal reference page, and a cap on `fieldLooks`.
- The threat model covers picked slots and inconsistent scales.
