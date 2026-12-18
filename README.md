# Troçki-Cafe

Türkçe, kurulum gerektirmeyen kafe yönetimi. Telefon, tablet ve kasa için masa/sipariş takibi, ürün yönetimi, parçalı nakit/kart tahsilat kaydı ve günlük raporlar.

## Kullanım

**GitHub Pages:** Hem **GitHub Actions** hem de **Deploy from a branch → main → / (root)** desteklenir. `main` dalına gönderilen değişiklikler test edilip yayınlanır. Kök dizindeki `index.html` ve yayın dosyaları derlenmiş çıktıdır; geliştirme HTML girişi `app.html` dosyasıdır. `npm run build` her iki yayın yöntemini aynı dosyalarla günceller. Kaynak TypeScript dosyaları doğrudan ziyaretçiye çalıştırılmaz.

Yayınlanan uygulama `trocki-cafe` Supabase projesine hazır bağlıdır; yeni cihazlarda yalnızca e-posta ile giriş ekranı açılır. Kayıtlı personel e-postasına gelen güvenli bağlantı aynı cihazda açılır; uygulamada şifre sorulmaz. Proje URL ve yayınlanabilir anahtar `src/data/deployment.ts` içindedir; bunlar tarayıcıya açık bağlantı bilgileridir. Secret / service_role anahtarı bulunmaz. Başka bir kafe için aşağıdaki kurulum adımları izlenip Bağlantı Ayarları üzerinden ayrı proje seçilebilir. Deneme modu Bağlantı Ayarları içinden açılabilir; demo verileri sadece o cihazda saklanır ve gerçek sisteme aktarılmaz.

## Ortak kasa ve garson sistemi

