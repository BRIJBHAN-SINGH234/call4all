"""Check the mobile guide, search and rental results without external requests."""
import re
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def check(source, script, query=''):
    with tempfile.TemporaryDirectory() as directory:
        page = Path(directory) / 'test.html'
        page.write_text(source.replace('</body>', '''<script>
window.addEventListener('load', () => {
  function verify(value) {if (!value) throw Error('Failed assertion')}
  ''' + script + '''
  document.body.dataset.result='passed';
});
</script></body>'''))
        result = subprocess.check_output([
            'google-chrome', '--headless', '--disable-gpu', '--dump-dom',
            '--user-data-dir=' + directory + '/profile', page.as_uri() + query
        ], text=True)
        assert 'data-result="passed"' in result, 'Failed browser check ' + query


hub = (ROOT / 'rooms-flats-mansarovar-jaipur.html').read_text()
hub = hub.replace('href="assets/', f'href="{ROOT.as_uri()}/assets/').replace('src="assets/', f'src="{ROOT.as_uri()}/assets/')
check(hub, '''
  verify(document.querySelectorAll('header.site-header').length===1);
  verify(document.querySelectorAll('footer.site-footer').length===1);
  verify(document.querySelector('.site-nav a').getAttribute('href')==='index.html');
  document.body.style.width='360px';
  verify(document.querySelector('main').scrollWidth<=360);
  verify(document.querySelector('.button').getAttribute('href')==='properties.html');
  verify(document.querySelector('figure img').naturalWidth===1200);
  const field=document.querySelector('#find');
  field.value='Shipra Path';
  field.dispatchEvent(new Event('input'));
  verify(document.querySelectorAll('#areas li:not([hidden])').length===1);
  verify(document.querySelector('#areas li:not([hidden]) a').href.endsWith('shipra-path-jaipur.html'));
''')
source = (ROOT / 'properties.html').read_text()
source = re.sub(r'<script\b.*?</script>|<link[^>]*>', '', source, flags=re.S)
source = source.replace('</body>', '''<script>
const base={status:'Active',approval_status:'Approved',price:'11000',property_type:'Lease/Rent',location:'Kshipra Path'};
window.CsvAPI={loadAllPublic:async()=>({items:[base,{...base,price:'3500000',property_type:'Sale'},
  {...base,status:'Inactive'},{...base,location:'Kukas'}]})};
''' + (ROOT / 'assets/js/properties.js').read_text() + '</script></body>')
for url in ('', '?type=rent&q=Shipra%20Path'):
    check(source, '''
      const search=document.querySelector('#propertySearch');
      const filter=document.querySelector('#propertyTypeFilter');
      const count=()=>document.querySelectorAll('.property-list-card').length;
      verify(count()===3 && !filter.value && !search.value);
      filter.value='Lease/Rent';
      filter.dispatchEvent(new Event('change'));
      verify(count()===2);
      search.value='Shipra Path';
      search.dispatchEvent(new Event('input'));
      verify(count()===1);
      document.querySelector('#propertyResetFilters').click();
      verify(count()===3);
    ''', url)
print('Shared property listing and manual filters passed')
