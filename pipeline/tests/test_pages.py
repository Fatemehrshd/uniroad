"""The page reader's two decisions: what `robots.txt` forbids, and which link is which page.

Both run on saved fixtures, so the suite stays offline and fast. The fixtures are shaped like the
real thing — a `robots.txt` with an `Allow` that beats a broader `Disallow`, and a homepage whose
links put the meaningful words in the path, in the anchor text, or in neither.
"""

from __future__ import annotations

import unittest
from pathlib import Path

from pipeline import pages, robots

FIXTURES = Path(__file__).parent / "fixtures"
ORIGIN = "https://www.example.edu"


def robots_policy() -> robots.RobotsPolicy:
    return robots.RobotsPolicy(
        (FIXTURES / "robots.txt").read_text(encoding="utf-8"),
        "Uniroad/0.2 (study-abroad data pipeline)",
    )


def home() -> pages.HtmlDocument:
    return pages.parse_html((FIXTURES / "home.html").read_text(encoding="utf-8"), f"{ORIGIN}/")


class Robots(unittest.TestCase):
    """Rule matching, on a fixture written the way a real site writes one: broad `Allow` first."""

    def test_a_disallowed_path_is_not_fetched(self) -> None:
        policy = robots_policy()
        self.assertFalse(policy.allows(f"{ORIGIN}/search?q=fees"))
        self.assertFalse(policy.allows(f"{ORIGIN}/admin/users"))

    def test_an_allowed_path_is_fetched(self) -> None:
        policy = robots_policy()
        self.assertTrue(policy.allows(f"{ORIGIN}/en/education/master-programmes"))

    def test_a_specific_disallow_wins_over_a_broader_allow_written_before_it(self) -> None:
        # This is the case `urllib.robotparser` gets wrong: `Allow: /` comes first in the file, and
        # it returns the first matching rule, so it allows everything the file then disallows.
        policy = robots_policy()
        self.assertFalse(policy.allows(f"{ORIGIN}/en/education/programmes/private/list"))
        self.assertTrue(policy.allows(f"{ORIGIN}/en/education/bachelor"))

    def test_a_path_rule_also_covers_what_lies_beneath_it(self) -> None:
        policy = robots_policy()
        self.assertFalse(policy.allows(f"{ORIGIN}/search/deep/inside"))

    def test_a_url_no_rule_mentions_is_allowed(self) -> None:
        # No rules published at all: everything is allowed, which is the standard reading.
        self.assertTrue(robots.RobotsPolicy("", "Uniroad/0.2").allows(f"{ORIGIN}/anything"))

    def test_someone_elses_group_never_applies(self) -> None:
        policy = robots.RobotsPolicy("User-agent: BadBot\nDisallow: /\n", "Uniroad/0.2")
        self.assertTrue(policy.allows(f"{ORIGIN}/en/education"))

    def test_real_tu_delft_ordering(self) -> None:
        # Copied from https://www.tudelft.nl/robots.txt — the file that exposed the bug.
        policy = robots.RobotsPolicy(
            "User-agent: *\nAllow: /\nDisallow: /typo3/\nDisallow: /t3lib/\nDisallow: /*?q=\n",
            "Uniroad/0.2 (study-abroad data pipeline)",
        )
        self.assertFalse(policy.allows("https://www.tudelft.nl/typo3/anything"))
        self.assertFalse(policy.allows("https://www.tudelft.nl/t3lib/"))
        self.assertFalse(policy.allows("https://www.tudelft.nl/en/education?q=tuition"))
        self.assertTrue(policy.allows("https://www.tudelft.nl/onderwijs/opleidingen/masters"))


class Reading(unittest.TestCase):
    def test_text_excludes_scripts_and_styles(self) -> None:
        document = home()
        self.assertIn("Studying at Example University", document.text)
        self.assertIn("We teach in English.", document.text)
        self.assertNotIn("console.log", document.text)
        self.assertNotIn("color:red", document.text)

    def test_title_and_links_are_collected(self) -> None:
        document = home()
        self.assertEqual(document.title, "Example University")
        hrefs = [href for href, _ in document.links]
        self.assertIn("/en/education/master-programmes", hrefs)
        self.assertIn("/en/admissions/requirements", hrefs)


