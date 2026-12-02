# Troçki-Cafe Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kasa ve garsonların ortak kullanacağı Türkçe kafe uygulamasını GitHub üzerinden yayınlamak.

**Architecture:** GitHub Pages için statik ön yüz, kimlik doğrulama ve ortak kayıtlar için ayrı veri hizmeti. Veri sağlayıcı seçimi açık; üretim bağlantısı kurulmadan çok cihazlı kullanım tamamlandı sayılmaz.

**Tech Stack:** Öneri TypeScript, Vite, Node test runner; veri sağlayıcısı netleştirilecek.

**Spec:** ../specs/2026-12-02-trocki-cafe-design.md

## Global Constraints
- Türkçe ve telefon/tablet/kasa uyumlu.
- B varsayılan; A/B/C temaları cihaz bazında saklanır.
- Başlangıç 12 masa; beş ürün kategorisi.
- Garson, kasiyer, yönetici yetkileri sunucuda uygulanır.
- Nakit/kart ödeme kaydı; internetten kart tahsilatı yok.

## Review Focus
- Aynı anda iki cihaz sipariş eklediğinde kayıt kaybolmamalı.
- Tekrarlanan ödeme isteği iki tahsilat oluşturmamalı.
- Fazla, sıfır veya negatif ödeme reddedilmeli; para kuruş tamsayısıyla tutulmalı.
- Garson doğrudan API üzerinden tahsilat yapamamalı.
- Bağlantı hatası veya fiyat değişikliği açık hesabı bozmamalı.

### Task 1: Hesap kuralları ve veri sözleşmesi
Files: `src/domain/bill.ts`, `tests/bill.test.ts`, `docs/data-contract.md`.
Produces: `remainingBalance(items, payments): number` (kuruş), ürün fiyatı anlık kopyası, hesap kimliği ve işlem kimliği sözleşmesi.
- [ ] Parçalı/fazla/geçersiz ödeme, fiyat değişimi ve yuvarlama testlerini yaz ve başarısız olduklarını doğrula.
- [ ] Hesap kurallarını uygula; `npm test` ile doğrula.

### Task 2: Masa ve sipariş arayüzü
Files: `index.html`, `src/main.ts`, `src/styles.css`, `src/ui/tables.ts`, `src/ui/order.ts`, `src/ui/settings.ts`.
Consumes: Task 1 hesap kuralları. Produces: 12 masa, kategori/ürün seçimi, adet/not, ödeme penceresi ve tema ayarları.
- [ ] Telefon ve kasa yerleşimlerini, boş/dolu durumlarını, kalıcı temayı uygula.
- [ ] Siparişten parçalı ve tam ödemeye akışı doğrula; demo verisini açıkça etiketle.

### Task 3: Ortak veri ve kullanıcı yetkileri
Files: `src/data/client.ts`, `src/auth/session.ts`, `backend/`, `tests/integration/`.
Consumes: Task 1 sözleşmesi; seçilmiş veri sağlayıcı. Produces: giriş, yetki denetimi, merkezi kayıtlar ve cihaz güncellemeleri.
- [ ] Sağlayıcı yapılandırmasını sırları depoya koymadan hazırla.
- [ ] Eşzamanlı sipariş, tekrar ödeme, yetkisiz ödeme ve bağlantı hatası testlerini önce başarısız çalıştır.
- [ ] Atomik işlemler, işlem kimliğiyle tekrar önleme, sunucu yetki denetimi ve cihazlar arası güncellemeleri uygula; testleri geçir.
- [ ] Günlük rapor, ürün ve kullanıcı yönetimini uygula; geçmiş sipariş fiyatlarını koru.

### Task 4: GitHub yayını ve kabul
Files: `.github/workflows/pages.yml`, `vite.config.ts`, `.env.example`, `README.md`.
Consumes: seçilmiş GitHub deposu ve çalışan veri hizmeti. Produces: doğrulanmış yayın adresi.
- [ ] Depo alt yolu uyumlu build, kilitli bağımlılıklar ve Actions Pages iş akışını hazırla.
- [ ] `npm test` ve `npm run build` çalıştır; çıktıları incele.
- [ ] İki ayrı oturumla garson siparişi → kasada görünüm → parçalı ödeme → hesabı kapatma akışını doğrula.
- [ ] Depoya gönder, Actions sonucunu izle; gerçek URL ve varsa kalan kurulum engellerini bildir.

## Uygulama durumu (2026-12-02)

- Task 1: Tamamlandı. Kuruş tamsayıları, fiyat kopyası, parça ödeme ve tekrar işlem kuralları doğrulandı.
- Task 2: Tamamlandı. Masa, ürün, sipariş, ödeme, üç tema ve telefon için sabit sipariş kısayolu hazır. İki Playwright akışı geçti.
- Task 3: İstemci ve SQL kurulumu tamamlandı; gerçek PostgreSQL motorunda (PGlite) rol denetimi ve işlem akışları doğrulandı. Kullanıcı yeni Supabase projesini kendisi oluşturmayı ve kurulum rehberini seçti. Canlı Supabase projesi ve iki fiziksel cihaz kabul testi bekliyor.
- Task 4: Pages iş akışı ve build hazır. GitHub Pages etkinleştirme API'si bağlantı yetkisi nedeniyle 403 döndü; depo sahibi Pages Source alanını GitHub Actions olarak seçmeli. Canlı yayın sonucu ayrıca doğrulanacak.

## Uygulama kararları

- Ayrı temiz klon ve `feat/cafe-web` dalı üzerinde çalışıldı; mevcut kullanıcı çalışması yoktu.
- Küçük tek kafe için, özel şemada tek JSONB kayıt ve satır kilidi tercih edildi. SQL ve istemci değişiklikleri atomiktir; büyüyen/çok şubeli kullanımda normalleştirme ve sayfalama gerekir.
- Tarayıcı güncellemeleri yaklaşık üç saniyelik sorgulama ile yapılıyor; WebSocket kurulumu gerekmiyor.
- Canlı proje bağlanana kadar belirgin etiketli, tarayıcıya özel demo sunuluyor; demo cihazlar arası veri paylaşımı olarak gösterilmiyor.

## Son kontrol

Bağımsız inceleme sonrası adet değişimleri sunucuda mevcut değere uygulanan artış/azalış olarak değiştirildi. Bekleyen ödeme kaydı oturum/yetki hatasında korunuyor; çıkış sonrası yeniden deneme gösterilmiyor, aynı kullanıcı döndüğünde aynı UUID kullanılıyor. Personel rolü kayıt kilidi alındıktan sonra okunuyor. Büyük hesap tutarları SQL bigint ile işleniyor. Ürün kimlikleri güvenli karakterlerle sınırlanıyor ve HTML öznitelikleri kaçırılıyor. Son sonuç: 8 Node/PostgreSQL testi, 3 tarayıcı testi ve üretim derlemesi başarılı. Gerçek Supabase projesi ve iki fiziksel cihaz kabul testi henüz yapılmadı.
