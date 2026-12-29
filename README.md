# SBD2_G2_proyecto_VD2026

Proyecto de Sistemas de Bases de Datos 2, Vacaciones de Diciembre 2026.

Plataforma de comercio electrónico que integra tres motores de bases de datos mediante una API REST:

| Motor | Uso en el proyecto |
| --- | --- |
| PostgreSQL 16 | Fuente principal de información transaccional (clientes, productos, pedidos, detalles y pagos) |
| MongoDB 7 | `ordenes_consolidadas` (un documento por pedido) y `especificaciones_productos` (especificaciones y variantes) |
| Neo4j 5 | Grafo de clientes, pedidos, productos, categorías y pagos para consultas de relaciones y recomendaciones |

## Requisitos

- Docker y Docker Compose
- Git Bash o una terminal bash (para ejecutar `carga_especificaciones.sh` en Windows)
- Postman

## Estructura del repositorio

```
.
├── api/                      API REST en Node.js y Express (index.js, Dockerfile, package.json)
├── archivos_entrada/         CSV de carga inicial y JSONL de especificaciones
├── img/                      Diagramas del modelo relacional y del grafo
├── mongo/                    Scripts de MongoDB (colecciones, carga, consultas y operaciones)
├── neo4j/
│   ├── cypher/               Esquema (constraints) y carga masiva del grafo
│   ├── db_drivers/           Conexión de la API con Neo4j
│   └── queries/              Consultas Cypher
├── sql/                      Tablas, procedimiento de carga, ajuste de secuencias y consultas SQL
├── carga_masiva.sh           Carga de los CSV a PostgreSQL
├── carga_especificaciones.sh Carga de especificaciones a MongoDB
├── docker-compose.yml
└── ProyectoSBD2.postman_collection.json
```

## Configuración

Las credenciales están definidas en `docker-compose.yml`:

| Servicio | Contenedor | Puerto | Usuario | Contraseña | Base |
| --- | --- | --- | --- | --- | --- |
| PostgreSQL | `ProyectoBD2` | 5432 | `admin` | `grupo2` | `Proyecto` |
| MongoDB | `MongoProyectoBD2` | 27017 | `admin` | `grupo2` | `proyecto` |
| Neo4j | `proyecto_neo4j` | 7474 (navegador), 7687 (bolt) | `neo4j` | `Grupo2Dic2026*` | - |
| API | `api_proyecto` | 3000 | - | - | - |

## Instalación y ejecución

Todos los comandos se ejecutan desde la carpeta raíz del repositorio.

### 1. Levantar los contenedores

```bash
docker-compose up -d --build
```

La primera vez PostgreSQL inicializa la base y tarda en aceptar conexiones aunque el contenedor ya esté en `Up`. Antes del paso 2, esperar a que responda:

```bash
until docker exec ProyectoBD2 pg_isready -U admin -d Proyecto; do sleep 3; done
```

### 2. Crear las estructuras de PostgreSQL

```bash
docker exec -it ProyectoBD2 psql -U admin -d Proyecto -f /workspace/sql/Tablas.sql
docker exec -it ProyectoBD2 psql -U admin -d Proyecto -f /workspace/sql/TablasNormalizadas.sql
docker exec -it ProyectoBD2 psql -U admin -d Proyecto -f /workspace/sql/sp_carga_tablas.sql
```

`Tablas.sql` crea las tablas temporales donde se cargan los CSV, `TablasNormalizadas.sql` crea el modelo relacional en 3FN y `sp_carga_tablas.sql` crea el procedimiento que pasa los datos de las temporales al modelo.

### 3. Cargar los CSV en PostgreSQL

```bash
docker exec -it ProyectoBD2 bash -c "cd /workspace && ./carga_masiva.sh categorias.csv clientes.csv productos.csv pedidos.csv detalles_pedido.csv pagos.csv"
```

En Windows, si aparece un error por saltos de línea:

```bash
docker exec -it ProyectoBD2 bash -c "cd /workspace && sed -i 's/\r$//' carga_masiva.sh && ./carga_masiva.sh categorias.csv clientes.csv productos.csv pedidos.csv detalles_pedido.csv pagos.csv"
```

El script carga cada CSV con `\copy` a su tabla temporal, ejecuta `sp_carga_tablas()` y registra el resultado en `bitacora_ejecucion.log`.

### 4. Ajustar las secuencias de PostgreSQL

```bash
docker exec -it ProyectoBD2 psql -U admin -d Proyecto -f /workspace/sql/ajuste_secuencias.sql
```

La carga inserta los identificadores de los CSV, por lo que las secuencias `SERIAL` deben avanzar hasta el valor máximo cargado.

### 5. Cargar las especificaciones en MongoDB

```bash
bash carga_especificaciones.sh archivos_entrada/especificaciones_productos_mongodb.jsonl
```

El script crea las colecciones y el índice único sobre `producto_id`, importa el archivo a una colección temporal con `mongoimport` y pasa cada documento a `especificaciones_productos` con `updateOne` y `upsert`. El resultado se registra en `logs/carga_especificaciones.log`.

### 6. Sincronizar MongoDB y Neo4j

