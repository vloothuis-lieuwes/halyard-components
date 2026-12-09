// Package tui is a Bubble Tea client for Halyard pages that draws the
// halyard-components lenses: board, timeline, item, table and the list
// (outline) fallback.
package tui

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	tea "github.com/charmbracelet/bubbletea"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/shell"
	"github.com/vloothuis-lieuwes/halyard/go/domain/action"
	"github.com/vloothuis-lieuwes/halyard/go/domain/baseline"
	"github.com/vloothuis-lieuwes/halyard/go/domain/frame"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// Client is what the model needs from a Halyard server. *client.Client from
// the core runtime satisfies it.
type Client interface {
	Shell(ctx context.Context) (*halyard.Shell, error)
	Page(ctx context.Context, path string) (*halyard.Page, error)
	Submit(ctx context.Context, s *halyard.Submit) (*halyard.Outcome, error)
	Stream(ctx context.Context, path, position string, fn func(*halyard.Frame) error) error
}

// Retry is how long the model waits before reconnecting a closed stream.
const Retry = 2 * time.Second

// Model is the Bubble Tea model. Build it with New.
type Model struct {
	c      Client
	ctx    context.Context
	cancel context.CancelFunc
	live   bool

	width, height int
	shell         *halyard.Shell
	// menuPath and entries are the current screen's menu page and its
	// entries (core 10.6); the header lists them and tab cycles them.
	menuPath string
	entries  []action.MenuEntry
	// menuErr is why the menu page did not load; the shown entries stay
	// and ctrl+r retries.
	menuErr string
	history []string
	gen     int
	loadErr error

	confirmed *halyard.Page
	pending   []inFlight
	nextOp    int
	gone      *halyard.Problem
	wantFocus string
	view      *halyard.Page
	res       *action.Resolver
	viewErr   error
	lens      string
	lensCode  string
	newer     bool
	forceList bool

	focus    string
	pick     *pick
	menu     *menu
	form     *form
	problems []halyard.Problem
	status   string

	streamCancel context.CancelFunc
}

// New returns a model that opens start on the server c talks to.
func New(c Client, start string) (*Model, error) {
	if c == nil {
		return nil, errors.New("tui: nil client")
	}
	if start == "" {
		return nil, errors.New("tui: empty start path")
	}
	ctx, cancel := context.WithCancel(context.Background())
	return &Model{c: c, ctx: ctx, cancel: cancel, live: true, width: 120, height: 40,
		history: []string{start}}, nil
}

// Close stops the model's background work.
func (m *Model) Close() {
	m.stopStream()
	m.cancel()
}

type (
	shellMsg struct {
		shell *halyard.Shell
		err   error
	}
	pageMsg struct {
		gen  int
		page *halyard.Page
		err  error
	}
	outcomeMsg struct {
		gen, op int
		entry   entry
		out     *halyard.Outcome
		err     error
	}
	frameMsg struct {
		gen   int
		frame *halyard.Frame
	}
	streamEndMsg struct {
		gen int
		err error
	}
	restreamMsg struct{ gen int }
	menuMsg     struct {
		path string
		page *halyard.Page
		err  error
	}
)

// Init loads the shell and the start page.
func (m *Model) Init() tea.Cmd {
	return tea.Batch(m.fetchShell(), m.fetch())
}

func (m *Model) path() string { return m.history[len(m.history)-1] }

func (m *Model) fetchShell() tea.Cmd {
	return func() tea.Msg {
		s, err := m.c.Shell(m.ctx)
		return shellMsg{s, err}
	}
}

func (m *Model) fetch() tea.Cmd {
	gen, path := m.gen, m.path()
	return func() tea.Msg {
		p, err := m.c.Page(m.ctx, path)
		return pageMsg{gen: gen, page: p, err: err}
	}
}

func (m *Model) navigate(path string) tea.Cmd {
	if path == "" {
		return nil
	}
	m.history = append(m.history, path)
	return m.open()
}

func (m *Model) back() tea.Cmd {
	if len(m.history) < 2 {
		return nil
	}
	m.history = m.history[:len(m.history)-1]
	return m.open()
}

