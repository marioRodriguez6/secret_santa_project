type Offer = { AvailableQuantity?: number; Price?: number };
type CatalogItem = { sellers?: { commertialOffer?: Offer }[]; images?: { imageUrl?: string }[] };
type CatalogRecord = {
  productName?: string;
  link?: string;
  categories?: string[];
  items?: CatalogItem[];
  [key: string]: unknown;
};

function text(value: unknown, limit = 150): string {
  const raw = Array.isArray(value) ? value.filter(v => typeof v === 'string').join(', ') : value;
  if (typeof raw !== 'string') return '';
  const clean = raw.replace(/<[^>]*>/g, ' ')
    .replace(/&(?:nbsp|#160|#xa0);/gi, ' ').replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"').replace(/(?:&#39;|&apos;)/gi, "'")
    .replace(/\s+/g, ' ').trim();
  return clean.length > limit ? clean.slice(0, limit - 1).trimEnd() + '…' : clean;
}

const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function audience(value: unknown, title = false): 'men' | 'women' | 'unisex' | null {
  const words = normalize(text(value, 600));
  if (/\b(?:unisex|para todos)\b/.test(words)) return 'unisex';
  const men = /\b(?:hombres?|caballeros?|masculin[oa]s?|for men|pour homme)\b/.test(words) ||
    (!title && /\b(?:men|man)\b/.test(words));
  const women = /\b(?:mujer(?:es)?|damas?|femenin[oa]s?|for women|pour femme)\b/.test(words) ||
    (!title && /\b(?:women|woman)\b/.test(words));
  if (men && women) return 'unisex';
  return men ? 'men' : women ? 'women' : null;
}

const featureKeys = new Set(['material', 'color', 'capacidad', 'tamano', 'modelo', 'concentracion', 'contenido']);

function pricedOffer(item: CatalogItem) {
  return item.sellers?.map(seller => seller.commertialOffer).find(offer =>
    typeof offer?.Price === 'number' && Number.isFinite(offer.Price) &&
    offer.Price >= 0 && offer.Price <= 99999999.99 && (offer.AvailableQuantity ?? 0) > 0);
}

export function toProduct(record: CatalogRecord, origin = 'https://sv.siman.com') {
  const item = record.items?.find(pricedOffer);
  const offer = item && pricedOffer(item);
  if (!item || typeof offer?.Price !== 'number' || typeof record.productName !== 'string' || typeof record.link !== 'string') return null;

  let link: URL;
  try { link = new URL(record.link, origin); } catch { return null; }
  if (link.origin !== origin || link.username || link.password) return null;

  const attributes = Object.entries(record);
  const gender = attributes.filter(([key]) => /^(?:genero|sexo|gender|para quien)$/.test(normalize(key)))
    .map(([, value]) => text(value));
  const features = attributes.flatMap(([key, value]) => {
    if (!featureKeys.has(normalize(key))) return [];
    const detail = text(value, 42);
    return detail ? [key + ': ' + detail] : [];
  }).slice(0, 2);
  const image = item.images?.[0]?.imageUrl;
  return {
    name: record.productName,
    url: link.href,
    price: offer.Price,
    image: typeof image === 'string' && image.startsWith('https://') ? image : null,
    brand: text(record.brand, 60),
    description: features.join(' · ') || text(record.description) || text(record.metaTagDescription),
    audience: audience(gender) ?? audience(record.categories) ?? audience(record.productName, true),
  };
}
