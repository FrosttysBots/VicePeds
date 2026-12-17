// Checks how Custom Characters file names become menu labels.
#include <cstdio>
#include <cstring>

#include "custom.h"

int main(int argc, char** argv) {
    // nametest --scan: creates "Custom Characters" beside this exe if missing and lists what the menu would show.
    if (argc > 1 && strcmp(argv[1], "--scan") == 0) {
        custom::init(nullptr);
        for (const custom::Character& c : custom::scan(true))
            printf("%-22s %-28s %s\n", c.label.c_str(), c.file.c_str(),
                   c.fitted ? (c.target.empty() ? "fitted" : c.target.c_str()) : "Not fitted");
        return 0;
    }
    const char* cases[][2] = {
        {"average_man", "Average Man"},
        {"Average_Man", "Average Man"},
        {"party-hippie", "Party Hippie"},
        {"big joe", "Big Joe"},
        {"goon2", "Goon 2"},
        {"goon_02", "Goon 02"},
        {"AverageMan", "Average Man"},
        {"DJ_set", "DJ Set"},
        {"mr.white", "Mr White"},
        {"__weird__name__", "Weird Name"},
        {"x", "X"},
    };
    int bad = 0;
    for (auto& c : cases) {
        const std::string got = custom::labelFromName(c[0]);
        if (got != c[1]) {
            printf("%s -> \"%s\", expected \"%s\"\n", c[0], got.c_str(), c[1]);
            bad++;
        }
    }
    // The loader's list (tools/characters/loader): characters, files left out, and lines that aren't either.
    custom::Start s{};
    for (const char* l : {"98abec4b79092d2f\t1.92\tSpider-Man\tSpider-Man.character", "!\tbad one.character\tit is cut short",
                          "!\t\tNo character was loaded: why", "", "nonsense", "zz\t1\ta\tb"})
        custom::readLine(l, &s);
    if (s.loaded.size() != 1 || s.loaded[0].key != 0x98abec4b79092d2full || s.loaded[0].name != "Spider-Man" ||
        s.loaded[0].file != "Spider-Man.character" || s.loaded[0].height < 1.91f || s.loaded[0].height > 1.93f ||
        s.leftOut.size() != 2 || s.leftOut[0].file != "bad one.character" || !s.leftOut[1].file.empty()) {
        printf("the loader's list is read wrong\n");
        bad++;
    }
    printf("%d of %d names right\n", static_cast<int>(sizeof(cases) / sizeof(cases[0])) - bad,
           static_cast<int>(sizeof(cases) / sizeof(cases[0])));
    return bad ? 1 : 0;
}
