CREATE TABLE IF NOT EXISTS "__EFMigrationsHistory" (
    "MigrationId" character varying(150) NOT NULL,
    "ProductVersion" character varying(32) NOT NULL,
    CONSTRAINT "PK___EFMigrationsHistory" PRIMARY KEY ("MigrationId")
);

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261125131914_InitialCreate') THEN
    CREATE TABLE license_keys (
        "Id" uuid NOT NULL,
        "ProductId" uuid NOT NULL,
        "EncryptedKey" text NOT NULL,
        "KeyFingerprint" character varying(64) NOT NULL,
        "Status" character varying(20) NOT NULL,
        "OrderId" uuid,
        "OrderItemId" uuid,
        "CustomerId" character varying(255),
        "CreatedAtUtc" timestamp with time zone NOT NULL,
        "AssignedAtUtc" timestamp with time zone,
        CONSTRAINT "PK_license_keys" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_license_keys_Status" CHECK ("Status" IN ('AVAILABLE', 'ASSIGNED', 'DISABLED'))
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261125131914_InitialCreate') THEN
    CREATE INDEX "IX_license_keys_CustomerId" ON license_keys ("CustomerId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261125131914_InitialCreate') THEN
    CREATE UNIQUE INDEX "IX_license_keys_KeyFingerprint" ON license_keys ("KeyFingerprint");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261125131914_InitialCreate') THEN
    CREATE INDEX "IX_license_keys_OrderId" ON license_keys ("OrderId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261125131914_InitialCreate') THEN
    CREATE UNIQUE INDEX "IX_license_keys_OrderItemId" ON license_keys ("OrderItemId") WHERE "OrderItemId" IS NOT NULL;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261125131914_InitialCreate') THEN
    CREATE INDEX "IX_license_keys_ProductId_Status" ON license_keys ("ProductId", "Status");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261125131914_InitialCreate') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261125131914_InitialCreate', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261125164625_AddLicenseAllocation') THEN
    CREATE TABLE allocation_results (
        "OrderId" uuid NOT NULL,
        "CustomerId" character varying(255) NOT NULL,
        "Status" character varying(20) NOT NULL,
        "RequestFingerprint" character varying(64) NOT NULL,
        "RoutingKey" character varying(100) NOT NULL,
        "Payload" jsonb NOT NULL,
        "ProcessedAtUtc" timestamp with time zone NOT NULL,
        "PublishedAtUtc" timestamp with time zone,
        "RetryCount" integer NOT NULL,
        "NextRetryAtUtc" timestamp with time zone NOT NULL,
        "LastError" character varying(500),
        CONSTRAINT "PK_allocation_results" PRIMARY KEY ("OrderId")
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261125164625_AddLicenseAllocation') THEN
    CREATE INDEX "IX_allocation_results_PublishedAtUtc_NextRetryAtUtc" ON allocation_results ("PublishedAtUtc", "NextRetryAtUtc");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261125164625_AddLicenseAllocation') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261125164625_AddLicenseAllocation', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126041503_AddLicenseReplacement') THEN
    CREATE TABLE license_replacements (
        "TicketId" uuid NOT NULL,
        "OrderId" uuid NOT NULL,
        "OrderItemId" uuid NOT NULL,
        "ProductId" uuid NOT NULL,
        "OldLicenseId" uuid NOT NULL,
        "NewLicenseId" uuid NOT NULL,
        "CustomerId" character varying(255) NOT NULL,
        "HandledBy" character varying(255) NOT NULL,
        "CreatedAtUtc" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_license_replacements" PRIMARY KEY ("TicketId"),
        CONSTRAINT "FK_license_replacements_license_keys_NewLicenseId" FOREIGN KEY ("NewLicenseId") REFERENCES license_keys ("Id") ON DELETE RESTRICT,
        CONSTRAINT "FK_license_replacements_license_keys_OldLicenseId" FOREIGN KEY ("OldLicenseId") REFERENCES license_keys ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126041503_AddLicenseReplacement') THEN
    CREATE UNIQUE INDEX "IX_license_replacements_NewLicenseId" ON license_replacements ("NewLicenseId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126041503_AddLicenseReplacement') THEN
    CREATE UNIQUE INDEX "IX_license_replacements_OldLicenseId" ON license_replacements ("OldLicenseId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126041503_AddLicenseReplacement') THEN
    CREATE INDEX "IX_license_replacements_OrderId" ON license_replacements ("OrderId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126041503_AddLicenseReplacement') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261126041503_AddLicenseReplacement', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126105632_AddLicenseRevealTracking') THEN
    ALTER TABLE license_keys ADD "RevealedAtUtc" timestamp with time zone;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126105632_AddLicenseRevealTracking') THEN
    UPDATE license_keys
    SET "RevealedAtUtc" =
        COALESCE("AssignedAtUtc", "CreatedAtUtc")
    WHERE "RevealedAtUtc" IS NULL
      AND (
          "Status" = 'ASSIGNED'
          OR "AssignedAtUtc" IS NOT NULL
      );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126105632_AddLicenseRevealTracking') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261126105632_AddLicenseRevealTracking', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126114323_AddLicenseRefundGuard') THEN
    CREATE TABLE license_refund_guards (
        "OrderId" uuid NOT NULL,
        "RequestId" uuid NOT NULL,
        "CustomerId" character varying(255) NOT NULL,
        "Mode" character varying(32) NOT NULL,
        "Status" character varying(20) NOT NULL,
        "CreatedAtUtc" timestamp with time zone NOT NULL,
        "FinalizedAtUtc" timestamp with time zone,
        CONSTRAINT "PK_license_refund_guards" PRIMARY KEY ("OrderId"),
        CONSTRAINT "CK_license_refund_guard_mode" CHECK ("Mode" IN ('UNREVEALED', 'OUT_OF_STOCK', 'VERIFIED_DEFECT')),
        CONSTRAINT "CK_license_refund_guard_status" CHECK ("Status" IN ('PREPARED', 'FINALIZED'))
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126114323_AddLicenseRefundGuard') THEN
    CREATE UNIQUE INDEX "IX_license_refund_guards_RequestId" ON license_refund_guards ("RequestId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126114323_AddLicenseRefundGuard') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261126114323_AddLicenseRefundGuard', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261127193000_AddKinguinMockOrders') THEN
    CREATE TABLE kinguin_mock_orders (
        "Id" uuid NOT NULL,
        "ProductId" uuid NOT NULL,
        "SupplierProductId" character varying(128) NOT NULL,
        "OwnerId" character varying(255) NOT NULL,
        "Quantity" integer NOT NULL,
        "TotalCost" numeric(18,2) NOT NULL,
        "EncryptedKeys" text NOT NULL,
        "CreatedAtUtc" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_kinguin_mock_orders" PRIMARY KEY ("Id")
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261127193000_AddKinguinMockOrders') THEN
    CREATE INDEX "IX_kinguin_mock_orders_SupplierProductId" ON kinguin_mock_orders ("SupplierProductId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261127193000_AddKinguinMockOrders') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261127193000_AddKinguinMockOrders', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261127200000_AddKinguinMockWorkflow') THEN
    ALTER TABLE kinguin_mock_orders ADD "Status" character varying(32) NOT NULL DEFAULT 'MOCK_FULFILLED';
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261127200000_AddKinguinMockWorkflow') THEN
    ALTER TABLE kinguin_mock_orders ADD "NextPublishAtUtc" timestamp with time zone;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261127200000_AddKinguinMockWorkflow') THEN
    CREATE INDEX "IX_kinguin_mock_orders_Status_NextPublishAtUtc" ON kinguin_mock_orders ("Status", "NextPublishAtUtc");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261127200000_AddKinguinMockWorkflow') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261127200000_AddKinguinMockWorkflow', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128090000_AddLicenseImportBatches') THEN
    CREATE TABLE license_import_batches (
        "Id" uuid NOT NULL,
        "ProductId" uuid NOT NULL,
        "SupplierName" character varying(160) NOT NULL,
        "Reference" character varying(120),
        "UnitCostVnd" numeric(18,2),
        "Method" character varying(16) NOT NULL,
        "ImportedBy" character varying(255) NOT NULL,
        "CreatedAtUtc" timestamp with time zone NOT NULL,
        "Total" integer NOT NULL,
        "Imported" integer NOT NULL,
        "Duplicates" integer NOT NULL,
        "Invalid" integer NOT NULL,
        CONSTRAINT "PK_license_import_batches" PRIMARY KEY ("Id")
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128090000_AddLicenseImportBatches') THEN
    CREATE INDEX "IX_license_import_batches_CreatedAtUtc" ON license_import_batches ("CreatedAtUtc");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128090000_AddLicenseImportBatches') THEN
    ALTER TABLE license_keys ADD "ImportBatchId" uuid;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128090000_AddLicenseImportBatches') THEN
    CREATE INDEX "IX_license_keys_ImportBatchId" ON license_keys ("ImportBatchId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128090000_AddLicenseImportBatches') THEN
    ALTER TABLE license_keys ADD CONSTRAINT "FK_license_keys_license_import_batches_ImportBatchId" FOREIGN KEY ("ImportBatchId") REFERENCES license_import_batches ("Id") ON DELETE RESTRICT;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128090000_AddLicenseImportBatches') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261128090000_AddLicenseImportBatches', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128100000_AddSuppliers') THEN
    CREATE TABLE suppliers (
        "Id" uuid NOT NULL,
        "Name" character varying(160) NOT NULL,
        "NormalizedName" character varying(160) NOT NULL,
        "Website" character varying(500),
        "Email" character varying(255),
        "Phone" character varying(80),
        "Notes" character varying(2000),
        "IsActive" boolean NOT NULL,
        "CreatedAtUtc" timestamp with time zone NOT NULL,
        "UpdatedAtUtc" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_suppliers" PRIMARY KEY ("Id")
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128100000_AddSuppliers') THEN
    CREATE UNIQUE INDEX "IX_suppliers_NormalizedName" ON suppliers ("NormalizedName");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128100000_AddSuppliers') THEN
    ALTER TABLE license_import_batches ADD "SupplierId" uuid;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128100000_AddSuppliers') THEN
    INSERT INTO suppliers ("Id", "Name", "NormalizedName", "IsActive", "CreatedAtUtc", "UpdatedAtUtc")
    SELECT md5(lower(btrim("SupplierName")))::uuid, min(btrim("SupplierName")), lower(btrim("SupplierName")), true, min("CreatedAtUtc"), now()
    FROM license_import_batches
    WHERE btrim("SupplierName") <> '' AND "SupplierName" <> 'Unspecified (legacy import)'
    GROUP BY lower(btrim("SupplierName"));
    UPDATE license_import_batches b SET "SupplierId" = s."Id"
    FROM suppliers s WHERE lower(btrim(b."SupplierName")) = s."NormalizedName";
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128100000_AddSuppliers') THEN
    CREATE INDEX "IX_license_import_batches_SupplierId" ON license_import_batches ("SupplierId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128100000_AddSuppliers') THEN
    ALTER TABLE license_import_batches ADD CONSTRAINT "FK_license_import_batches_suppliers_SupplierId" FOREIGN KEY ("SupplierId") REFERENCES suppliers ("Id") ON DELETE RESTRICT;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128100000_AddSuppliers') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261128100000_AddSuppliers', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128110000_AddSupplierApiConfiguration') THEN
    CREATE TABLE supplier_api_configurations (
        "Provider" character varying(32) NOT NULL,
        "EncryptedApiKey" text NOT NULL,
        "UpdatedAtUtc" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_supplier_api_configurations" PRIMARY KEY ("Provider")
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128110000_AddSupplierApiConfiguration') THEN
    CREATE TABLE supplier_product_mappings (
        "Provider" character varying(32) NOT NULL,
        "Mode" character varying(16) NOT NULL,
        "ProductId" uuid NOT NULL,
        "SupplierProductId" character varying(128) NOT NULL,
        CONSTRAINT "PK_supplier_product_mappings" PRIMARY KEY ("Provider", "Mode", "ProductId")
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128110000_AddSupplierApiConfiguration') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261128110000_AddSupplierApiConfiguration', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130230000_AddInventoryMovements') THEN
    CREATE TABLE inventory_history_start ("StartedAtUtc" timestamptz NOT NULL);
    INSERT INTO inventory_history_start VALUES (clock_timestamp());
    CREATE TABLE inventory_movements (
        "Id" bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        "ProductId" uuid NOT NULL, "LicenseId" uuid NOT NULL,
        "OrderId" uuid NULL, "Kind" text NOT NULL,
        "UnitCostVnd" numeric(18,2) NULL, "Method" text NULL,
        "CreatedAtUtc" timestamptz NOT NULL DEFAULT clock_timestamp()
    );
    CREATE INDEX inventory_movements_product_idx ON inventory_movements ("ProductId", "Id" DESC);
    CREATE INDEX inventory_movements_order_idx ON inventory_movements ("OrderId");
    CREATE FUNCTION record_inventory_movement() RETURNS trigger LANGUAGE plpgsql AS $fn$
    DECLARE kind text; order_id uuid; unit_cost numeric(18,2); source_method text;
    BEGIN
        IF TG_OP = 'INSERT' THEN
            kind := 'IMPORT'; order_id := NEW."OrderId";
        ELSIF OLD."Status" = NEW."Status" THEN
            RETURN NEW;
        ELSIF NEW."Status" = 'ASSIGNED' THEN
            kind := 'ASSIGN'; order_id := NEW."OrderId";
        ELSIF NEW."Status" = 'AVAILABLE' THEN
            kind := 'RETURN'; order_id := OLD."OrderId";
        ELSIF NEW."Status" = 'DISABLED' THEN
            kind := 'DISABLE'; order_id := OLD."OrderId";
        ELSE
            RETURN NEW;
        END IF;
        SELECT b."UnitCostVnd", b."Method" INTO unit_cost, source_method
          FROM license_import_batches b WHERE b."Id" = NEW."ImportBatchId";
        INSERT INTO inventory_movements ("ProductId", "LicenseId", "OrderId", "Kind", "UnitCostVnd", "Method")
          VALUES (NEW."ProductId", NEW."Id", order_id, kind, unit_cost, source_method);
        RETURN NEW;
    END;
    $fn$;
    CREATE TRIGGER inventory_movement_trigger AFTER INSERT OR UPDATE OF "Status" ON license_keys
      FOR EACH ROW EXECUTE FUNCTION record_inventory_movement();
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130230000_AddInventoryMovements') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261130230000_AddInventoryMovements', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201040200_AddLicenseSerial') THEN
    ALTER TABLE license_keys ADD "SerialNumber" text NOT NULL DEFAULT ('DLM-' || upper(replace(gen_random_uuid()::text, '-', '')));
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201040200_AddLicenseSerial') THEN
    CREATE UNIQUE INDEX "IX_license_keys_SerialNumber" ON license_keys ("SerialNumber");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201040200_AddLicenseSerial') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261201040200_AddLicenseSerial', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201050000_AddManagedActivation') THEN
    CREATE TABLE managed_activations (
        "LicenseId" uuid NOT NULL,
        "OrderId" uuid NOT NULL,
        "CustomerId" character varying(255) NOT NULL,
        "ConfiguredBy" character varying(255) NOT NULL,
        "ActivationLimit" integer NOT NULL,
        "ActivationCount" integer NOT NULL,
        "DeviceLimit" integer NOT NULL,
        "AllowTransfer" boolean NOT NULL,
        "CreatedAtUtc" timestamp with time zone NOT NULL,
        "ExpiresAtUtc" timestamp with time zone,
        "EventsJson" jsonb NOT NULL,
        CONSTRAINT "PK_managed_activations" PRIMARY KEY ("LicenseId"),
        CONSTRAINT "CK_managed_activation_limits" CHECK ("ActivationLimit" BETWEEN 1 AND 100 AND "DeviceLimit" BETWEEN 1 AND 10 AND "DeviceLimit" <= "ActivationLimit" AND "ActivationCount" BETWEEN 0 AND "ActivationLimit"),
        CONSTRAINT "FK_managed_activations_license_keys_LicenseId" FOREIGN KEY ("LicenseId") REFERENCES license_keys ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201050000_AddManagedActivation') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261201050000_AddManagedActivation', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201100001_AddPreorderCancelGuard') THEN
    ALTER TABLE license_keys DROP CONSTRAINT "CK_license_keys_Status";
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201100001_AddPreorderCancelGuard') THEN
    ALTER TABLE license_keys ADD CONSTRAINT "CK_license_keys_Status" CHECK ("Status" IN ('AVAILABLE', 'ASSIGNED', 'DISABLED', 'RESERVED'));
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201100001_AddPreorderCancelGuard') THEN
    CREATE OR REPLACE FUNCTION record_inventory_movement() RETURNS trigger LANGUAGE plpgsql AS $fn$
    DECLARE kind text; order_id uuid; unit_cost numeric(18,2); source_method text;
    BEGIN
        IF TG_OP = 'INSERT' THEN
            kind := 'IMPORT'; order_id := NEW."OrderId";
        ELSIF OLD."Status" = NEW."Status" THEN
            RETURN NEW;
        ELSIF NEW."Status" = 'RESERVED' THEN
            kind := 'RESERVE'; order_id := NEW."OrderId";
        ELSIF OLD."Status" = 'RESERVED' AND NEW."Status" = 'AVAILABLE' THEN
            kind := 'RELEASE'; order_id := OLD."OrderId";
        ELSIF NEW."Status" = 'ASSIGNED' THEN
            kind := 'ASSIGN'; order_id := NEW."OrderId";
        ELSIF NEW."Status" = 'AVAILABLE' THEN
            kind := 'RETURN'; order_id := OLD."OrderId";
        ELSIF NEW."Status" = 'DISABLED' THEN
            kind := 'DISABLE'; order_id := OLD."OrderId";
        ELSE
            RETURN NEW;
        END IF;
        SELECT b."UnitCostVnd", b."Method" INTO unit_cost, source_method
          FROM license_import_batches b WHERE b."Id" = NEW."ImportBatchId";
        INSERT INTO inventory_movements ("ProductId", "LicenseId", "OrderId", "Kind", "UnitCostVnd", "Method")
          VALUES (NEW."ProductId", NEW."Id", order_id, kind, unit_cost, source_method);
        RETURN NEW;
    END;
    $fn$;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201100001_AddPreorderCancelGuard') THEN
    ALTER TABLE license_refund_guards DROP CONSTRAINT "CK_license_refund_guard_mode";
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201100001_AddPreorderCancelGuard') THEN
    ALTER TABLE license_refund_guards ADD CONSTRAINT "CK_license_refund_guard_mode" CHECK ("Mode" IN ('UNREVEALED', 'OUT_OF_STOCK', 'VERIFIED_DEFECT', 'PREORDER_CANCEL'));
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201100001_AddPreorderCancelGuard') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261201100001_AddPreorderCancelGuard', '10.0.4');
    END IF;
END $EF$;
COMMIT;

