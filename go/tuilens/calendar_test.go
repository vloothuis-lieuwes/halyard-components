package tuilens

import (
	"encoding/json"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
)

// inZone runs the test with the app's time zone (the shell's timeZone)
// set to name, and the device's zone set to one far from it, which the
// calendar must not use.
func inZone(t *testing.T, name string) {
	t.Helper()
	loc, err := time.LoadLocation(name)
	if err != nil {
		t.Fatal(err)
	}
	onDevice(t, "Pacific/Kiritimati") // UTC+14
	z := zone
	zone = func() *time.Location { return loc }
	t.Cleanup(func() { zone = z })
}

// onDevice sets time.Local, which the calendar must not read directly.
// tui.Zone reads the device's zone once at start, so this does not move it.
func onDevice(t *testing.T, name string) {
	t.Helper()
	loc, err := time.LoadLocation(name)
	if err != nil {
		t.Fatal(err)
	}
	local := time.Local
	time.Local = loc
	t.Cleanup(func() { time.Local = local })
}

// calendarPage is the calendar fixture in view at anchor with extra bars
// spanning start to end.
func calendarPage(t *testing.T, view, anchor string, spans map[string][2]string) *halyard.Page {
	t.Helper()
	b, err := os.ReadFile("../../fixtures/calendar.json")
	if err != nil {
		t.Fatal(err)
	}
	var fx fixture
	if err := json.Unmarshal(b, &fx); err != nil {
		t.Fatal(err)
	}
	p := fx.Page
	p.Props = halyard.Props{"view": view, "anchor": anchor}
	for id, s := range spans {
		props := halyard.Props{"span": map[string]any{"start": s[0], "end": s[1]}}
		p.Blocks = append(p.Blocks, halyard.Block{ID: id, Type: "halyard-components.record@1", Label: id, Props: props})
	}
	return &p
}

// days answers the days the calendar shows the event id on.
func days(c *calendar, id string) []string {
	var out []string
	for d, evs := range c.byDay {
		for _, i := range evs {
			if c.events[i].id == id {
				out = append(out, d.Format(time.DateOnly))
			}
		}
	}
	// Map order is random; at most a few days.
	for i := range out {
		for j := i + 1; j < len(out); j++ {
			if out[j] < out[i] {
				out[i], out[j] = out[j], out[i]
			}
		}
	}
	return out
}

func clock(c *calendar, id string) string {
	for _, e := range c.events {
		if e.id == id {
			return e.clock
		}
	}
	return ""
}

func TestCalendarDaysInZone(t *testing.T) {
	spans := map[string][2]string{
		"LATE":     {"2026-12-05T22:30:00Z", "2026-12-05T23:45:00Z"}, // crosses midnight in Amsterdam
		"MIDNIGHT": {"2026-12-05T22:00:00Z", "2026-12-05T23:00:00Z"}, // ends at midnight in Amsterdam
	}
	cases := []struct {
		zone           string
		late, midnight []string
		clock          string
	}{
		{"Europe/Amsterdam", []string{"2026-12-05", "2026-12-06"}, []string{"2026-12-05"}, "23:30"},
		{"UTC", []string{"2026-12-05"}, []string{"2026-12-05"}, "22:30"},
		{"Asia/Tokyo", []string{"2026-12-06"}, []string{"2026-12-06"}, "07:30"},
	}
	for _, tc := range cases {
		t.Run(tc.zone, func(t *testing.T) {
			inZone(t, tc.zone)
			c := newHarness(t, calendarPage(t, "month", "2026-12-01", spans)).v.(*tabbed).inner.(*calendar)
			if got := days(c, "LATE"); strings.Join(got, " ") != strings.Join(tc.late, " ") {
				t.Errorf("LATE on %v, want %v", got, tc.late)
			}
			if got := days(c, "MIDNIGHT"); strings.Join(got, " ") != strings.Join(tc.midnight, " ") {
				t.Errorf("MIDNIGHT on %v, want %v", got, tc.midnight)
			}
			if got := clock(c, "LATE"); got != tc.clock {
				t.Errorf("LATE at %q, want %q", got, tc.clock)
			}
		})
	}
}

