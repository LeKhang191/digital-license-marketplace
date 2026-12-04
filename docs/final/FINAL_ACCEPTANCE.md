# Final acceptance — Phase 5

Không dùng bảng này để báo PASS khi chưa có kết quả thực tế của đúng source. `final.patch` cung cấp runner, không thay thế nghiệm thu. Chỉ chạy test mutation trên stack local demo riêng; đóng tất cả trình duyệt/đơn thử khác; không chạy trên homeserver public.

## Bằng chứng trước final patch

- Phase 4: 467 assertions PASS tổng hợp hai lượt (64 + 403), không còn lỗi test sau sửa fixture, phạm vi demo.
- Phase 5 fix: 527 assertions PASS, monitoring SKIP thời điểm đó; tiếp theo đã chạy release monitoring thành công.
- Export CSV: 151 frontend assertions PASS, build thành công, main bundle 306,47 KB.
- Wishlist: 22 integration + 151 frontend assertions PASS; migration `20261202120000_AddWishlist`, backend/frontend build PASS.
- Release: 12 suite PASS, 0 FAIL, 1 BLOCKED SMTP; 7 backend images built, 6 DB logical restore PASS, security 32, wishlist 23 + campaign/restart 10, business counter 11, reporting 8, release static 9, frontend 151 + 12 unit PASS. Main JS 306,84 KB, gzip 97,52 KB. `hostname` thiếu trên Arch đã sửa ở final patch. Bằng chứng chỉ là các lượt riêng trước final patch, không cộng thành số test độc nhất.
- SMTP retry: 0 FAIL, 0 BLOCKED; 212 bản ghi SENT (54 trong 24h), không pending/failed. SENT là acceptance của SMTP, chưa xác minh inbox mới; chủ động tắt SMTP theo yêu cầu tránh spam. Keycloak mail độc lập.

## Kết quả final regression và retry (02–04/12/2026)

- `final.txt`: 58 PASS, 3 FAIL, 0 BLOCKED, 6 DEFERRED. Cold archives PostgreSQL/RabbitMQ/Keycloak và scratch extract/compare PASS; không chứng minh boot recovery.
- `final-retry.txt` sau `final-fix.patch`: 3 PASS, 0 FAIL, 0 BLOCKED. Support concurrency 8/8, Monitoring 0 lỗi và 7 scrape mới, Business Counters 11/11.
- Tổng hợp hai lượt: 61/61 nhóm đã thực thi PASS; không phải một lần chạy full regression mới. 6 nhóm DEFERRED vẫn giữ nguyên (legacy crash, Jira live, VNPay live, SMTP inbox/Keycloak mail, browser/fresh install/Codespaces, recovery boot).
- Các sửa đổi One-click tiếp theo cần nghiệm thu độc lập, không suy diễn PASS từ regression trước.

## Tự động nghiệm thu local

```bash
# Existing isolated demo stack only; keep .env SMTP_ENABLED=false.
SMTP_ENABLED=false docker compose up -d --no-deps --no-build --force-recreate notification
bash scripts/configure-monitoring-local.sh
DLM_FINAL_DEMO=1 bash scripts/test-final-suite.sh
```

Runner yêu cầu các account local `test-user1`, `test-user2`, `catalog_manager`, `license_coordinator`, `transaction_auditor`, `promotion_manager` (password dev mặc định 123; đặt `DLM_TEST_PASSWORD` nếu khác). Cần demo product `license-vault-test`, dataset game `steam-1091500` cho auto-import mock; không tự động seed hoặc sửa dữ liệu thật. Tạo fixture synthetic, dừng/restart services, scale Vault 2 replica rồi về 1, sử dụng synthetic merchant TEST0001 + random secret chỉ trong runtime. Không tạo giao dịch live. Trả merchant/modes/supplier mappings cũ, tắt tất cả trial flags và SMTP khi kết thúc. `.env` giữ nguyên. Nếu script bị kill -9/mất máy, kiểm tra và recreate từ `.env` an toàn; không chạy synthetic tests khi có traffic thật.

