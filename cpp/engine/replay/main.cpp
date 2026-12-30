// Replays the calls the tests recorded on a native build of the engine, and compares every output, event, shell frame and position. src/engine/__tests__/trace.ts describes the lines of a trace.

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <iterator>
#include <map>
#include <span>
#include <string>
#include <type_traits>
#include <utility>
#include <vector>

// Included and not linked, so that each call takes its arguments in the types of the real function.
#include "../wasm/Bindings.cpp"

namespace {

constexpr size_t kPrintedDifferences = 5;

using Numbers = std::vector<double>;

// A 32-bit word of a struct, an int32 or a float.
struct Field {
  const char* name;
  bool isInt;
};

constexpr Field kOutputFields[] = {
    {"pagerPosition", false},
    {"currentIndex", true},
    {"mountedCount", true},
    {"pages[0].index", true},
    {"pages[0].scale", false},
    {"pages[0].translateX", false},
    {"pages[0].translateY", false},
    {"pages[1].index", true},
    {"pages[1].scale", false},
    {"pages[1].translateX", false},
    {"pages[1].translateY", false},
    {"pages[2].index", true},
    {"pages[2].scale", false},
    {"pages[2].translateX", false},
    {"pages[2].translateY", false},
    {"dismissProgress", false},
    {"backdropOpacity", false},
    {"chromeVisibility", false},
    {"contentOpacity", false},
    {"transitionPhase", true},
    {"transitionProgress", false},
    {"clipRect.x", false},
    {"clipRect.y", false},
    {"clipRect.width", false},
    {"clipRect.height", false},
    {"cornerRadius", false},
    {"claim", true},
    {"needsFrame", true},
};
static_assert(sizeof(Output) == std::size(kOutputFields) * 4);

constexpr Field kEventFields[] = {
    {"type", true}, {"index", true}, {"reason", true}, {"value", false}, {"x", false}, {"y", false},
};
static_assert(sizeof(Event) == std::size(kEventFields) * 4);

constexpr Field kFrameFields[] = {
    {"currentIndex", true},
    {"pageCount", true},
    {"pages[0].index", true},
    {"pages[0].pageX", false},
    {"pages[0].bounds.x", false},
    {"pages[0].bounds.y", false},
    {"pages[0].bounds.width", false},
    {"pages[0].bounds.height", false},
    {"pages[0].x", false},
    {"pages[0].y", false},
    {"pages[0].scaleX", false},
    {"pages[0].scaleY", false},
    {"pages[0].cornerRadius", false},
    {"pages[0].clips", true},
    {"pages[1].index", true},
    {"pages[1].pageX", false},
    {"pages[1].bounds.x", false},
    {"pages[1].bounds.y", false},
    {"pages[1].bounds.width", false},
    {"pages[1].bounds.height", false},
    {"pages[1].x", false},
    {"pages[1].y", false},
    {"pages[1].scaleX", false},
    {"pages[1].scaleY", false},
    {"pages[1].cornerRadius", false},
    {"pages[1].clips", true},
    {"pages[2].index", true},
    {"pages[2].pageX", false},
    {"pages[2].bounds.x", false},
    {"pages[2].bounds.y", false},
    {"pages[2].bounds.width", false},
    {"pages[2].bounds.height", false},
    {"pages[2].x", false},
    {"pages[2].y", false},
    {"pages[2].scaleX", false},
    {"pages[2].scaleY", false},
    {"pages[2].cornerRadius", false},
    {"pages[2].clips", true},
    {"backdropOpacity", false},
    {"chromeOpacity", false},
    {"contentOpacity", false},
    {"pagerPosition", false},
    {"scale", false},
    {"translateX", false},
    {"translateY", false},
    {"dismissProgress", false},
    {"transitionProgress", false},
    {"transitionPhase", true},
    {"claim", true},
    {"needsFrame", true},
};
static_assert(sizeof(ShellFrame) == std::size(kFrameFields) * 4);

constexpr Field kPositionFields[] = {
    {"isNew", true}, {"index", true}, {"revision", true}, {"settled", true}, {"firstShown", true}, {"lastShown", true},
};
static_assert(sizeof(TakenPosition) == std::size(kPositionFields) * 4);

// Makes an int32 of a number the way WebAssembly does it for JavaScript.
int32_t toInt32(double value) {
  if (!std::isfinite(value)) return 0;
  return static_cast<int32_t>(static_cast<int64_t>(std::fmod(value, 4294967296.0)));
}

template <typename T>
T argument(double value) {
  if constexpr (std::is_same_v<T, int32_t>) {
    return toInt32(value);
  } else {
    return static_cast<T>(value);
  }
}

// Calls a function with the numbers of a line. Returns false when it takes more or fewer.
template <typename Result, typename... Args>
bool callWith(Result (*function)(Handle*, Args...), Handle* handle, const Numbers& numbers) {
  if (numbers.size() != sizeof...(Args)) return false;
  [&]<size_t... i>(std::index_sequence<i...>) {
    function(handle, argument<Args>(numbers[i])...);
  }(std::index_sequence_for<Args...>());
  return true;
}

template <auto kFunction>
bool call(Handle* handle, const Numbers& numbers) {
  return callWith(kFunction, handle, numbers);
}

// The line has the phase and the samples, the function takes the samples from the scratch memory.
bool pointer(Handle* handle, const Numbers& numbers) {
  if (numbers.size() % 4 != 1 || numbers.size() > kScratchSamples * 4 + 1) return false;
  std::copy(numbers.begin() + 1, numbers.end(), ipv_scratch(handle));
  ipv_pointer(handle, toInt32(numbers[0]), static_cast<int32_t>(numbers.size() / 4));
  return true;
}

// The line has the six numbers of the commit, the time and the pages, which the function also takes from the scratch memory.
bool syncPages(Handle* handle, const Numbers& numbers) {
  constexpr size_t kBeforePages = 7;
  if (numbers.size() % kPageNumbers != kBeforePages || numbers.size() > kScratchPages * kPageNumbers + kBeforePages) {
    return false;
  }
  std::copy(numbers.begin() + kBeforePages, numbers.end(), ipv_scratch(handle));
  const int32_t count = static_cast<int32_t>(numbers.size() / kPageNumbers);
  ipv_core_sync_pages(handle, toInt32(numbers[0]), toInt32(numbers[1]), toInt32(numbers[2]), toInt32(numbers[3]),
                      toInt32(numbers[4]), toInt32(numbers[5]), numbers[6], count);
  return true;
}

// Every call a trace can have, besides create and destroy.
const std::map<std::string, bool (*)(Handle*, const Numbers&)> kCalls = {
    {"set_config", call<ipv_set_config>},
    {"set_viewport", call<ipv_set_viewport>},
    {"set_rtl", call<ipv_set_rtl>},
    {"set_reduce_motion", call<ipv_set_reduce_motion>},
    {"set_items", call<ipv_set_items>},
    {"set_item_size", call<ipv_set_item_size>},
    {"set_item_zoomable", call<ipv_set_item_zoomable>},
    {"pointer", pointer},
    {"child_claimed", call<ipv_child_claimed>},
    {"open_from", call<ipv_open_from>},
    {"open_plain", call<ipv_open_plain>},
    {"open_at_once", call<ipv_open_at_once>},
    {"set_close_target", call<ipv_set_close_target>},
    {"finish_close", call<ipv_finish_close>},
    {"command", call<ipv_command>},
    {"back", call<ipv_back>},
    {"wheel", call<ipv_wheel>},
    {"frame", call<ipv_frame>},
    {"clear_events", call<ipv_clear_events>},
    {"core_set_viewport", call<ipv_core_set_viewport>},
    {"core_sync_pages", syncPages},
    {"core_take_position", call<ipv_core_take_position>},
    {"core_frame", call<ipv_core_frame>},
    {"core_open_from", call<ipv_core_open_from>},
    {"core_set_close_target", call<ipv_core_set_close_target>},
    {"core_set_picture", call<ipv_core_set_picture>},
    {"core_set_drawn", call<ipv_core_set_drawn>},
};

// The word of a struct at an index.
double wordAt(const void* data, size_t i, bool isInt) {
  const char* word = static_cast<const char*>(data) + i * 4;
  int32_t whole = 0;
  float real = 0;
  std::memcpy(&whole, word, 4);
  std::memcpy(&real, word, 4);
  return isInt ? whole : real;
}

// The tolerance covers the last digits, where math libraries differ.
bool same(double recorded, double native, bool isInt) {
  if (recorded == native || (std::isnan(recorded) && std::isnan(native))) return true;
  if (isInt || !std::isfinite(recorded)) return false;
  return std::abs(native - recorded) <= 0.001 + 1e-6 * std::abs(recorded);
}

// "<engine> <name> <numbers>", where the name is a call, "=" for an output, "!" for an event, "#" for a shell frame or "@" for a position.
struct Line {
  int32_t engine = 0;
  std::string name;
  Numbers numbers;

