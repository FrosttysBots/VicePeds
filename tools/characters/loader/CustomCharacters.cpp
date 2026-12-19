// mods\CustomCharacters.dll: has the characters in mods\Custom Characters put into the game's archives before the game
// starts. VODKA loads the .dll files in mods in order of their names, before the game: this one comes before
// vicerpf_mods.dll, which lists the changed archives (mods\rpf) as it loads, so it finds what was just written.
// The work is done by a program of its own (src/main.rs), and this waits for it: 0.02 s when nothing changed. If that
// program is missing, fails or hangs, the game starts without it.
#include <windows.h>
#include <winternl.h>

#include <string>

#include "custom.h"

namespace {

constexpr DWORD kLongestMs = 120000;

// The process's own command line, from its PEB: VODKA answers GetCommandLineW with the game's.
std::wstring commandLine() {
    auto peb = reinterpret_cast<PEB*>(NtCurrentTeb()->ProcessEnvironmentBlock);
    if (!peb || !peb->ProcessParameters) return GetCommandLineW();
    const UNICODE_STRING& s = peb->ProcessParameters->CommandLine;
    return std::wstring(s.Buffer, s.Length / sizeof(wchar_t));
}

void loadCharacters(HINSTANCE self) {
    wchar_t path[MAX_PATH];
    const DWORD n = GetModuleFileNameW(self, path, MAX_PATH);
    if (!n || n >= MAX_PATH) return;
    const std::wstring mods = std::wstring(path, n).substr(0, std::wstring(path, n).find_last_of(L"\\/"));
    const std::wstring dir = mods + L"\\Custom Characters\\loader", exe = dir + L"\\CustomCharacters.exe";
    if (GetFileAttributesW(exe.c_str()) == INVALID_FILE_ATTRIBUTES) return;
    std::wstring line = L"\"" + exe + L"\" load --mods \"" + mods + L"\"";
    SetEnvironmentVariableW(L"CUSTOMCHARACTERS_LINE", commandLine().c_str());  // names the game folder
    STARTUPINFOW si{};
    si.cb = sizeof(si);
    PROCESS_INFORMATION pi{};
    const BOOL ok = CreateProcessW(exe.c_str(), line.data(), nullptr, nullptr, FALSE, CREATE_NO_WINDOW, nullptr, dir.c_str(), &si, &pi);
    SetEnvironmentVariableW(L"CUSTOMCHARACTERS_LINE", nullptr);
    if (!ok) return;
    if (WaitForSingleObject(pi.hProcess, kLongestMs) == WAIT_TIMEOUT) TerminateProcess(pi.hProcess, 1);
    CloseHandle(pi.hThread);
    CloseHandle(pi.hProcess);
}

}  // namespace

BOOL WINAPI DllMain(HINSTANCE self, DWORD reason, void*) {
    if (reason == DLL_PROCESS_ATTACH) {
        DisableThreadLibraryCalls(self);
        // Jason and Lucia set in the F3 menu: normally built while the game ran and put in as it closed. When that
        // wasn't finished, now (tools/characters/places.py), before the loader: it builds on what that puts in.
        custom::init(self);
        custom::finishPlaces(15 * 60 * 1000);
        loadCharacters(self);
    }
    return TRUE;
}
