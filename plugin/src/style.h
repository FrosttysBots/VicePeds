// What the menu is drawn with: ViceHook's rectangles, text and pictures (the overlay has no other shapes), the pictures
// being built into the plugin (plugin/art, made by tools/menu-art). Colors are 0xRRGGBBAA. Coordinates are 0..1 of the game
// window; sizes called "of the height" are shares of its height, and times UNIT they are shares of its width.
#pragma once
#include <windows.h>
#include <cstdint>
#include <string>
#include <vector>

namespace style {

// Writes the pictures into mods\VicePeds beside the plugin, where the overlay reads them.
void init(HMODULE plugin);
// Everything drawn after this is this solid, 0 to 1. ASPECT: the window's width over its height.
void begin(float opacity, float aspect);
float unit();

uint32_t mix(uint32_t a, uint32_t b, float t);
uint32_t alpha(uint32_t rgba, uint8_t a);

void rect(float x, float y, float w, float h, uint32_t rgba);
// A picture of plugin/art ("pill-teal"), false when there is none.
bool image(const std::string& name, float x, float y, float w, float h, float opacity = 1);

// Text with the middle of its capitals at Y. ALIGN: 0 left, 1 center, 2 right.
void text(const std::string& s, float x, float y, float size, uint32_t rgba, int align = 0);
float textWidth(const std::string& s, float size);
// S cut short with "..." to fit into W.
std::string fit(const std::string& s, float size, float w);
// S in lines no wider than W, at most MOST of them.
std::vector<std::string> wrap(const std::string& s, float size, float w, size_t most);

// A key's name on a key cap, its left edge at X and its middle at Y; returns how wide it is.
float keyWidth(const std::string& name, float size);
float key(const std::string& name, float x, float y, float size);

// A value that glides to where it is sent. Comes to rest, so a still menu isn't painted again and again.
struct Glide {
    float at = 0;
    bool set = false;
    float to(float target, float seconds, float quickness = 18);
    void jump(float target) { at = target, set = true; }
};

}  // namespace style
