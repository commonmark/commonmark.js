#!/usr/bin/env node
"use strict";

// Using commonjs here so CI can run the test file on older Node.js versions
var fs = require("fs");
var commonmark = require("..");

// Home made mini-version of the npm ansi module:
var escSeq = function(s) {
    return function() {
        process.stdout.write("\u001b" + s);
        return this;
    };
};

var repeat = function(pattern, count) {
    if (count < 1) {
        return "";
    }
    var result = "";
    while (count > 1) {
        if (count & 1) {
            result += pattern;
        }
        count >>= 1;
        pattern += pattern;
    }
    return result + pattern;
};

var cursor = {
    write: function(s) {
        process.stdout.write(s);
        return this;
    },
    green: escSeq("[0;32m"),
    red: escSeq("[0;31m"),
    cyan: escSeq("[0;36m"),
    reset: escSeq("[0m")
};

var writer = new commonmark.HtmlRenderer();
var reader = new commonmark.Parser();
var readerSmart = new commonmark.Parser({ smart: true });

var results = {
    passed: 0,
    failed: 0
};

var showSpaces = function(s) {
    var t = s;
    return t.replace(/\t/g, "→").replace(/ /g, "␣");
};

var extractSpecTests = function(testfile) {
    var data = fs.readFileSync(testfile, "utf8");
    var examples = [];
    var current_section = "";
    var example_number = 0;
    var tests = data
        .replace(/\r\n?/g, "\n") // Normalize newlines for platform independence
        .replace(/^<!-- END TESTS -->(.|[\n])*/m, "");

    tests.replace(
        /^`{32} example\n([\s\S]*?)^\.\n([\s\S]*?)^`{32}$|^#{1,6} *(.*)$/gm,
        function(_, markdownSubmatch, htmlSubmatch, sectionSubmatch) {
            if (sectionSubmatch) {
                current_section = sectionSubmatch;
            } else {
                example_number++;
                examples.push({
                    markdown: markdownSubmatch,
                    html: htmlSubmatch,
                    section: current_section,
                    number: example_number
                });
            }
        }
    );
    return examples;
};

var specTest = function(testcase, res, converter) {
    var markdown = testcase.markdown.replace(/→/g, "\t");
    var expected = testcase.html.replace(/→/g, "\t");
    var actual = converter(markdown);
    if (actual === expected) {
        res.passed++;
        cursor
            .green()
            .write("✓")
            .reset();
    } else {
        res.failed++;
        cursor.write("\n");

        cursor.red().write("✘ Example " + testcase.number + "\n");
        cursor.cyan();
        cursor.write("=== markdown ===============\n");
        cursor.write(showSpaces(markdown));
        cursor.write("=== expected ===============\n");
        cursor.write(showSpaces(expected));
        cursor.write("=== got ====================\n");
        cursor.write(showSpaces(actual));
        cursor.reset();
    }
};

var specTests = function(testfile, res, converter) {
    cursor.write("Spec tests [" + testfile + "]:\n");

    var current_section = "";
    var examples = extractSpecTests(testfile);

    console.time("Elapsed time");
    for (var i = 0; i < examples.length; i++) {
        var testcase = examples[i];
        if (testcase.section !== current_section) {
            if (current_section !== "") {
                cursor.write("\n");
            }
            current_section = testcase.section;
            cursor
                .reset()
                .write(current_section)
                .reset()
                .write("  ");
        }
        specTest(testcase, results, converter);
    }
    cursor.write("\n");
    console.timeEnd("Elapsed time");
    cursor.write("\n");
};

var pathologicalTest = function(testcase, res, converter) {
    cursor.write(testcase.name + " ");
    console.time("  elapsed time");
    var actual = converter(testcase.input);
    if (actual === testcase.expected) {
        cursor
            .green()
            .write("✓\n")
            .reset();
        res.passed += 1;
    } else {
        cursor.red().write("✘\n");
        cursor.cyan();
        cursor.write("=== markdown ===============\n");
        cursor.write(showSpaces(testcase.input));
        cursor.write("=== expected ===============\n");
        cursor.write(showSpaces(testcase.expected));
        cursor.write("=== got ====================\n");
        cursor.write(showSpaces(actual));
        cursor.write("\n");
        cursor.reset();
        res.failed += 1;
    }
    console.timeEnd("  elapsed time");
};

specTests("test/spec.txt", results, function(z) {
    return writer.render(reader.parse(z));
});

