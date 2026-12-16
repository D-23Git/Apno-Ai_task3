# 🥖 The Daily Crust — Full-Stack Artisan Bakery & Specialty Cafe

> **ApnoAI Web Development Internship — Task 3: Project First Client (Full-Stack Edition)**  
> A real, production-ready commercial web application built for an artisan bakery & specialty cafe, featuring a **Node.js + MongoDB / SQLite REST API backend**, **live order tracking**, **interactive pre-order cart**, **live customer reviews**, and a **Staff Admin Dashboard**.

---

## 🔗 Quick Links

* 🌐 **Live Website URL:** [https://apnoaitask3.vercel.app/](https://apnoaitask3.vercel.app/)
* 🛠️ **Staff Admin Dashboard:** [https://apnoaitask3.vercel.app/admin](https://apnoaitask3.vercel.app/admin) (Demo PIN: `bakery2026`)
* ❤️ **Live API Health & Database:** [https://apnoaitask3.vercel.app/api/health](https://apnoaitask3.vercel.app/api/health) (MongoDB Atlas Cloud)
* 💻 **GitHub Repository:** [https://github.com/D-23Git/Apno-Ai_task3](https://github.com/D-23Git/Apno-Ai_task3)
* 👩‍💻 **Student Developer:** **Dnyaneshwari Badhe** (ApnoAI Web Development Intern)

---

## 🏗️ Full-Stack Architecture

```text
Task3/
├── index.html          # Storefront UI (Menu, Cart Bag, Order Form, Live Tracker, Reviews, Dark Mode)
├── admin.html          # Staff Admin Dashboard (Orders Queue, Status Updates, Menu & Stock Manager)
├── server.js           # Node.js HTTP & static server + API router (localhost:3000)
├── package.json        # Zero-dependency Node.js project scripts (start, dev, test)
├── vercel.json         # Vercel routing for /api/* serverless backend & /admin
├── api/
│   └── index.js        # Vercel Serverless Function entrypoint
├── backend/
│   ├── db.js           # Unified DB adapter (MongoDB Atlas + SQLite + JSON fallback)
│   ├── mongo-store.js  # Official MongoDB driver CRUD & sequence adapter
│   ├── router.js       # REST API endpoints & validation
│   ├── auth.js         # HMAC-SHA256 signed staff authentication tokens
│   └── seed.js         # Initial bakery menu & customer reviews seed data
├── .env.example        # Environment config template (MONGODB_URI, ADMIN_PIN)
├── data/               # Auto-created local SQLite database (bakery.db)
└── tests/
    └── api.test.js     # Automated end-to-end REST API test suite
```

---

## ⚡ Backend REST API Endpoints

| Method | Endpoint | Access | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Server health, database engine (`mongodb`/`sqlite`/`json`), and live stats |
| `GET` | `/api/menu` | Public | Fetch menu items (supports `?category=` and `?search=`) |
| `POST` | `/api/menu` | Staff | Add a new bakery/cafe item to the live menu |
| `PATCH` | `/api/menu/:id` | Staff | Toggle `In Stock` / `Sold Out` or update price |
| `DELETE` | `/api/menu/:id` | Staff | Remove a menu item |
| `POST` | `/api/orders` | Public | Place a pre-order or table reservation, calculates total, returns `TDC-XXXX` code |
| `GET` | `/api/orders/track` | Public | Live order status lookup by `?code=TDC-XXXX` or `?phone=` |
| `GET` | `/api/orders` | Staff | List all customer orders & live revenue stats |
| `PATCH` | `/api/orders/:id` | Staff | Update order pipeline status (`Pending` → `Confirmed` → `Baking` → `Ready` → `Completed`) |
| `DELETE` | `/api/orders/:id` | Staff | Delete an order record |
| `GET` | `/api/reviews` | Public | Fetch all verified customer reviews and live average rating |
| `POST` | `/api/reviews` | Public | Submit a new customer review (persisted to database) |
| `POST` | `/api/newsletter` | Public | Subscribe to morning fresh-bake alerts |
| `POST` | `/api/admin/login` | Public | Authenticate staff PIN and issue signed Bearer token |

---

## 💻 How to Run Locally

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **(Optional) Connect Cloud MongoDB Atlas:**
   Copy `.env.example` to `.env` and set your `MONGODB_URI`. If `MONGODB_URI` is left blank, the server automatically uses the built-in local **SQLite** database (`data/bakery.db`).

3. **Start the full-stack server:**
   ```bash
   npm start
   ```

4. **Open in your browser:**
   * **Customer Storefront:** `http://localhost:3000/`
   * **Staff Admin Dashboard:** `http://localhost:3000/admin` (PIN: `bakery2026`)

5. **Run automated backend tests:**
   ```bash
   npm test
   ```

---

## 🌟 Key Full-Stack Features

1. **Live Menu & Search:** Menu items load from the SQLite database with real-time category filtering, search, and live `In Stock` / `Sold Out` badges controlled by staff.
2. **Interactive Pre-Order Cart Bag:** Add items, adjust `+` / `-` quantities, view live subtotal in ₹, and persist cart in `localStorage`.
3. **Real Order Persistence & Tracking Code:** Submitting the order saves it in SQLite, computes server-side totals, and issues a unique `TDC-XXXX` code. Customers can track their order progress (`Pending` → `Confirmed` → `Baking` → `Ready` → `Completed`) in real time.
4. **Live Customer Reviews:** Customers can publish new reviews directly on the site; ratings & counts update immediately.
5. **Staff Admin Dashboard (`/admin`):** PIN-protected portal for bakery staff to view live revenue/order metrics, advance order statuses, and manage daily menu stock.
6. **Dark Mode & Mobile-First UI:** Accessible dark/light theme with `localStorage` persistence and responsive mobile drawer navigation.

---

*Crafted with care by **Dnyaneshwari Badhe** · ApnoAI Web Development Intern.*
