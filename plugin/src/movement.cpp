#include "movement.h"
#include <windows.h>
#include <cstdio>
#include "natives.h"
#include "pace.h"
#include "util.h"

namespace movement {
const Option kSpeeds[] = {{"Normal", 1.f}, {"Match my size", 0.f}, {"0.25x", 0.25f}, {"0.5x", 0.5f}, {"0.75x", 0.75f},
                          {"1.25x", 1.25f}, {"1.5x", 1.5f}, {"2x", 2.f}, {"3x", 3.f}, {"4x", 4.f}, {"5x", 5.f}};
const Option kJumps[] = {{"Normal", 1.f}, {"Match my size", 0.f}, {"1.5x higher", 1.5f}, {"2x higher", 2.f},
                         {"3x higher", 3.f}, {"5x higher", 5.f}, {"10x higher", 10.f}, {"20x higher", 20.f}};
const int kSpeedCount = static_cast<int>(sizeof(kSpeeds) / sizeof(*kSpeeds));
const int kJumpCount = static_cast<int>(sizeof(kJumps) / sizeof(*kJumps));
int speed, jump;
Upright upright = Upright::WithCamera;

namespace {
// The game's own speeds, m/s, for the gait it says the player is in.
constexpr float walkSpeed = 1.6f, runSpeed = 3.6f, sprintSpeed = 6.6f;

Ped last;                 // whose rate and proofs were changed
constexpr int collisionProof = 8;  // the flag RDR2 scripts use for falls and knocks
bool rateSet, heldUp, padded;
int oldProofs;
Pace pace;
int lastGait;
Vector3 before;
double beforeAt;
int lastFrame;      // the game's count at the last tick
float lastPush;     // and what it was pushed to then, 0 when it wasn't
ULONGLONG jumpedAt, airAt, cameraSince;
bool wasInAir, wasDown;
int falls;

// Milliseconds on a clock finer than GetTickCount64, whose 15 ms steps are a third of a frame here.
double fineNow() {
    static LARGE_INTEGER rate{};
    if (!rate.QuadPart) QueryPerformanceFrequency(&rate);
    LARGE_INTEGER t;
    QueryPerformanceCounter(&t);
    return double(t.QuadPart) * 1000 / double(rate.QuadPart);
}

// How evenly the speed push goes, a line in ViceHook.log every 10 s of it. ViceHook runs plugins on about 60% of the
// game's frames: if the game takes its own speed back on the others, moving fast is jerky, and these lines show it.
struct PaceLog {
    int acted = 0, frames = 0, lines = 0;
    double asked = 0, pushed = 0, went[3] = {};  // by the frames since the last push: 1, 2, 3 or more
    int count[3] = {};
    void add(int gap, float target, float wasPushed, float moved) {
        if (lines >= 12 || gap < 1 || gap > 30 || wasPushed <= 0) return;
        const int i = std::min(gap, 3) - 1;
        ++acted, frames += gap, asked += target, pushed += wasPushed, went[i] += moved, ++count[i];
        if (acted < 130) return;
        const auto mean = [&](int k) { return count[k] ? went[k] / count[k] : 0; };
        char line[240];
        sprintf_s(line, "VicePeds: pace: acted on %d of %d frames, wanted %.1f m/s, pushed %.1f; went %.1f over 1 frame (%d), "
                  "%.1f over 2 (%d), %.1f over 3 or more (%d)", acted, frames, asked / acted, pushed / acted,
                  mean(0), count[0], mean(1), count[1], mean(2), count[2]);
        logLine(line);
        const int written = lines + 1;
        *this = {};
        lines = written;
    }
} paceLog;

void letFall() {
    if (heldUp && last.valid() && ENTITY::DOES_ENTITY_EXIST(last)) PED::SET_PED_CAN_RAGDOLL(last, TRUE);
    heldUp = false;
}

void unpad() {  // the soft landing after a boosted jump
    if (padded && last.valid() && ENTITY::DOES_ENTITY_EXIST(last))
        ENTITY::SET_ENTITY_PROOFS(last, oldProofs, FALSE);
    padded = false;
}

void normalRate() {
    if (rateSet && last.valid() && ENTITY::DOES_ENTITY_EXIST(last)) PED::SET_PED_MOVE_RATE_OVERRIDE(last, 1.f);
    rateSet = false;
    pace = {};
    lastGait = 0;
}

void stop() {
    letFall();
    unpad();
    normalRate();
    beforeAt = 0;
    jumpedAt = 0;
    wasInAir = false;
}

// A line in ViceHook.log for each fall: with the camera off and on, these show what brings the player down.
void watchFalls(Ped ped, bool camera, float now, ULONGLONG gap) {
    const bool ragdoll = PED::IS_PED_RAGDOLL(ped), over = PED::IS_PED_FALLING_OVER(ped);
    const bool down = ragdoll || over;
    if (down && !wasDown && falls < 60) {
        ++falls;
        char line[200];
        sprintf_s(line, "VicePeds: fall %d: ragdoll=%d tripping=%d in_air=%d speed=%.1f tick=%llums camera=%s%.1fs kept_up=%d",
                  falls, int(ragdoll), int(over), int(ENTITY::IS_ENTITY_IN_AIR(ped)), now, gap,
                  camera ? "on for " : "off, ", camera ? (GetTickCount64() - cameraSince) / 1000.f : 0.f, int(heldUp));
        logLine(line);
    }
    wasDown = down;
}
}  // namespace

std::string matchText(bool forJump, float height) {
    if (height <= 0) return "No custom model";
    char text[24];
    sprintf_s(text, "%.2gx", forJump ? jumpFor(0, height) : speedFor(0, height));
    return text;
}

void tick(float height, bool camera) {
    const ULONGLONG now = GetTickCount64();
    if (!camera) cameraSince = 0;
    else if (!cameraSince) cameraSince = now;

    const Ped ped = PLAYER::PLAYER_PED_ID();
    if (!ped.valid() || !ENTITY::DOES_ENTITY_EXIST(ped) || ENTITY::IS_ENTITY_DEAD(ped) || STREAMING::IS_PLAYER_SWITCH_IN_PROGRESS())
        return stop();
    if (ped != last) {
        stop();
        last = ped;
    }

    // Where he went since the last tick: his real speed, whatever was asked for.
    const Vector3 at = ENTITY::GET_ENTITY_COORDS(ped, FALSE);
    const double fine = fineNow(), gap = beforeAt ? fine - beforeAt : 0;
    const int frame = MISC::GET_FRAME_COUNT(), framesPast = frame - lastFrame;
    lastFrame = frame;
    const float pushedTo = lastPush;
    lastPush = 0;
    Vector3 v{};
    const bool measured = gap > 0 && gap < 400;
    if (measured) {
        const float perSecond = static_cast<float>(1000 / gap);
        v = {(at.x - before.x) * perSecond, (at.y - before.y) * perSecond, (at.z - before.z) * perSecond};
    }
    if (beforeAt && gap < 1) return;  // twice in one millisecond
    before = at, beforeAt = fine;
    const float flat = std::sqrt(v.x * v.x + v.y * v.y);
    watchFalls(ped, camera, flat, static_cast<ULONGLONG>(gap));

    const bool keep = upright == Upright::Always || (upright == Upright::WithCamera && camera);
    if (keep) PED::SET_PED_CAN_RAGDOLL(ped, FALSE), heldUp = true;  // every tick: the game's scripts set it back
    else letFall();

    const bool sized = height > 0;
    const float speedOption = kSpeeds[speed].times, jumpOption = kJumps[jump].times;
    const bool changeSpeed = speedOption != 1.f && (speedOption > 0 || sized);
    const bool changeJump = jumpOption != 1.f && (jumpOption > 0 || sized);
    const bool free = measured && flat < 60 && PED::IS_PED_ON_FOOT(ped) && !PED::GET_VEHICLE_PED_IS_USING(ped, FALSE).valid() &&
                      !PED::IS_PED_RAGDOLL(ped) && !PED::IS_PED_SWIMMING(ped) && !PED::IS_PED_CLIMBING(ped) &&
                      !PED::_IS_PED_CLIMBING_LADDER(ped) && !TASK::IS_PED_GETTING_UP(ped);
    const bool inAir = ENTITY::IS_ENTITY_IN_AIR(ped);

    // Jumping: off the ground and going up (IS_PED_JUMPING never reads true under larp).
    if (inAir && !wasInAir) airAt = now;
    if (changeJump && free && !jumpedAt && inAir && now - airAt < 300 && v.z > 0.9f && v.z < 12) {
        jumpedAt = now;
        if (!padded) {
            oldProofs = static_cast<int>(ENTITY::GET_ENTITY_PROOFS(ped));
            ENTITY::SET_ENTITY_PROOFS(ped, oldProofs | collisionProof, FALSE);
        }
        padded = true;
    }
    if (jumpedAt && free && now - jumpedAt < ULONGLONG(jumpPush * 1000))
        ENTITY::SET_ENTITY_VELOCITY(ped, {v.x, v.y, jumpSpeed(jumpFor(jumpOption, height))});
    if (jumpedAt && !inAir && now - jumpedAt > 400) jumpedAt = 0, airAt = now;
    if (padded && !jumpedAt && !inAir && now - airAt > 600) unpad();
    if (jumpedAt && now - jumpedAt > 30000) jumpedAt = 0;
    wasInAir = inAir;

    // Walking and running.
    if (!changeSpeed) {
        if (rateSet) normalRate();
        return;
    }
    const float times = speedFor(speedOption, height);
    PED::SET_PED_MOVE_RATE_OVERRIDE(ped, stepRate(speedOption, height));
    rateSet = true;
    if (times <= 1.15f) return;  // slower needs nothing more than the step rate
    const int gait = !free || inAir || PED::IS_PED_FALLING(ped) ? 0 : TASK::IS_PED_SPRINTING(ped) ? 3 : TASK::IS_PED_RUNNING(ped) ? 2
                     : TASK::IS_PED_WALKING(ped) ? 1 : 0;
    if (gait != lastGait) pace = {};
    lastGait = gait;
    if (!gait || flat < 0.3f) return;  // standing, or turning on the spot
    const float target = std::min(45.f, (gait == 3 ? sprintSpeed : gait == 2 ? runSpeed : walkSpeed) * times);
    paceLog.add(framesPast, target, pushedTo, flat);
    const float push = pace.next(target, flat);
    lastPush = push;
    // Along the way he's going, and with the slope he's on (but never up off the ground).
    ENTITY::SET_ENTITY_VELOCITY(ped, {v.x / flat * push, v.y / flat * push, std::clamp(v.z, -push, push * 0.6f)});
}
}  // namespace movement
