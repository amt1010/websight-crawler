export interface Signature {
  name: string;
  category: string;
  match: RegExp;
}

export const SIGNATURES: Signature[] = [
  { name: 'Google Maps', category: 'maps', match: /maps\.googleapis\.com|maps\.gstatic\.com/ },
  { name: 'Google Tag Manager', category: 'analytics', match: /googletagmanager\.com/ },
  { name: 'Google Analytics', category: 'analytics', match: /google-analytics\.com|analytics\.google\.com/ },
  { name: 'Segment', category: 'analytics', match: /cdn\.segment\.com/ },
  { name: 'Intercom', category: 'chat', match: /widget\.intercom\.io|intercom\.io/ },
  { name: 'Cloudflare CDN', category: 'cdn', match: /cdnjs\.cloudflare\.com/ },
  { name: 'jsDelivr CDN', category: 'cdn', match: /cdn\.jsdelivr\.net/ },
];
