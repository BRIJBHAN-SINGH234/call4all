(function(){
  const mount=document.getElementById('fullFoodMenu'),cats=document.getElementById('foodMenuCategories'),search=document.getElementById('foodMenuSearch');
  if(!mount)return;let rows=[],active='All';const safe=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const filters = document.getElementById('cuisineFilters');
  const cuisines = {
    'Indian': /^(Vegetable|Dal|Dal Baati Churma|Mushroom & Kaju|Paneer|Parantha|Raita|Rice|Roti \/ Naan \/ Kulcha|Thali|Chutney|Starters \/ Snacks|Lassi|Chhach)$/i,
    'Italian': /^(Pizza|Pasta|Italian)$/i,
    'Chinese': /^Chinese$/i,
    'South Indian': /^South Indian$/i,
    'Fast Food': /^(Burger|Sandwich|Roll|Maggi|Pizza|Fast Food)$/i
  };
  const southIndian = /\b(dosa|idli|upma|uttapam|vada)\b/i;
  let cuisine = 'All';
  function matchesCuisine(item, label) {
    if (label === 'All') return true;
    if (label === 'South Indian' && southIndian.test(item.name)) return true;
    if (label === 'Indian' && item.category === 'Breakfast') return !/toast/i.test(item.name);
    return cuisines[label].test(item.category);
  }
  function categoryBar() {
    const subset = rows.filter(item => matchesCuisine(item, cuisine));
    const categories = [...new Set(subset.map(item => item.category))];
    cats.hidden = categories.length < 2;
    cats.innerHTML = cats.hidden ? '' : ['All', ...categories].map(category =>
      `<button type="button" class="food-cat ${category === active ? 'active' : ''}" aria-pressed="${category === active}" data-cat="${safe(category)}">${category === 'All' ? 'All dishes' : safe(category)}</button>`
    ).join('');
  }
  cats.addEventListener('click', event => {
    const button = event.target.closest('[data-cat]');
    if (!button) return;
    active = button.dataset.cat;
    cats.querySelectorAll('button').forEach(tab => {
      tab.classList.toggle('active', tab === button);
      tab.setAttribute('aria-pressed', String(tab === button));
    });
    render();
  });
  function setupMenu() {
    for (const label of ['All', ...Object.keys(cuisines)]) {
      if (!rows.some(item => matchesCuisine(item, label))) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.setAttribute('aria-pressed', String(label === cuisine));
      button.onclick = () => {
        cuisine = label;
        active = 'All';
        search.value = '';
        for (const tab of filters.children) tab.setAttribute('aria-pressed', String(tab === button));
        categoryBar();
        cats.scrollLeft = 0;
        render();
      };
      filters.append(button);
    }
    categoryBar();
    render();
  }
  function render() {
    const query = search.value.trim().toLowerCase();
    const shown = rows.filter(item => matchesCuisine(item, cuisine) && (active === 'All' || item.category === active)
      && `${item.name} ${item.category}`.toLowerCase().includes(query));
    mount.innerHTML = shown.length ? shown.map(item => {
      const price = item.half_price
        ? `Half ₹${safe(item.half_price)} · Full ₹${safe(item.full_price)}`
        : `₹${safe(item.full_price)}`;
      return `<article class="food-menu-card">
        <small>${safe(item.category)}</small><h3>${safe(item.name)}</h3><strong>${price}</strong>
        <div class="food-options">
          ${item.half_price ? FoodCart.addButton(item, 'half') : ''}
          ${FoodCart.addButton(item, 'full')}
        </div>
      </article>`;
    }).join('') : '<p>No dishes found.</p>';
    FoodCart.refresh();
  }
  document.addEventListener('DOMContentLoaded',async()=>{search.oninput=render;try{const result=await CsvAPI.loadAllPublic('data/food-menu.csv');rows=(result.items||[]).filter(x=>String(x.status).toLowerCase()==='active').sort((a,b)=>a.category.localeCompare(b.category)||Number(a.sort_order||99)-Number(b.sort_order||99));setupMenu()}catch(e){mount.innerHTML='<p>Menu load nahi hua. Please refresh or call 7737353588.</p>'}});
})();
