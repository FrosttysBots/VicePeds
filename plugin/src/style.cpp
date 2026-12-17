#include "style.h"

#include <algorithm>
#include <cmath>
#include <cstring>
#include <map>

#include "main.h"
#include "widths.h"

namespace style {
namespace {
std::string folder;  // of the pictures, in UTF-8; empty: none
std::map<std::string, int> textures;
float solid = 1, across = 9.f / 16;

uint32_t faded(uint32_t rgba) { return alpha(rgba, static_cast<uint8_t>(std::lround(static_cast<float>(rgba & 0xFF) * solid))); }

std::string utf8(const std::wstring& w) {
    const int n = WideCharToMultiByte(CP_UTF8, 0, w.c_str(), static_cast<int>(w.size()), nullptr, 0, nullptr, nullptr);
    std::string s(static_cast<size_t>(std::max(0, n)), '\0');
    if (n > 0) WideCharToMultiByte(CP_UTF8, 0, w.c_str(), static_cast<int>(w.size()), s.data(), n, nullptr, nullptr);
    return s;
}

// Leaves a file that is already the same alone.
void put(const std::wstring& path, const void* bytes, DWORD size) {
    if (HANDLE f = CreateFileW(path.c_str(), GENERIC_READ, FILE_SHARE_READ, nullptr, OPEN_EXISTING, 0, nullptr); f != INVALID_HANDLE_VALUE) {
        std::vector<char> now(GetFileSize(f, nullptr) == size ? size : 0);
        DWORD got = 0;
        const bool same = !now.empty() && ReadFile(f, now.data(), size, &got, nullptr) && got == size && memcmp(now.data(), bytes, size) == 0;
        CloseHandle(f);
        if (same) return;
    }
    if (HANDLE f = CreateFileW(path.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, 0, nullptr); f != INVALID_HANDLE_VALUE) {
        DWORD done = 0;
        WriteFile(f, bytes, size, &done, nullptr);
        CloseHandle(f);
    }
}
}  // namespace

void init(HMODULE plugin) {
    wchar_t path[MAX_PATH];
    const DWORD n = GetModuleFileNameW(plugin, path, MAX_PATH);
    if (!n || n >= MAX_PATH) return;
    std::wstring dir(path, n);
    dir = dir.substr(0, dir.find_last_of(L"\\/") + 1) + L"VicePeds";
    CreateDirectoryW(dir.c_str(), nullptr);
    if (!(GetFileAttributesW(dir.c_str()) & FILE_ATTRIBUTE_DIRECTORY)) return;
    dir += L"\\";
    EnumResourceNamesW(plugin, MAKEINTRESOURCEW(10), [](HMODULE m, LPCWSTR, LPWSTR name, LONG_PTR to) -> BOOL {
        if (IS_INTRESOURCE(name)) return TRUE;
        const HRSRC r = FindResourceW(m, name, MAKEINTRESOURCEW(10));
        const HGLOBAL h = r ? LoadResource(m, r) : nullptr;
        if (!h) return TRUE;
        std::wstring file(name);  // resource names are kept in capitals
        std::transform(file.begin(), file.end(), file.begin(), [](wchar_t c) { return static_cast<wchar_t>(towlower(c)); });
        put(*reinterpret_cast<std::wstring*>(to) + file, LockResource(h), SizeofResource(m, r));
        return TRUE;
    }, reinterpret_cast<LONG_PTR>(&dir));
    folder = utf8(dir);
}

void begin(float opacity, float aspect) {
    solid = std::clamp(opacity, 0.f, 1.f);
    across = 1 / aspect;
}
float unit() { return across; }

uint32_t mix(uint32_t a, uint32_t b, float t) {
    t = std::clamp(t, 0.0f, 1.0f);
    uint32_t out = 0;
    for (int shift = 0; shift < 32; shift += 8) {
        const float ca = static_cast<float>((a >> shift) & 0xFF), cb = static_cast<float>((b >> shift) & 0xFF);
        out |= static_cast<uint32_t>(std::lround(ca + (cb - ca) * t)) << shift;
    }
    return out;
}
uint32_t alpha(uint32_t rgba, uint8_t a) { return (rgba & 0xFFFFFF00) | a; }

void rect(float x, float y, float w, float h, uint32_t rgba) {
    if (w > 0 && h > 0 && (faded(rgba) & 0xFF)) drawRect(x, y, w, h, faded(rgba));
}

bool image(const std::string& name, float x, float y, float w, float h, float opacity) {
    if (folder.empty()) return false;
    auto it = textures.find(name);
    if (it == textures.end()) {
        const std::string file = folder + name + (name == "scene" ? ".jpg" : ".png");
        it = textures.emplace(name, createTexture(file.c_str())).first;
    }
    if (it->second < 0) return false;
    if (solid * opacity > 0.004f) drawImage(it->second, x, y, w, h, solid * opacity);
    return true;
}

void text(const std::string& s, float x, float y, float size, uint32_t rgba, int align) {
    // Segoe UI's capitals are centered 0.73 of the size below the top of the line.
    if (!s.empty() && (faded(rgba) & 0xFF)) drawText(s.c_str(), x, y - size * 0.73f, size, faded(rgba), align);
}

float textWidth(const std::string& s, float size) {
    int total = 0;
    for (const unsigned char c : s) {
        if (c >= 32 && c < 127) total += kWidths[c - 32];
        else if (c >= 0xC0) total += 650;  // the first byte of a character outside ASCII
    }
    return static_cast<float>(total) / 1000 * size * across;
}

std::string fit(const std::string& s, float size, float w) {
    if (textWidth(s, size) <= w) return s;
    std::string out = s;
    while (!out.empty() && textWidth(out + "...", size) > w) {
        while (!out.empty() && (static_cast<unsigned char>(out.back()) & 0xC0) == 0x80) out.pop_back();
        if (!out.empty()) out.pop_back();
    }
    while (!out.empty() && out.back() == ' ') out.pop_back();
    return out + "...";
}

std::vector<std::string> wrap(const std::string& s, float size, float w, size_t most) {
    std::vector<std::string> lines;
    std::string line;
    for (size_t at = 0; at < s.size();) {
        size_t end = s.find(' ', at);
        if (end == std::string::npos) end = s.size();
        const std::string word = s.substr(at, end - at), longer = line.empty() ? word : line + " " + word;
        if (!line.empty() && textWidth(longer, size) > w) {
            if (lines.size() + 1 == most) {
                lines.push_back(fit(line + " " + s.substr(at), size, w));
                return lines;
            }
            lines.push_back(line);
            line = word;
        } else {
            line = longer;
        }
        at = end + 1;
    }
    if (!line.empty()) lines.push_back(fit(line, size, w));
    return lines;
}

namespace {
constexpr float kCaps[] = {0.030f, 0.046f, 0.064f, 0.090f, 0.124f}, kCapH = 0.030f;  // of the height, at a text size of 0.0175
int capFor(const std::string& name) {
    const float need = textWidth(name, 0.0175f) / across + 0.014f;
    int i = 0;
    while (i < 4 && kCaps[i] < need) i++;
    return i;
}
}  // namespace
float keyWidth(const std::string& name, float size) { return kCaps[capFor(name)] * size / 0.0175f * across; }
float key(const std::string& name, float x, float y, float size) {
    const float w = keyWidth(name, size), h = kCapH * size / 0.0175f;
    if (!image("key" + std::to_string(capFor(name)), x, y - h / 2, w, h)) rect(x, y - h / 2, w, h, 0xFFFFFF28);
    text(fit(name, size, w), x + w / 2, y, size, 0xFFFFFFFF, 1);
    return w;
}

float Glide::to(float target, float seconds, float quickness) {
    if (!set) return jump(target), at;
    at += (target - at) * (1 - std::exp(-seconds * quickness));
    if (std::fabs(target - at) < 0.0006f) at = target;
    return at;
}

}  // namespace style
