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

    def test_the_stated_deadline_is_read(self) -> None:
        found = extract._find_deadline(self.text)
        self.assertIsNotNone(found)
        closes_on, clause = found  # type: ignore[misc]
        self.assertEqual(closes_on, "2027-02-01")
        self.assertIn("deadline", clause.lower())

    def test_an_application_window_closes_at_its_end_not_its_start(self) -> None:
        # The shape that put a wrong date on a page: a window written start – end, where reading the
        # first date published the day applications *opened* as the day they close.
        found = extract._find_deadline(
            "Bewerbungsfrist 01.05.2026 - 15.06.2026 für Masterstudiengänge."
        )
        self.assertIsNotNone(found)
        self.assertEqual(found[0], "2026-06-15")  # type: ignore[index]

    def test_a_deadline_in_the_sentence_after_a_year_is_still_found(self) -> None:
        # A full stop after a digit is a sentence end: the first version of the clause pattern treated
        # "2026. The" as one clause, so the open-day date was read as the application deadline.
        found = extract._find_deadline(
            "The open day is on 12 September 2026. The application deadline is 15 January 2027."
        )
        self.assertIsNotNone(found)
        self.assertEqual(found[0], "2027-01-15")  # type: ignore[index]

    def test_the_start_of_study_is_not_read_as_the_deadline(self) -> None:
        # …and the reverse: a date in the *next* sentence belongs to that sentence.
        found = extract._find_deadline(
            "The application deadline is 15 January 2027. Teaching starts on 1 September 2027."
        )
        self.assertIsNotNone(found)
        self.assertEqual(found[0], "2027-01-15")  # type: ignore[index]

    def test_no_invented_requirement_when_the_page_says_nothing(self) -> None:
        self.assertIsNone(extract.find_language_test("We welcome applications from abroad."))


class TuitionRows(unittest.TestCase):
    """The fee tables, which are where a wrong number is easiest to publish and hardest to notice.

    Every case here is a real shape: Delft's row-labelled table, TU/e's institutional table with
    transitional and external-student rates floating around it, and UvA's per-programme list.
    """

    def test_a_row_labelled_table_is_read_by_row(self) -> None:
        text = load("fees-row-labels.html").text
        statutory, _, _ = extract.find_tuition_row(text, "domestic", None)
        master, master_currency, _ = extract.find_tuition_row(text, "international", "master")
        bachelor, _, _ = extract.find_tuition_row(text, "international", "bachelor")
        self.assertEqual(statutory, 2694.0)
        self.assertEqual((master, master_currency), (25633.0, "EUR"))
        self.assertEqual(bachelor, 19906.0)

    def test_the_masters_fee_is_never_the_bachelors(self) -> None:
        # The bug this test exists for: reading the first figure after the word "tuition" published
        # Delft's €19,906 bachelor's rate as the master's.
        text = load("fees-row-labels.html").text
        master, _, _ = extract.find_tuition_row(text, "international", "master")
        self.assertNotEqual(master, 19906.0)

    def test_an_institutional_table_is_read_by_cohort(self) -> None:
        text = load("fees-institutional-rows.html").text
        self.assertEqual(extract.find_tuition_row(text, "domestic", None)[0], 2694.0)
        self.assertEqual(extract.find_tuition_row(text, "international", "master")[0], 21700.0)
        self.assertEqual(extract.find_tuition_row(text, "international", "bachelor")[0], 18600.0)

    def test_a_transitional_or_external_rate_is_not_the_institutional_one(self) -> None:
        # TU/e's page also carries €14,200 (a transitional lower rate) and €10,850 (external
        # students); neither is the institutional fee for a master's student.
        text = load("fees-institutional-rows.html").text
        master, _, _ = extract.find_tuition_row(text, "international", "master")
        self.assertNotIn(master, (14200.0, 10850.0))

    def test_a_span_that_crosses_two_rows_is_refused(self) -> None:
        # TU/e writes `Bachelor external students … (non-EEA) €9,300 €11,200 Master external students
        # …`; a span from one row's cohort to the next row's level word read €10,850 as the master's
        # fee. A cohort label contains no price, so a figure inside the match means it crossed rows.
        text = load("fees-institutional-rows.html").text
        master, _, _ = extract.find_tuition_row(text, "international", "master")
        self.assertEqual(master, 21700.0)

    def test_no_marker_means_no_row_rather_than_a_nearby_figure(self) -> None:
        self.assertEqual(extract.find_tuition_row("We have a campus and a library.", "international", "master")[0], 0.0)


