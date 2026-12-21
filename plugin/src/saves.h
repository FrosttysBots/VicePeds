// The game's own saves wait while the player is a character a swap made: such a save has no lead in it, and loads as
// the other lead (ViceHook's tests in game, 2026-12-12; docs/research/player-model.md "Saves while changed" there).
// When one waits, the player goes back to their own character and it is made. ViceHook does the holding (holdGameSaves,
// since ViceHook 0.9.1), the way its own ViceMenu does for its Change model; under an older ViceHook nothing is held.
// A save from the pause menu is never held. Script fiber only.
#pragma once

namespace saves {

// Every frame, after places::tick.
void tick();
// Before a swap starts: from now on the game's saves wait (one queued during the swap's frames would read the model).
// tick lets them go again if the swap doesn't happen.
void holdNow();
// True while one of the game's saves is queued or being written (they read the player some frames after they are
// queued): no swap now.
bool busy();

}  // namespace saves
