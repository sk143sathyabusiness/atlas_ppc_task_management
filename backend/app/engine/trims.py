"""Read-only PPC business rules. All data returned as JSON-safe dictionaries."""

import datetime as dt, json, hashlib, re, io, math
from collections import defaultdict, Counter
from pathlib import Path
from .achievement import assess, summarize, rank

try:
    from zoneinfo import ZoneInfo
except Exception:
    ZoneInfo = None

def as_of_ist(value=None):
    if value is None:
        tz = ZoneInfo('Asia/Kolkata') if ZoneInfo else dt.timezone(dt.timedelta(hours=5, minutes=30))
        return dt.datetime.now(tz).date()
    if isinstance(value, dt.datetime):
        return value.date()
    if isinstance(value, dt.date):
        return value
    text = str(value).strip()
    return dt.date.fromisoformat(text)

def age_bucket(days):
    if days is None:
        return 'missing_pp'
    if days <= 7:
        return '0-7'
    if days <= 14:
        return '8-14'
    if days <= 30:
        return '15-30'
    return '31+'

from pyxlsb import open_workbook
from openpyxl import load_workbook

try:
    from python_calamine import load_workbook as calamine_load_workbook
except Exception:  # optional fast reader
    calamine_load_workbook = None


def norm(x):
    return (
        " ".join(
            str(int(x) if isinstance(x, float) and x.is_integer() else x)
            .upper()
            .split()
        )
        if x is not None
        else ""
    )


def iso(x):
    if isinstance(x, (int, float)) and 30000 < x < 70000:
        x = dt.datetime(1899, 12, 30) + dt.timedelta(days=x)
    if isinstance(x, dt.datetime):
        return x.date().isoformat()
    if isinstance(x, dt.date):
        return x.isoformat()
    text = str(x).strip()
    try:
        return dt.date.fromisoformat(text).isoformat()
    except ValueError:
        pass
    for fmt in ("%d-%m-%Y", "%d/%m/%Y", "%d.%m.%Y"):
        try:
            return dt.datetime.strptime(text, fmt).date().isoformat()
        except ValueError:
            continue
    return None


def days(a, b):
    return (
        (dt.date.fromisoformat(a) - dt.date.fromisoformat(b)).days if a and b else None
    )


def unique(values):
    return sorted({v for v in values if v not in ("", None)})


def one(values):
    v = unique(values)
    return v[0] if len(v) == 1 else None


def read(source):
    return io.BytesIO(source) if isinstance(source, bytes) else source


def _calamine_rows(file, names=None):
    if calamine_load_workbook is None:
        raise RuntimeError("python-calamine is not installed")
    wb = calamine_load_workbook(read(file))
    wanted = {n.strip() for n in names} if names else None
    sheets = {}
    for name in wb.sheet_names:
        n = str(name).strip()
        if wanted and n not in wanted:
            continue
        sh = wb.get_sheet_by_name(name)
        rows = []
        for row_idx, row in enumerate(sh.iter_rows(), 1):
            if not row:
                continue
            mapped = {i: v for i, v in enumerate(row) if v is not None and v != ""}
            if mapped:
                rows.append((row_idx, mapped))
        sheets[n] = rows
    return sheets


def _binary_pyxlsb(file, names=None):
    sheets = {}
    with open_workbook(read(file)) as book:
        for j, n in enumerate(book.sheets, 1):
            if names and n.strip() not in names:
                continue
            with book.get_sheet(j) as sh:
                sheets[n.strip()] = [
                    (row[0].r + 1, {c.c: c.v for c in row if c.v is not None})
                    for row in sh.rows(sparse=True)
                    if row
                ]
    return sheets


def binary(file, names=None):
    try:
        sheets = _binary_pyxlsb(file, names)
        if not names or all(n in sheets for n in names):
            return sheets
    except Exception:
        sheets = None
    if calamine_load_workbook is not None:
        try:
            sheets2 = _calamine_rows(file, names)
            if not names or all(n in sheets2 for n in names):
                return sheets2
        except Exception:
            pass
    if sheets is not None:
        return sheets
    return _binary_pyxlsb(file, names)


def _meeting_row(values):
    row = dict(enumerate(values))
    for col in (17, 69, 86, 140, 151):
        value = row.get(col)
        if isinstance(value, str):
            try:
                value = float(value.strip())
            except ValueError:
                value = None
        row[col] = value if type(value) in (int, float) and math.isfinite(value) else None
    return row


