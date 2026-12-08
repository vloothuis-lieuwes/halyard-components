package vocab

import (
	"strings"
	"testing"
)

func TestFieldLinkKind(t *testing.T) {
	cases := map[string]string{
		"https://acme.example":                    LinkWeb,
		"http://acme.example/a?b=c#d":             LinkWeb,
		"HTTPS://acme.example":                    LinkWeb,
		"mailto:info@acme.example":                LinkMail,
		"MailTo:info@acme.example":                LinkMail,
		"":                                        LinkNone,
		"mailto:":                                 LinkNone,
		"javascript:alert(1)":                     LinkNone,
		"JaVaScRiPt:alert(1)":                     LinkNone,
		"data:text/html,<script>":                 LinkNone,
		"vbscript:msgbox":                         LinkNone,
		"file:///etc/passwd":                      LinkNone,
		"//evil.example":                          LinkNone,
		"/w/value-url":                            LinkNone,
		"acme.example":                            LinkNone,
		"https:acme.example":                      LinkNone,
		"https://":                                LinkNone,
		"https:///path":                           LinkNone,
		" https://acme.example":                   LinkNone,
		"https://acme.example/a b":                LinkNone,
		"https://acme.example/\u202egnp":          LinkNone,
		"https://acme.example/\x00":               LinkNone,
		"https://acme.example/\u2028":             LinkNone,
		"https://acme.example/\u200b":             LinkNone,
		"mailto:a@b.example\nBcc:x@y":             LinkNone,
		"https://acme.example/%zz":                LinkNone,
		"https://" + strings.Repeat("a", MaxHref): LinkNone,
	}
	for href, want := range cases {
		if got := FieldLinkKind(href); got != want {
			t.Errorf("FieldLinkKind(%q) = %q, want %q", href, got, want)
		}
	}
}

func TestFieldLink(t *testing.T) {
	links := []Fieldlink{
		{Field: "site", Href: "https://acme.example"},
		{Field: "site", Href: "https://second.example"},
		{Field: "bad", Href: "javascript:alert(1)"},
		{Field: "bad", Href: "https://acme.example"},
	}
	if h, k := FieldLink(links, "site"); h != "https://acme.example" || k != LinkWeb {
		t.Errorf("site: %q %q", h, k)
	}
	// The first entry counts, even when it is not allowed.
	if h, k := FieldLink(links, "bad"); h != "" || k != LinkNone {
		t.Errorf("bad: %q %q", h, k)
	}
	if _, k := FieldLink(links, ""); k != LinkNone {
		t.Errorf("empty key: %q", k)
	}
	var many []Fieldlink
	for range MaxFieldLinks {
		many = append(many, Fieldlink{Field: "x", Href: "javascript:x"})
	}
	many[0].Field = "y"
	many = append(many, Fieldlink{Field: "late", Href: "https://acme.example"})
	if _, k := FieldLink(many, "late"); k != LinkNone {
		t.Errorf("an entry past the limit was read")
	}
}

func TestFieldTags(t *testing.T) {
	tags := []Fieldtag{
		{Field: "labels", Label: "auth", Color: &Swatch{Slot: 1, Of: 2}},
		{Field: "labels", Label: ""},
		{Field: "other", Label: "x"},
		{Field: "labels", Label: "regression", Color: &Swatch{Slot: 2, Of: 2}},
	}
	got := FieldTags(tags, "labels")
	if len(got) != 2 || got[0].Label != "auth" || got[1].Label != "regression" {
		t.Errorf("FieldTags = %+v", got)
	}
	var six []Fieldtag
	for range MaxShownTags + 1 {
		six = append(six, Fieldtag{Field: "f", Label: "t"})
	}
	if FieldTags(six, "f") != nil {
		t.Errorf("more than %d tags should draw the value text", MaxShownTags)
	}
	if FieldTags(six[:MaxShownTags], "f") == nil {
		t.Errorf("%d tags should draw as tags", MaxShownTags)
	}
	if FieldTags(tags, "") != nil {
		t.Errorf("empty key matched")
	}
}

func TestThumbPath(t *testing.T) {
	ok := []string{"/files/DOC-8/floor.png", "/f?x=1", "/a\\b"}
	for _, p := range ok {
		if got := ThumbPath(p); got != p {
			t.Errorf("ThumbPath(%q) = %q", p, got)
		}
	}
	bad := []string{
		"", "files/a.png", "//evil.example/a.png", "/\\evil.example/a.png",
		"http://evil.example/a.png", "https://evil.example/a.png", "data:image/png;base64,AAAA",
		"javascript:alert(1)", "/\t/evil.example", "/a\nb", "/a b", "/a‮gnp.exe", "/a\u0085",
		"/" + strings.Repeat("a", MaxThumb),
	}
	for _, p := range bad {
		if got := ThumbPath(p); got != "" {
			t.Errorf("ThumbPath(%q) = %q, want refused", p, got)
		}
	}
}
