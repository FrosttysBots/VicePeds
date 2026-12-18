#pragma once
#include <cstdarg>
#include <cstdio>
#include "main.h"

// A corner notification, also written to ViceHook.log.
inline void notifyf(const char* fmt, ...) {
    static constexpr char kPrefix[] = "VicePeds: ";
    char text[256] = "VicePeds: ";
    const size_t prefix = sizeof(kPrefix) - 1;  // it was a fixed 15 (for "CharacterSwap: "), which hid every message
    va_list a;
    va_start(a, fmt);
    vsnprintf(text + prefix, sizeof(text) - prefix, fmt, a);
    va_end(a);
    showNotification(text + prefix);
    logLine(text);
}
