# Informe técnico: plataforma de comercio electrónico con PostgreSQL, MongoDB y Neo4j


## Descripción general

El proyecto implementa una plataforma de comercio electrónico que administra clientes, productos, pedidos y pagos usando tres modelos de bases de datos dentro de una misma aplicación. Cada motor resuelve la parte del problema para la que su modelo es más adecuado.

| Motor | Modelo | Responsabilidad |
| --- | --- | --- |
| PostgreSQL 16 | Relacional | Fuente principal de la información transaccional: clientes, categorías, productos, pedidos, detalles y pagos |
| MongoDB 7 | Documental | Pedidos consolidados en un solo documento y especificaciones de productos con estructura flexible |
| Neo4j 5 | Grafos | Relaciones entre clientes, pedidos, productos, categorías y pagos, y recomendaciones de productos |

Los tres motores se ejecutan localmente con Docker Compose y se comunican con una única API REST desarrollada en Node.js y Express. Las operaciones se demuestran con una colección de Postman.

**Datos de carga inicial:** 12 categorías, 1,500 clientes, 360 productos, 6,000 pedidos, 18,000 detalles de pedido, 5,753 pagos y 360 documentos de especificaciones.

## Arquitectura

La API REST es el único componente que se comunica con las bases de datos. Postman envía las peticiones a la API, y la API usa un driver distinto para cada motor.

![Diagram: La API es el único punto de acceso a los tres motores (arquitectura · 4 contenedores en Docker Compose)](img/arquitectura.png)

+ Postman · colección de pruebas
+ Docker Compose, ejecución local · POST /sincronizacion lee PostgreSQL y reconstruye ordenes\_consolidadas y el grafo de Neo4j
  + API REST (Node.js + Express) · puerto 3000, contenedor api\_proyecto · CRUD, consultas y POST /sincronizacion
  + PostgreSQL 16 (highlighted) · fuente principal, 3FN · puerto 5432
  + MongoDB 7 · ordenes\_consolidadas · especificaciones\_productos
  + Neo4j 5 · 5 tipos de nodo, 4 relaciones · puertos 7474 y 7687
+ Postman → API REST (Node.js + Express): HTTP
+ API REST (Node.js + Express) → PostgreSQL 16: SQL (pg)
+ API REST (Node.js + Express) → MongoDB 7: driver mongodb
+ API REST (Node.js + Express) → Neo4j 5: Cypher (bolt)

| Contenedor | Imagen | Puerto | Función |
| --- | --- | --- | --- |
| `ProyectoBD2` | postgres:16-alpine | 5432 | Base relacional; monta el repositorio en `/workspace` para los scripts SQL y los CSV |
| `MongoProyectoBD2` | mongo:7 | 27017 | Base documental; monta `mongo/` en `/mongo` para los scripts |
| `proyecto_neo4j` | neo4j:5 | 7474 y 7687 | Base de grafos; 7474 para el navegador y 7687 para el protocolo bolt |
| `api_proyecto` | Node 20 (Dockerfile propio) | 3000 | API REST; monta `api/` en `/app` y `neo4j/` en `/app/neo4j` para leer los archivos Cypher |

La API usa `pg` para PostgreSQL, el driver oficial `mongodb` y `neo4j-driver`. Las consultas Cypher están en archivos `.cypher` separados que la API lee al ejecutar cada endpoint, en lugar de estar escritas dentro del código.

## Modelo relacional (PostgreSQL)

El modelo tiene 9 tablas en tercera forma normal: las 6 entidades que pide el enunciado y 3 tablas catálogo para los valores que en los CSV vienen como texto repetido. El script está en `sql/TablasNormalizadas.sql` y el diagrama en `img/ModeloNormalizado.png`.

