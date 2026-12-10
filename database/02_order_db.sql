CREATE TABLE IF NOT EXISTS "__EFMigrationsHistory" (
    "MigrationId" character varying(150) NOT NULL,
    "ProductVersion" character varying(32) NOT NULL,
    CONSTRAINT "PK___EFMigrationsHistory" PRIMARY KEY ("MigrationId")
);

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261123061608_InitialCreate') THEN
    CREATE TABLE orders (
        "Id" uuid NOT NULL,
        "KeycloakUserId" character varying(64) NOT NULL,
        "CustomerEmail" character varying(256),
        "TotalAmount" numeric(12,2) NOT NULL,
        "Status" character varying(20) NOT NULL,
        "CreatedAtUtc" timestamp with time zone NOT NULL,
        "PaymentRef" character varying(64),
        "VnpTransactionNo" character varying(32),
        "VnpPayDate" character varying(14),
        "PaidAtUtc" timestamp with time zone,
        "PaidEventSentAtUtc" timestamp with time zone,
        CONSTRAINT "PK_orders" PRIMARY KEY ("Id")
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261123061608_InitialCreate') THEN
    CREATE TABLE order_items (
        "Id" uuid NOT NULL,
        "OrderId" uuid NOT NULL,
        "ProductId" uuid NOT NULL,
        "Price" numeric(12,2) NOT NULL,
        CONSTRAINT "PK_order_items" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_order_items_orders_OrderId" FOREIGN KEY ("OrderId") REFERENCES orders ("Id") ON DELETE CASCADE
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261123061608_InitialCreate') THEN
    CREATE INDEX "IX_order_items_OrderId" ON order_items ("OrderId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261123061608_InitialCreate') THEN
    CREATE INDEX "IX_orders_KeycloakUserId" ON orders ("KeycloakUserId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261123061608_InitialCreate') THEN
    CREATE INDEX "IX_orders_PaymentRef" ON orders ("PaymentRef");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261123061608_InitialCreate') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261123061608_InitialCreate', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261125154611_AddTransactionalOutbox') THEN
    CREATE TABLE outbox_messages (
        "Id" uuid NOT NULL,
        "AggregateId" uuid NOT NULL,
        "RoutingKey" character varying(100) NOT NULL,
        "Payload" jsonb NOT NULL,
        "CreatedAtUtc" timestamp with time zone NOT NULL,
        "PublishedAtUtc" timestamp with time zone,
        "RetryCount" integer NOT NULL,
        "NextRetryAtUtc" timestamp with time zone NOT NULL,
        "LastError" character varying(500),
        CONSTRAINT "PK_outbox_messages" PRIMARY KEY ("Id")
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261125154611_AddTransactionalOutbox') THEN
    CREATE UNIQUE INDEX "IX_outbox_messages_AggregateId_RoutingKey" ON outbox_messages ("AggregateId", "RoutingKey");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261125154611_AddTransactionalOutbox') THEN
    CREATE INDEX "IX_outbox_messages_PublishedAtUtc_NextRetryAtUtc" ON outbox_messages ("PublishedAtUtc", "NextRetryAtUtc");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261125154611_AddTransactionalOutbox') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261125154611_AddTransactionalOutbox', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261125171457_AddOrderFulfillment') THEN
    CREATE TABLE fulfillment_results (
        "OrderId" uuid NOT NULL,
        "Status" character varying(20) NOT NULL,
        "Payload" jsonb NOT NULL,
        "ProcessedAtUtc" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_fulfillment_results" PRIMARY KEY ("OrderId"),
        CONSTRAINT "FK_fulfillment_results_orders_OrderId" FOREIGN KEY ("OrderId") REFERENCES orders ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261125171457_AddOrderFulfillment') THEN
    CREATE INDEX "IX_fulfillment_results_Status" ON fulfillment_results ("Status");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261125171457_AddOrderFulfillment') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261125171457_AddOrderFulfillment', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126035738_AddCustomerSupport') THEN
    CREATE TABLE support_tickets (
        "Id" uuid NOT NULL,
        "OrderId" uuid NOT NULL,
        "LicenseId" uuid,
        "CustomerId" character varying(64) NOT NULL,
        "Category" character varying(32) NOT NULL,
        "Subject" character varying(150) NOT NULL,
        "Description" character varying(3000) NOT NULL,
        "Status" character varying(20) NOT NULL,
        "AssignedRole" character varying(32) NOT NULL,
        "HandledBy" character varying(64),
        "Version" uuid NOT NULL,
        "CreatedAtUtc" timestamp with time zone NOT NULL,
        "UpdatedAtUtc" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_support_tickets" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_support_tickets_orders_OrderId" FOREIGN KEY ("OrderId") REFERENCES orders ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126035738_AddCustomerSupport') THEN
    CREATE TABLE support_messages (
        "Id" uuid NOT NULL,
        "TicketId" uuid NOT NULL,
        "SenderId" character varying(64) NOT NULL,
        "SenderRole" character varying(32) NOT NULL,
        "Content" character varying(3000) NOT NULL,
        "CreatedAtUtc" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_support_messages" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_support_messages_support_tickets_TicketId" FOREIGN KEY ("TicketId") REFERENCES support_tickets ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126035738_AddCustomerSupport') THEN
    CREATE INDEX "IX_support_messages_TicketId_CreatedAtUtc" ON support_messages ("TicketId", "CreatedAtUtc");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126035738_AddCustomerSupport') THEN
    CREATE INDEX "IX_support_tickets_AssignedRole_Status" ON support_tickets ("AssignedRole", "Status");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126035738_AddCustomerSupport') THEN
    CREATE INDEX "IX_support_tickets_CustomerId" ON support_tickets ("CustomerId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126035738_AddCustomerSupport') THEN
    CREATE UNIQUE INDEX "IX_support_tickets_OrderId_Category" ON support_tickets ("OrderId", "Category") WHERE "Status" IN ('OPEN', 'IN_PROGRESS');
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126035738_AddCustomerSupport') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261126035738_AddCustomerSupport', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126112537_AddOrderPaymentMethod') THEN
    ALTER TABLE orders ADD "PaymentMethod" character varying(20) NOT NULL DEFAULT 'VNPAY';
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126112537_AddOrderPaymentMethod') THEN
    ALTER TABLE orders ADD CONSTRAINT "CK_orders_payment_method" CHECK ("PaymentMethod" IN ('VNPAY', 'WALLET'));
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126112537_AddOrderPaymentMethod') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261126112537_AddOrderPaymentMethod', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126115518_AddRefundOperations') THEN
    CREATE TABLE refund_operations (
        "OrderId" uuid NOT NULL,
        "RequestId" uuid NOT NULL,
        "CustomerId" character varying(64) NOT NULL,
        "PaymentRef" character varying(64) NOT NULL,
        "Mode" character varying(32) NOT NULL,
        "Reason" character varying(500) NOT NULL,
        "RequestedBy" character varying(64) NOT NULL,
        "DefectiveLicenseId" uuid,
        "Status" character varying(20) NOT NULL,
        "RefundId" uuid,
        "CreatedAtUtc" timestamp with time zone NOT NULL,
        "UpdatedAtUtc" timestamp with time zone NOT NULL,
        "NextRetryAtUtc" timestamp with time zone NOT NULL,
        "RetryCount" integer NOT NULL,
        "LastError" character varying(500),
        CONSTRAINT "PK_refund_operations" PRIMARY KEY ("OrderId"),
        CONSTRAINT "CK_refund_operations_mode" CHECK ("Mode" IN ('UNREVEALED', 'OUT_OF_STOCK', 'VERIFIED_DEFECT')),
        CONSTRAINT "CK_refund_operations_status" CHECK ("Status" IN ('REQUESTED', 'PREPARED', 'CREDITED', 'COMPLETED', 'REJECTED')),
        CONSTRAINT "FK_refund_operations_orders_OrderId" FOREIGN KEY ("OrderId") REFERENCES orders ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126115518_AddRefundOperations') THEN
    CREATE UNIQUE INDEX "IX_refund_operations_RequestId" ON refund_operations ("RequestId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126115518_AddRefundOperations') THEN
    CREATE INDEX "IX_refund_operations_Status_NextRetryAtUtc" ON refund_operations ("Status", "NextRetryAtUtc");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126115518_AddRefundOperations') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261126115518_AddRefundOperations', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126120000_AddVerifiedCustomerEmail') THEN
    ALTER TABLE orders ADD "CustomerEmailVerified" boolean NOT NULL DEFAULT FALSE;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126120000_AddVerifiedCustomerEmail') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261126120000_AddVerifiedCustomerEmail', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261127010000_RemoveLegacyCustomerSupport') THEN
    DROP TABLE support_messages;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261127010000_RemoveLegacyCustomerSupport') THEN
    DROP TABLE support_tickets;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261127010000_RemoveLegacyCustomerSupport') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261127010000_RemoveLegacyCustomerSupport', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128062445_AddPartnerApiAndWebhooks') THEN
    CREATE TABLE partner_order_requests (
        "Id" uuid NOT NULL,
        "PartnerId" character varying(48) NOT NULL,
        "IdempotencyKey" character varying(64) NOT NULL,
        "RequestHash" character varying(64) NOT NULL,
        "ExternalReference" character varying(128),
        "OrderId" uuid NOT NULL,
        "CreatedAtUtc" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_partner_order_requests" PRIMARY KEY ("Id"),
        CONSTRAINT "FK_partner_order_requests_orders_OrderId" FOREIGN KEY ("OrderId") REFERENCES orders ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128062445_AddPartnerApiAndWebhooks') THEN
    CREATE TABLE partner_webhook_deliveries (
        "Id" uuid NOT NULL,
        "PartnerId" character varying(48) NOT NULL,
        "OrderId" uuid NOT NULL,
        "EventType" character varying(40) NOT NULL,
        "Payload" jsonb NOT NULL,
        "Status" character varying(20) NOT NULL,
        "AttemptCount" integer NOT NULL,
        "LastStatusCode" integer,
        "LastError" character varying(500),
        "CreatedAtUtc" timestamp with time zone NOT NULL,
        "NextRetryAtUtc" timestamp with time zone NOT NULL,
        "DeliveredAtUtc" timestamp with time zone,
        CONSTRAINT "PK_partner_webhook_deliveries" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_partner_webhook_deliveries_event" CHECK ("EventType" IN ('partner.order.completed', 'partner.order.refunded')),
        CONSTRAINT "CK_partner_webhook_deliveries_status" CHECK ("Status" IN ('PENDING', 'DELIVERED', 'FAILED', 'SKIPPED'))
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128062445_AddPartnerApiAndWebhooks') THEN
    CREATE TABLE partner_webhook_endpoints (
        "PartnerId" character varying(48) NOT NULL,
        "CallbackUrl" character varying(500) NOT NULL,
        "SigningSecret" character varying(128) NOT NULL,
        "IsActive" boolean NOT NULL,
        "CreatedAtUtc" timestamp with time zone NOT NULL,
        "UpdatedAtUtc" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_partner_webhook_endpoints" PRIMARY KEY ("PartnerId")
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128062445_AddPartnerApiAndWebhooks') THEN
    CREATE UNIQUE INDEX "IX_partner_order_requests_OrderId" ON partner_order_requests ("OrderId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128062445_AddPartnerApiAndWebhooks') THEN
    CREATE UNIQUE INDEX "IX_partner_order_requests_PartnerId_IdempotencyKey" ON partner_order_requests ("PartnerId", "IdempotencyKey");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128062445_AddPartnerApiAndWebhooks') THEN
    CREATE UNIQUE INDEX "IX_partner_webhook_deliveries_OrderId_EventType" ON partner_webhook_deliveries ("OrderId", "EventType");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128062445_AddPartnerApiAndWebhooks') THEN
    CREATE INDEX "IX_partner_webhook_deliveries_PartnerId_CreatedAtUtc" ON partner_webhook_deliveries ("PartnerId", "CreatedAtUtc");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128062445_AddPartnerApiAndWebhooks') THEN
    CREATE INDEX "IX_partner_webhook_deliveries_Status_NextRetryAtUtc" ON partner_webhook_deliveries ("Status", "NextRetryAtUtc");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128062445_AddPartnerApiAndWebhooks') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261128062445_AddPartnerApiAndWebhooks', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130120000_RemovePartnerApi') THEN
    DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM partner_order_requests p JOIN orders o ON o."Id" = p."OrderId" WHERE o."Status" NOT IN ('COMPLETED', 'REFUNDED', 'CANCELED')) THEN
            RAISE EXCEPTION 'Resolve legacy partner orders before cleanup';
        END IF;
    END $$;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130120000_RemovePartnerApi') THEN
    DROP TABLE partner_order_requests;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130120000_RemovePartnerApi') THEN
    DROP TABLE partner_webhook_deliveries;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130120000_RemovePartnerApi') THEN
    DROP TABLE partner_webhook_endpoints;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130120000_RemovePartnerApi') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261130120000_RemovePartnerApi', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130233100_AddWarrantySnapshot') THEN
    ALTER TABLE order_items ADD "WarrantyDays" integer;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130233100_AddWarrantySnapshot') THEN
    ALTER TABLE order_items ADD "ActivationPlatform" text;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130233100_AddWarrantySnapshot') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261130233100_AddWarrantySnapshot', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201040100_AddStoreUrlSnapshot') THEN
    ALTER TABLE order_items ADD "StoreUrl" text;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201040100_AddStoreUrlSnapshot') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261201040100_AddStoreUrlSnapshot', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201050200_AddLicensePolicySnapshot') THEN
    ALTER TABLE order_items ADD "LicensePolicyJson" text;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201050200_AddLicensePolicySnapshot') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261201050200_AddLicensePolicySnapshot', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201070100_AddRegionSnapshot') THEN
    ALTER TABLE order_items ADD "ActivationCountry" text;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201070100_AddRegionSnapshot') THEN
    ALTER TABLE order_items ADD "RegionPolicyJson" text;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201070100_AddRegionSnapshot') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261201070100_AddRegionSnapshot', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201090000_AddPreorderReservation') THEN
    ALTER TABLE orders ADD "PreorderDeliveryAtUtc" timestamp with time zone;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201090000_AddPreorderReservation') THEN
    ALTER TABLE orders ADD "ReservationExpiresAtUtc" timestamp with time zone;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201090000_AddPreorderReservation') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261201090000_AddPreorderReservation', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201100000_AddPreorderDeliveryHistory') THEN
    ALTER TABLE outbox_messages ADD "CanceledAtUtc" timestamp with time zone;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201100000_AddPreorderDeliveryHistory') THEN
    ALTER TABLE refund_operations DROP CONSTRAINT "CK_refund_operations_mode";
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201100000_AddPreorderDeliveryHistory') THEN
    ALTER TABLE refund_operations ADD CONSTRAINT "CK_refund_operations_mode" CHECK ("Mode" IN ('UNREVEALED', 'OUT_OF_STOCK', 'VERIFIED_DEFECT', 'PREORDER_CANCEL'));
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201100000_AddPreorderDeliveryHistory') THEN
    CREATE TABLE preorder_delivery_history (
        "Id" uuid PRIMARY KEY,
        "OrderId" uuid NOT NULL REFERENCES orders("Id") ON DELETE RESTRICT,
        "PreviousAtUtc" timestamptz NOT NULL,
        "DeliveryAtUtc" timestamptz NOT NULL CHECK ("DeliveryAtUtc" > "PreviousAtUtc"),
        "ChangedAtUtc" timestamptz NOT NULL,
        "ChangedBy" text NOT NULL,
        "Reason" varchar(500) NOT NULL
    );
    CREATE INDEX "IX_preorder_delivery_history_OrderId_ChangedAtUtc"
        ON preorder_delivery_history ("OrderId", "ChangedAtUtc");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261201100000_AddPreorderDeliveryHistory') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261201100000_AddPreorderDeliveryHistory', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261202100000_AddPromotionSnapshot') THEN
    ALTER TABLE order_items ADD "PromotionSnapshotJson" text;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261202100000_AddPromotionSnapshot') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261202100000_AddPromotionSnapshot', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261202110100_AddPromotionHolds') THEN
    CREATE TABLE promotion_holds (
        "CampaignId" uuid NOT NULL,
        "OrderId" uuid NOT NULL REFERENCES orders("Id") ON DELETE RESTRICT,
        "CustomerId" varchar(64) NOT NULL,
        "Quantity" integer NOT NULL CHECK ("Quantity" BETWEEN 1 AND 20),
        PRIMARY KEY ("CampaignId", "OrderId")
    );
    CREATE INDEX promotion_holds_customer_idx ON promotion_holds ("CampaignId", "CustomerId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261202110100_AddPromotionHolds') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261202110100_AddPromotionHolds', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261202110200_AddTaxSnapshot') THEN
    ALTER TABLE orders ADD "TaxRatePercent" numeric(5,2);
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261202110200_AddTaxSnapshot') THEN
    ALTER TABLE orders ADD "TaxAmount" numeric(12,2);
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261202110200_AddTaxSnapshot') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261202110200_AddTaxSnapshot', '10.0.4');
    END IF;
END $EF$;
COMMIT;

