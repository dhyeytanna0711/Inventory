// Shared sidebar - inject into any page
function renderSidebar(activePage) {
  const links = [
    { id: 'dashboard', href: 'dashboard.html', label: 'Dashboard', icon: `<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>` },
    { id: 'products', href: 'products.html', label: 'Products', icon: `<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="m3.27 6.96 8.73 5.04 8.73-5.04M12 22.08V12"/>` },
  ];
  const ops = [
    { id: 'receipts',    href: 'receipts.html',    label: 'Receipts',        badge: '3', icon: `<path d="M12 2H2v10l9.29 9.29c.94.94 2.48.94 3.42 0l6.58-6.58c.94-.94.94-2.48 0-3.42L12 2z"/><path d="M7 7h.01"/>` },
    { id: 'delivery',   href: 'delivery.html',    label: 'Delivery Orders',  badge: '5', icon: `<rect x="1" y="3" width="15" height="13" rx="2"/><path d="M16 8h4l3 3v5h-7V8z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>` },
    { id: 'adjustments',href: 'adjustments.html', label: 'Adjustments',     badge: '',  icon: `<path d="m16 3 4 4-14 14-4-4z"/><path d="M8.5 16.5 4 20l4-4"/>` },
    { id: 'movehistory',href: 'movehistory.html', label: 'Move History',    badge: '',  icon: `<polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/>` },
  ];
  const cfg = [
    { id: 'warehouse', href: 'warehouse.html', label: 'Warehouse', icon: `<path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/>` },
    { id: 'location',  href: 'location.html',  label: 'Locations',  icon: `<path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>` },
  ];

  function navLink(item) {
    const active = item.id === activePage ? ' active' : '';
    const badge = item.badge ? `<span class="sb-badge">${item.badge}</span>` : '';
    return `<a class="sb-link${active}" href="${item.href}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">${item.icon}</svg>${item.label}${badge}</a>`;
  }

  const html = `
  <aside class="sidebar">
    <div class="sb-brand">
      <div class="sb-brand-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4M7 8h2M7 12h2M11 8h6M11 12h6"/></svg></div>
      <span class="sb-brand-name">CoreInventory</span>
    </div>
    <div class="sb-section">Main</div>
    <div class="sb-nav">${links.map(navLink).join('')}</div>
    <div class="sb-section">Operations</div>
    <div class="sb-nav">${ops.map(navLink).join('')}</div>
    <div class="sb-section">Configuration</div>
    <div class="sb-nav">${cfg.map(navLink).join('')}</div>
    <div class="sb-footer">
      <div class="sb-user">
        <div class="sb-avatar">AM</div>
        <div class="sb-user-info">
          <div class="sb-user-name">Arjun Mehta</div>
          <div class="sb-user-role">Inventory Manager</div>
        </div>
        <button class="sb-logout" title="Logout" onclick="window.location.href='index.html'">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
        </button>
      </div>
    </div>
  </aside>`;
  document.getElementById('sidebar-root').innerHTML = html;
}
