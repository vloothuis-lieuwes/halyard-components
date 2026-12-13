package tuilens

import (
	"context"
	"encoding/base64"
	"fmt"
	"io"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	tea "charm.land/bubbletea/v2"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
	"github.com/vloothuis-lieuwes/halyard/go/server"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

func TestRunCopy(t *testing.T) {
	var notice string
	run := func(p vocab.CopyV1) string {
		notice = ""
		cmd := runCopy(tui.ActionItem[vocab.CopyV1]{Props: p, Notice: func(s string) { notice = s }})
		if cmd == nil {
			return ""
		}
		return fmt.Sprint(cmd())
	}
	if got := run(vocab.CopyV1{Text: "echo hi\nrm x\n\x1b]52;c;eA==\x07", Path: "/p"}); got != "echo hi rm x ]52;c;eA==" {
		t.Errorf("sent %q", got)
	}
	if notice != "Sent to the terminal's clipboard: “echo hi rm x ]52;c;eA==”" {
		t.Errorf("notice %q", notice)
	}
	if got := run(vocab.CopyV1{Path: "/p"}); got != "" || notice != "" {
		t.Errorf("a path alone sent %q, notice %q", got, notice)
	}
	run(vocab.CopyV1{Text: strings.Repeat("é", 300) + "end"})
	if !strings.Contains(notice, "303 characters") || !strings.Contains(notice, "end”") || len([]rune(notice)) > 180 {
		t.Errorf("notice %q", notice)
	}
}

// The app lists copy@1 in its caps, offers the action in the page menu, and
// writes the text as base64 only.
func TestCopyInTheApp(t *testing.T) {
	a, ok := vocab.Copy("cp", "Copy number", vocab.CopyV1{Text: "TKT-12 secretless"})
	if !ok {
		t.Fatal("no action")
	}
	onlyPath, _ := vocab.Copy("link", "Copy link", vocab.CopyV1{Path: "/home"})
	p := &halyard.Page{Halyard: halyard.Version, Path: "/home", Title: "Home", Position: "p1",
		Blocks:  []halyard.Block{{ID: "b", Type: "halyard.text@1", Label: "Welcome"}},
		Actions: []halyard.Action{a, onlyPath}}
	h, err := server.Handler(onePage{p}, server.Options{Catalog: vocab.Catalog})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	defer srv.Close()

	r := tui.NewRenderers()
	Register(r, WithDisplay(testDisplay))
	if !r.Caps().Has(vocab.TypeCopyV1) {
		t.Fatalf("caps %v lack copy@1", r.Caps())
	}
	var out syncBuf
	in, keys := io.Pipe()
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() {
		done <- tui.Run(ctx, tui.Config{Server: srv.URL, Renderers: r, Start: p.Path, Options: []tea.ProgramOption{
			tea.WithOutput(&out), tea.WithInput(in), tea.WithWindowSize(100, 30), tea.WithoutSignals(),
		}})
	}()
	defer func() { cancel(); keys.Close(); <-done }()
	wait := func(want string) {
		t.Helper()
		for end := time.Now().Add(10 * time.Second); !strings.Contains(out.String(), want); time.Sleep(20 * time.Millisecond) {
			if time.Now().After(end) {
				t.Fatalf("no %q in the output:\n%q", want, out.String())
			}
		}
	}
	wait("Welcome")
	time.Sleep(600 * time.Millisecond) // an action runs only 500 ms after it appeared (core 6.1.4)
	io.WriteString(keys, "p")
	wait("Copy number")
	if strings.Contains(out.String(), "Copy link") {
		t.Error("an action with nothing to copy here is offered")
	}
	io.WriteString(keys, "\r")
	wait("\x1b]52;c;" + base64.StdEncoding.EncodeToString([]byte("TKT-12 secretless")))
	wait("clipboard")
}
