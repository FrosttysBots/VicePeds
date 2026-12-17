// The game's 64-bit model key: the low 64 bits of MurmurHash3 x64_128 (seed 0) of the lowercase model name
// (ViceHook docs/SPAWNING.md). tests/keytest.cpp checks it against every key in peds.h.
#pragma once
#include <cstdint>
#include <cstring>
#include <string_view>

namespace modelkey {

inline uint64_t rotl(uint64_t x, int r) { return (x << r) | (x >> (64 - r)); }

inline uint64_t fmix(uint64_t k) {
    k ^= k >> 33;
    k *= 0xff51afd7ed558ccdull;
    k ^= k >> 33;
    k *= 0xc4ceb9fe1a85ec53ull;
    k ^= k >> 33;
    return k;
}

inline uint64_t of(std::string_view name) {
    constexpr uint64_t c1 = 0x87c37b91114253d5ull, c2 = 0x4cf5ad432745937full;
    // Lowercase copy (model names are ASCII).
    unsigned char buf[256];
    const size_t len = name.size() < sizeof(buf) ? name.size() : sizeof(buf);
    for (size_t i = 0; i < len; i++) {
        unsigned char c = static_cast<unsigned char>(name[i]);
        buf[i] = (c >= 'A' && c <= 'Z') ? static_cast<unsigned char>(c - 'A' + 'a') : c;
    }

    uint64_t h1 = 0, h2 = 0;
    const size_t blocks = len / 16;
    for (size_t i = 0; i < blocks; i++) {
        uint64_t k1, k2;
        std::memcpy(&k1, buf + i * 16, 8);
        std::memcpy(&k2, buf + i * 16 + 8, 8);
        k1 *= c1; k1 = rotl(k1, 31); k1 *= c2; h1 ^= k1;
        h1 = rotl(h1, 27); h1 += h2; h1 = h1 * 5 + 0x52dce729;
        k2 *= c2; k2 = rotl(k2, 33); k2 *= c1; h2 ^= k2;
        h2 = rotl(h2, 31); h2 += h1; h2 = h2 * 5 + 0x38495ab5;
    }

    const unsigned char* tail = buf + blocks * 16;
    const size_t rest = len & 15;
    uint64_t k1 = 0, k2 = 0;
    for (size_t i = rest; i > 8; i--) k2 ^= static_cast<uint64_t>(tail[i - 1]) << ((i - 9) * 8);
    if (rest > 8) { k2 *= c2; k2 = rotl(k2, 33); k2 *= c1; h2 ^= k2; }
    for (size_t i = rest < 8 ? rest : 8; i > 0; i--) k1 ^= static_cast<uint64_t>(tail[i - 1]) << ((i - 1) * 8);
    if (rest > 0) { k1 *= c1; k1 = rotl(k1, 31); k1 *= c2; h1 ^= k1; }

    h1 ^= len; h2 ^= len;
    h1 += h2; h2 += h1;
    h1 = fmix(h1); h2 = fmix(h2);
    h1 += h2;
    return h1;
}

}  // namespace modelkey
