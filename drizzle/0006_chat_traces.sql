CREATE TYPE "public"."chat_provider_kind" AS ENUM('anthropic', 'openai', 'openai-gateway');--> statement-breakpoint
CREATE TYPE "public"."chat_trace_kind" AS ENUM('message', 'command', 'press');--> statement-breakpoint
CREATE TYPE "public"."chat_trace_outcome" AS ENUM('reply', 'proposal', 'invalid', 'noop', 'ai_error', 'busy', 'no_key', 'too_long', 'not_linked', 'duplicate', 'applied', 'cancelled', 'stale', 'expired', 'command', 'failed');--> statement-breakpoint
CREATE TABLE "chat_traces" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"parent_id" uuid,
	"proposal_id" uuid,
	"kind" "chat_trace_kind" NOT NULL,
	"outcome" "chat_trace_outcome" NOT NULL,
	"error_code" text,
	"prompt_version" text,
	"provider" "chat_provider_kind",
	"model" text,
	"ops_count" smallint,
	"op_kinds" text[] DEFAULT '{}'::text[] NOT NULL,
	"history_len" smallint,
	"ai_attempts" smallint,
	"tokens_in" integer,
	"tokens_out" integer,
	"tokens_cache_read" integer,
	"tokens_cache_write" integer,
	"total_ms" integer NOT NULL,
	"steps" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "chat_traces" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "chat_proposals" ADD COLUMN "trace_id" uuid;--> statement-breakpoint
ALTER TABLE "chat_traces" ADD CONSTRAINT "chat_traces_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "chat_traces_user_created_idx" ON "chat_traces" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "chat_traces_created_idx" ON "chat_traces" USING btree ("created_at");