def _ingest_openpyxl(meeting):
    book = load_workbook(read(meeting), read_only=True, data_only=True)
    try:
        rows = book["Sheet1"].iter_rows(values_only=True, max_col=160)
        next(rows)
        head = next(rows)
        for i, v in [
            (1, "CURRENT STATUS"),
            (11, "ORDER NO"),
            (17, "PO QTY"),
            (71, "WH QTY"),
        ]:
            if norm(head[i]) != v:
                raise ValueError("Meeting header changed: " + v)
        return [
            (i, _meeting_row(r))
            for i, r in enumerate(rows, 3)
            if len(r) > 11 and norm(r[1]) == "RUNNING" and r[11]
        ]
    finally:
        book.close()


def _ingest_calamine(meeting):
    if calamine_load_workbook is None:
        raise RuntimeError("python-calamine is not installed")
    wb = calamine_load_workbook(read(meeting))
    sh = wb.get_sheet_by_name("Sheet1") if "Sheet1" in wb.sheet_names else wb.get_sheet_by_name(wb.sheet_names[0])
    it = sh.iter_rows()
    try:
        next(it)  # title row
        head = next(it)
    except StopIteration as exc:
        raise ValueError("Meeting file is empty or missing header rows") from exc
    for i, v in [
        (1, "CURRENT STATUS"),
        (11, "ORDER NO"),
        (17, "PO QTY"),
        (71, "WH QTY"),
    ]:
        if norm(head[i] if i < len(head) else None) != v:
            raise ValueError("Meeting header changed: " + v)
    rows = []
    for idx, r in enumerate(it, 3):
        vals = r[:160] if len(r) > 160 else list(r) + [None] * (160 - len(r))
        if len(vals) > 11 and norm(vals[1]) == "RUNNING" and vals[11]:
            rows.append((idx, _meeting_row(vals)))
    return rows


def ingest(meeting, bom, master, plan):
    try:
        meeting_rows = _ingest_openpyxl(meeting)
    except Exception as err:
        try:
            meeting_rows = _ingest_calamine(meeting)
        except Exception:
            raise err
    b = binary(bom, ["BOM"]).get("BOM")
    t = binary(master, ["Master", "completed2"])
    if b is None:
        raise ValueError("BOM workbook missing 'BOM' sheet")
    if "Master" not in t:
        raise ValueError("Master workbook missing 'Master' sheet")
    if len(b) < 2 or len(t["Master"]) < 1:
        raise ValueError("Check BOM and Master layout")
    if "COMMIT" not in norm(b[1][1].get(15)) or "COMMIT" not in norm(
        t["Master"][0][1].get(11)
    ):
        raise ValueError("Check BOM and Master layout")
    return meeting_rows, b, t, binary(plan)


PLAN_VERSIONS = {"A4": ("A4", "A4 NEW"), "A5": ("A5", "A5 -NEW")}


