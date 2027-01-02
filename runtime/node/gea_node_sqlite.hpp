#pragma once

#include "gea_runtime.h"
#include "gea_node.hpp"

#include <sqlite3.h>

#include <algorithm>
#include <array>
#include <atomic>
#include <charconv>
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <exception>
#include <functional>
#include <limits>
#include <list>
#include <memory>
#include <optional>
#include <span>
#include <string>
#include <string_view>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <vector>

namespace gea::node::sqlite {

using Tag = gea::Value::Tag;
using Arguments = std::vector<gea::Value>;
using Rows = gea::Ref<gea::ArrayObject<gea::Value>>;
using Record = gea::Ref<gea::Dictionary<gea::Value>>;
using Bytes = gea::TypedArray<std::uint8_t>;

inline gea::Value undefinedValue() { return gea::Value(); }
inline gea::Value nullValue() { return gea::Value::box(Tag::Null, nullptr); }
inline gea::Value numberValue(double value) { return gea::Value::box(Tag::Number, value); }
inline gea::Value booleanValue(bool value) { return gea::Value::box(Tag::Boolean, value); }
inline gea::Value stringValue(std::string value) { return gea::Value::box(Tag::String, std::move(value)); }
inline gea::Value recordValue(const Record& record) { return gea::Value::box(Tag::Object, record); }
inline gea::Value rowsValue(const Rows& rows) { return gea::Value::box(Tag::Object, rows); }

inline const gea::Value& argument(const Arguments& arguments, std::size_t index) {
  static const gea::Value absent;
  return index < arguments.size() ? arguments[index] : absent;
}

inline bool isObject(const gea::Value& value) { return value.tag() == Tag::Object || value.tag() == Tag::Function; }
inline bool isNullish(const gea::Value& value) { return value.tag() == Tag::Undefined || value.tag() == Tag::Null; }

inline std::optional<std::int32_t> asInt32(const gea::Value& value) {
  if (value.tag() != Tag::Number) return std::nullopt;
  const double number = value.as<double>();
  if (!(number >= std::numeric_limits<std::int32_t>::min() && number <= std::numeric_limits<std::int32_t>::max())) return std::nullopt;
  const auto integer = static_cast<std::int32_t>(number);
  if (static_cast<double>(integer) != number || (integer == 0 && std::signbit(number))) return std::nullopt;
  return integer;
}

inline gea::Value property(const gea::Value& object, const char* name) { return object.getProperty(gea::PropertyKey::string(name)); }

[[noreturn]] inline void raise(const char* kind, const char* code, const std::string& message) {
  gea::Value error = gea::Value::box(Tag::Object, gea::host::createRuntimeError(kind, gea::Optional<std::string>(message)));
  if (code != nullptr) error.setProperty(gea::PropertyKey::string("code"), stringValue(code));
  throw error;
}
[[noreturn]] inline void raiseState(const std::string& message) { raise("Error", "ERR_INVALID_STATE", message); }
[[noreturn]] inline void raiseType(const std::string& message) { raise("TypeError", "ERR_INVALID_ARG_TYPE", message); }
[[noreturn]] inline void raiseArgument(const std::string& message) { raise("TypeError", "ERR_INVALID_ARG_VALUE", message); }
[[noreturn]] inline void raiseRange(const std::string& message) { raise("RangeError", "ERR_OUT_OF_RANGE", message); }
[[noreturn]] inline void raiseMemory() { raise("Error", "ERR_MEMORY_ALLOCATION_FAILED", "Failed to allocate memory"); }

[[noreturn]] inline void raiseEngine(const std::string& message, std::optional<int> errcode = std::nullopt, const char* errstr = nullptr) {
  gea::Value error = gea::Value::box(Tag::Object, gea::host::createRuntimeError("Error", gea::Optional<std::string>(message)));
  error.setProperty(gea::PropertyKey::string("code"), stringValue("ERR_SQLITE_ERROR"));
  if (errcode) error.setProperty(gea::PropertyKey::string("errcode"), numberValue(*errcode));
  if (errstr != nullptr) error.setProperty(gea::PropertyKey::string("errstr"), stringValue(errstr));
  throw error;
}

[[noreturn]] inline void raiseConnection(sqlite3* connection) {
  const int errcode = sqlite3_extended_errcode(connection);
  const char* message = sqlite3_errmsg(connection);
  raiseEngine(gea::runtime::textcodec::decodeUtf8Buffer(reinterpret_cast<const std::uint8_t*>(message), std::strlen(message), false, true), errcode,
              sqlite3_errstr(errcode));
}

struct Frame {
  Frame* outer;
  std::exception_ptr pending;
  int unwinding;
  gea::Value owner;

  static Frame*& current() {
    static thread_local Frame* frame = nullptr;
    return frame;
  }
  static gea::Value& nextOwner() {
    static gea::Value owner;
    return owner;
  }

  Frame() : outer(current()), unwinding(std::uncaught_exceptions()) {
    current() = this;
    if (nextOwner().tag() != Tag::Undefined) owner = std::exchange(nextOwner(), gea::Value());
  }
  Frame(const Frame&) = delete;
  Frame& operator=(const Frame&) = delete;
  ~Frame() { current() = outer; }

  bool failed() const { return pending != nullptr || std::uncaught_exceptions() > unwinding; }
  void settle() {
    if (pending) std::rethrow_exception(std::exchange(pending, nullptr));
  }
};

inline bool hasPendingError() { return Frame::current() != nullptr && Frame::current()->failed(); }

template <typename Body>
auto guarded(Body&& body) {
  Frame frame;
  if constexpr (std::is_void_v<std::invoke_result_t<Body&>>) {
    body();
    frame.settle();
  } else {
    auto result = body();
    frame.settle();
    return result;
  }
}

template <typename Body>
bool attempt(Body&& body) noexcept {
  try {
    body();
    return true;
  } catch (...) {
    if (Frame::current() != nullptr) Frame::current()->pending = std::current_exception();
    return false;
  }
}

inline std::string engineText(const std::string& text) {
  if (std::memchr(text.data(), 0xED, text.size()) == nullptr) return text;
  std::string encoded;
  encoded.reserve(text.size());
  gea::runtime::textcodec::visitUtf8(text, [&](const char* data, std::size_t count, bool) {
    encoded.append(data, count);
    return true;
  });
  return encoded;
}

inline std::string programText(const char* data, std::size_t size) {
  for (std::size_t index = 0; index < size; ++index)
    if (static_cast<unsigned char>(data[index]) >= 0x80)
      return gea::runtime::textcodec::decodeUtf8Buffer(reinterpret_cast<const std::uint8_t*>(data), size, false, true);
  return std::string(data, size);
}
inline gea::Value textOrNull(const char* text) { return text == nullptr ? nullValue() : stringValue(programText(text, std::strlen(text))); }

inline std::string textOf(const gea::Value& value) { return engineText(value.as<std::string>()); }

template <typename Element>
bool viewBytes(const gea::Value& value, std::span<const std::uint8_t>& out) {
  if (!gea::host::instanceOfTypedArray<Element>(value)) return false;
  const auto& view = value.as<gea::Ref<gea::TypedArray<Element>>>();
  out = {reinterpret_cast<const std::uint8_t*>(view->data()), view->size() * sizeof(Element)};
  return true;
}

inline std::optional<std::span<const std::uint8_t>> bytesOf(const gea::Value& value) {
  if (value.tag() != Tag::Object) return std::nullopt;
  std::span<const std::uint8_t> bytes;
  if (viewBytes<std::uint8_t>(value, bytes) || viewBytes<std::int8_t>(value, bytes) || viewBytes<gea::ClampedUint8>(value, bytes) ||
      viewBytes<std::int16_t>(value, bytes) || viewBytes<std::uint16_t>(value, bytes) || viewBytes<std::int32_t>(value, bytes) ||
      viewBytes<std::uint32_t>(value, bytes) || viewBytes<float>(value, bytes) || viewBytes<double>(value, bytes))
    return bytes;
  if (gea::host::instanceOfDataView(value)) {
    const auto& view = value.as<gea::Ref<gea::DataView>>();
    return std::span<const std::uint8_t>(view->buffer()->data() + static_cast<std::size_t>(view->byteOffset()), static_cast<std::size_t>(view->byteLength()));
  }
  if (gea::host::instanceOfArrayBuffer(value)) {
    const auto& buffer = value.as<gea::Ref<gea::ArrayBuffer>>();
    return std::span<const std::uint8_t>(buffer->data(), buffer->size());
  }
  if (value.payloadType() == gea::detail::payloadTypeTagFor<gea::Ref<gea::SharedArrayBuffer>>()) {
    const auto& buffer = value.as<gea::Ref<gea::SharedArrayBuffer>>()->bytes();
    return std::span<const std::uint8_t>(buffer->data(), buffer->size());
  }
  return std::nullopt;
}

inline bool isUint8Array(const gea::Value& value) { return gea::host::instanceOfTypedArray<std::uint8_t>(value); }

inline gea::Value bytesValue(const void* data, std::size_t size) {
  auto bytes = gea::makeRef<Bytes>(size);
  if (size != 0 && data != nullptr) std::memcpy(bytes->data(), data, size);
  return gea::Value::box(Tag::Object, bytes);
}

inline std::optional<std::int64_t> asInt64(const gea::BigInt& value) {
  const std::string digits = value.toString();
  std::int64_t integer = 0;
  const auto [end, error] = std::from_chars(digits.data(), digits.data() + digits.size(), integer);
  if (error != std::errc() || end != digits.data() + digits.size()) return std::nullopt;
  return integer;
}

inline constexpr sqlite3_int64 maxSafeInteger = 9007199254740991;

inline gea::Value integerValue(sqlite3_int64 value, bool asBigInt) {
  const bool safe = value >= -maxSafeInteger && value <= maxSafeInteger;
  if (asBigInt) return gea::Value::box(Tag::BigInt, safe ? gea::BigInt(static_cast<double>(value)) : gea::BigInt::parse(std::to_string(value)));
  if (!safe) raiseRange("Value is too large to be represented as a JavaScript number: " + std::to_string(value));
  return numberValue(static_cast<double>(value));
}

struct EngineValue {
  sqlite3_value* value;
  int type() const { return sqlite3_value_type(value); }
  sqlite3_int64 integer() const { return sqlite3_value_int64(value); }
  double real() const { return sqlite3_value_double(value); }
  const char* text() const { return reinterpret_cast<const char*>(sqlite3_value_text(value)); }
  const void* blob() const { return sqlite3_value_blob(value); }
  int size() const { return sqlite3_value_bytes(value); }
};

inline gea::Value programValue(const EngineValue& source, bool asBigInt) {
  switch (source.type()) {
    case SQLITE_INTEGER: return integerValue(source.integer(), asBigInt);
    case SQLITE_FLOAT: return numberValue(source.real());
    case SQLITE_TEXT: {
      const char* text = source.text();
      if (text == nullptr) raiseMemory();
      return stringValue(programText(text, static_cast<std::size_t>(source.size())));
    }
    case SQLITE_BLOB: {
      const void* blob = source.blob();
      return bytesValue(blob, static_cast<std::size_t>(source.size()));
    }
    default: return nullValue();
  }
}

inline void setResult(sqlite3_context* context, const gea::Value& value) {
  switch (value.tag()) {
    case Tag::Undefined:
    case Tag::Null: sqlite3_result_null(context); return;
    case Tag::Number: sqlite3_result_double(context, value.as<double>()); return;
    case Tag::String: {
      const std::string text = textOf(value);
      sqlite3_result_text64(context, text.data(), text.size(), SQLITE_TRANSIENT, SQLITE_UTF8);
      return;
    }
    case Tag::BigInt: {
      const auto integer = asInt64(value.as<gea::BigInt>());
      if (integer) sqlite3_result_int64(context, *integer);
      else sqlite3_result_error(context, "BigInt value is too large for SQLite", -1);
      return;
    }
    default: break;
  }
  if (const auto bytes = bytesOf(value)) {
    if (bytes->empty()) sqlite3_result_zeroblob(context, 0);
    else sqlite3_result_blob64(context, bytes->data(), bytes->size(), SQLITE_TRANSIENT);
    return;
  }
  sqlite3_result_error(context,
                       gea::host::instanceOfPromise(value) ? "Asynchronous user-defined functions are not supported"
                                                              : "Returned JavaScript value cannot be converted to a SQLite value",
                       -1);
}

inline void readBoolean(const gea::Value& options, const char* name, bool& out) {
  const gea::Value value = property(options, name);
  if (value.tag() == Tag::Undefined) return;
  if (value.tag() != Tag::Boolean) raiseType("The \"options." + std::string(name) + "\" argument must be a boolean.");
  out = value.as<bool>();
}
inline void readText(const gea::Value& options, const char* name, std::string& out) {
  const gea::Value value = property(options, name);
  if (value.tag() == Tag::Undefined) return;
  if (value.tag() != Tag::String) raiseType("The \"options." + std::string(name) + "\" argument must be a string.");
  out = textOf(value);
}
inline const gea::Value& requireOptions(const gea::Value& options) {
  if (!isObject(options)) raiseType("The \"options\" argument must be an object.");
  return options;
}

inline bool looksLikeUrl(std::string_view text) {
  if (text.empty() || !std::isalpha(static_cast<unsigned char>(text.front()))) return false;
  for (const char character : text) {
    if (character == ':') return true;
    if (!std::isalnum(static_cast<unsigned char>(character)) && character != '+' && character != '-' && character != '.') return false;
  }
  return false;
}

inline std::string databasePath(const gea::Value& path, const gea::Value& href, const char* name) {
  if (path.tag() == Tag::String) {
    std::string text = textOf(path);
    if (text.find('\0') == std::string::npos) return text;
  } else if (isUint8Array(path)) {
    const auto bytes = *bytesOf(path);
    if (std::find(bytes.begin(), bytes.end(), 0) == bytes.end()) return std::string(bytes.begin(), bytes.end());
  } else if (isObject(path)) {
    if (href.tag() == Tag::String) {
      std::string location = textOf(href);
      if (location.find('\0') == std::string::npos) {
        if (!looksLikeUrl(location)) raise("TypeError", "ERR_INVALID_URL", "Invalid URL");
        if (!location.starts_with("file:")) raise("TypeError", "ERR_INVALID_URL_SCHEME", "The URL must be of scheme file:");
        return location;
      }
    }
  }
  raiseType("The \"" + std::string(name) + "\" argument must be a string, Uint8Array, or URL without null bytes.");
}

inline constexpr std::array<const char*, 11> limitNames = {"length",      "sqlLength", "column",            "exprDepth",
                                                           "compoundSelect", "vdbeOp", "functionArg",       "attach",
                                                           "likePatternLength", "variableNumber", "triggerDepth"};
static_assert(SQLITE_LIMIT_LENGTH == 0 && SQLITE_LIMIT_TRIGGER_DEPTH == 10);

struct Configuration {
  std::string location;
  bool readOnly = false;
  bool foreignKeys = true;
  bool doubleQuotedStrings = false;
  int timeout = 0;
  bool readBigInts = false;
  bool returnArrays = false;
  bool bareNames = true;
  bool unknownNames = false;
  bool defensive = true;
  std::array<std::optional<int>, limitNames.size()> limits{};
};

struct Statement;
struct Session;
struct Database;

struct ProgramCallbacks {
  Database& database;
  explicit ProgramCallbacks(Database& owner);
  ProgramCallbacks(const ProgramCallbacks&) = delete;
  ProgramCallbacks& operator=(const ProgramCallbacks&) = delete;
  virtual ~ProgramCallbacks();
  virtual void trace(gea::detail::RefVisitor& visitor) const = 0;
  static void destroy(void* self) { delete static_cast<ProgramCallbacks*>(self); }
};

struct Database {
  Configuration configuration;
  bool mayLoadExtensions = false;
  bool loadsExtensions = false;
  bool destroying = false;
  bool traced = false;
  sqlite3* connection = nullptr;
  int callbackDepth = 0;
  int authorizerDepth = 0;
  int silencedTraces = 0;
  std::vector<sqlite3_stmt*> stepping;
  std::unordered_set<Statement*> statements;
  std::unordered_set<Session*> sessions;
  std::vector<sqlite3_stmt*> orphanedStatements;
  std::vector<sqlite3_session*> orphanedSessions;
  std::unordered_set<ProgramCallbacks*> callbacks;
  gea::Value authorizer;

