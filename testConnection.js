const sql = require('mssql');

const config = {
    user: 'sa',
    password: 'Buenas123',
    server: 'localhost',
    database: 'Seguridad',
    port: 1433,
    options: {
        encrypt: false,
        trustServerCertificate: true
    }
};

async function test() {
    try {
        await sql.connect(config);
        console.log("✔ Conexión exitosa a SQL Server.");
        const result = await sql.query`SELECT GETDATE() AS FechaHora`;
        console.log("Resultado:", result.recordset[0]);
        sql.close();
    } catch (err) {
        console.error("❌ Error de conexión:", err.message);
    }
}

test();
