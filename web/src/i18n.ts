import { pickLang } from "@sourcehaven/halyard";
import { getLocale } from "@sourcehaven/halyard/lit";

/**
 * The texts the renderers write themselves, by message id. Server text is
 * never translated. Texts the core client also writes, such as "Saving…",
 * come from its table through `msg` of `@sourcehaven/halyard/lit`.
 */
const en = {
  title: "Title",
  related: "Related",
  files: "Files",
  more: "More",
  previous: "Previous",
  today: "Today",
  view: "View",
  period: "Period",
  scale: "Scale",
  zoom: "Zoom",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  selectedBar: "Selected bar",
  barSpan: "{0}, {1} to {2}",
  planned: "Planned: {0} to {1}",
  startsBeforePlan: "Starts {0} days before the plan",
  endsAfterPlan: "Ends {0} days after the plan",
  marker: "Marker",
  moreCount: "+{0} more",
  othersCount: "{0} more",
  automated: "automated",
  finished: "Finished",
  running: "Running",
  diffCut: "This change is incomplete: only the first {0} parts are shown.",
  cannotShowPart: "This part of the page cannot be shown.",
  moveSelected: "Move selected",
  moveSelectedTo: "Move {0} selected to",
  nOfM: "{0} of {1}",
  done: "Done",
  notDone: "Not done",
  downloadFailed: "Download failed.",
  expand: "Expand {0}",
  collapse: "Collapse {0}",
  selectAll: "Select all",
  otherKind: "Not available with the current selection: it holds another kind of item.",
  filter: "Filter",
  clear: "Clear {0}",
  theme: "Theme",
  themeSystem: "System",
  themeLight: "Light",
  themeDark: "Dark",
  noMessages: "No messages yet.",
  messageActions: "Message actions",
  yours: "{0} {1}, yours",
  open: "Open {0}",
  allDay: "all-day",
  openOutside: "Open this link outside the app?",
  tasksDone: "{0} of {1} tasks done",
  selectAllIn: "Select all in {0}",
  move: "Move {0}",
  edited: "(edited)",
  actionsFor: "Actions for {0}",
  items: "{0} items",
  select: "Select {0}",
  stepDone: "(done)",
  stepNext: "(next)",
  mdFormatting: "Formatting",
  mdBold: "Bold",
  mdItalic: "Italic",
  mdStrike: "Strikethrough",
  mdInlineCode: "Inline code",
  mdLink: "Link",
  mdHeading1: "Heading 1",
  mdHeading2: "Heading 2",
  mdHeading3: "Heading 3",
  mdBulletList: "Bullet list",
  mdNumberedList: "Numbered list",
  mdTaskList: "Task list",
  mdQuote: "Quote",
  mdCodeBlock: "Code block",
  mdDivider: "Divider",
  mdUndo: "Undo",
  mdRedo: "Redo",
  mdNotAvailable: "{0} (not available here)",
  mdLinkAddress: "Address",
  mdLinkApply: "Apply",
  mdLinkRemove: "Remove link",
  mdLinkCancel: "Cancel",
  mdLinkInvalid: "Enter a web address, such as https://example.com, or an email address as mailto:name@example.com.",
};

export type TextId = keyof typeof en;

const nl: Record<TextId, string> = {
  title: "Titel",
  related: "Gerelateerd",
  files: "Bestanden",
  more: "Meer",
  previous: "Vorige",
  today: "Vandaag",
  view: "Weergave",
  period: "Periode",
  scale: "Schaal",
  zoom: "Zoomen",
  zoomIn: "Inzoomen",
  zoomOut: "Uitzoomen",
  selectedBar: "Gekozen balk",
  barSpan: "{0}, {1} tot {2}",
  planned: "Gepland: {0} tot {1}",
  startsBeforePlan: "Begint {0} dagen voor het plan",
  endsAfterPlan: "Eindigt {0} dagen na het plan",
  marker: "Markering",
  moreCount: "+{0} meer",
  othersCount: "{0} meer",
  automated: "geautomatiseerd",
  finished: "Klaar",
  running: "Bezig",
  diffCut: "Deze wijziging is onvolledig: alleen de eerste {0} delen staan hier.",
  cannotShowPart: "Dit deel van de pagina kan niet worden getoond.",
  moveSelected: "Gekozen items verplaatsen",
  moveSelectedTo: "{0} gekozen verplaatsen naar",
  nOfM: "{0} van {1}",
  done: "Klaar",
  notDone: "Niet klaar",
  downloadFailed: "Downloaden mislukt.",
  expand: "{0} uitklappen",
  collapse: "{0} inklappen",
  selectAll: "Alles kiezen",
  otherKind: "Niet beschikbaar met deze keuze: daarin zit een ander soort item.",
  filter: "Filter",
  clear: "{0} wissen",
  theme: "Thema",
  themeSystem: "Systeem",
  themeLight: "Licht",
  themeDark: "Donker",
  noMessages: "Nog geen berichten.",
  messageActions: "Berichtacties",
  yours: "{0} {1}, van jou",
  open: "{0} openen",
  allDay: "hele dag",
  openOutside: "Deze link buiten de app openen?",
  tasksDone: "{0} van {1} taken klaar",
  selectAllIn: "Alles in {0} kiezen",
  move: "{0} verplaatsen",
  edited: "(bewerkt)",
  actionsFor: "Acties voor {0}",
  items: "{0} items",
  select: "{0} kiezen",
  stepDone: "(klaar)",
  stepNext: "(volgende)",
  mdFormatting: "Opmaak",
  mdBold: "Vet",
  mdItalic: "Cursief",
  mdStrike: "Doorhalen",
  mdInlineCode: "Code in tekst",
  mdLink: "Link",
  mdHeading1: "Kop 1",
  mdHeading2: "Kop 2",
  mdHeading3: "Kop 3",
  mdBulletList: "Opsomming",
  mdNumberedList: "Genummerde lijst",
  mdTaskList: "Takenlijst",
  mdQuote: "Citaat",
  mdCodeBlock: "Codeblok",
  mdDivider: "Scheidingslijn",
  mdUndo: "Ongedaan maken",
  mdRedo: "Opnieuw",
  mdNotAvailable: "{0} (hier niet beschikbaar)",
  mdLinkAddress: "Adres",
  mdLinkApply: "Toepassen",
  mdLinkRemove: "Link weghalen",
  mdLinkCancel: "Annuleren",
  mdLinkInvalid: "Vul een webadres in, zoals https://voorbeeld.nl, of een e-mailadres als mailto:naam@voorbeeld.nl.",
};

const tables: Record<string, Record<TextId, string>> = { en, nl };

/**
 * The language of the renderers' own texts: the closest table for the
 * shell's `lang` (spec 10): the exact tag, then its first subtag, then en.
 */
export function textLang(): string {
  const l = getLocale();
  return pickLang(l.locale ?? l.lang, Object.keys(tables), "en");
}

/** The renderers' own text for id in the shell's language, with `{0}`, `{1}` replaced by args. */
export function t(id: TextId, ...args: (string | number)[]): string {
  const s = tables[textLang()]?.[id] ?? en[id];
  return s.replace(/\{(\d)\}/g, (_, i: string) => String(args[Number(i)] ?? ""));
}

/** The Intl locale for dates and numbers: the shell's `lang`, or undefined for the device's. */
export function intlLocale(): string | undefined {
  return getLocale().locale;
}

/** The time zone for instants: the shell's `timeZone`, or undefined for the device's. */
export function intlTimeZone(): string | undefined {
  return getLocale().timeZone;
}
