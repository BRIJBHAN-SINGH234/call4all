(function () {
  'use strict';
  async function render() {
    const propertyGrid = document.getElementById('homePropertyGrid');
    if (propertyGrid && window.PropertyCatalog) {
      const items = (await window.PropertyCatalog.load())
        .filter(item => item.property_type === 'Lease/Rent' && String(item.image_path || '').trim())
        .sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));
      propertyGrid.innerHTML = items.length
        ? items.slice(0, 4).map(item => window.PropertyCatalog.card(item)).join('')
        : '<p class="inventory-empty">New rental property listings with photos coming soon.</p>';
    }
  }
  document.addEventListener('DOMContentLoaded', render);
})();
