cmake_minimum_required(VERSION 3.13)

set(LIB_LITERAL RNImagePreviewSpec)
set(LIB_TARGET_NAME react_codegen_${LIB_LITERAL})

set(LIB_ANDROID_DIR ${CMAKE_CURRENT_SOURCE_DIR}/../../..)
set(LIB_CPP_DIR ${LIB_ANDROID_DIR}/../cpp)
set(LIB_GENERATED_DIR ${LIB_ANDROID_DIR}/build/generated/source/codegen/jni)
set(LIB_COMPONENTS_PATH react/renderer/components/${LIB_LITERAL})

file(GLOB LIB_SRCS CONFIGURE_DEPENDS
  ${LIB_CPP_DIR}/${LIB_COMPONENTS_PATH}/*.cpp
  ${LIB_GENERATED_DIR}/*.cpp
  ${LIB_GENERATED_DIR}/${LIB_COMPONENTS_PATH}/*.cpp
)

add_library(${LIB_TARGET_NAME} SHARED ${LIB_SRCS})

# The hand-written headers come first, so their ComponentDescriptors.h hides the generated one.
target_include_directories(
  ${LIB_TARGET_NAME}
  PUBLIC
  ${LIB_CPP_DIR}
  ${LIB_GENERATED_DIR}
  ${LIB_GENERATED_DIR}/${LIB_COMPONENTS_PATH}
)

target_link_libraries(
  ${LIB_TARGET_NAME}
  ReactAndroid::reactnative
  ReactAndroid::jsi
  fbjni::fbjni
)

target_compile_reactnative_options(${LIB_TARGET_NAME} PRIVATE)
