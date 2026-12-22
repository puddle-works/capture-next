/**
 * Behaviour tests: `run` and `execute` against a fake swamp, and the recipes.
 *
 * @module
 */
import {
  assertEquals,
  assertRejects,
  assertStringIncludes,
} from "jsr:@std/assert@1.0.19";
import { stub } from "jsr:@std/testing@1.0.21/mock";
import {
  behaviour,
  model,
  type Result,
  run,
  type Swamp,
} from "./capture_next.ts";

const SETTINGS = { captureRepoDir: "/capture" };
const DEFAULTS = { count: 5, all: "", status: "" };
const QUERY = [
  "data",
  "query",
  'modelName == "capture" && isLatest && specName == "request"',
  "--repo-dir",
  "/capture",
  "--select",
  "content",
  "--json",
];
const EMPTY = "Nothing is waiting in Capture.";

const req = (number: number, status: string, title = `Request ${number}`) => ({
  number,
  status,
  title,
  version: 1,
});

/** A swamp that answers the query with these records, and notes each command. */
function fake(records: unknown[], captureExists = true) {
  const calls: string[][] = [];
  const swamp: Swamp = (args) => {
    calls.push(args);
    if (args[0] === "behavior") {
      return Promise.resolve({
        code: captureExists ? 0 : 1,
        stdout: "{}",
        stderr: captureExists ? "" : "Model not found: capture",
      });
    }
    return Promise.resolve({
      code: 0,
      stdout: JSON.stringify({ results: records }),
      stderr: "",
    });
  };
  return { swamp, calls };
}

const MIXED = [
  req(9, "draft"),
  req(2, "discussing"),
  req(8, "agreed"),
  req(1, "released"),
  req(7, "ready_for_agreement"),
  req(3, "agreed"),
  req(4, "building"),
  req(5, "draft"),
  req(6, "withdrawn"),
  req(10, "declined"),
  req(11, "duplicate"),
];

const many = [
  ...Array.from({ length: 25 }, (_, i) => req(100 - i, "agreed")),
  ...Array.from({ length: 25 }, (_, i) => req(200 - i, "draft")),
];

const numbers = (items: Array<{ number: number | null }>) =>
  items.map((i) => i.number);

Deno.test("AC1: the first 5 open requests, furthest along, lowest first", async () => {
  const items = await run(DEFAULTS, SETTINGS, fake(MIXED).swamp);
  assertEquals(items, [
    { number: 3, status: "agreed", title: "Request 3" },
    { number: 8, status: "agreed", title: "Request 8" },
    { number: 7, status: "ready_for_agreement", title: "Request 7" },
    { number: 2, status: "discussing", title: "Request 2" },
    { number: 5, status: "draft", title: "Request 5" },
  ]);
});

Deno.test("AC2: a count of 3 gives 3", async () => {
  const items = await run(
    { ...DEFAULTS, count: 3 },
    SETTINGS,
    fake(MIXED).swamp,
  );
  assertEquals(numbers(items), [3, 8, 7]);
});

Deno.test("AC3: building, released and closed requests never appear", async () => {
  const items = await run(
    { ...DEFAULTS, all: "all" },
    SETTINGS,
    fake(MIXED).swamp,
  );
  assertEquals(numbers(items), [3, 8, 7, 2, 5, 9]);
});

async function written(records: unknown[], args = DEFAULTS): Promise<Result> {
  const real = behaviour.run;
  using _ = stub(behaviour, "run", (a, s) => real(a, s, fake(records).swamp));
  let data: unknown;
  await model.methods.run.execute(args, {
    globalArgs: SETTINGS,
    writeResource: (_spec, name, d) => {
      data = d;
      return Promise.resolve({ name });
    },
  });
  return data as Result;
}

Deno.test("AC1: the answer is one line per request", async () => {
  const result = await written(MIXED, { ...DEFAULTS, count: 2 });
  assertEquals(result.text, "#3 agreed Request 3\n#8 agreed Request 8");
});

Deno.test("AC4: with nothing open the answer says so", async () => {
  const result = await written([req(1, "released"), req(4, "building")]);
  assertEquals(result.items, []);
  assertEquals(result.text, EMPTY);
});

