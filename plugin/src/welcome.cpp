#include "welcome.h"

#include <algorithm>

#include "style.h"

namespace welcome {

float strength(uint64_t age) {
    if (age >= kShown) return 0;
    const float in = static_cast<float>(age) / 350.f, out = static_cast<float>(kShown - age) / 600.f;
    return std::clamp(std::min(in, out), 0.f, 1.f);
}

void draw(const char* key, float strength, float aspect) {
    if (strength <= 0) return;
    style::begin(strength, aspect);
    const float u = style::unit(), w = 0.50f * u, h = 0.112f, x = 0.5f - w / 2;
    const float y = 0.045f - 0.02f * (1 - strength);  // slides down as it appears
    if (!style::image("card", x, y, w, h)) style::rect(x + 0.01f * u, y + 0.01f, w - 0.02f * u, h - 0.02f, 0x181121F5);
    const float mark = 0.074f, left = x + 0.022f * u, mid = y + h / 2, at = left + (mark + 0.018f) * u;
    style::image("mark", left, mid - mark / 2, mark * u, mark);
    style::text("VicePeds", at, mid - 0.0165f, 0.029f, 0xFFFFFFFF);
    const float size = 0.0195f, line = mid + 0.0195f, gap = 0.010f * u;
    style::text("Press", at, line, size, 0xC9BDD0FF);
    const float chip = at + style::textWidth("Press", size) + gap;
    style::text("to open the menu", chip + style::key(key, chip, line, 0.0175f) + gap, line, size, 0xC9BDD0FF);
}

}  // namespace welcome
