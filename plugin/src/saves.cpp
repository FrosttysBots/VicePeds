#include "saves.h"

#include <windows.h>

#include <cstdint>

#include "natives.h"
#include "swap.h"
#include "util.h"

namespace saves {
namespace {

// ViceHook's save guard, looked up, not linked, so an older ViceHook still loads the plugin (since ViceHook 0.9.1).
using Hold = uint32_t (*)(DWORD);
using Drop = void (*)(uint32_t);
using Running = int (*)();
constexpr uint32_t kCantHold = 0xFFFFFFFF;  // holdGameSaves: neither of the game's save natives could be hooked
constexpr uint32_t kAutosave = 4;           // holdGameSaves' bit for the free-roam autosave (bits 0, 1: story saves)
// Long, as ViceMenu's: the hold must outlast the pause menu, where scripts may not run. tick ends it as soon as it can.
constexpr DWORD kHoldMs = 600000;
constexpr ULONGLONG kRetryMs = 5000;  // going back is tried again this often while it can't be done

Hold g_hold = nullptr;
Drop g_drop = nullptr;
Running g_running = nullptr;
bool g_looked = false;
bool g_holding = false;  // this plugin holds the game's saves now
ULONGLONG g_triedAt = 0; // when going back was last tried for the saves waiting now
bool g_told = false;     // told to get out of the vehicle while they wait

void look() {
    g_looked = true;
    const HMODULE hook = GetModuleHandleW(L"ViceHook.dll");
    if (hook) {
        g_hold = reinterpret_cast<Hold>(GetProcAddress(hook, "holdGameSaves"));
        g_drop = reinterpret_cast<Drop>(GetProcAddress(hook, "dropHeldSaves"));
        g_running = reinterpret_cast<Running>(GetProcAddress(hook, "autosaveRunning"));
    }
    logLine(g_hold ? "VicePeds: saves: the game's saves wait while you are another character, and you go back to your own for them"
                   : "VicePeds: saves: this ViceHook can't hold the game's saves (0.9.1 and later can), so they aren't held");
}

// Holds for kHoldMs more; the saves waiting, or kCantHold (then nothing is held from now on).
uint32_t hold() {
    const uint32_t waiting = g_hold(kHoldMs);
    if (waiting == kCantHold) {
        logLine("VicePeds: saves: ViceHook couldn't hook the game's saves, so they aren't held");
        g_hold = nullptr, g_holding = false;
        return kCantHold;
    }
    g_holding = true;
    return waiting;
}

// Lets the saves go: ViceHook makes the ones waiting at the end of this tick.
void release() {
    if (!g_holding) return;
    g_hold(0);
    g_holding = false, g_triedAt = 0, g_told = false;
}

}  // namespace

bool busy() {
    return (g_running && g_running() == 1) || MISC::_GET_STATUS_OF_SAVEGAME_OPERATION(0) == 1 ||
           MISC::_GET_STATUS_OF_SAVEGAME_OPERATION(1) == 1;
}

void holdNow() {
    if (!g_looked) look();
    if (g_hold) hold();
}

void tick() {
    if (!g_looked) look();
    if (!g_hold) return;
    if (!swap::hasOwn()) return release();  // yourself (or a swap that didn't happen): the saves go
    const bool changed = swap::isChanged();
    if (!changed && PLAYER::PLAYER_PED_ID().valid()) {
        // The game moved you into a character of its own (a mission's switch, a load). An autosave that waited is
        // dropped, not made now (the game holds autosaves in missions; free roam asks again within 5 minutes); the
        // story saves go, made as the lead you are now. On a frame with no player (a load screen) the saves wait on.
        if (g_holding && g_drop && (g_hold(kHoldMs) & kAutosave)) {
            g_drop(kAutosave);
            logLine("VicePeds: saves: the game moved you while its autosave waited: that one is dropped, the game asks again later");
        }
        return release();
    }
    const uint32_t waiting = hold();
    if (waiting == kCantHold) return;
    if (!waiting) {
        g_triedAt = 0, g_told = false;
        return;
    }
    if (!changed) return;  // no player this frame: nothing to go back from yet
    if (swap::inVehicle()) {  // a swap doesn't go back from a seat: the saves wait until you get out
        if (!g_told) notifyf("The game wants to save: get out of the vehicle and it saves, as your own character");
        g_told = true;
        return;
    }
    if (busy()) return;  // not while a save is being written, as the game's own lead switch checks
    const ULONGLONG now = GetTickCount64();
    if (g_triedAt && now - g_triedAt < kRetryMs) return;
    g_triedAt = now;
    logLine("VicePeds: saves: the game wants to save: going back to your own character for it");
    if (swap::backToOwn()) notifyf("The game is saving: you are your own character again");
}

}  // namespace saves