class ProgrammeFees(unittest.TestCase):
    """A university that prices each programme differently, which two of the three do."""

    def setUp(self) -> None:
        self.text = load("fees-programme-list.html").text

    def test_a_named_programme_gets_its_own_fee(self) -> None:
        self.assertEqual(extract.find_programme_tuition(self.text, "Master Geneeskunde", "master")[0], 37200.0)
        self.assertEqual(extract.find_programme_tuition(self.text, "MSc Finance", "master")[0], 25300.0)

    def test_a_degree_prefix_does_not_stop_the_match(self) -> None:
        # Our titles say `MSc`; the university's table writes `Master`.
        self.assertEqual(extract.programme_fee_core("MSc Medical Informatics"), "Medical Informatics")
        self.assertEqual(extract.find_programme_tuition(self.text, "MSc Medical Informatics", "master")[0], 25900.0)

    def test_a_conditional_rate_is_not_the_programmes_price(self) -> None:
        # The last row is a cohort condition, not a price for the programme.
        self.assertIsNone(extract.find_programme_tuition(self.text, "Bachelor Data Science", "bachelor"))

    def test_a_programme_the_page_does_not_price_gets_nothing(self) -> None:
        self.assertIsNone(extract.find_programme_tuition(self.text, "MSc Computer Science", "master"))

    def test_a_bachelors_row_is_not_a_masters_fee(self
    ) -> None:
        self.assertEqual(extract.find_programme_tuition(self.text, "Bachelor Geneeskunde", "bachelor")[0], 34500.0)
        self.assertNotEqual(extract.find_programme_tuition(self.text, "Master Geneeskunde", "master")[0], 34500.0)

    def test_a_similar_name_is_not_a_match(self) -> None:
        # `Computer Science` must not be found inside `Computational Science`.
        self.assertIsNone(extract.find_programme_tuition("Master Computational Science € 23.600", "MSc Computer Science"))


class StructuredLists(unittest.TestCase):
    """A university that publishes its catalogue as data — UvA does, behind its JavaScript list.

    §4 Q16's first step: the site's own machine-readable route, read before deciding a page cannot be
    read. It is also the better source, because the language of instruction and the duration come from
    the university rather than from markup.
    """

    def setUp(self) -> None:
        import json

        payload = json.loads((FIXTURES / "programmes-list.json").read_text(encoding="utf-8"))
        self.programmes = extract.programmes_from_structured(payload["items"])

    def test_each_item_becomes_a_programme_with_the_universitys_own_facts(self) -> None:
        by_name = {programme.name_en: programme for programme in self.programmes}
        accountancy = by_name["Accountancy and Control"]
        self.assertEqual(accountancy.degree_level, "master")
        self.assertEqual(accountancy.languages, ["en"])
        self.assertEqual(accountancy.duration_months, 12)
        self.assertEqual(accountancy.official_url, "https://www.example.edu/en/masters/accountancy.html")

    def test_the_tracking_query_is_not_part_of_the_official_page(self) -> None:
        for programme in self.programmes:
            self.assertNotIn("origin=", programme.official_url)

    def test_a_doctoral_or_non_degree_item_is_skipped(self) -> None:
        # `minor` is not a degree programme, and an item with no page cannot be opened or checked.
        names = [programme.name_en for programme in self.programmes]
        self.assertNotIn("A minor", names)
        self.assertNotIn("No page for this one", names)

    def test_every_master_variant_is_a_masters_programme(self) -> None:
        levels = {programme.name_en: programme.degree_level for programme in self.programmes}
        self.assertEqual(levels["Research Master in Physics"], "master")
        self.assertEqual(levels["Rechtsgeleerdheid"], "bachelor")

    def test_durations_are_read_in_both_languages_and_units(self) -> None:
        self.assertEqual(extract.parse_duration("12 maanden"), 12)
        self.assertEqual(extract.parse_duration("3 jaar"), 36)
        self.assertEqual(extract.parse_duration("24 months"), 24)
        self.assertEqual(extract.parse_duration("unknown"), None)

    def test_a_non_degree_type_yields_no_level(self) -> None:
        self.assertIsNone(extract.structured_level({"programmeType": ["minor"]}))
        self.assertEqual(extract.structured_level({"programmeType": ["dual-masters"]}), "master")


class PageJSONRoute(unittest.TestCase):
    def test_the_endpoint_a_page_declares_is_found_and_decoded(self) -> None:
        markup = (
            '<div id="root" data-urlJSON=" https://www.uva.nl/_restapi/list-json?uuid=x&amp;mount=y" '
            'data-view="listview"></div>'
        )
        self.assertEqual(
            pages.json_endpoint(markup), "https://www.uva.nl/_restapi/list-json?uuid=x&mount=y"
        )

    def test_a_page_without_one_returns_nothing_rather_than_a_guess(self) -> None:
        self.assertIsNone(pages.json_endpoint("<div id=\"root\"></div>"))


if __name__ == "__main__":
    unittest.main()
