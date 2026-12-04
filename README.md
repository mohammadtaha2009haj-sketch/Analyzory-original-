# TAHA Analyzor — سایت رزرو نوبت مشاوره

سایت استاتیک (بدون build) + Supabase برای دیتابیس + Cloudflare Pages/دامنه.

## ساختار
```
index.html  reviews.html  admin.html  favicon.svg  supabase.sql
assets/css/   styles.css  admin.css
assets/js/    common.js  main.js  admin.js  vendor/supabase.js
assets/img/   logo.png  apple-touch-icon.png  og-cover.png
assets/fonts/ Vazirmatn-*.woff2   (بدون تغییر)
```

## راه‌اندازی (یک‌بار)
1. در Supabase → SQL Editor، کل `supabase.sql` را اجرا کنید.
2. Authentication → Sign In / Providers → **Allow new users to sign up = خاموش**.
3. Authentication → Users → Add user: ایمیل `mohammadtaha2009haj@gmail.com` + رمز دلخواه (Auto Confirm).
4. Authentication → Multi-Factor → **TOTP = روشن** (به‌صورت پیش‌فرض روشن است).
5. فایل‌ها را روی Cloudflare Pages آپلود کنید و در `index.html` مقدار `example.com` را با دامنه واقعی عوض کنید.
6. به `admin.html` بروید: ایمیل + رمز ← کلید Authenticator (فقط بار اول) ← کد ۶ رقمی.

## امنیت (ممیزی طبق security/auth/data/hack/checklist)
- `_headers`: هدرهای امنیتی و CSP (Cloudflare آن را خودکار اعمال می‌کند). بعد از اطمینان از HTTPS، مقدار HSTS را به `max-age=31536000` برسانید.
- `supabase.sql` بخش ۶: دسترسی ستونی، CHECK constraint و هوک قفل ورود. هوک را در Authentication → Hooks فعال کنید.
- Supabase → Auth → JWT expiry را روی ۹۰۰ ثانیه بگذارید.
- گزارش کامل و بندهای باز: `docs/security/release-report-2026-11-23.md` و `findings.md`.

## نکات
- هر نوبت به «توکن مرورگر» وصل است؛ از دستگاه دیگر با شماره تماس + کد پیگیری قابل مشاهده است.
- نظرات جدید تا تأیید در پنل مدیریت (تب نظرات) نمایش داده نمی‌شوند.
- «انجام شد» = یک ساعت پس از زمان مشاوره (برای نوبت تاییدشده).
- آیدی اینستاگرام نمونه است؛ از پنل مدیریت ← اطلاعات تماس تغییرش دهید.
