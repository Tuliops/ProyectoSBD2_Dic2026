const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');
const { MongoClient } = require('mongodb');
const { executeQuery, driver } = require('./neo4j/db_drivers/neo4j');
const fs = require('fs');
const path = require('path');


const app = express();
app.use(cors());
app.use(express.json());

const pgPool = new Pool({
  host: process.env.PG_HOST,
  port: Number(process.env.PG_PORT),
  user: process.env.PG_USER,
  password: process.env.PG_PASSWORD,
  database: process.env.PG_DATABASE,
});

// NEO4J 
async function runCypherFile(relativePath, params = {}) {
  const fullPath = path.join(__dirname, relativePath);
  const query = fs.readFileSync(fullPath, 'utf8');
  return await executeQuery(query, params);
}

async function runBlocks(file, paramsByKey) {
  const content = fs.readFileSync(path.join(__dirname, file), 'utf8');
  const blocks = content.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  for (const block of blocks) {
    const match = block.match(/UNWIND\s+\$(\w+)/);
    if (!match) continue;
    const key = match[1];
    await executeQuery(block, { [key]: paramsByKey[key] });
  }
}

//----

const mongoUri = process.env.MONGO_URI;
const mongoDbName = process.env.MONGO_DB;

let mongoDb;

async function conectarMongo() {
  const client = new MongoClient(mongoUri);
  await client.connect();
  mongoDb = client.db(mongoDbName);

  await mongoDb
    .collection('especificaciones_productos')
    .createIndex({ producto_id: 1 }, { unique: true });

  console.log('Conectado a MongoDB correctamente');
}


app.get('/', (req, res) => {
  res.json({ mensaje: 'API SBD2 corriendo en Docker' });
});

app.get('/clientes', async (req, res) => {
  try {
    let query;
    let params = [];

    if (req.query.codigocliente) {
      query = `SELECT * FROM Cliente WHERE CodigoCliente = $1 ORDER BY CodigoCliente ASC;`;
      params = [req.query.codigocliente];

    } else {
      query = `SELECT * FROM Cliente ORDER BY CodigoCliente ASC LIMIT 5;`;
    }

    const result = await pgPool.query(query, params);

    res.json({
      total: result.rowCount,
      datos: result.rows,
    });
  } catch (error) {
    console.error('Error en GET /clientes:', error);
    res.status(500).json({ error: 'Error al consultar clientes en PostgreSQL', detalle: error.message });
  }
});

app.post('/clientes', async (req, res) => {
  const { nombre, apellido, correo, telefono } = req.body;

  if (!nombre || !apellido || !correo) {
    return res.status(400).json({
      error: 'Faltan campos obligatorios: codigocliente, nombre, apellido, correo',
    });
  }

  try {
    const query = `
      INSERT INTO Cliente (CodigoCliente, Nombre, Apellido, Correo, Telefono, FechaRegistro, Estado)
      VALUES ((Select max(CodigoCliente) + 1 from Cliente), $1, $2, $3, $4, NOW(), TRUE)
      RETURNING *;
    `;
    const values = [nombre, apellido, correo, telefono || null];

    const result = await pgPool.query(query, values);

    res.status(201).json({
      mensaje: 'Cliente registrado exitosamente',
      cliente: result.rows[0],
    });
  } catch (error) {
    console.error('Error en POST /clientes:', error);
    if (error.code === '23505') {
      return res.status(409).json({
        error: 'El código de cliente o correo ya existe',
        detalle: error.detail,
      });
    }
    res.status(500).json({ error: 'Error al insertar cliente en PostgreSQL', detalle: error.message });
  }
});

// Modificar un cliente: solo cambia los campos que vienen en el body
app.put('/clientes/:id', async (req, res) => {
  const codigoCliente = Number(req.params.id);
  const { nombre, apellido, correo, telefono } = req.body;

  if (!nombre && !apellido && !correo && !telefono) {
    return res.status(400).json({
      error: 'Envie al menos un campo: nombre, apellido, correo o telefono',
    });
  }

  try {
    // COALESCE($1, Nombre): si el valor viene vacio (null), deja el que ya tenia
    const query = `
      UPDATE Cliente
      SET Nombre   = COALESCE($1, Nombre),
          Apellido = COALESCE($2, Apellido),
          Correo   = COALESCE($3, Correo),
          Telefono = COALESCE($4, Telefono)
      WHERE CodigoCliente = $5
      RETURNING *;
    `;
    const values = [nombre || null, apellido || null, correo || null, telefono || null, codigoCliente];
    const result = await pgPool.query(query, values);

    if (result.rowCount === 0) {
      return res.status(404).json({ error: `El cliente ${codigoCliente} no existe` });
    }

    res.json({
      mensaje: 'Cliente actualizado en PostgreSQL. Ejecute POST /sincronizacion para reflejarlo en MongoDB y Neo4j',
      cliente: result.rows[0],
    });
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'El correo ya pertenece a otro cliente', detalle: error.detail });
    }
    res.status(500).json({ error: 'Error al actualizar cliente en PostgreSQL', detalle: error.message });
  }
});


app.get('/productos', async (req, res) => {
  try {
    let query;
    let params = [];

    if (req.query.codigoproducto) {
      query = `SELECT * FROM Producto WHERE CodigoProducto = $1 ORDER BY CodigoProducto ASC;`;
      params = [req.query.codigoproducto];

    } else {
      query = `SELECT * FROM Producto ORDER BY CodigoProducto ASC LIMIT 5;`;
    }

    const result = await pgPool.query(query, params);
    res.json({
      total: result.rowCount,
      datos: result.rows,
    });
  } catch (error) {
    console.error('Error en GET /productos:', error);
    res.status(500).json({ error: 'Error al consultar productos en PostgreSQL', detalle: error.message });
  }
});


