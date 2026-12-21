// Changing which character the player is, the way the game's own lead switch does: spawn a ped of the model
// and move the player into it with CHANGE_PLAYER_PED. Script fiber only (these call natives and WAIT).
#pragma once
#include <cstdint>
#include "natives.h"

namespace swap {

// Reads back the peds of a change made before a plugin reload (Insert).
void recall();
// Becomes a new ped of MODELKEY. NAME is for messages. Notifies the player either way.
bool changeTo(uint64_t modelKey, const char* name);
// Back to the character the player had before the first change.
bool backToOwn();
// True while the player is a changed model (and the game hasn't replaced the ped since).
bool isChanged();
// True from a change until VicePeds lets go of the own character it parked: the player is (or was, until the game
// moved them and tidy caught up) another character.
bool hasOwn();
// True while the player sits in a vehicle (a swap doesn't go back from a seat).
bool inVehicle();
// Every frame. When the game itself has moved the player into another ped since a change (a mission's own lead
// switch, a load), and that has settled for 2 s: the own character is let go and forgotten, so the lead you left
// doesn't stay hidden and frozen as your partner. It is shown and freed again unless the game has taken it in hand
// (moved it and keeps it hidden, as it keeps the lead who is off duty); the model's ped is left to the game.
void tidy();
// The 64-bit model key of the player's ped now.
uint64_t currentModelKey();
// TRUE when the game has the change native this plugin relies on.
bool available();

}  // namespace swap
