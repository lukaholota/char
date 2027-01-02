#!/usr/bin/env python3
"""source.py candidates <cache> [component ...]  |  source.py lock <cache>  |  source.py restore <cache>"""
import hashlib
import html
import json
import re
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
COMPONENTS = HERE / "components.json"
SOURCES = HERE / "sources.json"
SITE = "https://freesound.org"
CC0 = "creativecommons.org/publicdomain/zero/1.0"
PER_COMPONENT = 8
PAUSE_SECONDS = 0.6


def fetch_bytes(url):
    time.sleep(PAUSE_SECONDS)
    request = urllib.request.Request(url, headers={"User-Agent": "audio-research-client"})
    with urllib.request.urlopen(request, timeout=60) as response:
        return response.read()


def search_sounds(query, shortest, longest):
    filters = f'license:"Creative Commons 0" duration:[{shortest} TO {longest}]'
    page = fetch_bytes(f"{SITE}/search/?" + urllib.parse.urlencode({"q": query, "f": filters})).decode()
    return [read_result(block) for block in page.split('class="bw-player"\n')[1:]]


def read_result(block):
    def read(name):
        return html.unescape(re.search(rf'data-{name}="([^"]*)"', block).group(1))

    return {
        "id": int(read("sound-id")), "user": read("username"), "title": read("title"),
        "seconds": round(float(read("duration")), 2), "rate": int(float(read("samplerate"))),
        "downloads": int(read("num-downloads")), "preview": read("mp3").replace("-lq.mp3", "-hq.ogg"),
    }


def pick_candidates(results):
    clean = [result for result in results if result["rate"] >= 44100]
    return sorted(clean[:16], key=lambda result: -result["downloads"])[:PER_COMPONENT]


def save_candidates(cache, names):
    components = json.loads(COMPONENTS.read_text())
    for name in names or components:
        component = components[name]
        found = pick_candidates(search_sounds(component["query"], *component["seconds"]))
        folder = cache / name
        folder.mkdir(parents=True, exist_ok=True)
        for sound in found:
            target = folder / f"{sound['id']}.ogg"
            if not target.exists():
                target.write_bytes(fetch_bytes(sound["preview"]))
        (cache / f"{name}.json").write_text(json.dumps(found, indent=2))
        print(f"{name}: {len(found)}")


def find_candidate(cache, component, sound_id):
    found = json.loads((cache / f"{component}.json").read_text())
    return next(sound for sound in found if sound["id"] == sound_id)


def is_public_domain(page):
    licence = re.search(r'title="Go to the full license text" href="([^"]+)"', page)
    return bool(licence) and CC0 in licence.group(1)


def lock_source(cache, component, sound_id):
    sound = find_candidate(cache, component, sound_id)
    page_url = f"{SITE}/people/{urllib.parse.quote(sound['user'])}/sounds/{sound_id}/"
    if not is_public_domain(fetch_bytes(page_url).decode()):
        sys.exit(f"{page_url}: the page does not say CC0")
    return {
        "component": component, "title": sound["title"], "author": sound["user"], "licence": "CC0-1.0",
        "page": page_url, "preview": sound["preview"], "checked": time.strftime("%Y-%m-%d"),
        "sha256": hashlib.sha256((cache / component / f"{sound_id}.ogg").read_bytes()).hexdigest(),
    }


def collect_sources(node):
    if isinstance(node, str) and re.fullmatch(r"[a-z-]+/\d+", node):
        yield node
    for child in node.values() if isinstance(node, dict) else node if isinstance(node, list) else ():
        yield from collect_sources(child)


def lock_recipe_sources(cache):
    recipes = (HERE / "recipes.json", HERE / "families.json", HERE.parent / "studio/catalog.json")
    used = sorted({source for path in recipes for source in collect_sources(json.loads(path.read_text()))})
    known = json.loads(SOURCES.read_text()) if SOURCES.exists() else {}
    for key in used:
        if key not in known:
            component, sound_id = key.split("/")
            known[key] = lock_source(cache, component, int(sound_id))
    SOURCES.write_text(json.dumps({key: known[key] for key in used}, indent=2, ensure_ascii=False) + "\n")
    print(f"{len(used)} sources, all CC0")


def restore_sources(cache):
    for key, source in json.loads(SOURCES.read_text()).items():
        target = cache / f"{key}.ogg"
        if not target.exists():
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(fetch_bytes(source["preview"]))
        if hashlib.sha256(target.read_bytes()).hexdigest() != source["sha256"]:
            sys.exit(f"{key}: the file differs from the recorded one")
    print("sources restored")


if __name__ == "__main__":
    command, cache, *names = sys.argv[1:]
    {"candidates": lambda: save_candidates(Path(cache), names), "lock": lambda: lock_recipe_sources(Path(cache)),
     "restore": lambda: restore_sources(Path(cache))}[command]()
