package tuilens

import (
	"context"
	"fmt"
	"io"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	tea "charm.land/bubbletea/v2"
	"charm.land/lipgloss/v2"
	"github.com/charmbracelet/x/ansi"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
	"github.com/vloothuis-lieuwes/halyard/go/domain/manifest"
	"github.com/vloothuis-lieuwes/halyard/go/server"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// cardItem is a card with the given props, on its back when back is set.
func cardItem(p vocab.FlashcardV1, back bool, width int) tui.Item[vocab.FlashcardV1] {
	return tui.Item[vocab.FlashcardV1]{Block: &halyard.Block{ID: "c", Type: vocab.TypeFlashcardV1, Label: "Card 7 of 20"},
		Props: p, Width: width, State: back}
}

// The card shows one side, within its width: the hint on the front only and
// the other side's text nowhere.
func TestFlashcardView(t *testing.T) {
	p := vocab.FlashcardV1{Front: "het **hart**", Back: "the *heart* " + strings.Repeat("long ", 30), Hint: "Think first"}
	for _, w := range []int{10, 24, 38, 60, 120} {
		for _, back := range []bool{false, true} {
			out := viewFlashcard(cardItem(p, back, w))
			lines := strings.Split(ansi.Strip(out), "\n")
			for _, l := range lines {
				if lipgloss.Width(l) != min(w, maxCard) {
					t.Fatalf("width %d: line of %d cells:\n%s", w, lipgloss.Width(l), ansi.Strip(out))
				}
			}
			if w < 38 {
				continue
			}
			all := strings.Join(lines, "\n")
			want, not := []string{"Card 7 of 20", "Front", "hart", "Think first", "Enter or Space: flip"}, []string{"heart", "Back"}
			if back {
				want, not = []string{"Card 7 of 20", "Back", "heart", "Enter or Space: flip"}, []string{"hart\n", "Think first", "Front"}
			}
			for _, s := range want {
				if !strings.Contains(all, s) {
					t.Errorf("width %d, back %t: no %q:\n%s", w, back, s, all)
				}
			}
			for _, s := range not {
				if strings.Contains(all, s) {
					t.Errorf("width %d, back %t: shows %q:\n%s", w, back, s, all)
				}
			}
		}
	}
	it := cardItem(p, false, 60)
	it.Titled = true
	if strings.Contains(viewFlashcard(it), "Card 7") {
		t.Error("a label that is on screen just above shows again")
	}
}

// A list keeps its shape in the middle of the card.
func TestFlashcardList(t *testing.T) {
	out := ansi.Strip(viewFlashcard(cardItem(vocab.FlashcardV1{Front: "- one\n- twenty-two"}, false, 40)))
	var at []int
	for _, l := range strings.Split(out, "\n") {
		if i := strings.Index(l, "•"); i >= 0 {
			at = append(at, i)
		}
	}
	if len(at) != 2 || at[0] != at[1] || at[0] < 10 {
		t.Errorf("bullets at %v:\n%s", at, out)
	}
}

// The state starts on the side the server names, and again when the
// content, the image or that side changes.
func TestFlashcardState(t *testing.T) {
	p := vocab.FlashcardV1{Front: "a", Back: "b", Image: "/i.png"}
	it := cardItem(p, false, 0)
	if flashcardControl.Start(it) != any(false) || flashcardControl.Start(cardItem(vocab.FlashcardV1{Flipped: true}, false, 0)) != any(true) {
		t.Error("wrong first side")
	}
	if flashcardControl.Key(it, "enter") != any(true) || flashcardControl.Key(cardItem(p, true, 0), "space") != any(false) {
		t.Error("a key does not flip")
	}
	if flashcardControl.Offers(it, nil) || !flashcardControl.Offers(cardItem(p, true, 0), nil) {
		t.Error("actions are for the back only")
	}
	same := flashcardControl.Reset(it)
	hint := p
	hint.Hint, hint.Alt = "x", "y"
	if flashcardControl.Reset(cardItem(hint, false, 0)) != same {
		t.Error("another hint starts the card again")
	}
	for _, q := range []vocab.FlashcardV1{{Front: "c", Back: "b", Image: "/i.png"}, {Front: "a", Back: "c", Image: "/i.png"},
		{Front: "a", Back: "b", Image: "/j.png"}, {Front: "a", Back: "b", Image: "/i.png", Flipped: true}, {Front: "a b", Image: "/i.png"}} {
		if flashcardControl.Reset(cardItem(q, false, 0)) == same {
			t.Errorf("%+v does not start again", q)
		}
	}
}

// No control, bidi or escape character of the server reaches the terminal,
// also not as a character reference.
func TestFlashcardCleans(t *testing.T) {
	evil := "x\x1b[2J\x1b]0;t\a\r\u202e\u2066\u009by"
	md := evil + "&#27;[3J&#x202E;&#13;z"
	b := &halyard.Block{ID: "c", Type: vocab.TypeFlashcardV1, Label: evil}
	for _, back := range []bool{false, true} {
		b.Props = vocab.FlashcardV1{Front: md, Back: md, Hint: evil, Image: "/a.png", Alt: evil, Flipped: back}.Encode()
		raw := &halyard.Page{Halyard: halyard.Version, Path: "/p", Position: "1", Blocks: []halyard.Block{*b}}
		r := tui.NewRenderers()
		Register(r, WithDisplay(testDisplay))
		// Cleaned by the app, and cleaned by the view alone.
		for _, blk := range []*halyard.Block{&tui.CleanPage(raw).Blocks[0], b} {
			out := r.DrawBlock(blk, 60, true)
			if !strings.Contains(ansi.Strip(out), "x") {
				t.Fatalf("no text:\n%s", out)
			}
			for _, bad := range []string{"\x1b[2J", "\x1b[3J", "\x1b]", "\a", "\r", "\u202e", "\u2066", "\u009b"} {
				if strings.Contains(out, bad) {
					t.Errorf("back %t: %q reaches the terminal: %q", back, bad, out)
				}
			}
		}
	}
}

// The back draws its image. Until it is there, or when the path may not be
// loaded, the alt text shows.
func TestFlashcardImage(t *testing.T) {
	face := func(p vocab.FlashcardV1, im imageDrawer) string {
		all := parseMarkdown(p.Back)
		return ansi.Strip(strings.Join(backFace(p, im, all, 40), "\n"))
	}
	im := &fakeImages{rows: 2}
	p := vocab.FlashcardV1{Back: "text ![b](/b.png)", Image: "/a.png", Alt: "A heart"}
	out := face(p, im)
	if strings.Count(out, "</a.png>") != 2 || !strings.Contains(out, "text") || strings.Contains(out, "A heart") {
		t.Errorf("image:\n%s", out)
	}
	if want := []string{"/a.png 40 2", "/b.png 40 2"}; !slices.Equal(im.asked, want) {
		t.Errorf("asked %q, want %q", im.asked, want)
	}
	if out := face(p, &fakeImages{}); !strings.Contains(out, "[image: A heart]") {
		t.Errorf("no alt text while the image is away:\n%s", out)
	}
	for _, bad := range []string{"https://x.example/a.png", "//x.example/a.png", "data:image/png;base64,eA=="} {
		im := &fakeImages{rows: 2}
		p := vocab.FlashcardV1{Back: "text", Image: bad, Alt: "A heart"}
		if out := face(p, im); len(im.asked) != 0 || !strings.Contains(out, "[image: A heart]") || strings.Contains(out, "example") {
			t.Errorf("%s: asked %q:\n%s", bad, im.asked, out)
		}
	}
	if out := face(vocab.FlashcardV1{Back: "text", Image: "/a.png"}, &fakeImages{}); strings.TrimSpace(out) != "text" {
		t.Errorf("a decorative image leaves a trace: %q", out)
	}
}

func TestCapsHaveFlashcard(t *testing.T) {
	r := tui.NewRenderers()
	Register(r, WithDisplay(testDisplay))
	if !r.Caps().Has("halyard-components.flashcard@1") {
		t.Fatal("caps miss flashcard@1")
	}
}

// deckText holds the front and the back of each card. The sides share no
// letter, as the terminal gets only the cells that change.
var deckText = []string{"aaaa", "bbbb", "cccc", "dddd", "eeee", "ffff"}

// deck serves cards one by one; a submit gives the next one, with the focus
// on it.
type deck struct {
	mu      sync.Mutex
	at      int
	submits []halyard.Submit
}

func (d *deck) page() *halyard.Page {
	id := fmt.Sprintf("card-%d", d.at)
	act := func(id, key string) halyard.Action {
		return halyard.Action{ID: id, Kind: halyard.KindSubmit, Label: "Do " + id, Key: key, Scope: halyard.Scope{Level: halyard.LevelBlock,
			Target: &halyard.Target{Selector: map[string]string{"type": vocab.TypeFlashcardV1}}}}
	}
	return &halyard.Page{Halyard: halyard.Version, Path: "/deck", Title: "Deck", Position: fmt.Sprintf("p%d", d.at),
		Blocks: []halyard.Block{{ID: id, Type: vocab.TypeFlashcardV1, Label: id, Class: "card",
			Props: vocab.FlashcardV1{Front: deckText[2*d.at-2], Back: deckText[2*d.at-1]}.Encode()}},
		Classes: map[string]halyard.Class{"card": {Actions: []string{"known", "unknown"}}},
		Actions: []halyard.Action{act("known", "w"), act("unknown", "n")}}
}

func (d *deck) Shell(context.Context) (*halyard.Shell, error) {
	return &halyard.Shell{Halyard: halyard.Version, Title: "Test", Home: "/deck", Lang: "nl"}, nil
}

func (d *deck) Page(context.Context, string, manifest.Caps) (*halyard.Page, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	return d.page(), nil
}

func (d *deck) Submit(_ context.Context, s *halyard.Submit, _ manifest.Caps) (*halyard.Outcome, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.submits = append(d.submits, *s)
	d.at++
	p := d.page()
	return &halyard.Outcome{Outcome: halyard.Stored, Focus: p.Blocks[0].ID, Frame: &halyard.Frame{Position: p.Position, Page: p}}, nil
}

// In the app: the grading keys are dead on the front, work on the back, and
// the next card has the focus and shows its front.
func TestFlashcardInTheApp(t *testing.T) {
	d := &deck{at: 1}
	h, err := server.Handler(d, server.Options{Catalog: vocab.Catalog})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	defer srv.Close()
	r := tui.NewRenderers()
	Register(r, WithDisplay(testDisplay))
	var out syncBuf
	in, keys := io.Pipe()
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() {
		done <- tui.Run(ctx, tui.Config{Server: srv.URL, Renderers: r, Options: []tea.ProgramOption{
			tea.WithOutput(&out), tea.WithInput(in), tea.WithWindowSize(40, 24), tea.WithoutSignals(),
		}})
	}()
	defer func() {
		cancel()
		keys.Close()
		<-done
	}()
	wait := func(what string, ok func() bool) {
		t.Helper()
		for deadline := time.Now().Add(10 * time.Second); !ok(); time.Sleep(10 * time.Millisecond) {
			if time.Now().After(deadline) {
				t.Fatalf("%s: %q", what, ansi.Strip(out.String()))
			}
		}
	}
	sees := func(s string) func() bool {
		return func() bool { return strings.Contains(ansi.Strip(out.String()), s) }
	}
	count := func() int { d.mu.Lock(); defer d.mu.Unlock(); return len(d.submits) }
	wait("front", sees("aaaa"))
	io.WriteString(keys, "wnw")
	io.WriteString(keys, " ")
	wait("back", sees("bbbb"))
	if count() != 0 {
		t.Fatalf("%d submits from the front", count())
	}
	io.WriteString(keys, "w")
	wait("graded", func() bool { return count() == 1 })
	wait("next card", sees("cccc"))
	if sees("dddd")() {
		t.Fatal("the next card shows its back")
	}
	io.WriteString(keys, "w\r")
	wait("next back", sees("dddd"))
	if count() != 1 {
		t.Fatalf("%d submits, want 1", count())
	}
	io.WriteString(keys, "n")
	wait("graded again", func() bool { return count() == 2 })
	if a, b := d.submits[0], d.submits[1]; a.Action != "known" || a.Subject != "card-1" || b.Action != "unknown" || b.Subject != "card-2" {
		t.Fatalf("submits %+v", d.submits)
	}
	if !sees("Voorkant")() || !sees("omdraaien")() {
		t.Error("the card is not in Dutch")
	}
}

// An order input is a list: the page's unknown and repeated values are left
// out, and a read-only one shows its order only.
func TestOrderInput(t *testing.T) {
	order := func(readonly bool) string {
		p := &halyard.Page{Halyard: halyard.Version, Path: "/home", Title: "Order", Position: "p1",
			Blocks: []halyard.Block{{ID: "q", Type: "halyard.input@1", Label: "Steps", Props: halyard.Props{"name": "q", "input": vocab.InputOrder,
				"value": "c, x,c", "readonly": readonly, "choices": []any{map[string]any{"value": "a", "label": "Alpha\x1b[2J\u202e"}, map[string]any{"value": "c", "label": "Gamma"}}}}},
			Markup:  []halyard.Markup{{ID: "f", Kind: "halyard.form@1", Label: "Answer", Start: "q", End: "q"}},
			Actions: []halyard.Action{{ID: "send", Kind: halyard.KindSubmit, Label: "Send", Form: "f", Scope: halyard.Scope{Level: halyard.LevelMarkup, Target: &halyard.Target{ID: "f"}}}}}
		h, err := server.Handler(onePage{p}, server.Options{Catalog: vocab.Catalog})
		if err != nil {
			t.Fatal(err)
		}
		srv := httptest.NewServer(h)
		defer srv.Close()
		r := tui.NewRenderers()
		Register(r, WithDisplay(testDisplay))
		var out syncBuf
		ctx, cancel := context.WithCancel(context.Background())
		done := make(chan error, 1)
		go func() {
			done <- tui.Run(ctx, tui.Config{Server: srv.URL, Renderers: r, Options: []tea.ProgramOption{
				tea.WithOutput(&out), tea.WithInput(nil), tea.WithWindowSize(60, 24), tea.WithoutSignals()}})
		}()
		for end := time.Now().Add(10 * time.Second); !strings.Contains(out.String(), "Gamma") && time.Now().Before(end); {
			time.Sleep(10 * time.Millisecond)
		}
		cancel()
		<-done
		if strings.Contains(out.String(), "\u202e") {
			t.Error("a bidi character reaches the terminal")
		}
		return ansi.Strip(out.String())
	}
	if out := order(false); !strings.Contains(out, "1. Gamma") || !strings.Contains(out, "·  Alpha") || strings.Contains(out, "2. ") {
		t.Errorf("order:\n%s", out)
	}
	if out := order(true); !strings.Contains(out, "1. Gamma") || strings.Contains(out, "Alpha") {
		t.Errorf("read-only:\n%s", out)
	}
}
