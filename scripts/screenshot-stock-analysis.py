import json
import math
import os
import sys
import time
import urllib.error
import urllib.request
from collections import defaultdict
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

CHAIN_RULES = {
    "半导体": ("上游：半导体材料、电子特气、硅片、靶材、设备零部件", "中游：晶圆制造、封测、功率/模拟/存储芯片", "下游：AI服务器、汽车电子、消费电子、工业控制"),
    "先进材料": ("上游：矿产资源、基础化工、金属/非金属原料", "中游：高性能材料、复合材料、精细化工加工", "下游：半导体、新能源、航空航天、消费电子"),
    "机器人/高端制造": ("上游：伺服、减速器、传感器、控制器、机床", "中游：专用设备、自动化产线、检测设备", "下游：汽车、电子、半导体、工业制造"),
    "AI/通信算力": ("上游：光模块、PCB、连接器、射频器件、芯片", "中游：通信设备、服务器、软件平台", "下游：运营商、云厂商、AI应用、政企数字化"),
    "汽车/电力链": ("上游：锂电材料、磁材、功率器件、铜铝资源", "中游：电池、电机电控、热管理、充换电", "下游：新能源车、储能、电网、工商业用能"),
    "医药生物": ("上游：原料药、耗材、研发服务、设备", "中游：药品、器械、诊断、生物制品", "下游：医院、药店、医保、消费医疗"),
    "消费/服饰": ("上游：品牌、设计、渠道、供应链", "中游：制造、营销、库存周转", "下游：线下门店、电商、出海和新消费场景"),
}


def main():
    load_dotenv(ROOT / ".env")
    DATA_DIR.mkdir(exist_ok=True)
    CACHE_DIR.mkdir(exist_ok=True)
    input_path = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    payload = json.loads(input_path.read_text(encoding="utf-8")) if input_path and input_path.exists() else {"entries": []}
    raw_text = str(payload.get("rawText") or "")
    entries = normalize_entries(payload.get("entries") or [])

    token = os.getenv("TUSHARE_TOKEN") or os.getenv("TS_TOKEN")
    if not token:
        result = build_fallback(entries, "Missing TUSHARE_TOKEN. 名称解析需要 Tushare stock_basic。")
        emit_json(result)
        return

    client = TushareClient(token)
    try:
        trade_date = latest_trade_date(client)
        basics = fetch_stock_basic(client)
        entries = resolve_entries(entries, raw_text, basics)
        if not entries:
            emit_json({"stocks": [], "themes": [], "summary": {"error": "未能匹配到A股股票代码或股票名称。"}})
            return
        basics_by_code = {row.get("ts_code"): row for row in basics}
        daily_by_code = {row.get("ts_code"): row for row in fetch_daily(client, trade_date, [item["tsCode"] for item in entries])}
        daily_basic_by_code = {row.get("ts_code"): row for row in fetch_daily_basic(client, trade_date, [item["tsCode"] for item in entries])}
        ths_profiles = fetch_ths_profiles(client, [item["tsCode"] for item in entries])
        stocks = []
        for entry in entries:
            code = entry["tsCode"]
            bars = fetch_kline(client, code, 120)
            stocks.append(build_stock(entry, basics_by_code.get(code, {}), daily_by_code.get(code, {}), daily_basic_by_code.get(code, {}), bars, ths_profiles.get(code, {})))
        result = build_result(stocks, trade_date, "tushare")
        result = enrich_with_deepseek(result, raw_text)
    except Exception as exc:
        result = build_fallback(entries, str(exc))
    emit_json(result)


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


def normalize_entries(entries):
    result = []
    seen = set()
    for entry in entries:
        code = str(entry.get("tsCode") or "").strip().upper()
        if not is_ts_code(code) or code in seen:
            continue
        result.append({"tsCode": code, "name": str(entry.get("name") or "").strip(), "sourceLine": str(entry.get("sourceLine") or "").strip()})
        seen.add(code)
    return result


