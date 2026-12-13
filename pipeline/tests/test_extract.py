"""The extractor's normalisation rules, on the inputs that actually broke them.

Every case below came out of running the pipeline against the three review universities: a period
thousands separator that got read as a decimal, a living-costs total published as an insurance
premium, a nav item turned into a programme. Those are the failures that matter — a number that looks
plausible and is wrong — so they are what the tests pin down.
"""

from __future__ import annotations

import unittest

from pipeline import extract


class Amounts(unittest.TestCase):
    def test_thousands_and_decimals_in_both_conventions(self) -> None:
        self.assertEqual(extract.parse_amount("16,000"), 16000.0)
        self.assertEqual(extract.parse_amount("16.000"), 16000.0)
        self.assertEqual(extract.parse_amount("1.234,56"), 1234.56)
        self.assertEqual(extract.parse_amount("1,234.56"), 1234.56)
        self.assertEqual(extract.parse_amount("2.771"), 2771.0)

    def test_a_small_decimal_is_not_read_as_thousands(self) -> None:
        self.assertEqual(extract.parse_amount("6.5"), 6.5)
        self.assertEqual(extract.parse_amount("6,5"), 6.5)

    def test_rubbish_is_none_rather_than_zero(self) -> None:
        for raw in ("", "free", "€", "about 16"):
            self.assertIsNone(extract.parse_amount(raw), raw)

    def test_amounts_are_found_with_the_symbol_before_or_the_code_after(self) -> None:
        self.assertIn((16000.0, "EUR"), extract.find_amounts("Tuition is €16,000 a year"))
        self.assertIn((16000.0, "EUR"), extract.find_amounts("Tuition: 16000 EUR"))
        self.assertIn((650.0, "GBP"), extract.find_amounts("Insurance £650"))

    def test_positions_come_back_in_reading_order(self) -> None:
        found = extract.amounts_with_positions("€100 then €2,000 then €30")
        self.assertEqual([amount for amount, _, _ in found], [100.0, 2000.0, 30.0])
        self.assertEqual([index for _, _, index in found], sorted(index for _, _, index in found))


class Dates(unittest.TestCase):
    def test_the_formats_these_sites_use(self) -> None:
        cases = {
            "Apply before 15 January 2027": "2027-01-15",
            "Deadline: 1 February 2027": "2027-02-01",
            "Applications close 15 Jan 2027": "2027-01-15",
            "Deadline 15/01/2027": "2027-01-15",
            "Frist: 15.01.2027": "2027-01-15",
            "Deadline 2027-01-15": "2027-01-15",
            "Deadline 15 januari 2027": "2027-01-15",
            "Frist 15. März 2027": "2027-03-15",
        }
        for text, expected in cases.items():
            with self.subTest(text=text):
                self.assertIn(expected, extract.find_dates(text))

    def test_a_numeric_date_is_read_day_first(self) -> None:
        # Dutch and German sites write 05/01/2027 meaning 5 January, not 1 May.
        self.assertIn("2027-01-05", extract.find_dates("Deadline 05/01/2027"))

    def test_a_decimal_number_is_not_a_date(self) -> None:
        self.assertEqual(extract.find_dates("Tuition is €2.771 per year"), [])

    def test_an_impossible_date_is_dropped(self) -> None:
        self.assertEqual(extract.find_dates("Deadline 45/13/2027"), [])


class Programmes(unittest.TestCase):
    def test_a_card_anchor_yields_the_programme_name(self) -> None:
        # Live shape: the anchor wraps the whole card.
        self.assertEqual(
            extract.clean_programme_title("English | 2 years | Full-time MSc Aerospace Engineering"),
            "MSc Aerospace Engineering",
        )

    def test_a_mode_label_is_not_part_of_the_name(self) -> None:
        self.assertEqual(
            extract.clean_programme_title("Full-time MSc Applied Physics"), "MSc Applied Physics"
        )

    def test_a_title_that_starts_with_its_degree_keeps_it(self) -> None:
        # Trimming card labels must never eat the degree marker itself.
        self.assertEqual(
            extract.clean_programme_title("Master Automotive Technology"),
            "Master Automotive Technology",
        )

    def test_a_navigation_item_is_not_a_programme(self) -> None:
        for anchor in (
            "Master's programmes",
            "All master programmes",
            "Bachelor programmes",
            "Find your bachelor programme in 5 steps",
            "Bachelor After your admission",
            "Master Open Dag",
            "24 nov 19.00-20.00 uur Online infosessie Bachelor",
            "Bewerbung für Internationale: Bachelor / Staatsexamen",
            "Master – ja oder nein?",
        ):
            self.assertEqual(extract.clean_programme_title(anchor), "", anchor)

    def test_trailing_semester_and_language_tags_are_stripped(self) -> None:
        self.assertEqual(
            extract.clean_programme_title("Artificial Intelligence and Data Science Bachelor of Science Wintersemester Deutsch"),
            "Artificial Intelligence and Data Science Bachelor of Science",
        )
        self.assertEqual(
            extract.clean_programme_title("Autonome Systeme Master of Science Wintersemester und Sommersemester Deutsch"),
            "Autonome Systeme Master of Science",
        )

    def test_the_degree_is_read_from_the_title(self) -> None:
        self.assertEqual(extract.degree_from_title("MSc Computer Science"), "master")
        self.assertEqual(extract.degree_from_title("BSc Data Science"), "bachelor")
        self.assertEqual(extract.degree_from_title("Master Architecture"), "master")

    def test_doctoral_and_unrelated_titles_are_not_programmes(self) -> None:
        # §4 Q12 defers phd, so a phd title must not be labelled bachelor or master.
        self.assertIsNone(extract.degree_from_title("PhD position in Physics"))
        self.assertIsNone(extract.degree_from_title("Summer school 2027"))


