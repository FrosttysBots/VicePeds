// The outfit probe (Settings -> Outfit probe): which of the game's kits (wearable items: clothes, body skin,
// teeth) the player's inventory holds. GTA VI dresses the player from his inventory, as RDR2 does, and no data
// file says which kits Jason or Lucia wear; this finds out in game, for the model writer (tools/zdd/NOTES.md).
//
// It asks _INVENTORY_GET_INVENTORY_ITEM_COUNT_WITH_ITEMID, the plain native ViceHook reads the cash balance
// with, for every kit id of character_kits_streamed.zmt, a few hundred a frame. Nothing is changed. It runs as
// its own script, so a fault in the game stops only the probe, not the menu. The result goes to
// mods\VicePeds-probe.txt and ViceHook.log.
#pragma once
#include <windows.h>

namespace probe {

// Where to write the result (the folder of the .asi). Call once, from the menu's script.
void init(HMODULE plugin);
// Start a probe of the current player (ignored while one runs).
void request();
bool running();

// The probe's script.
void scriptMain();

}  // namespace probe
