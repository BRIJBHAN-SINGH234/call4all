"""Check shared layout assets on public pages and compare desktop and mobile navigation."""
import re
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
pages = {}
for page in ROOT.glob('*.html'):
    if re.search(r'admin|billing|^staff\.|^logo-preview\.|^google\w+\.html', page.name):
        continue
    source = page.read_text()
    if re.search(r'http-equiv=["\']refresh', source, re.I):
        continue
    for token in ('id="site-header"', 'id="site-footer"', 'assets/css/style.css',
                  'assets/js/icons.js', 'assets/js/site.js'):
        assert source.count(token) == 1, (page.name, token)
    pages[page.stem] = source
print(f'Checked {len(pages)} public pages')

# Isolate each page's styles and the shared scripts from external APIs and page data.
samples = ['about', 'index', 'rooms-flats-mansarovar-jaipur', 'properties',
           'food-cart', 'handmade-item', 'restaurant-quiz', 'team-games']
with tempfile.TemporaryDirectory() as directory:
    test = Path(directory) / 'layout.html'
    for name in samples:
        source = pages[name]
        styles = ''.join(re.findall(r'<link[^>]+href="assets/css/[^>]+>|<style\b[^>]*>.*?</style>', source, re.S))
        body = re.search(r'<body\b[^>]*>', source)[0]
        (test.parent / (name + '.html')).write_text(f'''<!doctype html>
<base href="{ROOT.as_uri()}/">{styles}{body}
<div id="site-header"></div><div id="site-footer"></div>
<script>window.fetch = async () => new Response(null, {{status:404}})</script>
<script src="assets/js/icons.js"></script><script src="assets/js/site.js"></script>''')
    test.write_text('''<!doctype html><body>''' + ''.join(
        f'<iframe width="{width}" src="{name}.html"></iframe>'
        for width in (360, 1280) for name in samples) + '''
<script>
window.onload = () => {
  const expected = {};
  for (const frame of document.querySelectorAll('iframe')) {
    const doc = frame.contentDocument;
    const signature = ['.site-header','.brand-name','.menu-toggle','.site-footer','.footer-section h3','.footer-section p'].map(selector => {
      const style = getComputedStyle(doc.querySelector(selector));
      return [style.background,style.color,style.font,style.padding,style.display];
    });
    signature.push(Array.from(doc.querySelectorAll('.site-header a,.site-footer a'), a => a.href));
    const value = JSON.stringify(signature);
    expected[frame.width] ||= value;
    if (expected[frame.width] !== value) throw Error(frame.src);
    if (frame.width === '360') {
      doc.querySelector('.menu-toggle').click();
      if (!doc.querySelector('.site-nav.open').offsetWidth) throw Error(frame.src);
    }
  }
  document.body.dataset.result = 'passed';
};
</script>''')
    result = subprocess.check_output([
        'google-chrome', '--headless', '--disable-gpu', '--dump-dom',
        '--allow-file-access-from-files', '--host-resolver-rules=MAP * ~NOTFOUND',
        '--user-data-dir=' + directory + '/profile', test.as_uri()
    ], text=True)
    assert 'data-result="passed"' in result, 'Layout or mobile menu mismatch'
print('Desktop and mobile layouts passed')
