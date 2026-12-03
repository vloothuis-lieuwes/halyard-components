// Command demo-tui runs the Halyard terminal client against a server.
package main

import (
	"flag"
	"fmt"
	"os"

	tea "github.com/charmbracelet/bubbletea"
	"github.com/vloothuis-lieuwes/halyard/go/client"

	"github.com/vloothuis-lieuwes/halyard-components/go/tui"
)

func main() {
	base := flag.String("server", "http://localhost:7710", "Halyard server base URL")
	token := flag.String("token", "", "bearer token to send, if any")
	flag.Parse()
	start := "/board"
	if flag.NArg() > 0 {
		start = flag.Arg(0)
	}
	if err := run(*base, *token, start); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(base, token, start string) error {
	c, err := client.New(base, nil, token)
	if err != nil {
		return err
	}
	c.SetCaps(tui.Caps())
	m, err := tui.New(c, start)
	if err != nil {
		return err
	}
	defer m.Close()
	_, err = tea.NewProgram(m, tea.WithAltScreen()).Run()
	return err
}
