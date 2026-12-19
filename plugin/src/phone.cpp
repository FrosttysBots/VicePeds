#include "phone.h"

#include <windows.h>

#include <cctype>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

#include "natives.h"
#include "util.h"

namespace phone {
namespace {

std::vector<int> g_keys;  // the keyboard keys VODKA turns into d-pad up, which takes the phone out
bool g_read = false;
bool g_out = false;           // the phone was out last frame
ULONGLONG g_toldAt = 0;       // the last time the player was told why

std::string readFile(const std::wstring& path) {
    std::string out;
    FILE* f = nullptr;
    if (_wfopen_s(&f, path.c_str(), L"rb") == 0 && f) {
        char buf[4096];
        size_t n;
        while ((n = fread(buf, 1, sizeof buf, f)) > 0 && out.size() < (1u << 20)) out.append(buf, n);
        fclose(f);
    }
    return out;
}

std::wstring widen(const std::string& s) {
    std::wstring w(s.size() + 1, L'\0');
    const int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), static_cast<int>(s.size()), w.data(), static_cast<int>(w.size()));
    w.resize(n > 0 ? n : 0);
    return w;
}

// VODKA's key bindings: "paths": {"bindings": "...bindings.ini"} in its launcher's settings, else beside the game.
std::wstring bindingsFile() {
    wchar_t appData[MAX_PATH];
    const DWORD n = GetEnvironmentVariableW(L"APPDATA", appData, MAX_PATH);
    if (n && n < MAX_PATH) {
        const std::string json = readFile(std::wstring(appData) + L"\\app.skuza.vodka\\launcher-config.json");
        for (const char* key : {"\"bindings\"", "\"gameDir\""}) {
            size_t at = json.find(key);
            if (at == std::string::npos) continue;
            at = json.find('"', json.find(':', at) + 1);
            if (at == std::string::npos) continue;
            std::string value;
            for (size_t i = at + 1; i < json.size() && json[i] != '"'; i++) {
                if (json[i] == '\\' && i + 1 < json.size()) i++;  // JSON escapes: \\ is one backslash
                value += json[i];
            }
            if (value.empty()) continue;
            return widen(key[1] == 'b' ? value : value + "\\bindings.ini");
        }
    }
    return L"";
}

int keyOf(std::string name) {
    for (char& c : name) c = static_cast<char>(tolower(static_cast<unsigned char>(c)));
    if (name.size() == 1 && isalnum(static_cast<unsigned char>(name[0]))) return toupper(static_cast<unsigned char>(name[0]));
    static const struct { const char* name; int vk; } kNames[] = {
        {"up", VK_UP}, {"down", VK_DOWN}, {"left", VK_LEFT}, {"right", VK_RIGHT}, {"enter", VK_RETURN},
        {"space", VK_SPACE}, {"tab", VK_TAB}, {"shift", VK_SHIFT}, {"ctrl", VK_CONTROL}, {"alt", VK_MENU},
        {"backspace", VK_BACK}, {"capslock", VK_CAPITAL}, {"insert", VK_INSERT}, {"delete", VK_DELETE},
        {"home", VK_HOME}, {"end", VK_END}, {"pageup", VK_PRIOR}, {"pagedown", VK_NEXT},
    };
    for (const auto& k : kNames)
        if (name == k.name) return k.vk;
    if (name.size() >= 2 && name[0] == 'f') {
        const int f = atoi(name.c_str() + 1);
        if (f >= 1 && f <= 12) return VK_F1 + f - 1;
    }
    return 0;  // a mouse button, "none", or a name this doesn't know
}

}  // namespace

std::vector<int> keysFor(const char* control, int fallback, bool* found_) {
    std::vector<int> keys;
    const std::wstring file = bindingsFile();
    const std::string text = file.empty() ? std::string() : readFile(file);
    bool found = false;
    size_t at = 0;
    while (at < text.size()) {
        size_t end = text.find('\n', at);
        if (end == std::string::npos) end = text.size();
        std::string line = text.substr(at, end - at);
        at = end + 1;
        const size_t eq = line.find('=');
        if (eq == std::string::npos || line[0] == '#') continue;
        std::string key = line.substr(0, eq);
        key.erase(key.find_last_not_of(" \t\r") + 1);
        key.erase(0, key.find_first_not_of(" \t"));
        if (_stricmp(key.c_str(), control) != 0) continue;
        found = true;
        std::string rest = line.substr(eq + 1) + ",";
        size_t from = 0;
        for (size_t comma; (comma = rest.find(',', from)) != std::string::npos; from = comma + 1) {
            std::string one = rest.substr(from, comma - from);
            one.erase(one.find_last_not_of(" \t\r") + 1);
            one.erase(0, one.find_first_not_of(" \t"));
            if (const int vk = keyOf(one)) keys.push_back(vk);
        }
    }
    if (!found) keys.push_back(fallback);  // VODKA's own default
    if (found_) *found_ = found;
    return keys;
}

namespace {

void readKeys() {
    g_read = true;
    bool found = false;
    g_keys = keysFor("DpadUp", VK_UP, &found);
    char line[160];
    snprintf(line, sizeof line, "VicePeds: phone: %zu key%s kept from the game while you are another character%s", g_keys.size(),
             g_keys.size() == 1 ? "" : "s", found ? "" : " (no DpadUp in VODKA's bindings: Up)");
    logLine(line);
}

}  // namespace

void tick(bool changed) {
    if (!changed) {
        g_out = false;
        return;
    }
    if (!g_read) readKeys();
    for (const int vk : g_keys) blockGameKey(vk);
    const Ped me = PLAYER::PLAYER_PED_ID();
    const bool out = me.valid() && PED::IS_PED_RUNNING_MOBILE_PHONE_TASK(me, FALSE);
    if (out) {
        TASK::CLEAR_PED_SECONDARY_TASK(me);
        if (!g_out) {
            const ULONGLONG now = GetTickCount64();
            if (now - g_toldAt > 5000) {
                g_toldAt = now;
                notifyf("The phone doesn't work while you're another character. Go back to your own character (F3) to use it.");
            }
        }
    }
    g_out = out;
}

}  // namespace phone
