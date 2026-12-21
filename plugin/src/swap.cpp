// Port of ViceMenu 0.9.0's Change model (ViceHook menu/menu.cpp, MIT; docs/research/player-model.md).
// SET_PLAYER_MODEL does nothing in 1.0.2.1, so the player moves into a new ped of the model:
// _0x0AB768C90340657C is CHANGE_PLAYER_PED, and the game calls it as (GET_PLAYER_INDEX(), ped, FALSE, TRUE, FALSE).
#include "swap.h"

#include <cstdio>
#include <cwchar>

#include "saves.h"
#include "util.h"

namespace swap {
namespace {

constexpr uint64_t kChangePlayerPed = 0x0AB768C90340657Cull;
constexpr uint64_t kGetEntityModel64 = 0x6DEF2C9A2589560Cull;  // natives.h types the result 32-bit; it is 64
constexpr const wchar_t* kEnvVar = L"CHARACTERSWAP_CHANGED_MODEL";
constexpr const wchar_t* kParkingVar = L"CHARACTERSWAP_PARKING";      // a swap is under way: the ped it parked
constexpr const wchar_t* kViceMenuVar = L"VICEMENU_CHANGED_MODEL";    // ViceMenu's own Change model is in use

Ped g_ownPed;    // the player's own character, parked while they are another model; none while they are themselves
Ped g_modelPed;  // the ped made for the model they are now: the only ped this plugin ever deletes
uint64_t g_ownKey, g_modelKey;  // their models: a handle reused for another entity after a save load won't match
ULONGLONG g_awaySince = 0;      // when the game was first seen to have the player in another ped (tidy)
Vector3 g_parkedAt{};           // where the own character was parked, so tidy can tell whether the game moved it since
bool g_parkedKnown = false;     // (not after a plugin reload until tidy sees the model again)

bool same(Entity a, Entity b) { return a.a == b.a && a.b == b.b; }
Ped me() { return PLAYER::PLAYER_PED_ID(); }
Vehicle myVehicle() { return PED::GET_VEHICLE_PED_IS_USING(me(), FALSE); }
uint64_t modelOf(Entity e) { return vh::invoke<uint64_t>(kGetEntityModel64, e); }

// The ped is there and still the model it was when stored.
bool still(Ped p, uint64_t key) { return p.valid() && ENTITY::DOES_ENTITY_EXIST(p) && modelOf(p) == key; }

void clearState() {
    g_ownPed = g_modelPed = Ped{};
    g_ownKey = g_modelKey = 0;
    g_parkedKnown = false;
}

// Kept in the process environment, which outlives a plugin reload: the reloaded plugin reads it back so
// "Back to my own character" still works.
void remember() {
    wchar_t v[160] = L"";
    if (g_ownPed.valid())
        swprintf(v, 160, L"%llx %llx %llx %llx %llx %llx", static_cast<unsigned long long>(g_ownPed.a),
                 static_cast<unsigned long long>(g_ownPed.b), static_cast<unsigned long long>(g_modelPed.a),
                 static_cast<unsigned long long>(g_modelPed.b), static_cast<unsigned long long>(g_ownKey),
                 static_cast<unsigned long long>(g_modelKey));
    SetEnvironmentVariableW(kEnvVar, g_ownPed.valid() ? v : nullptr);
}

// Marks P as parked by a swap under way, so a plugin reload in the middle of it can unpark P (see recall).
void markParking(Ped p) {
    wchar_t v[80] = L"";
    if (p.valid())
        swprintf(v, 80, L"%llx %llx", static_cast<unsigned long long>(p.a), static_cast<unsigned long long>(p.b));
    SetEnvironmentVariableW(kParkingVar, p.valid() ? v : nullptr);
}

bool viceMenuChanged() {
    wchar_t v[8];
    return GetEnvironmentVariableW(kViceMenuVar, v, 8) > 0;
}

// Parked: hidden, not solid, held where it is, unhurt.
void park(Ped p, bool on) {
    ENTITY::SET_ENTITY_VISIBLE(p, !on);
    ENTITY::SET_ENTITY_COLLISION(p, !on, !on, FALSE);
    ENTITY::FREEZE_ENTITY_POSITION(p, on);
    ENTITY::SET_ENTITY_INVINCIBLE(p, on);
}

void deletePed(Ped p) {
    if (ENTITY::DOES_ENTITY_EXIST(p)) ENTITY::DELETE_ENTITY(reinterpret_cast<Any>(&p));
}

// The game gave the player another ped since the change (a save load, a mission): nothing to undo, so the own
// character and the model's ped are let go and forgotten. The own character is unparked when it is still where it was
// parked, or when the game has shown it again. When the game has moved it and keeps it hidden, the game has taken it
// in hand (it keeps the lead who is off duty hidden far away, at (4000, 4000, 2500), docs/research/player-model.md in
// ViceHook): unfreezing it there would drop it from the sky, so only what the game may not undo is put back (solid,
// can be hurt), and the game shows and frees it when it brings it back. The model's ped is the game's to clear away.
bool forgetIfReplaced() {
    if (!g_ownPed.valid() || same(me(), g_modelPed)) return false;
    const Ped own = g_ownPed;
    Ped model = g_modelPed;
    const bool ownThere = still(own, g_ownKey), known = g_parkedKnown;
    const Vector3 parked = g_parkedAt;
    clearState();
    remember();
    if (ownThere) {
        const Vector3 at = ENTITY::GET_ENTITY_COORDS(own, FALSE);
        const float dx = at.x - parked.x, dy = at.y - parked.y, dz = at.z - parked.z;
        const bool moved = !known || dx * dx + dy * dy + dz * dz > 25.f;  // over 5 m from where it was parked
        if (!moved || ENTITY::IS_ENTITY_VISIBLE(own)) {
            park(own, false);
        } else {
            ENTITY::SET_ENTITY_COLLISION(own, TRUE, TRUE, FALSE);
            ENTITY::SET_ENTITY_INVINCIBLE(own, FALSE);
            logLine("VicePeds: the game moved your own character and keeps it hidden: it is the game's to show again");
        }
    }
    if (model.valid() && ENTITY::DOES_ENTITY_EXIST(model)) ENTITY::SET_PED_AS_NO_LONGER_NEEDED(reinterpret_cast<Any>(&model));
    return true;
}

bool switchTo(Ped p) {
    BOOL said = vh::invoke<BOOL>(kChangePlayerPed, PLAYER::GET_PLAYER_INDEX(), p, FALSE, TRUE, FALSE);
    for (int i = 0; i < 10 && !same(me(), p); i++) WAIT(0);
    if (!same(me(), p)) {
        char l[112];
        snprintf(l, sizeof(l), "VicePeds: CHANGE_PLAYER_PED returned %d and the player ped did not change", said);
        logLine(l);
        return false;
    }
    return true;
}

// Reasons not to swap now, shared by changeTo and backToOwn. Notifies and returns true when one applies.
bool refuse() {
    if (!available()) return notifyf("This game build has no CHANGE_PLAYER_PED"), true;
    // Two plugins each keeping their own "own character" would lose it: one swap tool at a time.
    if (viceMenuChanged()) return notifyf("Go back to your own character in ViceMenu first"), true;
    // During a load or a transition there is no player ped: forgetIfReplaced would drop the own character.
    if (!me().valid()) return notifyf("Wait until you are in control"), true;
    // While dead the game's respawn works on this ped: deleting it is not safe.
    if (ENTITY::IS_ENTITY_DEAD(me())) return notifyf("Wait until you are back on your feet"), true;
    if (myVehicle().valid()) return notifyf("Get out of the vehicle first"), true;
    return false;
}

}  // namespace

bool available() { return nativeExists(kChangePlayerPed) != FALSE; }

void recall() {
    wchar_t v[160];
    unsigned long long n[6];
    if (GetEnvironmentVariableW(kEnvVar, v, 160) &&
        swscanf_s(v, L"%llx %llx %llx %llx %llx %llx", &n[0], &n[1], &n[2], &n[3], &n[4], &n[5]) == 6) {
        g_ownPed = {n[0], n[1]};
        g_modelPed = {n[2], n[3]};
        g_ownKey = n[4];
        g_modelKey = n[5];
    }
    // A reload during a swap ended it half way: the ped it parked may still be the player's, invisible and frozen.
    if (GetEnvironmentVariableW(kParkingVar, v, 80) && swscanf_s(v, L"%llx %llx", &n[0], &n[1]) == 2) {
        Ped parked{n[0], n[1]};
        if (same(me(), parked)) park(parked, false);
        markParking(Ped{});
    }
}

uint64_t currentModelKey() { return modelOf(me()); }

bool isChanged() { return g_ownPed.valid() && same(me(), g_modelPed); }

bool hasOwn() { return g_ownPed.valid(); }

bool inVehicle() { return myVehicle().valid(); }

void tidy() {
    if (!g_ownPed.valid()) return;
    const Ped now = me();
    if (same(now, g_modelPed)) {  // still the model: where the own character is parked, once (after a reload too)
        if (!g_parkedKnown && still(g_ownPed, g_ownKey)) g_parkedAt = ENTITY::GET_ENTITY_COORDS(g_ownPed, FALSE), g_parkedKnown = true;
        g_awaySince = 0;
        return;
    }
    if (!now.valid() || STREAMING::IS_PLAYER_SWITCH_IN_PROGRESS() || !CAM::IS_SCREEN_FADED_IN()) {
        g_awaySince = 0;
        return;
    }
    const ULONGLONG at = GetTickCount64();
    if (!g_awaySince) g_awaySince = at;
    if (at - g_awaySince < 2000) return;  // settled for 2 s
    g_awaySince = 0;
    if (forgetIfReplaced()) logLine("VicePeds: the game put you in another character (a mission's switch, a load): VicePeds let go of the one it parked");
}

bool changeTo(uint64_t modelKey, const char* name) {
    if (refuse()) return false;
    // From now on the game's saves wait: one made as the model would have no lead in it (saves.h).
    saves::holdNow();
    // The game's saves read the player some frames after they are queued: one queued or running now would take the model.
    if (saves::busy()) return notifyf("The game is saving: try again in a moment"), false;
    forgetIfReplaced();
    if (modelKey == currentModelKey()) return notifyf("You are already %s", name), false;
    // Picking the own character's model goes back to the own character instead of making a copy of it.
    if (g_ownPed.valid() && still(g_ownPed, g_ownKey) && g_ownKey == modelKey) return backToOwn();

    Ped cur = me();
    uint64_t curKey = currentModelKey();
    Vector3 at = ENTITY::GET_ENTITY_COORDS(cur, FALSE);
    float heading = ENTITY::GET_ENTITY_HEADING(cur);
    markParking(cur);
    park(cur, true);  // out of the new ped's way
    if (!g_ownPed.valid()) g_parkedAt = at, g_parkedKnown = true;  // the own character is parked here (tidy)
    Ped e{};
    if (!spawnPed(modelKey, at, heading, &e)) {
        park(cur, false);
        markParking(Ped{});
        return notifyf("The game refused %s (ViceHook.log says why)", name), false;
    }
    // Again: a save a game script queued on another thread as the hold went on shows by now (spawnPed waits frames).
    if (saves::busy()) {
        deletePed(e);
        park(cur, false);
        if (!g_ownPed.valid()) g_parkedKnown = false;
        markParking(Ped{});
        return notifyf("The game is saving: try again in a moment"), false;
    }
    // ViceHook 0.9.0's spawnPed leaves the new ped hidden: it exists but isn't drawn (IS_ENTITY_VISIBLE is false).
    // Shown here until ViceHook ships the fix (github.com/0x000NULL/vicehook/pull/28). Harmless once it does.
    ENTITY::SET_ENTITY_VISIBLE(e, TRUE);
    if (!switchTo(e)) {
        deletePed(e);
        park(cur, false);
        markParking(Ped{});
        return notifyf("The game would not let you be %s", name), false;
    }
    ENTITY::SET_ENTITY_VISIBLE(e, TRUE);  // again once it is the player's ped, in case the switch kept it hidden
    if (!g_ownPed.valid()) {  // first change: keep the own character, parked
        g_ownPed = cur;
        g_ownKey = curKey;
    } else {
        deletePed(cur);  // a later change: cur is the last model's ped
    }
    g_modelPed = e;
    g_modelKey = modelKey;
    remember();
    markParking(Ped{});
    char l[200];
    snprintf(l, sizeof(l), "VicePeds: you are now %.80s: asked for %016llx, the game says %016llx", name,
             static_cast<unsigned long long>(modelKey), static_cast<unsigned long long>(currentModelKey()));
    logLine(l);
    notifyf("You are now %s", name);
    return true;
}

bool backToOwn() {
    if (!g_ownPed.valid()) return notifyf("You are already your own character"), false;
    if (refuse()) return false;
    if (forgetIfReplaced()) return notifyf("You are already your own character"), false;
    Ped own = g_ownPed, cur = me();
    if (!still(own, g_ownKey)) {
        clearState();
        remember();
        return notifyf("Your own character is gone: load a save"), false;
    }
    ENTITY::SET_ENTITY_COORDS(own, ENTITY::GET_ENTITY_COORDS(cur, FALSE), FALSE, FALSE, FALSE, FALSE, -1.0f);
    ENTITY::SET_ENTITY_HEADING(own, ENTITY::GET_ENTITY_HEADING(cur));
    markParking(cur);
    park(cur, true);
    park(own, false);
    if (!switchTo(own)) {
        park(own, true);
        park(cur, false);
        markParking(Ped{});
        return notifyf("The game would not switch you back"), false;
    }
    deletePed(cur);
    clearState();
    remember();
    markParking(Ped{});
    notifyf("You are your own character again");
    return true;
}

}  // namespace swap
