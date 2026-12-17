// Checks modelkey::of against every key ViceHook's spawn list gives (peds.h). Run by ctest after a build.
#include <cstdio>
#include "../plugin/src/modelkey.h"
#include "../plugin/src/peds.h"

int main() {
    int checked = 0, bad = 0;
    for (const PedGroup& g : kPedGroups)
        for (int i = 0; i < g.count; i++, checked++)
            if (modelkey::of(g.models[i].name) != g.models[i].key) {
                if (bad++ < 10)
                    std::printf("MISMATCH %s: got %016llx, list says %016llx\n", g.models[i].name,
                                static_cast<unsigned long long>(modelkey::of(g.models[i].name)),
                                static_cast<unsigned long long>(g.models[i].key));
            }
    // Upper case is folded: the game's names are lowercase.
    if (modelkey::of("PLAYER_STORY000_00") != 0x6B13B6B43F959856ull) bad++, std::printf("MISMATCH upper case\n");
    std::printf("%d of %d model keys match\n", checked - bad, checked);
    return bad ? 1 : 0;
}