// Amsterdam changes to CET on the last Sunday of October (03:00 CEST is
// 02:00 CET) and to CEST on the last Sunday of March (02:00 CET is 03:00
// CEST). A fixed offset puts events near midnight on the wrong day.
func TestCalendarDSTInAmsterdam(t *testing.T) {
	inZone(t, "Europe/Amsterdam")
	cases := []struct {
		anchor, start, end, day, clock string
	}{
		{"2026-10-01", "2026-10-24T22:30:00Z", "2026-10-24T23:00:00Z", "2026-10-25", "00:30"}, // CEST
		{"2026-10-01", "2026-10-25T00:30:00Z", "2026-10-25T00:45:00Z", "2026-10-25", "02:30"}, // first 02:30
		{"2026-10-01", "2026-10-25T01:30:00Z", "2026-10-25T01:45:00Z", "2026-10-25", "02:30"}, // second 02:30
		{"2026-10-01", "2026-10-25T23:30:00Z", "2026-10-25T23:45:00Z", "2026-10-26", "00:30"}, // CET
		{"2027-03-01", "2027-03-27T23:30:00Z", "2027-03-27T23:45:00Z", "2027-03-28", "00:30"}, // CET
		{"2027-03-01", "2027-03-28T01:30:00Z", "2027-03-28T01:45:00Z", "2027-03-28", "03:30"}, // after the gap
		{"2027-03-01", "2027-03-28T22:30:00Z", "2027-03-28T22:45:00Z", "2027-03-29", "00:30"}, // CEST
	}
	for _, tc := range cases {
		c := newHarness(t, calendarPage(t, "month", tc.anchor, map[string][2]string{"E": {tc.start, tc.end}})).v.(*tabbed).inner.(*calendar)
		if got := days(c, "E"); len(got) != 1 || got[0] != tc.day {
			t.Errorf("%s on %v, want %s", tc.start, got, tc.day)
		}
		if got := clock(c, "E"); got != tc.clock {
			t.Errorf("%s at %q, want %q", tc.start, got, tc.clock)
		}
	}
}

func TestCalendarTodayInZone(t *testing.T) {
	now := Now
	Now = func() time.Time { return time.Date(2026, 12, 5, 23, 30, 0, 0, time.UTC) }
	t.Cleanup(func() { Now = now })
	for zone, want := range map[string]string{"Europe/Amsterdam": " 6 today", "America/New_York": " 5 today"} {
		t.Run(zone, func(t *testing.T) {
			inZone(t, zone)
			p := calendarPage(t, "week", "2026-12-03", nil)
			p.Props = halyard.Props{"view": "week"}
			h := newHarness(t, p)
			if got := h.v.(*tabbed).inner.(*calendar).anchor.Format(time.DateOnly); got != "2026-12-0"+want[1:2] {
				t.Errorf("anchor %s", got)
			}
			if out := h.view(120, 30); !strings.Contains(out, want) {
				t.Errorf("no %q in\n%s", want, out)
			}
		})
	}
}

func TestCalendarFallsBackToDeviceZone(t *testing.T) {
	// tui.Zone reads the device's zone from TZ once at start, so the test
	// runs itself again with TZ set.
	if os.Getenv("TUILENS_DEVICE_ZONE") == "" {
		cmd := exec.Command(os.Args[0], "-test.run=^TestCalendarFallsBackToDeviceZone$")
		cmd.Env = append(os.Environ(), "TUILENS_DEVICE_ZONE=1", "TZ=Asia/Tokyo")
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("%v\n%s", err, out)
		}
		return
	}
	spans := map[string][2]string{"LATE": {"2026-12-05T22:30:00Z", "2026-12-05T23:45:00Z"}}
	c := newHarness(t, calendarPage(t, "month", "2026-12-01", spans)).v.(*tabbed).inner.(*calendar)
	if got := days(c, "LATE"); len(got) != 1 || got[0] != "2026-12-06" {
		t.Errorf("LATE on %v, want 2026-12-06", got)
	}
}
