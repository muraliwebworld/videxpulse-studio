CREATE TABLE "extracted_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"source_workflow_id" uuid,
	"source_type" text DEFAULT 'manual' NOT NULL,
	"merchant_name" text NOT NULL,
	"amount" text NOT NULL,
	"currency" text DEFAULT 'INR' NOT NULL,
	"billing_cycle" text DEFAULT 'Monthly' NOT NULL,
	"category" text DEFAULT 'General' NOT NULL,
	"is_recurring" boolean DEFAULT false NOT NULL,
	"receipt_date" text,
	"next_renewal_date" text,
	"confidence" text DEFAULT '0.50' NOT NULL,
	"raw_text" text DEFAULT '' NOT NULL,
	"metadata_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "extracted_records" ADD CONSTRAINT "extracted_records_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "extracted_records" ADD CONSTRAINT "extracted_records_source_workflow_id_workflows_id_fk" FOREIGN KEY ("source_workflow_id") REFERENCES "public"."workflows"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "extracted_records_user_id_idx" ON "extracted_records" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "extracted_records_user_date_idx" ON "extracted_records" USING btree ("user_id","receipt_date");