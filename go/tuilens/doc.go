// Package tuilens draws the halyard-components vocabulary in the Halyard
// terminal client (halyard go/tui, Bubble Tea v2): lenses, block views,
// markup headers and link kinds. Register adds them all.
//
// Lenses get the cleaned page and act through tui.LensEnv only. They never
// see the session, the client or the token.
package tuilens
