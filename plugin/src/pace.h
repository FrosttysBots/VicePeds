// The sums behind the movement options, without the game, so tests/pacetest.cpp can check them.
#pragma once
#include <algorithm>
#include <cmath>

namespace movement {
constexpr float personHeight = 1.83f;
constexpr float gravity = 9.8f;
constexpr float plainJump = 0.7f;   // how high a normal jump rises, m
constexpr float jumpPush = 0.25f;   // how long a jump is pushed up, s

// What an option multiplies by: MATCH follows the body's size, as bigger animals are faster but take slower steps.
inline float speedFor(float option, float height) { return option > 0 ? option : std::sqrt(height / personHeight); }
inline float jumpFor(float option, float height) { return option > 0 ? option : std::max(1.f, height / personHeight); }

// How fast the walk cycle plays. The game takes 0 to 1.15 and ignores the rest. A big body on "match" takes slower
// steps (its legs already reach further); otherwise the steps keep up with the speed as far as they can.
inline float stepRate(float option, float height) {
    const float times = speedFor(option, height);
    if (option <= 0 && height > personHeight) return std::max(0.45f, 1.f / times);
    return std::clamp(times, 0.2f, 1.15f);
}

// The upward speed that lifts a jump to TIMES the normal height, when it is held for jumpPush seconds and gravity
// does the rest: rise = v * t + v * v / 2g.
inline float jumpSpeed(float times) {
    const float h = plainJump * times;
    return gravity * (std::sqrt(jumpPush * jumpPush + 2 * h / gravity) - jumpPush);
}

// Holds a walking speed the game keeps pulling back to its own: each tick, PUSH moves by part of what was missing.
struct Pace {
    float push = 0;
    float next(float target, float measured) {
        if (push <= 0) push = target;
        if (measured < target * 0.15f) return push = target;  // just starting, or against a wall: don't wind up
        push = std::clamp(push + (target - measured) * 0.35f, target * 0.5f, target * 2.5f);
        return push;
    }
};
}  // namespace movement
