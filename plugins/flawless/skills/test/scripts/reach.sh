#!/usr/bin/env bash
# reach.sh: how many other source files use a name, at one commit.
#
#   reach.sh [--list] <head-ref> <defining-file> <name> [<name> ...]
#   e.g. reach.sh HEAD src/cart/total.ts cartTotal formatPrice
#
# For each name, counts the code and template files at <head-ref> that
# contain it as a whole word (`git grep -l -w -F`), leaving out the defining
# file itself, tests, fixtures and mocks, stories, docs, examples, and build
# output. Data and schema files (json, yaml, graphql, sql) are not counted:
# a name there is not a use of the code. Prints "<count>  <name>" per name;
# with --list, the files under each.
#
# A name too generic to count this way (get, format, data) gives a count
# that means nothing: count the imports of its module instead.
#
# Run it from the repo root. Reads only. Works with the bash and git of
# macOS and Linux.
set -euo pipefail

list=0
if [ "${1:-}" = "--list" ]; then list=1; shift; fi
head=${1:-}
file=${2:-}
[ -n "$head" ] && [ -n "$file" ] && [ "$#" -ge 3 ] || { sed -n '4,5p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2; }
shift 2
git rev-parse --verify -q "$head^{commit}" >/dev/null || { echo "reach.sh: unknown ref $head" >&2; exit 2; }

# print paths as they are, not quoted and escaped (git 2.31 or newer)
if [ -z "${GIT_CONFIG_COUNT:-}" ]; then
  export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.quotePath GIT_CONFIG_VALUE_0=false
fi

includes=()
for ext in js jsx ts tsx mjs cjs mts cts vue svelte astro \
           py rb go java kt kts scala groovy cs fs php rs swift m mm \
           c cc cpp cxx h hh hpp ex exs erl clj cljs dart lua pl pm r jl \
           html htm erb haml slim hbs handlebars ejs njk jinja j2 twig cshtml razor liquid; do
  includes+=(":(glob)**/*.$ext")
done

excludes=(
  ":(exclude,literal)$file"
  ':(exclude,glob)**/*.test.*' ':(exclude,glob)**/*.spec.*' ':(exclude,glob)**/*_test.*' ':(exclude,glob)**/test_*'
  ':(exclude,glob)**/__tests__/**' ':(exclude,glob)**/test/**' ':(exclude,glob)**/tests/**' ':(exclude,glob)**/spec/**'
  ':(exclude,glob)**/e2e/**' ':(exclude,glob)**/__mocks__/**' ':(exclude,glob)**/fixtures/**' ':(exclude,glob)**/*.stories.*'
  ':(exclude,glob)**/docs/**' ':(exclude,glob)**/examples/**'
  ':(exclude,glob)**/dist/**' ':(exclude,glob)**/build/**' ':(exclude,glob)**/generated/**' ':(exclude,glob)**/__generated__/**'
  ':(exclude,glob)**/*.min.*' ':(exclude,glob)**/*.map'
)

for name in "$@"; do
  found=$( (git grep -l -w -F -e "$name" "$head" -- "${includes[@]}" "${excludes[@]}" 2>/dev/null || true) | sed "s|^$head:||")
  n=$(printf '%s\n' "$found" | grep -c . || true)
  printf '%5d  %s\n' "$n" "$name"
  if [ "$list" -eq 1 ] && [ -n "$found" ]; then printf '%s\n' "$found" | sed 's/^/         /'; fi
done
