// The mouse in the menu. ViceHook passes plugins keys and pad buttons only, so the mouse is read from Windows: a
// low-level mouse hook, on a thread of its own, that runs only while the menu is open. While it runs, clicks and the
// wheel are kept from the game (no shots, no weapon wheel), and so is movement while the game has hidden the pointer
// (VODKA's mouse look): the menu then draws a pointer of its own and moves it by the mouse's movement. With the
// pointer shown (F6 in VODKA unlocks it) the real one is used and the game sees it move.
//
// The thread holds a reference to the plugin and ends with FreeLibraryAndExitThread a moment after the menu closes or
// the plugin's script stops (a reload), so a reload never unloads code it is running. Tests: a stand-in ViceHook.dll
// that exports vicepedsTestMouse gives the mouse instead, and no hook is made.
#pragma once
#include <windows.h>

namespace mouse {

struct Frame {
    bool on = false;      // there is a mouse for the menu this frame
    float x = 0, y = 0;   // where it points, 0..1 of the game window
    bool moved = false;   // since the last frame
    int wheel = 0;        // notches since the last frame, up positive
    bool leftDown = false, leftHeld = false, rightDown = false;
    bool drawOwn = false; // the game hides the real pointer: the menu draws one
};

// From the menu's script, every frame: whether the menu wants the mouse (open, and the setting on).
void want(bool open);
// What the mouse did since the last call.
Frame take();

}  // namespace mouse
