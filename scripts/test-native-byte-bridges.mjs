import assert from 'node:assert/strict'
import { sanitizeFlag, sanitizedRunEnv } from './native-libraries.mjs'
import { execFile, execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { dirname, resolve } from 'node:path'
import { promisify } from 'node:util'

import { compilerRuntimeInclude } from './resolve-compiler.mjs'

const root = resolve(import.meta.dirname, '..')
const executable = resolve(root, 'apps/hono-mongodb-todo/dist/native-byte-bridges') + (process.platform === 'win32' ? '.exe' : '')
mkdirSync(dirname(executable), { recursive: true })
const code = String.raw`
#include "gea_node.hpp"
#include <cassert>
#include <iostream>

int main(int argc, char **argv) {
  assert(argc == 3);
  const auto file = gea::node::read_file(argv[2]);
  assert(!file.empty());
  assert(gea::node::crypto_random_bytes(0).empty());
  const auto first = gea::node::crypto_random_bytes(4096);
  const auto second = gea::node::crypto_random_bytes(4096);
  assert(first.size() == 4096 && second.size() == 4096 && first != second);
  for (double invalid : {-1.0, std::numeric_limits<double>::infinity()}) {
    bool threw = false;
    try { gea::node::crypto_random_bytes(invalid); } catch (const gea::Value &) { threw = true; }
    assert(threw);
  }
  bool missingThrew = false;
  try { gea::node::read_file(std::string(argv[2]) + ".missing"); } catch (const gea::Value &) { missingThrew = true; }
  assert(missingThrew);
  bool directoryThrew = false;
  try { gea::node::read_file("."); } catch (const gea::Value &) { directoryThrew = true; }
  assert(directoryThrew);
  const auto middle = gea::node::read_file_range(argv[2], 3, 5, true);
  assert(middle.size() == 5 && std::equal(middle.begin(), middle.end(), file.begin() + 3));
  const auto tail = gea::node::read_file_range(argv[2], 3, std::numeric_limits<double>::infinity(), true);
  assert(tail.size() == file.size() - 3 && std::equal(tail.begin(), tail.end(), file.begin() + 3));
  assert(gea::node::read_file_range(argv[2], static_cast<double>(file.size()) + 10, 5, true).empty());
  assert(gea::node::read_file_range(argv[2], 0, 0, true).empty());
  for (const auto &[start, length] : {std::pair{-1.0, 1.0}, std::pair{0.0, -1.0}, std::pair{std::nan(""), 1.0}, std::pair{0.0, 18446744073709551616.0}}) {
    bool threw = false;
    try { gea::node::read_file_range(argv[2], start, length, true); } catch (const gea::Value &) { threw = true; }
    assert(threw);
  }
  bool rangeMissingThrew = false;
  try { gea::node::read_file_range(std::string(argv[2]) + ".missing", 0, 1, true); } catch (const gea::Value &) { rangeMissingThrew = true; }
  assert(rangeMissingThrew);
  bool rangeDirectoryThrew = false;
  try { gea::node::read_file_range(".", 0, 1, true); } catch (const gea::Value &) { rangeDirectoryThrew = true; }
  assert(rangeDirectoryThrew);
#ifdef __linux__
  assert(!gea::node::read_file("/proc/self/status").empty());
#endif
  gea::TypedArray<std::uint8_t> payload(180000);
  for (std::size_t i = 0; i < payload.size(); ++i) payload.data()[i] = static_cast<std::uint8_t>(i % 251);
  std::vector<std::uint8_t> received;
  bool connected = false;
  double id = 0;
  id = gea::node::net_create("127.0.0.1", std::stod(argv[1]), 4, 0, "", 0, false, [&] {
    for (int event; (event = static_cast<int>(gea::node::net_next_event(id))) != 0;) {
      if (event == 1) {
        connected = true;
        assert(gea::node::net_write(id, payload));
      } else if (event == 2) {
        auto chunk = gea::node::net_read(id);
        received.insert(received.end(), chunk.begin(), chunk.end());
        if (received.size() == payload.size()) gea::node::net_destroy(id);
      } else if (event == 3) {
        std::cerr << gea::node::net_error(id) << std::endl;
        std::abort();
      }
    }
  });
  assert(id != 0);
  __gea_node_run_pending();
  assert(connected && received.size() == payload.size());
  assert(std::equal(received.begin(), received.end(), payload.data()));
  std::cout << "NATIVE_BYTE_BRIDGES_OK:" << file.size() << ":" << received.size() << std::endl;
}
`
execFileSync(
  process.env.CXX ?? 'clang++',
  [
    '-std=c++20',
    sanitizeFlag(['undefined']),
    `-I${compilerRuntimeInclude()}`,
    `-I${resolve(root, 'runtime')}`,
    `-I${resolve(root, 'runtime/node')}`,
    '-x',
    'c++',
    '-',
    '-o',
    executable
  ],
  { input: code, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }
)

const sockets = new Set()
const server = createServer((socket) => {
  sockets.add(socket)
  socket.on('close', () => sockets.delete(socket))
  socket.pipe(socket)
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
try {
  const file = resolve(root, 'runtime/gea_node.cpp')
  const { stdout, stderr } = await promisify(execFile)(executable, [String(server.address().port), file], {
    timeout: 15000,
    env: sanitizedRunEnv()
  })
  assert.equal(stderr, '')
  assert.equal(stdout.trim(), `NATIVE_BYTE_BRIDGES_OK:${readFileSync(file).length}:180000`)
  console.log(stdout.trim())
} finally {
  for (const socket of sockets) socket.destroy()
  await new Promise((resolve) => server.close(resolve))
}
