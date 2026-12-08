# Design: recognition colours and signal tones

Status: draft, second round, for discussion with Jeroen

Today a server names colours: `fieldColors`, `fieldTags`, `bar@1`
`color`, flow `node` `color` and `choice-colors@1` all carry a
`fieldcolor` name such as `blue`. The server decides what the user sees,
and no client can adapt the colours to the user's needs: colour
blindness, more contrast, light and dark.

Colour does two different jobs, and this design keeps them apart:

1. **Recognition.** A colour, and perhaps an icon, that marks a value so
   people spot it again, such as a tag or a status. It has no meaning and
   no order. A user may pick it, as a slot of the client's palette,
   never as a colour name.
2. **Signal.** The system tells the user something: a warning, an error,
   success, something waiting. The meaning is fixed, so the server sends
   a semantic name and the client chooses colour and icon.

## 1. Terms

- A **set** is a group of values coloured together, such as the values
  of one tag field.
- A **slot** is the position of one value in its set: 1, 2, 3 and so on.
- A **swatch** is a recognition reference on the wire: a slot, the size
  of its set, and optionally a picked icon.
- A **tone** is a signal name, such as `warning`.
- A **palette** is the list of colours a client draws recognition with.

## 2. Recognition: the swatch

### 2.1 Wire shape

| Member | Type | Meaning |
|---|---|---|
| `slot` | integer, 0 to 12 | The value's slot, from the order of the set or picked by a user. 0 means no recognition colour: the neutral grey. |
| `of` | integer, 1 to 12 | The number of slots in the set, not counting slot 0. |
| `icon` | enum, optional | An icon a person picked for this value, from a closed set of shapes (section 2.4). |

```json
{"field": "labels", "label": "Backend", "color": {"slot": 2, "of": 5}}
{"field": "labels", "label": "Urgent", "color": {"slot": 7, "of": 5, "icon": "star"}}
```

Rules:

- No order and no meaning. A client MUST NOT draw a swatch as a signal:
  no warning icon, no emphasis by slot number.
