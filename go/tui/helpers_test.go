package tui

import (
	"context"
	"encoding/json"
	"os"
	"sync"
	"testing"

	tea "github.com/charmbracelet/bubbletea"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client"
	"github.com/vloothuis-lieuwes/halyard/go/domain/page"
)

type fake struct {
	mu      sync.Mutex
	pages   map[string]*halyard.Page
	fetched []string
	submits []*halyard.Submit
	answer  func(*halyard.Submit) *halyard.Outcome
	frames  chan *halyard.Frame
	// menuDown makes the menu page fail to load.
	menuDown bool
}

func newFake(pages ...*halyard.Page) *fake {
	f := &fake{pages: map[string]*halyard.Page{}, frames: make(chan *halyard.Frame, 4)}
	for _, p := range pages {
		f.pages[p.Path] = p
	}
	return f
}

func (f *fake) Shell(context.Context) (*halyard.Shell, error) {
	return &halyard.Shell{Halyard: "2.0", Title: "T", Menu: "/_menu"}, nil
}

// fakeMenu is the fake's menu page: entries Board and Item.
var fakeMenu = &halyard.Page{Halyard: "2.0", Path: "/_menu", Title: "Menu", Position: "m",
	Blocks: []halyard.Block{{ID: "board", Type: "halyard.entry@1", Label: "Board"}, {ID: "item", Type: "halyard.entry@1", Label: "Item"}},
	Actions: []halyard.Action{
		{ID: "go-board", Kind: halyard.KindOpen, Label: "Board", To: "/board", Scope: halyard.Scope{Level: halyard.LevelBlock, Target: &halyard.Target{ID: "board"}}},
		{ID: "go-item", Kind: halyard.KindOpen, Label: "Item", To: "/item/T-1", Scope: halyard.Scope{Level: halyard.LevelBlock, Target: &halyard.Target{ID: "item"}}},
	}}

func (f *fake) Page(_ context.Context, path string) (*halyard.Page, error) {
	if path == fakeMenu.Path {
		f.mu.Lock()
		down := f.menuDown
		f.mu.Unlock()
		if down {
			return nil, &client.ProblemError{Status: 503, Problem: halyard.Problem{Code: halyard.CodeUnavailable}}
		}
		return page.Clone(fakeMenu), nil
	}
	f.mu.Lock()
	defer f.mu.Unlock()
	f.fetched = append(f.fetched, path)
	p, ok := f.pages[path]
	if !ok {
		return nil, &client.ProblemError{Status: 404, Problem: halyard.Problem{Code: halyard.CodeNotFound}}
	}
	return page.Clone(p), nil
}

func (f *fake) Submit(_ context.Context, s *halyard.Submit) (*halyard.Outcome, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.submits = append(f.submits, s)
	if f.answer == nil {
		return &halyard.Outcome{Outcome: halyard.Stored}, nil
	}
	return f.answer(s), nil
}

func (f *fake) Stream(ctx context.Context, _, _ string, fn func(*halyard.Frame) error) error {
	for {
		select {
		case fr := <-f.frames:
			if err := fn(fr); err != nil {
				return err
			}
		case <-ctx.Done():
			return ctx.Err()
		}
	}
}

func (f *fake) lastSubmit(t *testing.T) *halyard.Submit {
	t.Helper()
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(f.submits) == 0 {
		t.Fatal("nothing submitted")
	}
	return f.submits[len(f.submits)-1]
}

func fixture(t *testing.T, name string) *halyard.Page {
	t.Helper()
	raw, err := os.ReadFile("../../fixtures/" + name + ".json")
	if err != nil {
		t.Fatal(err)
	}
	var fx struct {
		Page halyard.Page `json:"page"`
	}
	if err := json.Unmarshal(raw, &fx); err != nil {
		t.Fatal(err)
	}
	return &fx.Page
}

// load builds a model on c with streams off and runs its start-up.
func load(t *testing.T, c Client, path string) *Model {
	t.Helper()
	m, err := New(c, path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(m.Close)
	m.live = false
	m.width, m.height = 140, 40
	drain(m, m.Init())
	if m.view == nil {
		t.Fatalf("page %s did not load: %v", path, m.loadErr)
	}
	return m
}

// drain runs commands synchronously and feeds their messages back.
func drain(m *Model, cmd tea.Cmd) {
	queue := []tea.Cmd{cmd}
	for len(queue) > 0 {
		c := queue[0]
		queue = queue[1:]
		if c == nil {
			continue
		}
		switch msg := c().(type) {
		case nil:
		case tea.BatchMsg:
			queue = append(queue, msg...)
		default:
			_, next := m.Update(msg)
			queue = append(queue, next)
		}
	}
}

func keyMsg(k string) tea.KeyMsg {
	types := map[string]tea.KeyType{"enter": tea.KeyEnter, "esc": tea.KeyEsc, "up": tea.KeyUp, "down": tea.KeyDown,
		"left": tea.KeyLeft, "right": tea.KeyRight, "tab": tea.KeyTab, "shift+tab": tea.KeyShiftTab,
		"backspace": tea.KeyBackspace, " ": tea.KeySpace, "ctrl+r": tea.KeyCtrlR}
	if kt, ok := types[k]; ok {
		return tea.KeyMsg{Type: kt}
	}
	return tea.KeyMsg{Type: tea.KeyRunes, Runes: []rune(k)}
}

// press sends keys without running the commands they return, so a test
// can look at the optimistic state; it returns the last command.
func press(m *Model, keys ...string) tea.Cmd {
	var cmd tea.Cmd
	for _, k := range keys {
		_, cmd = m.Update(keyMsg(k))
	}
	return cmd
}

// type keys and run every command they return.
func typeKeys(m *Model, keys ...string) {
	for _, k := range keys {
		drain(m, press(m, k))
	}
}

func laneOf(m *Model, id string) string {
	return m.parentOf(id)
}
