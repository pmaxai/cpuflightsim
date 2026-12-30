#!/bin/sh
# Puts the built map (data/austria, from npm run bake) on the branch "map" as its only commit, so
# that the repository does not grow with every rebuild. The publishing job takes it from there.
#   tools/push_map.sh [area.raw]    the raw grid of make_terrain.py, if given, is kept beside it
set -e
tmp=$(mktemp -d)
cp -r data/austria "$tmp/austria"
# in pieces: GitHub takes no file over 100 MB (join them with cat)
[ -n "$1" ] && gzip -c "$1" | split -b 90m - "$tmp/area.raw.gz."
printf 'The built map of the flight sim (made by tools/bake.ts), licences as in README.md of the branch main.\narea.raw.gz.*: (joined) the grid of tools/make_terrain.py it was made from (terrain: sonny.4lima.de, CC BY 4.0, and Copernicus DEM).\n' > "$tmp/README.md"
export GIT_INDEX_FILE="$tmp.index"
git --work-tree="$tmp" add -A -f
commit=$(git commit-tree "$(git write-tree)" -m "Built map")
git push -f origin "$commit:refs/heads/map"
rm -rf "$tmp" "$tmp.index"
