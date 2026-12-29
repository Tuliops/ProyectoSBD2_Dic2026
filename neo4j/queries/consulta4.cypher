// Consultar los pedidos de un cliente, incluyendo sus productos y pagos asociados.
MATCH (c:Cliente {cliente_id: $cliente_id})-[:REALIZA]->(pe:Pedido)
RETURN
  c.nombre AS CLIENTE,
  pe.pedido_id AS pedido_id,
  pe.fecha AS fecha,
  pe.estado AS estado,
  pe.total AS total,
  [(pe)-[r:CONTIENE]->(pr:Producto) | {
      producto: pr.nombre,
      cantidad: r.cantidad,
      precio_unitario: r.precio_unitario
  }] AS productos,
  [(pe)-[:TIENE_PAGO]->(pa:Pago) | {
      pago_id: pa.pago_id,
      monto: pa.monto,
      metodo: pa.metodo,
      estado: pa.estado
  }] AS pagos
ORDER BY fecha DESC;
