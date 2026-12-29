
CREATE TABLE Categoria_Temporal (
    categoria_id INTEGER,
    nombre VARCHAR(100) NOT NULL,
    descripcion VARCHAR(500),
    activa BOOLEAN DEFAULT TRUE
);

CREATE TABLE Cliente_Temporal (
    cliente_id INTEGER,
    nombres VARCHAR(100) NOT NULL,
    apellidos VARCHAR(100) NOT NULL,
    correo VARCHAR(150) NOT NULL,
    telefono VARCHAR(20),
    fecha_registro TIMESTAMP NOT NULL,
    estado VARCHAR(20) NOT NULL
);

CREATE TABLE Producto_Temporal (
    producto_id INTEGER,
    categoria_id INT NOT NULL,
    nombre VARCHAR(150) NOT NULL,
    descripcion VARCHAR(500),
    precio NUMERIC(10, 2) NOT NULL,
    existencias INT NOT NULL,
    activo BOOLEAN DEFAULT TRUE,
    fecha_creacion TIMESTAMP NOT NULL
);

CREATE TABLE Pedido_Temporal (
    pedido_id INTEGER ,
    cliente_id INT NOT NULL,
    fecha_pedido TIMESTAMP NOT NULL,
    estado VARCHAR(50) NOT NULL,
    total NUMERIC(12, 2) NOT NULL
);

CREATE TABLE DetallePedido_Temporal (
    detalle_id INTEGER ,
    pedido_id INT NOT NULL,
    producto_id INT NOT NULL,
    cantidad INT NOT NULL,
    precio_unitario NUMERIC(10, 2) NOT NULL,
    subtotal NUMERIC(12, 2) NOT NULL
);

CREATE TABLE Pago_Temporal (
    pago_id INTEGER ,
    pedido_id INT NOT NULL,
    fecha_pago TIMESTAMP NOT NULL,
    metodo_pago VARCHAR(50) NOT NULL,
    monto NUMERIC(12, 2) NOT NULL,
    estado VARCHAR(50) NOT NULL,
    referencia VARCHAR(100)
);