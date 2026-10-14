"""HTML → staged facts, one saved page per pattern: a programme list, a fees page, an admissions page.

The phase's testing rule is explicit that the extractor is exercised against **saved pages**, never
the live network, so the suite stays offline and fast. These three fixtures are written the way the
real pages are — a fees table whose label and figure sit in different cells, a programme list whose
anchors wrap the whole card, an admissions paragraph that names its test — because those were exactly
the shapes that produced wrong numbers and nav items as programmes.
"""

from __future__ import annotations

import unittest
from pathlib import Path

from pipeline import extract, pages

FIXTURES = Path(__file__).parent / "fixtures"
ORIGIN = "https://www.example.edu"


def load(name: str) -> pages.HtmlDocument:
    url = f"{ORIGIN}/en/{name.replace('.html', '')}"
    return pages.parse_html((FIXTURES / name).read_text(encoding="utf-8"), url)


class ProgrammeList(unittest.TestCase):
    def setUp(self) -> None:
        self.document = load("programme-list.html")
        self.programmes = extract.find_programmes(self.document, ORIGIN)

    def test_the_programmes_are_read_and_the_navigation_is_not(self) -> None:
        names = [programme.name_en for programme in self.programmes]
        self.assertEqual(
            names,
            [
                "MSc Computer Science",
                "MSc Data Science and Artificial Intelligence",
                "MSc Mechanical Engineering",
                "MSc Applied Physics",
            ],
        )
        for nav_item in ("Master's programmes", "Bachelor programmes", "PhD positions"):
            self.assertNotIn(nav_item, names)

    def test_each_programme_carries_its_official_page(self) -> None:
        self.assertEqual(self.programmes[0].official_url, f"{ORIGIN}/en/education/master/computer-science")

    def test_degrees_and_fields_are_classified(self) -> None:
        by_name = {programme.name_en: programme for programme in self.programmes}
        self.assertEqual(by_name["MSc Computer Science"].degree_level, "master")
        self.assertEqual(extract.classify_field("MSc Computer Science"), "computer-science")
        self.assertEqual(
            extract.classify_field("MSc Data Science and Artificial Intelligence"), "data-science"
        )
        self.assertEqual(extract.classify_field("MSc Applied Physics"), extract.OTHER_FIELD_SLUG)

    def test_the_language_of_instruction_comes_from_the_pages_own_sentence(self) -> None:
        self.assertEqual(extract.page_language(self.document.url, self.document.text), ["en"])


class FeesPage(unittest.TestCase):
    def setUp(self) -> None:
        self.text = load("fees.html").text

    def test_the_statutory_fee_is_read_from_behind_its_label(self) -> None:
        amount, currency, _ = extract._find_money(
            self.text, "statutory tuition fee", "wettelijk collegegeld", minimum=100.0
        )
        self.assertEqual((amount, currency), (2771.0, "EUR"))

    def test_the_non_eu_fee_is_read_and_is_not_the_statutory_one(self) -> None:
        amount, currency, _ = extract._find_money(
            self.text, "for non-eu students", "institutional tuition fee", minimum=1000.0
        )
        self.assertEqual((amount, currency), (16670.0, "EUR"))

    def test_the_application_fee_is_read(self) -> None:
        amount, _, clause = extract._find_money(self.text, "application fee", minimum=5.0)
        self.assertEqual(amount, 100.0)
        self.assertIn("application fee", clause.lower())

    def test_a_living_costs_budget_is_not_an_insurance_premium(self) -> None:
        # The page lists insurance inside a rent-and-food budget; that total is not a premium.
        self.assertEqual(extract._find_insurance(self.text)[0], 0.0)


class AdmissionPage(unittest.TestCase):
    def setUp(self) -> None:
        self.text = load("admission.html").text

    def test_the_language_requirement_is_read(self) -> None:
        self.assertEqual(extract.find_language_test(self.text), ("IELTS", 6.5))

    def test_the_earliest_stated_deadline_is_read(self) -> None:
        found = extract._find_deadline(self.text)
        self.assertIsNotNone(found)
        closes_on, clause = found  # type: ignore[misc]
        self.assertEqual(closes_on, "2027-02-01")
        self.assertIn("deadline", clause.lower())

    def test_no_invented_requirement_when_the_page_says_nothing(self) -> None:
        self.assertIsNone(extract.find_language_test("We welcome applications from abroad."))


if __name__ == "__main__":
    unittest.main()
