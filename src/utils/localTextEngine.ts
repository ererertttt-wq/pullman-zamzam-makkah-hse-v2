import type { Language } from '../types';

export interface BilingualNameResult {
  nameAr: string;
  nameEn: string;
  combined: string;
  suggestedUsername: string;
}

const AR_TO_EN_NAME_DICT: Record<string, string> = {
  // Common Arabic given names
  محمد: 'Mohammed',
  محمود: 'Mahmoud',
  أحمد: 'Ahmed',
  احمد: 'Ahmed',
  عبدالله: 'Abdullah',
  'عبد الله': 'Abdullah',
  عبدالرحمن: 'Abdulrahman',
  'عبد الرحمن': 'Abdulrahman',
  عبدالعزيز: 'Abdulaziz',
  'عبد العزيز': 'Abdulaziz',
  عبدالمجيد: 'Abdulmajeed',
  'عبد المجيد': 'Abdulmajeed',
  عبدالملك: 'Abdulmalik',
  'عبد الملك': 'Abdulmalik',
  عبدالإله: 'Abdulilah',
  عبدالاله: 'Abdulilah',
  عبدالكريم: 'Abdulkarim',
  عبداللطيف: 'Abdullatif',
  عبدالوهاب: 'Abdulwahab',
  عبدالحكيم: 'Abdulhakim',
  فيصل: 'Faisal',
  طارق: 'Tariq',
  خالد: 'Khaled',
  ماجد: 'Majed',
  سعد: 'Saad',
  سعود: 'Saud',
  سلطان: 'Sultan',
  فهد: 'Fahad',
  بندر: 'Bandar',
  نايف: 'Naif',
  تركي: 'Turki',
  نواف: 'Nawaf',
  مازن: 'Mazen',
  عمر: 'Omar',
  عمرو: 'Amr',
  علي: 'Ali',
  حسن: 'Hassan',
  حسين: 'Hussein',
  يوسف: 'Youssef',
  إبراهيم: 'Ibrahim',
  ابراهيم: 'Ibrahim',
  إسماعيل: 'Ismail',
  اسماعيل: 'Ismail',
  ياسر: 'Yasser',
  وليد: 'Waleed',
  سالم: 'Salem',
  سلمان: 'Salman',
  سليمان: 'Sulaiman',
  عادل: 'Adel',
  ناصر: 'Nasser',
  منصور: 'Mansour',
  راشد: 'Rashed',
  بدر: 'Badr',
  زياد: 'Ziad',
  ريان: 'Rayan',
  مشعل: 'Meshal',
  متعب: 'Miteb',
  طلال: 'Talal',
  نادر: 'Nader',
  أنس: 'Anas',
  انس: 'Anas',
  أيمن: 'Ayman',
  ايمن: 'Ayman',
  أشرف: 'Ashraf',
  اشرف: 'Ashraf',
  مصطفى: 'Mostafa',
  حسام: 'Hossam',
  هشام: 'Hisham',
  هاني: 'Hani',
  سامي: 'Sami',
  رامي: 'Rami',
  عماد: 'Emad',
  جمال: 'Jamal',
  كمال: 'Kamal',
  كريم: 'Karim',
  صالح: 'Saleh',
  صلاح: 'Salah',
  سعيد: 'Saeed',
  مبارك: 'Mubarak',
  مشاري: 'Meshari',
  ممدوح: 'Mamdouh',
  حاتم: 'Hatem',
  هيثم: 'Haitham',
  باسل: 'Basel',
  مهند: 'Mohannad',
  معاذ: 'Muath',
  يزيد: 'Yazeed',
  تميم: 'Tamim',
  عبدالمحسن: 'Abdulmohsen',
  فواز: 'Fawaz',
  عزام: 'Azzam',
  سارة: 'Sarah',
  ساره: 'Sarah',
  نورة: 'Noura',
  نوره: 'Noura',
  فاطمة: 'Fatimah',
  فاطمه: 'Fatimah',
  مريم: 'Maryam',
  عائشة: 'Aisha',
  عائشه: 'Aisha',
  أمل: 'Amal',
  امل: 'Amal',
  ريم: 'Reem',
  منى: 'Mona',
  هدى: 'Huda',
  هند: 'Hind',
  مها: 'Maha',
  خديجة: 'Khadijah',
  لطيفة: 'Latifah',
  // Common Saudi / Makkah / Gulf family & tribal surnames
  المالكي: 'Al-Malki',
  الغامدي: 'Al-Ghamdi',
  الحربي: 'Al-Harbi',
  العصيمي: 'Al-Osaimi',
  السلمي: 'Al-Sulami',
  الهذلي: 'Al-Hathli',
  الثبيتي: 'Al-Thubaiti',
  الزهراني: 'Al-Zahrani',
  العتيبي: 'Al-Otaibi',
  القحطاني: 'Al-Qahtani',
  الشهري: 'Al-Shehri',
  الدوسري: 'Al-Dosari',
  الشمري: 'Al-Shammari',
  العنزي: 'Al-Anazi',
  المطيري: 'Al-Mutairi',
  الجهني: 'Al-Juhani',
  البلوي: 'Al-Balawi',
  الأحمدي: 'Al-Ahmadi',
  الاحمدي: 'Al-Ahmadi',
  القرشي: 'Al-Qurashi',
  الشريف: 'Al-Sharif',
  السبيعي: 'Al-Subaie',
  العسيري: 'Al-Asiri',
  العمري: 'Al-Omari',
  الشهراني: 'Al-Shahrani',
  الحازمي: 'Al-Hazmi',
  الصاعدي: 'Al-Saedi',
  الرشيدي: 'Al-Rashidi',
  الأنصاري: 'Al-Ansari',
  الانصاري: 'Al-Ansari',
  البقمي: 'Al-Buqami',
  السفياني: 'Al-Sufyani',
  القرني: 'Al-Qarni',
  الشمراني: 'Al-Shamrani',
  الخالدي: 'Al-Khalidi',
  الحارثي: 'Al-Harthi',
  اللحياني: 'Al-Lihyani',
  المحمدي: 'Al-Mohammadi',
  العوفي: 'Al-Oufi',
  الروقي: 'Al-Roqi',
  التميمي: 'Al-Tamimi',
  السهلي: 'Al-Sahli',
  اليامي: 'Al-Yami',
  المغربي: 'Al-Maghrabi',
  المكاوي: 'Al-Makkawi',
  فلمبان: 'Flemban',
  بخش: 'Bakhsh',
  سندي: 'Sindi',
  تركستاني: 'Turkistani',
  بخاري: 'Bukhari',
  بن: 'Bin',
  آل: 'Al',
};

