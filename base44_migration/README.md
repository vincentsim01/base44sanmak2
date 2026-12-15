# StockFlow — independent Neon edition

This project runs without Base44. The frontend is Vite + React; the API is Express + PostgreSQL (`pg`); data is stored in Neon PostgreSQL.

## 1. Database setup
1. In Neon, rotate the password that was previously pasted into chat.
2. Open the Neon SQL Editor and run `database-schema.sql`. This creates the nine inventory tables and the `app_users` table.
3. Copy `backend/.env.example` to `backend/.env`, then set `DATABASE_URL` to the new Neon connection string and set a long random `JWT_SECRET`. Never put the database URL in a `VITE_` variable.

## 2. Install
Run from the project root:

```bash
npm install
cd backend && npm install && cd ..
```

Run `npm run format` from the project root to format the frontend and backend, or `npm run format:check` to check formatting without changing files. To format one file, use `npx prettier --write backend\src\routes\auth.js`.

## 3. Configure and run
Create root `.env` containing `VITE_API_URL=http://localhost:3000`. In `backend/.env`, set `DATABASE_URL`, `JWT_SECRET`, `PORT=3000`, and `FRONTEND_ORIGIN=http://localhost:5173`.

Terminal 1 (API): `cd backend && npm run dev`
Terminal 2 (frontend): `npm run dev`
Open http://localhost:5173.

On Stock Movements, use Edit to change a movement. Product, type, and quantity changes update current inventory atomically; changes that would make stock negative are rejected. The recorded date remains unchanged.
Deleting a movement reverses its stock change atomically and is rejected if the reversal would make stock negative.
Movement editing and deletion require the current backend as well as the current frontend; restart or redeploy both after updating.

Removing a product variant in Edit Product permanently deletes it on save after its stock is zero in every warehouse. Sales and movement records are retained but unlinked; movements for deleted variants cannot be edited or reversed. Deletion is blocked by other linked records, and a product must retain at least one variant. Previously archived variants remain hidden. The API adds columns to `product_variants` and `stock_movements` at startup, so the database account needs permission to alter those tables.

The first account registered becomes the administrator; later registrations are standard users. Sign in is local JWT authentication. Do not expose the API publicly until you have reviewed registration policy and authorization rules.

`GET /api/products`, `GET /api/products/:id`, and `GET /api/products/count` are available without signing in. Anonymous responses omit supplier fields; product changes and other API resources still require authentication. If an authorization header is supplied, it must contain a valid token.

For local development only, set `ENABLE_AUTH_BYPASS=true` in `backend/.env` to let the temporary frontend admin access API data without signing in. The bypass is disabled whenever `NODE_ENV=production`; never expose the API while it is enabled.

For deployment, set Vercel's `VITE_API_URL` to `https://base44sanmak2.onrender.com` and redeploy the frontend. Set Render's `FRONTEND_ORIGIN` to `https://base44sanmak2.vercel.app` (no trailing slash) and redeploy the API. The frontend build uses `VITE_API_URL` at build time.
Set the Vercel project root to `base44_migration`; its `vercel.json` routes direct page requests to the React app.

## Notes / remaining integrations
- Base44 SDK, Base44 Vite plugin, Base44 app configuration, and Base44 authentication have been removed.
- Product, supplier, customer, category, stock movement, and transaction data operations now use the independent API and Neon.
- Import supports CSV and JSON. Base44's hosted file upload and AI spreadsheet extraction were proprietary services; XLS/XLSX and AI extraction are intentionally not claimed as migrated.
- The original Base44 MCP OAuth consent page is removed because it depended on Base44's MCP service.
- The existing SQL schema is retained and extended with `app_users`.
