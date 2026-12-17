// Observations only. No camera, character, or world writes.
#include <windows.h>
#include <cmath>
#include <cstdio>
#include "clearance.h"
#include "util.h"

namespace clearance {
namespace {
constexpr int mask = 1 | 16;  // trial world + objects; verify against known geometry
constexpr int options = 7;
constexpr const char* labels[] = {"floor", "up", "left", "right", "boom", "boomRay",
                                  "forward", "back", "sideL", "sideR", "floorSweep"};
struct Query {
    int handle;
    Ped ped;
    Vector3 root, from, to;
    ULONGLONG issued;
    unsigned polls;
    int index;
};
Query q{};
bool running, pending;
int index, hits, misses, invalid, stale;
ULONGLONG next, endTime;

bool finite(Vector3 a) {
    return std::isfinite(a.x) && std::isfinite(a.y) && std::isfinite(a.z);
}

void finish() {
    running = false;
    char line[180];
    sprintf_s(line, "Clearance: finished hits=%d clear=%d invalid=%d stale=%d", hits, misses, invalid, stale);
    logLine(line);
}

void poll(Ped ped) {
    alignas(16) Vector3 point{}, normal{};
    alignas(16) Entity entity{};
    alignas(16) BOOL hit = FALSE;
    const auto status = SHAPETEST::GET_SHAPE_TEST_RESULT(q.handle, reinterpret_cast<Any>(&hit),
        reinterpret_cast<Any>(&point), reinterpret_cast<Any>(&normal), reinterpret_cast<Any>(&entity), FALSE);
    ++q.polls;
    const auto elapsed = GetTickCount64() - q.issued;
    if (status == 1 && elapsed < 1500) return;
    pending = false;
    const bool old = ped != q.ped || elapsed > 400;
    const bool good = status == 2 && (!hit || (finite(point) && finite(normal)));
    if (!good) ++invalid;
    else if (old) ++stale;
    else if (hit) ++hits;
    else ++misses;
    char line[420];
    sprintf_s(line, "Clearance: %s status=%u polls=%u ms=%llu stale=%d hit=%d self=%d root=%.2f,%.2f,%.2f "
              "from=%.2f,%.2f,%.2f to=%.2f,%.2f,%.2f point=%.2f,%.2f,%.2f normal=%.2f,%.2f,%.2f",
              labels[q.index], status, q.polls, elapsed, int(old), hit, int(entity == q.ped),
              q.root.x,q.root.y,q.root.z,q.from.x,q.from.y,q.from.z,q.to.x,q.to.y,q.to.z,
              point.x,point.y,point.z,normal.x,normal.y,normal.z);
    logLine(line);
    if (invalid >= 3 || status == 1) finish();
}
}

void start() {
    if (running) { finish(); return; }
    if (!nativeExists(0xAEF704E212175383ull) || !nativeExists(0xC22B06F181160A27ull) ||
        !nativeExists(0xF608CDCF55A4837Cull)) {
        logLine("Clearance: shape queries unavailable");
        return;
    }
    running = true;
    index = hits = misses = invalid = stale = 0;
    next = endTime = 0;
    logLine("Clearance: armed for 90 s of follow camera diagnostics, mask 17 options 7");
}

void sample(Ped ped, Vector3 root, Vector3 desired, float height) {
    const auto now = GetTickCount64();
    if (pending) poll(ped);
    if (!running || pending) return;
    if (endTime && now >= endTime) { finish(); return; }
    if (!ped.valid() || now < next || !finite(root) || !finite(desired)) return;
    if (!endTime) endTime = now + 90000;
    const Vector3 f = ENTITY::GET_ENTITY_FORWARD_VECTOR(ped);
    if (!finite(f)) return;
    Vector3 a = root, b = root;
    float radius = 0;
    if (index == 0 || index == 10) {
        b.z -= 3;
        if (index == 10) radius = .25f;
    } else if (index <= 3) {
        const float side = index == 1 ? 0.f : (index == 2 ? -1.f : 1.f) * height * .16f;
        a.x += side * f.y;
        a.y -= side * f.x;
        b = a;
        b.z = root.z - 1.f + height + .30f;
    } else if (index <= 5) {
        a.z += height * .6f - 1.f;
        b = desired;
        if (index == 4) radius = .25f;
    } else {
        const float reach = (index % 2 == 0 ? 1.f : -1.f) * 15.f;
        b.x += reach * (index < 8 ? f.x : -f.y);
        b.y += reach * (index < 8 ? f.y : f.x);
        radius = .25f;
    }
    const int handle = radius ? SHAPETEST::START_SHAPE_TEST_SWEPT_SPHERE(a,b,radius,mask,ped,options)
                              : SHAPETEST::START_SHAPE_TEST_LOS_PROBE(a,b,mask,ped,options);
    q = {handle,ped,root,a,b,now,0,index};
    pending = true;
    next = now + 110;
    index = (index + 1) % 11;
}
}
