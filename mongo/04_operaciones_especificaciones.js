
// ----------- operaciones a coleccion de especificaciones_productos ---------
// insercion, modificacion y eliminacion


//vraiables para nombre de coleccion y ID
let coleccion = db.especificaciones_productos;
let ID = 9001;

// mustra documento luego de cada operacion
function mostrar(titulo) {
    print("----- " + titulo + " -----");
    printjson(coleccion.findOne({ producto_id: ID }, { _id: 0 }));
}

// limpieza de opreaciones anteriores
coleccion.deleteMany({ producto_id: ID });

// insercion con updateOne y upsert:true
let r = coleccion.updateOne(
    { producto_id: ID },
    { $set: {
        especificaciones: { modelo: "M9001", garantia_meses: 12, origen: "Guatemala", material: "Plástico" },
        variantes: [
            { codigo: "P9001-N", color: "Negro",  atributos: { tamano: "Único" } },
            { codigo: "P9001-B", color: "Blanco", atributos: { tamano: "Único" } }
        ]
    } },
    { upsert: true }
);
print("1. upsert -> insertados: " + r.upsertedCount + ", modificados: " + r.modifiedCount);
mostrar("Despues de insertar");

// update de campo del objeto y agregar un nuevo campo
r = coleccion.updateOne(
    { producto_id: ID },
    { $set: { "especificaciones.garantia_meses": 24, "especificaciones.voltaje": "110V" } }
);
print("2. $set especificaciones -> modificados: " + r.modifiedCount);

// update para agregar variante con push
r = coleccion.updateOne(
    { producto_id: ID },
    { $push: { variantes: { codigo: "P9001-R", color: "Rojo", atributos: { tamano: "Grande" } } } }
);
print("3. $push variante -> modificados: " + r.modifiedCount);

// update para modificar variante por medio de ID
r = coleccion.updateOne(
    { producto_id: ID, "variantes.codigo": "P9001-B" },
    { $set: { "variantes.$.color": "Blanco perla" } }
);
print("4. $set variante P9001-B -> modificados: " + r.modifiedCount);
mostrar("Despues de modificar y agregar");

// con update quitar una variente del arreglo
r = coleccion.updateOne(
    { producto_id: ID },
    { $pull: { variantes: { codigo: "P9001-N" } } }
);
print("5. $pull variante P9001-N -> modificados: " + r.modifiedCount);
mostrar("Despues de quitar la variante");


// delete para eliminar un documento de prueba
r = coleccion.deleteOne({ producto_id: ID });
print("6. deleteOne -> eliminados: " + r.deletedCount);
print("Existe todavia? " + (coleccion.findOne({ producto_id: ID }) !== null));
print("Total de productos reales: " + coleccion.countDocuments());