- The wire never names a colour. The client maps the slot to a colour
  of its own palette, in the variant that fits the current mode (section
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
  12, reads as slot 0. An unknown `icon` drops only the icon.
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

### 2.4 Icons

The icon set is closed and small, so every client can draw each one:
`circle`, `square`, `triangle`, `diamond`, `star`, `heart`, `flag`,
`bolt`. Web draws an inline SVG, SwiftUI an SF Symbol, the terminal a
Unicode glyph. An icon is a recognition mark beside the value text,
never a status symbol.

The icon set deliberately holds no signal shapes such as a warning sign,
a cross or a tick. Those belong to tones (section 3), so a picked icon
cannot pass for a system signal.

## 3. Signals: tones

Tones already exist and stay semantic names. The client maps each tone
to a colour **and** an icon, so the signal survives without colour.

Two tone lists exist today:

- block tones (vocabulary 2): `neutral`, `attention`, `active`,
  `waiting`, `done`, on `card@1`, `row@1`, `header@1`, `bar@1`,
  `metric@1`, `log@1`, `message@1`, `menuitem@1` and the flow, marker and
  series structs;
- surface tones (`surface@1`): `neutral`, `info`, `success`, `warning`,
  `danger`.

This design adds one thing: a tone per field, for a field value that is
a signal, such as an overdue date. `fieldColors` becomes `fieldLooks`,
whose entries carry a swatch or a tone:

```json
{"field": "due", "tone": "attention"}
{"field": "status", "color": {"slot": 2, "of": 4}}
```

An entry with both draws the tone. The same applies to `choice-colors@1`
entries.

Rules for tones:

- Every tone except `neutral` has an icon in every client, drawn beside
  the value or on the block. Colour alone never carries a tone.
- Tone colours come from the same palette module and modes, but are not
  slots: a `danger` red and a slot drawn red may share a hue, and the icon
  tells them apart.

## 4. Migration

Halyard is pre-v1, so the old names go in one change. The `fieldcolor`
enum leaves the manifest.

| Prop | Today | New |
|---|---|---|
| `fieldColors` (`card@1`, `row@1`, `header@1`, `bar@1`) | `{field, color: name}` | `fieldLooks`: `{field, color: swatch}` or `{field, tone}` |
| `fieldTags` | `{field, label, color: name}` | `{field, label, color: swatch}` |
| `bar@1` `color` | name | swatch; `tone` stays for signals |
| flow `node` `color` | name | swatch; `tone` stays |
| `choice-colors@1` `colors` | `{value, color: name}` | `{value, color: swatch}` or `{value, tone}` |
| Matrix shade (vocabulary 11.3) | `gray`, then a deeper name per count | not recognition and not a signal; see open question 3 |

Fixtures get a slot per value from the order of their set.

The Go package `vocab` gets `Swatch{Slot, Of int; Icon string}` and
`SlotOf(values []string, v string) Swatch`. The web token `hyc-<name>`,
the Swift `namedColor` and the TUI `palette` map are replaced by one
palette module per client: swatch or tone, plus preferences, in; colour
pair and icon out.

Rela (`internal/halyardui/pages/common.go`, `Values.Color`) returns a
swatch: the slot is the value's position in the schema's enum and `of`
the number of enum values. Rela's config styles that name colours
(`badge-red`, `kit-blue-500`) are wrong under this design and go: a
colour choice in rela becomes a slot choice. A value whose meaning is a
signal, if any, gets a tone instead. That change is rela work, apart
from this repo.

## 5. Client signals

| | Colour vision | More contrast | Light and dark | No colour |
|---|---|---|---|---|
| Web | Host option `colorVision: "standard" \| "safe"`, set by the app. No browser signal exists. | `prefers-contrast: more` | `prefers-color-scheme` and the host theme | `forced-colors: active`: system colours with a border; icons stay. |
| SwiftUI | An app option. `accessibilityDifferentiateWithoutColor` adds a border to tags; tone icons always show. | `colorSchemeContrast == .increased` | `colorScheme`, through adaptive colours | system colour filters work on top. |
| Terminal | `--palette safe` and a config key; in 16 colours, `safe` draws plain text with icons. | none | Detected background: OSC 11, then `COLORFGBG`, else dark. | `NO_COLOR` set and not empty, or a monochrome terminal: text and icons only. In 16 colours, six ANSI hues. |

The web palette module gives a token per hue and mode (`hyc-h<n>`,
`hyc-h0` for neutral), built from integers only. `style.css` defines
`--<token>-bg` and `--<token>-fg`. The core 20.5 choice hook reads these
and stays as it is.

Chart series take slot `i + 1` of an unordered set from the same module,
so the colour vision setting applies to charts too. Avatar hues hashed
from a name and the `halyard-components.color` input are out of scope.

## 6. Contrast and distinctness

Each client tests every hue and tone colour in every mode. Terminal tests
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

## 7. Limits

- At most 12 slots in a set. Past what the palette keeps apart (about 8,
  6 in a 16-colour terminal) colours repeat.
- Two users can see different colours for the same value, picked or
  not. "The orange one" is no longer a shared reference. This is the
  point of the change.
- Sets are not told apart: slot 2 is the same colour in two fields.
- A server that reorders its values recolours the values without a
  picked slot.
- Eight icons only. A richer icon set would need every client to ship it.

## 8. Threat model

Swatches and tones are presentation only and carry no data to the
server.

| Threat | Mitigation |
|---|---|
| A server conveys meaning by colour alone. | Value text is always drawn; tones always have an icon. |
| A recognition mark passes for a system signal, such as a red tag with a picked icon that looks like an error. | Swatches never draw as signals (2.1); the icon set holds no signal shapes (2.4); tones always carry their own icon. Residual risk, accepted: a red tag still looks alarming to some. |
| A crafted swatch injects into a class name or a CSS variable. | Tokens are built from validated integers and closed enums. |
| A malformed swatch fails decoding of a frame and blanks the page. | Lenient decoding per member (2.1), with decoder tests per case. |
| A huge `of` or slot costs time or memory. | `of` is capped at 12; lookups use fixed arrays. |
| The server learns that a user is colour blind or uses more contrast. | Preferences stay on the client and are not in the caps. |
| A user's picked slot or icon leaks to other users. | Out of scope for the protocol: the server decides whose picks it sends to whom. |

## 9. Open questions for Jeroen

1. Do the two tone lists (block tones and surface tones) merge into one
   signal list, such as `neutral`, `info`, `success`, `warning`,
   `danger`, `active`, `waiting`? Pre-v1, this is the moment.
2. Icons on swatches: is a closed set of eight shapes right, or do you
   want icons left out of recognition for now?
3. Matrix count shading is neither recognition nor a signal: it shows a
   magnitude. Options: a separate `level` prop (0 to 4) that clients draw
   as a ramp, or drop the shading and let the count speak.
4. Should rela colour every enum value by slot, or only values someone
   picked a slot for?

## 10. Design review

A fresh reviewer read the first draft (slots only). Its findings that
still apply are folded in: prefix-stable slot order, one hue list, chart series through the palette module, lenient
decoding, terminal profiles and background detection, the SwiftUI
signal, and distinctness tested on the colour that carries it. Its
findings on ordered ramps and hint collisions no longer apply: ordered
sets left the swatch, and the hue hint is gone: a pick is a slot
number, so the wire never names a colour. This second draft gets its own review before code.
