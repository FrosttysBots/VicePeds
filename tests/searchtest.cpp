// The menu's search against every character in the spawn list: misspellings find who was meant. searchtest
#include <cstdio>
#include <string>
#include <vector>
#include "../plugin/src/peds.h"
#include "../plugin/src/search.h"

int main() {
    std::vector<search::Entry> all;
    for (const PedGroup& g : kPedGroups)
        for (int i = 0; i < g.count; i++) all.push_back({g.models[i].label, g.models[i].name, std::string(g.title) == "Leads" ? 0 : 1});
    all.push_back({"Neon Runner", "Neon Runner.character", 0});
    const search::Index index(all);
    int bad = 0;
    // What is typed, and who must come first.
    const struct { const char* typed; const char* first; bool close; } cases[] = {
        {"jason", "Jason", false},  {"Jason", "Jason", false},   {"json", "Jason", true},     {"jeson", "Jason", true},
        {"jasn", "Jason", true},    {"jasno", "Jason", true},    {"jaosn", "Jason", true},    {"lucia", "Lucia", false},
        {"lucai", "Lucia", true},   {"lusia", "Lucia", true},    {"luica", "Lucia", true},    {"jas", "Jason", false},
        {"bae luxe", "Bae-Luxe", false}, {"baeluxe", "Bae-Luxe", false}, {"neon runer", "Neon Runner", true},
        {"runner", "Neon Runner", false}, {"jason old", "Jason (Old)", false}, {"old jason", "Jason (Old)", false},
        {"lucias dad", "Lucia's Dad", false},
    };
    for (const auto& c : cases) {
        const std::vector<search::Hit> hits = index.find(c.typed, 5);
        const bool ok = !hits.empty() && all[hits[0].index].label == c.first && hits[0].close == c.close;
        printf("%s %-12s ->", ok ? "ok  " : "BAD ", c.typed);
        for (const search::Hit& h : hits) printf(" %s%s,", all[h.index].label.c_str(), h.close ? "?" : "");
        printf("\n");
        bad += !ok;
    }
    // Nothing for nonsense, and a single letter finds only plain matches.
    const bool none = index.find("qqqxz", 5).empty();
    printf("%s nonsense finds nobody\n", none ? "ok  " : "BAD ");
    bad += !none;
    bool plain = true;
    for (const search::Hit& h : index.find("j", 50)) plain = plain && !h.close;
    printf("%s one letter: no guesses\n", plain ? "ok  " : "BAD ");
    bad += !plain;
    printf(bad ? "%d BAD\n" : "all good\n", bad);
    return bad ? 1 : 0;
}
