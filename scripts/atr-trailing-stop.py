import json
import math
import os
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import tushare as ts


if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")


ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
CACHE_DIR = DATA_DIR / "tushare-cache"
DEFAULT_TUSHARE_URL = "https://api.tushare.pro"
MINUTE_FREQS = {"1min", "5min", "15min", "30min", "60min"}


def emit_progress(progress, stage, message=None):
    if os.getenv("ATR_PROGRESS") != "1":
        return
    payload = {
        "progress": progress,
        "stage": stage,
        "message": message or stage,
        "ts": datetime.now(timezone.utc).isoformat(),
    }
    print("__ATR_PROGRESS__" + json.dumps(payload, ensure_ascii=False), flush=True)


def main():
    load_dotenv(ROOT / ".env")
    emit_progress(3, "初始化 ATR 脚本", "正在读取配置和参数")
    payload = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8")) if len(sys.argv) > 1 else {}
    token = os.getenv("TUSHARE_TOKEN") or os.getenv("TS_TOKEN")
    if not token:
        emit_json({"error": "Missing TUSHARE_TOKEN"})
        return

    client = TushareClient(token)
    emit_progress(12, "读取股票基础信息", "正在调用 Tushare stock_basic 解析股票代码")
    basics = fetch_stock_basic(client)
    stock = resolve_stock(str(payload.get("query") or ""), basics)
    if not stock:
        emit_json({"error": "未能匹配股票。请输入 603124.SH、603124 或股票名称。"})
        return

    timeframe = normalize_timeframe(payload.get("timeframe") or "day")
    emit_progress(34, "拉取 K 线", f"正在调用 Tushare 获取 {stock['ts_code']} 的 {timeframe} K 线")
    bars = fetch_bars(client, stock["ts_code"], timeframe, int(payload.get("bars") or 240))
    emit_progress(68, "计算 ATR 指标", "正在计算 ATR、均线、突破窗口和交易信号")
    params = {
        "atrPeriod": clamp_int(payload.get("atrPeriod"), 2, 60, 14),
        "atrMultiplier": clamp_float(payload.get("atrMultiplier"), 0.5, 10, 3.0),
        "breakoutWindow": clamp_int(payload.get("breakoutWindow"), 5, 120, 20),
        "takeProfitR": clamp_float(payload.get("takeProfitR"), 0.5, 10, 2.0),
        "maFast": clamp_int(payload.get("maFast"), 3, 120, 20),
        "maSlow": clamp_int(payload.get("maSlow"), 10, 250, 60),
    }
    result = build_strategy(stock, timeframe, bars, params)
    emit_progress(92, "生成交易计划", "ATR 止损、止盈和历史信号已计算完成")
    emit_json(result)


class TushareClient:
    def __init__(self, token):
        self.pro = ts.pro_api(token)
        self.pro._DataApi__http_url = os.getenv("TUSHARE_URL", DEFAULT_TUSHARE_URL)
        self.sleep_ms = int(os.getenv("TUSHARE_SLEEP_MS", "250"))

    def query(self, api_name, params=None, fields=""):
        params = params or {}
        cache_path = cache_file(api_name, params, fields)
        if cache_path.exists() and time.time() - cache_path.stat().st_mtime < 10 * 60:
            return json.loads(cache_path.read_text(encoding="utf-8"))
        df = self.pro.query(api_name, fields=fields, **params)
        rows = sanitize_json_value(df.to_dict("records") if df is not None else [])
        cache_path.write_text(json.dumps(rows, ensure_ascii=False, allow_nan=False), encoding="utf-8")
        if self.sleep_ms > 0:
            time.sleep(self.sleep_ms / 1000)
        return rows


def fetch_stock_basic(client):
    return client.query("stock_basic", {"exchange": "", "list_status": "L"}, "ts_code,symbol,name,area,industry,market,list_date")


def resolve_stock(query, basics):
    text = query.strip().upper().replace("．", ".")
    if not text:
        return None
    by_code = {str(row.get("ts_code") or "").upper(): row for row in basics}
    by_symbol = {str(row.get("symbol") or ""): row for row in basics}
    if text in by_code:
        return by_code[text]
    if len(text) == 6 and text.isdigit() and text in by_symbol:
        return by_symbol[text]
    raw = query.strip()
    exact = [row for row in basics if str(row.get("name") or "") == raw]
    if exact:
        return exact[0]
    contains = [row for row in basics if raw and raw in str(row.get("name") or "")]
    if len(contains) == 1:
        return contains[0]
    if contains:
        contains.sort(key=lambda row: len(str(row.get("name") or "")))
        return contains[0]
    return None


def normalize_timeframe(value):
    text = str(value or "day").strip().lower()
    if text in ("d", "day", "daily", "日k", "日线"):
        return "day"
    if text in MINUTE_FREQS:
        return text
    return "day"


