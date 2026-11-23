CREATE TABLE "enlaces_ubicacion" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "enlaces_ubicacion_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"vehiculo_id" integer NOT NULL,
	"token_hash" text NOT NULL,
	"motivo" text,
	"creado_por" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expira_at" timestamp with time zone NOT NULL,
	"revocado_at" timestamp with time zone,
	"revocado_por" integer,
	"accesos" integer DEFAULT 0 NOT NULL,
	"ultimo_acceso_at" timestamp with time zone,
	CONSTRAINT "enlaces_ubicacion_vigencia" CHECK ("enlaces_ubicacion"."expira_at" > "enlaces_ubicacion"."created_at")
);
--> statement-breakpoint
ALTER TABLE "enlaces_ubicacion" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "instalaciones" ADD COLUMN "ubicacion_lat" numeric(9, 6);--> statement-breakpoint
ALTER TABLE "instalaciones" ADD COLUMN "ubicacion_lon" numeric(9, 6);--> statement-breakpoint
ALTER TABLE "instalaciones" ADD COLUMN "ubicacion_precision" integer;--> statement-breakpoint
ALTER TABLE "instalaciones" ADD COLUMN "ubicacion_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "enlaces_ubicacion" ADD CONSTRAINT "enlaces_ubicacion_vehiculo_id_vehiculos_id_fk" FOREIGN KEY ("vehiculo_id") REFERENCES "public"."vehiculos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enlaces_ubicacion" ADD CONSTRAINT "enlaces_ubicacion_creado_por_usuarios_id_fk" FOREIGN KEY ("creado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "enlaces_ubicacion" ADD CONSTRAINT "enlaces_ubicacion_revocado_por_usuarios_id_fk" FOREIGN KEY ("revocado_por") REFERENCES "public"."usuarios"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "enlaces_ubicacion_token_unico" ON "enlaces_ubicacion" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "enlaces_ubicacion_vehiculo_idx" ON "enlaces_ubicacion" USING btree ("vehiculo_id");--> statement-breakpoint
ALTER TABLE "instalaciones" ADD CONSTRAINT "instalaciones_ubicacion_completa" CHECK (("instalaciones"."ubicacion_lat" IS NULL) = ("instalaciones"."ubicacion_lon" IS NULL) AND ("instalaciones"."ubicacion_lat" IS NULL) = ("instalaciones"."ubicacion_at" IS NULL));--> statement-breakpoint
ALTER TABLE "instalaciones" ADD CONSTRAINT "instalaciones_ubicacion_rango" CHECK ("instalaciones"."ubicacion_lat" IS NULL OR ("instalaciones"."ubicacion_lat" BETWEEN -90 AND 90 AND "instalaciones"."ubicacion_lon" BETWEEN -180 AND 180));