def resolve_entries(entries, raw_text, basics):
    result = []
    seen = set()
    by_code = {str(row.get("ts_code") or "").upper(): row for row in basics}
    by_symbol = {str(row.get("symbol") or "").strip(): row for row in basics if row.get("symbol")}

    for entry in entries:
        code = str(entry.get("tsCode") or "").upper()
        row = by_code.get(code)
        if not row or code in seen:
            continue
        result.append({
            "tsCode": code,
            "name": str(row.get("name") or entry.get("name") or "").strip(),
            "sourceLine": entry.get("sourceLine") or "",
            "sourceType": "code",
        })
        seen.add(code)

    text = normalize_input_text(raw_text)
    if not text:
        return result

    for token in extract_manual_tokens(text):
        row = by_symbol.get(token)
        if row:
            code = str(row.get("ts_code") or "").upper()
            if is_ts_code(code) and code not in seen:
                result.append({
                    "tsCode": code,
                    "name": str(row.get("name") or "").strip(),
                    "sourceLine": token,
                    "sourceType": "symbol",
                })
                seen.add(code)

    stock_rows = sorted(
        [row for row in basics if is_ts_code(str(row.get("ts_code") or "").upper()) and len(str(row.get("name") or "")) >= 2],
        key=lambda row: len(str(row.get("name") or "")),
        reverse=True,
    )
    for row in stock_rows:
        code = str(row.get("ts_code") or "").upper()
        name = str(row.get("name") or "").strip()
        if code in seen or not name:
            continue
        if name in text:
            result.append({
                "tsCode": code,
                "name": name,
                "sourceLine": name,
                "sourceType": "name",
            })
            seen.add(code)
        if len(result) >= int(os.getenv("SCREENSHOT_STOCK_MAX_MATCHES", "120")):
            break

    return result


def normalize_input_text(value):
    return str(value or "").replace("．", ".").replace("\u3000", " ").strip()


def extract_manual_tokens(text):
    tokens = []
    for raw in text.replace(",", " ").replace("，", " ").replace("、", " ").replace(";", " ").replace("；", " ").split():
        token = raw.strip().upper()
        if len(token) == 6 and token.isdigit():
            tokens.append(token)
        elif len(token) == 9 and is_ts_code(token):
            tokens.append(token[:6])
    return tokens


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


def fetch_daily(client, trade_date, codes):
    rows = client.query("daily", {"trade_date": trade_date}, "ts_code,trade_date,open,high,low,close,pre_close,change,pct_chg,vol,amount")
    code_set = set(codes)
    return [row for row in rows if row.get("ts_code") in code_set]


def fetch_daily_basic(client, trade_date, codes):
    rows = client.query("daily_basic", {"trade_date": trade_date}, "ts_code,trade_date,turnover_rate,volume_ratio,pe_ttm,pb,ps_ttm,total_mv,circ_mv")
    code_set = set(codes)
    return [row for row in rows if row.get("ts_code") in code_set]


def fetch_ths_profiles(client, codes):
    if os.getenv("SCREENSHOT_USE_THS", "1") == "0":
        return {}
    code_set = {code for code in codes if is_ts_code(str(code))}
    profiles = {code: {"themes": [], "industries": []} for code in code_set}
    if not code_set:
        return profiles
    index_meta = fetch_ths_index_meta(client)
    for code in code_set:
        rows = []
        for params in ({"con_code": code, "is_new": "Y"}, {"con_code": code}):
            try:
                rows = client.query("ths_member", params, "ts_code,name,con_code,con_name,is_new")
                if rows:
                    break
            except Exception:
                rows = []
        for row in rows:
            index_code = str(row.get("ts_code") or "").strip()
            name = clean_ths_name(row.get("name") or index_meta.get(index_code, {}).get("name") or "")
            if not index_code or not name:
                continue
            index_type = str(index_meta.get(index_code, {}).get("type") or "").upper()
            bucket = "industries" if index_type == "I" else "themes"
            if name not in profiles[code][bucket]:
                profiles[code][bucket].append(name)
    return profiles


