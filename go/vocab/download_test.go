package vocab

import (
	"strings"
	"testing"
)

func TestDownload(t *testing.T) {
	a, ok := Download("pdf", "PDF", DownloadV1{Path: "/export/D-1.pdf", Name: "../D\u202e-1.pdf"})
	if !ok || a.Kind != TypeDownloadV1 || a.Props["path"] != "/export/D-1.pdf" || a.Props["name"] != "D-1.pdf" {
		t.Fatalf("got %+v %v", a, ok)
	}
	if a, _ := Download("x", "X", DownloadV1{Path: "/f"}); a.Props["name"] != nil {
		t.Fatalf("an empty name is sent: %+v", a.Props)
	}
	for _, bad := range []string{"", "f", "//evil/f", "/\\evil", "/a\tb", "https://evil/f", "/f#x"} {
		if _, ok := Download("x", "X", DownloadV1{Path: bad}); ok {
			t.Errorf("path %q is offered", bad)
		}
	}
}

func TestFileName(t *testing.T) {
	for in, want := range map[string]string{
		"report.pdf":               "report.pdf",
		"a/b\\c:d.txt":             "d.txt",
		"rapport\u202efdp.exe":     "rapportfdp.exe",
		"a\u2028b\x00c\u200bd.odt": "abcd.odt",
		"..":                       "",
		" ":                        "",
		strings.Repeat("é", 300):   strings.Repeat("é", MaxFileName),
	} {
		if got := FileName(in); got != want {
			t.Errorf("FileName(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestChangesInput(t *testing.T) {
	b := ChangesInput("apply", "Apply", []Change{{Key: "a", Label: "A"}, {Key: "a", Label: "Again"}, {Label: "No key"}, {Key: "b", Label: "B"}})
	if b.Props["name"] != "apply" || b.Props["input"] != "multichoice" {
		t.Fatalf("props %+v", b.Props)
	}
	if got := b.Props["values"].([]any); len(got) != 2 || got[0] != "a" || got[1] != "b" {
		t.Fatalf("values %v", got)
	}
	if got := b.Props["choices"].([]any); len(got) != 2 {
		t.Fatalf("choices %v", got)
	}
}
