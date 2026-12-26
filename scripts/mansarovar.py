"""Build static Mansarovar rental guides from the reviewed locality directory."""
from html import escape
from pathlib import Path
from urllib.parse import quote
import json
import re

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://call4all.co.in/'
HUB = 'rooms-flats-mansarovar-jaipur.html'
PHOTO = 'assets/mansarovar-plan.webp'
ALT = 'Sample 1 BHK plan with a balcony off the bedroom, separate kitchen and living room'
LISTINGS = 'properties.html'
GROUPS = {}
GUIDES = {}
for line in (ROOT / 'data/mansarovar-guides.txt').read_text().splitlines():
    if not line or line.startswith('#'):
        continue
    if line.startswith('['):
        group = line.strip('[]')
        GROUPS[group] = []
        continue
    name, reference, advice = line.split('|')
    slug = re.sub('[^a-z0-9]+', '-', name.lower()).strip('-').removeprefix('mansarovar-')
    filename = f'rooms-flats-mansarovar-{slug}-jaipur.html'
    if name in GUIDES or filename in {g[0] for g in GUIDES.values()}:
        raise ValueError(name)
    GROUPS[group].append(name)
    GUIDES[name] = filename, group, reference, advice


def links(names):
    return '<ul>' + ''.join(f'<li><a href="{GUIDES[n][0]}">{escape(n)}<span>{escape(GUIDES[n][2])}</span></a></li>' for n in names) + '</ul>'


def directory():
    return '''<section id="areas"><h2>Find a colony, sector or landmark</h2>
<label for="find">Search the guide</label><br><input id="find" type="search" placeholder="Try Shipra Path or Sector 7">
<p id="empty" hidden>No guide matches. Try a road or sector number.</p>''' + ''.join(
        f'<div><h3>{group}</h3>{links(names)}</div>' for group, names in GROUPS.items()) + '''
<script>
document.getElementById('find').addEventListener('input', event => {
  const query = event.target.value.trim().toLowerCase();
  for (const group of document.querySelectorAll('#areas > div')) {
    for (const row of group.querySelectorAll('li')) row.hidden = !row.querySelector("a").firstChild.textContent.toLowerCase().includes(query);
    group.hidden = !group.querySelector('li:not([hidden])');
  }
  document.getElementById('empty').hidden = !!document.querySelector('#areas li:not([hidden])');
});
</script></section>'''


