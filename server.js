const express = require('express');
const sql = require('mssql');
const bcrypt = require('bcrypt');
const path = require('path');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const session = require('express-session');
const PDFDocument = require('pdfkit');
require('dotenv').config();


const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: true }));

// Configuración de sesiones
app.use(session({
    secret: process.env.SESSION_SECRET || 'clave_secreta_segura',
    resave: false,
    saveUninitialized: false,
    cookie: {
        maxAge: 30 * 60 * 1000, 
        httpOnly: true,
        secure: false
    }
}));

// Cache-Control fuerte para evitar regresar con botón atrás
app.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
});

// Funciones de autorización
function requireLogin(req, res, next) {
    if (!req.session.username) {
        return res.redirect('/menu.html');
    }
    next();
}

function requireAdmin(req, res, next) {
    if (!req.session.username || req.session.rol !== 'Administrador') {
        return res.redirect('/');
    }
    next();
}

// Función de prueba para guardar compra
function guardarCompra() {
    const compra = {
        tipoCompra: "Contado",
        productos: [
            { id_producto: 1, cantidad: 10, precio_unitario: 50.00 },
            { id_producto: 2, cantidad: 5, precio_unitario: 100.00 }
        ]
    };

    fetch("/compras", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(compra)
    })
    .then(res => res.json())
    .then(data => console.log("Compra guardada:", data))
    .catch(err => console.error(err));
}

// Configuración para la base de datos en SmarterASP.NET
const config = {
    user: 'db_abf5d7_seguridad_admin',   // tu usuario en SmarterASP
    password: 'Buenas123$',              // tu contraseña (ojo con el $)
    server: 'SQL1002.site4now.net',      // servidor remoto
    database: 'db_abf5d7_seguridad',     // nombre exacto de la BD
    port: 1433,                          // puerto por defecto para SQL Server
    options: {
        encrypt: true,                   // necesario para conexión remota
        trustServerCertificate: true     // permite certificados no verificados
    }
};

// Crear el pool de conexión
const poolPromise = new sql.ConnectionPool(config)
    .connect()
    .then(pool => {
        console.log("✅ Conectado exitosamente a la BD Seguridad en SmarterASP.NET");
        return pool;
    })
    .catch(err => {
        console.error("❌ Error al conectar a la BD:", err);
        process.exit(1);
    });

module.exports = {
    sql, poolPromise
};


// Función para conectar a la DB Seguridad
async function conectarSeguridad() {
    try {
        return await sql.connect(config);
    } catch (err) {
        console.error("Error al conectar a la DB:", err);
        throw err;
    }
}

module.exports = { conectarSeguridad, sql };

// Transportador de correos
const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: 'benitoamodtmf@gmail.com',
        pass: 'vnvwuaqhtlmnlnbu'
    }
});

// Crear admin por defecto
async function createDefaultAdmin() {
    try {
        const pool = await sql.connect(config);
        const result = await pool.request().query("SELECT * FROM Usuario WHERE username = 'admin'");
        if (result.recordset.length === 0) {
            const hash = await bcrypt.hash('Admin@123', 10);
            const soundexCode = soundex('admin');
            await pool.request().query(`
                INSERT INTO Usuario 
                (username, email, password, soundex, rol, cambio_obligatorio, intentos, bloqueado, id_nivel)
                VALUES 
                ('admin', 'admin@farmacia.com', '${hash}', '${soundexCode}', 'Administrador', 0, 0, 0, 1)
            `);
            console.log("Usuario admin creado.");
        } else {
            console.log("Usuario admin ya existe.");
        }
        pool.close();
    } catch (err) {
        console.error("Error creando admin:", err.message);
    }
}

// Ruta: Logout
app.get('/logout', (req, res) => {
  req.session.destroy(err => {
    if (err) {
      return res.status(500).send("Error al cerrar sesión");
    }
    res.clearCookie('connect.sid');
    res.redirect('/menu.html');
  });
});

// LOGIN
app.post('/login', async (req, res) => {
    const { username, password } = req.body;
    try {
        const pool = await sql.connect(config);
        const result = await pool.request()
            .input('username', sql.VarChar, username)
            .query("SELECT username, password, rol, cambio_obligatorio, intentos, bloqueado, activo, id_nivel FROM Usuario WHERE username = @username");

        const user = result.recordset[0];
        if (!user) {
            pool.close();
            return res.json({ success: false, message: "Usuario no encontrado." });
        }

        if (user.bloqueado) {
            pool.close();
            return res.json({ success: false, message: "Usuario bloqueado." });
        }
        if (!user.activo) {
    pool.close();
    return res.json({ success: false, message: "Usuario inactivo. Comuníquese con el administrador." });
}


        const match = await bcrypt.compare(password, user.password);
        if (!match) {
            const intentosResult = await pool.request()
                .input('username', sql.VarChar, username)
                .query("UPDATE Usuario SET intentos = intentos + 1 OUTPUT inserted.intentos WHERE username = @username");

            const nuevosIntentos = intentosResult.recordset[0].intentos;

            if (nuevosIntentos >= 3) {
                await pool.request()
                    .input('username', sql.VarChar, username)
                    .query("UPDATE Usuario SET bloqueado = 1 WHERE username = @username");

                pool.close();
                return res.json({ success: false, message: "Usuario bloqueado por intentos fallidos." });
            }

            pool.close();
            return res.json({ success: false, message: "Contraseña incorrecta." });
        }

        if (user.cambio_obligatorio) {
            pool.close();
            return res.json({ success: false, message: "Debe cambiar la contraseña.", cambio: true });
        }

        req.session.username = username;
        req.session.rol = user.rol;

        await pool.request()
            .input('username', sql.VarChar, username)
            .query("UPDATE Usuario SET intentos = 0 WHERE username = @username");

        pool.close();
        res.json({ success: true, rol: user.rol, id_nivel: user.id_nivel });

    } catch (err) {
        console.error(" Error en login:", err.message);
        res.status(500).send("Error del servidor.");
    }
});

