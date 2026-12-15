CREATE TABLE `auditoria` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`fecha` text NOT NULL,
	`usuario_id` integer,
	`usuario` text,
	`modulo` text NOT NULL,
	`accion` text NOT NULL,
	`entidad` text,
	`entidad_id` text,
	`detalle` text
);
--> statement-breakpoint
CREATE INDEX `auditoria_fecha_idx` ON `auditoria` (`fecha`);--> statement-breakpoint
CREATE TABLE `permisos_rol` (
	`rol_id` integer NOT NULL,
	`modulo` text NOT NULL,
	`puede_ver` integer DEFAULT false NOT NULL,
	`puede_editar` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`rol_id`, `modulo`),
	FOREIGN KEY (`rol_id`) REFERENCES `roles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `roles` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`nombre` text NOT NULL,
	`descripcion` text,
	`es_sistema` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `roles_nombre_unique` ON `roles` (`nombre`);--> statement-breakpoint
CREATE TABLE `usuarios` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`nombre` text NOT NULL,
	`usuario` text NOT NULL,
	`hash_clave` text NOT NULL,
	`rol_id` integer NOT NULL,
	`activo` integer DEFAULT true NOT NULL,
	`debe_cambiar_clave` integer DEFAULT false NOT NULL,
	`intentos_fallidos` integer DEFAULT 0 NOT NULL,
	`bloqueado_hasta` text,
	`ultimo_ingreso` text,
	`creado_en` text NOT NULL,
	`actualizado_en` text NOT NULL,
	FOREIGN KEY (`rol_id`) REFERENCES `roles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `usuarios_usuario_unique` ON `usuarios` (`usuario`);