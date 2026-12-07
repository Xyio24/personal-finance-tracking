ALTER TYPE "public"."transaction_type" ADD VALUE 'asset_buy';--> statement-breakpoint
ALTER TYPE "public"."transaction_type" ADD VALUE 'asset_sell';--> statement-breakpoint
CREATE TABLE "assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"icon" text NOT NULL,
	"color" text NOT NULL,
	"value" bigint NOT NULL,
	"purchase_price" bigint,
	"purchase_date" date,
	"note" text,
	"released_on" date,
	"sale_price" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assets_amounts" CHECK ("assets"."value" >= 0 and ("assets"."purchase_price" is null or "assets"."purchase_price" > 0)
        and ("assets"."sale_price" is null or ("assets"."sale_price" > 0 and "assets"."released_on" is not null)))
);
--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "transactions_shape";--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "asset_id" uuid;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assets_user_id_idx" ON "assets" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_asset_id_assets_id_fk" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transactions_asset_idx" ON "transactions" USING btree ("asset_id");--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_asset_shape" CHECK (("transactions"."type"::text in ('asset_buy', 'asset_sell')) = ("transactions"."asset_id" is not null));--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_shape" CHECK (("transactions"."type"::text = 'transfer' and "transactions"."to_account_id" is not null and "transactions"."category_id" is null and "transactions"."goal_id" is null and "transactions"."debt_id" is null and "transactions"."to_account_id" <> "transactions"."account_id")
        or ("transactions"."type"::text in ('income', 'expense') and "transactions"."category_id" is not null and "transactions"."to_account_id" is null and "transactions"."goal_id" is null and "transactions"."debt_id" is null)
        or ("transactions"."type"::text in ('saving_deposit', 'saving_withdrawal') and "transactions"."goal_id" is not null and "transactions"."to_account_id" is null and "transactions"."category_id" is null and "transactions"."debt_id" is null)
        or ("transactions"."type"::text in ('debt_borrow', 'debt_lend', 'debt_repay', 'debt_collect') and "transactions"."debt_id" is not null and "transactions"."to_account_id" is null and "transactions"."category_id" is null and "transactions"."goal_id" is null)
        or ("transactions"."type"::text in ('adjustment_in', 'adjustment_out') and "transactions"."to_account_id" is null and "transactions"."category_id" is null and "transactions"."goal_id" is null and "transactions"."debt_id" is null)
        or ("transactions"."type"::text in ('asset_buy', 'asset_sell') and "transactions"."to_account_id" is null and "transactions"."category_id" is null and "transactions"."goal_id" is null and "transactions"."debt_id" is null));