// Recuperar contraseña
app.post('/recover', async (req, res) => {
    const { email } = req.body;
    try {
        const pool = await sql.connect(config);
        const result = await pool.request()
            .input('email', sql.VarChar, email)
            .query("SELECT * FROM Usuario WHERE email = @email");

        if (result.recordset.length === 0)
            return res.json({ success: false, message: "Correo no encontrado." });

        const { username } = result.recordset[0];
        const token = crypto.randomBytes(20).toString('hex');

        await pool.request()
            .input('username', sql.VarChar, username)
            .input('token', sql.VarChar, token)
            .query("UPDATE Usuario SET token_recuperacion = @token WHERE username = @username");

        const link = `http://localhost:3000/resetpassword?token=${token}`;
        await transporter.sendMail({
            from: '"Recuperación" <benitoamodtmf@gmail.com>',
            to: email,
            subject: "Recuperar contraseña",
            html: `<p>Hola ${username},</p><p>Haz clic aquí para cambiar tu contraseña:</p><a href="${link}">${link}</a>`
        });

        res.json({ success: true, message: "Correo enviado." });

    } catch (err) {
        console.error("Error en recuperación:", err.message);
        res.status(500).send("Error del servidor.");
    }
});

// Cambiar contraseña
app.post('/new-password', async (req, res) => {
    const { username, newPassword } = req.body;
    const password = (newPassword ?? '').trim();

    if (!pwdRegex.test(password)) {
        return res.json({ success: false, message: "Contraseña no cumple los requisitos." });
    }

    try {
        const hash = await bcrypt.hash(password, 10);
        const pool = await sql.connect(config);
        await pool.request()
            .input('username', sql.VarChar, username)
            .input('password', sql.VarChar, hash)
            .query("UPDATE Usuario SET password = @password, cambio_obligatorio = 0 WHERE username = @username");
        pool.close();
        res.json({ success: true, message: "Contraseña actualizada." });
    } catch (err) {
        console.error("Error actualizando contraseña:", err.message);
        res.status(500).send("Error.");
    }
});

// Registrar usuario
app.post('/register', async (req, res) => {
    const { username, email, password, createdBy, rol } = req.body;
    const rawPassword = (password ?? '').trim();
    const pwdRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
if (!pwdRegex.test(rawPassword)) {
    return res.json({ success: false, message: "Contraseña no válida. Debe tener al menos 8 caracteres, incluyendo mayúsculas, minúsculas y números." });
}
 
    let pool;
    try {
        pool = await sql.connect(config);

        const creator = await pool.request()
            .input('createdBy', sql.VarChar, createdBy)
            .query("SELECT rol FROM Usuario WHERE username = @createdBy");

        if (creator.recordset[0]?.rol !== 'Administrador') {
            return res.json({ success: false, message: "Solo administradores pueden registrar usuarios." });
        }

        const exists = await pool.request()
            .input('username', sql.VarChar, username)
            .query("SELECT 1 FROM Usuario WHERE username = @username");

        if (exists.recordset.length > 0) {
            return res.json({ success: false, message: "Usuario ya existe." });
        }

        const hash = await bcrypt.hash(rawPassword, 10);
        const rolFinal = ['Administrador', 'Supervisor', 'Usuario'].includes(rol) ? rol : 'Usuario';
        const token = crypto.randomBytes(20).toString('hex');

        await pool.request()
            .input('username', sql.VarChar, username)
            .input('email', sql.VarChar, email)
            .input('password', sql.VarChar, hash)
            .input('rol', sql.VarChar, rolFinal)
            .input('token', sql.VarChar, token)
           .query(`
    INSERT INTO Usuario 
    (username, email, password, soundex, rol, cambio_obligatorio, intentos, bloqueado, id_nivel, token_recuperacion, activo)
    VALUES (@username, @email, @password, SOUNDEX(@username), @rol, 1, 0, 0, 2, @token, 1)
`);


        const link = `http://localhost:3000/resetpassword?token=${token}`;
        await transporter.sendMail({
            from: '"Sistema Seguridad" <benitoamodtmf@gmail.com>',
            to: email,
            subject: "Cambiar contraseña obligatoria",
            html: `<p>Hola ${username},</p><p>Haz clic en el siguiente enlace para cambiar tu contraseña:</p><a href="${link}">${link}</a>`
        });

        res.json({ success: true, message: "Usuario registrado y correo enviado." });

    } catch (err) {
        console.error("Error en registro:", err.message);
        res.status(500).send("Error al registrar.");
    } finally {
        if (pool) pool.close();
    }
});


// CRUD usuarios
app.get('/usuarios', async (req, res) => {
    try {
        const pool = await sql.connect(config);
        const result = await pool.request().query("SELECT username, rol, bloqueado, activo FROM Usuario");
        pool.close();
        res.json(result.recordset);
    } catch (err) {
        res.status(500).send("Error al obtener usuarios.");
    }
});

app.post('/cambiarRol', async (req, res) => {
    const { username, rol } = req.body;
    try {
        const pool = await sql.connect(config);
        await pool.request()
            .input('username', sql.VarChar, username)
            .input('rol', sql.VarChar, rol)
            .query("UPDATE Usuario SET rol = @rol WHERE username = @username");
        pool.close();
        res.json({ success: true });
    } catch (err) {
        res.status(500).send("Error al cambiar rol.");
    }
});

app.post('/bloquear', async (req, res) => {
    const { username, bloquear } = req.body;
    try {
        const pool = await sql.connect(config);
        await pool.request()
            .input('username', sql.VarChar, username)
            .input('bloqueado', sql.Bit, bloquear)
            .query("UPDATE Usuario SET bloqueado = @bloqueado WHERE username = @username");
        pool.close();
        res.json({ success: true });
    } catch (err) {
        res.status(500).send("Error bloqueando usuario.");
    }
});

// Cambiar estado activo/inactivo de usuario
app.post('/cambiarEstadoUsuario', async (req, res) => {
    const { username, activo } = req.body;
    try {
        const pool = await sql.connect(config);
        await pool.request()
            .input('username', sql.VarChar, username)
            .input('activo', sql.Bit, activo)
            .query("UPDATE Usuario SET activo = @activo WHERE username = @username");
        pool.close();
        res.json({ success: true });
    } catch (err) {
        console.error("Error al cambiar estado:", err);
        res.status(500).send("Error al cambiar estado del usuario.");
    }
});


