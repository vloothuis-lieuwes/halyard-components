# Halyard components review

Each numbered item gets its own pull request. Start from freshly fetched
origin/main, check for overlapping work, run the relevant local tests and
merge only after all applicable PR checks pass. Check off the item in its PR.

1. [x] **Web calendar and tabs** — Show baseline entries with actions and test switching between populated tabs. Calendar and dashboard tab support landed in #130 and thread tabs in #131.
2. [x] **Swift picture tests** — Verified the light and dark geometry cases from #132. Isolated the clipboard test state on the main actor.
3. [ ] **Date conformance** — Exercise shared valid and invalid dates, offsets, leap years and DST boundaries in Go, web and Swift. Align span and anchor validation.
4. [ ] **Behavioral conformance** — Add shared expectations for active tabs, visible content and actions. Cover lens tab handling, keyboard navigation and accessibility.
5. [ ] **Page preparation** — Share form, lead and tab handling between validation and rendering in each client. Avoid redundant tree construction.
6. [ ] **Development workflow** — Update setup and client documentation, add a unified check command, align package metadata, check packaged output, pin CI actions and address Vite configuration warnings.
7. [ ] **Vocabulary and performance** — Derive common metadata and capability documentation from existing definitions. Add large-page benchmarks.
