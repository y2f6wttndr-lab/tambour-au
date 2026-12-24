cmake_minimum_required(VERSION 3.20)
project(tambour_au_phase0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_library(tambour_phase0 STATIC
  src/phase0_fm.cpp
  src/phase0_fold_drum.cpp
  src/phase0_benchmark.cpp
)
target_include_directories(tambour_phase0 PUBLIC include)
if (MSVC)
  target_compile_options(tambour_phase0 PRIVATE /W4)
else()
  target_compile_options(tambour_phase0 PRIVATE -Wall -Wextra -Wpedantic)
endif()

add_executable(phase0_fm_check tests/phase0_fm_check.cpp)
target_link_libraries(phase0_fm_check PRIVATE tambour_phase0)

add_executable(phase0_fold_check tests/phase0_fold_check.cpp)
target_link_libraries(phase0_fold_check PRIVATE tambour_phase0)

add_executable(phase0_bench tools/phase0_bench.cpp)
target_link_libraries(phase0_bench PRIVATE tambour_phase0)

enable_testing()
add_test(NAME phase0_fm_exact
  COMMAND phase0_fm_check ${CMAKE_CURRENT_SOURCE_DIR}/../golden)
add_test(NAME phase0_fold_exact
  COMMAND phase0_fold_check ${CMAKE_CURRENT_SOURCE_DIR}/../golden)
