import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync(":memory:");
const s = db.prepare("select 1 as x union select 2 union select 3");
console.log(Array.from(s.iterate()));
const [first] = s.iterate();
console.log(first);
console.log([...s.iterate()]);
const it = s.iterate();
console.log(it, Object.keys(it));
for (const r of it) {
  console.log(r);
  break;
}
console.log(it.next());
const any: any = s.iterate();
console.log(any.next(), any[Symbol.iterator]() === any);
console.log(
  any
    .map((r: any) => r.x)
    .filter((x: number) => x > 2)
    .toArray(),
);
console.log(any.toArray());
console.log(s.iterate().toArray());
console.log(
  s
    .iterate()
    .map((r: any) => r.x * 2)
    .toArray(),
);
const counted = db.prepare("select value from json_each(?)");
console.log(counted.iterate("[1,2,3,4,5]").drop(1).take(3).toArray());
console.log(
  counted.iterate("[1,2,3]").some((row: any) => row.value === 2),
  counted.iterate("[1,2,3]").every((row: any) => row.value < 3),
);
console.log(
  counted
    .iterate("[1,2,3]")
    .reduce((sum: number, row: any) => sum + row.value, 0),
  counted.iterate("[1,2,3]").find((row: any) => row.value > 1),
);
