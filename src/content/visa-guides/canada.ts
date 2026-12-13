import type { VisaGuide } from "@/lib/schemas/visa-guide";

/**
 * Canada — study permit, for applicants living in Iran.
 *
 * Every sentence was read from the official page its `sources` names, on the date in `lastReviewed`.
 * The Persian is our translation of that English text. Amounts are copied as the pages print them
 * (CAD, Latin digits) and never converted. When a page changes, update the sentence, its source's
 * `lastModified` and the guide's `lastReviewed` together.
 */
export const canadaGuide: VisaGuide = {
  countryCode: "CA",
  slug: "canada",
  countryName: { en: "Canada", fa: "کانادا" },
  permitName: { en: "Study permit", fa: "مجوز تحصیل (Study permit)" },
  title: {
    en: "Studying in Canada: the study permit, step by step",
    fa: "تحصیل در کانادا: مجوز تحصیل، قدم به قدم",
  },
  summary: {
    en: "To study at a Canadian university for more than six months you need a study permit. Canada has no embassy or visa office in Iran, so applicants in Iran apply online and give their fingerprints and photo at a visa application centre in another country.",
    fa: "برای تحصیل در دانشگاه‌های کانادا (برای دوره‌های بیش از شش ماه) به مجوز تحصیل نیاز دارید. کانادا در ایران سفارت یا دفتر ویزا ندارد؛ بنابراین متقاضیان ساکن ایران درخواست را آنلاین ثبت می‌کنند و برای انگشت‌نگاری و عکس (بیومتریک) به مرکز ویزای کانادا در کشور دیگری می‌روند.",
  },
  lastReviewed: "2026-12-13",
  officialDomains: ["canada.ca", "gc.ca"],
  officialStartUrl:
    "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit/apply.html",

  keyFacts: [
    {
      label: { en: "Money to show (1 person, outside Quebec)", fa: "تمکن مالی لازم (یک نفر، خارج از کبک)" },
      value: {
        en: "CAD 23,448 for living costs, plus tuition and travel",
        fa: "CAD 23,448 برای هزینه‌ی زندگی، به‌علاوه‌ی شهریه و هزینه‌ی سفر",
      },
      sources: ["funds"],
    },
    {
      label: { en: "Government fees", fa: "هزینه‌های دولتی" },
      value: {
        en: "CAD 150 study permit + CAD 85 biometrics",
        fa: "CAD 150 مجوز تحصیل + CAD 85 بیومتریک",
      },
      sources: ["guide-5269", "apply"],
    },
    {
      label: { en: "Where to apply", fa: "محل ثبت درخواست" },
      value: {
        en: "Online, in an IRCC secure account",
        fa: "آنلاین، در حساب کاربری IRCC",
      },
      sources: ["apply"],
    },
    {
      label: { en: "Biometrics", fa: "بیومتریک (انگشت‌نگاری و عکس)" },
      value: {
        en: "At a visa application centre outside Iran, within 30 days of the letter",
        fa: "در مرکز ویزای کانادا خارج از ایران، حداکثر ۳۰ روز پس از دریافت نامه",
      },
      sources: ["apply", "vac"],
    },
  ],

  sections: [
    {
      id: "fromIran",
      items: [
        {
          text: {
            en: "Canada has no embassy, consulate or other government office in Iran.",
            fa: "کانادا در ایران هیچ سفارت، کنسولگری یا دفتر دولتی دیگری ندارد.",
          },
          sources: ["travel-iran"],
        },
        {
          text: {
            en: "You apply online through an IRCC secure account. Paper applications are only for people with a disability that prevents applying online, or who hold certain refugee or stateless travel documents.",
            fa: "درخواست به‌صورت آنلاین و از طریق حساب کاربری IRCC ثبت می‌شود. درخواست کاغذی فقط برای کسانی است که به دلیل معلولیت نمی‌توانند آنلاین اقدام کنند یا مدرک سفر پناهندگی یا بی‌تابعیتی دارند.",
          },
          sources: ["apply"],
        },
        {
          text: {
            en: "IRCC's application package for applicants in Iran adds the Ankara visa office's checklist (IMM 5816) to the general study permit checklist (IMM 5483).",
            fa: "بسته‌ی درخواست IRCC برای متقاضیان ساکن ایران، علاوه بر چک‌لیست عمومی مجوز تحصیل (IMM 5483)، چک‌لیست تکمیلی دفتر ویزای آنکارا (IMM 5816) را هم شامل می‌شود.",
          },
          sources: ["iran-package", "ankara-checklist"],
        },
        {
          text: {
            en: "There is no visa application centre in Iran. Nearby centres on IRCC's list: Ankara and Istanbul (Türkiye), Yerevan (Armenia), Abu Dhabi and Dubai (UAE), Baku (Azerbaijan) and Erbil (Iraq). IRCC notes that services in the UAE and Erbil may change at short notice.",
            fa: "در ایران مرکز ویزای کانادا وجود ندارد. نزدیک‌ترین مراکز در فهرست IRCC: آنکارا و استانبول (ترکیه)، ایروان (ارمنستان)، ابوظبی و دبی (امارات)، باکو (آذربایجان) و اربیل (عراق). به گفته‌ی IRCC خدمات مراکز امارات و اربیل ممکن است بدون اطلاع قبلی تغییر کند.",
          },
          sources: ["vac"],
        },
        {
          text: {
            en: "Biometrics must be given within 30 days of the date on IRCC's letter asking for them, so plan the trip (and any visa you need for that country) before you apply.",
            fa: "بیومتریک باید حداکثر ظرف ۳۰ روز از تاریخ نامه‌ی IRCC انجام شود؛ پس سفر به آن کشور (و ویزای آن، اگر لازم است) را پیش از ثبت درخواست برنامه‌ریزی کنید.",
          },
          sources: ["apply"],
        },
      ],
    },
    {
      id: "eligibility",
      items: [
        {
          text: {
            en: "You need a letter of acceptance from a designated learning institution (DLI). The school must validate the letter, or the application is returned.",
            fa: "باید پذیرش (Letter of Acceptance) از یک مؤسسه‌ی آموزشی مجاز (DLI) داشته باشید. دانشگاه باید این نامه را در سامانه تأیید کند؛ در غیر این صورت درخواست برگشت داده می‌شود.",
          },
          sources: ["documents"],
        },
        {
          text: {
            en: "Most applicants also need a provincial or territorial attestation letter (PAL/TAL), which you get through your school, usually after accepting the offer and paying some or all of the tuition.",
            fa: "بیشتر متقاضیان به «نامه‌ی تأیید استانی» (PAL/TAL) هم نیاز دارند که از طریق دانشگاه گرفته می‌شود، معمولاً پس از قبول پذیرش و پرداخت بخشی یا تمام شهریه.",
          },
          sources: ["documents", "pal"],
        },
        {
          text: {
            en: "From January 1, 2026, master's and doctoral degree programs at a public DLI are exempt from the PAL/TAL, but you must include proof of the exemption.",
            fa: "از ۱ ژانویه‌ی ۲۰۲۶، دوره‌های کارشناسی ارشد و دکتری در مؤسسه‌های دولتی (public DLI) از PAL/TAL معاف‌اند، ولی باید مدرک این معافیت را همراه درخواست بفرستید.",
          },
          sources: ["pal"],
        },
        {
          text: {
            en: "For studies in Quebec you almost always also need a Quebec Acceptance Certificate (CAQ) from the Government of Quebec.",
            fa: "برای تحصیل در استان کبک تقریباً همیشه «گواهی پذیرش کبک» (CAQ) از دولت کبک هم لازم است.",
          },
          sources: ["pal"],
        },
        {
          text: {
            en: "You must show enough money for tuition and living costs for you and any family members who come with you.",
            fa: "باید نشان دهید پول کافی برای شهریه و هزینه‌ی زندگی خود و اعضای خانواده‌ی همراه دارید.",
          },
          sources: ["documents", "funds"],
        },
        {
          text: {
            en: "A medical exam is needed for stays over six months only if, in the past year, you lived six months or more in a country on IRCC's list. Iran is not on that list (page updated 2026-11-16), though some jobs, such as health care, still need one.",
            fa: "معاینه‌ی پزشکی برای اقامت بیش از شش ماه فقط وقتی لازم است که در یک سال گذشته شش ماه یا بیشتر در یکی از کشورهای فهرست IRCC زندگی کرده باشید. ایران در این فهرست نیست (به‌روزرسانی صفحه: ۱۶ نوامبر ۲۰۲۶)، هرچند برای برخی مشاغل مثل کار در حوزه‌ی سلامت همچنان لازم است.",
          },
          sources: ["medical"],
        },
      ],
    },
    {
      id: "documents",
      items: [
        {
          text: { en: "Letter of acceptance from your DLI.", fa: "نامه‌ی پذیرش از دانشگاه (DLI)." },
          sources: ["documents"],
        },
        {
          text: {
            en: "PAL/TAL, or proof that you are exempt (CAQ for Quebec).",
            fa: "نامه‌ی PAL/TAL یا مدرک معافیت از آن (برای کبک: CAQ).",
          },
          sources: ["pal"],
        },
        {
          text: {
            en: "A valid passport and two recent passport-size photos with your name and date of birth on the back.",
            fa: "گذرنامه‌ی معتبر و دو قطعه عکس جدید پاسپورتی که نام و تاریخ تولد پشت آن نوشته شده باشد.",
          },
          sources: ["documents"],
        },
        {
          text: { en: "Proof of funds (see “Money”).", fa: "مدارک تمکن مالی (بخش «پول و هزینه‌ها» را ببینید)." },
          sources: ["documents", "funds"],
        },
        {
          text: {
            en: "A letter of explanation saying why you want to study in Canada (recommended).",
            fa: "نامه‌ی توضیحی درباره‌ی اینکه چرا می‌خواهید در کانادا درس بخوانید (توصیه‌شده).",
          },
          sources: ["documents"],
        },
        {
          text: {
            en: "Transcripts and graduation certificates from every post-secondary school you attended.",
            fa: "ریزنمرات و مدارک فارغ‌التحصیلی همه‌ی مقاطع دانشگاهی که گذرانده‌اید.",
          },
          sources: ["ankara-checklist"],
        },
        {
          text: {
            en: "Language test results (IELTS, TOEFL, DELF or TEF) from the last 2 years.",
            fa: "نتیجه‌ی آزمون زبان (IELTS، TOEFL، DELF یا TEF) مربوط به دو سال اخیر.",
          },
          sources: ["ankara-checklist"],
        },
        {
          text: {
            en: "A one-page personal statement on your study goals and plans.",
            fa: "یک صفحه بیانیه‌ی شخصی درباره‌ی اهداف و برنامه‌ی تحصیلی.",
          },
          sources: ["ankara-checklist"],
        },
        {
          text: {
            en: "If you worked in the last 3 years: an employment letter with period, position, salary and duties. If self-employed: income statements, proof of business, trade licence and contracts.",
            fa: "اگر در سه سال گذشته کار کرده‌اید: گواهی اشتغال با مدت، سمت، حقوق و شرح وظایف. برای مشاغل آزاد: اظهارنامه‌ی درآمد، مدرک کسب‌وکار، جواز کسب و قراردادها.",
          },
          sources: ["ankara-checklist"],
        },
        {
          text: { en: "A police clearance certificate.", fa: "گواهی عدم سوءپیشینه." },
          sources: ["ankara-checklist"],
        },
        {
          text: {
            en: "A certified translation of every document that is not in English or French.",
            fa: "ترجمه‌ی رسمی (certified) هر مدرکی که به انگلیسی یا فرانسوی نیست.",
          },
          sources: ["ankara-checklist"],
        },
      ],
    },
    {
      id: "iranDocuments",
      items: [
        {
          text: {
            en: "A copy of your shenasnameh with an official translation.",
            fa: "کپی شناسنامه همراه با ترجمه‌ی رسمی.",
          },
          sources: ["ankara-checklist"],
        },
        {
          text: {
            en: "Men over 18: the military service completion card plus form IMM 5546 (naming IRGC or Artesh in the Organization column), or proof of exemption with its grounds and a copy of the legal reference or decree.",
            fa: "آقایان بالای ۱۸ سال: کارت پایان خدمت به‌همراه فرم IMM 5546 (با ذکر «سپاه» یا «ارتش» در ستون Organization)، یا مدرک معافیت به‌همراه دلیل معافیت و کپی مستند قانونی آن.",
          },
          sources: ["ankara-checklist"],
        },
        {
          text: {
            en: "Master's or PhD applicants: a detailed CV, your intended field, thesis title and description, contact details of your Canadian supervisor and of your previous supervisor in Iran, a list of publications, and details of who is paying for your studies.",
            fa: "متقاضیان ارشد یا دکتری: رزومه‌ی کامل، رشته‌ی مورد نظر، عنوان و شرح پایان‌نامه، اطلاعات تماس استاد راهنمای کانادایی و استاد راهنمای قبلی در ایران، فهرست مقالات و انتشارات، و توضیح دقیق درباره‌ی اینکه هزینه‌ی تحصیل را چه کسی می‌پردازد.",
          },
          sources: ["ankara-checklist"],
        },
      ],
    },
    {
      id: "money",
      items: [
        {
          text: {
            en: "Applications from September 1, 2026: CAD 23,448 for one person outside Quebec, not counting tuition and travel. Each family member who comes with you adds to the amount; see IRCC's table.",
            fa: "برای درخواست‌های از ۱ سپتامبر ۲۰۲۶ به بعد: CAD 23,448 برای یک نفر (خارج از کبک)، بدون احتساب شهریه و هزینه‌ی سفر. هر عضو خانواده‌ی همراه این مبلغ را بیشتر می‌کند؛ جدول IRCC را ببینید.",
          },
          sources: ["funds"],
        },
        {
          text: {
            en: "Applications from January 1, 2025 to August 31, 2026 needed CAD 22,895, so older articles may show that figure.",
            fa: "برای درخواست‌های ۱ ژانویه‌ی ۲۰۲۵ تا ۳۱ اوت ۲۰۲۶ مبلغ CAD 22,895 لازم بود؛ برای همین ممکن است در مطالب قدیمی‌تر این عدد را ببینید.",
          },
          sources: ["funds"],
        },
        {
          text: {
            en: "Quebec sets its own amount, which you show when applying for the CAQ.",
            fa: "کبک مبلغ جداگانه‌ی خودش را دارد که هنگام درخواست CAQ باید نشان دهید.",
          },
          sources: ["funds"],
        },
        {
          text: {
            en: "Accepted proof includes: receipts for first-year tuition and housing, a student loan, a scholarship, six months of bank statements showing where the money comes from, a Canadian bank account or GIC in your name, pay stubs or a letter from your sponsor, and pension or rental income documents.",
            fa: "مدارک قابل قبول از جمله: رسید شهریه و خوابگاه سال اول، وام تحصیلی بانکی، بورسیه، گردش حساب شش ماه اخیر که منبع پول را نشان دهد، حساب بانکی یا GIC کانادایی به نام خودتان، فیش حقوقی یا نامه‌ی حامی مالی، و مدارک درآمد بازنشستگی یا اجاره.",
          },
          sources: ["funds"],
        },
        {
          text: {
            en: "Fees: CAD 150 for the study permit and CAD 85 for biometrics (CAD 170 at most for a family applying together). Medical exams, police certificates, language tests and visa application centre services are paid separately to those providers.",
            fa: "هزینه‌ها: CAD 150 برای مجوز تحصیل و CAD 85 برای بیومتریک (برای خانواده‌ای که با هم اقدام می‌کنند حداکثر CAD 170). هزینه‌ی معاینه‌ی پزشکی، گواهی عدم سوءپیشینه، آزمون زبان و خدمات مرکز ویزا جداگانه به همان مراکز پرداخت می‌شود.",
          },
          sources: ["guide-5269", "apply"],
        },
      ],
    },
    {
      id: "timeline",
      items: [
        {
          text: {
            en: "IRCC's pages set no fixed “apply X months before” rule. Processing times change, so check the current time on IRCC's tool, add time for the biometrics trip, and apply as soon as you have your acceptance letter and PAL.",
            fa: "صفحات IRCC قانون ثابتی مثل «X ماه قبل اقدام کنید» ندارند. زمان رسیدگی دائماً تغییر می‌کند؛ زمان فعلی را در ابزار رسمی IRCC ببینید، زمان سفر برای بیومتریک را هم اضافه کنید و به‌محض گرفتن پذیرش و PAL اقدام کنید.",
          },
          sources: ["processing-times", "guide-5269"],
        },
        {
          text: {
            en: "Send everything at once: IRCC won't finalize an incomplete application, and documents sent later cause delays.",
            fa: "همه‌ی مدارک را یک‌جا بفرستید: IRCC درخواست ناقص را نهایی نمی‌کند و ارسال مدارک در مراحل بعد باعث تأخیر می‌شود.",
          },
          sources: ["apply"],
        },
        {
          text: {
            en: "A PAL/TAL must be valid on the day you apply (not when classes start) and expires on December 31 of its year.",
            fa: "PAL/TAL باید در روز ثبت درخواست معتبر باشد (نه روز شروع کلاس‌ها) و در ۳۱ دسامبر همان سال منقضی می‌شود.",
          },
          sources: ["pal"],
        },
        {
          text: {
            en: "PhD applicants applying online from outside Canada can get faster processing: IRCC aims for 2 weeks after the school verifies the acceptance letter (which can take up to 10 days), if biometrics are given within 2 weeks of the letter. Master's programs are not included.",
            fa: "متقاضیان دکتری که آنلاین و از خارج کانادا اقدام می‌کنند از رسیدگی سریع بهره‌مندند: هدف IRCC دو هفته پس از تأیید نامه‌ی پذیرش توسط دانشگاه است (که تا ۱۰ روز طول می‌کشد)، به شرط انجام بیومتریک ظرف دو هفته از دریافت نامه. دوره‌های ارشد شامل این طرح نیستند.",
          },
          sources: ["phd-fast"],
        },
      ],
    },
    {
      id: "steps",
      items: [
        {
          text: {
            en: "Get admitted by a DLI and receive your letter of acceptance.",
            fa: "از یک دانشگاه مجاز (DLI) پذیرش و نامه‌ی پذیرش بگیرید.",
          },
          sources: ["documents"],
        },
        {
          text: {
            en: "Get your PAL/TAL through your school (or proof of exemption; a CAQ for Quebec).",
            fa: "از طریق دانشگاه PAL/TAL (یا مدرک معافیت؛ برای کبک CAQ) بگیرید.",
          },
          sources: ["pal"],
        },
        {
          text: {
            en: "Gather the documents on both checklists (IMM 5483 and Ankara's IMM 5816), with certified translations.",
            fa: "مدارک هر دو چک‌لیست (IMM 5483 و IMM 5816 آنکارا) را همراه ترجمه‌ی رسمی آماده کنید.",
          },
          sources: ["iran-package", "ankara-checklist"],
        },
        {
          text: {
            en: "Create an IRCC secure account, answer the questions, upload the documents and pay the fees.",
            fa: "در IRCC حساب کاربری بسازید، به سؤالات پاسخ دهید، مدارک را بارگذاری کنید و هزینه‌ها را بپردازید.",
          },
          sources: ["apply"],
        },
        {
          text: {
            en: "Give your biometrics at a visa application centre within 30 days of IRCC's letter.",
            fa: "ظرف ۳۰ روز از دریافت نامه‌ی IRCC، در یکی از مراکز ویزا بیومتریک بدهید.",
          },
          sources: ["apply", "vac"],
        },
        {
          text: {
            en: "If approved, you get a letter of introduction (it is not the permit) and, if needed, a visitor visa at the same time. The officer at the Canadian border issues the study permit.",
            fa: "در صورت تأیید، «نامه‌ی معرفی» (Letter of Introduction) می‌گیرید که خودِ مجوز نیست و در صورت نیاز ویزای ورود هم هم‌زمان صادر می‌شود. مجوز تحصیل را افسر مرزی هنگام ورود به کانادا صادر می‌کند.",
          },
          sources: ["guide-5269"],
        },
      ],
    },
    {
      id: "afterArrival",
      items: [
        {
          text: {
            en: "Full-time students in a program of at least six months can work off campus up to 24 hours a week during terms and without a limit during scheduled breaks, if the permit allows it and they have a social insurance number.",
            fa: "دانشجوی تمام‌وقت در دوره‌ای با حداقل شش ماه طول، در طول ترم تا ۲۴ ساعت در هفته و در تعطیلات رسمی بدون محدودیت می‌تواند بیرون از دانشگاه کار کند؛ به شرط اینکه مجوزش اجازه‌ی کار داشته باشد و شماره‌ی بیمه‌ی اجتماعی (SIN) بگیرد.",
          },
          sources: ["work"],
        },
        {
          text: {
            en: "Since January 21, 2025, a student's spouse can get an open work permit only if the student is in a master's program of 16 months or longer, a doctoral program, or certain professional programs.",
            fa: "از ۲۱ ژانویه‌ی ۲۰۲۵، همسر دانشجو فقط وقتی مجوز کار باز (Open Work Permit) می‌گیرد که دانشجو در دوره‌ی ارشد ۱۶ ماهه یا طولانی‌تر، دکتری یا برخی رشته‌های حرفه‌ای مشخص تحصیل کند.",
          },
          sources: ["spouse"],
        },
      ],
    },
  ],

  funds: {
    currency: "CAD",
    // "Amount required per year (excluding tuition and transportation)", applications from 2026-09-01.
    livingCostByFamilySize: [23448, 29192, 35888, 43572, 49419, 55736, 62054],
    extraPerAdditionalMember: 6318,
    effectiveFrom: "2026-09-01",
    exception: {
      en: "Not for Quebec: Quebec sets its own amount through the CAQ.",
      fa: "برای کبک صدق نمی‌کند: کبک مبلغ خودش را از طریق CAQ تعیین می‌کند.",
    },
    sources: ["funds"],
  },

  sources: [
    {
      id: "apply",
      publisher: "IRCC (Government of Canada)",
      title: "Study permit: How to apply",
      url: "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit/apply.html",
      lastModified: "2026-09-02",
    },
    {
      id: "documents",
      publisher: "IRCC (Government of Canada)",
      title: "Study permit: Get the right documents",
      url: "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit/get-documents.html",
      lastModified: "2026-10-06",
    },
    {
      id: "pal",
      publisher: "IRCC (Government of Canada)",
      title: "Provincial attestation letter (PAL) and Quebec CAQ",
      url: "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit/get-documents/provincial-attestation-letter.html",
      lastModified: "2026-09-02",
    },
    {
      id: "funds",
      publisher: "IRCC (Government of Canada)",
      title: "Study permit: Proof of financial support",
      url: "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit/get-documents/financial-support.html",
      lastModified: "2026-08-28",
    },
    {
      id: "guide-5269",
      publisher: "IRCC (Government of Canada)",
      title: "Guide 5269: Applying for a study permit outside Canada",
      url: "https://www.canada.ca/en/immigration-refugees-citizenship/services/application/application-forms-guides/guide-5269-applying-study-permit-outside-canada.html",
      lastModified: "2026-10-06",
    },
    {
      id: "iran-package",
      publisher: "IRCC (Government of Canada)",
      title: "Application to study in Canada: package for applicants in Iran",
      url: "https://ircc.canada.ca/english/information/applications/student.asp?countrySelect=IR",
      lastModified: null,
    },
    {
      id: "ankara-checklist",
      publisher: "IRCC, Ankara visa office",
      title: "IMM 5816 (08-2026): Additional document checklist, study permit",
      url: "https://ircc.canada.ca/english/pdf/kits/forms/imm5816e.pdf",
      lastModified: null,
    },
    {
      id: "vac",
      publisher: "IRCC (Government of Canada)",
      title: "Find a visa application centre",
      url: "https://www.canada.ca/en/immigration-refugees-citizenship/corporate/contact-ircc/offices/find-visa-application-centre.html",
      lastModified: null,
    },
    {
      id: "medical",
      publisher: "IRCC (Government of Canada)",
      title: "Find out if you need a medical exam (country list)",
      url: "https://www.canada.ca/en/immigration-refugees-citizenship/services/application/medical-police/medical-exams/requirements-temporary-residents/country-requirements.html",
      lastModified: "2026-11-16",
    },
    {
      id: "phd-fast",
      publisher: "IRCC (Government of Canada)",
      title: "Faster processing for doctoral students",
      url: "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/graduate-student/faster-processing.html",
      lastModified: "2026-08-28",
    },
    {
      id: "processing-times",
      publisher: "IRCC (Government of Canada)",
      title: "Check processing times",
      url: "https://www.canada.ca/en/immigration-refugees-citizenship/services/application/check-processing-times.html",
      lastModified: null,
    },
    {
      id: "work",
      publisher: "IRCC (Government of Canada)",
      title: "Work off campus as an international student",
      url: "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/work/work-off-campus.html",
      lastModified: "2026-04-15",
    },
    {
      id: "spouse",
      publisher: "IRCC (Government of Canada)",
      title: "Changes to open work permits for family members of temporary residents",
      url: "https://www.canada.ca/en/immigration-refugees-citizenship/news/notices/changes-open-work-permits-family-members-temporary-residents.html",
      lastModified: "2025-01-14",
    },
    {
      id: "travel-iran",
      publisher: "Government of Canada (travel.gc.ca)",
      title: "Iran travel advice",
      url: "https://travel.gc.ca/destinations/iran",
      lastModified: "2026-10-13",
    },
  ],
};
