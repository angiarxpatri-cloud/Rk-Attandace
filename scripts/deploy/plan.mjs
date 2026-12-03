const target = process.env.DEPLOY_TARGET?.trim();
const execute = process.env.DEPLOY_EXECUTE === "1";

if (!target) {
  console.log(JSON.stringify({
    mode: "plan",
    executed: false,
    reason: "Set DEPLOY_TARGET to an explicit name. Production is not the default.",
  }, null, 2));
  process.exit(0);
}

if (target === "production" || execute) {
  console.error("This script does not deploy. A live release needs a separate approval and is not performed here.");
  process.exit(2);
}

console.log(JSON.stringify({
  mode: "plan",
  target,
  executed: false,
  steps: [
    "Confirm the git commit that will ship",
    "Confirm a verified backup identifier",
    "npm ci",
    "npx tsc --noEmit",
    "npm test",
    "npx next build",
    "Start the build with npm start on the approved local port",
    "Open /api/health and /login",
    "Do not change DNS, firewall rules, or Firebase until that approval is separate",
  ],
}, null, 2));
