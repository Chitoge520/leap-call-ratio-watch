import csv
import base64
import html
import json
import math
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import requests
import seaborn as sns


ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "output" / "three-theme-research-20260621"
OUT.mkdir(parents=True, exist_ok=True)

STOCKS = [
    ("688300.SH", "sh688300", "1.688300", "联瑞新材", "硅微粉", "高性能球形硅微粉"),
    ("688733.SH", "sh688733", "1.688733", "壹石通", "硅微粉", "相邻粉体材料"),
    ("688535.SH", "sh688535", "1.688535", "华海诚科", "硅微粉", "下游封装材料"),
    ("688035.SH", "sh688035", "1.688035", "德邦科技", "硅微粉", "下游电子胶黏剂"),
    ("600703.SH", "sh600703", "1.600703", "三安光电", "氮化镓", "GaN射频与功率平台"),
    ("688396.SH", "sh688396", "1.688396", "华润微", "氮化镓", "综合功率半导体平台"),
    ("600460.SH", "sh600460", "1.600460", "士兰微", "氮化镓", "综合功率器件平台"),
    ("002023.SZ", "sz002023", "0.002023", "海特高新", "氮化镓", "射频与航空电子映射"),
    ("300726.SZ", "sz300726", "0.300726", "宏达电子", "钽电容", "高可靠钽电容与元器件"),
    ("000733.SZ", "sz000733", "0.000733", "振华科技", "钽电容", "高可靠元器件平台"),
    ("000962.SZ", "sz000962", "0.000962", "东方钽业", "钽电容", "电容器级钽粉与钽丝"),
    ("603678.SH", "sh603678", "1.603678", "火炬电子", "钽电容", "陶瓷电容相邻映射"),
]

THEME_COLORS = {"硅微粉": "#5477C4", "氮化镓": "#CC6F47", "钽电容": "#71B436"}
TOKENS = {"surface": "#FCFCFD", "panel": "#FFFFFF", "ink": "#1F2430", "muted": "#6F768A", "grid": "#E6E8F0", "axis": "#D7DBE7"}


def session():
    client = requests.Session()
    client.trust_env = False
    client.headers.update({"User-Agent": "Mozilla/5.0", "Referer": "https://finance.sina.com.cn/"})
    return client


def fetch_daily(client, symbol):
    url = "https://quotes.sina.cn/cn/api/json_v2.php/CN_MarketDataService.getKLineData"
    response = client.get(url, params={"symbol": symbol, "scale": 240, "ma": "no", "datalen": 45}, timeout=30)
    response.raise_for_status()
    rows = response.json()
    frame = pd.DataFrame(rows)
    if frame.empty:
        raise RuntimeError(f"No daily data for {symbol}")
    frame["date"] = pd.to_datetime(frame["day"])
    for column in ["open", "high", "low", "close", "volume"]:
        frame[column] = pd.to_numeric(frame[column], errors="coerce")
    return frame.dropna(subset=["close"]).sort_values("date").tail(20).reset_index(drop=True)


def fetch_snapshot(client, secids):
    url = "https://push2.eastmoney.com/api/qt/ulist.np/get"
    fields = "f12,f14,f2,f3,f9,f23,f20,f21,f6,f8,f124"
    response = client.get(url, params={"secids": ",".join(secids), "fields": fields}, timeout=30)
    response.raise_for_status()
    rows = response.json().get("data", {}).get("diff", [])
    return {str(row.get("f12")): row for row in rows}


def metrics(frame):
    close = frame["close"].astype(float)
    daily_return = close.pct_change().dropna()
    running_high = close.cummax()
    drawdown = close / running_high - 1
    avg_volume = frame["volume"].iloc[:-1].mean() if len(frame) > 1 else frame["volume"].mean()
    return {
        "start_date": frame["date"].iloc[0].strftime("%Y-%m-%d"),
        "end_date": frame["date"].iloc[-1].strftime("%Y-%m-%d"),
        "start_close": close.iloc[0],
        "end_close": close.iloc[-1],
        "return_pct": (close.iloc[-1] / close.iloc[0] - 1) * 100,
        "max_drawdown_pct": drawdown.min() * 100,
        "annualized_vol_pct": daily_return.std(ddof=1) * math.sqrt(252) * 100,
        "range_pct": (frame["high"].max() / frame["low"].min() - 1) * 100,
        "latest_volume_ratio": frame["volume"].iloc[-1] / avg_volume if avg_volume else np.nan,
        "up_days": int((daily_return > 0).sum()),
        "observations": int(len(frame)),
    }


