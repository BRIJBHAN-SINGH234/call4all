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
  document.body.style.width='360px';
  verify(document.querySelector('main').scrollWidth<=360);
  verify(document.querySelector('figure img').naturalWidth===1200);
  const field=document.querySelector('#find');
  field.value='Shipra Path';
  field.dispatchEvent(new Event('input'));
  verify(document.querySelectorAll('li:not([hidden])').length===1);
  verify(document.querySelector('li:not([hidden]) a').href.endsWith('shipra-path-jaipur.html'));
''')
source = (ROOT / 'properties.html').read_text()
source = re.sub(r'<script\b.*?</script>|<link[^>]*>', '', source, flags=re.S)
source = source.replace('</body>', '''<script>
const base={status:'Active',approval_status:'Approved',price:'11000',property_type:'Lease/Rent',location:'Kshipra Path'};
window.CsvAPI={loadAllPublic:async()=>({items:[base,{...base,property_type:'Sale'},
  {...base,status:'Inactive'},{...base,location:'Kukas'}]})};
''' + (ROOT / 'assets/js/properties.js').read_text() + '</script></body>')
check(source, '''
  verify(document.querySelectorAll('.property-list-card').length===1);
  verify(document.querySelector('#propertySearch').value==='Shipra Path');
  document.querySelector('#propertyResetFilters').click();
  verify(document.querySelectorAll('.property-list-card').length===2);
''', '?type=rent&q=Shipra%20Path')
check(source, '''
  verify(document.querySelector('#propertyListGrid .empty-map a').search==='?type=rent');
''', '?type=rent&q=NoMatch')
print('Rental guide and property filters passed')
