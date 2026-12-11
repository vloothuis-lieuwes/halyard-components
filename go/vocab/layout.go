package vocab

import "math"

// SizeClass is a layout size class (vocabulary 16), smallest first.
type SizeClass int

// The size classes.
const (
	Slim SizeClass = iota
	Compact
	Medium
	Expanded
	Wide
)

// ClassNames are the wire names of the size classes, smallest first.
var ClassNames = [...]string{"slim", "compact", "medium", "expanded", "wide"}

var (
	pxCuts      = [...]int{360, 600, 840, 1200}
	columnCuts  = [...]int{45, 75, 105, 150}
	minCellPx   = 160
	minCellCols = 20
)

// ClassOfColumns returns the class of an area that is width terminal
// columns wide.
func ClassOfColumns(width int) SizeClass { return classOf(width, columnCuts) }

// ClassOfPixels returns the class of an area that is width CSS px or dp wide.
func ClassOfPixels(width int) SizeClass { return classOf(width, pxCuts) }

func classOf(width int, cuts [4]int) SizeClass {
	c := Slim
	for _, cut := range cuts {
		if width < cut {
			break
		}
		c++
	}
	return c
}

// ResolveClass returns the value of raw for class c: raw itself when it is
// a valid plain value, else, from an object per class, the largest class
// sent at or below c, else the smallest sent. Unknown names and values
// that fail valid are ignored. ok is false when nothing applies.
func ResolveClass[T any](raw any, c SizeClass, valid func(any) (T, bool)) (v T, ok bool) {
	if v, ok := valid(raw); ok {
		return v, true
	}
	obj, isObj := raw.(map[string]any)
	if !isObj {
		return v, false
	}
	var sent [len(ClassNames)]*T
	for i, name := range ClassNames {
		if x, has := obj[name]; has {
			if y, good := valid(x); good {
				sent[i] = &y
			}
		}
	}
	for i := int(c); i >= 0; i-- {
		if sent[i] != nil {
			return *sent[i], true
		}
	}
	for _, s := range sent {
		if s != nil {
			return *s, true
		}
	}
	return v, false
}

// Count reports whether v is a layout count or weight: an integer from 1
// to 12.
func Count(v any) (int, bool) {
	var f float64
	switch x := v.(type) {
	case float64:
		f = x
	case int:
		f = float64(x)
	case int64:
		f = float64(x)
	default:
		return 0, false
	}
	if f != math.Trunc(f) || f < 1 || f > 12 {
		return 0, false
	}
	return int(f), true
}

// Axis reports whether v is a direction, "row" or "column".
func Axis(v any) (string, bool) {
	s, ok := v.(string)
	return s, ok && (s == "row" || s == "column")
}

// CountFor returns the count of raw for class c, or 1 when nothing applies.
func CountFor(raw any, c SizeClass) int {
	if n, ok := ResolveClass(raw, c, Count); ok {
		return n
	}
	return 1
}

// GridColumns returns the columns a grid that is width terminal columns
// wide draws: its cols for the class, dropped to the count whose cells
// are at least 20 columns wide.
func GridColumns(raw any, width int) int {
	return max(1, min(CountFor(raw, ClassOfColumns(width)), width/minCellCols))
}

// GridColumnsPixels is GridColumns for a width in CSS px or dp, with
// cells of at least 160 px.
func GridColumnsPixels(raw any, width int) int {
	return max(1, min(CountFor(raw, ClassOfPixels(width)), width/minCellPx))
}

// SplitSideBySide reports whether a split in an area of class c draws its
// parts side by side: from expanded up.
func SplitSideBySide(c SizeClass) bool { return c >= Expanded }

// Slots shares width along a row by weights. It reads only the parent's
// width and the weights, never the children's content. A weight outside
// 1 to 12 counts as 1, so a content-sized block (grow@1 0) gets a share
// here; a client that draws one sizes it from its content.
func Slots(width int, weights []any) []int {
	if len(weights) == 0 {
		return nil
	}
	w := make([]int, len(weights))
	total := 0
	for i, x := range weights {
		n, ok := Count(x)
		if !ok {
			n = 1
		}
		w[i], total = n, total+n
	}
	out := make([]int, len(w))
	used := 0
	for i, n := range w {
		out[i] = width * n / total
		used += out[i]
	}
	out[len(out)-1] += width - used
	return out
}