def fetch_ths_index_meta(client):
    meta = {}
    for index_type in ("N", "I"):
        try:
            rows = client.query("ths_index", {"exchange": "A", "type": index_type}, "ts_code,name,type,exchange,count,list_date")
        except Exception:
            try:
                rows = client.query("ths_index", {"type": index_type}, "ts_code,name,type,exchange,count,list_date")
            except Exception:
                rows = []
        for row in rows:
            code = str(row.get("ts_code") or "").strip()
            if code and code not in meta:
                meta[code] = {"name": clean_ths_name(row.get("name") or ""), "type": str(row.get("type") or index_type).upper()}
    return meta


def clean_ths_name(value):
    name = str(value or "").strip()
    for suffix in ("概念股", "概念", "板块", "同花顺"):
        if name.endswith(suffix) and len(name) > len(suffix) + 1:
            name = name[: -len(suffix)]
    return name.strip()


def pick_ths_values(values, limit=3, context="", kind="theme"):
    scored = []
    blocked_keywords = [
        "融资融券", "深股通", "沪股通", "标普道琼斯", "富时罗素", "MSCI", "转融券",
        "上证", "中证", "沪深300", "创业板综", "深证成指", "A股"
    ]
    seen = set()
    for index, value in enumerate(values or []):
        name = clean_ths_name(value)
        if not name or any(keyword in name for keyword in blocked_keywords) or name in seen:
            continue
        seen.add(name)
        scored.append((score_ths_value(name, context, kind, index), name))
    scored.sort(key=lambda item: item[0], reverse=True)
    return [name for _, name in scored[:limit]]


def score_ths_value(name, context="", kind="theme", index=0):
    text = str(context or "")
    score = max(0, 40 - index)
    if name and name in text:
        score += 80
    if kind == "sector":
        broad_words = ("综合", "其他", "行业", "概念", "A股")
        if any(word in name for word in broad_words):
            score -= 12
        if "Ⅱ" in name:
            score += 8
        if "Ⅲ" in name:
            score += 18
        score += min(len(name), 12)
    else:
        hot_words = ("芯片", "半导体", "机器人", "算力", "液冷", "数据中心", "锂电", "储能", "新能源汽车", "低空", "军工", "稀土", "光伏", "氟化工", "AI", "5G")
        if any(word in name for word in hot_words):
            score += 8
        if name.endswith(("成份股", "指数")):
            score -= 40
        score += max(0, 12 - len(name))
    return score


def fetch_kline(client, ts_code, days):
    end_date = datetime.now().strftime("%Y%m%d")
    start_date = (datetime.now() - timedelta(days=days * 3)).strftime("%Y%m%d")
    rows = client.query("daily", {"ts_code": ts_code, "start_date": start_date, "end_date": end_date}, "ts_code,trade_date,open,high,low,close,vol,amount,pct_chg")
    return sorted(rows, key=lambda row: str(row.get("trade_date") or ""))[-days:]