Deno.test("AC4: a Capture with no requests yet is empty too", async () => {
  const { swamp, calls } = fake([]);
  assertEquals(await run(DEFAULTS, SETTINGS, swamp), []);
  assertEquals(calls[1], [
    "behavior",
    "get",
    "capture",
    "--repo-dir",
    "/capture",
    "--json",
  ]);
});

Deno.test("a folder with no Capture is an error, not an empty answer", async () => {
  await assertRejects(
    () => run(DEFAULTS, SETTINGS, fake([], false).swamp),
    Error,
    "no Capture in /capture",
  );
});

Deno.test("AC5: the only command is a read-only data query", async () => {
  const { swamp, calls } = fake(MIXED);
  await run(DEFAULTS, SETTINGS, swamp);
  assertEquals(calls, [QUERY]);
});

Deno.test("AC6: all lists every open request in order, with no limit", async () => {
  const result = await written(many, { ...DEFAULTS, all: "all" });
  assertEquals(numbers(result.items), [
    ...Array.from({ length: 25 }, (_, i) => 76 + i),
    ...Array.from({ length: 25 }, (_, i) => 176 + i),
  ]);
  assertEquals(result.text.split("\n").length, 50);
});

Deno.test("AC6: all ignores the count, even one out of range", async () => {
  const items = await run(
    { ...DEFAULTS, count: 99, all: "all" },
    SETTINGS,
    fake(many).swamp,
  );
  assertEquals(items.length, 50);
});

Deno.test("AC7: all agreed lists only agreed, lowest first, with no limit", async () => {
  const items = await run(
    { ...DEFAULTS, all: "all", status: "agreed" },
    SETTINGS,
    fake(many).swamp,
  );
  assertEquals(numbers(items), Array.from({ length: 25 }, (_, i) => 76 + i));
});

Deno.test("agreed without all shows count of the agreed ones", async () => {
  const items = await run(
    { ...DEFAULTS, count: 2, status: "agreed" },
    SETTINGS,
    fake(MIXED).swamp,
  );
  assertEquals(numbers(items), [3, 8]);
});

Deno.test("bad arguments are refused before anything is read", async () => {
  const bad: Array<[typeof DEFAULTS, string]> = [
    [{ ...DEFAULTS, count: 0 }, "count must be from 1 to 20"],
    [{ ...DEFAULTS, count: 21 }, "count must be from 1 to 20"],
    [{ ...DEFAULTS, all: "everything" }, "all must be empty or the word all"],
    [
      { ...DEFAULTS, status: "draft" },
      "status must be empty or the word agreed",
    ],
  ];
  for (const [args, message] of bad) {
    const { swamp, calls } = fake(MIXED);
    await assertRejects(() => run(args, SETTINGS, swamp), Error, message);
    assertEquals(calls, []);
  }
});

Deno.test("a count of 1 and of 20 are allowed", async () => {
  for (const [count, length] of [[1, 1], [20, 20]]) {
    const items = await run({ ...DEFAULTS, count }, SETTINGS, fake(many).swamp);
    assertEquals(items.length, length);
  }
});

Deno.test("a failed or unreadable query is an error", async () => {
  const answers = [
    { code: 1, stdout: "", stderr: "not a swamp repository" },
    { code: 0, stdout: "not json", stderr: "" },
    { code: 0, stdout: "{}", stderr: "" },
    {
      code: 0,
      stdout: '{"results":[{"number":"1","status":"agreed","title":"x"}]}',
      stderr: "",
    },
    { code: 0, stdout: '{"results":[{"number":1,"title":"x"}]}', stderr: "" },
    {
      code: 0,
      stdout: '{"results":[{"number":1,"status":"agreed"}]}',
      stderr: "",
    },
  ];
  for (const answer of answers) {
    await assertRejects(
      () => run(DEFAULTS, SETTINGS, () => Promise.resolve(answer)),
      Error,
      "Capture",
    );
  }
});

Deno.test("a title can't add lines or control characters", async () => {
  const items = await run(
    DEFAULTS,
    SETTINGS,
    fake([req(1, "agreed", "one\r\n#2 agreed two\u001b[31m\ttail ")]).swamp,
  );
  assertEquals(items[0].title, "one #2 agreed two [31m tail");
});

