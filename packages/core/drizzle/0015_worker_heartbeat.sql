CREATE TABLE "worker_heartbeat" (
	"id" text PRIMARY KEY NOT NULL,
	"beat_at" timestamp DEFAULT now() NOT NULL
);
