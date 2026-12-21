// What menutest.cpp asks of the pretend game.
#pragma once
#include <windows.h>
#include <cstdint>
#include "types.h"
#ifdef VICEHOOK_BUILDING
#define FAKE __declspec(dllexport)
#else
#define FAKE __declspec(dllimport)
#endif
namespace fake {
constexpr uint64_t refused = 0xBAD;  // a model this game won't make
struct State {
    uint64_t model;       // the player's
    bool visible, frozen;
    int bodies;           // in the whole world, the player's included
    bool camera;          // the plugin's camera is on
    float cameraOff;      // and how far from him
    float moveRate;
    Vector3 at;
};
FAKE void start(uint64_t playerModel);
FAKE void frames(int n);
FAKE int run(int n);  // N frames of running, the plugin acting on 3 of 5; how many pace lines it logged
FAKE void press(DWORD key);
FAKE void screen(bool loading, bool faded);  // a loading screen, a black screen
FAKE State now();
FAKE bool find(uint64_t model, Vector3* at, Vector3* camera, Vector3* towards);  // someone of this model beside the player
FAKE bool shows(const char* text);  // in the last frame
FAKE bool where(const char* text, float* x, float* y);  // where in the last frame (0..1 of the window, its middle height)
FAKE void mouse(float x, float y, int wheel = 0, int buttons = 0);  // the pointer at X, Y; wheel notches; 1 left, 2 right held
FAKE float listScroll(float* x = nullptr);  // where the menu's scroll bar handle is: 0 top .. 1 bottom, -1 none; X its middle
FAKE bool said(const char* text);   // in a notification since the last question
FAKE void dump(const wchar_t* path);  // the last frame's drawing, for tests/overlaypaint.cpp
FAKE void print();
// The character switch and the game's saves (GitHub issue 6, saves.cpp).
FAKE void wheel(bool control, bool pad);  // the game's wheel control held (any key); the pad's d-pad right held
FAKE void switchUnderWay(bool on);        // the game's own character switch has started
FAKE void vehicle(bool on);               // the player sits in a vehicle
FAKE int disabled(uint32_t control);      // DISABLE_CONTROL_ACTION calls for CONTROL since the last question
FAKE int padBlocks();                     // frames the pad's d-pad was kept from the game since the last question
FAKE void wantSave();                     // the game asks for its free-roam autosave
FAKE int saves();                         // saves made so far
FAKE bool holding();                      // the saves are held now
FAKE void gameMoves(uint64_t model);      // the game itself puts the player in a new ped of MODEL (a mission's switch)
FAKE bool standsFree(uint64_t model);     // someone of MODEL besides the player is shown and not frozen
FAKE void autosaving(bool on);            // the game's autosave is being written
FAKE void hideAway(uint64_t model);       // the game hides the one of MODEL besides the player far away (an off-duty lead)
FAKE bool parked(uint64_t model, bool* visible, bool* frozen, Vector3* at);  // the one of MODEL besides the player
}  // namespace fake