  Database();
  Database(const Database&) = delete;
  Database& operator=(const Database&) = delete;
  ~Database();

  friend void geaTraceRefs(const Database& database, gea::detail::RefVisitor& visitor) {
    gea::detail::traceRefs(database.authorizer, visitor);
    for (const ProgramCallbacks* registered : database.callbacks) registered->trace(visitor);
  }

  bool isStepping(sqlite3_stmt* statement) const { return std::find(stepping.begin(), stepping.end(), statement) != stepping.end(); }

  [[noreturn]] void fail() {
    Frame::current()->settle();
    raiseConnection(connection);
  }
  void check(int status, int expected = SQLITE_OK) {
    if (status != expected) fail();
  }

  void requireOpen() {
    if (connection == nullptr) raiseState("database is not open");
    if (callbackDepth == 0) releaseOrphans();
  }
  void requireOutsideAuthorizer() const {
    if (authorizerDepth > 0) raiseState("database cannot be accessed from an authorizer callback");
  }
  void requireUsable() {
    requireOpen();
    requireOutsideAuthorizer();
  }

  void releaseOrphans() {
    for (sqlite3_stmt* statement : std::exchange(orphanedStatements, {})) sqlite3_finalize(statement);
    for (sqlite3_session* session : std::exchange(orphanedSessions, {})) sqlite3session_delete(session);
  }
  void open();
  void finalizeStatements();
  void deleteSessions();
  void disconnect();
  void traceQueries();
};

using DatabaseRef = gea::Ref<Database>;

inline ProgramCallbacks::ProgramCallbacks(Database& owner) : database(owner) { database.callbacks.insert(this); }
inline ProgramCallbacks::~ProgramCallbacks() { database.callbacks.erase(this); }

template <typename Native>
const gea::Ref<Native>& native(const gea::Value& handle) { return handle.as<gea::Ref<Native>>(); }

struct Counted {
  int& depth;
  explicit Counted(int& counter) : depth(counter) { ++depth; }
  Counted(const Counted&) = delete;
  Counted& operator=(const Counted&) = delete;
  ~Counted() { --depth; }
};

struct ConnectionLock {
  sqlite3_mutex* mutex;
  explicit ConnectionLock(sqlite3* connection) : mutex(sqlite3_db_mutex(connection)) { sqlite3_mutex_enter(mutex); }
  ConnectionLock(const ConnectionLock&) = delete;
  ConnectionLock& operator=(const ConnectionLock&) = delete;
  ~ConnectionLock() { sqlite3_mutex_leave(mutex); }
};

struct Stepping {
  Database& database;
  Stepping(Database& owner, sqlite3_stmt* statement) : database(owner) { database.stepping.push_back(statement); }
  Stepping(const Stepping&) = delete;
  Stepping& operator=(const Stepping&) = delete;
  ~Stepping() { database.stepping.pop_back(); }
};

struct Statement {
  DatabaseRef database;
  sqlite3_stmt* handle;
  bool returnArrays;
  bool readBigInts;
  bool bareNames;
  bool unknownNames;
  std::uint64_t generation = 0;
  bool atStart = true;
  std::vector<std::string> columnNames;
  int namedAtReprepare = -1;
  std::optional<std::unordered_map<std::string, std::string>> bareParameters;

  Statement(DatabaseRef owner, sqlite3_stmt* prepared) : database(std::move(owner)), handle(prepared) {
    const Configuration& defaults = database->configuration;
    returnArrays = defaults.returnArrays;
    readBigInts = defaults.readBigInts;
    bareNames = defaults.bareNames;
    unknownNames = defaults.unknownNames;
    database->statements.insert(this);
  }
  Statement(const Statement&) = delete;
  Statement& operator=(const Statement&) = delete;
  ~Statement() {
    database->statements.erase(this);
    if (handle == nullptr) return;
    if (database->authorizerDepth > 0 && sqlite3_stmt_busy(handle)) {
      database->orphanedStatements.push_back(std::exchange(handle, nullptr));
      return;
    }
    const bool outer = std::exchange(database->destroying, true);
    finalize();
    database->destroying = outer;
  }

  friend void geaTraceRefs(const Statement& statement, gea::detail::RefVisitor& visitor) { gea::detail::traceRefs(statement.database, visitor); }

  void finalize() {
    Counted silenced(database->silencedTraces);
    sqlite3_finalize(std::exchange(handle, nullptr));
    forgetColumnNames();
  }
  void forgetColumnNames() {
    columnNames.clear();
    namedAtReprepare = -1;
  }

  void requireLive() const {
    if (handle == nullptr) raiseState("statement has been finalized");
  }
  void requireIdle() const {
    if (database->isStepping(handle)) raiseState("statement is already being executed");
  }
  void requireRunnable() const {
    requireLive();
    database->requireOutsideAuthorizer();
    requireIdle();
  }
  void requireClosable() const {
    requireIdle();
    if (database->authorizerDepth > 0 && sqlite3_stmt_busy(handle)) raiseState("database cannot be accessed from an authorizer callback");
  }

  int step() {
    atStart = false;
    return sqlite3_step(handle);
  }
  int reset() {
    atStart = true;
    return sqlite3_reset(handle);
  }
  void rewind() {
    ++generation;
    if (!atStart) database->check(reset());
  }

  void bindOne(const gea::Value& value, int index) {
    int status = SQLITE_OK;
    switch (value.tag()) {
      case Tag::Number: status = sqlite3_bind_double(handle, index, value.as<double>()); break;
      case Tag::String: {
        const std::string& text = value.as<std::string>();
        if (std::memchr(text.data(), 0xED, text.size()) == nullptr) {
          status = sqlite3_bind_text64(handle, index, text.data(), text.size(), SQLITE_TRANSIENT, SQLITE_UTF8);
        } else {
          const std::string encoded = engineText(text);
          status = sqlite3_bind_text64(handle, index, encoded.data(), encoded.size(), SQLITE_TRANSIENT, SQLITE_UTF8);
        }
        break;
      }
      case Tag::Undefined:
      case Tag::Null: status = sqlite3_bind_null(handle, index); break;
      case Tag::Boolean: status = sqlite3_bind_int(handle, index, value.as<bool>() ? 1 : 0); break;
      case Tag::BigInt: {
        const auto integer = asInt64(value.as<gea::BigInt>());
        if (!integer) raiseArgument("BigInt value is too large to bind.");
        status = sqlite3_bind_int64(handle, index, *integer);
        break;
      }
      default: {
        const auto bytes = bytesOf(value);
        if (!bytes) raiseType("Provided value cannot be bound to SQLite parameter " + std::to_string(index) + ".");
        status = bytes->empty() ? sqlite3_bind_zeroblob(handle, index, 0)
                                : sqlite3_bind_blob64(handle, index, bytes->data(), bytes->size(), SQLITE_TRANSIENT);
      }
    }
    database->check(status);
  }

