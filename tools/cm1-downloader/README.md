# CM1 Style Bulletin - Comp. Excel Downloader

Công cụ chạy cục bộ trên máy tính của bạn để tự động tải hàng loạt file Excel đơn hàng từ **Crystal Martin One (CM1) → Style Bulletin - Comp.** theo danh sách mã hàng trong file Excel (`Style_name.xlsx`).

## Yêu cầu (chỉ cần cài 1 lần)
- Python 3.10 trở lên (khi cài nhớ tích **Add Python to PATH**).
- Trình duyệt Microsoft Edge hoặc Google Chrome đã cài sẵn trên Windows.
- Thư viện Playwright (file `.bat` sẽ tự cài nếu chưa có, hoặc chạy thủ công):
  ```bat
  pip install playwright
  ```
  *(Nếu không dùng Edge/Chrome hệ thống, chạy thêm `playwright install chromium`.)*

## Cách sử dụng nhanh (Windows)
1. **Cách 1 (khuyên dùng):** Kéo thả file `Style_name.xlsx` trực tiếp lên file `run_cm1_download.bat` — hoặc nháy đúp `run_cm1_download.bat` để mở hộp thoại chọn file Excel.
2. Cửa sổ trình duyệt sẽ tự mở trang đăng nhập CM1. Bạn đăng nhập bình thường (Domain User / Password hoặc QR).
3. Sau khi vào màn hình chính, quay lại cửa sổ đen (Command Prompt) và nhấn **ENTER**.
4. Script sẽ tự động:
   - Mở mục **Style Bulletin → Style Bulletin - Comp.**
   - Tìm lần lượt từng mã hàng trong file Excel
   - Nhấn vào biểu tượng tờ giấy để mở từng đơn hàng
   - Nhấn nút **Excel** để tải file về thư mục `downloads/` (đặt tên theo mã hàng) và xuất file báo cáo `download_report_*.csv`.

## Chạy bằng dòng lệnh (tuỳ chọn)
```bat
python cm1_download.py --input Style_name.xlsx --output .\downloads
```
- `--column 0`: chỉ định cột chứa mã hàng (0 = cột A, 1 = cột B, ...).
- `--skip-menu`: bỏ qua bước tự nhấn menu nếu bạn đã mở sẵn trang **Style Bulletin - Comp.**
- `--inspect`: chụp cấu trúc khung/nút/ô tìm kiếm trên trang sau khi đăng nhập (không lưu mật khẩu/cookie) vào `downloads/debug_dom_*.json`.

## Khi giao diện CM1 cần tinh chỉnh selector
Nếu lần chạy đầu có bước chưa tự nhấn đúng (ví dụ ô tìm kiếm hoặc nút tờ giấy có cấu trúc đặc thù), script sẽ tự tạo file `downloads/debug_last_failure.json` (hoặc bạn chạy `python cm1_download.py --inspect`). Gửi lại file JSON đó hoặc điền trực tiếp CSS selector vào mục `selectors` trong `config.json`.