def plans(sheets, start, end, known=None):
    for n, x in sheets.items():
        if len(x) < 3:
            continue
        top, h = x[0][1], x[1][1]
        special = n in ("OTHER PROCESS NON WD", "OTHER PROCESS WD")
        if special:
            h = x[2][1]
        for row, r in x[2:]:

            def block(
                line, di, bi, oi, pi, qi, ci, kind="target", design=None, qty=None
            ):
                day = iso(r.get(di))
                # Certain Kiabi blocks have one cell inserted or omitted. Only realign
                # if a unique neighbouring key is independently present in the meeting.
                shifted = 0
                if (
                    n == "Kiabi"
                    and known
                    and (norm(r.get(bi)), norm(r.get(oi))) not in known
                    and (norm(r.get(bi)) in CODES or norm(r.get(ci)) not in CODES)
                ):
                    candidates = [
                        d
                        for d in (-1, 1)
                        if norm(r.get(ci + d)) in CODES
                        and (norm(r.get(bi + d)), norm(r.get(oi + d))) in known
                        and isinstance(r.get(bi + d + 3), (int, float))
                    ]
                    if len(candidates) == 1:
                        shifted = candidates[0]
                        bi, oi, pi, ci, qty, design = [
                            v + shifted for v in (bi, oi, pi, ci, qty, design)
                        ]
                        qi = None  # target can fall outside the line block
                order = norm(r.get(oi))
                if (
                    not day
                    or not start <= day <= end
                    or not order
                    or not norm(r.get(bi))
                    or "CAPACITY FREE" in order
                ):
                    return
                yield dict(
                    sheet=n,
                    aligned_offset=shifted,
                    line=norm(line),
                    source_row=row,
                    date=day,
                    buyer=norm(r[bi]),
                    order=order,
                    product=norm(r.get(pi)),
                    design=norm(r.get(design)),
                    code=norm(r.get(ci)),
                    plan_qty=r.get(qi) if kind == "plan" else None,
                    target=r.get(qi) if kind == "target" else None,
                    source_qty=r.get(qty),
                )

            if n in ("A5", "A5 -NEW"):
                new = n == "A5 -NEW"
                for off, label in [(0, "Length hem"), (10, "Stitching")]:
                    yield from block(
                        label,
                        11 if off else 0,
                        3 + off,
                        4 + off,
                        (7 if new else 5) + off,
                        8 + off,
                        12 if off else None,
                        "plan" if new else "target",
                        (5 if new else 7) + off,
                        6 + off,
                    )
            elif n == "KPY Unit & Alpha Filling plan":
                for i in (1, 22):
                    yield from block(
                        "KPY" if i == 1 else "Alpha",
                        i,
                        i + 5,
                        i + 6,
                        i + 8,
                        i + 17,
                        i + 2,
                        "plan",
                        i + 7,
                        i + 9,
                    )
            elif n == "A5-FILLING":
                yield from block("Tucking", 0, 3, 4, 6, 16, 2, "plan", 5, 7)
                yield from block("Filling", 21, 26, 27, 29, 38, 23, "plan", 28, 30)
            elif special or n in ("QUILT", "PS"):
                for i, v in h.items():
                    if norm(v) == "BUYER":
                        yield from block(
                            top.get(i) or "Block column " + str(i + 1),
                            0,
                            i,
                            i + 1,
                            i + 3,
                            i + (9 if special else 7),
                            None,
                            "target",
                            i + 2,
                            i + 4,
                        )
            elif n != "wh to cutting sts" and norm(h.get(0)) == "DATE":
                for i, v in h.items():
                    if "BUYER" in norm(v) and "ORDER" in norm(h.get(i + 1)):
                        line = (
                            top.get(i - 3)
                            or top.get(i - 4)
                            or top.get(i + 3)
                            or norm(v).replace("BUYER", "")
                        )
                        target = next(
                            (
                                k
                                for k in range(i + 4, i + 9)
                                if "TARGET" in norm(h.get(k))
                            ),
                            None,
                        )
                        yield from block(
                            line,
                            0,
                            i,
                            i + 1,
                            i + 2,
                            target,
                            i - 1,
                            "target",
                            i + 4,
                            i + 3,
                        )


CODES = {
    "R": ("received", "received"),
    "SWR": ("received", "missing"),
    "NR": ("missing", "missing"),
    "NA": ("na", "na"),
}


def master_state(x):
    text = norm(x).strip(".")
    return {
        "RECEIVED": "received",
        "ALL RECEIVED": "received",
        "COMPLETED": "received",
        "PENDING": "missing",
        "NOT RECEIVED": "missing",
        "NA": "na",
    }.get(text, "unknown")


def signature(r, idx):
    return tuple(norm(r.get(i)) for i in idx)


def evidence(item, today):
    required, issued, reserved, received = [
        item.get(i) for i in ("required", "issued", "reserved", "received")
    ]
    if (
        not all(
            type(x) in (int, float) and math.isfinite(x) and x >= 0
            for x in [required, issued, reserved, received]
        )
        or required <= 0
        or received > issued
    ):
        raise ValueError("Check quantities. Line receipt must be included in issued.")
    if not all(
        item.get(k) for k in ["unit", "reference", "confirmed_by", "trim", "article"]
    ) or item.get("stage") not in ("cutting", "sewing", "packing"):
        raise ValueError("Missing trim evidence fields")
    confirmed = iso(item.get("confirmed_on"))
    if not confirmed or confirmed > today:
        raise ValueError("Invalid confirmation date")
    gap = max(0, required - issued - reserved)
    due = iso(item.get("due"))
    return dict(
        item,
        shortage=gap,
        line_balance=max(0, required - received),
        status="at_line" if received >= required else "short" if gap else "covered",
        line_days_late=(
            max(0, days(confirmed if received >= required else today, due))
            if due
            else None
        ),
    )


