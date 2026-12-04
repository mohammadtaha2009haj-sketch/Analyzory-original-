# attack-surface.md — سطح حمله (H2)

| مسیر / دارایی | روش | نیاز به ورود؟ | ورودی | نقش لازم | نکته |
|---|---|---|---|---|---|
| `/index.html`, `/reviews.html` | GET | خیر | — | — | استاتیک؛ CSP از `_headers` |
| `/admin.html` | GET | خیر (صفحه) | — | — | `noindex`, `no-store`؛ داده فقط پس از ورود + TOTP |
| Supabase REST `services`, `contact_links` (select) | GET | خیر | فیلتر | — | RLS: فقط ردیف‌های فعال |
| Supabase REST `reviews` (select) | GET | خیر | فیلتر | — | RLS: فقط تأییدشده؛ ستون‌ها محدود (grant ستونی) |
| RPC `create_booking` | POST | خیر | نام، تلفن، نوع کسب‌وکار، ... | — | اعتبارسنجی + حداکثر ۵/روز/توکن و ۸/روز/شماره |
| RPC `my_bookings`, `mark_seen` | POST | توکن مرورگر | توکن ≥۳۲ نویسه | صاحب توکن | بدون مبلغ؛ فقط نوبت‌های همان توکن |
| RPC `recover_bookings` | POST | خیر | تلفن + کد پیگیری | — | حداکثر ۸/۱۰دقیقه/شماره و ۶۰/۱۰دقیقه کل |
| RPC `submit_review` | POST | توکن | نام، شغل، نظر، ستاره | — | ۳/روز/توکن؛ تا تأیید مدیر نمایش داده نمی‌شود |
| Supabase Auth (password + MFA) | POST | — | ایمیل، رمز، TOTP | — | قفل: هوک SQL (فعال‌سازی دستی) + قفل رابط |
| جدول‌های `bookings` و نوشتن در سایر جدول‌ها | REST | بله | — | مدیر با aal2 | RLS `is_admin()`؛ `anon` هیچ دسترسی مستقیم به `bookings` ندارد |
| `admin_users`, `rate_events`, `auth_login_failures` | — | — | — | — | RLS بدون policy + revoke |
| آپلود فایل / وب‌هوک / OAuth / SSRF | — | — | — | — | وجود ندارد |
| اسکریپت‌های ثالث | — | — | — | — | وجود ندارد (کتابخانه Supabase به‌صورت محلی) |