  void collectBareParameters(int count) {
    if (!bareNames || bareParameters) return;
    bareParameters.emplace();
    for (int index = 1; index <= count; ++index) {
      const char* name = sqlite3_bind_parameter_name(handle, index);
      if (name == nullptr) continue;
      const std::string bare = name + 1;
      const auto [known, added] = bareParameters->emplace(bare, name);
      if (!added && known->second != name)
        raiseState("Cannot create bare named parameter '" + bare + "' because of conflicting names '" + known->second + "' and '" + name + "'.");
    }
  }

  int namedParameter(const std::string& key) const {
    const int exact = sqlite3_bind_parameter_index(handle, key.c_str());
    if (exact != 0 || !bareNames) return exact;
    const auto known = bareParameters->find(key.c_str());
    return known == bareParameters->end() ? 0 : sqlite3_bind_parameter_index(handle, known->second.c_str());
  }

  void bind(const Arguments& parameters) {
    const int count = sqlite3_bind_parameter_count(handle);
    std::vector<bool> bound(static_cast<std::size_t>(count) + 1, false);
    std::size_t positional = 0;
    const gea::Value& first = argument(parameters, 0);
    if (isObject(first) && !bytesOf(first)) {
      const std::vector<std::string> keys = first.ownEnumerableStringKeys();
      collectBareParameters(count);
      for (const std::string& key : keys) {
        const std::string name = engineText(key);
        const int index = namedParameter(name);
        if (index == 0) {
          if (unknownNames) continue;
          raiseState("Unknown named parameter '" + name + "'");
        }
        bindOne(first.getProperty(gea::PropertyKey::string(key)), index);
        bound[static_cast<std::size_t>(index)] = true;
      }
      positional = 1;
    }
    int index = 1;
    for (; positional < parameters.size(); ++positional, ++index) {
      for (const char* name = sqlite3_bind_parameter_name(handle, index); name != nullptr && name[0] != '?';
           name = sqlite3_bind_parameter_name(handle, index))
        ++index;
      bindOne(parameters[positional], index);
      bound[static_cast<std::size_t>(index)] = true;
    }
    for (int unset = 1; unset <= count; ++unset)
      if (!bound[static_cast<std::size_t>(unset)]) database->check(sqlite3_bind_null(handle, unset));
  }

  std::string columnName(int column) const {
    const char* name = sqlite3_column_name(handle, column);
    if (name == nullptr) raiseState("Cannot get name of column " + std::to_string(column));
    return programText(name, std::strlen(name));
  }
  void refreshColumnNames(int count) {
    const int reprepared = sqlite3_stmt_status(handle, SQLITE_STMTSTATUS_REPREPARE, 0);
    if (reprepared == namedAtReprepare) return;
    forgetColumnNames();
    columnNames.reserve(static_cast<std::size_t>(count));
    for (int column = 0; column < count; ++column) columnNames.push_back(columnName(column));
    namedAtReprepare = reprepared;
  }

  gea::Value row(int count) {
    const ConnectionLock protectsColumnValues(database->connection);
    if (returnArrays) {
      auto values = gea::makeRef<gea::ArrayObject<gea::Value>>();
      for (int column = 0; column < count; ++column) gea::runtime::array::push(values, programValue(EngineValue{sqlite3_column_value(handle, column)}, readBigInts));
      return rowsValue(values);
    }
    refreshColumnNames(count);
    auto record = gea::makeRef<gea::Dictionary<gea::Value>>();
    record->noteNullPrototype();
    for (int column = 0; column < count; ++column)
      (*record)[columnNames[static_cast<std::size_t>(column)]] = programValue(EngineValue{sqlite3_column_value(handle, column)}, readBigInts);
    return recordValue(record);
  }

  struct Rewinding {
    Statement& statement;
    bool armed = true;
    ~Rewinding() {
      if (armed) statement.reset();
    }
    void finish() {
      armed = false;
      statement.database->check(statement.reset());
    }
  };

  Rows all() {
    Stepping stepping(*database, handle);
    Rewinding rewinding{*this};
    auto rows = gea::makeRef<gea::ArrayObject<gea::Value>>();
    int count = 0;
    int status;
    while ((status = step()) == SQLITE_ROW) {
      if (count == 0) count = sqlite3_column_count(handle);
      gea::runtime::array::push(rows, row(count));
    }
    database->check(status, SQLITE_DONE);
    rewinding.finish();
    return rows;
  }

  gea::Value get() {
    Stepping stepping(*database, handle);
    Rewinding rewinding{*this};
    const int status = step();
    if (status != SQLITE_DONE && status != SQLITE_ROW) database->fail();
    const int count = status == SQLITE_ROW ? sqlite3_column_count(handle) : 0;
    gea::Value result = count == 0 ? undefinedValue() : row(count);
    rewinding.finish();
    return result;
  }

  gea::Value run() {
    Stepping stepping(*database, handle);
    Rewinding rewinding{*this};
    const int status = step();
    if (status != SQLITE_DONE && status != SQLITE_ROW) database->fail();
    rewinding.finish();
    const gea::Value lastInsertRowid = integerValue(sqlite3_last_insert_rowid(database->connection), readBigInts);
    const gea::Value changes = integerValue(sqlite3_changes64(database->connection), readBigInts);
    auto summary = gea::makeRef<gea::Dictionary<gea::Value>>();
    (*summary)["changes"] = changes;
    (*summary)["lastInsertRowid"] = lastInsertRowid;
    return recordValue(summary);
  }
};

using StatementRef = gea::Ref<Statement>;

struct Cursor {
  StatementRef statement;
  gea::Value owner;
  std::uint64_t generation;
  bool done = false;
  Cursor(StatementRef iterated, gea::Value database) : statement(std::move(iterated)), owner(std::move(database)), generation(statement->generation) {}
  friend void geaTraceRefs(const Cursor& cursor, gea::detail::RefVisitor& visitor) {
    gea::detail::traceRefs(cursor.statement, visitor);
    gea::detail::traceRefs(cursor.owner, visitor);
  }
  gea::Ref<void> viewAnchor() const { return {}; }
  bool dynamicViewValue(gea::Value& out) const;
};

struct Session {
  DatabaseRef database;
  sqlite3_session* handle;
  bool generating = false;

  Session(DatabaseRef owner, sqlite3_session* created) : database(std::move(owner)), handle(created) { database->sessions.insert(this); }
  Session(const Session&) = delete;
  Session& operator=(const Session&) = delete;
  ~Session() {
    if (handle != nullptr && database->callbackDepth > 0) {
      database->sessions.erase(this);
      database->orphanedSessions.push_back(std::exchange(handle, nullptr));
    }
    remove();
  }
  friend void geaTraceRefs(const Session& session, gea::detail::RefVisitor& visitor) { gea::detail::traceRefs(session.database, visitor); }

