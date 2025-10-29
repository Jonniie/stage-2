import mysql from 'mysql2/promise'
import dotenv from 'dotenv'

dotenv.config()

const DB_HOST = process.env.DB_HOST || 'localhost'
const DB_USER = process.env.DB_USER || 'root'
const DB_PASSWORD = process.env.DB_PASSWORD || ''
const DB_NAME = process.env.DB_NAME || 'hng_stage2_db'

const CREATE_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS app_status (
  id INT AUTO_INCREMENT PRIMARY KEY,
  status_key VARCHAR(100) NOT NULL UNIQUE,
  status_value VARCHAR(255)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
`

async function createStatusTable() {
  let connection
  try {
    connection = await mysql.createConnection({
      host: DB_HOST,
      user: DB_USER,
      password: DB_PASSWORD,
      database: DB_NAME,
    })

    await connection.query(CREATE_TABLE_SQL)
    console.log('Table app_status created (or already exists).')
  } catch (error) {
    console.error('Failed to create app_status table:', error.message)
    process.exitCode = 1
  } finally {
    if (connection) {
      await connection.end()
    }
  }
}

createStatusTable()