app.post('/productos', async (req, res) => {
  const {
    codigocategoria,
    nombre,
    descripcion,
    precio,
    existencia,
    especificaciones,
    variantes,
  } = req.body;

  let productoPG;
  try {
    const pgQuery = `
      INSERT INTO Producto (CodigoProducto, CodigoCategoria, Nombre, Descripcion, Precio, Existencia, Activo, FechaCreacion)
      VALUES ((select max(CodigoProducto) + 1 from Producto),$1, $2, $3, $4, $5, TRUE, NOW())
      RETURNING *;
    `;
    const result = await pgPool.query(pgQuery, [
      codigocategoria,
      nombre,
      descripcion || null,
      precio,
      existencia,
    ]);
    productoPG = result.rows[0];
  } catch (pgError) {
    return res.status(500).json({
      error: 'Error al insertar producto en PostgreSQL',
      detalle: pgError.message,
    });
  }

  const productoId = Number(productoPG.codigoproducto);
  try {
    await mongoDb.collection('especificaciones_productos').updateOne(
      { producto_id: productoId },
      {
        $set: {
          producto_id: productoId,
          especificaciones: especificaciones || {},
          variantes: variantes || [],
        },
      },
      { upsert: true }
    );

    return res.status(201).json({
      mensaje: 'Producto creado en PostgreSQL y especificaciones guardadas en MongoDB',
      producto: productoPG,
    });
  } catch (mongoError) {
    return res.status(207).json({
      mensaje: 'Producto creado en PostgreSQL, pero falló el registro de especificaciones en MongoDB. Puede reintentarlo en PUT /productos/:id/especificaciones.',
      producto: productoPG,
      error_mongo: mongoError.message,
    });
  }
});


app.get('/detallepedidos', async (req, res) => {
  try {
    let query;
    let params = [];

    if (req.query.codigopedido) {
      query = `SELECT * FROM DetallePedido WHERE CodigoPedido = $1 ORDER BY CodigoDetallePedido ASC;`;
      params = [req.query.codigopedido];
    } else {
      query = `SELECT * FROM DetallePedido ORDER BY CodigoDetallePedido ASC LIMIT 5;`;
    }

    const result = await pgPool.query(query, params);
    res.json({
      total: result.rowCount,
      datos: result.rows,
    });
  } catch (error) {
    console.error('Error en GET /detallepedidos:', error);
    res.status(500).json({ error: 'Error al consultar detallepedidos en PostgreSQL', detalle: error.message });
  }
});

app.post('/detallepedidos', async (req, res) => {
  const { codigopedido, codigoproducto, cantidad, preciounitario, subtotal } = req.body;

  if (!codigopedido || !codigoproducto || !cantidad || !preciounitario || !subtotal) {
    return res.status(400).json({
      error: 'Faltan campos obligatorios: codigopedido, codigoproducto, cantidad, preciounitario, subtotal',
    });
  }

  try {
    const query = `
      INSERT INTO DetallePedido (CodigoDetallePedido, Codigopedido, Codigoproducto, Cantidad, Preciounitario, Subtotal)
      VALUES ((Select max(CodigoDetallePedido) + 1 from DetallePedido), $1, $2, $3, $4, $5)
      RETURNING *;
    `;
    const values = [codigopedido, codigoproducto, cantidad, preciounitario, subtotal || null];

    const result = await pgPool.query(query, values);

    res.status(201).json({
      mensaje: 'detallePedido registrado exitosamente',
      detallepedido: result.rows[0],
    });
  } catch (error) {
    console.error('Error en POST /detallePedido:', error);
    if (error.code === '23505') {
      return res.status(409).json({
        error: 'No se pudo insertar el detallePedido',
        detalle: error.detail,
      });
    }
    res.status(500).json({ error: 'Error al insertar detallePedido en PostgreSQL', detalle: error.message });
  }
});



app.get('/pedidos', async (req, res) => {
  try {
    let query;
    let params = [];

    if (req.query.codigopedido) {
      query = `SELECT * FROM Pedido WHERE CodigoPedido = $1 ORDER BY CodigoPedido ASC;`;
      params = [req.query.codigopedido];

    } else {
      query = `SELECT * FROM Pedido ORDER BY CodigoPedido ASC LIMIT 5;`;
    }

    const result = await pgPool.query(query, params);
    res.json({
      total: result.rowCount,
      datos: result.rows,
    });
  } catch (error) {
    console.error('Error en GET /Pedido:', error);
    res.status(500).json({ error: 'Error al consultar Pedido en PostgreSQL', detalle: error.message });
  }
});

app.post('/pedidos', async (req, res) => {
  const { codigocliente, codigoestadopedido, fechapedido, total } = req.body;

  if (!codigocliente || !codigoestadopedido || !fechapedido || !total) {
    return res.status(400).json({
      error: 'Faltan campos obligatorios: codigocliente, codigoestadopedido, fechapedido, total',
    });
  }

  try {
    const query = `
      INSERT INTO Pedido (CodigoPedido, CodigoCliente, CodigoEstadoPedido, FechaPedido, Total)
      VALUES ((Select max(CodigoPedido) + 1 from Pedido), $1, $2, $3, $4)
      RETURNING *;
    `;
    const values = [codigocliente, codigoestadopedido, fechapedido, total || null];

    const result = await pgPool.query(query, values);

    res.status(201).json({
      mensaje: 'Pedido registrado exitosamente',
      pedido: result.rows[0],
    });
  } catch (error) {
    console.error('Error en POST /pedidos:', error);
    if (error.code === '23505') {
      return res.status(409).json({
        error: 'No se pudo insertar el pedido',
        detalle: error.detail,
      });
    }
    res.status(500).json({ error: 'Error al insertar pedidos en PostgreSQL', detalle: error.message });
  }
});


