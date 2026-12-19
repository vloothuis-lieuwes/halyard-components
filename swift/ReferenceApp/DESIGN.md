# ReferenceApp: design and threat model

ReferenceApp is a generic Halyard client for iOS and macOS. It connects to one
server at a time and draws pages with `HalyardComponents`. It holds no rela
code: everything it shows comes from the server.

## Terms

- **Server**: the Halyard base URL the user enters, such as
  `https://rela.example.com/api/halyard`.
- **Origin**: the scheme, host and port of the server.
- **Token**: an optional bearer token the user gives for one origin.

## Decisions

- The server URL is kept in user defaults (`server`). The token is kept in
  the Keychain, one item per origin, never synced. On iOS it is readable
  only while the device is unlocked and stays on this device. On macOS it
  is in the login keychain.
- Every request reads the token of its own origin. A changed server URL
  therefore never receives the token of the old one.
- Only `https` is allowed, and `http` to loopback hosts for development.
  ATS sets only `NSAllowsLocalNetworking`, in every build.
- Every request carries the server's own origin as `Origin`, because rela
  refuses Halyard requests without one.
- The rules live in the `HalyardSettings` target, so tests cover them.

## Threats

| Threat | Mitigation | Residual risk |
|---|---|---|
| A token leaks to another server after the URL changes | Token looked up per origin on each request | Tokens of servers used earlier stay until replaced or forgotten |
| Traffic read or changed on the network | `https` only; `http` only to loopback | `NSAllowsLocalNetworking` also exempts `.local` and unqualified hosts |
| A hostile server steers the user to a phishing page | External links and the `href` of a `record@1` on a `nav@1` page open only after the user confirms the address; other schemes, `//host` and `/\host` are ignored | The user may still confirm a bad address |
| Markdown runs code or tracks the reader | No raw HTML; images are not loaded, a remote image shows as a link that asks first | None known |
| The Markdown editor (Buttermilk) runs code, tracks the writer or sends text the user did not write | Raw HTML shows as code text; images show as placeholders and are never fetched; only http and https links are links, and they open through the core, which asks first; the input's value is set only for the user's edits, and unchanged blocks keep their text | Buttermilk and swift-markdown are third-party code, pinned to a commit and an exact version |
| A download overwrites files or hides its name | Names lose directory parts, control characters, separators and bidi overrides, cut to 255 bytes; macOS saves through a save panel; iOS writes to the app's temporary folder for the share sheet | Downloads up to 8 MiB stay in the temporary folder until the system clears it |
| A deep link switches the server silently | The server changes only in Settings | None known |

Server-side rules for uploads and bulk actions are in core
`spec/design/side-bulk-upload.md`; regions are in core `spec/design/regions.md`; client rules in core `swift/DESIGN.md`.
