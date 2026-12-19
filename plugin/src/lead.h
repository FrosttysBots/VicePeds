// Who the game thinks the player is, while they are in a ped a swap made.
//
// The game keeps the lead (Jason or Lucia) on the player's own ped, as a component of it: a ped a swap makes has none,
// so VI_GET_PLAYER_CHARACTER_HASH answers 0 for it. The phone's apps look up the lead's contacts by that hash, find
// nothing for 0 and read through the empty result: the game crashes (an app opened in a swapped ped). So while the
// player is changed, that native answers with the lead they were before the change. Nothing else is touched.
#pragma once
#include <cstdint>

namespace lead {

// Once, on the script fiber after the game is up. False when this game build or the native isn't the one this
// was made for: nothing is changed then, and the phone stays guarded (phone.h).
bool install();
// Every frame. CHANGED: the player is in a ped a swap made. While not, the lead they are is noted.
void tick(bool changed);
// The lead the player was last seen as in their own ped (Jason 0x072B3FF4, Lucia 0xD058819F), 0 before that.
uint32_t noted();
// True when the native answers for a changed player (installed, and a lead noted).
bool covers();
// Before the plugin is unloaded (a reload) or the game exits.
void remove();

}  // namespace lead
