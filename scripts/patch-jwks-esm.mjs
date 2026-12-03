import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

function resolve(subpath) {
  try {
    return require.resolve(subpath);
  } catch {
    return "";
  }
}

function patchUtils(file) {
  if (!file) return;
  const source = readFileSync(file, "utf8");
  if (!source.includes("require('jose')") && !source.includes('require("jose")')) return;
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
    console.error("The jwks-rsa utils patch did not apply.");
    process.exit(1);
  }
  writeFileSync(file, patched);
}

function patchPassport(file) {
  if (!file) return;
  const source = readFileSync(file, "utf8");
  if (!source.includes("require('jose')") && !source.includes('require("jose")')) return;
  const patched = source
    .replace("const jose = require('jose');\n", "")
    .replace(
      `  return function secretProvider(req, rawJwtToken, cb) {
    let decoded;
    try {
      decoded = {
        payload: jose.decodeJwt(rawJwtToken),
        header: jose.decodeProtectedHeader(rawJwtToken)
      };
    } catch (err) {
      decoded = null;
    }

    if (!decoded || !supportedAlg.includes(decoded.header.alg)) {
      return cb(null, null);
    }

    client.getSigningKey(decoded.header.kid)
      .then(key => {
        cb(null, key.publicKey || key.rsaPublicKey);
      }).catch(err => {
        onError(err, (newError) => cb(newError, null));
      });
  };`,
      `  return function secretProvider(req, rawJwtToken, cb) {
    import("jose").then((jose) => {
      let decoded;
      try {
        decoded = {
          payload: jose.decodeJwt(rawJwtToken),
          header: jose.decodeProtectedHeader(rawJwtToken)
        };
      } catch (err) {
        decoded = null;
      }

      if (!decoded || !supportedAlg.includes(decoded.header.alg)) {
        return cb(null, null);
      }

      client.getSigningKey(decoded.header.kid)
        .then(key => {
          cb(null, key.publicKey || key.rsaPublicKey);
        }).catch(err => {
          onError(err, (newError) => cb(newError, null));
        });
    }).catch((err) => cb(err));
  };`,
    );
  if (patched === source || patched.includes("require('jose')")) {
    console.error("The jwks-rsa passport patch did not apply.");
    process.exit(1);
  }
  writeFileSync(file, patched);
}

patchUtils(resolve("jwks-rsa/src/utils.js"));
patchPassport(resolve("jwks-rsa/src/integrations/passport.js"));