specTests("test/smart_punct.txt", results, function(z) {
    return writer.render(readerSmart.parse(z));
});

specTests("test/regression.txt", results, function(z) {
    return writer.render(reader.parse(z));
});

// pathological cases
cursor.write("Pathological cases:\n");

var cases = [
    {
        name: "U+0000 in input",
        input: "abc\u0000xyz\u0000\n",
        expected: "<p>abc\ufffdxyz\ufffd</p>\n"
    },
    {
        name: "alternate line endings",
        input: "- a\n- b\r- c\r\n- d",
        expected:
            "<ul>\n<li>a</li>\n<li>b</li>\n<li>c</li>\n<li>d</li>\n</ul>\n"
    }
];

var x;
for (x = 1000; x <= 10000; x *= 10) {
    cases.push({
        name: "nested strong emph " + x + " deep",
        input: repeat("*a **a ", x) + "b" + repeat(" a** a*", x),
        expected:
            "<p>" +
            repeat("<em>a <strong>a ", x) +
            "b" +
            repeat(" a</strong> a</em>", x) +
            "</p>\n"
    });
}
for (x = 1000; x <= 10000; x *= 10) {
    cases.push({
        name: x + " emph closers with no openers",
        input: repeat("a_ ", x),
        expected: "<p>" + repeat("a_ ", x - 1) + "a_</p>\n"
    });
}
for (x = 1000; x <= 10000; x *= 10) {
    cases.push({
        name: x + " emph openers with no closers",
        input: repeat("_a ", x),
        expected: "<p>" + repeat("_a ", x - 1) + "_a</p>\n"
    });
}
for (x = 1000; x <= 10000; x *= 10) {
    cases.push({
        name: x + " openers and closers multiple of 3",
        input: "a**b" + repeat("c* ", x),
        expected: "<p>a**b" + repeat("c* ", x - 1) + "c*</p>\n"
    });
}
for (x = 1000; x <= 10000; x *= 10) {
    cases.push({
        name: x + " #172",
        input: repeat("*_* _ ", x),
        expected: "<p>" + repeat("<em>_</em> _ ", x - 1) + "<em>_</em> _</p>\n"
    });
}
for (x = 1000; x <= 10000; x *= 10) {
    cases.push({
        name: x + " link closers with no openers",
        input: repeat("a] ", x),
        expected: "<p>" + repeat("a] ", x - 1) + "a]</p>\n"
    });
}
for (x = 1000; x <= 10000; x *= 10) {
    cases.push({
        name: x + " link openers with no closers",
        input: repeat("[a ", x),
        expected: "<p>" + repeat("[a ", x - 1) + "[a</p>\n"
    });
}
for (x = 1000; x <= 10000; x *= 10) {
    cases.push({
        name: x + " link openers and emph closers",
        input: repeat("[ a_ ", x),
        expected: "<p>" + repeat("[ a_ ", x - 1) + "[ a_</p>\n"
    });
}
for (x = 1000; x <= 10000; x *= 10) {
    cases.push({
        name: x + " mismatched openers and closers",
        input: repeat("*a_ ", x),
        expected: "<p>" + repeat("*a_ ", x - 1) + "*a_</p>\n"
    });
}
for (x = 1000; x <= 10000; x *= 10) {
    cases.push({
        name: x + " pattern [ (](",
        input: repeat("[ (](", x),
        expected: "<p>" + repeat("[ (](", x) + "</p>\n"
    });
}
for (x = 1000; x <= 10000; x *= 10) {
    cases.push({
        name: "nested brackets " + x + " deep",
        input: repeat("[", x) + "a" + repeat("]", x),
        expected: "<p>" + repeat("[", x) + "a" + repeat("]", x) + "</p>\n"
    });
}
for (x = 1000; x <= 10000; x *= 10) {
    cases.push({
        name: "nested block quote " + x + " deep",
        input: repeat("> ", x) + "a\n",
        expected:
            repeat("<blockquote>\n", x) +
            "<p>a</p>\n" +
            repeat("</blockquote>\n", x)
    });
}
for (x = 1000; x <= 10000; x *= 10) {
    cases.push({
        name: "[\\\\... " + x + " deep",
        input: "[" + repeat("\\", x) + "\n",
        expected: "<p>" + "[" + repeat("\\", x / 2) + "</p>\n"
    });
}
for (x = 10; x <= 1000; x *= 10) {
    cases.push({
        name: x + " backslashes in unclosed link title",
        input: "[test](\\url \"" + repeat("\\", x) + "\n",
        expected: "<p>[test](\\url &quot;" + repeat("\\", x / 2) + "</p>\n"
    });
}

