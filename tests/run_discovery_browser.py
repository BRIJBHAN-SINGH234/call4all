"""Exercise the public directory and catalogue fallback without remote services."""
import json
import re
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def check(page, assertions, csv=None, width=375):
    source = (ROOT / page).read_text()
    source = re.sub(r'<script src="https://[^"]+"></script>', '', source)
    source = source.replace('="assets/', '="' + ROOT.as_uri() + '/assets/')
    fixture = {csv: (ROOT / csv).read_text()} if csv else {}
    mock = """<script>
    const fixtures = %s;
    window.fetch = async url => new Response(fixtures[url] || '', {status: fixtures[url] ? 200 : 503});
    </script>""" % json.dumps(fixture).replace('<', r'\u003c')
    source = source.replace('<head>', '<head>' + mock)
    source = source.replace('</body>', '''<script>
    window.addEventListener('load', () => setTimeout(() => {
      function verify(ok, label) { if (!ok) throw Error(label); }
      try {
    ''' + assertions + '''
        document.body.dataset.result = 'pass';
      } catch (e) {document.body.dataset.result = e.message;}
      parent.postMessage(document.body.dataset.result, '*');
    }, 200));
    </script></body>''')
    with tempfile.TemporaryDirectory() as tmp:
        (Path(tmp) / page).write_text(source)
        path = Path(tmp) / "viewport.html"
        # Headless Chrome can impose a minimum outer window width.
        path.write_text(f'<iframe width="{width}" height="900" src="{page}"'
                        '></iframe>'
                        '<script>onmessage=e=>document.body.dataset.result=e.data</script>')
        dom = subprocess.check_output([
            'google-chrome', '--headless', '--disable-gpu', '--dump-dom',
            '--host-resolver-rules=MAP * ~NOTFOUND', '--virtual-time-budget=2500',
            '--window-size='+str(width)+',900', '--user-data-dir='+tmp+'/profile',
            path.as_uri()
        ], text=True, timeout=25)
        result = re.search('data-result="([^"]*)"', dom)
        assert result and result[1] == 'pass', (page, result and result[1])
        print('PASS', page, width, csv or '')


for width in (375, 1280):
    check('index.html', '''
      const form = document.getElementById('directorySearch');
      verify(form.getBoundingClientRect().right <= innerWidth && !form.hidden && form.offsetWidth <= innerWidth, 'search layout');
      verify(document.querySelectorAll('h1').length === 1, 'single heading');
      const input = form.querySelector('input');
      const visible = () => [...document.querySelectorAll('.category-links a')].filter(a => a.offsetWidth);
      const total = visible().length;
      for (const [query, slug] of [['taxi in kukas','car-rental'],['खाना','tiffin'],['1bhk','rooms-flats']]) {
        input.value = query;
        form.requestSubmit();
        verify(visible().length === 1 && visible()[0].href.includes(slug), query);
      }
      input.value = 'no-such-category';
      form.requestSubmit();
      verify(!visible().length && !document.getElementById('searchHelp').hidden, 'empty');
      document.querySelector('#searchHelp button').click();
      verify(total > 10 && visible().length === total, 'reset');
      verify(document.querySelectorAll('#book').length === 1, 'unique booking anchor');
      verify(document.querySelector('#book form'), 'booking form');
    ''', width=width)

check('car-rental-kukas.html', '''
    verify(document.querySelector('.public-car-card'), 'car missing');
    carPublicSearch.value = 'no-such-car';
    carPublicSearch.dispatchEvent(new Event('input'));
    verify(!document.querySelector('.public-car-card'), 'filter');
    carFilterReset.click();
    verify(document.querySelector('.public-car-card'), 'reset');
''', 'data/rental-cars.csv')
check('properties.html', "verify(document.querySelector('.property-list-card'), 'property missing')", 'data/properties.csv')
for page, selector in [('properties.html', '#propertyListGrid'), ('car-rental-kukas.html', '#publicCarGrid')]:
    check(page, f"verify(document.querySelector('{selector} a[href^=tel]'), 'missing fallback')")
