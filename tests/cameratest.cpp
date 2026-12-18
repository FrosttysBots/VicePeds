#include "framing.h"
#include "camera_profile.h"
#include <limits>

int wmain(int argc, wchar_t** argv) {
    if (argc == 2) {
        const auto h = follow::readHeights(std::wstring(argv[1]) + L"\\");
        printf("Profile heights %.3f m %.3f m\n", h.jason, h.lucia);
        return h.jason > 0 || h.lucia > 0 ? 0 : 1;
    }
    const Vector3 root{10, 20, 6}, cam{10.5f, 17, 7};
    Vector3 at;
    for (float height : {0.915f, 1.83f, 8.35f}) {
        if (!follow::position(root, cam, height, at)) return 1;
        const float scale = follow::times(std::sqrt(10.25f), height);
        if (std::fabs(scale - height / 1.83f) > .0001f) return 5;
        if (std::fabs(at.x - 10 - .5f * scale) > .0001f ||
            std::fabs(at.y - 20 + 3 * scale) > .0001f ||
            std::fabs(at.z - 5 - 2 * scale) > .0001f) return 2;
    }
    if (!follow::position(root, {13,20,7}, 8.35f, at) || at.x < 23 || at.y != 20) return 3;
    if (follow::position(root, root, 8.35f, at) || follow::position(root, cam, 0, at) ||
        follow::position(root, cam, std::numeric_limits<float>::quiet_NaN(), at)) return 4;
    // However far off the game's camera is, a giant's ends up about two of his heights away and never jumps.
    float before = 0;
    for (float d = .8f; d < 27; d += .01f) {
        if (!follow::position({0,0,1}, {0,-d,1}, 9.15f, at)) return 6;
        const float now = std::sqrt(follow::distanceSquared({0,0,1}, at));
        if (now > std::fmax(d, 18.f) + .01f || now < d - .01f || (before && std::fabs(now - before) > .07f)) return 7;
        before = now;
    }
    // The shot that was 80 m away: the game's camera 16 m off for the 9.15 m robot.
    if (!follow::position({0,0,1}, {0,-15,6.5f}, 9.15f, at) || follow::distanceSquared({0,0,1}, at) > 20 * 20) return 8;
    if (!follow::framedByGame(16, 9.15f) || follow::framedByGame(4.5f, 9.15f) || follow::framedByGame(16, 1.83f)) return 9;
    // The user's own setting halves the way to his chest; the game's own framing stays as it is at 100%.
    Vector3 half;
    follow::position({0,0,1}, {0,-15,6.5f}, 9.15f, at, 1, true);
    if (follow::distanceSquared(at, {0,-15,6.5f}) > .0001f) return 10;
    follow::position({0,0,1}, {0,-15,6.5f}, 9.15f, half, .5f, true);
    if (std::fabs(half.y + 7.5f) > .001f || std::fabs(half.z - (5.49f + 6.5f) / 2) > .001f) return 11;
    return 0;
}
