package vocab

import (
	"encoding/json"
	"os"
	"testing"
)

func TestSharedInstants(t *testing.T) {
	raw, err := os.ReadFile("../../fixtures/dates/instants.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []struct {
		Value  string
		Millis *int64
	}
	if err = json.Unmarshal(raw, &cases); err != nil || len(cases) == 0 {
		t.Fatalf("reading instants: %v", err)
	}
	for _, c := range cases {
		t.Run(c.Value, func(t *testing.T) {
			got, date, err := parseTime(c.Value)
			if c.Millis == nil {
				if err == nil {
					t.Errorf("accepted %q", c.Value)
				}
			} else if err != nil || got.UnixMilli() != *c.Millis || date != (len(c.Value) == 10) {
				t.Errorf("got %v date=%v err=%v, want %d ms", got, date, err, *c.Millis)
			}
		})
	}
}
