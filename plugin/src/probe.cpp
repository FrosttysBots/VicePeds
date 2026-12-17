#include "probe.h"

#include <cstdint>
#include <cstdio>
#include <string>
#include <vector>

#include "kitids.h"
#include "main.h"
#include "natives.h"
#include "swap.h"
#include "util.h"

namespace probe {
namespace {

std::wstring g_out;        // mods\VicePeds-probe.txt
bool g_wanted = false;     // asked for, not started yet
bool g_running = false;

constexpr uint32_t kCash = 0x7C407083u;  // currency_cash: ViceHook reads the balance with the same native
constexpr int kPerFrame = 400;           // ~50 frames for every kit

struct Found {
    uint32_t id;
    int count;
};

const char* bodyPiece(uint32_t id) {
    for (const kits::Body& b : kits::kBody)
        if (b.id == id) return b.piece;
    return nullptr;
}

void run() {
    const Ped ped = PLAYER::PLAYER_PED_ID();
    if (!ENTITY::DOES_ENTITY_EXIST(ped)) return notifyf("Outfit probe: there is no player character right now");
    const uint64_t model = swap::currentModelKey();
    const int inv = INVENTORY::_INVENTORY_GET_INVENTORY_ID_FROM_PED(ped);
    if (inv == 0 || inv == -1) return notifyf("Outfit probe: the game gave no inventory for this character (0x%08X)", static_cast<unsigned>(inv));
    const int cash = INVENTORY::_INVENTORY_GET_INVENTORY_ITEM_COUNT_WITH_ITEMID(inv, kCash, TRUE);
    char line[256];
    snprintf(line, sizeof(line), "VicePeds: outfit probe: model %016llx, inventory 0x%08X, cash item %d; asking %d kits",
             static_cast<unsigned long long>(model), static_cast<unsigned>(inv), cash, kits::kCount);
    logLine(line);
    notifyf("Outfit probe: checking %d kits, a second or two...", kits::kCount);

    std::vector<Found> found;
    for (int i = 0; i < kits::kCount; i++) {
        const int n = INVENTORY::_INVENTORY_GET_INVENTORY_ITEM_COUNT_WITH_ITEMID(inv, kits::kIds[i], TRUE);
        if (n != 0) found.push_back({kits::kIds[i], n});
        if ((i + 1) % kPerFrame == 0) WAIT(0);
    }

    int body = 0;
    std::string text;
    snprintf(line, sizeof(line), "VicePeds outfit probe\r\nmodel %016llx\r\ninventory 0x%08X\r\ncash item count %d\r\n"
             "kits asked %d\r\nkits held %zu\r\n\r\n",
             static_cast<unsigned long long>(model), static_cast<unsigned>(inv), cash, kits::kCount, found.size());
    text += line;
    for (const Found& f : found) {
        const char* piece = bodyPiece(f.id);
        body += piece != nullptr;
        snprintf(line, sizeof(line), "0x%08X %d%s%s\r\n", f.id, f.count, piece ? " body: " : "", piece ? piece : "");
        text += line;
        snprintf(line, sizeof(line), "VicePeds: outfit probe: kit 0x%08X x%d%s%s", f.id, f.count,
                 piece ? " (body: " : "", piece ? piece : "");
        if (piece) strncat_s(line, ")", _TRUNCATE);
        logLine(line);
    }

    bool saved = false;
    HANDLE h = CreateFileW(g_out.c_str(), GENERIC_WRITE, 0, nullptr, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, nullptr);
    if (h != INVALID_HANDLE_VALUE) {
        DWORD wrote = 0;
        saved = WriteFile(h, text.data(), static_cast<DWORD>(text.size()), &wrote, nullptr) && wrote == text.size();
        CloseHandle(h);
    }
    notifyf("Outfit probe: %zu kits held, %d of them body skin or teeth%s", found.size(), body,
            saved ? "; saved to VicePeds-probe.txt" : "; see ViceHook.log");
}

}  // namespace

void init(HMODULE plugin) {
    wchar_t path[MAX_PATH];
    const DWORD n = GetModuleFileNameW(plugin, path, MAX_PATH);
    std::wstring dir(path, n);
    const size_t slash = dir.find_last_of(L"\\/");
    g_out = (slash == std::wstring::npos ? std::wstring() : dir.substr(0, slash + 1)) + L"VicePeds-probe.txt";
}

void request() {
    if (g_running) return notifyf("Outfit probe: already running");
    g_wanted = true;
}

bool running() { return g_running || g_wanted; }

void scriptMain() {
    for (;;) {
        if (g_wanted) {
            g_wanted = false;
            g_running = true;
            run();
            g_running = false;
        }
        WAIT(0);
    }
}

}  // namespace probe
