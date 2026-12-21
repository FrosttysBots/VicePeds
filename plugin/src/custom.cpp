#include "custom.h"

#include <algorithm>
#include <cctype>
#include <cstdint>
#include <cstdlib>
#include <cstdio>
#include <cstring>
#include <utility>
#include <vector>

namespace custom {
namespace {

std::wstring g_folder;

const char kReadMe[] =
    "Custom Characters\r\n"
    "=================\r\n"
    "\r\n"
    "Put .character files here. The next time the game starts they are in it, as new people\r\n"
    "of their own: nobody in the game is replaced. Take a file out and that character is gone.\r\n"
    "\r\n"
    "Make them with the VicePeds importer: open your FBX or glTF character in it,\r\n"
    "click Install and then \"Save as new character\".\r\n"
    "\r\n"
    "In the game: F3, Custom Characters. Pick one to play as it, or to put it in front\r\n"
    "of you.\r\n"
    "\r\n"
    "A .glb file (the importer's Export) is only listed here. Open it in the importer and\r\n"
    "save it as a new character.\r\n"
    "\r\n"
    "The loader folder belongs to the mod. Its log.txt says what the last start loaded, and\r\n"
    "why a file was left out.\r\n";

std::string narrow(const std::wstring& w) {
    std::string s;
    for (wchar_t c : w) s += (c > 0 && c < 128) ? static_cast<char>(c) : '?';
    return s;
}

// The JSON chunk of a .glb file (the first chunk), at most 64 MB. Empty when it isn't a .glb.
std::string glbJson(const std::wstring& path) {
    HANDLE f = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_EXISTING,
                           FILE_ATTRIBUTE_NORMAL, nullptr);
    if (f == INVALID_HANDLE_VALUE) return {};
    std::string json;
    uint32_t head[5] = {};  // magic, version, length, chunk length, chunk type
    DWORD got = 0;
    if (ReadFile(f, head, sizeof(head), &got, nullptr) && got == sizeof(head) && head[0] == 0x46546C67 /* glTF */ &&
        head[4] == 0x4E4F534A /* JSON */ && head[3] > 0 && head[3] <= (64u << 20)) {
        json.resize(head[3]);
        if (!ReadFile(f, json.data(), head[3], &got, nullptr) || got != head[3]) json.clear();
    }
    CloseHandle(f);
    return json;
}

// The importer writes {"characterswap": {"tool": ..., "target": "male", ...}} into the root node's extras.
void readImporterTag(const std::wstring& path, Character* c) {
    const std::string json = glbJson(path);
    const size_t at = json.find("\"characterswap\"");
    c->fitted = at != std::string::npos;
    if (!c->fitted) return;
    const char key[] = "\"target\":\"";
    const size_t t = json.find(key, at);
    if (t == std::string::npos) return;
    const size_t from = t + sizeof(key) - 1, to = json.find('"', from);
    if (to != std::string::npos && to - from < 16) c->target = json.substr(from, to - from);
}

bool endsWithGlb(const std::wstring& name) {
    return name.size() > 4 && _wcsicmp(name.c_str() + name.size() - 4, L".glb") == 0;
}

}  // namespace

std::string labelFromName(const std::string& stem) {
    std::string out;
    bool wordStart = true;
    char prev = 0;
    for (char ch : stem) {
        const unsigned char c = static_cast<unsigned char>(ch);
        if (ch == '_' || ch == '-' || ch == '.' || std::isspace(c)) {
            wordStart = true;
            prev = ch;
            continue;
        }
        // A new word where letters turn into digits ("goon2" -> "Goon 2") or digits into letters.
        const bool digitEdge = prev && (std::isdigit(c) != 0) != (std::isdigit(static_cast<unsigned char>(prev)) != 0) &&
                               std::isalnum(static_cast<unsigned char>(prev));
        // And where a lower-case letter meets a capital ("AverageMan" -> "Average Man").
        const bool camel = prev && std::islower(static_cast<unsigned char>(prev)) && std::isupper(c);
        const bool newWord = wordStart || digitEdge || camel;
        if (newWord && !out.empty()) out += ' ';
        out += newWord ? static_cast<char>(std::toupper(c)) : ch;
        wordStart = false;
        prev = ch;
    }
    return out.empty() ? stem : out;
}

