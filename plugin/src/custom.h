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

// Whether the next start loads the characters (a file loader\off.txt says no).
bool loadsAtStart();
bool setLoadsAtStart(bool on);

// "average_man" -> "Average Man", "big-joe2" -> "Big Joe 2". Exposed for the test.
std::string labelFromName(const std::string& stem);

}  // namespace custom