def chart_theme():
    sns.set_theme(style="whitegrid", rc={
        "figure.facecolor": TOKENS["surface"], "axes.facecolor": TOKENS["panel"],
        "axes.edgecolor": TOKENS["axis"], "axes.labelcolor": TOKENS["ink"],
        "grid.color": TOKENS["grid"], "grid.linewidth": 0.8,
        "font.family": "sans-serif", "font.sans-serif": ["Microsoft YaHei", "SimHei", "Segoe UI", "DejaVu Sans"],
    })


def add_header(fig, title, subtitle, left=0.08):
    fig.text(left, 0.985, title, ha="left", va="top", fontsize=15, fontweight="semibold", color=TOKENS["ink"])
    fig.text(left, 0.945, subtitle, ha="left", va="top", fontsize=9.5, color=TOKENS["muted"])


def render_charts(daily, summary):
    chart_theme()
    theme_order = ["硅微粉", "氮化镓", "钽电容"]
    fig, axes = plt.subplots(3, 1, figsize=(11, 12), sharex=True, sharey=False)
    fig.subplots_adjust(top=0.90, hspace=0.38, left=0.08, right=0.95, bottom=0.08)
    add_header(fig, "最近20个交易日归一化走势", "首日收盘价=100；数据截至2026年6月18日，前复权未启用")
    styles = ["-", "--", "-.", ":"]
    for ax, theme in zip(axes, theme_order):
        part = daily[daily["theme"] == theme]
        for idx, (name, rows) in enumerate(part.groupby("name", sort=False)):
            ax.plot(rows["date"], rows["normalized_close"], label=name, color=THEME_COLORS[theme],
                    linestyle=styles[idx % len(styles)], linewidth=1.7, marker="o", markersize=2.5, markevery=[-1])
        ax.axhline(100, color="#7A828F", linestyle="--", linewidth=1)
        ax.set_title(theme, loc="left", fontsize=11, fontweight="semibold", color=TOKENS["ink"])
        ax.set_ylabel("指数")
        ax.legend(loc="upper left", frameon=False, ncol=4, fontsize=8)
        ax.grid(axis="x", linestyle=":")
        sns.despine(ax=ax)
    axes[-1].set_xlabel("交易日")
    fig.autofmt_xdate(rotation=0)
    fig.savefig(OUT / "normalized-trend.png", dpi=180, bbox_inches="tight", facecolor=TOKENS["surface"])
    plt.close(fig)

    plot = summary.sort_values("return_pct")
    fig, ax = plt.subplots(figsize=(11, 7.8))
    fig.subplots_adjust(top=0.86, left=0.17, right=0.94, bottom=0.10)
    colors = [THEME_COLORS[t] if value >= 0 else "#CEDFFE" for t, value in zip(plot["theme"], plot["return_pct"])]
    edges = [THEME_COLORS[t] for t in plot["theme"]]
    bars = ax.barh(plot["name"], plot["return_pct"], color=colors, edgecolor=edges, linewidth=1)
    ax.axvline(0, color=TOKENS["ink"], linewidth=1)
    span = max(abs(plot["return_pct"].min()), abs(plot["return_pct"].max()), 1)
    ax.set_xlim(min(-span * 0.25, plot["return_pct"].min() * 1.18), plot["return_pct"].max() * 1.20)
    for bar, value in zip(bars, plot["return_pct"]):
        ax.text(value + (0.9 if value >= 0 else -0.9), bar.get_y() + bar.get_height()/2,
                f"{value:+.1f}%", va="center", ha="left" if value >= 0 else "right", fontsize=8.5, color=TOKENS["ink"])
    ax.set_xlabel("区间涨跌幅")
    ax.xaxis.set_major_formatter(lambda x, pos: f"{x:.0f}%")
    ax.grid(axis="y", visible=False)
    add_header(fig, "最近20个交易日涨跌幅", "同一口径比较12只候选股；浅色表示区间收益为负")
    sns.despine(ax=ax)
    fig.savefig(OUT / "period-return.png", dpi=180, bbox_inches="tight", facecolor=TOKENS["surface"])
    plt.close(fig)


