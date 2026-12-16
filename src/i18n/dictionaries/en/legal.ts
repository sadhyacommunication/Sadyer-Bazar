export const legalEn = {
  shared: {
    breadcrumbHome: "Home",
    tocTitle: "Table of Contents",
    printOrSave: "Print or Save",
    lastUpdatedLabel: "Last Updated: December 2026",
    versionCompliant: "Version: 3.0 (Compliant)",
    versionApproved: "Version: 3.0 (Approved)",
    dhakaOfficeLabel: "Dhaka Head Office:",
    dhakaOfficeValue: "House 90, Road 2, Block A, Niketan, Gulshan, Dhaka.",
    ruralHubLabel: "Rural Warehouse / Hub:",
    ruralHubValue: "Dhunot Sadar, Dhunot Bazar, Bogura.",
    hotlineLabel: "Hotline:",
    dailyHours: "(8:00 AM – 10:00 PM Daily)",
    whatsappLabel: "WhatsApp Support:",
    officialEmailLabel: "Official Email:",
  },
  privacy: {
    breadcrumb: "Privacy Policy",
    badge: "Bangladesh Digital Commerce & Data Protection Standard",
    title: "Sadhyer Bazar Privacy Policy",
    subtitle:
      "Our unwavering commitment to protecting your personal data. Learn transparently how we collect, use, and safeguard your information.",
    sidebarHotlineLabel: "Need Help? Hotline:",
    toc: [
      { id: "intro", title: "1. Introduction & Data Controller" },
      { id: "collection", title: "2. Information We Collect" },
      { id: "payment-security", title: "3. Payment & Card Data Security" },
      { id: "usage", title: "4. How We Use Your Information" },
      { id: "sharing", title: "5. Delivery & Third-Party Sharing" },
      { id: "storage", title: "6. Cookies & Browser Storage" },
      { id: "rights", title: "7. Your Rights & Control" },
      { id: "officer", title: "8. Data Protection Officer & Contact" },
    ],
    c1: {
      eyebrow: "Section 1",
      title: "1. Introduction & Data Controller",
      p1: "Sadhyer Bazar is a registered e-commerce and fresh food supply business delivering wild Jamuna river fish, heritage Bogura dairy, and pure rural farm staples directly to households.",
      p2BeforeLink: "This Privacy Policy applies equally to customers using our website (",
      p2AfterLink:
        "), mobile browsers, WhatsApp helpdesk, or phone hotline. We safeguard personal privacy in accordance with the applicable ICT, Digital Security, and Consumer Rights Protection laws of Bangladesh.",
    },
    c2: {
      eyebrow: "Section 2",
      title: "2. Information We Collect",
      intro:
        "To deliver fresh food accurately and reliably, we collect only the minimum necessary information:",
      piiTitle: "A. Personally Identifiable Information (PII):",
      piiItems: [
        "Customer full name",
        "Mobile phone number (essential for order confirmation, OTP, and doorstep delivery)",
        "Full delivery address (house/flat, road, area, thana, and district)",
        "Email address (optional, for sending digital invoices and receipts)",
        "Verified Village Source KYC (producer name, village/upazila/district, payout account, and NID front/back photos stored exclusively in a private Owner-only vault, never storing raw NID numbers, and purged after verification with only SHA-256 audit hashes retained)",
      ],
      orderTitle: "B. Order & Purchase Details:",
      orderItems: [
        "Ordered item list, pack weights, and custom fish cutting instructions",
        "Unique digital invoice code (e.g., SB-2610-XXXXXXXXXX)",
        "Selected payment method (Cash on Delivery, Bangla QR, bKash, Nagad, or Card)",
        "Payment reference or Transaction ID (TrxID)",
      ],
      techTitle: "C. Technical Security & Device Data:",
      techItems: [
        "IP address and browser session metadata (to defend against cyberattacks and brute-force abuse)",
        "Local browser storage (to preserve your basket across reloads and speed up order tracking)",
      ],
    },
    c3: {
      eyebrow: "Section 3 — Banking-Grade Security",
      title: "3. Payment & Card Data Security",
      alertTitle: "Important Payment Security Declaration (Zero Storage Policy)",
      alertBold:
        "Sadhyer Bazar NEVER stores your debit/credit card numbers, CVV/CVC security codes, expiry dates, or bKash/Nagad secret PINs.",
      alertDesc:
        "All online mobile financial transactions and Bangla QR payments are processed over encrypted HTTPS/TLS channels via Bangladesh Bank authorized payment channels (Bangla QR, bKash Tokenized Checkout, and Nagad DFS Gateway). Payment proof screenshots are stored in private access-controlled buckets, and Sadhyer Bazar retains only the payment status and transaction reference code.",
      codNote:
        "For Cash on Delivery (COD) orders, you pay cash directly to the delivery rider upon receiving your goods — no card or wallet credentials are required online.",
    },
    c4: {
      eyebrow: "Section 4",
      title: "4. How We Use Your Information",
      intro:
        "Collected data is used strictly for the following legitimate operational purposes:",
      items: [
        {
          lead: "Order Processing & Delivery:",
          body: "Harvesting from river/farms, preparing custom fish cuts, and delivering via cold-chain to your doorstep.",
        },
        {
          lead: "Weight & Quality Transparency:",
          body: "Sharing certified digital scale weights and dawn catch photos via WhatsApp or phone when requested.",
        },
        {
          lead: "Order Tracking Updates:",
          body: "Providing live delivery status updates by Order ID and contacting you regarding urgent delivery coordination.",
        },
        {
          lead: "Customer Support:",
          body: "Resolving questions, feedback, replacements, or refund requests promptly.",
        },
        {
          lead: "Fraud Prevention:",
          body: "Preventing fake orders, spam submissions, and abusive automated traffic.",
        },
      ],
    },
    c5: {
      eyebrow: "Section 5",
      title: "5. Delivery & Third-Party Sharing Policy",
      calloutLead: "Zero Data-Selling Guarantee:",
      calloutBody:
        "Sadhyer Bazar never sells, rents, or trades your phone number, name, or address to advertising networks, telemarketers, or data brokers.",
      intro:
        "We share only the minimum required delivery details with authorized partners strictly to fulfill your order:",
      items: [
        {
          lead: "Our In-House Delivery Riders:",
          body: "Who transport insulated cold-chain boxes directly to your door.",
        },
        {
          lead: "Authorized Logistics & Courier Partners:",
          body: "For nationwide deliveries outside Dhaka (recipient name, mobile number, and address).",
        },
        {
          lead: "Legal Obligations:",
          body: "Only when formally mandated in writing by a competent court or law enforcement authority in Bangladesh.",
        },
      ],
    },
    c6: {
      eyebrow: "Section 6",
      title: "6. Cookies & Browser Storage Policy",
      intro:
        "Our website uses minimal browser storage and functional cookies strictly for essential storefront features:",
      items: [
        "Preserving items in your shopping basket and your chosen language preference (English or Bangla) across page reloads.",
        "Helping you quickly view your recently placed order on the Order Tracking page.",
        "We do not deploy intrusive cross-site advertising or surveillance trackers.",
      ],
    },
    c7: {
      eyebrow: "Section 7",
      title: "7. Your Rights & Control",
      intro: "As a valued customer, you retain full control over your personal data:",
      rights: [
        {
          title: "1. Data Correction",
          desc: "If your address or phone number has an error, call or message our support desk for immediate correction.",
        },
        {
          title: "2. Deletion Request",
          desc: "You may email our official compliance desk anytime to request deletion of your personal contact records.",
        },
        {
          title: "3. Notification Control",
          desc: "You can opt out of promotional offers or batch announcements at any time.",
        },
        {
          title: "4. Transparency & Access",
          desc: "You have the full right to request an explanation of how your stored data is used.",
        },
      ],
    },
    c8: {
      eyebrow: "Section 8",
      title: "8. Data Protection Officer & Contact Information",
      intro:
        "For any privacy question, request, or grievance, please contact our designated compliance officer directly:",
      orgTitle: "Sadhyer Bazar — Data Protection & Compliance Cell",
      roleLabel: "Designation:",
      roleValue: "Data Protection & Grievance Redressal Officer",
    },
  },
  refund: {
    breadcrumb: "Refund & Return Policy",
    badge: "Consumer Rights Protection Act & Bangladesh Bank Refund Guidelines",
    title: "Sadhyer Bazar Refund & Return Policy",
    subtitle:
      "We are 100% committed to your satisfaction and consumer rights. Clear, hassle-free replacement or refund guidelines if quality or freshness ever falls short.",
    sidebarHotlineLabel: "Instant Refund Hotline:",
    toc: [
      { id: "promise", title: "1. Our 100% Satisfaction Promise" },
      { id: "eligibility", title: "2. Eligible Refund Reasons" },
      { id: "timeline", title: "3. Reporting Time Windows" },
      { id: "how-to", title: "4. 3-Step Claim Process" },
      { id: "methods", title: "5. Refund Channels & Timelines" },
      { id: "scale-refund", title: "6. Digital Scale Surplus Refund" },
      { id: "cancellation", title: "7. Order Cancellation Policy" },
      { id: "contact", title: "8. Grievance Redressal Officer" },
    ],
    c1: {
      eyebrow: "Section 1",
      title: "1. Our 100% Quality & Freshness Guarantee",
      p1: "Sadhyer Bazar is committed to delivering 100% pure, formalin-free, natural foods to your family table. Because fresh river fish, Bogura clay-pot Doi, Gawa Ghee, and free-range poultry are natural perishables, resolving any rare issue swiftly without customer hassle is our core business principle.",
      boxLead: "Our Ironclad Rule:",
      boxBeforeStrong1:
        "If any delivered item has a legitimate freshness or quality defect, we will without excuse either send a",
      boxStrong1: "free fresh replacement in the next batch",
      boxBetween: "or issue a",
      boxStrong2: "100% full refund",
      boxAfter: ".",
    },
    c2: {
      eyebrow: "Section 2",
      title: "2. Eligible Situations for Refund or Replacement",
      intro:
        "Customers are eligible for a full refund or free replacement under any of the following conditions:",
      items: [
        {
          title: "Freshness or Quality Issue",
          desc: "If fish or poultry shows any unusual odor or does not meet our freshness standard.",
        },
        {
          title: "Cold-Chain or Packaging Damage",
          desc: "If ice melts prematurely in transit or an earthen Doi pot / ghee jar breaks during delivery.",
        },
        {
          title: "Wrong Item Delivered",
          desc: "If the delivered fish species or pack size differs from what you ordered.",
        },
        {
          title: "River Catch Unavailability",
          desc: "If a pre-ordered wild river species is unavailable in the morning catch and you prefer not to substitute.",
        },
      ],
    },
    c3: {
      eyebrow: "Section 3 — Important",
      title: "3. Inspection & Reporting Time Windows",
      intro:
        "Because pure preservative-free foods are perishable, please notify us within the applicable window below:",
      colCategory: "Product Category",
      colWindow: "Reporting Window",
      colProof: "Required Proof",
      rows: [
        {
          category: "Fresh Jamuna River Fish & Deshi Poultry",
          window: "Within 2 to 4 hours of delivery",
          proof: "Clear photo or short unboxing video",
          tone: "rose",
        },
        {
          category: "Bogura Shahi Doi & Khirsa",
          window: "Within 4 hours of delivery",
          proof: "Photo of the clay pot condition",
          tone: "rose",
        },
        {
          category: "Gawa Ghee, Mustard Oil & Sundarbans Honey",
          window: "Within 24 hours of delivery",
          proof: "Photo of jar seal or packaging",
          tone: "amber",
        },
        {
          category: "Heritage Pulao & Red Rice",
          window: "Within 48 hours of delivery",
          proof: "Photo and bag details",
          tone: "emerald",
        },
      ],
    },
    c4: {
      eyebrow: "Section 4",
      title: "4. Easy 3-Step Claim Process",
      steps: [
        {
          badge: "Step 01",
          title: "Capture Photo or Video",
          desc: "Take a clear photo or short clip of the affected item immediately after opening the box.",
        },
        {
          badge: "Step 02",
          title: "Send via WhatsApp",
          desc: "Share the photo along with your Order ID on WhatsApp or call our customer care hotline.",
        },
        {
          badge: "Step 03",
          title: "Swift Resolution",
          desc: "Our support team verifies promptly and arranges your replacement or full refund.",
        },
      ],
      whatsappPrefill:
        "Hello Sadhyer Bazar, I need help with an issue in my order. Order Code: ",
      whatsappBtnPrefix: "Report Immediately on WhatsApp",
    },
    c5: {
      eyebrow: "Section 5 — Bangladesh Bank & Gateway Compliance",
      title: "5. Refund Channels & Settlement Timelines",
      intro:
        "Approved refunds are always returned through the original payment method used for the order:",
      channels: [
        {
          title: "1. bKash & Nagad Mobile Banking (MFS)",
          eta: "3 to 5 Business Days",
          desc: "Payments made via bKash or Nagad are reversed directly back to the customer's original mobile wallet after approval.",
          tone: "pink",
        },
        {
          title: "2. Bangla QR & Bank Transfers",
          eta: "3 to 7 Business Days",
          desc: "Payments completed via Bangla QR or banking apps are refunded back to the verified sender MFS or bank account upon approval.",
          tone: "blue",
        },
        {
          title: "3. Cash on Delivery (COD)",
          eta: "1 to 3 Business Days",
          desc: "Approved refunds for COD orders are sent directly via bKash/Nagad transfer or bank transfer to your designated account.",
          tone: "emerald",
        },
      ],
    },
    c6: {
      eyebrow: "Section 6",
      title: "6. Digital Scale Surplus Refund",
      body: "If you paid in advance based on an estimated whole-fish weight and the actual harvested fish weighs slightly less on our certified digital scale, the surplus amount is automatically deducted from any due balance or refunded directly via bKash/Nagad.",
    },
    c7: {
      eyebrow: "Section 7",
      title: "7. Order Cancellation Policy",
      rules: [
        {
          lead: "Before Sourcing & Cutting:",
          body: "You may cancel your order for a 100% refund by calling our hotline before dawn sourcing and cutting begin (before 6:00 AM on harvest day).",
        },
        {
          lead: "After Custom Cutting & Ice-Box Sealing:",
          body: "Due to food hygiene and perishability, once wild river fish has been custom-cut to your specifications and sealed in an insulated ice box, the order can no longer be cancelled.",
        },
      ],
    },
    c8: {
      eyebrow: "Section 8",
      title: "8. Grievance Redressal Officer & Contact",
      intro:
        "Our dedicated Customer Relations & Refund Cell is always ready to assist you:",
      orgTitle: "Sadhyer Bazar — Customer Relations & Refund Cell",
      refundEmailLabel: "Official Refund Email:",
    },
  },
  terms: {
    breadcrumb: "Terms & Conditions",
    badge: "Bangladesh Digital Commerce & Verified Marketplace Standard",
    title: "Sadhyer Bazar Terms & Conditions",
    subtitle:
      "Legal terms governing storefront use, fresh river fish pre-orders, digital scale adjustments, cold-chain delivery, and refund protections.",
    sidebarHotlineLabel: "Help & Customer Care:",
    toc: [
      { id: "intro", title: "1. Introduction & Acceptance" },
      { id: "products", title: "2. Product Nature & Wild Catch" },
      { id: "scale", title: "3. Digital Scale Weight Policy" },
      { id: "pricing", title: "4. Pricing & Payment Terms" },
      { id: "delivery", title: "5. Confirmation & Delivery" },
      { id: "cancellation", title: "6. Cancellation & Refunds" },
      { id: "ip", title: "7. Intellectual Property" },
      { id: "liability", title: "8. Limitation of Liability" },
      { id: "law", title: "9. Governing Law & Disputes" },
      { id: "contact", title: "10. Merchant Contact Details" },
    ],
    c1: {
      eyebrow: "Section 1",
      title: "1. Introduction & Acceptance of Terms",
      p1BeforeLink:
        "Sadhyer Bazar is a registered online agricultural produce and fresh food platform in Bangladesh. By placing an order through our website (",
      p1AfterLink:
        "), phone hotline, or WhatsApp care desk, you agree to be bound by all clauses of these Terms & Conditions.",
      p2: 'These terms are drafted in compliance with the Ministry of Commerce "Digital Commerce Management Guidelines 2021", the Consumer Rights Protection Act 2009, and applicable ICT laws of Bangladesh.',
    },
    c2: {
      eyebrow: "Section 2",
      title: "2. Product Nature, Wild River Catch & Purity",
      intro:
        "Most products offered on Sadhyer Bazar are natural, perishable foods (such as wild Jamuna river fish, fresh Bogura Doi, traditional Gawa Ghee, and free-range Chalan Beel poultry).",
      card1Title: "A. 100% Chemical & Formalin-Free Guarantee:",
      card1Body:
        "All fish and dairy products are completely free from formalin or chemical preservatives, chilled immediately in food-grade ice from the river or farm.",
      card2Title: "B. Natural Wild River Catch Variability:",
      card2Body:
        "Wild river fish depends on river currents and dawn harvests rather than artificial farming. If a specific wild species is unavailable on harvest morning, Sadhyer Bazar immediately informs the customer by phone to offer a fresh alternative or a full refund of any advance.",
    },
    c3: {
      eyebrow: "Section 3 — Weight Transparency",
      title: "3. Digital Scale & Natural Weight Variance Policy",
      boxTitle: "Natural Weight Policy for Whole Fish & Poultry",
      boxP1:
        "Because whole wild river fish and village chickens grow naturally, an individual catch may weigh slightly more or less than the booked estimate.",
      boxP2:
        "Sadhyer Bazar weighs every order on certified digital scales before and after cutting and adjusts the final digital invoice proportionally (+ or - BDT).",
      bullets: [
        "If the actual harvested fish weighs slightly above the booked tier, the proportional difference is added at the listed per-kg rate.",
        "If the fish weighs slightly below the booked tier, the exact difference is automatically deducted from your invoice.",
        "Natural weight reduction from scaling, gutting, and custom cutting is standard across all fresh seafood processing.",
      ],
    },
    c4: {
      eyebrow: "Section 4 — Pricing & Payments",
      title: "4. Pricing, Currency & Payment Terms",
      intro:
        "All product prices displayed on this storefront are denominated in Bangladeshi Taka (BDT ৳).",
      boxTitle: "Authorized Payment Channels & Card Data Protection",
      boxP1:
        "Customers may pay via Cash on Delivery (COD — where eligible for non-perishable items), Bangla QR (bKash, Nagad, Upay, and banking apps), or authorized online merchant gateways (bKash Tokenized PGW and Nagad DFS). Perishable categories and pre-order batches may require advance or full payment prior to harvest.",
      boxP2:
        "Sadhyer Bazar never stores customer card numbers, CVV/CVC security codes, or mobile wallet PINs.",
      preorderNote:
        "For special pre-order wild river fish batches, a partial advance (e.g., 20%–50%) may be requested where applicable, with the remainder payable via Cash on Delivery.",
    },
    c5: {
      eyebrow: "Section 5",
      title: "5. Order Confirmation & Cold-Chain Delivery Policy",
      items: [
        {
          lead: "Dhaka Metropolitan Delivery:",
          body: "Delivered within 24 to 36 hours of order confirmation in designated slots via our own insulated cold-chain riders.",
        },
        {
          lead: "Outside Dhaka District Delivery:",
          body: "Dispatched within 48 to 72 hours using sealed thermocool ice boxes and trusted cold-chain logistics partners.",
        },
        {
          lead: "Delivery Fees:",
          body: "{insideFee} inside Dhaka City and {outsideFee} outside Dhaka (FREE when your order reaches the free-delivery threshold).",
        },
        {
          lead: "Inspection Upon Arrival:",
          body: "We kindly encourage inspecting packaging integrity and freshness in the presence of our delivery rider.",
        },
      ],
    },
    c6: {
      eyebrow: "Section 6 — Consumer Protection",
      title: "6. Cancellation, Return & Refund Policy",
      cancelTitle: "A. Cancellation",
      cancelBody:
        "Orders may be cancelled by calling our hotline before dawn fish sourcing and cutting start. Once fish has been custom-cut and sealed in ice boxes, cancellation is no longer possible.",
      returnTitle: "B. Return & Quality Claims",
      returnBody:
        "Because fresh foods are perishable, please submit a quality claim directly via your Order Tracking page (within the category reporting window of 2 to 48 hours of delivery) or share photo/video evidence on WhatsApp. Verified Village Source payouts remain held during complaint review until resolution.",
      settleLead: "C. Refund Settlement Timeline:",
      settleBody:
        "Once verified, you may choose a free replacement in the next batch or receive a full refund within 3 to 7 business days back to your original payment method.",
    },
    c7: {
      eyebrow: "Section 7",
      title: "7. Intellectual Property & Site Conduct",
      body: "All logos, product photography, text, graphics, and trademarks on Sadhyer Bazar are proprietary intellectual property. Verified Village Sources listed on Sadhyer Bazar must route all orders, payments, and customer communications exclusively through Sadhyer Bazar — bypassing the platform for direct off-platform selling or sharing unauthorized contact details in listings results in immediate suspension.",
    },
    c8: {
      eyebrow: "Section 8",
      title: "8. Limitation of Liability & Force Majeure",
      body: "If deliveries are delayed due to severe river storms, natural disasters, extreme weather, or nationwide transport disruptions, Sadhyer Bazar will notify customers promptly. While not liable for indirect losses during force majeure events, we always guarantee rescheduling or a full refund of paid amounts.",
    },
    c9: {
      eyebrow: "Section 9",
      title: "9. Governing Law & Dispute Resolution",
      body: "These Terms & Conditions are governed by the laws of the People's Republic of Bangladesh. Both parties agree to first seek amicable resolution through direct dialogue; any unresolved dispute falls under the jurisdiction of the courts of Dhaka, Bangladesh.",
    },
    c10: {
      eyebrow: "Section 10",
      title: "10. Merchant Information & Legal Contact",
      intro:
        "For legal notices, terms inquiries, or formal grievances, please contact us directly:",
      orgTitle: "Sadhyer Bazar — Legal & Compliance Department",
    },
  },
} as const;