| Tabla | Llave primaria | Llaves foráneas | Restricciones principales |
| --- | --- | --- | --- |
| `Categoria` | `CodigoCategoria` (INTEGER) | - | `Nombre` NOT NULL |
| `Cliente` | `CodigoCliente` (INTEGER) | - | `Correo` UNIQUE y NOT NULL, `Estado` BOOLEAN |
| `Producto` | `CodigoProducto` (SERIAL) | `CodigoCategoria` → `Categoria` | `Precio` NUMERIC(10,2), `Existencia` NOT NULL |
| `Pedido` | `CodigoPedido` (SERIAL) | `CodigoCliente` → `Cliente`, `CodigoEstadoPedido` → `EstadoPedido` | `Total` NUMERIC(12,2) |
| `DetallePedido` | `CodigoDetallePedido` (SERIAL) | `CodigoPedido` → `Pedido`, `CodigoProducto` → `Producto` | `Cantidad`, `PrecioUnitario`, `Subtotal` NOT NULL |
| `Pago` | `CodigoPago` (SERIAL) | `CodigoPedido` → `Pedido`, `CodigoMetodoPago` → `MetodoPago`, `CodigoEstadoPago` → `EstadoPago` | `Referencia` UNIQUE |
| `MetodoPago` | `CodigoMetodoPago` (SERIAL) | - | TARJETA, TRANSFERENCIA, EFECTIVO, BILLETERA\_DIGITAL |
| `EstadoPago` | `CodigoEstadoPago` (SERIAL) | - | APROBADO, PENDIENTE |
| `EstadoPedido` | `CodigoEstadoPedido` (SERIAL) | - | PENDIENTE, CONFIRMADO, EN\_PREPARACION, ENVIADO, ENTREGADO, CANCELADO |

### Normalización

- **1FN:** cada columna guarda un solo valor. Los productos de un pedido no se guardan en una columna del pedido: cada uno es una fila de `DetallePedido`.
- **2FN:** cada tabla tiene una llave primaria simple, así que todos los atributos dependen de la llave completa.
- **3FN:** el método de pago, el estado del pago y el estado del pedido venían en los CSV como texto repetido en miles de filas. Se separaron en tablas catálogo para que no dependan de forma transitiva de la llave y para que un cambio de nombre se haga en un solo lugar.

`DetallePedido.PrecioUnitario` guarda el precio al momento de la compra, porque `Producto.Precio` puede cambiar después. `Pedido.Total` es un valor derivado de los detalles que se guarda por rendimiento; la consulta Q8 de `sql/consultas.sql` comprueba que coincide con la suma de los subtotales (0 pedidos inconsistentes con los datos de carga).

### Consultas SQL

`sql/consultas.sql` contiene 8 consultas: pedidos de un cliente con sus productos, ventas por categoría, top 10 de productos más vendidos, pedidos con saldo pendiente, clientes con mayor gasto, ingresos por método de pago, productos con existencia baja y validación de integridad de totales.

## Carga inicial de información

Los 6 CSV se cargan con `carga_masiva.sh` en dos etapas: primero a tablas temporales con `\copy` y después al modelo normalizado con el procedimiento `sp_carga_tablas()`.

1. `sql/Tablas.sql` crea una tabla temporal por CSV (`Categoria_Temporal`, `Cliente_Temporal`, etc.), con las mismas columnas y nombres del archivo.
2. `carga_masiva.sh` valida que se reciban las 6 rutas y que los archivos existan, vacía las temporales con `TRUNCATE` y carga cada archivo con `\copy ... WITH CSV HEADER`.
3. El mismo script ejecuta `CALL sp_carga_tablas()`, que:
   - llena `MetodoPago`, `EstadoPago` y `EstadoPedido` con los valores distintos de las temporales;
   - inserta las entidades en orden de dependencia (categorías, clientes, productos, pedidos, detalles y pagos);
   - convierte el estado del cliente de texto (`ACTIVO`/`INACTIVO`) a BOOLEAN;
   - reemplaza los nombres de estado y método por su código de catálogo con un `JOIN`.
4. Cada paso queda registrado con fecha y hora en `bitacora_ejecucion.log`.
5. `sql/ajuste_secuencias.sql` avanza las secuencias de las columnas SERIAL hasta el id máximo cargado, para que los registros nuevos desde la API no choquen con los ids de los CSV.

