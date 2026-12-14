CREATE TABLE `empresa` (
	`id` integer PRIMARY KEY NOT NULL,
	`nombre` text NOT NULL,
	`tipo_documento` text NOT NULL,
	`documento` text NOT NULL,
	`tipo_persona` text NOT NULL,
	`direccion` text,
	`telefono` text,
	`correo` text,
	`actualizado_en` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `parametros_anuales` (
	`anio` integer PRIMARY KEY NOT NULL,
	`smmlv` integer NOT NULL,
	`auxilio_transporte` integer NOT NULL,
	`tope_auxilio_smmlv` real NOT NULL,
	`salud_empleado` real NOT NULL,
	`salud_empleador` real NOT NULL,
	`pension_empleado` real NOT NULL,
	`pension_empleador` real NOT NULL,
	`caja` real NOT NULL,
	`icbf` real NOT NULL,
	`sena` real NOT NULL,
	`aplica_exoneracion_114` integer NOT NULL,
	`incapacidad_general` real NOT NULL,
	`tarifas_arl` text NOT NULL,
	`fondo_solidaridad` text NOT NULL,
	`notas` text,
	`actualizado_en` text NOT NULL
);
