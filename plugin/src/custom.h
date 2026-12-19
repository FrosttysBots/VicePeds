#pragma once
// The "Custom Characters" folder beside VicePeds.asi (mods\Custom Characters): models made with the importer.
// The .character files in it are loaded by CustomCharacters.dll before the game starts (tools/characters), which leaves
// a list of them. The menu shows that list, and every .glb, named from the file: average_man.glb -> "Average Man".
#include <cstdint>
#include <string>
#include <vector>

#include <windows.h>

namespace custom {

struct Character {
    std::string file;   // "average_man.glb"
    std::string label;  // "Average Man"
    bool fitted;        // exported by the importer (fitted to the game's skeleton)
    std::string target; // "male" or "female" when fitted
};

// Sets the folder from the plugin's own path and creates it, with a ReadMe, when it is missing.
void init(HMODULE plugin);

// The folder's path, for messages ("mods\Custom Characters").
const std::wstring& folder();

// The characters in the folder, sorted by label. READ_FILES also opens each file to see if the importer made it;
// without it, fitted and target are left empty (for a quick count).
std::vector<Character> scan(bool readFiles);

// A character that is in the game now: what the loader wrote down at this start.
struct Loaded {
    uint64_t key;       // the game's model key
    float height;       // metres
    std::string name;   // "Spider-Man"
    std::string file;   // "Spider-Man.character"
    bool female = false; // built on Lucia's skeleton (the loader says so from 1.1.0 on)
    std::string ped;     // the game's name for them, "csw_spider_man_10" (from 1.1.2 on)
    bool source = false; // carries its model, so it can be built into Jason's or Lucia's place (from 1.1.3 on)
};
struct LeftOut {
    std::string file;  // empty: about the whole start
    std::string why;
};
struct Start {
    std::vector<Loaded> loaded;
    std::vector<LeftOut> leftOut;
    std::vector<std::string> added;  // .character files that weren't there when the game started
    bool loader;                     // the loader is installed
};
Start start();

// One line of the loader's list (loader\list.txt). Exposed for the test.
void readLine(const std::string& line, Start* out);

// Who is set to be Jason (WHO 0) or Lucia (1): a .character file's name, or "" for the game's own. Kept in
// loader\places.txt, one "jason<TAB>file" line each, which the loader reads too.
std::string place(int who);
bool setPlace(int who, const std::string& file);
// The same file's lines, parsed; PRESENT (if given) says which have a line ("jason<TAB>" is the game's own, chosen).
// Exposed for the test.
void readPlaces(const std::string& text, std::string out[2], bool present[2] = nullptr);
// Who was in the game's files at this start (loader\places-built.txt, written by places.py), read once.
std::string builtAtStart(int who);
// What places.py says it is doing (loader\places-status.txt): "" when nothing.
std::string placesStatus();
// How far its build is, 0 to 1, from the same file's second line; -1 when it doesn't say.
float placesProgress();
// Starts places.py (how: loader\importer.json, which the importer writes), unless the one started before still runs.
// False when it can't: no note from the importer, or Windows refused.
bool buildPlaces();
// Whether the importer left its note (so buildPlaces can work).
bool canBuildPlaces();
// For CustomCharacters.dll, as the game starts: when places.txt asks for something the game's files don't have (and
// places.py hasn't already said why it can't), runs places.py in a window of its own and waits up to WAIT_MS.
void finishPlaces(DWORD waitMs);

// Whether the next start loads the characters (a file loader\off.txt says no).
bool loadsAtStart();
bool setLoadsAtStart(bool on);

// "average_man" -> "Average Man", "big-joe2" -> "Big Joe 2". Exposed for the test.
std::string labelFromName(const std::string& stem);

}  // namespace custom
