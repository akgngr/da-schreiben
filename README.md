# Wortblatt

Almanca okuma ve yazma defteri. **Yazarak öğren** ekranında **Yeni sayfa** ile başla. Kitap adını gir veya mevcut kitaplardan seç. Sayfalar otomatik kaydedilir. **Kaydet** ile hemen kaydedebilirsin. **Kitaplığım** içinde kitapları genişleterek sayfaları oluşturma sırasıyla açabilirsin. Kitapsız kayıtlar **Bağımsız sayfalar** altında görünür. Metni seçerek açılan menüden biçimlendir. Tek kelime seçtiğinde **Anlam ekle** ile Türkçe karşılığını kaydet. Aynı metindeki aynı yazılışa sahip sözcükler büyük/küçük harf ayrımı olmadan işaretlenir. **Oku** modunda işaretli sözcüğe tıkla.

**Analiz** sekmesinde **Bana soru sor** ile başla veya kendi sorunu yaz. Enter gönderir, Shift+Enter yeni satır açar. İpucu isteyebilir veya başka soruya geçebilirsin. Workers AI her turda güncel metni (en fazla 16.000 karakter), son 12 mesajı ve yeni mesajı (en fazla 4.000 karakter) alır. Sohbet ve taslak sayfayla birlikte kaydedilir. Metni değiştirmek geçmişi silmez. Sıfırla yalnızca o sayfanın sohbetini temizler. Önceki sürümdeki çalışmalar ayrı gösterilir. Model hata yapabilir.

## Geliştirme

Node.js 24 ile `npm ci` ve `npm run dev` çalıştır. Yerel R2 verileri .wrangler/development içinde kalır. local.json sadece yerel geliştirme içindir. Dışarıya açma veya dağıtma. AI yerelde kapalıdır. İstemci kodunu değiştirince yeniden `npm run build` çalıştır.

`npm test` ayrı bir geçici R2 deposu, 8798 numaralı port ve /usr/bin/chromium kullanır. AI çağrısı testte taklit edilir.

## Cloudflare'a yayınlama

1. Cloudflare hesabında Workers AI ve R2 erişimini kontrol et. `npx wrangler login` ile yetkilendir. `npx wrangler r2 bucket create da-schreiben` ile özel bir kova oluştur. Genel erişim açma.
2. Zero Trust → Access → Applications altında kendi alan adın için Self-hosted uygulama oluştur. Tüm yolları koru. Allow kuralında sadece kendi e-posta adresine izin ver. Bypass kullanma.
3. wrangler.json köküne aşağıdaki alanları kendi bilgilerinle ekle. ACCESS_TEAM, takım alan adının ilk kısmıdır. ACCESS_AUD, uygulamanın Application Audience değeridir. Alan adının DNS bölgesi aynı Cloudflare hesabında olmalı.

```json
{
  "routes": [{"pattern":"defter.example.com","custom_domain":true}],
  "vars": {"ACCESS_TEAM":"takim-adi","ACCESS_AUD":"uygulama-aud-degeri"}
}
```

4. `npm run build && npx wrangler deploy --dry-run` ile paketi kontrol et. Ardından `npm run deploy` çalıştır. workers.dev ve önizleme adresleri kapalı kalır. Worker statik dosyalar dahil her istekte Access JWT imzasını, issuer, süre ve audience bilgilerini doğrular. Ayarlar eksikse 403 döner.
5. Gizli pencerede giriş gerektiğini, izinli hesapla metin kaydını ve analizi kontrol et. Her bölüm R2'de kullanıcı kimliği altında ayrı JSON nesnesidir. İçerik, sözcükler, özet ve son geri bildirim birlikte saklanır. Kaydetme göstergesini bekle. Çakışma olursa değişikliklerini kopyalayıp yenile. Yerel veriler canlı kovaya taşınmaz.
