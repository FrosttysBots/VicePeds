// The notice shown on arriving in the game: the mod's name and the key that opens the menu.
#pragma once
#include <cstdint>
#include <string>

namespace welcome {

// Tells when the player has arrived, once per load: a loading screen, or no player at all, starts the next arrival.
// Dying or a mission fading the screen doesn't.
class Arrival {
public:
    // Call every frame; true on the frame he arrives. NOW is in milliseconds.
    bool step(bool player, bool loading, bool faded, uint64_t now) {
        // A loading screen this long with a player standing there isn't one: the game's answer can't be trusted.
        if (!loading || !player) loadingSince = 0;
        else if (!loadingSince) loadingSince = now;
        if (loadingSince && now - loadingSince > kLongest) loading = false;
        if (!player || loading) {
            waiting = true;
            since = 0;
            return false;
        }
        if (!waiting) return false;
        if (faded) return since = 0, false;
        if (!since) since = now;
        if (now - since < kSettle) return false;
        waiting = false;
        return true;
    }

private:
    static constexpr uint64_t kSettle = 1500, kLongest = 180000;
    bool waiting = true;
    uint64_t since = 0, loadingSince = 0;
};

// How solid the notice is AGE milliseconds after it appeared, 0 to 1: it fades in, stays, and fades out.
constexpr uint64_t kShown = 9000;
float strength(uint64_t age);

// Draws it at the top of the screen. KEY is the menu key's name.
void draw(const char* key, float strength, float aspect);

// The card for the Jason / Lucia build, near the bottom of the screen: TITLE, LINE under it, and a bar PROGRESS full
// (0 to 1; below 0 none).
void drawBuild(const std::string& title, const std::string& line, float progress, float aspect);

}  // namespace welcome