def fmt(value, digits=1):
    if value is None or pd.isna(value):
        return "—"
    return f"{value:,.{digits}f}"


def build_html(summary, theme_stats):
    trend_uri = "data:image/png;base64," + base64.b64encode((OUT / "normalized-trend.png").read_bytes()).decode("ascii")
    return_uri = "data:image/png;base64," + base64.b64encode((OUT / "period-return.png").read_bytes()).decode("ascii")
    top = summary.sort_values("return_pct", ascending=False).iloc[0]
    weakest = summary.sort_values("return_pct").iloc[0]
    strongest_theme = theme_stats.sort_values("mean_return_pct", ascending=False).iloc[0]
    rows = []
    for _, row in summary.sort_values(["theme", "return_pct"], ascending=[True, False]).iterrows():
        rows.append(
            f"<tr><td>{html.escape(row['theme'])}</td><td><strong>{html.escape(row['name'])}</strong><br><span>{row['ts_code']}</span></td>"
            f"<td>{html.escape(row['role'])}</td><td class='num'>{fmt(row['return_pct'])}%</td>"
            f"<td class='num'>{fmt(row['max_drawdown_pct'])}%</td><td class='num'>{fmt(row['annualized_vol_pct'])}%</td>"
            f"<td class='num'>{fmt(row['latest_volume_ratio'],2)}x</td><td class='num'>{fmt(row['pe_ttm'],2)}</td>"
            f"<td class='num'>{fmt(row['market_cap_yi'])}</td></tr>"
        )

    theme_rows = "".join(
        f"<tr><td>{r.theme}</td><td class='num'>{fmt(r.mean_return_pct)}%</td><td class='num'>{fmt(r.median_return_pct)}%</td>"
        f"<td class='num'>{fmt(r.mean_drawdown_pct)}%</td><td>{html.escape(r.leader)}</td></tr>"
        for r in theme_stats.itertuples()
    )

    report = f"""<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>硅微粉、氮化镓与钽电容：产业瓶颈与近月交易研究</title>
<style>
:root{{--ink:#1f2430;--muted:#6f768a;--line:#e6e8f0;--blue:#5477c4;--orange:#cc6f47;--olive:#71b436;--panel:#fff;--surface:#f7f8fb}}
*{{box-sizing:border-box}}body{{margin:0;background:var(--surface);color:var(--ink);font-family:"Microsoft YaHei","Segoe UI",sans-serif}}
main{{max-width:1080px;margin:auto;padding:48px 30px 80px}}header{{border-top:5px solid var(--blue);padding-top:24px;margin-bottom:30px}}
h1{{font-size:34px;line-height:1.22;margin:0 0 10px;letter-spacing:0}}h2{{font-size:23px;margin:0 0 14px;letter-spacing:0}}h3{{font-size:17px;margin:24px 0 10px;letter-spacing:0}}
p,li{{line-height:1.75}}.meta,.source-note{{color:var(--muted);font-size:14px}}section{{margin:34px 0}}
.summary{{background:#eef3ff;border:1px solid #cedffe;padding:22px 26px;border-radius:6px}}.summary li+li{{margin-top:9px}}
.callout{{border-left:4px solid var(--orange);background:#fff3ed;padding:14px 18px;margin:18px 0}}
.positive{{color:#386411;font-weight:700}}.warning{{color:#804126;font-weight:700}}
figure{{margin:20px 0 26px;background:#fff;border:1px solid var(--line);padding:18px;border-radius:6px}}figure img{{width:100%;height:auto;display:block}}figcaption{{font-size:13px;color:var(--muted);margin-top:10px;line-height:1.5}}
.table-wrap{{overflow-x:auto;background:#fff;border:1px solid var(--line);border-radius:6px}}table{{border-collapse:collapse;width:100%;font-size:13px}}th,td{{padding:11px 12px;border-bottom:1px solid var(--line);text-align:left;vertical-align:middle}}th{{background:#f1f3f8;white-space:nowrap}}td.num{{text-align:right;font-family:Consolas,monospace;white-space:nowrap}}td span{{color:var(--muted);font-size:12px}}
.three{{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}}.block{{background:#fff;border:1px solid var(--line);padding:18px;border-radius:6px}}.block.silica{{border-top:4px solid var(--blue)}}.block.gan{{border-top:4px solid var(--orange)}}.block.tantalum{{border-top:4px solid var(--olive)}}
a{{color:#2e4780}}@media(max-width:760px){{main{{padding:28px 16px 56px}}h1{{font-size:27px}}.three{{grid-template-columns:1fr}}}}
</style></head><body><main data-report-audience="product stakeholders">
<header data-contract-section="title"><h1>硅微粉、氮化镓与钽电容：产业瓶颈与近月交易研究</h1>
<p class="meta">Serenity 产业链瓶颈框架 | 最近20个交易日：{summary.start_date.min()} 至 {summary.end_date.max()} | 生成日期：2026年6月21日</p></header>

<section class="summary" data-contract-section="executive-summary"><h2>Executive Summary</h2><ul>
<li><strong>Tushare故障与是否交易日无关。</strong> 项目配置的自定义Tushare地址连续30秒超时；绕过系统代理改连官方接口后，官方返回“token不对”。因此根因是自定义数据节点不可用叠加Token不被官方接口接受，而不是周末。</li>
<li><strong>近月交易最强的是{top['name']}。</strong> 最近20个交易日上涨{top['return_pct']:.1f}%，而{weakest['name']}表现最弱（{weakest['return_pct']:.1f}%）；最强主题为{strongest_theme['theme']}，等权平均收益{strongest_theme['mean_return_pct']:.1f}%。这反映资金热度，不等于产业壁垒。</li>
<li><strong>产业瓶颈排序仍是硅微粉、钽材料/高可靠认证、GaN规模制造。</strong> 联瑞新材、东方钽业/宏达电子、英诺赛科/三安光电分别是三条链的核心验证对象，但估值与波动已经显著放大。</li>
</ul></section>

<section data-contract-section="key-findings"><h2>近月行情显示题材进入高波动定价阶段</h2>
<p>下图将每只股票的首日收盘价设为100。它回答的是“资金在过去一个月如何交易这些方向”，不是“公司壁垒是否成立”。当涨幅、振幅和估值同时扩张时，应把新增仓位条件从题材确认提高到订单、产能利用率和利润兑现。</p>
<figure><img src="{trend_uri}" alt="三大主题候选股最近20个交易日归一化走势"><figcaption>数据：新浪财经日K接口；20个实际交易日，未进行复权。折线通过颜色区分主题、线型区分个股。</figcaption></figure>
<p>横向比较显示个股分化远大于主题之间的平均差异。短期领先者可能承担更高的回撤风险，因此报告将最大回撤、波动率和量能变化与区间收益一并列示。</p>
<figure><img src="{return_uri}" alt="候选股最近20个交易日涨跌幅"><figcaption>数据：新浪财经日K接口。涨跌幅按区间首尾收盘价计算，不代表投资建议。</figcaption></figure>

<h3>主题层面的交易统计</h3><div class="table-wrap"><table><thead><tr><th>主题</th><th>等权平均涨跌</th><th>中位数涨跌</th><th>平均最大回撤</th><th>区间领涨</th></tr></thead><tbody>{theme_rows}</tbody></table></div>

<h3>个股量价与估值快照</h3><div class="table-wrap"><table><thead><tr><th>主题</th><th>公司</th><th>产业角色</th><th>20日涨跌</th><th>最大回撤</th><th>年化波动</th><th>末日量比</th><th>TTM PE</th><th>市值/亿元</th></tr></thead><tbody>{''.join(rows)}</tbody></table></div>
<p class="source-note">行情与估值快照截至2026年6月18日。PE为行情源口径；亏损或利润剧烈变化的公司不应机械使用PE比较。</p></section>

<section><h2>三个方向的瓶颈并不在同一层</h2><div class="three">
<article class="block silica"><h3>硅微粉：材料参数与客户认证</h3><p><strong>核心链条：</strong>AI/HPC与高速交换机 → 先进封装、M8-M10覆铜板 → EMC/Underfill/CCL → Low α、低损耗球形二氧化硅。</p><p><strong>首要验证：</strong>联瑞新材。公司披露高性能覆铜板用球形二氧化硅收入占比上升，并建设年产3600吨超纯球形粉体项目。瓶颈来自放射性、介损、粒径、表面改性和批量一致性，而不是普通硅粉。</p></article>
<article class="block gan"><h3>氮化镓：良率、可靠性与规模制造</h3><p><strong>核心链条：</strong>AI服务器电源/快充/车载与5G/6G射频 → GaN器件 → 外延、晶圆制造与封装。</p><p><strong>首要验证：</strong>英诺赛科的功率GaN规模化、三安光电的射频与硅基GaN平台。三安已披露650V/100V器件开发及2000片/月硅基GaN产能，但2025年集团仍亏损，技术进展尚未完全传导至利润。</p></article>
<article class="block tantalum"><h3>钽电容：材料与高可靠认证双瓶颈</h3><p><strong>核心链条：</strong>钽资源 → 高比容钽粉/钽丝 → 阳极及介质 → 高可靠钽电容 → 航空航天、军工、服务器与SSD。</p><p><strong>首要验证：</strong>东方钽业对应材料瓶颈，宏达电子对应客户认证和高可靠制造。宏达2025年钽电容收入同比下降2.18%，说明公司增长不能简单归因于钽电容景气。</p></article>
</div></section>

<section data-contract-section="recommended-next-steps"><h2>建议把观察重点从题材切换到兑现指标</h2><ol>
<li><strong>联瑞新材：</strong>跟踪3600吨项目投产节奏、高端球形二氧化硅收入占比、毛利率与客户认证，避免只追踪M8-M10概念热度。</li>
<li><strong>东方钽业：</strong>跟踪高比容高纯钽粉销量、钽粉/钽丝价格及高端产品占比；资源价格上涨若不能传导至利润，不构成有效催化。</li>
<li><strong>宏达电子：</strong>拆分钽与非钽收入，关注高可靠需求恢复、应收账款和经营现金流；钽电容收入重新增长后再提高主题评分。</li>
<li><strong>英诺赛科/三安光电：</strong>重点看产能利用率、良率、客户量产、GaN收入和业务毛利率，区分技术发布与真实收入。</li>
</ol></section>

<section data-contract-section="further-questions"><h2>仍需继续验证的问题</h2><ul>
<li>联瑞3600吨新增产能对应的客户认证和实际稼动率是多少？高端产品的吨价和毛利优势能否持续？</li>
<li>功率GaN扩产是否快于AI服务器电源、汽车和快充需求，导致价格与产能利用率承压？</li>
<li>东方钽业高比容钽粉批量销售的收入占比，以及宏达电子钽业务恢复的拐点，何时能在分部数据中确认？</li>
</ul></section>

<section data-contract-section="caveats-and-assumptions"><h2>口径、假设与风险</h2><div class="callout"><p><strong>数据源限制：</strong>本报告的近月行情来自新浪财经日K，估值快照来自东方财富；Tushare未作为本次行情控制源。历史价格未复权，适合观察一个月资金交易，不适合长期收益归因。产业与财务事实优先使用公司2025年年报。市场价格、估值和行业供需会快速变化。</p></div>
<p class="source-note"><strong>主要来源：</strong>
<a href="https://static.cninfo.com.cn/finalpage/2026-04-22/1225139290.PDF">联瑞新材2025年报</a>、
<a href="https://static.cninfo.com.cn/finalpage/2026-04-25/1225193540.PDF">三安光电2025年报</a>、
<a href="https://static.cninfo.com.cn/finalpage/2026-04-24/1225167028.PDF">宏达电子2025年报</a>、
<a href="https://static.cninfo.com.cn/finalpage/2026-03-31/1225053398.PDF">东方钽业2025年报</a>、
<a href="https://static.cninfo.com.cn/finalpage/2026-04-29/1225246300.PDF">振华科技2025年报</a>。</p></section>
</main></body></html>"""
    (OUT / "report.html").write_text(report, encoding="utf-8")


