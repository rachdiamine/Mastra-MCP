// ============================================================================
// Technology + Category Normalization
// Maps LLM output variants to canonical terms before rule engine evaluation.
// ============================================================================

// --- Technology aliases: canonical term → all known variants ---
const TECHNOLOGY_ALIASES: Record<string, string[]> = {
  wifi: ['wifi', 'wi-fi', 'wlan', '802.11', '802.11abgn', '802.11ac', '802.11ax', '802.11a', '802.11b', '802.11g', '802.11n', 'wifi5', 'wifi6', 'wifi6e', 'wifi7', 'wifi 5', 'wifi 6', 'wifi 6e', 'wifi 7'],
  lte: ['lte', '4g', 'lte-a', 'lte_advanced', '4g_lte', 'lte advanced'],
  '5g_nr': ['5g', '5g_nr', 'nr', '5g_nsa', '5g_sa', '5g nr'],
  cellular: ['cellular', 'wwan', 'gsm', 'umts', '3g', '2g', 'gprs', 'edge'],
  bluetooth: ['bluetooth', 'bt', 'ble', 'bt5', 'bluetooth_le', 'bluetooth le'],
  zigbee: ['zigbee', '802.15.4'],
  nfc: ['nfc', 'near_field', 'near field'],
  nb_iot: ['nb-iot', 'nb_iot', 'narrowband', 'narrowband iot'],
  lorawan: ['lorawan', 'lora'],
  gnss: ['gnss', 'gps', 'glonass', 'galileo', 'beidou'],
  uwb: ['uwb', 'ultra-wideband', 'ultra wideband'],
  dect: ['dect'],
  sigfox: ['sigfox'],
};

// --- Category aliases: canonical category → all known product types ---
const CATEGORY_ALIASES: Record<string, string[]> = {
  home_appliance: ['refrigerator', 'washing machine', 'dryer', 'dishwasher', 'air conditioner', 'microwave', 'oven', 'vacuum', 'air purifier', 'heater', 'fan', 'blender', 'coffee maker'],
  smartphone: ['phone', 'mobile phone', 'cellphone', 'handset', 'smartphone', 'mobile'],
  laptop: ['notebook', 'laptop', 'laptop computer', 'ultrabook', 'chromebook'],
  tablet: ['tablet', 'ipad', 'tablet computer', 'tab'],
  desktop: ['desktop', 'desktop computer', 'pc', 'workstation', 'mini pc'],
  router: ['router', 'cpe', 'modem', 'gateway', 'access point', 'ap', 'wifi router', 'wireless router'],
  set_top_box: ['stb', 'set top box', 'set-top box', 'decoder', 'iptv', 'media box', 'streaming box'],
  automotive: ['t-box', 'tbox', 'tcu', 'v2x', 'obu', 'autoradio', 'car kit', 'vehicle'],
  iot_sensor: ['sensor', 'tracker', 'beacon', 'tag', 'meter', 'smart meter'],
  network_equipment: ['switch', 'server', 'core network', 'metro', 'base station', 'bts', 'enodeb', 'gnodeb'],
  camera: ['camera', 'ip camera', 'webcam', 'security camera', 'surveillance camera', 'dashcam'],
  speaker: ['speaker', 'smart speaker', 'soundbar', 'earbuds', 'headphones', 'headset'],
  tv: ['tv', 'television', 'smart tv', 'monitor', 'display'],
  printer: ['printer', 'mfp', 'scanner', 'copier'],
  drone: ['drone', 'uav', 'quadcopter'],
  industrial: ['plc', 'industrial controller', 'industrial gateway', 'scada'],
};

// --- Reverse lookup maps built once at module load ---
const techReverse = new Map<string, string>();
for (const [canonical, aliases] of Object.entries(TECHNOLOGY_ALIASES)) {
  for (const alias of aliases) {
    techReverse.set(alias.toLowerCase(), canonical);
  }
}

const categoryReverse = new Map<string, string>();
for (const [canonical, aliases] of Object.entries(CATEGORY_ALIASES)) {
  for (const alias of aliases) {
    categoryReverse.set(alias.toLowerCase(), canonical);
  }
}

// ============================================================================
// Exported functions
// ============================================================================

export interface NormalizeResult {
  canonical: string[];
  unrecognized: string[];
}

export function normalizeTechnologies(rawTerms: string[]): NormalizeResult {
  const canonical = new Set<string>();
  const unrecognized: string[] = [];

  for (const raw of rawTerms) {
    const term = raw.toLowerCase().trim();
    if (!term) continue;
    const mapped = techReverse.get(term);
    if (mapped) {
      canonical.add(mapped);
    } else {
      unrecognized.push(raw);
    }
  }

  return { canonical: [...canonical], unrecognized };
}

export function classifyCategory(productType: string, features?: string[]): string {
  const lower = productType.toLowerCase().trim();

  // Direct match on product type
  const direct = categoryReverse.get(lower);
  if (direct) return direct;

  // Substring match on product type
  for (const [alias, canonical] of categoryReverse.entries()) {
    if (lower.includes(alias)) return canonical;
  }

  // Check features array for category hints
  if (features) {
    for (const feat of features) {
      const fLower = feat.toLowerCase().trim();
      const mapped = categoryReverse.get(fLower);
      if (mapped) return mapped;
    }
  }

  return 'unknown';
}

// ============================================================================
// Device Profile builder
// ============================================================================

export interface DeviceProfile {
  country_code: string;
  scheme: string;
  category: string;
  technologies: string[];
  has_wireless_module: boolean;
  product_type_raw: string;
  product_type_lower: string;
  model_lower: string;
  unrecognized_terms: string[];
}

export function buildDeviceProfile(
  extraction: any,
  lineItem: { model: string; country_code: string; service_type: string },
): DeviceProfile {
  // Extract raw technologies from extraction data
  const rawTechs: string[] = [];
  if (extraction.technologies) {
    if (Array.isArray(extraction.technologies)) {
      rawTechs.push(...extraction.technologies);
    }
  }
  // Also check line_items for per-item technologies
  const matchingItem = (extraction.line_items || []).find(
    (li: any) => li.model === lineItem.model,
  );
  if (matchingItem?.technologies) {
    if (Array.isArray(matchingItem.technologies)) {
      rawTechs.push(...matchingItem.technologies);
    }
  }

  const { canonical: technologies, unrecognized: unrecognized_terms } =
    normalizeTechnologies(rawTechs);

  // Get product type from matching line item or extraction-level
  const productType = matchingItem?.product_type || extraction.product_type || '';
  const features = matchingItem?.features || extraction.features || [];

  const category = classifyCategory(productType, features);
  const hasWireless = technologies.length > 0;

  return {
    country_code: lineItem.country_code.toUpperCase(),
    scheme: lineItem.service_type || 'new',
    category,
    technologies,
    has_wireless_module: hasWireless,
    product_type_raw: productType,
    product_type_lower: productType.toLowerCase(),
    model_lower: lineItem.model.toLowerCase(),
    unrecognized_terms,
  };
}