app.get('/pagos', async (req, res) => {
  try {
    let query;
    let params = [];

    if (req.query.codigopago) {
      query = `SELECT * FROM Pago WHERE CodigoPago = $1 ORDER BY CodigoPago ASC;`;
      params = [req.query.codigopago];

    } else {
      query = `SELECT * FROM Pago ORDER BY CodigoPago ASC LIMIT 5;`;
    }

    const result = await pgPool.query(query, params);

    res.json({
      total: result.rowCount,
      datos: result.rows,
    });
  } catch (error) {
    console.error('Error en GET /pagos:', error);
    res.status(500).json({ error: 'Error al consultar pagos en PostgreSQL', detalle: error.message });
  }
});

app.post('/pagos', async (req, res) => {
  const { codigopedido, codigometodopago, codigoestadopago, fechapago, monto, referencia } = req.body;

  if (!codigopedido || !codigometodopago || !codigoestadopago || !fechapago || !monto || !referencia) {
    return res.status(400).json({
      error: 'Faltan campos obligatorios: codigopedido, codigometodopago, codigoestadopago, fechapago, monto, referencia',
    });
  }

  try {
    const query = `
      INSERT INTO Pago (CodigoPago, codigopedido, codigometodopago, codigoestadopago, fechapago, monto, referencia)
      VALUES ((Select max(CodigoPago) + 1 from Pago), $1, $2, $3, $4, $5, $6)
      RETURNING *;
    `;
    const values = [codigopedido, codigometodopago, codigoestadopago, fechapago, monto, referencia || null];

    const result = await pgPool.query(query, values);

    res.status(201).json({
      mensaje: 'Pago registrado exitosamente',
      pago: result.rows[0],
    });
  } catch (error) {
    console.error('Error en POST /pagos:', error);
    if (error.code === '23505') {
      return res.status(409).json({
        error: 'No se pudo insertar el pagos',
        detalle: error.detail,
      });
    }
    res.status(500).json({ error: 'Error al insertar pagos en PostgreSQL', detalle: error.message });
  }
});

