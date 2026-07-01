import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { importResearchReportsFromDirectory, loadDotenv } from "./research-core.mjs";

const root = fileURLToPath(new URL("../", import.meta.url)).replace(/[\\/]$/, "");

export async function runDatayesPythonCrawler(options = {}) {
  loadDotenv(path.join(root, ".env"));
  const crawler = await runPython(options);
  const imported = await importResearchReportsFromDirectory({ directory: crawler.downloadDir });
  return {
    status: "imported",
    message: `Python 爬虫下载 ${crawler.saved.length} 篇，MySQL 入库 ${imported.imported} 篇。`,
    crawler,
    imported,
  };
}

function runPython(options) {
  const python = process.env.PYTHON_BIN || "python";
  const script = path.join(root, "scripts", "datayes_crawler.py");
  return new Promise((resolve, reject) => {
    const child = spawn(python, [script], {
      cwd: root,
      env: { ...process.env, PYTHONUTF8: "1", PYTHONIOENCODING: "utf-8" },
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", (code) => {
      let payload = null;
      try {
        payload = JSON.parse(stdout.trim());
      } catch {
        // The error below includes stderr without exposing configured credentials.
      }
      if (code !== 0 || !payload || payload.status === "error") {
        reject(new Error(payload?.error || stderr.trim() || `Datayes Python crawler exited with code ${code}`));
        return;
      }
      resolve(payload);
    });
    child.stdin.end(JSON.stringify(options));
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const options = JSON.parse(process.argv[2] || "{}");
  runDatayesPythonCrawler(options)
    .then((result) => console.log(JSON.stringify(result, null, 2)))
    .catch((error) => {
      console.error(JSON.stringify({ error: error.message }, null, 2));
      process.exitCode = 1;
    });
}
