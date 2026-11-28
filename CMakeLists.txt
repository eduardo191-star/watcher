# Android/Bionic build of the @parcel/watcher N-API addon.
#
# Desktop builds keep using `node-gyp rebuild` (binding.gyp). This file exists
# because Android has no node-gyp toolchain: the addon is cross-compiled with
# the NDK's clang through its CMake toolchain file, the same way Android apps
# build native code.
#
#   cmake -S . -B build-android \
#     -DCMAKE_TOOLCHAIN_FILE=$NDK/build/cmake/android.toolchain.cmake \
#     -DANDROID_ABI=arm64-v8a -DANDROID_PLATFORM=android-24 \
#     -DNODE_ADDON_INCLUDE_DIR=... -DNODE_API_INCLUDE_DIR=...
#
# The result is `watcher.node`, a MODULE that resolves napi_* symbols from the
# host runtime (Node or Bun). Bionic folds pthread into libc, so no -pthread or
# -lrt is needed, and watchman is left out: there is no watchman daemon on
# Android.

cmake_minimum_required(VERSION 3.20)
project(watcher_addon CXX)

if(NOT ANDROID)
  message(FATAL_ERROR "CMakeLists.txt is the Android build. Use `node-gyp rebuild` for desktop targets.")
endif()

if(NOT NODE_ADDON_INCLUDE_DIR OR NOT NODE_API_INCLUDE_DIR)
  message(
    FATAL_ERROR
      "Set NODE_ADDON_INCLUDE_DIR (node-addon-api) and NODE_API_INCLUDE_DIR (node-api-headers/include).")
endif()

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release)
endif()

# Same sources as the binding.gyp "android" condition: inotify plus the brute
# force tree reader that inotify backends inherit from.
set(WATCHER_SOURCES
    src/binding.cc
    src/Watcher.cc
    src/Backend.cc
    src/DirTree.cc
    src/Glob.cc
    src/Debounce.cc
    src/shared/BruteForceBackend.cc
    src/linux/InotifyBackend.cc
    src/unix/legacy.cc)

add_library(watcher MODULE ${WATCHER_SOURCES})

target_include_directories(watcher PRIVATE
    ${NODE_ADDON_INCLUDE_DIR}
    ${NODE_API_INCLUDE_DIR}
    ${CMAKE_CURRENT_SOURCE_DIR}/src)

# INOTIFY/BRUTE_FORCE select the backends in Backend.cc; WATCHMAN is absent on
# Android and would only add a useless popen("watchman ...") probe.
target_compile_definitions(watcher PRIVATE
    NAPI_DISABLE_CPP_EXCEPTIONS
    INOTIFY
    BRUTE_FORCE)

target_compile_options(watcher PRIVATE -fstack-protector-strong)

# napi_* stay undefined on purpose: the embedding runtime (Node or Bun)
# exports them. The NDK toolchain links shared libraries with `-z defs`
# (--no-undefined) by default, which fails on every napi_* reference, so the
# build passes ANDROID_ALLOW_UNDEFINED_SYMBOLS=ON. That variable is honoured by
# the NDK's own toolchain file; plain `-Wl,--no-undefined`/`-z undefs` flags do
# not win because lld applies the first `-z` it sees.
if(NOT ANDROID_ALLOW_UNDEFINED_SYMBOLS)
  message(
    FATAL_ERROR
      "Configure with -DANDROID_ALLOW_UNDEFINED_SYMBOLS=ON: an N-API addon must keep napi_* undefined.")
endif()

set_target_properties(watcher PROPERTIES
    PREFIX ""
    OUTPUT_NAME "watcher"
    SUFFIX ".node")
