

// ----------- Crear colecciontes e indices -------------

// colecciones existentes
let existentes = db.getCollectionNames();

// verificar la colecion ordenes_consolidadas ya existen para evitar error
if (existentes.includes("ordenes_consolidadas")) {
    print("ordenes_consolidadas ya existe");
} else {
    db.createCollection("ordenes_consolidadas");
    print("ordenes_consolidadas creada");
}

// verificar la colecion especificaciones_productos ya existen para evitar error
if (existentes.includes("especificaciones_productos")) {
    print("especificaciones_productos ya existe");
} else {
    db.createCollection("especificaciones_productos");
    print("especificaciones_productos creada");
}

// indice unico para especificaciones_productos, un documento por producto
db.especificaciones_productos.createIndex({ producto_id: 1 }, { unique: true });

// indice unico para ordenes_consolidadas, un documento por pedido
db.ordenes_consolidadas.createIndex({ pedido_id: 1 }, { unique: true });

// Para buscar rapido los pedidos de un cliente (consulta O1 y endpoint de la API)
db.ordenes_consolidadas.createIndex({ "cliente.cliente_id": 1 });

print("Indices listos");