void readLine(const std::string& line, Start* out) {
    std::vector<std::string> f;
    for (size_t at = 0;;) {
        const size_t tab = line.find('\t', at);
        f.push_back(line.substr(at, tab == std::string::npos ? tab : tab - at));
        if (tab == std::string::npos) break;
        at = tab + 1;
    }
    if (f.size() == 3 && f[0] == "!") {
        out->leftOut.push_back({f[1], f[2]});
    } else if (f.size() >= 4) {  // later loaders may add columns: read the ones known
        const uint64_t key = strtoull(f[0].c_str(), nullptr, 16);
        if (key) out->loaded.push_back({key, strtof(f[1].c_str(), nullptr), f[2], f[3], f.size() >= 5 && f[4] == "female",
                                        f.size() >= 6 ? f[5] : std::string(), f.size() >= 7 && f[6] == "source"});
    }
}

Start start() {
    Start out{};
    if (g_folder.empty()) return out;
    const std::wstring loader = g_folder + L"\\loader\\";
    out.loader = GetFileAttributesW((loader + L"CustomCharacters.exe").c_str()) != INVALID_FILE_ATTRIBUTES;
    std::string text;
    HANDLE f = CreateFileW((loader + L"list.txt").c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr,
                           OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (f != INVALID_HANDLE_VALUE) {
        char part[4096];
        DWORD got = 0;
        while (text.size() < (1u << 20) && ReadFile(f, part, sizeof(part), &got, nullptr) && got) text.append(part, got);
        CloseHandle(f);
    }
    for (size_t at = 0; at < text.size();) {
        const size_t end = std::min(text.find('\n', at), text.size());
        readLine(text.substr(at, end - at), &out);
        at = end + 1;
    }
    WIN32_FIND_DATAW fd;
    HANDLE h = FindFirstFileW((g_folder + L"\\*.character").c_str(), &fd);
    if (h == INVALID_HANDLE_VALUE) return out;
    do {
        if (fd.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) continue;
        char name[MAX_PATH * 3 + 1] = "";  // the list is UTF-8
        WideCharToMultiByte(CP_UTF8, 0, fd.cFileName, -1, name, sizeof(name), nullptr, nullptr);
        const std::string file = name;
        const auto same = [&](const auto& c) { return c.file == file; };
        if (std::none_of(out.loaded.begin(), out.loaded.end(), same) && std::none_of(out.leftOut.begin(), out.leftOut.end(), same))
            out.added.push_back(file);
    } while (FindNextFileW(h, &fd));
    FindClose(h);
    return out;
}

static const char* const kWho[2] = {"jason", "lucia"};

void readPlaces(const std::string& text, std::string out[2], bool present[2]) {
    out[0].clear(), out[1].clear();
    if (present) present[0] = present[1] = false;
    for (size_t at = 0; at < text.size();) {
        size_t end = std::min(text.find('\n', at), text.size());
        std::string line = text.substr(at, end - at);
        at = end + 1;
        if (!line.empty() && line.back() == '\r') line.pop_back();
        const size_t tab = line.find('\t');
        if (tab == std::string::npos) continue;
        for (int i = 0; i < 2; i++)
            if (tab == strlen(kWho[i]) && line.compare(0, tab, kWho[i]) == 0) {
                out[i] = line.substr(tab + 1);
                if (present) present[i] = true;
            }
    }
}

static std::string readSmall(const std::wstring& path) {
    std::string text;
    HANDLE f = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ | FILE_SHARE_WRITE, nullptr, OPEN_EXISTING,
                           FILE_ATTRIBUTE_NORMAL, nullptr);
    if (f == INVALID_HANDLE_VALUE) return text;
    char part[4096];
    DWORD got = 0;
    while (text.size() < (1u << 16) && ReadFile(f, part, sizeof(part), &got, nullptr) && got) text.append(part, got);
    CloseHandle(f);
    return text;
}

std::string place(int who) {
    if (who < 0 || who > 1 || g_folder.empty()) return {};
    std::string both[2];
    readPlaces(readSmall(g_folder + L"\\loader\\places.txt"), both);
    return both[who];
}

