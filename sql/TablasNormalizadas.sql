CREATE TABLE MetodoPago (
    CodigoMetodoPago SERIAL PRIMARY KEY,
    Nombre VARCHAR(100) NOT NULL  
);

CREATE TABLE EstadoPago (
    CodigoEstadoPago SERIAL PRIMARY KEY,
    Nombre VARCHAR(100) NOT NULL  
);

CREATE TABLE EstadoPedido (
    CodigoEstadoPedido SERIAL PRIMARY KEY,
    Nombre VARCHAR(100) NOT NULL  
);

CREATE TABLE Categoria (
    CodigoCategoria INTEGER PRIMARY KEY,
    Nombre VARCHAR(100) NOT NULL,
    Descripcion TEXT,
    Activa BOOLEAN DEFAULT TRUE
);

CREATE TABLE Cliente (
    CodigoCliente INTEGER PRIMARY KEY,
    Nombre VARCHAR(100) NOT NULL,
    Apellido VARCHAR(100) NOT NULL,
    Correo VARCHAR(150) UNIQUE NOT NULL,
    Telefono VARCHAR(20),
    FechaRegistro TIMESTAMP NOT NULL,
    Estado BOOLEAN DEFAULT TRUE
);

CREATE TABLE Producto (
    CodigoProducto SERIAL PRIMARY KEY,
    CodigoCategoria INT NOT NULL,
    Nombre VARCHAR(150) NOT NULL,
    Descripcion VARCHAR(250),
    Precio NUMERIC(10, 2) NOT NULL,
    Existencia INT NOT NULL,
    Activo BOOLEAN DEFAULT TRUE,
    FechaCreacion TIMESTAMP NOT NULL,
    CONSTRAINT FK_Producto_Categoria
        FOREIGN KEY (CodigoCategoria) 
        REFERENCES Categoria(CodigoCategoria)
);

CREATE TABLE Pedido (
    CodigoPedido SERIAL PRIMARY KEY,
    CodigoCliente INT NOT NULL,
    CodigoEstadoPedido INT NOT NULL,
    FechaPedido TIMESTAMP NOT NULL,
    Total NUMERIC(12, 2) NOT NULL,
    CONSTRAINT FK_Pedido_Cliente
        FOREIGN KEY (CodigoCliente) 
        REFERENCES Cliente(CodigoCliente),
    CONSTRAINT FK_Pedido_EstadoPedido
        FOREIGN KEY (CodigoEstadoPedido) 
        REFERENCES EstadoPedido(CodigoEstadoPedido)
);

CREATE TABLE DetallePedido (
    CodigoDetallePedido SERIAL PRIMARY KEY,
    CodigoPedido INT NOT NULL,
    CodigoProducto INT NOT NULL,
    Cantidad INT NOT NULL,
    PrecioUnitario NUMERIC(10, 2) NOT NULL,
    Subtotal NUMERIC(12, 2) NOT NULL,
    CONSTRAINT FK_DetallePedido_Pedido
        FOREIGN KEY (CodigoPedido) 
        REFERENCES Pedido(CodigoPedido),
    CONSTRAINT FK_DetallePedido_Producto
        FOREIGN KEY (CodigoProducto) 
        REFERENCES Producto(CodigoProducto)
);

CREATE TABLE Pago (
    CodigoPago SERIAL PRIMARY KEY,
    CodigoPedido INT NOT NULL,
    CodigoMetodoPago INT NOT NULL,
    CodigoEstadoPago INT NOT NULL,
    FechaPago TIMESTAMP NOT NULL,
    Monto NUMERIC(12, 2) NOT NULL,
    Referencia VARCHAR(100) UNIQUE,
    CONSTRAINT FK_Pago_Pedido
        FOREIGN KEY (CodigoPedido) 
        REFERENCES Pedido(CodigoPedido),
    CONSTRAINT FK_Pago_MetodoPago
        FOREIGN KEY (CodigoMetodoPago) 
        REFERENCES MetodoPago(CodigoMetodoPago),
    CONSTRAINT FK_Pago_EstadoPago
        FOREIGN KEY (CodigoEstadoPago) 
        REFERENCES EstadoPago(CodigoEstadoPago)
);

