#include "lead.h"

#include <windows.h>

#include <MinHook.h>

#include <atomic>
#include <cstdio>
#include <cstring>

#include "natives.h"
#include "util.h"

namespace lead {
namespace {

// VI_GET_PLAYER_CHARACTER_HASH's handler in Xbox Series 1.0.2.1 (ViceHook's native table for build 1794606036), and
// its first bytes: push rsi; push rdi; sub rsp, 0x28; cmp dword [rcx+0x10], 0. Another build, or other bytes, and
// nothing is hooked.
constexpr uint32_t kBuild = 1794606036u;
constexpr uintptr_t kHandler = 0x4500A90;
constexpr uint8_t kStart[] = {0x56, 0x57, 0x48, 0x83, 0xEC, 0x28, 0x83, 0x79, 0x10, 0x00};
constexpr uint64_t kNative = 0x6BB683FC651CCE47ull;

// A native's call context as the handler reads it: the arguments, then where the result goes.
struct Context {
    uint64_t* args;
    uint64_t* result;
};
using Handler = void (*)(Context*);

Handler g_original = nullptr;
void* g_target = nullptr;
std::atomic<bool> g_changed{false};
std::atomic<uint32_t> g_lead{0};  // the lead's character hash before the change (Jason 0x072B3FF4, Lucia 0xD058819F)
bool g_tried = false;

void detour(Context* c) {
    g_original(c);
    // Player 0's lead, read while the player is a swapped ped: the lead they were. Other answers are the game's.
    const uint32_t lead = g_lead.load();
    if (g_changed.load() && lead && c && c->result && c->args && (c->args[0] & 0xFF) == 0 &&
        static_cast<uint32_t>(*c->result) == 0)
        *c->result = static_cast<uint64_t>(static_cast<int64_t>(static_cast<int32_t>(lead)));
}

}  // namespace

bool install() {
    if (g_tried) return g_target != nullptr;
    g_tried = true;
    char line[200];
    // Looked up, not linked: a ViceHook without them (or the tests' stand-in) still loads the plugin.
    const HMODULE hook = GetModuleHandleW(L"ViceHook.dll");
    const auto version = hook ? reinterpret_cast<uint32_t (*)()>(GetProcAddress(hook, "getGameVersion")) : nullptr;
    const auto gameBase = hook ? reinterpret_cast<void* (*)()>(GetProcAddress(hook, "getGameBase")) : nullptr;
    const uint32_t build = version ? version() : 0;
    auto* base = static_cast<uint8_t*>(gameBase ? gameBase() : nullptr);
    if (build != kBuild || !base) {
        snprintf(line, sizeof line, "VicePeds: lead: game build %u is not the one this knows: the phone stays off while you're "
                 "another character", build);
        logLine(line);
        return false;
    }
    uint8_t* at = base + kHandler;
    __try {
        if (memcmp(at, kStart, sizeof kStart) != 0) {
            logLine("VicePeds: lead: VI_GET_PLAYER_CHARACTER_HASH isn't as expected: the phone stays off while you're another character");
            return false;
        }
    } __except (EXCEPTION_EXECUTE_HANDLER) {
        logLine("VicePeds: lead: the game image couldn't be read: the phone stays off while you're another character");
        return false;
    }
    MH_STATUS st = MH_Initialize();
    if (st != MH_OK && st != MH_ERROR_ALREADY_INITIALIZED) {
        snprintf(line, sizeof line, "VicePeds: lead: MinHook didn't start (%s)", MH_StatusToString(st));
        logLine(line);
        return false;
    }
    st = MH_CreateHook(at, reinterpret_cast<void*>(&detour), reinterpret_cast<void**>(&g_original));
    if (st == MH_OK) st = MH_EnableHook(at);
    snprintf(line, sizeof line, "VicePeds: lead: VI_GET_PLAYER_CHARACTER_HASH at game+0x%llX: %s", static_cast<unsigned long long>(kHandler),
             MH_StatusToString(st));
    logLine(line);
    if (st != MH_OK) {
        MH_RemoveHook(at);
        return false;
    }
    g_target = at;
    return true;
}

void tick(bool changed) {
    if (!changed) {
        g_changed = false;
        // The lead now, from the game's own answer (the hook passes the game's answer through while not changed).
        const int me = PLAYER::GET_PLAYER_INDEX();
        const uint32_t lead = static_cast<uint32_t>(vh::invoke<int>(kNative, me));
        if (lead) g_lead = lead;
        return;
    }
    g_changed = true;
}

uint32_t noted() { return g_lead.load(); }

bool covers() { return g_target != nullptr && g_lead.load() != 0; }

void remove() {
    if (!g_target) return;
    MH_DisableHook(g_target);
    MH_RemoveHook(g_target);
    MH_Uninitialize();
    g_target = nullptr;
}

}  // namespace lead