app.post('/resetpassword', async (req, res) => {
    const { token, newPassword } = req.body;
    const regex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[\W_]).{8,12}$/;
    if (!regex.test(newPassword))
        return res.json({ success: false, message: "Contraseña no válida." });

    try {
        const pool = await sql.connect(config);
        const result = await pool.request()
            .input('token', sql.VarChar, token)
            .query("SELECT * FROM Usuario WHERE token_recuperacion = @token");

        if (result.recordset.length === 0)
            return res.json({ success: false, message: "Token inválido o expirado." });

        const username = result.recordset[0].username;
        const hash = await bcrypt.hash(newPassword, 10);

        await pool.request()
            .input('username', sql.VarChar, username)
            .input('password', sql.VarChar, hash)
            .query("UPDATE Usuario SET password = @password, cambio_obligatorio = 0, token_recuperacion = NULL WHERE username = @username");

        res.json({ success: true, message: "Contraseña cambiada." });

    } catch (err) {
        console.error("Error al cambiar contraseña:", err.message);
        res.status(500).send("Error.");
    }
});

app.post('/api/ventas', async (req, res) => {
  const { id_cliente, cliente, id_tipo_venta, id_caja, id_sucursal, total, carrito, id_tipo_pago } = req.body;

  if ((!id_cliente && !cliente) || !id_tipo_venta || !Array.isArray(carrito) || carrito.length === 0 || !total) {
    return res.status(400).json({ success: false, message: 'Datos incompletos.' });
  }

  const pool = await poolPromise;
  const transaction = new sql.Transaction(pool);

  try {
    await transaction.begin();

    // Determinar cliente (Consumidor final si no se manda id_cliente)
    let finalClienteId = id_cliente;
    if (!finalClienteId) {
      const tipoRes = await new sql.Request(transaction)
        .input('desc', sql.VarChar, 'Consumidor final')
        .query(`SELECT id_tipo_cliente FROM TipoCliente WHERE descripcion = @desc`);

      let tipoClienteId = tipoRes.recordset[0]?.id_tipo_cliente;
      if (!tipoClienteId) {
        const insertTipo = await new sql.Request(transaction)
          .input('desc', sql.VarChar, 'Consumidor final')
          .query(`INSERT INTO TipoCliente (descripcion) OUTPUT INSERTED.id_tipo_cliente VALUES (@desc)`);
        tipoClienteId = insertTipo.recordset[0].id_tipo_cliente;
      }

      const insertCliente = await new sql.Request(transaction)
        .input('idTipo', sql.Int, tipoClienteId)
        .input('nombre', sql.VarChar, cliente || 'Consumidor final')
        .input('telefono', sql.VarChar, '')
        .input('direccion', sql.VarChar, '')
        .query(`INSERT INTO Cliente (id_tipo_cliente, nombre, telefono, direccion)
                OUTPUT INSERTED.id_cliente
                VALUES (@idTipo, @nombre, @telefono, @direccion)`);

      finalClienteId = insertCliente.recordset[0].id_cliente;
    }

    // Determinar caja y sucursal activas
    let finalCajaId = id_caja;
    let finalSucursalId = id_sucursal;

    if (!finalCajaId) {
      const cajaRes = await new sql.Request(transaction)
        .query(`SELECT TOP 1 id_caja, id_sucursal FROM Caja WHERE fecha_cierre IS NULL ORDER BY id_caja DESC`);
      if (cajaRes.recordset.length === 0) throw new Error("No hay caja abierta");
      finalCajaId = cajaRes.recordset[0].id_caja;
      if (!finalSucursalId) finalSucursalId = cajaRes.recordset[0].id_sucursal;
    }

    // Crear la venta
    const ventaInsert = await new sql.Request(transaction)
      .input('idCliente', sql.Int, finalClienteId)
      .input('idTipoVenta', sql.Int, id_tipo_venta)
      .input('idCaja', sql.Int, finalCajaId)
      .input('total', sql.Decimal(10, 2), total)
      .query(`
        INSERT INTO Venta (id_cliente, id_tipo_venta, id_caja, total, fecha)
        OUTPUT INSERTED.id_venta
        VALUES (@idCliente, @idTipoVenta, @idCaja, @total, GETDATE())
      `);

    const idVenta = ventaInsert.recordset[0].id_venta;

    // Procesar productos (FEFO y DetalleVenta con lote)
    for (const item of carrito) {
      const idProducto = parseInt(item.id, 10);
      const cantidad = parseInt(item.cantidad, 10);
      const precio = parseFloat(item.precio);
      const subtotal = parseFloat(item.subtotal);

      if (!idProducto || cantidad <= 0) throw new Error(`Producto inválido: ${idProducto}`);

      // Aplicar FEFO
      let restante = cantidad;
      const lotesRes = await new sql.Request(transaction)
        .input('idProd', sql.Int, idProducto)
        .query(`
          SELECT id_lote, cantidad, fecha_vencimiento
          FROM lote
          WHERE id_producto = @idProd AND cantidad > 0
          ORDER BY fecha_vencimiento ASC
        `);

      for (const lote of lotesRes.recordset) {
        if (restante <= 0) break;

        const aDescontar = Math.min(restante, lote.cantidad);

        // 🔹 Insertar detalle por lote
        await new sql.Request(transaction)
          .input('idVenta', sql.Int, idVenta)
          .input('idProd', sql.Int, idProducto)
          .input('idLote', sql.Int, lote.id_lote)
          .input('cantidad', sql.Int, aDescontar)
          .input('precio', sql.Decimal(10, 2), precio)
          .input('subtotal', sql.Decimal(10, 2), precio * aDescontar)
          .query(`
            INSERT INTO DetalleVenta (id_venta, id_producto, id_lote, cantidad, precio_unitario, subtotal)
            VALUES (@idVenta, @idProd, @idLote, @cantidad, @precio, @subtotal)
          `);

        // Actualizar cantidad en lote
        await new sql.Request(transaction)
          .input('idLote', sql.Int, lote.id_lote)
          .input('cantidad', sql.Int, aDescontar)
          .query(`UPDATE lote SET cantidad = cantidad - @cantidad WHERE id_lote = @idLote`);

        restante -= aDescontar;
      }

      if (restante > 0)
        throw new Error(`Stock insuficiente para producto ${idProducto}. Faltan ${restante}`);

      // Actualizar stock general
      await new sql.Request(transaction)
        .input('idProd', sql.Int, idProducto)
        .input('idSuc', sql.Int, finalSucursalId)
        .input('cantidad', sql.Int, cantidad)
        .query(`UPDATE producto_sucursal SET cantidad = cantidad - @cantidad WHERE id_producto = @idProd AND id_sucursal = @idSuc`);
    }

    // Registrar pago
    if (id_tipo_pago) {
      await new sql.Request(transaction)
        .input('idVenta', sql.Int, idVenta)
        .input('idTipoPago', sql.Int, id_tipo_pago)
        .input('monto', sql.Decimal(10, 2), total)
        .query(`INSERT INTO PagoVenta (id_venta, id_tipo_pago, monto) VALUES (@idVenta, @idTipoPago, @monto)`);
    }

    await transaction.commit();
    res.json({ success: true, message: "✅ Venta registrada correctamente con lotes FEFO", idVenta });

  } catch (err) {
    await transaction.rollback();
    console.error("❌ Error registrando venta:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});


// Abrir caja
app.post('/caja/apertura', async (req, res) => {
  const { id_sucursal, saldo_inicial } = req.body;

  if (!id_sucursal || saldo_inicial == null) {
    return res.status(400).json({ success: false, message: "Debe enviar id_sucursal y saldo_inicial" });
  }

  try {
    const pool = await poolPromise;

    // Verificar si ya existe una caja abierta en esa sucursal
    const abierta = await pool.request()
      .input("id_suc", sql.Int, id_sucursal)
      .query("SELECT TOP 1 * FROM Caja WHERE id_sucursal = @id_suc AND fecha_cierre IS NULL");

    if (abierta.recordset.length > 0) {
      return res.status(400).json({ success: false, message: "Ya existe una caja abierta en esta sucursal" });
    }

    // Abrir caja
    const result = await pool.request()
      .input("id_suc", sql.Int, id_sucursal)
      .input("saldo", sql.Decimal(10, 2), saldo_inicial)
      .query(`
        INSERT INTO Caja (id_sucursal, fecha_apertura, saldo_inicial)
        OUTPUT INSERTED.id_caja
        VALUES (@id_suc, GETDATE(), @saldo)
      `);

    res.json({ success: true, message: "Caja abierta correctamente", id_caja: result.recordset[0].id_caja });
  } catch (err) {
    console.error("Error al abrir caja:", err);
    res.status(500).json({ success: false, message: "Error al abrir caja", error: err.message });
  }
});

// Cerrar caja
app.post('/caja/cierre', async (req, res) => {
  const { id_caja, saldo_final } = req.body;

  if (!id_caja || saldo_final == null) {
    return res.status(400).json({ success: false, message: "Debe enviar id_caja y saldo_final" });
  }

  try {
    const pool = await poolPromise;

    const result = await pool.request()
      .input("idCaja", sql.Int, id_caja)
      .input("saldo", sql.Decimal(10, 2), saldo_final)
      .query(`
        UPDATE Caja
        SET fecha_cierre = GETDATE(), saldo_final = @saldo
        WHERE id_caja = @idCaja AND fecha_cierre IS NULL
      `);

    if (result.rowsAffected[0] === 0) {
      return res.status(400).json({ success: false, message: "Caja no encontrada o ya cerrada" });
    }

    res.json({ success: true, message: "Caja cerrada correctamente" });
  } catch (err) {
    console.error("Error al cerrar caja:", err);
    res.status(500).json({ success: false, message: "Error al cerrar caja", error: err.message });
  }
});


// ✅ Guardar compra completa con control de stock (actualiza o crea lote)
app.post("/compras", async (req, res) => {
  const { tipoCompra, productos } = req.body;

  if (!tipoCompra || !productos || productos.length === 0) {
    return res.status(400).json({ error: "Faltan datos de compra o productos" });
  }

  let pool;
  try {
    pool = await sql.connect(config);

    // 🔹 Verificar o insertar tipo de compra
    let result = await pool.request()
      .input("descripcion", sql.VarChar(100), tipoCompra)
      .query(`
        IF NOT EXISTS (SELECT 1 FROM tipo_compra WHERE descripcion = @descripcion)
          INSERT INTO tipo_compra (descripcion) VALUES (@descripcion);
        SELECT id_tipo_compra FROM tipo_compra WHERE descripcion = @descripcion;
      `);

    const idTipoCompra = result.recordset[0].id_tipo_compra;

    // 🔹 Calcular total de la compra
    const totalCompra = productos.reduce(
      (acc, p) => acc + (p.cantidad * p.precio_unitario),
      0
    );

    // 🔹 Insertar en tabla compra (encabezado)
    result = await pool.request()
      .input("idTipo", sql.Int, idTipoCompra)
      .input("total", sql.Decimal(10, 2), totalCompra)
      .query(`
        INSERT INTO compra (id_tipo_compra, fecha_compra, total)
        VALUES (@idTipo, GETDATE(), @total);
        SELECT SCOPE_IDENTITY() AS idCompra;
      `);

    const idCompra = result.recordset[0].idCompra;

    // 🔹 Insertar detalle y actualizar stock
    for (let p of productos) {
      // Insertar detalle de compra
      await pool.request()
        .input("idCompra", sql.Int, idCompra)
        .input("idProducto", sql.Int, p.id_producto)
        .input("cantidad", sql.Int, p.cantidad)
        .input("precioUnit", sql.Decimal(10, 2), p.precio_unitario)
        .query(`
          INSERT INTO detalle_compra (id_compra, id_producto, cantidad, precio_unitario)
          VALUES (@idCompra, @idProducto, @cantidad, @precioUnit)
        `);

      // 🔸 Verificar si el lote ya existe
      const loteExistente = await pool.request()
        .input("idProducto", sql.Int, p.id_producto)
        .input("lote", sql.VarChar(50), p.lote || "")
        .query(`
          SELECT id_lote, cantidad 
          FROM lote 
          WHERE id_producto = @idProducto 
            AND lote = @lote
        `);

      if (loteExistente.recordset.length > 0) {
        // ✅ Si ya existe → sumar cantidad
        await pool.request()
          .input("idLote", sql.Int, loteExistente.recordset[0].id_lote)
          .input("cantidad", sql.Int, p.cantidad)
          .query(`
            UPDATE lote
            SET cantidad = cantidad + @cantidad
            WHERE id_lote = @idLote
          `);
      } else {
        // 🆕 Si no existe → crear nuevo lote
        const loteGenerado =
          p.lote && p.lote.trim() !== ""
            ? p.lote.trim()
            : `AUTO-${Date.now()}-${p.id_producto}`;

        await pool.request()
          .input("idProducto", sql.Int, p.id_producto)
          .input("fechaIngreso", sql.Date, p.fecha_compra || new Date())
          .input("fechaVencimiento", sql.Date, p.fecha_vencimiento || null)
          .input("cantidad", sql.Int, p.cantidad)
          .input("lote", sql.VarChar(50), loteGenerado)
          .input("numero_lote", sql.VarChar(50), loteGenerado)
          .query(`
            INSERT INTO lote (id_producto, fecha_ingreso, fecha_vencimiento, cantidad, lote, numero_lote)
            VALUES (@idProducto, @fechaIngreso, @fechaVencimiento, @cantidad, @lote, @numero_lote)
          `);
      }

      // 💰 Calcular y actualizar precio de venta con ganancia (si aplica)
      if (p.porcentaje_ganancia && p.precio_unitario) {
        const precioVenta = p.precio_unitario * (1 + p.porcentaje_ganancia / 100);

        await pool.request()
          .input("idProducto", sql.Int, p.id_producto)
          .input("precioVenta", sql.Decimal(10, 2), precioVenta)
          .query(`
            UPDATE producto
            SET precio = @precioVenta
            WHERE id_producto = @idProducto
          `);
      }
    }

    res.json({
      mensaje: "Compra guardada correctamente y stock actualizado ✅",
      idCompra,
    });
  } catch (err) {
    console.error("❌ Error al registrar compra:", err);
    res.status(500).json({ error: err.message });
  } finally {
    if (pool) pool.close();
  }
});


// Endpoint para obtener productos con precio desde última compra
app.get('/productos', async (req, res) => {
  const { q } = req.query;

  try {
    const pool = await sql.connect(config);
    let result;

    if (q) {
      result = await pool.request()
        .input('q', sql.VarChar, `%${q}%`)
        .query(`
          SELECT TOP 20 
            p.id_producto, 
            p.nombre, 
            ISNULL(dc.precio_unitario, 0) AS precio
          FROM producto p
          OUTER APPLY (
            SELECT TOP 1 d.precio_unitario
            FROM detalle_compra d
            WHERE d.id_producto = p.id_producto
            ORDER BY d.id_compra DESC
          ) dc
          WHERE p.nombre LIKE @q
          ORDER BY p.nombre
        `);

      res.json(result.recordset);
    } else {
      res.json([]);
    }

  } catch (err) {
    console.error("Error en búsqueda de productos:", err);
    res.status(500).json({ error: "Error al buscar productos" });
  }
});


// Endpoint simple para selects de productos con precio
// ✅ Endpoint para obtener productos con su precio de venta (ya incluye la ganancia)
app.get('/api/productos/select', async (req, res) => {
  try {
    const pool = await poolPromise;
    const result = await pool.request().query(`
      SELECT 
        id_producto,
        nombre,
        precio AS precio_venta
      FROM producto
      WHERE precio IS NOT NULL
    `);
    res.json(result.recordset);
  } catch (err) {
    console.error('Error al obtener productos:', err);
    res.status(500).json({ error: 'Error al obtener productos' });
  }
});



app.get('/productos/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const pool = await sql.connect(config);
    const result = await pool.request()
      .input('id', sql.Int, id)
      .query("SELECT * FROM producto WHERE id_producto = @id");

    if (result.recordset.length === 0) {
      return res.status(404).json({ success: false, message: "Producto no encontrado." });
    }
    res.json(result.recordset[0]);
  } catch (err) {
    console.error("Error al obtener producto:", err);
    res.status(500).json({ success: false, message: "Error al obtener producto." });
  }
});

app.put('/productos/:id', async (req, res) => {
  const { id } = req.params;
  const { nombre, descripcion, precio, id_empresa, id_depto, id_presentacion, id_estanteria } = req.body;

  if (!id || !nombre || !precio || !id_empresa || !id_depto || !id_presentacion || !id_estanteria) {
    return res.status(400).json({ success: false, message: "Faltan campos obligatorios." });
  }

  try {
    const pool = await sql.connect(config);
    await pool.request()
      .input('id', sql.Int, id)
      .input('nombre', sql.VarChar, nombre)
      .input('descripcion', sql.VarChar, descripcion)
      .input('precio', sql.Decimal(10,2), precio)
      .input('id_empresa', sql.Int, id_empresa)
      .input('id_depto', sql.Int, id_depto)
      .input('id_presentacion', sql.Int, id_presentacion)
      .input('id_estanteria', sql.Int, id_estanteria)
      .query(`
        UPDATE producto
        SET nombre = @nombre,
            descripcion = @descripcion,
            precio = @precio,
            id_empresa = @id_empresa,
            id_depto = @id_depto,
            id_presentacion = @id_presentacion,
            id_estanteria = @id_estanteria
        WHERE id_producto = @id
      `);

    res.json({ success: true, message: "Producto actualizado correctamente." });
  } catch (err) {
    console.error("❌ Error al actualizar producto:", err);
    res.status(500).json({ success: false, message: "Error al actualizar producto." });
  }
});

app.delete('/productos/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const pool = await sql.connect(config);
    await pool.request()
      .input('id', sql.Int, id)
      .query("DELETE FROM producto WHERE id_producto = @id");

    res.json({ success: true, message: "Producto eliminado correctamente." });
  } catch (err) {
    console.error("❌ Error al eliminar producto:", err);
    res.status(500).json({ success: false, message: "Error al eliminar producto." });
  }
});


