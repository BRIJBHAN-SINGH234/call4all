(function(){
const PATH='data/rental-cars.csv',safe=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),split=x=>String(x.service_types||'').split('|').filter(Boolean);let cars=[];
function whatsappNumber(){return String(window.SITE_CONFIG?.contact?.whatsapp||'917737353588').replace(/\D/g,'')}
function enquiryUrl(x){const services=split(x).join(', '),msg=`Hello Call4All, mujhe is rental car ke baare mein enquiry karni hai.\n\nCar: ${x.brand} ${x.model}\nRental services: ${services}\nRate: ${x.price||'Please quote'}\nCity: ${x.city||'Jaipur'}\nSeats: ${x.seats||'Not specified'}\nFuel: ${x.fuel||'-'}\nTransmission: ${x.transmission||'-'}\nCar ID: ${x.id}\nPage: https://call4all.co.in/car-rental-kukas.html\n\nPlease availability aur final price share karein.`;return `https://wa.me/${whatsappNumber()}?text=${encodeURIComponent(msg)}`}
function render(){const q=document.getElementById('carPublicSearch').value.trim().toLowerCase(),brand=document.getElementById('carPublicBrand').value,type=document.getElementById('carPublicType').value,rows=cars.filter(x=>(!q||[x.brand,x.model,x.description,x.service_types].join(' ').toLowerCase().includes(q))&&(!brand||x.brand===brand)&&(!type||split(x).includes(type)));document.getElementById('carResultCount').textContent=`${rows.length} car${rows.length===1?'':'s'} listed · Confirm availability for your dates`;document.getElementById('publicCarGrid').innerHTML=rows.length?rows.map(x=>`<article class="public-car-card" itemscope itemtype="https://schema.org/Service"><img loading="lazy" decoding="async" src="${safe(x.image_path)}" alt="${safe(x.brand+' '+x.model+' rental car in '+(x.city||'Jaipur'))}" itemprop="image"><div class="public-car-body"><h3 itemprop="name">${safe(x.brand)} ${safe(x.model)}</h3><div class="public-car-price">${safe(x.price||'Price on enquiry')}</div><div class="public-car-meta">${safe(x.city||'Jaipur')} · ${safe(x.seats?x.seats+' seats':'')} ${safe(x.fuel?'· '+x.fuel:'')} ${safe(x.transmission?'· '+x.transmission:'')}</div><div class="public-car-tags">${split(x).map(t=>`<span class="public-car-tag">${safe(t)}</span>`).join('')}</div><p class="public-car-description" itemprop="description">${safe(x.description||'Contact Call4All for availability and final rental quote.')}</p><a class="public-car-enquiry" href="${enquiryUrl(x)}" target="_blank" rel="noopener" aria-label="Enquire on WhatsApp for ${safe(x.brand+' '+x.model)}">WhatsApp Enquiry</a></div></article>`).join(''):'<div class="car-empty">Is filter ke liye koi active car nahi mili. Filters reset karein ya WhatsApp par enquiry bhejein.</div>'}
function filters(){const brands=[...new Set(cars.map(x=>x.brand).filter(Boolean))].sort(),services=[...new Set(cars.flatMap(split))].sort();document.getElementById('carPublicBrand').innerHTML='<option value="">All brands</option>'+brands.map(x=>`<option value="${safe(x)}">${safe(x)}</option>`).join('');document.getElementById('carPublicType').innerHTML='<option value="">All rental services</option>'+services.map(x=>`<option value="${safe(x)}">${safe(x)}</option>`).join('')}
function schema(){const old=document.getElementById('rentalCarInventorySchema');if(old)old.remove();if(!cars.length)return;const image=new URL(cars[0].image_path,document.baseURI).href;[['og:image','property'],['og:image:secure_url','property'],['twitter:image','name']].forEach(([key,attr])=>{let m=document.querySelector(`meta[${attr}="${key}"]`);if(!m){m=document.createElement('meta');m.setAttribute(attr,key);document.head.appendChild(m)}m.content=image});const s=document.createElement('script');s.id='rentalCarInventorySchema';s.type='application/ld+json';s.textContent=JSON.stringify({'@context':'https://schema.org','@type':'ItemList',name:'Rental car listings in Jaipur and Kukas',itemListElement:cars.map((x,i)=>({'@type':'ListItem',position:i+1,item:{'@type':'Service',name:`${x.brand} ${x.model} rental`,image:new URL(x.image_path,document.baseURI).href,description:x.description||split(x).join(', '),url:`https://call4all.co.in/car-rental-kukas.html#available-cars`,provider:{'@id':'https://call4all.co.in/#business'},areaServed:x.city||'Jaipur'}}))});document.head.appendChild(s)}
document.addEventListener('DOMContentLoaded', async () => {
  const search = document.getElementById('carPublicSearch');
  const brand = document.getElementById('carPublicBrand');
  const type = document.getElementById('carPublicType');
  const reset = document.getElementById('carFilterReset');
  const controls = [search, brand, type, reset];
  controls.forEach(control => control.disabled = true);
  try {
    const data = await window.CsvAPI.loadAllPublic(PATH);
    cars = data.items.filter(x => String(x.status).toLowerCase() === 'active' &&
      x.brand && x.model && x.image_path);
  } catch {
    document.getElementById('carResultCount').textContent = 'Rental listings unavailable';
    document.getElementById('publicCarGrid').innerHTML =
      '<div class="car-empty">Could not load cars. <a href="car-rental-kukas.html#available-cars">Retry</a> or <a href="tel:+917737353588">call for availability</a>.</div>';
    return;
  }
  filters();
  render();
  if (!cars.length) return;
  controls.forEach(control => control.disabled = false);
  search.addEventListener('input', render);
  brand.addEventListener('change', render);
  type.addEventListener('change', render);
  reset.onclick = () => {
    search.value = brand.value = type.value = '';
    render();
  };
  schema();
});
})();
