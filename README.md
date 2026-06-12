# 📦 AssetFlow — Smart Asset Management Platform

AssetFlow is a premium, client-side single-page web application designed for seamless tracking, booking, and administrative check-out/check-in of valuable gear (such as cameras, microphone rigs, VR headsets, and laptops).

---

## 🛠️ Tech Stack & Architecture

- **Structure:** Semantic HTML5
- **Styling:** Custom Vanilla CSS utilizing custom design tokens (Glassmorphic containers, smooth interactive micro-animations, light/dark theme variables)
- **Logic:** Modern Vanilla JavaScript (ES2020, `'use strict'`)
- **Storage:** Durable, transactional `localStorage` data layer
- **Telemetry:** Custom SVG dashboard charts drawn dynamically in pure JS (no heavy external chart dependencies)
- **Zero Dependencies:** Runs directly out-of-the-box by double-clicking `index.html` or running a simple static file server.

---

## 💡 Core Mental Model & Business Logic

### 1. Access Control & Roles
- **Admin:** Owns the inventory catalog (Add / Edit / Delete), manages the approvals queue, checks gear out/in via the QR Scanner, and views security audit trails.
- **User:** Discovers active gear, submits reservation requests with date ranges, and tracks their personal borrowing history.
- **Dynamic Check:** Nav links, view toggles, and database transaction queries enforce role restrictions.

### 2. The Inventory Stock Formula
$$\text{Available Stock} = \text{Total Quantity} - \text{Currently Issued} - \text{Pending Hold Bookings} - \text{Approved Bookings}$$
Both `PENDING` (soft hold) and `APPROVED` (confirmed reservation) statuses deduct from stock immediately to prevent race conditions.

### 3. Booking Lifecycle State Machine
```
PENDING → APPROVED → ISSUED → RETURNED
              ↓
          REJECTED
```
- **Booking Creation:** User requests quantity for a date range. The system checks:
  1. Real-time available quantity.
  2. Overlapping schedules: Loops day-by-day across the requested range to ensure total bookings never exceed total stock.
  3. Soft hold applied.
- **Approval Queue:** Admin approves (lockhold confirmed) or rejects (rejection reason recorded, stock released).
- **Physical Handover:** Admin checks out the gear, changing status to `ISSUED`.
- **Return & Health Check:** Admin checks gear back in, recording condition reports (`Good`, `Needs Repair`, `Damaged`). If damaged/needs repair, the asset's overall health indicator updates automatically.

### 4. Overdue Detection Telemetry
A background job runs on ticks checking for active `ISSUED` bookings where:
$$\text{Current Date} > \text{Expected End Date}$$
If true, it flags warnings on the Admin/User metrics cards and generates high-priority notifications.

### 5. Interactive Simulation Tools
- **Mock QR Badges:** Clicking the "QR" button on any asset card renders a realistic SVG barcode identity.
- **QR Scanner Simulator:** Admins can trigger the scanner, select any active booking to mock-scan, and instantly perform checkout/checkin processing.

---

## 🚀 Getting Started

No build tools or installers are required. 

### Method A: Direct File Open
Double-click [index.html](file:///c:/Users/mohith%20balaji/OneDrive/Desktop/projectsubmission/index.html) to run the app directly in any modern browser.

### Method B: Local Server
To serve via a local static file server:
```bash
# Node.js
npx serve .

# Python
python -m http.server 8080
```

---

## 🧑‍💻 Seeding and Demo Credentials

The platform initializes with pre-seeded assets (FX3 Cinema Cameras, Sennheiser shotgun mics, MacBook Pro laptops) and two quick-login profiles:

* **Administrator Profile**
  - Username: `admin`
  - Password: `adminpassword`
* **Regular Borrower Profile**
  - Username: `user`
  - Password: `userpassword`

> **Note:** You can use the **🔄 Switch Role** header control at any point to instantly swap profiles and test approval and check-out workflows in real-time.
