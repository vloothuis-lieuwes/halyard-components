.PHONY: check check-go check-web check-swift

check: check-go check-web
ifeq ($(shell uname -s),Darwin)
check: check-swift
else
	@echo "SwiftUI checks require macOS. Run make check-swift on a Mac."
endif

check-go:
	cd go && test -z "$$(gofmt -l .)" && go vet ./... && go test -race ./...
	cd go/tuilens && go mod tidy -diff && go vet ./... && go test -race ./...
	cd gallery && test -z "$$(gofmt -l .)" && go mod tidy -diff && go vet ./... && go test ./...

check-web:
	cd web && npm ci && npm run typecheck && npm test && npm run build && npm run check-package

check-swift:
	cd swift && swift build -Xswiftc -warnings-as-errors && swift test

.PHONY: capabilities
capabilities:
	@set -e; caps=$$(mktemp); trap 'unlink "$$caps"' EXIT; \
	export HALYARD_SWIFT_CAPS="$$caps"; \
	(cd swift && swift test --filter advertisedCapabilities); \
	(cd go/tuilens && go test -count=1 -run '^TestCapabilitiesDocument$$')
