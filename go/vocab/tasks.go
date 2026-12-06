package vocab

import (
	"strconv"
	"strings"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
)

// Task is one task item of a Markdown source (vocabulary 12.1).
type Task struct {
	// Line is the 0-based number of the source line.
	Line int
	// Done reports whether the box holds x or X.
	Done bool
	// Text is the rest of the line after the box, without leading and
	// trailing spaces and tabs.
	Text string
	// at is the byte offset of the box's state character in the source.
	at int
}

// Tasks returns the task items of a Markdown source in line order, as
// vocabulary 12.1 counts them. Item i of the result has index i. Lines
// end at "\r\n", "\r" or "\n". It is linear in the length of src.
func Tasks(src string) []Task {
	var out []Task
	fenced := false
	line := 0
	for start := 0; start <= len(src); line++ {
		end := start
		for end < len(src) && src[end] != '\n' && src[end] != '\r' {
			end++
		}
		rest, off := taskRest(src[start:end])
		if isTaskFence(rest) {
			fenced = !fenced
		} else if !fenced {
			if box, text, ok := taskBox(rest); ok {
				at := start + off + box
				out = append(out, Task{Line: line, Done: src[at] != ' ', Text: text, at: at})
			}
		}
		if end == len(src) {
			break
		}
		if src[end] == '\r' && end+1 < len(src) && src[end+1] == '\n' {
			end++
		}
		start = end + 1
	}
	return out
}

// TaskLine reports whether one line, without its line end, is a task item
// outside fenced code (vocabulary 12.1), with its state and text.
func TaskLine(line string) (done bool, text string, ok bool) {
	rest, _ := taskRest(line)
	box, text, ok := taskBox(rest)
	if !ok {
		return false, "", false
	}
	return rest[box] != ' ', text, true
}

// TickTask returns src with the box of task item index set to done (x) or
// not done (a space), as a server applies a tick (vocabulary 5.3). Every
// other byte stays. It fails when there is no such task item.
func TickTask(src string, index int, done bool) (string, bool) {
	tasks := Tasks(src)
	if index < 0 || index >= len(tasks) {
		return src, false
	}
	at := tasks[index].at
	c := " "
	if done {
		c = "x"
		if tasks[index].Done {
			// Keep an X as it is.
			c = src[at : at+1]
		}
	}
	return src[:at] + c + src[at+1:], true
}

// TickValues reads the values of a tick submit (vocabulary 5.3): the
// index in values.task, the new state in values.done and the item's text
// in values.text. It fails when task is not a decimal index without a
// sign or leading zeros, or done is not "true" or "false".
func TickValues(values map[string]any) (index int, done bool, text string, ok bool) {
	task, _ := values["task"].(string)
	d, _ := values["done"].(string)
	text, _ = values["text"].(string)
	if task == "" || len(task) > 9 || (len(task) > 1 && task[0] == '0') {
		return 0, false, "", false
	}
	for _, c := range task {
		if c < '0' || c > '9' {
			return 0, false, "", false
		}
	}
	index, _ = strconv.Atoi(task)
	switch d {
	case "true":
		done = true
	case "false":
	default:
		return 0, false, "", false
	}
	return index, done, text, true
}

// TickAction reports whether a is a task tick (vocabulary 5.3): a block
// action of kind submit whose props.tick is true, without a confirm
// question. Whether it applies to a block is the class's call (core 6.3).
func TickAction(a *halyard.Action) bool {
	if a == nil || a.Kind != halyard.KindSubmit || a.Scope.Level != halyard.LevelBlock || a.Confirm != "" {
		return false
	}
	t, _ := a.Props["tick"].(bool)
	return t
}

// taskRest strips the prefix of a line: leading spaces and tabs, then any
// number of ">" each followed by spaces or tabs. It returns the rest and
// the byte offset where it starts.
func taskRest(line string) (string, int) {
	i := 0
	for {
		for i < len(line) && (line[i] == ' ' || line[i] == '\t') {
			i++
		}
		if i < len(line) && line[i] == '>' {
			i++
			continue
		}
		return line[i:], i
	}
}

// isTaskFence reports whether the rest of a line is a fence line.
func isTaskFence(rest string) bool {
	return strings.HasPrefix(rest, "```") || strings.HasPrefix(rest, "~~~")
}

// taskBox reports whether the rest of a line is a task item: a list
// marker, spaces or tabs, "[", a space, x or X, "]", then a space or tab.
// It returns the offset of the state character and the text after the box.
func taskBox(rest string) (box int, text string, ok bool) {
	i := 0
	switch {
	case rest == "":
		return 0, "", false
	case rest[0] == '-' || rest[0] == '*' || rest[0] == '+':
		i = 1
	default:
		for i < len(rest) && i < 10 && rest[i] >= '0' && rest[i] <= '9' {
			i++
		}
		if i == 0 || i > 9 || i == len(rest) || (rest[i] != '.' && rest[i] != ')') {
			return 0, "", false
		}
		i++
	}
	ws := i
	for i < len(rest) && (rest[i] == ' ' || rest[i] == '\t') {
		i++
	}
	if i == ws || i+3 >= len(rest) || rest[i] != '[' || rest[i+2] != ']' {
		return 0, "", false
	}
	if s := rest[i+1]; s != ' ' && s != 'x' && s != 'X' {
		return 0, "", false
	}
	if c := rest[i+3]; c != ' ' && c != '\t' {
		return 0, "", false
	}
	return i + 1, strings.Trim(rest[i+4:], " \t"), true
}
