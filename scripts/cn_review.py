import json
import hashlib
import math
import os
import statistics
import time
import urllib.error
import urllib.request
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

import tushare as ts


ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
REPORTS_DIR = ROOT / "reports"
CACHE_DIR = DATA_DIR / "tushare-cache"
BASIC_CACHE_PATH = DATA_DIR / "tushare-stock-basic.json"
PUBLIC_BASIC_CACHE_PATH = DATA_DIR / "public-cn-stock-basic.json"
TUSHARE_URL = "https://api.tushare.pro"
EASTMONEY_STOCK_LIST_URL = (
    "https://push2.eastmoney.com/api/qt/clist/get?"
    "pn={page}&pz=50&po=1&np=1&ut=bd1d9ddb04089700cf9c27f6f7426281&fltt=2&invt=2&fid=f3&"
    "fs={fs}&fields=f12,f14,f13,f100"
)
EASTMONEY_STOCK_LIST_FS = [
    "m:0%2Bt:6,m:0%2Bt:80",
    "m:1%2Bt:2,m:1%2Bt:23",
]

INDEX_CODES = [
    ("000001.SH", "上证指数"),
    ("000300.SH", "沪深300"),
    ("000905.SH", "中证500"),
    ("000852.SH", "中证1000"),
    ("399001.SZ", "深证成指"),
    ("399006.SZ", "创业板指"),
]

THEME_KEYWORDS = {
    "AI/算力": ["软件", "互联网", "人工智能", "数据", "通信", "计算机", "信息", "科技"],
    "半导体": ["半导体", "芯片", "集成电路", "电子", "光电", "元件"],
    "新能源": ["电池", "锂", "光伏", "储能", "风电", "太阳能", "新能源"],
    "机器人/高端制造": ["机器人", "自动化", "精密", "工业机械", "专用机械", "设备", "机床"],
    "消费": ["食品", "饮料", "白酒", "旅游", "酒店", "家居", "零售", "服饰"],
    "医药": ["医药", "生物", "医疗", "药业", "制药", "健康"],
    "金融地产": ["银行", "证券", "保险", "地产", "金融", "信托"],
    "资源周期": ["煤炭", "钢铁", "有色", "矿", "石油", "化工", "黄金", "稀土"],
    "军工": ["军工", "航天", "航空", "兵器", "船舶", "卫星"],
}
INDEX_CODES = [
    ("000001.SH", "上证指数", "沪市主板"),
    ("399001.SZ", "深证成指", "深市综合"),
    ("399006.SZ", "创业板指", "成长风格"),
    ("000688.SH", "科创50", "硬科技"),
    ("000300.SH", "沪深300", "大盘核心"),
    ("000905.SH", "中证500", "中盘成长"),
    ("000852.SH", "中证1000", "小盘弹性"),
    ("899050.BJ", "北证50", "北交所"),
]


def emit_progress(progress, stage, message=None):
    if os.getenv("CN_REVIEW_PROGRESS") != "1":
        return
    payload = {
        "progress": progress,
        "stage": stage,
        "message": message or stage,
        "ts": datetime.now(timezone.utc).isoformat(),
    }
    print("__CN_REVIEW_PROGRESS__" + json.dumps(payload, ensure_ascii=False), flush=True)


