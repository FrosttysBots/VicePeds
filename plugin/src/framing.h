#pragma once
#include <cmath>
#include "types.h"

namespace follow {
constexpr float referenceHeight = 1.83f;
inline float distanceSquared(Vector3 a, Vector3 b) {
    const float x = a.x - b.x, y = a.y - b.y, z = a.z - b.z;
    return x*x + y*y + z*z;
}

// How far off a model should be at most, in his own heights: Jason seen from about 3.5 m.
constexpr float fullView = 1.9f;

// How many times the game's own distance the camera should have. The game backs its camera off by itself for a bigger
// body (the fitted collision), so multiplying by the model's size alone counted it twice: a 9 m robot from 80 m away.
inline float times(float distance, float height) {
    const float scaled = distance * height / referenceHeight;
    const float want = height >= referenceHeight ? std::fmax(distance, std::fmin(scaled, fullView * height))
                                                 : std::fmin(distance, std::fmax(scaled, height));
    return want / distance;
}

// The game's camera is already far enough off for the model's size, which Jason's own never is (4.5 m at most).
inline bool framedByGame(float distance, float height) {
    return height > 1.5f * referenceHeight && distance > std::fmax(6.5f, 1.1f * height);
}

// Jason's root stays about a metre above the soles even with the importer's own skeleton.
// A similarity about the soles keeps projected height and shoulder offset at the original FOV.
inline bool position(Vector3 root, Vector3 gameplay, float height, Vector3& result, float nearer = 1.f,
                     bool asItIs = false) {
    if (!(height >= 0.1f && height <= 100.f)) return false;
    const float distance = distanceSquared(root, gameplay);
    if (!(distance > 0.49f && distance < std::fmax(400.f, 9 * height * height))) return false;
    const float scale = asItIs ? 1.f : times(std::sqrt(distance), height);
    const float floor = root.z - 1.f;
    result = {root.x + (gameplay.x - root.x) * scale,
              root.y + (gameplay.y - root.y) * scale,
              floor + (gameplay.z - floor) * scale};
    // The user's own nearer or farther goes towards his chest, so he stays in the picture.
    const Vector3 chest{root.x, root.y, floor + .6f * height};
    result = {chest.x + (result.x - chest.x) * nearer, chest.y + (result.y - chest.y) * nearer,
              chest.z + (result.z - chest.z) * nearer};
    return true;
}
}
