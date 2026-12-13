package tuilens

import (
	"fmt"
	"slices"
	"strings"
	"testing"

	"github.com/charmbracelet/x/ansi"
	halyard "github.com/vloothuis-lieuwes/halyard/go"
)

// fakeImages draws each image as rows of its path, and logs what is asked.
type fakeImages struct {
	rows  int
	bytes int // of one row, when set
	asked []string
}

func (f *fakeImages) Draw(path string, width, share int) ([]string, bool) {
	f.asked = append(f.asked, fmt.Sprintf("%s %d %d", path, width, share))
	if f.rows == 0 {
		return nil, false
	}
	row := "\x1b[48;2;1;2;3m<" + path + ">\x1b[m"
	if f.bytes > 0 {
		row = strings.Repeat("\x1b[m", f.bytes/3)
	}
	return slices.Repeat([]string{row}, f.rows), true
}

func imageText(src string, im imageDrawer) []string {
	out := strings.Split(ansi.Strip(strings.Join(markedMarkdown(src, nil, 40, im), "\n")), "\n")
	for i := range out {
		out[i] = strings.TrimRight(out[i], " ")
	}
	return out
}

// An image takes the place of its alt text; the text around it stays, and
// the indent of a list or quotation goes on.
func TestMarkdownImages(t *testing.T) {
	cases := []struct {
		name, src string
		want      []string
	}{
		{"alone", "![fig](/a.svg)", []string{"</a.svg>", "</a.svg>"}},
		{"in a sentence", "See ![fig](/a.svg) and *this*.", []string{"See", "</a.svg>", "</a.svg>", "and this."}},
		{"two", "![a](/a.svg) ![b](/b.svg)", []string{"</a.svg>", "</a.svg>", "</b.svg>", "</b.svg>"}},
		{"list", "- one ![a](/a.svg) two", []string{"• one", "  </a.svg>", "  </a.svg>", "  two"}},
		{"first in a list", "- ![a](/a.svg)", []string{"• </a.svg>", "  </a.svg>"}},
		{"table", "| a |\n|---|\n| ![x](/a.svg) |", nil},
	}
	for _, c := range cases {
		got := imageText(c.src, &fakeImages{rows: 2})
		if c.want == nil {
			if all := strings.Join(got, "\n"); !strings.Contains(all, "[image: x]") {
				t.Errorf("%s: no alt text in %q", c.name, all)
			}
			continue
		}
		if !slices.Equal(got, c.want) {
			t.Errorf("%s:\n got %q\nwant %q", c.name, got, c.want)
		}
	}
}

// Only server paths are asked for, with the width inside the indent and
// the number of images in the text.
func TestMarkdownImagePaths(t *testing.T) {
	im := &fakeImages{rows: 1}
	src := "![1](/a.svg?x=1&amp;y=2)\n\n> ![2](/b.svg)\n\n"
	for _, bad := range []string{"https://x.example/i.png", "//x.example/i.png", "data:image/png;base64,eA==", "javascript:alert(1)",
		"i.png", "file:///etc/passwd", "/a&#x9b;b.png", "/a%20b/../c d", `/\x.example/i.png`, "/" + strings.Repeat("x", 3000)} {
		src += "![bad](<" + bad + ">)\n\n"
	}
	out := imageText(src, im)
	if want := []string{"/a.svg?x=1&y=2 40 2", "/b.svg 38 2"}; !slices.Equal(im.asked, want) {
		t.Errorf("asked for %q, want %q", im.asked, want)
	}
	if n := strings.Count(strings.Join(out, "\n"), "[image: bad]"); n != 10 {
		t.Errorf("%d of 10 refused images show their alt text:\n%s", n, strings.Join(out, "\n"))
	}
}

// Without a drawing the text is the same as without images: while it
// loads, when it failed, and for a view that has none.
func TestMarkdownImageNotReady(t *testing.T) {
	src := "See ![a chart](/c.png) and [x](/y)."
	want := markdown(src, 40)
	if got := markedMarkdown(src, nil, 40, &fakeImages{}); !slices.Equal(got, want) {
		t.Errorf("got %q, want %q", got, want)
	}
	if !strings.Contains(ansi.Strip(strings.Join(want, " ")), "[image: a chart]") {
		t.Errorf("no alt text: %q", want)
	}
}

// The drawings of one text stay under the limit of a row; the rest keep
// their alt text.
func TestMarkdownImagesAreLimited(t *testing.T) {
	src := strings.Repeat("![a](/a.png)\n\n", 10)
	out := strings.Join(markedMarkdown(src, nil, 80, &fakeImages{rows: 20, bytes: 1000}), "\n")
	if len(out) > maxImageText+4096 || strings.Count(out, "[image: a]") != 8 {
		t.Errorf("%d bytes, %d alt texts", len(out), strings.Count(out, "[image: a]"))
	}
}

// Marks stay on their text beside an image.
func TestMarkdownImageKeepsMarks(t *testing.T) {
	src := "one ![a](/a.svg) two"
	i := strings.Index(src, "two")
	lines := markedMarkdown(src, []halyard.Mark{mk(i, i+3)}, 40, &fakeImages{rows: 1})
	last := lines[len(lines)-1]
	if ansi.Strip(last) == last || strings.TrimSpace(ansi.Strip(last)) != "two" {
		t.Errorf("no mark on %q", last)
	}
}
