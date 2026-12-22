/**
 * @puddleworks/capture-next — Recipe wanted: show the next 5 things in capture
 *
 * Answer which open Capture requests are next, furthest along first, or list all open or all agreed ones, read-only and without calling a model.
 *
 * Output: One line per request: #number status title, ordered agreed, ready_for_agreement, discussing, draft, then lowest number first (a request Capture has not numbered yet comes after the numbered ones, oldest first); or Nothing is waiting in Capture.
 *
 * Out of scope:
 * - Changing any request
 * - Priorities or owners other than status (Capture has no priority field)
 * - Totals by status (see #146)
 *
 * @module
 */
import { z } from "npm:zod@4.6.7";

/** Settings fixed once per model instance by the builder, not the person running it. */
export const GlobalArgsSchema = z.object({
  captureRepoDir: z.string().min(1).describe(
    "Path of the swamp repo that runs Capture.",
  ),
});
/** The settings, as the run method receives them. */
export type GlobalArgs = z.infer<typeof GlobalArgsSchema>;

/** Arguments for `run` — one per specification input. */
export const RunArgsSchema = z.object({
  count: z.number().int().default(5).describe(
    "How many of the next requests to show, from 1 to 20; ignored when all is set.",
  ),
  all: z.string().default("").describe(
    "The word all to list every matching request with no limit; empty to show count of them.",
  ),
  status: z.string().default("").describe(
    "The word agreed to list only agreed requests; empty for every open status.",
  ),
});
/** The inputs of one run. */
export type RunArgs = z.infer<typeof RunArgsSchema>;

/** One request in the answer. */
export const ItemSchema = z.object({
  /** Null for a request Capture has not given a number yet. */
  number: z.number().int().nullable(),
  status: z.enum(["agreed", "ready_for_agreement", "discussing", "draft"]),
  title: z.string(),
});
/** One request in the answer. */
export type Item = z.infer<typeof ItemSchema>;

/**
 * One run's result. One line per request: #number status title, ordered agreed, ready_for_agreement, discussing, draft, then lowest number first; or Nothing is waiting in Capture.
 */
export const ResultSchema = z.object({
  args: RunArgsSchema,
  items: z.array(ItemSchema),
  text: z.string(),
  ranAt: z.iso.datetime(),
});
/** One run's result, as written to the result resource. */
export type Result = z.infer<typeof ResultSchema>;

/** Runs one swamp command, given its arguments, stopping when `signal` aborts. */
export type Swamp = (
  args: string[],
  signal?: AbortSignal,
) => Promise<{ code: number; stdout: string; stderr: string }>;

/** Open statuses, furthest along first: the order of the answer. */
const OPEN = ItemSchema.shape.status.options;

/** The answer when no open request matches. */
const EMPTY = "Nothing is waiting in Capture.";

const QUERY = 'modelName == "capture" && isLatest && specName == "request"';

/**
 * The router gives a recipe 10 s, so the whole run, both commands together,
 * stops before that.
 */
const TIMEOUT_MS = 8000;

const realSwamp: Swamp = async (args, signal) => {
  // swamp-quality-ignore deno-command: reading Capture with the swamp CLI is how this app works; arguments are passed as an array, never through a shell
  const out = await new Deno.Command("swamp", {
    args,
    stdin: "null",
    stdout: "piped",
    stderr: "piped",
    signal,
  }).output();
  const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
  return {
    code: out.code,
    stdout: decode(out.stdout),
    stderr: decode(out.stderr),
  };
};

/**
 * A request as Capture stores it. Requests saved before Capture numbered them,
 * and imported ones, have no number until Capture next numbers them.
 */
const RecordSchema = z.object({
  number: z.number().int().nullable().default(null),
  status: z.string(),
  title: z.string(),
  createdAt: z.string().default(""),
});

function check({ count, all, status }: RunArgs): void {
  if (all !== "" && all !== "all") {
    throw new Error("all must be empty or the word all");
  }
  if (status !== "" && status !== "agreed") {
    throw new Error("status must be empty or the word agreed");
  }
  if (all === "" && (count < 1 || count > 20)) {
    throw new Error("count must be from 1 to 20");
  }
}

