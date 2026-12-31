# Hiep Streaming

Giao diện kiểu ứng dụng nghe nhạc trực tuyến cho **foobar2000 64-bit**: màu theo bìa album, visualizer, lời nhạc chạy theo bài, hàng đợi, trang Artists / Albums / Stats.

*A streaming-style interface for foobar2000 (64-bit). Requires JSplitter; ESLyric is required for lyrics. See the component table below.*

Đang chạy trên foobar2000 2.26.5 (64-bit), Windows 11, JSplitter 4.4.8, ESLyric 1.0.8.0.

## Plugin cần cài

Tải từ trang chính thức của từng tác giả. Chọn bản có hỗ trợ **64-bit (x64)**.

### Bắt buộc

| Plugin | Dùng để | Tải ở |
|---|---|---|
| **JSplitter** (`foo_uie_jsplitter`), từ 4.4.8 | Chạy toàn bộ giao diện. Thiếu plugin này thì các khung đều trống. | [github.com/dima-lur/jsplitter](https://github.com/dima-lur/jsplitter/releases) (file không có đuôi `_RU`) |
| **ESLyric** (`foo_uie_eslyric`), từ 1.0.8.0 | Lời nhạc. Thiếu plugin này thì khung lời **không hiện lời nào**. | [github.com/ESLyric/release](https://github.com/ESLyric/release/releases) |

> **Phải bật thêm một mục cho lời nhạc:** cài ESLyric xong, vào *File > Preferences > Advanced*, tìm mục **ESLyric**, đổi **`pref.script.expose`** thành **True**, bấm Apply rồi khởi động lại foobar2000. Chưa bật thì khung lời báo "Turn on pref.script.expose in ESLyric, Advanced".

> **Nên bật cho JSplitter:** *Preferences > Advanced > Tools > JSplitter > Performance*, tích **Use high-resolution timers**, bấm Apply rồi khởi động lại foobar2000. Có mục này thì hình chuyển động mượt và mới chọn được **Frame rate** trong nút ba gạch.

### Tuỳ chọn

| Plugin / phần mềm | Dùng để | Tải ở |
|---|---|---|
| **ffmpeg** (có trong `PATH`) | Tự đo Dynamic Range khi bấm xem thông tin bài. Không có thì chỉ hiện DR đã ghi sẵn trong file. | [ffmpeg.org](https://ffmpeg.org/download.html) |
| **DR Meter** (`foo_dr_meter`) | Mục "Measure dynamic range" trong menu chuột phải | [foobar2000.org](https://www.foobar2000.org/components/view/foo_dr_meter) |
| **ASIO output** (`foo_out_asio`) | Thêm thiết bị ASIO vào nút chọn đầu ra. Shared và WASAPI Exclusive có sẵn trong foobar2000. | [foobar2000.org](https://www.foobar2000.org/components/view/foo_out_asio) |
| **Super Audio CD Decoder** (`foo_input_sacd`) | Phát file DSD và SACD (`.dsf`, `.dff`, `.iso`) | [sourceforge.net/projects/sacddecoder](https://sourceforge.net/projects/sacddecoder/) |
| **YouTube Source** (`foo_youtube`), từ 3.12 | Tìm và nghe YouTube Music ngay trong ô tìm kiếm. Không có thì giao diện không hiện phần YouTube. Cần chỉnh hai chỗ, xem [mục YouTube](#youtube-không-bắt-buộc). | [foobar2000.org](https://www.foobar2000.org/components/view/foo_youtube) |
| Font **Gotham** (bản SVN) | Chữ giống bản gốc. Không có thì dùng Segoe UI. Font không kèm trong repo. | |

Không cần cài: OpenLyrics, Columns UI, Spider Monkey Panel, plugin visualizer. Visualizer là một phần của giao diện này.

**Cách cài plugin:** *File > Preferences > Components > Install...* > chọn file `.fb2k-component` > *Apply* > khởi động lại foobar2000.

## Cài giao diện

1. Cài các plugin bắt buộc ở trên và bật `pref.script.expose`.
2. Sao lưu bố cục đang dùng: *File > Preferences > Display > Default User Interface > Export theme...*
3. Bấm **Code > Download ZIP** ở trang này rồi **giải nén ra**.
4. Tắt foobar2000, rồi bấm đúp **`install.bat`**. File này tự tìm `%APPDATA%\foobar2000-v2`, chép thư mục `hiep-streaming` vào đó và báo plugin nào còn thiếu. Bản portable: kéo thư mục foobar2000 thả lên `install.bat`.
5. Mở foobar2000 > *File > Preferences > Display > Default User Interface > Import theme...* > chọn `Hiep Streaming.fth`.
6. Khởi động lại foobar2000.

`install.bat` chỉ chạy `install.ps1` nằm cạnh nó: không tải gì về, không cần quyền Administrator, không xoá file nào.

**Chép tay** (nếu không muốn chạy script): thay bước 4 bằng cách nhấn Windows + R, gõ `%APPDATA%\foobar2000-v2`, Enter, rồi chép cả thư mục `hiep-streaming` vào đó. Kết quả đúng là `foobar2000-v2\hiep-streaming\common.js`.

Thêm nhạc: *File > Preferences > Media Library > Add...*

**Cập nhật bản mới:** tắt foobar2000 rồi chạy lại `install.bat` của bản mới (hoặc chép đè thư mục `hiep-streaming`), không cần import lại theme. Đừng xoá thư mục cũ, vì bìa đã chọn, chỉnh giờ lời nhạc, danh sách yêu thích và số liệu Stats nằm trong đó.

## YouTube (không bắt buộc)

Không cần tài khoản Google, không có quảng cáo, không tải nhạc về thành file.

1. Cài plugin **YouTube Source** (`foo_youtube`) như mọi plugin khác rồi khởi động lại foobar2000.
2. Vào *Preferences > Tools > Youtube Source > Maintenance*, chọn nguồn **Managed** cho phần chương trình ngoài, bấm Apply. Plugin tự tải **yt-dlp** (khoảng 23 MB).
3. Ở thẻ *Analysis*, dán dòng này vào ô *Extra arguments* rồi bấm Apply:

   ```
   --extractor-args youtube:skip=hls --js-runtimes node --exec "video:ping -n 5 127.0.0.1 >nul"
   ```

   Dòng này bỏ qua kiểu link hay lỗi, chờ vài giây cho link có hiệu lực (thiếu thì hay gặp lỗi 403) và dùng [Node.js](https://nodejs.org) để mở bài nhanh hơn. Không có Node.js thì vẫn chạy, chỉ chậm hơn.

**Cách dùng:** gõ vào ô tìm kiếm rồi bấm **Search YouTube** ngay trên đầu khung kết quả. Dán link bài hoặc link playlist YouTube cũng được. Bài mới mở mất khoảng 10 giây; bài kế tiếp được mở sẵn nên chuyển gần như ngay. Kéo kết quả vào playlist, thêm vào hàng đợi như nhạc trong máy.

**Nên biết:** âm thanh là loại nén của YouTube, không phải lossless. Đây không phải cách nghe YouTube chính thức, điều khoản của YouTube không cho phép, bạn tự cân nhắc. YouTube đổi cách hoạt động thì có lúc không phát được cho tới khi cập nhật yt-dlp: chuột phải vào yt-dlp ở thẻ *Maintenance* > *Check for Updates*. Mở quá nhiều bài trong thời gian ngắn thì YouTube có thể chặn tạm mạng của bạn (báo *YouTube is limiting this connection*): chỉ cần đợi vài giờ.

## Tính năng

- **Màu theo bìa album** cho cả cửa sổ, khung kính bật tắt được.
- **Hình nền**: bìa album đang phát làm mờ, tự đổi theo bài, hoặc ảnh của bạn (mờ hay nét). Ảnh hoa văn nhỏ tự lặp lại ở cỡ gốc cho nét, tắt bật bằng *Repeat small picture*. Chỉnh độ sáng 5 mức, ảnh tự tối vừa đủ để chữ luôn dễ đọc. Bỏ ảnh bằng *Delete my picture*, file gốc của bạn vẫn còn.
- **Lời nhạc** chạy theo bài, có bản lớn giữa màn hình, chỉnh nhanh chậm và cỡ chữ cho từng bài. Không có lời thì tự tìm thêm ở LRCLIB và lyrics.ovh. Vẫn không ra thì có cửa sổ **Find lyrics**: sửa tên bài, xem trước từng bản rồi chọn, mở LyricFind hoặc Google trong trình duyệt, dán lời vừa chép.
- **Hàng đợi**: kéo thả để xếp, kéo sang trái để bỏ, *Play next from here*, giữ đúng thứ tự khi phát ngẫu nhiên.
- **Artists, Albums** dạng lưới, logo Hi-Res cho album từ 24 bit. Albums xếp theo ngày thêm, tên, nghệ sĩ, năm hoặc ngẫu nhiên.
- **Playlist**: thêm hoặc chuyển bài sang playlist khác, sắp xếp, bỏ bài trùng, bỏ bài đã mất file (chỉ gỡ khỏi playlist, không đụng tới file nhạc). Ctrl+Z hoàn tác được.
- **Stats**: bài, nghệ sĩ, album nghe nhiều. Tính từ lúc cài, chỉ lưu trên máy.
- **Tìm bìa** thiếu hoặc sai, có thể ghi vào file nhạc làm Front cover (luôn hỏi trước, bỏ qua WAV).
- **Visualizer** 20 Hz đến 20 kHz có thang dB, tự giảm khung hình khi GPU bận.
- **Tìm kiếm** cả playlist lẫn thư viện, kéo kết quả vào đúng chỗ. Chữ Hán, Nhật, Hàn tìm được cả khi gõ phần giữa tên. Ctrl+Z để hoàn tác. **Ctrl+F** ở bất kỳ khung nào: tìm trong playlist đang mở trước, không có thì ra kết quả cả thư viện; Enter phát, Esc đóng.
- **YouTube** trong ô tìm kiếm (cần plugin riêng): Songs hoặc Videos, dán link playlist, có bìa và lời nhạc như bài trong máy.

## Dùng nhanh

- Nút ba gạch góc trên trái: cỡ chữ, font, hình nền, khung kính, toàn màn hình, đầu ra âm thanh, hẹn giờ tắt nhạc, phím tắt. Menu gốc của foobar2000 nằm ở mục *foobar2000 menu*.
- Đổi font: nút ba gạch > *Font*. Chỉ hiện những font đã cài trong Windows và đủ dấu tiếng Việt.
- Chuột phải vào visualizer: kiểu cột, chiều cao, tốc độ.
- Chuột phải vào bài hát: thêm vào hàng đợi, *Add to playlist*, *Move to playlist*, tìm bìa khác, xem thông tin.
- Chuột phải vào playlist ở thanh bên: *Sort by* và *Clean up*.
- Ctrl+C, Ctrl+X, Ctrl+V: chép, cắt, dán bài giữa các playlist.
- Rê chuột lên thanh tua để xem thời gian ở chỗ đó.
- Hiệu ứng chuyển động theo cài đặt *Animation effects* của Windows, tắt ở đó thì giao diện cũng tắt.
- Phím tắt mặc định: phím cách phát / tạm dừng, Ctrl+Phải / Ctrl+Trái chuyển bài, Shift+Phải / Shift+Trái tua 10 giây, Ctrl+Lên / Ctrl+Xuống chỉnh âm lượng, Ctrl+M tắt tiếng, Ctrl + / Ctrl - tăng giảm cỡ chữ (Ctrl+0 về mặc định), F11 toàn màn hình. Đổi hình nền: Ctrl+1 bìa album, Ctrl+2 ảnh của bạn, Ctrl+3 tắt, Ctrl+B xoay vòng.
- Đổi phím theo ý mình: nút ba gạch > *Keyboard shortcuts*, bấm vào một dòng rồi bấm phím mới. Phím mũi tên dùng được mà không cần giữ Ctrl. Dòng *Skip length* chỉnh số giây tua mỗi lần (1 đến 600): bấm − / +, hoặc bấm vào dòng đó để gõ số.
- Hẹn giờ tắt nhạc: nút ba gạch > *Sleep timer*, chọn 15 đến 90 phút hoặc hết bài đang phát. Khi đang hẹn, thanh phát có hình trăng: rê chuột để xem còn bao lâu, bấm để đổi.
- Bấm vào ảnh bìa lớn: xem ảnh to. Bìa có nhiều mặt thì cuộn chuột trên bìa hoặc bấm chấm trắng bên dưới để đổi mặt.

## Nếu bị lỗi

| Hiện tượng | Cách sửa |
|---|---|
| Khung trống hoặc "Missing component" | Chưa cài JSplitter bản x64 |
| Khung báo không tìm thấy file | Thư mục `hiep-streaming` nằm sai chỗ (bước 6) |
| Không có lời nhạc | Chưa cài ESLyric, hoặc chưa bật `pref.script.expose` |
| Không thấy nút *Search YouTube* | Chưa cài `foo_youtube`, hoặc đã tắt ở nút ba gạch > *YouTube in search* |
| Bài YouTube không mở được | Báo *limiting this connection* thì đợi vài giờ. Trường hợp khác thì thử lại sau một phút. Vẫn không được thì cập nhật yt-dlp (xem [mục YouTube](#youtube-không-bắt-buộc)) |
| Chữ mờ khi màn hình phóng to 125-150% | Chuột phải `foobar2000.exe` > *Properties > Compatibility > Change high DPI settings* > tích *Override high DPI scaling behavior*, chọn *Application* |
| Visualizer giật, hoặc không chọn được *Frame rate* | *Preferences > Advanced > Tools > JSplitter > Performance*, bật *Use high-resolution timers*, rồi khởi động lại foobar2000 |

## Quyền riêng tư

Giao diện có gọi mạng để tìm bìa (iTunes, Deezer, MusicBrainz, Cover Art Archive) và lời nhạc (LRCLIB, lyrics.ovh). Khi đó tên bài, nghệ sĩ hoặc album được gửi đi. Tắt tìm bìa ở nút ba gạch > *Find missing covers*. ESLyric có nguồn tìm lời riêng, chỉnh trong cài đặt của nó.

YouTube chỉ được gọi khi bạn bấm *Search YouTube* hoặc phát bài YouTube, không đăng nhập. Gõ chữ vào ô tìm kiếm thì không gửi gì đi.

Các file `.ps1` là script phụ: đo DR, chọn ảnh, nhận diện màn hình, lăn chuột khi đang kéo thả.

## Cảm ơn

Ý tưởng của:

- **Nghiêng**: tính năng Stats.
- **Vịt**: hình nền (Background), hẹn giờ tắt nhạc (Sleep timer) và chỉnh font.

## Ghi chú

Logo Hi-Res Audio là nhãn hiệu của Japan Audio Society. foobar2000 và các plugin thuộc về tác giả của chúng. Dự án này không liên kết với các bên đó.