// Guardar producto
// Guardar producto (solo nombre y descripción)
app.post('/guardar-producto', async (req, res) => {
    const { nombre, descripcion } = req.body;

    if (!nombre || !descripcion) {
        return res.status(400).json({ success: false, message: "Faltan campos obligatorios (nombre y descripción)." });
    }

    let pool;
    try {
        pool = await sql.connect(config);

        await pool.request()
            .input('nombre', sql.VarChar, nombre)
            .input('descripcion', sql.VarChar, descripcion)
            .query(`
                INSERT INTO producto (nombre, descripcion)
                VALUES (@nombre, @descripcion)
            `);

        res.json({ success: true, message: "Producto registrado correctamente." });
    } catch (err) {
        console.error("Error al registrar producto:", err.message);
        res.status(500).json({ success: false, message: "Error al registrar producto." });
    } finally {
        if (pool) pool.close();
    }
});

// Presentaciones
app.get("/api/presentaciones", async (req, res) => {
  try {
    const pool = await poolPromise;
    const result = await pool.request()
      .query("SELECT id_presentacion, descripcion FROM presentacion");
    res.json(result.recordset);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error al obtener presentaciones" });
  }
});

// Departamentos
app.get("/api/departamentos", async (req, res) => {
  try {
    const pool = await poolPromise;
    const result = await pool.request()
      .query("SELECT id_depto, nombre FROM depto");
    res.json(result.recordset);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error al obtener departamentos" });
  }
});