**Por qué este método:**

- `\copy` es la herramienta nativa de PostgreSQL para cargar archivos y es mucho más rápida que insertar fila por fila desde la aplicación. Se usa `\copy` en lugar de `COPY` porque lee el archivo del lado del cliente `psql`, sin necesitar permisos de superusuario sobre el sistema de archivos del servidor.
- Las tablas temporales tienen la misma forma que los CSV, así que la carga no falla por la normalización. La transformación (catálogos, BOOLEAN, códigos) se hace después en SQL, dentro de la base.
- El procedimiento usa `LEFT JOIN ... WHERE ... IS NULL` y `ON CONFLICT DO NOTHING`, de modo que ejecutarlo otra vez no duplica registros.
- La bitácora deja evidencia de cada ejecución y de los errores encontrados durante el desarrollo.

**Especificaciones de productos:** `carga_especificaciones.sh` carga `archivos_entrada/especificaciones_productos_mongodb.jsonl` en MongoDB. Crea las colecciones y el índice único (`mongo/01_crear_colecciones.js`), importa el archivo a una colección temporal con `mongoimport` y valida cada documento antes de pasarlo a `especificaciones_productos` con `updateOne` y `upsert` (`mongo/02_cargar_especificaciones.js`). El resultado queda en `logs/carga_especificaciones.log`.

## Modelo documental (MongoDB)

La base `proyecto` tiene dos colecciones. `ordenes_consolidadas` se reconstruye desde PostgreSQL en cada sincronización; `especificaciones_productos` tiene información propia que no existe en PostgreSQL y nunca se borra al sincronizar.

### ordenes\_consolidadas

Un documento por pedido (6,000 con los datos de carga). Reúne en un solo lugar lo que en PostgreSQL está en 6 tablas: el cliente va como documento embebido, y los productos y los pagos como arreglos de documentos.

```json
{
  "pedido_id": 1,
  "fecha_pedido": "2025-03-04T13:59:00Z",
  "estado": "ENVIADO",
  "total": 11133.85,
  "cliente": {
    "cliente_id": 1273, "nombre": "Paola", "apellido": "García Ramos",
    "correo": "cliente1273@ejemplo.com", "telefono": "50250424765"
  },
  "productos": [
    { "producto_id": 30, "nombre": "Cargador inalámbrico 30", "categoria": "Tecnología",
      "cantidad": 1, "precio_unitario": 4880.71, "subtotal": 4880.71 }
  ],
  "pagos": [
    { "pago_id": 1, "fecha_pago": "2025-03-04T17:23:00Z", "metodo_pago": "TARJETA",
      "estado": "APROBADO", "monto": 11133.85, "referencia": "PAG-0000001" }
  ],
  "fecha_sincronizacion": "2026-12-27T21:40:00Z"
}
```

El estado, el método de pago y la categoría se guardan como texto y no como código: en un modelo documental se desnormaliza para que el documento se lea completo sin consultar otras colecciones.

### especificaciones\_productos

Un documento por producto (360) con `producto_id` igual al `CodigoProducto` de PostgreSQL, un objeto `especificaciones` y un arreglo `variantes`. La estructura cambia según el producto: un producto de tecnología tiene `conectividad` y `consumo_energetico`, y una prenda tiene variantes con `talla`. Ningún esquema fijo obliga a todos los documentos a tener los mismos campos.

```json
{
  "producto_id": 1,
  "especificaciones": { "modelo": "M0001", "garantia_meses": 12, "origen": "Estados Unidos",
                        "material": "Aluminio", "conectividad": "Bluetooth", "consumo_energetico": "13 W" },
  "variantes": [
    { "codigo": "P0001-N", "color": "Negro", "atributos": { "presentacion": "Estándar" } },
    { "codigo": "P0001-B", "color": "Blanco", "atributos": { "presentacion": "Estándar" } }
  ]
}
```

### Índices

