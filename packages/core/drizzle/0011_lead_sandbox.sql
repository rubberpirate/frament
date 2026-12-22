DROP INDEX "lead_org_email_idx";--> statement-breakpoint
ALTER TABLE "lead" ADD COLUMN "sandbox_key" text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "lead_org_email_idx" ON "lead" USING btree ("org_id","sandbox_key","email");