func (m *Model) open() tea.Cmd {
	m.gen++
	m.stopStream()
	m.pending, m.gone, m.wantFocus = nil, nil, ""
	m.focus, m.pick, m.menu, m.form, m.problems = "", nil, nil, nil, nil
	m.status = "Loading " + m.path()
	return m.fetch()
}

// Update handles one message.
func (m *Model) Update(msg tea.Msg) (tea.Model, tea.Cmd) {
	msg = sanitizeMsg(msg)
	switch msg := msg.(type) {
	case tea.WindowSizeMsg:
		m.width, m.height = msg.Width, msg.Height
	case shellMsg:
		if msg.err == nil {
			m.shell = msg.shell
			return m, m.syncMenu()
		}
	case menuMsg:
		if msg.path == m.menuPath {
			err := msg.err
			var r *action.Resolver
			if err == nil {
				r, err = action.NewResolver(msg.page)
			}
			if err != nil {
				m.menuErr = err.Error()
			} else {
				m.menuErr, m.entries = "", r.MenuEntries()
			}
		}
	case pageMsg:
		return m, m.onPage(msg)
	case outcomeMsg:
		return m, m.onOutcome(msg)
	case frameMsg:
		return m, m.onFrame(msg)
	case streamEndMsg:
		if msg.gen == m.gen && m.ctx.Err() == nil && m.gone == nil {
			return m, tea.Tick(Retry, func(time.Time) tea.Msg { return restreamMsg{msg.gen} })
		}
	case restreamMsg:
		if msg.gen == m.gen && m.confirmed != nil && m.gone == nil {
			return m, m.startStream()
		}
	case batchMsg:
		return m, m.handleBatch(msg)
	case tea.KeyMsg:
		return m, m.key(msg)
	}
	return m, nil
}

func (m *Model) onPage(msg pageMsg) tea.Cmd {
	if msg.gen != m.gen {
		return nil
	}
	if msg.err != nil {
		m.loadErr = msg.err
		m.status = "Could not load " + m.path()
		return nil
	}
	m.loadErr = nil
	m.status = ""
	m.setConfirmed(msg.page)
	m.takeFocus()
	m.wantFocus = ""
	return tea.Batch(m.startStream(), m.syncMenu())
}

// syncMenu fetches the menu of the current screen when its path changed
// (core 10.6).
func (m *Model) syncMenu() tea.Cmd {
	path := shell.MenuOf(m.shell, m.confirmed)
	if path == m.menuPath {
		return nil
	}
	m.menuPath, m.entries, m.menuErr = path, nil, ""
	if path == "" {
		return nil
	}
	return func() tea.Msg {
		p, err := m.c.Page(m.ctx, path)
		return menuMsg{path: path, page: p, err: err}
	}
}

func (m *Model) reload() tea.Cmd {
	m.status = "Reloading"
	if m.menuErr != "" {
		m.menuPath = "" // fetch the menu again
		return tea.Batch(m.fetch(), m.syncMenu())
	}
	return m.fetch()
}

func (m *Model) onFrame(msg frameMsg) tea.Cmd {
	if msg.gen != m.gen || m.confirmed == nil {
		return nil
	}
	return m.applyFrame(msg.frame)
}

// applyFrame applies f to the confirmed page: a reload frame or a patch on
// another base refetches, and a gone frame ends the stream for good.
func (m *Model) applyFrame(f *halyard.Frame) tea.Cmd {
	next, err := frame.ApplyFrame(m.confirmed, f)
	switch {
	case errors.Is(err, frame.ErrGone):
		m.gone = f.Gone
		m.stopStream()
		m.pick, m.menu, m.form = nil, nil, nil
		m.status = "This page is no longer available."
		return nil
	case err != nil:
		return m.reload()
	}
	m.setConfirmed(next)
	return nil
}

// takeFocus selects the focus an outcome asked for once it is on the page.
func (m *Model) takeFocus() {
	if m.wantFocus == "" || m.view == nil {
		return
	}
	if m.block(m.wantFocus) != nil || m.markup(m.wantFocus) != nil {
		m.focus, m.wantFocus = m.wantFocus, ""
	}
}

