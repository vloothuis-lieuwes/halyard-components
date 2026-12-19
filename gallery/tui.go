package main

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"strings"
	"time"

	tea "charm.land/bubbletea/v2"
	"github.com/charmbracelet/colorprofile"
	uv "github.com/charmbracelet/ultraviolet"
	// x/vt, not its successor charm.land/cvt: cvt needs a newer ultraviolet than
	// tuilens uses, and the shots must use the libraries halyard-tui ships with.
	"github.com/charmbracelet/x/vt"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/tuilens"
)

// Terminal size of every TUI shot. 140 columns is the narrowest the core
// TUI draws the menu as a column (menuColumnWidth), so the shots show the
// menu's lens beside the page.
const (
	tuiWidth  = 140
	tuiHeight = 36
)

// shootTUI runs the terminal app against base+story.Base, opened at
// story.Path, and returns the screen once it has settled.
func shootTUI(ctx context.Context, base string, s Story) (*screen, error) {
	em := vt.NewSafeEmulator(tuiWidth, tuiHeight)
	r := tui.NewRenderers()
	// The shots draw the standard palette on a dark true colour terminal,
	// whatever terminal runs the gallery.
	tuilens.Register(r, tuilens.WithDisplay(tuilens.Display{Profile: colorprofile.TrueColor}))
	ctx, cancel := context.WithCancel(ctx)
	done := make(chan error, 1)
	go func() {
		done <- tui.Run(ctx, tui.Config{
			Server:    base + s.Base,
			Renderers: r,
			Start:     s.Path,
			Options: []tea.ProgramOption{
				tea.WithOutput(onlcr{em}),
				// No input: no terminal queries, so the frame does not
				// depend on answers.
				tea.WithInput(nil),
				tea.WithWindowSize(tuiWidth, tuiHeight),
				tea.WithColorProfile(colorprofile.TrueColor),
				tea.WithEnvironment([]string{"TERM=xterm-256color"}),
				tea.WithoutSignals(),
			},
		})
	}()
	ended, err := settle(ctx, em, done)
	// Copy before stopping: the app leaves the alternate screen on exit.
	scr := copyScreen(em)
	cancel()
	// settle already took the result of an app that ended by itself.
	if !ended {
		if runErr := <-done; err == nil && runErr != nil && !errors.Is(runErr, context.Canceled) {
			err = runErr
		}
	}
	return scr, err
}

// screen is a copy of the terminal cells.
type screen struct{ cells [][]uv.Cell }

func copyScreen(em *vt.SafeEmulator) *screen {
	s := &screen{cells: make([][]uv.Cell, tuiHeight)}
	for y := range tuiHeight {
		s.cells[y] = make([]uv.Cell, tuiWidth)
		for x := range tuiWidth {
			if c := em.CellAt(x, y); c != nil {
				s.cells[y][x] = *c
			}
		}
	}
	return s
}

// at returns the cell at x, y.
func (s *screen) at(x, y int) *uv.Cell { return &s.cells[y][x] }

// settle waits until the screen shows a page and has not changed for a
// while. ended reports that it received the app's result from done.
func settle(ctx context.Context, em *vt.SafeEmulator, done <-chan error) (ended bool, err error) {
	const quiet = 400 * time.Millisecond
	deadline := time.Now().Add(15 * time.Second)
	last, since := "", time.Now()
	for time.Now().Before(deadline) {
		select {
		case err := <-done:
			return true, fmt.Errorf("the app ended early: %v", err)
		case <-ctx.Done():
			return false, ctx.Err()
		case <-time.After(50 * time.Millisecond):
		}
		cur := em.String()
		if cur != last {
			last, since = cur, time.Now()
			continue
		}
		if strings.TrimSpace(cur) != "" && !strings.Contains(cur, "Loading…") && time.Since(since) >= quiet {
			return false, nil
		}
	}
	return false, errors.New("the screen did not settle")
}

// screenText is the screen as plain text, without trailing spaces.
func screenText(em *screen) string {
	var b strings.Builder
	for y := range tuiHeight {
		var line strings.Builder
		for x := 0; x < tuiWidth; {
			c := em.at(x, y)
			w := 1
			if c != nil && c.Width > 1 {
				w = c.Width
			}
			if c == nil || c.Content == "" {
				line.WriteByte(' ')
			} else {
				line.WriteString(c.Content)
			}
			x += w
		}
		b.WriteString(strings.TrimRight(line.String(), " "))
		b.WriteByte('\n')
	}
	return strings.TrimRight(b.String(), "\n") + "\n"
}

// onlcr turns each \n into \r\n, as a terminal driver with ONLCR set does.
// The app relies on it; the emulator has no driver in front of it.
type onlcr struct{ w io.Writer }

func (o onlcr) Write(p []byte) (int, error) {
	if _, err := o.w.Write(bytes.ReplaceAll(p, []byte("\n"), []byte("\r\n"))); err != nil {
		return 0, err
	}
	return len(p), nil
}