  void remove() {
    if (handle == nullptr) return;
    sqlite3session_delete(std::exchange(handle, nullptr));
    database->sessions.erase(this);
  }
};

inline std::unordered_set<Database*>& liveDatabases() {
  static auto* databases = new std::unordered_set<Database*>();
  return *databases;
}

inline void closeLiveDatabases() {
  while (!liveDatabases().empty()) {
    const DatabaseRef database = DatabaseRef::adopt(*liveDatabases().begin(), true);
    liveDatabases().erase(database.get());
    database->destroying = true;
    database->disconnect();
  }
}

using Publisher = std::function<void(std::string, gea::Value, double)>;
inline Publisher& tracePublisher() {
  static auto* publisher = new Publisher();
  return *publisher;
}
inline int traceQuery(unsigned type, void* data, void* statement, void* elapsed) {
  auto& database = *static_cast<Database*>(data);
  if (type != SQLITE_TRACE_PROFILE || database.silencedTraces > 0 || hasPendingError()) return 0;
  const Frame* frame = Frame::current();
  if (frame == nullptr || frame->owner.tag() == Tag::Undefined) return 0;
  Counted callback(database.callbackDepth);
  char* expanded = sqlite3_expanded_sql(static_cast<sqlite3_stmt*>(statement));
  const char* source = expanded != nullptr ? expanded : sqlite3_sql(static_cast<sqlite3_stmt*>(statement));
  if (source == nullptr) return 0;
  attempt([&] { tracePublisher()(programText(source, std::strlen(source)), frame->owner, static_cast<double>(*static_cast<sqlite3_int64*>(elapsed))); });
  sqlite3_free(expanded);
  return 0;
}

inline int authorize(void* data, int action, const char* first, const char* second, const char* third, const char* fourth) {
  auto& database = *static_cast<Database*>(data);
  Counted callback(database.callbackDepth);
  Counted authorizer(database.authorizerDepth);
  int verdict = SQLITE_DENY;
  attempt([&] {
    const gea::Value decide = database.authorizer;
    const gea::Value answer =
        decide.callAsFunction({numberValue(action), textOrNull(first), textOrNull(second), textOrNull(third), textOrNull(fourth)});
    const auto code = asInt32(answer);
    if (!code) raise("TypeError", nullptr, "Authorizer callback must return an integer authorization code");
    if (*code != SQLITE_OK && *code != SQLITE_DENY && *code != SQLITE_IGNORE)
      raise("RangeError", nullptr, "Authorizer callback returned a invalid authorization code");
    verdict = *code;
  });
  return verdict;
}

inline Database::Database() {
  static const bool closesAtExit = (std::atexit(&closeLiveDatabases), true);
  (void)closesAtExit;
  liveDatabases().insert(this);
}

inline Database::~Database() {
  liveDatabases().erase(this);
  destroying = true;
  disconnect();
}

inline void Database::traceQueries() {
  traced = true;
  if (connection != nullptr) sqlite3_trace_v2(connection, SQLITE_TRACE_PROFILE, traceQuery, this);
}

inline void Database::open() {
  if (connection != nullptr) raiseState("database is already open");
  struct Abandoning {
    sqlite3*& connection;
    bool armed = true;
    ~Abandoning() {
      if (armed) sqlite3_close_v2(std::exchange(connection, nullptr));
    }
  } abandoning{connection};
  const int mode = configuration.readOnly ? SQLITE_OPEN_READONLY : SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE;
  check(sqlite3_open_v2(configuration.location.c_str(), &connection, mode | SQLITE_OPEN_URI, nullptr));
  check(sqlite3_db_config(connection, SQLITE_DBCONFIG_DQS_DML, static_cast<int>(configuration.doubleQuotedStrings), nullptr));
  check(sqlite3_db_config(connection, SQLITE_DBCONFIG_DQS_DDL, static_cast<int>(configuration.doubleQuotedStrings), nullptr));
  check(sqlite3_db_config(connection, SQLITE_DBCONFIG_ENABLE_FKEY, static_cast<int>(configuration.foreignKeys), nullptr));
  check(sqlite3_db_config(connection, SQLITE_DBCONFIG_DEFENSIVE, static_cast<int>(configuration.defensive), nullptr));
  sqlite3_busy_timeout(connection, configuration.timeout);
  for (std::size_t limit = 0; limit < configuration.limits.size(); ++limit)
    if (configuration.limits[limit]) sqlite3_limit(connection, static_cast<int>(limit), *configuration.limits[limit]);
  if (loadsExtensions) check(sqlite3_db_config(connection, SQLITE_DBCONFIG_ENABLE_LOAD_EXTENSION, 1, nullptr));
  if (traced) traceQueries();
  if (authorizer.tag() == Tag::Function) check(sqlite3_set_authorizer(connection, authorize, this));
  abandoning.armed = false;
}

inline void Database::finalizeStatements() {
  releaseOrphans();
  while (!statements.empty()) {
    Statement* statement = *statements.begin();
    statements.erase(statements.begin());
    statement->finalize();
  }
}

inline void Database::deleteSessions() {
  while (!sessions.empty()) (*sessions.begin())->remove();
}

inline void Database::disconnect() {
  if (connection == nullptr) return;
  finalizeStatements();
  deleteSessions();
  sqlite3_close_v2(std::exchange(connection, nullptr));
}

inline gea::Value intercept(const gea::Value& target, const gea::Value& handler) { return gea::Value::proxy(target, handler); }

inline void describe(const gea::Value& value, const gea::Value& getters, const gea::Value& brand) {
  gea::Value described = value;
  for (const std::string& name : getters.ownEnumerableStringKeys()) {
    const gea::PropertyKey key = gea::PropertyKey::string(name);
    const gea::Value read = getters.getProperty(key);
    gea::PropertyDescriptor descriptor;
    descriptor.get = [read](const gea::Value& receiver) { return read.callAsFunction({receiver}); };
    descriptor.getterValue = read;
    descriptor.getIdentity = read.identity();
    descriptor.hasGet = true;
    descriptor.enumerable = descriptor.hasEnumerable = true;
    descriptor.hasConfigurable = true;
    descriptor.configurable = false;
    described.defineProperty(key, descriptor);
  }
  if (brand.tag() == Tag::Undefined) return;
  gea::PropertyDescriptor descriptor = gea::PropertyDescriptor::assignment(brand);
  descriptor.writable = descriptor.configurable = false;
  described.defineProperty(gea::PropertyKey::symbol(gea::symbolFor("sqlite-type")), descriptor);
}

inline gea::Value createDatabase(const Arguments& arguments, const gea::Value& href) {
  return guarded([&] {
    auto database = gea::makeRef<Database>();
    Configuration& configuration = database->configuration;
    configuration.location = databasePath(argument(arguments, 0), href, "path");
    bool opens = true;
    if (arguments.size() > 1) {
      const gea::Value& options = requireOptions(arguments[1]);
      readBoolean(options, "open", opens);
      readBoolean(options, "readOnly", configuration.readOnly);
      readBoolean(options, "enableForeignKeyConstraints", configuration.foreignKeys);
      readBoolean(options, "enableDoubleQuotedStringLiterals", configuration.doubleQuotedStrings);
      readBoolean(options, "allowExtension", database->mayLoadExtensions);
      const gea::Value timeout = property(options, "timeout");
      if (timeout.tag() != Tag::Undefined) {
        const auto milliseconds = asInt32(timeout);
        if (!milliseconds) raiseType("The \"options.timeout\" argument must be an integer.");
        configuration.timeout = *milliseconds;
      }
      readBoolean(options, "readBigInts", configuration.readBigInts);
      readBoolean(options, "returnArrays", configuration.returnArrays);
      readBoolean(options, "allowBareNamedParameters", configuration.bareNames);
      readBoolean(options, "allowUnknownNamedParameters", configuration.unknownNames);
      readBoolean(options, "defensive", configuration.defensive);
      const gea::Value limits = property(options, "limits");
      if (limits.tag() != Tag::Undefined) {
        if (!isObject(limits)) raiseType("The \"options.limits\" argument must be an object.");
        for (std::size_t limit = 0; limit < limitNames.size(); ++limit) {
          const gea::Value value = property(limits, limitNames[limit]);
          if (value.tag() == Tag::Undefined) continue;
          const auto maximum = asInt32(value);
          const std::string name = "The \"options.limits." + std::string(limitNames[limit]) + "\" argument must be ";
          if (!maximum) raiseType(name + "an integer.");
          if (*maximum < 0) raiseRange(name + "non-negative.");
          configuration.limits[limit] = *maximum;
        }
      }
    }
    database->loadsExtensions = database->mayLoadExtensions;
    if (opens) database->open();
    return gea::Value::box(Tag::Object, database);
  });
}

inline void openDatabase(const gea::Value& handle) {
  guarded([&] { native<Database>(handle)->open(); });
}

inline void closeDatabase(const gea::Value& handle) {
  guarded([&] {
    const DatabaseRef database = native<Database>(handle);
    database->requireOpen();
    if (database->callbackDepth > 0) raiseState("database cannot be closed while in a callback");
    database->disconnect();
  });
}

inline void disposeDatabase(const gea::Value& handle) {
  try {
    closeDatabase(handle);
  } catch (...) {
  }
}

inline bool isOpen(const gea::Value& handle) { return native<Database>(handle)->connection != nullptr; }

inline bool isTransaction(const gea::Value& handle) {
  return guarded([&] {
    native<Database>(handle)->requireOpen();
    return sqlite3_get_autocommit(native<Database>(handle)->connection) == 0;
  });
}

inline gea::Value prepare(const gea::Value& handle, const Arguments& arguments) {
  return guarded([&] {
    const DatabaseRef database = native<Database>(handle);
    database->requireUsable();
    const gea::Value& sql = argument(arguments, 0);
    if (sql.tag() != Tag::String) raiseType("The \"sql\" argument must be a string.");
    std::array<std::optional<bool>, 5> chosen;
    if (argument(arguments, 1).tag() != Tag::Undefined) {
      const gea::Value& options = requireOptions(arguments[1]);
      constexpr std::array names = {"returnArrays", "readBigInts", "allowBareNamedParameters", "allowUnknownNamedParameters", "persistent"};
      for (std::size_t option = 0; option < names.size(); ++option) {
        const gea::Value value = property(options, names[option]);
        if (value.tag() == Tag::Undefined) continue;
        if (value.tag() != Tag::Boolean) raiseType("The \"options." + std::string(names[option]) + "\" argument must be a boolean.");
        chosen[option] = value.as<bool>();
      }
    }
    database->requireOpen();
    sqlite3_stmt* prepared = nullptr;
    database->check(sqlite3_prepare_v3(database->connection, textOf(sql).c_str(), -1, chosen[4].value_or(false) ? SQLITE_PREPARE_PERSISTENT : 0,
                                       &prepared, nullptr));
    if (prepared == nullptr) raiseArgument("The SQL query contains no statements.");
    auto statement = gea::makeRef<Statement>(database, prepared);
    statement->returnArrays = chosen[0].value_or(statement->returnArrays);
    statement->readBigInts = chosen[1].value_or(statement->readBigInts);
    statement->bareNames = chosen[2].value_or(statement->bareNames);
    statement->unknownNames = chosen[3].value_or(statement->unknownNames);
    return gea::Value::box(Tag::Object, statement);
  });
}

inline void execute(const gea::Value& handle, const Arguments& arguments) {
  guarded([&] {
    const DatabaseRef database = native<Database>(handle);
    database->requireUsable();
    const gea::Value& sql = argument(arguments, 0);
    if (sql.tag() != Tag::String) raiseType("The \"sql\" argument must be a string.");
    database->check(sqlite3_exec(database->connection, textOf(sql).c_str(), nullptr, nullptr, nullptr));
  });
}

inline std::string schemaName(const gea::Value& name) {
  if (name.tag() == Tag::Undefined) return "main";
  if (name.tag() != Tag::String) raiseType("The \"dbName\" argument must be a string.");
  return textOf(name);
}

inline gea::Value location(const gea::Value& handle, const gea::Value& name) {
  return guarded([&] {
    const DatabaseRef database = native<Database>(handle);
    database->requireOpen();
    const char* filename = sqlite3_db_filename(database->connection, schemaName(name).c_str());
    return filename == nullptr || *filename == '\0' ? nullValue() : textOrNull(filename);
  });
}

inline gea::Value serialize(const gea::Value& handle, const gea::Value& name) {
  return guarded([&] {
    const DatabaseRef database = native<Database>(handle);
    database->requireUsable();
    sqlite3_int64 size = 0;
    const std::unique_ptr<unsigned char, decltype(&sqlite3_free)> image(
        sqlite3_serialize(database->connection, schemaName(name).c_str(), &size, 0), &sqlite3_free);
    if (image == nullptr && size != 0) database->fail();
    return bytesValue(image.get(), image == nullptr ? 0 : static_cast<std::size_t>(size));
  });
}

inline void deserialize(const gea::Value& handle, const Arguments& arguments) {
  guarded([&] {
    const DatabaseRef database = native<Database>(handle);
    database->requireOpen();
    if (database->callbackDepth > 0) raiseState("database cannot be deserialized while in a callback");
    const gea::Value& image = argument(arguments, 0);
    if (!isUint8Array(image)) raiseType("The \"buffer\" argument must be a Uint8Array.");
    const std::size_t size = bytesOf(image)->size();
    if (size == 0) raiseArgument("The \"buffer\" argument must not be empty.");
    std::string schema = "main";
    if (argument(arguments, 1).tag() != Tag::Undefined) readText(requireOptions(arguments[1]), "dbName", schema);
    database->requireOpen();
    const auto bytes = *bytesOf(image);
    if (bytes.size() != size) raiseState("The \"buffer\" argument was resized while reading \"options\"");
    auto* copy = static_cast<unsigned char*>(sqlite3_malloc64(size));
    if (copy == nullptr) raiseMemory();
    std::memcpy(copy, bytes.data(), size);
    database->finalizeStatements();
    database->check(sqlite3_deserialize(database->connection, schema.c_str(), copy, static_cast<sqlite3_int64>(size),
                                        static_cast<sqlite3_int64>(size), SQLITE_DESERIALIZE_FREEONCLOSE | SQLITE_DESERIALIZE_RESIZEABLE));
  });
}

inline void enableDefensive(const gea::Value& handle, const gea::Value& active) {
  guarded([&] {
    const DatabaseRef database = native<Database>(handle);
    database->requireUsable();
    if (active.tag() != Tag::Boolean) raiseType("The \"active\" argument must be a boolean.");
    database->check(sqlite3_db_config(database->connection, SQLITE_DBCONFIG_DEFENSIVE, static_cast<int>(active.as<bool>()), nullptr));
    database->configuration.defensive = active.as<bool>();
  });
}

inline void enableLoadExtension(const gea::Value& handle, const gea::Value& allow) {
  guarded([&] {
    const DatabaseRef database = native<Database>(handle);
    database->requireUsable();
    if (allow.tag() != Tag::Boolean) raiseType("The \"allow\" argument must be a boolean.");
    const bool enable = allow.as<bool>();
    if (!database->mayLoadExtensions && enable) raiseState("Cannot enable extension loading because it was disabled at database creation.");
    database->loadsExtensions = enable;
    database->check(sqlite3_db_config(database->connection, SQLITE_DBCONFIG_ENABLE_LOAD_EXTENSION, static_cast<int>(enable), nullptr));
  });
}

inline void loadExtension(const gea::Value& handle, const gea::Value& path, const gea::Value& entryPoint) {
  guarded([&] {
    const DatabaseRef database = native<Database>(handle);
    database->requireOpen();
    if (!database->mayLoadExtensions || !database->loadsExtensions) raiseState("extension loading is not allowed");
    database->requireOutsideAuthorizer();
    if (path.tag() != Tag::String) raiseType("The \"path\" argument must be a string.");
    const std::optional<std::string> entry = entryPoint.tag() == Tag::String ? std::optional(textOf(entryPoint)) : std::nullopt;
    char* message = nullptr;
    const int status = sqlite3_load_extension(database->connection, textOf(path).c_str(), entry ? entry->c_str() : nullptr, &message);
    const std::string reason = message == nullptr ? std::string() : std::string(message);
    sqlite3_free(message);
    if (status != SQLITE_OK) raise("Error", "ERR_LOAD_SQLITE_EXTENSION", reason);
  });
}

inline void setAuthorizer(const gea::Value& handle, const gea::Value& callback) {
  guarded([&] {
    const DatabaseRef database = native<Database>(handle);
    database->requireUsable();
    if (callback.tag() == Tag::Null) {
      database->authorizer = nullValue();
      sqlite3_set_authorizer(database->connection, nullptr, nullptr);
      return;
    }
    if (callback.tag() != Tag::Function) raiseType("The \"callback\" argument must be a function or null.");
    database->authorizer = callback;
    database->check(sqlite3_set_authorizer(database->connection, authorize, database.get()));
  });
}

inline double limit(const gea::Value& handle, double index) {
  return guarded([&] {
    native<Database>(handle)->requireOpen();
    return static_cast<double>(sqlite3_limit(native<Database>(handle)->connection, static_cast<int>(index), -1));
  });
}

inline void setLimit(const gea::Value& handle, double index, const gea::Value& value) {
  guarded([&] {
    const DatabaseRef database = native<Database>(handle);
    database->requireUsable();
    const bool unlimited = value.tag() == Tag::Number && value.as<double>() == std::numeric_limits<double>::infinity();
    const auto maximum = unlimited ? std::optional(std::numeric_limits<int>::max()) : asInt32(value);
    if (!maximum) raiseType("Limit value must be a non-negative integer or Infinity.");
    if (*maximum < 0) raiseRange("Limit value must be non-negative.");
    sqlite3_limit(database->connection, static_cast<int>(index), *maximum);
    database->configuration.limits[static_cast<std::size_t>(index)] = *maximum;
  });
}

inline int declaredLength(const gea::Value& function, const char* name) {
  const auto length = asInt32(property(function, "length"));
  if (!length) raiseType("The \"" + std::string(name) + "\" property must be an integer.");
  return *length;
}

inline Arguments callbackArguments(int count, sqlite3_value** values, bool asBigInt, std::size_t reserved = 0) {
  Arguments arguments;
  arguments.reserve(static_cast<std::size_t>(count) + reserved);
  arguments.resize(reserved);
  for (int index = 0; index < count; ++index) arguments.push_back(programValue(EngineValue{values[index]}, asBigInt));
  return arguments;
}

struct ScalarFunction final : ProgramCallbacks {
  gea::Value callback;
  bool useBigInts;

