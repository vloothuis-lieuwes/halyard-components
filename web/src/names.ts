import { t } from "./i18n";

/**
 * The name of a block or markup entry: its label, or "" without one. Never
 * the id: ids are keys, not text for the user (core 3).
 */
export function labelOf(x: { label?: string }): string {
  return x.label ?? "";
}

/**
 * The name of a control or message that stands for an item, such as a
 * link, a bar or an aria-label: its label, or the neutral word "Item" in
 * the user's language without one. Never the id (core 3).
 */
export function itemName(x: { label?: string } | undefined): string {
  return x?.label || t("item");
}
