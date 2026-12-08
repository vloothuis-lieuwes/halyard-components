// Command gallery serves the halyard-components stories to every client,
// takes pictures of them in the terminal client and builds the gallery
// site. See README.md.
//
//	gallery serve [-addr 127.0.0.1:7747]
//	gallery tui [-out shots/tui] [-text tui] [-check]
//	gallery site -shots shots -out site [-baseline old-site] [-url https://…]
//	gallery baseline -url https://… -out baseline
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/vloothuis-lieuwes/halyard-components/go/tuilens"
)

// fixedNow is "today" in every picture, so timelines and calendars do
// not change from day to day.
var fixedNow = time.Date(2026, 12, 4, 12, 0, 0, 0, time.UTC)

func main() {
	log.SetFlags(0)
	log.SetPrefix("gallery: ")
	if len(os.Args) < 2 {
		usage()
	}
	var err error
	switch os.Args[1] {
	case "serve":
		err = cmdServe(os.Args[2:])
	case "tui":
		err = cmdTUI(os.Args[2:])
	case "site":
		err = cmdSite(os.Args[2:])
	case "baseline":
		err = cmdBaseline(os.Args[2:])
	default:
		usage()
	}
	if err != nil {
		log.Fatal(err)
	}
}

func usage() {
	fmt.Fprintln(os.Stderr, "usage: gallery serve|tui|site|baseline [flags]")
	os.Exit(2)
}

func cmdServe(args []string) error {
	fs := flag.NewFlagSet("serve", flag.ExitOnError)
	addr := fs.String("addr", "127.0.0.1:7747", "listen address; port 0 picks a free port")
	urlFile := fs.String("url-file", "", "write the server's base URL to this file once it listens")
	fixtures := fs.String("fixtures", "../fixtures", "fixture folder")
	fs.Parse(args)
	stories, err := loadStories(*fixtures)
	if err != nil {
		return err
	}
	h, err := newHandler(stories)
	if err != nil {
		return err
	}
	ln, err := net.Listen("tcp", *addr)
	if err != nil {
		return err
	}
	base := "http://" + ln.Addr().String()
	if *urlFile != "" {
		if err := os.WriteFile(*urlFile, []byte(base+"\n"), 0o644); err != nil {
			return err
		}
	}
	log.Printf("serving %d stories on %s", len(stories), base)
	log.Printf("  example app: %s/demo", base)
	log.Printf("  fixtures:    %s/fixtures", base)
	log.Printf("  stories:     %s/stories.json", base)
	srv := &http.Server{Handler: h, ReadHeaderTimeout: 10 * time.Second}
	return srv.Serve(ln)
}

func cmdTUI(args []string) error {
	fs := flag.NewFlagSet("tui", flag.ExitOnError)
	fixtures := fs.String("fixtures", "../fixtures", "fixture folder")
	out := fs.String("out", "shots/tui", "folder for the SVG pictures; empty for none")
	text := fs.String("text", "tui", "folder of the committed text screens")
	check := fs.Bool("check", false, "compare the text screens with -text instead of writing them")
	only := fs.String("only", "", "comma-separated story names; empty for all")
	fs.Parse(args)

	tuilens.Now = func() time.Time { return fixedNow }
	time.Local = time.UTC
	// The "e edit" key shows only when an editor is set; screens must not
	// depend on the machine.
	os.Unsetenv("VISUAL")
	os.Unsetenv("EDITOR")

	stories, err := loadStories(*fixtures)
	if err != nil {
		return err
	}
	if *only != "" {
		names := strings.Split(*only, ",")
		stories = slices.DeleteFunc(stories, func(s Story) bool { return !slices.Contains(names, s.Name) })
	}
	h, err := newHandler(stories)
	if err != nil {
		return err
	}
	srv := httptest.NewServer(h)
	defer srv.Close()

	for _, dir := range []string{*out, *text} {
		if dir != "" && !(*check && dir == *text) {
			if err := os.MkdirAll(dir, 0o755); err != nil {
				return err
			}
		}
	}
	var stale []string
	seen := map[string]bool{}
	for _, s := range stories {
		em, err := shootTUI(context.Background(), srv.URL, s)
		if err != nil {
			return fmt.Errorf("%s: %w", s.Name, err)
		}
		if *out != "" {
			if err := os.WriteFile(filepath.Join(*out, s.Name+".svg"), []byte(screenSVG(em)), 0o644); err != nil {
				return err
			}
		}
		name := s.Name + ".txt"
		seen[name] = true
		got := screenText(em)
		path := filepath.Join(*text, name)
		if *check {
			want, err := os.ReadFile(path)
			if err != nil || string(want) != got {
				stale = append(stale, name)
			}
			continue
		}
		if err := os.WriteFile(path, []byte(got), 0o644); err != nil {
			return err
		}
		log.Printf("tui %s", s.Name)
	}
	if *only == "" {
		files, _ := filepath.Glob(filepath.Join(*text, "*.txt"))
		for _, f := range files {
			if !seen[filepath.Base(f)] {
				if *check {
					stale = append(stale, filepath.Base(f)+" (no such story)")
				} else if err := os.Remove(f); err != nil {
					return err
				}
			}
		}
	}
	if len(stale) > 0 {
		return errors.New("TUI screens differ from gallery/" + *text + ": " + strings.Join(stale, ", ") +
			"\nrun `cd gallery && go run . tui` and commit the result")
	}
	return nil
}
