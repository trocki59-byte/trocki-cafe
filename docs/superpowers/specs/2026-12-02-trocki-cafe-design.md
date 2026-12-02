# Troçki-Cafe — Onaylanan tasarım

Kurulum gerektirmeyen, Türkçe, telefon/tablet/kasa uyumlu kafe yönetimi. Garsonlar ve kasa internet üzerinden aynı masalar ve siparişlerle çalışır.

## Kapsam
- Varsayılan B: açık zemin ve yeşil vurgu. A kahve/bakır ve C koyu/sarı temaları ayarlardan seçilir; tercih cihazda saklanır.
- Başlangıçta 12 numaralı masa; yönetici masa sayısını düzenler. Boş/dolu ve açık bakiye gösterilir.
- Pastalar, kekler, kuru pastalar, çaylar, kahveler; düzenlenebilir ürün ve fiyatlar.
- Masaya sipariş, adet değiştirme ve not. Sipariş anındaki fiyat korunur.
- Nakit/kart tahsilat kaydı ve parçalı ödeme. Bakiye sıfırlandığında hesap kapanır.
- Garson sipariş girebilir; kasiyer ödeme alabilir; yönetici ürün, kullanıcı ve ayar yönetir.
- Günlük satış, tahsilat ve açık hesap özeti. Gün sınırı için öneri: Europe/Istanbul.
- İnternetten kart tahsilatı ve POS entegrasyonu bu sürümde yok.

## Yaklaşımlar
İnternet tabanlı ortak sistem kullanıcı tarafından seçildi. Yerel Wi-Fi sunucusu sürekli açık ana cihaz ve yerel kurulum gerektirdiği için seçilmedi. B görseli seçildi; diğer temalar ayarlara taşındı.

## Yayın
Kullanıcı GitHub üzerinden yayın istedi. Kaynak GitHub deposunda saklanacak. GitHub Pages ön yüzü barındırabilir; ortak veri ve yetki denetimi için ek sunucu/veritabanı zorunlu. Depo ve veri hizmeti henüz seçilmedi. Gerçek hesaplar ve ödeme kayıtları kaynak depoya konmaz.

## Uygulama kararları ve sınırlar
Öneri: TypeScript/Vite arayüzü, GitHub Actions üzerinden Pages yayını ve kimlik doğrulamalı ortak veri hizmeti. Bu teknoloji önerisi kullanıcı kararı değildir. Yerel demo gerçek çok cihazlı çalışma olarak sunulmayacak. Ödeme ve sipariş işlemleri sunucuda atomik, tekrar gönderime dayanıklı ve yetki kontrollü olacak. Bağlantı kesilince kaydedilmemiş işlem başarılı gösterilmeyecek.
