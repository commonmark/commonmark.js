SPEC=test/spec.txt
SPECVERSION=$(shell perl -ne 'print $$1 if /^version: *([0-9.]+)/' $(SPEC))
BENCHINP?=bench/samples/README.md
VERSION?=$(SPECVERSION)
JSMODULES=$(wildcard lib/*.js)
LICENSETEXT="/* commonmark $(VERSION) https://github.com/commonmark/commonmark.js @license BSD3 */"

.PHONY: dingus test bench bench-detailed npm lint clean update-spec

lint:
	npm run lint

update-spec:
	curl 'https://raw.githubusercontent.com/jgm/CommonMark/master/spec.txt' > $(SPEC)

test: $(SPEC)
	npm test

dist/commonmark.js: $(JSMODULES)
	npm run build

bench: dist/commonmark.js
	node bench/bench.js ${BENCHINP}

bench-detailed: dist/commonmark.js
	sudo renice -10 $$$$; \
	for x in bench/samples/*.md; do echo $$x; node bench/bench.js $$x; done | \
	awk -f bench/format_benchmarks.awk

dingus:
	make -C dingus dingus

clean:
