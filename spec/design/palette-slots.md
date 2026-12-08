# Design: recognition colours and meaningful colours

Status: draft, third round, for discussion with Jeroen

Today a server names colours: `fieldColors`, `fieldTags`, `bar@1`
`color`, flow `node` `color` and `choice-colors@1` all carry a
`fieldcolor` name such as `blue`. The server decides what the user sees,
and no client can adapt the colours to the user's needs: colour
blindness, more contrast, light and dark.

Colour does two different jobs, and this design keeps them apart:

1. **Recognition.** A colour, and perhaps a shape, that marks a value so
   people spot it again, such as a tag or a status. It has no meaning and
   no order. A user may pick it, as a slot of the client's palette,
   never as a colour name.
2. **Meaning.** The colour tells the user something: a warning, an
   error, success, or how much of something there is. The meaning is
   fixed, so the server sends a semantic name or scale and the client
   chooses colour and icon.

## 1. Terms

- A **set** is a group of values coloured together, such as the values
  of one tag field.
- A **slot** is the position of one value in its set: 1, 2, 3 and so on.
- A **swatch** is a recognition reference on the wire: a slot, the size
  of its set. It names no colour and no icon.
- A **tone** names a state, such as `warning` (section 3.1).
- A **scale** places a value between two tones, such as low to high
  risk (section 3.2).
- A **palette** is the list of colours a client draws recognition with.

## 2. Recognition: the swatch

### 2.1 Wire shape

| Member | Type | Meaning |
|---|---|---|
| `slot` | integer, 0 to 12 | The value's slot, from the order of the set or picked by a user. 0 means no recognition colour: the neutral grey. |
| `of` | integer, 1 to 12 | The number of slots in the set, not counting slot 0. |

```json
{"field": "labels", "label": "Backend", "color": {"slot": 2, "of": 5}}
{"field": "labels", "label": "Urgent", "color": {"slot": 7, "of": 5}}
```

Rules:

- No order and no meaning. A client MUST NOT draw a swatch as a tone:
  no warning icon, no emphasis by slot number.
- The wire never names a colour or an icon. The client maps the slot to
  a colour of its own palette, and may add a shape (section 2.4), in the variant that fits the current mode (section
  2.3).
- The swatch is inline on each use. A frame that replaces one block
  still carries all it needs, and the same swatch gives the same colour
  everywhere.
- The server MUST send the same swatch for a value wherever it shows it.
  It usually derives the slot from the order of the values in its schema,
  and SHOULD add new values at the end so existing values keep their
  slot.
- A user may pick a slot for a value, such as a tag colour. The client
  that offers the choice shows its own palette entries for slots 1 to
  12, and the server stores the slot number. A picked slot may be above
  `of`, as in the second example; it is valid up to 12. Picked slots and
  slots from the set order can collide in one set; the client cannot see the whole
  set, so it cannot prevent that. Where picks are stored and whose picks
  a user sees is the server's business.
- Decoding is lenient, per member, and never fails the block or frame. A
  `slot` or `of` that is not a whole number in range, or a slot above
  12, reads as slot 0.
- A missing swatch means no colour. The value text is always drawn, so a
  client may draw no colour at all.

### 2.2 Why `of`

The slot order is prefix-stable: slot 3 has the same colour in a set of 4
and a set of 10, so a growing set keeps its colours and users keep what
they learned. `of` tells the client when a set is larger than its palette
keeps apart. Past that point the client cycles colours and adds a
non-colour cue, such as a numbered or shaped mark, where it can.

### 2.3 Palettes and modes

Each client has one palette module with:

- eight internal hues, never on the wire: `red`, `orange`, `yellow`, `green`, `teal`, `blue`,
  `purple`, `pink`, plus the neutral grey;
- a slot order over the hues, starting with three that avoid red-green
  pairs (blue, orange, purple); slots 9 to 12 reuse hues in a second,
  deeper shade;
- per hue, a background and text pair for each mode: light, dark, and
  more contrast for each;
- a colour vision variant of each hue, in the manner of the Okabe-Ito
  palette. A slot keeps its identity across modes: the same slot is
  always the same palette entry, drawn in the mode's variant.

### 2.4 Shapes

A client SHOULD pair each slot with a shape of its own, such as a small
circle, square or triangle before the value text, when the platform or
the user's preferences call for it: a colour vision setting,
Differentiate Without Color, or a display with few colours, such as a
16-colour or monochrome terminal. It SHOULD NOT draw shapes otherwise.
This is not a hard requirement. The shape is the client's choice, like
the colour, and a slot has the same shape everywhere in one client.

Slot shapes never use the shapes of tones, such as a warning sign, a
cross or a tick (section 3), so a slot cannot pass for a message from
the system.

## 3. Meaning: tones and scales

When colour carries meaning, the server sends a semantic name and the
client chooses colour and icon. There are two kinds.

### 3.1 Tones

A tone says what state something is in, such as a warning or done.

Today there are two lists of tones, for no good reason. Blocks such as
`card@1` and `row@1` use `neutral`, `attention`, `active`, `waiting`,
`done`. The `surface@1` decoration uses `neutral`, `info`, `success`,
`warning`, `danger`. This design replaces both with one list, used
everywhere a tone appears:

