#pragma once
#include <windows.h>
#include <cstdint>
#include <cstdio>
#include <string>

namespace follow {
// VicePeds.camera, written by the installer: "<Jason's mm> <packs.rpf size> <its time> [<Lucia's mm>]". A height is
// 0 for a place with no character in it (or a profile that doesn't match the installed files).
struct Heights { float jason = 0, lucia = 0; };
inline Heights readHeights(const std::wstring& dir) {
    FILE* file = nullptr;
    if (_wfopen_s(&file, (dir + L"VicePeds.camera").c_str(), L"r") != 0) return {};
    unsigned mm = 0, her = 0;
    unsigned long long bytes = 0, stamp = 0;
    const int count = fscanf_s(file, "%u %llu %llu %u", &mm, &bytes, &stamp, &her);
    fclose(file);
    WIN32_FILE_ATTRIBUTE_DATA attr{};
    if (count < 3 || (mm && (mm < 100 || mm > 100000)) || (her && (her < 100 || her > 100000)) || (!mm && !her) ||
        !GetFileAttributesExW((dir + L"rpf\\packs.rpf").c_str(), GetFileExInfoStandard, &attr)) return {};
    const auto time = attr.ftLastWriteTime;
    if (bytes != (uint64_t(attr.nFileSizeHigh) << 32 | attr.nFileSizeLow) ||
        stamp != (uint64_t(time.dwHighDateTime) << 32 | time.dwLowDateTime)) return {};
    return {float(mm) / 1000.f, count == 4 ? float(her) / 1000.f : 0.f};
}
inline float readHeight(const std::wstring& dir) { return readHeights(dir).jason; }
}
