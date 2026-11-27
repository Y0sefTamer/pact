// Regenerate the Pact client from the Anchor IDL.
//   pnpm --filter @pact/client generate
//
// Pipeline: target/idl/pact.json -> Codama nodes -> Kit-native TypeScript
// into src/generated. Never hand-write instruction builders.
//
// The output is Node-runnable TypeScript: `erasableSyntax` keeps enums as plain
// const objects and `importExtension: 'ts'` makes relative imports explicit, so
// `node scripts/devnet/*.ts` works with no build step (Node >= 22.6 type
// stripping) and bundlers still resolve the package normally.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rootNodeFromAnchor } from "@codama/nodes-from-anchor";
import { createFromRoot } from "codama";
import { renderVisitor } from "@codama/renderers-js";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");
const idlPath = path.join(repoRoot, "target/idl/pact.json");

if (!existsSync(idlPath)) {
  console.error(`Missing ${idlPath}. Run \`anchor build\` first.`);
  process.exit(1);
}

const idl = JSON.parse(readFileSync(idlPath, "utf8"));
const codama = createFromRoot(rootNodeFromAnchor(idl));

// Render into the package root: the renderer writes `src/generated` and syncs
// the dependency ranges of this package's package.json in place.
codama.accept(
  renderVisitor(here, {
    formatCode: false,
    erasableSyntax: true,
    importExtension: "ts",
    dependencyVersions: {
      "@solana/kit": "^8.6.0",
      "@solana/program-client-core": "^8.6.0",
    },
  }),
);

console.log(`Generated the Pact client from ${path.relative(repoRoot, idlPath)}`);
