

// ------ consultas a coleccion especificaciones_productos

// ------------------------------------------------------------
// C1. Productos de aluminio que tienen conectividad
// Consulta DENTRO de un objeto (notacion de punto) y usa $exists
// porque "conectividad" solo existe en algunos productos.
// ------------------------------------------------------------

// consulta productos de alumnio con conectividad, 
// uso de $exists ya que no todos los documentos tiene esa especificacion
print("===== C1. Productos de aluminio con conectividad =====");
printjson(
    db.especificaciones_productos.find(
        {
            "especificaciones.material": "Aluminio",
            "especificaciones.conectividad": { $exists: true }
        },
        { _id: 0, producto_id: 1, "especificaciones.modelo": 1, "especificaciones.conectividad": 1 }
    ).sort({ producto_id: 1 }).limit(5).toArray()
);
print("Total: " + db.especificaciones_productos.countDocuments({
    "especificaciones.material": "Aluminio",
    "especificaciones.conectividad": { $exists: true }
}));


// consulta productos fabricados en China o Mexico con variante roja
print("===== C2. Productos de China o Mexico con variante roja =====");
printjson(
    db.especificaciones_productos.find(
        {
            "especificaciones.origen": { $in: ["China", "México"] },
            "variantes.color": "Rojo"
        },
        { _id: 0, producto_id: 1, "especificaciones.origen": 1, "especificaciones.material": 1 }
    ).sort({ producto_id: 1 }).limit(5).toArray()
);
print("Total: " + db.especificaciones_productos.countDocuments({
    "especificaciones.origen": { $in: ["China", "México"] },
    "variantes.color": "Rojo"
}));


// consulta de producots con variante azul y talla M
print("===== C3. Productos con variante Azul talla M =====");
printjson(
    db.especificaciones_productos.find(
        { variantes: { $elemMatch: { color: "Azul", "atributos.talla": "M" } } },
        { _id: 0, producto_id: 1, variantes: 1 }
    ).sort({ producto_id: 1 }).limit(3).toArray()
);
print("Total: " + db.especificaciones_productos.countDocuments(
    { variantes: { $elemMatch: { color: "Azul", "atributos.talla": "M" } } }
));


// consulta de cantidad de productos y garantia promedio por pais
print("===== C4. Productos y garantia promedio por pais de origen =====");
printjson(
    db.especificaciones_productos.aggregate([
        { $group: {
            _id: "$especificaciones.origen",
            cantidad_productos: { $sum: 1 },
            garantia_promedio: { $avg: "$especificaciones.garantia_meses" }
        } },
        { $project: {
            cantidad_productos: 1,
            garantia_promedio: { $round: ["$garantia_promedio", 2] }
        } },
        { $sort: { cantidad_productos: -1 } }
    ]).toArray()
);