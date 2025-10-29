import mysql from 'mysql2/promise'
import dotenv from 'dotenv'

dotenv.config()

const DB_HOST = process.env.DB_HOST || 'localhost'
const DB_USER = process.env.DB_USER || 'root'
const DB_PASSWORD = process.env.DB_PASSWORD || ''
const DB_NAME = process.env.DB_NAME || 'hng_stage2_db'

async function createDatabase() {
    let connection
    try {
        // Connect to MySQL server without specifying a database
        connection = await mysql.createConnection({
            host: DB_HOST,
            user: DB_USER,
            password: DB_PASSWORD
        })

        console.log('Connected to MySQL server')

        // Create the database if it doesn't exist
        await connection.query(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\``)
        console.log(`Database '${DB_NAME}' created successfully or already exists`)

        await connection.end()
        console.log('Database setup completed!')
        process.exit(0)
    } catch (error) {
        console.error('Error setting up database:', error.message)
        if (connection) {
            await connection.end()
        }
        process.exit(1)
    }
}

createDatabase()