const RECIPES = [
  "workflow-capture-next-recipe.yaml",
  "workflow-capture-next-recipe-all.yaml",
  "workflow-capture-next-recipe-agreed.yaml",
];

/** The recipe tag and step inputs of a recipe workflow. */
async function recipe(file: string) {
  const text = await Deno.readTextFile(
    new URL(`../../workflows/${file}`, import.meta.url),
  );
  const tag = text.match(/puddlerouterRecipe: '(.*)'$/m)?.[1];
  if (!tag) throw new Error(`${file} has no recipe tag`);
  const block = text.split(/^ {10}inputs:\n/m)[1] ?? "";
  const inputs = Object.fromEntries(
    [...block.matchAll(/^ {12}(\w+): (.+)$/gm)].map((m) => [m[1], m[2]]),
  );
  return { file, text, inputs, tag: JSON.parse(tag.replaceAll("''", "'")) };
}

Deno.test("each agreed phrase reaches exactly one recipe, with its inputs", async () => {
  const recipes = await Promise.all(RECIPES.map(recipe));
  const cases: Array<[string, Record<string, string>, string[]]> = [
    ["show the next 5 things in capture", { count: "${{ inputs.count }}" }, [
      "5",
    ]],
    ["show the next 3 things in capture?", { count: "${{ inputs.count }}" }, [
      "3",
    ]],
    ["show all things in capture", { all: "all" }, []],
    [
      "show all agreed things in capture.",
      { all: "all", status: "agreed" },
      [],
    ],
  ];
  for (const [phrase, inputs, captures] of cases) {
    const found = recipes.flatMap((r) => {
      const m = new RegExp(`^(?:${r.tag.pattern})$`, "i").exec(phrase);
      return m ? [{ ...r, captures: m.slice(1) }] : [];
    });
    assertEquals(found.length, 1, phrase);
    assertEquals(found[0].inputs, inputs, phrase);
    assertEquals(found[0].captures, captures, phrase);
  }
});

Deno.test("every recipe shows the whole text and the agreed empty answer", async () => {
  const recipes = await Promise.all(RECIPES.map(recipe));
  assertEquals(new Set(recipes.map((r) => r.tag.id)).size, 3);
  for (const { tag, text } of recipes) {
    assertEquals(tag.extension, "@puddleworks/capture-next");
    assertEquals(tag.dataName, "result");
    assertEquals(tag.template, "{text}");
    assertEquals(tag.each, {
      path: "items",
      line: "#{number} {status} {title}",
    });
    assertEquals(tag.empty, EMPTY);
    assertEquals(tag.source.version, 2);
    assertStringIncludes(text, "modelIdOrName: capture-next-model");
    assertStringIncludes(text, "methodName: run");
  }
});

Deno.test("AC1: a request Capture has not numbered yet is shown, not an error", async () => {
  const records = [
    { status: "agreed", title: "Imported", createdAt: "2026-11-02T00:00:00Z" },
    req(4, "agreed"),
    {
      number: null,
      status: "agreed",
      title: "Older import",
      createdAt: "2026-11-01T00:00:00Z",
    },
    req(2, "draft"),
  ];
  const result = await written(records, { ...DEFAULTS, all: "all" });
  assertEquals(result.items, [
    { number: 4, status: "agreed", title: "Request 4" },
    { number: null, status: "agreed", title: "Older import" },
    { number: null, status: "agreed", title: "Imported" },
    { number: 2, status: "draft", title: "Request 2" },
  ]);
  assertEquals(
    result.text,
    [
      "#4 agreed Request 4",
      "(no number yet) agreed Older import",
      "(no number yet) agreed Imported",
      "#2 draft Request 2",
    ].join("\n"),
  );
});

Deno.test("both commands share one deadline, inside the router's 10 s", async () => {
  const signals: Array<AbortSignal | undefined> = [];
  const swamp: Swamp = (args, signal) => {
    signals.push(signal);
    return Promise.resolve({
      code: 0,
      stdout: args[0] === "data" ? '{"results":[]}' : "{}",
      stderr: "",
    });
  };
  await run(DEFAULTS, SETTINGS, swamp);
  assertEquals(signals.length, 2);
  assertEquals(signals[0] instanceof AbortSignal, true);
  assertEquals(signals[0] === signals[1], true);
});