Runner gồm cold volume backup+scratch compare, 6 DB logical restore, rebuild, RBAC, catalog/pricing Mock, inventory, wallet/refund, ownership/support, concurrency, rollback, invalid events/unpaid protection, outage, activation Mock, Kinguin Mock, VNPay synthetic, pre-order, promotion/voucher, Wishlist/campaign/restart, reporting, monitoring, frontend, docs và migration/table audit. Test crash cũ yêu cầu hook không có trong release build; ghi DEFERRED, không bật hook production. Jira live chỉ chạy khi có opt-in `DLM_FINAL_JIRA=1` và cấu hình ban đầu bật, vì tạo ticket thật. Nếu host có SDK .NET, chạy thêm IGDB provider test; nếu không thì báo DEFERRED. Không tự động gửi mail.

Báo cáo tổng hợp là PASS/FAIL/BLOCKED/DEFERRED theo nhóm; `FINAL AUTOMATED LOCAL SUITE COMPLETED` chỉ xuất hiện nếu không FAIL/BLOCKED. Các mục DEFERRED vẫn phải được xem xét trước bàn giao. Logs thô lưu dưới `backups/final-tests-*`, không upload; chỉ chia sẻ output tổng hợp hoặc log lỗi đã che thông tin riêng. Các script chạy trên DB có dữ liệu demo có thể giữ lại dữ liệu test; không purge tự động.

## Fresh install và Codespaces

**Không chạy fresh install đè lên thư mục/volume hiện tại.** Dùng bản source đã apply patch tại một máy demo khác, VM sẵn có hoặc Codespace mới. Cần Docker/Compose, Bash, Python, curl, OpenSSL, Node 24 hoặc 26. Không copy `.env` cũ vào fresh install.

```bash
bash scripts/one-click.sh
```

Runner từ chối nếu `.env`, project volumes/containers hoặc port local đang dùng. Installer sinh secrets mới, chạy migration, build/start services, readiness, lặp lại migration để kiểm tra idempotence, frontend unit/build. Không tự động xóa volume sau test. Khi chạy Codespaces, installer cấu hình auth proxy và frontend issuer; fresh installer cấu hình redirect/origin của marketplace-web. Demo users là bước tùy chọn riêng; forward 5173/8081 theo quyền truy cập, không public RabbitMQ/Grafana. Browser OAuth vẫn cần test.

## Checklist thủ công — không đánh dấu PASS trước khi có bằng chứng

- [x] 61/61 nhóm đã thực thi PASS tổng hợp final + retry (trước One-click patch).
- [ ] Fresh install trên stack độc lập, log `CLEAN INSTALL SUITE COMPLETED`.
- [ ] Codespaces login OIDC/PKCE, refresh, logout và API qua forwarded ports; không public admin/metrics. Có thể giao thành viên có Codespaces chạy.
- [ ] Browser desktop/mobile: home, filter, variant, checkout price mismatch, wallet, key reveal, pre-order theo trial flags, wishlist thêm/xóa, đổi account, alerts, export CSV toàn bộ theo filter; thử nhiều hơn 1 trang và Unicode.
- [ ] 6 role demo; anonymous/foreign account không đọc được data; CSV không lộ key.
- [ ] VNPay live Sandbox và HTTPS public IPN trên homeserver: người phụ trách deployment. Không dùng merchant giả ngoài demo. Chưa được xem là PASS từ synthetic test.
- [ ] SMTP inbox mới và Keycloak verify/reset: chỉ kiểm với mailbox do nhóm sở hữu, không bật trong regression; nếu không cần kiểm lại thì ghi DEFERRED và bằng chứng acceptance trước đó.
- [ ] Full recovery boot trên môi trường tách biệt nếu cần production recovery; cold archives + scratch compare không chứng minh ứng dụng boot hoặc RPO xuyên dịch vụ.
- [ ] Xác nhận giới hạn demo, tài liệu hiện hành, source không secrets, commit/push Phase 5 và archive.
