package main

import (
	"bytes"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"html/template"
	"image"
	"image/color"
	"image/png"
	"io/fs"
	"log"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"
)

//go:embed site.html
var siteFiles embed.FS

// clients in the order the site shows them, with the file type of their
// shots.
var clients = []struct{ Name, Label, Ext string }{
	{"web", "Web", ".png"},
	{"macos", "macOS", ".png"},
	{"ios", "iOS", ".png"},
	{"tui", "Terminal", ".svg"},
}

// siteManifest describes a built site, so a later build can compare with it.
type siteManifest struct {
	// Env holds each client's toolchain description (its shots/<client>/ENV).
	Env map[string]string `json:"env"`
	// Shots maps "<client>/<story>" to the SHA-256 of the file.
	Shots map[string]string `json:"shots"`
}

// Shot states against the baseline.
const (
	stateSame    = ""
	stateNew     = "new"
	stateChanged = "changed"
)

type shotView struct {
	Client, Label, Src, Base, Diff, State string
	Pixels                                int
	Tall                                  bool
}

type storyView struct {
	Story
	Shots   []shotView
	Changed bool
}

type groupView struct {
	Name    string
	Stories []storyView
}

type siteView struct {
	Clients   []string
	Title     string
	Built     string
	Baseline  bool
	Changed   int
	Total     int
	Groups    []groupView
	EnvChange []string
	Missing   []string
}

func cmdSite(args []string) error {
	fset := flag.NewFlagSet("site", flag.ExitOnError)
	fixtures := fset.String("fixtures", "../fixtures", "fixture folder")
	shots := fset.String("shots", "shots", "folder with a subfolder of shots per client")
	out := fset.String("out", "site", "output folder; it is replaced")
	baseline := fset.String("baseline", "", "an earlier site to compare with")
	url := fset.String("url", "", "public URL of the site, for links in changes.md")
	title := fset.String("title", "halyard-components gallery", "page title")
	fset.Parse(args)

	stories, err := loadStories(*fixtures)
	if err != nil {
		return err
	}
	if err := os.RemoveAll(*out); err != nil {
		return err
	}
	var base *siteManifest
	if *baseline != "" {
		b, err := os.ReadFile(filepath.Join(*baseline, "manifest.json"))
		switch {
		case err == nil:
			base = &siteManifest{}
			if err := json.Unmarshal(b, base); err != nil {
				return fmt.Errorf("baseline manifest: %w", err)
			}
		case errors.Is(err, fs.ErrNotExist):
			log.Printf("no baseline manifest in %s; nothing to compare", *baseline)
		default:
			return err
		}
	}

	man := siteManifest{Env: map[string]string{}, Shots: map[string]string{}}
	view := siteView{Clients: clientNames(), Title: *title, Built: time.Now().UTC().Format("2006-01-02 15:04 UTC"), Baseline: base != nil}
	for _, c := range clients {
		if env, err := os.ReadFile(filepath.Join(*shots, c.Name, "ENV")); err == nil {
			man.Env[c.Name] = strings.TrimSpace(string(env))
			if base != nil && base.Env[c.Name] != "" && base.Env[c.Name] != man.Env[c.Name] {
				view.EnvChange = append(view.EnvChange, c.Label)
			}
		}
	}

	groups := map[string]*groupView{}
	for _, s := range stories {
		sv := storyView{Story: s}
		for _, c := range clients {
			rel := filepath.Join(c.Name, s.Name+c.Ext)
			data, err := os.ReadFile(filepath.Join(*shots, rel))
			if errors.Is(err, fs.ErrNotExist) {
				view.Missing = append(view.Missing, c.Name+"/"+s.Name)
				continue
			} else if err != nil {
				return err
			}
			if err := write(filepath.Join(*out, "shots", rel), data); err != nil {
				return err
			}
			key := c.Name + "/" + s.Name
			man.Shots[key] = digest(data)
			shot := shotView{Client: c.Name, Label: c.Label, Src: "shots/" + filepath.ToSlash(rel), Tall: c.Name == "ios"}
			if base != nil {
				if err := compare(&shot, base, key, rel, data, *baseline, *out); err != nil {
					return fmt.Errorf("%s: %w", key, err)
				}
				if shot.State != stateSame {
					sv.Changed = true
					view.Changed++
				}
			}
			view.Total++
			sv.Shots = append(sv.Shots, shot)
		}
		g := groups[s.Group]
		if g == nil {
			g = &groupView{Name: s.Group}
			groups[s.Group] = g
		}
		g.Stories = append(g.Stories, sv)
	}
	if base != nil {
		for key := range base.Shots {
			if _, ok := man.Shots[key]; !ok && !slices.Contains(view.Missing, key) {
				view.Missing = append(view.Missing, key)
			}
		}
	}
	slices.Sort(view.Missing)
	for _, name := range groupOrder {
		if g := groups[name]; g != nil {
			view.Groups = append(view.Groups, *g)
		}
	}

	tmpl, err := template.ParseFS(siteFiles, "site.html")
	if err != nil {
		return err
	}
	var page bytes.Buffer
	if err := tmpl.Execute(&page, view); err != nil {
		return err
	}
	if err := write(filepath.Join(*out, "index.html"), page.Bytes()); err != nil {
		return err
	}
	mb, err := json.MarshalIndent(man, "", "  ")
	if err != nil {
		return err
	}
	if err := write(filepath.Join(*out, "manifest.json"), mb); err != nil {
		return err
	}
	if err := write(filepath.Join(*out, ".nojekyll"), nil); err != nil {
		return err
	}
	changes := changesMarkdown(view, strings.TrimRight(*url, "/"))
	if err := write(filepath.Join(*out, "changes.md"), []byte(changes)); err != nil {
		return err
	}
	log.Printf("site: %d shots, %d changed, %d missing → %s", view.Total, view.Changed, len(view.Missing), *out)
	return nil
}