bool setPlace(int who, const std::string& file) {
    if (who < 0 || who > 1 || g_folder.empty()) return false;
    const std::wstring path = g_folder + L"\\loader\\places.txt";
    std::string both[2];
    bool present[2];
    readPlaces(readSmall(path), both, present);
    both[who] = file;
    present[who] = true;  // the game's own, chosen, is a line too: places.py then takes the importer's one out
    std::string text;
    for (int i = 0; i < 2; i++)
        if (present[i]) text += std::string(kWho[i]) + "\t" + both[i] + "\r\n";
    CreateDirectoryW((g_folder + L"\\loader").c_str(), nullptr);
    const std::wstring part = path + L".new";
    HANDLE f = CreateFileW(part.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (f == INVALID_HANDLE_VALUE) return false;
    DWORD wrote = 0;
    const bool ok = WriteFile(f, text.data(), static_cast<DWORD>(text.size()), &wrote, nullptr) && wrote == text.size();
    CloseHandle(f);
    if (!ok || !MoveFileExW(part.c_str(), path.c_str(), MOVEFILE_REPLACE_EXISTING)) {
        DeleteFileW(part.c_str());
        return false;
    }
    return true;
}

std::string builtAtStart(int who) {
    static bool read = false;
    static std::string built[2];
    if (!read && !g_folder.empty()) {
        read = true;
        readPlaces(readSmall(g_folder + L"\\loader\\places-built.txt"), built);
    }
    return who == 0 || who == 1 ? built[who] : std::string();
}

std::string placesStatus() {
    if (g_folder.empty()) return {};
    std::string s = readSmall(g_folder + L"\\loader\\places-status.txt");
    return s.substr(0, s.find_first_of("\r\n"));
}

float placesProgress() {
    if (g_folder.empty()) return -1;
    const std::string s = readSmall(g_folder + L"\\loader\\places-status.txt");
    const size_t nl = s.find('\n');
    if (nl == std::string::npos) return -1;
    int step = 0, total = 0;
    if (sscanf_s(s.c_str() + nl + 1, "%d\t%d", &step, &total) != 2 || total <= 0) return -1;
    return std::clamp(static_cast<float>(step) / static_cast<float>(total), 0.0f, 1.0f);
}

// ---- the importer's note (importer.json): {"python": ["py", "-3"], "places": "...places.py", "env": {"K": "V"}} ----
namespace {
struct Note {
    std::vector<std::string> python;
    std::string places;
    std::vector<std::pair<std::string, std::string>> env;
};
void skipSpace(const std::string& s, size_t& i) {
    while (i < s.size() && isspace(static_cast<unsigned char>(s[i]))) i++;
}
bool readString(const std::string& s, size_t& i, std::string* out) {
    skipSpace(s, i);
    if (i >= s.size() || s[i] != '"') return false;
    out->clear();
    for (i++; i < s.size() && s[i] != '"'; i++) {
        if (s[i] != '\\') { out->push_back(s[i]); continue; }
        if (++i >= s.size()) return false;
        const char e = s[i];
        if (e == 'n') out->push_back('\n');
        else if (e == 't') out->push_back('\t');
        else if (e == 'u' && i + 4 < s.size()) {  // only what JSON.stringify writes for paths: < 0x80 here
            const unsigned v = static_cast<unsigned>(strtoul(s.substr(i + 1, 4).c_str(), nullptr, 16));
            i += 4;
            if (v < 0x80) out->push_back(static_cast<char>(v));
            else if (v < 0x800) out->push_back(static_cast<char>(0xC0 | v >> 6)), out->push_back(static_cast<char>(0x80 | (v & 0x3F)));
            else out->push_back(static_cast<char>(0xE0 | v >> 12)), out->push_back(static_cast<char>(0x80 | (v >> 6 & 0x3F))),
                out->push_back(static_cast<char>(0x80 | (v & 0x3F)));
        } else out->push_back(e);
    }
    return i++ < s.size();
}
bool readNote(Note* n) {
    const std::string s = readSmall(g_folder + L"\\loader\\importer.json");
    size_t i = 0;
    skipSpace(s, i);
    if (i >= s.size() || s[i++] != '{') return false;
    for (;;) {
        std::string key;
        if (!readString(s, i, &key)) return false;
        skipSpace(s, i);
        if (i >= s.size() || s[i++] != ':') return false;
        skipSpace(s, i);
        if (key == "places") {
            if (!readString(s, i, &n->places)) return false;
        } else if (key == "python" || key == "env") {
            const char open = key == "python" ? '[' : '{', close = key == "python" ? ']' : '}';
            if (i >= s.size() || s[i++] != open) return false;
            skipSpace(s, i);
            while (i < s.size() && s[i] != close) {
                std::string a, b;
                if (!readString(s, i, &a)) return false;
                if (key == "env") {
                    skipSpace(s, i);
                    if (i >= s.size() || s[i++] != ':' || !readString(s, i, &b)) return false;
                    n->env.emplace_back(a, b);
                } else n->python.push_back(a);
                skipSpace(s, i);
                if (i < s.size() && s[i] == ',') i++;
                skipSpace(s, i);
            }
            if (i >= s.size()) return false;
            i++;
        } else return false;
        skipSpace(s, i);
        if (i < s.size() && s[i] == ',') { i++; continue; }
        return i < s.size() && s[i] == '}' && !n->python.empty() && !n->places.empty();
    }
}
std::wstring wide(const std::string& s) {
    std::wstring w(s.size() + 1, L'\0');
    const int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), w.data(), static_cast<int>(w.size()));
    w.resize(n > 0 ? n : 0);
    return w;
}
std::wstring quoted(const std::wstring& a) { return L"\"" + a + L"\""; }
HANDLE g_builder = nullptr;  // the places.py this plugin started
}  // namespace

