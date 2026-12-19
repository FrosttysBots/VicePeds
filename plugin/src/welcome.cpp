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

void welcome::drawBuild(const std::string& title, const std::string& line, float progress, float aspect) {
    style::begin(1, aspect);
    const float u = style::unit(), w = 0.56f * u, h = 0.118f, x = 0.5f - w / 2, y = 0.80f;
    if (!style::image("card", x, y, w, h)) style::rect(x + 0.01f * u, y + 0.01f, w - 0.02f * u, h - 0.02f, 0x181121F5);
    const float left = x + 0.03f * u, right = x + w - 0.03f * u;
    style::text(style::fit(title, 0.024f, right - left), left, y + 0.032f, 0.024f, 0xFFFFFFFF);
    style::text(style::fit(line, 0.0175f, right - left), left, y + 0.060f, 0.0175f, 0xC9BDD0FF);
    if (progress < 0) return;
    const float by = y + 0.080f, bh = 0.012f;
    style::rect(left, by, right - left, bh, 0x3A2F45FF);
    style::rect(left, by, (right - left) * progress, bh, 0x2EC4B6FF);
}
