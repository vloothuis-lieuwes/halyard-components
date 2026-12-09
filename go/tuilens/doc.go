// Package tuilens draws the halyard-components vocabulary in the Halyard
// terminal client (halyard go/client/tui, Bubble Tea v2): lenses, block views,
// markup headers and link kinds. Register adds them all.
//
// Lenses get the cleaned page and act through tui.LensEnv only. They never
// see the session, the client or the token.
package tuilens

import "time"

// Now returns the current time. Timelines and calendars use it to mark
// today. The gallery sets it to a fixed day, so its pictures stay the same.
// Set it before the first draw only.
var Now = time.Now
