CREATE TABLE IF NOT EXISTS "__EFMigrationsHistory" (
    "MigrationId" character varying(150) NOT NULL,
    "ProductVersion" character varying(32) NOT NULL,
    CONSTRAINT "PK___EFMigrationsHistory" PRIMARY KEY ("MigrationId")
);

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126073729_InitialCreate') THEN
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
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126073729_InitialCreate') THEN
    CREATE TABLE payments (
        "Id" uuid NOT NULL,
        "OrderId" uuid NOT NULL,
        "CustomerId" character varying(64) NOT NULL,
        "Amount" numeric(12,2) NOT NULL,
        "PaymentRef" character varying(64) NOT NULL,
        "Status" character varying(20) NOT NULL,
        "VnpTransactionNo" character varying(32),
        "VnpPayDate" character varying(14),
        "CreatedAtUtc" timestamp with time zone NOT NULL,
        "ExpiresAtUtc" timestamp with time zone NOT NULL,
        "PaidAtUtc" timestamp with time zone,
        CONSTRAINT "PK_payments" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_payments_amount" CHECK ("Amount" > 0),
        CONSTRAINT "CK_payments_status" CHECK ("Status" IN ('PENDING', 'SUCCEEDED', 'FAILED', 'REFUNDING', 'REFUNDED'))
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126073729_InitialCreate') THEN
    CREATE TABLE refunds (
        "Id" uuid NOT NULL,
        "PaymentId" uuid NOT NULL,
        "RequestId" uuid NOT NULL,
        "Amount" numeric(12,2) NOT NULL,
        "Reason" character varying(500) NOT NULL,
        "RequestedBy" character varying(64) NOT NULL,
        "Status" character varying(20) NOT NULL,
        "ProviderRefundRef" character varying(64),
        "CreatedAtUtc" timestamp with time zone NOT NULL,
        "CompletedAtUtc" timestamp with time zone,
        CONSTRAINT "PK_refunds" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_refunds_amount" CHECK ("Amount" > 0),
        CONSTRAINT "CK_refunds_status" CHECK ("Status" IN ('PENDING', 'PROCESSING', 'SUCCEEDED', 'FAILED', 'UNKNOWN')),
        CONSTRAINT "FK_refunds_payments_PaymentId" FOREIGN KEY ("PaymentId") REFERENCES payments ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126073729_InitialCreate') THEN
    CREATE UNIQUE INDEX "IX_outbox_messages_AggregateId_RoutingKey" ON outbox_messages ("AggregateId", "RoutingKey");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126073729_InitialCreate') THEN
    CREATE INDEX "IX_outbox_messages_PublishedAtUtc_NextRetryAtUtc" ON outbox_messages ("PublishedAtUtc", "NextRetryAtUtc");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126073729_InitialCreate') THEN
    CREATE INDEX "IX_payments_CustomerId" ON payments ("CustomerId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126073729_InitialCreate') THEN
    CREATE UNIQUE INDEX "IX_payments_OrderId" ON payments ("OrderId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126073729_InitialCreate') THEN
    CREATE UNIQUE INDEX "IX_payments_PaymentRef" ON payments ("PaymentRef");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126073729_InitialCreate') THEN
    CREATE INDEX "IX_payments_Status" ON payments ("Status");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126073729_InitialCreate') THEN
    CREATE UNIQUE INDEX "IX_refunds_PaymentId" ON refunds ("PaymentId") WHERE "Status" IN ('PENDING', 'PROCESSING', 'UNKNOWN', 'SUCCEEDED');
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126073729_InitialCreate') THEN
    CREATE UNIQUE INDEX "IX_refunds_RequestId" ON refunds ("RequestId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126073729_InitialCreate') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261126073729_InitialCreate', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126081200_EnforceUniqueProviderTransaction') THEN
    CREATE UNIQUE INDEX "IX_payments_VnpTransactionNo" ON payments ("VnpTransactionNo") WHERE "VnpTransactionNo" IS NOT NULL;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126081200_EnforceUniqueProviderTransaction') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261126081200_EnforceUniqueProviderTransaction', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126110212_AddWalletLedger') THEN
    CREATE TABLE wallets (
        "Id" uuid NOT NULL,
        "CustomerId" character varying(64) NOT NULL,
        "Balance" numeric(18,2) NOT NULL,
        "CreatedAtUtc" timestamp with time zone NOT NULL,
        "UpdatedAtUtc" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_wallets" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_wallets_balance" CHECK ("Balance" >= 0)
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126110212_AddWalletLedger') THEN
    CREATE TABLE wallet_transactions (
        "Id" uuid NOT NULL,
        "WalletId" uuid NOT NULL,
        "Type" character varying(20) NOT NULL,
        "Amount" numeric(18,2) NOT NULL,
        "BalanceAfter" numeric(18,2) NOT NULL,
        "ReferenceId" uuid NOT NULL,
        "CreatedAtUtc" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_wallet_transactions" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_wallet_transactions_amount" CHECK ("Amount" > 0),
        CONSTRAINT "CK_wallet_transactions_balance" CHECK ("BalanceAfter" >= 0),
        CONSTRAINT "CK_wallet_transactions_type" CHECK ("Type" IN ('REFUND', 'PURCHASE')),
        CONSTRAINT "FK_wallet_transactions_wallets_WalletId" FOREIGN KEY ("WalletId") REFERENCES wallets ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126110212_AddWalletLedger') THEN
    CREATE UNIQUE INDEX "IX_wallet_transactions_Type_ReferenceId" ON wallet_transactions ("Type", "ReferenceId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126110212_AddWalletLedger') THEN
    CREATE INDEX "IX_wallet_transactions_WalletId_CreatedAtUtc" ON wallet_transactions ("WalletId", "CreatedAtUtc");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126110212_AddWalletLedger') THEN
    CREATE UNIQUE INDEX "IX_wallets_CustomerId" ON wallets ("CustomerId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126110212_AddWalletLedger') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261126110212_AddWalletLedger', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126112550_AddPaymentMethod') THEN
    ALTER TABLE payments ADD "PaymentMethod" character varying(20) NOT NULL DEFAULT 'VNPAY';
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126112550_AddPaymentMethod') THEN
    ALTER TABLE payments ADD CONSTRAINT "CK_payments_payment_method" CHECK ("PaymentMethod" IN ('VNPAY', 'WALLET'));
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261126112550_AddPaymentMethod') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261126112550_AddPaymentMethod', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128062442_AddPartnerWalletTopups') THEN
    ALTER TABLE wallet_transactions DROP CONSTRAINT "CK_wallet_transactions_type";
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128062442_AddPartnerWalletTopups') THEN
    CREATE TABLE partner_wallet_topups (
        "Id" uuid NOT NULL,
        "PartnerId" character varying(48) NOT NULL,
        "IdempotencyKey" character varying(64) NOT NULL,
        "Amount" numeric(18,2) NOT NULL,
        "BalanceAfter" numeric(18,2) NOT NULL,
        "Note" character varying(500),
        "RequestedBy" character varying(64) NOT NULL,
        "WalletTransactionId" uuid NOT NULL,
        "CreatedAtUtc" timestamp with time zone NOT NULL,
        CONSTRAINT "PK_partner_wallet_topups" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_partner_wallet_topups_amount" CHECK ("Amount" > 0),
        CONSTRAINT "CK_partner_wallet_topups_balance" CHECK ("BalanceAfter" >= 0),
        CONSTRAINT "FK_partner_wallet_topups_wallet_transactions_WalletTransaction~" FOREIGN KEY ("WalletTransactionId") REFERENCES wallet_transactions ("Id") ON DELETE RESTRICT
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128062442_AddPartnerWalletTopups') THEN
    ALTER TABLE wallet_transactions ADD CONSTRAINT "CK_wallet_transactions_type" CHECK ("Type" IN ('REFUND', 'PURCHASE', 'TOPUP'));
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128062442_AddPartnerWalletTopups') THEN
    CREATE INDEX "IX_partner_wallet_topups_PartnerId_CreatedAtUtc" ON partner_wallet_topups ("PartnerId", "CreatedAtUtc");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128062442_AddPartnerWalletTopups') THEN
    CREATE UNIQUE INDEX "IX_partner_wallet_topups_PartnerId_IdempotencyKey" ON partner_wallet_topups ("PartnerId", "IdempotencyKey");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128062442_AddPartnerWalletTopups') THEN
    CREATE INDEX "IX_partner_wallet_topups_WalletTransactionId" ON partner_wallet_topups ("WalletTransactionId");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128062442_AddPartnerWalletTopups') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261128062442_AddPartnerWalletTopups', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128143000_AddCustomerWalletTopUps') THEN
    CREATE TABLE wallet_topups (
        "Id" uuid NOT NULL,
        "CustomerId" character varying(64) NOT NULL,
        "Amount" numeric(18,2) NOT NULL,
        "PaymentRef" character varying(64) NOT NULL,
        "Status" character varying(20) NOT NULL,
        "VnpTransactionNo" character varying(32),
        "VnpPayDate" character varying(14),
        "CreatedAtUtc" timestamp with time zone NOT NULL,
        "ExpiresAtUtc" timestamp with time zone NOT NULL,
        "PaidAtUtc" timestamp with time zone,
        CONSTRAINT "PK_wallet_topups" PRIMARY KEY ("Id"),
        CONSTRAINT "CK_wallet_topups_amount" CHECK ("Amount" > 0),
        CONSTRAINT "CK_wallet_topups_status" CHECK ("Status" IN ('PENDING', 'SUCCEEDED', 'FAILED'))
    );
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128143000_AddCustomerWalletTopUps') THEN
    CREATE INDEX "IX_wallet_topups_CustomerId_CreatedAtUtc" ON wallet_topups ("CustomerId", "CreatedAtUtc");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128143000_AddCustomerWalletTopUps') THEN
    CREATE UNIQUE INDEX "IX_wallet_topups_PaymentRef" ON wallet_topups ("PaymentRef");
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128143000_AddCustomerWalletTopUps') THEN
    CREATE UNIQUE INDEX "IX_wallet_topups_VnpTransactionNo" ON wallet_topups ("VnpTransactionNo") WHERE "VnpTransactionNo" IS NOT NULL;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261128143000_AddCustomerWalletTopUps') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261128143000_AddCustomerWalletTopUps', '10.0.4');
    END IF;
END $EF$;
COMMIT;

START TRANSACTION;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130120001_RemovePartnerWalletTopups') THEN
    DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM wallets WHERE "CustomerId" LIKE 'partner:%' AND "Balance" <> 0) THEN
            RAISE EXCEPTION 'Settle legacy partner wallet balances before cleanup';
        END IF;
    END $$;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130120001_RemovePartnerWalletTopups') THEN
    DROP TABLE partner_wallet_topups;
    END IF;
END $EF$;

DO $EF$
BEGIN
    IF NOT EXISTS(SELECT 1 FROM "__EFMigrationsHistory" WHERE "MigrationId" = '20261130120001_RemovePartnerWalletTopups') THEN
    INSERT INTO "__EFMigrationsHistory" ("MigrationId", "ProductVersion")
    VALUES ('20261130120001_RemovePartnerWalletTopups', '10.0.4');
    END IF;
END $EF$;
COMMIT;