  ScalarFunction(Database& owner, gea::Value function, bool bigInts)
      : ProgramCallbacks(owner), callback(std::move(function)), useBigInts(bigInts) {}
  void trace(gea::detail::RefVisitor& visitor) const override { gea::detail::traceRefs(callback, visitor); }

  static void call(sqlite3_context* context, int count, sqlite3_value** values) {
    auto& self = *static_cast<ScalarFunction*>(static_cast<ProgramCallbacks*>(sqlite3_user_data(context)));
    Counted depth(self.database.callbackDepth);
    const gea::Value callback = self.callback;
    if (!attempt([&] { setResult(context, callback.callAsFunction(callbackArguments(count, values, self.useBigInts))); }))
      sqlite3_result_error(context, "", 0);
  }
};

inline void defineFunction(const gea::Value& handle, const Arguments& arguments) {
  guarded([&] {
    const DatabaseRef database = native<Database>(handle);
    database->requireUsable();
    const gea::Value& name = argument(arguments, 0);
    if (name.tag() != Tag::String) raiseType("The \"name\" argument must be a string.");
    const std::size_t position = arguments.size() < 3 ? 1 : 2;
    bool useBigInts = false;
    bool variadic = false;
    bool deterministic = false;
    bool directOnly = false;
    if (position > 1) {
      const gea::Value& options = requireOptions(arguments[1]);
      readBoolean(options, "useBigIntArguments", useBigInts);
      readBoolean(options, "varargs", variadic);
      readBoolean(options, "deterministic", deterministic);
      readBoolean(options, "directOnly", directOnly);
    }
    const gea::Value& callback = argument(arguments, position);
    if (callback.tag() != Tag::Function) raiseType("The \"function\" argument must be a function.");
    const int count = variadic ? -1 : declaredLength(callback, "function.length");
    database->requireOpen();
    const int flags = SQLITE_UTF8 | (deterministic ? SQLITE_DETERMINISTIC : 0) | (directOnly ? SQLITE_DIRECTONLY : 0);
    database->check(sqlite3_create_function_v2(database->connection, textOf(name).c_str(), count, flags,
                                               static_cast<ProgramCallbacks*>(new ScalarFunction(*database, callback, useBigInts)), ScalarFunction::call, nullptr, nullptr,
                                               ProgramCallbacks::destroy));
  });
}

struct AggregateFunction final : ProgramCallbacks {
  gea::Value start;
  gea::Value step;
  gea::Value inverse;
  gea::Value result;
  bool useBigInts = false;

  using ProgramCallbacks::ProgramCallbacks;
  void trace(gea::detail::RefVisitor& visitor) const override {
    for (const gea::Value* callback : {&start, &step, &inverse, &result}) gea::detail::traceRefs(*callback, visitor);
  }

  struct Group {
    gea::Value* accumulator;
    bool windowed;
  };

  static AggregateFunction& of(sqlite3_context* context) { return *static_cast<AggregateFunction*>(static_cast<ProgramCallbacks*>(sqlite3_user_data(context))); }

  Group* group(sqlite3_context* context) const {
    auto* group = static_cast<Group*>(sqlite3_aggregate_context(context, sizeof(Group)));
    if (group == nullptr) {
      sqlite3_result_error_nomem(context);
      return nullptr;
    }
    if (group->accumulator != nullptr) return group;
    const bool started = attempt([&] { group->accumulator = new gea::Value(start.tag() == Tag::Function ? start.callAsFunction({}) : start); });
    if (started) return group;
    sqlite3_result_error(context, "", 0);
    return nullptr;
  }
  static void release(Group& group) { delete std::exchange(group.accumulator, nullptr); }

  static void advance(sqlite3_context* context, int count, sqlite3_value** values, const gea::Value AggregateFunction::* callback) {
    AggregateFunction& self = of(context);
    Counted depth(self.database.callbackDepth);
    Group* group = self.group(context);
    if (group == nullptr) return;
    const gea::Value apply = self.*callback;
    const bool applied = attempt([&] {
      Arguments arguments = callbackArguments(count, values, self.useBigInts, 1);
      arguments[0] = *group->accumulator;
      *group->accumulator = apply.callAsFunction(arguments);
    });
    if (!applied) sqlite3_result_error(context, "", 0);
  }
  static void xStep(sqlite3_context* context, int count, sqlite3_value** values) { advance(context, count, values, &AggregateFunction::step); }
  static void xInverse(sqlite3_context* context, int count, sqlite3_value** values) {
    advance(context, count, values, &AggregateFunction::inverse);
  }

  void report(sqlite3_context* context, const Group& group) const {
    const bool reported = attempt(
        [&] { setResult(context, result.tag() == Tag::Function ? result.callAsFunction({*group.accumulator}) : *group.accumulator); });
    if (!reported) sqlite3_result_error(context, "", 0);
  }
  static void xValue(sqlite3_context* context) {
    AggregateFunction& self = of(context);
    Counted depth(self.database.callbackDepth);
    Group* group = self.group(context);
    if (group == nullptr) return;
    group->windowed = true;
    self.report(context, *group);
  }
  static void xFinal(sqlite3_context* context) {
    AggregateFunction& self = of(context);
    Counted depth(self.database.callbackDepth);
    Group* group = self.group(context);
    if (group == nullptr) return;
    if (!group->windowed) self.report(context, *group);
    release(*group);
  }
};

inline void defineAggregate(const gea::Value& handle, const Arguments& arguments) {
  guarded([&] {
    const DatabaseRef database = native<Database>(handle);
    database->requireUsable();
    const gea::Value& name = argument(arguments, 0);
    if (name.tag() != Tag::String) raiseType("The \"name\" argument must be a string.");
    const gea::Value& options = requireOptions(argument(arguments, 1));
    const gea::Value start = property(options, "start");
    if (start.tag() == Tag::Undefined) raiseType("The \"options.start\" argument must be a function or a primitive value.");
    const gea::Value step = property(options, "step");
    if (step.tag() != Tag::Function) raiseType("The \"options.step\" argument must be a function.");
    const gea::Value result = property(options, "result");
    bool useBigInts = false;
    bool variadic = false;
    bool directOnly = false;
    readBoolean(options, "useBigIntArguments", useBigInts);
    readBoolean(options, "varargs", variadic);
    readBoolean(options, "directOnly", directOnly);
    const gea::Value inverse = property(options, "inverse");
    const bool windowed = inverse.tag() != Tag::Undefined;
    if (windowed && inverse.tag() != Tag::Function) raiseType("The \"options.inverse\" argument must be a function.");
    int count = -1;
    if (!variadic) {
      count = std::max(declaredLength(step, "options.step.length") - 1, 0);
      if (windowed) count = std::max(count, declaredLength(inverse, "options.inverse.length") - 1);
    }
    database->requireOpen();
    auto callbacks = std::make_unique<AggregateFunction>(*database);
    callbacks->start = start;
    callbacks->step = step;
    callbacks->inverse = inverse;
    callbacks->result = result;
    callbacks->useBigInts = useBigInts;
    database->check(sqlite3_create_window_function(
        database->connection, textOf(name).c_str(), count, SQLITE_UTF8 | (directOnly ? SQLITE_DIRECTONLY : 0),
        static_cast<ProgramCallbacks*>(callbacks.release()), AggregateFunction::xStep, AggregateFunction::xFinal,
        windowed ? AggregateFunction::xValue : nullptr, windowed ? AggregateFunction::xInverse : nullptr, ProgramCallbacks::destroy));
  });
}

struct TableModule final : ProgramCallbacks {
  gea::Value rows;
  std::string schema = "CREATE TABLE x(";
  std::vector<int> parameterColumns;
  std::vector<int> rowPositions;
  bool useBigInts = false;
  bool directOnly = false;

  TableModule(Database& owner, gea::Value producer) : ProgramCallbacks(owner), rows(std::move(producer)) {}
  void trace(gea::detail::RefVisitor& visitor) const override { gea::detail::traceRefs(rows, visitor); }

  static const sqlite3_module definition;

  struct Table {
    sqlite3_vtab base{};
    TableModule* module;
  };

  using Retained = std::unique_ptr<sqlite3_value, decltype(&sqlite3_value_free)>;

  struct Scan {
    sqlite3_vtab_cursor base{};
    TableModule* module;
    gea::Value iterator;
    gea::Value row;
    std::vector<Retained> parameters;
    sqlite3_int64 rowid = 0;
    bool done = true;
    bool closing = false;

    explicit Scan(TableModule* owner) : module(owner) { forgetParameters(); }
    void forgetParameters() {
      parameters.clear();
      for (std::size_t column = 0; column < module->rowPositions.size(); ++column) parameters.emplace_back(nullptr, &sqlite3_value_free);
    }
    void forgetRows() {
      iterator = gea::Value();
      row = gea::Value();
    }

    bool finishIterator() {
      if (iterator.tag() == Tag::Undefined || done || !module->mayCallProgram() || hasPendingError()) return true;
      Counted depth(module->database.callbackDepth);
      return attempt([&] {
        const gea::Value abandoned = iterator;
        const gea::Value finish = property(abandoned, "return");
        if (finish.tag() == Tag::Function) finish.callWithReceiver(abandoned, {});
      });
    }

    int refuse(const char* message) {
      sqlite3_free(base.pVtab->zErrMsg);
      base.pVtab->zErrMsg = sqlite3_mprintf("%s", message);
      return SQLITE_ERROR;
    }

    int advance() {
      if (!module->mayCallProgram()) return SQLITE_ERROR;
      Counted depth(module->database.callbackDepth);
      const char* violation = nullptr;
      const bool advanced = attempt([&] {
        const gea::Value source = iterator;
        const gea::Value next = property(source, "next");
        if (next.tag() != Tag::Function) {
          violation = "The \"options.rows\" iterator must have a next() method";
          return;
        }
        const gea::Value step = next.callWithReceiver(source, {});
        if (!isObject(step)) {
          violation = "The \"options.rows\" iterator's next() method must return an object";
          return;
        }
        const bool finished = gea::host::detail::toBoolean(property(step, "done"));
        if (!finished) ++rowid;
        row = finished ? gea::Value() : property(step, "value");
        done = finished;
      });
      if (violation != nullptr) {
        iterator = gea::Value();
        return refuse(violation);
      }
      return advanced ? SQLITE_OK : SQLITE_ERROR;
    }
  };

