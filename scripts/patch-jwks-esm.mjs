import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let file;
try {
  file = require.resolve("jwks-rsa/src/utils.js");
} catch {
  process.exit(0);
}

const source = readFileSync(file, "utf8");
if (!source.includes("require('jose')") && !source.includes('require("jose")')) {
  process.exit(0);
}

const patched = source
  .replace(
    "const jose = require('jose');",
    `let joseModule;
async function joseApi() {
  joseModule ??= await import("jose");
  return joseModule;
}`,
  )
  .replace(
    "const key = await jose.importJWK({ ...jwk, ext: true }, resolveAlg(jwk));",
    `const jose = await joseApi();
      const key = await jose.importJWK({ ...jwk, ext: true }, resolveAlg(jwk));`,
  );

if (patched === source || patched.includes("require('jose')")) {
  console.error("The jwks-rsa jose patch did not apply.");
  process.exit(1);
}

writeFileSync(file, patched);