def report(
    snapshot,
    as_of=None,
    forecast_weeks=1,
    checks=None,
    stores=None,
    active=None,
    stage_map=None,
):
    """Compute the dashboard from a workbook snapshot. No operator inputs needed."""
    today = iso(
        as_of
        if as_of is not None
        else dt.datetime.now(dt.timezone(dt.timedelta(hours=5, minutes=30)))
    )
    if (
        not today
        or not isinstance(forecast_weeks, int)
        or not 0 <= forecast_weeks <= 52
    ):
        raise ValueError("Check date or forecast")
    start = dt.date.fromisoformat(today)
    start -= dt.timedelta(days=start.weekday())
    end = start + dt.timedelta(days=5 + 7 * forecast_weeks)
    meeting, bom, masters, sheets = snapshot
    checks, stores, active, stage_map = (
        checks or {},
        stores or {},
        active or {},
        stage_map or {},
    )
    M, B, T = defaultdict(list), defaultdict(list), defaultdict(list)
    for i, r in meeting:
        M[norm(r[10]), norm(r[11])].append((i, r))
    for i, r in bom[2:]:
        B[norm(r.get(4)), norm(r.get(6))].append((i, r))
    for sheet, rs in masters.items():
        for i, r in rs[1:]:
            T[norm(r.get(6)), norm(r.get(7))].append((sheet, i, r))
    groups = PLAN_VERSIONS
    for k, v in active.items():
        if v not in groups[k] or v not in sheets:
            raise ValueError("Unknown active sheet")
    rows = []
    seen = set()
    dated = list(plans(sheets, start.isoformat(), end.isoformat(), set(M)))
    populated = {(p["sheet"], p["date"]) for p in dated}
    alternatives = []
    for p in dated:
        offset = days(p["date"], start.isoformat())
        if offset % 7 == 6:
            continue
        p["week"] = offset // 7
        p["location"] = loc = next(
            (k for k, v in groups.items() if p["sheet"] in v), p["sheet"]
        )
        if loc in groups:
            old, new = groups[loc]
            preferred = active.get(loc, new if (new, p["date"]) in populated else old)
            if preferred != p["sheet"]:
                alternatives.append(dict(p, preferred_sheet=preferred))
                continue
        p["warnings"] = w = []
        if (
            loc in groups
            and loc not in active
            and (old, p["date"]) in populated
            and (new, p["date"]) in populated
        ):
            w.append("auto_new_version")
        if loc in groups and loc not in active and p["sheet"] == old and new in sheets:
            w.append("older_version_only")
        if p["aligned_offset"]:
            w.append("auto_realigned_by_meeting")
        if p["plan_qty"] is None:
            w.append("no_explicit_plan_qty")
        k = p["buyer"], p["order"]
        m, b, ts = M[k], B[k], T[k]
        t = ts[0][2] if len(ts) == 1 else {}
        if p["code"] and p["code"] not in CODES:
            w.append("unknown_code_or_shifted_plan")
        if not m:
            w.append("no_running_match")
        if not b:
            w.append("no_bom_match")
        if len(ts) != 1:
            w.append("check_master_match")
        if "/" in k[1] or "+" in k[1]:
            w.append("confirm_order_split")

        mi = [12, 13, 14, 15, 16, 17]
        bi = [7, 8, 9, 10, 11, 12]
        counts = Counter(signature(r, mi) for _, r in m)
        if any(v > 1 for v in counts.values()):
            w.append("duplicate_meeting_article")

        def total(i):
            vals = [r.get(i) for _, r in m]
            return (
                sum(vals)
                if vals
                and all(type(v) in (float, int) for v in vals)
                and max(counts.values()) == 1
                else None
            )

        p["po_qty"] = total(17)
        p["wh_qty"] = total(71)
        if p["wh_qty"] is None:
            w.append("check_warehouse_qty")
        p["articles"] = []
        p["quantity_scope"] = "running buyer/order, non-additive across plans"
        product_rows = [r for _, r in m if norm(r.get(14)) == p["product"]]
        for i, label in [(17, "product_po_qty"), (71, "product_wh_qty")]:
            values = [r.get(i) for r in product_rows]
            p[label] = (
                sum(values)
                if values
                and all(type(v) in (int, float) for v in values)
                and max(counts.values()) == 1
                else None
            )
        for idx, r in m:
            matches = [(j, z) for j, z in b if signature(z, bi) == signature(r, mi)]
            art = {
                field: r.get(i)
                for field, i in zip(
                    "design_no design product size colour po_qty wh_qty cutting_location cut_qty sewing_location packing_location type month".split(),
                    mi + [71, 68, 69, 91, 117, 2, 3],
                )
            }
            for field in ("cut_qty", "po_qty", "wh_qty"):
                if art[field] is not None and type(art[field]) not in (float, int):
                    w.append("invalid_" + field)
                    art[field] = None
            art.update(
                row=idx,
                pp=iso(r.get(0)),
                commit=iso(r.get(79)),
                bom_rows=[j for j, z in matches],
            )
            if len(matches) != 1:
                w.append("article_bom_review")
            p["articles"].append(art)
        p["matrix"] = matrix = {}
        for j, z in b:
            for i in range(22, 323, 6):
                if norm(z.get(i)) != "YES":
                    continue
                name = str(bom[0][1][i]).strip()
                matrix.setdefault(name, []).append(
                    dict(
                        bom_row=j,
                        design_no=norm(z.get(7)),
                        product=norm(z.get(9)),
                        size=norm(z.get(10)),
                        colour=norm(z.get(11)),
                        stage=stage_map.get(name),
                        allot=iso(z.get(i + 1)) or norm(z.get(i + 1)),
                        ordered=iso(z.get(i + 2)) or norm(z.get(i + 2)),
                        delivery=iso(z.get(i + 3)),
                        receipt=iso(z.get(i + 4)),
                        status=norm(z.get(i + 5)),
                    )
                )
        pp = (
            unique(iso(r.get(0)) for _, r in m)
            or unique(iso(z.get(1)) for _, z in b)
            or unique([iso(t.get(3))])
        )
        commits = unique(
            [iso(t.get(11))]
            + [iso(z.get(15)) for _, z in b]
            + [iso(r.get(79)) for _, r in m]
        )
        if len(commits) != 1:
            w.append("check_commit_date")
        if len(pp) != 1:
            w.append("check_pp_date")
        due = one(commits)
        delta = days(today, due)
        if due and one(pp) and due < one(pp):
            w.append("invalid_commit_sequence")
        p.update(
            pp_dates=pp,
            commit_dates=commits,
            pp_age=days(today, one(pp)),
            commit_lead=days(due, one(pp)),
            days_since_commit=delta,
        )
        p["master_refs"] = [(n, j) for n, j, _ in ts]
        p["review"] = norm(t.get(14))
        p["held_by"] = norm(t.get(21))
        p["history"] = [
            dict(column=i + 1, comment=str(t[i])) for i in sorted(t) if i >= 27 and t[i]
        ]
        p["people"] = people = dict(
            purchase=t.get(5) or one(norm(z.get(5)) for _, z in b),
            merchandising=t.get(1) or one(norm(r.get(9)) for _, r in m),
            stores=stores.get(loc + "|" + p["line"]) or stores.get(loc),
        )
        p["id"] = pid = hashlib.sha256(
            json.dumps(
                [
                    p[f]
                    for f in [
                        "sheet",
                        "line",
                        "date",
                        "buyer",
                        "order",
                        "product",
                        "design",
                        "plan_qty",
                        "target",
                        "source_qty",
                    ]
                ],
                ensure_ascii=False,
            ).encode()
        ).hexdigest()[:24]
        p["revision"] = hashlib.sha256(
            json.dumps([p["articles"], matrix], default=str, sort_keys=True).encode()
        ).hexdigest()
        check = checks.get(pid, {})
        if check and check.get("revision") != p["revision"]:
            w.append("reconfirm_changed_bom")
            check = {}
        items = [evidence(item, today) for item in check.get("items", [])]
        for item in items:
            token = item["reference"], item["stage"], item["trim"], item["article"]
            if token in seen:
                raise ValueError(
                    "Repeated allocation reference. Use a unique slip line per allocation."
                )
            seen.add(token)
        p["items"] = items
        p["stages"] = {}
        sc, pc = CODES.get(p["code"], ("unknown", "unknown"))
        for stage, source, col in [
            ("cutting", "unknown", None),
            ("sewing", sc, 15),
            ("packing", pc, 16),
        ]:
            info = master_state(t.get(col))
            subset = [i for i in items if i["stage"] == stage]
            states = {i["status"] for i in subset}
            complete = stage in check.get("complete", []) and bool(subset)
            verified = (
                "short"
                if "short" in states
                else (
                    "unverified"
                    if not complete
                    else "at_line" if states == {"at_line"} else "covered"
                )
            )
            if source != "unknown" and info != "unknown" and source != info:
                w.append(stage + "_source_conflict")
            if (
                verified == "short"
                and "received" in (info, source)
                or verified == "at_line"
                and "missing" in (info, source)
                or subset
                and source == "na"
            ):
                w.append(stage + "_line_conflict")
            p["stages"][stage] = dict(
                factory=source, master=info, line=verified, master_text=t.get(col)
            )
        if (
            re.search("CARTON|PALLET|STIFFENER", p["review"])
            and "ONLY PEN" in p["review"]
            and "received" in (pc, master_state(t.get(16)))
        ):
            w.append("packing_review_conflict")
        missing = [
            s
            for s, v in p["stages"].items()
            if v["line"] != "at_line"
            and ("missing" in (v["factory"], v["master"]) or v["line"] == "short")
        ]
        if (
            "packing" not in missing
            and "ONLY PEN" in p["review"]
            and p["stages"]["packing"]["line"] != "at_line"
            and re.search("CARTON|PALLET|STIFFENER", p["review"])
        ):
            missing.append("packing")
        p["pending"] = dict(
            stages=missing,
            short_items=[i for i in items if i["status"] == "short"],
            awaiting_line=[i for i in items if i["line_balance"] > 0],
        )
        p["overdue_days"] = (
            max(0, delta)
            if delta is not None and missing and "invalid_commit_sequence" not in w
            else None
        )
        if p["review"] == "COMPLETED" and missing:
            w.append("completed_vs_pending")
        p["warnings"] = sorted(set(w))
        assess(p, t, today)
        rows.append(p)
    ids = Counter(r["id"] for r in rows)
    for r in rows:
        if ids[r["id"]] > 1:
            if r["id"] in checks:
                raise ValueError("Ambiguous plan identity. Split in source.")
            r["warnings"].append("duplicate_plan_review")
    rows.sort(key=lambda r: (r["location"], r["line"], r["date"], r["order"]))
    return dict(
        as_of=today,
        start=start.isoformat(),
        end=end.isoformat(),
        locations=unique(p["location"] for p in rows),
        weeks=[
            dict(
                week=i,
                monday=(start + dt.timedelta(days=i * 7)).isoformat(),
                entries=sum(r["week"] == i for r in rows),
            )
            for i in range(forecast_weeks + 1)
        ],
        rows=rows,
        alternate_plans=alternatives,
        summary=[
            summarize([r for r in rows if r["week"] == i], i)
            for i in range(forecast_weeks + 1)
        ],
        unmatched_checks=sorted(set(checks) - set(ids)),
    )