def build(name=None):
    if name:
        filename, group, ref, tip = GUIDES[name]
        area = name if 'Mansarovar' in name else f'{name}, Mansarovar'
        title = f'Rooms & Flats for Rent near {area}, Jaipur'
        if len(title) > 65:
            title = f'Room & Flat Rent near {name}, Jaipur'
        heading = f'Rooms and flats for rent near {area}, Jaipur'
        description = f'Looking for a room or flat near {name}, Jaipur? Use {ref} as a reference. Check rental listings and plan a visit.'
        target = quote(f'{area}, Jaipur, Rajasthan')
        intro = f'Address reference · {escape(ref)}'
        details = f'''<section><h2>Planning a visit near {escape(name)}</h2>
<p>{escape(tip)}</p>
<a href="https://www.google.com/maps/search/?api=1&amp;query={target}">Find {escape(name)} on the map</a> ·
<a href="https://www.google.com/maps/dir/?api=1&amp;destination={target}&amp;travelmode=walking">Check the walk from a rental address</a></section>'''
        related = [n for n in GUIDES if n != name and (n in ref or name in GUIDES[n][2])]
        peers = GROUPS[group]
        i = peers.index(name)
        others = list(dict.fromkeys(related + peers[i+1:] + peers[:i]))[:6]
        bottom = f'<section><h2>Compare more areas</h2>{links(others)}<a href="{HUB}#areas">All Mansarovar guides</a></section>'
    else:
        filename, area = HUB, 'Mansarovar'
        title = 'Rooms & Flats for Rent in Mansarovar Jaipur | Call4All'
        heading = 'Rooms and flats for rent in Mansarovar, Jaipur'
        description = 'Search Mansarovar, Jaipur by colony, road, sector or landmark. Compare rooms, PGs, 1 RK and BHK flats and check rental listings before a visit.'
        intro = 'Start with your daily destination. Explore Mansarovar by road, sector or landmark.'
        details, bottom = directory(), ''
    query = name or area
    url = BASE + filename
    crumbs = [('Home', BASE), ('Mansarovar', BASE + HUB)]
    if name:
        crumbs.append((name, url))
    page = {'@type':'WebPage' if name else 'CollectionPage', 'name':heading, 'url':url,
            'description':description, 'image':BASE + PHOTO, 'inLanguage':'en-IN',
            'about':{'@type':'Place','name':area + ', Jaipur, Rajasthan, India'},
            'breadcrumb':{'@id':url+'#breadcrumbs'}}
    if not name:
        page['mainEntity'] = {'@type':'ItemList','itemListElement':[
            {'@type':'ListItem','position':i,'name':n,'url':BASE + g[0]}
            for i,(n,g) in enumerate(GUIDES.items(),1)]}
    schema = {'@context':'https://schema.org','@graph':[page,
              {'@type':'BreadcrumbList','@id':url+'#breadcrumbs','itemListElement':[
                  {'@type':'ListItem','name':label,'item':link,'position':i}
                  for i,(label,link) in enumerate(crumbs,1)]}]}
    meta = {'description':description, 'author':'Call4All',
            'keywords':f'room rent {area} Jaipur, PG near {query}, 1 RK, 1 BHK and 2 BHK flats for rent {area}, Mansrover Jaipur',
            'og:locale':'en_IN','og:type':'website','og:site_name':'Call4All','og:url':url,
            'og:image:secure_url':BASE + PHOTO,'og:image:width':'1200','og:image:height':'760',
            'twitter:card':'summary_large_image'}
    for bot in ('robots','googlebot','bingbot'):
        meta[bot] = 'index,follow,max-image-preview:large,max-snippet:-1'
    for prefix in ('og:', 'twitter:'):
        meta.update({prefix+'title':title,prefix+'description':description,
                     prefix+'image':BASE + PHOTO,prefix+'image:alt':ALT})
    tags = '\n'.join(f'<meta {"property" if k.startswith("og:") else "name"}="{k}" content="{escape(v)}">' for k,v in meta.items())
    text = f'''<!doctype html>
<html lang="en-IN"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{escape(title)}</title>
{tags}
<link rel="canonical" href="{url}">
<link rel="icon" href="assets/icons/favicon-32.png">
<link rel="stylesheet" href="assets/css/style.css">
<link rel="stylesheet" href="assets/css/mansarovar.css">
<script type="application/ld+json">{json.dumps(schema,ensure_ascii=False)}</script>
</head><body data-page="properties" data-shell-only>
<div id="site-header"></div>
<main class="rental-guide">
<a href="{HUB}#areas">Mansarovar area guide</a>
<div class="guide-hero"><div><small>JAIPUR / RENTAL GUIDE</small>
<h1>{escape(heading)}</h1><p>{intro}</p>
<div class="actions"><a class="button" href="{LISTINGS}">Show all properties →</a></div>
<p lang="hi">इलाके के नाम से लिस्टिंग खोजें। घर खाली है या नहीं और किराया कितना है, जाने से पहले पूछ लें।</p></div>
<figure><img src="{PHOTO}" width="1200" height="760" alt="{ALT}" decoding="async">
<figcaption>Example 1 BHK layout · For comparison only</figcaption></figure></div>
<aside style="padding:18px;background:#113f37;color:white;border-radius:12px">
<strong>Free weekend trip</strong> with a confirmed 1BHK or 2BHK flat booking through Call4All.
<a style="color:#d6f16c" href="weekend-treks-jaipur-rajasthan.html#trip-offer">View offer →</a>
</aside>
{details}
<section><h2>What does the rent cover?</h2><div class="grid">
<div><h3>Single room or PG</h3><p>Ask if the price is per bed or per room. Check how many people share the bathroom and whether meals and electricity are included.</p></div>
<div><h3>1 RK or 1 BHK</h3><p>In a 1 RK the main room doubles as a sleeping space. For a 1 BHK, check that the hall and bedroom have separate doors and ask about kitchen ventilation.</p></div>
<div><h3>2 or 3 BHK flat</h3><p>Add maintenance, parking and travel to the monthly rent before splitting it. Confirm the refundable deposit and any brokerage separately.</p></div>
</div></section>
{bottom}
</main><div id="site-footer"></div>
<script src="assets/js/icons.js"></script>
<script src="assets/js/site.js"></script>
</body></html>
'''
    path = ROOT / filename
    if not path.exists() or path.read_text() != text:
        path.write_text(text)


if __name__ == '__main__':
    build()
    for location in GUIDES:
        build(location)
    print(f'Built Mansarovar directory and {len(GUIDES)} guides.')
