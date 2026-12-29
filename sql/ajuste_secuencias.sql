SELECT setval(pg_get_serial_sequence('producto', 'codigoproducto'),
              COALESCE((SELECT MAX(CodigoProducto) FROM Producto), 1));
SELECT setval(pg_get_serial_sequence('pedido', 'codigopedido'),
              COALESCE((SELECT MAX(CodigoPedido) FROM Pedido), 1));
SELECT setval(pg_get_serial_sequence('detallepedido', 'codigodetallepedido'),
              COALESCE((SELECT MAX(CodigoDetallePedido) FROM DetallePedido), 1));
SELECT setval(pg_get_serial_sequence('pago', 'codigopago'),
              COALESCE((SELECT MAX(CodigoPago) FROM Pago), 1));
