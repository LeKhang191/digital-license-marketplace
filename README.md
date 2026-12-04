# Digital License Marketplace (DLM)

SOA / microservices bán license game số: React/Vite, ASP.NET Core .NET 10, PostgreSQL 16, RabbitMQ, Keycloak và Ocelot. IGDB-only cho metadata mới; key được quản lý riêng, không do IGDB cung cấp.

## Chạy local

Yêu cầu Docker Compose, Node.js 24 (frontend), Python 3 và Bash. Dùng database demo riêng; không chạy test phá lỗi trên production.

```bash
bash scripts/install.sh
cd frontend
cp -n .env.example .env.local
npm ci
npm run dev
```

Giữ `.env` hiện có; mẫu là `scripts/.env.example`. Không commit credential, backup hay license key thật. Catalog/Order/Payment/License dùng EF migrations; Support/Notification dùng SQL migration. Xem [database migrations](docs/DATABASE_MIGRATIONS.md) trước mọi nâng cấp schema.

## Services

| Service | Database | Trách nhiệm |
|---|---|---|
| Catalog | catalog_db | Game/variant, metadata, pricing, promotion, Wishlist/price alerts |
| Order | order_db | Đơn, fulfillment, điều phối refund |
| Payment | payment_db | VNPay Sandbox, ví, thanh toán/refund |
| License Vault | license_db | Nhà cung cấp, kho key mã hóa, cấp/đổi key |
| Support | support_db | Phiếu, Jira escalation |
| Notification | notification_db | Worker RabbitMQ/SMTP |
| Keycloak | kc_data (volume) | OIDC, RBAC, Google OAuth |
| Gateway | — | Ocelot routing |

## Kiểm thử

```bash
(cd frontend && npm test && npm run build)
bash scripts/test-frontend-extra.sh
dotnet run --project tests/igdb-provider/IgdbProvider.Tests.csproj
python3 scripts/demo-schema-audit.py
bash scripts/demo-regression.sh --list
```

Các suite tích hợp cần stack local, tài khoản và fixture riêng; một số suite dừng service, gửi event lỗi hoặc yêu cầu synthetic merchant. Xem [Final acceptance](docs/final/FINAL_ACCEPTANCE.md). Không chạy vòng lặp toàn bộ test trên server public.

## Deploy và giám sát

- [Khenserver deployment](docs/KHENSERVER_DEPLOYMENT_GUIDE.md)
- [Monitoring / OpenAPI / nghiệm thu](docs/final/FINAL_ACCEPTANCE.md)
- [Kịch bản demo và DB evidence](docs/final/Kich_ban_demo.md)
- [Software Architecture Document](docs/final/SAD.md)
- [Gateway route inventory](docs/final/API_ROUTES.md)
- [Sequence diagrams](docs/final/Sequence_diagrams.md)
- [B2C cutover and legacy Partner API retirement](docs/B2C_CUTOVER.md)

Bắt đầu từ [tài liệu bàn giao Phase 5](docs/FINAL_HANDOVER.md) và [nghiệm thu cuối](docs/final/FINAL_ACCEPTANCE.md). API/migration inventory được sinh bằng `python3 scripts/final-docs.py --write`.

Xem [Phase 5 release technical checks](docs/PHASE5_RELEASE.md) để kiểm thử local, SMTP, backup/restore và phạm vi VNPay homeserver.

Compose monitoring là overlay tùy chọn; dashboard và OpenAPI admin listener không public. Chưa xem kết quả build và nghiệm thu phiên bản triển khai là PASS nếu chưa có log thực tế.
