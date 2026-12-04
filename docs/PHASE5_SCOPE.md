# Phase 5 — phạm vi cuối cùng

Giữ Wishlist server, thông báo giảm giá Wishlist, CSV toàn bộ theo bộ lọc, Prometheus, tối ưu hiệu năng, security/regression, backup/restore, installer/Codespaces và tài liệu bàn giao.
Loại Best Seller, báo cáo nhà cung cấp, hiệu quả chiến dịch, review, gifting, loyalty. Không xóa chức năng quản trị hiện có.

Checkpoint: CSV giao dịch và chiến dịch đọc toàn bộ trang qua API phân quyền hiện có; Catalog và Inventory dùng tập dữ liệu đã tải. Giới hạn 100.000 dòng; từ chối khi số lượng hoặc ID trùng thay đổi. Không phải snapshot giao dịch nhất quán khi dữ liệu thay đổi đồng thời. PoliciesPage dùng import tĩnh vì footer đã dùng cùng module.

Cập nhật sau `wishlist.patch` và `release.patch`: Wishlist server/thông báo, monitoring và 6 DB logical restore đã có kết quả PASS local. Đợt final cung cấp regression/volume backup/clean install; chỉ nghiệm thu khi có log mới. Xem `FINAL_HANDOVER.md` và `final/FINAL_ACCEPTANCE.md`. Không thêm stack, chỉ commit sau nghiệm thu Phase 5.