Con la API levantada, ejecutar en Postman:

```
POST http://localhost:3000/sincronizacion
```

Este endpoint lee PostgreSQL, reconstruye la colección `ordenes_consolidadas` y reconstruye el grafo en Neo4j. La colección `especificaciones_productos` no se modifica. La respuesta informa el resultado de cada motor. Se puede ejecutar varias veces sin generar duplicados.

### 7. Importar la colección de Postman

Importar `ProyectoSBD2.postman_collection.json` en Postman.

## Consultas

### SQL

```bash
docker exec -it ProyectoBD2 psql -U admin -d Proyecto -f /workspace/sql/consultas.sql
```

### MongoDB

```bash
docker exec -it MongoProyectoBD2 mongosh -u admin -p grupo2 --authenticationDatabase admin proyecto -f /mongo/03_consultas_especificaciones.js
docker exec -it MongoProyectoBD2 mongosh -u admin -p grupo2 --authenticationDatabase admin proyecto -f /mongo/04_operaciones_especificaciones.js
docker exec -it MongoProyectoBD2 mongosh -u admin -p grupo2 --authenticationDatabase admin proyecto -f /mongo/05_consultas_ordenes.js
```

`05_consultas_ordenes.js` requiere haber ejecutado antes `POST /sincronizacion`.

### Neo4j

Las consultas están en `neo4j/queries/` y se ejecutan desde la API (ver endpoints). También se pueden ejecutar en el navegador de Neo4j en `http://localhost:7474`.

## Endpoints de la API

Base: `http://localhost:3000`

### PostgreSQL

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/clientes` | Consulta clientes (`?codigocliente=` para uno) |
| POST | `/clientes` | Registra un cliente |
| PUT | `/clientes/:id` | Actualiza nombre, apellido, correo o teléfono |
| GET | `/productos` | Consulta productos (`?codigoproducto=` para uno) |
| POST | `/productos` | Registra un producto en PostgreSQL y sus especificaciones y variantes en MongoDB |
| PUT | `/productos/:id` | Actualiza precio, existencia o estado activo |
| GET | `/pedidos` | Consulta pedidos (`?codigopedido=` para uno) |
| POST | `/pedidos` | Registra un pedido |
| PUT | `/pedidos/:id/estado` | Cambia el estado de un pedido |
| GET | `/detallepedidos` | Consulta detalles (`?codigopedido=` para los de un pedido) |
| POST | `/detallepedidos` | Registra un detalle de pedido |
| GET | `/pagos` | Consulta pagos (`?codigopago=` para uno) |
| POST | `/pagos` | Registra un pago |

### MongoDB

| Método | Ruta | Descripción |
| --- | --- | --- |
| PUT | `/productos/:id/especificaciones` | Registra o actualiza especificaciones y variantes de un producto (reintento si falló en el registro del producto) |
| GET | `/mongo/especificaciones/:producto_id` | Especificaciones y variantes de un producto |
| GET | `/mongo/consulta1` | Productos de aluminio que tienen conectividad |
| GET | `/mongo/consulta2` | Productos de China o México con variante roja |
| GET | `/mongo/consulta3` | Productos con variante azul talla M |
| GET | `/mongo/consulta4` | Cantidad de productos y garantía promedio por país de origen |
| GET | `/mongo/consulta5` | Pedidos consolidados (`?cliente_id=` para los de un cliente) |
| GET | `/mongo/consulta6` | Pedidos de 2026 sin pago y no cancelados |
| GET | `/mongo/consulta7` | Ingresos aprobados por método de pago |

### Neo4j

| Método | Ruta | Descripción |
| --- | --- | --- |
| GET | `/neo4j/test-conection` | Prueba la conexión con Neo4j |
| POST | `/neo4j/carga-masiva` | Reconstruye solo el grafo desde PostgreSQL |
| POST | `/neo4j/clear` | Elimina todos los nodos y relaciones |
| GET | `/neo4j/relaciones` | Cantidad de relaciones por tipo |
| GET | `/neo4j/clientes/:id/pedidos` | Pedidos de un cliente y los productos de cada pedido |
| GET | `/neo4j/mas-vendidos` | Producto más vendido y categoría con mayor movimiento |
| GET | `/neo4j/Top5-recomendaciones/:id` | Recomendaciones de productos a partir de clientes con compras similares |
| GET | `/neo4j/clientes/:id/pedidos-pagos` | Pedidos de un cliente con sus productos y pagos |

### Sincronización

| Método | Ruta | Descripción |
| --- | --- | --- |
| POST | `/sincronizacion` | Sincronización completa de PostgreSQL hacia MongoDB y Neo4j |

## Demostración de la sincronización

1. `POST /sincronizacion`
2. `GET /mongo/consulta5?cliente_id=1273`: anotar el estado del pedido 1.
3. `PUT /pedidos/1/estado` con `{"estado": "ENTREGADO"}`
4. `POST /sincronizacion`
5. `GET /mongo/consulta5?cliente_id=1273` y `GET /neo4j/clientes/1273/pedidos-pagos`: el pedido 1 aparece como `ENTREGADO` en ambos motores.