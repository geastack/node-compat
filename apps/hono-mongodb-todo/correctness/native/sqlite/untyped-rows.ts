import { DatabaseSync } from "node:sqlite";

const db = new DatabaseSync(":memory:");
db.exec(
  "CREATE TABLE events(at TEXT, kind TEXT, n INTEGER); INSERT INTO events VALUES ('2024-01-01', 'b', 1), ('2025-06-01', 'a', 2), ('2025-07-01', 'c', 3)",
);

const events = db.prepare("SELECT * FROM events").all() as any[];
console.log(
  events.filter((event) => event.at >= "2025-01-01").length,
  events.filter((event) => event.n > 2).length,
);
console.log(
  events
    .sort((x, y) => (x.kind < y.kind ? -1 : x.kind > y.kind ? 1 : 0))
    .map((event) => event.kind)
    .join(""),
);

db.aggregate("total", { start: 0, step: (sum, value) => sum + value });
console.log(db.prepare("SELECT total(n) AS n FROM events").get());
db.aggregate("grouped", {
  start: () => [],
  step: (values, value) => {
    values.push(value);
    return values;
  },
  result: (values) => JSON.stringify(values),
});
console.log(db.prepare("SELECT grouped(kind) AS kinds FROM events").get());

db.createModule("pairs", {
  columns: [
    { name: "key", type: "ANY" },
    { name: "value", type: "ANY" },
  ],
  rows: () =>
    new Map<string, number>([
      ["one", 1],
      ["two", 2],
    ]),
} as any);
db.createModule("singles", {
  columns: [{ name: "value", type: "ANY" }],
  rows: () => new Set([[1], [2]]),
} as any);
console.log(
  db.prepare("SELECT * FROM pairs").all(),
  db.prepare("SELECT * FROM singles").all(),
);
