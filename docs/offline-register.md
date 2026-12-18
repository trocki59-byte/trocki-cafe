# Kesintide kasa
İlk sürüm: Daha önce çevrimiçi doğrulanmış açık kasada, sadece tezgâh nakit satışı. Kapalı tarayıcıyı çevrimdışı açma, masa ödemesi, kart ve stok düzenlemesi kapsam dışı.
Her satışın tutarı, ürünü, tarihi, personeli ve değişmez işlem kimliği cihazda saklanır. Sunucu başarıyı doğrulayınca kuyruktan çıkar. Fiyat/stok veya yetki uyuşmazlığı silinmez; yöneticiye gösterilir. Raporlamada gün ve saat işlemin yapıldığı zaman olmalı.
QR menüsü, kasanın son sinyalini sunucuda kontrol eder; 25 sn sonra yeni sipariş durur fakat mevcut siparişler sorgulanabilir. Bir başka kasa çevrimiçiyse siparişler devam eder. Yeni kasa yazılımı ilk sinyali vermeden mevcut sistem etkilenmez. Sahte kart ödemesi yok.
Test: iki işletme, tekil kayıt, senkron yanıt kaybı, tarih, bekleyen kayıt, bağlantı zaman aşımı ve geri dönüş. İlk doğrulamayı yerel veritabanı ve ayrı test ortamında yap.