bool canBuildPlaces() {
    Note n;
    return !g_folder.empty() && readNote(&n);
}

HANDLE startBuilder(bool starting) {
    Note n;
    if (g_folder.empty() || !readNote(&n)) return nullptr;
    std::wstring line;
    for (const std::string& a : n.python) line += quoted(wide(a)) + L" ";
    line += L"-X utf8 " + quoted(wide(n.places)) + L" apply";
    // its own environment: this process's, with the importer's folders
    std::wstring block;
    if (wchar_t* env = GetEnvironmentStringsW()) {
        for (const wchar_t* e = env; *e; e += wcslen(e) + 1)
            if (_wcsnicmp(e, L"CHARACTERSWAP_", 14) != 0) block.append(e).push_back(L'\0');
        FreeEnvironmentStringsW(env);
    }
    for (const auto& [k, v] : n.env) block.append(wide(k) + L"=" + wide(v)).push_back(L'\0');
    block.append(starting ? L"CHARACTERSWAP_STARTING=1" : L"CHARACTERSWAP_FROM_MENU=1").push_back(L'\0');
    block.push_back(L'\0');
    STARTUPINFOW si{};
    si.cb = sizeof(si);
    PROCESS_INFORMATION pi{};
    const std::wstring dir = wide(n.places.substr(0, n.places.find_last_of("\\/")));
    const DWORD how = (starting ? CREATE_NEW_CONSOLE : CREATE_NO_WINDOW | BELOW_NORMAL_PRIORITY_CLASS) | CREATE_UNICODE_ENVIRONMENT;
    if (starting) si.lpTitle = const_cast<wchar_t*>(L"VicePeds: putting your Jason and Lucia in (the game starts after this)");
    // out of the game's job if Windows lets it, so that closing the game doesn't stop the build; else inside it
    if (!CreateProcessW(nullptr, line.data(), nullptr, nullptr, FALSE, how | CREATE_BREAKAWAY_FROM_JOB, block.data(), dir.c_str(), &si, &pi) &&
        !CreateProcessW(nullptr, line.data(), nullptr, nullptr, FALSE, how, block.data(), dir.c_str(), &si, &pi))
        return nullptr;
    CloseHandle(pi.hThread);
    return pi.hProcess;
}

bool buildPlaces() {
    if (g_builder && WaitForSingleObject(g_builder, 0) == WAIT_TIMEOUT) return true;  // it sees the new choice itself
    if (g_builder) CloseHandle(g_builder), g_builder = nullptr;
    g_builder = startBuilder(false);
    return g_builder != nullptr;
}

