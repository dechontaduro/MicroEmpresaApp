CREATE TABLE `liquidacion_lineas` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`liquidacion_id` integer NOT NULL,
	`orden` integer NOT NULL,
	`concepto` text NOT NULL,
	`tipo` text NOT NULL,
	`valor` integer NOT NULL,
	`dias` real,
	`base` integer,
	`periodo` text,
	`desde` text,
	`hasta` text,
	`descontado` integer,
	`explicacion` text NOT NULL,
	FOREIGN KEY (`liquidacion_id`) REFERENCES `liquidaciones`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `liquidacion_lineas_liquidacion` ON `liquidacion_lineas` (`liquidacion_id`);--> statement-breakpoint
CREATE TABLE `liquidaciones` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`contrato_id` integer NOT NULL,
	`tipo` text NOT NULL,
	`anio` integer NOT NULL,
	`desde` text NOT NULL,
	`hasta` text NOT NULL,
	`salario_desde` text,
	`incluir` text NOT NULL,
	`estado` text NOT NULL,
	`version` integer,
	`origen` text DEFAULT 'sistema' NOT NULL,
	`nombre` text NOT NULL,
	`documento` text NOT NULL,
	`cargo` text NOT NULL,
	`dias` integer NOT NULL,
	`dias_vacaciones_pendientes` real NOT NULL,
	`devengado` integer NOT NULL,
	`deducciones` integer NOT NULL,
	`neto` integer NOT NULL,
	`aportes_empleador` integer NOT NULL,
	`avisos` text NOT NULL,
	`nota` text,
	`creada_por` integer,
	`creada_en` text NOT NULL,
	`reemplazada_en` text,
	FOREIGN KEY (`contrato_id`) REFERENCES `contratos`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `liquidaciones_contrato` ON `liquidaciones` (`contrato_id`,`anio`);--> statement-breakpoint
CREATE TABLE `pagos_prestaciones` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`contrato_id` integer NOT NULL,
	`concepto` text NOT NULL,
	`desde` text NOT NULL,
	`hasta` text NOT NULL,
	`valor` integer NOT NULL,
	`dias` real,
	`fecha_pago` text,
	`origen` text NOT NULL,
	`liquidacion_id` integer,
	`nota` text,
	`creado_en` text NOT NULL,
	FOREIGN KEY (`contrato_id`) REFERENCES `contratos`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`liquidacion_id`) REFERENCES `liquidaciones`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `pagos_prestaciones_contrato` ON `pagos_prestaciones` (`contrato_id`);