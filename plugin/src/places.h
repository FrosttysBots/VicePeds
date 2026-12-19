// Jason and Lucia as characters of your own: who is set for each (custom::place) is who you become, right away,
// whenever you are that lead in your own ped. Script fiber only (it changes the player with swap::changeTo).
#pragma once
#include <cstdint>
#include <string>

namespace places {

constexpr uint32_t kJason = 0x072B3FF4, kLucia = 0xD058819F;  // VI_GET_PLAYER_CHARACTER_HASH's answers
// 0 for Jason, 1 for Lucia, -1 for anyone else.
int whoOf(uint32_t lead);
// The menu's names: "Jason", "Lucia".
const char* name(int who);

// Every frame, after lead::tick. MENU_OPEN: the F3 menu has the keys.
// Also keeps the game's character switch from starting in a ped a swap made (the switch crashes the game there):
// holding the wheel key (VODKA's DpadRight, E) first brings you back to your own ped, and RB (Q) waits till then.
void tick(bool menuOpen);
// "Back to my own character": stay yourself as this lead until you switch, or a new pick is set.
void holdOff();
// A new pick was set for WHO: it applies the next time you are that lead in your own ped (now, if you are).
void changed(int who);

}  // namespace places
