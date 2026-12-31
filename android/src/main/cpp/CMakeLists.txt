cmake_minimum_required(VERSION 3.13)
project(imagepreview CXX)

set(CPP_DIR ${CMAKE_CURRENT_SOURCE_DIR}/../../../../cpp)

file(GLOB ENGINE_SRCS CONFIGURE_DEPENDS
  ${CPP_DIR}/engine/src/*.cpp
  ${CPP_DIR}/shell/src/*.cpp
)

add_library(imagepreview SHARED ${ENGINE_SRCS})

set_target_properties(
  imagepreview
  PROPERTIES
  CXX_STANDARD 20
  CXX_STANDARD_REQUIRED ON
  CXX_EXTENSIONS OFF
  CXX_VISIBILITY_PRESET hidden
  VISIBILITY_INLINES_HIDDEN ON
)

# Without -ffp-contract=off the numbers differ from the ones the tests check.
target_compile_options(
  imagepreview
  PRIVATE
  -fno-exceptions
  -fno-rtti
  -ffp-contract=off
  -Wall
  -Wextra
)

target_include_directories(
  imagepreview
  PRIVATE
  ${CPP_DIR}/engine/include
  ${CPP_DIR}/shell/include
)