def build_stock(entry, basic, daily, daily_basic, bars, ths_profile=None):
    name = str(basic.get("name") or entry.get("name") or "")
    industry = str(basic.get("industry") or "")
    ths_profile = ths_profile or {}
    context = " ".join([name, industry, entry.get("sourceLine", "")])
    ths_themes = pick_ths_values(ths_profile.get("themes") or [], 4, context, "theme")
    ths_industries = pick_ths_values(ths_profile.get("industries") or [], 3, context, "sector")
    fallback_theme = classify_theme(" ".join([name, industry, entry.get("sourceLine", "")]))
    theme = " / ".join(ths_themes[:3]) if ths_themes else fallback_theme
    sector = " / ".join(ths_industries[:3]) if ths_industries else (industry or "待确认")
    trend = build_trend(bars)
    chain = CHAIN_RULES.get(fallback_theme, ("上游：原材料、核心零部件、技术/渠道资源", "中游：公司所处细分制造或服务环节", "下游：终端客户、行业应用和资本开支周期"))
    speculation = build_speculation(theme, trend, daily_basic)
    return {
        "tsCode": entry["tsCode"],
        "name": name or entry["tsCode"],
        "theme": theme,
        "sector": sector,
        "thsConcepts": ths_themes,
        "thsIndustries": ths_industries,
        "themeSource": "tushare.ths_member" if ths_themes else "local_rule",
        "sectorSource": "tushare.ths_member" if ths_industries else "tushare.stock_basic",
        "market": basic.get("market") or "",
        "area": basic.get("area") or "",
        "chain": {"upstream": chain[0], "midstream": chain[1], "downstream": chain[2]},
        "speculationLogic": speculation,
        "trend": trend,
        "basic": {
            "close": to_float(daily.get("close")),
            "pctChg": to_float(daily.get("pct_chg")),
            "amount": to_float(daily.get("amount")),
            "turnoverRate": to_float(daily_basic.get("turnover_rate")),
            "volumeRatio": to_float(daily_basic.get("volume_ratio")),
            "peTtm": to_float(daily_basic.get("pe_ttm")),
            "pb": to_float(daily_basic.get("pb")),
            "totalMv": to_float(daily_basic.get("total_mv")),
            "circMv": to_float(daily_basic.get("circ_mv")),
        },
        "sourceLine": entry.get("sourceLine") or "",
    }


def classify_theme(text):
    for theme, keywords in THEME_RULES:
        if any(keyword in text for keyword in keywords):
            return theme
    return "综合题材"


def build_trend(bars):
    closes = [to_float(row.get("close")) for row in bars if to_float(row.get("close")) > 0]
    if not closes:
        return {"state": "数据不足", "ma5": 0, "ma20": 0, "ma60": 0, "return20": 0, "return60": 0, "distanceFromHigh60": 0}
    latest = closes[-1]
    ma5 = avg(closes[-5:])
    ma20 = avg(closes[-20:])
    ma60 = avg(closes[-60:])
    high60 = max(closes[-60:])
    return20 = pct(latest, closes[-21]) if len(closes) > 20 else 0
    return60 = pct(latest, closes[-61]) if len(closes) > 60 else 0
    if latest >= ma20 >= ma60 and return20 > 0:
        state = "右侧强势"
    elif latest >= ma20:
        state = "趋势修复"
    elif latest < ma20 and return20 < 0:
        state = "回撤整理"
    else:
        state = "震荡观察"
    return {
        "state": state,
        "ma5": round(ma5, 2),
        "ma20": round(ma20, 2),
        "ma60": round(ma60, 2),
        "return20": round(return20, 2),
        "return60": round(return60, 2),
        "distanceFromHigh60": round(pct(latest, high60), 2),
        "historyRows": len(closes),
    }


def build_speculation(theme, trend, daily_basic):
    turnover = to_float(daily_basic.get("turnover_rate"))
    volume_ratio = to_float(daily_basic.get("volume_ratio"))
    heat = "量能温和"
    if turnover >= 12 or volume_ratio >= 2.5:
        heat = "短线资金介入明显"
    elif turnover >= 6 or volume_ratio >= 1.5:
        heat = "资金开始放量试错"
    return f"{theme}方向叠加{trend.get('state', '趋势观察')}，{heat}。后续重点看板块扩散、量能是否连续、是否出现业绩或订单催化。"


