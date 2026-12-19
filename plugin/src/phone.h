// The phone while the player is another character. The game's phone apps (Call, ...) look up which lead holds the phone
// by the player's own ped: in a ped made by a swap they find none and the game crashes (an app's script reads its list
// at -1). So while the player is changed, the key that takes the phone out is kept from the game, and a phone that
// comes out anyway (a pad's d-pad up, which ViceHook can't keep from the game alone) is put away at once.
#pragma once
#include <vector>

namespace phone {

// The keyboard keys VODKA's bindings give a game control ("DpadUp"); FALLBACK when the control isn't there.
std::vector<int> keysFor(const char* control, int fallback, bool* found = nullptr);

// Every frame, on the script fiber. CHANGED: the player is in a ped a swap made.
void tick(bool changed);

}  // namespace phone
