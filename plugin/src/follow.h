#pragma once
#include <cstdint>
#include <string>
#include <utility>
#include <vector>
namespace follow {
void init(const std::wstring& directory);
// The new characters that are loaded: model key and height in metres. The camera fits them too, while the player is one.
void setHeights(std::vector<std::pair<uint64_t, float>> characters);
void describe();
void tick(bool enabled);
extern float zoom;    // the user's own nearer (below 1) or farther
bool active();        // the custom camera is in use (or the game's, where that fits the model by itself)
float heightOf(uint64_t model);  // a custom model's height, 0 for anyone else
float modelHeight();  // of the custom model the player is (the installed one, or a new character): else 0
}