| Colección | Índice | Propósito |
| --- | --- | --- |
| `especificaciones_productos` | `producto_id` único | Evita documentos duplicados; junto con `updateOne` y `upsert` hace que registrar dos veces actualice en lugar de duplicar |
| `ordenes_consolidadas` | `pedido_id` único | Un documento por pedido |
| `ordenes_consolidadas` | `cliente.cliente_id` | Búsqueda rápida de los pedidos de un cliente |

### Consultas

| Colección | Consulta | Característica que demuestra |
| --- | --- | --- |
| `especificaciones_productos` | Productos de aluminio con conectividad | Notación de punto dentro de un objeto y `$exists` sobre un campo que no todos tienen |
| `especificaciones_productos` | Productos de China o México con variante roja | `$in` y búsqueda dentro de un arreglo de documentos |
| `especificaciones_productos` | Productos con variante azul talla M | `$elemMatch`: dos condiciones sobre el mismo elemento del arreglo |
| `especificaciones_productos` | Productos y garantía promedio por país | Agregación con `$group` y `$avg` |
| `ordenes_consolidadas` | Pedidos de un cliente | Filtro por un campo de un documento embebido |
| `ordenes_consolidadas` | Pedidos de 2026 sin pago | `$size` sobre un arreglo y filtro por fecha |
| `ordenes_consolidadas` | Ingresos por método de pago | Pipeline con `$unwind`, `$match` y `$group` |
| `ordenes_consolidadas` | Colores disponibles de los productos de un pedido | `$lookup` entre las dos colecciones |

Las consultas están en `mongo/03_consultas_especificaciones.js` y `mongo/05_consultas_ordenes.js`, y casi todas también en la API. `mongo/04_operaciones_especificaciones.js` demuestra inserción con `upsert`, modificación con `$set`, `$push` y el operador posicional `$`, eliminación de un elemento con `$pull` y eliminación de un documento con `deleteOne`.

## Modelo de grafos (Neo4j)

El grafo tiene 5 tipos de nodo y 4 tipos de relación. Cada nodo guarda el id de su registro en PostgreSQL, lo que permite relacionar los datos entre ambos motores. El diagrama está en `img/Diagrama de labels y relaciones en Neo4j.drawio.png`.

| Nodo | Identificador | Propiedades | Nodos con datos de carga |
| --- | --- | --- | --- |
| `Cliente` | `cliente_id` | nombre, apellido, correo, telefono, fecha\_registro, estado | 1,500 |
| `Categoria` | `categoria_id` | nombre, descripcion, activa | 12 |
| `Producto` | `producto_id` | nombre, descripcion, precio, existencia, activo, fecha\_creacion | 360 |
| `Pedido` | `pedido_id` | fecha, total, estado | 6,000 |
| `Pago` | `pago_id` | fecha, monto, referencia, metodo, estado | 5,753 |

| Relación | Propiedades | Relaciones con datos de carga |
| --- | --- | --- |
| `(Cliente)-[:REALIZA]->(Pedido)` | - | 6,000 |
| `(Pedido)-[:CONTIENE]->(Producto)` | cantidad, precio\_unitario, subtotal | 18,000 |
| `(Producto)-[:PERTENECE_A]->(Categoria)` | - | 360 |
| `(Pedido)-[:TIENE_PAGO]->(Pago)` | - | 5,753 |

La relación `CONTIENE` guarda la cantidad y el precio unitario del pedido, como pide el enunciado: son datos de la compra, no del producto ni del pedido por separado.

### Esquema y carga

`neo4j/cypher/schemma.cypher` crea una restricción `UNIQUE` sobre el identificador de cada tipo de nodo. La restricción impide nodos duplicados y crea un índice, que hace rápidos los `MATCH` y `MERGE` por id. `neo4j/cypher/carga-masiva.cypher` tiene un bloque por entidad. Cada bloque recibe todas las filas de esa entidad en un solo parámetro y las recorre con `UNWIND`; los nodos se crean con `MERGE` y las relaciones se crean después de un `MATCH` a los dos nodos que conectan.

### Consultas Cypher

