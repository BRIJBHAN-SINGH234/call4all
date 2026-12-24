(() => {
  const key = 'call4food.cart.v1';
  const catalog = new Map();
  const page = document.getElementById('foodCart');
  const escape = value => String(value).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[c]);
  const money = paise => '₹' + (paise / 100).toFixed(2);

  function read() {
    try {
      const items = JSON.parse(localStorage.getItem(key) || '[]');
      return items.filter(i => typeof i.id === 'string' && typeof i.name === 'string'
        && Number.isSafeInteger(i.price) && i.price > 0 && Number.isSafeInteger(i.qty) && i.qty > 0);
    } catch {
      return [];
    }
  }

  function addButton(item, portion = '') {
    const price = Math.round(Number(portion ? item[portion + '_price'] : item.price) * 100);
    if (!Number.isSafeInteger(price) || price <= 0) return '';
    const label = portion && item.half_price ? (portion === 'half' ? 'Half' : 'Full') : '';
    const name = item.name + (label ? ' (' + label + ')' : '');
    const id = (portion || 'thali') + ':' + item.id;
    catalog.set(id, { id, name, price });
    return `<button type="button" class="food-add" data-add="${escape(id)}" aria-label="Add ${escape(name)} to cart">Add${label ? ' ' + label : ' Item'}<span></span></button>`;
  }
  window.FoodCart = { addButton, refresh };

  function refresh() {
    const items = read();
    const count = items.reduce((sum, i) => sum + i.qty, 0);
    document.querySelectorAll('[data-add]').forEach(button => {
      const item = items.find(i => i.id === button.dataset.add);
      button.querySelector('span').textContent = item ? ' × ' + item.qty : '';
    });
    document.querySelectorAll('[data-view-cart]').forEach(link => {
      link.textContent = 'View Cart (' + count + ')';
      link.hidden = !count && link.classList.contains('cart-dock');
    });
    if (!page) return;
    if (!count) {
      page.innerHTML = '<p>Your cart is empty. Add items from the menu to get started.</p>';
      return;
    }

    const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
    const gst = Math.round(subtotal * 5 / 100);
    const bill = [['Subtotal', subtotal], ['GST (5%)', gst], ['Total', subtotal + gst]];
    const message = ['Hello Call4Food, I would like to order:',
      ...items.map(i => `${i.name} × ${i.qty} = ${money(i.price * i.qty)}`),
      '', ...bill.map(([label, amount]) => label + ': ' + money(amount)),
      'Please confirm availability and delivery charges.'].join('\n');

    page.innerHTML = items.map(i => `
      <article class="cart-line">
        <div><h2>${escape(i.name)}</h2>${money(i.price)} each</div>
        <strong>${money(i.price * i.qty)}</strong>
        <div class="cart-controls" data-id="${escape(i.id)}">
          <button data-action="minus" aria-label="Decrease ${escape(i.name)}" ${i.qty === 1 ? 'disabled' : ''}>−</button>
          <b>${i.qty}</b>
          <button data-action="plus" aria-label="Increase ${escape(i.name)}">+</button>
          <button data-action="remove">Remove</button>
        </div>
      </article>`).join('') + `
      <p><a href="weekend-treks-jaipur-rajasthan.html#trip-offer">${subtotal + gst >= 70000
        ? 'Free weekend trip if your final paid bill is ₹700 or more.'
        : 'Free weekend trip on paid food bills of ₹700 or more.'}</a></p>
      <p>Win all five games after payment to spin for cashback on this order. <a href="food-offer.html">How the ₹1 offer works →</a></p>
      <div class="cart-bill">${bill.map(([label, amount]) =>
        `<div><span>${label}</span><strong>${money(amount)}</strong></div>`).join('')}</div>
      <p>Delivery charges, if any, will be confirmed separately.</p>
      <a class="cart-checkout" href="https://wa.me/917737353588?text=${encodeURIComponent(message)}" target="_blank" rel="noopener">Order on WhatsApp</a>`;
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('.food-add, #foodCart [data-action]');
    if (!button) return;
    const product = catalog.get(button.dataset.add);
    const id = product ? product.id : button.parentElement.dataset.id;
    const items = read();
    const index = items.findIndex(i => i.id === id);
    const action = button.dataset.action;
    if (index < 0) {
      if (product) items.push({ ...product, qty: 1 });
    } else if (action === 'remove') {
      items.splice(index, 1);
    } else {
      const qty = Math.max(1, items[index].qty + (action === 'minus' ? -1 : 1));
      items[index] = { ...(product || items[index]), qty };
    }
    try {
      localStorage.setItem(key, JSON.stringify(items));
    } catch {
      alert('Cart could not be saved. Please allow browser storage and try again.');
      return;
    }
    refresh();
    if (page && action !== 'remove') {
      page.querySelectorAll('.cart-controls')[index]?.querySelector('[data-action="' + action + '"]')?.focus({ preventScroll: true });
    }
  });

  window.addEventListener('pageshow', refresh);
  window.addEventListener('storage', refresh);
  refresh();
})();