def fetch_bars(client, ts_code, timeframe, limit):
    end_dt = datetime.now()
    if timeframe == "day":
        start = (end_dt - timedelta(days=max(limit * 3, 365))).strftime("%Y%m%d")
        end = end_dt.strftime("%Y%m%d")
        rows = client.query("daily", {"ts_code": ts_code, "start_date": start, "end_date": end}, "ts_code,trade_date,open,high,low,close,vol,amount")
        bars = [normalize_daily_bar(row) for row in rows]
        return sorted(bars, key=lambda row: row["datetime"])[-limit:]

    return fetch_minute_bars(client, ts_code, timeframe, limit)


def fetch_minute_bars(client, ts_code, timeframe, limit):
    cache_path = CACHE_DIR / f"pro_bar-{ts_code.replace('.', '_')}-{timeframe}-{limit}.json"
    if cache_path.exists() and time.time() - cache_path.stat().st_mtime < 10 * 60:
        return json.loads(cache_path.read_text(encoding="utf-8"))
    start_dt = datetime.now() - timedelta(days=90)
    try:
        df = ts.pro_bar(
            api=client.pro,
            ts_code=ts_code,
            freq=timeframe,
            start_date=start_dt.strftime("%Y%m%d"),
            end_date=datetime.now().strftime("%Y%m%d"),
        )
    except Exception as exc:
        raise RuntimeError(f"Tushare 分钟K线读取失败，可能需要更高权限或该频率不可用：{exc}") from exc
    rows = df.to_dict("records") if df is not None else []
    bars = [normalize_minute_bar(row) for row in rows]
    bars = sorted([bar for bar in bars if bar["close"] > 0], key=lambda row: row["datetime"])[-limit:]
    cache_path.write_text(json.dumps(sanitize_json_value(bars), ensure_ascii=False, allow_nan=False), encoding="utf-8")
    return bars


def normalize_daily_bar(row):
    return {
        "datetime": str(row.get("trade_date") or ""),
        "open": to_float(row.get("open")),
        "high": to_float(row.get("high")),
        "low": to_float(row.get("low")),
        "close": to_float(row.get("close")),
        "volume": to_float(row.get("vol")),
        "amount": to_float(row.get("amount")),
    }


def normalize_minute_bar(row):
    dt = str(row.get("trade_time") or row.get("datetime") or row.get("trade_date") or row.get("date") or "")
    return {
        "datetime": dt,
        "open": to_float(row.get("open")),
        "high": to_float(row.get("high")),
        "low": to_float(row.get("low")),
        "close": to_float(row.get("close")),
        "volume": to_float(row.get("vol") or row.get("volume")),
        "amount": to_float(row.get("amount")),
    }


def build_strategy(stock, timeframe, bars, params):
    if len(bars) < max(params["atrPeriod"], params["breakoutWindow"], params["maSlow"]) + 5:
        return {
            "stock": normalize_stock(stock),
            "timeframe": timeframe,
            "params": params,
            "bars": bars,
            "error": f"K线数量不足：{len(bars)}。请增加样本或换日K。",
        }
    enriched = enrich_bars(bars, params)
    trades, current = simulate_atr_strategy(enriched, params)
    latest = enriched[-1]
    previous = enriched[-2]
    buy_trigger = max(row["high"] for row in enriched[-params["breakoutWindow"] - 1:-1])
    atr = latest.get("atr") or 0
    suggested_stop = round(latest["close"] - atr * params["atrMultiplier"], 3)
    suggested_target = round(latest["close"] + (latest["close"] - suggested_stop) * params["takeProfitR"], 3)
    action = build_action(latest, previous, buy_trigger, current)
    return {
        "stock": normalize_stock(stock),
        "timeframe": timeframe,
        "params": params,
        "summary": {
            "latestDatetime": latest["datetime"],
            "latestClose": latest["close"],
            "atr": round(atr, 3),
            "atrPct": round(atr / latest["close"] * 100, 2) if latest["close"] else 0,
            "maFast": round(latest.get("maFast") or 0, 3),
            "maSlow": round(latest.get("maSlow") or 0, 3),
            "buyTrigger": round(buy_trigger, 3),
            "suggestedStop": suggested_stop,
            "suggestedTarget": suggested_target,
            "trendState": trend_state(latest),
            "action": action,
        },
        "currentPosition": current,
        "trades": trades[-80:],
        "bars": enriched[-160:],
    }


def enrich_bars(bars, params):
    rows = [dict(row) for row in bars]
    trs = []
    for index, row in enumerate(rows):
        prev_close = rows[index - 1]["close"] if index else row["close"]
        tr = max(row["high"] - row["low"], abs(row["high"] - prev_close), abs(row["low"] - prev_close))
        trs.append(tr)
        row["tr"] = round(tr, 4)
    atr_values = wilder_atr(trs, params["atrPeriod"])
    closes = [row["close"] for row in rows]
    for index, row in enumerate(rows):
        row["atr"] = round(atr_values[index], 4) if atr_values[index] is not None else None
        row["maFast"] = avg(closes[max(0, index - params["maFast"] + 1): index + 1]) if index + 1 >= params["maFast"] else None
        row["maSlow"] = avg(closes[max(0, index - params["maSlow"] + 1): index + 1]) if index + 1 >= params["maSlow"] else None
    return rows


