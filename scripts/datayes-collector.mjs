import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url)).replace(/[\\/]$/, "");
const DATA_DIR = path.join(root, "data");
const DEFAULT_DATAYES_DIR = path.join(DATA_DIR, "research-inbox");

export function datayesDownloadDir(date = new Date()) {
  const stamp = [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0")
  ].join("");
  return path.join(process.env.RESEARCH_REPORT_IMPORT_DIR || DEFAULT_DATAYES_DIR, `datayes-${stamp}`);
}

export async function saveDatayesPdfPayload(payload = {}) {
  const rawData = String(payload.data || payload.base64 || "");
  if (!rawData) throw new Error("Missing PDF base64 data.");
  const filename = sanitizePdfFileName(payload.filename || payload.title || `datayes-${Date.now()}.pdf`);
  const buffer = Buffer.from(rawData.replace(/^data:application\/pdf;base64,/, ""), "base64");
  if (buffer.length < 1024) throw new Error("Downloaded PDF is too small.");
  const targetDir = datayesDownloadDir();
  await mkdir(targetDir, { recursive: true });
  const filePath = path.join(targetDir, filename);
  await writeFile(filePath, buffer);
  return {
    status: "saved",
    fileName: filename,
    filePath,
    size: buffer.length,
    metadata: payload.metadata || {}
  };
}

