	CREATE DATABASE Seguridad;
	USE Seguridad;

------ MÓDULO DE SEGURIDAD-----------
CREATE TABLE Nivel (
    id_nivel INT PRIMARY KEY IDENTITY(1,1),
    nombre NVARCHAR(50) NOT NULL
);

CREATE TABLE Usuario (
    id_usuario INT PRIMARY KEY IDENTITY(1,1),
    id_nivel INT NOT NULL,
    username NVARCHAR(50) NOT NULL UNIQUE,
    email NVARCHAR(100) NOT NULL UNIQUE,
    password NVARCHAR(MAX) NOT NULL,
    soundex NVARCHAR(10),
    cambio_obligatorio BIT DEFAULT 0,
    intentos INT DEFAULT 0,
    bloqueado BIT DEFAULT 0,
    FOREIGN KEY (id_nivel) REFERENCES Nivel(id_nivel)
);


CREATE TABLE Menu (
    id_menu INT PRIMARY KEY IDENTITY(1,1),
    nombre NVARCHAR(50) NOT NULL,
    ruta NVARCHAR(100)
);

CREATE TABLE Usuario_Menu (
    id_usuariomenu INT PRIMARY KEY IDENTITY(1,1),
    id_usuario INT NOT NULL,
    id_menu INT NOT NULL,
    FOREIGN KEY (id_usuario) REFERENCES Usuario(id_usuario),
    FOREIGN KEY (id_menu) REFERENCES Menu(id_menu)
);

CREATE TABLE Bitacora (
    id_bitacora INT PRIMARY KEY IDENTITY(1,1),
    id_usuario INT NOT NULL,
    accion NVARCHAR(200) NOT NULL,
    fecha DATETIME DEFAULT GETDATE(),
    FOREIGN KEY (id_usuario) REFERENCES Usuario(id_usuario)
);

------MÓDULO DE COMPRAS----------
-- ----------------------------
-- Tablas principales
-- ----------------------------

CREATE TABLE Empresa (
    id_empresa INT IDENTITY(1,1) PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL
);

-- Insertar empresas de prueba
INSERT INTO Empresa (nombre) VALUES 
('Empresa A'), 
('Empresa B');

CREATE TABLE depto (
    id_depto INT IDENTITY(1,1) PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL
);

-- Insertar departamentos de prueba
INSERT INTO depto (nombre) VALUES 
('Farmacia'),
('Cosmética'),
('Vitaminas y Suplementos'),
('Bebés'),
('Higiene Personal'),
('Equipamiento Médico');

CREATE TABLE sucursal (
    id_sucursal INT IDENTITY(1,1) PRIMARY KEY,
    id_empresa INT NOT NULL,
    nombre VARCHAR(150) NOT NULL,
    direccion VARCHAR(200),
    telefono VARCHAR(20),
    FOREIGN KEY (id_empresa) REFERENCES Empresa(id_empresa)
);

CREATE TABLE presentacion (
    id_presentacion INT IDENTITY(1,1) PRIMARY KEY,
    descripcion VARCHAR(100) NOT NULL
);


-- Ejemplo de presentaciones
INSERT INTO presentacion (descripcion) VALUES 
('Caja'), ('Bolsa'), ('Frasco');

CREATE TABLE estanteria (
    id_estanteria INT IDENTITY(1,1) PRIMARY KEY,
    ubicacion VARCHAR(100) NOT NULL
);

-- Ejemplo de estanterías
INSERT INTO estanteria (ubicacion) VALUES ('Estantería 1'), ('Estantería 2');

-- ----------------------------
-- Tabla de productos
-- ----------------------------

CREATE TABLE producto (
    id_producto INT IDENTITY(1,1) PRIMARY KEY,
    id_empresa INT NOT NULL,
    id_depto INT NOT NULL,
    id_presentacion INT NOT NULL,
    id_estanteria INT NOT NULL,
    nombre VARCHAR(150) NOT NULL,
    descripcion VARCHAR(255),
    precio DECIMAL(10,2) NOT NULL,
    FOREIGN KEY (id_empresa) REFERENCES Empresa(id_empresa),
    FOREIGN KEY (id_depto) REFERENCES depto(id_depto),
    FOREIGN KEY (id_presentacion) REFERENCES presentacion(id_presentacion),
    FOREIGN KEY (id_estanteria) REFERENCES estanteria(id_estanteria)
);




CREATE TABLE producto_sucursal (
    id_producto INT NOT NULL,
    id_sucursal INT NOT NULL,
    cantidad INT NOT NULL DEFAULT 0,
    PRIMARY KEY (id_producto, id_sucursal),
    FOREIGN KEY (id_producto) REFERENCES producto(id_producto),
    FOREIGN KEY (id_sucursal) REFERENCES sucursal(id_sucursal)
);

