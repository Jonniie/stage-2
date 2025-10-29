## Countries API (Stage 2)

A simple, production-ready Express API that fetches, stores, and serves country data with optional currency exchange enrichment and a generated summary image. Built with Node.js, Express, MySQL, and canvas.

### Features
- **Refresh data**: Pulls countries from RestCountries and exchange rates from Open ER API.
- **Store & upsert**: Persists normalized data into MySQL with upsert on `name`.
- **Query & filter**: List countries with `region`, `currency`, and sorting options.
- **Detail & delete**: Get or delete an individual country by name.
- **Status**: Returns total countries and last refresh timestamp.
- **Summary image**: Generates a PNG with key stats under `cache/summary.png` and serves it.
- **404 handler**: Consistent JSON error for unknown routes.

### Tech Stack
- Node.js, Express
- MySQL (`mysql2`)
- Axios
- canvas (node-canvas)
- dotenv

---

### Quick Start

1) Clone and install
```bash
cd /home/j3ech/Documents/HNG/backend/stage-2
npm install
```

2) Configure environment
Create a `.env` file in the project root:
```bash
PORT=3000
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=
DB_NAME=hng_stage2_db
```

3) Prepare database
```bash
# Create database and tables
npm run setup-db
npm run migrate:countries
npm run migrate:status
```

4) Start the server
```bash
npm start
# Server listens on PORT (defaults to 3000)
```

5) Optional: Expose locally via ngrok
```bash
# One-time auth (replace YOUR_TOKEN)
npx ngrok config add-authtoken YOUR_TOKEN

# Start tunnel (defaults to PORT or 3000)
npm run tunnel
```

---

### API Endpoints

Base URL: `http://localhost:PORT` (or your ngrok URL)

- `POST /countries/refresh`
  - Fetches countries and exchange rates, upserts into DB, updates status, generates summary image.
  - Success: `{ status: "success", message: "Countries refreshed successfully." }`

- `GET /countries`
  - Query params:
    - `region` (e.g., `Europe`)
    - `currency` (e.g., `USD`)
    - `sort` in { `gdp_desc`, `population_asc`, `population_desc` } (defaults by name ASC)
  - Response: Array of country rows.

- `GET /countries/:name`
  - Case-insensitive lookup by country name.
  - 404 if not found: `{ error: "Country not found" }`

- `DELETE /countries/:name`
  - Deletes a country by name (case-insensitive).
  - 404 if not found: `{ error: "Country not found" }`

- `GET /status`
  - Returns total countries and last refresh timestamp.
  - `{ total_countries, last_refresh_timestamp }`

- `GET /countries/image`
  - Serves `cache/summary.png` when available.
  - 404 if not generated yet.

All other routes return: `404 { error: "Route not found" }`.

---

### Example Requests

Refresh data:
```bash
curl -X POST http://localhost:3000/countries/refresh
```

List countries (filtered and sorted):
```bash
curl "http://localhost:3000/countries?region=Europe&currency=EUR&sort=gdp_desc"
```

Get a country:
```bash
curl http://localhost:3000/countries/Nigeria
```

Delete a country:
```bash
curl -X DELETE http://localhost:3000/countries/Nigeria
```

Get summary image (PNG):
```bash
curl -I http://localhost:3000/countries/image
```

Status:
```bash
curl http://localhost:3000/status
```

---

### Project Structure
```text
stage-2/
  cache/
    summary.png           # generated after refresh
  public/
    last-refresh.png      # optional asset
  create-countries-table.js
  create-status-table.js
  setup-database.js
  server.js               # Express app and routes
  package.json
  README.md
```

---

### Environment Variables
- **PORT**: Port the server listens on (default 3000)
- **DB_HOST**: MySQL host (default `localhost`)
- **DB_USER**: MySQL user (default `root`)
- **DB_PASSWORD**: MySQL password (default empty)
- **DB_NAME**: Database name (default `hng_stage2_db`)

---

### Scripts
- **start**: Start the server.
- **setup-db**: Create database if needed.
- **migrate:countries**: Create the `countries` table.
- **migrate:status**: Create the `app_status` table.