1. [Supabase](https://supabase.com/dashboard) üzerinde yeni bir proje oluşturun. Ücret ve kota seçimi size aittir.
2. SQL Editor'de [backend/setup.sql](backend/setup.sql) dosyasını **bir kez** çalıştırın. Yeni proje içindir; kurulu veritabanında tekrar çalıştırmayın.
3. Authentication → Users → Add user ile ilk yönetici için e-posta/şifreli, doğrulanmış kullanıcı oluşturun. UUID değerini kopyalayın.
4. SQL Editor'de UUID değerini değiştirerek çalıştırın:

```sql
insert into private.staff (id, name, role)
values ('KULLANICI_UUID', 'Yönetici', 'manager');
```

5. Projenin Connect / API Keys bölümünden proje URL'sini ve **publishable** anahtarını alın. Uygulama → Kurulum Rehberi → Proje Bilgilerini Gir üzerinden **her cihazda** aynı bilgileri kaydedin. Eski `anon` anahtarı da desteklenir. **Secret / service_role kullanılmaz.**
6. Kayıtlı personel e-postasını girin ve gelen giriş bağlantısını aynı cihazda açın. Yeni personelleri Authentication bölümünde oluşturduktan sonra uygulamadaki **Ayarlar → Personel Ekle** alanında UUID, ad ve yetki girin. Genel kullanıcı kaydını Supabase Authentication ayarlarından kapatabilirsiniz.
7. İki ayrı cihaz veya tarayıcı oturumunda garsonun masaya sipariş eklemesini ve kasada en geç yaklaşık 3 saniye sonra görünmesini kontrol edin. Parçalı ve tam ödeme sonrası kalan bakiyeyi ve masanın kapanmasını doğrulayın.

İsterseniz proje adresi ve yayınlanabilir anahtar `.env.example` üzerinden build sırasında sabitlenebilir. Bu değerler herkese açık ön yüz yapılandırmasıdır; güvenlik SQL'deki personel yetkilerinden gelir. Şifre veya yönetici anahtarını kaynak dosyalara koymayın.

### Şirket adı

Yönetici **Ayarlar → Şirket Bilgileri → Şirket Adı** alanından cihazlarda görünen
adı değiştirebilir. Bu işlem mevcut sipariş, ödeme, masa, personel ve tema ayarlarını
değiştirmez. Bu alan tek işletmenin adıdır; işletmeler arası veri ayrımı değildir.
Mevcut bağımsız Supabase kurulumlarına özelliği eklemek için
[şirket adı güncellemesini](backend/migrations/20261202_company_name.sql) bir kez
uygulayın; kurulum SQL dosyasını yeniden çalıştırmayın.

### Yetkiler

| İşlem | Garson | Kasiyer | Yönetici |
| --- | --- | --- | --- |
| Masaları görme, sipariş ekleme/artırma | Evet | Evet | Evet |
| Adet azaltma ve iptal | Hayır | Evet | Evet |
| Ödeme ve günlük rapor | Hayır | Evet | Evet |
| Ürün/fiyat, masa ve personel yönetimi | Hayır | Hayır | Evet |

Son yönetici uygulama üzerinden kaldırılamaz. Authentication panelindeki kullanıcı silme işlemleri Supabase proje yöneticisinin sorumluluğundadır.

## Çalışma ayrıntıları

- B (Sade & Ferah) varsayılan. A (Sıcak & Samimi), B ve C (Modern & Koyu) temaları cihaz başına saklanır.
- Başlangıç 12 masa; 1–100 arasında ayarlanabilir. Dolu masa kaldırılamaz.
- Sipariş ürün adını/fiyatını kayıt anında saklar; sonraki fiyat değişiklikleri açık hesapları etkilemez.
- Tutarlar kuruş tamsayısıdır. Fazla/negatif/sıfır ödeme reddedilir. Kısmi tahsilatın altına düşürecek iptal reddedilir. Bakiye sıfırlandığında hesap kapanır.
- Ödemeler **kasada alınan ödemenin kaydıdır**. Karttan para çekilmez; POS veya online ödeme entegrasyonu yoktur.
- Merkezi kayıt tek kafe içindir. PostgreSQL satır kilidi tüm değişiklikleri atomik sıraya koyar; işlem UUID'si tekrar tahsilatı engeller. Ana kayıt JSONB'dir; küçük tek kafe ölçeği için tasarlanmıştır. Çok şubeli/yüksek hacimli kullanım için normalleştirme ve sayfalama gerekir.
- Canlı sistem yaklaşık 3 saniyede bir güncellenir; internet gerekir. Bağlantı belirsizliğinde aynı işlem kimliğiyle yeniden deneme sunulur; yeni işlemden önce bekleyen işlem sonuçlandırılmalıdır. Bekleyen işlem aynı sekmede yenileme sonrası korunur. Belirsiz işlem varken sekmeyi kapatmayın.
- Rapor gün sınırı `Europe/Istanbul` zaman dilimidir. Günlük tahsilatlar kısmi ödemeleri içerir; bugün kapanan hesaplar ayrı gösterilir.
- İnternetsiz sipariş kuyruğu, yazıcı/fiş entegrasyonu, iade ve harici POS entegrasyonu bu sürümde yoktur.
- Yedekleme ve saklama politikasını Supabase planınızda yapılandırın.

## Geliştirme ve doğrulama

Node.js 24 veya üzeri gerekir. Ziyaretçinin kurulum yapması gerekmez.

```sh
npm ci
npm test
npm run build
npm run dev
```

Tarayıcı testleri:

```sh
npx playwright install chromium
npx playwright test
```

PostgreSQL testleri PGlite ile gerçek SQL, rol denetimi, sipariş fiyatı, geçersiz ödemeler, tekrar işlem ve hesap kapanışını sınar. Bu test, gerçek Supabase projesiyle iki cihaz arasında yapılacak kabul testinin yerini tutmaz.

## Dosyalar

- `app.html`: geliştirme/derleme girişi; kökteki `index.html` üretilmiş yayın çıktısıdır.
- `scripts/prepare-pages.mjs`: Actions ve daldan yayını eşitler.
- `src/domain/bill.ts`: hesap kuralları ve açıkça etiketli yerel deneme modeli.
- `src/data/client.ts`: Supabase bağlantısı, giriş ve güvenli tekrar deneme.
- `src/data/deployment.ts`: varsayılan kafenin herkese açık proje URL/publishable anahtar yapılandırması.
- `src/data/connection.ts`: cihaz tercihi, açık demo seçimi ve varsayılan bağlantı çözümü.
- `src/main.ts`, `src/styles.css`: masa, menü, kasa, rapor ve ayarlar arayüzü.
- `backend/setup.sql`: özel şemadaki kayıtlar, yetki denetimi, atomik RPC işlemleri.
- `public/setup.sql`: uygulamadaki indirilebilir kurulum dosyası; ana dosyayla aynı tutulur.
- `.github/workflows/pages.yml`: test, derleme ve GitHub Pages yayını.

## Görseller

Menü görselleri Unsplash üzerinden yerel dosya olarak eklenmiştir ve temsilidir. Gerçek ürün fotoğraflarıyla değiştirilebilir. Fontlar Google Fonts üzerinden alınır; çevrimdışı durumda sistem yazı tipi kullanılır.


## Bilgisayar ve Android'e kurulum (PWA)

Canlı uygulamayı Chrome veya Edge ile açın ve üst bölümdeki **Uygulamayı Yükle** düğmesine basın. Tarayıcının kurulum onayını verin. Android'de menüdeki **Uygulamayı yükle / Ana ekrana ekle** seçeneği de kullanılabilir. iPhone/iPad için Safari → Paylaş → Ana Ekrana Ekle kullanılır. Kurulum, aynı uygulamayı bağımsız pencerede açar; EXE/APK dosyası değildir. Mevcut personel hesabı ve Supabase veritabanı kullanılır.

Uygulama HTTPS üzerinden yayınlanmalıdır (geliştirmede localhost desteklenir). `manifest.webmanifest`, `sw.js`, `offline.html` ve `icons/` alt dizini uygulamayla aynı dizinde yayınlanır. GitHub Pages'in `/trocki-cafe/` alt dizini desteklenir.

Servis çalışanı yalnızca bağlantı bilgilendirme sayfasını ve kurulum simgelerini önbelleğe alır. Supabase/API, oturum, sipariş ve ödeme yanıtları CacheStorage'a yazılmaz. Çevrimdışı açılışta işlem ekranı yerine bağlantı açıklaması gösterilir. Sipariş ve ödeme için internet gerekir; çevrimdışı satış kuyruğu yoktur. Servis çalışanı güncellemesi açık ödeme ekranını zorla yenilemez.

`public/sw.js` sürümü paketleme sırasında ikon ve worker içeriğinden türetilir; başka uygulamaların önbellekleri silinmez. `public/icons/` dosyaları onaylanan fincan ikonunun kurulum boyutlarıdır.

Genel indirme paketi hazırlanırken `VITE_CAFE_DEMO_BUILD=true` ile Vite derlemesi yapılır; bu paket kişisel kafenin varsayılan proje bağlantısını içermez. Canlı uygulamanın normal derlemesinde bu değişken kullanılmaz. Başka bir tarayıcıdan veya cihazdan giriş yapılınca o cihazın kendi personel oturumu açılır.

## Geniş ürün menüsü

Standart menü 13 kategori ve 105 ürün içerir: poğaçalar, simit/açma, börek, pizza, pastalar, kekler, kuru pastalar, tuzlu ve tatlı kurabiyeler, baklavalar, çaylar, 36 kahve çeşidi, şişe su ve içecekler. `src/domain/catalog.ts` içindeki 89 ek ürünün başlangıç fiyatları işletme sahibinin isteğiyle belirlenmiştir; yönetici Ürünler bölümünden değiştirebilir.

Mevcut kurulumlar için `backend/migrations/20261202_expanded_catalog.sql` kategori doğrulamasını genişletir ve yalnızca eksik ürünleri ekler. Aynı kimlik veya Türkçe büyük/küçük harf eşlemesiyle aynı ad varsa ürün, fiyatı ve satış durumu korunur. Şirket, hesaplar ve ödeme kayıtları sıfırlanmaz. `backend/setup.sql` yeni kurulumlar içindir; mevcut veritabanına tekrar uygulanmaz. Börek ve baklava adlarında fiyatın porsiyon için olduğu belirtilir.

Yeni poğaça, simit, börek, pizza, baklava, kurabiye, su/içecek ve soğuk kahve görselleri temsilî olarak üretilmiştir. İşletmenin gerçek ürün fotoğraflarıyla değiştirilebilir.