// Empresas
app.get("/api/empresas", async (req, res) => {
  try {
    const pool = await poolPromise;
    const result = await pool.request()
      .query("SELECT id_empresa, nombre FROM empresa");
    res.json(result.recordset);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error al obtener empresas" });
  }
});

// Estanterías
app.get("/api/estanterias", async (req, res) => {
  try {
    const pool = await poolPromise;
    const result = await pool.request()
      .query("SELECT id_estanteria, ubicacion FROM estanteria");
    res.json(result.recordset);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Error al obtener estanterías" });
  }
});

// GET compras por fecha (default: hoy) - VERSIÓN FINAL
app.get('/api/compras', async (req, res) => {
  const { fecha } = req.query;

  try {
    const pool = await poolPromise;
    const request = pool.request();
    let query;

    // SOLUCIÓN: Usamos OUTER APPLY para evitar la duplicación de filas por la tabla 'lote'.
    // Esto asegura que solo se traiga el lote más reciente asociado a un producto.
    const baseQuery = `
      SELECT 
        c.id_compra,
        dc.id_detalle_compra AS id_detalle,
        p.id_producto,
        p.nombre AS producto,
        ISNULL(pres.descripcion, 'N/A') AS presentacion,
        dc.cantidad,
        dc.precio_unitario AS precio,
        c.fecha_compra AS fecha,
        c.total,
        lote_info.fecha_vencimiento AS vencimiento,
        lote_info.lote
      FROM detalle_compra dc
      JOIN compra c ON dc.id_compra = c.id_compra
      JOIN producto p ON dc.id_producto = p.id_producto
      LEFT JOIN presentacion pres ON p.id_presentacion = pres.id_presentacion
      OUTER APPLY (
          SELECT TOP 1 *
          FROM lote l
          WHERE l.id_producto = p.id_producto
          ORDER BY l.id_lote DESC
      ) AS lote_info
    `;

    if (fecha) {
      request.input('fechaParam', sql.Date, fecha);
      query = `${baseQuery} WHERE CAST(c.fecha_compra AS DATE) = @fechaParam ORDER BY c.id_compra DESC`;
    } else {
      query = `${baseQuery} WHERE CAST(c.fecha_compra AS DATE) = CAST(GETDATE() AS DATE) ORDER BY c.id_compra DESC`;
    }

    const result = await request.query(query);
    res.json(result.recordset);

  } catch (err) {
    console.error("Error grave en el endpoint /api/compras:", err);
    res.status(500).json({ error: "Error al obtener las compras. Revisa la consola del servidor." });
  }
});
// PUT editar compra
app.put('/api/compras/:id', async (req, res) => {
  const idCompra = parseInt(req.params.id, 10);
  const { id_producto, cantidad, precio_unitario, fecha, vencimiento, lote } = req.body;

  try {
    const pool = await poolPromise;

    //  Actualizar la tabla compra
    await pool.request()
      .input('idCompra', sql.Int, idCompra)
      .input('fecha', sql.Date, fecha)
      .query(`
        UPDATE compra
        SET fecha_compra = @fecha
        WHERE id_compra = @idCompra
      `);

    //  Actualizar el detalle de la compra
    await pool.request()
      .input('idCompra', sql.Int, idCompra)
      .input('idProducto', sql.Int, id_producto)
      .input('cantidad', sql.Int, cantidad)
      .input('precio', sql.Decimal(10, 2), precio_unitario)
      .query(`
        UPDATE detalle_compra
        SET id_producto = @idProducto,
            cantidad = @cantidad,
            precio_unitario = @precio
        WHERE id_compra = @idCompra
      `);

    //  Actualizar lote (si aplica)
    await pool.request()
      .input('idProducto', sql.Int, id_producto)
      .input('fechaIngreso', sql.Date, fecha)
      .input('fechaVencimiento', sql.Date, vencimiento || null)
      .input('cantidad', sql.Int, cantidad)
      .input('lote', sql.VarChar(50), lote || null)
      .query(`
        UPDATE lote
        SET fecha_ingreso = @fechaIngreso,
            fecha_vencimiento = @fechaVencimiento,
            cantidad = @cantidad,
            lote = @lote
        WHERE id_producto = @idProducto
      `);

    res.json({ success: true, message: "Compra actualizada correctamente" });
  } catch (err) {
    console.error("❌ Error en PUT /api/compras/:id:", err);
    res.status(500).json({ error: err.message });
  }
});
// DELETE compra
app.delete('/api/compras/:id', async (req, res) => {
  const idCompra = parseInt(req.params.id, 10);
  let pool;
  try {
    pool = await poolPromise;

    await pool.request()
      .input('idCompra', sql.Int, idCompra)
      .query("DELETE FROM detalle_compra WHERE id_compra = @idCompra");

    await pool.request()
      .input('idCompra', sql.Int, idCompra)
      .query("DELETE FROM compra WHERE id_compra = @idCompra");

    res.json({ success: true, message: "Compra y sus detalles eliminados" });
  } catch (err) {
    console.error("❌ Error al eliminar compra:", err);
    res.status(500).json({ success: false, error: err.message });
  } 
});
app.get('/formasPago', async (req, res) => {
    try {
        await sql.connect(config);
        const result = await sql.query`SELECT id_forma_pago, descripcion FROM FormaPago ORDER BY descripcion`;
        res.json(result.recordset);
    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, message: 'Error al cargar formas de pago' });
    }
});

