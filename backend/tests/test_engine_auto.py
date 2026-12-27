import unittest
from app.engine.trims import report, view
from test_engine_core import sample


def row(s):
    return report(s, "2026-12-23")["rows"][0]


def current(s):
    return s[2]["Master"][1][1]


class Automation(unittest.TestCase):
    def test_auto_no_inputs(self):
        s = sample("R")
        current(s).update({16: "Received", 14: "Completed", 18: 1, 19: 1, 20: 0})
        p = row(s)
        self.assertEqual(p["decision"], "achieved")
        self.assertIsNone(p["quantity_ready"])
        self.assertEqual(p["stages"]["cutting"]["result"], "unknown")
        self.assertIsNone(p["follow_up"]["department"])
        self.assertIsNone(p["overdue_days"])

    def test_partial(self):
        p = row(sample("SWR"))
        self.assertEqual(p["decision"], "partial")
        self.assertEqual(p["reported_gaps"], ["packing"])
        self.assertEqual(p["follow_up"]["department"], "purchase")
        self.assertEqual(p["overdue_days"], 13)

    def test_code_blank(self):
        p = row(sample(""))
        self.assertEqual(p["decision"], "review")
        self.assertEqual(p["reported_gaps"], [])
        self.assertIsNone(p["overdue_days"])
        self.assertEqual(p["order_overdue_days"], 13)

    def test_na(self):
        s = sample("NA")
        current(s).update({15: None, 16: None})
        p = row(s)
        self.assertEqual(p["decision"], "not_applicable")
        self.assertFalse(p["reported_gaps"])

    def test_order_conflict(self):
        s = sample("R")
        current(s).update(
            {16: "All Received.", 14: "carton only pen", 18: 10, 19: 10, 20: 0}
        )
        p = row(s)
        self.assertEqual(p["decision"], "review")
        self.assertEqual(p["factory_result"], "achieved")
        self.assertEqual(p["pending"]["order_items"], ["Carton box"])
        self.assertIsNone(p["overdue_days"])
        self.assertEqual(p["matrix"]["zipper"][0]["item_result"], "unknown")

    def test_date_conflict(self):
        s = sample("NR")
        s[0][0][1][79] = "2026-12-12"
        p = row(s)
        self.assertEqual(p["decision"], "not_achieved")
        self.assertIsNone(p["overdue_days"])
        self.assertIn("different_commitments", p["exceptions"])

    def test_risk_before_due(self):
        s = sample("NR")
        current(s).update({11: "2026-12-28", 21: "artwork approval pending"})
        p = row(s)
        self.assertEqual(p["commit_after_plan_days"], 5)
        self.assertEqual(p["follow_up"]["department"], "merchandising")
        self.assertEqual(p["overdue_days"], 0)

    def test_prefer_new_by_day(self):
        s = sample("SWR")
        old = s[3].pop("HO")
        s[3].update({"A4": old, "A4 NEW": old[:3]})
        d = report(s, "2026-12-23")
        self.assertEqual([p["sheet"] for p in d["rows"]], ["A4 NEW", "A4"])
        self.assertEqual(len(d["alternate_plans"]), 1)

    def test_new_item_pending(self):
        s = sample("R")
        current(s).update({16: "Received"})
        s[1][2][1][27] = "Pending"
        p = row(s)
        self.assertEqual(p["decision"], "review")
        self.assertEqual(p["pending"]["bom_items"], ["zipper"])

    def test_receipt_is_not_issue(self):
        s = sample("SWR")
        s[1][2][1][26] = "2026-12-21"
        p = row(s)
        self.assertEqual(p["matrix"]["zipper"][0]["item_result"], "received")
        self.assertIsNone(p["quantity_ready"])
        self.assertEqual(p["decision"], "partial")

    def test_no_po_no_green(self):
        s = sample("R")
        s[0].clear()
        self.assertEqual(row(s)["decision"], "review")
