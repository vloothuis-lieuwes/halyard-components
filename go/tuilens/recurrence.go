package tuilens

import (
	"errors"
	"regexp"
	"strings"
	"time"

	"github.com/vloothuis-lieuwes/halyard/go/client/tui"
	"github.com/vloothuis-lieuwes/halyard/go/domain/baseline"
)

var ruleLine = regexp.MustCompile("^(?:DTSTART:([0-9]{8})T000000Z\\r?\\n)?(?:RRULE:)?([^\\r\\n]+)$")
var ruleInterval = regexp.MustCompile("^[1-9][0-9]{0,8}$")
var ruleDay = regexp.MustCompile("^(?:[1-9]|[12][0-9]|3[01])$")
var ruleMonth = regexp.MustCompile("^(?:[1-9]|1[012])$")
var ruleWeek = regexp.MustCompile("^(MO|TU|WE|TH|FR|SA|SU)(,(MO|TU|WE|TH|FR|SA|SU))*$")

func parseRecurrence(raw string) map[string]string {
	r := map[string]string{}
	if raw == "" {
		return r
	}
	parts := ruleLine.FindStringSubmatch(raw)
	if parts == nil {
		return nil
	}
	if parts[1] != "" {
		date, err := time.Parse("20060102", parts[1])
		if err != nil {
			return nil
		}
		r["start"] = date.Format(time.DateOnly)
	}
	for _, part := range strings.Split(parts[2], ";") {
		k, v, ok := strings.Cut(part, "=")
		if !ok || v == "" || r[k] != "" {
			return nil
		}
		switch k {
		case "FREQ":
			if v != "DAILY" && v != "WEEKLY" && v != "MONTHLY" && v != "YEARLY" {
				return nil
			}
		case "INTERVAL":
			if !ruleInterval.MatchString(v) {
				return nil
			}
		case "BYDAY":
			if !ruleWeek.MatchString(v) {
				return nil
			}
		case "BYMONTH":
			if !ruleMonth.MatchString(v) {
				return nil
			}
		case "BYMONTHDAY":
			if !ruleDay.MatchString(v) {
				return nil
			}
		default:
			return nil
		}
		r[k] = v
	}
	freq := r["FREQ"]
	if freq == "" || freq != "WEEKLY" && r["BYDAY"] != "" || freq != "YEARLY" && r["BYMONTH"] != "" || freq != "MONTHLY" && freq != "YEARLY" && r["BYMONTHDAY"] != "" {
		return nil
	}
	return r
}

func recurrenceEditor(format, raw string) *tui.FormatEditor {
	if format != "x-rrule" {
		return nil
	}
	r := parseRecurrence(raw)
	if r == nil {
		return nil
	}
	editor := &tui.FormatEditor{Encode: encodeRecurrence}
	add := func(key, label, typ string, choices ...string) {
		props := baseline.InputV1{Name: key, Input: typ, Value: r[key]}
		for _, v := range choices {
			props.Choices = append(props.Choices, baseline.Choice{Label: v, Value: v})
		}
		if typ == "multichoice" && r[key] != "" {
			props.Values = strings.Split(r[key], ",")
		}
		editor.Fields = append(editor.Fields, tui.FormatField{Label: label, Props: props})
	}
	add("FREQ", "Repeat", "choice", "DAILY", "WEEKLY", "MONTHLY", "YEARLY")
	add("INTERVAL", "Interval", "text")
	add("start", "Start (YYYY-MM-DD)", "text")
	add("BYDAY", "Weekly days", "multichoice", "MO", "TU", "WE", "TH", "FR", "SA", "SU")
	add("BYMONTH", "Yearly month", "text")
	add("BYMONTHDAY", "Day of month", "text")
	return editor
}

func encodeRecurrence(v map[string]any) (string, error) {
	get := func(key string) string { s, _ := v[key].(string); return s }
	freq := get("FREQ")
	if freq == "" {
		return "", nil
	}
	var rule string
	if start := get("start"); start != "" {
		day, err := time.Parse(time.DateOnly, start)
		if err != nil {
			return "", errors.New("use YYYY-MM-DD for the start date")
		}
		rule = "DTSTART:" + day.Format("20060102") + "T000000Z\n"
	}
	rule += "FREQ=" + freq
	if n := get("INTERVAL"); n != "" && n != "1" {
		if !ruleInterval.MatchString(n) || get("start") == "" {
			return "", errors.New("enter a positive interval and start date")
		}
		rule += ";INTERVAL=" + n
	}
	if days, ok := v["BYDAY"].([]any); freq == "WEEKLY" && ok && len(days) > 0 {
		var names []string
		for _, day := range days {
			if s, ok := day.(string); ok {
				names = append(names, s)
			}
		}
		rule += ";BYDAY=" + strings.Join(names, ",")
	}
	if month := get("BYMONTH"); month != "" && freq == "YEARLY" {
		if !ruleMonth.MatchString(month) {
			return "", errors.New("month must be 1–12")
		}
		rule += ";BYMONTH=" + month
	}
	if day := get("BYMONTHDAY"); day != "" && (freq == "MONTHLY" || freq == "YEARLY") {
		if !ruleDay.MatchString(day) {
			return "", errors.New("day must be 1–31")
		}
		rule += ";BYMONTHDAY=" + day
	}
	return rule, nil
}