const EN_TO_AR_NAME_DICT: Record<string, string> = Object.entries(
  AR_TO_EN_NAME_DICT
).reduce<Record<string, string>>((acc, [ar, en]) => {
  const key = en.toLowerCase();
  if (!acc[key]) acc[key] = ar;
  return acc;
}, {
  mohammad: 'محمد',
  muhammad: 'محمد',
  ahmad: 'أحمد',
  khalid: 'خالد',
  yusuf: 'يوسف',
  omar: 'عمر',
  tariq: 'طارق',
  faisal: 'فيصل',
  abdullah: 'عبدالله',
  'al-malki': 'المالكي',
  'al-osaimi': 'العصيمي',
  'al-ghamdi': 'الغامدي',
  'al-harbi': 'الحربي',
  'al-sulami': 'السلمي',
  'al-hathli': 'الهذلي',
  'al-thubaiti': 'الثبيتي',
});

const AR_CHAR_MAP: Record<string, string> = {
  أ: 'a',
  إ: 'i',
  آ: 'a',
  ا: 'a',
  ب: 'b',
  ت: 't',
  ث: 'th',
  ج: 'j',
  ح: 'h',
  خ: 'kh',
  د: 'd',
  ذ: 'dh',
  ر: 'r',
  ز: 'z',
  س: 's',
  ش: 'sh',
  ص: 's',
  ض: 'd',
  ط: 't',
  ظ: 'z',
  ع: 'a',
  غ: 'gh',
  ف: 'f',
  ق: 'q',
  ك: 'k',
  ل: 'l',
  م: 'm',
  ن: 'n',
  ه: 'h',
  ة: 'ah',
  و: 'o',
  ي: 'i',
  ى: 'a',
  ئ: 'e',
  ؤ: 'o',
  ء: '',
};

const EN_CHAR_MAP: Record<string, string> = {
  a: 'ا',
  b: 'ب',
  c: 'ك',
  d: 'د',
  e: 'ي',
  f: 'ف',
  g: 'ج',
  h: 'ه',
  i: 'ي',
  j: 'ج',
  k: 'ك',
  l: 'ل',
  m: 'م',
  n: 'ن',
  o: 'و',
  p: 'ب',
  q: 'ق',
  r: 'ر',
  s: 'س',
  t: 'ت',
  u: 'و',
  v: 'ف',
  w: 'و',
  x: 'كس',
  y: 'ي',
  z: 'ز',
};