  bool mayCallProgram() const { return !database.destroying; }

  static int connect(sqlite3* connection, void* data, int, const char* const*, sqlite3_vtab** table, char** message) {
    auto* module = static_cast<TableModule*>(static_cast<ProgramCallbacks*>(data));
    const int status = sqlite3_declare_vtab(connection, module->schema.c_str());
    if (status != SQLITE_OK) {
      *message = sqlite3_mprintf("%s", sqlite3_errmsg(connection));
      return status;
    }
    if (module->directOnly) sqlite3_vtab_config(connection, SQLITE_VTAB_DIRECTONLY);
    *table = &(new Table{.module = module})->base;
    return SQLITE_OK;
  }
  static int disconnect(sqlite3_vtab* table) {
    delete reinterpret_cast<Table*>(table);
    return SQLITE_OK;
  }

  static int plan(sqlite3_vtab* table, sqlite3_index_info* info) {
    const TableModule& module = *reinterpret_cast<Table*>(table)->module;
    const std::span constraints(info->aConstraint, static_cast<std::size_t>(info->nConstraint));
    std::string received;
    int position = 0;
    for (std::size_t parameter = 0; parameter < module.parameterColumns.size(); ++parameter) {
      const auto constrains = [&](const auto& constraint) {
        return constraint.iColumn == module.parameterColumns[parameter] && constraint.op == SQLITE_INDEX_CONSTRAINT_EQ;
      };
      const auto usable = std::find_if(constraints.begin(), constraints.end(), [&](const auto& constraint) { return constraint.usable && constrains(constraint); });
      if (usable == constraints.end()) {
        if (std::any_of(constraints.begin(), constraints.end(), constrains)) return SQLITE_CONSTRAINT;
        continue;
      }
      auto& usage = info->aConstraintUsage[usable - constraints.begin()];
      usage.argvIndex = ++position;
      usage.omit = 1;
      received += (received.empty() ? "" : ",") + std::to_string(parameter);
    }
    if (!received.empty()) {
      info->idxStr = sqlite3_mprintf("%s", received.c_str());
      if (info->idxStr == nullptr) return SQLITE_NOMEM;
      info->needToFreeIdxStr = 1;
    }
    info->idxNum = position;
    const double rows = std::max(1000.0 * std::pow(0.1, position), 1.0);
    info->estimatedRows = static_cast<sqlite3_int64>(rows);
    info->estimatedCost = rows;
    return SQLITE_OK;
  }

  static int openScan(sqlite3_vtab* table, sqlite3_vtab_cursor** cursor) {
    *cursor = &(new Scan(reinterpret_cast<Table*>(table)->module))->base;
    return SQLITE_OK;
  }
  static int closeScan(sqlite3_vtab_cursor* cursor) {
    auto* scan = reinterpret_cast<Scan*>(cursor);
    if (std::exchange(scan->closing, true)) return SQLITE_OK;
    scan->finishIterator();
    delete scan;
    return SQLITE_OK;
  }

  static int filter(sqlite3_vtab_cursor* cursor, int, const char* received, int count, sqlite3_value** values) {
    auto& scan = *reinterpret_cast<Scan*>(cursor);
    const TableModule& module = *scan.module;
    if (!module.mayCallProgram()) return SQLITE_ERROR;
    Counted depth(module.database.callbackDepth);
    if (!scan.finishIterator()) return SQLITE_ERROR;
    scan.rowid = 0;
    scan.done = false;
    scan.forgetRows();
    scan.forgetParameters();
    const char* violation = nullptr;
    int status = SQLITE_OK;
    const bool opened = attempt([&] {
      Arguments arguments(module.parameterColumns.size(), nullValue());
      const char* at = received;
      const char* const end = received == nullptr ? nullptr : received + std::strlen(received);
      for (int index = 0; index < count && at != end; ++index) {
        std::size_t parameter = 0;
        const auto parsed = std::from_chars(at, end, parameter);
        if (parsed.ec != std::errc() || parameter >= arguments.size()) {
          status = SQLITE_ERROR;
          return;
        }
        at = parsed.ptr != end ? parsed.ptr + 1 : end;
        arguments[parameter] = programValue(EngineValue{values[index]}, module.useBigInts);
        Retained& retained = scan.parameters[static_cast<std::size_t>(module.parameterColumns[parameter])];
        retained.reset(sqlite3_value_dup(values[index]));
        if (retained == nullptr) {
          status = SQLITE_NOMEM;
          return;
        }
      }
      const gea::Value rows = module.rows;
      const gea::Value produced = rows.callAsFunction(arguments);
      if (!isObject(produced)) {
        violation = "The \"options.rows\" function must return an iterable object";
        return;
      }
      scan.iterator = iteratorOf(produced);
      if (!isObject(scan.iterator)) violation = "The \"options.rows\" iterable's Symbol.iterator method must return an object";
    });
    if (!opened) return SQLITE_ERROR;
    if (status != SQLITE_OK) return status;
    if (violation != nullptr) {
      scan.iterator = gea::Value();
      return scan.refuse(violation);
    }
    return scan.advance();
  }

  template <typename Members>
  static gea::Value elementsOf(const Members& members) {
    auto elements = gea::makeRef<gea::ArrayObject<gea::Value>>();
    for (const auto& member : members) gea::runtime::array::push(elements, gea::Value(member));
    return rowsValue(elements);
  }
  template <typename Entries>
  static gea::Value pairsOf(const Entries& entries) {
    std::vector<gea::Value> pairs;
    for (const auto& entry : entries) pairs.push_back(elementsOf(std::vector<gea::Value>{entry.first, entry.second}));
    return elementsOf(pairs);
  }

  static gea::Value iteratorOf(const gea::Value& produced) {
    if (produced.isArrayPayload()) return gea::runtime::iterator::getIterator(produced);
    if (gea::host::instanceOfSet(produced)) return gea::runtime::iterator::getIterator(elementsOf(gea::detail::unboxDynamicSet(produced, "options.rows")->items()));
    if (gea::host::instanceOfMap(produced)) return gea::runtime::iterator::getIterator(pairsOf(gea::detail::unboxDynamicMap(produced, "options.rows")->entries()));
    const gea::Value method =
        produced.getProperty(gea::PropertyKey::symbol(gea::wellKnownSymbol(gea::detail::WellKnownSymbol::Iterator)));
    return method.tag() == Tag::Function ? method.callWithReceiver(produced, {}) : produced;
  }

  static int next(sqlite3_vtab_cursor* cursor) { return reinterpret_cast<Scan*>(cursor)->advance(); }
  static int exhausted(sqlite3_vtab_cursor* cursor) { return static_cast<int>(reinterpret_cast<Scan*>(cursor)->done); }
  static int rowidOf(sqlite3_vtab_cursor* cursor, sqlite3_int64* rowid) {
    *rowid = reinterpret_cast<Scan*>(cursor)->rowid;
    return SQLITE_OK;
  }

