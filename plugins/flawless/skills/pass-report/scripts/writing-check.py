#!/usr/bin/env python3
# Generated from shared/scripts/writing-check.py by tools/sync.mjs. Edit the source, not this copy.
"""writing-check: deterministic scan for machine-writing tells in text a person reads.

Usage:
    python3 writing-check.py [--allow RULE[,RULE...]] FILE [FILE ...]
    cat text | python3 writing-check.py -

Scans prose only: fenced code blocks, inline code, URLs, markdown link
targets, blockquotes, and YAML frontmatter are masked before scanning
(vendor-debris checks run on the raw text so tells inside URLs still fire).

--allow names rules that are part of the format being checked (for
example `emoji-in-heading` for a pass comment whose section titles end in
a check mark, or `horizontal-rule-break` for separators). Allowed findings
are still printed, marked "allowed", but never fail the run. A rule is
named by its first word as printed (`banned-dash`, `emoji-in-heading`).

Output: one line per finding, "<file>:<line>: TIER rule: snippet".
Exit codes: 1 if any HARD finding that is not allowed, 0 otherwise (SOFT
findings are printed for judgment but do not fail the run), 2 on usage
error.

Stdlib only. Word lists live at the top for easy editing; lists rot as
models change, so prune and extend them over time.
"""

import re
import sys

# ---------------------------------------------------------------- word lists

BANNED_DASHES = "\u2014\u2013\u2015\u2012\u2212\u2e3a\u2e3b"  # em en bar fig minus 2em 3em
CURLY = "\u2018\u2019\u201c\u201d\u2026"  # curly quotes/apostrophes + ellipsis

CHATBOT_PHRASES = [
    r"i hope this (helps|email finds you well)",
    r"hope this helps",
    r"let me know if",
    r"great question",
    r"happy to help",
    r"feel free to (ask|reach)",
    r"\bcertainly!",
    r"as an ai\b",
    r"as of my (last|latest) (update|knowledge)",
    r"knowledge cutoff",
    r"access to real-?time",
]

VENDOR_DEBRIS = [
    r"oaicite", r"contentreference", r"turn\d+(search|view|news)\d*",
    r"\[cite[:_]", r"attributableindex", r"grok_card", r"grok_render",
    r"utm_source=chatgpt\.com", r"ppl-ai-file-upload", r"\[span_\d",
    r":::writing",
]

PLACEHOLDERS = [
    r"\[(your |the )?(name|company|date|title|email|role|city)\]",
    r"\[insert [^\]]{1,40}\]",
]

# single words: flagged SOFT wherever they appear in prose
SOFT_WORDS = [
    "delve", "delves", "delved", "delving", "tapestry", "testament",
    "pivotal", "garner", "garnered", "garners", "foster", "fosters",
    "fostering", "intricate", "interplay", "meticulous", "meticulously",
    "vibrant", "seamless", "seamlessly", "leverage", "leverages",
    "leveraged", "leveraging", "utilize", "utilizes", "utilized",
    "utilizing", "facilitate", "facilitates", "facilitated", "facilitating",
    "synergy", "holistic", "multifaceted", "myriad", "plethora",
    "groundbreaking", "cutting-edge", "state-of-the-art", "game-changer",
    "game-changing", "revolutionize", "revolutionizes", "revolutionizing",
    "empower", "empowers", "empowering", "streamline", "streamlines",
    "streamlining", "realm", "paradigm", "boasts", "crucial", "nestled",
    "breathtaking", "renowned", "must-visit", "world-class", "showcasing",
    "showcases",
]