CREATE TABLE lote (
    id_lote INT IDENTITY(1,1) PRIMARY KEY,
    id_producto INT NOT NULL,
    fecha_ingreso DATE NOT NULL,
    fecha_vencimiento DATE NOT NULL,
    cantidad INT NOT NULL,
    FOREIGN KEY (id_producto) REFERENCES producto(id_producto)
);

EXEC sp_help lote;

SELECT  * FROM detalle_compra;

CREATE TABLE tipos_inventario (
    id_tipo_inventario INT IDENTITY(1,1) PRIMARY KEY,
    descripcion VARCHAR(100) NOT NULL
);

CREATE TABLE detalle_inventario (
    id_detalle_inventario INT IDENTITY(1,1) PRIMARY KEY,
    id_tipo_inventario INT NOT NULL,
    id_producto INT NOT NULL,
    cantidad INT NOT NULL,
    FOREIGN KEY (id_tipo_inventario) REFERENCES tipos_inventario(id_tipo_inventario),
    FOREIGN KEY (id_producto) REFERENCES producto(id_producto)
);

-- ----------------------------
-- Tablas de compras y pedidos
-- ----------------------------

CREATE TABLE tipo_compra (
    id_tipo_compra INT IDENTITY(1,1) PRIMARY KEY,
    descripcion VARCHAR(100) NOT NULL
);

CREATE TABLE compra (
    id_compra INT IDENTITY(1,1) PRIMARY KEY,
    id_tipo_compra INT NOT NULL,
    fecha_compra DATE NOT NULL,
    total DECIMAL(10,2) NOT NULL,
    FOREIGN KEY (id_tipo_compra) REFERENCES tipo_compra(id_tipo_compra)
);

CREATE TABLE detalle_compra (
    id_detalle_compra INT IDENTITY(1,1) PRIMARY KEY,
    id_compra INT NOT NULL,
    id_producto INT NOT NULL,
    cantidad INT NOT NULL,
    precio_unitario DECIMAL(10,2) NOT NULL,
    FOREIGN KEY (id_compra) REFERENCES compra(id_compra),
    FOREIGN KEY (id_producto) REFERENCES producto(id_producto)
);

CREATE TABLE proveedor (
    id_proveedor INT IDENTITY(1,1) PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL,
    telefono VARCHAR(20),
    direccion VARCHAR(200)
);

CREATE TABLE pedido (
    id_pedido INT IDENTITY(1,1) PRIMARY KEY,
    id_proveedor INT NOT NULL,
    fecha_pedido DATE NOT NULL,
    status VARCHAR(50),
    FOREIGN KEY (id_proveedor) REFERENCES proveedor(id_proveedor)
);

CREATE TABLE detalle_pedido (
    id_detalle_pedido INT IDENTITY(1,1) PRIMARY KEY,
    id_pedido INT NOT NULL,
    id_producto INT NOT NULL,
    cantidad INT NOT NULL,
    FOREIGN KEY (id_pedido) REFERENCES pedido(id_pedido),
    FOREIGN KEY (id_producto) REFERENCES producto(id_producto)
);

CREATE TABLE devolucion (
    id_devolucion INT IDENTITY(1,1) PRIMARY KEY,
    id_proveedor INT NOT NULL,
    fecha_devolucion DATE NOT NULL,
    motivo VARCHAR(200),
    FOREIGN KEY (id_proveedor) REFERENCES proveedor(id_proveedor)
);

CREATE TABLE detalle_devolucion (
    id_detalle_devolucion INT IDENTITY(1,1) PRIMARY KEY,
    id_devolucion INT NOT NULL,
    id_producto INT NOT NULL,
    cantidad INT NOT NULL,
    FOREIGN KEY (id_devolucion) REFERENCES devolucion(id_devolucion),
    FOREIGN KEY (id_producto) REFERENCES producto(id_producto)
);


Select * from tipo_compra;

SELECT * FROM compra;

Select * From detalle_compra;

-- ========================================
-- MÓDULO DE VENTAS
-- ========================================
-- =========================
-- TIPOS DE CLIENTES
-- =========================
CREATE TABLE TipoCliente (
    id_tipo_cliente INT IDENTITY(1,1) PRIMARY KEY,
    descripcion VARCHAR(100) NOT NULL
);

-- =========================
-- CLIENTES
-- =========================
CREATE TABLE Cliente (
    id_cliente INT IDENTITY(1,1) PRIMARY KEY,
    id_tipo_cliente INT NOT NULL,
    nombre VARCHAR(150) NOT NULL,
    telefono VARCHAR(20),
    direccion VARCHAR(200),
    FOREIGN KEY (id_tipo_cliente) REFERENCES TipoCliente(id_tipo_cliente)
);

-- =========================
-- TIPOS DE VENTA
-- =========================
CREATE TABLE TipoVenta (
    id_tipo_venta INT IDENTITY(1,1) PRIMARY KEY,
    descripcion VARCHAR(100) NOT NULL
);

