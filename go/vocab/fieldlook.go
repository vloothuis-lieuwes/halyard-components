package vocab

import (
	"net/url"
	"strings"
	"unicode"
)

// Limits of field links and tags (vocabulary sections 2 and 13).
const (
	// MaxFieldLinks is the number of fieldLinks entries a client reads.
	MaxFieldLinks = 50
	// MaxFieldTags is the number of fieldTags entries a client reads.
	MaxFieldTags = 200
	// MaxHref is the longest href a field link may have.
	MaxHref = 2048
	// MaxShownTags is the number of tags a field may have and still be
	// drawn as tags; a field with more is drawn as its value text.
	MaxShownTags = 5
)

// Field link kinds returned by FieldLinkKind.
const (
	LinkNone = ""
	LinkWeb  = "web"
	LinkMail = "mail"
)

// FieldLinkKind reports how href may be used as a field link (vocabulary
// 2): LinkWeb for an http or https URL with a host, LinkMail for a mailto
// URL, and LinkNone for anything else. An href that is too long or holds
// white space, control or format characters is LinkNone, because the
// address the user sees could then differ from the one that opens.
func FieldLinkKind(href string) string {
	if href == "" || len(href) > MaxHref {
		return LinkNone
	}
	for _, r := range href {
		if unicode.IsSpace(r) || unicode.IsControl(r) || unicode.In(r, unicode.Cf) || r == unicode.ReplacementChar {
			return LinkNone
		}
	}
	lower := strings.ToLower(href)
	switch {
	case strings.HasPrefix(lower, "http://"), strings.HasPrefix(lower, "https://"):
		u, err := url.Parse(href)
		if err != nil || u.Host == "" || u.Hostname() == "" {
			return LinkNone
		}
		return LinkWeb
	case strings.HasPrefix(lower, "mailto:"):
		if len(href) == len("mailto:") {
			return LinkNone
		}
		if _, err := url.Parse(href); err != nil {
			return LinkNone
		}
		return LinkMail
	}
	return LinkNone
}

// FieldLink returns the allowed href of the first entry for field key in
// links, and its kind. It returns LinkNone when the field has no entry or
// the first entry's href is not allowed. Entries after MaxFieldLinks are
// ignored.
func FieldLink(links []Fieldlink, key string) (href, kind string) {
	if key == "" {
		return "", LinkNone
	}
	for i, l := range links {
		if i == MaxFieldLinks {
			break
		}
		if l.Field == key {
			k := FieldLinkKind(l.Href)
			if k == LinkNone {
				return "", LinkNone
			}
			return l.Href, k
		}
	}
	return "", LinkNone
}

// FieldTags returns the tags of field key, in order, without those with an
// empty label. It returns nil when the field has none or more than
// MaxShownTags: the client then draws the value text. Entries after
// MaxFieldTags are ignored.
func FieldTags(tags []Fieldtag, key string) []Fieldtag {
	if key == "" {
		return nil
	}
	var out []Fieldtag
	for i, t := range tags {
		if i == MaxFieldTags {
			break
		}
		if t.Field == key && t.Label != "" {
			out = append(out, t)
		}
	}
	if len(out) > MaxShownTags {
		return nil
	}
	return out
}
