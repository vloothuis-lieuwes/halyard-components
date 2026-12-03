package tui

import (
	"net/http/httptest"
	"slices"
	"testing"
	"time"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/client"
	"github.com/vloothuis-lieuwes/halyard/go/server"

	"github.com/vloothuis-lieuwes/halyard-components/go/demo"
)

func demoClient(t *testing.T) *client.Client {
	t.Helper()
	s, err := demo.New(&server.Hub{}, 1)
	if err != nil {
		t.Fatal(err)
	}
	h, err := demo.Handler(s)
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	c, err := client.New(srv.URL, srv.Client(), "")
	if err != nil {
		t.Fatal(err)
	}
	c.SetCaps(Caps())
	return c
}

func readyCard(t *testing.T, m *Model) string {
	t.Helper()
	lane, _ := m.res.Root().Find("lane:ready")
	if lane == nil {
		t.Fatal("no ready lane")
	}
	for _, n := range lane.Children {
		if n.Block != nil {
			return n.Block.ID
		}
	}
	t.Fatal("ready lane is empty")
	return ""
}

func dropOn(t *testing.T, m *Model, id, target string) {
	t.Helper()
	m.focus = id
	press(m, " ")
	if m.pick == nil || !slices.Contains(m.pick.targets, target) {
		t.Fatalf("%s cannot be dropped on %s: %+v", id, target, m.pick)
	}
	for m.pick.targets[m.pick.idx] != target {
		press(m, "right")
	}
	drain(m, press(m, "enter"))
}

func TestEndToEndAgainstDemo(t *testing.T) {
	c := demoClient(t)
	mover := load(t, c, "/board")
	watcher := load(t, c, "/board")
	stale := load(t, c, "/board")
	id := readyCard(t, mover)

	watcher.live = true
	listen := watcher.startStream()
	got := make(chan batchMsg, 1)
	go func() {
		if b, ok := listen().(batchMsg); ok {
			got <- b
		}
	}()
	time.Sleep(100 * time.Millisecond)

	dropOn(t, mover, id, "lane:planning")
	if laneOf(mover, id) != "lane:planning" || len(mover.problems) != 0 || len(mover.pending) != 0 {
		t.Fatalf("drop not stored: in %s, problems %v", laneOf(mover, id), mover.problems)
	}

	select {
	case b := <-got:
		watcher.Update(b.msg)
	case <-time.After(5 * time.Second):
		t.Fatal("no frame on the stream")
	}
	if laneOf(watcher, id) != "lane:planning" {
		t.Errorf("stream frame not applied: in %s", laneOf(watcher, id))
	}
	watcher.stopStream()

	dropOn(t, stale, id, "lane:blocked")
	if len(stale.problems) != 1 || stale.problems[0].Code != halyard.CodeStale {
		t.Fatalf("want a stale refusal, got %v", stale.problems)
	}
	if laneOf(stale, id) != "lane:planning" || len(stale.pending) != 0 {
		t.Errorf("refusal did not show the current page: in %s", laneOf(stale, id))
	}
}
