export const checkoutEn = {
  empty: {
    title: "Your Basket is Empty",
    subtitle:
      "Add fresh Jamuna River fish, Sirajganj Gawa Ghee, or Bogura Shahi Doi to your basket to proceed with 1-Click Checkout.",
    cta: "Explore Fresh Products",
  },
  header: {
    backToShop: "Continue Shopping",
    title: "1-Click Express Checkout",
    subtitle:
      "No account or password required. Enter your Name, Phone & Full Address to confirm your order immediately.",
  },
  step1: {
    title: "Select Home Delivery Area",
    freeOverPrefix: "Free over",
    insideTitle: "Inside Dhaka City",
    insideDesc: "Express Chilled Home Delivery",
    outsideTitle: "Outside Dhaka (Nationwide)",
    outsideDesc: "Insulated Thermal Box Delivery",
    defaultInsideDistrict: "Dhaka City",
    defaultOutsideDistrict: "Outside Dhaka",
  },
  step2: {
    title: "Delivery Recipient Information",
    nameLabel: "Your Full Name *",
    namePlaceholder: "e.g., Tanvir Ahmed",
    phoneLabel: "Mobile Number (11 Digits) *",
    phonePlaceholder: "e.g., 01713477780",
    districtLabel: "District / Area *",
    districtInsidePlaceholder: "e.g., Dhanmondi / Uttara / Mirpur, Dhaka",
    districtOutsidePlaceholder:
      "e.g., Bogura Sadar / Chattogram / Rajshahi / Sylhet",
    addressLabel:
      "Full Home Delivery Address (House, Road, Block, Landmark) *",
    addressPlaceholder:
      "Enter your complete address so our rider can deliver smoothly...",
    noteLabel: "Special Note for Fish Cutting / Delivery Time (Optional)",
    notePlaceholder:
      "e.g., Please call before arriving, cut fish medium size...",
  },
  step3: {
    title: "Select Payment Method",
    codStatusBadge: "Cash on Delivery Active",
    qrStatusBadge: "Bangla QR Active",
    codPill: "COD • Active",
    codTitle: "Cash on Delivery",
    codHighlight: "Pay after inspecting your items",
    codDesc: "No advance payment required (Zero Cash Hassle)",
    qrPill: "Scan & Pay • Active",
    qrTitle: "Bangla QR",
    qrHighlight: "bKash, Nagad, Cards & Bank Apps",
    qrDesc: "Scan the QR code to pay directly and enter your TrxID",
    holdNotice: "Automated Online Gateways (Temporarily On Hold):",
    holdBadge: "On Hold",
    holdStatus: "On Hold",
    holdGateways: {
      bkash: "bKash Gateway",
      nagad: "Nagad Gateway",
      sslcommerz: "SSLCommerz Cards",
    },
    codAssuranceLabel: "Safe Cash on Delivery:",
    codAssuranceText:
      "Order with complete confidence and zero advance payment. Inspect the freshness at your doorstep and pay the rider directly.",
    qrPanel: {
      badge: "Official Bangla QR",
      merchantPrefix: "Merchant:",
      heading: "Scan from any mobile wallet or banking app to pay",
      totalBillLabel: "Total Payable Bill",
      supportedApps: "bKash • Nagad • Upay • Visa / Mastercard • Bank Apps",
      downloadQr: "Download QR Image",
      stepsHeading: "Complete payment in 3 simple steps:",
      step1Title: "Open App & Scan:",
      step1BodyPrefix:
        "Open bKash, Nagad, or your banking app (CityTouch, CellFin, EBL, etc.), choose",
      step1ScanQuote: '"Scan QR"',
      step1BodySuffix:
        "and scan this code (on mobile, download the QR above and scan from your gallery).",
      step2Title: "Enter Amount:",
      step2BodyPrefix: "Enter the exact payable amount",
      step2BodySuffix: "and confirm with your PIN.",
      step3Title: "Submit TrxID & Sender Details:",
      step3BodyPrefix: "Enter the",
      step3TrxBold: "Transaction ID (TrxID)",
      step3BodySuffix:
        "and sender account number below to confirm your order.",
      formTitle: "Customer Payment Details",
      channelLabel: "Payment Channel *",
      channels: {
        bkash: "bKash",
        nagad: "Nagad",
        card_bank: "Visa / Mastercard / Bank App",
        upay: "Upay",
        other: "Other",
      },
      senderLabel: "Sender Number / Account *",
      useOrderPhone: "Use order mobile number",
      senderPlaceholder: "e.g., 017XXXXXXXX",
      trxLabel: "Transaction ID (TrxID) *",
      trxPlaceholder:
        "e.g., BL8291X0KP (from your bKash/Nagad SMS or bank statement)",
      trxWarning:
        "Important: Please enter an authentic TrxID. Reusing the same TrxID across multiple orders is automatically blocked.",
      proofLabel: "Payment Proof Screenshot (Optional)",
      uploadProof: "Upload Screenshot",
      changeProof: "Change Screenshot",
      compressingProof: "Securing and optimizing image...",
      proofAttached: "Screenshot Attached",
    },
  },
  summary: {
    headingPrefix: "Order Summary",
    itemsWord: "Items",
    promoHeading: "Have a Promo / Discount Code?",
    promoPlaceholder: "e.g. SADHYER100 or FAMILYBOX8",
    applyBtn: "Apply",
    minPrefix: "Min",
    promoAppliedPrefix: "Promo",
    promoAppliedSuffix: "Applied",
    removeBtn: "Remove",
    productsSubtotal: "Products Subtotal",
    promoDiscount: "Promo Discount",
    homeDelivery: "Home Delivery",
    insideDhakaShort: "Inside Dhaka",
    outsideDhakaShort: "Outside Dhaka",
    free: "FREE",
    totalPayable: "Total Payable Bill",
    qrBillLabel: "Payable via Bangla QR:",
    qrVerificationLabel: "Payment Verification:",
    qrVerificationPending: "Pending Admin Review",
    payNowVia: "Pay Now via",
    bkashMerchant: "bKash Merchant",
    nagadMerchant: "Nagad Merchant",
    dueOnDelivery: "Due on Home Delivery:",
    submittingBtn: "Securing Order on Server...",
    confirmCodPrefix: "Confirm 1-Click Order",
    confirmQrPrefix: "Confirm Order with Payment Proof",
    payOnlinePrefix: "Pay",
    payOnlineVia: "via",
    trustZeroClient:
      "Zero-Client-Trust Server Price & Coupon Verification Active",
    trustCod:
      "100% Secure Cash on Delivery • Inspect freshness at delivery before paying",
    trustQr:
      "Bangla QR Payment • Verified directly against our merchant statement",
    trustGateway:
      "Official bKash & Nagad Merchant Server-to-Server Verification",
  },
  gatewayModal: {
    bkashTitle: "Redirecting to Official bKash Payment Gateway...",
    nagadTitle: "Redirecting to Official Nagad Payment Gateway...",
    bodyPrefix: "Please wait while we securely transfer you to the official",
    bodySuffix: "merchant payment page.",
    badge: "Zero-Client-Trust Server-to-Server Payment",
  },
  errors: {
    invalidImageFile: "Please upload an image file (JPG, PNG, or WebP).",
    imageTooLarge: "Image file size must be under 10 MB.",
    imageLoadFailed:
      "Could not load the selected image. Please choose another file.",
    emptyCart: "Your basket is empty. Please add products first.",
    rateLimited:
      "Too many order requests in a short window. Please wait a moment and try again.",
    rapidCheckout:
      "Automated rapid checkout detected. Please take a moment to verify your order details before confirming.",
    turnstileRequired:
      "Please complete the Cloudflare security verification before placing your order.",
    qrSenderRequired:
      "Please enter the mobile number or account you paid from (Sender Number/Account).",
    qrTrxRequired:
      "Please enter the Transaction ID (TrxID) from your completed payment.",
    qrTrxTooShort:
      "Please enter a valid Transaction ID (at least 4 characters).",
    promoAppliedToast: 'Promo "{code}" applied! You saved {amount}!',
    promoMinOrder:
      'Promo "{code}" requires a minimum order of {min} (Current subtotal: {current}).',
    promoInvalid: 'Promo code "{code}" is invalid or expired.',
    bkashSessionFailed: "Could not start the bKash merchant payment session.",
    bkashFallbackToast:
      "Could not connect to bKash gateway. You can complete payment from your Order Tracking page.",
    nagadSessionFailed: "Could not start the Nagad merchant payment session.",
    nagadFallbackToast:
      "Could not connect to Nagad gateway. You can complete payment from your Order Tracking page.",
    qrSubmittedToast:
      "Payment details received! Our team will verify your statement and confirm your order shortly.",
    genericSubmitError:
      "Could not process your order. Please check your details and try again.",
  },
} as const;
