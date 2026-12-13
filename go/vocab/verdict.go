package vocab

import (
	halyard "github.com/vloothuis-lieuwes/halyard/go"
)

// The marks of verdict@1 (vocabulary 8.3).
const (
	MarkCorrect   = MarkMarkCorrect
	MarkIncorrect = MarkMarkIncorrect
)

// MaxMarks is the most entries a server sends in one verdict@1 (vocabulary
// 13). A client reads no more.
const MaxMarks = 200

// Verdict returns the decoration verdict@1 (vocabulary 8.3), which marks
// choices of a radio input as right or wrong. It keeps the first entry
// for a key and the first MaxMarks entries, and drops an entry with an
// empty key or an unknown mark. ok is false when nothing is left. Mark a
// choice correct only once the answer is final, such as with the input
// readonly, as it shows the answer. Send it only when the client's caps
// include TypeVerdictV1 (core 20.2).
func Verdict(marks []Mark) (d halyard.Decoration, ok bool) {
	seen := map[string]bool{}
	var list []Mark
	for _, m := range marks {
		if m.Key == "" || seen[m.Key] || (m.Mark != MarkCorrect && m.Mark != MarkIncorrect) {
			continue
		}
		seen[m.Key] = true
		list = append(list, m)
		if len(list) == MaxMarks {
			break
		}
	}
	if len(list) == 0 {
		return halyard.Decoration{}, false
	}
	return halyard.Decoration{Name: TypeVerdictV1, Props: VerdictV1{Marks: list}.Encode()}, true
}
