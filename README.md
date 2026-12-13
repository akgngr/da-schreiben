# Wortblatt

**Yeni kitap** ile bir kitap oluştur. İlk sayfasına başlık ver, sonraki sayfaları kitap ağacındaki **Yeni sayfa** ile ekle. **Bağımsız sayfa** kitap seçmeden yazmayı sağlar. Sayfa adı, başlık ve sekmedeki ad birlikte güncellenir. R2 nesne anahtarı aynı başlıkla birden fazla sayfa açılabilmesi için sabit bir kimliktir. Kayıt otomatiktir. Sol üstteki logo kitaplığa döner.

Boş satırda **/** ile paragraf, H1–H3, madde listesi, numaralı liste veya alıntı ekle. Ok tuşları ve Enter ile seç. Sol kenardaki tutamaç blok türünü değiştirir veya bloğu yukarı/aşağı taşır. Metin seçimiyle biçimlendirme araçları açılır.

**Anlam ekle** ile sözlük önerisi seç veya kendin yaz. Noktalı alt çizgili sözcüğe tıklayınca karşılığı sözcüğün yanında görünür. **Oku** modundaki panelde kayıtlı anlamları düzenleyebilirsin.

Kitap adının yanındaki kalemle tüm sayfaların bağlı olduğu kitabı yeniden adlandırabilirsin. Çöp kutusu kitap adını ve sayfa sayısını gösterir. **Kitabı sil** onayıyla o kitabın tüm sayfaları, kelimeleri ve sohbetleri kalıcı olarak silinir.

**Oku** modunda fareyle 2–40 kelimelik bir bölüm seçtiğinde önce sayfanın R2 kayıtlarına bakılır. Analiz yoksa yalnız seçilen metin (en fazla 600 karakter) Workers AI’a gönderilir. Sağ panelde Türkçe çeviri, cümle yapısı, sözcüklerin temel biçimleri ve çekim nedenleri gösterilir. Başarılı sonuçlar kullanıcı ve sayfa bazında R2’de süre sınırı olmadan saklanır. Metni düzenlemek eski analizleri silmez. **Yeniden analiz et** AI kotası kullanır ve başarılı olursa önceki sonucu değiştirir. Kitap silindiğinde analizleri de silinir. Tek kelime seçiminde sözlük açılır.

**Oku → Sağ panel → Sesli okuma** ile bir bölüm seç (en fazla 150 kelime, 1500 karakter). Örnek sesi normal veya yavaş dinle. HTTPS veya localhost üzerinde mikrofon izni ver, kaydı başlat ve en geç 90 saniye sonra durdur. Sekme gizlenirse kayıt durur. Analizden önce paneli kapatırsan geçici kayıt kaybolur.

**Okumamı analiz et** ile ses Cloudflare Workers AI Whisper Large V3 Turbo modeline Almanca yazıya çeviri için gönderilir. Mevcut Llama modeli metne ve farklara göre kısa bir öneri üretir. İki çağrı da AI kotasını kullanır. Metin uyumu, atlanan, eklenen ve değişen sözcüklerin sayısını kaynak sözcük sayısına oranlayarak hesaplanır. Tanıma hataları sonucu etkileyebilir. Fonem analizi yapılmaz. Hız, algılanan kelime sayısı ve duraklamalar dahil kayıt süresine dayanır.

Metin ve sonuçlar sayfanın okuma geçmişine eklenir. Ses yalnız **Sesimi de R2’de sakla** işaretliyse kullanıcıya özel alana yazılır. Geçmişten denemeyi silmek ses dosyasını da kaldırır. Kitap silinince ses kayıtları da silinir. Grafik aynı metnin son yedi denemesini, telaffuz defteri sayfada en az iki kez farklı algılanan veya atlanan kelimeleri gösterir.

**Oku** panelinde renkler özneyi, fiili, Akkusativ, Dativ ve edatları gösterir. **Neden böyle?** ve takip soruları seçilen cümleyle birlikte Workers AI’a gider. **Dinle** ve **Yavaş** düğmeleri [Kerstin low](https://huggingface.co/rhasspy/piper-voices/tree/main/de/de_DE/kerstin/low) sesini kullanır. İlk dinlemede Worker, Hugging Face’ten ONNX modeli ve ayarlarını (~63 MB) aynı alan adı üzerinden aktarır. Bu yol başarısız olursa tarayıcı doğrudan Hugging Face’i dener. Çalışma dosyaları (~30 MB) uygulamadan indirilir. Tarayıcı izin verirse model Cache Storage içinde tutulur. Metin tarayıcıda işlenir ve ses üretimi Workers AI kotası tüketmez. Model yüklenemezse **Tarayıcı sesi** isteğe bağlıdır. Bu seçenek cihazın konuşma servisini kullanır.

[Güncel Piper](https://github.com/OHF-Voice/piper1-gpl) Python/C++ çalışma ortamı yerine tarayıcıda Piper modeli, @diffusionstudio/piper-wasm ve ONNX Runtime Web ile çalışır. Dağıtım için npm run build gereklidir. test-speech.mjs, Kerstin dosyasını indirmeden gerçek Almanca fonem dönüştürücüsünü ve küçük bir ONNX test grafiğini çalıştırır.

- **Gramer defteri** kayıtlı analizleri konularına göre gruplar. Etiketler yapay zekânın açıklamalarından çıkarılır.
- **Tekrar kartları** yeni kelimeleri ve hatalı alıştırmaları bir gün sonra getirir. Başarıyla 3, 7 ve ardından 14 günlük aralıklara geçilir. Yanlışta süre bir güne iner. Aynı kelimeye iki kez bakmak onu bugüne alır. Eski kayıtlı kelimeler ilk tekrara hazırdır.
- **Gelişimim** mevcut metinlerin kelime sayısını, üç başarılı tekrara ulaşan kelimeleri ve elle işaretlenen zor konuları gösterir. Haftalık grafik kayıtlı sayfada son etkileşimden itibaren en çok 60 saniye boyunca görünür sekmede geçen süreyi sayar. İlerleme sayfayla birlikte saklanır ve kitap silinince silinir.

## Sözlük

Access korumalı `GET /api/dictionary?word=schreiben` aynı Worker üzerinde [Ferheng/FreeDict 0.2.2](https://github.com/freedict/fd-dictionaries/tree/master/deu-tur) verisini kullanır. Dış API anahtarı gerekmez. Tam sözcük eşleşmesi yapar, çekimli biçimler eksik olabilir. Veri GPL-2.0-or-later lisanslıdır. Kaynak, lisans ve dönüştürme betiği [public/freedict](public/freedict/) altında. `python3 public/freedict/build.py` dizini yeniden oluşturur.

**Analiz → Eğitimi başlat** ile kelime kartı, çoktan seçmeli soru, boşluk doldurma ve cümle sıralama etkinlikleri otomatik döngü halinde ilerler. İki yanlış denemeden sonra çözüm gösterilir. İlk deneme 10, ipucundan veya hatadan sonraki doğru yanıt 5 puandır. Duraklatıp serbest sohbete dönebilir, etkinlikleri tek tek seçebilirsin. Sıralamada kelimeleri sürükle veya dokun. Kaynak metin ve notların uygun olduğunda etkinlikler yerelde hazırlanır. Diğer sorular Workers AI kotasını kullanır. Sohbeti sıfırlamak puan ve eğitim ilerlemesini de temizler.

**Açık uçlu soru sor** ile serbest sohbete başla veya kendi sorunu yaz. Sorular Almanca, gerektiğinde ipuçları ve dil bilgisi açıklamaları Türkçedir. Enter gönderir, Shift+Enter yeni satır açar. İpucu isteyebilir veya başka soruya geçebilirsin. Workers AI her turda güncel metni (en fazla 16.000 karakter), son 12 mesajı ve yeni mesajı (en fazla 4.000 karakter) alır. Sohbet ve taslak sayfayla birlikte kaydedilir. Metni değiştirmek geçmişi silmez. Sıfırla yalnızca o sayfanın sohbetini temizler. Önceki sürümdeki çalışmalar ayrı gösterilir. Model hata yapabilir.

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
