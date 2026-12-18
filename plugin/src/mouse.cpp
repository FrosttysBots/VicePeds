#include "mouse.h"

#include <algorithm>
#include <atomic>

namespace mouse {
namespace {

// The stand-in ViceHook of the tests: where the mouse is (0..1), wheel notches since the last call (up positive) and
// the buttons held (1 left, 2 right). Returns 0 when it has no mouse.
using TestMouse = int (*)(float* x, float* y, int* wheel, int* buttons);
TestMouse g_test = nullptr;
bool g_testLooked = false;

// Shared with the hook's thread. The hook reads them on every mouse event, so it never waits for anything.
std::atomic<bool> g_running{false};       // the thread is there
std::atomic<ULONGLONG> g_until{0};        // it ends when this time passes: the menu closed, or the script stopped
std::atomic<bool> g_open{false};          // the menu is open and the game window is in front
std::atomic<int> g_left{0}, g_top{0}, g_width{0}, g_height{0};  // the game window's inside, on the screen
std::atomic<float> g_x{0.32f}, g_y{0.5f}; // where the menu's pointer is
std::atomic<int> g_moves{0}, g_wheel{0}, g_leftDowns{0}, g_rightDowns{0};
std::atomic<bool> g_leftHeld{false}, g_shown{false};  // g_shown: the game shows the real pointer

// Buttons whose press was kept from the game: their release is kept too, whenever it comes, and the others' never is
// (a shot that began before the menu opened must end in the game).
bool g_ownLeft, g_ownRight, g_ownMiddle, g_ownX;

bool pointerShown() {
    CURSORINFO c{sizeof c};
    return GetCursorInfo(&c) && (c.flags & CURSOR_SHOWING) && c.hCursor;
}

void pointTo(LONG sx, LONG sy) {
    const int w = g_width, h = g_height;
    if (w <= 0 || h <= 0) return;
    g_x = std::clamp(static_cast<float>(sx - g_left) / static_cast<float>(w), 0.f, 1.f);
    g_y = std::clamp(static_cast<float>(sy - g_top) / static_cast<float>(h), 0.f, 1.f);
}

LRESULT CALLBACK hook(int code, WPARAM message, LPARAM lp) {
    if (code != HC_ACTION) return CallNextHookEx(nullptr, code, message, lp);
    const auto* m = reinterpret_cast<const MSLLHOOKSTRUCT*>(lp);
    // With the real pointer shown, a click outside the game window (another screen) is left to that window.
    const bool inside = !g_shown || (m->pt.x >= g_left && m->pt.y >= g_top && m->pt.x < g_left + g_width && m->pt.y < g_top + g_height);
    const bool open = g_open && inside;
    const auto press = [&](bool& own) {
        if (!open) return false;
        own = true;
        return true;
    };
    const auto release = [](bool& own) {
        const bool was = own;
        own = false;
        return was;
    };
    bool keep = false;
    switch (message) {
    case WM_MOUSEMOVE:
        if (!open) break;
        if (pointerShown()) {  // the real pointer: it moves, and the menu follows it
            g_shown = true;
            pointTo(m->pt.x, m->pt.y);
        } else {  // hidden (mouse look): the menu's own pointer takes the movement, and the camera stays
            g_shown = false;
            POINT now;
            if (GetCursorPos(&now) && g_width > 0 && g_height > 0) {
                g_x = std::clamp(g_x + static_cast<float>(m->pt.x - now.x) / static_cast<float>(g_width.load()), 0.f, 1.f);
                g_y = std::clamp(g_y + static_cast<float>(m->pt.y - now.y) / static_cast<float>(g_height.load()), 0.f, 1.f);
            }
            keep = true;
        }
        ++g_moves;
        break;
    case WM_LBUTTONDOWN:
        if ((keep = press(g_ownLeft))) ++g_leftDowns, g_leftHeld = true;
        break;
    case WM_LBUTTONUP:
        g_leftHeld = false;
        keep = release(g_ownLeft);
        break;
    case WM_RBUTTONDOWN:
        if ((keep = press(g_ownRight))) ++g_rightDowns;
        break;
    case WM_RBUTTONUP: keep = release(g_ownRight); break;
    case WM_MBUTTONDOWN: keep = press(g_ownMiddle); break;
    case WM_MBUTTONUP: keep = release(g_ownMiddle); break;
    case WM_XBUTTONDOWN: keep = press(g_ownX); break;
    case WM_XBUTTONUP: keep = release(g_ownX); break;
    case WM_MOUSEWHEEL:
        if (open) g_wheel += static_cast<short>(HIWORD(m->mouseData)), keep = true;
        break;
    case WM_MOUSEHWHEEL: keep = open; break;
    default: break;
    }
    return keep ? 1 : CallNextHookEx(nullptr, code, message, lp);
}

DWORD WINAPI run(LPVOID self) {
    // A low-level hook is called on the thread that made it, while that thread waits for messages. Its module is the
    // game's, never this plugin: Windows takes the module by its file name, and ViceHook runs plugins from copies
    // while naming the one in mods, so given this plugin Windows loaded mods\VicePeds.asi as a second VicePeds (two
    // menus, each opening as the other closed).
    HHOOK h = SetWindowsHookExW(WH_MOUSE_LL, hook, GetModuleHandleW(nullptr), 0);
    while (h && GetTickCount64() < g_until) {
        MsgWaitForMultipleObjects(0, nullptr, FALSE, 100, QS_ALLINPUT);
        MSG msg;
        while (PeekMessageW(&msg, nullptr, 0, 0, PM_REMOVE)) {}
    }
    g_open = false;
    if (h) UnhookWindowsHookEx(h);
    g_ownLeft = g_ownRight = g_ownMiddle = g_ownX = false;
    g_leftHeld = false;
    g_running = false;
    FreeLibraryAndExitThread(static_cast<HMODULE>(self), 0);
}

// The game window, when it is in front: this process's window that has the focus. Its inside, on the screen.
bool gameInFront() {
    const HWND w = GetForegroundWindow();
    DWORD pid = 0;
    if (!w || !GetWindowThreadProcessId(w, &pid) || pid != GetCurrentProcessId()) return false;
    RECT r;
    POINT o{0, 0};
    if (!GetClientRect(w, &r) || !ClientToScreen(w, &o) || r.right <= 0 || r.bottom <= 0) return false;
    g_left = o.x, g_top = o.y, g_width = r.right, g_height = r.bottom;
    return true;
}

// Counts already passed on to the menu.
int g_seenMoves, g_seenLeft, g_seenRight;
float g_lastX = -1, g_lastY = -1;
int g_testButtons;
bool g_wasOpen;

}  // namespace

void want(bool open) {
    if (!g_testLooked) {
        g_testLooked = true;
        if (const HMODULE hook = GetModuleHandleW(L"ViceHook.dll"))
            g_test = reinterpret_cast<TestMouse>(GetProcAddress(hook, "vicepedsTestMouse"));
    }
    if (g_test) {
        g_open = open;
        return;
    }
    const bool front = open && gameInFront();
    if (open && !g_wasOpen) g_shown = pointerShown();  // until the mouse moves
    g_wasOpen = open;
    g_open = front;
    if (!open) return;  // the thread ends on its own a second later
    g_until = GetTickCount64() + 1000;
    if (g_running) return;
    // The thread's own reference to the plugin: released as the thread ends, after its last instruction here.
    HMODULE self = nullptr;
    if (!GetModuleHandleExW(GET_MODULE_HANDLE_EX_FLAG_FROM_ADDRESS, reinterpret_cast<LPCWSTR>(&run), &self)) return;
    g_running = true;
    if (const HANDLE t = CreateThread(nullptr, 0, run, self, 0, nullptr)) {
        CloseHandle(t);
    } else {
        g_running = false;
        FreeLibrary(self);
    }
}

Frame take() {
    Frame f;
    if (g_test) {
        float x = 0, y = 0;
        int wheel = 0, buttons = 0;
        if (!g_open || !g_test(&x, &y, &wheel, &buttons)) return f;
        f.on = true;
        f.x = x, f.y = y;
        f.moved = x != g_lastX || y != g_lastY;
        g_lastX = x, g_lastY = y;
        f.wheel = wheel;
        f.leftDown = (buttons & 1) && !(g_testButtons & 1);
        f.rightDown = (buttons & 2) && !(g_testButtons & 2);
        f.leftHeld = buttons & 1;
        g_testButtons = buttons;
        f.drawOwn = true;
        return f;
    }
    if (!g_open || !g_running) {
        g_seenMoves = g_moves, g_seenLeft = g_leftDowns, g_seenRight = g_rightDowns;
        g_wheel = 0;
        g_testButtons = 0;
        return f;
    }
    f.on = true;
    f.x = g_x, f.y = g_y;
    const int moves = g_moves, left = g_leftDowns, right = g_rightDowns;
    f.moved = moves != g_seenMoves;
    f.leftDown = left != g_seenLeft;
    f.rightDown = right != g_seenRight;
    g_seenMoves = moves, g_seenLeft = left, g_seenRight = right;
    // A wheel that turns in smaller steps adds them up first: what is left of a notch waits for the rest.
    int wheel = g_wheel.load();
    while (!g_wheel.compare_exchange_weak(wheel, wheel % WHEEL_DELTA)) {}
    f.wheel = wheel / WHEEL_DELTA;
    f.leftHeld = g_leftHeld;
    f.drawOwn = !g_shown;
    return f;
}

}  // namespace mouse
