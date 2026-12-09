package tuilens

import (
	"bytes"
	"context"
	"io"
	"log/slog"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	tea "charm.land/bubbletea/v2"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
	"github.com/vloothuis-lieuwes/halyard/go/domain/manifest"
	"github.com/vloothuis-lieuwes/halyard/go/server"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// onePage serves one page and refuses submits.
type onePage struct{ p *halyard.Page }

func (o onePage) Shell(context.Context) (*halyard.Shell, error) {
	return &halyard.Shell{Halyard: halyard.Version, Title: "Test", Home: o.p.Path}, nil
}

func (o onePage) Page(_ context.Context, path string, _ manifest.Caps) (*halyard.Page, error) {
	if path != o.p.Path {
		return nil, server.ErrNotFound
	}
	c := *o.p
	return &c, nil
}

func (o onePage) Submit(context.Context, *halyard.Submit, manifest.Caps) (*halyard.Outcome, error) {
	return &halyard.Outcome{Outcome: halyard.Refused}, nil
}

// syncBuf is a log buffer the app and the test share.
type syncBuf struct {
	mu sync.Mutex
	b  bytes.Buffer
}

func (s *syncBuf) Write(p []byte) (int, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.b.Write(p)
}

func (s *syncBuf) String() string {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.b.String()
}

// flyout@1 is an overlay region (vocabulary 17): the app drops an entry
// of it with a path, as core does only for overlay placement. Pages and
// transient are not visible outside core.
func TestFlyoutIsAnOverlay(t *testing.T) {
	p := &halyard.Page{Halyard: halyard.Version, Path: "/home", Title: "Home", Position: "p1",
		Blocks: []halyard.Block{{ID: "b", Type: "halyard.text@1", Label: "Welcome"}},
		Regions: []halyard.Region{
			{ID: "detail", Type: vocab.TypeInspectorV1, Path: "/home"},
			{ID: "fly", Type: vocab.TypeFlyoutV1, Path: "/home"},
		}}
	h, err := server.Handler(onePage{p}, server.Options{Catalog: vocab.Catalog})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	defer srv.Close()

	var logs syncBuf
	r := tui.NewRenderers()
	Register(r, WithDisplay(testDisplay))
	r.SetLogger(slog.New(slog.NewTextHandler(&logs, nil)))
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() {
		done <- tui.Run(ctx, tui.Config{Server: srv.URL, Renderers: r, Start: p.Path, Options: []tea.ProgramOption{
			tea.WithOutput(io.Discard), tea.WithInput(nil), tea.WithWindowSize(100, 30), tea.WithoutSignals(),
		}})
	}()
	deadline := time.Now().Add(10 * time.Second)
	for !strings.Contains(logs.String(), "overlay region with a path") && time.Now().Before(deadline) {
		time.Sleep(20 * time.Millisecond)
	}
	cancel()
	<-done
	out := logs.String()
	if !strings.Contains(out, "overlay region with a path") || !strings.Contains(out, "flyout@1") {
		t.Fatalf("flyout entry with a path was not dropped as an overlay; log:\n%s", out)
	}
	if strings.Count(out, "overlay region with a path") != strings.Count(out, "flyout@1") {
		t.Fatalf("another region was dropped:\n%s", out)
	}
}