// Commented out til we have a fix... see #129
// for (x = 1000; x <= 10000; x *= 10) {
//     cases.push(
//         { name: '[]( ' + x + ' deep',
//           input: repeat('[](', x) + '\n',
//           expected: '<p>' + repeat('[](', x) + '</p>\n'
//         });
// }
var parse_and_render = function(z) {
    return writer.render(reader.parse(z));
};

for (var j = 0; j < cases.length; j++) {
    pathologicalTest(cases[j], results, parse_and_render);
}

var smartCases = [];
for (x = 1000; x <= 10000; x *= 10) {
    smartCases.push({
        name: x + " apostrophes after a quoted word",
        input: "'a' " + repeat("b'c ", x) + "\n",
        expected: "<p>‘a’ " + repeat("b’c ", x - 1) + "b’c</p>\n"
    });
}
for (x = 1000; x <= 10000; x *= 10) {
    smartCases.push({
        name: "single quotes nested " + x + " deep with double quotes",
        input: repeat("'x ", x) + repeat("'\"x", x) + "\n",
        expected:
            "<p>’x ’x " +
            repeat("‘x ", x - 2) +
            "‘“x" +
            repeat("’“x", x - 1) +
            "</p>\n"
    });
}
for (x = 1000; x <= 10000; x *= 10) {
    smartCases.push({
        name: "double quotes nested " + x + " deep with emph",
        input: repeat('"x ', x) + repeat('"_x', x) + "\n",
        expected:
            "<p>" + repeat("“x ", x) + "“_x" + repeat("”_x", x - 1) + "</p>\n"
    });
}

var parse_and_render_smart = function(z) {
    return writer.render(readerSmart.parse(z));
};

for (j = 0; j < smartCases.length; j++) {
    pathologicalTest(smartCases[j], results, parse_and_render_smart);
}
cursor.write("\n");

// safe mode
cursor.write("Safe mode:\n");

var writerSafe = new commonmark.HtmlRenderer({ safe: true });

var safeCases = [
    {
        name: "leading javascript: link is blocked",
        input: "[link](javascript:alert(1))\n",
        expected: "<p><a>link</a></p>\n"
    },
    {
        name: "leading JAVASCRIPT: link is blocked",
        input: "[link](JAVASCRIPT:alert(1))\n",
        expected: "<p><a>link</a></p>\n"
    },
    {
        name: "leading vbscript: link is blocked",
        input: "[link](vbscript:msgbox(1))\n",
        expected: "<p><a>link</a></p>\n"
    },
    {
        name: "leading file: link is blocked",
        input: "[link](file:///etc/passwd)\n",
        expected: "<p><a>link</a></p>\n"
    },
    {
        name: "leading data:text/html image is blocked",
        input: "![img](data:text/html,x)\n",
        expected: '<p><img src="" alt="img" /></p>\n'
    },
    {
        name: "data: image is allowed",
        input: "![img](data:image/png;base64,aaaa)\n",
        expected: '<p><img src="data:image/png;base64,aaaa" alt="img" /></p>\n'
    },
    {
        name: "https link containing data: is allowed",
        input: "[link](https://example.com/view?src=data:image/png)\n",
        expected:
            '<p><a href="https://example.com/view?src=data:image/png">link</a></p>\n'
    },
    {
        name: "https link containing file: is allowed",
        input: "[link](https://example.com/download?to=file:report)\n",
        expected:
            '<p><a href="https://example.com/download?to=file:report">link</a></p>\n'
    },
    {
        name: "https image containing vbscript: is allowed",
        input: "![img](https://example.com/wiki/vbscript:_basics)\n",
        expected:
            '<p><img src="https://example.com/wiki/vbscript:_basics" alt="img" /></p>\n'
    }
];

var safe_parse_and_render = function(z) {
    return writerSafe.render(reader.parse(z));
};

for (var k = 0; k < safeCases.length; k++) {
    pathologicalTest(safeCases[k], results, safe_parse_and_render);
}
cursor.write("\n");

cursor.write(
    results.passed.toString() +
        " tests passed, " +
        results.failed.toString() +
        " failed.\n"
);

process.exit(results.failed);
