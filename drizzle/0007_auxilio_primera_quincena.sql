ALTER TABLE `nomina_empleados` ADD `auxilio_primera_quincena` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `empresa` ADD `auxilio_primera_quincena` integer DEFAULT true NOT NULL;--> statement-breakpoint
UPDATE `nomina_empleados` SET `auxilio_primera_quincena` = min(`pago_primera_quincena`, CAST(round(coalesce((SELECT sum(`valor`) FROM `nomina_lineas` l WHERE l.`nomina_empleado_id` = `nomina_empleados`.`id` AND l.`concepto` = 'auxilio_transporte'), 0) / 2.0) AS INTEGER)) WHERE `pago_primera_quincena` > 0;
