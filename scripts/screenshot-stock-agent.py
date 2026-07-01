import json
import math
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

import tushare as ts

from serenity_skill import get_serenity_bottleneck_prompt


if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")


ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
CACHE_DIR = DATA_DIR / "tushare-cache"
DEFAULT_TUSHARE_URL = "https://api.tushare.pro"

THEME_RULES = [
    ("半导体", ["半导体", "芯片", "集成电路", "电子", "元件", "光电", "气体"]),
    ("先进材料", ["化工", "新材", "材料", "玻璃", "陶瓷", "塑料", "小金属", "有色", "金属"]),
    ("机器人/高端制造", ["机器人", "设备", "机械", "自动化", "仪器", "电气"]),
    ("AI/通信算力", ["通信", "软件", "互联网", "计算机", "数据", "信息"]),
    ("汽车/电力链", ["汽车", "电池", "电气", "电源", "充电", "储能"]),
    ("医药生物", ["医药", "生物", "医疗", "制药"]),
    ("消费/服饰", ["食品", "饮料", "服饰", "家居", "传媒", "旅游"]),
]


def main():
    load_dotenv(ROOT / ".env")
    input_path = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    payload = json.loads(input_path.read_text(encoding="utf-8")) if input_path and input_path.exists() else {}
    question = str(payload.get("question") or "请总结当前股票池。").strip()
    analysis = payload.get("analysis") or {}
    context = build_context(question, analysis)
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        emit_json({
            "agent": "TradingAgents-style",
            "status": "skipped",
            "answer": "OPENAI_API_KEY 未配置，无法调用 DeepSeek。当前只能展示本地数据摘要。",
            "summaryBullets": local_summary(analysis),
            "leaderCandidates": context.get("leaderCandidates", []),
            "caveats": ["未调用模型。"],
        })
        return

    base_url = (os.getenv("DEEPSEEK_BASE_URL") or os.getenv("OPENAI_BASE_URL") or "https://api.deepseek.com").rstrip("/")
    model = os.getenv("SCREENSHOT_AGENT_MODEL") or os.getenv("DEEPSEEK_V4_PRO_MODEL") or "deepseek-v4-pro"
    try:
        result = call_agent(base_url, api_key, model, question, context)
        result["agent"] = "TradingAgents-style"
        result["status"] = "completed"
        result["model"] = model
        emit_json(result)
    except Exception as exc:
        emit_json({
            "agent": "TradingAgents-style",
            "status": "failed",
            "model": model,
            "answer": f"DeepSeek 调用失败：{str(exc)[:300]}",
            "summaryBullets": local_summary(analysis),
            "leaderCandidates": context.get("leaderCandidates", []),
            "caveats": ["模型失败，返回本地候选和摘要。"],
        })


class TushareClient:
    def __init__(self, token):
        self.pro = ts.pro_api(token)
        self.pro._DataApi__http_url = os.getenv("TUSHARE_URL", DEFAULT_TUSHARE_URL)
        self.sleep_ms = int(os.getenv("TUSHARE_SLEEP_MS", "250"))

    def query(self, api_name, params=None, fields=""):
        params = params or {}
        cache_path = cache_file(api_name, params, fields)
        if cache_path.exists() and time.time() - cache_path.stat().st_mtime < 6 * 60 * 60:
            return json.loads(cache_path.read_text(encoding="utf-8"))
        df = self.pro.query(api_name, fields=fields, **params)
        rows = sanitize_json_value(df.to_dict("records") if df is not None else [])
        cache_path.write_text(json.dumps(rows, ensure_ascii=False, allow_nan=False), encoding="utf-8")
        if self.sleep_ms > 0:
            time.sleep(self.sleep_ms / 1000)
        return rows


def build_context(question, analysis):
    compact = compact_analysis(analysis)
    context = {
        "analysis": compact,
        "leaderCandidates": [],
        "dataUsed": ["current_screenshot_analysis"],
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
    }
    if wants_leaders(question):
        leaders, used = fetch_leader_candidates(question, analysis)
        context["leaderCandidates"] = leaders
        context["dataUsed"].extend(used)
    return context


def compact_analysis(analysis):
    return {
        "summary": analysis.get("summary") or {},
        "themes": (analysis.get("themes") or [])[:20],
        "stocks": [compact_stock(stock) for stock in (analysis.get("stocks") or [])[:120]],
    }


