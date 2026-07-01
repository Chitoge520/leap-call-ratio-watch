import json
import base64
import os
import re
import secrets
import sys
from datetime import date, datetime, timedelta
from pathlib import Path
from urllib.parse import urlparse

import requests


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_API = "https://gw.datayes.com/aladdin_adventure/web"
DATAYES_RSA_PUBLIC_KEY = (
    "MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQC1l2C9UZK68IvwAshoHGCl3hU1"
    "QScNUiZiO0lBAbRq0xJonNkbOD1uUFYr0G19rlZbvlOAUWlKFmvYhnleD25yPvZzJ"
    "NLQOWIusL4TIigkGTnt7JWg77aGFBO2l9D8c6WOry8fo1h1ijavxEXl7b4tSsB/ji"
    "VHsbnsWHIQdictOQIDAQAB"
)


def load_dotenv(path=ROOT / ".env"):
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def emit(payload, exit_code=0):
    print(json.dumps(payload, ensure_ascii=False, allow_nan=False))
    raise SystemExit(exit_code)


def log(message):
    print(message, file=sys.stderr, flush=True)


class DatayesClient:
    def __init__(self):
        cookie = os.getenv("DATAYES_COOKIE", "").strip()
        self.session = requests.Session()
        self.session.trust_env = os.getenv("DATAYES_TRUST_ENV", "1") != "0"
        self.session.headers.update({
            "Accept": "application/json,text/plain,*/*",
            "Origin": "https://r.datayes.com",
            "Referer": "https://r.datayes.com/fastreport/reportSearch?type=ALL",
            "User-Agent": os.getenv(
                "DATAYES_USER_AGENT",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
            ),
        })
        self.timeout = int(os.getenv("DATAYES_TIMEOUT_SECONDS", "45"))
        if cookie:
            self.session.headers["Cookie"] = cookie
        else:
            self.login()
        api_root = os.getenv("DATAYES_API_ROOT", DEFAULT_API).rstrip("/")
        self.search_url = os.getenv(
            "DATAYES_SEARCH_URL", f"{api_root}/search/researchTable"
        )
        self.download_api = os.getenv(
            "DATAYES_DOWNLOAD_URL_TEMPLATE",
            f"{api_root}/externalReport/{{report_id}}/downloadUrl?type=download",
        )

    def login(self):
        username = os.getenv("DATAYES_USERNAME", "").strip()
        password = os.getenv("DATAYES_PASSWORD", "")
        if not username or not password:
            raise RuntimeError(
                "Missing Datayes credentials. Set DATAYES_USERNAME and DATAYES_PASSWORD in .env, "
                "or provide DATAYES_COOKIE."
            )
        login_url = os.getenv(
            "DATAYES_LOGIN_URL",
            "https://gw.datayes.com/usermaster/authenticate/web.json",
        )
        form = {
            "username": rsa_encrypt(username.strip()),
            "password": rsa_encrypt(password),
            "createDefaultAccount": "false",
            "isSlide": "false",
            "rememberMe": "true",
        }
        response = self.session.post(
            login_url,
            data=form,
            headers={"Content-Type": "application/x-www-form-urlencoded"},
            timeout=self.timeout,
        )
        response.raise_for_status()
        payload = response.json()
        result = str((payload.get("content") or {}).get("result") or "")
        if result == "SUCCESS":
            return
        if result == "CODE_REQUIRED":
            raise RuntimeError(
                "Datayes requires slider verification. Complete one manual login, then retry; "
                "the crawler does not bypass CAPTCHA."
            )
        if result == "LOCKED":
            raise RuntimeError("Datayes account is locked. Contact Datayes support before retrying.")
        if result == "FAIL":
            raise RuntimeError("Datayes rejected the configured username or password.")
        message = payload.get("message") or result or payload.get("code") or "unknown login error"
        raise RuntimeError(f"Datayes username/password login failed: {message}")

    def search(self, keywords, window_days, page_size):
        keyword_text = " ".join(keywords)
        payload = {
            "input": keyword_text,
            "reportType": "INDUSTRY",
            "pageIndex": 1,
            "pageSize": page_size,
            "source": "reportSearch",
        }
        response = self.session.get(self.search_url, params=payload, timeout=self.timeout)
        response.raise_for_status()
        data = response.json()
        if isinstance(data, dict) and data.get("code") not in (None, 0, 1, 200, "0", "200"):
            raise RuntimeError(f"Datayes search rejected the request: {data.get('message') or data.get('msg') or data.get('code')}")
        reports = extract_reports(data)
        if not reports:
            raise RuntimeError(
                "Datayes search returned no report records. Set DATAYES_SEARCH_URL and DATAYES_SEARCH_METHOD "
                "to the authorized account's current report-search API if the platform changed it."
            )
        return reports

    def download(self, report):
        report_id = str(report["reportId"])
        api_url = self.download_api.format(report_id=report_id)
        response = self.session.get(api_url, timeout=self.timeout)
        response.raise_for_status()
        payload = response.json()
        if isinstance(payload, dict) and payload.get("code") not in (None, 0, 1, 200, "0", "200"):
            raise RuntimeError(payload.get("message") or payload.get("msg") or "download URL rejected")
        download_url = find_download_url(payload)
        if not download_url:
            raise RuntimeError("downloadUrl response did not contain a URL")
        pdf = self.session.get(download_url, timeout=self.timeout)
        pdf.raise_for_status()
        content = pdf.content
        if len(content) < 1024 or not content.startswith(b"%PDF"):
            raise RuntimeError(f"downloaded content is not a valid PDF ({len(content)} bytes)")
        return content, download_url


