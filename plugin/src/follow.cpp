#include "follow.h"
#include "clearance.h"
#include <windows.h>
#include <cstdio>
#include <cwchar>
#include "framing.h"
#include "camera_profile.h"
#include "natives.h"
#include "swap.h"
#include "util.h"

namespace follow {
float zoom = 1.f;
namespace {
constexpr wchar_t cameraVar[] = L"CHARACTERSWAP_FOLLOW_CAMERA";
constexpr uint64_t jason = 0xFBF1DAE41545B75Dull;
constexpr uint64_t lucia = 0x6B13B6B43F959856ull;
constexpr Hash scriptedCamera = 0x019286A9;  // joaat("DEFAULT_SCRIPTED_CAMERA")
int camera = -1;
Heights installed;  // the heights of the models in Jason's and Lucia's places, 0 without one
std::vector<std::pair<uint64_t, float>> characters;
uint64_t who;     // the model the player was at the last tick
float height;     // and how tall that one is, 0 when it isn't a custom model
bool failed;
Vector3 lastOutput, source, anchor;
ULONGLONG started, moved, retryAt, farSince;
bool gameFrames;  // the game's camera allows for the model's size by itself
bool watching;    // and is on screen in place of ours

void release() {
    watching = false;
    clearance::sample({}, {}, {}, 0);
    if (camera < 0) return;
    if (CAM::DOES_CAM_EXIST(camera)) {
        if (CAM::IS_CAM_RENDERING(camera)) CAM::RENDER_SCRIPT_CAMS(FALSE, FALSE, 0, TRUE, FALSE, 0);
        CAM::DESTROY_CAM(camera, FALSE);
    }
    camera = -1;
    SetEnvironmentVariableW(cameraVar, nullptr);
}

void fail(const char* reason) {
    release();
    failed = true;
    notifyf("Camera paused (%s). Toggle off and on to retry.", reason);
}
}

void init(const std::wstring& dir) {
    wchar_t saved[24]{};
    if (GetEnvironmentVariableW(cameraVar, saved, 24)) {
        camera = _wtoi(saved);
        release();
    }
    installed = readHeights(dir);
    char line[160];
    sprintf_s(line, "VicePeds: installed camera heights Jason %.3f m, Lucia %.3f m (0 means no matching install)",
              installed.jason, installed.lucia);
    logLine(line);
}

void setHeights(std::vector<std::pair<uint64_t, float>> list) { characters = std::move(list); }

float heightOf(uint64_t key) {
    if (key == jason) return installed.jason;
    if (key == lucia) return installed.lucia;
    for (const auto& c : characters)
        if (c.first == key) return c.second;
    return 0;
}

bool active() { return camera >= 0 || watching; }
float modelHeight() { return heightOf(swap::currentModelKey()); }

void describe() {
    failed = gameFrames = false;
    farSince = 0;
    if (const float tall = modelHeight(); tall > 0) notifyf("Custom camera: set for a model %.2f m tall", tall);
    else notifyf("You aren't a custom model now. Using the game camera.");
}

void tick(bool enabled) {
    if (const uint64_t key = swap::currentModelKey(); key && key != who) {  // someone else now: start afresh
        release();
        who = key;
        height = heightOf(key);
        failed = gameFrames = false;
        farSince = retryAt = 0;
    }
    if (retryAt && GetTickCount64() < retryAt) return release();
    retryAt = 0;
    if (!enabled || failed || height == 0 || std::fabs(height - referenceHeight) < 0.005f) return release();
    const Ped ped = PLAYER::PLAYER_PED_ID();
    if (!ped.valid() || !ENTITY::DOES_ENTITY_EXIST(ped) || swap::currentModelKey() != who ||
        ENTITY::IS_ENTITY_DEAD(ped) || PED::GET_VEHICLE_PED_IS_USING(ped, FALSE).valid() ||
        STREAMING::IS_PLAYER_SWITCH_IN_PROGRESS() || CAM::IS_SCREEN_FADED_OUT() ||
        CAM::IS_CINEMATIC_CAM_RENDERING() || CAM::IS_AIM_CAM_ACTIVE() ||
        CAM::IS_FIRST_PERSON_CAMERA_ACTIVE(FALSE, FALSE, FALSE)) return release();
    if (camera < 0 && !CAM::IS_GAMEPLAY_CAM_RENDERING()) return;
    if (camera >= 0 && (!CAM::DOES_CAM_EXIST(camera) ||
        (GetTickCount64() - started > 300 && !CAM::IS_CAM_RENDERING(camera)))) return release();

    // Never use GET_FINAL_RENDERED_CAM_COORD here. It includes our own transform.
    const Vector3 root = ENTITY::GET_ENTITY_COORDS(ped, FALSE);
    const Vector3 base = CAM::GET_GAMEPLAY_CAM_COORD();
    const Vector3 rot = CAM::GET_GAMEPLAY_CAM_ROT(2);
    const float fov = CAM::GET_GAMEPLAY_CAM_FOV();
    const float distance = std::sqrt(distanceSquared(root, base));
    if (!gameFrames) {
        // Only while he is about still: at speed the game's camera can trail behind.
        if (!framedByGame(distance, height) || ENTITY::GET_ENTITY_SPEED(ped) > 4) farSince = 0;
        else if (!farSince) farSince = GetTickCount64();
        else if (GetTickCount64() - farSince > 1500) {
            gameFrames = true;
            char line[160];
            sprintf_s(line, "VicePeds: the game's camera is %.1f m off by itself for a %.2f m model, using it as it is",
                      distance, height);
            logLine(line);
        }
    }
    if (gameFrames && std::fabs(zoom - 1) < .01f) {
        release();
        watching = true;
        return;
    }
    Vector3 at;
    // Once the game allows for his size, a short distance means a wall behind him: leave that to the game.
    if (!(fov > 5 && fov < 150) || !std::isfinite(rot.x) || !std::isfinite(rot.y) ||
        !std::isfinite(rot.z) || !position(root, base, height, at, zoom, gameFrames)) return release();
    if (camera < 0) {
        camera = CAM::CREATE_CAMERA_WITH_PARAMS(scriptedCamera, at, rot, fov, TRUE, 2);
        if (camera < 0 || !CAM::DOES_CAM_EXIST(camera)) return fail("creation failed");
        SetEnvironmentVariableW(cameraVar, std::to_wstring(camera).c_str());
        started = moved = GetTickCount64();
        source = base;
        anchor = root;
        CAM::RENDER_SCRIPT_CAMS(TRUE, FALSE, 0, TRUE, FALSE, 0);
        char line[160];
        sprintf_s(line, "VicePeds: custom follow camera started: game's %.1f m off, ours %.1f m, model %.2f m, setting %.0f%%",
                  distance, std::sqrt(distanceSquared(root, at)), height, zoom * 100);
        logLine(line);
    } else {
        const float ratio = std::sqrt(distanceSquared(root, at)) / distance;
        if ((ratio < .9f || ratio > 1.1f) && distanceSquared(base, lastOutput) < 0.000001f && distanceSquared(source, lastOutput) > 0.0001f)
            return fail("game camera repeated the adjusted view");
        if (distanceSquared(base, source) > 0.000001f) {
            source = base;
            anchor = root;
            moved = GetTickCount64();
        } else if (distanceSquared(root, anchor) > 0.64f && GetTickCount64() - moved > 700) {
            // The game's camera stands still while he moves on, so there is nothing to follow: give it back for a
            // moment, which sets it going again.
            logLine("VicePeds: the game's camera stood still, starting over in a second");
            retryAt = GetTickCount64() + 1000;
            return release();
        }
        CAM::SET_CAM_COORD(camera, at, FALSE);
        CAM::SET_CAM_ROT(camera, rot, 2, FALSE);
        CAM::SET_CAM_FOV(camera, fov);
    }
    lastOutput = at;
    clearance::sample(ped, root, at, height);
}
}
