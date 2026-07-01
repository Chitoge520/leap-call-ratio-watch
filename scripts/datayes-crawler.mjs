import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { saveDatayesPdfPayload } from "./datayes-collector.mjs";

const cookie = process.env.DATAYES_COOKIE || "";
const reportIds = parseReportIds(process.argv.slice(2));

if (!reportIds.length) {
  console.log(JSON.stringify({
    error: "Missing report ids.",
    usage: "node scripts/datayes-crawler.mjs 123456 234567",
    note: "Set DATAYES_COOKIE only when you have permission to download these reports."
  }, null, 2));
  process.exit(1);
}

if (!cookie) {
  console.log(JSON.stringify({
    error: "Missing DATAYES_COOKIE.",
    note: "The browser-page crawler is preferred because it uses your logged-in browser session without storing cookies."
  }, null, 2));
  process.exit(1);
}

const saved = [];
const failed = [];
for (const reportId of reportIds) {
  try {
    const item = await downloadReport(reportId);
    saved.push(item);
  } catch (error) {
    failed.push({ reportId, error: error.message });
  }
}

console.log(JSON.stringify({ status: "done", saved, failed }, null, 2));

async function downloadReport(reportId) {
  const downloadUrl = await fetchDownloadUrl(reportId);
  const pdfResponse = await fetch(downloadUrl, {
    headers: { cookie, "user-agent": "Mozilla/5.0" }
  });
  if (!pdfResponse.ok) throw new Error(`pdf download failed ${pdfResponse.status}`);
  const arrayBuffer = await pdfResponse.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const saved = await saveDatayesPdfPayload({
    filename: `${reportId}_${basename(new URL(downloadUrl).pathname || "datayes-report.pdf")}`,
    data: buffer.toString("base64"),
    metadata: { reportId, source: "datayes-cookie-crawler" }
  });
  return { reportId, ...saved };
}

async function fetchDownloadUrl(reportId) {
  const api = `https://gw.datayes.com/aladdin_adventure/web/externalReport/${encodeURIComponent(reportId)}/downloadUrl?type=download`;
  const response = await fetch(api, {
    headers: { cookie, "user-agent": "Mozilla/5.0", accept: "application/json,text/plain,*/*" }
  });
  if (!response.ok) throw new Error(`downloadUrl failed ${response.status}`);
  const json = await response.json();
  const url = typeof json.data === "string"
    ? json.data
    : json?.data?.url || json?.data?.downloadUrl || json?.result?.url || json?.result?.downloadUrl || json?.url || "";
  if (!url) throw new Error("downloadUrl response did not include a URL.");
  return url;
}

function parseReportIds(args) {
  const values = [];
  for (const arg of args) {
    if (arg.startsWith("@")) {
      const file = arg.slice(1);
      values.push(...readFileSync(file, "utf8").split(/[\s,;，；]+/));
    } else {
      values.push(...String(arg).split(/[\s,;，；]+/));
    }
  }
  return [...new Set(values.map((item) => item.trim()).filter((item) => /^\d{6,}$/.test(item)))];
}