def extract_reports(payload):
    found = {}

    def visit(value):
        if isinstance(value, list):
            for item in value:
                visit(item)
            return
        if not isinstance(value, dict):
            return
        report_id = first_value(value, "reportId", "reportID", "externalReportId", "rrID", "rrId", "id")
        title = first_value(value, "title", "reportTitle", "rrTitle", "name", "fileName", "filename")
        if report_id and title and str(report_id).isdigit():
            key = str(report_id)
            found[key] = {
                "reportId": key,
                "title": str(title).strip(),
                "broker": str(first_value(value, "broker", "orgName", "rrOrgName", "institution") or "").strip(),
                "reportDate": normalize_date(first_value(value, "reportDate", "publishDate", "publishTime", "publishTimeStm", "date")),
                "heat": to_float(first_value(value, "heat", "hot", "hotScore", "bgeScore", "score", "viewCount")),
                "metadata": value,
            }
        for child in value.values():
            if isinstance(child, (dict, list)):
                visit(child)

    visit(payload)
    return list(found.values())


def rsa_encrypt(value):
    modulus, exponent = parse_rsa_public_key(DATAYES_RSA_PUBLIC_KEY)
    key_size = (modulus.bit_length() + 7) // 8
    message = str(value).encode("utf-8")
    if len(message) > key_size - 11:
        raise RuntimeError("Datayes credential is too long for the login encryption key")
    padding_length = key_size - len(message) - 3
    padding = bytearray()
    while len(padding) < padding_length:
        chunk = secrets.token_bytes(padding_length - len(padding))
        padding.extend(byte for byte in chunk if byte != 0)
    encoded = b"\x00\x02" + bytes(padding[:padding_length]) + b"\x00" + message
    encrypted = pow(int.from_bytes(encoded, "big"), exponent, modulus)
    return base64.b64encode(encrypted.to_bytes(key_size, "big")).decode("ascii")


def parse_rsa_public_key(pem_body):
    data = base64.b64decode(pem_body)
    _, outer = read_der(data, 0, 0x30)
    algorithm_end, _ = read_der(outer, 0, 0x30)
    bit_offset = algorithm_end
    _, bit_string = read_der(outer, bit_offset, 0x03)
    if not bit_string or bit_string[0] != 0:
        raise RuntimeError("Invalid Datayes RSA public key")
    _, key_sequence = read_der(bit_string[1:], 0, 0x30)
    next_offset, modulus_bytes = read_der(key_sequence, 0, 0x02)
    _, exponent_bytes = read_der(key_sequence, next_offset, 0x02)
    return int.from_bytes(modulus_bytes, "big"), int.from_bytes(exponent_bytes, "big")


def read_der(data, offset, expected_tag):
    if offset >= len(data) or data[offset] != expected_tag:
        raise RuntimeError("Invalid DER data")
    offset += 1
    first = data[offset]
    offset += 1
    if first & 0x80:
        length_bytes = first & 0x7F
        length = int.from_bytes(data[offset:offset + length_bytes], "big")
        offset += length_bytes
    else:
        length = first
    end = offset + length
    return end, data[offset:end]


def first_value(mapping, *keys):
    for key in keys:
        value = mapping.get(key)
        if value not in (None, ""):
            return value
    return None


