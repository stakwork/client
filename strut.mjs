// This package's checks, run against a stakwork/strut checkout (STRUT_DIR,
// default ../strut, with its install and kit/node_modules) and, for the
// two-box test, a stakwork/stakwork checkout (STAKWORK_DIR, default
// ../stakwork), the package on Stakwork's box:
//
//   STRUT_DIR=../strut STAKWORK_DIR=../stakwork npm test
//   STRUT_DIR=../strut npm run typecheck
//
// `test` runs client.test.ts under node with strut's tsx, the kit's modules
// resolved from strut's sources. `typecheck` checks the apps against the
// kit, each app's src first for @/, then strut/views', then the kit's; bare
// packages from the kit's install. The box's build (esbuild) checks no types.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const STRUT = resolve(process.env.STRUT_DIR ?? "../strut");
const HERE = resolve(".");
const kit = (path) => [join(STRUT, "kit/src", path)];
const KIT_PATHS = {
  "@strut/kit": kit("index.ts"),
  "@strut/kit/folds": kit("folds/index.ts"),
  "@strut/kit/wallet": kit("wallet/index.ts"),
  "@strut/kit/channels": kit("channels/index.ts"),
  "@strut/kit/visitor": kit("visitor/index.ts"),
};
const APPS = readdirSync(join(HERE, "apps"), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

const typecheck = (app) => ({
  extends: join(STRUT, "kit/tsconfig.json"),
  compilerOptions: {
    noEmit: true,
    types: [],
    paths: {
      ...KIT_PATHS,
      "strut/views": [join(STRUT, "src/apps/views/src/index.ts")],
      "strut/views/*": [join(STRUT, "src/apps/views/src/*")],
      "@/*": [join(HERE, "apps", app, "src/*"), join(STRUT, "src/apps/views/src/*"), join(STRUT, "kit/src/*")],
      "*": [join(STRUT, "kit/node_modules/@types/*"), join(STRUT, "kit/node_modules/*")],
    },
  },
  include: [join(HERE, "apps", app, "src/**/*"), join(STRUT, "src/apps/views/src/*.d.ts")],
  exclude: [join(HERE, "apps", app, "src/**/*.test.ts")],
});

const command = process.argv[2];
if (command !== "test" && command !== "typecheck") {
  console.error("usage: node strut.mjs test | typecheck");
  process.exit(2);
}
const dir = mkdtempSync(join(tmpdir(), "stakwork-client-"));
let status = 0;
try {
  if (command === "test") {
    const tsconfig = join(dir, "tsconfig.json");
    writeFileSync(tsconfig, JSON.stringify({ compilerOptions: { paths: KIT_PATHS } }, null, 2));
    const r = spawnSync(process.execPath, ["--import", join(STRUT, "node_modules/tsx/dist/esm/index.mjs"), "--test", "--test-concurrency=1", "client.test.ts"], {
      stdio: "inherit",
      env: { ...process.env, TSX_TSCONFIG_PATH: tsconfig },
    });
    status = r.status ?? 1;
  } else {
    for (const app of APPS) {
      const tsconfig = join(dir, `tsconfig.${app}.json`);
      writeFileSync(tsconfig, JSON.stringify(typecheck(app), null, 2));
      const r = spawnSync(process.execPath, [join(STRUT, "kit/node_modules/typescript/bin/tsc"), "-p", tsconfig], { stdio: "inherit" });
      if (r.status !== 0) status = r.status ?? 1;
      else console.log(`apps/${app}: types check`);
    }
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
process.exit(status);
