#include "places.h"

#include <algorithm>
#include <cstdio>
#include <vector>

#include <windows.h>

#include "custom.h"
#include "lead.h"
#include "natives.h"
#include "phone.h"
#include "saves.h"
#include "swap.h"
#include "util.h"

namespace places {
namespace {

constexpr ULONGLONG kSettle = 3000;  // ms as that lead in your own ped, with the screen up, before the change
constexpr ULONGLONG kHold = 150;     // ms the wheel is held before you go back to your own ped

// The game's controls for the character wheel, by the joaat of their names, as the game's own list of control names has
// them (build 1794606036, beside INPUT_PHONE 0x4CF871D0, the hash ViceHook's phone tests use). Held, the wheel control
// opens the wheel (VODKA's DpadRight: E and Right by default); the switch control changes lead in it (RB: Q).
constexpr Hash kWheelControl = 0x972F8D1E;   // INPUT_CHARACTER_WHEEL
constexpr Hash kSwitchControl = 0x970EED9E;  // INPUT_SWITCH_CHARACTER
constexpr WORD kPadDpadRight = 0x0008;       // XINPUT_GAMEPAD_DPAD_RIGHT, the pad's wheel button

uint32_t g_lastLead = 0;
ULONGLONG g_since = 0;
uint32_t g_heldLead = 0;  // don't change while this lead...
std::string g_heldPick;   // ...is set to this
ULONGLONG g_holdUntil = 0;  // ...until then (0: until you switch)
std::vector<int> g_wheelKeys;  // VODKA's d-pad right: held, it opens the character wheel
std::vector<int> g_pickKeys;   // and RB, which switches lead in it
bool g_keysRead = false;
ULONGLONG g_heldSince = 0;  // when the wheel went down (0: it isn't down)
bool g_triedThisHold = false;  // going back was tried in this hold: once, so a refusal is said once, not every frame
bool g_switchSeen = false;     // the game's switch now under way was seen: going back is tried once per switch
std::vector<custom::Loaded> g_loaded;  // who the loader put in the game at this start
bool g_read = false;
bool g_wasChanged = false;

bool gameInFront() {
    DWORD pid = 0;
    GetWindowThreadProcessId(GetForegroundWindow(), &pid);
    return pid == GetCurrentProcessId();
}

// The pad's wheel button, from every pad ViceHook reads (XInput, and SDL 3 pads under larp; never blocked). Looked up,
// not linked, as lead.cpp looks up its calls: getPadState came with ViceHook 0.6.0.
bool padWheelDown() {
    using GetPad = BOOL (*)(VhPad*);
    static const GetPad get = [] {
        const HMODULE hook = GetModuleHandleW(L"ViceHook.dll");
        return hook ? reinterpret_cast<GetPad>(GetProcAddress(hook, "getPadState")) : nullptr;
    }();
    VhPad pad{};
    return get && get(&pad) && (pad.buttons & kPadDpadRight) != 0;
}

// The game's character switch crashes the game when it starts in a ped a swap made (GitHub issue 6), so it never
// starts there. While you are that ped the wheel's two controls are off, and holding the wheel (a key, a pad, or
// whatever the game reads as the wheel) brings you back to your own ped first; the switch then runs from there.
// Until you are back, the switch keys (RB) and the pad's d-pad are kept from the game too. In a vehicle you stay
// who you are (a swap doesn't go back from a seat), so there is no switch there.
void guardSwitch(bool menuOpen) {
    if (!g_keysRead) {
        g_wheelKeys = phone::keysFor("DpadRight", 'E');
        g_pickKeys = phone::keysFor("RB", 'Q');
        g_keysRead = true;
        char line[200];
        snprintf(line, sizeof line, "VicePeds: switch: the character wheel is off while you are another character; holding it (%zu key%s, "
                 "the pad or the game's wheel control) brings you back to your own character first", g_wheelKeys.size(),
                 g_wheelKeys.size() == 1 ? "" : "s");
        logLine(line);
    }
    // What the game reads as the wheel, whatever key or pad works it: read before this frame's switch-off below.
    bool control = false;
    for (int pad = 0; pad <= 2; pad++) control = control || PAD::IS_CONTROL_PRESSED(pad, kWheelControl);
    for (int pad = 0; pad <= 2; pad++) {
        PAD::DISABLE_CONTROL_ACTION(pad, kWheelControl, FALSE);
        PAD::DISABLE_CONTROL_ACTION(pad, kSwitchControl, FALSE);
    }
    bool keys = false;
    for (const int vk : g_wheelKeys)
        if (GetAsyncKeyState(vk) & 0x8000) keys = true;
    const bool pad = padWheelDown();
    const bool down = !menuOpen && (control || pad || (keys && gameInFront()));
    const ULONGLONG now = GetTickCount64();
    if (!down) g_heldSince = 0, g_triedThisHold = false;
    else if (!g_heldSince) g_heldSince = now;
    if (g_heldSince) {
        for (const int vk : g_pickKeys) blockGameKey(vk);  // no switching from this ped
        if (pad) blockGameInput(VH_BLOCK_PAD_NAV);           // nor the pad's wheel: the game doesn't see the d-pad
    }
    const bool held = g_heldSince && now - g_heldSince >= kHold && !g_triedThisHold;
    const bool started = STREAMING::IS_PLAYER_SWITCH_IN_PROGRESS();  // one the game started itself (a mission)
    if (!started) g_switchSeen = false;
    const bool newSwitch = started && !g_switchSeen;
    if (!held && !newSwitch) return;
    if (held) g_triedThisHold = true;
    if (newSwitch) {
        g_switchSeen = true;
        logLine("VicePeds: switch: the game started a character switch while you are another character: going back first");
    }
    if (held && PED::GET_VEHICLE_PED_IS_USING(PLAYER::PLAYER_PED_ID(), FALSE).valid()) {
        notifyf("To switch characters, get out of the vehicle first");
        return;
    }
    const uint32_t lead = lead::noted();
    if (!swap::backToOwn()) return;
    g_heldSince = 0;
    g_triedThisHold = false;
    if (const int who = whoOf(lead); who >= 0) {
        g_heldLead = lead;
        g_heldPick = custom::place(who);
        g_holdUntil = GetTickCount64() + 15000;  // time to switch; then you become your pick again
        if (held) notifyf("Back as %s for the switch", name(who));
    }
}

}  // namespace

int whoOf(uint32_t lead) { return lead == kJason ? 0 : lead == kLucia ? 1 : -1; }
const char* name(int who) { return who == 1 ? "Lucia" : "Jason"; }

void holdOff() {
    const int who = whoOf(lead::noted());
    if (who < 0) return;
    g_heldLead = lead::noted();
    g_heldPick = custom::place(who);
    g_holdUntil = 0;
}

void changed(int who) {
    if (whoOf(g_heldLead) == who) g_heldLead = 0;
    g_since = GetTickCount64() - kSettle;  // no need to wait again
}

void tick(bool menuOpen) {
    swap::tidy();  // where your own character is parked, and letting it go once the game has moved you itself
    const bool changedNow = swap::isChanged();
    if (changedNow) {
        g_wasChanged = true;
        guardSwitch(menuOpen);
        return;
    }
    g_heldSince = 0, g_triedThisHold = false, g_switchSeen = false;
    const ULONGLONG now = GetTickCount64();
    if (g_wasChanged) {  // back in an own ped: the game replaced it (a switch, a respawn) or the menu brought you back
        g_wasChanged = false;
        g_since = now;
    }
    const uint32_t lead = lead::noted();
    const int who = whoOf(lead);
    if (who < 0) return;
    if (lead != g_lastLead) {
        g_lastLead = lead, g_since = now;
        if (g_heldLead != lead) g_heldLead = 0;
    }
    if (now - g_since < kSettle) return;
    static ULONGLONG lastRead = 0;
    static std::string pick[2];
    if (now - lastRead > 1000) {  // the file is small, but not every frame
        lastRead = now;
        pick[0] = custom::place(0), pick[1] = custom::place(1);
    }
    const std::string& file = pick[who];
    if (g_heldLead && g_holdUntil && now >= g_holdUntil) g_heldLead = 0;
    if (file.empty() || (g_heldLead == lead && g_heldPick == file)) return;
    if (custom::builtAtStart(who) == file) return;  // in the game's files at this start: the game draws them itself
    if (!g_read) g_loaded = custom::start().loaded, g_read = true;
    const auto c = std::find_if(g_loaded.begin(), g_loaded.end(), [&](const custom::Loaded& l) { return l.file == file; });
    if (c == g_loaded.end()) return;  // set after this start: the next start loads them
    const int me = PLAYER::GET_PLAYER_INDEX();
    const Entity ped = PLAYER::PLAYER_PED_ID();
    if (STREAMING::IS_PLAYER_SWITCH_IN_PROGRESS() || !CAM::IS_SCREEN_FADED_IN() || !PLAYER::IS_PLAYER_PLAYING(me) ||
        PED::IS_PED_DEAD_OR_DYING(ped, TRUE) || saves::busy())  // a save being made: the pick waits until it is done
        return;
    if (swap::currentModelKey() == c->key) return;
    if (!swap::changeTo(c->key, c->name.c_str()) && !saves::busy()) {  // don't try again and again (but after a save)
        g_heldLead = lead;
        g_heldPick = file;
    }
}

}  // namespace places