def coverage_for_article(matches, bom_header, receipts, ordered_qty=None):
    """Ruling: required trim qty = article ordered (PO qty) when BOM marks group YES;
    BOM has no per-trim qty column, only YES/required flags - PO qty is the only per-article
    demand quantity. Cost if wrong: coverage may misreport for trims with non-1:1 consumption,
    but status is directionally correct. When ordered is missing/0 use presence marker 1.0."""
    if len(matches) != 1:
        return None
    required = {}
    for i in range(22, 323, 6):
        if norm(matches[0].get(i)) != "YES":
            continue
        name = str(bom_header.get(i) or "").strip()
        if name:
            required.setdefault(name, True)
    received_by_group = {}
    confirmed_by_group = {}
    ref_by_group = {}
    for rec in receipts:
        g = str(rec.get("trim_group") or "").strip()
        key = g.lower()
        received_by_group[key] = received_by_group.get(key, 0.0) + float(rec.get("qty") or 0)
        if rec.get("confirmed"):
            confirmed_by_group[key] = True
        if rec.get("reference"):
            ref_by_group[key] = rec.get("reference")
    req_qty_base = float(ordered_qty) if isinstance(ordered_qty, (int, float)) and ordered_qty > 0 else 1.0
    req_source = "ordered_qty" if req_qty_base != 1.0 or (isinstance(ordered_qty, (int, float)) and ordered_qty > 0) else "presence"
    groups = []
    for name in sorted(required.keys(), key=lambda x: x.lower()):
        key = name.lower()
        rec_qty = received_by_group.get(key, 0.0)
        req_qty = req_qty_base
        if rec_qty <= 0:
            status = "missing"
        elif rec_qty < req_qty:
            status = "partial"
        else:
            status = "covered" if rec_qty == req_qty else "over"
        groups.append({
            "trim_group": name,
            "required": req_qty,
            "required_source": req_source,
            "received": rec_qty,
            "reference": ref_by_group.get(key),
            "confirmed": bool(confirmed_by_group.get(key)),
            "status": status,
        })
    if not groups:
        overall = None
    else:
        statuses = {g["status"] for g in groups}
        if statuses == {"covered"}:
            overall = "covered"
        elif "over" in statuses and statuses <= {"covered", "over"}:
            overall = "over"
        elif statuses == {"missing"}:
            overall = "missing"
        else:
            overall = "partial"
    return {"status": overall, "groups": groups, "group_count": len(groups)}


