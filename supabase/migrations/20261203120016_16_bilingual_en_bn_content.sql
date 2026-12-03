-- =============================================================================
-- MIGRATION 16/16 -- COMPLETE BILINGUAL (EN / BN) DATABASE & CMS CONTENT
--
-- What this adds (100% idempotent, backward compatible with Migrations 01-15):
--   1. categories        : description_bn, badge_text_bn
--   2. products          : short_description_bn, description_bn, origin_source_bn,
--                          expected_delivery_date_bn, cutting_options_bn,
--                          nutrition_highlights_bn, seo_title_bn, seo_description_bn
--   3. product_variants  : label_bn
--   4. hero_slides       : title_en, subtitle_en, badge_text_en, cta_text_en,
--                          image_alt_en, image_url_en (optional)
--   5. hero_settings     : headline_en, subheadline_en, guarantee_text_en, trust_items_en
--   6. preorder_settings : badge_text_bn, headline_bn, subheadline_bn,
--                          expected_delivery_date_bn, dispatch_location_bn,
--                          closed_message_en, banner_alert_en
--   7. section_slides    : image_alt_en, image_url_en (optional), origin_location_bn,
--                          highlights_bn, pairing_tip_text_bn,
--                          pairing_target_label_bn, cta_text_bn
--   8. Updates Hero, Pre-Order & Section CMS audited RPCs + seed defaults with
--      authentic English and Bangla content while preserving all security locks.
-- =============================================================================
BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Catalogue Tables: categories, products, product_variants
-- -----------------------------------------------------------------------------
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS description_bn TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS badge_text_bn  TEXT NOT NULL DEFAULT '';

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS short_description_bn      TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS description_bn            TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS origin_source_bn          TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS expected_delivery_date_bn TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS cutting_options_bn        JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS nutrition_highlights_bn   JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS seo_title_bn              TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS seo_description_bn        TEXT NOT NULL DEFAULT '';

ALTER TABLE public.product_variants
  ADD COLUMN IF NOT EXISTS label_bn TEXT NOT NULL DEFAULT '';

-- -----------------------------------------------------------------------------
-- 2. Hero Banner CMS Tables: hero_slides, hero_settings
-- -----------------------------------------------------------------------------
ALTER TABLE public.hero_slides
  ADD COLUMN IF NOT EXISTS title_en      TEXT NOT NULL DEFAULT '' CHECK (char_length(title_en) <= 140),
  ADD COLUMN IF NOT EXISTS subtitle_en   TEXT NOT NULL DEFAULT '' CHECK (char_length(subtitle_en) <= 240),
  ADD COLUMN IF NOT EXISTS badge_text_en TEXT NOT NULL DEFAULT '' CHECK (char_length(badge_text_en) <= 80),
  ADD COLUMN IF NOT EXISTS cta_text_en   TEXT NOT NULL DEFAULT '' CHECK (char_length(cta_text_en) <= 60),
  ADD COLUMN IF NOT EXISTS image_alt_en  TEXT NOT NULL DEFAULT '' CHECK (char_length(image_alt_en) <= 220),
  ADD COLUMN IF NOT EXISTS image_url_en  TEXT NOT NULL DEFAULT '' CHECK (image_url_en = '' OR public.sb_hero_valid_image(image_url_en));

ALTER TABLE public.hero_settings
  ADD COLUMN IF NOT EXISTS headline_en       TEXT NOT NULL DEFAULT '' CHECK (char_length(headline_en) <= 180),
  ADD COLUMN IF NOT EXISTS subheadline_en    TEXT NOT NULL DEFAULT '' CHECK (char_length(subheadline_en) <= 260),
  ADD COLUMN IF NOT EXISTS guarantee_text_en TEXT NOT NULL DEFAULT '' CHECK (char_length(guarantee_text_en) <= 80),
  ADD COLUMN IF NOT EXISTS trust_items_en    JSONB NOT NULL DEFAULT '[]'::jsonb
                                             CHECK (jsonb_typeof(trust_items_en) = 'array' AND jsonb_array_length(trust_items_en) <= 6);

-- Update hero JSON helper
CREATE OR REPLACE FUNCTION public._sb_hero_slide_json(s public.hero_slides)
RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object(
    'id', s.id, 'sortOrder', s.sort_order, 'isActive', s.is_active,
    'imageUrl', s.image_url, 'imageUrlEn', s.image_url_en,
    'imageAlt', s.image_alt, 'imageAltEn', s.image_alt_en,
    'imagePosition', s.image_position,
    'badgeText', s.badge_text, 'badgeTextEn', s.badge_text_en,
    'badgeIcon', s.badge_icon,
    'title', s.title, 'titleEn', s.title_en,
    'subtitle', s.subtitle, 'subtitleEn', s.subtitle_en,
    'ctaText', s.cta_text, 'ctaTextEn', s.cta_text_en,
    'ctaLink', s.cta_link,
    'startsAt', s.starts_at, 'endsAt', s.ends_at, 'updatedAt', s.updated_at)
$$;

-- Update hero orphan check to account for image_url_en as well
CREATE OR REPLACE FUNCTION public._sb_hero_orphan(p_url text)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN p_url IS NOT NULL
     AND p_url LIKE '%/storage/v1/object/public/site-media/%'
     AND NOT EXISTS (SELECT 1 FROM public.hero_slides WHERE image_url = p_url OR image_url_en = p_url)
     AND NOT EXISTS (SELECT 1 FROM public.section_slides WHERE image_url = p_url)
    THEN p_url END
$$;

-- Update hero default seeder with full authentic EN & BN copy
CREATE OR REPLACE FUNCTION public._sb_hero_seed_defaults()
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM public.hero_slides;
  INSERT INTO public.hero_slides
    (sort_order, image_url, image_url_en, image_alt, image_alt_en, image_position,
     badge_text, badge_text_en, badge_icon,
     title, title_en, subtitle, subtitle_en, cta_text, cta_text_en, cta_link)
  VALUES
    (1, '/images/banners/hero-jamuna-river-dawn.jpg', '',
        'যমুনা নদীর ভোরবেলার তাজা মাছ — সাধ্যের বাজার',
        'Fresh dawn catch wild Jamuna River fish — Sadhyer Bazar', 'center',
        'যমুনার মোহনা থেকে সরাসরি', 'Direct from Jamuna River Basin', 'fish',
        'ভোরবেলা ধরা যমুনার তাজা নদীর মাছ',
        'Dawn-Caught Wild Fresh Jamuna River Fish',
        'ফরমালিন ও রাসায়নিকমুক্ত • নদী থেকে সরাসরি কোল্ড-চেইনে আপনার ঘরে',
        '100% formalin & chemical free • Delivered fresh from river to your doorstep',
        'তাজা মাছ প্রি-অর্ডার করুন', 'Pre-Order Fresh Fish', '/pre-orders'),
    (2, '/images/banners/hero-gawa-ghee-bogura-doi.jpg', '',
        'সিরাজগঞ্জের খাঁটি গাওয়া ঘি ও বগুড়ার শাহী দই — সাধ্যের বাজার',
        'Sirajganj Pure Gawa Ghee and Authentic Bogura Shahi Doi — Sadhyer Bazar', 'center',
        'শতভাগ খাঁটি দুগ্ধজাত ঐতিহ্য', '100% Pure Artisanal Dairy Heritage', 'award',
        'সিরাজগঞ্জের গাওয়া ঘি ও বগুড়ার শাহী দই',
        'Sirajganj Pure Gawa Ghee & Bogura Shahi Doi',
        'কোনো প্রিজারভেটিভ বা ডালডা ছাড়া ঐতিহ্যবাহী গ্রাম্য মাটির স্বাদ',
        'Authentic clay-pot Bogura Doi & wood-fired granular Ghee with zero preservatives',
        'ঘি ও দই সংগ্রহ করুন', 'Shop Ghee & Doi', '/shop?category=ghee-and-dairy'),
    (3, '/images/banners/hero-village-deshi-poultry.jpg', '',
        'গ্রামের মুক্ত চারণভূমির দেশি মুরগি ও হাঁসের ডিম — সাধ্যের বাজার',
        'Village free-range Deshi chicken, duck and eggs — Sadhyer Bazar', 'center',
        'উন্মুক্ত চারণভূমির প্রাকৃতিক খামার', 'Free-Range Village Homestead Poultry', 'flame',
        'গ্রামের মুক্ত খামারের দেশি মুরগি ও ডিম',
        'Village Free-Range Deshi Chicken & Eggs',
        'কৃত্রিম ফিড ও অ্যান্টিবায়োটিকমুক্ত স্বাস্থ্যকর প্রাকৃতিক পুষ্টি',
        'Naturally foraged poultry & golden-yolk eggs with zero antibiotics or broiler feed',
        'দেশি মুরগি ও ডিম দেখুন', 'Shop Deshi Poultry', '/shop?category=deshi-meat-poultry'),
    (4, '/images/banners/hero-heritage-golden-rice.jpg', '',
        'দিনাজপুরের কাটারিভোগ ও ঐতিহ্যবাহী লাল চাল — সাধ্যের বাজার',
        'Dinajpur Kataribhog, aged Basmati and full-fiber red rice — Sadhyer Bazar', 'center',
        'অকৃত্রিম গ্রাম্য পুষ্টি ও সুবাস', 'Pure Heritage Grains & Natural Aroma', 'wheat',
        'দিনাজপুরের কাটারিভোগ ও সুগন্ধি লাল চাল',
        'Dinajpur Kataribhog & Unpolished Red Rice',
        'পলিশহীন, ফাইবার সমৃদ্ধ ও প্রাচীন জাতের আসল পুষ্টিকর চাল',
        'Unpolished full-fiber low-GI Red Rice, GI Kataribhog & aged Basmati direct from mills',
        'অর্গানিক চাল কিনুন', 'Shop Heritage Rice', '/shop?category=organic-rice-honey');

  INSERT INTO public.hero_settings
    (id, show_headline, headline, headline_en, subheadline, subheadline_en,
     show_guarantee, guarantee_text, guarantee_text_en, show_counter,
     autoplay, autoplay_seconds, show_trust_items, trust_items, trust_items_en, updated_at)
  VALUES
    (1, true,
     'সাধ্যের বাজার — যমুনা নদীর তাজা দেশি মাছ, খাঁটি গাওয়া ঘি ও বগুড়ার দই',
     'Sadhyer Bazar — Fresh Jamuna River Fish, Pure Gawa Ghee & Bogura Doi',
     '১০০% কেমিক্যাল ও ফরমালিনমুক্ত • নদী ও প্রান্তিক খামার থেকে সরাসরি নিজস্ব কোল্ড-চেইনে হোম ডেলিভারি',
     '100% Chemical & Formalin Free • Direct Cold-Chain Home Delivery from River & Village Farms',
     true,
     '১০০% প্রাকৃতিক ও ফরমালিনমুক্ত',
     '100% Natural & Formalin Free',
     true, true, 4.5, true,
     '[{"icon":"leaf","title":"১০০% ফরমালিনমুক্ত","subtitle":"যমুনা নদী ও গ্রাম্য খামার"},
       {"icon":"truck","title":"থার্মাল হোম ডেলিভারি","subtitle":"ঢাকা ৳{insideDhakaFee} • সারা দেশ ৳{outsideDhakaFee}"},
       {"icon":"shield","title":"নিরাপদ পেমেন্ট","subtitle":"ক্যাশ অন ডেলিভারি ও বাংলা QR পে"},
       {"icon":"clock","title":"লাইভ অর্ডার ট্র্যাকিং","subtitle":"ইউনিক অর্ডার আইডি দিয়ে ট্র্যাক"}]'::jsonb,
     '[{"icon":"leaf","title":"100% Formalin Free","subtitle":"Jamuna River & Village Farms"},
       {"icon":"truck","title":"Thermal Home Delivery","subtitle":"Dhaka ৳{insideDhakaFee} • Nationwide ৳{outsideDhakaFee}"},
       {"icon":"shield","title":"Safe Checkout","subtitle":"Cash on Delivery & Bangla QR Pay"},
       {"icon":"clock","title":"Live Order Tracking","subtitle":"Track live with your Order ID"}]'::jsonb,
     now())
  ON CONFLICT (id) DO UPDATE SET
    show_headline = EXCLUDED.show_headline,
    headline = EXCLUDED.headline,
    headline_en = EXCLUDED.headline_en,
    subheadline = EXCLUDED.subheadline,
    subheadline_en = EXCLUDED.subheadline_en,
    show_guarantee = EXCLUDED.show_guarantee,
    guarantee_text = EXCLUDED.guarantee_text,
    guarantee_text_en = EXCLUDED.guarantee_text_en,
    show_counter = EXCLUDED.show_counter,
    autoplay = EXCLUDED.autoplay,
    autoplay_seconds = EXCLUDED.autoplay_seconds,
    show_trust_items = EXCLUDED.show_trust_items,
    trust_items = EXCLUDED.trust_items,
    trust_items_en = EXCLUDED.trust_items_en,
    updated_at = now();
