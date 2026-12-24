(function(){
  const mount=document.getElementById('fullFoodMenu'),cats=document.getElementById('foodMenuCategories'),search=document.getElementById('foodMenuSearch');
  if(!mount)return;let rows=[],active='All';const safe=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function categoryBar(){const list=['All',...new Set(rows.map(x=>x.category))];cats.innerHTML=list.map(c=>`<button class="food-cat ${c===active?'active':''}" data-cat="${safe(c)}">${safe(c)}</button>`).join('');cats.querySelectorAll('button').forEach(b=>b.onclick=()=>{active=b.dataset.cat;categoryBar();render()})}
  function render() {
    const query = search.value.trim().toLowerCase();
    const shown = rows.filter(item => (active === 'All' || item.category === active)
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
  document.addEventListener('DOMContentLoaded',async()=>{search.oninput=render;try{const result=await CsvAPI.loadAllPublic('data/food-menu.csv');rows=(result.items||[]).filter(x=>String(x.status).toLowerCase()==='active').sort((a,b)=>a.category.localeCompare(b.category)||Number(a.sort_order||99)-Number(b.sort_order||99));categoryBar();render()}catch(e){mount.innerHTML='<p>Menu load nahi hua. Please refresh or call 7737353588.</p>'}});
})();
