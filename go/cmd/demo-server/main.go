// Command demo-server serves the in-memory ticket demo over the Halyard HTTP
// binding, plus POST /chaos, which changes a random ticket as another user.
package main

import (
	"flag"
	"log"
	"net/http"
	"time"

	"github.com/vloothuis-lieuwes/halyard/go/server"

	"github.com/vloothuis-lieuwes/halyard-components/go/demo"
)

func main() {
	addr := flag.String("addr", ":7710", "listen address")
	flag.Parse()
	s, err := demo.New(&server.Hub{}, uint64(time.Now().UnixNano()))
	if err != nil {
		log.Fatal(err)
	}
	h, err := demo.Handler(s)
	if err != nil {
		log.Fatal(err)
	}
	log.Printf("halyard demo server on %s", *addr)
	srv := &http.Server{Addr: *addr, Handler: h, ReadHeaderTimeout: 10 * time.Second}
	log.Fatal(srv.ListenAndServe())
}
