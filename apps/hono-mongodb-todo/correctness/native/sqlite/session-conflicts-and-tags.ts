const untyped = (x: any): any => x;
import { DatabaseSync, constants, backup } from "node:sqlite";
const t = (name: string, f: () => unknown): void => {
  try {
    const v = f();
    console.log(name, v);
  } catch (e: any) {
    console.log(name, "THROW", e.name, e.code, e.message, e.errcode, e.errstr);
  }
};
const db = new DatabaseSync(":memory:");
db.exec("create table t(id integer primary key, v text)");
const other = new DatabaseSync(":memory:");
other.exec(
  "create table t(id integer primary key, v text); create table u(id integer primary key)",
);
const ses = db.createSession();
db.exec("insert into t values(1,'a'),(2,'b')");
const cs = ses.changeset();
t("cs", () => [cs.length, ses.patchset().length]);
t("apply", () => other.applyChangeset(cs));
t("apply2", () => other.applyChangeset(cs));
t("apply2 omit", () =>
  other.applyChangeset(cs, {
    onConflict: (c) => {
      console.log("conf", c);
      return constants.SQLITE_CHANGESET_OMIT;
    },
  }),
);
t("apply2 repl", () =>
  other.applyChangeset(cs, {
    onConflict: () => constants.SQLITE_CHANGESET_REPLACE,
  }),
);
t("apply2 bad", () => other.applyChangeset(cs, { onConflict: () => 77 }));
t("apply2 str", () => other.applyChangeset(cs, { onConflict: (): any => "x" }));
t("apply2 promise", () =>
  other.applyChangeset(cs, { onConflict: (): any => Promise.resolve(0) }),
);
t("apply2 throw", () =>
  other.applyChangeset(cs, {
    onConflict: () => {
      throw new Error("cf");
    },
  }),
);
t("filter", () => {
  other.exec("delete from t");
  const r = other.applyChangeset(cs, {
    filter: (n) => {
      console.log("tbl", n);
      return false;
    },
  });
  return [r, other.prepare("select count(*) c from t").get()];
});
t("filter throw", () =>
  other.applyChangeset(cs, {
    filter: () => {
      throw new Error("ff");
    },
  }),
);
t("filter undef", () => other.applyChangeset(cs, { filter: undefined } as any));
t("corrupt", () => other.applyChangeset(new Uint8Array([1, 2, 3, 4])));
t("empty", () => other.applyChangeset(new Uint8Array(0)));
t("ses opts", () => {
  const s = db.createSession({ table: "nope" });
  db.exec("insert into t values(3,'c')");
  return s.changeset().length;
});
t("ses close", () => {
  ses.close();
  ses.close();
});
t("ses closed", () => ses.changeset());
t("ses baddb", () => db.createSession({ db: "zzz" }).changeset().length);
t("ses after db close", () => {
  const d = new DatabaseSync(":memory:");
  const s = d.createSession();
  d.close();
  s.close();
});
t("ses after db close2", () => {
  const d = new DatabaseSync(":memory:");
  const s = d.createSession();
  d.close();
  d.open();
  s.changeset();
});
const sql = db.createTagStore(2);
t("tag", () => [
  sql.size,
  sql.capacity,
  sql.all`select * from t where id > ${1}`,
  sql.size,
]);
t("tag get", () => sql.get`select ${"x"} as a, ${null} as b`);
t("tag run", () => sql.run`insert into t values(${10}, ${"z"})`);
t("tag size", () => sql.size);
t("tag iter", () => {
  const o: unknown[] = [];
  for (const r of sql.iterate`select id from t`) o.push(r);
  return o;
});
t("tag bad", () => sql.all(untyped("select 1")));
t("tag bad2", () => sql.all(untyped([1])));
t("tag ph", () => sql.all`select ? as a`);
t("tag obj", () => sql.all`select ${{ a: 1 } as any} as a`);
t("tag err", () => sql.all`select nope`);
t("tag empty", () => sql.all``);
t("tag clear", () => {
  sql.clear();
  return sql.size;
});
t("tag db", () => sql.db === db);
t("tag bad size", () => db.createTagStore(0));
t("tag bad size", () => db.createTagStore(-1));
t("tag bad size", () => db.createTagStore(1.5));
t("tag bad size", () => db.createTagStore(NaN));
t("tag bad size", () => (db as any).createTagStore("5"));
t("tag null size", () => (db as any).createTagStore(null));
t("auth", () => {
  const seen: unknown[] = [];
  db.setAuthorizer((a, b, c, d, e) => {
    seen.push([a, b, c, d, e]);
    return constants.SQLITE_OK;
  });
  db.prepare("select v from t").all();
  db.setAuthorizer(null);
  return seen;
});
t("auth deny", () => {
  db.setAuthorizer(() => constants.SQLITE_DENY);
  try {
    db.exec("select v from t");
  } finally {
    db.setAuthorizer(null);
  }
});
t("auth ign", () => {
  db.setAuthorizer((a) =>
    a === constants.SQLITE_READ ? constants.SQLITE_IGNORE : 0,
  );
  try {
    return db.prepare("select v from t").all();
  } finally {
    db.setAuthorizer(null);
  }
});
t("auth bad", () => {
  db.setAuthorizer(() => 9);
  try {
    db.exec("select v from t");
  } finally {
    db.setAuthorizer(null);
  }
});
t("auth str", () => {
  db.setAuthorizer((): any => "x");
  try {
    db.exec("select v from t");
  } finally {
    db.setAuthorizer(null);
  }
});
t("auth throw", () => {
  db.setAuthorizer(() => {
    throw new Error("au");
  });
  try {
    db.exec("select v from t");
  } finally {
    db.setAuthorizer(null);
  }
});
t("auth re", () => {
  db.setAuthorizer(() => {
    db.exec("select 1");
    return 0;
  });
  try {
    db.exec("select v from t");
  } finally {
    db.setAuthorizer(null);
  }
});
t("cols", () =>
  db.prepare("select id, v as w, 1+1, count(*) from t").columns(),
);
t("cols none", () => db.prepare("delete from t where 0").columns());
t("stat", () => {
  const s = db.prepare("select * from t order by v");
  s.all();
  return [
    s.stat("fullscanStep"),
    s.stat("sort"),
    s.stat("run"),
    s.stat("memused") > 0,
  ];
});
t("stat bad", () => db.prepare("select 1").stat("zz"));
t("exp", () => {
  const s = db.prepare("select ? as a, :b as c");
  s.get({ b: "it's" }, 5);
  return [s.sourceSQL, s.expandedSQL];
});
t("setters", () => {
  const s = db.prepare("select $a as a");
  s.setAllowBareNamedParameters(false);
  return s.get({ a: 1 });
});
t("setters2", () => {
  const s = db.prepare("select $a as a");
  s.setAllowUnknownNamedParameters(true);
  return s.get({ a: 1, zz: 2 });
});
t("setters3", () => (db.prepare("select 1") as any).setReadBigInts("x"));
t("bigints", () => {
  const s = db.prepare("select 9007199254740993 a, 1.5 b");
  s.setReadBigInts(true);
  return s.get();
});
t("bigints run", () => {
  const s = db.prepare("insert into t(v) values(1)");
  s.setReadBigInts(true);
  return s.run();
});
t("prep opts", () =>
  db
    .prepare("select 1 a, 2 b", { returnArrays: true, readBigInts: true })
    .all(),
);
t("prep bad", () => db.prepare("select 1", untyped(5)));
t("prep bad", () => db.prepare(untyped(5)));
t("exec bad", () => (db as any).exec());
t("fts5", () => {
  db.exec(
    "create virtual table f using fts5(x); insert into f values('hello world')",
  );
  return db
    .prepare("select highlight(f,0,'[',']') h from f where f match 'hello'")
    .get();
});
t("rtree json math pct", () =>
  db
    .prepare(
      "select json_extract('{\"a\":[1,2]}','$.a[1]') j, sqrt(9) s, percentile(1,50) p, geopoly_area('[[0,0],[1,0],[1,1],[0,0]]') g",
    )
    .get(),
);
t("ver", () =>
  db.prepare("select sqlite_version() v, sqlite_source_id() s").get(),
);
t("mod", () => {
  db.createModule("series", {
    columns: [
      { name: "value", type: "INTEGER" },
      { name: "n", type: "INTEGER", hidden: true },
    ],
    rows: function* (n: any) {
      for (let i = 0; i < n; i++) yield [i];
    },
  });
  return db.prepare("select value from series(3)").all();
});
t("mod join", () =>
  db.prepare("select a.value x, b.value y from series(2) a, series(2) b").all(),
);
t("mod noarg", () => db.prepare("select value from series").all());
const p = new DatabaseSync(":memory:");
p.exec(
  "create table b(x); insert into b select value from (with recursive c(value) as (select 1 union all select value+1 from c where value<5000) select value from c)",
);
const prog: unknown[] = [];
console.log(
  "bk",
  await backup(p, "b.db", {
    rate: 5,
    progress: (x) => prog.push([x.totalPages, x.remainingPages]),
  }),
  prog,
);
console.log(new DatabaseSync("b.db").prepare("select count(*) c from b").get());
async function b(name: string, f: () => Promise<number>): Promise<void> {
  let sync = true;
  try {
    const r = f();
    sync = false;
    console.log(name, "resolved", await r);
  } catch (e: any) {
    console.log(name, sync, e.name, e.code, e.message, e.errcode, e.errstr);
  }
}
await b("nopath", () => backup(p, "/nope/x/y.db"));
await b("badsrc", () => backup(p, "c.db", { source: "zz" }));
await b("badtgt", () => backup(p, "c.db", { target: "zz" }));
await b("progthrow", () =>
  backup(p, "c.db", {
    progress: () => {
      throw new Error("pg");
    },
    rate: 1,
  }),
);
await b("nodest", () => backup(p, untyped(undefined)));
await b("nodb", () => backup(untyped({}), "x"));
await b("rate0", () => backup(p, "x", { rate: 0 }));
await b("rate-1", () => backup(p, "x", { rate: -1 }));
await b("ratea", () => backup(p, "x", { rate: untyped("a") }));
await b("self", () => backup(p, ":memory:"));
const order: string[] = [];
const pending = backup(p, "d.db", { rate: 1 });
order.push("sync");
t("close during", () => p.close());
try {
  console.log(await pending);
} catch (e: any) {
  console.log("closed during", e.code, e.message);
}
