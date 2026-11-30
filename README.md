# Rentora

Rentora opens a read-only sample rental portfolio. Select a property and a unit to see occupancy, tenant, floor, and monthly rent. Register to create a separate portfolio, add properties and units, and revisit a unit by its URL.

## Run locally

Use Node.js 22.13 or later with built-in SQLite support. In one terminal, open `server` and run `npm ci` followed by `npm run dev`. In another terminal, open `client` and run the same commands. Open the local address printed by Vite.

The API defaults to port 4000. If you set `PORT` in the server environment, set `RENTORA_API_ORIGIN` to the matching origin in the client development environment. Each package builds with `npm run build`; the compiled server starts with `npm start`. For deployment, serve the client build with an SPA fallback, forward `/api` to the server on the same origin, and use HTTPS with `NODE_ENV=production`.

## Data and accounts

SQLite stores accounts, hashed passwords, sessions, and properties in `server/data/rentora.sqlite`. Set `RENTORA_DB` to use another file. Sample tenants are fictional. New accounts start with an empty portfolio. Save the recovery code displayed at registration. Resetting a password rotates that code and invalidates existing sessions.

## Lease changes, repairs and rent

Use **Edit unit** to change the tenant or monthly rent. Enter the effective date of the change. Clearing the tenant closes the current lease. Older occupied units retain their tenant and are marked as tracked from the database migration date. Changes cannot precede a later recorded lease event.

The unit panel lists lease history and maintenance requests. Assign a request and progress it through Reported, Scheduled, In progress and Resolved. Open repairs appear in the unit directory.

The ledger prorates USD rent by calendar days at each recorded rate, including move-in day and excluding move-out day. Each lease's monthly charge is rounded once to the nearest cent. The due date is the later of the first day of the month and the lease start. An unpaid balance becomes overdue the following day (UTC). Entering a payment records a receipt; it does not transfer money. If a backdated move-out or rate adjustment reduces a previously paid charge, the excess appears as credit.
