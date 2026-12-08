package vocab

import (
	"encoding/json"
	"os"
	"slices"
	"testing"

	halyard "github.com/vloothuis-lieuwes/halyard/go"
	"github.com/vloothuis-lieuwes/halyard/go/domain/action"
)

func TestBoardLaneForms(t *testing.T) {
	b, err := os.ReadFile("../../fixtures/widgets/board-add-column.json")
	if err != nil {
		t.Fatal(err)
	}
	var fx struct{ Page halyard.Page }
	if err := json.Unmarshal(b, &fx); err != nil {
		t.Fatal(err)
	}
	r, err := action.NewResolver(&fx.Page)
	if err != nil {
		t.Fatal(err)
	}
	lf := BoardLaneForms(r)
	if lf.AddColumn != "form:column" || lf.ByLane["l:ready"] != "form:add:ready" || len(lf.ByLane) != 3 {
		t.Fatalf("%+v", lf)
	}
	ids := lf.IDs()
	slices.Sort(ids)
	if !slices.Equal(ids, []string{"form:add:doing", "form:add:done", "form:add:ready", "form:column"}) {
		t.Fatalf("ids %v", ids)
	}
	// A lane that is not on the page, or a lane prop that is not a string, claims nothing.
	for i := range fx.Page.Actions {
		switch fx.Page.Actions[i].ID {
		case "add:ready":
			fx.Page.Actions[i].Props["lane"] = "l:gone"
		case "add:doing":
			fx.Page.Actions[i].Props["lane"] = 7
		}
	}
	r, _ = action.NewResolver(&fx.Page)
	if lf := BoardLaneForms(r); len(lf.ByLane) != 1 || lf.ByLane["l:done"] == "" {
		t.Fatalf("%+v", lf)
	}
}
