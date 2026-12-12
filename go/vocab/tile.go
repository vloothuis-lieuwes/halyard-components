package vocab

import halyard "github.com/vloothuis-lieuwes/halyard/go"

// maxTileColumns is the limit of tile table columns (vocabulary 13).
const maxTileColumns = 50

// TileColumns returns the columns of a tile table (vocabulary 11.3): when
// every block is a record@1, one column per field key in the order the keys
// first appear, labelled with that field's label (else its key). A field
// without a key, or whose value equals the row label, is not a column. It
// fails when there are no blocks or one is not a record@1.
func TileColumns(blocks []*halyard.Block) ([]Column, bool) {
	if len(blocks) == 0 {
		return nil, false
	}
	var cols []Column
	seen := map[string]bool{}
	for _, b := range blocks {
		if b.Type != TypeRecordV1 {
			return nil, false
		}
		p, _, _ := DecodeRecordV1(map[string]any(b.Props))
		for _, f := range p.Fields {
			if f.Field == "" || seen[f.Field] || (b.Label != "" && f.Value == b.Label) || len(cols) == maxTileColumns {
				continue
			}
			seen[f.Field] = true
			label := f.Label
			if label == "" {
				label = f.Field
			}
			cols = append(cols, Column{Field: f.Field, Label: label})
		}
	}
	return cols, true
}
