ALTER TABLE "agent" ADD COLUMN "draft_eval_cases" jsonb;--> statement-breakpoint
ALTER TABLE "agent_version" ADD COLUMN "eval_cases" jsonb;