function capitalizeWord(word: string): string {
  if (!word) return '';
  if (word.includes('-')) {
    return word
      .split('-')
      .map((part) => capitalizeWord(part))
      .join('-');
  }
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

function transliterateArabicWordToEnglish(rawWord: string): string {
  const clean = rawWord.replace(/[\u064B-\u065F\u0670]/g, '').trim();
  if (!clean) return '';

  if (AR_TO_EN_NAME_DICT[clean]) {
    return AR_TO_EN_NAME_DICT[clean];
  }

  // Handle "الـ" prefix cleanly -> "Al-..."
  if (clean.startsWith('ال') && clean.length > 3) {
    const rest = clean.slice(2);
    const fullLookup = AR_TO_EN_NAME_DICT[`ال${rest}`];
    if (fullLookup) return fullLookup;
    const restMapped = AR_TO_EN_NAME_DICT[rest] || transliterateArabicWordToEnglish(rest);
    return `Al-${capitalizeWord(restMapped)}`;
  }

  let out = '';
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (ch === 'و' && i === 0) {
      out += 'w';
    } else if (ch === 'ي' && i === 0) {
      out += 'y';
    } else if (ch === 'ي' && i === clean.length - 1) {
      out += 'i';
    } else {
      out += AR_CHAR_MAP[ch] ?? ch;
    }
  }
  // Collapse triple letters
  out = out.replace(/(.)\1{2,}/g, '$1$1');
  return capitalizeWord(out);
}

function transliterateEnglishWordToArabic(rawWord: string): string {
  const clean = rawWord.trim();
  if (!clean) return '';
  const lower = clean.toLowerCase();
  if (EN_TO_AR_NAME_DICT[lower]) {
    return EN_TO_AR_NAME_DICT[lower];
  }
  if (lower.startsWith('al-') && lower.length > 3) {
    const rest = lower.slice(3);
    const restAr = EN_TO_AR_NAME_DICT[rest] || transliterateEnglishWordToArabic(rest);
    return `ال${restAr}`;
  }

  const digraphs: Array<[RegExp, string]> = [
    [/sh/g, 'ش'],
    [/kh/g, 'خ'],
    [/gh/g, 'غ'],
    [/th/g, 'ث'],
    [/dh/g, 'ذ'],
    [/ch/g, 'تش'],
    [/ph/g, 'ف'],
    [/oo|ou/g, 'و'],
    [/ee/g, 'ي'],
  ];

  let text = lower;
  for (const [pattern, rep] of digraphs) {
    text = text.replace(pattern, rep);
  }
  let out = '';
  for (const ch of text) {
    out += EN_CHAR_MAP[ch] ?? ch;
  }
  return out;
}

