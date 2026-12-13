# Portage C++ des règles et des IA (js/rules.js, js/ai.js, js/ia2.js) pour jouer des matchs vite.
#   cmake -S cpp -B cpp/build
#   cmake --build cpp/build --config Release
#   ctest --test-dir cpp/build -C Release      (ou directement l'exécutable tests)
cmake_minimum_required(VERSION 3.16)
cmake_policy(SET CMP0069 NEW)
project(trictrac_cpp LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
if(NOT CMAKE_BUILD_TYPE AND NOT CMAKE_CONFIGURATION_TYPES)
  set(CMAKE_BUILD_TYPE Release)
endif()

# Résultats identiques au JavaScript, au bit près : doubles IEEE 754 calculés dans l'ordre écrit,
# sans contraction en FMA ni calcul approché (pas de /fp:fast, -ffast-math, ni /arch:AVX2 avec
# MSVC 2019, qui y contracte a*b+c). Sur x86 32 bits, il faudrait -msse2 -mfpmath=sse.
if(MSVC)
  add_compile_options(/fp:precise /utf-8 /W3)
else()
  add_compile_options(-ffp-contract=off -fno-fast-math -Wall -Wextra)
endif()

# Optimisation à l'édition des liens (quelques % de plus), si le compilateur la permet.
include(CheckIPOSupported)
check_ipo_supported(RESULT IPO_OK OUTPUT IPO_MSG LANGUAGES CXX)
if(IPO_OK)
  set(CMAKE_INTERPROCEDURAL_OPTIMIZATION_RELEASE ON)
endif()

find_package(Threads REQUIRED)

add_library(trictrac STATIC
  src/regles.cpp
  src/ancienne.cpp
  src/ia2.cpp
  src/partie.cpp)
target_include_directories(trictrac PUBLIC src)

add_executable(match src/match.cpp)
target_link_libraries(match PRIVATE trictrac Threads::Threads)

add_executable(optimiseur src/optimiseur.cpp)
target_link_libraries(optimiseur PRIVATE trictrac Threads::Threads)

add_executable(tests tests/tests.cpp)
target_link_libraries(tests PRIVATE trictrac Threads::Threads)
target_compile_definitions(tests PRIVATE DOSSIER_DEPOT="${CMAKE_CURRENT_SOURCE_DIR}/..")

enable_testing()
add_test(NAME tests COMMAND tests)
