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
// The 64-bit model key of the player's ped now.
uint64_t currentModelKey();
// TRUE when the game has the change native this plugin relies on.
bool available();

}  // namespace swap