export function buildSuggestedUsernameFromEnglish(nameEn: string): string {
  const cleaned = nameEn
    .toLowerCase()
    .replace(/-/g, '')
    .replace(/[^a-z0-9\s]/g, '')
    .trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]}.${parts[parts.length - 1]}`;
  }
  if (parts.length === 1) {
    return `${parts[0]}.hse`;
  }
  return '';
}

/**
 * 100% Offline, instantaneous bilingual Arabic <-> English employee name converter.
 * Example: "محمد المالكي" -> { nameAr: "محمد المالكي", nameEn: "Mohammed Al-Malki", suggestedUsername: "mohammed.almalki" }
 */
export function transliteratePersonNameBilingual(
  rawInput: string
): BilingualNameResult {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    return { nameAr: '', nameEn: '', combined: '', suggestedUsername: '' };
  }

  // Handle already combined "Arabic | English"
  if (trimmed.includes('|')) {
    const [left, right] = trimmed.split('|').map((s) => s.trim());
    const hasArLeft = /[\u0600-\u06FF]/.test(left || '');
    const arSrc = hasArLeft ? left : right;
    const enSrc = hasArLeft ? right : left;
    const nameAr = arSrc || transliteratePersonNameBilingual(enSrc || '').nameAr;
    const nameEn = enSrc
      ? enSrc
          .split(/\s+/)
          .map((w) => capitalizeWord(w))
          .join(' ')
      : transliteratePersonNameBilingual(nameAr).nameEn;
    return {
      nameAr,
      nameEn,
      combined: nameAr && nameEn ? `${nameAr} | ${nameEn}` : nameAr || nameEn,
      suggestedUsername: buildSuggestedUsernameFromEnglish(nameEn),
    };
  }

  const hasArabic = /[\u0600-\u06FF]/.test(trimmed);
  if (hasArabic) {
    const normalizedAr = trimmed.replace(/\s+/g, ' ');
    // Merge compound "عبد الله" -> "عبدالله" during lookup
    const tokens = normalizedAr
      .replace(/\bعبد\s+(الله|الرحمن|العزيز|المجيد|الملك|الكريم|اللطيف|المحسن|الوهاب|الحكيم)\b/g, 'عبد$1')
      .split(/\s+/)
      .filter(Boolean);
    const enWords = tokens.map((tok) => transliterateArabicWordToEnglish(tok));
    const nameEn = enWords.join(' ').trim();
    return {
      nameAr: normalizedAr,
      nameEn,
      combined: `${normalizedAr} | ${nameEn}`,
      suggestedUsername: buildSuggestedUsernameFromEnglish(nameEn),
    };
  }

  // English input -> Arabic
  const enWords = trimmed
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => capitalizeWord(w));
  const nameEn = enWords.join(' ');
  const nameAr = enWords.map((w) => transliterateEnglishWordToArabic(w)).join(' ').trim();
  return {
    nameAr,
    nameEn,
    combined: `${nameAr} | ${nameEn}`,
    suggestedUsername: buildSuggestedUsernameFromEnglish(nameEn),
  };
}

/**
 * Strips any AI conversational preambles, multiple options, or markdown stars (***).
 */
export function stripAiNoise(rawText: string): string {
  return String(rawText || '')
    .replace(/\*{2,}/g, '')
    .replace(/^[\s•\-–—]+/gm, '')
    .replace(
      /^(?:بالتأكيد|بالطبع|إليك الصياغة|فيما يلي|النص المقترح|الخيار\s*\d+|Here is|Sure,|Option\s*\d+)[^\n]*[:：]?\s*/gim,
      ''
    )
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const AR_COLLOQUIAL_TO_FORMAL: Array<[RegExp, string]> = [
  [/\bفي\s+مشكلة\b/g, 'تم رصد ملاحظة سلامة'],
  [/\bفيه\s+مشكلة\b/g, 'تم رصد ملاحظة سلامة'],
  [/\bموجود\s+مويه\b|\bمويه\b|\bماء\s+على\s+الارض\b/g, 'تسرب مائي على الأرضية'],
  [/\bطفايه\b/g, 'طفاية حريق'],
  [/\bطفايات\b(?!\s+حريق)/g, 'طفايات الحريق'],
  [/\bمخرج\b(?!\s+طوارئ)/g, 'مخرج الطوارئ'],
  [/\bالباب\s+خربان\b|\bباب\s+خربان\b/g, 'تعطل آلية إغلاق الباب'],
  [/\bالنور\s+طافي\b|\bلمبة\s+طافية\b|\bاللمبة\s+خربانة\b/g, 'تعطل وحدة الإضاءة'],
  [/\bكراتين\b/g, 'صناديق كرتونية قابلة للاشتعال'],
  [/\bشغالة\s+كويس\b|\bشغال\s+تمام\b|\bتمام\b/g, 'تعمل بكفاءة ومطابقة لمعايير السلامة'],
  [/\bسليم\s+ومافيه\s+شي\b|\bمافيه\s+شي\b/g, 'بحالة سليمة ولا توجد ملاحظات'],
  [/\bتم\s+ابلاغ\b/g, 'تم إبلاغ'],
  [/\bتم\s+التشييك\b|\bشيكنا\b|\bتم\s+التشييك\s+على\b/g, 'تم إجراء الفحص الميداني على'],
  [/\bشيك\b/g, 'فحص'],
  [/\bاتصلنا\s+على\b/g, 'تم التنسيق والتواصل مع'],
  [/\bكلمنا\b/g, 'تم إشعار والتنسيق مع'],
  [/\bالهلال\s+الاحمر\b/g, 'هيئة الهلال الأحمر السعودي (997)'],
  [/\bحالة\s+اغماء\b/g, 'حالة إغماء'],
  [/\bتعبان\b|\bدايخ\b/g, 'يعاني من إعياء ودوار'],
  [/\bوديناه\s+المستشفى\b|\bنقلناه\s+المستشفى\b/g, 'تم نقله إسعافياً إلى المستشفى'],
  [/\bالدور\b/g, 'الطابق'],
  [/\bالشنط\b/g, 'الأمتعة'],
  [/\bاسلاك\s+مكشوفة\b/g, 'توصيلات كهربائية مكشوفة'],
];