| Consulta | Archivo | Endpoint |
| --- | --- | --- |
| 1. Pedidos de un cliente y los productos de cada pedido | `consulta1.cypher` | `GET /neo4j/clientes/:id/pedidos` |
| 2. Producto más vendido y categoría con mayor movimiento | `consulta2.cypher` | `GET /neo4j/mas-vendidos` |
| 3. Clientes con compras similares y recomendaciones de productos | `consulta3.cypher` | `GET /neo4j/Top5-recomendaciones/:id` |
| 4. Pedidos de un cliente con productos y pagos | `consulta4.cypher` | `GET /neo4j/clientes/:id/pedidos-pagos` |

**Recomendaciones (consulta 3):** recorre el camino cliente → pedido → producto ← pedido ← otro cliente para encontrar clientes que compraron al menos un producto en común. Después toma los productos que esos clientes compraron y que el cliente consultado todavía no tiene. Cada producto recibe una puntuación igual a la suma de productos en común de los clientes que lo compraron, y se devuelven las 5 recomendaciones con mayor puntuación. En SQL esta misma consulta requeriría varios auto-JOIN sobre `Pedido` y `DetallePedido`; en el grafo es un patrón de camino.

## Integración entre motores

### Sincronización manual: `POST /sincronizacion`

PostgreSQL es la fuente principal. Los cambios en clientes, productos, pedidos, detalles y pagos se reflejan en MongoDB y Neo4j cuando se invoca este endpoint.

1. **Lectura de PostgreSQL.** Se leen las 6 entidades en paralelo, con `JOIN` a las tablas catálogo para obtener los nombres de estado, método de pago y categoría. Si esta lectura falla, el endpoint responde 500 y no toca ningún otro motor.
2. **MongoDB.** Se agrupan detalles y pagos por pedido en memoria y se construye un documento por pedido. Se borra `ordenes_consolidadas` con `deleteMany` y se insertan los documentos nuevos con `insertMany`. `especificaciones_productos` no se modifica.
3. **Neo4j.** Se aplican las restricciones de `schemma.cypher`, se borra el grafo con `DETACH DELETE` y se reconstruye con los bloques de `carga-masiva.cypher`. Al final se cuentan los nodos y relaciones reales del grafo.
4. **Respuesta.** Informa por separado el resultado de cada motor (`OK` o `ERROR` con su detalle) y los conteos. Responde 200 si los dos motores se sincronizaron y 207 si alguno falló.

Cada motor se sincroniza en su propio bloque de manejo de errores: si MongoDB falla, Neo4j se sincroniza de todos modos, y la respuesta indica qué motor falló.

**Sin duplicados:** la colección y el grafo se reemplazan completos en cada ejecución, así que lo que queda es siempre una copia de lo que hay en PostgreSQL en ese momento. Además, el índice único sobre `pedido_id` en Mongo y las restricciones `UNIQUE` con `MERGE` en Neo4j impiden duplicados aunque algo se ejecute dos veces. Se verificó ejecutando el endpoint dos veces seguidas: los conteos fueron idénticos.

### Registro de productos en dos motores: `POST /productos`

El mismo endpoint registra el producto en PostgreSQL y sus especificaciones y variantes en MongoDB, con el mismo id en ambos.

| Caso | Resultado |
| --- | --- |
| PostgreSQL falla | Responde error de inmediato y no se intenta MongoDB |
| PostgreSQL funciona y MongoDB falla | El producto queda en PostgreSQL. Responde 207 e informa que faltan las especificaciones y variantes |
| Ambos funcionan | Responde 201 |

Para completar el registro pendiente se usa `PUT /productos/:id/especificaciones`. Verifica que el producto exista en PostgreSQL y guarda las especificaciones con `updateOne` y `upsert`, así que se puede ejecutar varias veces sin duplicar el documento.

### Operaciones de la API

