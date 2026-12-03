/**
 * Section banner & department carousel CMS: default data, mappers and helpers.
 *
 * Provides:
 *   - DEFAULT_SECTION_SLIDES (8 rich slides, 2 per department, mirroring Migration 16)
 *   - DEFAULT_SECTION_SETTINGS (per department)
 *   - mapSectionSlide, mapSectionSlides, mapSectionSettings (robust camelCase <-> snake_case mappers)
 *   - isSectionSlideLive (filters out scheduled / inactive slides)
 *   - DEPARTMENT_METAS (Bangla & English names, themes, badges)
 */
import type { HeroIconKey } from "@/lib/hero/schema";
import type { DepartmentSectionKey, SectionBannerLayout } from "./schema";

export interface SectionSlide {
  id: string;
  sectionId: DepartmentSectionKey;
  sortOrder: number;
  isActive: boolean;
  imageUrl: string;
  imageUrlEn?: string;
  imageAlt: string;
  imageAltEn?: string;
  badgeTextEn: string;
  badgeTextBn: string;
  badgeIcon: HeroIconKey;
  titleEn: string;
  headlineBn: string;
  convincingSubtextBn: string;
  descriptionEn: string;
  originLocation: string;
  originLocationBn?: string;
  highlights: string[];
  highlightsBn?: string[];
  pairingTipText: string;
  pairingTipTextBn?: string;
  pairingTargetHref: string;
  pairingTargetLabel: string;
  pairingTargetLabelBn?: string;
  ctaText: string;
  ctaTextBn?: string;
  ctaLink: string;
  bannerLayout: SectionBannerLayout;
  startsAt: string | null;
  endsAt: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface SectionSliderSettings {
  sectionId: DepartmentSectionKey;
  autoplay: boolean;
  autoplaySeconds: number;
  showCounter: boolean;
  showNavigation: boolean;
  showDots: boolean;
  updatedAt?: string;
}

export interface DepartmentMeta {
  sectionId: DepartmentSectionKey;
  deptNumber: string;
  nameEn: string;
  nameBn: string;
  categorySlug: string;
  accentTheme: "emerald" | "amber" | "terracotta" | "royal";
  defaultLayout: SectionBannerLayout;
}

export const DEPARTMENT_METAS: Record<DepartmentSectionKey, DepartmentMeta> = {
  dept_jamuna_fish: {
    sectionId: "dept_jamuna_fish",
    deptNumber: "01",
    nameEn: "Fresh Fish from Jamuna River",
    nameBn: "যমুনা নদীর ভোরের তাজা মাছ",
    categorySlug: "jamuna-river-fish",
    accentTheme: "emerald",
    defaultLayout: "default",
  },
  dept_village_chicken: {
    sectionId: "dept_village_chicken",
    deptNumber: "02",
    nameEn: "Deshi Chicken & Eggs from Village",
    nameBn: "গ্রামের আসল দেশি মুরগি, হাঁস ও ডিম",
    categorySlug: "deshi-meat-poultry",
    accentTheme: "amber",
    defaultLayout: "reversed",
  },
  dept_heritage_rice: {
    sectionId: "dept_heritage_rice",
    deptNumber: "03",
    nameEn: "Kataribhog, Basmati & Red Rice",
    nameBn: "দিনাজপুরের কাটারিভোগ, বাসমতি ও লাল চাল",
    categorySlug: "organic-rice-honey",
    accentTheme: "terracotta",
    defaultLayout: "default",
  },
  dept_ghee_doi: {
    sectionId: "dept_ghee_doi",
    deptNumber: "04",
    nameEn: "Pure Gawa Ghee & Bogura Doi",
    nameBn: "খাঁটি গাওয়া ঘি ও বগুড়ার শাহী দই",
    categorySlug: "ghee-and-dairy",
    accentTheme: "royal",
    defaultLayout: "reversed",
  },
};

export const DEFAULT_SECTION_SETTINGS: Record<DepartmentSectionKey, SectionSliderSettings> = {
  dept_jamuna_fish: {
    sectionId: "dept_jamuna_fish",
    autoplay: true,
    autoplaySeconds: 5.0,
    showCounter: true,
    showNavigation: true,
    showDots: true,
  },
  dept_village_chicken: {
    sectionId: "dept_village_chicken",
    autoplay: true,
    autoplaySeconds: 5.0,
    showCounter: true,
    showNavigation: true,
    showDots: true,
  },
  dept_heritage_rice: {
    sectionId: "dept_heritage_rice",
    autoplay: true,
    autoplaySeconds: 5.0,
    showCounter: true,
    showNavigation: true,
    showDots: true,
  },
  dept_ghee_doi: {
    sectionId: "dept_ghee_doi",
    autoplay: true,
    autoplaySeconds: 5.0,
    showCounter: true,
    showNavigation: true,
    showDots: true,
  },
};

export const DEFAULT_SECTION_SLIDES: SectionSlide[] = [
  // Dept 01: Jamuna River Fish
  {
    id: "00000000-0000-0000-0001-000000000001",
    sectionId: "dept_jamuna_fish",
    sortOrder: 1,
    isActive: true,
    imageUrl: "/images/banners/jamuna-fisherman-banner.jpg",
    imageUrlEn: "",
    imageAlt: "যমুনার ভোরের তাজা মাছ — জেলের জাল থেকে সরাসরি আপনার ঘরে",
    imageAltEn: "Fresh dawn Jamuna River fish directly from fishermen nets",
    badgeTextEn: "Fresh Fish from Jamuna River",
    badgeTextBn: "যমুনা নদীর ভোরের তাজা মাছ",
    badgeIcon: "fish",
    titleEn: "Wild-Caught Fresh Fish Directly from Jamuna River",
    headlineBn: "যমুনার ভোরের তাজা মাছ — জেলের জাল থেকে সরাসরি আপনার ঘরে!",
    convincingSubtextBn:
      "১০০% ফরমালিন ও হিমাগার মুক্ত। ভোরবেলা সিরাজগঞ্জ ও সারিয়াকান্দি ঘাটে জেলের জাল থেকে তুলেই ফুড-গ্রেড আইসবক্সে প্যাকিং করে পাঠানো হয়।",
    descriptionEn:
      "We never buy from city wholesale markets or keep fish frozen in storage. Our local team stands at the Jamuna river ghats at dawn to collect wild Piali, Kajoli, Ayer, Boal, Chital, Deshi Rui, and giant Galda Chingri.",
    originLocation: "Sirajganj & Sariakandi Jamuna Ghat",
    originLocationBn: "সিরাজগঞ্জ ও সারিয়াকান্দি যমুনা ঘাট",
    highlights: [
      "100% Wild River Catch — Zero Farmed or Cold-Storage Fish",
      "Custom Bengali Cutting & Cleaning Options Available",
      "Packed Immediately in Food-Grade Thermal Ice Boxes",
    ],
    highlightsBn: [
      "১০০% প্রাকৃতিক নদীর মাছ — কোনো চাষের বা হিমাগারের মাছ নয়",
      "পছন্দমতো দেশি কাটিং ও পরিষ্কারের সুবিধা",
      "ফুড-গ্রেড থার্মাল আইস-বক্সে তাৎক্ষণিক প্যাকিং",
    ],
    pairingTipText: "Cook fresh river fish with unpolished Red Rice",
    pairingTipTextBn: "তাজা নদীর মাছের সাথে ঢেঁকি ছাঁটা লাল চাল দারুণ মানায়",
    pairingTargetHref: "#dept-heritage-rice",
    pairingTargetLabel: "See Heritage Rice",
    pairingTargetLabelBn: "ঐতিহ্যবাহী চাল দেখুন",
    ctaText: "Shop All Fresh Fish from Jamuna River",
    ctaTextBn: "যমুনার সকল তাজা মাছ দেখুন",
    ctaLink: "/shop?category=jamuna-river-fish",
    bannerLayout: "default",
    startsAt: null,
    endsAt: null,
  },
  {
    id: "00000000-0000-0000-0001-000000000002",
    sectionId: "dept_jamuna_fish",
    sortOrder: 2,
    isActive: true,
    imageUrl: "/images/banners/hero-jamuna-river-dawn.jpg",
    imageUrlEn: "",
    imageAlt: "সিরাজগঞ্জ ঘাটের স্পেশাল তাজা দেশি মাছ ও প্রিমিয়াম আইড় চিতল",
    imageAltEn: "Sirajganj Ghat fresh wild Ayer, Boal and Chital river fish",
    badgeTextEn: "Daily Sunrise Catch",
    badgeTextBn: "ভোরের স্পেশাল নদীর আইড়, চিতল ও বোয়াল",
    badgeIcon: "sparkles",
    titleEn: "Dawn Harvest: Wild River Piali, Kajoli, Boal & Chital",
    headlineBn: "নদীর আসল স্বাদ পেতে আজই বুকিং করুন ভোরের তাজা মাছ!",
    convincingSubtextBn:
      "প্রাকৃতিক প্রবাহের জীবন্ত নদী থেকে সংগ্রহকৃত দেশি মাছ। অর্ডার করার পর তাজা মাছ এনে আপনার পছন্দমতো কেটে থার্মাল বক্সে পৌঁছে দেওয়া হয়।",
    descriptionEn:
      "Authentic fresh-water river fish with zero preservatives. Sourced strictly from verified traditional fishermen at first light.",
    originLocation: "Sariakandi, Bogura & Sirajganj Basin",
    originLocationBn: "সারিয়াকান্দি, বগুড়া ও সিরাজগঞ্জ অববাহিকা",
    highlights: [
      "Direct Fishermen Catch with Authentic Sweet River Taste",
      "No Preservatives, Ice-Cured Freshness Only",
      "100% Money-Back Quality & Freshness Guarantee",
    ],
    highlightsBn: [
      "জেলের জাল থেকে সরাসরি সংগ্রহকৃত মিষ্টি স্বাদের নদীর মাছ",
      "কোনো রাসায়নিক ছাড়াই বরফে সংরক্ষিত সতেজতা",
      "১০০% মান ও তাজাভাবের নিশ্চয়তা",
    ],
    pairingTipText: "Pair Boal & Chital fish curry with fragrant Chinigura Rice",
    pairingTipTextBn: "বোয়াল ও চিতল মাছের সাথে সুগন্ধি চিনিগুঁড়া পোলাও চাল",
    pairingTargetHref: "#dept-heritage-rice",
    pairingTargetLabel: "View Polao Rice",
    pairingTargetLabelBn: "পোলাও চাল দেখুন",
    ctaText: "Pre-Order Tomorrow Sunrise Catch",
    ctaTextBn: "আগামীকালের ভোরের মাছ বুক করুন",
    ctaLink: "/pre-orders",
    bannerLayout: "default",
    startsAt: null,
    endsAt: null,
  },

  // Dept 02: Deshi Chicken, Duck & Eggs
  {
    id: "00000000-0000-0000-0002-000000000001",
    sectionId: "dept_village_chicken",
    sortOrder: 1,
    isActive: true,
    imageUrl: "/images/banners/village-chicken-banner.jpg",
    imageUrlEn: "",
    imageAlt: "গ্রামের আসল দেশি মুরগি ও ডিম — উঠানে পালা শতভাগ প্রাকৃতিক",
    imageAltEn: "Village free-range Deshi chicken and golden-yolk eggs",
    badgeTextEn: "Deshi Chicken & Eggs from Village",
    badgeTextBn: "গ্রামের আসল দেশি মুরগি, হাঁস ও ডিম",
    badgeIcon: "flame",
    titleEn: "Free-Range Deshi Chicken, Wetland Duck & Golden-Yolk Eggs",
    headlineBn: "গ্রামীণ উঠানে প্রাকৃতিক খাবারে বেড়ে ওঠা আসল দেশি মুরগি ও ডিম!",
    convincingSubtextBn:
      "ফার্মের সিন্থেটিক ফিড, গ্রোথ হরমোন ও অ্যান্টিবায়োটিক সম্পূর্ণ মুক্ত। বগুড়া, টাঙ্গাইল ও চলনবিল অঞ্চলের গ্রামীণ গৃহস্থ বাড়ি থেকে সরাসরি সংগৃহীত।",
    descriptionEn:
      "Rediscover the authentic taste and aroma of childhood village curry. Our free-range Deshi chickens and Chalan Beel ducks are Halal processed on the morning of dispatch and cut to your exact preference.",
    originLocation: "Bogura, Tangail & Chalan Beel Villages",
    originLocationBn: "বগুড়া, টাঙ্গাইল ও চলনবিলের গ্রামাঞ্চল",
    highlights: [
      "100% Free-Range Village Homestead Foraged Poultry",
      "Zero Antibiotics, Steroids, or Commercial Broiler Feed",
      "Freshly Halal Dressed & Custom Curry-Cut on Delivery Morning",
    ],
    highlightsBn: [
      "১০০% গ্রামের উঠানে মুক্তভাবে বেড়ে ওঠা দেশি মুরগি",
      "অ্যান্টিবায়োটিক, স্টেরয়েড ও ব্রয়লার ফিডমুক্ত",
      "ডেলিভারির সকালে তাজা হালাল প্রসেসিং ও কাস্টম কারি কাট",
    ],
    pairingTipText: "Pair Deshi Chicken Roast or Bhuna with Chinigura Polao",
    pairingTipTextBn: "দেশি মুরগির রোস্ট বা ভুনার সাথে সুগন্ধি চিনিগুঁড়া পোলাও",
    pairingTargetHref: "#dept-heritage-rice",
    pairingTargetLabel: "Explore Polao & Basmati Rice",
    pairingTargetLabelBn: "পোলাও ও বাসমতি চাল দেখুন",
    ctaText: "Shop All Deshi Chicken & Eggs",
    ctaTextBn: "সকল দেশি মুরগি ও ডিম দেখুন",
    ctaLink: "/shop?category=deshi-meat-poultry",
    bannerLayout: "reversed",
    startsAt: null,
    endsAt: null,
  },
  {
    id: "00000000-0000-0000-0002-000000000002",
    sectionId: "dept_village_chicken",
    sortOrder: 2,
    isActive: true,
    imageUrl: "/images/banners/hero-village-deshi-poultry.jpg",
    imageUrlEn: "",
    imageAlt: "চলনবিলের দেশি হাঁস ও লাল কুসুমের পুষ্টিকর ডিম",
    imageAltEn: "Chalan Beel wetland free-range Deshi duck and eggs",
    badgeTextEn: "Wetland Free-Range Duck",
    badgeTextBn: "চলনবিলের প্রাকৃতিক হাঁস ও খাঁটি দেশি ডিম",
    badgeIcon: "award",
    titleEn: "Natural Wetland Grazed Deshi Duck & Golden Yolk Eggs",
    headlineBn: "চলনবিলের জলজ শামুক-গেঁড়ি খাওয়া প্রাকৃতিক দেশি হাঁসের মাংস!",
    convincingSubtextBn:
      "গ্রামের মুক্ত জলাশয়ে সাঁতার কাটা দেশি হাঁস। দেশি মসলা ও খাঁটি ঘিয়ে রান্না করলে পাবেন ঐতিহ্যবাহী ভূনা মাংসের অতুলনীয় ঘ্রাণ।",
    descriptionEn:
      "Foraged naturally in wide freshwater wetlands. Rich in iron, clean protein and natural yellow yolk nutrients with no artificial coloring.",
    originLocation: "Chalan Beel, Natore & Sirajganj",
    originLocationBn: "চলনবিল, নাটোর ও সিরাজগঞ্জ",
    highlights: [
      "Foraged on Natural Aquatic Snails and Farm Grains",
      "Strict Halal Processing with Skin-On/Off Options",
      "Chilled Packaging for Peak Freshness",
    ],
    highlightsBn: [
      "প্রাকৃতিক শামুক ও গ্রামীণ দানা খেয়ে বেড়ে ওঠা হাঁস",
      "চামড়াসহ বা চামড়া ছাড়া হালাল প্রসেসিং সুবিধা",
      "সতেজতা রক্ষায় চিল্ড থার্মাল প্যাকিং",
    ],
    pairingTipText: "Roast with Sirajganj Bilona Ghee for Rich Traditional Aroma",
    pairingTipTextBn: "সিরাজগঞ্জের খাঁটি গাওয়া ঘিয়ে রান্না করলে ঘ্রাণ হবে অতুলনীয়",
    pairingTargetHref: "#dept-ghee-doi",
    pairingTargetLabel: "See Pure Gawa Ghee",
    pairingTargetLabelBn: "খাঁটি গাওয়া ঘি দেখুন",
    ctaText: "Order Fresh Deshi Duck & Eggs",
    ctaTextBn: "দেশি হাঁস ও ডিম অর্ডার করুন",
    ctaLink: "/shop?category=deshi-meat-poultry",
    bannerLayout: "reversed",
    startsAt: null,
    endsAt: null,
  },

  // Dept 03: Heritage Rice
  {
    id: "00000000-0000-0000-0003-000000000001",
    sectionId: "dept_heritage_rice",
    sortOrder: 1,
    isActive: true,
    imageUrl: "/images/banners/heritage-rice-banner.jpg",
    imageUrlEn: "",
    imageAlt: "দিনাজপুরের ঐতিহ্যবাহী সুগন্ধি কাটারিভোগ ও পুষ্টিকর চালের সমাহার",
    imageAltEn: "Dinajpur aromatic Kataribhog, aged Basmati and full-fiber red rice",
    badgeTextEn: "Kataribhog, Basmati & Red Rice",
    badgeTextBn: "দিনাজপুরের কাটারিভোগ, বাসমতি ও লাল চাল",
    badgeIcon: "wheat",
    titleEn: "Royal Heritage Rice: Kataribhog, Aged Basmati, Chinigura & Red Rice",
    headlineBn: "দিনাজপুরের ঐতিহ্যবাহী সুগন্ধি কাটারিভোগ, প্রিমিয়াম বাসমতি ও ঢেঁকি ছাঁটা লাল চাল!",
    convincingSubtextBn:
      "কৃত্রিম সুগন্ধি, মোম পলিশ এবং কেমিক্যাল ব্লিচিং মুক্ত। প্রতিদিনের স্বাস্থ্যকর ভাত, ডায়াবেটিক ডায়েট কিংবা রাজকীয় বিরিয়ানি ও পোলাওয়ের জন্য সেরা।",
    descriptionEn:
      "From GI-famous Dinajpur Kataribhog and 12-month aged extra-long Basmati to low-GI full-fiber unpolished Red Rice and Bogura Chinigura — every grain is sourced directly from heritage husking mills with intact nutrition.",
    originLocation: "Dinajpur, Sherpur & Naogaon Heritage Mills",
    originLocationBn: "দিনাজপুর, শেরপুর ও নওগাঁর ঐতিহ্যবাহী মিল",
    highlights: [
      "Dinajpur GI-Origin Kataribhog & 12-Month Aged Extra-Long Basmati",
      "Unpolished Low-GI Full-Fiber Red Rice (Diabetic & Heart Friendly)",
      "100% Stone-Free, Unbleached & Zero Chemical Wax Polish",
    ],
    highlightsBn: [
      "দিনাজপুরের আসল কাটারিভোগ ও ১২ মাসের পুরনো লম্বা দানার বাসমতি",
      "ডায়াবেটিস ও হার্টের জন্য উপকারী ঢেঁকি ছাঁটা লাল চাল",
      "১০০% পাথরমুক্ত, আনব্লিচড ও মোম-পলিশমুক্ত",
    ],
    pairingTipText: "Top steaming Kataribhog or Red Rice with 1 spoon Gawa Ghee",
    pairingTipTextBn: "গরম কাটারিভোগ বা লাল চালের ভাতে এক চামচ খাঁটি গাওয়া ঘি",
    pairingTargetHref: "#dept-ghee-doi",
    pairingTargetLabel: "See Pure Gawa Ghee",
    pairingTargetLabelBn: "খাঁটি গাওয়া ঘি দেখুন",
    ctaText: "Shop All Heritage Rice",
    ctaTextBn: "সকল ঐতিহ্যবাহী চাল দেখুন",
    ctaLink: "/shop?category=organic-rice-honey",
    bannerLayout: "default",
    startsAt: null,
    endsAt: null,
  },
  {
    id: "00000000-0000-0000-0003-000000000002",
    sectionId: "dept_heritage_rice",
    sortOrder: 2,
    isActive: true,
    imageUrl: "/images/banners/hero-heritage-golden-rice.jpg",
    imageUrlEn: "",
    imageAlt: "বগুড়ার সুগন্ধি চিনিগুঁড়া পোলাও চাল ও সুন্দরবনের খাঁটি মধু",
    imageAltEn: "Bogura aromatic Chinigura polao rice and Sundarban raw forest honey",
    badgeTextEn: "Aromatic Polao & Honey",
    badgeTextBn: "ঐতিহ্যবাহী চিনিগুঁড়া পোলাও চাল ও সুন্দরবনের মধু",
    badgeIcon: "sparkles",
    titleEn: "Aromatic Bogura Chinigura Rice & Raw Forest Honey",
    headlineBn: "উৎসব ও পোলাওয়ের জন্য বগুড়ার আসল খুশবুদার চিনিগুঁড়া চাল!",
    convincingSubtextBn:
      "প্রাচীন মাটির উর্বরতায় ফলানো ছোট দানার সুগন্ধি চাল, যার মৌ মৌ ঘ্রাণে যেকোনো বিরিয়ানি ও পোলাও হয়ে ওঠে অনন্য।",
    descriptionEn:
      "Heritage non-GMO grain varieties carefully milled to preserve bran layer vitamins, low glycemic response and exquisite natural floral fragrance.",
    originLocation: "Sherpur, Bogura & Sundarbans Mangrove",
    originLocationBn: "শেরপুর, বগুড়া ও সুন্দরবন অঞ্চল",
    highlights: [
      "Naturally Aged for 12 Months for Non-Sticky Fluffy Grains",
      "Full Grain Purity Guarantee with Zero Broken Rice",
      "Tested for 100% Natural Purity with Zero Synthetic Fragrance",
    ],
    highlightsBn: [
      "১২ মাস সংরক্ষিত ঝরঝরে ও সুগন্ধি পুরনো চাল",
      "খুদমুক্ত শতভাগ বাছাইকৃত গোটা দানা",
      "কৃত্রিম সুগন্ধিহীন প্রাকৃতিক ঘ্রাণের নিশ্চয়তা",
    ],
    pairingTipText: "Cook polao with Bilona Ghee for unmatched wedding aroma",
    pairingTipTextBn: "খাঁটি বিলোনা ঘি দিয়ে রান্না করলে পাবেন বিয়েবাড়ির আসল ঘ্রাণ",
    pairingTargetHref: "#dept-ghee-doi",
    pairingTargetLabel: "View Gawa Ghee",
    pairingTargetLabelBn: "গাওয়া ঘি দেখুন",
    ctaText: "Explore Fragrant Chinigura Rice",
    ctaTextBn: "সুগন্ধি চিনিগুঁড়া চাল দেখুন",
    ctaLink: "/shop?category=organic-rice-honey",
    bannerLayout: "default",
    startsAt: null,
    endsAt: null,
  },

  // Dept 04: Pure Gawa Ghee & Bogura Doi
  {
    id: "00000000-0000-0000-0004-000000000001",
    sectionId: "dept_ghee_doi",
    sortOrder: 1,
    isActive: true,
    imageUrl: "/images/banners/ghee-bogura-doi-banner.jpg",
    imageUrlEn: "",
    imageAlt: "সিরাজগঞ্জের দানাদার ঘি ও বগুড়ার ঐতিহ্যবাহী মাটির সরার শাহী দই",
    imageAltEn: "Sirajganj granular Gawa Ghee and Bogura clay-pot Shahi Doi",
    badgeTextEn: "Pure Gawa Ghee & Bogura Doi",
    badgeTextBn: "খাঁটি গাওয়া ঘি ও বগুড়ার শাহী দই",
    badgeIcon: "award",
    titleEn: "Sirajganj Bilona Gawa Ghee, Bogura Clay-Pot Shahi Doi & Raw Honey",
    headlineBn: "সিরাজগঞ্জের দানাদার গাওয়া ঘি ও বগুড়ার ঐতিহ্যবাহী মাটির সরার শাহী দই!",
    convincingSubtextBn:
      "খাঁটি গরুর দুধের ননি থেকে কাঠের চুলায় তৈরি দানাদার গাওয়া ঘি এবং শেরপুর-বগুড়ার কারিগরদের হাতে তৈরি মাটির সরার আসল শাহী মিষ্টি দই ও ক্ষীরসা।",
    descriptionEn:
      "Experience the crown jewels of North Bengal's dairy heritage. Our Gawa Ghee is 100% free from dalda or palm oil, and our Bogura Shahi Doi & Khirsha are dispatched fresh in insulated thermal packaging.",
    originLocation: "Sirajganj Bathan & Sherpur, Bogura",
    originLocationBn: "সিরাজগঞ্জ বাথান ও শেরপুর, বগুড়া",
    highlights: [
      "Traditional Bilona Wood-Fired Granular Cow Milk Gawa Ghee",
      "Original Terracotta Clay Sora Bogura Shahi Doi & Khirsha",
      "Lab-Verified 100% Pure — Zero Dalda, Artificial Essence or Starch",
    ],
    highlightsBn: [
      "কাঠের চুলায় তৈরি খাঁটি গরুর দুধের দানাদার গাওয়া ঘি",
      "ঐতিহ্যবাহী মাটির সরার আসল বগুড়ার শাহী দই ও ক্ষীরসা",
      "ডালডা, পাম অয়েল বা কৃত্রিম সুগন্ধিমুক্ত শতভাগ বিশুদ্ধ",
    ],
    pairingTipText: "Bundle Ghee, Doi, Fish & Rice together for 8% Combo Savings",
    pairingTipTextBn: "ঘি, দই, মাছ ও চাল একসাথে কম্বো বক্সে নিন ৮% সাশ্রয়ে",
    pairingTargetHref: "#combo-builder",
    pairingTargetLabel: "Build Family Box",
    pairingTargetLabelBn: "ফ্যামিলি বক্স তৈরি করুন",
    ctaText: "Shop All Pure Gawa Ghee & Bogura Doi",
    ctaTextBn: "সকল ঘি ও বগুড়ার দই দেখুন",
    ctaLink: "/shop?category=ghee-and-dairy",
    bannerLayout: "reversed",
    startsAt: null,
    endsAt: null,
  },
  {
    id: "00000000-0000-0000-0004-000000000002",
    sectionId: "dept_ghee_doi",
    sortOrder: 2,
    isActive: true,
    imageUrl: "/images/banners/hero-gawa-ghee-bogura-doi.jpg",
    imageUrlEn: "",
    imageAlt: "ঐতিহ্যবাহী বিলোনা ঘি ও শেরপুরের আসল সরের ক্ষীরসা দই",
    imageAltEn: "Heritage Sherpur terracotta clay pot Khirsha and Bathan Gawa Ghee",
    badgeTextEn: "Royal Dairy Heritage",
    badgeTextBn: "আসল শেরপুরের ক্ষীরসা ও দানাদার বাথান ঘি",
    badgeIcon: "sparkles",
    titleEn: "Heritage Sherpur Clay Sora Khirsha & Golden Bathan Ghee",
    headlineBn: "দুধের ঘন সর ও কাঠের চুলার মৃদু তাপে তৈরি ঐতিহ্যবাহী ক্ষীরসা দই!",
    convincingSubtextBn:
      "শত বছরের প্রাচীন রেসিপিতে খাঁটি গরুর দুধে তৈরি বগুড়ার মিষ্টি শাহী দই ও ক্ষীরসা। প্রতিটি চামচে অনুভব করুন প্রাচীন বাংলার আতিথেয়তার স্বাদ।",
    descriptionEn:
      "Crafted by generational sweet-makers in terracotta pots that naturally absorb excess whey, yielding dense, velvety curd and caramelized cream crust.",
    originLocation: "Sherpur, Bogura & Shahjadpur Bathan",
    originLocationBn: "শেরপুর, বগুড়া ও শাহজাদপুর বাথান",
    highlights: [
      "Slow-Caramelized Over Tamarind Wood Fire for 8+ Hours",
      "Clay Pot Breathing Ensures Firm Texture & Deep Aroma",
      "Strict Cold-Chain Express Van Delivery to Dhaka Homes",
    ],
    highlightsBn: [
      "কাঠের চুলার মৃদু আঁচে ৮+ ঘণ্টা জ্বাল দিয়ে তৈরি",
      "মাটির সরায় জমানো ঘন সর ও অতুলনীয় স্বাদ",
      "ঢাকায় নিজস্ব কোল্ড-চেইন ভ্যানে দ্রুত হোম ডেলিভারি",
    ],
    pairingTipText: "Enjoy chilled Bogura Doi right after fresh river fish lunch",
    pairingTipTextBn: "তাজা নদীর মাছের দুপুরের খাবারের পর ঠান্ডা বগুড়ার শাহী দই",
    pairingTargetHref: "#dept-jamuna-fish",
    pairingTargetLabel: "See River Fish",
    pairingTargetLabelBn: "নদীর মাছ দেখুন",
    ctaText: "Order Bogura Clay Sora Doi & Ghee",
    ctaTextBn: "বগুড়ার দই ও ঘি অর্ডার করুন",
    ctaLink: "/shop?category=ghee-and-dairy",
    bannerLayout: "reversed",
    startsAt: null,
    endsAt: null,
  },
];

function parseStringArray(rawVal: unknown): string[] {
  if (!Array.isArray(rawVal)) return [];
  return rawVal
    .map((h) =>
      typeof h === "string"
        ? h
        : typeof h === "object" && h && "text" in h
          ? String((h as { text: unknown }).text)
          : ""
    )
    .filter(Boolean);
}

/**
 * Maps raw database row or camelCase object to a validated SectionSlide.
 */
export function mapSectionSlide(raw: Record<string, unknown>): SectionSlide {
  const sectionId = (raw.section_id ?? raw.sectionId ?? "dept_jamuna_fish") as DepartmentSectionKey;
  const sortOrder = Number(raw.sort_order ?? raw.sortOrder ?? 0);
  const imageUrl = String(raw.image_url ?? raw.imageUrl ?? "");

  // Match default bilingual copy if live DB hasn't been backfilled yet
  const defMatch =
    DEFAULT_SECTION_SLIDES.find((s) => s.sectionId === sectionId && s.imageUrl === imageUrl) ||
    DEFAULT_SECTION_SLIDES.find((s) => s.sectionId === sectionId && s.sortOrder === sortOrder);

  const highlights = parseStringArray(raw.highlights);
  const highlightsBnRaw = parseStringArray(raw.highlights_bn ?? raw.highlightsBn);

  return {
    id: String(raw.id ?? ""),
    sectionId,
    sortOrder,
    isActive: Boolean(raw.is_active ?? raw.isActive ?? true),
    imageUrl,
    imageUrlEn: String(raw.image_url_en ?? raw.imageUrlEn ?? ""),
    imageAlt: String(raw.image_alt ?? raw.imageAlt ?? ""),
    imageAltEn: String(raw.image_alt_en ?? raw.imageAltEn ?? defMatch?.imageAltEn ?? ""),
    badgeTextEn: String(raw.badge_text_en ?? raw.badgeTextEn ?? ""),
    badgeTextBn: String(raw.badge_text_bn ?? raw.badgeTextBn ?? ""),
    badgeIcon: (raw.badge_icon ?? raw.badgeIcon ?? "sparkles") as HeroIconKey,
    titleEn: String(raw.title_en ?? raw.titleEn ?? ""),
    headlineBn: String(raw.headline_bn ?? raw.headlineBn ?? ""),
    convincingSubtextBn: String(raw.convincing_subtext_bn ?? raw.convincingSubtextBn ?? ""),
    descriptionEn: String(raw.description_en ?? raw.descriptionEn ?? "").replace(
      /\s*\([^)]*[\u0980-\u09FF][^)]*\)/g,
      ""
    ),
    originLocation: String(raw.origin_location ?? raw.originLocation ?? ""),
    originLocationBn: String(
      raw.origin_location_bn ?? raw.originLocationBn ?? defMatch?.originLocationBn ?? ""
    ),
    highlights: highlights.map((h) => h.replace(/\s*\([^)]*[\u0980-\u09FF][^)]*\)/g, "")),
    highlightsBn: highlightsBnRaw.length > 0 ? highlightsBnRaw : defMatch?.highlightsBn ?? [],
    pairingTipText: String(raw.pairing_tip_text ?? raw.pairingTipText ?? ""),
    pairingTipTextBn: String(
      raw.pairing_tip_text_bn ?? raw.pairingTipTextBn ?? defMatch?.pairingTipTextBn ?? ""
    ),
    pairingTargetHref: String(raw.pairing_target_href ?? raw.pairingTargetHref ?? ""),
    pairingTargetLabel: String(raw.pairing_target_label ?? raw.pairingTargetLabel ?? ""),
    pairingTargetLabelBn: String(
      raw.pairing_target_label_bn ?? raw.pairingTargetLabelBn ?? defMatch?.pairingTargetLabelBn ?? ""
    ),
    ctaText: String(raw.cta_text ?? raw.ctaText ?? ""),
    ctaTextBn: String(raw.cta_text_bn ?? raw.ctaTextBn ?? defMatch?.ctaTextBn ?? ""),
    ctaLink: String(raw.cta_link ?? raw.ctaLink ?? ""),
    bannerLayout: (raw.banner_layout ?? raw.bannerLayout ?? "default") as SectionBannerLayout,
    startsAt: raw.starts_at ? String(raw.starts_at) : raw.startsAt ? String(raw.startsAt) : null,
    endsAt: raw.ends_at ? String(raw.ends_at) : raw.endsAt ? String(raw.endsAt) : null,
    createdAt: raw.created_at ? String(raw.created_at) : raw.createdAt ? String(raw.createdAt) : undefined,
    updatedAt: raw.updated_at ? String(raw.updated_at) : raw.updatedAt ? String(raw.updatedAt) : undefined,
  };
}

