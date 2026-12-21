// A stand-in for ViceHook.dll with a pretend world, so the real VicePeds.asi can be driven without the game:
// menu keys go in, and what was drawn, who the player is and where the camera went come out (see menutest.cpp).
#define VICEHOOK_BUILDING
#include "main.h"
#include <cmath>
#include <cstdio>
#include <cstring>
#include <map>
#include <string>
#include <vector>
#include "fakehook.h"

namespace {
struct Body { uint64_t model; Vector3 at; float heading; bool visible, frozen; };
std::map<uint64_t, Body> world;
uint64_t player, nextId = 100;
Vector3 cameraAt, cameraTo;
int cameras;
bool cameraOn;
float moveRate = 1;
bool runs;             // he runs: the game's own 3.6 m/s, set back every frame
float speedNow;        // forwards (+y)
int frameCount, paceLines;
bool loadingScreen, fadedOut;
std::vector<std::string> drawn, notes, strokes, pictures;
std::vector<std::pair<float, float>> drawnAt;
bool hasMouse;
bool wheelControl, padWheel, switching, inVehicle;  // the switch tests: the wheel held, a switch under way, in a car
std::map<uint64_t, int> disables;                    // DISABLE_CONTROL_ACTION calls, by control
int padNavBlocks;                                    // frames the pad's d-pad was kept from the game
uint32_t savesWaiting;                               // the game's saves waiting under the hold
bool savesHeld;
int savesMade;
bool autosaveBusy;                                   // the game's autosave is being written
float mouseX, mouseY;
int mouseWheel, mouseButtons;
std::string fields(const char* kind, std::initializer_list<float> v, uint32_t c, int i) {
    std::string s = kind;
    for (float f : v) s += "\t" + std::to_string(f);
    return s + "\t" + std::to_string(c) + "\t" + std::to_string(i);
}
std::vector<void*> fibers;
void* mainFiber;
KeyboardHandler keys;
uint64_t id, args[32], ret[16];
int argc;

template <typename T> T arg(int i) { T t; memcpy(&t, &args[i], sizeof t); return t; }
template <typename T> void give(T t) { memcpy(ret, &t, sizeof t); }
Body* body(uint64_t a) { auto it = world.find(a); return it == world.end() ? nullptr : &it->second; }
void __stdcall enter(void* f) { reinterpret_cast<void (*)()>(f)(); }
}  // namespace