// Endpoint para autorización de admin
app.post('/api/admin/login', async (req, res) => {
  try {
    const { usuario, contrasena, username, password } = req.body;
    const userInput = (usuario || username || '').toString().trim();
    const passInput = (contrasena || password || '').toString();

    if (!userInput || !passInput) {
      return res.status(400).json({ success: false, message: "Falta usuario o contraseña" });
    }

    const pool = await poolPromise;

    // Buscar usuario por username (ajusta si usas email u otra columna)
    const result = await pool.request()
      .input('username', sql.VarChar, userInput)
      .query('SELECT id_usuario, username, password, rol FROM Usuario WHERE username = @username');

    if (!result.recordset || result.recordset.length === 0) {
      return res.json({ success: false, message: "Usuario no encontrado" });
    }

    const user = result.recordset[0];

    // Verificar rol
    if (!user.rol || user.rol.toLowerCase() !== 'administrador') {
      return res.json({ success: false, message: "Usuario no es administrador" });
    }

    const dbPass = user.password || '';
    const esBcrypt = dbPass.startsWith('$2a$') || dbPass.startsWith('$2b$') || dbPass.startsWith('$2y$');

    let match = false;
    if (esBcrypt) {
      match = await bcrypt.compare(passInput, dbPass);
    } else {
      match = (passInput === dbPass);
    }

    if (!match) {
      return res.json({ success: false, message: "Credenciales inválidas" });
    }

    return res.json({ success: true, message: "Autorización correcta", username: user.username });

  } catch (err) {
    console.error("Error /api/admin/login:", err);
    return res.status(500).json({ success: false, message: "Error servidor", error: err.message });
  }
});

