ALTER TABLE `pagos_prestaciones` ADD `nomina_id` integer REFERENCES nominas(id) ON DELETE cascade;--> statement-breakpoint
ALTER TABLE `nominas` ADD `incluye_prima` integer DEFAULT false NOT NULL;