def build_result(stocks, trade_date, source):
    themes = []
    grouped = defaultdict(list)
    for stock in stocks:
        grouped[stock["theme"]].append(stock)
    for theme, items in grouped.items():
        themes.append({
            "theme": theme,
            "count": len(items),
            "stocks": [f'{item["name"]}({item["tsCode"]})' for item in items],
            "logic": build_theme_logic(theme, items),
        })
    themes.sort(key=lambda item: item["count"], reverse=True)
    return {
        "summary": {
            "tradeDate": trade_date,
            "source": source,
            "stockCount": len(stocks),
            "themeCount": len(themes),
            "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        },
        "aiStatus": {"status": "skipped", "reason": "DeepSeek not requested or unavailable."},
        "aiSummary": {},
        "themes": themes,
        "stocks": stocks,
    }


def enrich_with_deepseek(result, raw_text):
    api_key = os.getenv("OPENAI_API_KEY")
    if not api_key:
        result["aiStatus"] = {"status": "skipped", "reason": "OPENAI_API_KEY is not configured."}
        return result

    base_url = (os.getenv("DEEPSEEK_BASE_URL") or os.getenv("OPENAI_BASE_URL") or "https://api.deepseek.com").rstrip("/")
    model = os.getenv("SCREENSHOT_STOCK_MODEL") or os.getenv("DEEPSEEK_V4_FLASH_MODEL") or os.getenv("RESEARCH_ANALYSIS_MODEL") or "deepseek-v4-flash"
    payload = {
        "summary": result.get("summary", {}),
        "themes": result.get("themes", [])[:12],
        "stocks": [compact_stock_for_ai(stock) for stock in result.get("stocks", [])[:80]],
        "ocrTextSample": str(raw_text or "")[:6000],
    }
    schema_hint = {
        "stocks": [
            {
                "tsCode": "000001.SZ",
                "chainSegment": "只描述该公司在既定题材/板块中的产业链环节",
                "upstream": "基于输入题材、板块、行业和Tushare基础数据拆解上游，不改题材和板块",
                "midstream": "基于输入题材、板块、行业和Tushare基础数据拆解中游，不改炒作逻辑",
                "downstream": "基于输入题材、板块、行业和Tushare基础数据拆解下游，不改走势结论",
                "chainEvidence": "说明为什么这样拆链，只能引用输入字段",
            }
        ],
    }
    messages = [
        {
            "role": "system",
            "content": (
                "你是A股产业链拆解助手。只基于输入中已经由Tushare和本地规则确定的题材、板块、行业、走势和基础数据，"
                "补充上下游产业链拆解。严禁改变题材、板块、炒作逻辑、走势判断、基础数据或股票名单。"
                "不要编造新闻来源或未给出的公告。返回严格JSON，中文内容，不能包含Markdown。\n"
                + get_serenity_bottleneck_prompt()
            ),
        },
        {
            "role": "user",
            "content": (
                "请只做上下游产业链拆解。题材、所属板块、炒作逻辑、个股走势、基础数据必须完全以输入为准，不要重写、不要纠偏、不要新增分类。"
                "输出JSON，形状参考："
                + json.dumps(schema_hint, ensure_ascii=False)
                + "\n输入："
                + json.dumps(payload, ensure_ascii=False)
            )[:90000],
        },
    ]
    try:
        parsed = call_deepseek_json(base_url, api_key, model, messages)
        merge_ai_result(result, parsed)
        result["aiStatus"] = {"status": "completed", "model": model}
    except Exception as exc:
        result["aiStatus"] = {"status": "failed", "model": model, "error": str(exc)[:500]}
    return result


def compact_stock_for_ai(stock):
    basic = stock.get("basic") or {}
    trend = stock.get("trend") or {}
    chain = stock.get("chain") or {}
    return {
        "tsCode": stock.get("tsCode"),
        "name": stock.get("name"),
        "theme": stock.get("theme"),
        "sector": stock.get("sector"),
        "thsConcepts": stock.get("thsConcepts"),
        "thsIndustries": stock.get("thsIndustries"),
        "themeSource": stock.get("themeSource"),
        "sectorSource": stock.get("sectorSource"),
        "chain": chain,
        "speculationLogic": stock.get("speculationLogic"),
        "trend": trend,
        "basic": basic,
        "sourceLine": stock.get("sourceLine", "")[:300],
    }


def call_deepseek_json(base_url, api_key, model, messages):
    body = json.dumps(
        {
            "model": model,
            "temperature": 0.2,
            "response_format": {"type": "json_object"},
            "messages": messages,
        },
        ensure_ascii=False,
    ).encode("utf-8")
    request = urllib.request.Request(
        f"{base_url}/chat/completions",
        data=body,
        headers={
            "content-type": "application/json",
            "authorization": f"Bearer {api_key}",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=int(os.getenv("SCREENSHOT_STOCK_AI_TIMEOUT", "90"))) as response:
            raw = response.read().decode("utf-8")
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="ignore")
        raise RuntimeError(f"DeepSeek API {exc.code}: {detail[:300]}") from exc
    data = json.loads(raw)
    content = data.get("choices", [{}])[0].get("message", {}).get("content") or "{}"
    return parse_json_object(content)


def parse_json_object(content):
    try:
        return json.loads(content)
    except json.JSONDecodeError:
        start = content.find("{")
        end = content.rfind("}")
        if start >= 0 and end > start:
            return json.loads(content[start : end + 1])
        raise


def merge_ai_result(result, parsed):
    ai_rows = parsed.get("stocks") if isinstance(parsed.get("stocks"), list) else []
    by_code = {str(row.get("tsCode") or "").upper(): row for row in ai_rows if row.get("tsCode")}
    for stock in result.get("stocks", []):
        ai = by_code.get(str(stock.get("tsCode") or "").upper())
        if not ai:
            continue
        chain = stock.setdefault("deepseekChain", {})
        chain["chainSegment"] = ai.get("chainSegment") or ""
        chain["upstream"] = ai.get("upstream") or stock.get("chain", {}).get("upstream", "")
        chain["midstream"] = ai.get("midstream") or stock.get("chain", {}).get("midstream", "")
        chain["downstream"] = ai.get("downstream") or stock.get("chain", {}).get("downstream", "")
        chain["evidence"] = ai.get("chainEvidence") or ""


def build_theme_logic(theme, items):
    strong = len([item for item in items if item.get("trend", {}).get("state") in ("右侧强势", "趋势修复")])
    return f"{theme}共识票 {len(items)} 只，其中 {strong} 只处于右侧或修复状态；适合观察龙头连板/趋势中军/低位补涨之间的轮动。"


def build_fallback(entries, error):
    stocks = []
    for entry in entries:
        theme = classify_theme(entry.get("sourceLine", "") + entry.get("name", ""))
        chain = CHAIN_RULES.get(theme, ("上游：待补充", "中游：待补充", "下游：待补充"))
        stocks.append({
            "tsCode": entry["tsCode"],
            "name": entry.get("name") or entry["tsCode"],
            "theme": theme,
            "sector": "Tushare未返回",
            "chain": {"upstream": chain[0], "midstream": chain[1], "downstream": chain[2]},
            "speculationLogic": f"{theme}方向，需等待 Tushare 数据补齐走势、估值和成交验证。",
            "trend": {"state": "待取数", "historyRows": 0},
            "basic": {},
            "sourceLine": entry.get("sourceLine") or "",
        })
    result = build_result(stocks, "", "fallback")
    result["summary"]["error"] = error
    return result


def cache_file(api_name, params, fields):
    key = json.dumps({"api": api_name, "params": params, "fields": fields}, sort_keys=True, ensure_ascii=False)
    import hashlib
    return CACHE_DIR / f"{api_name}-{hashlib.sha1(key.encode('utf-8')).hexdigest()}.json"


def is_ts_code(value):
    return len(value) == 9 and value[:6].isdigit() and value[6:] in (".SH", ".SZ", ".BJ")


def to_float(value):
    try:
        if value is None or value == "":
            return 0
        number = float(value)
        return number if math.isfinite(number) else 0
    except (TypeError, ValueError):
        return 0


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


def avg(items):
    return sum(items) / max(len(items), 1)


def pct(value, base):
    return (value / base - 1) * 100 if base else 0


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