func (m *Model) stopStream() {
	if m.streamCancel != nil {
		m.streamCancel()
		m.streamCancel = nil
	}
}

// startStream (re)subscribes to the current page from the confirmed
// position. A goroutine feeds a channel that listen drains one message per
// command, so Update stays the only writer of the model's state.
func (m *Model) startStream() tea.Cmd {
	if !m.live || m.confirmed == nil || m.gone != nil {
		return nil
	}
	m.stopStream()
	ctx, cancel := context.WithCancel(m.ctx)
	m.streamCancel = cancel
	gen, path, pos := m.gen, m.confirmed.Path, m.confirmed.Position
	ch := make(chan tea.Msg, 8)
	go func() {
		err := m.c.Stream(ctx, path, pos, func(f *halyard.Frame) error {
			select {
			case ch <- frameMsg{gen, f}:
				return nil
			case <-ctx.Done():
				return ctx.Err()
			}
		})
		select {
		case ch <- streamEndMsg{gen, err}:
		case <-ctx.Done():
		}
		close(ch)
	}()
	return listen(ctx, ch)
}

func listen(ctx context.Context, ch <-chan tea.Msg) tea.Cmd {
	return func() tea.Msg {
		select {
		case msg, ok := <-ch:
			if !ok {
				return nil
			}
			if _, end := msg.(streamEndMsg); end {
				return msg
			}
			return batchMsg{msg, listen(ctx, ch)}
		case <-ctx.Done():
			return nil
		}
	}
}

type batchMsg struct {
	msg  tea.Msg
	next tea.Cmd
}

func (m *Model) handleBatch(b batchMsg) tea.Cmd {
	_, cmd := m.Update(b.msg)
	return tea.Batch(cmd, b.next)
}

func (m *Model) setConfirmed(p *halyard.Page) {
	m.confirmed = p
	m.recompute()
}

// recompute shows the confirmed page with the pending changes (core 7.3)
// and resolves the result.
func (m *Model) recompute() {
	if m.confirmed == nil {
		return
	}
	subs := make([]halyard.Submit, len(m.pending))
	for i, p := range m.pending {
		subs[i] = p.submit
	}
	v := vocab.Display(m.confirmed, subs)
	m.view = v
	m.res, m.viewErr = action.NewResolver(v)
	m.newer = major(v.Halyard) > major(halyard.Version)
	m.lens, m.lensCode = vocab.EffectiveLens(v, draws)
	// A page with an input block is drawn as the outline, so no lens hides
	// an input (core 6.5).
	if m.forceList || m.newer || m.res == nil || hasInput(v) {
		m.lens = ""
	}
	m.keepFocus()
}

// hasInput reports whether the page has an input block (core 6.5).
func hasInput(p *halyard.Page) bool {
	return slices.ContainsFunc(p.Blocks, func(b halyard.Block) bool { return b.Type == baseline.TypeInputV1 })
}

func major(v string) int {
	var n int
	_, _ = fmt.Sscanf(strings.SplitN(v, ".", 2)[0], "%d", &n)
	return n
}

// inFlight is a submit that has no outcome yet.
type inFlight struct {
	id     int
	submit halyard.Submit
}

func (m *Model) dropPending(id int) {
	m.pending = slices.DeleteFunc(m.pending, func(p inFlight) bool { return p.id == id })
}

func sanitizeMsg(msg tea.Msg) tea.Msg {
	switch x := msg.(type) {
	case shellMsg:
		sanitize(x.shell)
		x.err = scrubErr(x.err)
		return x
	case pageMsg:
		sanitize(x.page)
		x.err = scrubErr(x.err)
		return x
	case menuMsg:
		sanitize(x.page)
		x.err = scrubErr(x.err)
		return x
	case outcomeMsg:
		sanitize(x.out)
		x.err = scrubErr(x.err)
		return x
	case frameMsg:
		if x.frame != nil {
			f := *x.frame
			sanitize(&f)
			x.frame = &f
		}
		return x
	case streamEndMsg:
		x.err = scrubErr(x.err)
		return x
	}
	return msg
}
