# SK Geo Drill — Vehicle & Parts Export Inventory Management

Full-stack Inventory, Export, Mining Dispatch, Warehouse Transfer & Expense Management System built with **React (Vite + Tailwind CSS)**, **Node.js (Express)**, and **MySQL**.

## Architecture
- `backend/` — Node.js + Express REST API + JWT Auth + Role/Location RBAC + MySQL2 Transactions
- `frontend/` — React SPA with full role-based Sidebar, Dashboard & Filters, POs, Transfers, Expenses, Reports & Settings

## Quick Setup

### 1. Configure & Initialize MySQL Database
1. Open `backend/.env` and set your MySQL `DB_PASSWORD` (if your MySQL server has a root password).
2. Run the database setup & seed script:
```bash
cd backend
npm install
npm run init-db
```
*(Or manually import `backend/sql/schema.sql` into MySQL Workbench / phpMyAdmin and run `npm run init-db`.)*

### 2. Start Backend API
```bash
cd backend
npm run dev
```
Backend runs at `http://localhost:5000`.

### 3. Start React Frontend
```bash
cd frontend
npm install
npm run dev
```
Frontend runs at `http://localhost:5173`.

## Default Admin Login Account (Password: `123456`)
- **Super Admin (Full Global View):** `admin@skgrodrill.com`

Create separate Warehouse Manager or India Hub Manager accounts anytime from **Settings → Users, Roles & Permissions** — all users sign in through the same common login screen and receive their role-scoped sidebar automatically.
