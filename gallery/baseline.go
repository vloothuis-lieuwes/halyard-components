package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log"
	"net/http"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

// shotKey is "<client>/<story>" in a site manifest.
var shotKey = regexp.MustCompile(`^(web|macos|ios|tui)/[a-z0-9-]+$`)

// maxShot caps the size of one downloaded shot.
const maxShot = 20 << 20

// cmdBaseline downloads a published site's manifest and shots, so a build
// can compare with it. A site without a manifest is no error: there is
// nothing to compare with yet.
func cmdBaseline(args []string) error {
	fset := flag.NewFlagSet("baseline", flag.ExitOnError)
	url := fset.String("url", "", "URL of the published site")
	out := fset.String("out", "baseline", "output folder")
	fset.Parse(args)
	if !strings.HasPrefix(*url, "https://") {
		return fmt.Errorf("baseline: -url must be https")
	}
	base := strings.TrimRight(*url, "/")
	hc := &http.Client{Timeout: 60 * time.Second}

	body, status, err := get(hc, base+"/manifest.json")
	if err != nil {
		return err
	}
	if status == http.StatusNotFound {
		log.Printf("baseline: no manifest at %s; nothing to compare with", base)
		return nil
	}
	if status != http.StatusOK {
		return fmt.Errorf("baseline: manifest: HTTP %d", status)
	}
	var man siteManifest
	if err := json.Unmarshal(body, &man); err != nil {
		return fmt.Errorf("baseline: manifest: %w", err)
	}
	ext := map[string]string{}
	for _, c := range clients {
		ext[c.Name] = c.Ext
	}
	for key, sum := range man.Shots {
		if !shotKey.MatchString(key) {
			return fmt.Errorf("baseline: bad shot key %q", key)
		}
		rel := key + ext[strings.Split(key, "/")[0]]
		data, status, err := get(hc, base+"/shots/"+rel)
		if err != nil {
			return err
		}
		if status != http.StatusOK || digest(data) != sum {
			// The site may be mid-deploy; leave this shot out of the comparison.
			log.Printf("baseline: skipping %s (HTTP %d or hash mismatch)", key, status)
			delete(man.Shots, key)
			continue
		}
		if err := write(filepath.Join(*out, "shots", filepath.FromSlash(rel)), data); err != nil {
			return err
		}
	}
	mb, err := json.Marshal(man)
	if err != nil {
		return err
	}
	log.Printf("baseline: %d shots from %s", len(man.Shots), base)
	return write(filepath.Join(*out, "manifest.json"), mb)
}

func get(hc *http.Client, url string) ([]byte, int, error) {
	resp, err := hc.Get(url)
	if err != nil {
		return nil, 0, err
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(io.LimitReader(resp.Body, maxShot+1))
	if err != nil {
		return nil, 0, err
	}
	if len(b) > maxShot {
		return nil, 0, fmt.Errorf("baseline: %s is larger than %d bytes", url, maxShot)
	}
	return b, resp.StatusCode, nil
}
