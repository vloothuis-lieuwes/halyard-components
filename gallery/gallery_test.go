package main

import (
	"bytes"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

func testStories(t *testing.T) []Story {
	t.Helper()
	s, err := loadStories("../fixtures")
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func TestStories(t *testing.T) {
	seen := map[string]bool{}
	groups := map[string]int{}
	for _, s := range testStories(t) {
		if !storyName.MatchString(s.Name) || seen[s.Name] {
			t.Errorf("bad or duplicate name %q", s.Name)
		}
		seen[s.Name] = true
		groups[s.Group]++
		if (s.Check == "ok") != (s.Group != groupShape) {
			t.Errorf("%s: check %q in group %q", s.Name, s.Check, s.Group)
		}
	}
	for _, g := range groupOrder {
		if groups[g] == 0 {
			t.Errorf("no stories in %q", g)
		}
	}
}

// Every story's first page loads from its own server, and the list is
// served.
func TestServerServesEveryStory(t *testing.T) {
	stories := testStories(t)
	h, err := newHandler(stories)
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	defer srv.Close()
	for _, s := range stories {
		req, _ := http.NewRequest("GET", srv.URL+s.Base+"/page?path="+urlQuery(s.Path), nil)
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		var p struct{ Path string }
		json.NewDecoder(resp.Body).Decode(&p)
		resp.Body.Close()
		if resp.StatusCode != 200 || p.Path != s.Path {
			t.Errorf("%s: HTTP %d, path %q", s.Name, resp.StatusCode, p.Path)
		}
	}
	resp, err := http.Get(srv.URL + "/stories.json")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	var list []Story
	if err := json.NewDecoder(resp.Body).Decode(&list); err != nil || len(list) != len(stories) {
		t.Fatalf("stories.json: %v, %d stories", err, len(list))
	}
}

func urlQuery(s string) string {
	return strings.NewReplacer("%", "%25", "&", "%26", "?", "%3F", "=", "%3D").Replace(s)
}

func pngOf(t *testing.T, c color.Color, changed int) []byte {
	img := image.NewNRGBA(image.Rect(0, 0, 10, 10))
	for i := range 100 {
		img.Set(i%10, i/10, c)
	}
	for i := range changed {
		img.Set(i%10, i/10, color.Black)
	}
	var b bytes.Buffer
	if err := png.Encode(&b, img); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func TestPixelDiff(t *testing.T) {
	white := color.NRGBA{255, 255, 255, 255}
	near := color.NRGBA{250, 250, 250, 255}
	if _, n, _ := pixelDiff(pngOf(t, white, 0), pngOf(t, near, 0)); n != 0 {
		t.Errorf("noise counted: %d", n)
	}
	if d, n, _ := pixelDiff(pngOf(t, white, 0), pngOf(t, white, 3)); n != 3 || d == nil {
		t.Errorf("changed = %d", n)
	}
}

// A site built against a baseline marks a changed shot and a new one.
func TestSiteMarksChanges(t *testing.T) {
	dir := t.TempDir()
	shots := filepath.Join(dir, "shots")
	put := func(root, rel string, data []byte) {
		if err := write(filepath.Join(root, rel), data); err != nil {
			t.Fatal(err)
		}
	}
	white := color.NRGBA{255, 255, 255, 255}
	put(shots, "macos/board.png", pngOf(t, white, 0))
	put(shots, "tui/board.svg", []byte("<svg>a</svg>"))
	base := filepath.Join(dir, "base")
	if err := cmdSite([]string{"-fixtures", "../fixtures", "-shots", shots, "-out", base}); err != nil {
		t.Fatal(err)
	}
	put(shots, "macos/board.png", pngOf(t, white, 5))
	put(shots, "tui/table.svg", []byte("<svg>b</svg>"))
	out := filepath.Join(dir, "out")
	if err := cmdSite([]string{"-fixtures", "../fixtures", "-shots", shots, "-out", out, "-baseline", base}); err != nil {
		t.Fatal(err)
	}
	md, _ := os.ReadFile(filepath.Join(out, "changes.md"))
	for _, want := range []string{"2 of 3 shots changed", "| `board` | macOS | changed, 5 px |", "| `table` | Terminal | new |"} {
		if !strings.Contains(string(md), want) {
			t.Errorf("changes.md lacks %q:\n%s", want, md)
		}
	}
	for _, f := range []string{"index.html", "base/macos/board.png", "diff/macos/board.png", ".nojekyll"} {
		if _, err := os.Stat(filepath.Join(out, f)); err != nil {
			t.Error(err)
		}
	}
}

// The baseline is only fetched over HTTPS, and shot keys cannot leave the
// output folder.
func TestBaselineGuards(t *testing.T) {
	if err := cmdBaseline([]string{"-url", "http://example.invalid"}); err == nil {
		t.Error("plain http accepted")
	}
	for _, key := range []string{"web/../x", "../web/x", "web/a/b", "other/x", "web/X"} {
		if shotKey.MatchString(key) {
			t.Errorf("key %q accepted", key)
		}
	}
}

// Every gallery app story has a row in INVENTORY.md, and every row there
// has a story.
func TestInventoryListsEveryWidgetStory(t *testing.T) {
	b, err := os.ReadFile("INVENTORY.md")
	if err != nil {
		t.Fatal(err)
	}
	rows := map[string]bool{}
	for _, m := range regexp.MustCompile("(?m)^\\| .* \\| `(w-[a-z0-9-]+)` \\|$").FindAllStringSubmatch(string(b), -1) {
		rows[m[1]] = true
	}
	stories := map[string]bool{}
	for _, s := range testStories(t) {
		if s.Status == "" || s.Name == "w-index" {
			continue
		}
		stories[s.Name] = true
		if !rows[s.Name] {
			t.Errorf("%s: no row in INVENTORY.md", s.Name)
		}
	}
	for n := range rows {
		if !stories[n] {
			t.Errorf("INVENTORY.md: row %s has no fixture", n)
		}
	}
	if len(stories) == 0 {
		t.Error("no gallery app stories")
	}
}

// A gallery app story's other pages are served on its base and under
// /widgets; a submit on a page with an outcome gets it, any other is
// refused.
func TestStoryMorePages(t *testing.T) {
	h, err := newHandler(testStories(t))
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(h)
	defer srv.Close()
	get := func(base, path string) map[string]any {
		resp, err := http.Get(srv.URL + base + "/page?path=" + urlQuery(path))
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		var p map[string]any
		if resp.StatusCode != 200 || json.NewDecoder(resp.Body).Decode(&p) != nil {
			t.Fatalf("%s%s: HTTP %d", base, path, resp.StatusCode)
		}
		return p
	}
	for _, base := range []string{"/story/w-input-mention", widgetBase} {
		p := get(base, "/w/input-mention/pick?q=tk")
		b, _ := json.Marshal(p["blocks"])
		if !strings.Contains(string(b), `"insert":"`+"`TKT-9`"+`"`) {
			t.Errorf("%s: source blocks lost insert: %s", base, b)
		}
	}
	post := func(base, body string) map[string]any {
		resp, err := http.Post(srv.URL+base+"/submit", "application/json", strings.NewReader(body))
		if err != nil {
			t.Fatal(err)
		}
		defer resp.Body.Close()
		var o map[string]any
		if err := json.NewDecoder(resp.Body).Decode(&o); err != nil {
			t.Fatalf("submit: HTTP %d: %v", resp.StatusCode, err)
		}
		return o
	}
	base := "/story/w-input-relation-create"
	o := post(base, `{"path":"/w/input-relation-create/new?q=web","position":"p1","action":"create","values":{"title":"Website relaunch"}}`)
	// Without nav@1 in the caps the server drops dismiss (10.1).
	if c, _ := o["choice"].(map[string]any); o["outcome"] != "stored" || c["value"] != "EPC-7" {
		t.Errorf("create page: %v", o)
	}
	if o := post(base, `{"path":"/w/input-relation-create","position":"p1","action":"save","values":{"epic":"EPC-2"}}`); o["outcome"] != "refused" {
		t.Errorf("story page: %v", o)
	}
}

// A story's click selectors reach stories.json; an empty one is refused.
func TestStoryClicks(t *testing.T) {
	var fly *Story
	for _, s := range testStories(t) {
		if s.Name == "w-nav-flyout" {
			fly = &s
		}
	}
	if fly == nil || len(fly.Click) != 2 {
		t.Fatalf("w-nav-flyout clicks: %+v", fly)
	}
	b, err := json.Marshal(fly)
	if err != nil || !strings.Contains(string(b), `"click":[`) {
		t.Fatalf("stories.json entry %s: %v", b, err)
	}

	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "widgets"), 0o755); err != nil {
		t.Fatal(err)
	}
	src, err := os.ReadFile("../fixtures/widgets/nav-flyout.json")
	if err != nil {
		t.Fatal(err)
	}
	var fx map[string]any
	if err := json.Unmarshal(src, &fx); err != nil {
		t.Fatal(err)
	}
	fx["click"] = []string{" "}
	bad, _ := json.Marshal(fx)
	if err := os.WriteFile(filepath.Join(dir, "widgets", "nav-flyout.json"), bad, 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := loadWidgets(dir); err == nil || !strings.Contains(err.Error(), "empty click selector") {
		t.Fatalf("empty selector: %v", err)
	}
}
