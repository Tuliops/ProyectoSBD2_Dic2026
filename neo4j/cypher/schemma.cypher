//Esquema Neo4j
//Creacion de nodos a usar 

// Evita nodos  duplicados REQUIRE xxxx_id  establece la condicion y crea un índice (para  conectar con postgreSQL)
// para todos los nodos cliente se requiere pg_id 
CREATE CONSTRAINT cliente_id_unique IF NOT EXISTS
FOR (c:Cliente) REQUIRE c.cliente_id IS UNIQUE;

CREATE CONSTRAINT categoria_id_unique IF NOT EXISTS
FOR (ca:Categoria) REQUIRE ca.categoria_id IS UNIQUE;

CREATE CONSTRAINT producto_id_unique IF NOT EXISTS
FOR (pr:Producto) REQUIRE pr.producto_id IS UNIQUE;

CREATE CONSTRAINT pedido_id_unique IF NOT EXISTS
FOR (pe:Pedido) REQUIRE pe.pedido_id IS UNIQUE;

CREATE CONSTRAINT pago_id_unique IF NOT EXISTS
FOR (pa:Pago) REQUIRE pa.pago_id IS UNIQUE;

