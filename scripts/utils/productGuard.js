const TEMU_LIMITS = {
  TITLE_MAX: 128,
  DESCRIPTION_MAX: 2000,
  BULLET_MAX: 5,
  BULLET_LENGTH_MAX: 500,
  IMAGES_MAX: 6,
  SKU_MAX_LENGTH: 50,
};

const PAYMENT_ICON_KEYWORDS = [
  'visa card', 'mastercard', 'maestro card', 'discover card',
  'jcb card', 'paypal logo', 'klarna badge', 'afterpay badge',
  'affirm badge', 'apple pay logo', 'google pay logo', 'stripe badge',
  'secure payment badge', 'payment methods icon'
];

const SCRAPE_ARTIFACT_PATTERNS = [
  /^item\s*picture$/i,
  /^null$/i,
  /^undefined$/i,
  /^placeholder\s*image$/i,
  /^loading\s*image$/i,
  /^no\s*image$/i,
  /^default\s*image$/i,
  /^\s*$/,
];

const CHINESE_CHAR_REGEX = /[\u4e00-\u9fff\u3400-\u4dbf\u{20000}-\u{2a6df}]/u;

function cleanProductTitle(rawTitle) {
  if (!rawTitle || typeof rawTitle !== 'string') return '';
  let title = rawTitle;
  for (const pattern of SCRAPE_ARTIFACT_PATTERNS) {
    title = title.replace(pattern, ' ');
  }
  title = title.replace(/\s{2,}/g, ' ').trim();
  title = title.replace(/^[\s\-–—_+|]+|[\s\-–—_+|]+$/g, '');
  if (title.length > 0) {
    title = title.charAt(0).toUpperCase() + title.slice(1);
  }
  if (title.length > TEMU_LIMITS.TITLE_MAX) {
    const truncated = title.substring(0, TEMU_LIMITS.TITLE_MAX);
    const lastSpace = truncated.lastIndexOf(' ');
    if (lastSpace > TEMU_LIMITS.TITLE_MAX * 0.8) {
      title = truncated.substring(0, lastSpace);
    } else {
      title = truncated;
    }
  }
  return title;
}

function isJunkProduct(rawTitle) {
  if (!rawTitle || typeof rawTitle !== 'string') return true;
  const lower = rawTitle.toLowerCase().trim();
  const cleaned = cleanProductTitle(rawTitle);
  if (cleaned.length < 8) return true;
  for (const kw of PAYMENT_ICON_KEYWORDS) {
    if (lower.includes(kw)) return true;
  }
  if (/^[\d\s\-–—_+|=.,]+$/.test(cleaned)) return true;
  const specialChars = (cleaned.match(/[^\w\s\-–—.,&()'"\/]/g) || []).length;
  if (specialChars / cleaned.length > 0.4) return true;
  return false;
}

function hasChineseCharacters(text) {
  if (!text || typeof text !== 'string') return false;
  return CHINESE_CHAR_REGEX.test(text);
}

function validateStoreBContent(product) {
  const errors = [];
  const title = product.title || product.ai_seo_title || '';
  if (hasChineseCharacters(title)) errors.push('Title contains Chinese characters');
  const desc = product.description || product.product_details?.description || '';
  if (hasChineseCharacters(desc)) errors.push('Description contains Chinese characters');
  let bullets = [];
  if (product.bullet_points) {
    bullets = Array.isArray(product.bullet_points) ? product.bullet_points : [product.bullet_points];
  } else if (Array.isArray(product.product_details?.specs)) {
    bullets = product.product_details.specs.map(s => s.value);
  }
  bullets.forEach((bp, idx) => {
    if (hasChineseCharacters(bp)) errors.push(`Bullet ${idx + 1} contains Chinese characters`);
  });
  return { valid: errors.length === 0, errors };
}

function validateTemuCompliance(product) {
  const errors = [], warnings = [];
  if (!product.title) errors.push('Title is required');
  else if (product.title.length > TEMU_LIMITS.TITLE_MAX) 
    errors.push(`Title exceeds ${TEMU_LIMITS.TITLE_MAX} chars`);
  const images = product.images || (product.image_url ? [product.image_url] : []);
  if (images.length === 0) errors.push('At least 1 image is required');
  if (images.length > TEMU_LIMITS.IMAGES_MAX) 
    warnings.push(`Too many images (${images.length}), max ${TEMU_LIMITS.IMAGES_MAX}`);
  const price = parseFloat(product.selling_price);
  if (!price || price <= 0) errors.push('Valid selling price required');
  if (price > 99999) warnings.push('Price seems unusually high');
  if (!product.sku || product.sku.length > TEMU_LIMITS.SKU_MAX_LENGTH) 
    errors.push('SKU invalid or too long');
  return { valid: errors.length === 0, errors, warnings, canPublish: errors.length === 0 };
}

function validateMargin(sellingPrice, costPrice, storeType = 'B') {
  const expectedMultiplier = storeType === 'B' ? 3.0 : 1.0;
  const actualMultiplier = sellingPrice / costPrice;
  const tolerance = 0.15;
  const isValid = Math.abs(actualMultiplier - expectedMultiplier) <= tolerance;
  return { 
    valid: isValid, 
    expected: expectedMultiplier, 
    actual: actualMultiplier.toFixed(2) 
  };
}

function validateProduct(product, storeType = 'B') {
  const result = { 
    sku: product.sku || 'UNKNOWN', 
    valid: true, 
    errors: [], 
    warnings: [], 
    layers: {} 
  };
  const title = product.title || product.ai_seo_title || product.original_title || '';
  result.layers.junk = !isJunkProduct(title);
  if (!result.layers.junk) result.errors.push('JUNK: Title matches payment/icon pattern');
  if (product.product_details && typeof product.product_details === 'string') {
    try { 
      product.product_details = JSON.parse(product.product_details); 
    } catch (e) { 
      result.errors.push('JSONB parsing failed'); 
      product.product_details = null; 
    }
  }
  if (storeType === 'B') {
    result.layers.storeB = validateStoreBContent(product);
    if (!result.layers.storeB.valid) result.errors.push(...result.layers.storeB.errors);
  }
  result.layers.temu = validateTemuCompliance(product);
  if (!result.layers.temu.valid) result.errors.push(...result.layers.temu.errors);
  result.warnings.push(...result.layers.temu.warnings);
  result.valid = result.errors.length === 0;
  return result;
}

module.exports = {
  cleanProductTitle,
  isJunkProduct,
  hasChineseCharacters,
  validateStoreBContent,
  validateTemuCompliance,
  validateMargin,
  validateProduct,
  TEMU_LIMITS,
};