| Tone | Meaning | Replaces |
|---|---|---|
| `neutral` | nothing to say (the default) | `neutral` |
| `info` | worth knowing | `info` |
| `active` | in progress | `active` |
| `waiting` | held up, waiting on something | `waiting` |
| `success` | done, or went well | `done`, `success` |
| `warning` | needs attention | `attention`, `warning` |
| `danger` | failed, or will do harm | `danger` |

An unknown tone reads as `neutral`. Every tone except `neutral` has an
icon in every client, drawn beside the value or on the block, so colour
alone never carries a tone.

A field value can now have a tone too, such as an overdue date.
`fieldColors` becomes `fieldLooks`, whose entries carry a swatch, a
tone or a scale:

```json
{"field": "due", "tone": "warning"}
{"field": "status", "color": {"slot": 2, "of": 4}}
```

An entry with both draws the tone. The same applies to `choice-colors@1`
entries.

### 3.2 Scales

A scale says where a value sits between two states, such as the cells of
a 5x5 risk matrix from low risk to high risk, or a count from none to
many. The server names the ends with tones and says which step a cell
takes. The client picks the colours.

| Member | Type | Meaning |
|---|---|---|
| `step` | integer, 0 to `of` | The cell's step. 0 means no colour, such as an empty cell. |
| `of` | integer, 2 to 9 | The number of steps. |
| `from` | tone | The low end. |
| `via` | tone, optional | A middle point, such as `warning` between `success` and `danger`. |
| `to` | tone | The high end. |

```json
{"field": "c3", "scale": {"step": 4, "of": 5, "from": "success", "via": "warning", "to": "danger"}}
{"field": "n", "scale": {"step": 2, "of": 4, "from": "neutral", "to": "info"}}
```

Rules:

- The scale is inline on each cell, like the swatch, so a frame that
  replaces some cells still carries all it needs. The server MUST send
  the same `of`, `from`, `via` and `to` for every cell of one block.
- The client draws `of` colours evenly spaced from its colour for `from`
  to its colour for `to`, through `via` when given. It mixes in a
  perceptually even colour space such as OKLab, and may add a middle
  colour of its own to avoid a muddy mix.
- Lightness MUST change in one direction along the scale, not only the
  hue. Then the order still reads in greyscale, in more contrast mode
  and for any colour blindness. In dark mode the high end still stands
  out rather than fades.
- In the colour vision palette, the client keeps the direction but
  replaces the colours of the ends with a safe pair: the good end
  (`success`, `info`) blue, the bad end (`warning`, `danger`) orange or
  yellow, and `neutral` a pale grey. A scale with both ends good or both
  bad uses one hue, faint to strong.
- Each step has its own text colour with at least 4.5:1, or 7:1 in more
  contrast mode.
- A scale has no icon. Its meaning, such as "high risk", MUST be in the
  cell's value or label, so a screen reader and a colour blind user get
  it from the text.
- Decoding is lenient, as for swatches: a `step` or `of` out of range
  reads as step 0; an unknown `from` or `to` reads as `neutral`; an
  unknown `via` is dropped.
- More than 9 steps cannot be told apart. A server with more values,
  such as 25 risk scores, groups them into bands first.

### 3.3 Tones and slots apart

Tone and scale colours come from the same palette module and modes as
slots, but are not slots. A `danger` red and a slot drawn red may share
a colour; the tone's icon tells them apart.

## 4. Migration

Halyard is pre-v1, so the old names go in one change. The `fieldcolor`
enum leaves the manifest.

| Prop | Today | New |
|---|---|---|
| `fieldColors` (`card@1`, `row@1`, `header@1`, `bar@1`) | `{field, color: name}` | `fieldLooks`: `{field, color: swatch}` or `{field, tone}` |
| `fieldTags` | `{field, label, color: name}` | `{field, label, color: swatch}` |
| `bar@1` `color` | name | swatch; `tone` stays for meaning |
| flow `node` `color` | name | swatch; `tone` stays |
| `choice-colors@1` `colors` | `{value, color: name}` | `{value, color: swatch}` or `{value, tone}` |
| Matrix shade (vocabulary 11.3) | `gray`, then a deeper name per count | `fieldLooks` entry `{field, scale}` (3.2), or `{field, tone}` where the server colours a cell by meaning (`tone_by`) |
| `tone` on blocks, structs and `surface@1` | two lists | the one list of 3.1; `attention` becomes `warning`, `done` becomes `success` |

Fixtures get a slot per value from the order of their set.

The Go package `vocab` gets `Swatch{Slot, Of int}` and
`SlotOf(values []string, v string) Swatch`. The web token `hyc-<name>`,
the Swift `namedColor` and the TUI `palette` map are replaced by one
palette module per client: swatch or tone, plus preferences, in; colour
pair and shape or icon out.

