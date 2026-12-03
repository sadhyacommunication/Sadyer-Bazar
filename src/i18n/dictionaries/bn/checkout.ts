import type { DeepStringRecord } from "../types";
import type { checkoutEn } from "../en/checkout";

export const checkoutBn: DeepStringRecord<typeof checkoutEn> = {
  empty: {
    title: "আপনার ঝুড়ি এখন খালি",
    subtitle:
      "১-ক্লিক চেকআউট শুরু করতে যমুনার তাজা মাছ, সিরাজগঞ্জের গাওয়া ঘি বা বগুড়ার শাহী দই ঝুড়িতে যোগ করুন।",
    cta: "তাজা পণ্য দেখুন",
  },
  header: {
    backToShop: "আরও কেনাকাটা করুন",
    title: "১-ক্লিক এক্সপ্রেস চেকআউট",
    subtitle:
      "কোনো অ্যাকাউন্ট বা পাসওয়ার্ডের প্রয়োজন নেই। আপনার নাম, মোবাইল নম্বর ও পূর্ণ ঠিকানা দিয়ে মুহূর্তেই অর্ডার নিশ্চিত করুন।",
  },
  step1: {
    title: "হোম ডেলিভারি এলাকা নির্বাচন করুন",
    freeOverPrefix: "ফ্রি ডেলিভারি শুরু",
    insideTitle: "ঢাকা সিটির ভেতরে",
    insideDesc: "এক্সপ্রেস চিল্ড হোম ডেলিভারি",
    outsideTitle: "ঢাকার বাইরে (সারা দেশ)",
    outsideDesc: "ইনসুলেটেড থার্মাল বক্স ডেলিভারি",
    defaultInsideDistrict: "ঢাকা সিটি",
    defaultOutsideDistrict: "ঢাকার বাইরে",
  },
  step2: {
    title: "ডেলিভারি গ্রহীতার তথ্য",
    nameLabel: "আপনার পূর্ণ নাম *",
    namePlaceholder: "যেমন: তানভীর আহমেদ",
    phoneLabel: "মোবাইল নম্বর (১১ সংখ্যা) *",
    phonePlaceholder: "যেমন: ০১৭১৩৪৭৭৭৮০",
    districtLabel: "জেলা / এলাকা *",
    districtInsidePlaceholder: "যেমন: ধানমন্ডি / উত্তরা / মিরপুর, ঢাকা",
    districtOutsidePlaceholder:
      "যেমন: বগুড়া সদর / চট্টগ্রাম / রাজশাহী / সিলেট",
    addressLabel:
      "পূর্ণাঙ্গ হোম ডেলিভারি ঠিকানা (বাসা, রোড, ব্লক, ল্যান্ডমার্ক) *",
    addressPlaceholder:
      "আপনার সম্পূর্ণ ঠিকানা লিখুন যাতে আমাদের রাইডার সহজেই পৌঁছে দিতে পারেন...",
    noteLabel: "মাছ কাটা বা ডেলিভারির সময় সম্পর্কে বিশেষ নোট (ঐচ্ছিক)",
    notePlaceholder:
      "যেমন: পৌঁছানোর আগে কল করবেন, মাছ মাঝারি পিস করে কেটে দেবেন...",
  },
  step3: {
    title: "পেমেন্ট মাধ্যম নির্বাচন করুন",
    codStatusBadge: "ক্যাশ অন ডেলিভারি সক্রিয়",
    qrStatusBadge: "বাংলা কিউআর সক্রিয়",
    codPill: "ক্যাশ অন ডেলিভারি • সক্রিয়",
    codTitle: "ক্যাশ অন ডেলিভারি",
    codHighlight: "পণ্য বুঝে পেয়ে মূল্য পরিশোধ করুন",
    codDesc: "কোনো অগ্রিম পেমেন্টের প্রয়োজন নেই (সম্পূর্ণ ঝামেলামুক্ত)",
    qrPill: "স্ক্যান ও পে • সক্রিয়",
    qrTitle: "বাংলা কিউআর (Bangla QR)",
    qrHighlight: "বিকাশ, নগদ, কার্ড ও ব্যাংক অ্যাপ",
    qrDesc: "QR কোড স্ক্যান করে সরাসরি পেমেন্ট করুন ও TrxID দিন",
    holdNotice: "অনলাইন অটোমেটেড গেটওয়ে (বর্তমানে সাময়িকভাবে স্থগিত):",
    holdBadge: "স্থগিত",
    holdStatus: "সাময়িক স্থগিত",
    holdGateways: {
      bkash: "বিকাশ গেটওয়ে",
      nagad: "নগদ গেটওয়ে",
      sslcommerz: "SSLCommerz কার্ড",
    },
    codAssuranceLabel: "নিরাপদ ক্যাশ অন ডেলিভারি:",
    codAssuranceText:
      "কোনো অগ্রিম ছাড়াই নিশ্চিন্তে অর্ডার করুন এবং বাসায় পণ্য হাতে পেয়ে কোয়ালিটি যাচাই করে রাইডারের কাছে মূল্য পরিশোধ করুন।",
    qrPanel: {
      badge: "অফিশিয়াল বাংলা কিউআর",
      merchantPrefix: "মার্চেন্ট:",
      heading: "যেকোনো অ্যাপ থেকে স্ক্যান করে প্রদেয় বিল পরিশোধ করুন",
      totalBillLabel: "মোট প্রদেয় বিল",
      supportedApps: "বিকাশ • নগদ • উপায় • ভিসা / মাস্টারকার্ড • ব্যাংক অ্যাপ",
      downloadQr: "কিউআর ছবি ডাউনলোড করুন",
      stepsHeading: "৩টি সহজ ধাপে পেমেন্ট সম্পন্ন করুন:",
      step1Title: "অ্যাপ খুলুন ও স্ক্যান করুন:",
      step1BodyPrefix:
        "বিকাশ, নগদ বা ব্যাংক অ্যাপ (CityTouch, CellFin, EBL ইত্যাদি) ওপেন করে",
      step1ScanQuote: "“স্ক্যান QR”",
      step1BodySuffix:
        "অপশন সিলেক্ট করে কোডটি স্ক্যান করুন (মোবাইলে হলে ওপরের বাটন দিয়ে কিউআর ছবি ডাউনলোড করে গ্যালারি থেকে স্ক্যান করুন)।",
      step2Title: "টাকার পরিমাণ দিন:",
      step2BodyPrefix: "প্রদেয় পরিমাণ",
      step2BodySuffix: "লিখে পিন দিয়ে পেমেন্ট সফল করুন।",
      step3Title: "TrxID ও তথ্য সাবমিট করুন:",
      step3BodyPrefix: "পেমেন্ট সফল হওয়ার পর প্রাপ্ত",
      step3TrxBold: "Transaction ID (TrxID)",
      step3BodySuffix:
        "এবং প্রেরকের নম্বরটি নিচের ঘরে লিখে অর্ডার কনফার্ম করুন।",
      formTitle: "গ্রাহকের পেমেন্ট তথ্য প্রদান করুন",
      channelLabel: "পেমেন্ট মাধ্যম *",
      channels: {
        bkash: "বিকাশ (bKash)",
        nagad: "নগদ (Nagad)",
        card_bank: "ভিসা / মাস্টারকার্ড / ব্যাংক অ্যাপ",
        upay: "উপায় (Upay)",
        other: "অন্যান্য",
      },
      senderLabel: "প্রেরকের নম্বর / অ্যাকাউন্ট *",
      useOrderPhone: "অর্ডার নম্বর ব্যবহার করুন",
      senderPlaceholder: "যেমন: ০১৭XXXXXXXX",
      trxLabel: "Transaction ID (TrxID) *",
      trxPlaceholder:
        "যেমন: BL8291X0KP (বিকাশ/নগদ পেমেন্ট মেসেজ বা স্টেটমেন্ট থেকে)",
      trxWarning:
        "সতর্কতা: সঠিক TrxID প্রদান করুন। একই TrxID একাধিক অর্ডারে ব্যবহার করা সম্পূর্ণ নিষিদ্ধ ও সিস্টেম দ্বারা সুরক্ষিত।",
      proofLabel: "পেমেন্ট স্ক্রিনশট / প্রমাণ (ঐচ্ছিক)",
      uploadProof: "স্ক্রিনশট আপলোড করুন",
      changeProof: "স্ক্রিনশট পরিবর্তন করুন",
      compressingProof: "নিরাপত্তা এনকোডিং ও অপ্টিমাইজেশন চলছে...",
      proofAttached: "স্ক্রিনশট সংযুক্ত হয়েছে",
    },
  },
  summary: {
    headingPrefix: "অর্ডার সারসংক্ষেপ",
    itemsWord: "টি পণ্য",
    promoHeading: "প্রোমো বা ডিসকাউন্ট কোড আছে?",
    promoPlaceholder: "যেমন: SADHYER100 বা FAMILYBOX8",
    applyBtn: "প্রয়োগ করুন",
    minPrefix: "ন্যূনতম",
    promoAppliedPrefix: "প্রোমো",
    promoAppliedSuffix: "প্রয়োগ হয়েছে",
    removeBtn: "সরান",
    productsSubtotal: "পণ্যের মোট মূল্য",
    promoDiscount: "প্রোমো ডিসকাউন্ট",
    homeDelivery: "হোম ডেলিভারি",
    insideDhakaShort: "ঢাকার ভেতরে",
    outsideDhakaShort: "ঢাকার বাইরে",
    free: "ফ্রি",
    totalPayable: "সর্বমোট প্রদেয় বিল",
    qrBillLabel: "বাংলা কিউআরে প্রদেয় বিল:",
    qrVerificationLabel: "পেমেন্ট ভেরিফিকেশন:",
    qrVerificationPending: "অ্যাডমিন রিভিউ অপেক্ষমাণ",
    payNowVia: "এখন পরিশোধ করুন",
    bkashMerchant: "বিকাশ মার্চেন্ট",
    nagadMerchant: "নগদ মার্চেন্ট",
    dueOnDelivery: "ডেলিভারির সময় বকেয়া:",
    submittingBtn: "সার্ভারে অর্ডার নিশ্চিত করা হচ্ছে...",
    confirmCodPrefix: "১-ক্লিক অর্ডার নিশ্চিত করুন",
    confirmQrPrefix: "পেমেন্ট তথ্যসহ অর্ডার নিশ্চিত করুন",
    payOnlinePrefix: "পরিশোধ করুন",
    payOnlineVia: "মাধ্যম:",
    trustZeroClient:
      "সার্ভার-সাইড মূল্য ও প্রোমো কোড ভেরিফিকেশন সক্রিয়",
    trustCod:
      "১০০% নিরাপদ ক্যাশ অন ডেলিভারি • পণ্য হাতে পেয়ে নিশ্চিন্তে মূল্য পরিশোধ",
    trustQr:
      "বাংলা কিউআর পেমেন্ট • মার্চেন্ট অ্যাকাউন্ট স্টেটমেন্ট যাচাই করে অর্ডার নিশ্চিত করা হয়",
    trustGateway:
      "অফিশিয়াল বিকাশ ও নগদ মার্চেন্ট সার্ভার-টু-সার্ভার ভেরিফিকেশন",
  },
  gatewayModal: {
    bkashTitle: "বিকাশ অফিশিয়াল পেমেন্ট গেটওয়েতে নিয়ে যাওয়া হচ্ছে...",
    nagadTitle: "নগদ অফিশিয়াল পেমেন্ট গেটওয়েতে নিয়ে যাওয়া হচ্ছে...",
    bodyPrefix: "অনুগ্রহ করে অপেক্ষা করুন। আপনাকে সরাসরি",
    bodySuffix: "সুরক্ষিত মার্চেন্ট পেমেন্ট পেজে রিডাইরেক্ট করা হচ্ছে।",
    badge: "সুরক্ষিত সার্ভার-টু-সার্ভার পেমেন্ট",
  },
  errors: {
    invalidImageFile:
      "অনুগ্রহ করে একটি ছবি ফাইল আপলোড করুন (JPG, PNG বা WebP)।",
    imageTooLarge: "ছবি ফাইলের সাইজ ১০ মেগাবাইটের কম হতে হবে।",
    imageLoadFailed:
      "ছবিটি লোড করা সম্ভব হয়নি। অনুগ্রহ করে অন্য ছবি নির্বাচন করুন।",
    emptyCart: "আপনার ঝুড়ি খালি আছে। অনুগ্রহ করে আগে পণ্য যোগ করুন।",
    rateLimited:
      "অল্প সময়ে অনেক বেশি অর্ডার অনুরোধ পাঠানো হয়েছে। কিছুক্ষণ অপেক্ষা করে আবার চেষ্টা করুন।",
    rapidCheckout:
      "দ্রুত স্বয়ংক্রিয় সাবমিশন শনাক্ত হয়েছে। অনুগ্রহ করে অর্ডারের তথ্যগুলো দেখে আবার নিশ্চিত করুন।",
    turnstileRequired:
      "অর্ডার নিশ্চিত করার আগে অনুগ্রহ করে নিরাপত্তা যাচাইকরণ সম্পন্ন করুন।",
    qrSenderRequired:
      "অনুগ্রহ করে যে নম্বর বা অ্যাকাউন্ট থেকে পেমেন্ট করেছেন তা লিখুন।",
    qrTrxRequired:
      "অনুগ্রহ করে সফল পেমেন্টের Transaction ID (TrxID) লিখুন।",
    qrTrxTooShort:
      "অনুগ্রহ করে সঠিক Transaction ID (কমপক্ষে ৪ অক্ষর) লিখুন।",
    promoAppliedToast: 'প্রোমো "{code}" প্রয়োগ হয়েছে! আপনার সাশ্রয় {amount}!',
    promoMinOrder:
      'প্রোমো "{code}" ব্যবহার করতে ন্যূনতম {min} অর্ডার প্রয়োজন (বর্তমান সাবটোটাল: {current})।',
    promoInvalid: 'প্রোমো কোড "{code}" সঠিক নয় অথবা মেয়াদ শেষ হয়েছে।',
    bkashSessionFailed:
      "বিকাশ মার্চেন্ট গেটওয়ে সেশন তৈরি করতে সমস্যা হয়েছে।",
    bkashFallbackToast:
      "বিকাশ গেটওয়ে সংযোগে ত্রুটি। ট্র্যাক অর্ডার পেজ থেকে পেমেন্ট সম্পন্ন করতে পারবেন।",
    nagadSessionFailed: "নগদ মার্চেন্ট গেটওয়ে সেশন তৈরি করতে সমস্যা হয়েছে।",
    nagadFallbackToast:
      "নগদ গেটওয়ে সংযোগে ত্রুটি। ট্র্যাক অর্ডার পেজ থেকে পেমেন্ট সম্পন্ন করতে পারবেন।",
    qrSubmittedToast:
      "আপনার পেমেন্ট তথ্য সফলভাবে গ্রহণ করা হয়েছে। অ্যাকাউন্ট স্টেটমেন্ট যাচাই শেষে অর্ডার নিশ্চিত করা হবে।",
    genericSubmitError:
      "অর্ডার প্রক্রিয়া করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।",
  },
};
