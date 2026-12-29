
//Uso: bash carga_especificaciones.sh archivos_entrada/especificaciones_productos_mongodb.jsonl

// ---------------- Carga de especificaciones a mongoDB -----


// variable para conteo de valores procesados y errores
let procesados = 0;
let errores = 0;

// Cursor sobre la coleccion temporal
db.especificaciones_staging.find().forEach(doc => {
    // Validacion: lo minimo que pide el enunciado
    if (typeof doc.especificaciones !== "object" || !Array.isArray(doc.variantes)) {
        errores++;
        print("ERROR producto_id " + doc.producto_id + ": especificaciones debe ser objeto y variantes un arreglo");
        return;
    }

    // Si el producto no existe lo inserta, si existe lo actualiza
    db.especificaciones_productos.updateOne(
        { producto_id: Number(doc.producto_id) },
        { $set: { especificaciones: doc.especificaciones, variantes: doc.variantes } },
        { upsert: true }
    );
    procesados++;
});

//Muestra valores procesados, errores y documentos agregados a la colecicon
print("Procesados: " + procesados);
print("Con error: " + errores);
print("Total en especificaciones_productos: " + db.especificaciones_productos.countDocuments());

// elimina coleccion de preparacion
db.especificaciones_staging.drop();

// Si hubo errores, salir con codigo 1 para que Bash lo detecte
if (errores > 0) {
    quit(1);
}


