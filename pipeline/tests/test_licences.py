"""The licence gate, exercised on licence names the Commons API really publishes.

This is the test the whole photo rule rests on: a mistake here puts a file we may not use into the
product, and the licence names it has to survive are the messy ones — a non-commercial file whose
name *contains* `CC BY`, a file offered under two licences at once, and an empty field. The gate's
whole job is that none of those three can be mistaken for permission.
"""

from __future__ import annotations

import unittest

from pipeline import commons, naming

#: licence name as Commons publishes it → the display name we must store for it.
ACCEPTED = {
    "CC0": "CC0",
    "CC0 1.0": "CC0 1.0",
    "Public domain": "Public domain",
    "PD-USGov": "Public domain",
    "PD-old-100": "Public domain",
    "CC BY 4.0": "CC BY 4.0",
    "CC BY 2.0": "CC BY 2.0",
    "CC BY-SA 4.0": "CC BY-SA 4.0",
    "cc by-sa 2.5": "CC BY-SA 2.5",
    "Creative Commons Attribution 4.0": "CC BY 4.0",
    "Creative Commons Attribution-ShareAlike 4.0": "CC BY-SA 4.0",
}

REFUSED = [
    "CC BY-NC 4.0",
    "CC BY-NC-SA 3.0",
    "CC BY-ND 2.0",
    "CC BY-NC-ND 4.0",
    "Creative Commons Attribution-NonCommercial 4.0",
    "GFDL",
    "GNU Free Documentation License",
    "Fair use",
    "All rights reserved",
    "© 2019 Someone",
    "CC BY 2.5, GFDL",
    "CC BY 4.0, CC BY-SA 3.0",  # two permitted licences at once: unreadable terms -> refused
    "",
    "   ",
    "unknown",
]


class LicenceGate(unittest.TestCase):
    def test_accepts_the_four_permitted_families(self) -> None:
        for name, expected in ACCEPTED.items():
            with self.subTest(name=name):
                decision = commons.classify_licence(name)
                self.assertTrue(decision.permitted, f"{name!r} should be permitted")
                self.assertEqual(decision.label, expected)

    def test_refuses_everything_else(self) -> None:
        for name in REFUSED:
            with self.subTest(name=name):
                decision = commons.classify_licence(name)
                self.assertFalse(decision.permitted, f"{name!r} should be refused")
                self.assertIn(decision.reason, ("no_licence", "licence_not_permissive"))

    def test_non_commercial_is_not_read_as_its_permitted_prefix(self) -> None:
        # `CC BY-NC 4.0` contains `CC BY`, so a gate that looked for permitted licences first
        # would accept a file we may not publish. The refusal check must run before it.
        decision = commons.classify_licence("CC BY-NC 4.0")
        self.assertFalse(decision.permitted)
        self.assertEqual(decision.reason, "licence_not_permissive")

    def test_two_licences_at_once_are_refused_rather_than_chosen_between(self) -> None:
        decision = commons.classify_licence("CC BY 2.5, CC BY-SA 3.0")
        self.assertFalse(decision.permitted)
        self.assertEqual(decision.reason, "licence_not_permissive")

    def test_an_empty_licence_is_no_licence_not_a_pass(self) -> None:
        self.assertEqual(commons.classify_licence("", "").reason, "no_licence")
        self.assertEqual(commons.classify_licence("", "").label, None)

    def test_falls_back_to_usage_terms_only_when_the_short_name_is_missing(self) -> None:
        decision = commons.classify_licence("", "Creative Commons Attribution 4.0")
        self.assertTrue(decision.permitted)
        self.assertEqual(decision.label, "CC BY 4.0")

    def test_two_spellings_of_one_licence_are_not_mistaken_for_two_licences(self) -> None:
        # Both fields carry the same licence; classifying the joined text would count two tokens
        # and refuse a perfectly good file.
        decision = commons.classify_licence("CC BY-SA 4.0", "cc-by-sa-4.0")
        self.assertTrue(decision.permitted)
        self.assertEqual(decision.label, "CC BY-SA 4.0")