END;
$$;

-- Backfill English hero copy on existing rows where empty
UPDATE public.hero_slides SET
  title_en      = COALESCE(NULLIF(title_en, ''), CASE sort_order
    WHEN 1 THEN 'Dawn-Caught Wild Fresh Jamuna River Fish'
    WHEN 2 THEN 'Sirajganj Pure Gawa Ghee & Bogura Shahi Doi'
    WHEN 3 THEN 'Village Free-Range Deshi Chicken & Eggs'
    WHEN 4 THEN 'Dinajpur Kataribhog & Unpolished Red Rice'
    ELSE title END),
  subtitle_en   = COALESCE(NULLIF(subtitle_en, ''), CASE sort_order
    WHEN 1 THEN '100% formalin & chemical free • Delivered fresh from river to your doorstep'
    WHEN 2 THEN 'Authentic clay-pot Bogura Doi & wood-fired granular Ghee with zero preservatives'
    WHEN 3 THEN 'Naturally foraged poultry & golden-yolk eggs with zero antibiotics or broiler feed'
    WHEN 4 THEN 'Unpolished full-fiber low-GI Red Rice, GI Kataribhog & aged Basmati direct from mills'
    ELSE subtitle END),
  badge_text_en = COALESCE(NULLIF(badge_text_en, ''), CASE sort_order
    WHEN 1 THEN 'Direct from Jamuna River Basin'
    WHEN 2 THEN '100% Pure Artisanal Dairy Heritage'
    WHEN 3 THEN 'Free-Range Village Homestead Poultry'
    WHEN 4 THEN 'Pure Heritage Grains & Natural Aroma'
    ELSE badge_text END),
  cta_text_en   = COALESCE(NULLIF(cta_text_en, ''), CASE sort_order
    WHEN 1 THEN 'Pre-Order Fresh Fish'
    WHEN 2 THEN 'Shop Ghee & Doi'
    WHEN 3 THEN 'Shop Deshi Poultry'
    WHEN 4 THEN 'Shop Heritage Rice'
    ELSE cta_text END),
  image_alt_en  = COALESCE(NULLIF(image_alt_en, ''), title)
WHERE title_en = '';

UPDATE public.hero_settings SET
  headline_en = COALESCE(NULLIF(headline_en, ''), 'Sadhyer Bazar — Fresh Jamuna River Fish, Pure Gawa Ghee & Bogura Doi'),
  subheadline_en = COALESCE(NULLIF(subheadline_en, ''), '100% Chemical & Formalin Free • Direct Cold-Chain Home Delivery from River & Village Farms'),
  guarantee_text_en = COALESCE(NULLIF(guarantee_text_en, ''), '100% Natural & Formalin Free'),
  trust_items_en = CASE
    WHEN jsonb_array_length(trust_items_en) = 0 THEN
      '[{"icon":"leaf","title":"100% Formalin Free","subtitle":"Jamuna River & Village Farms"},
        {"icon":"truck","title":"Thermal Home Delivery","subtitle":"Dhaka ৳{insideDhakaFee} • Nationwide ৳{outsideDhakaFee}"},
        {"icon":"shield","title":"Safe Checkout","subtitle":"Cash on Delivery & Bangla QR Pay"},
        {"icon":"clock","title":"Live Order Tracking","subtitle":"Track live with your Order ID"}]'::jsonb
    ELSE trust_items_en END
WHERE id = 1;