app.post('/api/ventas', async (req, res) => {
  console.log("📦 Datos recibidos en /api/ventas:", req.body);
  const { cliente, id_tipo_venta, id_tipo_pago, carrito, total, id_caja, id_sucursal } = req.body;
});


// Productos para ventas (con búsqueda por nombre)
app.get('/api/productos/ventas', async (req, res) => {
  const { q } = req.query; // texto del buscador

  try {
    const pool = await sql.connect(config);
    let result;

    if (q && q.trim().length > 0) {
      result = await pool.request()
        .input('q', sql.VarChar, `%${q}%`)
        .query(`
          SELECT TOP 20 p.id_producto, p.nombre, p.precio
          FROM producto p
          WHERE p.nombre LIKE @q
          ORDER BY p.nombre
        `);
    } else {
      // Si no hay búsqueda, no devolvemos nada (o puedes limitar a los primeros 10)
      result = await pool.request().query(`
        SELECT TOP 10 p.id_producto, p.nombre, p.precio
        FROM producto p
        ORDER BY p.nombre
      `);
    }

    res.json(result.recordset);
  } catch (err) {
    console.error("Error cargando productos para ventas:", err);
    res.status(500).json({ error: "Error cargando productos" });
  }
});



// Obtener caja abierta por sucursal (si existe)
app.get('/api/caja/actual', async (req, res) => {
  const idSucursal = parseInt(req.query.sucursal || '1', 10);
  try {
    const pool = await poolPromise;
    const result = await pool.request()
      .input('id_sucursal', sql.Int, idSucursal)
      .query(`
        SELECT TOP 1 * FROM Caja
        WHERE id_sucursal = @id_sucursal AND fecha_cierre IS NULL
        ORDER BY fecha_apertura DESC
      `);

    if (result.recordset.length === 0) {
      return res.json({ abierta: false });
    }

    const caja = result.recordset[0];
    const ventasRes = await pool.request()
      .input('id_caja', sql.Int, caja.id_caja)
      .query(`SELECT ISNULL(SUM(total), 0) AS total_ventas FROM Venta WHERE id_caja = @id_caja`);

    caja.total_ventas = ventasRes.recordset[0].total_ventas;
    res.json({ abierta: true, caja });
  } catch (err) {
    console.error("Error obtener caja actual:", err);
    res.status(500).json({ error: err.message });
  }
});

