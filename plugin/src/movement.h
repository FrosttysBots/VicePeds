// Walk and run speed, jump height and staying upright: the Movement page of the menu. Script fiber only.
#pragma once
#include <string>

namespace movement {
struct Option {
    const char* label;
    float times;  // 1: the game's own, 0: match my size
};
extern const Option kSpeeds[], kJumps[];
extern const int kSpeedCount, kJumpCount;
enum class Upright { Off, WithCamera, Always };

// The choices, as positions in the lists above.
extern int speed, jump;
extern Upright upright;

// Every tick, with the menu open or not. HEIGHT: the custom model's, 0 without one. CAMERA: the custom camera is on.
void tick(float height, bool camera);
// What "Match my size" comes to now: "2.2x", or "no custom model".
std::string matchText(bool forJump, float height);
}  // namespace movement