def compact_stock(stock):
    return {
        "tsCode": stock.get("tsCode"),
        "name": stock.get("name"),
        "theme": stock.get("theme"),
        "sector": stock.get("sector"),
        "thsConcepts": stock.get("thsConcepts"),
        "thsIndustries": stock.get("thsIndustries"),
        "themeSource": stock.get("themeSource"),
        "sectorSource": stock.get("sectorSource"),
        "area": stock.get("area"),
        "market": stock.get("market"),
        "speculationLogic": stock.get("speculationLogic"),
        "trend": stock.get("trend"),
        "basic": stock.get("basic"),
        "chain": stock.get("deepseekChain") or stock.get("chain"),
    }


def wants_leaders(question):
    return any(word in question for word in ["龙头", "领涨", "板块", "题材", "行业排名", "最强", "leader"])


def fetch_leader_candidates(question, analysis):
    token = os.getenv("TUSHARE_TOKEN") or os.getenv("TS_TOKEN")
    if not token:
        return [], ["tushare_missing_token"]
    client = TushareClient(token)
    trade_date = latest_trade_date(client)
    basics = fetch_stock_basic(client)
    basics_by_code = {str(row.get("ts_code") or ""): row for row in basics}
    daily = {row.get("ts_code"): row for row in client.query("daily", {"trade_date": trade_date}, "ts_code,trade_date,close,pct_chg,vol,amount")}
    daily_basic = {
        row.get("ts_code"): row
        for row in client.query("daily_basic", {"trade_date": trade_date}, "ts_code,turnover_rate,volume_ratio,pe_ttm,pb,total_mv,circ_mv")
    }
    targets = infer_targets(question, analysis)
    ths_rows, ths_used = fetch_ths_target_leaders(client, targets, basics_by_code, daily, daily_basic)
    if ths_rows:
        return ths_rows[:30], ["tushare.ths_index", "tushare.ths_member", "tushare.daily", "tushare.daily_basic", f"trade_date:{trade_date}", f"targets:{','.join(targets)}"] + ths_used
    rows = []
    for basic in basics:
        code = str(basic.get("ts_code") or "")
        name = str(basic.get("name") or "")
        industry = str(basic.get("industry") or "")
        if not is_ts_code(code) or not is_mainland_stock_name(name):
            continue
        text = f"{name} {industry} {classify_theme(name + ' ' + industry)}"
        if targets and not any(target in text for target in targets):
            continue
        merged = build_leader_row(basic, daily.get(code, {}), daily_basic.get(code, {}))
        rows.append(merged)
    rows.sort(key=lambda row: row["leaderScore"], reverse=True)
    return rows[:30], ["tushare.stock_basic", "tushare.daily", "tushare.daily_basic", f"trade_date:{trade_date}", f"targets:{','.join(targets) or 'all'}"]


def infer_targets(question, analysis):
    targets = []
    for theme, _ in THEME_RULES:
        if theme in question:
            targets.append(theme)
    for theme in analysis.get("themes") or []:
        value = str(theme.get("theme") or "")
        if value and value in question:
            targets.append(value)
    for stock in analysis.get("stocks") or []:
        for field in ("theme", "sector"):
            value = str(stock.get(field) or "")
            if value and value in question:
                targets.append(value)
        for field in ("thsConcepts", "thsIndustries"):
            for value in stock.get(field) or []:
                value = str(value or "")
                if value and value in question:
                    targets.append(value)
    if not targets and any(word in question for word in ["当前", "这个股票池", "这些股票"]):
        targets = [str(item.get("theme") or "") for item in (analysis.get("themes") or [])[:3]]
    return list(dict.fromkeys([target for target in targets if target]))


