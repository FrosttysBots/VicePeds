// Plays the movement options' sums against a stand-in for the game: it ticks 60 times a second, sets its own walking
// speed back at once, and lets the plugin act only every third to fifth frame, as larp does.
#include <cstdio>
#include "pace.h"

int bad = 0;
void check(bool ok, const char* what, double got) {
    printf("%s  %s (%.2f)\n", ok ? "ok  " : "FAIL", what, got);
    if (!ok) bad++;
}

// The mean speed reached asking for TARGET where the game wants OWN, with EVERY frames between ticks, when a frame
// keeps KEEP of the speed it was given.
double walk(float own, float target, int every, float keep) {
    movement::Pace pace;
    float v = own;
    double moved = 0, late = 0;
    for (int i = 0; i < 600; i++) {
        moved += v / 60;
        if (i >= 300) late += v / 60;
        v = own + (v - own) * keep;
        if ((i + 1) % every == 0) v = pace.next(target, float(moved * 60 / every)), moved = 0;
    }
    return late / 5;
}

int main() {
    using namespace movement;
    for (int every : {3, 4, 5}) {
        for (float keep : {0.6f, 0.85f, 1.f}) {
            const double got = walk(6.6f, 13.2f, every, keep);
            check(got > 13.2 * 0.8 && got < 13.2 * 1.2, "sprint at 2x holds", got);
        }
        const double worst = walk(6.6f, 33.f, every, 0.f);
        check(worst < 33 * 1.2, "a push the game undoes at once never overshoots", worst);
    }
    Pace wall;
    wall.next(13, 13);
    for (int i = 0; i < 50; i++) wall.next(13, 0.2f);
    check(wall.push <= 13.01f, "against a wall the push doesn't grow", wall.push);

    check(std::fabs(speedFor(0, 9.15f) - 2.236f) < 0.01f, "a 9.15 m body walks 2.2x as fast", speedFor(0, 9.15f));
    check(std::fabs(stepRate(0, 9.15f) * 2.236f - 1) < 0.02f || stepRate(0, 9.15f) == 0.45f, "with slower steps", stepRate(0, 9.15f));
    check(speedFor(0, 0.12f) < 0.3f && stepRate(0, 0.12f) >= 0.2f, "a mouse is slow", speedFor(0, 0.12f));
    for (float o : {0.f, 0.25f, 1.f, 2.f, 5.f})
        for (float h : {0.1f, 1.83f, 9.15f, 30.f}) check(stepRate(o, h) > 0 && stepRate(o, h) <= 1.15f, "step rate the game takes", stepRate(o, h));
    check(jumpFor(0, 0.12f) == 1.f, "a mouse keeps the normal jump", jumpFor(0, 0.12f));
    for (float times : {1.5f, 5.f, 20.f}) {
        const float v = jumpSpeed(times), rise = v * jumpPush + v * v / (2 * gravity);
        check(std::fabs(rise / (plainJump * times) - 1) < 0.01f, "the jump rises as high as asked", rise);
    }
    printf(bad ? "%d failed\n" : "all good\n", bad);
    return bad;
}