  static int column(sqlite3_vtab_cursor* cursor, sqlite3_context* context, int index) {
    auto& scan = *reinterpret_cast<Scan*>(cursor);
    const TableModule& module = *scan.module;
    if (index < 0 || index >= static_cast<int>(module.rowPositions.size())) {
      sqlite3_result_null(context);
      return SQLITE_OK;
    }
    const int position = module.rowPositions[static_cast<std::size_t>(index)];
    if (position < 0) {
      const Retained& retained = scan.parameters[static_cast<std::size_t>(index)];
      if (retained != nullptr) sqlite3_result_value(context, retained.get());
      else sqlite3_result_null(context);
      return SQLITE_OK;
    }
    if (!module.mayCallProgram()) return SQLITE_ERROR;
    Counted depth(module.database.callbackDepth);
    const gea::Value row = scan.row;
    if (!isObject(row)) {
      sqlite3_result_null(context);
      return SQLITE_OK;
    }
    if (attempt([&] { setResult(context, row.getProperty(gea::PropertyKey::number(position))); })) return SQLITE_OK;
    sqlite3_result_error(context, "", 0);
    return SQLITE_ERROR;
  }
};

inline const sqlite3_module TableModule::definition = {
    .iVersion = 1,
    .xCreate = TableModule::connect,
    .xConnect = TableModule::connect,
    .xBestIndex = TableModule::plan,
    .xDisconnect = TableModule::disconnect,
    .xDestroy = TableModule::disconnect,
    .xOpen = TableModule::openScan,
    .xClose = TableModule::closeScan,
    .xFilter = TableModule::filter,
    .xNext = TableModule::next,
    .xEof = TableModule::exhausted,
    .xColumn = TableModule::column,
    .xRowid = TableModule::rowidOf,
};

inline std::string columnText(const gea::Value& column, const char* name) {
  const gea::Value value = property(column, name);
  if (value.tag() != Tag::String) raiseType("The column \"" + std::string(name) + "\" property must be a string.");
  return textOf(value);
}

inline void createModule(const gea::Value& handle, const Arguments& arguments) {
  guarded([&] {
    const DatabaseRef database = native<Database>(handle);
    database->requireUsable();
    const gea::Value& name = argument(arguments, 0);
    if (name.tag() != Tag::String) raiseType("The \"name\" argument must be a string.");
    const gea::Value& options = requireOptions(argument(arguments, 1));
    const gea::Value columns = property(options, "columns");
    if (!columns.isArrayPayload()) raiseType("The \"options.columns\" argument must be an array.");
    const auto count = static_cast<std::size_t>(property(columns, "length").as<double>());
    if (count == 0) raiseArgument("The \"options.columns\" array must not be empty.");
    const gea::Value rows = property(options, "rows");
    if (rows.tag() != Tag::Function) raiseType("The \"options.rows\" argument must be a function.");
    auto module = std::make_unique<TableModule>(*database, rows);
    readBoolean(options, "directOnly", module->directOnly);
    readBoolean(options, "useBigIntArguments", module->useBigInts);
    int visible = 0;
    for (std::size_t index = 0; index < count; ++index) {
      const gea::Value column = columns.getProperty(gea::PropertyKey::number(static_cast<double>(index)));
      if (!isObject(column)) raiseType("Each column in \"options.columns\" must be an object.");
      const std::string columnName = columnText(column, "name");
      const std::string type = columnText(column, "type");
      const gea::Value hidden = property(column, "hidden");
      if (hidden.tag() != Tag::Undefined && hidden.tag() != Tag::Boolean) raiseType("The column \"hidden\" property must be a boolean.");
      const bool isParameter = hidden.tag() == Tag::Boolean && hidden.as<bool>();
      constexpr std::array<std::string_view, 5> types = {"INTEGER", "TEXT", "REAL", "BLOB", "ANY"};
      if (std::find(types.begin(), types.end(), type) == types.end())
        raiseArgument("The column \"type\" property must be one of 'INTEGER', 'TEXT', 'REAL', 'BLOB', or 'ANY'.");
      if (isParameter) module->parameterColumns.push_back(static_cast<int>(index));
      module->rowPositions.push_back(isParameter ? -1 : visible++);
      if (index > 0) module->schema += ", ";
      module->schema += '"';
      for (const char character : columnName) module->schema.append(character == '"' ? 2 : 1, character);
      module->schema += "\" " + type + (isParameter ? " HIDDEN" : "");
    }
    module->schema += ")";
    database->requireOpen();
    database->check(sqlite3_create_module_v2(database->connection, textOf(name).c_str(), &TableModule::definition, static_cast<ProgramCallbacks*>(module.release()), ProgramCallbacks::destroy));
  });
}

inline gea::Value all(const gea::Value& handle, const Arguments& parameters) {
  return guarded([&] {
    const StatementRef statement = native<Statement>(handle);
    statement->requireRunnable();
    Stepping stepping(*statement->database, statement->handle);
    statement->rewind();
    statement->bind(parameters);
    return rowsValue(statement->all());
  });
}

inline gea::Value get(const gea::Value& handle, const Arguments& parameters) {
  return guarded([&] {
    const StatementRef statement = native<Statement>(handle);
    statement->requireRunnable();
    Stepping stepping(*statement->database, statement->handle);
    statement->rewind();
    statement->bind(parameters);
    return statement->get();
  });
}

inline gea::Value run(const gea::Value& handle, const Arguments& parameters) {
  return guarded([&] {
    const StatementRef statement = native<Statement>(handle);
    statement->requireRunnable();
    Stepping stepping(*statement->database, statement->handle);
    statement->rewind();
    statement->bind(parameters);
    return statement->run();
  });
}

inline gea::Value iterate(const gea::Value& handle, const gea::Value& owner, const Arguments& parameters) {
  return guarded([&] {
    const StatementRef statement = native<Statement>(handle);
    statement->requireRunnable();
    Stepping stepping(*statement->database, statement->handle);
    statement->rewind();
    statement->bind(parameters);
    return gea::Value::box(Tag::Object, gea::makeRef<Cursor>(statement, owner));
  });
}

inline std::function<void(const gea::Value&)>& statementAnnouncer() {
  static auto* announcer = new std::function<void(const gea::Value&)>();
  return *announcer;
}

inline gea::Value iteration(gea::Value value, bool done) {
  auto result = gea::makeRef<gea::Dictionary<gea::Value>>();
  result->noteNullPrototype();
  (*result)["done"] = booleanValue(done);
  (*result)["value"] = std::move(value);
  return recordValue(result);
}

inline const gea::Ref<Cursor>& cursorOf(const gea::Value& receiver) {
  if (receiver.payloadType() != gea::detail::payloadTypeTagFor<gea::Ref<Cursor>>()) raise("TypeError", nullptr, "Illegal invocation");
  return native<Cursor>(receiver);
}

inline gea::Value cursorNext(void*, gea::Value receiver, gea::runtime::iterator::MethodArguments) {
  const gea::Ref<Cursor> cursor = cursorOf(receiver);
  statementAnnouncer()(cursor->owner);
  return guarded([&] {
    const StatementRef& statement = cursor->statement;
    statement->requireLive();
    if (cursor->done) return iteration(nullValue(), true);
    statement->requireRunnable();
    if (cursor->generation != statement->generation) raiseState("iterator was invalidated");
    Stepping stepping(*statement->database, statement->handle);
    const int status = statement->step();
    if (status == SQLITE_ROW) return iteration(statement->row(sqlite3_column_count(statement->handle)), false);
    statement->database->check(status, SQLITE_DONE);
    cursor->done = true;
    statement->database->check(statement->reset());
    return iteration(nullValue(), true);
  });
}

inline gea::Value cursorReturn(void*, gea::Value receiver, gea::runtime::iterator::MethodArguments) {
  const gea::Ref<Cursor> cursor = cursorOf(receiver);
  statementAnnouncer()(cursor->owner);
  return guarded([&] {
    const StatementRef& statement = cursor->statement;
    statement->requireLive();
    if (!cursor->done) {
      statement->requireRunnable();
      Stepping stepping(*statement->database, statement->handle);
      statement->reset();
    }
    cursor->done = true;
    return iteration(nullValue(), true);
  });
}

inline bool Cursor::dynamicViewValue(gea::Value& out) const {
  static const gea::Value prototype = [] {
    gea::Value methods = gea::Value::object();
    gea::runtime::iterator::installIteratorHelpers(methods);
    gea::runtime::iterator::installMethod(methods, gea::PropertyKey::string("next"), &cursorNext);
    gea::runtime::iterator::installMethod(methods, gea::PropertyKey::string("return"), &cursorReturn);
    methods.freezeIntegrity();
    return methods;
  }();
  out = prototype;
  return true;
}

inline gea::Value columns(const gea::Value& handle) {
  return guarded([&] {
    const StatementRef statement = native<Statement>(handle);
    statement->requireLive();
    auto described = gea::makeRef<gea::ArrayObject<gea::Value>>();
    const int count = sqlite3_column_count(statement->handle);
    for (int column = 0; column < count; ++column) {
      auto record = gea::makeRef<gea::Dictionary<gea::Value>>();
      record->noteNullPrototype();
      (*record)["column"] = textOrNull(sqlite3_column_origin_name(statement->handle, column));
      (*record)["database"] = textOrNull(sqlite3_column_database_name(statement->handle, column));
      (*record)["name"] = stringValue(statement->columnName(column));
      (*record)["table"] = textOrNull(sqlite3_column_table_name(statement->handle, column));
      (*record)["type"] = textOrNull(sqlite3_column_decltype(statement->handle, column));
      gea::runtime::array::push(described, recordValue(record));
    }
    return rowsValue(described);
  });
}

inline std::string sourceSql(const gea::Value& handle) {
  return guarded([&] {
    native<Statement>(handle)->requireLive();
    const char* sql = sqlite3_sql(native<Statement>(handle)->handle);
    return programText(sql, std::strlen(sql));
  });
}

inline std::string expandedSql(const gea::Value& handle) {
  return guarded([&] {
    native<Statement>(handle)->requireLive();
    const std::unique_ptr<char, decltype(&sqlite3_free)> expanded(sqlite3_expanded_sql(native<Statement>(handle)->handle), &sqlite3_free);
    if (expanded == nullptr) raiseEngine("Expanded SQL text would exceed configured limits");
    return programText(expanded.get(), std::strlen(expanded.get()));
  });
}

inline constexpr std::array<std::pair<std::string_view, int>, 9> counters = {{
    {"fullscanStep", SQLITE_STMTSTATUS_FULLSCAN_STEP},
    {"sort", SQLITE_STMTSTATUS_SORT},
    {"autoindex", SQLITE_STMTSTATUS_AUTOINDEX},
    {"vmStep", SQLITE_STMTSTATUS_VM_STEP},
    {"reprepare", SQLITE_STMTSTATUS_REPREPARE},
    {"run", SQLITE_STMTSTATUS_RUN},
    {"filterMiss", SQLITE_STMTSTATUS_FILTER_MISS},
    {"filterHit", SQLITE_STMTSTATUS_FILTER_HIT},
    {"memused", SQLITE_STMTSTATUS_MEMUSED},
}};

inline double stat(const gea::Value& handle, const gea::Value& counter) {
  return guarded([&] {
    native<Statement>(handle)->requireLive();
    if (counter.tag() != Tag::String) raiseType("The \"counter\" argument must be a string.");
    for (const auto& [name, id] : counters)
      if (name == counter.as<std::string>()) return static_cast<double>(sqlite3_stmt_status(native<Statement>(handle)->handle, id, 0));
    raiseArgument("The \"counter\" argument is not a valid statistic name.");
  });
}

inline void resetStats(const gea::Value& handle) {
  guarded([&] {
    const StatementRef statement = native<Statement>(handle);
    statement->requireLive();
    for (const auto& [name, id] : counters)
      if (id != SQLITE_STMTSTATUS_MEMUSED) sqlite3_stmt_status(statement->handle, id, 1);
    statement->forgetColumnNames();
  });
}

inline void configureStatement(const gea::Value& handle, const gea::Value& enabled, const char* name, bool Statement::* setting) {
  guarded([&] {
    native<Statement>(handle)->requireLive();
    if (enabled.tag() != Tag::Boolean) raiseType("The \"" + std::string(name) + "\" argument must be a boolean.");
    native<Statement>(handle).get()->*setting = enabled.as<bool>();
  });
}
inline void setBareNames(const gea::Value& handle, const gea::Value& enabled) {
  configureStatement(handle, enabled, "allowBareNamedParameters", &Statement::bareNames);
}
inline void setUnknownNames(const gea::Value& handle, const gea::Value& enabled) {
  configureStatement(handle, enabled, "enabled", &Statement::unknownNames);
}
inline void setReadBigInts(const gea::Value& handle, const gea::Value& enabled) {
  configureStatement(handle, enabled, "readBigInts", &Statement::readBigInts);
}
inline void setReturnArrays(const gea::Value& handle, const gea::Value& enabled) {
  configureStatement(handle, enabled, "returnArrays", &Statement::returnArrays);
}

inline void closeStatement(const gea::Value& handle) {
  guarded([&] {
    const StatementRef statement = native<Statement>(handle);
    statement->requireLive();
    statement->requireClosable();
    statement->database->statements.erase(statement.get());
    statement->finalize();
  });
}
inline void disposeStatement(const gea::Value& handle) {
  if (native<Statement>(handle)->handle != nullptr) closeStatement(handle);
}

struct TagStore {
  using Entry = std::pair<std::string, StatementRef>;
  DatabaseRef database;
  std::size_t capacity;
  std::list<Entry> recent;
  std::unordered_map<std::string_view, std::list<Entry>::iterator> index;

  TagStore(DatabaseRef owner, std::size_t maximum) : database(std::move(owner)), capacity(maximum) {}
  friend void geaTraceRefs(const TagStore& store, gea::detail::RefVisitor& visitor) {
    gea::detail::traceRefs(store.database, visitor);
    for (const Entry& entry : store.recent) gea::detail::traceRefs(entry.second, visitor);
  }

  StatementRef find(const std::string& sql) {
    const auto known = index.find(sql);
    if (known == index.end()) return {};
    if (known->second->second->handle == nullptr) {
      const auto stale = known->second;
      index.erase(known);
      recent.erase(stale);
      return {};
    }
    recent.splice(recent.begin(), recent, known->second);
    return recent.front().second;
  }
  void put(std::string sql, const StatementRef& statement) {
    recent.emplace_front(std::move(sql), statement);
    index.emplace(recent.front().first, recent.begin());
    if (recent.size() <= capacity) return;
    index.erase(recent.back().first);
    recent.pop_back();
  }
  void clear() {
    index.clear();
    std::exchange(recent, {});
  }

  StatementRef prepare(const gea::Value& strings, std::size_t parameters) {
    if (!strings.isArrayPayload()) raiseType("First argument must be an array of strings (template literal).");
    std::string sql;
    const std::size_t count = strings.dynamicArrayLength("SQLTagStore");
    for (std::size_t part = 0; part < count; ++part) {
      gea::Value text;
      if (!strings.dynamicArrayElement(part, text, "SQLTagStore") || text.tag() != Tag::String) raiseType("Template literal parts must be strings.");
      sql += textOf(text);
      if (part < parameters) sql += '?';
    }
    if (const StatementRef cached = find(sql)) return cached;
    sqlite3_stmt* prepared = nullptr;
    database->check(sqlite3_prepare_v3(database->connection, sql.data(), static_cast<int>(sql.size()), SQLITE_PREPARE_PERSISTENT, &prepared, nullptr));
    if (prepared == nullptr) raiseArgument("The SQL query contains no statements.");
    const auto statement = gea::makeRef<Statement>(database, prepared);
    put(std::move(sql), statement);
    return statement;
  }