| Motor | Operaciones |
| --- | --- |
| PostgreSQL | Registrar y consultar clientes, productos, pedidos, detalles y pagos; actualizar precio, existencia y estado de un producto; cambiar el estado de un pedido |
| MongoDB | Consultar pedidos consolidados, especificaciones y variantes; registrar o actualizar especificaciones |
| Neo4j | Consultar pedidos, productos más vendidos, recomendaciones y relaciones; reconstruir o limpiar el grafo |

La lista completa de endpoints está en `README.md` y en `ProyectoSBD2.postman_collection.json`.

## Decisiones de diseño

| Decisión | Justificación |
| --- | --- |
| Tablas catálogo para estados y método de pago | Cumplir 3FN, evitar texto repetido en miles de filas y evitar errores de escritura en los valores |
| `PrecioUnitario` en `DetallePedido` | El precio del producto puede cambiar; el detalle conserva el precio pagado |
| `Total` guardado en `Pedido` | Evita sumar los detalles cada vez que se consulta un pedido; su consistencia se valida con la consulta Q8 |
| Carga con `\copy` a tablas temporales y un procedimiento almacenado | Carga rápida sin permisos de superusuario; la transformación se hace en SQL y el procedimiento no duplica al repetirse |
| Ajuste de secuencias después de la carga | Los CSV traen ids explícitos; sin el ajuste, el primer registro nuevo chocaría con el id 1 |
| PostgreSQL como única fuente de verdad | Garantiza integridad transaccional; MongoDB y Neo4j son vistas reconstruibles a partir de PostgreSQL |
| Sincronización completa en lugar de incremental | Lo pide el enunciado; además es simple y garantiza que no queden registros viejos ni duplicados |
| Datos desnormalizados en `ordenes_consolidadas` | Un pedido se lee completo en una sola operación, sin JOIN |
| `especificaciones_productos` fuera de la sincronización | Su información no existe en PostgreSQL; borrarla la perdería |
| Índice único sobre `producto_id` con `updateOne` y `upsert` | Lo pide el enunciado; un reintento actualiza el documento en lugar de duplicarlo |
| Restricciones `UNIQUE` y `MERGE` en Neo4j | Impiden nodos duplicados y aceleran la búsqueda por id |
| `UNWIND` con todas las filas en un parámetro | Carga miles de nodos en una sola consulta por entidad, en lugar de una consulta por fila |
| Cantidad y precio en la relación `CONTIENE` | Son atributos de la compra, no del pedido ni del producto |
| Manejo de errores separado por motor | Un fallo en un motor no impide sincronizar el otro, y la respuesta indica exactamente qué falló |
| Docker Compose para los tres motores y la API | El proyecto se levanta localmente con un solo comando y sin servicios en la nube |

## Ventajas y limitaciones de cada modelo

| Modelo | Ventajas observadas en el proyecto | Limitaciones observadas en el proyecto |
| --- | --- | --- |
| Relacional (PostgreSQL) | Llaves foráneas y restricciones que garantizan integridad; normalización sin datos repetidos; SQL potente para reportes con agregaciones | Reconstruir un pedido completo requiere 5 JOIN; un esquema fijo obliga a modificar tablas para agregar atributos que solo tienen algunos productos |
| Documental (MongoDB) | Un pedido se lee completo en una sola operación; las especificaciones varían de un producto a otro sin cambiar ningún esquema; pipelines de agregación para reportes | Los datos desnormalizados se duplican y deben sincronizarse desde PostgreSQL; sin llaves foráneas, la coherencia entre colecciones depende de la aplicación |
| Grafos (Neo4j) | Las relaciones son parte del modelo, así que recorrer caminos (clientes similares, recomendaciones) es directo y legible en Cypher | No es adecuado como fuente transaccional; reconstruir el grafo completo en cada sincronización es costoso a medida que crecen los datos |

El proyecto demuestra que los tres modelos pueden coexistir en una misma arquitectura: PostgreSQL mantiene la integridad de las operaciones, MongoDB ofrece lecturas rápidas y estructuras flexibles, y Neo4j resuelve el análisis de relaciones. El costo de esta combinación es mantener la sincronización entre motores, que en este proyecto se resolvió con un proceso manual, completo y repetible.
