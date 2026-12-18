#include "search.h"

#include <algorithm>
#include <tuple>

namespace search {

std::string normalize(const std::string& s) {
    std::string out;
    bool space = false;
    for (const unsigned char c : s) {
        const char l = (c >= 'A' && c <= 'Z') ? static_cast<char>(c - 'A' + 'a') : static_cast<char>(c);
        if ((l >= 'a' && l <= 'z') || (l >= '0' && l <= '9')) {
            if (space && !out.empty()) out += ' ';
            space = false;
            out += l;
        } else {
            space = true;
        }
    }
    return out;
}

namespace {
std::vector<std::string> split(const std::string& normalized) {
    std::vector<std::string> words;
    size_t at = 0;
    while (at < normalized.size()) {
        const size_t end = std::min(normalized.find(' ', at), normalized.size());
        if (end > at) words.push_back(normalized.substr(at, end - at));
        at = end + 1;
    }
    return words;
}

// How many letters may be wrong in a word typed this long.
int allowed(size_t length) { return length <= 2 ? 0 : length <= 4 ? 1 : length <= 7 ? 2 : 3; }

// How one typed word meets one of a character's words: 0 the same, 1 its start, 2 inside it, 3 near it, 4 near its
// start; -1 not at all.
struct Meet {
    int kind = -1, edits = 0;
};
Meet meet(const std::string& typed, const std::string& word) {
    if (word == typed) return {0, 0};
    if (word.compare(0, typed.size(), typed) == 0) return {1, 0};
    if (typed.size() >= 2 && word.find(typed) != std::string::npos) return {2, 0};
    const int most = allowed(typed.size());
    if (!most || word.size() + static_cast<size_t>(most) < typed.size()) return {};
    // Near the whole word, or near its start (the rest not typed yet): "jeso" is near "jaso", the start of "jason".
    if (const int whole = distance(typed, word); whole <= most) return {3, whole};
    int best = most + 1;
    for (size_t n = typed.size() > 1 ? typed.size() - 1 : 1; n <= typed.size() + 1 && n < word.size(); n++)
        best = std::min(best, distance(typed, word.substr(0, n)));
    if (best > most) return {};
    return {4, best};
}
}  // namespace

int distance(const std::string& a, const std::string& b) {
    const size_t n = a.size(), m = b.size();
    std::vector<int> two((m + 1), 0), one(m + 1), now(m + 1);
    for (size_t j = 0; j <= m; j++) one[j] = static_cast<int>(j);
    for (size_t i = 1; i <= n; i++) {
        now[0] = static_cast<int>(i);
        for (size_t j = 1; j <= m; j++) {
            const int cost = a[i - 1] == b[j - 1] ? 0 : 1;
            now[j] = std::min({one[j] + 1, now[j - 1] + 1, one[j - 1] + cost});
            if (i > 1 && j > 1 && a[i - 1] == b[j - 2] && a[i - 2] == b[j - 1]) now[j] = std::min(now[j], two[j - 2] + 1);
        }
        std::swap(two, one);
        std::swap(one, now);
    }
    return one[m];
}

Index::Index(const std::vector<Entry>& entries) {
    for (const Entry& e : entries) {
        const std::string label = normalize(e.label);
        std::vector<std::string> words = split(label);
        if (words.size() > 1) {  // "Bae-Luxe" typed as "baeluxe"
            std::string joined;
            for (const std::string& w : words) joined += w;
            words.push_back(joined);
        }
        for (const std::string& w : split(normalize(e.name)))
            if (w.size() >= 3 && std::find(words.begin(), words.end(), w) == words.end()) words.push_back(w);
        words_.push_back(std::move(words));
        labelLength_.push_back(e.label.size());
        rank_.push_back(e.rank);
        labels_.push_back(label);
    }
}

std::vector<Hit> Index::find(const std::string& query, size_t max) const {
    const std::vector<std::string> typed = split(normalize(query));
    if (typed.empty()) return {};
    // Lower is better: near or not, letters wrong, how plain the matches are, the entry's rank, whether the first word
    // is a match, length.
    using Rank = std::tuple<int, int, int, int, int, size_t, std::string>;
    std::vector<std::pair<Rank, int>> found;
    for (size_t e = 0; e < words_.size(); e++) {
        const std::vector<std::string>& words = words_[e];
        int worst = 0, edits = 0, kinds = 0, first = 1;
        bool all = true;
        for (size_t t = 0; t < typed.size() && all; t++) {
            Meet best;
            size_t where = 0;
            for (size_t w = 0; w < words.size(); w++) {
                const Meet m = meet(typed[t], words[w]);
                if (m.kind < 0) continue;
                if (best.kind < 0 || std::tie(m.kind, m.edits) < std::tie(best.kind, best.edits)) best = m, where = w;
            }
            if (best.kind < 0) all = false;
            worst = std::max(worst, best.kind);
            edits += best.edits;
            kinds += best.kind;
            if (t == 0 && where == 0) first = 0;
        }
        if (!all) continue;
        found.push_back({Rank{worst >= 3 ? 1 : 0, edits, kinds, rank_[e], first, labelLength_[e], labels_[e]}, static_cast<int>(e)});
    }
    const size_t keep = std::min(max, found.size());
    std::partial_sort(found.begin(), found.begin() + static_cast<std::ptrdiff_t>(keep), found.end());
    std::vector<Hit> hits;
    for (size_t i = 0; i < keep; i++) hits.push_back({found[i].second, std::get<0>(found[i].first) == 1});
    return hits;
}

}  // namespace search