def main():
    load_dotenv(ROOT / ".env")
    emit_progress(2, "初始化脚本", "正在读取配置和初始化目录")
    DATA_DIR.mkdir(exist_ok=True)
    REPORTS_DIR.mkdir(exist_ok=True)
    CACHE_DIR.mkdir(exist_ok=True)

    token = os.getenv("TUSHARE_TOKEN") or os.getenv("TS_TOKEN")
    if not token:
        raise SystemExit("Missing TUSHARE_TOKEN. Add it to .env, then run: npm run review:cn")

    client = TushareClient(token)
    max_stocks = int(os.getenv("CN_REVIEW_MAX_STOCKS", "5000"))
    emit_progress(8, "确定交易日", "正在调用 Tushare trade_cal 判断最近交易日")
    trade_date = os.getenv("CN_REVIEW_TRADE_DATE") or latest_trade_date(client)

    emit_progress(18, "拉取日行情", f"正在调用 Tushare daily，交易日 {trade_date}")
    daily_rows = fetch_daily_rows(client, trade_date)
    emit_progress(34, "拉取股票基础信息", "正在调用 Tushare stock_basic 或读取本地缓存")
    basics = fetch_stock_basic(client, max_stocks)
    if not basics:
        basics = build_basic_rows_from_daily(daily_rows, max_stocks)
    emit_progress(48, "拉取估值数据", "正在调用 Tushare daily_basic")
    daily_basic = fetch_daily_basic(client, trade_date)
    emit_progress(58, "合并个股数据", "正在合并行情、基础信息和估值字段")
    rows = merge_stock_rows(basics, daily_rows, daily_basic)
    rows = [row for row in rows if row["lastPrice"] > 0 or row["turnover"] > 0 or row["volume"] > 0]

    emit_progress(66, "拉取指数数据", "正在调用 Tushare index_daily")
    indices = fetch_indices(client, trade_date)
    generated_at = datetime.now(timezone.utc).isoformat()
    emit_progress(72, "构建市场复盘", "正在计算市场宽度、主题热度和指数结构")
    report = build_review(generated_at, trade_date, rows, indices, max_stocks)
    if os.getenv("CN_REVIEW_SKIP_STRATEGY", "0") == "1":
        report["strategyCandidates"] = []
    else:
        emit_progress(80, "生成策略候选", "正在计算个股因子、技术状态和候选榜")
        report["strategyCandidates"] = build_strategy_candidates(report, rows, client, trade_date)
    report["summary"]["strategyTechnicalCoverage"] = len(
        [row for row in report["strategyCandidates"] if row.get("technical", {}).get("historyRows", 0) >= 20]
    )

    date_stamp = trade_date_to_iso(trade_date)
    emit_progress(88, "生成报告文件", "正在生成 JSON、Markdown 和 HTML 文件")
    markdown = build_markdown(report)
    html = build_html(markdown)
    (DATA_DIR / "latest-cn-review.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    (REPORTS_DIR / f"{date_stamp}-cn-market-review.md").write_text(markdown, encoding="utf-8")
    (REPORTS_DIR / f"{date_stamp}-cn-market-review.html").write_text(html, encoding="utf-8")
    emit_progress(90, "Tushare 脚本完成", f"已生成 {len(rows)} 只股票的复盘数据")
    print(f"A-share review generated with Tushare: {len(rows)} stocks, trade_date={trade_date}.")


class TushareClient:
    def __init__(self, token):
        self.token = token
        self.url = os.getenv("TUSHARE_URL", TUSHARE_URL)
        self.sleep_ms = int(os.getenv("TUSHARE_SLEEP_MS", "250"))
        self.retries = max(1, int(os.getenv("TUSHARE_RETRIES", "3")))
        self.retry_delay_ms = int(os.getenv("TUSHARE_RETRY_DELAY_MS", "1500"))
        self.timeout_seconds = max(3, int(os.getenv("TUSHARE_TIMEOUT_SECONDS", "12")))
        CACHE_DIR.mkdir(exist_ok=True)
        self.pro = ts.pro_api(token)
        self.pro._DataApi__http_url = self.url
        self.pro._DataApi__timeout = self.timeout_seconds

    def query(self, api_name, params=None, fields=""):
        params = params or {}
        cache_payload = {
            "api_name": api_name,
            "params": params,
            "fields": fields,
        }
        last_error = None
        for attempt in range(1, self.retries + 1):
            try:
                df = self.pro.query(api_name, fields=fields, **params)
                break
            except Exception as exc:
                last_error = exc
                if attempt >= self.retries:
                    cached = read_tushare_cache(api_name, cache_payload)
                    if cached is not None:
                        print(f"{api_name} using cached response after Tushare SDK error: {exc}")
                        return cached
                    raise RuntimeError(f"Tushare SDK request failed for {api_name}: {exc}") from exc
                time.sleep(self.retry_delay_ms / 1000 * attempt)
        else:
            raise RuntimeError(f"Tushare SDK request failed for {api_name}: {last_error}")

        rows = df.to_dict("records") if df is not None else []
        write_tushare_cache(api_name, cache_payload, rows)
        if self.sleep_ms > 0:
            time.sleep(self.sleep_ms / 1000)
        return rows


def latest_trade_date(client):
    end = datetime.now().strftime("%Y%m%d")
    start = (datetime.now() - timedelta(days=14)).strftime("%Y%m%d")
    rows = client.query(
        "trade_cal",
        {"exchange": "SSE", "start_date": start, "end_date": end, "is_open": "1"},
        "cal_date,is_open",
    )
    dates = sorted([str(row.get("cal_date")) for row in rows if str(row.get("is_open")) in ("1", "1.0")])
    if not dates:
        raise RuntimeError("Tushare trade_cal returned no open trading day in the last 14 days.")
    return dates[-1]


def fetch_stock_basic(client, max_stocks):
    try:
        rows = client.query(
            "stock_basic",
            {"exchange": "", "list_status": "L"},
            "ts_code,symbol,name,area,industry,market,list_date",
        )
        write_stock_basic_cache(rows)
    except RuntimeError as exc:
        print(f"stock_basic skipped: {exc}")
        rows = read_stock_basic_cache()
        if not rows:
            rows = fetch_public_stock_basic_fallback()
    filtered = [
        row
        for row in rows
        if is_mainland_common_stock(str(row.get("ts_code") or ""), str(row.get("name") or ""))
    ]
    filtered.sort(key=lambda row: str(row.get("ts_code") or ""))
    return filtered[:max_stocks]


def fetch_public_stock_basic_fallback():
    cached = read_public_stock_basic_cache()
    if len(cached) >= 4000:
        return cached

    rows = []
    for fs in EASTMONEY_STOCK_LIST_FS:
        total = None
        page_rows = []
        page = 1
        while total is None or len(page_rows) < total:
            try:
                request = urllib.request.Request(
                    EASTMONEY_STOCK_LIST_URL.format(page=page, fs=fs),
                    headers={
                        "User-Agent": "Mozilla/5.0",
                        "Referer": "https://quote.eastmoney.com/",
                    },
                    method="GET",
                )
                with urllib.request.urlopen(request, timeout=45) as response:
                    body = json.loads(response.read().decode("utf-8"))
            except (urllib.error.URLError, json.JSONDecodeError, OSError) as exc:
                print(f"public stock_basic fallback skipped: {exc}")
                if rows:
                    write_public_stock_basic_cache(rows)
                return cached or rows

            data = body.get("data") or {}
            items = data.get("diff") or []
            total = int(data.get("total") or len(page_rows) + len(items))
            if not items:
                break
            page_rows.extend(items)
            page += 1
            time.sleep(0.05)

        for item in page_rows:
            raw_code = str(item.get("f12") or "").strip()
            suffix = cn_suffix_for_symbol(raw_code)
            if not raw_code or not suffix:
                continue
            rows.append(
                {
                    "ts_code": f"{raw_code}.{suffix}",
                    "symbol": raw_code,
                    "name": str(item.get("f14") or raw_code),
                    "area": "",
                    "industry": str(item.get("f100") or ""),
                    "market": "",
                    "list_date": "",
                }
            )
    rows = normalize_public_basic_rows(rows)
    write_public_stock_basic_cache(rows)
    return rows


def build_basic_rows_from_daily(daily_rows, max_stocks):
    basic_cache = read_stock_basic_cache() or read_public_stock_basic_cache()
    cached = {
        str(row.get("ts_code") or ""): row
        for row in basic_cache
        if row.get("ts_code")
    }
    rows = []
    for code in sorted(daily_rows.keys()):
        cached_row = cached.get(code, {})
        name = str(cached_row.get("name") or code)
        if is_mainland_common_stock(code, name):
            rows.append(
                {
                    "ts_code": code,
                    "symbol": cached_row.get("symbol") or code.split(".", 1)[0],
                    "name": name,
                    "area": cached_row.get("area") or "",
                    "industry": cached_row.get("industry") or "",
                    "market": cached_row.get("market") or "",
                    "list_date": cached_row.get("list_date") or "",
                }
            )
    return rows[:max_stocks]


def fetch_daily_rows(client, trade_date):
    return index_by_code(
        client.query(
            "daily",
            {"trade_date": trade_date},
            "ts_code,trade_date,open,high,low,close,pre_close,change,pct_chg,vol,amount",
        )
    )


def fetch_daily_basic(client, trade_date):
    try:
        return index_by_code(
            client.query(
                "daily_basic",
                {"trade_date": trade_date},
                "ts_code,turnover_rate,turnover_rate_f,volume_ratio,pe,pe_ttm,pb,ps,ps_ttm,dv_ttm,total_mv,circ_mv",
            )
        )
    except RuntimeError as exc:
        print(f"daily_basic skipped: {exc}")
        return {}


def fetch_recent_trade_dates(client, end_date, count):
    start = (datetime.strptime(str(end_date), "%Y%m%d") - timedelta(days=30)).strftime("%Y%m%d")
    rows = client.query(
        "trade_cal",
        {"exchange": "SSE", "start_date": start, "end_date": str(end_date), "is_open": "1"},
        "cal_date,is_open",
    )
    dates = sorted([str(row.get("cal_date")) for row in rows if str(row.get("is_open")) in ("1", "1.0")])
    return dates[-count:]


def fetch_volume_breakout_rows(client, trade_date, liquid_rows, breakout_min):
    if not client or not trade_date:
        return []
    try:
        dates = fetch_recent_trade_dates(client, trade_date, 6)
        if len(dates) < 6:
            return []
        daily_by_date = {date: fetch_daily_rows(client, date) for date in dates}
    except RuntimeError as exc:
        print(f"volume breakout batch skipped: {exc}")
        return []

    result = []
    for row in liquid_rows:
        code = row.get("code")
        if not code:
            continue
        vols = [pick_number(daily_by_date.get(date, {}).get(code, {}), "vol") for date in dates]
        if len(vols) < 6 or vols[-1] <= 0:
            continue
        avg5 = average(vols[:-1])
        if avg5 <= 0:
            continue
        ratio = vols[-1] / avg5
        if ratio < breakout_min:
            continue
        row["volumeRatio5"] = round(ratio, 2)
        row["volumeBreakoutDate"] = dates[-1]
        row["volumeBreakoutLatest"] = round(vols[-1], 2)
        row["volumeBreakoutAvg5"] = round(avg5, 2)
        result.append(row)
    return sorted(result, key=lambda item: (item.get("volumeRatio5", 0), item.get("turnover", 0)), reverse=True)


def fetch_indices(client, trade_date):
    result = []
    for item in INDEX_CODES:
        code, name = item[0], item[1]
        style = item[2] if len(item) > 2 else ""
        try:
            rows = client.query(
                "index_daily",
                {"ts_code": code, "trade_date": trade_date},
                "ts_code,trade_date,open,high,low,close,pre_close,change,pct_chg,vol,amount",
            )
        except RuntimeError as exc:
            print(f"index_daily skipped for {code}: {exc}")
            rows = []
        if not rows:
            result.append({
                "code": code,
                "name": name,
                "style": style,
                "lastPrice": 0,
                "changeRate": 0,
                "turnover": 0,
                "volume": 0,
                "dataStatus": "missing",
            })
            continue
        raw = rows[0]
        result.append(
            {
                "code": code,
                "name": name,
                "style": style,
                "lastPrice": pick_number(raw, "close"),
                "change": pick_number(raw, "change"),
                "changeRate": pick_number(raw, "pct_chg"),
                "turnover": pick_number(raw, "amount") * 1000,
                "volume": pick_number(raw, "vol") * 100,
                "open": pick_number(raw, "open"),
                "high": pick_number(raw, "high"),
                "low": pick_number(raw, "low"),
                "prevClose": pick_number(raw, "pre_close"),
                "dataStatus": "ok",
            }
        )
    return result


def merge_stock_rows(basics, daily_rows, daily_basic):
    rows = []
    for basic in basics:
        code = str(basic.get("ts_code") or "")
        daily = daily_rows.get(code)
        if not daily:
            continue
        valuation = daily_basic.get(code, {})
        name = str(basic.get("name") or code)
        industry = str(basic.get("industry") or "")
        rows.append(
            {
                "code": code,
                "ticker": code,
                "name": name,
                "industry": industry,
                "area": str(basic.get("area") or ""),
                "market": str(basic.get("market") or ""),
                "lastPrice": pick_number(daily, "close"),
                "change": pick_number(daily, "change"),
                "changeRate": pick_number(daily, "pct_chg"),
                "volume": pick_number(daily, "vol") * 100,
                "turnover": pick_number(daily, "amount") * 1000,
                "turnoverRate": pick_number(valuation, "turnover_rate"),
                "volumeRatio": pick_number(valuation, "volume_ratio"),
                "amplitude": estimate_amplitude(daily),
                "open": pick_number(daily, "open"),
                "high": pick_number(daily, "high"),
                "low": pick_number(daily, "low"),
                "prevClose": pick_number(daily, "pre_close"),
                "marketVal": pick_number(valuation, "total_mv") * 10000,
                "circMarketVal": pick_number(valuation, "circ_mv") * 10000,
                "peTtm": pick_number(valuation, "pe_ttm"),
                "pb": pick_number(valuation, "pb"),
                "psTtm": pick_number(valuation, "ps_ttm"),
                "dividendRatioTtm": pick_number(valuation, "dv_ttm"),
                "theme": infer_theme(name, industry),
            }
        )
    return rows


def build_review(generated_at, trade_date, rows, indices, max_stocks):
    advancers = [row for row in rows if row["changeRate"] > 0]
    decliners = [row for row in rows if row["changeRate"] < 0]
    flat = len(rows) - len(advancers) - len(decliners)
    limit_up = [row for row in rows if row["changeRate"] >= limit_threshold(row["code"]) - 0.05]
    limit_down = [row for row in rows if row["changeRate"] <= -limit_threshold(row["code"]) + 0.05]
    total_turnover = sum(row["turnover"] for row in rows)
    median_change = median([row["changeRate"] for row in rows])
    up_ratio = len(advancers) / max(len(rows), 1)
    emotion_score = clamp(
        up_ratio * 45
        + min(len(limit_up) / 80, 1) * 20
        + min(total_turnover / 1_000_000_000_000, 1) * 20
        + (10 if median_change > 0 else 0)
        - min(len(limit_down) / 40, 1) * 15,
        0,
        100,
    )
    themes = build_themes(rows)
    leaders = sorted(rows, key=lambda row: (row["changeRate"], row["turnover"]), reverse=True)[:20]
    laggards = sorted(rows, key=lambda row: (row["changeRate"], -row["turnover"]))[:20]
    active = sorted(rows, key=lambda row: row["turnover"], reverse=True)[:30]
    summary = {
        "reviewDate": trade_date_to_iso(trade_date),
        "tradeDate": trade_date,
        "stockCoverage": len(rows),
        "maxStocks": max_stocks,
        "advancers": len(advancers),
        "decliners": len(decliners),
        "flat": flat,
        "upRatio": round(up_ratio, 4),
        "limitUp": len(limit_up),
        "limitDown": len(limit_down),
        "totalTurnover": round(total_turnover),
        "medianChangeRate": round(median_change, 4),
        "emotionScore": round(emotion_score),
        "marketState": classify_market(emotion_score, up_ratio, len(limit_up), len(limit_down)),
    }
    return {
        "generatedAt": generated_at,
        "source": "tushare_cn_review",
        "framework": [
            "指数结构：观察上证、沪深300、中证500、中证1000和创业板是否同向。",
            "市场宽度：用上涨家数、下跌家数、涨跌停和中位数涨跌幅确认赚钱效应。",
            "量能承接：用全市场成交额和高成交额股票确认资金活跃度。",
            "板块主线：按行业/主题聚合涨幅、成交额和涨停数量，区分主线、轮动和一日游。",
            "次日计划：把仓位、确认信号、风险线和观察名单写成可执行清单。",
        ],
        "summary": summary,
        "reviewMode": build_review_mode(summary, themes, indices, rows),
        "indexStructure": build_index_structure(indices),
        "indices": indices,
        "themes": themes,
        "leaders": leaders,
        "laggards": laggards,
        "activeTurnover": active,
        "playbook": build_playbook(summary, themes, indices),
        "dataGaps": build_data_gaps(rows),
    }


def build_themes(rows):
    grouped = defaultdict(list)
    for row in rows:
        grouped[row.get("theme") or "其他"].append(row)

    themes = []
    for theme, items in grouped.items():
        if len(items) < 5 and theme == "其他":
            continue
        turnover = sum(row["turnover"] for row in items)
        avg_change = weighted_average(items, "changeRate", "turnover")
        breadth = len([row for row in items if row["changeRate"] > 0]) / max(len(items), 1)
        limit_up = len([row for row in items if row["changeRate"] >= limit_threshold(row["code"]) - 0.05])
        leaders = sorted(items, key=lambda row: (row["changeRate"], row["turnover"]), reverse=True)[:5]
        heat = clamp((avg_change + 3) * 8 + breadth * 30 + min(turnover / 80_000_000_000, 1) * 25 + limit_up * 2, 0, 100)
        themes.append(
            {
                "theme": theme,
                "stockCount": len(items),
                "averageChangeRate": round(avg_change, 4),
                "breadth": round(breadth, 4),
                "limitUp": limit_up,
                "turnover": round(turnover),
                "heatScore": round(heat),
                "leaders": leaders,
            }
        )
    return sorted(themes, key=lambda item: item["heatScore"], reverse=True)


def build_playbook(summary, themes, indices):
    top_theme = themes[0] if themes else {}
    market_state = summary.get("marketState", "中性震荡")
    if summary["emotionScore"] >= 70:
        position = "市场热度偏强，可以围绕主线做进攻，但只追确认后的强势股。"
    elif summary["emotionScore"] >= 45:
        position = "市场处在可交易区间，适合小仓位跟踪主线，等待指数和量能进一步确认。"
    else:
        position = "市场宽度偏弱，仓位以防守为主，只保留最强主题的观察单。"

    confirmations = [
        f"全市场上涨占比达到 {summary['upRatio'] * 100:.1f}%。",
        f"涨停 {summary['limitUp']} 家，跌停 {summary['limitDown']} 家。",
        f"成交额约 {format_cn_money(summary['totalTurnover'])}。",
    ]
    if top_theme:
        confirmations.append(
            f"最强主题是 {top_theme['theme']}，热度 {top_theme['heatScore']}，成交额 {format_cn_money(top_theme['turnover'])}。"
        )

    risks = []
    if summary["medianChangeRate"] < 0:
        risks.append("中位数涨跌幅为负，指数上涨也可能只是权重托盘。")
    if summary["limitDown"] > max(summary["limitUp"] * 0.6, 20):
        risks.append("跌停数量偏多，短线风险偏好仍需观察。")
    weak_indices = [row["name"] for row in indices if row.get("changeRate", 0) < -0.5]
    if weak_indices:
        risks.append(f"{'、'.join(weak_indices[:3])} 仍在走弱，注意指数背离。")
    if not risks:
        risks.append("最大风险是缩量冲高回落，强主题次日需要继续放量。")

    watchlist = []
    for theme in themes[:3]:
        watchlist.extend(theme.get("leaders", [])[:3])
    deduped = dedupe_rows(watchlist)[:10]
    headline = f"{trade_state_prefix(summary)}：{market_state}，主线看 {top_theme.get('theme', '暂无明确主题')}"
    return {
        "headline": headline,
        "position": position,
        "confirmations": confirmations,
        "risks": risks,
        "watchlist": deduped,
    }


def build_index_structure(indices):
    valid = [row for row in indices if row.get("dataStatus") == "ok"]
    if not valid:
        return {
            "direction": "指数数据缺失",
            "strong": [],
            "weak": [],
            "divergence": "暂无法判断指数分化",
            "riskLevel": "未知",
        }

    strong = sorted(valid, key=lambda row: row.get("changeRate", 0), reverse=True)[:3]
    weak = sorted(valid, key=lambda row: row.get("changeRate", 0))[:3]
    positives = [row for row in valid if row.get("changeRate", 0) > 0]
    negatives = [row for row in valid if row.get("changeRate", 0) < 0]
    avg_change = average([row.get("changeRate", 0) for row in valid])
    growth_names = {"创业板指", "科创50", "中证1000"}
    core_names = {"上证指数", "沪深300"}
    growth = average([row.get("changeRate", 0) for row in valid if row.get("name") in growth_names])
    core = average([row.get("changeRate", 0) for row in valid if row.get("name") in core_names])
    if len(positives) >= max(5, len(valid) * 0.65):
        direction = "多数指数同向走强"
    elif len(negatives) >= max(5, len(valid) * 0.65):
        direction = "多数指数同向走弱"
    elif growth - core >= 0.8:
        direction = "成长风格强于权重"
    elif core - growth >= 0.8:
        direction = "权重风格强于成长"
    else:
        direction = "指数分化震荡"

    divergence = f"成长指数均值 {format_signed_pct(growth)}，核心权重均值 {format_signed_pct(core)}，指数均值 {format_signed_pct(avg_change)}。"
    risk_level = "低" if avg_change > 0.5 and len(negatives) <= 2 else "高" if avg_change < -0.8 or len(negatives) >= 5 else "中"
    return {
        "direction": direction,
        "strong": strong,
        "weak": weak,
        "divergence": divergence,
        "riskLevel": risk_level,
    }


def build_review_mode(summary, themes, indices, rows):
    index_structure = build_index_structure(indices)
    turnover = summary.get("totalTurnover", 0)
    top_theme = themes[0] if themes else {}
    second_theme = themes[1] if len(themes) > 1 else {}
    breadth_text = f"上涨 {summary.get('advancers')} 家、下跌 {summary.get('decliners')} 家，上涨占比 {summary.get('upRatio', 0) * 100:.1f}%，中位数涨跌幅 {format_signed_pct(summary.get('medianChangeRate'))}。"
    limit_text = f"涨停 {summary.get('limitUp')} 家、跌停 {summary.get('limitDown')} 家，情绪温度 {summary.get('emotionScore')}/100。"
    theme_text = "暂无清晰主线"
    if top_theme:
        theme_text = f"{top_theme.get('theme')} 领跑，热度 {top_theme.get('heatScore')}，成交额 {format_cn_money(top_theme.get('turnover'))}。"
        if second_theme:
            theme_text += f" 次强方向为 {second_theme.get('theme')}。"
    return [
        {
            "section": "1. 指数结构",
            "focus": "先判断市场是共振上涨、权重托盘、成长领涨还是普跌退潮。",
            "conclusion": index_structure.get("direction"),
            "evidence": index_structure.get("divergence"),
        },
        {
            "section": "2. 市场宽度",
            "focus": "用上涨家数和中位数涨跌幅确认赚钱效应，而不是只看上证指数。",
            "conclusion": breadth_text,
            "evidence": limit_text,
        },
        {
            "section": "3. 量能资金",
            "focus": "确认行情是否有成交额承接，缩量上涨按反抽处理，放量共振才提高仓位。",
            "conclusion": f"全市场成交额 {format_cn_money(turnover)}。",
            "evidence": "万亿以上偏主动，八千亿附近偏结构轮动，明显缩量则降低追高优先级。",
        },
        {
            "section": "4. 题材主线",
            "focus": "按热度、成交额、涨停数量和龙头表现区分主线、轮动和一日游。",
            "conclusion": theme_text,
            "evidence": "优先跟踪热度前列且有成交额支撑的方向，弱主题只做观察。",
        },
        {
            "section": "5. 情绪周期",
            "focus": "用涨跌停、连板/高标和亏钱效应判断进攻、防守还是试错。",
            "conclusion": summary.get("marketState"),
            "evidence": f"情绪温度 {summary.get('emotionScore')}/100，指数风险 {index_structure.get('riskLevel')}。",
        },
        {
            "section": "6. 风险背离",
            "focus": "重点找指数涨但个股跌、主线强但后排掉队、放量滞涨等背离。",
            "conclusion": build_risk_conclusion(summary, index_structure),
            "evidence": "若次日指数放量长阴、主题热度跌出前列或中位数转弱，降低仓位。",
        },
        {
            "section": "7. 次日计划",
            "focus": "只把可执行观察点写入计划：看什么、什么条件买、错了怎么卖。",
            "conclusion": "围绕前三主线和策略候选做低吸/确认，不追无量冲高。",
            "evidence": "以指数不破位、主题继续放量、个股站稳关键价为触发条件。",
        },
    ]


def build_risk_conclusion(summary, index_structure):
    if summary.get("medianChangeRate", 0) < 0 and summary.get("upRatio", 0) < 0.45:
        return "市场宽度偏弱，指数上涨也可能只是权重护盘。"
    if index_structure.get("riskLevel") == "高":
        return "主要指数弱势较多，先控制仓位和追高。"
    if summary.get("limitDown", 0) > max(summary.get("limitUp", 0) * 0.6, 20):
        return "跌停数量偏多，亏钱效应仍需观察。"
    return "暂无系统性退潮信号，主要风险是缩量冲高回落。"


def build_playbook(summary, themes, indices):
    top_theme = themes[0] if themes else {}
    market_state = summary.get("marketState", "中性震荡")
    if summary["emotionScore"] >= 70:
        position = "市场热度偏强，可以围绕主线做进攻，但只追确认后的强势股。"
    elif summary["emotionScore"] >= 45:
        position = "市场处在结构性可交易区间，适合小仓位跟踪主线，等待指数和量能进一步确认。"
    else:
        position = "市场宽度偏弱，仓位以防守为主，只保留最强主题的观察单。"

    index_structure = build_index_structure(indices)
    confirmations = [
        f"指数结构：{index_structure.get('direction')}，{index_structure.get('divergence')}",
        f"全市场上涨占比 {summary['upRatio'] * 100:.1f}%。",
        f"涨停 {summary['limitUp']} 家，跌停 {summary['limitDown']} 家。",
        f"成交额约 {format_cn_money(summary['totalTurnover'])}。",
    ]
    if top_theme:
        confirmations.append(
            f"最强主题是 {top_theme['theme']}，热度 {top_theme['heatScore']}，成交额 {format_cn_money(top_theme['turnover'])}。"
        )

    risks = [build_risk_conclusion(summary, index_structure)]
    weak_indices = [row["name"] for row in indices if row.get("dataStatus") == "ok" and row.get("changeRate", 0) < -0.5]
    if weak_indices:
        risks.append(f"{'、'.join(weak_indices[:3])} 仍在走弱，注意指数背离。")
    if summary["medianChangeRate"] < 0:
        risks.append("中位数涨跌幅为负，说明赚钱效应弱于表层指数。")

    watchlist = []
    for theme in themes[:3]:
        watchlist.extend(theme.get("leaders", [])[:3])
    deduped = dedupe_rows(watchlist)[:10]
    headline = f"{trade_state_prefix(summary)}：{market_state}，主线看 {top_theme.get('theme', '暂无明确主题')}"
    return {
        "headline": headline,
        "position": position,
        "confirmations": confirmations,
        "risks": risks,
        "watchlist": deduped,
    }


def build_strategy_candidates(report, rows, client=None, trade_date=None):
    summary = report.get("summary", {})
    themes = report.get("themes", [])
    theme_rank = {item["theme"]: index for index, item in enumerate(themes)}
    theme_heat = {item["theme"]: item.get("heatScore", 0) for item in themes}
    candidates = []
    liquid_rows = [row for row in rows if row["turnover"] >= 100_000_000 and row["lastPrice"] > 0]
    limit = int(os.getenv("CN_REVIEW_STRATEGY_LIMIT", "10"))
    volume_pool = int(os.getenv("CN_REVIEW_VOLUME_POOL", str(max(limit * 25, 250))))
    breakout_min = float(os.getenv("CN_REVIEW_VOLUME_BREAKOUT_MIN", "2.0"))
    breakout_rows = fetch_volume_breakout_rows(client, trade_date, liquid_rows, breakout_min)
    preselected_rows = sorted(
        liquid_rows,
        key=lambda row: (row.get("volumeRatio") or 0, row.get("turnover") or 0, row.get("changeRate") or 0),
        reverse=True,
    )[:volume_pool]
    source_rows = breakout_rows or preselected_rows
    for row in source_rows:
        factors = build_factor_scores(row, summary, theme_rank, theme_heat)
        candidates.append(strategy_row(row, factors, summary))

    candidates.sort(key=lambda item: (item["totalScore"], item["turnover"], item["changeRate"]), reverse=True)
    tech_pool = int(os.getenv("CN_REVIEW_TECH_POOL", str(len(candidates) or max(limit * 25, 250))))
    candidates = candidates[:tech_pool]
    enrich_strategy_technicals(candidates, client, trade_date)
    candidates = [
        item for item in candidates
        if item.get("technical", {}).get("volumeRatio5", item.get("technical", {}).get("volumeRatio", 0)) >= breakout_min
    ]
    for item in candidates:
        factors = build_factor_scores(item, summary, theme_rank, theme_heat)
        refresh_strategy_scores(item, factors, summary)
        item["buyPointType"] = "5日均量2倍放量"
        item.setdefault("strategyDecision", {})["volumeBreakoutRule"] = f"当日成交量 / 前5日平均成交量 >= {breakout_min:.1f}x"
    candidates.sort(
        key=lambda item: (
            item.get("technical", {}).get("volumeRatio5", 0),
            item["totalScore"],
            item.get("factorScores", {}).get("technical", 0),
            item["turnover"],
        ),
        reverse=True,
    )
    candidates = candidates[:limit]
    for index, item in enumerate(candidates):
        item["selected"] = index < min(limit, 10)
    enrich_strategy_financial_reports(candidates, client, trade_date)
    return candidates


def enrich_strategy_technicals(candidates, client, trade_date):
    if not client or not trade_date:
        return
    max_count = min(len(candidates), int(os.getenv("CN_REVIEW_TECH_LIMIT", str(len(candidates) or 20))))
    for row in candidates[:max_count]:
        try:
            history = fetch_price_history(client, row["code"], trade_date)
            technical = build_technical_snapshot(history, row)
            apply_technical_snapshot(row, technical)
        except RuntimeError as exc:
            row.setdefault("strategyDecision", {}).setdefault("riskFlags", []).append(f"历史K线读取失败：{exc}")


def enrich_strategy_financial_reports(candidates, client, trade_date):
    if not client or not trade_date:
        return
    for row in candidates:
        try:
            report = fetch_latest_financial_report(client, row["code"], trade_date)
        except RuntimeError as exc:
            row.setdefault("strategyDecision", {}).setdefault("riskFlags", []).append(f"财报期读取失败：{exc}")
            continue
        if report:
            row["financialReport"] = report
            row["financialReportDate"] = report.get("endDate", "")
            row["financialAnnouncementDate"] = report.get("annDate", "")


def fetch_latest_financial_report(client, code, trade_date):
    start = (datetime.strptime(str(trade_date), "%Y%m%d") - timedelta(days=900)).strftime("%Y%m%d")
    rows = client.query(
        "fina_indicator",
        {"ts_code": code, "start_date": start, "end_date": str(trade_date)},
        "ts_code,ann_date,end_date,roe,grossprofit_margin,netprofit_margin,debt_to_assets",
    )
    valid = [row for row in rows if str(row.get("ann_date") or "") <= str(trade_date)]
    if not valid:
        valid = rows
    if not valid:
        return {}
    latest = sorted(valid, key=lambda item: (str(item.get("ann_date") or ""), str(item.get("end_date") or "")), reverse=True)[0]
    return {
        "annDate": str(latest.get("ann_date") or ""),
        "endDate": str(latest.get("end_date") or ""),
        "roe": round(pick_number(latest, "roe"), 2),
        "grossMargin": round(pick_number(latest, "grossprofit_margin"), 2),
        "netMargin": round(pick_number(latest, "netprofit_margin"), 2),
        "debtToAssets": round(pick_number(latest, "debt_to_assets"), 2),
    }


def fetch_price_history(client, code, trade_date):
    end = str(trade_date)
    start = (datetime.strptime(end, "%Y%m%d") - timedelta(days=180)).strftime("%Y%m%d")
    rows = client.query(
        "daily",
        {"ts_code": code, "start_date": start, "end_date": end},
        "ts_code,trade_date,open,high,low,close,pre_close,change,pct_chg,vol,amount",
    )
    return sorted(rows, key=lambda item: str(item.get("trade_date") or ""))


def build_technical_snapshot(history, row):
    closes = [pick_number(item, "close") for item in history if pick_number(item, "close") > 0]
    highs = [pick_number(item, "high") for item in history if pick_number(item, "high") > 0]
    lows = [pick_number(item, "low") for item in history if pick_number(item, "low") > 0]
    vols = [pick_number(item, "vol") for item in history if pick_number(item, "vol") >= 0]
    latest_close = closes[-1] if closes else row.get("lastPrice", 0)
    ma20 = average(closes[-20:])
    ma60 = average(closes[-60:])
    pivot = max(highs[-60:]) if highs else row.get("high") or latest_close
    distance_to_pivot = (latest_close - pivot) / pivot * 100 if pivot else 0
    avg20_vol = average(vols[-21:-1] if len(vols) > 21 else vols[-20:])
    avg5_vol = average(vols[-6:-1] if len(vols) >= 6 else [])
    latest_vol = vols[-1] if vols else 0
    volume_ratio5 = latest_vol / avg5_vol if avg5_vol else 0
    volume_ratio20 = latest_vol / avg20_vol if avg20_vol else 0
    macd_hist = macd_histogram(closes)
    atr = atr14(history)
    rsi = rsi14(closes)
    vcp = detect_vcp(history)
    return {
        "historyRows": len(history),
        "ma20": round(ma20, 2),
        "ma60": round(ma60, 2),
        "rsi14": round(rsi, 1),
        "macdHist": round(macd_hist, 3),
        "volumeRatio": round(volume_ratio5, 2),
        "volumeRatio5": round(volume_ratio5, 2),
        "volumeRatio20": round(volume_ratio20, 2),
        "latestVolume": round(latest_vol, 2),
        "avg5Volume": round(avg5_vol, 2),
        "avg20Volume": round(avg20_vol, 2),
        "rawVolumeRatio": row.get("volumeRatio") or 0,
        "atr14": round(atr, 2),
        "pivot": round(pivot, 2),
        "distanceToPivotPct": round(distance_to_pivot, 2),
        "latestClose": round(latest_close, 2),
        "return20": round(period_return(closes, 20), 2),
        "return60": round(period_return(closes, 60), 2),
        "return120": round(period_return(closes, 120), 2),
        "atrPct": round(atr / latest_close * 100, 2) if latest_close else 0,
        "vcp": vcp,
    }


def apply_technical_snapshot(row, technical):
    row["technical"] = technical
    distance = technical.get("distanceToPivotPct", 0)
    row["distanceToPivotPct"] = distance
    row["pivotScore"] = round(clamp(100 + distance, 0, 100), 1)
    ma20 = technical.get("ma20", 0)
    ma60 = technical.get("ma60", 0)
    close = technical.get("latestClose") or row.get("lastPrice", 0)
    row["rs"] = round(clamp((close / ma60 - 1) * 120 + 55, 0, 100) if ma60 else row.get("rs", 0), 1)
    row["earlyVcp"] = technical.get("vcp", "样本不足")
    if close and ma20 and ma60 and close > ma20 > ma60:
        row["stockState"] = "多头趋势"
    elif close and ma20 and close > ma20:
        row["stockState"] = "站上MA20"
    elif close and ma20 and close < ma20:
        row["stockState"] = "均线下方"
    if -3 <= distance <= 1.5:
        row["pivotStage"] = "临近枢轴"
    elif distance > 1.5:
        row["pivotStage"] = "突破枢轴"
    else:
        row["pivotStage"] = "枢轴下方"
    if technical.get("vcp") == "收敛":
        row["buyPointType"] = "VCP收敛"
    elif technical.get("volumeRatio", 0) >= 1.5 and distance >= -3:
        row["buyPointType"] = "放量突破"


def build_factor_scores(row, summary, theme_rank, theme_heat):
    market = market_factor_score(summary)
    theme = theme_factor_score(row, theme_rank, theme_heat)
    liquidity = liquidity_factor_score(row)
    technical = technical_factor_score(row)
    value_quality = value_quality_factor_score(row)
    risk_control = risk_control_factor_score(row)
    weights = {
        "market": 0.10,
        "theme": 0.15,
        "liquidity": 0.15,
        "technical": 0.25,
        "valueQuality": 0.15,
        "riskControl": 0.20,
    }
    weighted = (
        market * weights["market"]
        + theme * weights["theme"]
        + liquidity * weights["liquidity"]
        + technical * weights["technical"]
        + value_quality * weights["valueQuality"]
        + risk_control * weights["riskControl"]
    )
    penalty = event_risk_penalty(row)
    total = clamp(weighted - penalty, 0, 100)
    return {
        "market": round(market, 1),
        "theme": round(theme, 1),
        "liquidity": round(liquidity, 1),
        "technical": round(technical, 1),
        "valueQuality": round(value_quality, 1),
        "riskControl": round(risk_control, 1),
        "eventRiskPenalty": round(penalty, 1),
        "total": round(total, 1),
        "weights": weights,
    }


def market_factor_score(summary):
    emotion = float(summary.get("emotionScore") or 0)
    up_ratio = float(summary.get("upRatio") or 0)
    limit_up = float(summary.get("limitUp") or 0)
    limit_down = float(summary.get("limitDown") or 0)
    breadth = clamp(up_ratio * 100, 0, 100)
    limit_balance = clamp(55 + min(limit_up / 120, 1) * 35 - min(limit_down / 40, 1) * 35, 0, 100)
    return clamp(emotion * 0.55 + breadth * 0.25 + limit_balance * 0.20, 0, 100)


def theme_factor_score(row, theme_rank, theme_heat):
    theme = row.get("theme")
    rank = theme_rank.get(theme, 10)
    rank_score = clamp(100 - rank * 10, 0, 100)
    heat = clamp(float(theme_heat.get(theme, 0)), 0, 100)
    return heat * 0.65 + rank_score * 0.35


def liquidity_factor_score(row):
    turnover = max(row.get("turnover", 0), 0)
    turnover_score = clamp(math.log10(turnover / 100_000_000 + 1) * 42, 0, 100)
    volume_ratio = row.get("technical", {}).get("volumeRatio") or row.get("volumeRatio") or 0
    participation = clamp(volume_ratio / 2.0 * 100, 0, 100)
    turnover_rate = row.get("turnoverRate") or 0
    crowding_penalty = min(max(turnover_rate - 25, 0) * 2, 25)
    return clamp(turnover_score * 0.65 + participation * 0.35 - crowding_penalty, 0, 100)


def technical_factor_score(row):
    technical = row.get("technical", {})
    close = technical.get("latestClose") or row.get("lastPrice") or 0
    ma20 = technical.get("ma20") or 0
    ma60 = technical.get("ma60") or 0
    ret20 = technical.get("return20") if "return20" in technical else row.get("changeRate", 0)
    ret60 = technical.get("return60") if "return60" in technical else row.get("changeRate", 0)
    ret120 = technical.get("return120") if "return120" in technical else row.get("changeRate", 0)
    momentum = clamp(ret20 * 2.0 + ret60 * 0.8 + ret120 * 0.35 + 50, 0, 100)
    trend = 50
    if close and ma20 and ma60:
        trend = 35
        if close > ma20:
            trend += 20
        if ma20 > ma60:
            trend += 20
        if close > ma60:
            trend += 15
        trend += clamp((close / ma60 - 1) * 60, -15, 10)
    rsi = technical.get("rsi14", 50)
    rsi_score = clamp(100 - abs(clamp(rsi, 0, 100) - 55) * 2, 0, 100)
    macd_score = clamp(50 + (technical.get("macdHist", 0) / max(close, 1)) * 500, 0, 100)
    pivot_distance = technical.get("distanceToPivotPct", row.get("distanceToPivotPct", 0))
    pivot_score = clamp(100 - abs(pivot_distance) * 4, 0, 100) if -20 <= pivot_distance <= 8 else 35
    vcp_score = {"收敛": 95, "高位整理": 75, "未成形": 45, "样本不足": 50, "鏀舵暃": 95, "楂樹綅鏁寸悊": 75, "鏈垚褰?": 45, "鏍锋湰涓嶈冻": 50}.get(technical.get("vcp"), 50)
    return clamp(momentum * 0.30 + trend * 0.30 + rsi_score * 0.10 + macd_score * 0.10 + pivot_score * 0.15 + vcp_score * 0.05, 0, 100)


def value_quality_factor_score(row):
    pe = row.get("peTtm") or 0
    pb = row.get("pb") or 0
    market_val = row.get("marketVal") or 0
    dividend = row.get("dividendRatioTtm") or 0
    pe_score = 45 if pe <= 0 else 100 if pe <= 25 else 85 if pe <= 40 else 65 if pe <= 70 else 35 if pe <= 120 else 15
    pb_score = 50 if pb <= 0 else 90 if pb <= 3 else 75 if pb <= 6 else 55 if pb <= 10 else 30
    size_score = 35 if market_val <= 0 else clamp(math.log10(market_val / 1_000_000_000 + 1) * 28, 25, 100)
    yield_score = clamp(dividend * 18, 0, 100)
    return clamp(pe_score * 0.35 + pb_score * 0.20 + size_score * 0.30 + yield_score * 0.15, 0, 100)


def risk_control_factor_score(row):
    technical = row.get("technical", {})
    close = technical.get("latestClose") or row.get("lastPrice") or 0
    atr_pct = technical.get("atrPct") or ((technical.get("atr14", 0) / close * 100) if close else row.get("amplitude", 0))
    volatility_score = clamp(100 - max(atr_pct - 2, 0) * 9, 10, 100)
    turnover_rate = row.get("turnoverRate") or 0
    turnover_score = 100 if turnover_rate <= 8 else 80 if turnover_rate <= 15 else 55 if turnover_rate <= 25 else 25
    extension = max(row.get("changeRate") or 0, 0)
    extension_score = clamp(100 - max(extension - 5, 0) * 8, 25, 100)
    market_val = row.get("marketVal") or 0
    size_risk = 45 if 0 < market_val < 5_000_000_000 else 100
    return clamp(volatility_score * 0.35 + turnover_score * 0.25 + extension_score * 0.25 + size_risk * 0.15, 0, 100)


def event_risk_penalty(row):
    penalty = 0
    if row.get("changeRate", 0) >= limit_threshold(row["code"]) - 0.05:
        penalty += 8
    if row.get("turnoverRate", 0) > 30:
        penalty += 5
    if row.get("peTtm", 0) > 150:
        penalty += 5
    return penalty


def refresh_strategy_scores(row, factors, summary):
    row["factorScores"] = factors
    row["totalScore"] = factors["total"]
    row["commentScore"] = round((factors["theme"] + factors["technical"] + factors["valueQuality"]) / 3, 1)
    row["turnoverScore"] = factors["liquidity"]
    row["themeScore"] = factors["theme"]
    row["strengthScore"] = factors["technical"]
    row["valuationScore"] = factors["valueQuality"]
    row["riskPenalty"] = factors["eventRiskPenalty"]
    row["rs"] = factors["technical"]
    row["signalLight"] = "红灯" if factors["total"] >= 78 and factors["technical"] >= 60 else "黄灯" if factors["total"] >= 60 else "灰灯"
    row["buyPointGrade"] = "B1" if factors["total"] >= 80 else "B2" if factors["total"] >= 70 else "B3" if factors["total"] >= 60 else "C"
    row["actionState"] = "可小仓试错" if factors["total"] >= 75 and factors["riskControl"] >= 50 else "等确认" if factors["total"] >= 60 else "观察"
    row["buyPointQuality"] = "高" if factors["technical"] >= 75 and factors["riskControl"] >= 65 else "中" if factors["technical"] >= 55 else "低"
    row["rating"] = "A-" if factors["total"] >= 82 else "B+" if factors["total"] >= 72 else "B" if factors["total"] >= 62 else "C"
    decision = row.setdefault("strategyDecision", {})
    decision["decision"] = row["actionState"]
    decision["marketRegime"] = summary.get("marketState", "-")
    decision["scores"] = {
        "market": factors["market"],
        "newsTheme": factors["theme"],
        "technical": factors["technical"],
        "buyPoint": factors["liquidity"],
        "valueQuality": factors["valueQuality"],
        "riskControl": factors["riskControl"],
        "riskPenalty": factors["eventRiskPenalty"],
    }
    decision["scoreModel"] = "多因子评分：市场10%、主题15%、流动性15%、技术动量25%、估值质量15%、风险控制20%，再扣事件风险。"


def period_return(closes, period):
    if len(closes) <= period or closes[-period - 1] == 0:
        return 0
    return (closes[-1] / closes[-period - 1] - 1) * 100


def average(values):
    cleaned = [value for value in values if isinstance(value, (int, float)) and not math.isnan(value)]
    return sum(cleaned) / len(cleaned) if cleaned else 0


def ema(values, period):
    if not values:
        return []
    alpha = 2 / (period + 1)
    result = [values[0]]
    for value in values[1:]:
        result.append(value * alpha + result[-1] * (1 - alpha))
    return result


def macd_histogram(closes):
    if len(closes) < 35:
        return 0
    ema12 = ema(closes, 12)
    ema26 = ema(closes, 26)
    macd_line = [fast - slow for fast, slow in zip(ema12, ema26)]
    signal = ema(macd_line, 9)
    return macd_line[-1] - signal[-1] if signal else 0


def rsi14(closes):
    if len(closes) < 15:
        return 50
    gains = []
    losses = []
    for prev, current in zip(closes[-15:-1], closes[-14:]):
        delta = current - prev
        gains.append(max(delta, 0))
        losses.append(max(-delta, 0))
    avg_gain = average(gains)
    avg_loss = average(losses)
    if avg_loss == 0:
        return 100 if avg_gain > 0 else 50
    rs = avg_gain / avg_loss
    return 100 - (100 / (1 + rs))


def atr14(history):
    if len(history) < 2:
        return 0
    true_ranges = []
    for prev, current in zip(history[-15:-1], history[-14:]):
        high = pick_number(current, "high")
        low = pick_number(current, "low")
        prev_close = pick_number(prev, "close")
        true_ranges.append(max(high - low, abs(high - prev_close), abs(low - prev_close)))
    return average(true_ranges)


def detect_vcp(history):
    if len(history) < 30:
        return "样本不足"
    ranges = []
    closes = [pick_number(item, "close") for item in history]
    for offset in (30, 20, 10):
        window = history[-offset : -(offset - 10) if offset > 10 else None]
        window_high = max([pick_number(item, "high") for item in window] or [0])
        window_low = min([pick_number(item, "low") for item in window] or [0])
        base = average([pick_number(item, "close") for item in window])
        ranges.append((window_high - window_low) / base if base else 0)
    near_high = closes[-1] >= max(closes[-30:]) * 0.92 if closes else False
    if ranges[0] > ranges[1] > ranges[2] and near_high:
        return "收敛"
    if near_high:
        return "高位整理"
    return "未成形"


def strategy_row(row, factors, summary):
    total = factors["total"]
    turnover_score = factors["liquidity"]
    theme_score = factors["theme"]
    strength_score = factors["technical"]
    valuation_score = factors["valueQuality"]
    risk_penalty = factors["eventRiskPenalty"]
    price = row["lastPrice"]
    change = row["changeRate"]
    high = row.get("high") or price
    low = row.get("low") or price
    distance_to_high = (price - high) / high * 100 if high else 0
    entry_low = round(max(low, price * 0.985), 2)
    entry_high = round(price * 1.015, 2)
    stop_loss = round(min(low * 0.985, price * 0.94), 2)
    take_profit = round(price * (1.08 if total >= 75 else 1.05), 2)
    signal = "红灯" if total >= 78 and change > 1 else "黄灯" if total >= 60 else "灰灯"
    stock_state = "强势放量" if change >= 3 and row["turnover"] >= 500_000_000 else "趋势观察" if change >= 0 else "弱势修复"
    buy_type = "放量突破" if change >= 3 else "强势回踩" if change >= 0 else "只观察不追"
    grade = "B1" if total >= 80 else "B2" if total >= 70 else "B3" if total >= 60 else "C"
    action = "可小仓试错" if total >= 75 else "等确认" if total >= 60 else "观察"
    quality = "高" if total >= 80 else "中" if total >= 60 else "低"
    rating = "A-" if total >= 82 else "B+" if total >= 72 else "B" if total >= 62 else "C"
    risk_flags = []
    if row.get("peTtm", 0) > 80:
        risk_flags.append("PE TTM 偏高，需要确认盈利预期能否兑现。")
    if change >= limit_threshold(row["code"]) - 0.05:
        risk_flags.append("接近涨停，次日若不能继续放量容易分歧。")
    if row.get("turnoverRate", 0) > 20:
        risk_flags.append("换手率过高，短线筹码波动会放大。")
    if not risk_flags:
        risk_flags.append("未看到明显财务估值字段异常，但仍需结合公告和行业新闻确认。")

    return {
        **row,
        "signalLight": signal,
        "factorScores": factors,
        "stockState": stock_state,
        "pivotStage": "日内强势" if change >= 3 else "趋势观察",
        "buyPointType": buy_type,
        "buyPointGrade": grade,
        "actionState": action,
        "buyPointQuality": quality,
        "commentScore": round((theme_score + strength_score + valuation_score) / 3, 1),
        "rating": rating,
        "selected": False,
        "totalScore": round(total, 1),
        "rs": round(strength_score * 3.3, 1),
        "pivotScore": round(clamp(100 + distance_to_high, 0, 100), 1),
        "distanceToPivotPct": round(distance_to_high, 2),
        "financialQuality": financial_quality(row),
        "earlyVcp": "缺少历史K线，待二次确认",
        "turnoverScore": round(turnover_score, 1),
        "themeScore": round(theme_score, 1),
        "strengthScore": round(strength_score, 1),
        "valuationScore": round(valuation_score, 1),
        "riskPenalty": round(risk_penalty, 1),
        "technical": {
            "ma20": 0,
            "ma60": 0,
            "rsi14": 50,
            "macdHist": 0,
            "volumeRatio": row.get("volumeRatio5") or row.get("volumeRatio") or 0,
            "volumeRatio5": row.get("volumeRatio5") or 0,
            "volumeRatio20": 0,
            "latestVolume": row.get("volumeBreakoutLatest") or row.get("volume") or 0,
            "avg5Volume": row.get("volumeBreakoutAvg5") or 0,
            "rawVolumeRatio": row.get("volumeRatio") or 0,
            "atr14": round(max(high - low, price * 0.03), 2),
            "pivot": high,
            "distanceToPivotPct": round(distance_to_high, 2),
        },
        "strategyDecision": {
            "decision": action,
            "marketRegime": summary.get("marketState", "-"),
            "entryZone": {"low": entry_low, "high": entry_high},
            "stopLoss": stop_loss,
            "takeProfit": take_profit,
            "positionWeightPct": 3 if total >= 80 else 2 if total >= 70 else 1,
            "scores": {
                "newsTheme": round(theme_score, 1),
                "technical": round(strength_score, 1),
                "buyPoint": round(turnover_score, 1),
                "market": summary.get("emotionScore", 0),
                "riskPenalty": round(risk_penalty, 1),
            },
            "buyConditions": [
                f"股价站稳 {entry_low} - {entry_high} 区间，且成交额继续保持在 {format_cn_money(row['turnover'] * 0.8)} 以上。",
                f"所属主题 {row.get('theme')} 继续位于强势主题榜前列。",
                "指数不出现放量长阴，市场宽度维持在可交易区间。",
            ],
            "sellConditions": [
                f"跌破 {stop_loss} 或跌破当日低点后无法收回。",
                "主题热度跌出前列，且个股放量滞涨。",
                f"达到 {take_profit} 附近但成交额不能继续放大时分批兑现。",
            ],
            "riskFlags": risk_flags,
            "invalidation": f"如果次日跌破 {stop_loss} 且主题退潮，本次观察逻辑失效。",
        },
    }


def build_data_gaps(rows):
    gaps = [
        "Tushare 日线接口不包含实时盘口，A股复盘默认用于盘后研究。",
        "当前策略候选使用日线快照、行业、成交额和估值字段；如需 VCP/均线/RSI 的严格判定，需要额外拉取历史K线扩展。",
    ]
    missing_basic = len([row for row in rows if not row.get("peTtm") and not row.get("marketVal")])
    if missing_basic:
        gaps.append(f"{missing_basic} 只股票缺少 daily_basic 估值字段，可能由 Tushare 权限或当日数据缺口造成。")
    return gaps


def build_markdown(report):
    summary = report["summary"]
    lines = [
        "# A股全面复盘",
        "",
        f"- 数据源：Tushare",
        f"- 交易日：{summary.get('reviewDate')}",
        f"- 生成时间：{report.get('generatedAt')}",
        f"- 市场状态：{summary.get('marketState')}，情绪温度 {summary.get('emotionScore')}/100",
        f"- 上涨/下跌：{summary.get('advancers')} / {summary.get('decliners')}，涨停/跌停：{summary.get('limitUp')} / {summary.get('limitDown')}",
        f"- 全市场成交额：{format_cn_money(summary.get('totalTurnover'))}",
        "",
        "## 指数结构",
        "",
    ]
    for row in report.get("indices", []):
        lines.append(f"- {row.get('name')}：{format_signed_pct(row.get('changeRate'))}，成交额 {format_cn_money(row.get('turnover'))}")
    lines.extend(["", "## 主线主题", ""])
    for theme in report.get("themes", [])[:8]:
        leaders = " / ".join(f"{row.get('name')} {format_signed_pct(row.get('changeRate'))}" for row in theme.get("leaders", [])[:3])
        lines.append(
            f"- {theme.get('theme')}：热度 {theme.get('heatScore')}，均涨幅 {format_signed_pct(theme.get('averageChangeRate'))}，上涨占比 {theme.get('breadth', 0) * 100:.1f}%，成交额 {format_cn_money(theme.get('turnover'))}。{leaders}"
        )
    lines.extend(["", "## 次日计划", "", report.get("playbook", {}).get("position", "")])
    for key, title in (("confirmations", "确认信号"), ("risks", "风险线")):
        lines.extend(["", f"### {title}", ""])
        for item in report.get("playbook", {}).get(key, []):
            lines.append(f"- {item}")
    lines.extend(["", "## 策略候选", ""])
    for row in report.get("strategyCandidates", [])[:10]:
        decision = row.get("strategyDecision", {})
        lines.append(
            f"- {row.get('code')} {row.get('name')}：{row.get('theme')}，评分 {row.get('totalScore')}，动作 {decision.get('decision')}，入场 {decision.get('entryZone', {}).get('low')} - {decision.get('entryZone', {}).get('high')}，止损 {decision.get('stopLoss')}，目标 {decision.get('takeProfit')}。"
        )
    lines.extend(["", "## 数据缺口", ""])
    for item in report.get("dataGaps", []):
        lines.append(f"- {item}")
    return "\n".join(lines) + "\n"


def build_html(markdown):
    body = []
    for line in markdown.splitlines():
        if line.startswith("# "):
            body.append(f"<h1>{escape_html(line[2:])}</h1>")
        elif line.startswith("## "):
            body.append(f"<h2>{escape_html(line[3:])}</h2>")
        elif line.startswith("### "):
            body.append(f"<h3>{escape_html(line[4:])}</h3>")
        elif line.startswith("- "):
            body.append(f"<p>{escape_html(line)}</p>")
        elif line.strip():
            body.append(f"<p>{escape_html(line)}</p>")
    return (
        "<!doctype html><html><head><meta charset='utf-8'><title>A股全面复盘</title>"
        "<style>body{font-family:Arial,'Microsoft YaHei',sans-serif;max-width:980px;margin:40px auto;line-height:1.75;color:#17211d}"
        "h1{font-size:30px}h2{margin-top:28px}p{margin:6px 0}</style></head><body>"
        + "\n".join(body)
        + "</body></html>"
    )


def build_data_gaps(rows):
    gaps = [
        "Tushare 日线接口不包含实时盘口，A股复盘默认用于盘后研究。",
        "指数、个股、主题强度来自同一交易日快照；若部分 index_daily 接口失败，会在指数结构中保留缺失占位。",
        "策略候选使用日线、成交额、行业/主题和估值字段；更严格的分时买点需要额外分钟线验证。",
    ]
    missing_basic = len([row for row in rows if not row.get("peTtm") and not row.get("marketVal")])
    if missing_basic:
        gaps.append(f"{missing_basic} 只股票缺少 daily_basic 估值字段，可能由 Tushare 权限或当日数据缺口造成。")
    return gaps


def build_markdown(report):
    summary = report["summary"]
    playbook = report.get("playbook", {})
    index_structure = report.get("indexStructure") or build_index_structure(report.get("indices", []))
    lines = [
        "# A股全面复盘",
        "",
        f"- 数据源：Tushare",
        f"- 交易日：{summary.get('reviewDate')}",
        f"- 生成时间：{report.get('generatedAt')}",
        f"- 市场状态：{summary.get('marketState')}，情绪温度 {summary.get('emotionScore')}/100",
        f"- 上涨/下跌：{summary.get('advancers')} / {summary.get('decliners')}，涨停/跌停：{summary.get('limitUp')} / {summary.get('limitDown')}",
        f"- 全市场成交额：{format_cn_money(summary.get('totalTurnover'))}",
        "",
        "## 今日一句话",
        "",
        playbook.get("headline", ""),
        "",
        "## 固定复盘模式",
        "",
    ]
    for item in report.get("reviewMode", []):
        lines.extend([
            f"### {item.get('section')}",
            "",
            f"- 关注点：{item.get('focus')}",
            f"- 结论：{item.get('conclusion')}",
            f"- 证据：{item.get('evidence')}",
            "",
        ])

    lines.extend(["## 指数结构", ""])
    lines.append(f"- 结构判断：{index_structure.get('direction')}；风险等级：{index_structure.get('riskLevel')}")
    lines.append(f"- 风格分化：{index_structure.get('divergence')}")
    for row in report.get("indices", []):
        status = "" if row.get("dataStatus") == "ok" else "（缺失）"
        lines.append(
            f"- {row.get('name')}[{row.get('style') or '-'}]：{format_signed_pct(row.get('changeRate'))}，成交额 {format_cn_money(row.get('turnover'))}{status}"
        )

    lines.extend(["", "## 主线题材", ""])
    for theme in report.get("themes", [])[:8]:
        leaders = " / ".join(f"{row.get('name')} {format_signed_pct(row.get('changeRate'))}" for row in theme.get("leaders", [])[:3])
        lines.append(
            f"- {theme.get('theme')}：热度 {theme.get('heatScore')}，均涨幅 {format_signed_pct(theme.get('averageChangeRate'))}，上涨占比 {theme.get('breadth', 0) * 100:.1f}%，成交额 {format_cn_money(theme.get('turnover'))}。{leaders}"
        )

    lines.extend(["", "## 次日计划", "", playbook.get("position", "")])
    for key, title in (("confirmations", "确认信号"), ("risks", "风险线")):
        lines.extend(["", f"### {title}", ""])
        for item in playbook.get(key, []):
            lines.append(f"- {item}")

    lines.extend(["", "## 策略候选", ""])
    for row in report.get("strategyCandidates", [])[:10]:
        decision = row.get("strategyDecision", {})
        entry = decision.get("entryZone", {})
        lines.append(
            f"- {row.get('code')} {row.get('name')}：{row.get('theme')}，评分 {row.get('totalScore')}，动作 {decision.get('decision')}，入场 {entry.get('low')} - {entry.get('high')}，止损 {decision.get('stopLoss')}，目标 {decision.get('takeProfit')}。"
        )

    lines.extend(["", "## 数据缺口", ""])
    for item in report.get("dataGaps", []):
        lines.append(f"- {item}")
    return "\n".join(lines) + "\n"


def build_html(markdown):
    body = []
    for line in markdown.splitlines():
        if line.startswith("# "):
            body.append(f"<h1>{escape_html(line[2:])}</h1>")
        elif line.startswith("## "):
            body.append(f"<h2>{escape_html(line[3:])}</h2>")
        elif line.startswith("### "):
            body.append(f"<h3>{escape_html(line[4:])}</h3>")
        elif line.startswith("- "):
            body.append(f"<p class='bullet'>{escape_html(line)}</p>")
        elif line.strip():
            body.append(f"<p>{escape_html(line)}</p>")
    return (
        "<!doctype html><html><head><meta charset='utf-8'><title>A股全面复盘</title>"
        "<style>body{font-family:Arial,'Microsoft YaHei',sans-serif;max-width:1040px;margin:40px auto;line-height:1.75;color:#17211d;background:#f7faf8}"
        "h1{font-size:32px}h2{margin-top:32px;border-left:4px solid #1f8f62;padding-left:10px}h3{margin-top:22px;color:#1b5d45}"
        "p{margin:7px 0}.bullet{background:#fff;border:1px solid #e4ebe7;border-radius:8px;padding:8px 10px}</style></head><body>"
        + "\n".join(body)
        + "</body></html>"
    )


def is_mainland_common_stock(code, name):
    if is_special_treatment_stock(name):
        return False
    if code.endswith(".SH"):
        return code.startswith(("600", "601", "603", "605", "688"))
    if code.endswith(".SZ"):
        return code.startswith(("000", "001", "002", "003", "300"))
    return False


def cn_suffix_for_symbol(symbol):
    text = str(symbol or "")
    if text.startswith(("600", "601", "603", "605", "688")):
        return "SH"
    if text.startswith(("000", "001", "002", "003", "300", "301")):
        return "SZ"
    return ""


def is_special_treatment_stock(name):
    text = str(name or "").upper().replace(" ", "")
    return "ST" in text or text.startswith("*") or "退" in text or "摘牌" in text


def infer_theme(name, industry):
    text = f"{name or ''}{industry or ''}"
    for theme, keywords in THEME_KEYWORDS.items():
        if any(keyword in text for keyword in keywords):
            return theme
    return industry or "其他"


def limit_threshold(code):
    if str(code).startswith(("300", "688")):
        return 19.8
    return 9.8


def valuation_score_for(row):
    pe = row.get("peTtm") or 0
    if pe <= 0:
        return 8
    if pe < 25:
        return 14
    if pe < 55:
        return 10
    if pe < 90:
        return 5
    return 0


def risk_penalty_for(row):
    penalty = 0
    if row.get("turnoverRate", 0) > 25:
        penalty += 8
    if row.get("peTtm", 0) > 100:
        penalty += 8
    if row.get("changeRate", 0) < -2:
        penalty += 10
    if row.get("marketVal", 0) and row["marketVal"] < 3_000_000_000:
        penalty += 5
    return penalty


def financial_quality(row):
    pe = row.get("peTtm") or 0
    market_val = row.get("marketVal") or 0
    if pe > 0 and pe < 35 and market_val >= 20_000_000_000:
        return "估值较稳"
    if pe > 80:
        return "预期偏高"
    if market_val and market_val < 5_000_000_000:
        return "小市值波动"
    return "待跟踪"


def classify_market(score, up_ratio, limit_up, limit_down):
    if score >= 72 and up_ratio >= 0.58:
        return "强势进攻"
    if score >= 55:
        return "结构性机会"
    if score >= 40 and limit_down <= max(limit_up, 20):
        return "中性震荡"
    return "防守观察"


def trade_state_prefix(summary):
    if summary.get("emotionScore", 0) >= 70:
        return "情绪升温"
    if summary.get("emotionScore", 0) >= 45:
        return "结构轮动"
    return "风险偏弱"


def classify_market(score, up_ratio, limit_up, limit_down):
    if score >= 72 and up_ratio >= 0.58:
        return "强势进攻"
    if score >= 55:
        return "结构性机会"
    if score >= 40 and limit_down <= max(limit_up, 20):
        return "中性震荡"
    return "防守观察"


def trade_state_prefix(summary):
    if summary.get("emotionScore", 0) >= 70:
        return "情绪升温"
    if summary.get("emotionScore", 0) >= 45:
        return "结构轮动"
    return "风险偏弱"


def index_by_code(rows):
    return {str(row.get("ts_code") or ""): row for row in rows if row.get("ts_code")}


def tushare_cache_path(api_name, payload):
    cache_input = json.dumps(
        {
            "api_name": api_name,
            "params": payload.get("params") or {},
            "fields": payload.get("fields") or "",
        },
        ensure_ascii=False,
        sort_keys=True,
    )
    digest = hashlib.sha1(cache_input.encode("utf-8")).hexdigest()[:16]
    return CACHE_DIR / f"{api_name}-{digest}.json"


def read_tushare_cache(api_name, payload):
    path = tushare_cache_path(api_name, payload)
    if not path.exists():
        return None
    try:
        cached = json.loads(path.read_text(encoding="utf-8"))
        return cached.get("rows", [])
    except (OSError, json.JSONDecodeError):
        return None


def write_tushare_cache(api_name, payload, rows):
    path = tushare_cache_path(api_name, payload)
    data = {
        "apiName": api_name,
        "cachedAt": datetime.now(timezone.utc).isoformat(),
        "rows": rows,
    }
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def read_stock_basic_cache():
    if not BASIC_CACHE_PATH.exists():
        return []
    try:
        cached = json.loads(BASIC_CACHE_PATH.read_text(encoding="utf-8-sig"))
        rows = cached.get("rows", [])
        return rows if isinstance(rows, list) else []
    except (OSError, json.JSONDecodeError):
        return []


def write_stock_basic_cache(rows):
    data = {
        "cachedAt": datetime.now(timezone.utc).isoformat(),
        "rows": rows,
    }
    BASIC_CACHE_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def read_public_stock_basic_cache():
    if not PUBLIC_BASIC_CACHE_PATH.exists():
        return []
    try:
        cached = json.loads(PUBLIC_BASIC_CACHE_PATH.read_text(encoding="utf-8-sig"))
        rows = cached.get("rows", [])
        return normalize_public_basic_rows(rows) if isinstance(rows, list) else []
    except (OSError, json.JSONDecodeError):
        return []


def write_public_stock_basic_cache(rows):
    rows = normalize_public_basic_rows(rows)
    data = {
        "cachedAt": datetime.now(timezone.utc).isoformat(),
        "source": "eastmoney_public_stock_list",
        "rows": rows,
    }
    PUBLIC_BASIC_CACHE_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def normalize_public_basic_rows(rows):
    result = {}
    for row in rows or []:
        symbol = str(row.get("symbol") or row.get("ts_code") or "").split(".", 1)[0]
        suffix = cn_suffix_for_symbol(symbol)
        if not symbol or not suffix:
            continue
        code = f"{symbol}.{suffix}"
        result[code] = {
            "ts_code": code,
            "symbol": symbol,
            "name": str(row.get("name") or symbol),
            "area": str(row.get("area") or ""),
            "industry": str(row.get("industry") or ""),
            "market": str(row.get("market") or ""),
            "list_date": str(row.get("list_date") or ""),
        }
    return [result[key] for key in sorted(result)]


def pick_number(row, *keys):
    for key in keys:
        value = row.get(key) if isinstance(row, dict) else None
        if value in (None, "", "None"):
            continue
        try:
            number = float(value)
            if math.isnan(number) or math.isinf(number):
                return 0
            return number
        except (TypeError, ValueError):
            continue
    return 0


def estimate_amplitude(row):
    high = pick_number(row, "high")
    low = pick_number(row, "low")
    prev = pick_number(row, "pre_close")
    if not prev:
        return 0
    return (high - low) / prev * 100


def median(values):
    cleaned = [value for value in values if isinstance(value, (int, float))]
    return round(statistics.median(cleaned), 4) if cleaned else 0


def weighted_average(rows, value_key, weight_key):
    total_weight = sum(max(row.get(weight_key, 0), 0) for row in rows)
    if total_weight <= 0:
        return median([row.get(value_key, 0) for row in rows])
    return sum(row.get(value_key, 0) * max(row.get(weight_key, 0), 0) for row in rows) / total_weight


def clamp(value, low, high):
    return max(low, min(high, value))


def dedupe_rows(rows):
    seen = set()
    result = []
    for row in rows:
        code = row.get("code")
        if code in seen:
            continue
        seen.add(code)
        result.append(row)
    return result


def format_cn_money(value):
    number = float(value or 0)
    if number >= 1_0000_0000_0000:
        return f"{number / 1_0000_0000_0000:.2f}万亿"
    if number >= 1_0000_0000:
        return f"{number / 1_0000_0000:.2f}亿"
    if number >= 1_0000:
        return f"{number / 1_0000:.2f}万"
    return f"{number:.0f}"


def format_signed_pct(value):
    number = float(value or 0)
    return f"{number:+.2f}%"


def trade_date_to_iso(trade_date):
    text = str(trade_date)
    return f"{text[:4]}-{text[4:6]}-{text[6:8]}"


def escape_html(text):
    return (
        str(text)
        .replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&#39;")
    )


def load_dotenv(path):
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        os.environ.setdefault(key, value)


if __name__ == "__main__":
    main()
