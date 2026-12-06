package tuilens

import (
	halyard "github.com/vloothuis-lieuwes/halyard/go"

	"github.com/vloothuis-lieuwes/halyard-components/go/vocab"
)

// cellCursor is a cursor on the cells of the selected row that have an
// action: the inline edits of table@1 (vocabulary 5.2) and the field
// actions of a tile table (vocabulary 11.3). Left and right move it; the
// lens runs the cell's action on Enter.
type cellCursor struct {
	// col is the column of the cursor, or -1 for the whole row.
	col int
	// cols returns the columns of row id.
	cols func(id string) []vocab.Column
	// at returns the action of row id's cell of field, or nil.
	at func(id, field string) *halyard.Action
}

// on returns the column of the cursor on row id when that cell has an
// action, else -1.
func (c *cellCursor) on(id string) int {
	cols := c.cols(id)
	if c.col < 0 || c.col >= len(cols) || c.at(id, cols[c.col].Field) == nil {
		return -1
	}
	return c.col
}

// action returns the action of the cell under the cursor on row id, or nil.
func (c *cellCursor) action(id string) *halyard.Action {
	if i := c.on(id); i >= 0 {
		return c.at(id, c.cols(id)[i].Field)
	}
	return nil
}

// key moves the cursor on the selected row of l: right to the next cell
// with an action, left to the previous one. Left from the first one leaves
// the cells. It reports whether the cursor moved.
func (c *cellCursor) key(l *list, k string) bool {
	id := l.selected()
	if id == "" {
		return false
	}
	d := 1
	if k == "left" {
		d = -1
	}
	if c.col < 0 && d < 0 {
		return false
	}
	cols := c.cols(id)
	for i := c.col + d; i >= 0 && i < len(cols); i += d {
		if c.at(id, cols[i].Field) != nil {
			c.set(l, i)
			return true
		}
	}
	if d < 0 && c.col >= 0 {
		c.set(l, -1)
		return true
	}
	return false
}

func (c *cellCursor) set(l *list, col int) {
	c.col = col
	l.cache = map[cacheKey][]string{}
}
