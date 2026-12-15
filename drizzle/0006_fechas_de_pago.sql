ALTER TABLE `nominas` ADD `fecha_pago_primera` text;--> statement-breakpoint
ALTER TABLE `nominas` ADD `fecha_pago_segunda` text;--> statement-breakpoint
ALTER TABLE `nominas` ADD `primera_pagada` integer DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE `nominas` SET `fecha_pago_primera` = printf('%04d-%02d-15', `anio`, `mes`), `fecha_pago_segunda` = date(printf('%04d-%02d-01', `anio`, `mes`), '+1 month', '-1 day') WHERE `fecha_pago_primera` IS NULL;