def wilder_atr(trs, period):
    values = [None] * len(trs)
    if len(trs) < period:
        return values
    first = avg(trs[:period])
    values[period - 1] = first
    previous = first
    for index in range(period, len(trs)):
        previous = (previous * (period - 1) + trs[index]) / period
        values[index] = previous
    return values


def simulate_atr_strategy(rows, params):
    trades = []
    position = None
    start = max(params["atrPeriod"], params["breakoutWindow"], params["maSlow"])
    for index in range(start, len(rows)):
        row = rows[index]
        prev_rows = rows[index - params["breakoutWindow"]: index]
        breakout = max(item["high"] for item in prev_rows)
        atr = row.get("atr") or 0
        trend_ok = row.get("maFast") and row.get("maSlow") and row["close"] >= row["maFast"] >= row["maSlow"]
        if not position:
            if row["close"] > breakout and trend_ok:
                stop = row["close"] - atr * params["atrMultiplier"]
                risk = row["close"] - stop
                position = {
                    "entryDatetime": row["datetime"],
                    "entryPrice": round(row["close"], 3),
                    "highest": row["high"],
                    "stop": round(stop, 3),
                    "target": round(row["close"] + risk * params["takeProfitR"], 3),
                    "status": "open",
                }
                trades.append({"type": "buy", "datetime": row["datetime"], "price": round(row["close"], 3), "reason": "突破N日高点且均线多头", "stop": position["stop"], "target": position["target"]})
            continue

        position["highest"] = max(position["highest"], row["high"])
        trail = position["highest"] - atr * params["atrMultiplier"]
        position["stop"] = round(max(position["stop"], trail), 3)
        if row["low"] <= position["stop"]:
            exit_price = position["stop"]
            trades.append({"type": "sell", "datetime": row["datetime"], "price": round(exit_price, 3), "reason": "跌破ATR移动止损", "returnPct": round((exit_price / position["entryPrice"] - 1) * 100, 2)})
            position = None
        elif row["high"] >= position["target"]:
            exit_price = position["target"]
            trades.append({"type": "take_profit", "datetime": row["datetime"], "price": round(exit_price, 3), "reason": f"达到{params['takeProfitR']}R止盈", "returnPct": round((exit_price / position["entryPrice"] - 1) * 100, 2)})
            position = None
    return trades, position


def build_action(latest, previous, buy_trigger, position):
    if position:
        distance = (latest["close"] / position["stop"] - 1) * 100 if position["stop"] else 0
        return {
            "state": "hold",
            "label": "持有/跟踪",
            "message": f"持仓按ATR移动止损跟踪，当前止损 {position['stop']}，距离约 {distance:.2f}%。",
        }
    if latest["close"] > buy_trigger and previous["close"] <= buy_trigger:
        return {"state": "buy_watch", "label": "突破买点", "message": f"收盘突破前高 {buy_trigger:.3f}，满足买点观察。"}
    if latest["close"] > buy_trigger:
        return {"state": "extended", "label": "已突破", "message": "价格已在突破位上方，等待回踩或新一轮结构。"}
    return {"state": "wait", "label": "等待买点", "message": f"下一观察买点为突破 {buy_trigger:.3f}。"}


def trend_state(row):
    if row.get("maFast") and row.get("maSlow") and row["close"] >= row["maFast"] >= row["maSlow"]:
        return "多头趋势"
    if row.get("maFast") and row["close"] >= row["maFast"]:
        return "趋势修复"
    return "弱势/震荡"


def normalize_stock(row):
    return {
        "tsCode": row.get("ts_code"),
        "name": row.get("name") or "",
        "industry": row.get("industry") or "",
        "market": row.get("market") or "",
        "area": row.get("area") or "",
    }


def clamp_int(value, min_value, max_value, fallback):
    try:
        return max(min_value, min(max_value, int(value)))
    except (TypeError, ValueError):
        return fallback


def clamp_float(value, min_value, max_value, fallback):
    try:
        return max(min_value, min(max_value, float(value)))
    except (TypeError, ValueError):
        return fallback


def avg(values):
    return sum(values) / max(len(values), 1)


def to_float(value):
    try:
        if value is None or value == "":
            return 0
        number = float(value)
        return round(number, 4) if math.isfinite(number) else 0
    except (TypeError, ValueError):
        return 0


def cache_file(api_name, params, fields):
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    key = json.dumps({"api": api_name, "params": params, "fields": fields}, sort_keys=True, ensure_ascii=False)
    import hashlib
    return CACHE_DIR / f"{api_name}-{hashlib.sha1(key.encode('utf-8')).hexdigest()}.json"


def sanitize_json_value(value):
    if isinstance(value, float):
        return value if math.isfinite(value) else 0
    if isinstance(value, dict):
        return {key: sanitize_json_value(item) for key, item in value.items()}
    if isinstance(value, list):
        return [sanitize_json_value(item) for item in value]
    return value


def emit_json(payload):
    print(json.dumps(sanitize_json_value(payload), ensure_ascii=False, allow_nan=False))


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
