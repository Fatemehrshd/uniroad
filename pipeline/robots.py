"""`robots.txt`, evaluated the way the standard says — not the way `urllib.robotparser` does.

This module exists because of a bug found on a real site. TU Delft publishes:

```
User-agent: *
Allow: /
Disallow: /typo3/
```

`urllib.robotparser` returns the **first** rule that matches, so `Allow: /` wins and `/typo3/…`
looks allowed. RFC 9309 (and every search engine) says the opposite: the **most specific** match
wins, so `/typo3/` does. Relying on the stdlib would have fetched paths a university asked us not
to — which is the one thing this phase calls non-negotiable — so the rule matching is implemented
here, where it can be read and tested.

Semantics implemented:

- a group is chosen by the **longest** user-agent token that appears in ours, else `*`;
- within the group, the rule with the **longest path pattern** wins; a tie allows;
- `*` matches any sequence, a trailing `$` anchors the end;
- a URL no rule mentions is allowed, which is what "no rules published" means.
"""

from __future__ import annotations

import re
import urllib.parse
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Rule:
    """One `Allow:` or `Disallow:` line, compiled."""

    allow: bool
    pattern: re.Pattern[str]
    specificity: int  # the path length without wildcards — the tie-break the RFC asks for

    def applies_to(self, path: str) -> bool:
        return self.pattern.match(path) is not None


@dataclass
class Group:
    """One `User-agent` block and the rules under it."""

    agents: list[str] = field(default_factory=list)
    rules: list[Rule] = field(default_factory=list)


def compile_path(path: str) -> tuple[re.Pattern[str], int] | None:
    """A `robots.txt` path pattern → `(regex, specificity)`, or `None` for an empty path.

    `*` matches any sequence; a trailing `$` anchors the end; a pattern not ending in `/` also
    covers the paths beneath it, so `Disallow: /typo3` denies `/typo3/anything` too.
    """
    if not path:
        return None
    anchored = path.endswith("$")
    body = path[:-1] if anchored else path
    regex = ".*".join(re.escape(part) for part in body.split("*"))
    if not anchored and not body.endswith("/"):
        regex = f"{regex}.*"
    return re.compile(f"^{regex}{'$' if anchored else ''}"), len(body.replace("*", ""))


def parse(text: str) -> list[Group]:
    """Parse a `robots.txt` into groups. Unknown fields (`Sitemap`, `Crawl-delay`) are ignored.

    `Crawl-delay` is ignored on purpose: the pipeline already asks for at most one page per host per
    second, which is at or below every delay a university site asks for.
    """
    groups: list[Group] = []
    current: Group | None = None
    # Consecutive `User-agent` lines share the block that follows them.
    seen_rule_since_agent = True

    for raw in text.splitlines():
        line = raw.split("#", 1)[0].strip()
        if not line or ":" not in line:
            continue
        key, _, value = line.partition(":")
        key = key.strip().lower()
        value = value.strip()

        if key == "user-agent":
            if current is None or seen_rule_since_agent:
                current = Group()
                groups.append(current)
                seen_rule_since_agent = False
            current.agents.append(value)
        elif key in ("allow", "disallow") and current is not None:
            seen_rule_since_agent = True
            compiled = compile_path(value)
            if compiled is not None:
                pattern, specificity = compiled
                current.rules.append(
                    Rule(allow=(key == "allow"), pattern=pattern, specificity=specificity)
                )

    return groups


def sitemaps(text: str) -> list[str]:
    """The `Sitemap:` URLs a `robots.txt` announces — the site's own index of its pages."""
    found: list[str] = []
    for raw in text.splitlines():
        line = raw.split("#", 1)[0].strip()
        if not line:
            continue
        key, _, value = line.partition(":")
        if key.strip().lower() == "sitemap" and value.strip():
            found.append(value.strip())
    return found


class RobotsPolicy:
    """The answer to one question: may we fetch this URL?"""

    def __init__(self, text: str, user_agent: str) -> None:
        self._groups = parse(text)
        self._agent = user_agent.lower()

    def _group(self) -> Group | None:
        """The most specific group that names us, else the `*` group."""
        best: Group | None = None
        best_weight = -1
        wildcard: Group | None = None

        for group in self._groups:
            for agent in group.agents:
                token = agent.lower()
                if token == "*":
                    wildcard = wildcard or group
                    continue
                if token and token in self._agent and len(token) > best_weight:
                    best, best_weight = group, len(token)

        return best or wildcard

    def allows(self, url: str) -> bool:
        """Whether `url` may be fetched. A URL no rule matches is allowed."""
        group = self._group()
        if group is None:
            return True

        split = urllib.parse.urlsplit(url)
        path = split.path or "/"
        if split.query:
            path = f"{path}?{split.query}"

        best: Rule | None = None
        for rule in group.rules:
            if not rule.applies_to(path):
                continue
            if best is None or rule.specificity > best.specificity:
                best = rule
            elif rule.specificity == best.specificity and rule.allow:
                best = rule  # an exact tie allows, as the standard says

        return True if best is None else best.allow
