import express from "express";
import dotenv from "dotenv";
import axios from "axios";
import mysql from "mysql2/promise";
import fs from "fs";
import path from "path";

dotenv.config();

const app = express();

const PORT = process.env.PORT || 3000;

// Database configuration
const DB_HOST = process.env.DB_HOST || "localhost";
const DB_USER = process.env.DB_USER || "root";
const DB_PASSWORD = process.env.DB_PASSWORD || "";
const DB_NAME = process.env.DB_NAME || "hng_stage2_db";

// Create a connection pool
const pool = mysql.createPool({
  host: DB_HOST,
  user: DB_USER,
  password: DB_PASSWORD,
  database: DB_NAME,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

// Serve cached summary image
app.get("/countries/image", async (req, res) => {
    try {
      const imgPath = path.resolve(process.cwd(), "cache", "summary.png");
      if (fs.existsSync(imgPath)) {
        return res.sendFile(imgPath);
      }
      return res.status(404).json({ error: "Summary image not found" });
    } catch (e) {
      return res.status(500).json({ error: "Failed to serve image" });
    }
  });

app.post("/countries/refresh", async (req, res) => {
  try {
    const data = await axios.get(
      "https://restcountries.com/v2/all?fields=name,capital,region,population,flag,currencies"
    );
    let countries = data.data;

    let rateData = { rates: {} };
    try {
      const rate = await axios.get("https://open.er-api.com/v6/latest/USD", {
        timeout: 10000,
      });
      rateData = rate.data || { rates: {} };
    } catch (rateErr) {
      console.warn(
        "Rate fetch failed, proceeding without rates:",
        rateErr?.code || rateErr?.message || rateErr
      );
    }

    for (const country of countries) {
      if (
        country.currencies &&
        country.currencies[0] &&
        country.currencies[0].code
      ) {
        const code = country.currencies[0].code;
        const rate = rateData?.rates ? rateData.rates[code] : null;
        country["exchange_rate"] = typeof rate === "number" ? rate : null;
        if (country["exchange_rate"] && country["exchange_rate"] > 0) {
          country["estimated_gdp"] =
            Math.floor(Math.random() * 1000 + 1000) / country["exchange_rate"];
        } else {
          country["estimated_gdp"] = null;
        }
      } else {
        country["exchange_rate"] = null;
        country["estimated_gdp"] = null;
      }
    }

    // Persist to database using upsert on unique name
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();

      const insertSql = `
        INSERT INTO countries (
          name, capital, region, population, currency_code, exchange_rate, estimated_gdp, flag_url
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          capital = VALUES(capital),
          region = VALUES(region),
          population = VALUES(population),
          currency_code = VALUES(currency_code),
          exchange_rate = VALUES(exchange_rate),
          estimated_gdp = VALUES(estimated_gdp),
          flag_url = VALUES(flag_url)
      `;

      for (const c of countries) {
        const values = [
          c.name || null,
          c.capital || null,
          c.region || null,
          typeof c.population === "number" ? c.population : 0,
          c.currencies && c.currencies[0] ? c.currencies[0].code : null,
          typeof c.exchange_rate === "number" ? c.exchange_rate : null,
          typeof c.estimated_gdp === "number" ? c.estimated_gdp : null,
          c.flag ? String(c.flag).slice(0, 255) : null,
        ];
        await connection.query(insertSql, values);
      }

      // Update global status: last_refresh_timestamp
      await ensureStatusTable(connection);
      const nowIso = new Date().toISOString();
      const statusSql = `
        INSERT INTO app_status (status_key, status_value)
        VALUES ('last_refresh_timestamp', ?)
        ON DUPLICATE KEY UPDATE status_value = VALUES(status_value)
      `;
      await connection.query(statusSql, [nowIso]);

      await connection.commit();
    } catch (dbErr) {
      await connection.rollback();
      throw dbErr;
    } finally {
      connection.release();
    }

    // Generate refresh image (post-commit). Ignore failures.
    try {
      await generateRefreshImage();
    } catch (e) {
      console.warn("Image generation failed:", e?.message || e);
    }

    res
      .status(200)
      .json({
        status: "success",
        message: "Countries refreshed successfully.",
      });
  } catch (err) {
    res.status(503).json({ status: "error", message: "Service unavailable" });
    console.error(err);
  }
});

async function generateRefreshImage() {
  const { createCanvas } = await import("canvas");

  // Fetch stats from DB
  const connection = await pool.getConnection();
  let totalCountries = 0;
  let topCountries = [];
  let lastRefreshTs = new Date().toISOString();
  try {
    const [countRows] = await connection.query(
      "SELECT COUNT(*) AS total FROM countries"
    );
    totalCountries = countRows?.[0]?.total || 0;

    const [topRows] = await connection.query(
      "SELECT name, estimated_gdp FROM countries WHERE estimated_gdp IS NOT NULL ORDER BY estimated_gdp DESC LIMIT 5"
    );
    topCountries = Array.isArray(topRows) ? topRows : [];

    try {
      const [statusRows] = await connection.query(
        "SELECT status_value FROM app_status WHERE status_key = 'last_refresh_timestamp' LIMIT 1"
      );
      if (statusRows && statusRows[0] && statusRows[0].status_value) {
        lastRefreshTs = statusRows[0].status_value;
      }
    } catch {}
  } finally {
    connection.release();
  }

  const width = 900;
  const height = 360;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext("2d");

  // Background
  ctx.fillStyle = "#0b1220"; // dark blue
  ctx.fillRect(0, 0, width, height);

  // Title
  ctx.fillStyle = "#e5f0ff";
  ctx.font = "bold 30px Sans";
  ctx.fillText("Countries Summary", 28, 50);

  // Total countries
  ctx.fillStyle = "#9ecbff";
  ctx.font = "20px Sans";
  ctx.fillText(`Total countries: ${totalCountries}`, 28, 90);

  // Top 5 by estimated GDP
  ctx.fillStyle = "#cfe5ff";
  ctx.font = "bold 22px Sans";
  ctx.fillText("Top 5 by estimated GDP", 28, 130);

  ctx.font = "18px Sans";
  let y = 160;
  const lineHeight = 28;
  for (let i = 0; i < Math.min(5, topCountries.length); i++) {
    const row = topCountries[i];
    const name = row.name || "(unknown)";
    const gdp =  Number(row.estimated_gdp).toFixed(2);
    ctx.fillStyle = "#e5f0ff";
    ctx.fillText(`${i + 1}. ${name} - ${gdp}`, 40, y);
    y += lineHeight;
  }

  // Timestamp
  ctx.fillStyle = "#9ecbff";
  ctx.font = "16px Sans";
  ctx.fillText(`Last refresh: ${lastRefreshTs}`, 28, height - 30);

  // Save file
  try {
    const fs = await import("fs");
    const path = await import("path");
    const outDir = path.default.resolve(process.cwd(), "cache");
    if (!fs.default.existsSync(outDir)) {
      fs.default.mkdirSync(outDir, { recursive: true });
    }
    const outPath = path.default.join(outDir, "summary.png");
    fs.default.writeFileSync(outPath, canvas.toBuffer("image/png"));
  } catch {}
}

// Get single country by name (case-insensitive)
app.get("/countries/:name", async (req, res) => {
  try {
    const { name } = req.params;
    const connection = await pool.getConnection();
    try {
      const sql = `SELECT * FROM countries WHERE LOWER(name) = LOWER(?) LIMIT 1`;
      const [rows] = await connection.query(sql, [name]);
      if (!rows || rows.length === 0) {
        return res.status(404).json({ error: "Country not found" });
      }
      return res.json(rows[0]);
    } finally {
      connection.release();
    }
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Failed to fetch country" });
  }
});

// Delete country by name
app.delete("/countries/:name", async (req, res) => {
  try {
    const { name } = req.params;
    const connection = await pool.getConnection();
    try {
      const sql = `DELETE FROM countries WHERE LOWER(name) = LOWER(?)`;
      const [result] = await connection.query(sql, [name]);
      const affected = result?.affectedRows || 0;
      if (affected === 0) {
        return res.status(404).json({ error: "Country not found" });
      }
      return res.status(200).json({ message: "Country deleted" });
    } finally {
      connection.release();
    }
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Failed to delete country" });
  }
});

app.get("/countries", async (req, res) => {
    try {
      const { region, currency, sort } = req.query;
  
      const whereClauses = [];
      const params = [];
  
      if (region) {
        whereClauses.push("region = ?");
        params.push(region);
      }
  
      if (currency) {
        whereClauses.push("currency_code = ?");
        params.push(currency);
      }
  
      let orderBy = "ORDER BY name ASC";
      if (sort === "gdp_desc") {
        orderBy = "ORDER BY estimated_gdp DESC";
      } else if (sort === "population_asc") {
        orderBy = "ORDER BY population ASC";
      } else if (sort === "population_desc") {
        orderBy = "ORDER BY population DESC";
      }
  
      const whereSql = whereClauses.length
        ? `WHERE ${whereClauses.join(" AND ")}`
        : "";
      const sql = `SELECT * FROM countries ${whereSql} ${orderBy}`;
  
      const connection = await pool.getConnection();
      try {
        const [rows] = await connection.query(sql, params);
        return res.json(rows);
      } finally {
        connection.release();
      }
    } catch (err) {
      console.error(err);
      return res.status(500).json({ error: "Failed to fetch countries" });
    }
  });

// Status endpoint
app.get("/status", async (req, res) => {
  try {
    const connection = await pool.getConnection();
    try {
      const [countRows] = await connection.query(
        "SELECT COUNT(*) AS total_countries FROM countries"
      );
      let statusRows = [];
      try {
        [statusRows] = await connection.query(
          "SELECT status_value FROM app_status WHERE status_key = 'last_refresh_timestamp' LIMIT 1"
        );
      } catch (e) {
        if (e?.code !== "ER_NO_SUCH_TABLE") throw e;
      }

      const total = countRows?.[0]?.total_countries || 0;
      const lastRefresh = statusRows?.[0]?.status_value || null;

      return res.json({
        total_countries: total,
        last_refresh_timestamp: lastRefresh,
      });
    } finally {
      connection.release();
    }
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: "Failed to fetch status" });
  }
});

async function ensureStatusTable(connection) {
  const createSql = `
    CREATE TABLE IF NOT EXISTS app_status (
      id INT AUTO_INCREMENT PRIMARY KEY,
      status_key VARCHAR(100) NOT NULL UNIQUE,
      status_value VARCHAR(255)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `;
  await connection.query(createSql);
}

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: "Route not found" });
});



app.listen(PORT, () => {
  console.log(`Server listening on Port ${PORT}`);
});
