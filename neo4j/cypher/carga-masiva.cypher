// clientes
UNWIND $clientes AS fila
MERGE (c:Cliente {cliente_id: fila.cliente_id})
SET c.nombre = fila.nombre,
    c.apellido = fila.apellido,
    c.correo = fila.correo,
    c.telefono = fila.telefono,
    c.fecha_registro = toString(fila.fecha_registro),
    c.estado = fila.estado;

// categorias
UNWIND $categorias AS fila
MERGE (ca:Categoria {categoria_id: fila.categoria_id})
SET ca.nombre = fila.nombre,
    ca.descripcion = fila.descripcion,
    ca.activa = fila.activa;

//  productos y  Relacion pertenece_a
UNWIND $productos AS fila
MERGE (pr:Producto {producto_id: fila.producto_id})
SET pr.nombre = fila.nombre,
    pr.descripcion = fila.descripcion,
    pr.precio = fila.precio,
    pr.existencia = fila.existencia,
    pr.activo = fila.activo,
    pr.fecha_creacion = toString(fila.fecha_creacion)
WITH pr, fila
// se crea la realcion producto PERTENECE_a categoria 
MATCH (ca:Categoria {categoria_id: fila.categoria_id})
MERGE (pr)-[:PERTENECE_A]->(ca);

//  pedidos y relacion realiza
UNWIND $pedidos AS fila
MERGE (pe:Pedido {pedido_id: fila.pedido_id})
SET pe.fecha = toString(fila.fecha),
    pe.total = fila.total,
    pe.estado = fila.estado
WITH pe, fila
//relacion CLIENTE REALIZA PEIDIDO
MATCH (c:Cliente {cliente_id: fila.cliente_id})
MERGE (c)-[:REALIZA]->(pe);

//  detalles  y verificacion de las proiedades que debe de tener contiene con propiedades
UNWIND $detalles AS fila
MATCH (pe:Pedido {pedido_id: fila.pedido_id})
MATCH (pr:Producto {producto_id: fila.producto_id})
MERGE (pe)-[r:CONTIENE]->(pr)
SET r.cantidad = fila.cantidad,
    r.precio_unitario = fila.precio_unitario,
    r.subtotal = fila.subtotal;

//  pagos y relacion tiene_pago
UNWIND $pagos AS fila
MERGE (pa:Pago {pago_id: fila.pago_id})
SET pa.fecha = toString(fila.fecha),
    pa.monto = fila.monto,
    pa.referencia = fila.referencia,
    pa.metodo = fila.metodo,
    pa.estado = fila.estado
WITH pa, fila
// RELACION PEIDIO TIENE_PAGO
MATCH (pe:Pedido {pedido_id: fila.pedido_id})
MERGE (pe)-[:TIENE_PAGO]->(pa);