// Command halyard-tui is the Halyard terminal client with every lens and type
// of the halyard-components vocabulary. It works with any Halyard server
// that uses this vocabulary, including the gallery.
//
//	halyard-tui -server http://127.0.0.1:7747/fixtures
//
// A bearer token, when the server needs one, is read from HALYARD_TOKEN.
// -palette safe, or HALYARD_PALETTE=safe, draws recognition colours and
// scales in the colour vision palette. -images=false leaves images as
// their alt text.
package main

import (
	"context"
	"flag"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"os/signal"

	"github.com/vloothuis-lieuwes/halyard/go/client/tui"

	"github.com/vloothuis-lieuwes/halyard-components/go/tuilens"
)

func main() {
	server := flag.String("server", "http://127.0.0.1:7747/fixtures", "base URL of the Halyard binding")
	insecure := flag.Bool("insecure", false, "allow plain http to a host that is not loopback")
	logPath := flag.String("log", "", "write type names of unsupported types to this file")
	start := flag.String("open", "", "page path to open first, instead of the home page")
	pal := flag.String("palette", "", "palette of recognition colours: standard or safe (default from "+tuilens.PaletteEnv+")")
	images := flag.Bool("images", true, "draw images; with -images=false their alt text stays, for example for a screen reader")
	flag.Parse()

	var opts []tuilens.Option
	if *pal != "" {
		n, err := tuilens.ParsePalette(*pal)
		if err != nil {
			fmt.Fprintln(os.Stderr, "halyard-tui:", err)
			os.Exit(2)
		}
		opts = append(opts, tuilens.WithPalette(n))
	}
	r := tui.NewRenderers()
	tuilens.Register(r, opts...)
	if *logPath != "" {
		f, err := os.OpenFile(*logPath, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0o600)
		if err != nil {
			fmt.Fprintln(os.Stderr, "halyard-tui:", err)
			os.Exit(1)
		}
		defer f.Close()
		r.SetLogger(slog.New(slog.NewTextHandler(f, nil)))
	}
	hc := tui.HTTPClient()
	if u, err := url.Parse(*server); err == nil && u.Host != "" {
		// Servers that guard against cross-site requests check Origin; a
		// terminal client is its own origin's client.
		hc.Transport = originTransport{next: hc.Transport, origin: u.Scheme + "://" + u.Host}
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	err := tui.Run(ctx, tui.Config{
		Server:    *server,
		Token:     os.Getenv("HALYARD_TOKEN"),
		Renderers: r,
		Insecure:  *insecure,
		HTTP:      hc,
		Start:     *start,
		NoImages:  !*images,
	})
	if err != nil {
		fmt.Fprintln(os.Stderr, "halyard-tui:", err)
		os.Exit(1)
	}
}

type originTransport struct {
	next   http.RoundTripper
	origin string
}

func (t originTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	if req.Header.Get("Origin") == "" {
		req = req.Clone(req.Context())
		req.Header.Set("Origin", t.origin)
	}
	return t.next.RoundTrip(req)
}