// Apertura de caja
app.post('/api/caja/apertura', async (req, res) => {
  const { id_sucursal = 1, saldo_inicial } = req.body;
  if (saldo_inicial == null || isNaN(Number(saldo_inicial))) {
    return res.status(400).json({ success: false, message: "Saldo inicial inválido" });
  }
  try {
    const pool = await poolPromise;
    const existe = await pool.request()
      .input('id_sucursal', sql.Int, id_sucursal)
      .query(`SELECT 1 FROM Caja WHERE id_sucursal = @id_sucursal AND fecha_cierre IS NULL`);

    if (existe.recordset.length > 0) {
      return res.json({ success: false, message: "Ya existe una caja abierta para esta sucursal" });
    }

    const insert = await pool.request()
  .input('id_sucursal', sql.Int, id_sucursal)
  .input('saldo_inicial', sql.Decimal(10,2), saldo_inicial)
  .query(`
    INSERT INTO Caja (id_sucursal, fecha_apertura, saldo_inicial)
    OUTPUT INSERTED.id_caja
    VALUES (@id_sucursal, DATEADD(HOUR, -6, SYSDATETIMEOFFSET()), @saldo_inicial)
  `);


    const idCaja = insert.recordset[0].id_caja;
    res.json({ success: true, message: "Caja abierta", id_caja: idCaja });
  } catch (err) {
    console.error("Error apertura caja:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// Cierre de caja
app.post('/api/caja/cierre', async (req, res) => {
  const { id_caja, saldo_final } = req.body;
  if (!id_caja || saldo_final == null || isNaN(Number(saldo_final))) {
    return res.status(400).json({ success: false, message: "Datos inválidos para cierre" });
  }

  try {
    const pool = await poolPromise;

    // Verificar que la caja exista y esté abierta
    const cajaRes = await pool.request()
      .input('id_caja', sql.Int, id_caja)
      .query(`SELECT * FROM Caja WHERE id_caja = @id_caja AND fecha_cierre IS NULL`);

    if (cajaRes.recordset.length === 0) {
      return res.json({ success: false, message: "Caja no encontrada o ya cerrada" });
    }

    // Calcular total de ventas registradas en la caja
    const ventasRes = await pool.request()
      .input('id_caja', sql.Int, id_caja)
      .query(`SELECT ISNULL(SUM(total), 0) AS total_ventas FROM Venta WHERE id_caja = @id_caja`);

    const totalVentas = parseFloat(ventasRes.recordset[0].total_ventas || 0);

    // Actualizar cierre
    await pool.request()
      .input('id_caja', sql.Int, id_caja)
      .input('saldo_final', sql.Decimal(10,2), saldo_final)
      .query(`
        UPDATE Caja
        SET fecha_cierre = DATEADD(HOUR, -6, SYSDATETIMEOFFSET()), saldo_final = @saldo_final
        WHERE id_caja = @id_caja;
      `);

    const saldoInicialRes = await pool.request()
      .input('id_caja', sql.Int, id_caja)
      .query(`SELECT saldo_inicial FROM Caja WHERE id_caja = @id_caja`);

    const saldoInicial = parseFloat(saldoInicialRes.recordset[0].saldo_inicial || 0);
    const calculadoEnCaja = saldoInicial + totalVentas;
    const diferencia = parseFloat((saldo_final - calculadoEnCaja).toFixed(2));

    res.json({
      success: true,
      message: "Caja cerrada",
      resumen: {
        id_caja,
        saldo_inicial: saldoInicial,
        total_ventas: totalVentas,
        esperado_en_caja: calculadoEnCaja,
        saldo_final_reportado: parseFloat(saldo_final),
        diferencia
      }
    });

  } catch (err) {
    console.error("Error cierre caja:", err);
    res.status(500).json({ success: false, message: err.message });
  }
});

app.get('/api/lotes/proximo/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const pool = await poolPromise;
    const result = await pool.request()
      .input('idProd', sql.Int, id)
      .query(`
        SELECT TOP 1 id_lote, fecha_vencimiento, cantidad
        FROM lote
        WHERE id_producto = @idProd AND cantidad > 0
        ORDER BY fecha_vencimiento ASC
      `);
    res.json(result.recordset[0] || {});
  } catch (err) {
    console.error("Error al obtener lote más próximo:", err);
    res.status(500).json({ error: "Error al obtener lote más próximo" });
  }
});

// Buscar producto por código de barras
app.get('/api/producto/barcode/:codigo', async (req, res) => {
  const { codigo } = req.params;
  try {
    const pool = await sql.connect(config);
    const result = await pool.request()
      .input('codigo', sql.VarChar, codigo)
      .query(`
        SELECT TOP 1 p.id_producto, p.nombre, p.precio, l.id_lote, l.fecha_vencimiento
        FROM Producto p
        LEFT JOIN Lote l ON l.id_producto = p.id_producto
        WHERE p.codigo_barras = @codigo
        ORDER BY l.fecha_vencimiento ASC
      `);
    pool.close();

    if (result.recordset.length === 0)
      return res.status(404).json({ success: false, message: 'Producto no encontrado' });

    res.json({ success: true, producto: result.recordset[0] });
  } catch (err) {
    console.error("Error buscando producto por código de barras:", err);
    res.status(500).json({ success: false, message: "Error interno del servidor" });
  }
});

// ✅ Consultar stock actual y lote más próximo a vencer
app.get('/api/stock/:id', async (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const pool = await poolPromise;
    const result = await pool.request()
      .input('id_producto', sql.Int, id)
      .query(`
        SELECT 
          SUM(cantidad) AS cantidad_total 
        FROM lote 
        WHERE id_producto = @id_producto;

        SELECT TOP 1 lote, fecha_vencimiento 
        FROM lote 
        WHERE id_producto = @id_producto AND cantidad > 0 
        ORDER BY fecha_vencimiento ASC;
      `);

    const cantidad = result.recordsets[0][0]?.cantidad_total || 0;
    const loteProximo = result.recordsets[1][0]?.lote || null;
    const fechaVenc = result.recordsets[1][0]?.fecha_vencimiento || null;

    res.json({ cantidad, loteProximo, fechaVenc });
  } catch (err) {
    console.error("Error consultando stock:", err);
    res.status(500).json({ cantidad: 0, loteProximo: null });
  }
});

app.get("/api/tiposPago", async (req, res) => {
  try {
    const pool = await poolPromise;
    const result = await pool.request().query("SELECT id_tipo_pago, descripcion FROM TipoPago");
    res.json(result.recordset);
  } catch (err) {
    res.status(500).json({ error: "Error al obtener tipos de pago" });
  }
});


// Servir HTML
app.get('/admin', requireAdmin, (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});
app.get('/home', requireLogin, (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'home.html'));
});
app.get('/recuperar', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'recuperar.html'));
});
app.get('/resetpassword', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'resetpassword.html'));
});
app.get('/menu', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'menu.html'));
});

// Iniciar servidor
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Servidor corriendo en el puerto ${PORT}`);
});
;
