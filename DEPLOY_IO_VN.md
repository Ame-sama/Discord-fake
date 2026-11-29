# Hướng dẫn Triển khai CineSync lên Tên miền `.io.vn` & Thu thập Minh chứng

Tài liệu này hướng dẫn 2 cách triển khai hệ thống **CineSync Watch Party** lên tên miền thực tế (`.io.vn`) kèm chứng chỉ bảo mật **HTTPS / WSS**.

---

## Cách 1: Triển khai trên VPS Ubuntu bằng Docker Compose (Khuyên dùng)

### Bước 1: Trỏ tên miền `.io.vn` về VPS
Tại trang quản trị tên miền (Tenten, Nhân Hòa, iNET, Cloudflare...):
- Tạo bản ghi **`A`**: `Name = @`, `Value = <IP_VPS_CỦA_BẠN>`
- Tạo bản ghi **`A`**: `Name = www`, `Value = <IP_VPS_CỦA_BẠN>`

### Bước 2: Cài Docker trên VPS Ubuntu
```bash
sudo apt update && sudo apt install -y docker.io docker-compose-v2 nginx certbot python3-certbot-nginx
sudo systemctl enable --now docker
```

### Bước 3: Upload code & Khởi chạy hệ thống
Clone hoặc copy thư mục dự án lên VPS (ví dụ `/opt/cinesync`), tạo file `.env` ở thư mục gốc:
```env
CLIENT_ORIGIN=https://tenmiencuaban.io.vn
JWT_SECRET=chuoi_bi_mat_bat_ky_rat_dai
GEMINI_API_KEY=AIzaSy_key_cua_ban
```
*(Nếu dùng Nginx trên host làm SSL termination, sửa `ports` của `web` trong `docker-compose.yml` từ `"80:80"` thành `"8080:80"`).*

Chạy hệ thống:
```bash
docker compose up -d --build
```

### Bước 4: Cấu hình HTTPS + WSS miễn phí với Let's Encrypt
Tạo file `/etc/nginx/sites-available/cinesync`:
```nginx
server {
    server_name tenmiencuaban.io.vn www.tenmiencuaban.io.vn;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```
Kích hoạt và cấp SSL:
```bash
sudo ln -s /etc/nginx/sites-available/cinesync /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d tenmiencuaban.io.vn -d www.tenmiencuaban.io.vn
```
Truy cập `https://tenmiencuaban.io.vn` để kiểm tra!

---

## Cách 2: Triển khai miễn phí (Vercel + Render + MongoDB Atlas)

1. **MongoDB Atlas**: Tạo cluster miễn phí (M0), lấy chuỗi `MONGODB_URI`.
2. **Backend (`apps/server`) lên Render**:
   - Tạo **Web Service** trỏ tới repo GitHub.
   - Build Command: `npm install && npm run build --workspace=apps/server`
   - Start Command: `node apps/server/dist/index.js`
   - Environment Variables: `MONGODB_URI`, `JWT_SECRET`, `GEMINI_API_KEY`, `CLIENT_ORIGIN=https://tenmiencuaban.io.vn`.
3. **Frontend (`apps/web`) lên Vercel**:
   - Root Directory: `apps/web`
   - Build Command: `npm run build`
   - Output Directory: `dist`
   - Environment Variable: `VITE_SERVER_URL=https://ten-service-render.onrender.com`
   - Vào **Settings -> Domains** trên Vercel để gắn tên miền `.io.vn`.

---

## Cách lấy Minh chứng Kết quả Thực tế cho Báo cáo / Slide

1. **Minh chứng Tên miền thực tế**: Chụp ảnh màn hình thanh địa chỉ `https://tenmiencuaban.io.vn` có biểu tượng ổ khóa SSL đang chạy 2 thiết bị/tab cùng lúc.
2. **Minh chứng Đồng bộ thời gian thực**: Trong phòng xem, mở tab **AI Trợ lý** -> phần **Minh chứng đồng bộ thời gian thực** hiển thị trực tiếp **Sync Drift TB (ms)** và **Số lần đồng bộ** thực tế qua mạng Internet.
3. **Minh chứng AI LLM**: Bấm **"Tóm tắt cuộc trò chuyện"** để chụp kết quả tóm tắt kèm nhãn **`Gemini 3.8 Flash`**.