def main():
    client = session()
    summary_cache_path = OUT / "one-month-summary.csv"
    daily_cache_path = OUT / "one-month-daily.csv"
    cached_summary = pd.read_csv(summary_cache_path) if summary_cache_path.exists() else pd.DataFrame()
    cached_daily = pd.read_csv(daily_cache_path) if daily_cache_path.exists() else pd.DataFrame()
    cached_summary_by_code = (
        cached_summary.set_index("ts_code").to_dict("index")
        if not cached_summary.empty and "ts_code" in cached_summary.columns
        else {}
    )
    try:
        snapshots = fetch_snapshot(client, [item[2] for item in STOCKS])
    except Exception as exc:
        print(f"Eastmoney snapshot unavailable, using cached values: {exc}")
        snapshots = {}
    daily_parts = []
    summaries = []
    for ts_code, sina_symbol, _, name, theme, role in STOCKS:
        try:
            frame = fetch_daily(client, sina_symbol)
        except Exception as exc:
            cached_rows = cached_daily[cached_daily["ts_code"] == ts_code].copy() if not cached_daily.empty else pd.DataFrame()
            if cached_rows.empty:
                raise RuntimeError(f"No live or cached daily data for {ts_code}") from exc
            print(f"Sina daily data unavailable for {ts_code}, using cache: {exc}")
            frame = cached_rows.drop(columns=["ts_code", "name", "theme", "role", "normalized_close"], errors="ignore")
            frame["date"] = pd.to_datetime(frame["date"])
        frame["ts_code"] = ts_code
        frame["name"] = name
        frame["theme"] = theme
        frame["role"] = role
        frame["normalized_close"] = frame["close"] / frame["close"].iloc[0] * 100
        daily_parts.append(frame)
        row = metrics(frame)
        snapshot = snapshots.get(ts_code.split(".")[0], {})
        cached = cached_summary_by_code.get(ts_code, {})

        def snapshot_value(field, divisor, cache_field):
            value = snapshot.get(field)
            if value not in (None, "-"):
                return float(value) / divisor
            cached_value = cached.get(cache_field)
            return float(cached_value) if cached_value is not None and not pd.isna(cached_value) else np.nan

        row.update({
            "ts_code": ts_code, "name": name, "theme": theme, "role": role,
            "price": snapshot_value("f2", 100, "price"),
            "change_pct": snapshot_value("f3", 100, "change_pct"),
            "pe_ttm": snapshot_value("f9", 100, "pe_ttm"),
            "pb": snapshot_value("f23", 100, "pb"),
            "market_cap_yi": snapshot_value("f20", 1e8, "market_cap_yi"),
            "turnover_pct": snapshot_value("f8", 100, "turnover_pct"),
        })
        summaries.append(row)
    daily = pd.concat(daily_parts, ignore_index=True)
    summary = pd.DataFrame(summaries)
    theme_stats = summary.groupby("theme", as_index=False).agg(
        mean_return_pct=("return_pct", "mean"), median_return_pct=("return_pct", "median"),
        mean_drawdown_pct=("max_drawdown_pct", "mean"))
    leaders = summary.loc[summary.groupby("theme")["return_pct"].idxmax(), ["theme", "name"]].rename(columns={"name": "leader"})
    theme_stats = theme_stats.merge(leaders, on="theme")
    daily.to_csv(OUT / "one-month-daily.csv", index=False, encoding="utf-8-sig")
    summary.to_csv(OUT / "one-month-summary.csv", index=False, encoding="utf-8-sig")
    theme_stats.to_csv(OUT / "theme-summary.csv", index=False, encoding="utf-8-sig")
    render_charts(daily, summary)
    build_html(summary, theme_stats)
    notes = {
        "report_mode": "html", "audience": "product stakeholders",
        "time_window": [summary["start_date"].min(), summary["end_date"].max()],
        "chart_map": [
            {"section": "近月行情", "type": "small multiples line", "asset": "normalized-trend.png", "claim": "观察各主题内部的资金路径与分化"},
            {"section": "区间比较", "type": "ranked horizontal bar", "asset": "period-return.png", "claim": "比较12只候选股20个交易日收益"},
        ],
        "sources": ["Sina CN_MarketDataService.getKLineData", "Eastmoney ulist snapshot", "CNINFO 2025 annual reports"],
        "omissions": {"Tushare": "custom endpoint timeout; official endpoint rejected configured token", "adjusted_prices": "Sina endpoint returned unadjusted daily prices"},
    }
    (OUT / "source-notes.json").write_text(json.dumps(notes, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"output": str(OUT), "rows": len(daily), "summary": summaries}, ensure_ascii=False))


if __name__ == "__main__":
    main()
