# One-click Installer — cài mới & nghiệm thu

## Phạm vi

Dùng source Phase 5 đã chốt, không thêm stack. `scripts/one-click.sh` gọi lại `test-final-install.sh` và `install.sh`: kiểm tra điều kiện, cài dependency frontend, sinh `.env` với secrets ngẫu nhiên, khởi tạo PostgreSQL/RabbitMQ/Keycloak, chạy migrations, build backend, readiness, kiểm tra role mặc định customer và PKCE, cấu hình redirect Codespaces, chạy lại migrations, test/build frontend. `--serve` chạy Vite foreground sau khi các bước thành công; Ctrl+C chỉ dừng Vite. Không tự tạo tài khoản demo, không seed stock hoặc bật tích hợp ngoài.

## Cài đặt trên môi trường sạch

Chuẩn bị máy/VM demo riêng hoặc Codespace mới, Docker daemon local, Docker Compose v2, Node 24 hoặc 26 + npm, Python 3, Bash, curl, OpenSSL. Trên Arch, bật Docker bằng `sudo systemctl start docker` nếu cần. User phải có quyền Docker; không chạy installer bằng sudo. Không copy `.env`, database hoặc volume cũ.

```bash
git clone -b refactor/license-vault https://github.com/LeKhang191/digital-license-marketplace.git
cd digital-license-marketplace
bash -o pipefail -c 'bash scripts/one-click.sh 2>&1 | tee oneclick.txt'
```

Chỉ dùng branch đã chứa patch này. Cần tải image và npm/NuGet dependencies từ mạng. Nếu `.env`/frontend env, volume, container hoặc cổng cần thiết tồn tại, fresh runner dừng trước khi cài. Không xóa stack cũ để vượt guard. Khi cài thất bại, giữ log và volume, xác định bước lỗi; không tự xóa dữ liệu hoặc chạy lại fresh runner đè lên lần cài dở.

Sau khi PASS:

```bash
cd frontend
npm run dev -- --host 127.0.0.1
```

Frontend http://localhost:5173; Keycloak http://localhost:8081; Gateway http://localhost:8000. `KC_PASSWORD` trong `.env` là credential admin riêng, không chia sẻ hoặc đưa vào log. Tạo user customer qua đăng ký; staff/demo accounts cần cấu hình riêng, dùng `scripts/configure-roles.sh` và `scripts/create-test-users.sh` trong terminal tương tác (không pipe mật khẩu qua tee). SMTP Notification mặc định tắt, Jira/Kinguin demo tắt. Không đưa mật khẩu test lên public.

## Codespaces

Tạo Codespace từ branch đã cập nhật, đợi devcontainer Node 24/Docker sẵn sàng. Chạy cùng lệnh one-click ở trên. Installer cấu hình auth proxy, frontend issuer và redirect/origin của marketplace-web. Sau PASS chạy `cd frontend && npm run dev -- --host 0.0.0.0`. Forward 5173 và 8081 private, 8000 chỉ nếu cần kiểm API trực tiếp. Không public port RabbitMQ, database, Prometheus hoặc Grafana. Kiểm browser login, registration, callback, refresh/logout, catalog/API; ghi rõ nếu OAuth/forwarding còn lỗi. Không coi static test là chứng minh Codespaces runtime. Keycloak chạy dev mode, không phải production.

## Stack đã tồn tại

Không dùng one-click fresh guard trên project đang chạy. Backup trước thay đổi schema, giữ nguyên `.env`/encryption keys. Dùng đúng Compose overlay hiện hành; `docker compose ps -a`, `bash scripts/check-service-readiness.sh` dành cho local mặc định. Không chạy `down -v`, không `prune --volumes`. Xem [migrations](final/MIGRATION_INDEX.md) và [nghiệm thu](final/FINAL_ACCEPTANCE.md). Nếu chạy monitoring, luôn dùng cùng hai file Compose để tránh mất listener 9091.

## Điều kiện PASS

- `CLEAN INSTALL SUITE COMPLETED` và exit code 0, frontend tests/build và repeat migration thành công.
- Browser login/role/customer flow được kiểm riêng, kể cả Codespaces; không có token/password thật trong log.
- `oneclick.txt` nằm trong checkout vừa cài; chỉ chia sẻ log đã che bí mật. Không commit `.env`, log, backups.
- Homeserver là đợt deployment riêng; xem [hướng dẫn](KHENSERVER_DEPLOYMENT_GUIDE.md). Không chạy fresh demo runner trên server đang phục vụ traffic.