# multi-word phrases: flagged SOFT
SOFT_PHRASES = [
    r"vital role", r"in today's", r"fast-paced", r"ever-evolving",
    r"evolving landscape", r"rich tapestry", r"serves as", r"stands as",
    r"not just\b", r"more than just", r"isn't merely",
    r"it('|\u2019)?s worth noting", r"it is (important|worth) (to note|noting)",
    r"it('|\u2019)?s important to note", r"in order to",
    r"due to the fact that", r"a wide variety of",
    r"at the intersection of",
    r"plays? a (crucial|vital|pivotal|key) role",
    r"underscores? the", r"underscoring the", r"highlighting the",
    r"setting the stage", r"indelible", r"at its core",
    r"here('|\u2019)?s the thing", r"let('|\u2019)?s (dive|unpack|break)",
    r"deep dive", r"dive into", r"let that sink in",
    r"the future looks", r"only time will tell", r"in conclusion",
    r"in summary\b", r"\bfirstly\b", r"\bsecondly\b", r"\bfurthermore\b",
    r"\bmoreover\b", r"full stop\.", r"buckle up", r"elephant in the room",
    r"double-edged sword", r"treasure trove", r"uncharted territor",
    r"low-hanging fruit", r"north star", r"flywheel",
]

# ------------------------------------------------------------------- regexes

RE_FENCE = re.compile(r"^\s*(```|~~~)")
RE_INLINE_CODE = re.compile(r"`[^`]*`")
RE_URL = re.compile(r"https?://\S+")
RE_LINK_TARGET = re.compile(r"\]\(([^)]+)\)")
RE_BLOCKQUOTE = re.compile(r"^\s*>")
RE_HEADING = re.compile(r"^\s{0,3}#{1,6}\s+(.*)")
RE_BULLET = re.compile(r"^\s*(?:[-*+]|\d+\.)\s+")
RE_EMOJI = re.compile(
    "[\U0001F000-\U0001FAFF☀-➿⬀-⯿️✅❌]"
)
RE_BOLD_LABEL = re.compile(r"^\s*(?:[-*+]\s+)?\*\*[^*\n]{1,60}:\*\*")
RE_HRULE = re.compile(r"^\s*(-{3,}|\*{3,}|_{3,})\s*$")
RE_YAML_KEY = re.compile(r"^[A-Za-z_][\w.-]*\s*:(\s|$)")
RE_YAML_LINE = re.compile(r"^(\s*#|\s+\S|\s*-\s|[A-Za-z_][\w.-]*\s*:(\s|$))")
RE_SPACED_DOUBLE_HYPHEN = re.compile(r"\s--\s")
RE_ATTACHED_DOUBLE_HYPHEN = re.compile(r"(?<=\w)--(?=\w)")
RE_SPACED_HYPHEN_DASH = re.compile(r"(?<=[a-zA-Z,\)]) - (?=[a-zA-Z\(])")

RE_CHATBOT = [re.compile(p, re.I) for p in CHATBOT_PHRASES]
RE_VENDOR = [re.compile(p, re.I) for p in VENDOR_DEBRIS]
RE_PLACEHOLDER = [re.compile(p, re.I) for p in PLACEHOLDERS]
RE_SOFT_WORDS = re.compile(
    r"\b(" + "|".join(re.escape(w) for w in SOFT_WORDS) + r")\b", re.I
)
RE_SOFT_PHRASES = [re.compile(p, re.I) for p in SOFT_PHRASES]


def mask(match_or_span, line):
    """Replace a span with spaces so line/column numbers stay stable."""
    s, e = match_or_span
    return line[:s] + " " * (e - s) + line[e:]


def mask_line(line):
    """Blank out inline code, URLs, and link targets in one line."""
    for rx in (RE_INLINE_CODE, RE_URL):
        for m in reversed(list(rx.finditer(line))):
            line = mask(m.span(), line)
    for m in reversed(list(RE_LINK_TARGET.finditer(line))):
        line = mask(m.span(1), line)
    return line


def mask_inline_code_only(line):
    """Blank out inline code but keep URLs (vendor debris hides in URLs)."""
    for m in reversed(list(RE_INLINE_CODE.finditer(line))):
        line = mask(m.span(), line)
    return line


