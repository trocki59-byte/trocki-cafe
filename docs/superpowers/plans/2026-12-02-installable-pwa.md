# Troçki-Cafe kurulabilir sürüm

Kullanıcı bilgisayar ve Android için PWA yaklaşımını ve mevcut web görünümünün korunmasını onayladı.

## Kapsam ve kararlar
- Aynı Supabase projesi, personel girişi, şirket adı, masalar ve ödeme kuralları korunur.
- Uygulama manifesti; 192/512 PNG, güvenli kenarlı Android maskable ve Apple simgesi.
- Giriş ekranı dahil erişilebilir Yükle düğmesi. Desteklenen tarayıcıda yerel kurulum istemi; diğerlerinde açık talimatlar.
- Bağımsız pencere. Windows/Android için EXE/APK üretildiği iddia edilmez.
- Servis çalışanı yalnızca çevrimdışı bilgilendirme sayfasını ve kurulum ikonlarını saklar. Supabase API, kimlik, sipariş ve ödeme yanıtları önbelleğe alınmaz; çevrimdışı işlem kuyruğu eklenmez.
- Güncelleme açık hesabı otomatik yenileyip kesmez; yeni sürüm sonraki açılışta kullanılır.
- GitHub Pages alt dizini ve mevcut daldan yayın desteği korunur. Manifest, worker ve çevrimdışı sayfa iki yayın çıktısına da kopyalanır.

## Adımlar
1. Manifest/yayın dosyaları ve çevrimdışı davranış için önce başarısız kontrolleri yaz.
2. İkon paketlerini ve manifesti ekle; worker ile kurulumu ayrı modüllerde uygula.
3. Var olan arayüze kurulum düğmesi/talimat kartını ekle; PWA/alt dizin kontrollerini ve mevcut testleri çalıştır.
4. Proje sayfası kurulum anlatımını ve indirilebilir genel web paketini güncelle; kişisel varsayılan bağlantıyı dağıtım demosuna koyma.
5. GitHub/Cloudflare yayınlarını tamamla; gerçek HTTPS adresinde manifest, worker, ikonlar ve mobil görünümü doğrula.

## Dosyalar
`src/pwa/install.ts`, `public/manifest.webmanifest`, `public/sw.js`, `public/offline.html`, `public/icons/*`, `scripts/prepare-pages.mjs`, `app.html`, `src/main.ts`, `src/styles.css`; PWA testleri `tests/pwa.test.ts`, `tests/pwa.spec.ts`.

Gerçek cihazda son kurulum tarayıcının kendi Yükle onayıyla kullanıcı tarafından tamamlanır. Otomatik test, kurulum koşullarını ve uygulama davranışını denetler; kullanıcının cihazına kurulduğu iddia edilmez.

## Doğrulama ve inceleme
- 17 Node/PostgreSQL/yayın/PWA kontrolü ve 8 Playwright testi başarılı.
- Chromium Page.getInstallabilityErrors alt dizindeki üretim çıktısında boş liste döndürdü.
- Gerçek servis çalışanıyla çevrimdışı açılış ve çevrimiçine dönüş doğrulandı; önbellekte yalnızca bağlantı sayfası ve ikonlar var.
- Bağımsız incelemede kritik/önemli bulgu çıkmadı. Gerçek Windows/Android cihazındaki son tarayıcı kurulum onayı kullanıcı tarafından verilir.
- Tekrarlanan derlemede manifestin assets altına taşınması için regresyon eklendi; public manifest yolu sabitlendi.
- Telefonda giriş kartı taşması için regresyon RED→GREEN ile düzeltildi.
- Genel indirme paketindeki derleme kişisel kafenin varsayılan proje bağlantısını içermiyor; canonical sürüm aynı ortak projeye bağlı.
