// لیست بازی‌ها (فقط داده). این فایل را با صفحه‌ی /admin/ می‌سازی یا دستی ویرایش می‌کنی.
// هر بازی: id, title, shortDesc, longDesc, genre, tags[], players ("single"|"multi"|"both"|"online"),
// platforms[], orientation, cover{colors[3], image, banner}, accent, path, controls[{keys[],label}],
// status ("live"|"soon"), featured, addedAt
const games = [
  {
    "id": "swingverse",
    "title": "سوینگ‌ورس | Swingverse",
    "shortDesc": "در آسمان شهری نقاشی‌شده تاب بخور و با زمان مسابقه بده.",
    "longDesc": "میان برج‌های شهری در غروب تاب بخور، آزادانه شهر را بگرد یا مسیر مسابقه را در کوتاه‌ترین زمان طی کن. بازی اصلی ساختهٔ earthtojake و Thompson Labs LLC است.",
    "genre": "ماجراجویی",
    "tags": ["سه‌بعدی", "جهان‌باز", "تک‌نفره", "مسابقه با زمان"],
    "players": "single",
    "platforms": ["desktop", "mobile"],
    "orientation": "landscape",
    "cover": {"colors": ["#ef835f", "#d5a17a", "#28223f"], "image": "/covers/swingverse.jpg", "banner": "/covers/swingverse.jpg"},
    "accent": "#ef835f",
    "path": "/games/swingverse/index.html",
    "controls": [
      {"keys": ["W", "A", "S", "D"], "label": "حرکت"},
      {"keys": ["E"], "label": "نگه‌داشتن طناب و تاب‌خوردن"},
      {"keys": ["Space"], "label": "پرش"},
      {"keys": ["Q"], "label": "شیرجه"},
      {"keys": ["لمس"], "label": "کنترل‌های لمسی روی موبایل"}
    ],
    "status": "soon",
    "featured": false,
    "addedAt": "2026-12-15"
  },
  {
    "id": "hormuz-sentinel",
    "title": "نگهبان هرمز",
    "shortDesc": "کنترل تنگه هرمز دست توست! میتونی حفظش کنی؟",
    "longDesc": "با قایق تندرو از تنگه هرمز حفاظت کن و جلوی عبور و مرور غیر جاز رو بگیر تا این شاه راه بسته بمونه!",
    "genre": "اکشن",
    "tags": [
      "سه‌بعدی",
      "تنگه هرمز",
      "تک‌نفره",
      "دفاعی"
    ],
    "players": "single",
    "platforms": [
      "desktop",
      "mobile"
    ],
    "orientation": "landscape",
    "cover": {
      "colors": [
        "#ff9500",
        "#2bb69a",
        "#2b2f4a"
      ],
      "image": "/covers/hormuz-sentinel-cover.webp",
      "banner": "/covers/hormuz-sentinel-banner.webp"
    },
    "accent": "#ffdc2e",
    "path": "/games/hormuz-sentinel/index.html",
    "controls": [
      {
        "keys": [
          "W",
          "A",
          "S",
          "D"
        ],
        "label": "حرکت و فرمان ناوچه (فلش‌ها هم کار می‌کنند)"
      },
      {
        "keys": [
          "Shift"
        ],
        "label": "سرعت اضطراری"
      },
      {
        "keys": [
          "کلیک چپ",
          "Space"
        ],
        "label": "توپ ۷۶ میلی‌متری (به سمت نشانگر)"
      },
      {
        "keys": [
          "کلیک راست",
          "E"
        ],
        "label": "موشک ضدکشتی (قفل روی هدف نزدیک نشانگر)"
      },
      {
        "keys": [
          "G"
        ],
        "label": "اژدر زیرسطحی (از موج‌های بعد)"
      },
      {
        "keys": [
          "F"
        ],
        "label": "رها کردن مین دریایی"
      },
      {
        "keys": [
          "R"
        ],
        "label": "ورود به پهپاد و بازگشت به ناوچه"
      },
      {
        "keys": [
          "Q",
          "Z"
        ],
        "label": "ارتفاع پهپاد (چرخ ماوس هم)"
      },
      {
        "keys": [
          "C",
          "Esc",
          "M"
        ],
        "label": "دوربین، مکث، صدا"
      },
      {
        "keys": [
          "لمس"
        ],
        "label": "موبایل: جوی‌استیک و دکمه‌های سمت راست"
      }
    ],
    "status": "live",
    "featured": true,
    "addedAt": "2026-12-02"
  },
  {
    "id": "air-defense",
    "title": "پدافند هوایی",
    "shortDesc": "سپر شهر باش؛ هیچ دشمنی نباید از آسمان رد شود.",
    "longDesc": "از میان موج‌های پیاپی بالگرد و جنگنده، پدافند شهر را فرماندهی کن. نشانه‌گیری دقیق، واکنش سریع و تصمیم‌گیری درست تو تعیین می‌کند که آسمان شهر امن بماند یا نه.",
    "genre": "اکشن",
    "tags": [
      "سه‌بعدی",
      "دفاعی",
      "تک‌نفره",
      "موج‌های حمله"
    ],
    "players": "single",
    "platforms": [
      "desktop"
    ],
    "cover": {
      "colors": [
        "#4C6FFF",
        "#1FA7A0",
        "#2B2F4A"
      ],
      "image": "/covers/air-defense-cover.webp",
      "banner": "/covers/air-defense-banner.webp"
    },
    "accent": "#4C6FFF",
    "path": "/games/air-defense/index.html",
    "controls": [
      {
        "keys": [
          "ماوس"
        ],
        "label": "نشانه‌گیری و شلیک"
      }
    ],
    "status": "live",
    "featured": true,
    "addedAt": "2026-10-18"
  },
  {
    "id": "drone-warfare",
    "title": "نبرد پهپادها",
    "shortDesc": "آسمان میدان نبرد است؛ خلبان برتر کیست؟",
    "longDesc": "پنج عملیات هوایی، چهار نقشه و هشت پهپاد متفاوت: از برتری هوایی و شکار زرهی تا دفاع از تنگه‌ی هرمز. با ربات بجنگ، روی یک دستگاه با دوستت رقابت کن، یا با کد اتاق آنلاین به مصاف حریف برو.",
    "genre": "اکشن",
    "tags": [
      "سه‌بعدی",
      "پهپاد",
      "تک‌نفره",
      "دونفره",
      "آنلاین"
    ],
    "players": "online",
    "platforms": [
      "desktop"
    ],
    "cover": {
      "colors": [
        "#E0A24A",
        "#D9566B",
        "#2B2F4A"
      ],
      "image": "/covers/drone-warfare-cover.webp",
      "banner": "/covers/drone-warfare-banner.webp"
    },
    "accent": "#E0A24A",
    "path": "/games/drone-warfare/index.html",
    "controls": [
      {
        "keys": [
          "ماوس"
        ],
        "label": "هدایت پهپاد"
      },
      {
        "keys": [
          "کلیک چپ"
        ],
        "label": "مسلسل"
      },
      {
        "keys": [
          "کلیک راست"
        ],
        "label": "موشک"
      },
      {
        "keys": [
          "A",
          "D"
        ],
        "label": "گردش چپ و راست"
      },
      {
        "keys": [
          "W",
          "S"
        ],
        "label": "گاز بیشتر / کمتر"
      }
    ],
    "status": "live",
    "featured": true,
    "addedAt": "2026-10-18"
  },
  {
    "id": "tankonline",
    "title": "نبرد تانک‌ها",
    "shortDesc": "تا ۱۰ تانک در یک میدان؛ فقط زره‌ی محکم‌تر می‌ماند.",
    "longDesc": "نبرد سه‌بعدی تانک‌ها روی سه نقشه‌ی متفاوت: دشت باز با مخازن سوخت، کوچه‌های بتنی و رشته‌کوه با گذرگاه‌های تنگ. تک‌نفره با تانک‌های هوش مصنوعی بجنگ، دونفره روی یک دستگاه رقابت کن یا با کد اتاق تا ۱۰ بازیکن را آنلاین دور هم جمع کن؛ همه‌علیه‌همه، تیمی یا همکاری علیه ربات‌ها.",
    "genre": "اکشن",
    "tags": [
      "سه‌بعدی",
      "تانک",
      "تا ۱۰ بازیکن",
      "آنلاین"
    ],
    "players": "online",
    "platforms": [
      "desktop"
    ],
    "cover": {
      "colors": [
        "#D9A441",
        "#8C5E2A",
        "#3B3A2E"
      ],
      "image": "/covers/tankonline-cover.webp",
      "banner": "/covers/tankonline-banner.webp"
    },
    "accent": "#D9A441",
    "path": "/games/tankonline/index.html",
    "controls": [
      {
        "keys": [
          "W",
          "A",
          "S",
          "D"
        ],
        "label": "حرکت"
      },
      {
        "keys": [
          "ماوس"
        ],
        "label": "هدف‌گیری برجک"
      },
      {
        "keys": [
          "کلیک چپ"
        ],
        "label": "شلیک"
      },
      {
        "keys": [
          "کلیک راست"
        ],
        "label": "نیترو (نگه دارید)"
      }
    ],
    "status": "live",
    "featured": true,
    "addedAt": "2026-10-19"
  },
  {
    "id": "uno-game",
    "title": "اونو سه‌بعدی",
    "shortDesc": "کارت‌ها روی میز می‌چرخند؛ «اونو» را یادت نرود!",
    "longDesc": "اونوی محبوب با میز سه‌بعدی، ۱۰۸ کارت و قوانین رسمی، از جمله پیل‌کردن ۲+ و ۴+ و چالش کارت وحشی. با بات‌ها تمرین کن، روی یک دستگاه دور یک میز بنشین، یا با کد اتاق از هر شهری آنلاین به دوستانت وصل شو و امتیاز تجمعی را ببر تا قهرمان میز شوی.",
    "genre": "کارتی",
    "tags": [
      "سه‌بعدی",
      "کارتی",
      "آنلاین",
      "خانوادگی"
    ],
    "players": "online",
    "platforms": [
      "desktop",
      "mobile"
    ],
    "cover": {
      "colors": [
        "#E53935",
        "#FDD835",
        "#1E88E5"
      ],
      "image": "/covers/uno-game-cover.webp",
      "banner": "/covers/uno-game-banner.webp"
    },
    "accent": "#E53935",
    "path": "/games/uno-game/index.html",
    "controls": [
      {
        "keys": [
          "ماوس / لمس"
        ],
        "label": "انتخاب و انداختن کارت"
      },
      {
        "keys": [
          "کیبورد"
        ],
        "label": "میانبرهای بازی"
      }
    ],
    "status": "live",
    "featured": true,
    "addedAt": "2026-10-19"
  },
  {
    "id": "russian-roulette",
    "title": "رولت روسی",
    "shortDesc": "ماشه با شانس است؛ فقط یک نفر از میز بلند می‌شود.",
    "longDesc": "شش خانه، چند گلوله و یک میز. نوبتی ماشه را بکشید و بخت‌تان را امتحان کنید. سه حالت کلاسیک، شانس محض و تاکتیکی و دو سلاح رولور و شات‌گان، هر دور را متفاوت می‌کنند. بازی برای ۲ تا ۶ نفر روی یک دستگاه.",
    "genre": "شانسی",
    "tags": [
      "سه‌بعدی",
      "شانس",
      "نوبتی",
      "دور هم"
    ],
    "players": "multi",
    "platforms": [
      "desktop",
      "mobile"
    ],
    "cover": {
      "colors": [
        "#B3202A",
        "#3A0F14",
        "#C9A227"
      ],
      "image": "/covers/russian-roulette-cover.webp",
      "banner": "/covers/russian-roulette-banner.webp"
    },
    "accent": "#C9A227",
    "path": "/games/russian-roulette/index.html",
    "controls": [
      {
        "keys": [
          "ماوس / لمس"
        ],
        "label": "کشیدن ماشه و انتخاب"
      }
    ],
    "status": "live",
    "featured": true,
    "addedAt": "2026-10-19"
  },
  {
    "id": "stickman-party",
    "title": "استیک پارتی",
    "shortDesc": "۱۶ مینی‌گیم، دو دکمه، یک قهرمان؛ مهمانی شروع شد!",
    "longDesc": "شانس تعیین می‌کند کدام مینی‌گیم بعدی است: نبرد تانک، مسابقه ماشین، مارهای نئونی، گلوله‌برفی، سیب‌زمینی داغ، سکوهای فرو‌ریز و ده‌ها بازی دیگر. هر بازیکن فقط دو دکمه دارد، پس یادگیری ساده و رقابت دیوانه‌وار است. ۲ تا ۴ نفر روی یک دستگاه یا هر کس از دستگاه خودش با کد اتاق آنلاین.",
    "genre": "آرکید",
    "tags": [
      "۱۶ مینی‌گیم",
      "تا ۴ نفر",
      "دو دکمه",
      "مهمانی"
    ],
    "players": "online",
    "platforms": [
      "desktop",
      "mobile"
    ],
    "cover": {
      "colors": [
        "#FF3D7F",
        "#FFC21A",
        "#2F8BFF"
      ],
      "image": "",
      "banner": ""
    },
    "accent": "#FF3D7F",
    "path": "/games/stickman-party/index.html",
    "controls": [
      {
        "keys": [
          "Space",
          "نیمه چپ"
        ],
        "label": "دکمه ۱"
      },
      {
        "keys": [
          "Enter",
          "نیمه راست"
        ],
        "label": "دکمه ۲"
      }
    ],
    "status": "soon",
    "featured": true,
    "addedAt": "2026-10-23"
  },
  {
    "id": "origami-ops",
    "title": "نبرد کاغذی",
    "shortDesc": "جنگ در دنیای اوریگامی؛ تفنگ، پهپاد و موشک همه از کاغذ!",
    "longDesc": "شوتر اول‌شخص سه‌بعدی با جنگ‌افزارهای تاشو: تفنگ هجومی، اسنایپر، شاتگان و چاقو، پهپاد انتحاری FPV و موشک هدایت‌شونده. با حذف‌های پی‌درپی جایزه‌های بزرگ‌تر باز می‌شود، نقشه‌ها تأسیسات قابل‌تخریب دارند و می‌توانی با بات‌ها بجنگی یا با کد اتاق آنلاین به مصاف دوستانت بروی. روی موبایل هم با دکمه‌های قابل‌جابه‌جایی بازی می‌شود.",
    "genre": "اکشن",
    "tags": [
      "سه‌بعدی",
      "شوتر اول‌شخص",
      "آنلاین",
      "بات"
    ],
    "players": "online",
    "platforms": [
      "desktop",
      "mobile"
    ],
    "orientation": "landscape",
    "cover": {
      "colors": [
        "#ff8a3d",
        "#2bb6a3",
        "#2b2f4a"
      ],
      "image": "/covers/origami-ops-cover.webp",
      "banner": "/covers/origami-ops-banner.webp"
    },
    "accent": "#ff8a3d",
    "path": "/games/origami-ops/index.html",
    "controls": [
      {
        "keys": [
          "W",
          "A",
          "S",
          "D"
        ],
        "label": "حرکت"
      },
      {
        "keys": [
          "ماوس"
        ],
        "label": "نگاه و هدف‌گیری"
      },
      {
        "keys": [
          "کلیک",
          "چپ"
        ],
        "label": "شلیک"
      },
      {
        "keys": [
          "کلیک",
          "راست"
        ],
        "label": "دوربین دقیق"
      },
      {
        "keys": [
          "Shift"
        ],
        "label": "دویدن"
      },
      {
        "keys": [
          "Space"
        ],
        "label": "پرش"
      },
      {
        "keys": [
          "R"
        ],
        "label": "خشاب"
      },
      {
        "keys": [
          "E"
        ],
        "label": "پهپاد FPV"
      },
      {
        "keys": [
          "T"
        ],
        "label": "دید حرارتی"
      },
      {
        "keys": [
          "H"
        ],
        "label": "راهنما"
      }
    ],
    "status": "live",
    "featured": true,
    "addedAt": "2026-11-25"
  },
  {
    "id": "demo-puzzle",
    "title": "پازل ابری",
    "shortDesc": "قطعه‌ها را جابه‌جا کن و تصویر را کامل کن.",
    "longDesc": "یک بازی پازل آرام برای همه‌ی سنین. اینجا نمونه‌ی نمایشی است.",
    "genre": "پازل",
    "tags": [
      "آرام",
      "فکری"
    ],
    "players": "single",
    "platforms": [
      "desktop",
      "mobile"
    ],
    "cover": {
      "colors": [
        "#6D7CFF",
        "#7ED6C4",
        "#F4B6C2"
      ],
      "image": ""
    },
    "accent": "#6D7CFF",
    "path": "/games/_template/index.html",
    "controls": [
      {
        "keys": [
          "لمس"
        ],
        "label": "کشیدن قطعه‌ها"
      }
    ],
    "status": "live",
    "featured": false,
    "addedAt": "2026-10-15"
  },
  {
    "id": "demo-race",
    "title": "مسابقه‌ی جاده",
    "shortDesc": "سریع‌تر از همه به خط پایان برس.",
    "longDesc": "مسابقه‌ی ماشین با پیست‌های متنوع. اینجا نمونه‌ی نمایشی است.",
    "genre": "مسابقه",
    "tags": [
      "سرعت",
      "دونفره"
    ],
    "players": "both",
    "platforms": [
      "desktop"
    ],
    "cover": {
      "colors": [
        "#FF8A5B",
        "#F5C451",
        "#3A2E6B"
      ],
      "image": ""
    },
    "accent": "#FF8A5B",
    "path": "/games/_template/index.html",
    "controls": [
      {
        "keys": [
          "←",
          "→"
        ],
        "label": "فرمان"
      },
      {
        "keys": [
          "Space"
        ],
        "label": "نیتر"
      }
    ],
    "status": "live",
    "featured": false,
    "addedAt": "2026-10-12"
  },
  {
    "id": "demo-kids",
    "title": "جنگل بازی",
    "shortDesc": "حیوان‌ها را پیدا کن و جمع کن.",
    "longDesc": "بازی کودکانه با رنگ‌های شاد. اینجا نمونه‌ی نمایشی است.",
    "genre": "کودک",
    "tags": [
      "شاد",
      "خانوادگی"
    ],
    "players": "single",
    "platforms": [
      "desktop",
      "mobile"
    ],
    "cover": {
      "colors": [
        "#58C98B",
        "#F4D35E",
        "#4D9DE0"
      ],
      "image": ""
    },
    "accent": "#58C98B",
    "path": "/games/_template/index.html",
    "controls": [
      {
        "keys": [
          "لمس"
        ],
        "label": "انتخاب"
      }
    ],
    "status": "live",
    "featured": false,
    "addedAt": "2026-10-08"
  },
  {
    "id": "demo-arcade",
    "title": "توپ و تیله",
    "shortDesc": "بازی کلاسیک آرکید با رکورد.",
    "longDesc": "آرکید ساده و اعتیادآور. اینجا نمونه‌ی نمایشی است.",
    "genre": "آرکید",
    "tags": [
      "کلاسیک",
      "رکورد"
    ],
    "players": "multi",
    "platforms": [
      "desktop"
    ],
    "cover": {
      "colors": [
        "#B07CFF",
        "#5CC8FF",
        "#FF7DB1"
      ],
      "image": ""
    },
    "accent": "#B07CFF",
    "path": "/games/_template/index.html",
    "controls": [
      {
        "keys": [
          "W",
          "S"
        ],
        "label": "بازیکن اول"
      },
      {
        "keys": [
          "↑",
          "↓"
        ],
        "label": "بازیکن دوم"
      }
    ],
    "status": "live",
    "featured": false,
    "addedAt": "2026-10-05"
  },
  {
    "id": "demo-soon",
    "title": "بازی جدید",
    "shortDesc": "به‌زودی اینجاست.",
    "longDesc": "",
    "genre": "استراتژی",
    "tags": [
      "به‌زودی"
    ],
    "players": "single",
    "platforms": [
      "desktop"
    ],
    "cover": {
      "colors": [
        "#5B6B8C",
        "#8895B3",
        "#2B2F4A"
      ],
      "image": ""
    },
    "accent": "#8895B3",
    "path": "/games/_template/index.html",
    "controls": [],
    "status": "soon",
    "featured": false,
    "addedAt": "2026-10-01"
  }
];