  StatementRef ready(const gea::Value& strings, const Arguments& parameters) {
    database->requireUsable();
    const StatementRef statement = prepare(strings, parameters.size());
    statement->requireIdle();
    Stepping stepping(*database, statement->handle);
    statement->rewind();
    if (static_cast<std::size_t>(sqlite3_bind_parameter_count(statement->handle)) != parameters.size())
      raiseArgument("SQLite parameters must be bound using template literal placeholders.");
    for (std::size_t position = 0; position < parameters.size(); ++position)
      statement->bindOne(parameters[position], static_cast<int>(position) + 1);
    return statement;
  }
};

inline gea::Value createTagStore(const gea::Value& handle, const gea::Value& maximum) {
  return guarded([&] {
    const DatabaseRef database = native<Database>(handle);
    database->requireUsable();
    double capacity = 1000;
    if (maximum.tag() != Tag::Undefined) {
      if (maximum.tag() != Tag::Number) raiseType("The \"maxSize\" argument must be a positive integer.");
      capacity = maximum.as<double>();
      if (!(std::floor(capacity) == capacity && capacity > 0 && capacity <= std::numeric_limits<int>::max()))
        raiseRange("The \"maxSize\" argument must be a positive integer.");
    }
    return gea::Value::box(Tag::Object, gea::makeRef<TagStore>(database, static_cast<std::size_t>(capacity)));
  });
}

inline gea::Value tagAll(const gea::Value& store, const gea::Value& strings, const Arguments& parameters) {
  return guarded([&] { return rowsValue(native<TagStore>(store)->ready(strings, parameters)->all()); });
}
inline gea::Value tagGet(const gea::Value& store, const gea::Value& strings, const Arguments& parameters) {
  return guarded([&] { return native<TagStore>(store)->ready(strings, parameters)->get(); });
}
inline gea::Value tagRun(const gea::Value& store, const gea::Value& strings, const Arguments& parameters) {
  return guarded([&] { return native<TagStore>(store)->ready(strings, parameters)->run(); });
}
inline gea::Value tagIterate(const gea::Value& store, const gea::Value& owner, const gea::Value& strings, const Arguments& parameters) {
  return guarded([&] { return gea::Value::box(Tag::Object, gea::makeRef<Cursor>(native<TagStore>(store)->ready(strings, parameters), owner)); });
}
inline double tagSize(const gea::Value& store) { return static_cast<double>(native<TagStore>(store)->recent.size()); }
inline double tagCapacity(const gea::Value& store) { return static_cast<double>(native<TagStore>(store)->capacity); }
inline void tagClear(const gea::Value& store) { native<TagStore>(store)->clear(); }

inline gea::Value createSession(const gea::Value& handle, const Arguments& arguments) {
  return guarded([&] {
    const DatabaseRef database = native<Database>(handle);
    database->requireUsable();
    std::string table;
    std::string schema = "main";
    if (!arguments.empty()) {
      const gea::Value& options = requireOptions(arguments[0]);
      readText(options, "table", table);
      readText(options, "db", schema);
    }
    database->requireOpen();
    sqlite3_session* created = nullptr;
    database->check(sqlite3session_create(database->connection, schema.c_str(), &created));
    const auto session = gea::makeRef<Session>(database, created);
    database->check(sqlite3session_attach(created, table.empty() ? nullptr : table.c_str()));
    return gea::Value::box(Tag::Object, session);
  });
}

inline gea::Value generateChanges(const gea::Value& handle, int (*generate)(sqlite3_session*, int*, void**)) {
  return guarded([&] {
    const gea::Ref<Session> session = native<Session>(handle);
    session->database->requireOpen();
    if (session->handle == nullptr) raiseState("session is not open");
    session->database->requireOutsideAuthorizer();
    struct Generating {
      bool& active;
      ~Generating() { active = false; }
    } generating{session->generating};
    session->generating = true;
    int size = 0;
    void* data = nullptr;
    session->database->check(generate(session->handle, &size, &data));
    const std::unique_ptr<void, decltype(&sqlite3_free)> changes(data, &sqlite3_free);
    return bytesValue(data, static_cast<std::size_t>(size));
  });
}
inline gea::Value changeset(const gea::Value& handle) { return generateChanges(handle, &sqlite3session_changeset); }
inline gea::Value patchset(const gea::Value& handle) { return generateChanges(handle, &sqlite3session_patchset); }

inline void removeSession(const gea::Ref<Session>& session) {
  if (session->generating) raiseState("session is currently in use");
  if (session->database->callbackDepth > 0) raiseState("session cannot be closed while in a callback");
  session->remove();
}
inline void closeSession(const gea::Value& handle) {
  guarded([&] {
    const gea::Ref<Session> session = native<Session>(handle);
    session->database->requireOpen();
    if (session->handle == nullptr) raiseState("session is not open");
    removeSession(session);
  });
}
inline void disposeSession(const gea::Value& handle) {
  guarded([&] {
    if (native<Session>(handle)->handle != nullptr) removeSession(gea::Ref<Session>(native<Session>(handle)));
  });
}

struct ChangesetCallbacks {
  gea::Value conflict;
  gea::Value filter;
  bool filterFailed = false;

  static int onConflict(void* data, int kind, sqlite3_changeset_iter*) {
    const auto& self = *static_cast<ChangesetCallbacks*>(data);
    if (self.conflict.tag() != Tag::Function) return SQLITE_CHANGESET_ABORT;
    int resolution = SQLITE_CHANGESET_ABORT;
    attempt([&] { resolution = asInt32(self.conflict.callAsFunction({numberValue(kind)})).value_or(-1); });
    return resolution;
  }
  static int onFilter(void* data, const char* table) {
    auto& self = *static_cast<ChangesetCallbacks*>(data);
    if (self.filterFailed) return 0;
    bool accepted = false;
    self.filterFailed = !attempt([&] { accepted = gea::host::detail::toBoolean(self.filter.callAsFunction({textOrNull(table)})); });
    return accepted ? 1 : 0;
  }
};

inline bool applyChangeset(const gea::Value& handle, const Arguments& arguments) {
  return guarded([&] {
    const DatabaseRef database = native<Database>(handle);
    database->requireUsable();
    if (!isUint8Array(argument(arguments, 0))) raiseType("The \"changeset\" argument must be a Uint8Array.");
    ChangesetCallbacks callbacks;
    if (argument(arguments, 1).tag() != Tag::Undefined) {
      const gea::Value& options = requireOptions(arguments[1]);
      callbacks.conflict = property(options, "onConflict");
      if (callbacks.conflict.tag() != Tag::Undefined && callbacks.conflict.tag() != Tag::Function)
        raiseType("The \"options.onConflict\" argument must be a function.");
      const std::vector<std::string> own = options.ownEnumerableStringKeys();
      if (std::find(own.begin(), own.end(), "filter") != own.end()) {
        callbacks.filter = property(options, "filter");
        if (callbacks.filter.tag() != Tag::Function) raiseType("The \"options.filter\" argument must be a function.");
      }
    }
    database->requireOpen();
    const auto bytes = *bytesOf(arguments[0]);
    if (bytes.size() > static_cast<std::size_t>(std::numeric_limits<int>::max())) raiseRange("The changeset is too large.");
    std::vector<std::uint8_t> changes(bytes.begin(), bytes.end());
    int status;
    {
      Counted depth(database->callbackDepth);
      status = sqlite3changeset_apply(database->connection, static_cast<int>(changes.size()), changes.data(),
                                      callbacks.filter.tag() == Tag::Function ? ChangesetCallbacks::onFilter : nullptr,
                                      ChangesetCallbacks::onConflict, &callbacks);
    }
    if (status == SQLITE_OK || status == SQLITE_ABORT) return status == SQLITE_OK;
    Frame::current()->settle();
    raiseEngine(sqlite3_errstr(status), status);
  });
}

struct Backup {
  DatabaseRef source;
  std::string path;
  std::string sourceSchema = "main";
  std::string targetSchema = "main";
  int rate = 100;
  gea::Value progress;
  sqlite3* target = nullptr;
  sqlite3_backup* handle = nullptr;

  explicit Backup(DatabaseRef database) : source(std::move(database)) {}
  Backup(const Backup&) = delete;
  Backup& operator=(const Backup&) = delete;
  ~Backup() { finish(); }
  friend void geaTraceRefs(const Backup& backup, gea::detail::RefVisitor& visitor) {
    gea::detail::traceRefs(backup.source, visitor);
    gea::detail::traceRefs(backup.progress, visitor);
  }

  void start() {
    if (sqlite3_open_v2(path.c_str(), &target, SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_URI, nullptr) != SQLITE_OK)
      raiseConnection(target);
    handle = sqlite3_backup_init(target, targetSchema.c_str(), source->connection, sourceSchema.c_str());
    if (handle == nullptr) raiseConnection(target);
  }
  void finish() {
    sqlite3_backup_finish(std::exchange(handle, nullptr));
    sqlite3_close_v2(std::exchange(target, nullptr));
  }

  gea::Value step() {
    const int status = sqlite3_backup_step(handle, rate);
    if (status == SQLITE_BUSY || status == SQLITE_LOCKED) return undefinedValue();
    if (status != SQLITE_OK && status != SQLITE_DONE) raiseEngine(sqlite3_errstr(status), status);
    const int total = sqlite3_backup_pagecount(handle);
    const int remaining = sqlite3_backup_remaining(handle);
    if (remaining == 0 && status != SQLITE_DONE) raiseConnection(target);
    return rowsValue(gea::arrayOf<gea::Value>({numberValue(total), numberValue(remaining)}));
  }
};

inline gea::Value prepareBackup(const gea::Value& handle, const Arguments& arguments, const gea::Value& href) {
  return guarded([&] {
    const DatabaseRef database = native<Database>(handle);
    database->requireOpen();
    auto backup = gea::makeRef<Backup>(database);
    backup->path = databasePath(argument(arguments, 1), href, "path");
    if (arguments.size() > 2) {
      const gea::Value& options = requireOptions(arguments[2]);
      const gea::Value rate = property(options, "rate");
      if (rate.tag() != Tag::Undefined) {
        const auto pages = asInt32(rate);
        if (!pages) raiseType("The \"options.rate\" argument must be an integer.");
        if (*pages <= 0) raiseRange("The \"options.rate\" argument must be a positive integer.");
        backup->rate = *pages;
      }
      readText(options, "source", backup->sourceSchema);
      readText(options, "target", backup->targetSchema);
      backup->progress = property(options, "progress");
      if (backup->progress.tag() != Tag::Undefined && backup->progress.tag() != Tag::Function)
        raiseType("The \"options.progress\" argument must be a function.");
    }
    database->requireOpen();
    return gea::Value::box(Tag::Object, backup);
  });
}

template <typename Body>
auto orFinish(const gea::Ref<Backup>& backup, Body&& body) {
  try {
    return guarded(body);
  } catch (...) {
    backup->finish();
    throw;
  }
}
inline void startBackup(const gea::Value& handle) {
  const gea::Ref<Backup> backup = native<Backup>(handle);
  orFinish(backup, [&] { backup->start(); });
}
inline gea::Value stepBackup(const gea::Value& handle) {
  const gea::Ref<Backup> backup = native<Backup>(handle);
  return orFinish(backup, [&] { return backup->step(); });
}
inline gea::Value backupProgress(const gea::Value& handle) { return native<Backup>(handle)->progress; }
inline void finishBackup(const gea::Value& handle) { native<Backup>(handle)->finish(); }

template <typename Publish>
void installTracePublisher(const Publish& publish) {
  tracePublisher() = [publish](std::string sql, gea::Value database, double duration) { publish(std::move(sql), std::move(database), duration); };
}
template <typename Announce>
void installStatementAnnouncer(const Announce& announce) {
  statementAnnouncer() = [announce](const gea::Value& database) { announce(database); };
}
inline void traceNext(const gea::Value& handle, const gea::Value& owner) {
  if (!native<Database>(handle)->traced) native<Database>(handle).get()->traceQueries();
  Frame::nextOwner() = owner;
}

}  // namespace gea::node::sqlite

namespace gea::detail {
template <>
inline constexpr const char* opaqueTextOf<gea::Ref<gea::node::sqlite::Cursor>> = "StatementIterator [Iterator] {}";
}
