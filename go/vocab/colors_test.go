package vocab

import (
	"encoding/json"
	"testing"
)

func TestSlotOf(t *testing.T) {
	vals := []string{"a", "b", "c"}
	if s := SlotOf(vals, "b"); s.Slot != 2 || s.Of != 3 {
		t.Errorf("SlotOf b = %+v", s)
	}
	if s := SlotOf(vals, "x"); s.Slot != 0 || s.Of != 3 {
		t.Errorf("SlotOf x = %+v", s)
	}
	var many []string
	for i := range 14 {
		many = append(many, string(rune('a'+i)))
	}
	if s := SlotOf(many, "l"); s.Slot != 12 || s.Of != 12 {
		t.Errorf("12th = %+v", s)
	}
	if s := SlotOf(many, "m"); s.Slot != 0 || s.Of != 12 {
		t.Errorf("13th = %+v", s)
	}
	if s := Picked(7); s.Slot != 7 || s.Of != MaxSlots {
		t.Errorf("Picked 7 = %+v", s)
	}
	if s := Picked(13); s.Slot != 0 {
		t.Errorf("Picked 13 = %+v", s)
	}
}

func TestEffective(t *testing.T) {
	for _, c := range []struct {
		s    Swatch
		want int
	}{{Swatch{Slot: 1, Of: 1}, 1}, {Swatch{Slot: 12, Of: 12}, 12}, {Swatch{Slot: 2, Of: 0}, 0}, {Swatch{Slot: 13, Of: 12}, 0}, {Swatch{Slot: -1, Of: 3}, 0}, {Swatch{Slot: 5, Of: 13}, 0}, {Swatch{Slot: 7, Of: 3}, 7}} {
		if got := c.s.Effective(); got != c.want {
			t.Errorf("%+v.Effective() = %d, want %d", c.s, got, c.want)
		}
	}
	for _, c := range []struct {
		s    Scale
		want int
	}{{Scale{Step: 1, Of: 2}, 1}, {Scale{Step: 9, Of: 9}, 9}, {Scale{Step: 3, Of: 2}, 0}, {Scale{Step: 1, Of: 1}, 0}, {Scale{Step: 1, Of: 10}, 0}, {Scale{Step: 0, Of: 5}, 0}} {
		if got := c.s.Effective(); got != c.want {
			t.Errorf("%+v.Effective() = %d, want %d", c.s, got, c.want)
		}
	}
}

// A malformed swatch or scale never fails the block: bad members take
// their default (vocabulary 2.1).
func TestLenientDecode(t *testing.T) {
	var props map[string]any
	if err := json.Unmarshal([]byte(`{"looks":[{"key":"a","color":{"slot":2.5,"of":"3"},"tone":"attention","scale":{"step":-1,"of":99,"from":"purple"}}]}`), &props); err != nil {
		t.Fatal(err)
	}
	r, _, ok := DecodeLooksV1(props)
	if !ok {
		t.Fatal("looks failed to decode")
	}
	l := r.Looks[0]
	if l.Color == nil || l.Color.Slot != 0 || l.Color.Of != 0 || l.Tone != ToneNeutral || l.Scale == nil || l.Scale.From != ToneNeutral || l.Scale.Of != 99 {
		t.Errorf("look = %+v %+v %+v", l, l.Color, l.Scale)
	}
	if _, kind := LookOf(r.Looks, "a"); kind != LookColor {
		t.Errorf("kind = %q", kind)
	}
}

func TestLookOf(t *testing.T) {
	sw := Swatch{Slot: 1, Of: 2}
	sc := Scale{Step: 2, Of: 3, From: ToneSuccess, To: ToneDanger}
	looks := []Look{
		{Key: "a", Color: &sw, Tone: ToneWarning, Scale: &sc},
		{Key: "a", Color: &sw},
		{Key: "b", Color: &sw, Scale: &sc, Tone: ToneNeutral},
		{Key: "c", Color: &sw, Tone: "bogus"},
		{Key: "d", Tone: ToneNeutral},
	}
	for key, want := range map[string]string{"a": LookTone, "b": LookScale, "c": LookColor, "d": LookNone, "z": LookNone, "": LookNone} {
		if _, got := LookOf(looks, key); got != want {
			t.Errorf("LookOf %q = %q, want %q", key, got, want)
		}
	}
	var many []Look
	for range MaxLooks {
		many = append(many, Look{Key: "x"})
	}
	many = append(many, ToneLook("late", ToneDanger))
	if _, k := LookOf(many, "late"); k != LookNone {
		t.Error("an entry past the limit was read")
	}
}

func TestScaleLooks(t *testing.T) {
	ls := ScaleLooks("c", 5, ToneSuccess, ToneWarning, "red", []int{0, 3, 5})
	if len(ls) != 3 || ls[1].Scale.Step != 3 || ls[2].Scale.To != ToneNeutral || ls[0].Scale.Of != 5 {
		t.Errorf("ScaleLooks = %+v", ls)
	}
}

func TestChartForm(t *testing.T) {
	for _, c := range []struct {
		shows string
		n     int
		want  string
	}{{"compare", 3, ChartBars}, {"trend", 1, ChartLine}, {"parts", 1, ChartPie}, {"parts", 2, ChartStacked}, {"radar", 2, ChartBars}} {
		if got := ChartForm(c.shows, c.n); got != c.want {
			t.Errorf("ChartForm(%q, %d) = %q, want %q", c.shows, c.n, got, c.want)
		}
	}
}