class Fields(unittest.TestCase):
    def test_the_four_filter_fields_are_recognised(self) -> None:
        cases = {
            "MSc Computer Science": "computer-science",
            "MSc Data Science and Artificial Intelligence": "data-science",
            "MSc Mechanical Engineering": "mechanical-engineering",
            "MSc Business Administration": "business-administration",
        }
        for title, expected in cases.items():
            with self.subTest(title=title):
                self.assertEqual(extract.classify_field(title), expected)

    def test_everything_else_lands_in_the_inactive_other_field(self) -> None:
        self.assertEqual(extract.classify_field("MSc Applied Physics"), extract.OTHER_FIELD_SLUG)
        self.assertEqual(extract.FIELD_NAMES[extract.OTHER_FIELD_SLUG], extract.OTHER_FIELD_NAME)


class LanguageTests(unittest.TestCase):
    def test_a_score_beside_the_test_name_is_read(self) -> None:
        self.assertEqual(extract.find_language_test("IELTS 6.5 overall"), ("IELTS", 6.5))
        self.assertEqual(extract.find_language_test("TOEFL iBT 90"), ("TOEFL iBT", 90.0))

    def test_a_number_far_from_the_test_name_is_not_its_score(self) -> None:
        text = "IELTS" + " and much more about our campus life in the city centre" * 2 + " 6.5"
        self.assertIsNone(extract.find_language_test(text))

    def test_an_impossible_score_is_refused(self) -> None:
        self.assertIsNone(extract.find_language_test("IELTS 400"))

    def test_no_test_means_no_requirement(self) -> None:
        self.assertIsNone(extract.find_language_test("We welcome international students."))


class PageLanguage(unittest.TestCase):
    def test_a_language_path_segment_is_evidence(self) -> None:
        self.assertEqual(extract.page_language("https://x.example/en/education/masters", ""), ["en"])
        self.assertEqual(extract.page_language("https://x.example/nl/onderwijs", ""), ["nl"])

    def test_the_pages_own_words_are_evidence(self) -> None:
        # TU Delft's Dutch-language programme list says exactly this, which is how its English-taught
        # master's programmes are labelled English rather than Dutch.
        text = "All TU Delft master's programmes are taught in English"
        self.assertEqual(extract.page_language("https://www.tudelft.nl/onderwijs/opleidingen/masters", text), ["en"])

    def test_no_evidence_means_no_language(self) -> None:
        # Not a default: an unlabelled programme list produces no programmes rather than a guess.
        self.assertEqual(extract.page_language("https://x.example/onderwijs/master", "Masteropleiding"), [])


class MoneyNearAKeyword(unittest.TestCase):
    """The two wrong numbers the first live run produced, and the rule that stops them."""

    def test_a_fee_in_the_next_table_cell_is_found(self) -> None:
        text = "Wettelijk collegegeld 2027-2028\nVoltijdstudenten\n€ 2.771\nDeeltijdstudenten"
        amount, currency, clause = extract._find_money(text, "wettelijk collegegeld", minimum=100.0)
        self.assertEqual((amount, currency), (2771.0, "EUR"))
        self.assertIn("Wettelijk collegegeld", clause)

    def test_a_living_costs_total_is_not_an_insurance_premium(self) -> None:
        text = (
            "Per year a student needs a budget of at least €10,000-€12,000 for rent, food, "
            "insurance and other costs."
        )
        self.assertEqual(extract._find_insurance(text)[0], 0.0)

    def test_a_priced_insurance_sentence_is_read(self) -> None:
        text = "Insurance costs €650 per year for non-EU students."
        self.assertEqual(extract._find_insurance(text)[0], 650.0)

    def test_a_figure_in_another_sentence_is_not_attached(self) -> None:
        text = "The application fee is €100. Tuition for non-EU students is €16,000 per year."
        amount, _, _ = extract._find_money(text, "application fee", minimum=5.0)
        self.assertEqual(amount, 100.0)

    def test_the_nearest_figure_wins(self) -> None:
        text = "Tuition fee €16,000\nApplication fee €100"
        amount, _, _ = extract._find_money(text, "application fee", minimum=5.0)
        self.assertEqual(amount, 100.0)

    def test_nothing_found_is_zero_not_a_guess(self) -> None:
        self.assertEqual(extract._find_money("We have a campus.", "tuition fee")[0], 0.0)


if __name__ == "__main__":
    unittest.main()