void finishPlaces(DWORD waitMs) {
    if (g_folder.empty()) return;
    const std::wstring dir = g_folder + L"\\loader\\";
    std::string want[2], built[2];
    bool present[2];
    readPlaces(readSmall(dir + L"places.txt"), want, present);
    readPlaces(readSmall(dir + L"places-built.txt"), built);
    bool same = true;
    for (int i = 0; i < 2; i++) same &= !present[i] || want[i] == built[i];
    // built by an older build (places.py's BUILD): built again when a place is set
    constexpr const char* kPlacesBuild = "build\t7\r\n";  // places.py writes Windows line ends
    const bool anySet = (present[0] && !want[0].empty()) || (present[1] && !want[1].empty());
    if (anySet && readSmall(dir + L"places-built.txt").find(kPlacesBuild) == std::string::npos) same = false;
    if (same) return;
    // places.py said why it can't, after the last choice: no use asking at every start
    WIN32_FILE_ATTRIBUTE_DATA a{}, b{};
    if (!placesStatus().empty() && GetFileAttributesExW((dir + L"places-status.txt").c_str(), GetFileExInfoStandard, &a) &&
        GetFileAttributesExW((dir + L"places.txt").c_str(), GetFileExInfoStandard, &b) && CompareFileTime(&a.ftLastWriteTime, &b.ftLastWriteTime) > 0 &&
        placesStatus().rfind("Ready", 0) != 0 && placesStatus().rfind("Building", 0) != 0 && placesStatus().rfind("Waiting", 0) != 0)
        return;
    if (HANDLE p = startBuilder(true)) {
        if (WaitForSingleObject(p, waitMs) == WAIT_TIMEOUT) TerminateProcess(p, 1);
        CloseHandle(p);
    }
}

bool loadsAtStart() { return GetFileAttributesW((g_folder + L"\\loader\\off.txt").c_str()) == INVALID_FILE_ATTRIBUTES; }

bool setLoadsAtStart(bool on) {
    const std::wstring off = g_folder + L"\\loader\\off.txt";
    if (on) return DeleteFileW(off.c_str()) || GetLastError() == ERROR_FILE_NOT_FOUND;
    HANDLE f = CreateFileW(off.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (f == INVALID_HANDLE_VALUE) return false;
    CloseHandle(f);
    return true;
}

void init(HMODULE plugin) {
    if (!g_folder.empty()) return;  // memory mode's thread was first (memtest.h)
    wchar_t path[MAX_PATH];
    const DWORD n = GetModuleFileNameW(plugin, path, MAX_PATH);
    std::wstring dir(path, n);
    dir = dir.substr(0, dir.find_last_of(L"\\/") + 1);
    g_folder = dir + L"Custom Characters";
    if (GetFileAttributesW(g_folder.c_str()) != INVALID_FILE_ATTRIBUTES) return;
    if (!CreateDirectoryW(g_folder.c_str(), nullptr)) return;
    HANDLE f = CreateFileW((g_folder + L"\\ReadMe.txt").c_str(), GENERIC_WRITE, 0, nullptr, CREATE_NEW,
                           FILE_ATTRIBUTE_NORMAL, nullptr);
    if (f == INVALID_HANDLE_VALUE) return;
    DWORD wrote = 0;
    WriteFile(f, kReadMe, static_cast<DWORD>(sizeof(kReadMe) - 1), &wrote, nullptr);
    CloseHandle(f);
}

const std::wstring& folder() { return g_folder; }

std::vector<Character> scan(bool readFiles) {
    std::vector<Character> out;
    if (g_folder.empty()) return out;
    WIN32_FIND_DATAW fd;
    HANDLE h = FindFirstFileW((g_folder + L"\\*.glb").c_str(), &fd);
    if (h == INVALID_HANDLE_VALUE) return out;
    do {
        if (fd.dwFileAttributes & FILE_ATTRIBUTE_DIRECTORY) continue;
        const std::wstring name = fd.cFileName;
        if (!endsWithGlb(name)) continue;  // "*.glb" also matches ".glbx" through short names
        Character c{narrow(name), labelFromName(narrow(name.substr(0, name.size() - 4))), false, {}};
        if (readFiles) readImporterTag(g_folder + L"\\" + name, &c);
        out.push_back(std::move(c));
    } while (FindNextFileW(h, &fd));
    FindClose(h);
    std::sort(out.begin(), out.end(), [](const Character& a, const Character& b) {
        return _stricmp(a.label.c_str(), b.label.c_str()) < 0;
    });
    return out;
}

}  // namespace custom
