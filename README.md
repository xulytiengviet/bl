# BL — Base27 Lossless v0.1.1
**Nghiên cứu nén tài liệu tiếng Việt khả nghịch từng byte** · Long Ngo · 2026-12-19

BL là bộ nén thử nghiệm độc lập cho văn bản tiếng Việt và tài liệu đặc trưng. Lấy ý tưởng kiến trúc từ HyperFold (chunk theo nội dung, dedup, delta, codec thích ứng), không sao chép WASM, không dùng định dạng .hfold hay tính năng thương mại. Mục tiêu là chất lượng nén tốt nhất có thể trên corpus Việt, không phải định lý luôn thắng ZIP/Brotli.

## Web BL — GitHub Pages

Mở [BL Web](https://xulytiengviet.github.io/bl/) để kéo-thả hoặc chọn tài liệu, nén và tải .bl, giải nén tệp BLT1 và tải tệp gốc (hoặc tải tất cả thành ZIP). Toàn bộ tệp chỉ được xử lý trong RAM của Web Worker và bộ nhớ phiên trang; không upload HTTP, LocalStorage, IndexedDB, cookies, service worker hay analytics. Kết quả được giải phóng khỏi UI khi xóa, đổi chế độ hoặc rời trang; browser/OS tự quản lý RAM và tệp tải xuống do người dùng chọn. Không tuyên bố xóa RAM bảo mật.

Web dùng cùng wire format BLT1, code codec sinh từ Node bằng `node scripts/build-web.mjs`. SHA-256 WebCrypto yêu cầu HTTPS/localhost. Trình duyệt phát hiện codec native DEFLATE/Brotli; nếu không có encoder, tự chọn các phương pháp còn khả dụng. Archive CLI có Brotli yêu cầu trình duyệt hỗ trợ Brotli decoder hoặc CLI. Không tải converter CVNSS hay VM upstream; dùng profile tham chiếu đã đối chiếu. Tổng tài liệu tối đa 64 MiB.

```sh
node scripts/build-web.mjs --check
node --test tests/web.test.mjs
# xem giao diện cục bộ tại http://localhost:8000
python -m http.server 8000
```

GitHub Pages: Deploy from a branch → main → / (root). Các assets web cùng origin, không CDN.

## Ba bước
1. **BL-Base:** gear CDC tự triển khai, SHA-256 dedup liên tệp, delta tiền tố/hậu tố với khối duy nhất trước đó, RAW/DEFLATE/Brotli. 
2. **BL-Trit:** Base27 a-z + dấu cách -> 3 balanced trit -> đóng gói T5 (5 trit/byte); bảng VI-T5 232 ký tự (ASCII, chữ Việt có dấu, hoa/thường) và escape UTF-8; từ điển token nguyên bản, 243 mã T5 và escape. So sánh từng payload với baseline; nếu không nhỏ hơn, giữ codec nhị phân.
3. **CDCABI + TritLang + CVNSS4.0:** backend JS của CDCABI được gọi thật khi chọn --cdc; chương trình TritLang `trit/profile.trit` và `trit/t5.trit` được thực thi trong VM upstream để sinh policy và bảng T5; converter audit-safe dùng tùy chọn để xếp hạng dictionary bằng CVNSS4.0. Không lấy cách giải mã canonical để thay văn bản gốc. Decoder độc lập với cả ba upstream.

## Dùng ngay (Windows, Linux, macOS)
Node.js 22+; không npm dependency, không cloud, không cài Python. 
```sh
node src/cli.mjs pack -o corpus.bl corpus.txt tai_lieu.md
node src/cli.mjs list corpus.bl
node src/cli.mjs verify corpus.bl
node src/cli.mjs unpack corpus.bl -o restored
npm test
npm run bench
```
Pack cả thư mục chỉ với tệp được hỗ trợ; từ chối tệp lạ, symlink, đường dẫn nguy hiểm và ghi đè. Thư mục giải nén phải chưa tồn tại. Có kiểm tra SHA-256 archive và từng tệp; không phải chữ ký hay mã hóa.

**Định dạng đầu vào:** TXT / MD / Markdown / CSV / TSV / JSON / JSONL / XML / HTML / YAML / SRT / VTT / TRIT / LOG / TEX / RST / INI / TOML. UTF-8 nghiêm ngặt (kể cả BOM), UTF-16 có BOM. Giữ nguyên newline, whitespace, chữ hoa/thường, dấu, NFC/NFD. Không kiểm định ngữ pháp từng định dạng.
PDF, DOCX, ODT chỉ nhận như binary opaque với kiểm tra magic cơ bản; không bóc tách hay chuẩn hóa XML nội bộ, không đảm bảo PDF/DOCX/ODT hợp lệ. Không nhận exe, ảnh, âm thanh, video, zip tổng quát hoặc model. Đầu vào 64 MiB tổng cộng, tối đa 4.096 tệp và 32.768 tham chiếu khối. Không bảo toàn permission, timestamp hay cây thư mục rỗng.

## Tích hợp upstream có pin
- [CDCABI](https://github.com/xulytiengviet/CDCABI/tree/bf98704ac436be91fb0a480ce205486d954d99d5) `packages/npm/index.mjs`. 
- [TritLang](https://github.com/xulytiengviet/tritlang/tree/ed6092d2f9c0592a3319d58be8d05b5c82511152) `tritlang/core.mjs` (JS VM, GPL-3.0-only).
- CVNSS converter 5.0.0-audit-safe do người dùng cung cấp; khóa hash và selfTest trong [src/trit.mjs](src/trit.mjs).

Tải hoặc clone đúng revision các upstream được phép dùng; trỏ đến file local (không tự tải, không xuất bản nguồn phụ thuộc). Có thể chạy offline.
```sh
node src/cli.mjs pack -o corpus.bl --cdc ../CDCABI/packages/npm/index.mjs --tritlang ../tritlang/tritlang/core.mjs --oracle "/path/to/authorized-converter.js" corpus.txt
node tests/integration.mjs ../CDCABI/packages/npm/index.mjs ../tritlang/tritlang/core.mjs "/path/to/authorized-converter.js"
```
Cả ba tùy chọn được kiểm SHA-256, lỗi hash dừng; chỉ dùng file có quyền và tin cậy. Không có phụ thuộc khi giải nén. Node là host I/O, chunker, entropy, container: TritLang upstream chưa có API file nhị phân/codec tổng quát nên **chưa thể viết toàn bộ compressor bằng TritLang**. Không giả lập builtin hoặc tự tuyên bố có compiler native. CVNSS không có tính khả nghịch tổng quát nếu thiếu thông tin; dictionary lưu nguyên văn nên không cần đoán dấu/collision.

## VI-T5 — bảng ký tự tiếng Việt
232 ký tự đã được định nghĩa cố định: ASCII printable + TAB/LF/CR + nguyên âm tiếng Việt có dấu và Đ/đ. Mỗi ký tự trong bảng ánh xạ đúng 5 trit (một byte 0..231). Mã 243 dành cho chuỗi byte gốc ngoài bảng; 232..242 chưa dùng. Không bỏ dấu, không NFC hóa dữ liệu nguồn. Ký tự decomposed và ngoại ngữ dùng escape hoặc codec phù hợp. Bảng VI-T5 là profile riêng của BL, không thay thế alphabet B27 của CDCABI.

Kết quả mẫu TSV (353.890 B): baseline 4.974 B, BL auto 4.529 B (giảm thêm 8,95% so với baseline). Mẫu 3 bản sao: 1.061.670 B → 4.789 B (99,55% tiết kiệm gồm dedup). Đây là dữ liệu tổng hợp, không phải corpus đại diện; Brotli độc lập có thể thắng với tài liệu đơn lẻ.

## Kiểm toán và đo lường
- `npm test` kiểm tra 243 mã T5, padding, roundtrip, NFC/NFD/BOM/UTF16, delta, dedup, phá hỏng tệp, giới hạn và path traversal.
- `npm run bench` tạo dữ liệu có seed, đo dung lượng toàn container, so sánh với GZIP-9, Brotli-7 (tổng payload riêng từng tệp, không gồm archive metadata) và BL baseline. [Kết quả local](docs/benchmark-local.json). [Kiểm tra upstream local](docs/integration-local.json).
- [Định dạng BLT1](docs/FORMAT.md), [lộ trình và quyền](docs/ROADMAP.md).

BL v0.1.1 là nguyên mẫu: chưa streaming đa GB, chưa fuzz dài hạn, chưa audit độc lập, chưa native C/C++ hoặc WASM, chưa mã hóa, chưa chỉ mục truy vấn, chưa công nhận CDCABI LTS. Không tuyên bố "nén siêu cấp" khi chưa có benchmark corpus thực tế.