def fetch_ths_target_leaders(client, targets, basics_by_code, daily, daily_basic):
    if os.getenv("SCREENSHOT_USE_THS", "1") == "0" or not targets:
        return [], []
    index_rows = fetch_ths_index_rows(client)
    matched = []
    for target in targets:
        target_text = str(target or "").strip()
        if not target_text:
            continue
        for row in index_rows:
            name = clean_ths_name(row.get("name") or "")
            if is_broad_ths_name(name):
                continue
            if name and (name in target_text or target_text in name):
                matched.append(row)
    deduped = []
    seen = set()
    for row in matched:
        code = str(row.get("ts_code") or "")
        if code and code not in seen:
            deduped.append(row)
            seen.add(code)
    limit = int(os.getenv("SCREENSHOT_AGENT_THS_INDEX_LIMIT", "8"))
    rows = []
    used = []
    for index in deduped[:limit]:
        index_code = str(index.get("ts_code") or "")
        index_name = clean_ths_name(index.get("name") or "")
        members = []
        for params in ({"ts_code": index_code, "is_new": "Y"}, {"ts_code": index_code}):
            try:
                members = client.query("ths_member", params, "ts_code,name,con_code,con_name,is_new")
                if members:
                    break
            except Exception:
                members = []
        used.append(f"{index_name}:{index_code}")
        for member in members:
            code = str(member.get("con_code") or "")
            basic = basics_by_code.get(code) or {"ts_code": code, "name": member.get("con_name") or ""}
            if not is_ts_code(code) or not is_mainland_stock_name(str(basic.get("name") or "")):
                continue
            row = build_leader_row(basic, daily.get(code, {}), daily_basic.get(code, {}))
            row["theme"] = index_name
            row["rankLogic"] = f"同花顺板块 {index_name} 成分股，按市值、成交额、涨跌幅、换手率、量比综合排序。"
            rows.append(row)
    rows.sort(key=lambda row: row["leaderScore"], reverse=True)
    return rows, used


def fetch_ths_index_rows(client):
    rows = []
    for index_type in ("N", "I"):
        try:
            part = client.query("ths_index", {"exchange": "A", "type": index_type}, "ts_code,name,type,exchange,count,list_date")
        except Exception:
            try:
                part = client.query("ths_index", {"type": index_type}, "ts_code,name,type,exchange,count,list_date")
            except Exception:
                part = []
        for row in part:
            row["type"] = str(row.get("type") or index_type).upper()
            rows.append(row)
    return rows


def clean_ths_name(value):
    name = str(value or "").strip()
    for suffix in ("概念股", "概念", "板块", "同花顺"):
        if name.endswith(suffix) and len(name) > len(suffix) + 1:
            name = name[: -len(suffix)]
    return name.strip()


def is_broad_ths_name(name):
    blocked_keywords = [
        "融资融券", "深股通", "沪股通", "标普道琼斯", "富时罗素", "MSCI", "转融券",
        "上证", "中证", "沪深300", "创业板综", "深证成指", "A股"
    ]
    return any(keyword in str(name or "") for keyword in blocked_keywords)


def build_leader_row(basic, daily, daily_basic):
    total_mv = to_float(daily_basic.get("total_mv"))
    amount = to_float(daily.get("amount"))
    pct_chg = to_float(daily.get("pct_chg"))
    turnover = to_float(daily_basic.get("turnover_rate"))
    volume_ratio = to_float(daily_basic.get("volume_ratio"))
    score = math.log10(max(total_mv, 1)) * 22 + math.log10(max(amount, 1)) * 18 + pct_chg * 2 + turnover + volume_ratio * 3
    name = str(basic.get("name") or "")
    industry = str(basic.get("industry") or "")
    return {
        "tsCode": basic.get("ts_code"),
        "name": name,
        "industry": industry,
        "theme": classify_theme(f"{name} {industry}"),
        "market": basic.get("market"),
        "area": basic.get("area"),
        "close": to_float(daily.get("close")),
        "pctChg": pct_chg,
        "amount": amount,
        "turnoverRate": turnover,
        "volumeRatio": volume_ratio,
        "totalMv": total_mv,
        "circMv": to_float(daily_basic.get("circ_mv")),
        "peTtm": to_float(daily_basic.get("pe_ttm")),
        "pb": to_float(daily_basic.get("pb")),
        "leaderScore": round(score, 2),
    }