/** Every request Capture holds, read without writing anything to it. */
async function requests(dir: string, swamp: Swamp) {
  const deadline = AbortSignal.timeout(TIMEOUT_MS);
  const read = await swamp([
    "data",
    "query",
    QUERY,
    "--repo-dir",
    dir,
    "--select",
    "content",
    "--json",
  ], deadline);
  if (read.code !== 0) {
    throw new Error(
      `Could not read Capture in ${dir}: ${read.stderr.slice(0, 300)}`,
    );
  }
  let records: Array<z.infer<typeof RecordSchema>>;
  try {
    records = z.object({ results: z.array(RecordSchema) })
      .parse(JSON.parse(read.stdout)).results;
  } catch {
    throw new Error(`Capture in ${dir} gave requests that can't be read`);
  }
  // No records could be a new Capture, or the wrong folder.
  if (records.length === 0) {
    const found = await swamp([
      "behavior",
      "get",
      "capture",
      "--repo-dir",
      dir,
      "--json",
    ], deadline);
    if (found.code !== 0) throw new Error(`There is no Capture in ${dir}`);
  }
  return records;
}

/** A title on one line, with no terminal control characters. */
function oneLine(title: string): string {
  // deno-lint-ignore no-control-regex
  return title.replace(/[\s\u0000-\u001f\u007f-\u009f]+/g, " ").trim();
}

/**
 * Answer which open Capture requests are next, furthest along first, or list all open or all agreed ones, read-only and without calling a model.
 */
export async function run(
  args: RunArgs,
  settings: GlobalArgs,
  swamp: Swamp = realSwamp,
): Promise<Item[]> {
  check(args);
  const wanted: readonly string[] = args.status ? [args.status] : OPEN;
  const records = (await requests(settings.captureRepoDir, swamp))
    .filter((r) => wanted.includes(r.status))
    .sort((a, b) =>
      OPEN.indexOf(a.status as Item["status"]) -
        OPEN.indexOf(b.status as Item["status"]) ||
      // Numbered first, lowest first; then unnumbered, oldest first, which is
      // the order Capture will number them in.
      (a.number ?? Infinity) - (b.number ?? Infinity) ||
      a.createdAt.localeCompare(b.createdAt)
    );
  const items = records.map((r) => ({
    number: r.number,
    status: r.status as Item["status"],
    title: oneLine(r.title),
  }));
  return args.all ? items : items.slice(0, args.count);
}

/** One line per request, or the empty answer. */
function answer(items: Item[]): string {
  return items.map((i) =>
    `${
      i.number === null ? "(no number yet)" : `#${i.number}`
    } ${i.status} ${i.title}`
  ).join("\n") || EMPTY;
}

/** What the run method calls. Tests swap `run` here to check the wiring without the real behaviour. */
export const behaviour = { run };

interface MethodContext {
  globalArgs: GlobalArgs;
  writeResource: (
    specName: string,
    name: string,
    data: Record<string, unknown>,
  ) => Promise<{ name: string }>;
}

/** The `@puddleworks/capture-next` model: one `run` method that writes one result. */
export const model = {
  type: "@puddleworks/capture-next",
  version: "2026.12.22.1",
  globalArguments: GlobalArgsSchema,
  resources: {
    result: {
      description:
        "One line per request: #number status title, ordered agreed, ready_for_agreement, discussing, draft, then lowest number first; or Nothing is waiting in Capture.",
      schema: ResultSchema,
      lifetime: "infinite" as const,
      garbageCollection: 20,
    },
  },
  methods: {
    run: {
      description:
        "Answer which open Capture requests are next, furthest along first, or list all open or all agreed ones, read-only and without calling a model.",
      arguments: RunArgsSchema,
      execute: async (args: RunArgs, context: MethodContext) => {
        const items = await behaviour.run(args, context.globalArgs);
        const result: Result = {
          args,
          items,
          text: answer(items),
          ranAt: new Date().toISOString(),
        };
        const handle = await context.writeResource("result", "result", result);
        return { dataHandles: [handle] };
      },
    },
  },
};