void scriptRegister(HMODULE, void (*f)()) { fibers.push_back(CreateFiber(1 << 20, enter, reinterpret_cast<void*>(f))); }
void scriptUnregister(HMODULE) {}
void scriptWait(DWORD) { SwitchToFiber(mainFiber); }
void nativeInit(uint64_t i) { id = i, argc = 0; memset(args, 0, sizeof args); }
void nativePush64(uint64_t c) { if (argc < 32) args[argc++] = c; }
BOOL nativeExists(uint64_t) { return TRUE; }
uint64_t* nativeCall() {
    memset(ret, 0, sizeof ret);
    Body* b = body(args[0]);
    switch (id) {
    case 0x6471F11FF69D8A77ull: give(Entity{player, 0}); break;                                       // PLAYER_PED_ID
    case 0x6A8DA5B50C5DE432ull: give(wheelControl && uint32_t(args[1]) == 0x972F8D1Eu ? 1 : 0); break;  // IS_CONTROL_PRESSED
    case 0xF863094301664992ull: ++disables[uint32_t(args[1])]; break;                                // DISABLE_CONTROL_ACTION
    case 0xAD6886E212DF34E0ull: give(switching ? 1 : 0); break;                                      // IS_PLAYER_SWITCH_IN_PROGRESS
    case 0xE5D157829F6B52FEull: give(Entity{inVehicle ? 999u : 0u, 0}); break;                       // GET_VEHICLE_PED_IS_USING
    case 0x0430B50DC8065BD9ull: give(!fadedOut && !loadingScreen ? 1 : 0); break;                    // IS_SCREEN_FADED_IN
    case 0x805BFB3500369134ull: give(b && b->visible ? 1 : 0); break;                                // IS_ENTITY_VISIBLE
    case 0x0AB768C90340657Cull: player = args[1]; give(1); break;                                     // CHANGE_PLAYER_PED
    case 0x6F9A64F38E2B40A7ull: give(loadingScreen ? 1 : 0); break;                                   // GET_IS_LOADING_SCREEN_ACTIVE
    case 0x20D007B80AB8D37Full: give(fadedOut ? 1 : 0); break;                                        // IS_SCREEN_FADED_OUT
    case 0xD1F0E9882BD42914ull: give(b ? 1 : 0); break;                                               // DOES_ENTITY_EXIST
    case 0x6DEF2C9A2589560Cull: if (b) give(b->model); break;                                         // GET_ENTITY_MODEL
    case 0x6C660BB25792A0F9ull: if (b) give(b->at); break;                                            // GET_ENTITY_COORDS
    case 0xF9F5FD94F97BC258ull: if (b) b->at = arg<Vector3>(2); break;                                // SET_ENTITY_COORDS
    case 0x91D0AAF83DCF226Aull: if (b) give(b->heading); break;                                       // GET_ENTITY_HEADING
    case 0x37B27ED0E86B4B03ull: if (b) b->visible = arg<int>(2) != 0; break;                          // SET_ENTITY_VISIBLE
    case 0x294E68AB82610485ull: if (b) b->frozen = arg<int>(2) != 0; break;                           // FREEZE_ENTITY_POSITION
    case 0x42E65B68B32C7387ull: world.erase(reinterpret_cast<Entity*>(args[0])->a); break;            // DELETE_ENTITY
    case 0xB7CB1BED799F158Eull: give(cameraOn ? 0 : 1); break;                                        // IS_GAMEPLAY_CAM_RENDERING
    case 0x89B028FBEAC52BA8ull: give(cameras > 0 && arg<int>(0) == cameras ? 1 : 0); break;           // DOES_CAM_EXIST
    case 0x3AC92C60BBEA0759ull: give(cameraOn ? 1 : 0); break;                                        // IS_CAM_RENDERING
    case 0xF467A691A6ACDFDFull: if (Body* me = body(player)) give(Vector3{me->at.x, me->at.y - 3, me->at.z + 1}); break;
    case 0x311391AF095691A5ull: give(50.f); break;                                                    // GET_GAMEPLAY_CAM_FOV
    case 0xD81D29F467466460ull: cameraAt = arg<Vector3>(1); give(++cameras); break;                   // CREATE_CAMERA_WITH_PARAMS
    case 0x1B6BD1B0CCD7EE98ull: cameraOn = arg<int>(0) != 0; break;                                   // RENDER_SCRIPT_CAMS
    case 0x611B6219061182BEull: cameraAt = arg<Vector3>(1); break;                                    // SET_CAM_COORD
    case 0x2802AEBAB1981F49ull: cameraOn = false; break;                                              // DESTROY_CAM
    case 0x5AF5C62EF7A407F0ull: if (args[0] == player) moveRate = arg<float>(2); break;               // SET_PED_MOVE_RATE_OVERRIDE
    case 0x4C80A64DFE011982ull: give(1); break;                                                       // IS_PED_ON_FOOT
    case 0x030EFF3E882056A7ull: give(frameCount); break;                                              // GET_FRAME_COUNT
    case 0xE890D75D3AD79003ull: give(runs ? 1 : 0); break;                                            // IS_PED_RUNNING
    case 0x91692E90E3664484ull: if (args[0] == player) speedNow = arg<Vector3>(2).y; break;           // SET_ENTITY_VELOCITY
    case 0xE3C5BF3D6B74C6CBull: cameraTo = arg<Vector3>(1); break;                                                  // POINT_CAM_AT_COORD
    case 0x13D4BE90ACAD1FDAull: give(cameraAt); break;                                                              // GET_FINAL_RENDERED_CAM_COORD
    default: break;
    }
    return ret;
}
void keyboardHandlerRegister(KeyboardHandler h) { keys = h; }
void keyboardHandlerUnregister(KeyboardHandler) {}
void blockGameInput(uint32_t what) { if (what & VH_BLOCK_PAD_NAV) ++padNavBlocks; }
BOOL getPadState(VhPad* out) {
    memset(out, 0, sizeof *out);
    out->buttons = padWheel ? 0x0008 : 0;  // XINPUT_GAMEPAD_DPAD_RIGHT
    return TRUE;
}
// ViceHook's save guard: a save asked for while held waits, and is made once the hold is let go.
uint32_t holdGameSaves(DWORD ms) {
    savesHeld = ms != 0;
    if (!savesHeld && savesWaiting) savesWaiting = 0, ++savesMade;
    return savesWaiting;
}
void dropHeldSaves(uint32_t bits) { savesWaiting &= ~bits; }
int autosaveRunning() { return autosaveBusy ? 1 : 0; }
void blockGameKey(int) {}
void drawRect(float x, float y, float w, float h, uint32_t c) { strokes.push_back(fields("r", {x, y, w, h}, c, 0)); }
void drawText(const char* t, float x, float y, float size, uint32_t c, int align) {
    drawn.push_back(t);
    drawnAt.push_back({x, y + size * 0.73f});
    strokes.push_back(fields("t", {x, y, 0, size}, c, align) + "\t" + t);
}
int createTexture(const char* path) {
    if (GetFileAttributesA(path) == INVALID_FILE_ATTRIBUTES) return -1;
    pictures.push_back(path);
    return static_cast<int>(pictures.size()) - 1;
}
void drawImage(int i, float x, float y, float w, float h, float o) {
    strokes.push_back(fields("i", {x, y, w, h}, static_cast<uint32_t>(o * 255 + .5f), i) + "\t" + pictures[i]);
}
void showNotification(const char* t) { notes.push_back(t); }
// The mouse for VicePeds's menu (see plugin/src/mouse.h).
extern "C" __declspec(dllexport) int vicepedsTestMouse(float* x, float* y, int* wheel, int* buttons) {
    if (!hasMouse) return 0;
    *x = mouseX, *y = mouseY, *wheel = mouseWheel, *buttons = mouseButtons;
    mouseWheel = 0;
    return 1;
}
void logLine(const char* t) {
    if (strstr(t, "VicePeds: pace:")) ++paceLines;
    printf("    log: %s\n", t);
}
BOOL spawnPed(uint64_t model, Vector3 at, float heading, Ped* out) {
    scriptWait(0);
    if (model == fake::refused) return FALSE;
    world[++nextId] = {model, at, heading, false, false};
    *out = Ped{nextId, 0};
    return TRUE;
}

