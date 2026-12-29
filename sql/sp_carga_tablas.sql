CREATE OR REPLACE PROCEDURE sp_carga_tablas()
LANGUAGE plpgsql
AS $$
BEGIN
    
    Insert into MetodoPago(Nombre)
    Select PT.Nombre from (
        Select distinct metodo_pago  as Nombre from Pago_Temporal
    ) PT
    left join MetodoPago MP on MP.Nombre = PT.Nombre
    where MP.CodigoMetodoPago is null;

    Insert into EstadoPago(Nombre)
    Select PT.Nombre from (
        Select distinct estado  as Nombre from Pago_Temporal
    ) PT
    left join EstadoPago EP on EP.Nombre = PT.Nombre
    where EP.CodigoEstadoPago is null;

    Insert into EstadoPedido(Nombre)
    Select PT.Nombre from (
        Select distinct estado  as Nombre from Pedido_Temporal
    ) PT
    left join EstadoPedido EP on EP.Nombre = PT.Nombre
    where EP.CodigoEstadoPedido is null;

    Insert into Categoria(CodigoCategoria, Nombre, Descripcion, activa)
    Select CT.categoria_id, CT.nombre, CT.descripcion, CT.activa
    from Categoria_Temporal CT
    left join Categoria C on C.CodigoCategoria = CT.categoria_id
    where C.CodigoCategoria is null
    order by CT.categoria_id
    ON CONFLICT DO NOTHING;

    Insert into Cliente(CodigoCliente, Nombre, Apellido, Correo,Telefono,FechaRegistro,Estado)
    Select CT.cliente_id, CT.nombres, CT.apellidos, CT.correo, CT.Telefono, CT.Fecha_registro, 
    case when LOWER(TRIM(CT.estado)) = 'activo' then cast(TRUE AS BOOLEAN) else cast(FALSE AS BOOLEAN) end
    from Cliente_Temporal CT
    left join Cliente C on C.CodigoCliente = CT.cliente_id
    where C.CodigoCliente is null
    order by CT.cliente_id
    ON CONFLICT DO NOTHING;
    
    Insert into Producto(CodigoProducto, CodigoCategoria, Nombre, Descripcion,Precio,Existencia,Activo,FechaCreacion)
    Select PT.producto_id, PT.categoria_id,PT.nombre, PT.descripcion, PT.precio, PT.existencias, PT.activo,PT.Fecha_creacion
    from Producto_Temporal PT
    left join Producto P on P.CodigoProducto = PT.producto_id
    where P.CodigoProducto is null
    order by PT.producto_id
    ON CONFLICT DO NOTHING;
    
    Insert into Pedido(CodigoPedido, CodigoCliente, CodigoEstadoPedido, FechaPedido,Total)
    Select PT.pedido_id, PT.cliente_id,EP.CodigoEstadoPedido,PT.fecha_pedido,PT.total
    from Pedido_Temporal PT
    inner join EstadoPedido EP on EP.Nombre = PT.estado
    left join Pedido P on P.CodigoPedido = PT.pedido_id
    where P.CodigoPedido is null
    order by PT.pedido_id
    ON CONFLICT DO NOTHING;
    
    Insert into DetallePedido(CodigoDetallePedido, CodigoPedido, CodigoProducto, Cantidad,PrecioUnitario,Subtotal)
    Select DT.detalle_id, DT.pedido_id,DT.producto_id,DT.cantidad,DT.precio_unitario,DT.subtotal
    from DetallePedido_Temporal DT
    left join DetallePedido DP on DP.CodigoDetallePedido = DT.detalle_id
    where DP.CodigoDetallePedido is null
    order by DT.detalle_id
    ON CONFLICT DO NOTHING;

    Insert into Pago(CodigoPago, CodigoPedido, CodigoMetodoPago, CodigoEstadoPago,FechaPago,Monto, Referencia)
    Select PT.pago_id, PT.pedido_id,MP.CodigoMetodoPago, EP.CodigoEstadoPago,PT.fecha_pago,PT.monto, PT.Referencia
    from Pago_Temporal PT
    inner join MetodoPago MP on MP.Nombre = PT.metodo_pago
    inner join EstadoPago EP on EP.Nombre = PT.estado
    left join Pago P on P.CodigoPago = PT.pago_id
    where P.CodigoPago is null
    order by PT.pago_id
    ON CONFLICT DO NOTHING;

END;
$$;