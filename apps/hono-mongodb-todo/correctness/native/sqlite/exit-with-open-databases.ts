import { DatabaseSync } from "node:sqlite";

const open: DatabaseSync[] = [];
for (let n = 0; n < 40; n++) {
  const inner = new DatabaseSync(":memory:");
  inner.exec(`CREATE TABLE t(a); INSERT INTO t VALUES (${n})`);
  const outer = new DatabaseSync(":memory:");
  outer.function(
    "peek",
    () => (inner.prepare("SELECT a FROM t").get() as { a: number }).a,
  );
  open.push(outer);
}
console.log(
  open
    .map((db) => (db.prepare("SELECT peek() AS a").get() as { a: number }).a)
    .join(),
);

for (let n = 0; n < 200; n++) {
  const db = new DatabaseSync(":memory:");
  db.function("opened", () => Number(db.isOpen));
  db.prepare("SELECT opened()").get();
}
console.log("abandoned");
