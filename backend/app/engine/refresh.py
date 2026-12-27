"""Batch adapter for the same automatic rules used by the website."""

import argparse, json, csv, io, os, zipfile, tempfile
from pathlib import Path
from .trims import ingest, report, view


def automatic(meeting, bom, master, plan, as_of=None, forecast_weeks=1):
    return report(
        ingest(meeting, bom, master, plan), as_of=as_of, forecast_weeks=forecast_weeks
    )


def clean(value):
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


def compact(p):
    fields = [
        "location",
        "line",
        "date",
        "buyer",
        "order",
        "product",
        "code",
        "factory_result",
        "decision",
    ]
    row = {k: p[k] for k in fields}
    row.update(
        {
            stage: p["stages"][stage]["reported"]
            for stage in ("cutting", "sewing", "packing")
        }
    )
    row.update(
        {
            k: p[k]
            for k in (
                "po_qty",
                "product_po_qty",
                "source_qty",
                "plan_qty",
                "target",
                "wh_qty",
                "product_wh_qty",
            )
        }
    )
    row.update(
        pp_dates=" | ".join(p["pp_dates"]), commit_dates=" | ".join(p["commit_dates"])
    )
    row.update(
        {
            k: p[k]
            for k in (
                "pp_age",
                "commit_lead",
                "overdue_days",
                "order_overdue_days",
                "commit_after_plan_days",
            )
        }
    )
    row.update(
        reported_gaps=", ".join(p["reported_gaps"]),
        order_items=", ".join(p["pending"]["order_items"]),
        bom_pending=", ".join(p["pending"]["bom_items"]),
        master_review=p["review"],
        held_by=p["held_by"],
        **p["follow_up"],
        **p["people"],
        exceptions=" | ".join(p["exceptions"]),
        latest_comment=p["latest_comment"],
        sheet=p["sheet"],
        plan_row=p["source_row"],
        warnings=" | ".join(p["warnings"])
    )
    return row


def table(rows):
    buf = io.StringIO(newline="")
    writer = csv.writer(buf)
    for i, p in enumerate(rows):
        row = compact(p)
        if i == 0:
            writer.writerow(row.keys())
        writer.writerow([clean(v) for v in row.values()])
    return buf.getvalue().encode("utf-8-sig")


def save(data, path):
    """Write a complete replacement, preserving previous output if processing fails."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=path.parent) as tmp:
        target = Path(tmp) / "result.zip"
        with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
            for k, v in [
                ("summary", data["summary"]),
                ("dashboard", data),
                ("pending", list(view(data, "pending"))),
                ("departments", list(view(data, "departments"))),
                ("matrix", list(view(data, "matrix"))),
            ]:
                z.writestr(
                    k + ".json",
                    json.dumps(
                        v,
                        allow_nan=False,
                        ensure_ascii=False,
                        indent=2 if k == "summary" else None,
                    ),
                )
            z.writestr(
                "This_week.csv", table(p for p in data["rows"] if p["week"] == 0)
            )
            z.writestr("Forecast.csv", table(p for p in data["rows"] if p["week"] > 0))
            z.writestr(
                "Line_gaps.csv",
                table(
                    sorted(
                        (
                            p
                            for p in data["rows"]
                            if not p["week"] and p["reported_gaps"]
                        ),
                        key=lambda p: (
                            p["code"] != "NR",
                            p["date"],
                            p["location"],
                            p["line"],
                        ),
                    )
                ),
            )
            z.writestr(
                "Read_me.txt",
                """The snapshot date is in dashboard.json. Current and forecast weeks run Monday to Saturday.
Each record is a plan entry, not an order or confirmed physical receipt. Do not sum repeated PO or WH quantities.
This_week.csv contains the current Monday to Saturday. Line_gaps.csv lists NR followed by SWR for this week.
Forecast.csv is the next scheduled week by default. A blank quantity or age is unknown or not relevant.
factory_result decodes the plan. R = both reported received, SWR = only sewing received, NR = neither, NA = not applicable.
decision screens R for an open order or identity exceptions. Review is not an automatic shortage. Cutting requires independent evidence.
overdue_days measures the time since a unique order commitment for a reported gap. order_overdue_days is order scope only.
commit_after_plan_days > 0 signals that supply was promised after the scheduled plan.
PO and WH are order totals. Product fields filter the order by exact product. Target is not a planned quantity.
Purchase and merchandising contacts are from the workbooks. Department and person are suggested follow-up contacts.
An item in an order note may refer to another design on the order. See the matrix for BOM candidates.
New A4 and A5 sheets take precedence on dates with populated plans. The alternate_plans array preserves excluded records.
Use dashboard.json for the full report with source references and open questions. All files contain private company data.
""",
            )
        os.replace(target, path)


def from_folder(folder, as_of=None, forecast_weeks=1):
    folder = Path(folder)
    files = [
        folder / name
        for name in (
            "OVER ALL MEETING FILE.xlsx",
            "BOM WITH ARTICLE WISE DETAILS NEW1.xlsb",
            "Trims File Master1.xlsb",
            "OVER ALL FACTORY PLAN.xlsb",
        )
    ]

    def version():
        return [(p.stat().st_mtime_ns, p.stat().st_size) for p in files]

    before = version()
    data = automatic(*files, as_of=as_of, forecast_weeks=forecast_weeks)
    if before != version():
        raise RuntimeError(
            "Source changed during refresh. Retry after the files finish syncing."
        )
    return data


if __name__ == "__main__":
    parser = argparse.ArgumentParser(
        description="Refresh a private dashboard archive from the four original file names."
    )
    parser.add_argument("folder")
    parser.add_argument("--date", help="YYYY-MM-DD, defaults to today in India")
    parser.add_argument("--weeks", type=int, default=1)
    parser.add_argument("--out", default="Trims_Results.zip")
    args = parser.parse_args()
    if Path(args.out).suffix.lower() != ".zip":
        parser.error("Output must be a ZIP")
    data = from_folder(args.folder, args.date, args.weeks)
    save(data, args.out)
    print(json.dumps(data["summary"], indent=2))
