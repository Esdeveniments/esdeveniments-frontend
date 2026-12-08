// Self-host the MCP Apps browser bundle (same idea as the MapLibre worker):
// copy it from node_modules into a versioned folder under /static, so the
// event cards load it from our own origin.
import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { devDependencies } = require(path.join(__dirname, "..", "package.json"));
const version = devDependencies["@modelcontextprotocol/ext-apps"];
const staticDir = path.join(__dirname, "..", "public", "static");
const dirName = `ext-apps-v${version}`;

fs.mkdirSync(staticDir, { recursive: true });
for (const entry of fs.readdirSync(staticDir)) {
  if (entry.startsWith("ext-apps-v") && entry !== dirName) {
    fs.rmSync(path.join(staticDir, entry), { recursive: true, force: true });
  }
}
fs.mkdirSync(path.join(staticDir, dirName), { recursive: true });
fs.copyFileSync(
  require.resolve("@modelcontextprotocol/ext-apps/app-with-deps"),
  path.join(staticDir, dirName, "app-with-deps.js")
);
console.log(`✅ MCP Apps bundle copied to /static/${dirName}/`);