  bool read(const std::string& text) {
    char* end = nullptr;
    engine = static_cast<int32_t>(std::strtol(text.c_str(), &end, 10));
    if (*end != ' ') return false;
    const char* next = end + 1;
    const size_t length = std::strcspn(next, " ");
    name.assign(next, length);
    next += length;
    numbers.clear();
    while (*next != '\0') {
      numbers.push_back(std::strtod(next, &end));
      if (end == next) return false;
      next = end;
    }
    return true;
  }
};

class Replay {
 public:
  void run(const char* path) {
    path_ = path;
    line_ = 0;
    const size_t before = calls_;
    std::ifstream file(path);
    if (!file) fail("cannot open the file");
    Line line;
    for (std::string text; std::getline(file, text);) {
      line_++;
      if (!line.read(text)) fail("not a line of a trace");
      if (line.name == "=" || line.name == "!" || line.name == "#" || line.name == "@") {
        expect(line);
      } else {
        compareLastCall();
        replayCall(line);
      }
    }
    if (calls_ == before) fail("no call in this file");
    compareLastCall();
    // A test can leave engines behind.
    for (const auto& [id, engine] : engines_) ipv_destroy(engine.handle);
    engines_.clear();
    files_++;
  }

  // Prints the totals and returns the exit code, 1 when anything differs.
  int finish() const {
    std::printf("%zu files, %zu calls, %zu differences\n", files_, calls_, differences_);
    return differences_ == 0 ? 0 : 1;
  }