def snippet(line, pos, width=40):
    start = max(0, pos - width // 2)
    return line[start:start + width].strip()


PARTICLES = {"of", "the", "a", "an", "and", "or", "in", "on", "to", "for",
             "with", "at", "by", "from", "vs", "via", "as", "is"}


def is_title_case_heading(text):
    words = re.findall(r"[A-Za-z][A-Za-z'-]*", text)
    if len(words) < 3:
        return False
    # a capitalized mid-heading particle (Of, The, And) is the giveaway
    if any(w[0].isupper() and w.lower() in PARTICLES for w in words[1:]):
        return True
    significant = [w for w in words[1:] if w.lower() not in PARTICLES]
    if len(significant) < 2:
        return False
    caps = sum(1 for w in significant if w[0].isupper())
    return caps / len(significant) >= 0.7


def frontmatter_end(lines):
    """Index of the line that closes a YAML frontmatter block opened on line 1, or None.

    A draft that opens with a `---` separator (a bug comment's section break) is not
    frontmatter: the block counts only when a closing line follows, its first line is a
    `key:` line, and every line in it reads as YAML (keys, list items, indented values,
    comments), so prose between two separators is still scanned.
    """
    if not lines or lines[0].strip() != "---":
        return None
    for j in range(1, len(lines)):
        if lines[j].strip() in ("---", "..."):
            body = [l for l in lines[1:j] if l.strip()]
            if body and RE_YAML_KEY.match(body[0]) and all(RE_YAML_LINE.match(l) for l in body):
                return j
            return None
    return None


def scan(name, raw):
    findings = []  # (line_no, tier, rule, snippet)
    seen = set()  # (line_no, rule) dedupe, one finding per rule per line

    def add(finding):
        line_no, tier, rule, snip = finding
        key = (line_no, rule)
        if key not in seen:
            seen.add(key)
            findings.append(finding)

    lines = raw.splitlines()

    in_fence = False
    fm_end = frontmatter_end(lines)
    exclamations = 0
    bold_label_streak = 0

    for i, rawline in enumerate(lines, 1):
        # frontmatter masking (only a YAML block opened on line 1)
        if fm_end is not None and i <= fm_end + 1:
            continue

        # fenced code masking
        if RE_FENCE.match(rawline):
            in_fence = not in_fence
            continue
        if in_fence:
            continue

        # vendor debris fires with URLs kept visible (debris hides in them),
        # but inline-code mentions stay exempt
        vline = mask_inline_code_only(rawline)
        for rx in RE_VENDOR:
            m = rx.search(vline)
            if m:
                add((i, "HARD", "vendor-debris", snippet(vline, m.start())))

        # blockquotes are someone else's words: skip everything else
        if RE_BLOCKQUOTE.match(rawline):
            continue

        line = mask_line(rawline)

        # --- HARD: dash characters
        for ch in BANNED_DASHES:
            pos = line.find(ch)
            if pos != -1:
                add((i, "HARD", "banned-dash U+%04X" % ord(ch), snippet(line, pos)))
        # --- HARD: curly quotes / ellipsis char
        for ch in CURLY:
            pos = line.find(ch)
            if pos != -1:
                add((i, "HARD", "curly-quote-or-ellipsis U+%04X" % ord(ch), snippet(line, pos)))
        # --- HARD: spaced double hyphen faking a dash
        m = RE_SPACED_DOUBLE_HYPHEN.search(line)
        if m and not RE_HRULE.match(line):
            add((i, "HARD", "double-hyphen-as-dash", snippet(line, m.start())))
        # --- HARD: chatbot phrases
        for rx in RE_CHATBOT:
            m = rx.search(line)
            if m:
                add((i, "HARD", "chatbot-phrase", snippet(line, m.start())))
        # --- HARD: placeholders
        for rx in RE_PLACEHOLDER:
            m = rx.search(line)
            if m:
                add((i, "HARD", "unfilled-placeholder", snippet(line, m.start())))

        # --- HARD: emoji in headings or leading a bullet
        h = RE_HEADING.match(line)
        if h and RE_EMOJI.search(h.group(1)):
            add((i, "HARD", "emoji-in-heading", h.group(1).strip()[:40]))
        else:
            b = RE_BULLET.match(line)
            if b and RE_EMOJI.match(line[b.end():b.end() + 2]):
                add((i, "HARD", "emoji-leading-bullet", snippet(line, b.end())))

        # --- SOFT: attached double hyphen (may be a CLI flag outside backticks)
        m = RE_ATTACHED_DOUBLE_HYPHEN.search(line)
        if m and not RE_HRULE.match(line):
            add((i, "SOFT", "attached-double-hyphen (dash or unquoted CLI flag?)", snippet(line, m.start())))
        # --- SOFT: spaced single hyphen used as a dash (a bullet marker never
        # matches: the pattern needs a letter, comma or parenthesis before it)
        m = RE_SPACED_HYPHEN_DASH.search(line)
        if m:
            add((i, "SOFT", "spaced-hyphen-as-dash", snippet(line, m.start())))
        # --- SOFT: vocabulary and phrases
        for m in RE_SOFT_WORDS.finditer(line):
            add((i, "SOFT", "ai-vocab '%s'" % m.group(1).lower(), snippet(line, m.start())))
        for rx in RE_SOFT_PHRASES:
            m = rx.search(line)
            if m:
                add((i, "SOFT", "ai-phrase '%s'" % m.group(0).lower(), snippet(line, m.start())))
        # --- SOFT: title case heading
        if h and is_title_case_heading(h.group(1)):
            add((i, "SOFT", "title-case-heading", h.group(1).strip()[:40]))
        # --- SOFT: bold-label-colon lines (stacks are the real tell)
        if RE_BOLD_LABEL.match(line):
            bold_label_streak += 1
            if bold_label_streak == 3:
                add((i, "SOFT", "bold-label-colon-stack (3+ in a row)", snippet(line, 0)))
        elif line.strip():
            bold_label_streak = 0
        # --- SOFT: thematic break
        if RE_HRULE.match(line) and line.strip():
            add((i, "SOFT", "horizontal-rule-break", line.strip()[:20]))

        exclamations += line.count("!")

    if exclamations > 1:
        add((len(lines), "SOFT", "exclamation-count", "%d exclamation marks in document" % exclamations))

    return findings


def rule_key(rule):
    return rule.split(" ", 1)[0].split("(", 1)[0]


def main(argv):
    args = argv[1:]
    allow = set()
    files = []
    i = 0
    while i < len(args):
        a = args[i]
        if a in ("-h", "--help"):
            print(__doc__)
            return 2
        if a == "--allow" or a.startswith("--allow="):
            if a == "--allow":
                i += 1
                if i >= len(args):
                    print("error: --allow needs a rule list", file=sys.stderr)
                    return 2
                val = args[i]
            else:
                val = a.split("=", 1)[1]
            allow.update(r.strip() for r in val.split(",") if r.strip())
        else:
            files.append(a)
        i += 1
    if not files:
        print(__doc__)
        return 2
    hard_total = 0
    for path in files:
        if path == "-":
            raw, name = sys.stdin.read(), "<stdin>"
        else:
            try:
                with open(path, encoding="utf-8") as f:
                    raw = f.read()
            except OSError as e:
                print("error: %s" % e, file=sys.stderr)
                return 2
            name = path
        findings = scan(name, raw)
        findings.sort(key=lambda x: (x[0], x[1] != "HARD"))
        hard = soft = allowed = 0
        for line_no, tier, rule, snip in findings:
            ok = rule_key(rule) in allow
            mark = " (allowed)" if ok else ""
            print("%s:%d: %s %s%s: %s" % (name, line_no, tier, rule, mark, snip))
            if ok:
                allowed += 1
            elif tier == "HARD":
                hard += 1
            else:
                soft += 1
        hard_total += hard
        print("%s: %d HARD, %d SOFT, %d allowed" % (name, hard, soft, allowed))
    return 1 if hard_total else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
