// قائمة اللغات الوحيدة: يستخدمها الخادم والواجهة
(function (root) {
  const L = (code, nameAr, nativeName, speechLocale, flag, dir = "ltr") => ({ code, nameAr, nativeName, speechLocale, flag, dir });
  const data = {
    LANGUAGES: [
      L("ar", "العربية", "العربية", "ar-SA", "🇸🇦", "rtl"), L("en", "الإنجليزية", "English", "en-US", "🇺🇸"),
      L("de", "الألمانية", "Deutsch", "de-DE", "🇩🇪"), L("es", "الإسبانية", "Español", "es-ES", "🇪🇸"),
      L("fr", "الفرنسية", "Français", "fr-FR", "🇫🇷"), L("ja", "اليابانية", "日本語", "ja-JP", "🇯🇵"),
      L("tr", "التركية", "Türkçe", "tr-TR", "🇹🇷"), L("ru", "الروسية", "Русский", "ru-RU", "🇷🇺"),
      L("it", "الإيطالية", "Italiano", "it-IT", "🇮🇹"), L("pt", "البرتغالية", "Português", "pt-PT", "🇵🇹"),
      L("zh", "الصينية المبسطة", "简体中文", "zh-CN", "🇨🇳"), L("ko", "الكورية", "한국어", "ko-KR", "🇰🇷")
    ],
    // اللهجة تؤثر في التعرف على الصوت ونطقه، لا في الترجمة
    DIALECTS: { "ar-SA": "فصحى", "ar-SY": "شامية", "ar-EG": "مصرية", "ar-AE": "خليجية", "ar-MA": "مغاربية" }
  };
  if (typeof module !== "undefined") module.exports = data;
  else Object.assign(root, data);
})(this);