class Discovery(unittest.TestCase):
    def setUp(self) -> None:
        self.candidates = pages.rank_links(home(), ORIGIN)

    def test_each_role_gets_the_page_that_carries_it(self) -> None:
        # Master's and bachelor's are separate roles: one fixture page is the master's list, the other
        # the bachelor's, and each role must pick its own.
        self.assertEqual(self.candidates["masters"][0], f"{ORIGIN}/en/education/master-programmes")
        self.assertEqual(self.candidates["bachelors"][0], f"{ORIGIN}/en/education/bachelor-programmes")
        self.assertEqual(self.candidates["fees"][0], f"{ORIGIN}/en/tuition-fees")
        self.assertEqual(self.candidates["admission"][0], f"{ORIGIN}/en/admissions/requirements")
        self.assertEqual(
            self.candidates["deadlines"][0], f"{ORIGIN}/en/admissions/application-deadlines"
        )

    def test_links_off_the_site_are_ignored(self) -> None:
        for links in self.candidates.values():
            for link in links:
                self.assertTrue(link.startswith(ORIGIN), link)

    def test_a_pdf_is_never_offered_as_a_page_to_parse(self) -> None:
        # The fixture's only "tuition" link on the homepage is a PDF; the HTML fees page lives on
        # the `www` host and must be preferred, and no candidate may end in `.pdf`.
        for links in self.candidates.values():
            for link in links:
                self.assertFalse(link.endswith(".pdf"), link)

    def test_mailto_and_fragments_are_not_pages(self) -> None:
        for links in self.candidates.values():
            for link in links:
                self.assertNotIn("mailto:", link)
                self.assertNotIn("#", link)


class KeywordHits(unittest.TestCase):
    """Words, not substrings — the bug this check exists for was found on live data."""

    def test_a_short_keyword_inside_another_word_is_not_a_hit(self) -> None:
        # TU Delft's fees page resolved to `/…/feestelijke-opening-van-de-nieuwe-collection-wall`
        # because "feestelijke" contains "fee".
        self.assertEqual(pages.keyword_hits("/evenementen/feestelijke-opening", ("fee",)), 0)
        self.assertEqual(pages.keyword_hits("De feestelijke opening van het gebouw", ("fee",)), 0)

    def test_the_word_itself_is_a_hit(self) -> None:
        self.assertEqual(pages.keyword_hits("/en/tuition-fees-and-costs", ("tuition", "fees")), 2)
        # A short keyword matches only its own word, so the list carries the plural explicitly.
        self.assertEqual(pages.keyword_hits("application fee", ("fee",)), 1)
        self.assertEqual(pages.keyword_hits("application fees", ("fee",)), 0)
        self.assertEqual(pages.keyword_hits("application fees", ("fees",)), 1)

    def test_a_long_keyword_may_sit_inside_a_german_compound(self) -> None:
        self.assertEqual(pages.keyword_hits("Studiengebühren", ("gebühren",)), 1)

    def test_a_long_keyword_is_not_matched_mid_word_by_accident(self) -> None:
        # "master" inside "masterclass" is a hit by design; "cost" inside "costume" is not, because
        # a four-letter keyword must match whole.
        self.assertEqual(pages.keyword_hits("costume", ("cost",)), 0)
        self.assertEqual(pages.keyword_hits("costs", ("cost",)), 0)
        self.assertEqual(pages.keyword_hits("/en/education/tuition", ("tuition",)), 1)


class UrlRules(unittest.TestCase):
    def test_www_is_not_a_different_site(self) -> None:
        self.assertTrue(pages._same_site("https://example.edu/en", "https://www.example.edu"))
        self.assertTrue(pages._same_site("https://www.example.edu/en", "https://example.edu"))

    def test_a_subdomain_is_a_different_site(self) -> None:
        self.assertFalse(pages._same_site("https://news.example.edu/x", ORIGIN))

    def test_relative_links_resolve_against_their_page(self) -> None:
        self.assertEqual(
            pages.absolute("/en/education", f"{ORIGIN}/en/"), f"{ORIGIN}/en/education"
        )
        self.assertEqual(
            pages.absolute("fees", f"{ORIGIN}/en/study/"), f"{ORIGIN}/en/study/fees"
        )

    def test_a_fragment_never_becomes_a_separate_page(self) -> None:
        self.assertEqual(
            pages.absolute("/en/fees#tuition", f"{ORIGIN}/"), f"{ORIGIN}/en/fees"
        )

    def test_javascript_and_mail_links_are_dropped(self) -> None:
        for href in ("javascript:void(0)", "mailto:a@b.c", "tel:+31", "#top"):
            self.assertIsNone(pages.absolute(href, f"{ORIGIN}/"))


class ContentHash(unittest.TestCase):
    def test_markup_changes_alone_do_not_move_the_hash(self) -> None:
        # The hash is over the page's *text*, so a redesign that only moves tags must not look like
        # the facts changed — that is what would invalidate a Persian translation for nothing.
        first = pages.parse_html("<p>Tuition is <b>€16,000</b> a year.</p>", f"{ORIGIN}/")
        second = pages.parse_html(
            '<div class="new"><p>Tuition is <span>€16,000</span> a year.</p></div>', f"{ORIGIN}/"
        )
        self.assertEqual(pages.content_hash(first.text), pages.content_hash(second.text))

    def test_a_changed_number_moves_the_hash(self) -> None:
        before = pages.parse_html("<p>Tuition is €16,000 a year.</p>", f"{ORIGIN}/")
        after = pages.parse_html("<p>Tuition is €17,500 a year.</p>", f"{ORIGIN}/")
        self.assertNotEqual(pages.content_hash(before.text), pages.content_hash(after.text))


if __name__ == "__main__":
    unittest.main()
