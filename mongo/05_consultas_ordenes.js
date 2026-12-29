

// -------- consultas de coleccion ordenes_consolidadas -------------
// se debe ejecutar antes POST /sinconizacion


// consulta de documento anidado
print("===== O1. Pedidos del cliente 1273 =====");
printjson(
    db.ordenes_consolidadas.find(
        { "cliente.cliente_id": 1273 },
        { _id: 0, pedido_id: 1, fecha_pedido: 1, estado: 1, total: 1,
          "productos.nombre": 1, "productos.cantidad": 1 }
    ).sort({ fecha_pedido: -1 }).toArray()
);

// consuta de pedido 2026 sin pago
print("===== O2. Pedidos 2026 sin pago (no cancelados) =====");
let filtroO2 = {
    fecha_pedido: { $gte: ISODate("2026-01-01T00:00:00Z") },
    estado: { $ne: "CANCELADO" },
    pagos: { $size: 0 }
};
print("Total: " + db.ordenes_consolidadas.countDocuments(filtroO2));
printjson(
    db.ordenes_consolidadas.find(
        filtroO2,
        { _id: 0, pedido_id: 1, fecha_pedido: 1, estado: 1, total: 1, "cliente.correo": 1 }
    ).sort({ fecha_pedido: 1 }).limit(5).toArray()
);

// consulta de ingresos por metodo de pago con uso de pipelines, reportes
print("===== O3. Ingresos aprobados por metodo de pago =====");
printjson(
    db.ordenes_consolidadas.aggregate([
        { $unwind: "$pagos" },
        { $match: { "pagos.estado": "APROBADO" } },
        { $group: {
            _id: "$pagos.metodo_pago",
            cantidad_pagos: { $sum: 1 },
            total_recaudado: { $sum: "$pagos.monto" }
        } },
        { $project: { cantidad_pagos: 1, total_recaudado: { $round: ["$total_recaudado", 2] } } },
        { $sort: { total_recaudado: -1 } }
    ]).toArray()
);

// consutla de colores por producto como reporte por pipeline
print("===== O4. Colores disponibles de los productos del pedido 1 =====");
printjson(
    db.ordenes_consolidadas.aggregate([
        { $match: { pedido_id: 1 } },
        { $unwind: "$productos" },
        { $lookup: {
            from: "especificaciones_productos",
            localField: "productos.producto_id",
            foreignField: "producto_id",
            as: "espec"
        } },
        { $unwind: "$espec" },
        { $project: {
            _id: 0,
            producto: "$productos.nombre",
            cantidad: "$productos.cantidad",
            colores_disponibles: "$espec.variantes.color"
        } }
    ]).toArray()
);