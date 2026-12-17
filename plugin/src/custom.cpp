#include "custom.h"

#include <algorithm>
#include <cctype>
#include <cstdint>
#include <cstdlib>
#include <cstring>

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
    } else if (f.size() == 4) {
        const uint64_t key = strtoull(f[0].c_str(), nullptr, 16);
        if (key) out->loaded.push_back({key, strtof(f[1].c_str(), nullptr), f[2], f[3]});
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