class LicenceCategories(unittest.TestCase):
    """The cross-check against Commons' own licence categories.

    These cases come from live data: `Category:CC-BY-NC-4.0` contains files whose
    `LicenseShortName` reads `CC BY-SA 3.0`, because the page carries two licence templates and the
    API reports only one. A gate that read the name alone would publish them.
    """

    def test_a_free_name_does_not_hide_a_non_commercial_category(self) -> None:
        decision = commons.classify_licence(
            "CC BY-SA 3.0",
            "Creative Commons Attribution-Share Alike 3.0",
            categories="Expo MRT Station|Self-published work|CC-BY-NC-4.0|Chairs in art",
        )
        self.assertFalse(decision.permitted)
        self.assertEqual(decision.reason, "licence_not_permissive")

    def test_two_licence_categories_at_once_are_refused(self) -> None:
        decision = commons.classify_licence(
            "CC BY-SA 4.0",
            categories="Amanita muscaria in Poland|CC-BY-NC-4.0|CC-BY-NC-SA-4.0",
        )
        self.assertFalse(decision.permitted)

    def test_unrelated_categories_do_not_confuse_the_gate(self) -> None:
        # "FoP-Singapore" and "Self-published work" are not licences; neither is "ND" a state.
        decision = commons.classify_licence(
            "CC BY-SA 4.0",
            categories="FoP-Singapore|Self-published work|CC-BY-SA-4.0|Chairs in art",
        )
        self.assertTrue(decision.permitted)
        self.assertEqual(decision.label, "CC BY-SA 4.0")

    def test_the_category_form_names_the_same_licence_as_the_short_form(self) -> None:
        decision = commons.classify_licence("", categories="CC-BY-SA-4.0")
        self.assertTrue(decision.permitted)
        self.assertEqual(decision.label, "CC BY-SA 4.0")

    def test_a_category_licence_that_is_not_one_of_the_four_is_refused(self) -> None:
        decision = commons.classify_licence("CC BY-SA 4.0", categories="Copyrighted free use")
        self.assertFalse(decision.permitted)

    def test_the_licence_can_come_from_a_category_alone(self) -> None:
        decision = commons.classify_licence("", "", categories="CC0|Photographs by Example")
        self.assertTrue(decision.permitted)
        self.assertEqual(decision.label, "CC0")


class CreditText(unittest.TestCase):
    def test_author_html_becomes_text(self) -> None:
        self.assertEqual(
            commons.strip_html('<a href="https://example.org/x">Euku : &amp; \u21c4</a>'),
            "Euku : & \u21c4",
        )

    def test_markup_and_entities_never_reach_the_credit(self) -> None:
        cleaned = commons.strip_html("<span>Jane&nbsp;Doe</span>")
        self.assertEqual(cleaned, "Jane Doe")
        self.assertNotIn("<", commons.strip_html("<b>Jane</b> Doe"))


class SlugsAndFileNames(unittest.TestCase):
    def test_slug_rule_reproduces_the_phase_one_slugs(self) -> None:
        # These five are already in the database from phase 1. If the rule changed, the importer
        # would create a second, near-identical university instead of updating the existing row.
        self.assertEqual(
            naming.slugify("Technical University of Munich"), "technical-university-of-munich"
        )
        self.assertEqual(naming.slugify("RWTH Aachen University"), "rwth-aachen-university")
        self.assertEqual(naming.slugify("University of Amsterdam"), "university-of-amsterdam")
        self.assertEqual(naming.slugify("Heidelberg University"), "heidelberg-university")
        self.assertEqual(
            naming.slugify("Delft University of Technology"), "delft-university-of-technology"
        )

    def test_slug_folds_accents_and_collapses_separators(self) -> None:
        self.assertEqual(naming.slugify("Technische Universität München"), "technische-universitat-munchen")
        self.assertEqual(naming.slugify("  Two   Spaces & Co.  "), "two-spaces-co")

    def test_an_empty_slug_is_empty_not_a_placeholder(self) -> None:
        self.assertEqual(naming.slugify("———"), "")

    def test_image_names_continue_the_index_so_nothing_is_overwritten(self) -> None:
        self.assertEqual(
            naming.image_file_name("university-of-amsterdam", 3, ".jpg"),
            "university-of-amsterdam-3.jpg",
        )
        self.assertEqual(naming.image_file_name("x", 1, "jpg"), "x-1.jpg")


if __name__ == "__main__":
    unittest.main()
