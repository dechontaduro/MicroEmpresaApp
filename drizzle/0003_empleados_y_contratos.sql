CREATE TABLE `contratos` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`empleado_id` integer NOT NULL,
	`fecha_ingreso` text NOT NULL,
	`fecha_retiro` text,
	`tipo_contrato` text NOT NULL,
	`fecha_fin_pactada` text,
	`cargo` text NOT NULL,
	`jornada` text NOT NULL,
	`dias_semana` integer,
	`periodicidad_pago` text NOT NULL,
	`modalidad_cotizacion` text NOT NULL,
	`aporta_salud` integer NOT NULL,
	`clase_riesgo_arl` text NOT NULL,
	`eps` text,
	`afp` text,
	`fondo_cesantias` text,
	`caja` text,
	`motivo_retiro` text,
	`observaciones` text,
	`creado_en` text NOT NULL,
	`actualizado_en` text NOT NULL,
	FOREIGN KEY (`empleado_id`) REFERENCES `empleados`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `contratos_empleado` ON `contratos` (`empleado_id`,`fecha_ingreso`);--> statement-breakpoint
CREATE TABLE `salarios_contrato` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`contrato_id` integer NOT NULL,
	`vigente_desde` text NOT NULL,
	`tipo_salario` text NOT NULL,
	`valor` integer NOT NULL,
	`motivo` text NOT NULL,
	`nota` text,
	`creado_en` text NOT NULL,
	FOREIGN KEY (`contrato_id`) REFERENCES `contratos`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `salarios_contrato_fecha` ON `salarios_contrato` (`contrato_id`,`vigente_desde`);--> statement-breakpoint
CREATE TABLE `empleados` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`tipo_documento` text NOT NULL,
	`documento` text NOT NULL,
	`nombres` text NOT NULL,
	`apellidos` text NOT NULL,
	`fecha_nacimiento` text,
	`telefono` text,
	`correo` text,
	`direccion` text,
	`banco` text,
	`tipo_cuenta` text,
	`numero_cuenta` text,
	`notas` text,
	`creado_en` text NOT NULL,
	`actualizado_en` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `empleados_documento_unico` ON `empleados` (`tipo_documento`,`documento`);