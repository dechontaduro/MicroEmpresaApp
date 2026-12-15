CREATE TABLE `nomina_empleados` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`nomina_id` integer NOT NULL,
	`contrato_id` integer NOT NULL,
	`nombre` text NOT NULL,
	`documento` text NOT NULL,
	`cargo` text NOT NULL,
	`periodicidad_pago` text NOT NULL,
	`dias_laborados` integer,
	`desde` text,
	`hasta` text,
	`dias` text,
	`ibc` text,
	`exonerado` integer DEFAULT false NOT NULL,
	`devengado` integer DEFAULT 0 NOT NULL,
	`deducciones` integer DEFAULT 0 NOT NULL,
	`neto` integer DEFAULT 0 NOT NULL,
	`aportes_empleador` integer DEFAULT 0 NOT NULL,
	`provisiones` integer DEFAULT 0 NOT NULL,
	`pago_primera_quincena` integer DEFAULT 0 NOT NULL,
	`avisos` text NOT NULL,
	`error` text,
	FOREIGN KEY (`nomina_id`) REFERENCES `nominas`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`contrato_id`) REFERENCES `contratos`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `nomina_empleados_contrato` ON `nomina_empleados` (`nomina_id`,`contrato_id`);--> statement-breakpoint
CREATE TABLE `nomina_lineas` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`nomina_empleado_id` integer NOT NULL,
	`orden` integer NOT NULL,
	`concepto` text NOT NULL,
	`tipo` text NOT NULL,
	`valor` integer NOT NULL,
	`dias` real,
	`base` real,
	`porcentaje` real,
	`pagador` text,
	`explicacion` text NOT NULL,
	FOREIGN KEY (`nomina_empleado_id`) REFERENCES `nomina_empleados`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `nomina_lineas_empleado` ON `nomina_lineas` (`nomina_empleado_id`);--> statement-breakpoint
CREATE TABLE `nominas` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`anio` integer NOT NULL,
	`mes` integer NOT NULL,
	`estado` text NOT NULL,
	`origen` text DEFAULT 'sistema' NOT NULL,
	`fecha_cierre` text,
	`cerrada_por` integer,
	`calculada_en` text NOT NULL,
	`creado_en` text NOT NULL,
	`actualizado_en` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `nominas_mes` ON `nominas` (`anio`,`mes`);--> statement-breakpoint
CREATE TABLE `novedades` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`contrato_id` integer NOT NULL,
	`tipo` text NOT NULL,
	`fecha_inicio` text NOT NULL,
	`fecha_fin` text NOT NULL,
	`dias_previos` integer,
	`nota` text,
	`creado_en` text NOT NULL,
	`actualizado_en` text NOT NULL,
	FOREIGN KEY (`contrato_id`) REFERENCES `contratos`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `novedades_contrato_fecha` ON `novedades` (`contrato_id`,`fecha_inicio`);