namespace fake {
void start(uint64_t model) {
    mainFiber = ConvertThreadToFiber(nullptr);
    world[player = ++nextId] = {model, {100, 200, 31}, 0, true, false};
}
void frames(int n) {
    while (n--) {
        drawn.clear();
        drawnAt.clear();
        strokes.clear();
        for (void* f : fibers) SwitchToFiber(f);
        Sleep(2);
    }
}
int run(int n) {
    const int before = paceLines;
    runs = true;
    LARGE_INTEGER rate, a, b;
    QueryPerformanceFrequency(&rate);
    QueryPerformanceCounter(&a);
    while (n--) {
        ++frameCount;
        Sleep(8);
        QueryPerformanceCounter(&b);
        if (Body* me = body(player)) me->at.y += speedNow * float(double(b.QuadPart - a.QuadPart) / double(rate.QuadPart));
        a = b;
        speedNow = 3.6f;
        if (frameCount % 5 < 3) for (void* f : fibers) SwitchToFiber(f);
    }
    runs = false;
    return paceLines - before;
}
void screen(bool loading, bool faded) { loadingScreen = loading, fadedOut = faded; }
void press(DWORD key) {
    keys(key, 1, 0, FALSE, FALSE, FALSE, FALSE);
    frames(3);
    keys(key, 1, 0, FALSE, FALSE, TRUE, TRUE);
    frames(12);
}
State now() {
    State s{};
    const Body* b = body(player);
    if (!b) return s;
    s = {b->model, b->visible, b->frozen, static_cast<int>(world.size()), cameraOn, 0, moveRate, b->at};
    s.cameraOff = std::sqrt((cameraAt.x - b->at.x) * (cameraAt.x - b->at.x) + (cameraAt.y - b->at.y) * (cameraAt.y - b->at.y) +
                            (cameraAt.z - b->at.z) * (cameraAt.z - b->at.z));
    return s;
}
bool find(uint64_t model, Vector3* at, Vector3* camera, Vector3* towards) {
    for (const auto& b : world)
        if (b.first != player && b.second.model == model && b.second.visible) return *at = b.second.at, *camera = cameraAt, *towards = cameraTo, true;
    return false;
}
bool shows(const char* text) {
    for (const std::string& d : drawn) if (d == text) return true;
    return false;
}
bool said(const char* text) {
    bool yes = false;
    for (const std::string& n : notes) yes = yes || n == text;
    notes.clear();
    return yes;
}
void dump(const wchar_t* path) {
    FILE* f = nullptr;
    if (_wfopen_s(&f, path, L"wb")) return;
    for (const std::string& s : strokes) fprintf(f, "%s\n", s.c_str());
    fclose(f);
}
bool where(const char* text, float* x, float* y) {
    for (size_t i = 0; i < drawn.size(); i++)
        if (drawn[i] == text) return *x = drawnAt[i].first, *y = drawnAt[i].second, true;
    return false;
}
void mouse(float x, float y, int wheel, int buttons) {
    hasMouse = true;
    mouseX = x, mouseY = y, mouseWheel += wheel, mouseButtons = buttons;
    frames(3);
}
float listScroll(float* at) {
    // The scroll bar: two thin rects of the same x and width, the second (the handle) shorter, inside the first.
    float tx = -1, ty = 0, th = 0, best = -1;
    for (const std::string& s : strokes) {
        float x, y, w, h;
        if (sscanf_s(s.c_str(), "r\t%f\t%f\t%f\t%f", &x, &y, &w, &h) != 4 || w > .01f || h < .03f) continue;
        if (tx >= 0 && std::fabs(x - tx) < 1e-4f && h < th && y >= ty - 1e-4f) {
            best = (y - ty) / std::max(1e-4f, th - h);
            if (at) *at = x + w / 2;
        }
        tx = x, ty = y, th = h;
    }
    return best;
}
void wheel(bool control, bool pad) { wheelControl = control, padWheel = pad; }
void switchUnderWay(bool on) { switching = on; }
void vehicle(bool on) { inVehicle = on; }
int disabled(uint32_t control) { const int n = disables[control]; disables.clear(); return n; }
int padBlocks() { const int n = padNavBlocks; padNavBlocks = 0; return n; }
void wantSave() { savesWaiting |= 4; }
int saves() { return savesMade; }
bool holding() { return savesHeld; }
void gameMoves(uint64_t model) {
    world[++nextId] = {model, body(player) ? body(player)->at : Vector3{}, 0, true, false};
    player = nextId;
}
void autosaving(bool on) { autosaveBusy = on; }
void hideAway(uint64_t model) {
    for (auto& b : world)
        if (b.first != player && b.second.model == model) b.second.at = {4000, 4000, 2500}, b.second.visible = false, b.second.frozen = true;
}
bool parked(uint64_t model, bool* visible, bool* frozen, Vector3* at) {
    for (const auto& b : world)
        if (b.first != player && b.second.model == model) return *visible = b.second.visible, *frozen = b.second.frozen, *at = b.second.at, true;
    return false;
}
bool standsFree(uint64_t model) {
    for (const auto& b : world)
        if (b.first != player && b.second.model == model && b.second.visible && !b.second.frozen) return true;
    return false;
}
void print() { for (const std::string& d : drawn) printf("    | %s\n", d.c_str()); }
}  // namespace fake
