// Opens the menu's pages in the pretend game and writes down what each draws.
// menushot <VicePeds.asi> <new folder> [lines for [menu] in the ini, with ; between them]
#include <string>
#include "fakehook.h"

int wmain(int argc, wchar_t** argv) {
    if (argc < 3) return 2;
    const std::wstring out = std::wstring(argv[2]) + L"\\", mods = out + L"mods\\";
    for (const std::wstring& d : {out, mods, mods + L"Custom Characters", mods + L"Custom Characters\\loader"}) CreateDirectoryW(d.c_str(), nullptr);
    CopyFileW(argv[1], (mods + L"VicePeds.asi").c_str(), FALSE);
    const auto write = [&](const wchar_t* name, const std::string& text) {
        FILE* f = nullptr;
        if (_wfopen_s(&f, (mods + name).c_str(), L"wb") == 0) fwrite(text.data(), 1, text.size(), f), fclose(f);
    };
    std::string menu = "[menu]\r\n";
    if (argc > 3)
        for (const wchar_t* c = argv[3]; *c; c++) menu += *c == L';' ? std::string("\r\n") : std::string(1, static_cast<char>(*c));
    write(L"VicePeds.ini", menu + "\r\n[my_list]\r\ncs_cal=\r\n[recent]\r\ncs_abel=\r\n");
    write(L"Custom Characters\\loader\\CustomCharacters.exe", "x");
    write(L"Custom Characters\\loader\\list.txt", "41938395c43c4a52\t9.15\tRobot\tRobot.character\n98abec4b79092d2f\t1.92\tNeon Runner\tNeon Runner.character\n");
    // the Jason / Lucia build's card: a build half way (sh tests/menushot.sh build ... with MENUSHOT_BUILD=1)
    if (GetEnvironmentVariableW(L"MENUSHOT_BUILD", nullptr, 0))
        write(L"Custom Characters\\loader\\places-status.txt", "Building Neon Runner as Jason and Night Rider as Lucia, step 4 of 7: Packing the game's archives\n3\t7\n");
    fake::start(0xFBF1DAE41545B75Dull);
    if (!LoadLibraryW((mods + L"VicePeds.asi").c_str())) return 4;
    const auto keys = [](std::initializer_list<DWORD> list) { for (DWORD k : list) fake::press(k); };
    const auto dump = [&](const wchar_t* name) { fake::dump((out + name + L".txt").c_str()); };
    const auto shot = [&](const wchar_t* name) { fake::frames(350), dump(name); };
    for (int i = 0; i < 1500 && !fake::shows("to open the menu"); i++) fake::frames(1);
    fake::frames(250);
    dump(L"0-welcome");
    keys({VK_F3});
    shot(L"1-main");
    keys({VK_DOWN, VK_DOWN, VK_DOWN, VK_DOWN, VK_DOWN, VK_DOWN, VK_RETURN});
    shot(L"2-custom");
    keys({VK_RETURN});
    shot(L"3-optimus");
    keys({VK_BACK, VK_BACK, VK_DOWN, VK_DOWN, VK_RETURN, VK_NEXT, VK_DOWN, VK_DOWN, VK_DOWN});
    shot(L"4-story");
    fake::press(VK_NEXT);
    fake::frames(4);
    dump(L"5-moving");
    // The mouse: pointing at a row picks it, and the scroll bar widens under the pointer.
    fake::frames(350);
    float bar = 0;
    fake::listScroll(&bar);
    fake::mouse(.30f, .52f);
    fake::mouse(bar, .52f);
    shot(L"9-mouse");
    keys({VK_BACK, VK_END, VK_RETURN, VK_DOWN, VK_DOWN, VK_DOWN, VK_DOWN, VK_DOWN});
    shot(L"6-settings");
    keys({VK_HOME, VK_DOWN, VK_DOWN, VK_RETURN, VK_DOWN, VK_DOWN, VK_DOWN});
    shot(L"7-color");
    keys({VK_BACK, VK_DOWN, VK_RETURN, VK_DOWN, VK_RETURN, VK_F5});
    shot(L"8-keys");
    keys({VK_ESCAPE, VK_F3, VK_F3, 'J', 'E', 'S', 'O', 'N'});
    shot(L"10-search");
    return 0;
}
