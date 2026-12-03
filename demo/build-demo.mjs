// Copy the self-contained demo page to dist/ and docs/ (GitHub Pages).
// The page replays recorded local-chain receipts and states the testnet
// deployment status plainly. After the HSK testnet run (run-testnet.sh),
// regenerate the page with live contract config and explorer links.

import { copyFileSync, mkdirSync } from "node:fs";

const src = new URL("./index.html", import.meta.url).pathname;
mkdirSync(new URL("./dist/", import.meta.url).pathname, { recursive: true });
mkdirSync(new URL("../docs/", import.meta.url).pathname, { recursive: true });
copyFileSync(src, new URL("./dist/index.html", import.meta.url).pathname);
copyFileSync(src, new URL("../docs/index.html", import.meta.url).pathname);
console.log("wrote demo/dist/index.html and docs/index.html");
