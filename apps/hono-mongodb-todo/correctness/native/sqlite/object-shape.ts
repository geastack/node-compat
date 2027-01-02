import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

const through = (value: any): any => value;
const attempt = (label: string, body: () => unknown): void => {
  try {
    console.log(label, body());
  } catch (error) {
    const raised = error as Error & { code?: string };
    console.log(label, "THROWS", raised.name, raised.code, raised.message);
  }
};

const Dynamic = through(DatabaseSync);
const holder: any = { sqlite: { DatabaseSync } };
attempt(
  "dynamic constructor",
  () => new Dynamic(":memory:", { timeout: 5 }).isOpen,
);
attempt(
  "nested constructor",
  () => new holder.sqlite.DatabaseSync(":memory:").isOpen,
);
attempt("bad option", () => new Dynamic(":memory:", { open: 1 }));

const db = new DatabaseSync(":memory:");
const dynamic = through(db);
attempt("keys", () => Object.keys(dynamic));
attempt("brand", () => dynamic[Symbol.for("sqlite-type")]);
attempt("state", () => [dynamic.isOpen, dynamic.isTransaction]);
attempt("in transaction", () => {
  db.exec("BEGIN");
  const state = dynamic.isTransaction;
  db.exec("ROLLBACK");
  return state;
});

const located = new DatabaseSync(pathToFileURL(`${process.cwd()}/located.db`));
located.exec("CREATE TABLE t(a); INSERT INTO t VALUES (1)");
attempt("url", () => located.prepare("SELECT count(*) AS c FROM t").get());
located.close();
attempt("closed", () => through(located).isOpen);