app.post('/pedidos/completo', async (req, res) => {
  const { codigocliente, codigoestadopedido, fechapedido, detalles, pago } = req.body;

  if (!codigocliente || !codigoestadopedido || !fechapedido) {
    return res.status(400).json({
      error: 'Faltan campos obligatorios del pedido: codigocliente, codigoestadopedido, fechapedido',
    });
  }

  if (!Array.isArray(detalles) || detalles.length === 0) {
    return res.status(400).json({
      error: 'Debe enviar al menos un producto en el arreglo "detalles"',
    });
  }

  if (!pago || !pago.codigometodopago || !pago.codigoestadopago || !pago.fechapago || !pago.referencia) {
    return res.status(400).json({
      error: 'Faltan campos obligatorios en el objeto "pago": codigometodopago, codigoestadopago, fechapago, referencia',
    });
  }

  let totalCalculado = 0;
  const detallesProcesados = [];

  for (const item of detalles) {
    if (!item.codigoproducto || !item.cantidad || !item.preciounitario) {
      return res.status(400).json({
        error: 'detalle debe incluir: codigoproducto, cantidad y preciounitario',
      });
    }
    const subtotal = item.subtotal ?? Number(item.cantidad) * Number(item.preciounitario);
    totalCalculado += Number(subtotal);
    detallesProcesados.push({
      codigoproducto: item.codigoproducto,
      cantidad: item.cantidad,
      preciounitario: item.preciounitario,
      subtotal,
    });
  }

  const montoPago = pago.monto ?? totalCalculado;

  const client = await pgPool.connect();

  try {
    await client.query('BEGIN');

    const pedidoQuery = `
      INSERT INTO Pedido (CodigoPedido, CodigoCliente, CodigoEstadoPedido, FechaPedido, Total)
      VALUES ((SELECT MAX(CodigoPedido) + 1 FROM Pedido), $1, $2, $3, $4)
      RETURNING *;
    `;
    const pedidoResult = await client.query(pedidoQuery, [
      codigocliente,
      codigoestadopedido,
      fechapedido,
      totalCalculado,
    ]);
    const nuevoPedido = pedidoResult.rows[0];
    const nuevoCodigoPedido = nuevoPedido.codigopedido;

    const detalleQuery = `
      INSERT INTO DetallePedido (CodigoDetallePedido, Codigopedido, Codigoproducto, Cantidad, Preciounitario, Subtotal)
      VALUES ((SELECT COALESCE(MAX(CodigoDetallePedido), 0) + 1 FROM DetallePedido), $1, $2, $3, $4, $5)
      RETURNING *;
    `;
    const detallesInsertados = [];

    for (const det of detallesProcesados) {
      const detResult = await client.query(detalleQuery, [
        nuevoCodigoPedido,
        det.codigoproducto,
        det.cantidad,
        det.preciounitario,
        det.subtotal,
      ]);
      detallesInsertados.push(detResult.rows[0]);
    }

    const pagoQuery = `
      INSERT INTO Pago (CodigoPago, codigopedido, codigometodopago, codigoestadopago, fechapago, monto, referencia)
      VALUES ((SELECT COALESCE(MAX(CodigoPago), 0) + 1 FROM Pago), $1, $2, $3, $4, $5, $6)
      RETURNING *;
    `;
    const pagoResult = await client.query(pagoQuery, [
      nuevoCodigoPedido,
      pago.codigometodopago,
      pago.codigoestadopago,
      pago.fechapago,
      montoPago,
      pago.referencia,
    ]);

    await client.query('COMMIT');

    res.status(201).json({
      mensaje: 'Pedido, detalles y pago registrados exitosamente',
      pedido: nuevoPedido,
      detalles: detallesInsertados,
      pago: pagoResult.rows[0],
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error en POST /pedidos/completo:', error);

    if (error.code === '23505') {
      return res.status(409).json({
        error: 'Conflicto de llave duplicada al registrar el pedido',
        detalle: error.detail,
      });
    }

    res.status(500).json({
      error: 'Error al registrar el pedido. ROLLBACK.',
      detalle: error.message,
    });
  } finally {
    client.release();
  }
});

//NEO4J 
// test-conection neo4j
app.get('/neo4j/test-conection', async (req, res) => {
  try {
    const result = await executeQuery('RETURN "Conectado" AS estado');
    const data = result.records.map((item) => item.toObject());
    res.json(data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});
// esquema y carga masiva 
// carga masiva sincronizando  datos desde postgresql
// carga masiva desde postgresql a neo4j 
app.post('/neo4j/carga-masiva', async (req, res) => {
  try {
    // ruta hacia api/neo4j/cypher
    const cypherDir = path.join(__dirname, 'neo4j', 'cypher');
    //  ejecutar schemma.cypher - para las keys  y manejo de idenpotencia
    const schemaContent = fs.readFileSync(path.join(cypherDir, 'schemma.cypher'), 'utf8');
    const schemaStatements = schemaContent.split(';').map((s) => s.trim()).filter(Boolean);
    for (const stmt of schemaStatements) {
      await executeQuery(stmt);
    }

    //  limpiar grafo
    await executeQuery('MATCH (n) DETACH DELETE n');
    // las tablas de la normalizacion 
    const estadosPedido = (await pgPool.query('SELECT * FROM estadopedido')).rows;
    const estadosPago = (await pgPool.query('SELECT * FROM estadopago')).rows;
    const metodosPago = (await pgPool.query('SELECT * FROM metodopago')).rows;

    // desnormalizar 
    // diccionarios  
    const rawEstadoPedido = new Map(estadosPedido.map((e) =>
      [e.codigoestadopedido, e.nombre]));
    const mapaEstadoPago = new Map(estadosPago.map((e) =>
      [e.codigoestadopago, e.nombre]));
    const rawMetodoPago = new Map(metodosPago.map((m) =>
      [m.codigometodopago, m.nombre]));

    //  leer clientes desde postgresql
    const rawClientes = (await pgPool.query('SELECT * FROM Cliente')).rows;
    //  adaptar filas al formato esperado por cypher
    const clientes = rawClientes.map((r) => ({
      cliente_id: r.codigocliente,
      nombre: r.nombre,
      apellido: r.apellido,
      correo: r.correo,
      telefono: r.telefono,
      //manejo de la fecha 
      fecha_registro: r.fecharegistro ? new Date(r.fecharegistro).toISOString() : null,
      estado: r.estado
    }));

    // Leer categoria desde postgresql
    const rawCategoria = (await pgPool.query('SELECT * FROM categoria')).rows
    //adaptar a formato para carga
    const categorias = rawCategoria.map((r) => ({
      categoria_id: r.codigocategoria,
      nombre: r.nombre,
      descripcion: r.descripcion,
      activa: r.activa
    }))

    //Producto
    const rawProductos = (await pgPool.query('SELECT * FROM producto')).rows;
    const productos = rawProductos.map((r) => ({
      producto_id: r.codigoproducto,
      categoria_id: r.codigocategoria,
      nombre: r.nombre,
      descripcion: r.descripcion,
      precio: Number(r.precio),
      existencia: r.existencia,
      activo: r.activo,
      fecha_creacion: r.fechacreacion ? new Date(r.fechacreacion).toISOString() : null
    }));


    // Pagos
    const rawPagos = (await pgPool.query('SELECT * FROM pago')).rows;
    const pagos = rawPagos.map((r) => ({
      pago_id: r.codigopago,
      pedido_id: r.codigopedido,
      fecha: r.fechapago ? new Date(r.fechapago).toISOString() : null,
      monto: Number(r.monto),
      referencia: r.referencia,
      // De las tablas normalizadas 
      metodo: rawMetodoPago.get(r.codigometodopago) || '',
      estado: mapaEstadoPago.get(r.codigoestadopago) || ''
    }));


    // Pedidos
    const rawPedidos = (await pgPool.query('SELECT * FROM pedido')).rows;
    const pedidos = rawPedidos.map((r) => ({
      pedido_id: r.codigopedido,
      cliente_id: r.codigocliente,
      fecha: r.fechapedido ? new Date(r.fechapedido).toISOString() : null,
      total: Number(r.total),
      estado: rawEstadoPedido.get(r.codigoestadopedido) || 'desconocido'
    }));

    //Detalle de Pedido
    const rawDetalles = (await pgPool.query('SELECT * FROM detallepedido')).rows;
    const detalles = rawDetalles.map((r) => ({
      pedido_id: r.codigopedido,
      producto_id: r.codigoproducto,
      cantidad: r.cantidad,
      precio_unitario: Number(r.preciounitario),
      subtotal: Number(r.subtotal)
    }));



    //  leer carga_masiva.cypher y ejecutar el bloque de
    const cargaContent = fs.readFileSync(path.join(cypherDir, 'carga-masiva.cypher'), 'utf8');
    const blocks = cargaContent.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);

    // diccionario de todas las tablas 
    const datos = { clientes, categorias, productos, pedidos, detalles, pagos };


    for (const block of blocks) {
      // expresion regulara para limpiar y obtener datos 
      //\w+ captura el nombre del parámetro 
      const match = block.match(/UNWIND\s+\$(\w+)/);
      if (!match) continue;
      // buscando en carga masiva id ($clientes) para hacer match y ejecutar la quiery por bloque 
      const key = match[1];
      if (datos[key]) {
        //Ejecuta ese bloque en Neo4j pasado parametros  datos[key] es el arreglo extraido de PostgreSQL
        await executeQuery(block, { [key]: datos[key] });
      }
    }

    res.json({
      ok: true,
      mensaje: 'carga masiva ejecutada correctamente en neo4j',
      conteo: {
        clientes: clientes.length,
        categorias: categorias.length,
        productos: productos.length,
        pedidos: pedidos.length,
        pagos: pagos.length,
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});


//limpiar 
app.post('/neo4j/clear', async (req, res) => {
  try {
    await executeQuery('MATCH (n) DETACH DELETE n');
    res.json({ ok: true, mensaje: 'grafo limpiado' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});


// resumen de relaciones en el grafo de neo4j
app.get('/neo4j/relaciones', async (req, res) => {
  try {
    const cypherDir = path.join(__dirname, 'neo4j', 'queries');
    const query = fs.readFileSync(path.join(cypherDir, 'count_labels.cypher'), 'utf8');

    const result = await executeQuery(query);
    res.json(result.records.map((item) => item.toObject()));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});


//Consultas de neo4j

// consulta 1: pedidos de un cliente con productos
app.get('/neo4j/clientes/:id/pedidos', async (req, res) => {
  try {
    // ruta  /app/neo4j/queries
    const queryDir = path.join(__dirname, 'neo4j', 'queries');

    const queryContent = fs.readFileSync(
      path.join(queryDir, 'consulta1.cypher'),
      'utf8'
    );

    //ejecuta la query
    const result = await executeQuery(queryContent, {
      cliente_id: parseInt(req.params.id, 10)
    });

    res.json(result.records.map((item) => item.toObject()));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});
// consulta 2: productos mas vendidos y categorias con mayor movimiento
app.get('/neo4j/mas-vendidos', async (req, res) => {
  try {
    // ruta  /app/neo4j/queries
    const queryDir = path.join(__dirname, 'neo4j', 'queries');

    const queryContent = fs.readFileSync(
      path.join(queryDir, 'consulta2.cypher'),
      'utf8'
    );

    const result = await executeQuery(queryContent);

    res.json(result.records.map((item) => item.toObject()));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// consulta 3: clientes similares y top 5 recomendaciones de productos
app.get('/neo4j/Top5-recomendaciones/:id', async (req, res) => {
  try {
    // ruta  /app/neo4j/queries
    const queryDir = path.join(__dirname, 'neo4j', 'queries');

    const queryContent = fs.readFileSync(
      path.join(queryDir, 'consulta3.cypher'),
      'utf8'
    );

    const result = await executeQuery(queryContent, {
      cliente_id: parseInt(req.params.id, 10)
    });

    res.json(result.records.map((item) => item.toObject()));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// consulta 4: pedidos de un cliente con productos y pagos asociados
app.get('/neo4j/clientes/:id/pedidos-pagos', async (req, res) => {
  try {
    const queryDir = path.join(__dirname, 'neo4j', 'queries');

    const queryContent = fs.readFileSync(
      path.join(queryDir, 'consulta4.cypher'),
      'utf8'
    );

    const result = await executeQuery(queryContent, {
      cliente_id: parseInt(req.params.id, 10)
    });

    res.json(result.records.map((item) => item.toObject()));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});
//---


app.get('/mongo/consulta1', async (req, res) => {
  try {
    const filtro = {
      "especificaciones.material": "Aluminio",
      "especificaciones.conectividad": { $exists: true },
    };

    const docs = await mongoDb
      .collection('especificaciones_productos')
      .find(filtro, {
        projection: {
          _id: 0,
          producto_id: 1,
          "especificaciones.modelo": 1,
          "especificaciones.conectividad": 1,
        },
      })
      .sort({ producto_id: 1 })
      .limit(5)
      .toArray();

    res.json({ total: docs.length, datos: docs });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/mongo/consulta2', async (req, res) => {
  try {
    const filtro = {
      "especificaciones.origen": { $in: ["China", "México"] },
      "variantes.color": "Rojo",
    };

    const docs = await mongoDb
      .collection('especificaciones_productos')
      .find(filtro, {
        projection: {
          _id: 0,
          producto_id: 1,
          "especificaciones.origen": 1,
          "especificaciones.material": 1,
        },
      })
      .sort({ producto_id: 1 })
      .limit(5)
      .toArray();

    res.json({ total: docs.length, datos: docs });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/mongo/consulta3', async (req, res) => {
  try {
    const filtro = {
      variantes: {
        $elemMatch: {
          color: "Azul",
          "atributos.talla": "M",
        },
      },
    };

    const docs = await mongoDb
      .collection('especificaciones_productos')
      .find(filtro, {
        projection: {
          _id: 0,
          producto_id: 1,
          variantes: 1,
        },
      })
      .sort({ producto_id: 1 })
      .limit(3)
      .toArray();

    res.json({ total: docs.length, datos: docs });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});


app.get('/mongo/consulta4', async (req, res) => {
  try {
    const docs = await mongoDb
      .collection('especificaciones_productos')
      .aggregate([
        {
          $group: {
            _id: "$especificaciones.origen",
            cantidad_productos: { $sum: 1 },
            garantia_promedio: {
              $avg: "$especificaciones.garantia_meses",
            },
          },
        },
        {
          $project: {
            cantidad_productos: 1,
            garantia_promedio: {
              $round: ["$garantia_promedio", 2],
            },
          },
        },
        {
          $sort: {
            cantidad_productos: -1,
          },
        },
      ])
      .toArray();

    res.json({ total: docs.length, datos: docs });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/mongo/consulta5', async (req, res) => {
  try {
    let filtro = {};

    if (req.query.cliente_id) {
      filtro = {
        "cliente.cliente_id": Number(req.query.cliente_id),
      };
    }

    const docs = await mongoDb
      .collection('ordenes_consolidadas')
      .find(filtro, {
        projection: {
          _id: 0,
          pedido_id: 1,
          fecha_pedido: 1,
          estado: 1,
          total: 1,
          "productos.nombre": 1,
          "productos.cantidad": 1,
        },
      })
      .sort({ fecha_pedido: -1 })
      .toArray();

    res.json({ total: docs.length, datos: docs });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});


app.get('/mongo/consulta6', async (req, res) => {
  try {
    const filtro = {
      fecha_pedido: { $gte: new Date("2026-01-01T00:00:00Z") },
      estado: { $ne: "CANCELADO" },
      pagos: { $size: 0 },
    };

    const docs = await mongoDb
      .collection('ordenes_consolidadas')
      .find(filtro, {
        projection: {
          _id: 0,
          pedido_id: 1,
          fecha_pedido: 1,
          estado: 1,
          total: 1,
          "cliente.correo": 1,
        },
      })
      .sort({ fecha_pedido: 1 })
      .limit(5)
      .toArray();

    res.json({ total: docs.length, datos: docs });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get('/mongo/consulta7', async (req, res) => {
  try {
    const docs = await mongoDb
      .collection('ordenes_consolidadas')
      .aggregate([
        {
          $unwind: "$pagos",
        },
        {
          $match: {
            "pagos.estado": "APROBADO",
          },
        },
        {
          $group: {
            _id: "$pagos.metodo_pago",
            cantidad_pagos: { $sum: 1 },
            total_recaudado: { $sum: "$pagos.monto" },
          },
        },
        {
          $project: {
            cantidad_pagos: 1,
            total_recaudado: {
              $round: ["$total_recaudado", 2],
            },
          },
        },
        {
          $sort: {
            total_recaudado: -1,
          },
        },
      ])
      .toArray();

    res.json({ total: docs.length, datos: docs });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/sincronizacion', async (req, res) => {
  const inicio = Date.now();

  const resumen = {
    postgresql: { estado: 'PENDIENTE' },
    mongodb: {
      estado: 'PENDIENTE',
      coleccion: 'ordenes_consolidadas',
      documentos_eliminados: 0,
      documentos_insertados: 0,
    },
    neo4j: {
      estado: 'PENDIENTE',
      nodos: {},
      relaciones: {},
    },
  };

  let categorias, clientes, productos, pedidos, detalles, pagos;

  try {
    const [
      resCategorias,
      resClientes,
      resProductos,
      resPedidos,
      resDetalles,
      resPagos,
    ] = await Promise.all([
      pgPool.query('SELECT * FROM Categoria ORDER BY CodigoCategoria'),
      pgPool.query('SELECT * FROM Cliente ORDER BY CodigoCliente'),
      pgPool.query('SELECT * FROM Producto ORDER BY CodigoProducto'),
      pgPool.query(`
        SELECT p.*, ep.Nombre AS EstadoPedidoNombre
        FROM Pedido p
        JOIN EstadoPedido ep ON p.CodigoEstadoPedido = ep.CodigoEstadoPedido
        ORDER BY p.CodigoPedido
      `),
      pgPool.query(`
        SELECT dp.*, pr.Nombre AS ProductoNombre, cat.Nombre AS CategoriaNombre
        FROM DetallePedido dp
        JOIN Producto pr ON dp.CodigoProducto = pr.CodigoProducto
        JOIN Categoria cat ON pr.CodigoCategoria = cat.CodigoCategoria
        ORDER BY dp.CodigoDetallePedido
      `),
      pgPool.query(`
        SELECT pg.*, mp.Nombre AS MetodoPagoNombre, ep.Nombre AS EstadoPagoNombre
        FROM Pago pg
        JOIN MetodoPago mp ON pg.CodigoMetodoPago = mp.CodigoMetodoPago
        JOIN EstadoPago ep ON pg.CodigoEstadoPago = ep.CodigoEstadoPago
        ORDER BY pg.CodigoPago
      `),
    ]);

    categorias = resCategorias.rows;
    clientes = resClientes.rows;
    productos = resProductos.rows;
    pedidos = resPedidos.rows;
    detalles = resDetalles.rows;
    pagos = resPagos.rows;

    resumen.postgresql = {
      estado: 'OK',
      categorias: categorias.length,
      clientes: clientes.length,
      productos: productos.length,
      pedidos: pedidos.length,
      detalles_pedido: detalles.length,
      pagos: pagos.length,
    };
  } catch (error) {
    console.error('Error leyendo PostgreSQL en /sincronizacion:', error);
    resumen.postgresql = { estado: 'ERROR', detalle: error.message };
    return res.status(500).json({
      mensaje: 'No se pudo leer PostgreSQL. No se sincronizó ningún motor.',
      duracion_ms: Date.now() - inicio,
      resumen,
    });
  }

  try {
    if (!mongoDb) {
      throw new Error('MongoDB no está conectado');
    }

    const clientesMap = new Map(clientes.map((c) => [c.codigocliente, c]));

    const detallesPorPedido = new Map();
    for (const d of detalles) {
      if (!detallesPorPedido.has(d.codigopedido)) {
        detallesPorPedido.set(d.codigopedido, []);
      }
      detallesPorPedido.get(d.codigopedido).push({
        producto_id: Number(d.codigoproducto),
        nombre: d.productonombre,
        categoria: d.categorianombre,
        cantidad: Number(d.cantidad),
        precio_unitario: Number(d.preciounitario),
        subtotal: Number(d.subtotal),
      });
    }

    const pagosPorPedido = new Map();
    for (const pg of pagos) {
      if (!pagosPorPedido.has(pg.codigopedido)) {
        pagosPorPedido.set(pg.codigopedido, []);
      }
      pagosPorPedido.get(pg.codigopedido).push({
        pago_id: Number(pg.codigopago),
        fecha_pago: pg.fechapago,
        monto: Number(pg.monto),
        referencia: pg.referencia,
        metodo_pago: pg.metodopagonombre,
        estado: pg.estadopagonombre,
      });
    }

    const ordenesConsolidadas = pedidos.map((ped) => {
      const cli = clientesMap.get(ped.codigocliente);
      return {
        pedido_id: Number(ped.codigopedido),
        fecha_pedido: ped.fechapedido,
        total: Number(ped.total),
        estado: ped.estadopedidonombre,
        cliente: cli
          ? {
            cliente_id: Number(cli.codigocliente),
            nombre: cli.nombre,
            apellido: cli.apellido,
            correo: cli.correo,
            telefono: cli.telefono,
          }
          : null,
        productos: detallesPorPedido.get(ped.codigopedido) || [],
        pagos: pagosPorPedido.get(ped.codigopedido) || [],
        fecha_sincronizacion: new Date(),
      };
    });

    const colOrdenes = mongoDb.collection('ordenes_consolidadas');
    const borrado = await colOrdenes.deleteMany({});
    resumen.mongodb.documentos_eliminados = borrado.deletedCount;

    if (ordenesConsolidadas.length > 0) {
      const insertResult = await colOrdenes.insertMany(ordenesConsolidadas);
      resumen.mongodb.documentos_insertados = insertResult.insertedCount;
    }

    resumen.mongodb.estado = 'OK';
  } catch (error) {
    console.error('Error sincronizando MongoDB:', error);
    resumen.mongodb.estado = 'ERROR';
    resumen.mongodb.detalle = error.message;
  }

  try {
    const clientesN = clientes.map((r) => ({
      cliente_id: r.codigocliente,
      nombre: r.nombre,
      apellido: r.apellido,
      correo: r.correo,
      telefono: r.telefono,
      fecha_registro: r.fecharegistro ? new Date(r.fecharegistro).toISOString() : null,
      estado: r.estado,
    }));

    const categoriasN = categorias.map((r) => ({
      categoria_id: r.codigocategoria,
      nombre: r.nombre,
      descripcion: r.descripcion,
      activa: r.activa,
    }));

    const productosN = productos.map((r) => ({
      producto_id: r.codigoproducto,
      categoria_id: r.codigocategoria,
      nombre: r.nombre,
      descripcion: r.descripcion,
      precio: Number(r.precio),
      existencia: r.existencia,
      activo: r.activo,
      fecha_creacion: r.fechacreacion ? new Date(r.fechacreacion).toISOString() : null,
    }));

    const pedidosN = pedidos.map((r) => ({
      pedido_id: r.codigopedido,
      cliente_id: r.codigocliente,
      fecha: r.fechapedido ? new Date(r.fechapedido).toISOString() : null,
      total: Number(r.total),
      estado: r.estadopedidonombre || 'desconocido',
    }));

    const detallesN = detalles.map((r) => ({
      pedido_id: r.codigopedido,
      producto_id: r.codigoproducto,
      cantidad: r.cantidad,
      precio_unitario: Number(r.preciounitario),
      subtotal: Number(r.subtotal),
    }));

    const pagosN = pagos.map((r) => ({
      pago_id: r.codigopago,
      pedido_id: r.codigopedido,
      fecha: r.fechapago ? new Date(r.fechapago).toISOString() : null,
      monto: Number(r.monto),
      referencia: r.referencia,
      metodo: r.metodopagonombre || '',
      estado: r.estadopagonombre || '',
    }));

    const cypherDir = path.join(__dirname, 'neo4j', 'cypher');

    const schemaContent = fs.readFileSync(path.join(cypherDir, 'schemma.cypher'), 'utf8');
    const schemaStatements = schemaContent.split(';').map((s) => s.trim()).filter(Boolean);
    for (const stmt of schemaStatements) {
      await executeQuery(stmt);
    }

    await executeQuery('MATCH (n) DETACH DELETE n');

    const cargaContent = fs.readFileSync(path.join(cypherDir, 'carga-masiva.cypher'), 'utf8');
    const blocks = cargaContent.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);

    const datos = {
      clientes: clientesN,
      categorias: categoriasN,
      productos: productosN,
      pedidos: pedidosN,
      detalles: detallesN,
      pagos: pagosN,
    };

    for (const block of blocks) {
      const match = block.match(/UNWIND\s+\$(\w+)/);
      if (!match) continue;
      const key = match[1];
      if (datos[key]) {
        await executeQuery(block, { [key]: datos[key] });
      }
    }

    const conteoNodos = await executeQuery(
      'MATCH (n) RETURN labels(n)[0] AS etiqueta, count(*) AS total ORDER BY etiqueta'
    );
    const conteoRelaciones = await executeQuery(
      'MATCH ()-[r]->() RETURN type(r) AS tipo, count(*) AS total ORDER BY tipo'
    );

    resumen.neo4j.nodos = Object.fromEntries(
      conteoNodos.records.map((r) => [r.get('etiqueta'), r.get('total')])
    );
    resumen.neo4j.relaciones = Object.fromEntries(
      conteoRelaciones.records.map((r) => [r.get('tipo'), r.get('total')])
    );
    resumen.neo4j.estado = 'OK';
  } catch (error) {
    console.error('Error sincronizando Neo4j:', error);
    resumen.neo4j.estado = 'ERROR';
    resumen.neo4j.detalle = error.message;
  }

  const exito = resumen.mongodb.estado === 'OK' && resumen.neo4j.estado === 'OK';

  res.status(exito ? 200 : 207).json({
    mensaje: exito
      ? 'Sincronización completa ejecutada exitosamente'
      : 'Sincronización terminada con errores en al menos un motor',
    duracion_ms: Date.now() - inicio,
    resumen,
  });
});


app.put('/productos/:id/especificaciones', async (req, res) => {
  const productoId = Number(req.params.id);
  const { especificaciones, variantes } = req.body;

  if (!Number.isInteger(productoId) || productoId <= 0) {
    return res.status(400).json({ error: 'El id del producto no es válido' });
  }
  if (especificaciones === undefined || typeof especificaciones !== 'object' || Array.isArray(especificaciones)) {
    return res.status(400).json({ error: 'especificaciones debe ser un objeto' });
  }
  if (variantes !== undefined && !Array.isArray(variantes)) {
    return res.status(400).json({ error: 'variantes debe ser un arreglo' });
  }

  try {
    const existe = await pgPool.query('SELECT 1 FROM Producto WHERE CodigoProducto = $1', [productoId]);
    if (existe.rowCount === 0) {
      return res.status(404).json({ error: 'El producto no existe en PostgreSQL' });
    }
  } catch (error) {
    return res.status(500).json({ error: 'Error al validar el producto en PostgreSQL', detalle: error.message });
  }

  try {
    if (!mongoDb) {
      throw new Error('MongoDB no está conectado');
    }

    const result = await mongoDb.collection('especificaciones_productos').updateOne(
      { producto_id: productoId },
      {
        $set: {
          producto_id: productoId,
          especificaciones,
          variantes: variantes || [],
        },
      },
      { upsert: true }
    );

    res.json({
      mensaje: result.upsertedCount > 0
        ? 'Especificaciones registradas en MongoDB'
        : 'Especificaciones actualizadas en MongoDB',
      producto_id: productoId,
    });
  } catch (error) {
    res.status(503).json({
      error: 'No se pudieron guardar las especificaciones en MongoDB. Puede volver a intentarlo.',
      detalle: error.message,
    });
  }
});


app.get('/mongo/especificaciones/:producto_id', async (req, res) => {
  const productoId = Number(req.params.producto_id);

  if (!Number.isInteger(productoId) || productoId <= 0) {
    return res.status(400).json({ error: 'El id del producto no es válido' });
  }

  try {
    const doc = await mongoDb
      .collection('especificaciones_productos')
      .findOne({ producto_id: productoId }, { projection: { _id: 0 } });

    if (!doc) {
      return res.status(404).json({ error: 'No hay especificaciones registradas para este producto' });
    }

    res.json(doc);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});


app.put('/productos/:id', async (req, res) => {
  const productoId = Number(req.params.id);
  const { precio, existencia, activo } = req.body;

  if (!Number.isInteger(productoId) || productoId <= 0) {
    return res.status(400).json({ error: 'El id del producto no es válido' });
  }
  if (precio === undefined && existencia === undefined && activo === undefined) {
    return res.status(400).json({ error: 'Debe enviar al menos uno de: precio, existencia, activo' });
  }
  if (precio !== undefined && !(Number(precio) >= 0)) {
    return res.status(400).json({ error: 'precio debe ser un número mayor o igual a 0' });
  }
  if (existencia !== undefined && !(Number.isInteger(Number(existencia)) && Number(existencia) >= 0)) {
    return res.status(400).json({ error: 'existencia debe ser un entero mayor o igual a 0' });
  }

  try {
    const result = await pgPool.query(
      `UPDATE Producto
       SET Precio = COALESCE($2, Precio),
           Existencia = COALESCE($3, Existencia),
           Activo = COALESCE($4, Activo)
       WHERE CodigoProducto = $1
       RETURNING *`,
      [
        productoId,
        precio === undefined ? null : precio,
        existencia === undefined ? null : existencia,
        activo === undefined ? null : activo,
      ]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Producto no encontrado' });
    }

    res.json({
      mensaje: 'Producto actualizado en PostgreSQL. Ejecute POST /sincronizacion para reflejarlo en MongoDB y Neo4j.',
      producto: result.rows[0],
    });
  } catch (error) {
    res.status(500).json({ error: 'Error al actualizar el producto en PostgreSQL', detalle: error.message });
  }
});


app.put('/pedidos/:id/estado', async (req, res) => {
  const pedidoId = Number(req.params.id);
  const { estado } = req.body;

  if (!Number.isInteger(pedidoId) || pedidoId <= 0) {
    return res.status(400).json({ error: 'El id del pedido no es válido' });
  }
  if (!estado) {
    return res.status(400).json({ error: 'Debe enviar el estado, por ejemplo ENVIADO' });
  }

  try {
    const est = await pgPool.query(
      'SELECT CodigoEstadoPedido FROM EstadoPedido WHERE UPPER(Nombre) = UPPER($1)',
      [estado]
    );
    if (est.rowCount === 0) {
      return res.status(400).json({ error: `Estado de pedido no existe: ${estado}` });
    }

    const result = await pgPool.query(
      'UPDATE Pedido SET CodigoEstadoPedido = $2 WHERE CodigoPedido = $1 RETURNING *',
      [pedidoId, est.rows[0].codigoestadopedido]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Pedido no encontrado' });
    }

    res.json({
      mensaje: 'Estado del pedido actualizado en PostgreSQL. Ejecute POST /sincronizacion para reflejarlo en MongoDB y Neo4j.',
      pedido: result.rows[0],
      estado: estado.toUpperCase(),
    });
  } catch (error) {
    res.status(500).json({ error: 'Error al actualizar el pedido en PostgreSQL', detalle: error.message });
  }
});


const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Servidor escuchando en el puerto ${PORT}`);
  conectarMongo().catch((err) => {
    console.error('Error conectando a MongoDB:', err.message);
  });
});