def find_download_url(payload):
    if isinstance(payload, str) and payload.startswith(("http://", "https://")):
        return payload
    if isinstance(payload, list):
        for item in payload:
            result = find_download_url(item)
            if result:
                return result
    if isinstance(payload, dict):
        for key in ("downloadUrl", "url", "data", "result"):
            if key in payload:
                result = find_download_url(payload[key])
                if result:
                    return result
    return ""


def normalize_date(value):
    if value in (None, ""):
        return ""
    text = str(value)
    if text.isdigit() and len(text) >= 10:
        try:
            return datetime.fromtimestamp(int(text[:13]) / (1000 if len(text) >= 13 else 1)).date().isoformat()
        except (ValueError, OSError):
            pass
    match = re.search(r"(20\d{2})[-/]?(\d{2})[-/]?(\d{2})", text)
    return "-".join(match.groups()) if match else ""


def to_float(value):
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def sanitize(value, limit=100):
    text = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", str(value or "report"))
    text = re.sub(r"\s+", " ", text).strip(" ._")
    return (text or "report")[:limit]


def select_reports(reports, limit, window_days):
    today = date.today()
    windows = [(0, 7, 2), (8, 21, 2), (22, 45, 2), (46, max(90, window_days), 2)]
    selected = []
    used = set()
    for start, end, count in windows:
        candidates = []
        for report in reports:
            try:
                age = (today - date.fromisoformat(report.get("reportDate") or "1900-01-01")).days
            except ValueError:
                age = 99999
            if start <= age <= end:
                candidates.append(report)
        candidates.sort(key=lambda item: (item.get("heat", 0), item.get("reportDate", "")), reverse=True)
        for report in candidates[:count]:
            if report["reportId"] not in used:
                used.add(report["reportId"])
                selected.append(report)
    if len(selected) < limit:
        remaining = sorted(
            reports,
            key=lambda item: (item.get("heat", 0), item.get("reportDate", "")),
            reverse=True,
        )
        for report in remaining:
            if report["reportId"] not in used:
                used.add(report["reportId"])
                selected.append(report)
            if len(selected) >= limit:
                break
    return selected[:limit]


def main():
    load_dotenv()
    raw = sys.stdin.read().strip()
    options = json.loads(raw) if raw else {}
    keywords = options.get("keywords") or []
    if isinstance(keywords, str):
        keywords = [item for item in re.split(r"[\s,;，；]+", keywords) if item]
    report_ids = options.get("reportIds") or []
    if isinstance(report_ids, str):
        report_ids = re.findall(r"\d{6,}", report_ids)
    limit = max(1, min(int(options.get("limit") or 8), 50))
    window_days = max(7, min(int(options.get("windowDays") or 90), 365))

    try:
        client = DatayesClient()
        if report_ids:
            candidates = [{"reportId": str(item), "title": f"Datayes report {item}", "reportDate": "", "heat": 0} for item in report_ids]
        else:
            candidates = client.search(keywords, window_days, max(limit * 5, 50))
        selected = select_reports(candidates, limit, window_days)
        stamp = date.today().strftime("%Y%m%d")
        base_dir = Path(os.getenv("RESEARCH_REPORT_IMPORT_DIR", str(ROOT / "data" / "research-inbox")))
        if not base_dir.is_absolute():
            base_dir = ROOT / base_dir
        output_dir = base_dir / f"datayes-{stamp}"
        output_dir.mkdir(parents=True, exist_ok=True)
        saved, failed = [], []
        for report in selected:
            try:
                content, source_url = client.download(report)
                filename = sanitize(
                    f"{report.get('reportDate') or stamp}_{report.get('title')}_{report['reportId']}"
                ) + ".pdf"
                target = output_dir / filename
                target.write_bytes(content)
                saved.append({
                    **{key: report.get(key) for key in ("reportId", "title", "broker", "reportDate", "heat")},
                    "fileName": filename,
                    "filePath": str(target),
                    "size": len(content),
                    "sourceUrl": source_url,
                })
                log(f"saved {report['reportId']} {filename}")
            except Exception as exc:
                failed.append({"reportId": report.get("reportId", ""), "title": report.get("title", ""), "error": str(exc)})
        manifest = {
            "generatedAt": datetime.now().isoformat(timespec="seconds"),
            "keywords": keywords,
            "windowDays": window_days,
            "selected": len(selected),
            "saved": saved,
            "failed": failed,
        }
        (output_dir / "manifest.json").write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8"
        )
        emit({"status": "done", "downloadDir": str(output_dir), **manifest})
    except Exception as exc:
        emit({"status": "error", "error": str(exc)}, 1)


if __name__ == "__main__":
    main()
