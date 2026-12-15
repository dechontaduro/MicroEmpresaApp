-- Rol administrador del sistema (id = 1). Tiene todos los permisos por código,
-- así que no necesita filas en permisos_rol.
INSERT OR IGNORE INTO `roles` (`id`, `nombre`, `descripcion`, `es_sistema`)
VALUES (1, 'Administrador', 'Acceso total a todos los módulos', 1);
