// Test fixture for leaktrail's native attribution (docs/32): C++ memory a
// native module keeps on every call (leak) and C++ memory it frees (control).
#include <jni.h>
#include <cstdlib>
#include <cstring>
#include <vector>

static std::vector<void*> g_kept;

// exported and not inlined, so the name survives the debug build's strip
extern "C" __attribute__((noinline, visibility("default"))) void* lt_thumbnail_cache_add(size_t bytes) {
  void* p = malloc(bytes);
  memset(p, 1, bytes);
  g_kept.push_back(p); // never removed: the leak
  return p;
}

extern "C" __attribute__((noinline, visibility("default"))) void lt_decode_scratch(size_t bytes) {
  void* p = malloc(bytes);
  memset(p, 2, bytes);
  free(p); // freed: must not be reported
}

extern "C" JNIEXPORT void JNICALL Java_expo_modules_ltnativeleaks_LtNative_keep(JNIEnv*, jclass, jint kb) {
  lt_thumbnail_cache_add((size_t)kb * 1024);
}

extern "C" JNIEXPORT void JNICALL Java_expo_modules_ltnativeleaks_LtNative_scratch(JNIEnv*, jclass, jint kb) {
  lt_decode_scratch((size_t)kb * 1024);
}

// many small objects kept (a std::string per event, say): the sampled case
static std::vector<char*> g_small;
extern "C" __attribute__((noinline, visibility("default"))) void lt_event_log_append(size_t bytes) {
  char* p = (char*)malloc(bytes);
  memset(p, 3, bytes);
  g_small.push_back(p);
}
extern "C" JNIEXPORT void JNICALL Java_expo_modules_ltnativeleaks_LtNative_keepSmall(JNIEnv*, jclass, jint count, jint bytes) {
  for (int i = 0; i < count; i++) lt_event_log_append((size_t)bytes);
}
