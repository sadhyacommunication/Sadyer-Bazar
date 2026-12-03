import type { Locale } from "./config";

interface ErrorRule {
  match: RegExp;
  en: string;
  bn: string;
}

const ERROR_RULES: ErrorRule[] = [
  // Zod validation messages (checkout, tracking, contact)
  {
    match: /product id is required/i,
    en: "Product ID is required.",
    bn: "পণ্যের আইডি প্রয়োজন।",
  },
  {
    match: /variant id is required/i,
    en: "Variant ID is required.",
    bn: "পণ্যের ওজন বা ভ্যারিয়েন্ট নির্বাচন করুন।",
  },
  {
    match: /quantity must be at least 1/i,
    en: "Quantity must be at least 1.",
    bn: "পরিমাণ কমপক্ষে ১ হতে হবে।",
  },
  {
    match: /maximum 50 units per item/i,
    en: "Maximum 50 units allowed per item.",
    bn: "প্রতিটি পণ্যে সর্বোচ্চ ৫০টি ইউনিট অর্ডার করা যাবে।",
  },
  {
    match: /enter your full name|name must be at least 2 characters/i,
    en: "Please enter your full name (at least 2 characters).",
    bn: "অনুগ্রহ করে আপনার পূর্ণ নাম লিখুন (কমপক্ষে ২ অক্ষর)।",
  },
  {
    match: /name is too long/i,
    en: "Name is too long.",
    bn: "নামটি অনেক বেশি বড় হয়ে গেছে।",
  },
  {
    match: /valid 11-digit bangladeshi mobile number/i,
    en: "Please enter a valid 11-digit Bangladeshi mobile number (e.g., 01713477780).",
    bn: "অনুগ্রহ করে সঠিক ১১ সংখ্যার বাংলাদেশি মোবাইল নম্বর দিন (যেমন: ০১৭১৩৪৭৭৭৮০)।",
  },
  {
    match: /district\s*\/?\s*area|district or area/i,
    en: "Please select or enter your District / Area.",
    bn: "অনুগ্রহ করে আপনার জেলা বা এলাকা উল্লেখ করুন।",
  },
  {
    match: /full (?:street\/house )?delivery address/i,
    en: "Please provide your full street/house delivery address (at least 8 characters).",
    bn: "অনুগ্রহ করে বাসা, রোড ও এলাকাসহ পূর্ণাঙ্গ ডেলিভারি ঠিকানা লিখুন।",
  },
  {
    match: /address is too long/i,
    en: "Address is too long.",
    bn: "ঠিকানাটি অনেক বেশি বড় হয়ে গেছে।",
  },
  {
    match: /your (?:cart|basket) is empty/i,
    en: "Your basket is empty. Please add products first.",
    bn: "আপনার ঝুড়ি খালি আছে। অনুগ্রহ করে আগে পণ্য যোগ করুন।",
  },
  {
    match: /too many items in your basket/i,
    en: "Too many items in your basket (maximum 30 items).",
    bn: "ঝুড়িতে অনেক বেশি পণ্য রয়েছে (সর্বোচ্চ ৩০টি আইটেম)।",
  },
  {
    match: /bot detected/i,
    en: "Automated submission blocked. Please try again normally.",
    bn: "স্বয়ংক্রিয় সাবমিশন ব্লক করা হয়েছে। অনুগ্রহ করে স্বাভাবিকভাবে চেষ্টা করুন।",
  },
  {
    match: /invalid order id format/i,
    en: "Invalid Order ID format (Expected: SB-YYMM-XXXXXXXXXX).",
    bn: "অর্ডার আইডির ফরম্যাট সঠিক নয় (সঠিক ফরম্যাট: SB-YYMM-XXXXXXXXXX)।",
  },
  {
    match: /last 4 digits of your mobile number/i,
    en: "Please enter the last 4 digits of your mobile number.",
    bn: "অনুগ্রহ করে আপনার মোবাইল নম্বরের শেষ ৪টি সংখ্যা লিখুন।",
  },
  {
    match: /no order found matching/i,
    en: "No order found matching that Order ID and mobile number (last 4 digits).",
    bn: "এই অর্ডার আইডি এবং মোবাইল নম্বরের শেষ ৪ সংখ্যার সাথে কোনো অর্ডার পাওয়া যায়নি।",
  },
  {
    match: /invalid email address/i,
    en: "Please enter a valid email address.",
    bn: "অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা দিন।",
  },
  {
    match: /subject is required/i,
    en: "Please enter a subject.",
    bn: "অনুগ্রহ করে বার্তার বিষয় লিখুন।",
  },
  {
    match: /message must be at least 5 characters/i,
    en: "Message must be at least 5 characters.",
    bn: "বার্তা কমপক্ষে ৫ অক্ষরের হতে হবে।",
  },
  // Edge API & RPC errors
  {
    match: /turnstile|security verification|captcha/i,
    en: "Please complete the security verification and try again.",
    bn: "অনুগ্রহ করে নিরাপত্তা যাচাইকরণ সম্পন্ন করে আবার চেষ্টা করুন।",
  },
  {
    match: /rate limit|too many (?:order )?requests/i,
    en: "Too many requests in a short window. Please wait a moment and try again.",
    bn: "অল্প সময়ে অনেক বেশি অনুরোধ পাঠানো হয়েছে। কিছুক্ষণ অপেক্ষা করে আবার চেষ্টা করুন।",
  },
  {
    match: /out of stock|insufficient stock|not enough stock/i,
    en: "One or more selected items are currently out of stock or exceed available quantity.",
    bn: "নির্বাচিত এক বা একাধিক পণ্যের পর্যাপ্ত স্টক বর্তমানে নেই।",
  },
  {
    match: /preorder batch.*full|batch capacity/i,
    en: "This pre-order batch has reached full capacity. Please check back for the next batch.",
    bn: "এই প্রি-অর্ডার ব্যাচের কোটা পূর্ণ হয়ে গেছে। পরবর্তী ব্যাচের জন্য অপেক্ষা করুন।",
  },
  {
    match: /invalid coupon|coupon.*expired|coupon.*not found/i,
    en: "This promo code is invalid or expired.",
    bn: "এই প্রোমো কোডটি সঠিক নয় অথবা মেয়াদ শেষ হয়ে গেছে।",
  },
  {
    match: /minimum order/i,
    en: "Your basket subtotal does not meet the minimum order amount for this promo code.",
    bn: "এই প্রোমো কোডের ন্যূনতম অর্ডার পরিমাণ পূর্ণ হয়নি।",
  },
  {
    match: /duplicate.*trx|trxid.*already|already used/i,
    en: "This Transaction ID has already been used for another order.",
    bn: "এই Transaction ID (TrxID) ইতিমধ্যেই অন্য একটি অর্ডারে ব্যবহৃত হয়েছে।",
  },
  {
    match: /service temporarily unavailable|service_unavailable|upstream_error/i,
    en: "Online payment gateway is temporarily unavailable. Please select Cash on Delivery to confirm your order immediately.",
    bn: "অনলাইন পেমেন্ট গেটওয়ে সাময়িকভাবে অনুপলব্ধ। অনুগ্রহ করে 'ক্যাশ অন ডেলিভারি' সিলেক্ট করে তাৎক্ষণিকভাবে আপনার অর্ডার নিশ্চিত করুন।",
  },
  {
    match: /network|failed to fetch|timed out|timeout/i,
    en: "Network connection interrupted. Please check your internet connection and try again.",
    bn: "ইন্টারনেট সংযোগে সমস্যা হয়েছে। অনুগ্রহ করে সংযোগ যাচাই করে আবার চেষ্টা করুন।",
  },
  {
    match: /check your (?:order|checkout) details|validation_failed/i,
    en: "Please check your order details and try again.",
    bn: "অনুগ্রহ করে আপনার অর্ডারের তথ্যগুলো যাচাই করে আবার চেষ্টা করুন।",
  },
];

/**
 * Translates known Zod, Edge API, or Postgres RPC error strings into the active
 * storefront locale without mutating canonical backend error responses.
 */
export function localizeError(
  rawMessage: string | null | undefined,
  locale: Locale,
  fallback?: string
): string {
  const msg = (rawMessage ?? "").trim();
  if (!msg) {
    return (
      fallback ??
      (locale === "bn"
        ? "একটি সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।"
        : "Something went wrong. Please try again.")
    );
  }

  for (const rule of ERROR_RULES) {
    if (rule.match.test(msg)) {
      return locale === "bn" ? rule.bn : rule.en;
    }
  }

  // Prevent raw Bangla errors from leaking into English UI if a fallback exists
  if (locale === "en" && /[\u0980-\u09FF]/.test(msg)) {
    return fallback ?? "Could not complete your request. Please try again.";
  }

  return msg;
}
