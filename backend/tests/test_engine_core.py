import unittest, json
from app.engine.trims import report, view


def sample(code="SWR"):
    return (
        [(3, {0: "2026-12-01", 10: 46, 11: 12093, 14: "TABLE", 17: 100, 71: 85})],
        [
            (1, {22: "zipper"}),
            (2, {}),
            (3, {4: 46, 6: 12093, 9: "TABLE", 12: 100, 22: "yes"}),
        ],
        {
            "Master": [
                (1, {}),
                (
                    2,
                    {
                        6: 46,
                        7: 12093,
                        11: "2026-12-10",
                        5: "Buyer",
                        15: "Received",
                        16: "Pending",
                    },
                ),
            ]
        },
        {
            "HO": [
                (1, {1: "Line A"}),
                (2, {0: "DATE", 4: "BUYER", 5: "ORDER", 12: "TARGET"}),
            ]
            + [
                (i, {0: day, 3: code, 4: 46, 5: 12093, 6: "TABLE", 12: 80})
                for i, day in enumerate(["2026-12-23", "2026-12-27", "2026-12-28"], 3)
            ]
        },
    )


class Core(unittest.TestCase):
    def test_status(self):
        for c, expected in [
            ("SWR", ["received", "missing"]),
            ("NR", ["missing", "missing"]),
            ("R", ["received", "received"]),
            ("NA", ["na", "na"]),
        ]:
            p = report(sample(c), "2026-12-23")["rows"][0]
            self.assertEqual(
                [p["stages"][k]["factory"] for k in ["sewing", "packing"]], expected
            )
            self.assertEqual(p["stages"]["cutting"]["factory"], "unknown")
            if c == "R":
                self.assertIn("packing_source_conflict", p["warnings"])

    def test_dates(self):
        r = report(sample(), "2026-12-23")
        self.assertEqual([a["entries"] for a in r["weeks"]], [1, 1])
        p = r["rows"][0]
        self.assertEqual(
            [
                p[k]
                for k in ["wh_qty", "po_qty", "pp_age", "commit_lead", "overdue_days"]
            ],
            [85, 100, 22, 9, 13],
        )
        self.assertEqual(p["pending"]["stages"], ["packing"])
        for mode in ("matrix", "pending", "departments"):
            self.assertEqual(len(list(view(r, mode))), 1)

    def test_receipts(self):
        x = sample()
        p = report(x, "2026-12-23")["rows"][0]
        i = dict(
            article="X",
            stage="packing",
            trim="tag",
            required=10,
            unit="pcs",
            confirmed_by="Store",
            confirmed_on="2026-12-22",
            reference="1",
            issued=6,
            reserved=3,
            received=4,
        )
        checks = {
            p["id"]: dict(revision=p["revision"], items=[i], complete=["packing"])
        }

        def state():
            return report(x, "2026-12-23", checks=checks)["rows"][0]["stages"][
                "packing"
            ]["line"]

        self.assertEqual(state(), "short")
        i["reserved"] = 4
        self.assertEqual(state(), "covered")
        i.update(issued=10, reserved=0, received=10)
        self.assertEqual(state(), "at_line")
        i["received"] = 11
        with self.assertRaises(ValueError):
            state()
        x[0][0][1][17] = 120
        self.assertEqual(state(), "unverified")
