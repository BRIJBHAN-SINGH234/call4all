#!/usr/bin/env python3
"""Audit every root HTML page and fail on actionable technical SEO issues."""
from pathlib import Path
from html import unescape
import re
import json
import csv
import xml.etree.ElementTree as ET

ROOT = Path(__file__).resolve().parent.parent
SITEMAP = (ROOT / "sitemap.xml").read_text()
INDEXABLE_DYNAMIC_TEMPLATES = {
    "property.html", "second-hand-item.html", "menu-item.html"
}
files = []
for match in re.finditer(r'<loc>https://call4all\.co\.in/(?:([^?<]+\.html))?(?:\?[^<]*)?</loc>', SITEMAP):
    filename = match.group(1) or "index.html"
    if filename not in files and filename not in {"property.html", "second-hand-item.html"}:
        files.append(filename)
required = [
    "description", "robots", "googlebot", "bingbot", "author", "og:type", "og:site_name",
    "og:locale", "og:title", "og:description", "og:url", "og:image", "og:image:secure_url",
    "og:image:alt", "twitter:card", "twitter:title", "twitter:description", "twitter:image",
    "twitter:image:alt",
]
errors = []
locations = {loc.text for loc in ET.fromstring(SITEMAP).findall("{*}url/{*}loc")}
for guide in ("llms.txt", "llms-full.txt"):
    for url in re.findall(r"https://call4all\.co\.in/[^\s)]*", (ROOT / guide).read_text()):
        if url.endswith(".html") and url not in locations:
            errors.append(f"{guide}: page absent from sitemap {url}")
if "https://call4all.co.in/" not in locations or "https://call4all.co.in/index.html" in locations:
    errors.append("Sitemap must use only the root URL for the homepage")
titles = {}
descriptions = {}
canonicals = {}
for filename in files:
    source = (ROOT / filename).read_text()
    for block in re.findall(r'<script[^>]*type="application/ld\+json"[^>]*>(.*?)</script>', source, re.S | re.I):
        try:
            json.loads(block)
        except json.JSONDecodeError as exc:
            errors.append(f"{filename}: invalid structured data {exc}")
    for image in re.findall(r'<img\b[^>]*>', source, re.I):
        if not re.search(r'\balt\s*=', image, re.I):
            errors.append(f"{filename}: missing image alt attribute")
        src = re.search(r'src="(assets/[^"?#]+)', image)
        if src and not (ROOT / src[1]).is_file():
            errors.append(f"{filename}: missing image {src[1]}")
    if filename.startswith("rooms-flats-mansarovar-"):
        for token in ('name="keywords"', 'type="application/ld+json"', 'class="button" href="properties.html"', 'width="1200" height="760" alt="'):
            if token not in source:
                errors.append(f"{filename}: missing {token}")
    if not re.search(r'<html\s+lang="en-IN"', source, re.I):
        errors.append(f"{filename}: missing lang=en-IN")
    if not re.search(r'<link\s+[^>]*rel="canonical"', source, re.I):
        errors.append(f"{filename}: missing canonical")
    for key in required:
        if not re.search(rf'<meta\s+[^>]*(?:name|property)="{re.escape(key)}"[^>]*content="[^"]+"', source, re.I):
            errors.append(f"{filename}: missing {key}")
    title_match = re.search(r"<title[^>]*>(.*?)</title>", source, re.I | re.S)
    title = unescape(re.sub(r"\s+", " ", title_match.group(1)).strip()) if title_match else ""
    description_match = re.search(r'<meta\s+[^>]*name="description"[^>]*content="([^"]+)"', source, re.I)
    description = unescape(description_match.group(1)).strip() if description_match else ""
    canonical_match = re.search(r'<link\s+[^>]*rel="canonical"[^>]*href="([^"]+)"', source, re.I)
    canonical = canonical_match.group(1) if canonical_match else ""
    if not 20 <= len(title) <= 65:
        errors.append(f"{filename}: title length {len(title)} (expected 20-65)")
    if not 70 <= len(description) <= 165:
        errors.append(f"{filename}: description length {len(description)} (expected 70-165)")
    if description in descriptions:
        errors.append(f"{filename}: duplicate description also used by {descriptions[description]}")
    descriptions[description] = filename
    if filename not in INDEXABLE_DYNAMIC_TEMPLATES and canonical not in locations:
        errors.append(f"{filename}: canonical missing from sitemap {canonical}")
    if title in titles:
        errors.append(f"{filename}: duplicate title also used by {titles[title]}")
    titles[title] = filename
    if canonical in canonicals:
        errors.append(f"{filename}: duplicate canonical also used by {canonicals[canonical]}")
    canonicals[canonical] = filename
    if len(re.findall(r"<h1\b", source, re.I)) != 1:
        errors.append(f"{filename}: expected exactly one static h1")

with (ROOT / 'data/properties.csv').open() as inventory:
    for item in csv.DictReader(inventory):
        filename = f"property-{item['id']}.html"
        if filename in files and (item['status'].lower() != 'active' or item['approval_status'].lower() != 'approved'):
            errors.append(f"{filename}: inactive or unapproved listing in sitemap")

# Operational and legacy pages must never become indexable accidentally.
for filename in INDEXABLE_DYNAMIC_TEMPLATES:
    source = (ROOT / filename).read_text()
    if re.search(r'<meta\s+[^>]*(?:name="robots"|name="googlebot"|name="bingbot")[^>]*content="[^"]*noindex', source, re.I):
        errors.append(f"{filename}: valid dynamic product template must not ship with noindex")

for path in ROOT.glob("*.html"):
    if path.name in files or path.name in INDEXABLE_DYNAMIC_TEMPLATES or path.name == "googleb71665e6b1f52ee2.html":
        continue
    source = path.read_text()
    if not re.search(r'<meta\s+[^>]*name="robots"[^>]*content="[^"]*noindex', source, re.I):
        errors.append(f"{path.name}: non-canonical page must be noindex")

# Catch broken relative links across all frontend HTML.
for path in ROOT.glob("*.html"):
    source = path.read_text()
    if re.search(r'href=["\'][^"\']*properties\.html[?#]', source, re.I):
        errors.append(f"{path.name}: use the shared properties.html URL without filters")
    for href in re.findall(r'href=["\']([^"\']+)', source, re.I):
        target = href.split("#", 1)[0].split("?", 1)[0]
        if target and not re.match(r"^(?:https?:|mailto:|tel:|javascript:|/)", target) and not (ROOT / target).exists():
            errors.append(f"{path.name}: broken relative link {href}")
if errors:
    raise SystemExit("\n".join(errors))
print(f"SEO audit passed for {len(files)} canonical public pages.")
