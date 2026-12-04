CREATE TABLE "clip_metrics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clip_id" uuid NOT NULL,
	"views" integer DEFAULT 0 NOT NULL,
	"reach" integer DEFAULT 0 NOT NULL,
	"likes" integer DEFAULT 0 NOT NULL,
	"saves" integer DEFAULT 0 NOT NULL,
	"shares" integer DEFAULT 0 NOT NULL,
	"comments" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "clip_metrics_clip_id_unique" UNIQUE("clip_id")
);
--> statement-breakpoint
ALTER TABLE "clips" ALTER COLUMN "cover" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "clips" ADD COLUMN "page" varchar(100);--> statement-breakpoint
ALTER TABLE "clip_metrics" ADD CONSTRAINT "clip_metrics_clip_id_clips_id_fk" FOREIGN KEY ("clip_id") REFERENCES "public"."clips"("id") ON DELETE cascade ON UPDATE no action;