 private:
  struct ReplayedEngine {
    Handle* handle = nullptr;
    // The output as last recorded.
    Numbers output = Numbers(std::size(kOutputFields));
    // How many events of the native queue are compared.
    int32_t events = 0;
  };

  void replayCall(const Line& line) {
    calls_++;
    callLine_ = line_;
    const auto found = engines_.find(line.engine);
    if (line.name == "create") {
      if (found != engines_.end() || line.numbers.size() != 1) fail("cannot create this engine");
      last_ = &engines_[line.engine];
      last_->handle = ipv_create(toInt32(line.numbers[0]));
      return;
    }
    if (found == engines_.end()) fail("this engine was not created");
    if (line.name == "destroy") {
      ipv_destroy(found->second.handle);
      engines_.erase(found);
      return;
    }
    const auto known = kCalls.find(line.name);
    if (known == kCalls.end()) fail("unknown call " + line.name);
    if (!known->second(found->second.handle, line.numbers)) fail("wrong arguments for " + line.name);
    last_ = &found->second;
    readsFrame_ = line.name == "core_frame";
    takesPosition_ = line.name == "core_take_position";
  }

  // Takes what the trace says about the last call.
  void expect(const Line& line) {
    const auto found = engines_.find(line.engine);
    if (last_ == nullptr || found == engines_.end() || &found->second != last_) fail("not the engine of the last call");
    const bool isOutput = line.name == "=";
    const bool isEvent = line.name == "!";
    const bool isFrame = line.name == "#";
    const size_t length = isOutput  ? std::size(kOutputFields)
                          : isEvent ? std::size(kEventFields)
                          : isFrame ? std::size(kFrameFields)
                                    : std::size(kPositionFields);
    if (line.numbers.size() != length) fail("wrong length");
    if (isOutput) {
      last_->output = line.numbers;
    } else {
      (isEvent ? events_ : isFrame ? frames_ : positions_).push_back(line.numbers);
    }
  }

