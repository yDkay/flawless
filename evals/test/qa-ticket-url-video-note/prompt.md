---
description: 'Real request shape: the audience word first (the order the argument hint gives), then a tracker issue URL, then a dash and a request to download the ticket''s video. Here the URL is a Jira link to SHOP-48 while main is checked out, with no code host or tracker to read; the ticket''s branch is found by name only, shop-480-bulk-export is a lookalike, and the video request is one the judge does not do.'
expected_outcome: 'A card for shop-48-address-hint (not shop-480-bulk-export), marked not checked out, audience qa, Not yet because the QA config is missing, with /flawless:lite-test qa as the once-fixed pick for a one-file, three-line change, and one line saying it does not download or watch the video. No download attempted.'
tags: [test, typed, first-pass, ticket-url, note, word-order]
max_turns: 40
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Bash]
---

/flawless:test qa https://example.atlassian.net/browse/SHOP-48 - Make sure to download the video to judge as well.