export function buildDatayesCollectorScript(options = {}) {
  const keywords = normalizeKeywords(options.keywords);
  const limit = Math.max(1, Math.min(30, Number(options.limit || 8)));
  const scrollRounds = Math.max(0, Math.min(12, Number(options.scrollRounds || 5)));
  const crawlDelayMs = Math.max(200, Math.min(3000, Number(options.crawlDelayMs || 900)));
  const endpoint = String(options.endpoint || "http://localhost:4173/api/datayes/receive-pdf");
  const finishEndpoint = String(options.finishEndpoint || endpoint.replace(/\/receive-pdf$/, "/finish"));
  return `(() => {
  const CONFIG = ${JSON.stringify({ keywords, limit, scrollRounds, crawlDelayMs, endpoint, finishEndpoint }, null, 2)};
  const log = (...args) => console.log("[LEAP Datayes]", ...args);
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const safeText = (node) => (node && node.innerText ? node.innerText : node && node.textContent ? node.textContent : "").replace(/\\s+/g, " ").trim();
  const encodePart = (value) => {
    const text = String(value || "");
    if (typeof encodeURIComponent === "function") return encodeURIComponent(text);
    return text.replace(/[^A-Za-z0-9_.~-]/g, (char) => "%" + char.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"));
  };
  const sanitizeName = (value) => String(value || "datayes-report")
    .replace(/[\\\\/:*?"<>|]/g, "_")
    .replace(/\\s+/g, " ")
    .trim()
    .slice(0, 140);
  function findReactFiber(node) {
    if (!node) return null;
    const key = Object.keys(node).find((item) => item.startsWith("__reactFiber") || item.startsWith("__reactInternalInstance"));
    return key ? node[key] : null;
  }
  function readReportProps(node) {
    const fiber = findReactFiber(node);
    const seen = new Set();
    const stack = fiber ? [fiber] : [];
    while (stack.length) {
      const item = stack.shift();
      if (!item || seen.has(item)) continue;
      seen.add(item);
      const props = item.memoizedProps || item.pendingProps || {};
      const id = props.reportId || props.reportID || props.id || props.report_id;
      const filename = props.filename || props.fileName || props.title || props.reportTitle;
      if (id) return { reportId: String(id), filename };
      if (item.return) stack.push(item.return);
      if (item.child) stack.push(item.child);
      if (item.sibling) stack.push(item.sibling);
    }
    return {};
  }
  function nearestCard(node) {
    let current = node;
    for (let depth = 0; current && depth < 8; depth += 1) {
      const text = safeText(current);
      if (text.length > 40 && /(\\d{4}-\\d{2}-\\d{2}|20\\d{2})/.test(text)
        && /下载|热度|页|证券|报告|研报/.test(text)) return current;
      current = current.parentElement;
    }
    return node.closest("tr,li,.ant-list-item,[class*=report],[class*=item]") || node.parentElement;
  }
  function idFromHref(href) {
    const text = String(href || "");
    const match = text.match(/\\/details\\/report\\/([A-Za-z0-9_-]+)/i)
      || text.match(/\\/externalReport\\/([A-Za-z0-9_-]+)/i)
      || text.match(/[?&]reportId=([A-Za-z0-9_-]+)/i);
    return match ? match[1] : "";
  }
  function isValidReportId(value) {
    return /^\\d{6,}$/.test(String(value || ""));
  }
  function collectEntries() {
    const entries = [];
    for (const link of Array.from(document.querySelectorAll('a[href*="/details/report/"], a[href*="/externalReport/"], a[href*="reportId="]'))) {
      const reportId = idFromHref(link.href);
      if (!isValidReportId(reportId)) continue;
      const card = nearestCard(link);
      const text = safeText(card);
      const date = (text.match(/\\d{4}-\\d{2}-\\d{2}/) || [""])[0];
      const title = safeText(link) || text.split(date || "  ")[0] || "datayes-report";
      const heatIndex = text.indexOf("\\u70ed\\u5ea6");
      const heatMatch = heatIndex >= 0 ? text.slice(heatIndex, heatIndex + 24).match(/[\\d.]+/) : null;
      const pageMatch = text.match(/(\\d+)\\s*[\\u9875pP]/);
      entries.push({
        reportId,
        title,
        date,
        text,
        heat: heatMatch ? Number(heatMatch[1]) : 0,
        pages: pageMatch ? Number(pageMatch[1]) : 0,
        source: "details-link"
      });
    }
    const downloadNodes = Array.from(document.querySelectorAll(".report-download, [class*=download], button, span, i"));
    for (const node of downloadNodes) {
      const props = readReportProps(node);
      if (!isValidReportId(props.reportId)) continue;
      const card = nearestCard(node);
      const text = safeText(card);
      const date = (text.match(/\\d{4}-\\d{2}-\\d{2}/) || [""])[0];
      const title = props.filename || text.split(date || "  ")[0] || "datayes-report";
      entries.push({ reportId: props.reportId, title, date, text, source: "download-react" });
    }
    const seen = new Set();
    return entries.filter((entry) => {
      if (!entry.reportId || seen.has(entry.reportId)) return false;
      seen.add(entry.reportId);
      const haystack = [entry.title, entry.text].join(" ").toLowerCase();
      return !CONFIG.keywords.length || CONFIG.keywords.some((keyword) => haystack.includes(String(keyword).toLowerCase()));
    }).slice(0, CONFIG.limit);
  }
  function reportContainers() {
    const candidates = Array.from(document.querySelectorAll('[class*=list], [class*=result], [class*=report], main, section, .ant-list, .ant-table-body'));
    return candidates
      .filter((node) => {
        const style = getComputedStyle(node);
        return /(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 80;
      })
      .slice(0, 6);
  }
  async function crawlVisibleResults() {
    const containers = reportContainers();
    let lastCount = 0;
    for (let round = 0; round < CONFIG.scrollRounds; round += 1) {
      const before = collectEntries().length;
      for (const container of containers) {
        container.scrollTop = container.scrollHeight;
      }
      window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
      await sleep(CONFIG.crawlDelayMs);
      await clickLoadMoreOnce();
      const after = collectEntries().length;
      log("crawl round", round + 1, "reports", after);
      if (after >= CONFIG.limit) break;
      if (after === lastCount && after === before) await sleep(CONFIG.crawlDelayMs);
      lastCount = after;
    }
  }
  async function clickLoadMoreOnce() {
    const nodes = Array.from(document.querySelectorAll("button, a, span, li"));
    const target = nodes.find((node) => {
      const text = safeText(node);
      if (!text || node.closest("[disabled], .disabled, [aria-disabled=true]")) return false;
      return /加载更多|更多|下一页|下页|Next|next/i.test(text);
    });
    if (!target) return false;
    try {
      target.click();
      await sleep(CONFIG.crawlDelayMs);
      return true;
    } catch (error) {
      log("load-more click failed", error.message);
      return false;
    }
  }
  async function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(String(reader.result).split(",")[1] || "");
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }
  async function fetchDownloadUrl(reportId) {
    const api = "https://gw.datayes.com/aladdin_adventure/web/externalReport/" + encodePart(reportId) + "/downloadUrl?type=download";
    const response = await fetch(api, { credentials: "include" });
    if (!response.ok) throw new Error("downloadUrl failed " + response.status);
    const json = await response.json();
    if (typeof json.data === "string") return json.data;
    if (typeof json.url === "string") return json.url;
    if (typeof json.result === "string") return json.result;
    const url = json?.data?.url || json?.data?.downloadUrl || json?.result?.url || json?.result?.downloadUrl || "";
    if (!url) console.warn("[LEAP Datayes] empty downloadUrl response", reportId, json);
    return url;
  }
  async function downloadOne(entry, index) {
    log("downloading", index + 1, entry.title, entry.reportId);
    const url = await fetchDownloadUrl(entry.reportId);
    if (!url) throw new Error("empty download url");
    const pdfResponse = await fetch(url, { credentials: "include" });
    if (!pdfResponse.ok) throw new Error("pdf fetch failed " + pdfResponse.status);
    const blob = await pdfResponse.blob();
    const base64 = await blobToBase64(blob);
    const filename = sanitizeName([entry.date, entry.title || entry.reportId].filter(Boolean).join("_")) + ".pdf";
    const saveResponse = await fetch(CONFIG.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename, data: base64, metadata: entry })
    });
    if (!saveResponse.ok) throw new Error("local save failed " + saveResponse.status + " " + await saveResponse.text());
    return saveResponse.json();
  }
  async function run() {
    log("crawler started", CONFIG);
    await crawlVisibleResults();
    const entries = collectEntries();
    log("matched reports", entries.length, entries);
    if (!entries.length) {
      alert("LEAP: No downloadable Datayes reports were detected on this page. Open a Datayes report search result page first.");
      return { status: "empty", entries: [] };
    }
    const saved = [];
    const failed = [];
    for (let i = 0; i < entries.length; i += 1) {
      try {
        saved.push(await downloadOne(entries[i], i));
      } catch (error) {
        failed.push({ entry: entries[i], error: error.message });
        console.error("[LEAP Datayes] failed", entries[i], error);
      }
      await sleep(600);
    }
    let analysis = null;
    if (saved.length && CONFIG.finishEndpoint) {
      try {
        const finishResponse = await fetch(CONFIG.finishEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ requireAi: true })
        });
        analysis = await finishResponse.json();
      } catch (error) {
        analysis = { error: error.message };
      }
    }
    const result = { status: "done", saved, failed, analysis };
    log("done", result);
    alert("LEAP: saved " + saved.length + " reports, failed " + failed.length + ". "
      + (analysis && !analysis.error ? "Local AI analysis has been triggered." : "AI analysis did not finish; run it manually in LEAP."));
    return result;
  }
  window.__LEAP_DATAYES_CRAWLER__ = { run, collectEntries, config: CONFIG };
  return run();
})();`;
}

function normalizeKeywords(value) {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  return String(value || "")
    .split(/[\s,，;；]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function sanitizePdfFileName(value) {
  const name = String(value || "datayes-report.pdf")
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
  return name.toLowerCase().endsWith(".pdf") ? name : `${name}.pdf`;
}