def week_month(value):
    """Monday week start and month of that Monday, for an ISO date."""
    if not value:
        return None, None
    day = dt.date.fromisoformat(value)
    start = day - dt.timedelta(days=day.weekday())
    return start.isoformat(), start.isoformat()[:7]


def _plan_ranges(sheets, known):
    """One date range per running buyer/order, across the full active plan."""
    dated = list(plans(sheets, dt.date.min.isoformat(), dt.date.max.isoformat(), known))
    populated = {(p["sheet"], p["date"]) for p in dated}
    ranges = {}
    for p in dated:
        key = p["buyer"], p["order"]
        if key not in known:
            continue
        day = p["date"]
        versions = PLAN_VERSIONS.get(p["sheet"])
        if versions and (versions[1], day) in populated:
            continue
        start, end = ranges.get(key, (day, day))
        ranges[key] = min(start, day), max(end, day)
    return ranges


def _master_status(matches):
    if len(matches) != 1:
        return None
    header, row = matches[0]
    return {
        stage: master_state(row.get(col))
        if norm(header.get(col)).partition(".")[0] == f"{stage.upper()} TRIMS STATUS"
        else "unknown"
        for stage, col in (("sewing", 15), ("packing", 16))
    }


def articles(snapshot, receipts_by_article=None, as_of=None):
    as_of_date = as_of_ist(as_of)
    meeting_rows, bom, masters, sheets = snapshot
    receipts_by_article = receipts_by_article or {}
    bom_header = bom[0][1] if len(bom) > 0 else {}
    mi = [12, 13, 14, 15, 16, 17]
    bi = [7, 8, 9, 10, 11, 12]
    B = defaultdict(list)
    for _i, z in bom[2:]:
        B[(norm(z.get(4)), norm(z.get(6)))].append(z)
    T = defaultdict(list)
    for _sheet, rs in masters.items():
        for _i, z in rs[1:]:
            T[(norm(z.get(6)), norm(z.get(7)))].append((rs[0][1], z))
    running = [(_i, r) for _i, r in meeting_rows if norm(r.get(1)) == "RUNNING" and r.get(11)]
    plan_ranges = _plan_ranges(sheets, {signature(r, (10, 11)) for _, r in running})
    counts = Counter(signature(r, mi) for _i, r in running)

    def num(v):
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v):
            return None
        return v

    rows = []
    for _i, r in running:
        k = (norm(r.get(10)), norm(r.get(11)))
        matches = [z for z in B[k] if signature(z, bi) == signature(r, mi)]
        ts = T[k]
        plan_start, plan_end = plan_ranges.get(k, (None, None))
        wh_qty = num(r.get(71))
        warnings = []
        if len(ts) != 1:
            warnings.append("check_master_match")
        if "/" in norm(r.get(11)) or "+" in norm(r.get(11)):
            warnings.append("confirm_order_split")
        if counts[signature(r, mi)] > 1:
            warnings.append("duplicate_meeting_article")
        if wh_qty is None:
            warnings.append("check_warehouse_qty")
        if len(matches) != 1:
            warnings.append("article_bom_review")
        packed = num(r.get(140))
        packed_balance = num(r.get(141))
        goods_ready = num(r.get(154))
        shipped = num(r.get(151))
        issued = num(r.get(55))
        wh_commit = iso(r.get(53))
        wh_issue_date = iso(r.get(54))
        fabric_status = r.get(72)
        cutting = num(r.get(69))   # BR CUTTING QTY
        cutting_balance = num(r.get(70))  # BS
        sewing = num(r.get(86))    # CI STITCHED QTY
        sewing_balance = num(r.get(87))   # CJ
        checking_inward = num(r.get(121)) # DR CK INWARD QTY
        checking = num(r.get(124)) # DU CHECKED QTY
        checking_balance = num(r.get(125)) # DV
        ordered_n = num(r.get(17))
        packed_target = (packed + packed_balance) if (packed is not None and packed_balance is not None) else ordered_n

        def stage_status(qty, target):
            if qty is None or qty == 0:
                return "not_started"
            if target is None:
                return "in_progress"
            if qty >= target:
                return "complete"
            return "in_progress"

        if packed is None or packed <= 0:
            discrepancy = {"kind": "ok", "shortfall_qty": None}
        elif wh_qty is None:
            discrepancy = {"kind": "missing", "shortfall_qty": packed}
        elif wh_qty == 0:
            discrepancy = {"kind": "zero", "shortfall_qty": packed}
        elif wh_qty < packed:
            discrepancy = {"kind": "shortfall", "shortfall_qty": packed - wh_qty}
        else:
            discrepancy = {"kind": "ok", "shortfall_qty": None}

        stage_cut = stage_status(cutting, ordered_n)
        stage_sew = stage_status(sewing, ordered_n)
        stage_chk = stage_status(checking, ordered_n)
        def packing_readiness():
            done_target = packed_target if packed_target is not None else ordered_n
            if packed is not None and done_target is not None and packed >= done_target and packed > 0:
                return "packed"
            all_complete = stage_cut == "complete" and stage_sew == "complete" and stage_chk == "complete"
            if packed is None or packed <= 0:
                return "ready_to_pack" if all_complete else "not_started"
            if all_complete and done_target is not None and packed < done_target:
                return "short"
            return "in_progress"
        pr = packing_readiness()

        pp_iso = iso(r.get(0))
        ex_iso = iso(r.get(5))
        pp_week, pp_month = week_month(pp_iso)
        ex_week, ex_month = week_month(ex_iso)
        pp_date = as_of_ist(pp_iso) if pp_iso else None
        ex_date = as_of_ist(ex_iso) if ex_iso else None
        days = (as_of_date - pp_date).days if pp_date else None
        ex_days = (as_of_date - ex_date).days if ex_date else None
        shipped_done = (shipped is not None and ordered_n is not None and shipped >= ordered_n and ordered_n > 0)
        ageing = {
            "days": days,
            "bucket": age_bucket(days),
            "ex_days": ex_days,
            "ex_overdue": bool(ex_date and ex_date < as_of_date and not shipped_done),
            "shipped": shipped_done,
        }
        aid = "|".join(signature(r, mi))
        coverage = coverage_for_article(matches, bom_header, receipts_by_article.get(aid, []), ordered_n)
        rows.append(
            {
                "id": aid,
                "tracker_key": "|".join((*k, aid)),
                "buyer": k[0] if isinstance(r.get(10), (int, float)) else r.get(10),
                "po": k[1] if isinstance(r.get(11), (int, float)) else r.get(11),
                "design_no": r.get(12),
                "design": r.get(13),
                "product": r.get(14),
                "size": r.get(15),
                "colour": r.get(16),
                "article": r.get(19),
                "process": r.get(20),
                "pp": pp_iso,
                "pp_week": pp_week,
                "pp_month": pp_month,
                "ex": ex_iso,
                "ex_week": ex_week,
                "ex_month": ex_month,
                "ex_factory": ex_iso,
                "ordered": ordered_n,
                "wh_qty": wh_qty,
                "wh_plan": wh_qty,
                "wh_commit": wh_commit,
                "wh_issue_date": wh_issue_date,
                "issued": issued if issued is not None else 0,
                "packed": packed,
                "packed_target": packed_target,
                "goods_ready": goods_ready,
                "shipped": shipped,
                "packing_readiness": pr,
                "ageing": ageing,
                "fabric_status": fabric_status,
                "wh_fabric_refs": {"w": r.get(22), "ac": r.get(28), "ag": r.get(32)},
                "discrepancy": discrepancy,
                "cutting": cutting,
                "cutting_target": ordered_n,
                "cutting_balance": cutting_balance,
                "sewing": sewing,
                "sewing_target": ordered_n,
                "sewing_balance": sewing_balance,
                "checking": checking,
                "checking_inward": checking_inward,
                "checking_target": ordered_n,
                "checking_balance": checking_balance,
                "stages": {
                    "cutting": {"qty": cutting, "target": ordered_n, "status": stage_status(cutting, ordered_n)},
                    "sewing": {"qty": sewing, "target": ordered_n, "status": stage_status(sewing, ordered_n)},
                    "checking": {"qty": checking, "target": ordered_n, "status": stage_status(checking, ordered_n)},
                },
                "bom_match": "missing" if len(matches) == 0 else "unique" if len(matches) == 1 else "ambiguous",
                "bom_rows": len(matches),
                "master_match": "unique" if len(ts) == 1 else "missing",
                "master_status": _master_status(ts),
                "plan_match": "matched" if plan_start else "missing",
                "plan_start": plan_start,
                "plan_end": plan_end,
                "coverage": coverage,
                "warnings": warnings,
            }
        )
    rows.sort(key=lambda r: (r["pp"] is None, r["pp"] or "", r["id"]))
    return rows


def view(result, mode="departments", week=0, location=None, line=None):
    """Lightweight rows for tabs, dropdown and grouped tables."""
    if mode not in ("departments", "matrix", "pending", "exceptions", "follow_up"):
        raise ValueError("Unknown view")
    for r in (
        sorted(result["rows"], key=rank)
        if mode in ("pending", "follow_up")
        else result["rows"]
    ):
        if week is not None and r["week"] != week:
            continue
        if location and r["location"] != location or line and r["line"] != line:
            continue
        if mode == "pending" and not (
            r["pending"]["stages"]
            or r["pending"]["awaiting_line"]
            or r["order_pending"]
        ):
            continue
        if mode == "exceptions" and not r["exceptions"]:
            continue
        if mode == "follow_up" and not r["follow_up"]["department"]:
            continue
        item = {
            k: v
            for k, v in r.items()
            if k not in ("matrix", "stages", "pending", "history", "articles", "items")
        }
        if mode == "matrix":
            item["matrix"] = r["matrix"]
        elif mode == "departments":
            item["departments"] = r["stages"]
        else:
            item["pending"] = r["pending"]
        yield item