// compare sets shot's state against the baseline and copies the old shot
// and a diff picture into the site when it changed.
func compare(shot *shotView, base *siteManifest, key, rel string, data []byte, baseDir, out string) error {
	old, ok := base.Shots[key]
	if !ok {
		shot.State = stateNew
		return nil
	}
	if old == digest(data) {
		return nil
	}
	prev, err := os.ReadFile(filepath.Join(baseDir, "shots", rel))
	if err != nil {
		return fmt.Errorf("baseline shot: %w", err)
	}
	if strings.HasSuffix(rel, ".png") {
		diff, n, err := pixelDiff(prev, data)
		if err != nil {
			return err
		}
		if n == 0 {
			return nil // within tolerance
		}
		shot.Pixels = n
		if diff != nil {
			d := filepath.Join("diff", strings.TrimSuffix(rel, ".png")+".png")
			if err := write(filepath.Join(out, d), diff); err != nil {
				return err
			}
			shot.Diff = filepath.ToSlash(d)
		}
	}
	b := filepath.Join("base", rel)
	if err := write(filepath.Join(out, b), prev); err != nil {
		return err
	}
	shot.Base = filepath.ToSlash(b)
	shot.State = stateChanged
	return nil
}

// tolerance is the largest difference of one colour channel (0-255) that
// still counts as the same pixel, for anti-aliasing noise.
const tolerance = 24

// pixelDiff counts the pixels of a and b that differ beyond tolerance and
// draws them red over a faded copy of b. Pictures of different sizes
// differ in every pixel and get no picture.
func pixelDiff(a, b []byte) ([]byte, int, error) {
	ia, err := png.Decode(bytes.NewReader(a))
	if err != nil {
		return nil, 0, fmt.Errorf("baseline: %w", err)
	}
	ib, err := png.Decode(bytes.NewReader(b))
	if err != nil {
		return nil, 0, err
	}
	r := ib.Bounds()
	if ia.Bounds().Size() != r.Size() {
		return nil, r.Dx() * r.Dy(), nil
	}
	oa := ia.Bounds().Min
	out := image.NewNRGBA(r)
	n := 0
	for y := r.Min.Y; y < r.Max.Y; y++ {
		for x := r.Min.X; x < r.Max.X; x++ {
			cb := color.NRGBAModel.Convert(ib.At(x, y)).(color.NRGBA)
			ca := color.NRGBAModel.Convert(ia.At(x-r.Min.X+oa.X, y-r.Min.Y+oa.Y)).(color.NRGBA)
			if far(ca.R, cb.R) || far(ca.G, cb.G) || far(ca.B, cb.B) || far(ca.A, cb.A) {
				n++
				out.SetNRGBA(x, y, color.NRGBA{R: 230, G: 0, B: 60, A: 255})
				continue
			}
			g := uint8((int(cb.R) + int(cb.G) + int(cb.B)) / 3)
			g = 255 - (255-g)/4 // faded
			out.SetNRGBA(x, y, color.NRGBA{R: g, G: g, B: g, A: 255})
		}
	}
	if n == 0 {
		return nil, 0, nil
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, out); err != nil {
		return nil, 0, err
	}
	return buf.Bytes(), n, nil
}

func far(a, b uint8) bool {
	d := int(a) - int(b)
	return d > tolerance || d < -tolerance
}

// changesMarkdown lists the changed shots for a job summary.
func changesMarkdown(v siteView, url string) string {
	var b strings.Builder
	b.WriteString("## Gallery\n\n")
	if !v.Baseline {
		fmt.Fprintf(&b, "%d shots. No baseline to compare with.\n", v.Total)
	} else if v.Changed == 0 {
		fmt.Fprintf(&b, "No visual changes in %d shots.\n", v.Total)
	} else {
		fmt.Fprintf(&b, "%d of %d shots changed.\n\n| Story | Client | Change |\n|---|---|---|\n", v.Changed, v.Total)
		for _, g := range v.Groups {
			for _, s := range g.Stories {
				for _, sh := range s.Shots {
					if sh.State == stateSame {
						continue
					}
					what := sh.State
					if sh.Pixels > 0 {
						what = fmt.Sprintf("%s, %d px", what, sh.Pixels)
					}
					name := "`" + s.Name + "`"
					if url != "" {
						name = fmt.Sprintf("[%s](%s/#%s)", s.Name, url, s.Name)
					}
					fmt.Fprintf(&b, "| %s | %s | %s |\n", name, sh.Label, what)
				}
			}
		}
	}
	if len(v.EnvChange) > 0 {
		fmt.Fprintf(&b, "\nThe toolchain changed for %s since the baseline, so some changes may come from it.\n",
			strings.Join(v.EnvChange, ", "))
	}
	if len(v.Missing) > 0 {
		fmt.Fprintf(&b, "\nMissing shots: %s\n", strings.Join(v.Missing, ", "))
	}
	return b.String()
}

func digest(b []byte) string {
	s := sha256.Sum256(b)
	return hex.EncodeToString(s[:])
}

func write(path string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	return os.WriteFile(path, data, 0o644)
}

func clientNames() []string {
	var out []string
	for _, c := range clients {
		out = append(out, c.Name)
	}
	return out
}