export function mapSectionSlides(rows: unknown): SectionSlide[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .map((r) => (r && typeof r === "object" ? mapSectionSlide(r as Record<string, unknown>) : null))
    .filter((s): s is SectionSlide => s !== null && Boolean(s.id && s.imageUrl));
}

export function mapSectionSettings(raw: Record<string, unknown>): SectionSliderSettings {
  const sectionId = (raw.section_id ?? raw.sectionId ?? "dept_jamuna_fish") as DepartmentSectionKey;
  const def = DEFAULT_SECTION_SETTINGS[sectionId] ?? DEFAULT_SECTION_SETTINGS.dept_jamuna_fish;
  return {
    sectionId,
    autoplay: raw.autoplay !== undefined ? Boolean(raw.autoplay) : def.autoplay,
    autoplaySeconds: Number(raw.autoplay_seconds ?? raw.autoplaySeconds ?? def.autoplaySeconds),
    showCounter: raw.show_counter !== undefined ? Boolean(raw.show_counter) : def.showCounter,
    showNavigation: raw.show_navigation !== undefined ? Boolean(raw.show_navigation) : def.showNavigation,
    showDots: raw.show_dots !== undefined ? Boolean(raw.show_dots) : def.showDots,
    updatedAt: raw.updated_at ? String(raw.updated_at) : raw.updatedAt ? String(raw.updatedAt) : undefined,
  };
}

/** Check if a section slide is currently live (active + within schedule). */
export function isSectionSlideLive(slide: SectionSlide, now = Date.now()): boolean {
  if (!slide.isActive) return false;
  if (slide.startsAt && new Date(slide.startsAt).getTime() > now) return false;
  if (slide.endsAt && new Date(slide.endsAt).getTime() < now) return false;
  return true;
}