-- Updated admin_hero_save_slide supporting EN & BN fields
CREATE OR REPLACE FUNCTION public.admin_hero_save_slide(p_actor uuid, p_slide jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id          uuid;
  v_old         public.hero_slides;
  v_row         public.hero_slides;
  v_image       text;
  v_image_en    text;
  v_alt         text;
  v_alt_en      text;
  v_pos         text;
  v_badge       text;
  v_badge_en    text;
  v_icon        text;
  v_title       text;
  v_title_en    text;
  v_sub         text;
  v_sub_en      text;
  v_cta         text;
  v_cta_en      text;
  v_link        text;
  v_active      boolean;
  v_starts      timestamptz;
  v_ends        timestamptz;
BEGIN
  IF p_actor IS NULL THEN PERFORM public.sb_fail('Admin identity required'); END IF;
  IF p_slide IS NULL OR jsonb_typeof(p_slide) <> 'object' THEN PERFORM public.sb_fail('Invalid slide'); END IF;
  PERFORM pg_advisory_xact_lock(hashtext('hero_slides'));

  BEGIN
    v_id     := nullif(p_slide ->> 'id', '')::uuid;
    v_starts := nullif(p_slide ->> 'startsAt', '')::timestamptz;
    v_ends   := nullif(p_slide ->> 'endsAt', '')::timestamptz;
  EXCEPTION WHEN OTHERS THEN
    PERFORM public.sb_fail('Invalid slide id or schedule date');
  END;

  v_image    := btrim(coalesce(p_slide ->> 'imageUrl', ''));
  v_image_en := btrim(coalesce(p_slide ->> 'imageUrlEn', ''));
  v_alt      := public.sb_clean_text(p_slide ->> 'imageAlt');
  v_alt_en   := public.sb_clean_text(p_slide ->> 'imageAltEn');
  v_pos      := coalesce(nullif(p_slide ->> 'imagePosition', ''), 'center');
  v_badge    := public.sb_clean_text(p_slide ->> 'badgeText');
  v_badge_en := public.sb_clean_text(p_slide ->> 'badgeTextEn');
  v_icon     := coalesce(nullif(p_slide ->> 'badgeIcon', ''), 'sparkles');
  v_title    := public.sb_clean_text(p_slide ->> 'title');
  v_title_en := public.sb_clean_text(p_slide ->> 'titleEn');
  v_sub      := public.sb_clean_text(p_slide ->> 'subtitle');
  v_sub_en   := public.sb_clean_text(p_slide ->> 'subtitleEn');
  v_cta      := public.sb_clean_text(p_slide ->> 'ctaText');
  v_cta_en   := public.sb_clean_text(p_slide ->> 'ctaTextEn');
  v_link     := btrim(coalesce(p_slide ->> 'ctaLink', ''));
  v_active   := coalesce((p_slide ->> 'isActive')::boolean, true);

  IF NOT public.sb_hero_valid_image(v_image) THEN
    PERFORM public.sb_fail('The slide image must be an uploaded image or a built-in site image');
  END IF;
  IF v_image_en <> '' AND NOT public.sb_hero_valid_image(v_image_en) THEN
    PERFORM public.sb_fail('The English slide image must be an uploaded image or a built-in site image');
  END IF;
  IF v_pos NOT IN ('center', 'top', 'bottom', 'left', 'right') THEN PERFORM public.sb_fail('Invalid image position'); END IF;
  IF v_icon NOT IN ('fish', 'award', 'flame', 'wheat', 'leaf', 'sparkles', 'truck', 'shield',
                    'clock', 'star', 'heart', 'gift', 'phone') THEN
    PERFORM public.sb_fail('Invalid badge icon');
  END IF;
  IF char_length(v_title) < 1 OR char_length(v_title) > 120 THEN PERFORM public.sb_fail('Title is required (max 120 characters)'); END IF;
  IF char_length(v_title_en) > 140 THEN PERFORM public.sb_fail('English title is too long (max 140 characters)'); END IF;
  IF char_length(v_alt) > 200 OR char_length(v_alt_en) > 220 THEN PERFORM public.sb_fail('Image description is too long'); END IF;
  IF char_length(v_badge) > 60 OR char_length(v_badge_en) > 80 THEN PERFORM public.sb_fail('Badge text is too long'); END IF;
  IF char_length(v_sub) > 220 OR char_length(v_sub_en) > 240 THEN PERFORM public.sb_fail('Subtitle is too long'); END IF;
  IF char_length(v_cta) > 40 OR char_length(v_cta_en) > 60 THEN PERFORM public.sb_fail('Button text is too long'); END IF;
  IF NOT public.sb_hero_valid_link(v_link) THEN
    PERFORM public.sb_fail('Button link must be a page on this site (e.g. /shop) or an https:// address');
  END IF;
  IF (v_cta <> '' OR v_cta_en <> '') AND v_link = '' THEN PERFORM public.sb_fail('Add a button link or clear the button text'); END IF;
  IF v_starts IS NOT NULL AND v_ends IS NOT NULL AND v_ends <= v_starts THEN
    PERFORM public.sb_fail('The end date must be after the start date');
  END IF;

  IF v_id IS NULL THEN
    IF (SELECT count(*) FROM public.hero_slides) >= 12 THEN
      PERFORM public.sb_fail('You can have at most 12 slides. Delete one first.');
    END IF;
    INSERT INTO public.hero_slides
      (sort_order, is_active, image_url, image_url_en, image_alt, image_alt_en, image_position,
       badge_text, badge_text_en, badge_icon, title, title_en, subtitle, subtitle_en,
       cta_text, cta_text_en, cta_link, starts_at, ends_at)
    VALUES
      ((SELECT coalesce(max(sort_order), 0) + 1 FROM public.hero_slides), v_active, v_image, v_image_en,
       v_alt, v_alt_en, v_pos, v_badge, v_badge_en, v_icon, v_title, v_title_en, v_sub, v_sub_en,
       v_cta, v_cta_en, v_link, v_starts, v_ends)
    RETURNING * INTO v_row;
  ELSE
    SELECT * INTO v_old FROM public.hero_slides WHERE id = v_id FOR UPDATE;
    IF NOT FOUND THEN PERFORM public.sb_fail('Slide not found. It may have been deleted - refresh the page.'); END IF;
    UPDATE public.hero_slides SET
      is_active = v_active, image_url = v_image, image_url_en = v_image_en,
      image_alt = v_alt, image_alt_en = v_alt_en, image_position = v_pos,
      badge_text = v_badge, badge_text_en = v_badge_en, badge_icon = v_icon,
      title = v_title, title_en = v_title_en, subtitle = v_sub, subtitle_en = v_sub_en,
      cta_text = v_cta, cta_text_en = v_cta_en, cta_link = v_link,
      starts_at = v_starts, ends_at = v_ends, updated_at = now()
    WHERE id = v_id
    RETURNING * INTO v_row;
  END IF;

  PERFORM public._sb_audit(p_actor, CASE WHEN v_id IS NULL THEN 'hero.create_slide' ELSE 'hero.update_slide' END,
                           v_row.id::text, jsonb_build_object('title', v_row.title, 'titleEn', v_row.title_en, 'active', v_row.is_active));
  RETURN jsonb_build_object(
    'slide', public._sb_hero_slide_json(v_row),
    'orphanedImageUrl', CASE WHEN v_old.id IS NOT NULL AND v_old.image_url <> v_row.image_url
                             THEN public._sb_hero_orphan(v_old.image_url) END);
END;
$$;

-- Updated admin_hero_save_settings supporting EN & BN fields
CREATE OR REPLACE FUNCTION public.admin_hero_save_settings(p_actor uuid, p_settings jsonb)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_headline     text;
  v_headline_en  text;
  v_sub          text;
  v_sub_en       text;
  v_guarantee    text;
  v_guarantee_en text;
  v_seconds      numeric;
  v_trust        jsonb;
  v_trust_en     jsonb;
  v_flags        text[] := ARRAY['showHeadline', 'showGuarantee', 'showCounter', 'autoplay', 'showTrustItems'];
  f              text;
BEGIN
  IF p_actor IS NULL THEN PERFORM public.sb_fail('Admin identity required'); END IF;
  IF p_settings IS NULL OR jsonb_typeof(p_settings) <> 'object' THEN PERFORM public.sb_fail('Invalid settings'); END IF;
  FOREACH f IN ARRAY v_flags LOOP
    IF jsonb_typeof(p_settings -> f) IS DISTINCT FROM 'boolean' THEN
      PERFORM public.sb_fail('Invalid value for ' || f);
    END IF;
  END LOOP;
  IF jsonb_typeof(p_settings -> 'autoplaySeconds') IS DISTINCT FROM 'number' THEN
    PERFORM public.sb_fail('Slide duration must be a number');
  END IF;

  v_seconds      := (p_settings ->> 'autoplaySeconds')::numeric;
  v_headline     := public.sb_clean_text(p_settings ->> 'headline');
  v_headline_en  := public.sb_clean_text(p_settings ->> 'headlineEn');
  v_sub          := public.sb_clean_text(p_settings ->> 'subheadline');
  v_sub_en       := public.sb_clean_text(p_settings ->> 'subheadlineEn');
  v_guarantee    := public.sb_clean_text(p_settings ->> 'guaranteeText');
  v_guarantee_en := public.sb_clean_text(p_settings ->> 'guaranteeTextEn');
  v_trust        := public._sb_hero_clean_trust(p_settings -> 'trustItems');
  v_trust_en     := CASE
    WHEN p_settings ? 'trustItemsEn' AND jsonb_typeof(p_settings -> 'trustItemsEn') = 'array'
    THEN public._sb_hero_clean_trust(p_settings -> 'trustItemsEn')
    ELSE '[]'::jsonb
  END;

  IF v_seconds < 2 OR v_seconds > 20 THEN PERFORM public.sb_fail('Slide duration must be between 2 and 20 seconds'); END IF;
  IF char_length(v_headline) > 160 OR char_length(v_headline_en) > 180 THEN PERFORM public.sb_fail('Headline is too long'); END IF;
  IF char_length(v_sub) > 240 OR char_length(v_sub_en) > 260 THEN PERFORM public.sb_fail('Sub-headline is too long'); END IF;
  IF char_length(v_guarantee) > 60 OR char_length(v_guarantee_en) > 80 THEN PERFORM public.sb_fail('Guarantee badge text is too long'); END IF;

  INSERT INTO public.hero_settings AS h
    (id, show_headline, headline, headline_en, subheadline, subheadline_en,
     show_guarantee, guarantee_text, guarantee_text_en, show_counter,
     autoplay, autoplay_seconds, show_trust_items, trust_items, trust_items_en, updated_at)
  VALUES
    (1, (p_settings ->> 'showHeadline')::boolean, v_headline, v_headline_en, v_sub, v_sub_en,
     (p_settings ->> 'showGuarantee')::boolean, v_guarantee, v_guarantee_en,
     (p_settings ->> 'showCounter')::boolean,
     (p_settings ->> 'autoplay')::boolean, round(v_seconds, 1),
     (p_settings ->> 'showTrustItems')::boolean, v_trust, v_trust_en, now())
  ON CONFLICT (id) DO UPDATE SET
    show_headline = EXCLUDED.show_headline,
    headline = EXCLUDED.headline,
    headline_en = CASE WHEN EXCLUDED.headline_en <> '' THEN EXCLUDED.headline_en ELSE h.headline_en END,
    subheadline = EXCLUDED.subheadline,
    subheadline_en = CASE WHEN EXCLUDED.subheadline_en <> '' THEN EXCLUDED.subheadline_en ELSE h.subheadline_en END,
    show_guarantee = EXCLUDED.show_guarantee,
    guarantee_text = EXCLUDED.guarantee_text,
    guarantee_text_en = CASE WHEN EXCLUDED.guarantee_text_en <> '' THEN EXCLUDED.guarantee_text_en ELSE h.guarantee_text_en END,
    show_counter = EXCLUDED.show_counter,
    autoplay = EXCLUDED.autoplay,
    autoplay_seconds = EXCLUDED.autoplay_seconds,
    show_trust_items = EXCLUDED.show_trust_items,
    trust_items = EXCLUDED.trust_items,
    trust_items_en = CASE WHEN jsonb_array_length(EXCLUDED.trust_items_en) > 0 THEN EXCLUDED.trust_items_en ELSE h.trust_items_en END,
    updated_at = now();

  PERFORM public._sb_audit(p_actor, 'hero.save_settings', '1', '{}'::jsonb);
  RETURN jsonb_build_object('saved', true);
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. Pre-Order Settings Table & RPCs
-- -----------------------------------------------------------------------------
ALTER TABLE public.preorder_settings
  ADD COLUMN IF NOT EXISTS badge_text_bn             TEXT NOT NULL DEFAULT '' CHECK (char_length(badge_text_bn) <= 100),
  ADD COLUMN IF NOT EXISTS headline_bn               TEXT NOT NULL DEFAULT '' CHECK (char_length(headline_bn) <= 180),
  ADD COLUMN IF NOT EXISTS subheadline_bn            TEXT NOT NULL DEFAULT '' CHECK (char_length(subheadline_bn) <= 320),
  ADD COLUMN IF NOT EXISTS expected_delivery_date_bn TEXT NOT NULL DEFAULT '' CHECK (char_length(expected_delivery_date_bn) <= 140),
  ADD COLUMN IF NOT EXISTS dispatch_location_bn      TEXT NOT NULL DEFAULT '' CHECK (char_length(dispatch_location_bn) <= 140),
  ADD COLUMN IF NOT EXISTS closed_message_en         TEXT NOT NULL DEFAULT '' CHECK (char_length(closed_message_en) <= 320),
  ADD COLUMN IF NOT EXISTS banner_alert_en           TEXT NOT NULL DEFAULT '' CHECK (char_length(banner_alert_en) <= 220);

UPDATE public.preorder_settings SET
  expected_delivery_date    = CASE WHEN expected_delivery_date LIKE '%শুক্রবার%' THEN 'Friday Morning Batch' ELSE expected_delivery_date END,
  expected_delivery_date_bn = COALESCE(NULLIF(expected_delivery_date_bn, ''), 'শুক্রবার সকালের ডেলিভারি ব্যাচ'),
  badge_text_bn             = COALESCE(NULLIF(badge_text_bn, ''), 'লাইভ প্রি-অর্ডার ব্যাচ বুকিং'),
  headline_bn               = COALESCE(NULLIF(headline_bn, ''), 'পরবর্তী যমুনা নদীর মাছ ও বগুড়ার শাহী দই ডেলিভারি ব্যাচ'),
  subheadline_bn            = COALESCE(NULLIF(subheadline_bn, ''), 'ব্যাচ বন্ধ হওয়ার আগেই আপনার অংশ বুক করুন। ভোরবেলা সংগ্রহ করে থার্মাল বক্সে সরাসরি আপনার বাসায় পৌঁছে দেওয়া হবে।'),
  dispatch_location         = CASE WHEN dispatch_location ~ '[\u0980-\u09FF]' THEN 'Jamuna River Ghat (Sirajganj) & Sherpur, Bogura' ELSE dispatch_location END,
  dispatch_location_bn      = COALESCE(NULLIF(dispatch_location_bn, ''), 'যমুনা নদীর ঘাট (সিরাজগঞ্জ) ও শেরপুর, বগুড়া'),
  closed_message_en         = COALESCE(NULLIF(closed_message_en, ''), 'Booking for the current batch is complete. Next batch booking will open soon.'),
  banner_alert_en           = COALESCE(NULLIF(banner_alert_en, ''), 'Limited Quota: Advance booking open for fresh Jamuna River fish & Bogura Shahi Doi.')
WHERE id = 1;

CREATE OR REPLACE FUNCTION public._sb_preorder_json(s public.preorder_settings)
RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object(
    'id', s.id,
    'isBatchActive', s.is_batch_active,
    'batchStatus', s.batch_status,
    'badgeText', s.badge_text,
    'badgeTextBn', s.badge_text_bn,
    'headline', s.headline,
    'headlineBn', s.headline_bn,
    'subheadline', s.subheadline,
    'subheadlineBn', s.subheadline_bn,
    'cutoffTime', s.cutoff_time,
    'expectedDeliveryDate', s.expected_delivery_date,
    'expectedDeliveryDateBn', s.expected_delivery_date_bn,
    'dispatchLocation', s.dispatch_location,
    'dispatchLocationBn', s.dispatch_location_bn,
    'closedMessage', s.closed_message,
    'closedMessageEn', s.closed_message_en,
    'showCountdown', s.show_countdown,
    'requireAdvancePayment', s.require_advance_payment,
    'advancePercent', s.advance_percent,
    'bannerAlert', s.banner_alert,
    'bannerAlertEn', s.banner_alert_en,
    'showBannerAlert', s.show_banner_alert,
    'maxBatchCapacity', s.max_batch_capacity,
    'updatedAt', s.updated_at
  );
$$;

CREATE OR REPLACE FUNCTION public.admin_preorder_save_settings(p_actor uuid, p_settings jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_badge        text;
  v_badge_bn     text;
  v_headline     text;
  v_headline_bn  text;
  v_sub          text;
  v_sub_bn       text;
  v_cutoff       timestamptz;
  v_delivery     text;
  v_delivery_bn  text;
  v_location     text;
  v_location_bn  text;
  v_closed       text;
  v_closed_en    text;
  v_alert        text;
  v_alert_en     text;
  v_status       text;
  v_advance      integer;
  v_capacity     integer;
  v_active       boolean;
  v_countdown    boolean;
  v_req_advance  boolean;
  v_show_alert   boolean;
  v_row          public.preorder_settings;
BEGIN
  IF p_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.admins WHERE user_id = p_actor) THEN
    PERFORM public.sb_fail('Admin identity required');
  END IF;
  IF p_settings IS NULL OR jsonb_typeof(p_settings) <> 'object' THEN
    PERFORM public.sb_fail('Settings payload must be a JSON object');
  END IF;

  v_badge       := public.sb_clean_text(p_settings ->> 'badgeText');
  v_badge_bn    := public.sb_clean_text(p_settings ->> 'badgeTextBn');
  v_headline    := public.sb_clean_text(p_settings ->> 'headline');
  v_headline_bn := public.sb_clean_text(p_settings ->> 'headlineBn');
  v_sub         := public.sb_clean_text(p_settings ->> 'subheadline');
  v_sub_bn      := public.sb_clean_text(p_settings ->> 'subheadlineBn');
  v_delivery    := public.sb_clean_text(p_settings ->> 'expectedDeliveryDate');
  v_delivery_bn := public.sb_clean_text(p_settings ->> 'expectedDeliveryDateBn');
  v_location    := public.sb_clean_text(p_settings ->> 'dispatchLocation');
  v_location_bn := public.sb_clean_text(p_settings ->> 'dispatchLocationBn');
  v_closed      := public.sb_clean_text(p_settings ->> 'closedMessage');
  v_closed_en   := public.sb_clean_text(p_settings ->> 'closedMessageEn');
  v_alert       := public.sb_clean_text(p_settings ->> 'bannerAlert');
  v_alert_en    := public.sb_clean_text(p_settings ->> 'bannerAlertEn');
  v_status      := coalesce(p_settings ->> 'batchStatus', 'booking_open');
  v_active      := coalesce((p_settings ->> 'isBatchActive')::boolean, true);
  v_countdown   := coalesce((p_settings ->> 'showCountdown')::boolean, true);
  v_req_advance := coalesce((p_settings ->> 'requireAdvancePayment')::boolean, true);
  v_show_alert  := coalesce((p_settings ->> 'showBannerAlert')::boolean, false);
  v_advance     := coalesce((p_settings ->> 'advancePercent')::integer, 25);
  v_capacity    := coalesce((p_settings ->> 'maxBatchCapacity')::integer, 200);

  BEGIN
    v_cutoff := nullif(btrim(coalesce(p_settings ->> 'cutoffTime', '')), '')::timestamptz;
  EXCEPTION WHEN OTHERS THEN
    v_cutoff := NULL;
  END;
  IF v_cutoff IS NULL THEN
    v_cutoff := now() + interval '2 days';
  END IF;

  IF v_status NOT IN ('booking_open', 'paused', 'booking_closed', 'sold_out') THEN
    PERFORM public.sb_fail('Invalid batch status');
  END IF;
  IF char_length(v_badge) < 1 OR char_length(v_badge) > 80 THEN
    PERFORM public.sb_fail('Badge text must be between 1 and 80 characters');
  END IF;
  IF char_length(v_headline) < 1 OR char_length(v_headline) > 160 THEN
    PERFORM public.sb_fail('Headline must be between 1 and 160 characters');
  END IF;
  IF char_length(v_delivery) < 1 OR char_length(v_delivery) > 120 THEN
    PERFORM public.sb_fail('Expected delivery date must be between 1 and 120 characters');
  END IF;
  IF v_advance < 0 OR v_advance > 100 THEN
    PERFORM public.sb_fail('Advance percent must be between 0 and 100');
  END IF;

  INSERT INTO public.preorder_settings AS ps (
    id, is_batch_active, batch_status,
    badge_text, badge_text_bn, headline, headline_bn, subheadline, subheadline_bn,
    cutoff_time, expected_delivery_date, expected_delivery_date_bn,
    dispatch_location, dispatch_location_bn,
    closed_message, closed_message_en,
    show_countdown, require_advance_payment, advance_percent,
    banner_alert, banner_alert_en, show_banner_alert, max_batch_capacity, updated_at
  ) VALUES (
    1, v_active, v_status,
    v_badge, v_badge_bn, v_headline, v_headline_bn, v_sub, v_sub_bn,
    v_cutoff, v_delivery, v_delivery_bn,
    v_location, v_location_bn,
    v_closed, v_closed_en,
    v_countdown, v_req_advance, v_advance,
    v_alert, v_alert_en, v_show_alert, v_capacity, now()
  )
  ON CONFLICT (id) DO UPDATE SET
    is_batch_active           = EXCLUDED.is_batch_active,
    batch_status              = EXCLUDED.batch_status,
    badge_text                = EXCLUDED.badge_text,
    badge_text_bn             = CASE WHEN EXCLUDED.badge_text_bn <> '' THEN EXCLUDED.badge_text_bn ELSE ps.badge_text_bn END,
    headline                  = EXCLUDED.headline,
    headline_bn               = CASE WHEN EXCLUDED.headline_bn <> '' THEN EXCLUDED.headline_bn ELSE ps.headline_bn END,
    subheadline               = EXCLUDED.subheadline,
    subheadline_bn            = CASE WHEN EXCLUDED.subheadline_bn <> '' THEN EXCLUDED.subheadline_bn ELSE ps.subheadline_bn END,
    cutoff_time               = EXCLUDED.cutoff_time,
    expected_delivery_date    = EXCLUDED.expected_delivery_date,
    expected_delivery_date_bn = CASE WHEN EXCLUDED.expected_delivery_date_bn <> '' THEN EXCLUDED.expected_delivery_date_bn ELSE ps.expected_delivery_date_bn END,
    dispatch_location         = EXCLUDED.dispatch_location,
    dispatch_location_bn      = CASE WHEN EXCLUDED.dispatch_location_bn <> '' THEN EXCLUDED.dispatch_location_bn ELSE ps.dispatch_location_bn END,
    closed_message            = EXCLUDED.closed_message,
    closed_message_en         = CASE WHEN EXCLUDED.closed_message_en <> '' THEN EXCLUDED.closed_message_en ELSE ps.closed_message_en END,
    show_countdown            = EXCLUDED.show_countdown,
    require_advance_payment   = EXCLUDED.require_advance_payment,
    advance_percent           = EXCLUDED.advance_percent,
    banner_alert              = EXCLUDED.banner_alert,
    banner_alert_en           = CASE WHEN EXCLUDED.banner_alert_en <> '' THEN EXCLUDED.banner_alert_en ELSE ps.banner_alert_en END,
    show_banner_alert         = EXCLUDED.show_banner_alert,
    max_batch_capacity        = EXCLUDED.max_batch_capacity,
    updated_at                = now()
  RETURNING * INTO v_row;

  PERFORM public._sb_audit(p_actor, 'preorder.save_settings', '1', jsonb_build_object('status', v_status));
  RETURN jsonb_build_object('saved', true, 'settings', public._sb_preorder_json(v_row));
END;
$$;

DROP FUNCTION IF EXISTS public.admin_preorder_sync_product_dates(uuid, timestamptz, text);
DROP FUNCTION IF EXISTS public.admin_preorder_sync_product_dates(uuid, timestamptz, text, text);
CREATE OR REPLACE FUNCTION public.admin_preorder_sync_product_dates(
  p_actor       uuid,
  p_cutoff      timestamptz,
  p_delivery    text,
  p_delivery_bn text DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_updated           integer;
  v_clean_delivery    text;
  v_clean_delivery_bn text;
BEGIN
  IF p_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.admins WHERE user_id = p_actor) THEN
    PERFORM public.sb_fail('Admin identity required');
  END IF;

  v_clean_delivery    := public.sb_clean_text(p_delivery);
  v_clean_delivery_bn := public.sb_clean_text(coalesce(p_delivery_bn, ''));
  IF char_length(v_clean_delivery) < 1 THEN
    PERFORM public.sb_fail('Delivery date description is required');
  END IF;

  UPDATE public.products
  SET
    preorder_cutoff_at        = p_cutoff,
    expected_delivery_date    = v_clean_delivery,
    expected_delivery_date_bn = CASE WHEN v_clean_delivery_bn <> '' THEN v_clean_delivery_bn ELSE expected_delivery_date_bn END
  WHERE is_preorder = true;

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  PERFORM public._sb_audit(
    p_actor,
    'preorder.sync_product_dates',
    NULL,
    jsonb_build_object('updated_products', v_updated, 'delivery', v_clean_delivery, 'deliveryBn', v_clean_delivery_bn)
  );

  RETURN jsonb_build_object('updated', v_updated);
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Homepage Section Sliders CMS Table & RPCs
-- -----------------------------------------------------------------------------
ALTER TABLE public.section_slides
  ADD COLUMN IF NOT EXISTS image_url_en            TEXT NOT NULL DEFAULT '' CHECK (image_url_en = '' OR public.sb_hero_valid_image(image_url_en)),
  ADD COLUMN IF NOT EXISTS image_alt_en            TEXT NOT NULL DEFAULT '' CHECK (char_length(image_alt_en) <= 220),
  ADD COLUMN IF NOT EXISTS origin_location_bn      TEXT NOT NULL DEFAULT '' CHECK (char_length(origin_location_bn) <= 140),
  ADD COLUMN IF NOT EXISTS highlights_bn           JSONB NOT NULL DEFAULT '[]'::jsonb
                                                   CHECK (jsonb_typeof(highlights_bn) = 'array' AND jsonb_array_length(highlights_bn) <= 6),
  ADD COLUMN IF NOT EXISTS pairing_tip_text_bn     TEXT NOT NULL DEFAULT '' CHECK (char_length(pairing_tip_text_bn) <= 220),
  ADD COLUMN IF NOT EXISTS pairing_target_label_bn TEXT NOT NULL DEFAULT '' CHECK (char_length(pairing_target_label_bn) <= 100),
  ADD COLUMN IF NOT EXISTS cta_text_bn             TEXT NOT NULL DEFAULT '' CHECK (char_length(cta_text_bn) <= 80);

CREATE OR REPLACE FUNCTION public._sb_section_slide_json(s public.section_slides)
RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object(
    'id', s.id,
    'sectionId', s.section_id,
    'sortOrder', s.sort_order,
    'isActive', s.is_active,
    'imageUrl', s.image_url,
    'imageUrlEn', s.image_url_en,
    'imageAlt', s.image_alt,
    'imageAltEn', s.image_alt_en,
    'badgeTextEn', s.badge_text_en,
    'badgeTextBn', s.badge_text_bn,
    'badgeIcon', s.badge_icon,
    'titleEn', s.title_en,
    'headlineBn', s.headline_bn,
    'convincingSubtextBn', s.convincing_subtext_bn,
    'descriptionEn', s.description_en,
    'originLocation', s.origin_location,
    'originLocationBn', s.origin_location_bn,
    'highlights', s.highlights,
    'highlightsBn', s.highlights_bn,
    'pairingTipText', s.pairing_tip_text,
    'pairingTipTextBn', s.pairing_tip_text_bn,
    'pairingTargetHref', s.pairing_target_href,
    'pairingTargetLabel', s.pairing_target_label,
    'pairingTargetLabelBn', s.pairing_target_label_bn,
    'ctaText', s.cta_text,
    'ctaTextBn', s.cta_text_bn,
    'ctaLink', s.cta_link,
    'bannerLayout', s.banner_layout,
    'startsAt', s.starts_at,
    'endsAt', s.ends_at,
    'updatedAt', s.updated_at
  )
$$;

CREATE OR REPLACE FUNCTION public._sb_section_seed_defaults(p_target_section text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF p_target_section IS NULL OR p_target_section = 'dept_jamuna_fish' THEN
    DELETE FROM public.section_slides WHERE section_id = 'dept_jamuna_fish';
    INSERT INTO public.section_slides (
      section_id, sort_order, is_active, image_url, image_url_en, image_alt, image_alt_en,
      badge_text_en, badge_text_bn, badge_icon,
      title_en, headline_bn, convincing_subtext_bn, description_en,
      origin_location, origin_location_bn,
      highlights, highlights_bn,
      pairing_tip_text, pairing_tip_text_bn, pairing_target_href,
      pairing_target_label, pairing_target_label_bn,
      cta_text, cta_text_bn, cta_link, banner_layout
    ) VALUES (
      'dept_jamuna_fish', 1, true, '/images/banners/jamuna-fisherman-banner.jpg', '',
      'যমুনার ভোরবেলার তাজা মাছ — জেলের জাল থেকে সরাসরি আপনার ঘরে',
      'Fresh dawn Jamuna River fish directly from fishermen nets',
      'Fresh River Catch', 'যমুনা নদীর ভোরের তাজা মাছ', 'fish',
      'Wild-Caught Fresh Fish Directly from Jamuna River',
      'যমুনার ভোরের তাজা মাছ — জেলের জাল থেকে সরাসরি আপনার ঘরে!',
      '১০০% ফরমালিন ও হিমাগার মুক্ত। ভোরবেলা সিরাজগঞ্জ ও সারিয়াকান্দি ঘাটে জেলের জাল থেকে তুলেই ফুড-গ্রেড আইসবক্সে প্যাকিং করে পাঠানো হয়।',
      'We never buy from city wholesale markets or keep fish frozen in storage. Our local team stands at the Jamuna river ghats at dawn to collect wild Piali, Kajoli, Ayer, Boal, Chital, Deshi Rui, and giant Galda Chingri.',
      'Sirajganj & Sariakandi Jamuna Ghat', 'সিরাজগঞ্জ ও সারিয়াকান্দি যমুনা ঘাট',
      '["100% Wild River Catch — Zero Farmed or Cold-Storage Fish", "Custom Bengali Cutting & Cleaning Options Available", "Packed Immediately in Food-Grade Thermal Ice Boxes"]'::jsonb,
      '["১০০% প্রাকৃতিক নদীর মাছ — কোনো চাষের বা হিমাগারের মাছ নয়", "পছন্দমতো দেশি কাটিং ও পরিষ্কারের সুবিধা", "ফুড-গ্রেড থার্মাল আইস-বক্সে তাৎক্ষণিক প্যাকিং"]'::jsonb,
      'Cook fresh river fish with unpolished Red Rice', 'তাজা নদীর মাছের সাথে ঢেঁকি ছাঁটা লাল চাল দারুণ মানায়', '#dept-heritage-rice',
      'See Heritage Rice', 'ঐতিহ্যবাহী চাল দেখুন',
      'Shop All Fresh Fish from Jamuna River', 'যমুনার সকল তাজা মাছ দেখুন', '/pre-orders', 'default'
    ), (
      'dept_jamuna_fish', 2, true, '/images/banners/hero-jamuna-river-dawn.jpg', '',
      'সিরাজগঞ্জ ঘাটের স্পেশাল তাজা দেশি মাছ ও প্রিমিয়াম আইড় চিতল',
      'Sirajganj Ghat fresh wild Ayer, Boal and Chital river fish',
      'Daily Sunrise Catch', 'ভোরের স্পেশাল নদীর আইড়, চিতল ও বোয়াল', 'sparkles',
      'Dawn Harvest: Wild River Piali, Kajoli, Boal & Chital',
      'নদীর আসল স্বাদ পেতে আজই বুকিং করুন ভোরের তাজা মাছ!',
      'প্রাকৃতিক প্রবাহের জীবন্ত নদী থেকে সংগ্রহকৃত দেশি মাছ। অর্ডার করার পর তাজা মাছ এনে আপনার পছন্দমতো কেটে থার্মাল বক্সে পৌঁছে দেওয়া হয়।',
      'Authentic fresh-water river fish with zero preservatives. Sourced strictly from verified traditional fishermen at first light.',
      'Sariakandi, Bogura & Sirajganj Basin', 'সারিয়াকান্দি, বগুড়া ও সিরাজগঞ্জ অববাহিকা',
      '["Direct Fishermen Catch with Authentic Sweet River Taste", "No Preservatives, Ice-Cured Freshness Only", "100% Money-Back Quality & Freshness Guarantee"]'::jsonb,
      '["জেলের জাল থেকে সরাসরি সংগ্রহকৃত মিষ্টি স্বাদের নদীর মাছ", "কোনো রাসায়নিক ছাড়াই বরফে সংরক্ষিত সতেজতা", "১০০% মান ও তাজাভাবের নিশ্চয়তা"]'::jsonb,
      'Pair Boal & Chital fish curry with fragrant Chinigura Rice', 'বোয়াল ও চিতল মাছের সাথে সুগন্ধি চিনিগুঁড়া পোলাও চাল', '#dept-heritage-rice',
      'View Polao Rice', 'পোলাও চাল দেখুন',
      'Pre-Order Tomorrow Sunrise Catch', 'আগামীকালের ভোরের মাছ বুক করুন', '/pre-orders', 'default'
    );

    INSERT INTO public.section_slider_settings (section_id, autoplay, autoplay_seconds, show_counter, show_navigation, show_dots, updated_at)
    VALUES ('dept_jamuna_fish', true, 5.0, true, true, true, now())
    ON CONFLICT (section_id) DO UPDATE SET updated_at = now();
  END IF;

  IF p_target_section IS NULL OR p_target_section = 'dept_village_chicken' THEN
    DELETE FROM public.section_slides WHERE section_id = 'dept_village_chicken';
    INSERT INTO public.section_slides (
      section_id, sort_order, is_active, image_url, image_url_en, image_alt, image_alt_en,
      badge_text_en, badge_text_bn, badge_icon,
      title_en, headline_bn, convincing_subtext_bn, description_en,
      origin_location, origin_location_bn,
      highlights, highlights_bn,
      pairing_tip_text, pairing_tip_text_bn, pairing_target_href,
      pairing_target_label, pairing_target_label_bn,
      cta_text, cta_text_bn, cta_link, banner_layout
    ) VALUES (
      'dept_village_chicken', 1, true, '/images/banners/village-chicken-banner.jpg', '',
      'গ্রামের আসল দেশি মুরগি ও ডিম — প্রাকৃতিক খামার',
      'Village free-range Deshi chicken and golden-yolk eggs',
      'Deshi Chicken & Eggs from Village', 'গ্রামের আসল দেশি মুরগি, হাঁস ও ডিম', 'flame',
      'Free-Range Deshi Chicken, Wetland Duck & Golden-Yolk Eggs',
      'গ্রামীণ উঠানে প্রাকৃতিক খাবারে বেড়ে ওঠা আসল দেশি মুরগি ও ডিম!',
      'ফার্মের সিন্থেটিক ফিড, গ্রোথ হরমোন ও অ্যান্টিবায়োটিক সম্পূর্ণ মুক্ত। বগুড়া, টাঙ্গাইল ও চলনবিল অঞ্চলের গ্রামীণ গৃহস্থ বাড়ি থেকে সরাসরি সংগৃহীত।',
      'Rediscover the authentic taste and aroma of childhood village curry. Our free-range Deshi chickens and Chalan Beel ducks are Halal processed on the morning of dispatch and cut to your exact preference.',
      'Bogura, Tangail & Chalan Beel Villages', 'বগুড়া, টাঙ্গাইল ও চলনবিলের গ্রামাঞ্চল',
      '["100% Free-Range Village Homestead Foraged Poultry", "Zero Antibiotics, Steroids, or Commercial Broiler Feed", "Freshly Halal Dressed & Custom Curry-Cut on Delivery Morning"]'::jsonb,
      '["১০০% গ্রামের উঠানে মুক্তভাবে বেড়ে ওঠা দেশি মুরগি", "অ্যান্টিবায়োটিক, স্টেরয়েড ও ব্রয়লার ফিডমুক্ত", "ডেলিভারির সকালে তাজা হালাল প্রসেসিং ও কাস্টম কারি কাট"]'::jsonb,
      'Pair Deshi Chicken Roast or Bhuna with Chinigura Polao', 'দেশি মুরগির রোস্ট বা ভুনার সাথে সুগন্ধি চিনিগুঁড়া পোলাও', '#dept-heritage-rice',
      'Explore Polao & Basmati Rice', 'পোলাও ও বাসমতি চাল দেখুন',
      'Shop All Deshi Chicken & Eggs', 'সকল দেশি মুরগি ও ডিম দেখুন', '/shop?category=deshi-meat-poultry', 'reversed'
    ), (
      'dept_village_chicken', 2, true, '/images/banners/hero-village-deshi-poultry.jpg', '',
      'চলনবিলের দেশি হাঁস ও লাল কুসুমের পুষ্টিকর ডিম',
      'Chalan Beel wetland free-range Deshi duck and eggs',
      'Wetland Free-Range Duck', 'চলনবিলের প্রাকৃতিক হাঁস ও খাঁটি দেশি ডিম', 'award',
      'Natural Wetland Grazed Deshi Duck & Golden Yolk Eggs',
      'চলনবিলের জলজ শামুক-গেঁড়ি খাওয়া প্রাকৃতিক দেশি হাঁসের মাংস!',
      'গ্রামের মুক্ত জলাশয়ে সাঁতার কাটা দেশি হাঁস। দেশি মসলা ও খাঁটি ঘিয়ে রান্না করলে পাবেন ঐতিহ্যবাহী ভূনা মাংসের অতুলনীয় ঘ্রাণ।',
      'Foraged naturally in wide freshwater wetlands. Rich in iron, clean protein and natural yellow yolk nutrients with no artificial coloring.',
      'Chalan Beel, Natore & Sirajganj', 'চলনবিল, নাটোর ও সিরাজগঞ্জ',
      '["Foraged on Natural Aquatic Snails and Farm Grains", "Strict Halal Processing with Skin-On/Off Options", "Chilled Packaging for Peak Freshness"]'::jsonb,
      '["প্রাকৃতিক শামুক ও গ্রামীণ দানা খেয়ে বেড়ে ওঠা হাঁস", "চামড়াসহ বা চামড়া ছাড়া হালাল প্রসেসিং সুবিধা", "সতেজতা রক্ষায় চিল্ড থার্মাল প্যাকিং"]'::jsonb,
      'Roast with Sirajganj Bilona Ghee for Rich Traditional Aroma', 'সিরাজগঞ্জের খাঁটি গাওয়া ঘিয়ে রান্না করলে ঘ্রাণ হবে অতুলনীয়', '#dept-ghee-doi',
      'See Pure Gawa Ghee', 'খাঁটি গাওয়া ঘি দেখুন',
      'Order Fresh Deshi Duck & Eggs', 'দেশি হাঁস ও ডিম অর্ডার করুন', '/shop?category=deshi-meat-poultry', 'reversed'
    );

    INSERT INTO public.section_slider_settings (section_id, autoplay, autoplay_seconds, show_counter, show_navigation, show_dots, updated_at)
    VALUES ('dept_village_chicken', true, 5.0, true, true, true, now())
    ON CONFLICT (section_id) DO UPDATE SET updated_at = now();
  END IF;

  IF p_target_section IS NULL OR p_target_section = 'dept_heritage_rice' THEN
    DELETE FROM public.section_slides WHERE section_id = 'dept_heritage_rice';
    INSERT INTO public.section_slides (
      section_id, sort_order, is_active, image_url, image_url_en, image_alt, image_alt_en,
      badge_text_en, badge_text_bn, badge_icon,
      title_en, headline_bn, convincing_subtext_bn, description_en,
      origin_location, origin_location_bn,
      highlights, highlights_bn,
      pairing_tip_text, pairing_tip_text_bn, pairing_target_href,
      pairing_target_label, pairing_target_label_bn,
      cta_text, cta_text_bn, cta_link, banner_layout
    ) VALUES (
      'dept_heritage_rice', 1, true, '/images/banners/heritage-rice-banner.jpg', '',
      'দিনাজপুরের ঐতিহ্যবাহী সুগন্ধি কাটারিভোগ ও পুষ্টিকর চালের সমাহার',
      'Dinajpur aromatic Kataribhog, aged Basmati and full-fiber red rice',
      'Kataribhog, Basmati & Red Rice', 'দিনাজপুরের কাটারিভোগ, বাসমতি ও লাল চাল', 'wheat',
      'Royal Heritage Rice: Kataribhog, Aged Basmati, Chinigura & Red Rice',
      'দিনাজপুরের ঐতিহ্যবাহী সুগন্ধি কাটারিভোগ, প্রিমিয়াম বাসমতি ও ঢেঁকি ছাঁটা লাল চাল!',
      'কৃত্রিম সুগন্ধি, মোম পলিশ এবং কেমিক্যাল ব্লিচিং মুক্ত। প্রতিদিনের স্বাস্থ্যকর ভাত, ডায়াবেটিক ডায়েট কিংবা রাজকীয় বিরিয়ানি ও পোলাওয়ের জন্য সেরা।',
      'From GI-famous Dinajpur Kataribhog and 12-month aged extra-long Basmati to low-GI full-fiber unpolished Red Rice and Bogura Chinigura — every grain is sourced directly from heritage husking mills with intact nutrition.',
      'Dinajpur, Sherpur & Naogaon Heritage Mills', 'দিনাজপুর, শেরপুর ও নওগাঁর ঐতিহ্যবাহী মিল',
      '["Dinajpur GI-Origin Kataribhog & 12-Month Aged Extra-Long Basmati", "Unpolished Low-GI Full-Fiber Red Rice (Diabetic & Heart Friendly)", "100% Stone-Free, Unbleached & Zero Chemical Wax Polish"]'::jsonb,
      '["দিনাজপুরের আসল কাটারিভোগ ও ১২ মাসের পুরনো লম্বা দানার বাসমতি", "ডায়াবেটিস ও হার্টের জন্য উপকারী ঢেঁকি ছাঁটা লাল চাল", "১০০% পাথরমুক্ত, আনব্লিচড ও মোম-পলিশমুক্ত"]'::jsonb,
      'Top steaming Kataribhog or Red Rice with 1 spoon Gawa Ghee', 'গরম কাটারিভোগ বা লাল চালের ভাতে এক চামচ খাঁটি গাওয়া ঘি', '#dept-ghee-doi',
      'See Pure Gawa Ghee', 'খাঁটি গাওয়া ঘি দেখুন',
      'Shop All Heritage Rice', 'সকল ঐতিহ্যবাহী চাল দেখুন', '/shop?category=organic-rice-honey', 'default'
    ), (
      'dept_heritage_rice', 2, true, '/images/banners/hero-heritage-golden-rice.jpg', '',
      'বগুড়ার সুগন্ধি চিনিগুঁড়া পোলাও চাল ও সুন্দরবনের খাঁটি মধু',
      'Bogura aromatic Chinigura polao rice and Sundarban raw forest honey',
      'Aromatic Polao & Honey', 'ঐতিহ্যবাহী চিনিগুঁড়া পোলাও চাল ও সুন্দরবনের মধু', 'sparkles',
      'Aromatic Bogura Chinigura Rice & Raw Forest Honey',
      'উৎসব ও পোলাওয়ের জন্য বগুড়ার আসল খুশবুদার চিনিগুঁড়া চাল!',
      'প্রাচীন মাটির উর্বরতায় ফলানো ছোট দানার সুগন্ধি চাল, যার মৌ মৌ ঘ্রাণে যেকোনো বিরিয়ানি ও পোলাও হয়ে ওঠে অনন্য।',
      'Heritage non-GMO grain varieties carefully milled to preserve bran layer vitamins, low glycemic response and exquisite natural floral fragrance.',
      'Sherpur, Bogura & Sundarbans Mangrove', 'শেরপুর, বগুড়া ও সুন্দরবন অঞ্চল',
      '["Naturally Aged for 12 Months for Non-Sticky Fluffy Grains", "Full Grain Purity Guarantee with Zero Broken Rice", "Tested for 100% Natural Purity with Zero Synthetic Fragrance"]'::jsonb,
      '["১২ মাস সংরক্ষিত ঝরঝরে ও সুগন্ধি পুরনো চাল", "খুদমুক্ত শতভাগ বাছাইকৃত গোটা দানা", "কৃত্রিম সুগন্ধিহীন প্রাকৃতিক ঘ্রাণের নিশ্চয়তা"]'::jsonb,
      'Cook polao with Bilona Ghee for unmatched wedding aroma', 'খাঁটি বিলোনা ঘি দিয়ে রান্না করলে পাবেন বিয়েবাড়ির আসল ঘ্রাণ', '#dept-ghee-doi',
      'View Gawa Ghee', 'গাওয়া ঘি দেখুন',
      'Explore Fragrant Chinigura Rice', 'সুগন্ধি চিনিগুঁড়া চাল দেখুন', '/shop?category=organic-rice-honey', 'default'
    );

    INSERT INTO public.section_slider_settings (section_id, autoplay, autoplay_seconds, show_counter, show_navigation, show_dots, updated_at)
    VALUES ('dept_heritage_rice', true, 5.0, true, true, true, now())
    ON CONFLICT (section_id) DO UPDATE SET updated_at = now();
  END IF;

  IF p_target_section IS NULL OR p_target_section = 'dept_ghee_doi' THEN
    DELETE FROM public.section_slides WHERE section_id = 'dept_ghee_doi';
    INSERT INTO public.section_slides (
      section_id, sort_order, is_active, image_url, image_url_en, image_alt, image_alt_en,
      badge_text_en, badge_text_bn, badge_icon,
      title_en, headline_bn, convincing_subtext_bn, description_en,
      origin_location, origin_location_bn,
      highlights, highlights_bn,
      pairing_tip_text, pairing_tip_text_bn, pairing_target_href,
      pairing_target_label, pairing_target_label_bn,
      cta_text, cta_text_bn, cta_link, banner_layout
    ) VALUES (
      'dept_ghee_doi', 1, true, '/images/banners/ghee-bogura-doi-banner.jpg', '',
      'সিরাজগঞ্জের দানাদার ঘি ও বগুড়ার ঐতিহ্যবাহী মাটির সরার শাহী দই',
      'Sirajganj granular Gawa Ghee and Bogura clay-pot Shahi Doi',
      'Pure Gawa Ghee & Bogura Doi', 'খাঁটি গাওয়া ঘি ও বগুড়ার শাহী দই', 'award',
      'Sirajganj Bilona Gawa Ghee, Bogura Clay-Pot Shahi Doi & Raw Honey',
      'সিরাজগঞ্জের দানাদার গাওয়া ঘি ও বগুড়ার ঐতিহ্যবাহী মাটির সরার শাহী দই!',
      'খাঁটি গরুর দুধের ননি থেকে কাঠের চুলায় তৈরি দানাদার গাওয়া ঘি এবং শেরপুর-বগুড়ার কারিগরদের হাতে তৈরি মাটির সরার আসল শাহী মিষ্টি দই ও ক্ষীরসা।',
      'Experience the crown jewels of North Bengal''s dairy heritage. Our Gawa Ghee is 100% free from dalda or palm oil, and our Bogura Shahi Doi & Khirsha are dispatched fresh in insulated thermal packaging.',
      'Sirajganj Bathan & Sherpur, Bogura', 'সিরাজগঞ্জ বাথান ও শেরপুর, বগুড়া',
      '["Traditional Bilona Wood-Fired Granular Cow Milk Gawa Ghee", "Original Terracotta Clay Sora Bogura Shahi Doi & Khirsha", "Lab-Verified 100% Pure — Zero Dalda, Artificial Essence or Starch"]'::jsonb,
      '["কাঠের চুলায় তৈরি খাঁটি গরুর দুধের দানাদার গাওয়া ঘি", "ঐতিহ্যবাহী মাটির সরার আসল বগুড়ার শাহী দই ও ক্ষীরসা", "ডালডা, পাম অয়েল বা কৃত্রিম সুগন্ধিমুক্ত শতভাগ বিশুদ্ধ"]'::jsonb,
      'Bundle Ghee, Doi, Fish & Rice together for 8% Combo Savings', 'ঘি, দই, মাছ ও চাল একসাথে কম্বো বক্সে নিন ৮% সাশ্রয়ে', '#combo-builder',
      'Build Family Box', 'ফ্যামিলি বক্স তৈরি করুন',
      'Shop All Pure Gawa Ghee & Bogura Doi', 'সকল ঘি ও বগুড়ার দই দেখুন', '/shop?category=ghee-and-dairy', 'reversed'
    ), (
      'dept_ghee_doi', 2, true, '/images/banners/hero-gawa-ghee-bogura-doi.jpg', '',
      'ঐতিহ্যবাহী বিলোনা ঘি ও শেরপুরের আসল সরের ক্ষীরসা দই',
      'Heritage Sherpur terracotta clay pot Khirsha and Bathan Gawa Ghee',
      'Royal Dairy Heritage', 'আসল শেরপুরের ক্ষীরসা ও দানাদার বাথান ঘি', 'sparkles',
      'Heritage Sherpur Clay Sora Khirsha & Golden Bathan Ghee',
      'দুধের ঘন সর ও কাঠের চুলার মৃদু তাপে তৈরি ঐতিহ্যবাহী ক্ষীরসা দই!',
      'শত বছরের প্রাচীন রেসিপিতে খাঁটি গরুর দুধে তৈরি বগুড়ার মিষ্টি শাহী দই ও ক্ষীরসা। প্রতিটি চামচে অনুভব করুন প্রাচীন বাংলার আতিথেয়তার স্বাদ।',
      'Crafted by generational sweet-makers in terracotta pots that naturally absorb excess whey, yielding dense, velvety curd and caramelized cream crust.',
      'Sherpur, Bogura & Shahjadpur Bathan', 'শেরপুর, বগুড়া ও শাহজাদপুর বাথান',
      '["Slow-Caramelized Over Tamarind Wood Fire for 8+ Hours", "Clay Pot Breathing Ensures Firm Texture & Deep Aroma", "Strict Cold-Chain Express Van Delivery to Dhaka Homes"]'::jsonb,
      '["কাঠের চুলার মৃদু আঁচে ৮+ ঘণ্টা জ্বাল দিয়ে তৈরি", "মাটির সরায় জমানো ঘন সর ও অতুলনীয় স্বাদ", "ঢাকায় নিজস্ব কোল্ড-চেইন ভ্যানে দ্রুত হোম ডেলিভারি"]'::jsonb,
      'Enjoy chilled Bogura Doi right after fresh river fish lunch', 'তাজা নদীর মাছের দুপুরের খাবারের পর ঠান্ডা বগুড়ার শাহী দই', '#dept-jamuna-fish',
      'See River Fish', 'নদীর মাছ দেখুন',
      'Order Bogura Clay Sora Doi & Ghee', 'বগুড়ার দই ও ঘি অর্ডার করুন', '/shop?category=ghee-and-dairy', 'reversed'
    );

    INSERT INTO public.section_slider_settings (section_id, autoplay, autoplay_seconds, show_counter, show_navigation, show_dots, updated_at)
    VALUES ('dept_ghee_doi', true, 5.0, true, true, true, now())
    ON CONFLICT (section_id) DO UPDATE SET updated_at = now();
  END IF;
END;
$$;

-- Backfill Bangla fields on existing section_slides rows where empty
UPDATE public.section_slides SET
  image_alt_en            = COALESCE(NULLIF(image_alt_en, ''), left(title_en, 220)),
  origin_location_bn      = COALESCE(NULLIF(origin_location_bn, ''), left(origin_location, 140)),
  pairing_tip_text_bn     = COALESCE(NULLIF(pairing_tip_text_bn, ''), left(pairing_tip_text, 220)),
  pairing_target_label_bn = COALESCE(NULLIF(pairing_target_label_bn, ''), left(pairing_target_label, 100)),
  cta_text_bn             = COALESCE(NULLIF(cta_text_bn, ''), CASE section_id
    WHEN 'dept_jamuna_fish'     THEN 'যমুনার সকল তাজা মাছ দেখুন'
    WHEN 'dept_village_chicken' THEN 'সকল দেশি মুরগি ও ডিম দেখুন'
    WHEN 'dept_heritage_rice'   THEN 'সকল ঐতিহ্যবাহী চাল দেখুন'
    WHEN 'dept_ghee_doi'        THEN 'সকল ঘি ও বগুড়ার দই দেখুন'
    ELSE left(cta_text, 80) END)
WHERE origin_location_bn = '' OR cta_text_bn = '';

-- Updated admin_section_save_slide supporting full EN + BN columns
CREATE OR REPLACE FUNCTION public.admin_section_save_slide(
  p_actor uuid,
  p_slide jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id            uuid;
  v_section       text;
  v_image         text;
  v_image_en      text;
  v_alt           text;
  v_alt_en        text;
  v_badge_en      text;
  v_badge_bn      text;
  v_badge_icon    text;
  v_title_en      text;
  v_headline      text;
  v_subtext       text;
  v_desc_en       text;
  v_origin        text;
  v_origin_bn     text;
  v_highlights    jsonb;
  v_highlights_bn jsonb;
  v_tip_text      text;
  v_tip_text_bn   text;
  v_tip_href      text;
  v_tip_label     text;
  v_tip_label_bn  text;
  v_cta_text      text;
  v_cta_text_bn   text;
  v_cta_link      text;
  v_layout        text;
  v_active        boolean;
  v_starts        timestamptz;
  v_ends          timestamptz;
  v_sort          integer;
  v_total         integer;
  v_row           public.section_slides;
  v_old           public.section_slides;
BEGIN
  IF p_actor IS NULL OR NOT EXISTS (SELECT 1 FROM public.admins a WHERE a.user_id = p_actor) THEN
    PERFORM public.sb_fail('Admin identity required');
  END IF;
  IF p_slide IS NULL OR jsonb_typeof(p_slide) <> 'object' THEN
    PERFORM public.sb_fail('Slide payload required');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('section_slides'));

  BEGIN
    v_id     := nullif(p_slide ->> 'id', '')::uuid;
    v_starts := nullif(p_slide ->> 'startsAt', '')::timestamptz;
    v_ends   := nullif(p_slide ->> 'endsAt', '')::timestamptz;
  EXCEPTION WHEN OTHERS THEN
    PERFORM public.sb_fail('Invalid slide ID or schedule timestamp format');
  END;

  v_section       := btrim(coalesce(p_slide ->> 'sectionId', ''));
  v_image         := btrim(coalesce(p_slide ->> 'imageUrl', ''));
  v_image_en      := btrim(coalesce(p_slide ->> 'imageUrlEn', ''));
  v_alt           := public.sb_clean_text(p_slide ->> 'imageAlt');
  v_alt_en        := public.sb_clean_text(p_slide ->> 'imageAltEn');
  v_badge_en      := public.sb_clean_text(p_slide ->> 'badgeTextEn');
  v_badge_bn      := public.sb_clean_text(p_slide ->> 'badgeTextBn');
  v_badge_icon    := coalesce(nullif(btrim(p_slide ->> 'badgeIcon'), ''), 'sparkles');
  v_title_en      := public.sb_clean_text(p_slide ->> 'titleEn');
  v_headline      := public.sb_clean_text(p_slide ->> 'headlineBn');
  v_subtext       := public.sb_clean_text(p_slide ->> 'convincingSubtextBn');
  v_desc_en       := public.sb_clean_text(p_slide ->> 'descriptionEn');
  v_origin        := public.sb_clean_text(p_slide ->> 'originLocation');
  v_origin_bn     := public.sb_clean_text(p_slide ->> 'originLocationBn');
  v_tip_text      := public.sb_clean_text(p_slide ->> 'pairingTipText');
  v_tip_text_bn   := public.sb_clean_text(p_slide ->> 'pairingTipTextBn');
  v_tip_href      := coalesce(p_slide ->> 'pairingTargetHref', '');
  v_tip_label     := public.sb_clean_text(p_slide ->> 'pairingTargetLabel');
  v_tip_label_bn  := public.sb_clean_text(p_slide ->> 'pairingTargetLabelBn');
  v_cta_text      := public.sb_clean_text(p_slide ->> 'ctaText');
  v_cta_text_bn   := public.sb_clean_text(p_slide ->> 'ctaTextBn');
  v_cta_link      := coalesce(p_slide ->> 'ctaLink', '');
  v_layout        := coalesce(nullif(btrim(p_slide ->> 'bannerLayout'), ''), 'default');
  v_active        := coalesce((p_slide ->> 'isActive')::boolean, true);
  v_highlights    := public._sb_section_clean_highlights(p_slide -> 'highlights');
  v_highlights_bn := public._sb_section_clean_highlights(p_slide -> 'highlightsBn');

  IF v_section NOT IN ('dept_jamuna_fish', 'dept_village_chicken', 'dept_heritage_rice', 'dept_ghee_doi') THEN
    PERFORM public.sb_fail('Invalid department section identifier');
  END IF;
  IF v_headline = '' AND v_title_en = '' THEN
    PERFORM public.sb_fail('A headline or title is required');
  END IF;
  IF v_image = '' OR NOT public.sb_hero_valid_image(v_image) THEN
    PERFORM public.sb_fail('Banner image must be an uploaded media file or valid /images/... asset');
  END IF;
  IF v_image_en <> '' AND NOT public.sb_hero_valid_image(v_image_en) THEN
    PERFORM public.sb_fail('English banner image must be an uploaded media file or valid /images/... asset');
  END IF;
  IF NOT public.sb_section_valid_link(v_cta_link) THEN
    PERFORM public.sb_fail('Invalid CTA link format');
  END IF;
  IF NOT public.sb_section_valid_link(v_tip_href) THEN
    PERFORM public.sb_fail('Invalid pairing target link format');
  END IF;
  IF v_starts IS NOT NULL AND v_ends IS NOT NULL AND v_starts >= v_ends THEN
    PERFORM public.sb_fail('End schedule must be strictly after start schedule');
  END IF;

  IF v_id IS NOT NULL THEN
    SELECT * INTO v_old FROM public.section_slides WHERE id = v_id FOR UPDATE;
    IF NOT FOUND THEN
      PERFORM public.sb_fail('Slide not found. It may have already been removed.');
    END IF;

    UPDATE public.section_slides
    SET
      section_id              = v_section,
      is_active               = v_active,
      image_url               = v_image,
      image_url_en            = v_image_en,
      image_alt               = v_alt,
      image_alt_en            = v_alt_en,
      badge_text_en           = v_badge_en,
      badge_text_bn           = v_badge_bn,
      badge_icon              = v_badge_icon,
      title_en                = v_title_en,
      headline_bn             = v_headline,
      convincing_subtext_bn   = v_subtext,
      description_en          = v_desc_en,
      origin_location         = v_origin,
      origin_location_bn      = v_origin_bn,
      highlights              = v_highlights,
      highlights_bn           = v_highlights_bn,
      pairing_tip_text        = v_tip_text,
      pairing_tip_text_bn     = v_tip_text_bn,
      pairing_target_href     = v_tip_href,
      pairing_target_label    = v_tip_label,
      pairing_target_label_bn = v_tip_label_bn,
      cta_text                = v_cta_text,
      cta_text_bn             = v_cta_text_bn,
      cta_link                = v_cta_link,
      banner_layout           = v_layout,
      starts_at               = v_starts,
      ends_at                 = v_ends,
      updated_at              = now()
    WHERE id = v_id
    RETURNING * INTO v_row;

    PERFORM public._sb_audit(p_actor, 'section_cms.update_slide', v_id::text, jsonb_build_object(
      'sectionId', v_section,
      'headline', v_headline
    ));
  ELSE
    SELECT count(*) INTO v_total FROM public.section_slides WHERE section_id = v_section;
    IF v_total >= 12 THEN
      PERFORM public.sb_fail('You can have at most 12 slides per section. Delete an unused one first.');
    END IF;

    SELECT coalesce(max(sort_order), 0) + 1 INTO v_sort
    FROM public.section_slides
    WHERE section_id = v_section;

    INSERT INTO public.section_slides (
      section_id, sort_order, is_active,
      image_url, image_url_en, image_alt, image_alt_en,
      badge_text_en, badge_text_bn, badge_icon,
      title_en, headline_bn, convincing_subtext_bn, description_en,
      origin_location, origin_location_bn, highlights, highlights_bn,
      pairing_tip_text, pairing_tip_text_bn, pairing_target_href,
      pairing_target_label, pairing_target_label_bn,
      cta_text, cta_text_bn, cta_link, banner_layout,
      starts_at, ends_at
    ) VALUES (
      v_section, v_sort, v_active,
      v_image, v_image_en, v_alt, v_alt_en,
      v_badge_en, v_badge_bn, v_badge_icon,
      v_title_en, v_headline, v_subtext, v_desc_en,
      v_origin, v_origin_bn, v_highlights, v_highlights_bn,
      v_tip_text, v_tip_text_bn, v_tip_href,
      v_tip_label, v_tip_label_bn,
      v_cta_text, v_cta_text_bn, v_cta_link, v_layout,
      v_starts, v_ends
    )
    RETURNING * INTO v_row;

    PERFORM public._sb_audit(p_actor, 'section_cms.create_slide', v_row.id::text, jsonb_build_object(
      'sectionId', v_section,
      'headline', v_headline
    ));
  END IF;

  RETURN jsonb_build_object(
    'slide', public._sb_section_slide_json(v_row),
    'orphanedImageUrl', CASE WHEN v_old.image_url IS NOT NULL AND v_old.image_url <> v_row.image_url THEN v_old.image_url ELSE NULL END
  );
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Preserve Zero-Client-Trust RPC Security Locks
-- -----------------------------------------------------------------------------
DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND (
        p.proname IN (
          '_sb_hero_slide_json', '_sb_hero_orphan', '_sb_hero_seed_defaults',
          'admin_hero_save_slide', 'admin_hero_save_settings',
          '_sb_preorder_json', 'admin_preorder_save_settings', 'admin_preorder_sync_product_dates',
          '_sb_section_slide_json', '_sb_section_seed_defaults', 'admin_section_save_slide'
        )
      )
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
