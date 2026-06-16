import json
import os
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import tushare as ts


ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data"
CACHE_DIR = DATA_DIR / "tushare-kline-cache"
DEFAULT_TUSHARE_URL = "https://api.tushare.pro"


def main():
    load_dotenv(ROOT / ".env")
    ts_code = (sys.argv[1] if len(sys.argv) > 1 else "").strip().upper()
    days = int(sys.argv[2]) if len(sys.argv) > 2 else 120
    if not is_valid_ts_code(ts_code):
        raise SystemExit(json.dumps({"error": "Invalid ts_code"}, ensure_ascii=False))

    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_path = CACHE_DIR / f"{ts_code.replace('.', '_')}-{days}.json"
    if cache_path.exists() and time.time() - cache_path.stat().st_mtime < 6 * 60 * 60:
        print(cache_path.read_text(encoding="utf-8"))
        return

    token = os.getenv("TUSHARE_TOKEN") or os.getenv("TS_TOKEN")
    if not token:
        raise SystemExit(json.dumps({"error": "Missing TUSHARE_TOKEN"}, ensure_ascii=False))

    end_date = datetime.now().strftime("%Y%m%d")
    start_date = (datetime.now() - timedelta(days=max(days * 3, 240))).strftime("%Y%m%d")
    pro = ts.pro_api(token)
    pro._DataApi__http_url = os.getenv("TUSHARE_URL", DEFAULT_TUSHARE_URL)
    df = pro.daily(ts_code=ts_code, start_date=start_date, end_date=end_date)
    rows = df.to_dict("records") if df is not None else []
    rows = sorted(rows, key=lambda row: str(row.get("trade_date") or ""))[-days:]
    bars = [normalize_bar(row) for row in rows]
    payload = {
        "tsCode": ts_code,
        "days": days,
        "source": "tushare.daily",
        "generatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z"),
        "bars": bars,
    }
    text = json.dumps(payload, ensure_ascii=False)
    cache_path.write_text(text, encoding="utf-8")
    print(text)


def is_valid_ts_code(value):
    return len(value) == 9 and value[:6].isdigit() and value[6:] in (".SH", ".SZ", ".BJ")


def normalize_bar(row):
    return {
        "date": str(row.get("trade_date") or ""),
        "open": to_float(row.get("open")),
        "high": to_float(row.get("high")),
        "low": to_float(row.get("low")),
        "close": to_float(row.get("close")),
        "volume": to_float(row.get("vol")),
        "amount": to_float(row.get("amount")),
    }


def to_float(value):
    try:
        if value is None or value == "":
            return 0
        return round(float(value), 4)
    except (TypeError, ValueError):
        return 0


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
