CREATE TABLE IF NOT EXISTS "__EFMigrationsHistory" (
    "MigrationId" character varying(150) NOT NULL,
    "ProductVersion" character varying(32) NOT NULL,
    CONSTRAINT "PK___EFMigrationsHistory" PRIMARY KEY ("MigrationId")
);

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261123061604_InitialCreate') THEN
    CREATE TABLE products (
        "Id" uuid NOT NULL,
        "Name" character varying(160) NOT NULL,
        "Slug" character varying(180) NOT NULL,
        "Description" character varying(2000) NOT NULL,
        "Category" character varying(80) NOT NULL,
        "Price" numeric(12,2) NOT NULL,
        "IsActive" boolean NOT NULL,
        "CreatedAtUtc" timestamp with time zone NOT NULL,
        "UpdatedAtUtc" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_products" PRIMARY KEY ("Id")
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261123061604_InitialCreate') THEN
    CREATE UNIQUE INDEX "IX_products_Slug" ON products ("Slug");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261123061604_InitialCreate') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261123061604_InitialCreate', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261127203000_AddGameMetadata') THEN
    ALTER TABLE products ADD "SteamMetadataJson" text;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261127203000_AddGameMetadata') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261127203000_AddGameMetadata', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130130000_AddSkuMetadata') THEN
    ALTER TABLE products ADD "Platform" character varying(40);
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130130000_AddSkuMetadata') THEN
    ALTER TABLE products ADD "Region" character varying(40);
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130130000_AddSkuMetadata') THEN
    ALTER TABLE products ADD "Edition" character varying(80);
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130130000_AddSkuMetadata') THEN
    ALTER TABLE products ADD "FamilyCode" character varying(120);
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130130000_AddSkuMetadata') THEN
    CREATE INDEX "IX_products_FamilyCode" ON products ("FamilyCode");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130130000_AddSkuMetadata') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261130130000_AddSkuMetadata', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130140000_AddProductFamilies') THEN
    CREATE TABLE product_families (
        "Id" uuid NOT NULL,
        "Code" character varying(120),
        CONSTRAINT "PK_product_families" PRIMARY KEY ("Id")
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130140000_AddProductFamilies') THEN
    CREATE UNIQUE INDEX "IX_product_families_Code" ON product_families ("Code");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130140000_AddProductFamilies') THEN
    ALTER TABLE products ADD "ProductFamilyId" uuid;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130140000_AddProductFamilies') THEN
    INSERT INTO product_families ("Id", "Code")
    SELECT DISTINCT ON ("FamilyCode") "Id", "FamilyCode"
    FROM products WHERE "FamilyCode" IS NOT NULL ORDER BY "FamilyCode", "Id";
    INSERT INTO product_families ("Id", "Code")
    SELECT "Id", NULL FROM products WHERE "FamilyCode" IS NULL;
    UPDATE products p SET "ProductFamilyId" = f."Id"
    FROM product_families f WHERE p."FamilyCode" = f."Code"
        OR (p."FamilyCode" IS NULL AND p."Id" = f."Id");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130140000_AddProductFamilies') THEN
    ALTER TABLE products ALTER COLUMN "ProductFamilyId" SET NOT NULL;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130140000_AddProductFamilies') THEN
    CREATE INDEX "IX_products_ProductFamilyId" ON products ("ProductFamilyId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130140000_AddProductFamilies') THEN
    ALTER TABLE products ADD CONSTRAINT "FK_products_product_families_ProductFamilyId" FOREIGN KEY ("ProductFamilyId") REFERENCES product_families ("Id") ON DELETE RESTRICT;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130140000_AddProductFamilies') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261130140000_AddProductFamilies', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130150000_AddCheapSharkReference') THEN
    ALTER TABLE products ADD "CheapSharkGameId" character varying(20);
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130150000_AddCheapSharkReference') THEN
    ALTER TABLE products ADD "CheapSharkTitle" character varying(200);
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130150000_AddCheapSharkReference') THEN
    ALTER TABLE products ADD "ReferencePriceUsd" numeric(12,2);
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130150000_AddCheapSharkReference') THEN
    ALTER TABLE products ADD "ReferenceExchangeRate" numeric(12,2);
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130150000_AddCheapSharkReference') THEN
    ALTER TABLE products ADD "ReferenceSyncedAtUtc" timestamp with time zone;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130150000_AddCheapSharkReference') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261130150000_AddCheapSharkReference', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130160000_AddPricingRules') THEN
    ALTER TABLE products ADD "PricingMode" character varying(20) NOT NULL DEFAULT 'Manual';
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130160000_AddPricingRules') THEN
    ALTER TABLE products ADD "PricingAdjustment" numeric(12,2) NOT NULL DEFAULT 0.0;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130160000_AddPricingRules') THEN
    ALTER TABLE products ADD "MinimumPrice" numeric(12,2) NOT NULL DEFAULT 0.0;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130160000_AddPricingRules') THEN
    CREATE TABLE product_price_history (
        "Id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "ProductId" uuid NOT NULL, "ProductName" text NOT NULL, "OldPrice" numeric(12,2) NOT NULL,
        "NewPrice" numeric(12,2) NOT NULL, "Source" text NOT NULL,
        "Actor" text NULL, "ActorName" text NULL, "CreatedAtUtc" timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX ix_product_price_history_product ON product_price_history ("ProductId", "CreatedAtUtc");
    CREATE FUNCTION record_product_price() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
        IF NEW."Price" IS DISTINCT FROM OLD."Price" THEN
            INSERT INTO product_price_history ("ProductId", "ProductName", "OldPrice", "NewPrice", "Source", "Actor", "ActorName")
            VALUES (NEW."Id", NEW."Name", OLD."Price", NEW."Price", COALESCE(NULLIF(current_setting('dlm.price_source', true), ''), 'Manual'), NULLIF(current_setting('dlm.price_actor', true), ''), NULLIF(current_setting('dlm.price_actor_name', true), ''));
        END IF;
        RETURN NEW;
    END; $$;
    CREATE TRIGGER product_price_changed AFTER UPDATE OF "Price" ON products FOR EACH ROW EXECUTE FUNCTION record_product_price();
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130160000_AddPricingRules') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261130160000_AddPricingRules', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130233000_AddWarrantyPolicy') THEN
    ALTER TABLE products ADD "WarrantyDays" integer;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130233000_AddWarrantyPolicy') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261130233000_AddWarrantyPolicy', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201040000_AddGameStoreUrl') THEN
    ALTER TABLE products ADD "StoreUrl" text;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201040000_AddGameStoreUrl') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261201040000_AddGameStoreUrl', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201050100_AddLicensePolicy') THEN
    ALTER TABLE products ADD "LicensePolicyJson" text;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201050100_AddLicensePolicy') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261201050100_AddLicensePolicy', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201060000_AddGameDetails') THEN
    ALTER TABLE products ADD "GameDetailsJson" text;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201060000_AddGameDetails') THEN
    ALTER TABLE products ADD "BaseGameId" uuid;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201060000_AddGameDetails') THEN
    CREATE INDEX "IX_products_BaseGameId" ON products ("BaseGameId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201060000_AddGameDetails') THEN
    ALTER TABLE products ADD CONSTRAINT "FK_products_products_BaseGameId" FOREIGN KEY ("BaseGameId") REFERENCES products ("Id") ON DELETE RESTRICT;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201060000_AddGameDetails') THEN
    CREATE TABLE product_catalog_history (
        "Id" uuid PRIMARY KEY DEFAULT gen_random_uuid(), "ProductId" uuid NOT NULL,
        "Action" text NOT NULL, "Actor" text NULL, "ActorName" text NULL,
        "Before" jsonb NULL, "After" jsonb NULL, "CreatedAtUtc" timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX ix_product_catalog_history_product ON product_catalog_history ("ProductId", "CreatedAtUtc");
    CREATE FUNCTION catalog_snapshot(p products) RETURNS jsonb LANGUAGE sql STABLE AS $$
        SELECT jsonb_build_object('Name', p."Name", 'Slug', p."Slug", 'Description', p."Description", 'Category', p."Category",
            'Platform', p."Platform", 'Region', p."Region", 'Edition', p."Edition", 'FamilyCode', p."FamilyCode",
            'StoreUrl', p."StoreUrl", 'WarrantyDays', p."WarrantyDays", 'LicensePolicy', p."LicensePolicyJson"::jsonb,
            'GameDetails', p."GameDetailsJson"::jsonb, 'BaseGameId', p."BaseGameId", 'IsActive', p."IsActive")
    $$;
    CREATE FUNCTION record_catalog_change() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE old_data jsonb; new_data jsonb; product_id uuid;
    BEGIN
        IF TG_OP <> 'INSERT' THEN old_data := catalog_snapshot(OLD); product_id := OLD."Id"; END IF;
        IF TG_OP <> 'DELETE' THEN new_data := catalog_snapshot(NEW); product_id := NEW."Id"; END IF;
        IF old_data IS DISTINCT FROM new_data THEN
            INSERT INTO product_catalog_history ("ProductId", "Action", "Actor", "ActorName", "Before", "After")
            VALUES (product_id, TG_OP, NULLIF(current_setting('dlm.catalog_actor', true), ''), NULLIF(current_setting('dlm.catalog_actor_name', true), ''), old_data, new_data);
        END IF;
        IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
        RETURN NEW;
    END; $$;
    CREATE TRIGGER product_catalog_changed AFTER INSERT OR UPDATE OR DELETE ON products FOR EACH ROW EXECUTE FUNCTION record_catalog_change();
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201060000_AddGameDetails') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261201060000_AddGameDetails', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201070000_AddRegionPublication') THEN
    ALTER TABLE products ADD "RegionPolicyJson" text;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201070000_AddRegionPublication') THEN
    ALTER TABLE products ADD "PublishAtUtc" timestamp with time zone;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201070000_AddRegionPublication') THEN
    CREATE OR REPLACE FUNCTION catalog_snapshot(p products) RETURNS jsonb LANGUAGE sql STABLE AS $$
            SELECT jsonb_build_object('Name', p."Name", 'Slug', p."Slug", 'Description', p."Description", 'Category', p."Category",
                'Platform', p."Platform", 'Region', p."Region", 'Edition', p."Edition", 'FamilyCode', p."FamilyCode",
                'StoreUrl', p."StoreUrl", 'WarrantyDays', p."WarrantyDays", 'LicensePolicy', p."LicensePolicyJson"::jsonb,
                'GameDetails', p."GameDetailsJson"::jsonb, 'BaseGameId', p."BaseGameId", 'IsActive', p."IsActive", 'RegionPolicy', p."RegionPolicyJson"::jsonb, 'PublishAtUtc', p."PublishAtUtc")
        $$;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201070000_AddRegionPublication') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261201070000_AddRegionPublication', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201080000_AddPreorderPlan') THEN
    ALTER TABLE products ADD "PreorderPlanJson" text;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201080000_AddPreorderPlan') THEN
    CREATE OR REPLACE FUNCTION catalog_snapshot(p products) RETURNS jsonb LANGUAGE sql STABLE AS $$
            SELECT jsonb_build_object('Name', p."Name", 'Slug', p."Slug", 'Description', p."Description", 'Category', p."Category",
                'Platform', p."Platform", 'Region', p."Region", 'Edition', p."Edition", 'FamilyCode', p."FamilyCode",
                'StoreUrl', p."StoreUrl", 'WarrantyDays', p."WarrantyDays", 'LicensePolicy', p."LicensePolicyJson"::jsonb,
                'GameDetails', p."GameDetailsJson"::jsonb, 'BaseGameId', p."BaseGameId", 'IsActive', p."IsActive", 'RegionPolicy', p."RegionPolicyJson"::jsonb, 'PublishAtUtc', p."PublishAtUtc", 'PreorderPlan', p."PreorderPlanJson"::jsonb)
        $$;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201080000_AddPreorderPlan') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261201080000_AddPreorderPlan', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201110000_AddPromotionDrafts') THEN
    CREATE TABLE promotion_drafts (
        "Id" uuid PRIMARY KEY,
        "Name" varchar(160) NOT NULL,
        "StartsAtUtc" timestamptz NOT NULL,
        "EndsAtUtc" timestamptz NOT NULL,
        "DiscountPercent" numeric(5,2) NOT NULL CHECK ("DiscountPercent" > 0 AND "DiscountPercent" <= 100),
        "Revision" integer NOT NULL DEFAULT 1 CHECK ("Revision" > 0),
        "UpdatedAtUtc" timestamptz NOT NULL,
        CHECK ("EndsAtUtc" > "StartsAtUtc")
    );
    CREATE TABLE promotion_draft_history (
        "Id" uuid PRIMARY KEY,
        "CampaignId" uuid NOT NULL REFERENCES promotion_drafts("Id"),
        "Revision" integer NOT NULL,
        "Actor" text NOT NULL,
        "Snapshot" jsonb NOT NULL,
        "CreatedAtUtc" timestamptz NOT NULL,
        UNIQUE ("CampaignId", "Revision")
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201110000_AddPromotionDrafts') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261201110000_AddPromotionDrafts', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201110100_AddPromotionRules') THEN
    ALTER TABLE promotion_drafts ADD COLUMN "RulesJson" text NOT NULL DEFAULT '[]';
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201110100_AddPromotionRules') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261201110100_AddPromotionRules', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201110200_AddPromotionLifecycle') THEN
    ALTER TABLE promotion_drafts ADD COLUMN "State" text NOT NULL DEFAULT 'DRAFT'
        CHECK ("State" IN ('DRAFT', 'SCHEDULED', 'STOPPED'));
    CREATE INDEX promotion_schedule_idx ON promotion_drafts ("StartsAtUtc", "EndsAtUtc") WHERE "State" = 'SCHEDULED';
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201110200_AddPromotionLifecycle') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261201110200_AddPromotionLifecycle', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261202110000_AddPromotionLimits') THEN
    ALTER TABLE promotion_drafts ADD COLUMN "QuantityLimit" integer CHECK ("QuantityLimit" BETWEEN 1 AND 1000000),
        ADD COLUMN "CustomerLimit" integer CHECK ("CustomerLimit" BETWEEN 1 AND 1000000),
        ADD COLUMN "VoucherCode" text, ADD COLUMN "VoucherAmount" numeric(12,2) CHECK ("VoucherAmount" > 0),
        ADD COLUMN "StockTarget" integer CHECK ("StockTarget" BETWEEN 1 AND 1000000);
    CREATE UNIQUE INDEX promotion_voucher_code_unique ON promotion_drafts ("VoucherCode") WHERE "VoucherCode" IS NOT NULL;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261202110000_AddPromotionLimits') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261202110000_AddPromotionLimits', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261202120000_AddWishlist') THEN
    CREATE TABLE wishlist_items (
        "Id" uuid PRIMARY KEY, "CustomerId" varchar(64) NOT NULL,
        "ProductId" uuid NOT NULL REFERENCES products("Id") ON DELETE CASCADE,
        "LastPrice" numeric(12,2), "CreatedAtUtc" timestamptz NOT NULL,
        UNIQUE ("CustomerId", "ProductId")
    );
    CREATE INDEX wishlist_product_idx ON wishlist_items ("ProductId");
    CREATE TABLE wishlist_alerts (
        "Id" uuid PRIMARY KEY, "WishlistId" uuid NOT NULL REFERENCES wishlist_items("Id") ON DELETE CASCADE,
        "OldPrice" numeric(12,2) NOT NULL, "NewPrice" numeric(12,2) NOT NULL,
        "CreatedAtUtc" timestamptz NOT NULL, "ReadAtUtc" timestamptz,
        CHECK ("NewPrice" < "OldPrice")
    );
    CREATE INDEX wishlist_alert_idx ON wishlist_alerts ("WishlistId", "CreatedAtUtc" DESC);
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261202120000_AddWishlist') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261202120000_AddWishlist', '10.0.4');
    END IF;
END $EF$;
COMMIT;