  void compareLastCall() {
    if (last_ == nullptr) return;
    compare("", kOutputFields, last_->output, ipv_output(last_->handle));
    const int32_t count = ipv_event_count(last_->handle);
    const size_t added = static_cast<size_t>(std::max(0, count - last_->events));
    if (added != events_.size()) differs("event count", events_.size(), added);
    for (size_t i = 0; i < std::min(added, events_.size()); i++) {
      const Event* event = ipv_event_ptr(last_->handle, last_->events + static_cast<int32_t>(i));
      compare("event " + std::to_string(i) + " ", kEventFields, events_[i], event);
    }
    last_->events = count;
    // An output that did not change is not written, but every read of the frame and of the position is.
    compareReturned("frame", kFrameFields, frames_, readsFrame_ ? ipv_core_frame(last_->handle) : nullptr);
    compareReturned("position", kPositionFields, positions_, takesPosition_ ? &last_->handle->taken : nullptr);
    last_ = nullptr;
    readsFrame_ = false;
    takesPosition_ = false;
    events_.clear();
  }

  // Compares the struct a call returned with its line, where native is null after a call that returns another one.
  void compareReturned(const std::string& name, std::span<const Field> fields, std::vector<Numbers>& recorded,
                       const void* native) {
    const size_t returned = native != nullptr ? 1 : 0;
    if (recorded.size() != returned) differs(name + " count", recorded.size(), returned);
    if (native != nullptr && !recorded.empty()) compare(name + " ", fields, recorded[0], native);
    recorded.clear();
  }

  void compare(const std::string& prefix, std::span<const Field> fields, const Numbers& recorded, const void* native) {
    for (size_t i = 0; i < fields.size(); i++) {
      const double value = wordAt(native, i, fields[i].isInt);
      if (!same(recorded[i], value, fields[i].isInt)) differs(prefix + fields[i].name, recorded[i], value);
    }
  }

  void differs(const std::string& field, double recorded, double native) {
    if (differences_++ >= kPrintedDifferences) return;
    std::printf("%s:%zu: %s is %.9g, recorded %.9g\n", path_, callLine_, field.c_str(), native, recorded);
  }

  // Stops the run on a trace that cannot be replayed, with an exit code of its own.
  [[noreturn]] void fail(const std::string& reason) const {
    const std::string line = line_ > 0 ? ":" + std::to_string(line_) : "";
    std::fprintf(stderr, "%s%s: %s\n", path_, line.c_str(), reason.c_str());
    std::exit(2);
  }

  const char* path_ = "";
  size_t line_ = 0;
  size_t files_ = 0;
  size_t calls_ = 0;
  size_t differences_ = 0;
  std::map<int32_t, ReplayedEngine> engines_;
  // The engine of the last call, whose output, events, frame and position are compared once the lines after it are read.
  ReplayedEngine* last_ = nullptr;
  bool readsFrame_ = false;
  bool takesPosition_ = false;
  size_t callLine_ = 0;
  std::vector<Numbers> events_;
  std::vector<Numbers> frames_;
  std::vector<Numbers> positions_;
};

}  // namespace

int main(int argc, char** argv) {
  if (argc < 2) {
    std::fprintf(stderr, "Usage: %s <trace>...\n", argv[0]);
    return 2;
  }
  Replay replay;
  for (int i = 1; i < argc; i++) replay.run(argv[i]);
  return replay.finish();
}