def call_agent(base_url, api_key, model, question, context):
    schema = {
        "answer": "直接回答用户问题",
        "summaryBullets": ["要点"],
        "leaderCandidates": [{"tsCode": "", "name": "", "reason": "", "rankLogic": ""}],
        "followUps": ["后续可问的问题"],
        "dataUsed": ["数据源"],
        "caveats": ["限制"],
    }
    messages = [
        {
            "role": "system",
            "content": (
                "你是TradingAgents-style A股研究委员会：基本面/产业链、技术趋势、题材情绪、风险、组合经理五个视角。"
                "你必须只使用输入中的当前股票池和Tushare候选数据，不得编造新闻、公告、业绩或未提供的数据。"
                "如果用户问板块/题材龙头，只能在leaderCandidates或当前股票池中比较，并说明排序逻辑。"
                "不提供投资承诺，不建议期权交易。返回严格JSON，中文内容。\n"
                + get_serenity_bottleneck_prompt()
            ),
        },
        {
            "role": "user",
            "content": (
                f"用户问题：{question}\n"
                f"输出JSON形状：{json.dumps(schema, ensure_ascii=False)}\n"
                f"可用数据：{json.dumps(context, ensure_ascii=False)}"
            )[:120000],
        },
    ]
    body = json.dumps({"model": model, "temperature": 0.2, "response_format": {"type": "json_object"}, "messages": messages}, ensure_ascii=False).encode("utf-8")
    request = urllib.request.Request(
        f"{base_url}/chat/completions",
        data=body,
        headers={"content-type": "application/json", "authorization": f"Bearer {api_key}"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=int(os.getenv("SCREENSHOT_AGENT_TIMEOUT", "120"))) as response:
            raw = response.read().decode("utf-8")
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="ignore")
        raise RuntimeError(f"DeepSeek API {exc.code}: {detail[:300]}") from exc
    data = json.loads(raw)
    content = data.get("choices", [{}])[0].get("message", {}).get("content") or "{}"
    parsed = parse_json_object(content)
    parsed["dataUsed"] = list(dict.fromkeys((parsed.get("dataUsed") or []) + context.get("dataUsed", [])))
    if not parsed.get("leaderCandidates") and context.get("leaderCandidates"):
        parsed["leaderCandidates"] = context["leaderCandidates"][:10]
    return parsed


def local_summary(analysis):
    summary = analysis.get("summary") or {}
    themes = analysis.get("themes") or []
    stocks = analysis.get("stocks") or []
    return [
        f"当前股票数：{summary.get('stockCount', len(stocks))}",
        f"题材数：{summary.get('themeCount', len(themes))}",
        "主要题材：" + "、".join([str(item.get("theme")) for item in themes[:5] if item.get("theme")]),
    ]


def latest_trade_date(client):
    end = datetime.now().strftime("%Y%m%d")
    start = (datetime.now() - timedelta(days=20)).strftime("%Y%m%d")
    rows = client.query("trade_cal", {"exchange": "SSE", "start_date": start, "end_date": end, "is_open": "1"}, "cal_date,is_open")
    dates = sorted(str(row.get("cal_date")) for row in rows if str(row.get("is_open")) in ("1", "1.0"))
    if not dates:
        raise RuntimeError("Tushare trade_cal returned no open day.")
    return dates[-1]


def fetch_stock_basic(client):
    return client.query("stock_basic", {"exchange": "", "list_status": "L"}, "ts_code,symbol,name,area,industry,market,list_date")


def classify_theme(text):
    for theme, keywords in THEME_RULES:
        if any(keyword in text for keyword in keywords):
            return theme
    return "综合题材"


def is_ts_code(value):
    return len(value) == 9 and value[:6].isdigit() and value[6:] in (".SH", ".SZ", ".BJ")


def is_mainland_stock_name(name):
    return name and not any(flag in name for flag in ["ST", "退"])


def to_float(value):
    try:
        if value is None or value == "":
            return 0
        number = float(value)
        return number if math.isfinite(number) else 0
    except (TypeError, ValueError):
        return 0


def cache_file(api_name, params, fields):
    key = json.dumps({"api": api_name, "params": params, "fields": fields}, sort_keys=True, ensure_ascii=False)
    import hashlib
    return CACHE_DIR / f"{api_name}-{hashlib.sha1(key.encode('utf-8')).hexdigest()}.json"


def parse_json_object(content):
    try:
        return json.loads(content)
    except json.JSONDecodeError:
        start = content.find("{")
        end = content.rfind("}")
        if start >= 0 and end > start:
            return json.loads(content[start : end + 1])
        raise


def emit_json(payload):
    print(json.dumps(sanitize_json_value(payload), ensure_ascii=False, allow_nan=False))


def sanitize_json_value(value):
    if isinstance(value, float):
        return value if math.isfinite(value) else 0
    if isinstance(value, dict):
        return {key: sanitize_json_value(item) for key, item in value.items()}
    if isinstance(value, list):
        return [sanitize_json_value(item) for item in value]
    return value


def load_dotenv(path):
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


if __name__ == "__main__":
    main()
