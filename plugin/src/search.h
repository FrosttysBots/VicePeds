// Finding characters by name, misspellings and all. A query's words each have to be found in a character's label or
// model name: as a whole word, the start of one, inside one, or, failing those, near one (a few letters wrong, missing,
// extra or swapped, more the longer the word). Plain matches come first, then the near ones ("did you mean").
#pragma once
#include <string>
#include <vector>

namespace search {

struct Entry {
    std::string label;  // "Jason (Old)"
    std::string name;   // the model name, "cs_jason_old": its longer words count too
    int rank = 1;       // between matches as good: lower first (the leads)
};

struct Hit {
    int index;   // into the entries
    bool close;  // only near: a misspelling of it, probably
};

// Lowercase letters and digits; anything else is a space between words, and runs of them are one.
std::string normalize(const std::string& s);

class Index {
public:
    explicit Index(const std::vector<Entry>& entries);
    // The best first: plain matches, then near ones. At most MAX.
    std::vector<Hit> find(const std::string& query, size_t max) const;
    size_t size() const { return words_.size(); }

private:
    std::vector<std::vector<std::string>> words_;  // each entry's: its label's words, the label joined, the name's
    std::vector<size_t> labelLength_;
    std::vector<int> rank_;
    std::vector<std::string> labels_;
};

// Letters wrong, missing, extra, or two side by side swapped, from A to B.
int distance(const std::string& a, const std::string& b);

}  // namespace search
