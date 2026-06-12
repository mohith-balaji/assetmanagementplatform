/**
 * app.js - Application logic
 * Coordinates SPA views, dashboard visualizations, notification toasts,
 * auth lifecycle, forms validation, and mock QR operations.
 * Uses ES2020 'use strict' mode.
 */

'use strict';

window.app = {
  currentView: 'dashboard',
  theme: 'dark',
  notificationTimeout: null,
  activeUserId: null,

  init() {
    // 1. Initialize DB
    window.db.init();

    // 2. Set Theme from storage if exists
    const storedTheme = localStorage.getItem('samp_theme');
    if (storedTheme) {
      this.theme = storedTheme;
      document.documentElement.setAttribute('data-theme', this.theme);
    }
    this.updateThemeButtonLabel();

    // 3. Set up SPA navigation routes & session checking
    const user = window.db.getCurrentUser();
    if (user) {
      this.activeUserId = user.id;
      this.showApp(user);
    } else {
      this.showAuth();
    }

    // 4. Hook up global close modal clicks (escape key)
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const modals = document.querySelectorAll('.modal-overlay.active');
        modals.forEach(m => m.classList.remove('active'));
      }
    });

    // 5. Run a background simulator for overdue checks and ticks every 10 seconds
    setInterval(() => {
      if (this.activeUserId) {
        this.checkOverdueJob();
      }
    }, 10000);
  },

  // --- Auth Controls ---
  loginRole: null,

  selectLoginRole(role) {
    this.loginRole = role;
    document.getElementById('login-role-selection').style.display = 'none';
    document.getElementById('login-form-container').style.display = 'block';
    document.getElementById('active-role-label').textContent = role === 'admin' ? 'Administrator' : 'Borrower';

    const tabsBar = document.getElementById('auth-tabs-bar');
    if (role === 'admin') {
      tabsBar.style.display = 'none';
      this.setAuthTab('login');
    } else {
      tabsBar.style.display = 'flex';
      this.setAuthTab('login');
    }
  },

  resetRoleSelection() {
    this.loginRole = null;
    document.getElementById('login-role-selection').style.display = 'flex';
    document.getElementById('login-form-container').style.display = 'none';
    
    // Clear credentials inputs
    document.getElementById('login-form').reset();
    document.getElementById('register-form').reset();
  },

  setAuthTab(mode) {
    const tabLogin = document.getElementById('tab-login');
    const tabRegister = document.getElementById('tab-register');
    const formLogin = document.getElementById('login-form');
    const formRegister = document.getElementById('register-form');

    if (mode === 'login') {
      tabLogin.classList.add('active');
      tabRegister.classList.remove('active');
      formLogin.style.display = 'block';
      formRegister.style.display = 'none';
    } else {
      tabLogin.classList.remove('active');
      tabRegister.classList.add('active');
      formLogin.style.display = 'none';
      formRegister.style.display = 'block';
    }
  },

  handleAuthSubmit(event, mode) {
    event.preventDefault();

    if (mode === 'login') {
      const u = document.getElementById('login-username').value;
      const p = document.getElementById('login-password').value;

      const res = window.db.authenticate(u, p);
      if (res.success) {
        // Enforce role check match
        if (res.user.role !== this.loginRole) {
          window.db.logout();
          this.showToast('Access Denied', `This account belongs to a ${res.user.role.toUpperCase()} profile, but you selected ${this.loginRole.toUpperCase()} login.`, 'error');
          return;
        }

        this.activeUserId = res.user.id;
        this.showToast('Success', `Welcome back, ${res.user.fullName}!`, 'success');
        this.showApp(res.user);
      } else {
        this.showToast('Error', res.message, 'error');
      }
    } else {
      const name = document.getElementById('reg-fullname').value;
      const u = document.getElementById('reg-username').value;
      const p = document.getElementById('reg-password').value;

      if (p.length < 4) {
        this.showToast('Weak Password', 'Password must be at least 4 characters long.', 'warning');
        return;
      }

      const res = window.db.register(u, p, name);
      if (res.success) {
        this.activeUserId = res.user.id;
        this.showToast('Welcome!', 'Your account has been registered successfully.', 'success');
        this.showApp(res.user);
      } else {
        this.showToast('Registration Error', res.message, 'error');
      }
    }
  },

  showApp(user) {
    document.getElementById('auth-screen').style.display = 'none';
    document.getElementById('app-container').style.display = 'flex';

    // Set User details in Sidebar
    document.getElementById('user-avatar').src = user.avatarUrl;
    document.getElementById('user-fullname').textContent = user.fullName;
    document.getElementById('user-role-badge').textContent = user.role.toUpperCase();
    
    const sidebarEl = document.querySelector('aside');
    if (user.role === 'admin') {
      sidebarEl.classList.add('role-admin');
      document.querySelectorAll('.admin-only').forEach(el => el.style.setProperty('display', 'block', 'important'));
    } else {
      sidebarEl.classList.remove('role-admin');
      document.querySelectorAll('.admin-only').forEach(el => el.style.setProperty('display', 'none', 'important'));
    }

    // Load Notifications
    this.renderNotifications();

    // Navigate to default view based on role
    if (user.role === 'admin') {
      this.navigateTo('dashboard');
    } else {
      this.navigateTo('assets');
    }
  },

  showAuth() {
    document.getElementById('auth-screen').style.display = 'flex';
    document.getElementById('app-container').style.display = 'none';
    this.activeUserId = null;
    this.resetRoleSelection();
  },

  handleLogout() {
    window.db.logout();
    this.showToast('Signed Out', 'You have logged out of the platform.', 'info');
    this.showAuth();
  },

  // --- Theme Controls ---
  toggleTheme() {
    this.theme = this.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', this.theme);
    localStorage.setItem('samp_theme', this.theme);
    this.updateThemeButtonLabel();
    
    // Redraw charts because borders/text colors could change
    if (this.currentView === 'dashboard') {
      this.renderCharts();
    }
  },

  updateThemeButtonLabel() {
    const btn = document.getElementById('theme-toggle');
    if (btn) {
      btn.innerHTML = this.theme === 'dark' ? '☀️ Light Mode' : '🌙 Dark Mode';
    }
  },

  // --- SPA Router ---
  navigateTo(viewName) {
    const user = window.db.getCurrentUser();
    if (!user) {
      this.showAuth();
      return;
    }

    // Role Guard Check
    if (['dashboard', 'logs'].includes(viewName) && user.role !== 'admin') {
      this.showToast('Access Blocked', 'This page is restricted to Administrators.', 'error');
      return;
    }

    this.currentView = viewName;

    // Update Nav classes
    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    const navItem = document.getElementById(`nav-${viewName}`);
    if (navItem) navItem.classList.add('active');

    // Toggle Section views
    document.querySelectorAll('.view-section').forEach(el => el.classList.remove('active'));
    document.getElementById(`section-${viewName}`).classList.add('active');

    // Title / Subtitle updates
    const title = document.getElementById('view-title');
    const subtitle = document.getElementById('view-subtitle');

    if (viewName === 'dashboard') {
      title.textContent = 'Dashboard';
      subtitle.textContent = 'Inventory overview, notifications, and telemetry';
      this.renderDashboard();
    } else if (viewName === 'assets') {
      title.textContent = 'Asset Catalog';
      subtitle.textContent = 'Explore gear, check real-time stock, and make reservations';
      this.renderAssets();
    } else if (viewName === 'bookings') {
      title.textContent = 'Booking Actions';
      subtitle.textContent = 'Approve bookings, issue gear, and handle check-in returns';
      this.renderBookings();
    } else if (viewName === 'logs') {
      title.textContent = 'Security Audit Logs';
      subtitle.textContent = 'Immutable sequential logging of all system state changes';
      this.renderLogs();
    }

    // Auto-close notifications dropdown
    document.getElementById('notifications-panel').classList.remove('active');
  },

  // --- Dashboard Renderer ---
  renderDashboard() {
    const analytics = window.db.getAnalytics();
    const metrics = analytics.metrics;

    // Render Metrics
    document.getElementById('metric-utilization').textContent = `${metrics.utilizationRate}%`;
    document.getElementById('metric-active-bookings').textContent = metrics.activeBookings;
    document.getElementById('metric-available-qty').textContent = `${metrics.availableInventory} / ${metrics.totalInventory}`;
    document.getElementById('metric-overdue-returns').textContent = metrics.overdueReturns;

    const overdueCard = document.getElementById('overdue-card');
    if (metrics.overdueReturns > 0) {
      overdueCard.style.border = '1px solid var(--color-danger)';
    } else {
      overdueCard.style.border = '1px solid var(--border-color)';
    }

    // Render SVG Charts
    this.renderCharts();

    // Render dynamic Table: Pending items (if Admin) or My Bookings (if User)
    const container = document.getElementById('dashboard-tables-container');
    const user = window.db.getCurrentUser();

    if (user.role === 'admin') {
      const pendingBookings = window.db.getBookings({ status: 'PENDING' });
      
      let html = `
        <div class="table-container" style="margin-top: 32px;">
          <div style="padding: 20px; border-bottom: 1px solid var(--border-color); display: flex; justify-content: space-between; align-items: center;">
            <h3 style="font-family: var(--font-heading);">Pending Approvals Queue (${pendingBookings.length})</h3>
            <button class="switch-btn" onclick="app.navigateTo('bookings')">View All Bookings</button>
          </div>
      `;

      if (pendingBookings.length === 0) {
        html += `<div style="padding: 40px; text-align: center; color: var(--text-muted);">🎉 Great job! The pending approvals queue is clear.</div>`;
      } else {
        html += `
          <div class="table-responsive">
            <table>
              <thead>
                <tr>
                  <th>Booking ID</th>
                  <th>Asset</th>
                  <th>User</th>
                  <th>Qty</th>
                  <th>Dates</th>
                  <th style="text-align: right;">Action Actions</th>
                </tr>
              </thead>
              <tbody>
        `;
        pendingBookings.forEach(b => {
          html += `
            <tr>
              <td><span style="font-family: monospace; font-weight:600;">${b.id}</span></td>
              <td><strong>${b.assetName}</strong></td>
              <td>${b.username}</td>
              <td>${b.quantity}</td>
              <td>${b.startDate} to ${b.endDate}</td>
              <td style="text-align: right; white-space: nowrap;">
                <button class="btn-primary" style="padding: 6px 12px; font-size: 0.8rem; display: inline-flex;" onclick="app.handleBookingAction('${b.id}', 'APPROVE')">Approve</button>
                <button class="btn-secondary" style="padding: 6px 12px; font-size: 0.8rem; display: inline-flex; color: var(--color-danger); border-color: rgba(239, 68, 68, 0.2);" onclick="app.promptRejection('${b.id}')">Reject</button>
              </td>
            </tr>
          `;
        });
        html += `</tbody></table></div>`;
      }
      html += `</div>`;
      container.innerHTML = html;
    } else {
      // User's Active Checkouts Table
      const myBookings = window.db.getBookings({ userId: user.id });
      const activeCheckouts = myBookings.filter(b => ['APPROVED', 'ISSUED'].includes(b.status));

      let html = `
        <div class="table-container" style="margin-top: 32px;">
          <div style="padding: 20px; border-bottom: 1px solid var(--border-color); display: flex; justify-content: space-between; align-items: center;">
            <h3 style="font-family: var(--font-heading);">My Active Borrowings (${activeCheckouts.length})</h3>
            <button class="switch-btn" onclick="app.navigateTo('assets')">Borrow Gear</button>
          </div>
      `;

      if (activeCheckouts.length === 0) {
        html += `<div style="padding: 40px; text-align: center; color: var(--text-muted);">You don't have any items checked out or approved right now. Go to the Catalog to borrow gear!</div>`;
      } else {
        html += `
          <div class="table-responsive">
            <table>
              <thead>
                <tr>
                  <th>Booking ID</th>
                  <th>Asset</th>
                  <th>Qty</th>
                  <th>Status</th>
                  <th>Due Date</th>
                </tr>
              </thead>
              <tbody>
        `;
        activeCheckouts.forEach(b => {
          const isOverdue = b.status === 'ISSUED' && new Date().toISOString().split('T')[0] > b.endDate;
          const statusClass = isOverdue ? 'status-overdue' : `status-${b.status.toLowerCase()}`;
          const statusText = isOverdue ? 'OVERDUE' : b.status;
          
          html += `
            <tr>
              <td><span style="font-family: monospace; font-weight:600;">${b.id}</span></td>
              <td><strong>${b.assetName}</strong></td>
              <td>${b.quantity}</td>
              <td><span class="status-badge ${statusClass}">${statusText}</span></td>
              <td style="font-weight: 500;">${b.endDate}</td>
            </tr>
          `;
        });
        html += `</tbody></table></div>`;
      }
      html += `</div>`;
      container.innerHTML = html;
    }
  },

  // --- Responsive SVG Charts Renderer ---
  renderCharts() {
    const analytics = window.db.getAnalytics();
    const isDark = this.theme === 'dark';
    const textColor = isDark ? '#9ca3af' : '#64748b';
    const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';

    // 1. Draw Asset Utilization Bar Chart
    const barSvg = document.getElementById('chart-utilization-svg');
    barSvg.innerHTML = '';
    
    const utilData = analytics.charts.mostUtilized;
    if (utilData.length === 0) {
      this.drawChartPlaceholder(barSvg, 'No booking data recorded yet.');
    } else {
      const width = barSvg.clientWidth || 400;
      const height = 200;
      barSvg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      
      const paddingLeft = 50;
      const paddingBottom = 40;
      const paddingTop = 20;
      const paddingRight = 20;
      
      const chartWidth = width - paddingLeft - paddingRight;
      const chartHeight = height - paddingTop - paddingBottom;
      
      const maxCount = Math.max(...utilData.map(d => d.count), 4); // default axis scale max height
      
      // Y-axis grid lines and labels
      const yTicks = 4;
      for (let i = 0; i <= yTicks; i++) {
        const val = Math.round((maxCount / yTicks) * i);
        const y = chartHeight + paddingTop - (chartHeight / yTicks) * i;
        
        // Grid Line
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        line.setAttribute('x1', paddingLeft);
        line.setAttribute('y1', y);
        line.setAttribute('x2', width - paddingRight);
        line.setAttribute('y2', y);
        line.setAttribute('class', 'chart-grid-line');
        line.style.stroke = gridColor;
        barSvg.appendChild(line);
        
        // Text
        const txt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        txt.setAttribute('x', paddingLeft - 10);
        txt.setAttribute('y', y + 4);
        txt.setAttribute('text-anchor', 'end');
        txt.setAttribute('class', 'chart-text');
        txt.style.fill = textColor;
        txt.textContent = val;
        barSvg.appendChild(txt);
      }
      
      // Render Bars
      const numBars = utilData.length;
      const barSpacing = 16;
      const totalSpacing = barSpacing * (numBars - 1);
      const barWidth = (chartWidth - totalSpacing) / numBars;
      
      utilData.forEach((d, idx) => {
        const x = paddingLeft + idx * (barWidth + barSpacing);
        const barValHeight = (d.count / maxCount) * chartHeight;
        const y = chartHeight + paddingTop - barValHeight;
        
        // Bar Rect
        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('x', x);
        rect.setAttribute('y', y);
        rect.setAttribute('width', barWidth);
        rect.setAttribute('height', Math.max(2, barValHeight));
        rect.setAttribute('rx', 4);
        rect.setAttribute('class', 'bar-rect');
        
        // Create title for browser hover tooltip
        const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
        title.textContent = `${d.name}: ${d.count} issues`;
        rect.appendChild(title);
        barSvg.appendChild(rect);
        
        // Label (under bar)
        const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        label.setAttribute('x', x + barWidth / 2);
        label.setAttribute('y', chartHeight + paddingTop + 18);
        label.setAttribute('text-anchor', 'middle');
        label.setAttribute('class', 'chart-text');
        label.style.fill = textColor;
        
        // Shorten label if too long
        let shortName = d.name.split(' ')[0] || '';
        if (d.name.length > 12) shortName = d.name.substring(0, 10) + '..';
        label.textContent = shortName;
        barSvg.appendChild(label);
      });
    }

    // 2. Draw Booking Status Distribution (Donut / Segment Bar Chart)
    const pieSvg = document.getElementById('chart-distribution-svg');
    pieSvg.innerHTML = '';
    const dist = analytics.charts.statusDistribution;
    const totalBookings = Object.values(dist).reduce((s, c) => s + c, 0);
    
    if (totalBookings === 0) {
      this.drawChartPlaceholder(pieSvg, 'No booking data recorded yet.');
    } else {
      const width = pieSvg.clientWidth || 400;
      const height = 200;
      pieSvg.setAttribute('viewBox', `0 0 ${width} ${height}`);
      
      const colors = {
        PENDING: '#f59e0b',
        APPROVED: '#3b82f6',
        ISSUED: '#10b981',
        RETURNED: '#64748b',
        REJECTED: '#ef4444'
      };

      // Draw horizontal segmented gauge bar for clean layout representation
      const paddingLeft = 30;
      const paddingRight = 30;
      const chartWidth = width - paddingLeft - paddingRight;
      const barHeight = 24;
      const barY = 60;
      
      let currentX = paddingLeft;
      const statusEntries = Object.entries(dist).filter(([_, count]) => count > 0);
      
      // Draw background bar container
      const track = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      track.setAttribute('x', paddingLeft);
      track.setAttribute('y', barY);
      track.setAttribute('width', chartWidth);
      track.setAttribute('height', barHeight);
      track.setAttribute('rx', 12);
      track.setAttribute('fill', isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)');
      pieSvg.appendChild(track);

      // Slices
      statusEntries.forEach(([status, count]) => {
        const fraction = count / totalBookings;
        const segmentWidth = fraction * chartWidth;
        
        const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        rect.setAttribute('x', currentX);
        rect.setAttribute('y', barY);
        rect.setAttribute('width', segmentWidth);
        rect.setAttribute('height', barHeight);
        rect.setAttribute('fill', colors[status]);
        rect.setAttribute('class', 'pie-slice');
        
        // Round edges dynamically
        if (currentX === paddingLeft) {
          rect.setAttribute('rx', 4);
        }
        
        const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
        title.textContent = `${status}: ${count} (${Math.round(fraction*100)}%)`;
        rect.appendChild(title);
        
        pieSvg.appendChild(rect);
        currentX += segmentWidth;
      });

      // Legend underneath
      const legendContainer = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      legendContainer.setAttribute('transform', `translate(${paddingLeft}, 120)`);
      
      let legendX = 0;
      let legendY = 0;
      
      statusEntries.forEach(([status, count], idx) => {
        const item = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        item.setAttribute('transform', `translate(${legendX}, ${legendY})`);
        
        const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        dot.setAttribute('cx', 6);
        dot.setAttribute('cy', -4);
        dot.setAttribute('r', 5);
        dot.setAttribute('fill', colors[status]);
        item.appendChild(dot);
        
        const txt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
        txt.setAttribute('x', 16);
        txt.setAttribute('y', 0);
        txt.setAttribute('class', 'chart-text');
        txt.style.fill = textColor;
        txt.textContent = `${status} (${count})`;
        item.appendChild(txt);
        
        legendContainer.appendChild(item);
        
        // Wrap legend spacing
        legendX += 110;
        if (legendX > chartWidth - 80) {
          legendX = 0;
          legendY += 20;
        }
      });
      
      pieSvg.appendChild(legendContainer);
    }
  },

  drawChartPlaceholder(svg, text) {
    const width = svg.clientWidth || 400;
    const height = 200;
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    
    const txt = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    txt.setAttribute('x', width / 2);
    txt.setAttribute('y', height / 2);
    txt.setAttribute('text-anchor', 'middle');
    txt.setAttribute('class', 'chart-text');
    txt.style.fill = 'var(--text-muted)';
    txt.style.fontSize = '12px';
    txt.textContent = text;
    svg.appendChild(txt);
  },

  // --- Assets View Renderer ---
  renderAssets() {
    const query = document.getElementById('asset-search').value;
    const cat = document.getElementById('asset-filter-category').value;
    const health = document.getElementById('asset-filter-health').value;
    const user = window.db.getCurrentUser();

    let list = window.db.getAssets();

    // Filters
    if (query) {
      const q = query.toLowerCase();
      list = list.filter(a => a.name.toLowerCase().includes(q) || a.description.toLowerCase().includes(q));
    }
    if (cat) {
      list = list.filter(a => a.category === cat);
    }
    if (health) {
      list = list.filter(a => a.healthStatus === health);
    }

    const grid = document.getElementById('assets-grid');
    grid.innerHTML = '';

    if (list.length === 0) {
      grid.innerHTML = `<div style="grid-column: 1 / -1; padding: 60px 20px; text-align: center; color: var(--text-muted); background: var(--bg-card); border-radius: var(--radius-lg); border: 1px solid var(--border-color);">No assets match your search parameters.</div>`;
      return;
    }

    list.forEach(a => {
      const isDamaged = a.healthStatus !== 'Good';
      const healthClass = a.healthStatus === 'Damaged' ? 'danger' : (a.healthStatus === 'Needs Repair' ? 'warning' : '');
      const isOut = a.availableQty === 0;

      // Available vs Total ratio gauge bar
      const fillPercentage = a.totalQty > 0 ? (a.availableQty / a.totalQty) * 100 : 0;

      const card = document.createElement('div');
      card.className = 'asset-card';
      
      let buttons = '';
      if (user.role === 'admin') {
        buttons = `
          <button class="btn-primary" style="flex: 1;" onclick="app.openAssetModal('${a.id}')">✏️ Edit</button>
          <button class="btn-secondary" style="flex: 1; color: var(--color-danger); border-color: rgba(239, 68, 68, 0.15);" onclick="app.handleAssetDelete('${a.id}')">🗑️ Delete</button>
        `;
      } else {
        buttons = `
          <button class="btn-primary" style="flex: 2;" ${isOut ? 'disabled style="opacity: 0.5; cursor: not-allowed;"' : ''} onclick="app.openBookingModal('${a.id}')">
            ${isOut ? '❌ Out of stock' : '📅 Request Borrow'}
          </button>
        `;
      }

      card.innerHTML = `
        <div class="asset-thumbnail-container">
          <img class="asset-thumbnail" src="${a.imageUrl}" alt="${a.name}">
          <span class="asset-category-badge">${a.category}</span>
          <span class="asset-health-indicator ${healthClass}">${a.healthStatus}</span>
        </div>
        <div class="asset-card-content">
          <h3 class="asset-card-title">${a.name}</h3>
          <p class="asset-card-desc">${a.description}</p>
          
          <div class="asset-stock-meter">
            <div class="stock-labels">
              <span>Available Quantity:</span>
              <span class="stock-qty">${a.availableQty} <span style="font-weight:normal; color:var(--text-muted);">/ ${a.totalQty}</span></span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width: ${fillPercentage}%;"></div>
            </div>
          </div>
        </div>
        <div class="asset-card-actions">
          ${buttons}
          <button class="btn-secondary" style="padding: 10px 12px; flex: 0 0 auto;" onclick="app.openQRCardModal('${a.id}')" title="View QR Identification Code">🏷️ QR</button>
        </div>
      `;
      grid.appendChild(card);
    });
  },

  // --- Bookings View Renderer ---
  renderBookings() {
    const query = document.getElementById('booking-search').value;
    const statusVal = document.getElementById('booking-filter-status').value;
    const user = window.db.getCurrentUser();

    const filters = {};
    if (user.role !== 'admin') {
      filters.userId = user.id;
    }
    if (statusVal && statusVal !== 'OVERDUE') {
      filters.status = statusVal;
    }
    if (query) {
      filters.search = query;
    }

    let list = window.db.getBookings(filters);

    // Manual filtering for dynamic "OVERDUE" status values
    if (statusVal === 'OVERDUE') {
      const todayStr = new Date().toISOString().split('T')[0];
      list = list.filter(b => b.status === 'ISSUED' && todayStr > b.endDate);
    }

    const tbody = document.getElementById('bookings-table-body');
    tbody.innerHTML = '';

    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" style="text-align: center; padding: 40px; color: var(--text-muted);">No booking records found.</td></tr>`;
      return;
    }

    list.forEach(b => {
      const todayStr = new Date().toISOString().split('T')[0];
      const isOverdue = b.status === 'ISSUED' && todayStr > b.endDate;
      
      const badgeClass = isOverdue ? 'status-overdue' : `status-${b.status.toLowerCase()}`;
      const badgeText = isOverdue ? 'OVERDUE' : b.status;

      let actionButtons = '';
      if (user.role === 'admin') {
        if (b.status === 'PENDING') {
          actionButtons = `
            <button class="btn-primary" style="padding: 4px 8px; font-size: 0.75rem; display: inline-flex;" onclick="app.handleBookingAction('${b.id}', 'APPROVE')">Approve</button>
            <button class="btn-secondary" style="padding: 4px 8px; font-size: 0.75rem; display: inline-flex; color: var(--color-danger); border-color: rgba(239, 68, 68, 0.15);" onclick="app.promptRejection('${b.id}')">Reject</button>
          `;
        } else if (b.status === 'APPROVED') {
          actionButtons = `
            <button class="btn-primary" style="padding: 4px 8px; font-size: 0.75rem; display: inline-flex;" onclick="app.handleBookingAction('${b.id}', 'ISSUE')">Issue Gear</button>
            <button class="btn-secondary" style="padding: 4px 8px; font-size: 0.75rem; display: inline-flex; color: var(--color-danger); border-color: rgba(239, 68, 68, 0.15);" onclick="app.promptRejection('${b.id}')">Cancel Hold</button>
          `;
        } else if (b.status === 'ISSUED') {
          actionButtons = `
            <button class="btn-primary" style="padding: 4px 8px; font-size: 0.75rem; display: inline-flex; background: linear-gradient(135deg, var(--accent-color), var(--primary-color));" onclick="app.openReturnModal('${b.id}')">Return</button>
          `;
        } else {
          actionButtons = `<span style="font-size: 0.8rem; color: var(--text-muted);">None</span>`;
        }
      } else {
        // User view actions
        if (b.status === 'PENDING') {
          actionButtons = `
            <button class="btn-secondary" style="padding: 4px 8px; font-size: 0.75rem; color: var(--color-danger); border-color: rgba(239, 68, 68, 0.15);" onclick="app.handleBookingCancelByUser('${b.id}')">Cancel Request</button>
          `;
        } else {
          actionButtons = `<span style="font-size: 0.8rem; color: var(--text-muted);">-</span>`;
        }
      }

      const row = document.createElement('tr');
      row.innerHTML = `
        <td><span style="font-family: monospace; font-weight:600;">${b.id}</span></td>
        <td><strong>${b.assetName}</strong></td>
        <td>${b.username}</td>
        <td>${b.quantity}</td>
        <td style="font-size: 0.8rem;">
          ${b.startDate} to ${b.endDate}
          ${b.returnedAt ? `<div style="font-size:0.7rem; color:var(--text-muted); margin-top:2px;">Returned: ${b.returnedAt.split('T')[0]}</div>` : ''}
        </td>
        <td><span class="status-badge ${badgeClass}">${badgeText}</span></td>
        <td>${actionButtons}</td>
      `;
      tbody.appendChild(row);
    });
  },

  // --- Audit Logs View ---
  renderLogs() {
    const query = document.getElementById('log-search').value;
    let list = window.db.getAuditLogs(100);

    if (query) {
      const q = query.toLowerCase();
      list = list.filter(l => 
        l.username.toLowerCase().includes(q) || 
        l.action.toLowerCase().includes(q) || 
        l.details.toLowerCase().includes(q)
      );
    }

    const tbody = document.getElementById('logs-table-body');
    tbody.innerHTML = '';

    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align: center; padding: 40px; color: var(--text-muted);">No audit trails recorded.</td></tr>`;
      return;
    }

    list.forEach(l => {
      const timeStr = new Date(l.timestamp).toLocaleString();
      const row = document.createElement('tr');
      row.innerHTML = `
        <td><span style="font-family: monospace; font-size: 0.8rem;">${l.id}</span></td>
        <td style="font-size: 0.8rem; color: var(--text-muted);">${timeStr}</td>
        <td><strong>${l.username}</strong> <span style="font-size:0.75rem; color:var(--text-muted);">(${l.userId})</span></td>
        <td><span class="status-badge" style="background: rgba(255,255,255,0.04); color: var(--text-main); font-size:0.7rem;">${l.action}</span></td>
        <td style="font-size: 0.85rem;">${l.details}</td>
      `;
      tbody.appendChild(row);
    });
  },

  // --- Notifications Dropdown Controls ---
  renderNotifications() {
    const list = window.db.getNotifications(this.activeUserId);
    const unread = list.filter(n => !n.read).length;
    const badge = document.getElementById('notification-badge');

    if (unread > 0) {
      badge.textContent = unread;
      badge.style.display = 'flex';
    } else {
      badge.style.display = 'none';
    }

    const panelList = document.getElementById('notification-list');
    panelList.innerHTML = '';

    if (list.length === 0) {
      panelList.innerHTML = `<div style="padding: 20px; text-align: center; color: var(--text-muted); font-size: 0.85rem;">No notifications found.</div>`;
      return;
    }

    list.forEach(n => {
      const item = document.createElement('div');
      item.className = `notification-item ${n.read ? '' : 'unread'}`;
      
      const timeAgo = this.formatTimeAgo(n.createdAt);

      item.innerHTML = `
        <div class="notification-item-title">${n.title}</div>
        <div class="notification-item-desc">${n.message}</div>
        <div class="notification-item-time">${timeAgo}</div>
      `;
      
      item.onclick = () => {
        // mark this single read and navigate to bookings if applicable
        n.read = true;
        const allNotifications = JSON.parse(localStorage.getItem('samp_notifications')) || [];
        const index = allNotifications.findIndex(notif => notif.id === n.id);
        if (index !== -1) {
          allNotifications[index].read = true;
          localStorage.setItem('samp_notifications', JSON.stringify(allNotifications));
        }
        this.renderNotifications();
        this.navigateTo('bookings');
      };

      panelList.appendChild(item);
    });
  },

  toggleNotificationsPanel(event) {
    event.stopPropagation();
    const panel = document.getElementById('notifications-panel');
    panel.classList.toggle('active');
    
    // Close panel clicking elsewhere
    const closePanel = (e) => {
      if (!panel.contains(e.target)) {
        panel.classList.remove('active');
        document.removeEventListener('click', closePanel);
      }
    };
    if (panel.classList.contains('active')) {
      document.addEventListener('click', closePanel);
    }
  },

  markAllNotificationsRead() {
    window.db.markNotificationsRead(this.activeUserId);
    this.renderNotifications();
    this.showToast('Cleared', 'All notifications marked as read.', 'info');
  },

  formatTimeAgo(isoString) {
    const diffMs = new Date() - new Date(isoString);
    const diffSec = Math.floor(diffMs / 1000);
    const diffMin = Math.floor(diffSec / 60);
    const diffHr = Math.floor(diffMin / 60);

    if (diffSec < 60) return 'Just now';
    if (diffMin < 60) return `${diffMin}m ago`;
    if (diffHr < 24) return `${diffHr}h ago`;
    return new Date(isoString).toLocaleDateString();
  },

  // --- Background Overdue Checking telemetry job ---
  checkOverdueJob() {
    const bookings = JSON.parse(localStorage.getItem('samp_bookings')) || [];
    const todayStr = new Date().toISOString().split('T')[0];
    let overdueFound = false;

    bookings.forEach(b => {
      if (b.status === 'ISSUED' && todayStr > b.endDate) {
        // Check if we already alerted (store a meta flag or check notifications to prevent duplicate alerts)
        const notices = window.db.getNotifications(b.userId);
        const hasAlert = notices.some(n => n.title === 'Overdue Notice' && n.message.includes(b.id));

        if (!hasAlert) {
          overdueFound = true;
          window.db.addNotification(b.userId, 'Overdue Notice', `Your booking for ${b.assetName} (${b.id}) was due on ${b.endDate}. Please return it immediately.`);
          
          // Notify admin
          const admins = JSON.parse(localStorage.getItem('samp_users')).filter(u => u.role === 'admin');
          admins.forEach(adm => {
            window.db.addNotification(adm.id, 'Overdue Return Warning', `Booking ${b.id} for user ${b.username} (${b.assetName}) is overdue.`);
          });
          
          window.db.logAudit('SYSTEM', 'System', 'OVERDUE_ALERT', `System detected booking ${b.id} is overdue.`);
        }
      }
    });

    if (overdueFound) {
      this.renderNotifications();
      if (this.currentView === 'dashboard') {
        this.renderDashboard();
      }
    }
  },

  // --- Real-time toast implementation ---
  showToast(title, desc, type = 'info') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;

    let icon = 'ℹ️';
    if (type === 'success') icon = '✅';
    if (type === 'error') icon = '❌';
    if (type === 'warning') icon = '⚠️';

    toast.innerHTML = `
      <div style="font-size: 1.25rem;">${icon}</div>
      <div class="toast-content">
        <div class="toast-title">${title}</div>
        <div class="toast-desc">${desc}</div>
      </div>
      <button class="toast-close" onclick="this.parentElement.remove()">&times;</button>
    `;

    container.appendChild(toast);

    // Auto dismiss after 4.5 seconds
    setTimeout(() => {
      toast.remove();
    }, 4500);
  },

  // --- Modals Toggle Controls ---
  openModal(modalId) {
    document.getElementById(modalId).classList.add('active');
  },

  closeModal(event, modalId) {
    if (!event || event.target === document.getElementById(modalId)) {
      document.getElementById(modalId).classList.remove('active');
    }
  },

  // --- Booking Form Modals ---
  openBookingModal(assetId) {
    const asset = window.db.getAssetById(assetId);
    if (!asset) return;

    document.getElementById('booking-asset-id').value = assetId;
    document.getElementById('booking-asset-img').src = asset.imageUrl;
    document.getElementById('booking-asset-name').textContent = asset.name;
    document.getElementById('booking-asset-available').textContent = asset.availableQty;
    
    // Set default borrow date constraints (min tomorrow, max +14 days)
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);
    const returnDay = new Date(today);
    returnDay.setDate(today.getDate() + 4);

    const format = (d) => d.toISOString().split('T')[0];
    
    const startInput = document.getElementById('booking-start');
    const endInput = document.getElementById('booking-end');
    
    startInput.value = format(tomorrow);
    startInput.min = format(tomorrow);
    endInput.value = format(returnDay);
    endInput.min = format(tomorrow);

    document.getElementById('booking-qty').value = 1;
    document.getElementById('booking-qty').max = asset.availableQty;
    
    document.getElementById('booking-validation-error').style.display = 'none';

    this.openModal('booking-modal');
  },

  validateBookingDates() {
    const start = document.getElementById('booking-start').value;
    const end = document.getElementById('booking-end').value;
    const err = document.getElementById('booking-validation-error');

    if (start && end && start > end) {
      err.textContent = '❌ End Date cannot be earlier than Start Date.';
      err.style.display = 'block';
      return false;
    }
    err.style.display = 'none';
    return true;
  },

  handleBookingSubmit(event) {
    event.preventDefault();
    if (!this.validateBookingDates()) return;

    const assetId = document.getElementById('booking-asset-id').value;
    const qty = document.getElementById('booking-qty').value;
    const start = document.getElementById('booking-start').value;
    const end = document.getElementById('booking-end').value;

    const res = window.db.createBookingRequest(assetId, qty, start, end);
    if (res.success) {
      this.showToast('Request Submitted', `Booking ${res.booking.id} created successfully!`, 'success');
      this.closeModal(null, 'booking-modal');
      this.renderAssets();
      this.renderNotifications();
    } else {
      this.showToast('Failed to Request', res.message, 'error');
    }
  },

  handleBookingCancelByUser(bookingId) {
    if (!confirm('Are you sure you want to cancel this booking request?')) return;
    
    // Transaction details: user cancel is equivalent to soft hold release by updating status
    const bookings = JSON.parse(localStorage.getItem('samp_bookings')) || [];
    const index = bookings.findIndex(b => b.id === bookingId);
    if (index === -1) return;

    const booking = bookings[index];
    const assetId = booking.assetId;
    booking.status = 'REJECTED';
    booking.rejectionReason = 'Cancelled by requester.';

    localStorage.setItem('samp_bookings', JSON.stringify(bookings));
    window.db.recalculateAssetStock(assetId);

    window.db.logAudit(this.activeUserId, window.db.getCurrentUser().username, 'BOOKING_CANCEL_USER', `Requester cancelled pending booking ${bookingId}.`);
    this.showToast('Cancelled', 'Booking request cancelled successfully.', 'info');
    
    this.renderBookings();
  },

  // --- Admin booking actions ---
  handleBookingAction(bookingId, action, options = {}) {
    const res = window.db.updateBookingStatus(bookingId, action, options);
    if (res.success) {
      this.showToast('Success', `Booking status changed successfully!`, 'success');
      
      // Update UI panels
      if (this.currentView === 'dashboard') this.renderDashboard();
      if (this.currentView === 'bookings') this.renderBookings();
      this.renderNotifications();
    } else {
      this.showToast('Action failed', res.message, 'error');
    }
  },

  promptRejection(bookingId) {
    const reason = prompt('Please enter the reason for rejecting/cancelling this booking reservation:');
    if (reason === null) return; // user cancelled prompt
    
    this.handleBookingAction(bookingId, 'REJECT', { reason: reason.trim() || 'Declined by Administrator.' });
  },

  openReturnModal(bookingId) {
    const bookings = JSON.parse(localStorage.getItem('samp_bookings')) || [];
    const b = bookings.find(rec => rec.id === bookingId);
    if (!b) return;

    document.getElementById('return-booking-id').value = bookingId;
    document.getElementById('return-asset-name-label').textContent = `${b.quantity}x ${b.assetName}`;
    document.getElementById('return-condition').value = 'Good';

    this.openModal('return-modal');
  },

  handleReturnSubmit(event) {
    event.preventDefault();
    const bId = document.getElementById('return-booking-id').value;
    const condition = document.getElementById('return-condition').value;

    this.handleBookingAction(bId, 'RETURN', { condition: condition });
    this.closeModal(null, 'return-modal');
  },

  // --- Add / Edit Asset Modals ---
  openAssetModal(assetId = null) {
    const form = document.getElementById('asset-form');
    form.reset();

    const title = document.getElementById('asset-modal-title');
    const idField = document.getElementById('asset-edit-id');
    const healthGroup = document.getElementById('asset-health-group');

    if (assetId) {
      title.textContent = 'Edit Asset';
      idField.value = assetId;
      healthGroup.style.display = 'block';

      const asset = window.db.getAssetById(assetId);
      if (asset) {
        document.getElementById('asset-name').value = asset.name;
        document.getElementById('asset-category').value = asset.category;
        document.getElementById('asset-total').value = asset.totalQty;
        document.getElementById('asset-image').value = asset.imageUrl;
        document.getElementById('asset-desc').value = asset.description;
        document.getElementById('asset-health').value = asset.healthStatus;
      }
    } else {
      title.textContent = 'Add Asset';
      idField.value = '';
      healthGroup.style.display = 'none';
    }

    this.openModal('asset-modal');
  },

  handleAssetSubmit(event) {
    event.preventDefault();
    
    const assetData = {
      id: document.getElementById('asset-edit-id').value || null,
      name: document.getElementById('asset-name').value,
      category: document.getElementById('asset-category').value,
      totalQty: document.getElementById('asset-total').value,
      imageUrl: document.getElementById('asset-image').value,
      description: document.getElementById('asset-desc').value,
      healthStatus: document.getElementById('asset-health').value || 'Good'
    };

    const res = window.db.saveAsset(assetData);
    if (res.success) {
      this.showToast('Saved', 'Asset catalog item saved successfully.', 'success');
      this.closeModal(null, 'asset-modal');
      this.renderAssets();
    } else {
      this.showToast('Save Failed', res.message, 'error');
    }
  },

  handleAssetDelete(assetId) {
    const asset = window.db.getAssetById(assetId);
    if (!asset) return;

    if (!confirm(`Are you sure you want to delete "${asset.name}" from the inventory?\nThis action cannot be undone.`)) return;

    const res = window.db.deleteAsset(assetId);
    if (res.success) {
      this.showToast('Deleted', 'Asset removed from inventory.', 'success');
      this.renderAssets();
    } else {
      this.showToast('Cannot Delete', res.message, 'error');
    }
  },

  // --- Dynamic SVG QR Code Modal Generator ---
  openQRCardModal(assetId) {
    const asset = window.db.getAssetById(assetId);
    if (!asset) return;

    document.getElementById('qr-asset-title').textContent = asset.name;
    document.getElementById('qr-asset-id').textContent = asset.id;

    // Generate realistic SVG QR grid representation
    const qrCanvasContainer = document.getElementById('qr-code-canvas-container');
    qrCanvasContainer.innerHTML = this.generateMockQRCodeSVG(asset.id, asset.name);

    this.openModal('qrcode-modal');
  },

  generateMockQRCodeSVG(assetId, assetName) {
    // Standard mock QR code generator yielding static 3 corner squares and high contrast pseudo random center squares.
    const size = 150;
    const gridCount = 21; // 21x21 matrix
    const moduleSize = size / gridCount;
    
    let svgContent = `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" fill="none" xmlns="http://www.w3.org/2000/svg">`;
    svgContent += `<rect width="${size}" height="${size}" fill="white"/>`;

    // 1. Draw helper function for Finder Patterns (the three corner squares)
    const drawFinderPattern = (x, y) => {
      // Outer border (7x7 modules)
      svgContent += `<rect x="${x * moduleSize}" y="${y * moduleSize}" width="${7 * moduleSize}" height="${7 * moduleSize}" fill="black"/>`;
      // Inner clear square (5x5 modules)
      svgContent += `<rect x="${(x + 1) * moduleSize}" y="${(y + 1) * moduleSize}" width="${5 * moduleSize}" height="${5 * moduleSize}" fill="white"/>`;
      // Inner core square (3x3 modules)
      svgContent += `<rect x="${(x + 2) * moduleSize}" y="${(y + 2) * moduleSize}" width="${3 * moduleSize}" height="${3 * moduleSize}" fill="black"/>`;
    };

    // Draw three finders
    drawFinderPattern(0, 0); // top-left
    drawFinderPattern(14, 0); // top-right
    drawFinderPattern(0, 14); // bottom-left

    // 2. Draw mock alignment pattern (bottom right-ish)
    svgContent += `<rect x="${14 * moduleSize}" y="${14 * moduleSize}" width="${3 * moduleSize}" height="${3 * moduleSize}" fill="black"/>`;
    svgContent += `<rect x="${15 * moduleSize}" y="${15 * moduleSize}" width="${1 * moduleSize}" height="${1 * moduleSize}" fill="white"/>`;

    // 3. Fill the rest with pseudo-random noise derived from hashing the assetId string
    let hash = 0;
    const combinedStr = assetId + assetName;
    for (let i = 0; i < combinedStr.length; i++) {
      hash = (hash << 5) - hash + combinedStr.charCodeAt(i);
      hash |= 0; // Convert to 32bit integer
    }

    const seedRandom = () => {
      const x = Math.sin(hash++) * 10000;
      return x - Math.floor(x);
    };

    for (let r = 0; r < gridCount; r++) {
      for (let c = 0; c < gridCount; c++) {
        // Skip finder pattern zones
        if (r < 8 && c < 8) continue;
        if (r < 8 && c > 13) continue;
        if (r > 13 && c < 8) continue;
        // Skip alignment zone
        if (r >= 14 && r <= 16 && c >= 14 && c <= 16) continue;

        // Draw dot pseudo-randomly
        if (seedRandom() > 0.45) {
          svgContent += `<rect x="${c * moduleSize}" y="${r * moduleSize}" width="${moduleSize + 0.1}" height="${moduleSize + 0.1}" fill="black"/>`;
        }
      }
    }

    svgContent += `</svg>`;
    return svgContent;
  },

  // --- QR Scanner Simulation Modals ---
  openScannerModal() {
    const select = document.getElementById('scanner-select-booking');
    select.innerHTML = '<option value="">-- Choose Booking to Simulate Scan --</option>';

    // Grab all active bookings (APPROVED or ISSUED) that can be scanned for checkout or checkin
    const list = window.db.getBookings().filter(b => ['APPROVED', 'ISSUED'].includes(b.status));

    if (list.length === 0) {
      select.innerHTML += '<option value="" disabled>No active bookings available to scan.</option>';
    } else {
      list.forEach(b => {
        const stage = b.status === 'APPROVED' ? 'Ready to CHECK OUT' : 'Checked out (Ready to RETURN)';
        select.innerHTML += `<option value="${b.id}">${b.id} - ${b.username} (${b.assetName}) [${stage}]</option>`;
      });
    }

    document.getElementById('scanner-result').style.display = 'none';
    this.openModal('scanner-modal');
  },

  handleScannerSelect(bookingId) {
    const resultBox = document.getElementById('scanner-result');
    const resTitle = document.getElementById('scan-res-title');
    const resBody = document.getElementById('scan-res-body');
    const resActions = document.getElementById('scan-res-actions');

    if (!bookingId) {
      resultBox.style.display = 'none';
      return;
    }

    const bookings = JSON.parse(localStorage.getItem('samp_bookings')) || [];
    const b = bookings.find(rec => rec.id === bookingId);
    if (!b) return;

    resultBox.style.display = 'block';
    resTitle.textContent = `📋 Scan Detected: ${b.id}`;
    resBody.innerHTML = `
      <strong>Asset:</strong> ${b.assetName}<br>
      <strong>User / Borrower:</strong> ${b.username}<br>
      <strong>Quantity:</strong> ${b.quantity} item(s)<br>
      <strong>Current Status:</strong> <span class="status-badge status-${b.status.toLowerCase()}">${b.status}</span>
    `;

    resActions.innerHTML = '';
    if (b.status === 'APPROVED') {
      const issueBtn = document.createElement('button');
      issueBtn.className = 'btn-primary';
      issueBtn.style.padding = '8px 16px';
      issueBtn.style.fontSize = '0.85rem';
      issueBtn.textContent = '📦 Confirm Physical Issue (Checkout)';
      issueBtn.onclick = () => {
        this.handleBookingAction(b.id, 'ISSUE');
        this.closeModal(null, 'scanner-modal');
      };
      resActions.appendChild(issueBtn);
    } else if (b.status === 'ISSUED') {
      const returnBtn = document.createElement('button');
      returnBtn.className = 'btn-primary';
      returnBtn.style.padding = '8px 16px';
      returnBtn.style.fontSize = '0.85rem';
      returnBtn.style.background = 'linear-gradient(135deg, var(--accent-color), var(--primary-color))';
      returnBtn.textContent = '📥 Process Return';
      returnBtn.onclick = () => {
        this.closeModal(null, 'scanner-modal');
        this.openReturnModal(b.id);
      };
      resActions.appendChild(returnBtn);
    }
  }
};

// Start application
document.addEventListener('DOMContentLoaded', () => {
  window.app.init();
});