-- =========================
-- CAJA (apertura/cierre)
-- =========================
CREATE TABLE Caja (
    id_caja INT IDENTITY(1,1) PRIMARY KEY,
    id_sucursal INT NOT NULL,
    fecha_apertura DATETIME NOT NULL,
    fecha_cierre DATETIME,
    saldo_inicial DECIMAL(10,2) NOT NULL,
    saldo_final DECIMAL(10,2),
    FOREIGN KEY (id_sucursal) REFERENCES sucursal(id_sucursal)
);

-- =========================
-- VENTAS
-- =========================
CREATE TABLE Venta (
    id_venta INT IDENTITY(1,1) PRIMARY KEY,
    id_cliente INT NOT NULL,
    id_tipo_venta INT NOT NULL,
    id_caja INT NOT NULL,
    fecha DATETIME DEFAULT GETDATE(),
    total DECIMAL(10,2) NOT NULL,
    FOREIGN KEY (id_cliente) REFERENCES Cliente(id_cliente),
    FOREIGN KEY (id_tipo_venta) REFERENCES TipoVenta(id_tipo_venta),
    FOREIGN KEY (id_caja) REFERENCES Caja(id_caja)
);

-- =========================
-- DETALLE VENTA
-- =========================
CREATE TABLE DetalleVenta (
    id_detalle_venta INT IDENTITY(1,1) PRIMARY KEY,
    id_venta INT NOT NULL,
    id_producto INT NOT NULL,
    cantidad INT NOT NULL,
    precio_unitario DECIMAL(10,2) NOT NULL,
    subtotal DECIMAL(10,2) NOT NULL,
    FOREIGN KEY (id_venta) REFERENCES Venta(id_venta),
    FOREIGN KEY (id_producto) REFERENCES producto(id_producto)
);

-- =========================
-- FORMAS DE PAGO
-- =========================
CREATE TABLE FormaPago (
    id_forma_pago INT IDENTITY(1,1) PRIMARY KEY,
    descripcion VARCHAR(100) NOT NULL
);

CREATE TABLE TipoPago (
    id_tipo_pago INT IDENTITY(1,1) PRIMARY KEY,
    id_forma_pago INT NOT NULL,
    descripcion VARCHAR(100) NOT NULL,
    FOREIGN KEY (id_forma_pago) REFERENCES FormaPago(id_forma_pago)
);


-- Relacionar pagos con ventas
CREATE TABLE PagoVenta (
    id_pago_venta INT IDENTITY(1,1) PRIMARY KEY,
    id_venta INT NOT NULL,
    id_tipo_pago INT NOT NULL,
    monto DECIMAL(10,2) NOT NULL,
    FOREIGN KEY (id_venta) REFERENCES Venta(id_venta),
    FOREIGN KEY (id_tipo_pago) REFERENCES TipoPago(id_tipo_pago)
);

-- =========================
-- FACTURA
-- =========================
CREATE TABLE Factura (
    id_factura INT IDENTITY(1,1) PRIMARY KEY,
    id_venta INT NOT NULL,
    numero_factura VARCHAR(50) UNIQUE NOT NULL,
    fecha_emision DATETIME DEFAULT GETDATE(),
    FOREIGN KEY (id_venta) REFERENCES Venta(id_venta)
);

-- =========================
-- DEVOLUCIONES
-- =========================
CREATE TABLE Devolucion (
    id_devolucion INT IDENTITY(1,1) PRIMARY KEY,
    id_venta INT NOT NULL,
    fecha DATETIME DEFAULT GETDATE(),
    motivo VARCHAR(200),
    FOREIGN KEY (id_venta) REFERENCES Venta(id_venta)
);

CREATE TABLE DetalleDevolucion (
    id_detalle_devolucion INT IDENTITY(1,1) PRIMARY KEY,
    id_devolucion INT NOT NULL,
    id_producto INT NOT NULL,
    cantidad INT NOT NULL,
    FOREIGN KEY (id_devolucion) REFERENCES Devolucion(id_devolucion),
    FOREIGN KEY (id_producto) REFERENCES producto(id_producto)
);


select * from producto;

select * from ;

ALTER TABLE Caja
ALTER COLUMN fecha_apertura DATETIMEOFFSET(0) NOT NULL;


INSERT INTO TipoVenta (descripcion) VALUES
('Venta libre'),
('Venta con receta'),
('Venta institucional'),
('Venta por programa o subsidio'),
('Venta controlada');

INSERT INTO TipoPago (id_forma_pago, descripcion)
VALUES (1, 'Contado'),
       (2, 'Crédito'),
       (3, 'Mixto');

select * from TipoPago;
SELECT 
    v.id_venta,
    c.nombre AS cliente,
    tv.descripcion AS tipo_venta,
    v.fecha,
    v.total
FROM Venta v
JOIN Cliente c ON v.id_cliente = c.id_cliente
JOIN TipoVenta tv ON v.id_tipo_venta = tv.id_tipo_venta
ORDER BY v.id_venta DESC;
