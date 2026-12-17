#pragma once
#include <windows.h>
#include <cstdint>
#include <cstdio>
#include <string>

namespace follow {
inline float readHeight(const std::wstring& dir) {
    FILE* file = nullptr;
    if (_wfopen_s(&file, (dir + L"VicePeds.camera").c_str(), L"r") != 0) return 0;
    unsigned mm = 0;
    unsigned long long bytes = 0, stamp = 0;
    const int count = fscanf_s(file, "%u %llu %llu", &mm, &bytes, &stamp);
    fclose(file);
    WIN32_FILE_ATTRIBUTE_DATA attr{};
    if (count != 3 || mm < 100 || mm > 100000 ||
        !GetFileAttributesExW((dir + L"rpf\\packs.rpf").c_str(), GetFileExInfoStandard, &attr)) return 0;
    const auto time = attr.ftLastWriteTime;
    if (bytes != (uint64_t(attr.nFileSizeHigh) << 32 | attr.nFileSizeLow) ||
        stamp != (uint64_t(time.dwHighDateTime) << 32 | time.dwLowDateTime)) return 0;
    return float(mm) / 1000.f;
}
}