Rela (`internal/halyardui/pages/common.go`, `Values.Color`) returns a
swatch: the slot is the value's position in the schema's enum and `of`
the number of enum values. Rela's config styles that name colours
(`badge-red`, `kit-blue-500`) are wrong under this design and go: a
colour choice in rela becomes a slot choice. A value whose colour carries
meaning, if any, gets a tone instead. That change is rela work, apart
from this repo.

## 5. User preferences per client

| | Colour vision | More contrast | Light and dark | No colour |
|---|---|---|---|---|
| Web | Host option `colorVision: "standard" \| "safe"`, set by the app. Browsers do not report it. | `prefers-contrast: more` | `prefers-color-scheme` and the host theme | `forced-colors: active`: system colours with a border; slot shapes and tone icons stay. |
| SwiftUI | An app option. `accessibilityDifferentiateWithoutColor` adds slot shapes (2.4); tone icons always show. | `colorSchemeContrast == .increased` | `colorScheme`, through adaptive colours | system colour filters work on top. |
| Terminal | `--palette safe` and a config key; in 16 colours, `safe` draws plain text with slot shapes. | none | Detected background: OSC 11, then `COLORFGBG`, else dark. | `NO_COLOR` set and not empty, or a monochrome terminal: text, slot shapes and tone icons only. In 16 colours, six ANSI hues. |

The web palette module gives a token per hue and mode (`hyc-h<n>`,
`hyc-h0` for neutral), built from integers only. `style.css` defines
`--<token>-bg` and `--<token>-fg`. The core 20.5 choice hook reads these
and stays as it is.

Chart series take slot `i + 1` of an unordered set from the same module,
so the colour vision setting applies to charts too. Avatar hues hashed
from a name and the `halyard-components.color` input are out of scope.

## 6. Contrast and distinctness

Each client tests every hue and tone colour, and every step of every
scale (each pair of ends, `via` or not, and each `of` from 2 to 9), in
every mode. Terminal tests
cover the 256 colour and true colour profiles only.

- Text on its background: at least 4.5:1; in more contrast mode, 7:1.
- Colour drawn as text on the page (the SwiftUI tinted value, a terminal
  foreground) meets the same ratios against the page.
- In more contrast mode, a tag has an edge of at least 3:1 against the
  page (WCAG 1.4.11).
- The colour vision variants of the first slots differ pairwise by a
  CIEDE2000 distance of at least 10 under simulated protanopia and
  deuteranopia (Machado 2009, severity 1.0), tested on the colour that
  tells values apart: the tag background or the tinted text. The number
  of slots this holds for is measured and stated, expected 8, fewer under
  tritanopia.
- Along every scale, lightness (L*) changes in one direction, and
  neighbouring steps differ by at least a fixed ΔL*, measured and stated.
  This also holds under simulated protanopia and deuteranopia.

## 7. Limits

- At most 12 slots in a set. Past what the palette keeps apart (about 8,
  6 in a 16-colour terminal) colours repeat.
- Two users can see different colours for the same value, picked or
  not. "The orange one" is no longer a shared reference. This is the
  point of the change.
- Sets are not told apart: slot 2 is the same colour in two fields.
- A server that reorders its values recolours the values without a
  picked slot.
- At most 9 steps on a scale. The colour vision pair, blue to orange or
  yellow, works for protanopia and deuteranopia but less well for
  tritanopia; the lightness change still shows the order.
- A scale's ends are tones, so a scale cannot ask for colours outside
  the tone list, such as a purple to teal gradient.

## 8. Threat model

Swatches, tones and scales are presentation only and carry no data to the
server.

| Threat | Mitigation |
|---|---|
| A server conveys meaning by colour alone. | Value text is always drawn; tones always have an icon. |
| A recognition mark passes for a tone, such as a red tag that looks like an error. | Swatches never draw as tones (2.1); slot shapes are never tone shapes (2.4); tones always carry their own icon. Residual risk, accepted: a red tag still looks alarming to some. |
| A crafted swatch or scale injects into a class name or a CSS variable. | Tokens are built from validated integers and closed enums. |
| A malformed swatch or scale fails decoding of a frame and blanks the page. | Lenient decoding per member (2.1, 3.2), with decoder tests per case. |
| A huge `of`, slot or step costs time or memory. | `of` is capped at 12 for swatches and 9 for scales; colours are computed from fixed tables, at most 9 per scale. |
| The server learns that a user is colour blind or uses more contrast. | Preferences stay on the client and are not in the caps. |
| A user's picked slot leaks to other users. | Out of scope for the protocol: the server decides whose picks it sends to whom. |

## 9. Decisions and open questions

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

Open:

1. Should rela colour every enum value by slot, or only values someone
   picked a slot for? This is rela work, not this repo.

## 10. Design review

A fresh reviewer read the first draft (slots only). Its findings that
still apply are folded in: prefix-stable slot order, one hue list, chart series through the palette module, lenient
decoding, terminal profiles and background detection, the SwiftUI
preference, and distinctness tested on the colour that carries it. Its
findings on ordered ramps and hint collisions no longer apply: ordered
sets left the swatch, and the hue and icon picks are gone: a pick is a slot
number, so the wire never names a colour or an icon. This second draft gets its own review before code.
